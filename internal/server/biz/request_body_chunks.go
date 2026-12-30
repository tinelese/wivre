// 职责: 分块去重、保存并完整还原数据库中的请求正文。
// 关联文件:
//
//	internal/ent/schema/request_body_chunk.go
//	internal/ent/schema/request_body_chunk_ref.go
//	internal/server/biz/request.go
//	internal/server/biz/request_body_chunk_codec.go
//	internal/server/gc/gc.go
//
// 注意事项: 调用方必须先在同一事务中新建所属项目的所有者；只在同一项目内复用内容。

package biz

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"

	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/sql"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestbodychunk"
	"github.com/tinelese/wivre/internal/ent/requestbodychunkref"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/objects"
)

const (
	requestBodyChunkThreshold = 32 * 1024
	requestBodyChunkMin       = 4 * 1024
	requestBodyChunkMax       = 64 * 1024
	requestBodyChunkMask      = 1<<14 - 1
	requestMediaChunkTarget   = 24 * 1024
	requestBodyChunkBatchSize = 100
)

// Wivre v2 keeps short, highly variable envelopes out of the project block
// index. Byte slices are JSON base64 so splitting inside UTF-8 is reversible.
type requestBodyManifest struct {
	Version int    `json:"v"`
	Size    int    `json:"n"`
	SHA256  string `json:"h"`
	Chunks  int    `json:"c"`
	Prefix  []byte `json:"p,omitempty"`
	Suffix  []byte `json:"s,omitempty"`
}

const requestInlineEdge = 96

// ChunkedRequestBody is a prepared, immutable body and its compact manifest.
type ChunkedRequestBody struct {
	Manifest         objects.JSONRawMessage
	chunks           [][]byte
	index            *requestBlockIndex
	inlineFirst      bool
	inlineLast       bool
	compress         bool
	compressionLevel int
	skipSmall        bool
}

// PrepareChunkedRequestBody applies the already-loaded storage policy to new chunks.
func (s *SystemService) PrepareChunkedRequestBody(body []byte, policy *StoragePolicy) *ChunkedRequestBody {
	if len(body) < requestBodyChunkThreshold || !gjson.ValidBytes(body) {
		return nil
	}
	return s.planStoredRequest(bytes.Clone(body), policy)
}

// The request pipeline owns body for the synchronous save. The exported
// preparation API above still protects deferred saves from caller mutations.
func (s *SystemService) planStoredRequest(body []byte, policy *StoragePolicy) *ChunkedRequestBody {
	plan := planRequestHistory(body, true)
	plan.compress = s.RequestBodyZstdEnabled(policy)
	plan.compressionLevel = s.RequestBodyZstdLevel(policy)
	plan.skipSmall = policy != nil && policy.OptimizationMode == StorageOptimizationSpeed
	return plan
}

func (p *ChunkedRequestBody) blocks() [][]byte {
	chunks := p.chunks
	if p.inlineFirst {
		chunks = chunks[1:]
	}
	if p.inlineLast {
		chunks = chunks[:len(chunks)-1]
	}
	return chunks
}

// PrepareChunkedRequestBody seals the unchanged history of all three wire
// formats at message boundaries. Only oversized spans require byte-level CDC.
func PrepareChunkedRequestBody(body []byte) *ChunkedRequestBody {
	if len(body) < requestBodyChunkThreshold {
		return nil
	}
	return planRequestHistory(bytes.Clone(body), gjson.ValidBytes(body))
}

func planRequestHistory(body []byte, valid bool) *ChunkedRequestBody {
	return splitRequestHistory(body, valid, requestMediaChunkTarget)
}

func splitRequestHistory(body []byte, valid bool, mediaTarget int) *ChunkedRequestBody {
	plan := &ChunkedRequestBody{chunks: make([][]byte, 0, 4+len(body)/(16<<10))}
	metadata := requestBodyManifest{Version: 2, Size: len(body), SHA256: requestBodyHash(body)}
	if history, ok := scanRequestHistory(body, valid); ok {
		// Isolate large inline media from its envelope. A model rewrite,
		// timestamp, tool result or a different upstream dialect can change
		// the wrapper while leaving every encoded byte untouched.
		media := history.media
		if mediaTarget == 0 {
			media = nil
		}
		add := func(from, end int) {
			for len(media) > 0 && media[0].end <= end {
				span := media[0]
				plan.addBlocks(body[from:span.start], 0, false)
				plan.addBlocks(body[span.start:span.end], mediaTarget, false)
				from, media = span.end, media[1:]
			}
			plan.addBlocks(body[from:end], 0, false)
		}
		add(0, history.start)
		from := history.start
		// Group small turns in stable blocks. Closing every 1 KiB in the
		// provisional tail avoids rewriting the last 16 KiB on every append.
		tail := 0
		for i, boundary := range history.ends {
			if boundary-from >= 16<<10 {
				add(from, boundary)
				from, tail = boundary, i+1
			}
		}
		for _, boundary := range history.ends[tail:] {
			if boundary-from >= 1024 {
				add(from, boundary)
				from = boundary
			}
		}
		add(from, history.end)
		add(history.end, len(body))
		if len(plan.chunks[0]) <= requestInlineEdge {
			plan.inlineFirst, metadata.Prefix = true, plan.chunks[0]
		}
		if last := plan.chunks[len(plan.chunks)-1]; len(last) <= requestInlineEdge {
			plan.inlineLast, metadata.Suffix = true, last
		}
	} else {
		plan.addBlocks(body, 0, true)
	}
	metadata.Chunks = len(plan.blocks())
	plan.Manifest, _ = json.Marshal(metadata)
	plan.index = indexRequestBlocks(plan.blocks(), metadata.SHA256)
	return plan
}

// Media uses a stricter Gear mask before the target and a looser one
// afterwards. Avoid floods of tiny references and the oversized rewrites
// produced by a large hard minimum. Text retains the existing cut points.
func (plan *ChunkedRequestBody) addBlocks(span []byte, mediaTarget int, generic bool) {
	minimum := requestBodyChunkMin
	if mediaTarget > 0 {
		minimum = max(minimum, mediaTarget/2)
	}
	for len(span) > 0 {
		stop := min(requestBodyChunkMax, len(span))
		if generic || len(span) > requestBodyChunkMax {
			// At most 16 prior bytes affect the low 16 fingerprint bits.
			var fingerprint uint64
			if mediaTarget > 0 {
				const strictMask, looseMask = 1<<16 - 1, 1<<12 - 1
				for i := minimum - 16; i < stop; i++ {
					fingerprint = fingerprint<<1 + requestBodyGear[span[i]]
					mask := uint64(strictMask)
					if i+1 >= mediaTarget {
						mask = looseMask
					}
					if i+1 >= minimum && fingerprint&mask == 0 {
						stop = i + 1
						break
					}
				}
			} else {
				for i := minimum - 14; i < stop; i++ {
					fingerprint = fingerprint<<1 + requestBodyGear[span[i]]
					if i+1 >= minimum && fingerprint&requestBodyChunkMask == 0 {
						stop = i + 1
						break
					}
				}
			}
		}
		plan.chunks = append(plan.chunks, span[:stop:stop])
		span = span[stop:]
	}
}

type mediaRange struct{ start, end int }

type historyOffsets struct {
	start, end int
	ends       []int
	media      []mediaRange
}

// The scanner only needs offsets and never builds a tree or copies an array.
// Use generic CDC for ambiguous, malformed or non-conversation payloads.
func requestBodyInputArray(body []byte) (historyOffsets, bool) {
	return scanRequestHistory(body, gjson.ValidBytes(body))
}

func scanRequestHistory(body []byte, valid bool) (historyOffsets, bool) {
	var history historyOffsets
	if value := bytes.TrimSpace(body); len(value) == 0 || value[0] != '{' || !valid {
		return history, false
	}
	depth, active, matched := 0, false, false
	nextBoundary := 0
	for i := 0; i < len(body); i++ {
		switch body[i] {
		case '"':
			start := i
			for {
				quote := bytes.IndexByte(body[i+1:], '"')
				if quote < 0 {
					return historyOffsets{}, false
				}
				i += quote + 1
				back := i - 1
				for back > start && body[back] == '\\' {
					back--
				}
				if (i-back)%2 == 1 {
					break
				}
			}
			if active && i-start > 2*requestBodyChunkMax {
				if offset, ok := inlineMediaStart(body[start+1 : i]); ok {
					history.media = append(history.media, mediaRange{start + 1 + offset, i})
				}
			}
			if depth != 1 || i-start > 64 {
				continue
			}
			key := gjson.ParseBytes(body[start : i+1]).Str
			if key != "input" && key != "messages" && key != "contents" {
				continue
			}
			after := bytes.TrimLeft(body[i+1:], " \t\r\n")
			if len(after) == 0 || after[0] != ':' {
				continue
			}
			if matched {
				return historyOffsets{}, false
			}
			matched = true
			after = bytes.TrimLeft(after[1:], " \t\r\n")
			if len(after) == 0 || after[0] != '[' {
				return historyOffsets{}, false
			}
			history.start = len(body) - len(after) + 1
			nextBoundary = history.start + 1024
		case '[', '{':
			depth++
			if i+1 == history.start {
				active = true
			}
		case ',', ']', '}':
			if active && depth == 2 && (body[i] == ',' || body[i] == ']') {
				if i >= nextBoundary {
					end := i
					for end > history.start && (body[end-1] == ' ' || body[end-1] == '\n' || body[end-1] == '\r' || body[end-1] == '\t') {
						end--
					}
					if end >= nextBoundary {
						history.ends = append(history.ends, end)
						nextBoundary = end + 1024
					}
				}
				if body[i] == ']' {
					history.end, active = i, false
				}
			}
			if body[i] != ',' {
				depth--
			}
		}
	}
	return history, matched && history.end >= history.start
}

// Only an optimization for known, unescaped data URIs. The block codec
// validates the actual alphabet and keeps non-media bytes losslessly.
func inlineMediaStart(value []byte) (int, bool) {
	if !bytes.HasPrefix(value, []byte("data:")) {
		return 0, false
	}
	const marker = ";base64,"
	i := bytes.Index(value[:min(128, len(value))], []byte(marker))
	if i <= len("data:") || bytes.IndexByte(value, '\\') >= 0 {
		return 0, false
	}
	return i + len(marker), true
}

// Fixed SplitMix64 values make the Gear fingerprint deterministic across builds.
var requestBodyGear = func() [256]uint64 {
	var gear [256]uint64
	var state uint64
	for i := range gear {
		state += 0x9e3779b97f4a7c15
		value := state
		value = (value ^ value>>30) * 0xbf58476d1ce4e5b9
		value = (value ^ value>>27) * 0x94d049bb133111eb
		gear[i] = value ^ value>>31
	}
	return gear
}()

func requestBodyHash(body []byte) string {
	hash := sha256.Sum256(body)
	return hex.EncodeToString(hash[:])
}

// findReusableChunks returns true only when every ID is locked against GC.
// PostgreSQL can skip sending the payload and rewriting rows on a full hit.
// A partial hit must release its locks before upserting: a missing lower hash
// could otherwise invert the body's lock order with a concurrent writer.
func findReusableChunks(ctx context.Context, client *ent.Client, projectID int, keys []string, ids map[string]int) (bool, error) {
	pg := client.Driver().Dialect() == dialect.Postgres
	query := client.RequestBodyChunk.Query().Where(requestbodychunk.ProjectIDEQ(projectID), requestbodychunk.HashIn(keys...)).
		Select(requestbodychunk.FieldID, requestbodychunk.FieldHash)
	if pg {
		if err := client.Driver().Exec(ctx, "SAVEPOINT chunk_lookup", []any{}, nil); err != nil {
			return false, err
		}
		query.Modify(func(s *sql.Selector) { s.OrderExpr(sql.Expr(`"hash" COLLATE "C"`)).ForUpdate() })
	}
	rows, err := query.All(ctx)
	if err != nil {
		return false, err
	}
	if pg {
		if len(rows) != 0 && len(rows) != len(keys) {
			if err := client.Driver().Exec(ctx, "ROLLBACK TO SAVEPOINT chunk_lookup", []any{}, nil); err != nil {
				return false, err
			}
		}
		if err := client.Driver().Exec(ctx, "RELEASE SAVEPOINT chunk_lookup", []any{}, nil); err != nil {
			return false, err
		}
	}
	for _, row := range rows {
		ids[row.Hash] = row.ID
	}
	return (pg || client.Driver().Dialect() == dialect.SQLite) && len(rows) == len(keys), nil
}

func validRequestBodyOwner(projectID, requestID, executionID int) bool {
	return projectID > 0 && (requestID > 0 && executionID == 0 || executionID > 0 && requestID == 0)
}

// Save attaches a prepared body to an owner newly created in projectID by this transaction.
// The caller supplies the saved owner's ID and project; they are not queried again.
func (p *ChunkedRequestBody) Save(ctx context.Context, client *ent.Client, projectID, requestID, executionID int) error {
	if p == nil || len(p.chunks) == 0 || !validRequestBodyOwner(projectID, requestID, executionID) {
		return errors.New("invalid chunked request body owner or payload")
	}
	if _, ok := client.Driver().(dialect.Tx); !ok {
		return errors.New("chunked request body must be saved in its owner's transaction")
	}

	_, err := authz.RunAsHost(ctx, client, "save request body chunks", func(hostCtx context.Context) (struct{}, error) {
		blocks := p.blocks()
		index := p.index
		if index == nil {
			// A manually assembled plan may have its own historical cut points.
			index = indexRequestBlocks(blocks, "")
		}
		hashes, uniqueHashes := index.hashes, index.unique
		chunkIDs := make(map[string]int, len(uniqueHashes))
		for batch := 0; batch < len(uniqueHashes); batch += requestBodyChunkBatchSize {
			keys := uniqueHashes[batch:min(batch+requestBodyChunkBatchSize, len(uniqueHashes))]
			sqlite := client.Driver().Dialect() == dialect.SQLite
			if p.compress || sqlite {
				locked, err := findReusableChunks(hostCtx, client, projectID, keys, chunkIDs)
				if err != nil {
					return struct{}{}, fmt.Errorf("find reusable request body chunks: %w", err)
				}
				if locked {
					continue
				}
				if sqlite {
					// The owner INSERT in this transaction already holds
					// SQLite's writer lock, including against concurrent GC.
					missing := make([]string, 0, len(keys))
					for _, hash := range keys {
						if chunkIDs[hash] == 0 {
							missing = append(missing, hash)
						}
					}
					keys = missing
				}
			}
			creates := make([]*ent.RequestBodyChunkCreate, len(keys))
			for i, hash := range keys {
				data, encoding := blocks[index.position[hash]], requestBodyChunkEncodingRaw
				if p.compress && chunkIDs[hash] == 0 && (!p.skipSmall || len(data) >= requestBodyChunkMin) {
					data, encoding = encodeRequestBodyChunk(data, p.compressionLevel)
				}
				// A snapshot hit is only a hint. If GC has since removed it, the
				// upsert recreates the row from the original bytes.
				delete(chunkIDs, hash)
				creates[i] = client.RequestBodyChunk.Create().SetProjectID(projectID).SetHash(hash).SetData(data).SetEncoding(encoding)
			}
			// Touch only the hash on conflicts. This holds the row lock against GC
			// until references commit without rewriting the existing large data.
			err := client.RequestBodyChunk.CreateBulk(creates...).OnConflictColumns(requestbodychunk.FieldProjectID, requestbodychunk.FieldHash).
				Update(func(set *ent.RequestBodyChunkUpsert) { set.SetIgnore(requestbodychunk.FieldHash) }).Exec(hostCtx)
			if err != nil {
				return struct{}{}, fmt.Errorf("save request body chunks: %w", err)
			}
			if sqlite && len(keys) == 1 || client.Driver().Dialect() == dialect.Postgres {
				// A single new SQLite block has one returned ID. Resolve
				// larger batches by hash, independent of RETURNING order.
				for i, create := range creates {
					id, ok := create.Mutation().ID()
					if !ok || id <= 0 {
						return struct{}{}, errors.New("saved request body chunk ID is missing")
					}
					chunkIDs[keys[i]] = id
				}
				continue
			}
			query := client.RequestBodyChunk.Query().Where(requestbodychunk.ProjectIDEQ(projectID), requestbodychunk.HashIn(keys...)).
				Select(requestbodychunk.FieldID, requestbodychunk.FieldHash)
			if client.Driver().Dialect() == dialect.MySQL {
				// Read chunks committed after this transaction's repeatable-read snapshot.
				query.Modify(func(selector *sql.Selector) { selector.ForUpdate() })
			}
			stored, err := query.All(hostCtx)
			if err != nil {
				return struct{}{}, fmt.Errorf("load saved request body chunks: %w", err)
			}
			for _, chunk := range stored {
				chunkIDs[chunk.Hash] = chunk.ID
			}
		}
		for batch := 0; batch < len(hashes); batch += requestBodyChunkBatchSize {
			end := min(batch+requestBodyChunkBatchSize, len(hashes))
			refs := make([]*ent.RequestBodyChunkRefCreate, end-batch)
			for position := batch; position < end; position++ {
				chunkID, ok := chunkIDs[hashes[position]]
				if !ok {
					return struct{}{}, errors.New("saved request body chunk is missing")
				}
				ref := client.RequestBodyChunkRef.Create().SetChunkID(chunkID).SetPosition(position)
				if requestID > 0 {
					ref.SetRequestID(requestID)
				} else {
					ref.SetExecutionID(executionID)
				}
				refs[position-batch] = ref
			}
			if err := client.RequestBodyChunkRef.CreateBulk(refs...).Exec(hostCtx); err != nil {
				return struct{}{}, fmt.Errorf("save request body chunk references: %w", err)
			}
		}
		return struct{}{}, nil
	})
	return err
}

// LoadChunkedRequestBody reconstructs the exact stored bytes or reports corruption.
func LoadChunkedRequestBody(ctx context.Context, client *ent.Client, projectID, requestID, executionID int, manifest []byte) (objects.JSONRawMessage, error) {
	if !validRequestBodyOwner(projectID, requestID, executionID) {
		return nil, errors.New("invalid chunked request body owner")
	}
	var metadata requestBodyManifest
	if err := json.Unmarshal(manifest, &metadata); err != nil {
		return nil, fmt.Errorf("decode request body manifest: %w", err)
	}
	if metadata.Version != 2 || metadata.Size < requestBodyChunkThreshold || metadata.Chunks < 1 || metadata.Chunks > metadata.Size ||
		len(metadata.Prefix) > requestInlineEdge || len(metadata.Suffix) > requestInlineEdge ||
		len(metadata.SHA256) != sha256.Size*2 {
		return nil, errors.New("invalid request body manifest")
	}

	return authz.RunAsHost(ctx, client, "load request body chunks", func(hostCtx context.Context) (objects.JSONRawMessage, error) {
		// Each reference has exactly one owner. A second WHERE condition
		// on the *other* owner's NULLs lets SQLite walk that whole half of
		// the index in position order for every single body. Seek by the
		// concrete owner and validate the opposite column on returned rows.
		query := client.RequestBodyChunkRef.Query()
		if requestID > 0 {
			query.Where(requestbodychunkref.RequestIDEQ(requestID))
		} else {
			query.Where(requestbodychunkref.ExecutionIDEQ(executionID))
		}
		type block struct {
			Position    int
			ChunkID     int  `sql:"chunk_id"`
			RequestID   *int `sql:"request_id"`
			ExecutionID *int `sql:"execution_id"`
			Hash        string
			Data        []byte
			Encoding    int16
		}
		var refs []block
		query.Order(ent.Asc(requestbodychunkref.FieldPosition)).Limit(min(metadata.Chunks, math.MaxInt-1) + 1)
		if metadata.Chunks <= 32 {
			// One indexed read instead of two edge queries for most requests.
			err := query.Select(requestbodychunkref.FieldPosition, requestbodychunkref.FieldChunkID,
				requestbodychunkref.FieldRequestID, requestbodychunkref.FieldExecutionID).
				Modify(func(q *sql.Selector) {
					blocks := sql.Table(requestbodychunk.Table)
					q.Join(blocks).On(q.C(requestbodychunkref.FieldChunkID), blocks.C(requestbodychunk.FieldID))
					q.Where(sql.EQ(blocks.C(requestbodychunk.FieldProjectID), projectID))
					q.AppendSelect(blocks.Columns(requestbodychunk.FieldHash, requestbodychunk.FieldData, requestbodychunk.FieldEncoding)...)
				}).Scan(hostCtx, &refs)
			if err != nil {
				return nil, fmt.Errorf("read Wivre blocks: %w", err)
			}
		} else {
			// Avoid transferring the same large repeated block for every
			// reference on long histories.
			rows, err := query.WithChunk(func(q *ent.RequestBodyChunkQuery) {
				if client.Driver().Dialect() != dialect.SQLite {
					q.Where(requestbodychunk.ProjectIDEQ(projectID))
					return
				}
				// The eager loader adds id IN (...). With many IDs, SQLite
				// otherwise seeks the project/hash index by project alone,
				// scanning every block in that project for every body.
				// Unary + excludes only this term from index selection. The
				// column and bound value are both integers, and SQL still
				// enforces project isolation before returning any block.
				// https://sqlite.org/optoverview.html#uplus
				q.Where(func(s *sql.Selector) {
					s.Where(sql.P(func(b *sql.Builder) {
						b.WriteString("+").Ident(s.C(requestbodychunk.FieldProjectID)).WriteString(" = ").Arg(projectID)
					}))
				})
			}).All(hostCtx)
			if err != nil {
				return nil, fmt.Errorf("load Wivre history: %w", err)
			}
			refs = make([]block, len(rows))
			for i, row := range rows {
				b := row.Edges.Chunk
				if b == nil {
					return nil, fmt.Errorf("missing Wivre block at position %d", i)
				}
				refs[i] = block{
					Position: row.Position, ChunkID: b.ID, RequestID: row.RequestID, ExecutionID: row.ExecutionID,
					Hash: b.Hash, Data: b.Data, Encoding: b.Encoding,
				}
			}
		}
		if len(refs) != metadata.Chunks {
			return nil, errors.New("request body chunk count mismatch")
		}
		// Derive the final allocation from verified block sizes. Large media
		// must not reallocate the growing body for every capacity step.
		size := len(metadata.Prefix) + len(metadata.Suffix)
		if metadata.Size-size > len(refs)*requestBodyChunkMax {
			return nil, errors.New("request body exceeds block capacity")
		}
		decoded := make(map[int][]byte, len(refs))
		for i, ref := range refs {
			validOwner := requestID > 0 && ref.RequestID != nil && *ref.RequestID == requestID && ref.ExecutionID == nil ||
				executionID > 0 && ref.ExecutionID != nil && *ref.ExecutionID == executionID && ref.RequestID == nil
			if !validOwner || ref.Position != i {
				return nil, fmt.Errorf("request body chunk is missing or corrupt at position %d", i)
			}
			raw, ok := decoded[ref.ChunkID]
			if !ok {
				data, err := decodeRequestBodyChunk(ref.Data, ref.Encoding)
				if err != nil {
					return nil, fmt.Errorf("request body chunk %d at position %d: %w", ref.ChunkID, i, err)
				}
				if requestBodyHash(data) != ref.Hash {
					return nil, fmt.Errorf("request body chunk is missing or corrupt at position %d", i)
				}
				raw, decoded[ref.ChunkID] = data, data
			}
			if len(raw) > metadata.Size-size {
				return nil, errors.New("request body exceeds manifest size")
			}
			refs[i].Data = raw
			size += len(raw)
		}
		if size != metadata.Size {
			return nil, errors.New("request body size mismatch")
		}
		body := make([]byte, 0, size)
		body = append(body, metadata.Prefix...)
		for i := range refs {
			body = append(body, refs[i].Data...)
		}
		body = append(body, metadata.Suffix...)
		if requestBodyHash(body) != metadata.SHA256 {
			return nil, errors.New("request body checksum mismatch")
		}
		return objects.JSONRawMessage(body), nil
	})
}

// DeleteUnreferencedRequestBodyChunks reclaims one bounded batch without relying
// on foreign keys, which production migrations intentionally do not create.
func DeleteUnreferencedRequestBodyChunks(ctx context.Context, client *ent.Client, batchSize int) (int, error) {
	if batchSize <= 0 {
		return 0, errors.New("request body chunk cleanup batch size must be positive")
	}
	if _, ok := client.Driver().(dialect.Tx); ok {
		return 0, errors.New("request body chunk cleanup needs independent transactions")
	}
	return authz.RunAsHost(ctx, client, "delete unreferenced request body chunks", func(hostCtx context.Context) (int, error) {
		// Parent deletion cannot cascade on installations without foreign keys.
		for {
			orphanIDs, err := client.RequestBodyChunkRef.Query().Where(
				requestbodychunkref.Not(requestbodychunkref.HasRequestWith(request.IDGT(0))),
				requestbodychunkref.Not(requestbodychunkref.HasExecutionWith(requestexecution.IDGT(0))),
			).Limit(batchSize).IDs(hostCtx)
			if err != nil {
				return 0, fmt.Errorf("find orphaned request body references: %w", err)
			}
			if len(orphanIDs) == 0 {
				break
			}
			removed, err := client.RequestBodyChunkRef.Delete().Where(
				requestbodychunkref.IDIn(orphanIDs...),
				requestbodychunkref.Not(requestbodychunkref.HasRequestWith(request.IDGT(0))),
				requestbodychunkref.Not(requestbodychunkref.HasExecutionWith(requestexecution.IDGT(0))),
			).Exec(hostCtx)
			if err != nil {
				return 0, fmt.Errorf("delete orphaned request body references: %w", err)
			}
			if removed == 0 {
				break
			}
		}
		ids, err := client.RequestBodyChunk.Query().Where(requestbodychunk.Not(requestbodychunk.HasReferences())).
			Order(ent.Asc(requestbodychunk.FieldID)).Limit(batchSize).IDs(hostCtx)
		if err != nil {
			return 0, fmt.Errorf("find unreferenced request body chunks: %w", err)
		}
		deleted := 0
		service := AbstractService{db: client}
		for _, id := range ids {
			err := service.RunInTransaction(hostCtx, func(txCtx context.Context) error {
				tx := ent.FromContext(txCtx)
				// Lock one block at a time, before taking the reference snapshot.
				// Writers hold this same lock until their references commit.
				_, err := tx.RequestBodyChunk.Update().Where(requestbodychunk.IDEQ(id)).Modify(func(update *sql.UpdateBuilder) {
					update.Set(requestbodychunk.FieldHash, sql.ExprFunc(func(builder *sql.Builder) { builder.Ident(requestbodychunk.FieldHash) }))
				}).Save(txCtx)
				if err != nil {
					return err
				}
				refs := tx.RequestBodyChunkRef.Query().Where(requestbodychunkref.ChunkIDEQ(id)).Limit(1)
				if tx.Driver().Dialect() == dialect.MySQL {
					// MySQL repeatable-read snapshots may predate the lock wait.
					refs.Modify(func(selector *sql.Selector) { selector.ForUpdate() })
				}
				refIDs, err := refs.IDs(txCtx)
				if err != nil || len(refIDs) > 0 {
					return err
				}
				count, err := tx.RequestBodyChunk.Delete().Where(requestbodychunk.IDEQ(id)).Exec(txCtx)
				if err == nil {
					deleted += count
				}
				return err
			})
			if err != nil {
				return deleted, fmt.Errorf("reclaim request body chunk: %w", err)
			}
		}
		return deleted, nil
	})
}
