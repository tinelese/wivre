package orchestrator

import (
	"bytes"
	"context"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"encoding/json/jsontext"
	"errors"
	"fmt"
	"io"
	"slices"
	"strings"
	"time"

	"github.com/klauspost/compress/zstd"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm/requestmedia"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

const (
	historyBlockBytes = 64 << 10
	historyOwnerPath  = "/unified-history/v1:%d:%d:"
	historyOwnerScope = "wivre" + historyOwnerPath
)

// The provider body may be a compiled summary view. Keep its archival source
// independent so later previous_response_id deltas never promote that view to
// the authoritative history. Only the main request installs this value.
type unifiedHistoryOriginKey struct{}

func withUnifiedHistoryOrigin(ctx context.Context, body []byte) context.Context {
	return context.WithValue(ctx, unifiedHistoryOriginKey{}, append([]byte(nil), body...))
}

func (a *remoteCompactionAdapter) flattenHistorySource(ctx context.Context, source *remoteCompactionSource, state *PersistenceState) (*remoteCompactionSource, error) {
	resolved, err := a.resolveCompactionSourceContinuation(ctx, source, state)
	if err != nil {
		return nil, err
	}
	expanded, complete, err := a.expandUnifiedHistory(ctx, resolved.body, state, make(map[string]bool))
	if missingHistoryPredecessor(err) {
		// The current native window is complete even when an older opaque root
		// cannot be expanded. Preserve that root, never present it as plaintext.
		log.Warn(ctx, "retained native history with an unavailable archival ancestor")
		return resolved, nil
	}
	if err != nil {
		return nil, err
	}
	if !complete {
		return resolved, nil
	}
	return &remoteCompactionSource{body: expanded, headers: resolved.headers}, nil
}

// Keep a bounded number of small-window encoders between requests. Creating a
// compressor for every history item otherwise dominates short-item archival.
var historyEncoders = make(chan *zstd.Encoder, 4)

func compressHistoryRecord(body []byte) ([]byte, error) {
	var encoder *zstd.Encoder
	select {
	case encoder = <-historyEncoders:
	default:
	}
	if encoder == nil {
		var err error
		encoder, err = zstd.NewWriter(nil, zstd.WithEncoderConcurrency(1), zstd.WithEncoderLevel(zstd.SpeedFastest), zstd.WithWindowSize(historyBlockBytes))
		if err != nil {
			return nil, err
		}
	}
	compressed := encoder.EncodeAll(body, nil)
	select {
	case historyEncoders <- encoder:
	default:
		_ = encoder.Close()
	}
	return compressed, nil
}

// Snapshots are immutable versions, never a mutable "latest thread" pointer.
// Identical blocks share storage; their positions and repetitions remain in the
// manifest. Branches therefore cannot silently consume a sibling's history.
type unifiedHistorySnapshot struct {
	Version  int             `json:"version"`
	Envelope json.RawMessage `json:"envelope"`
	Input    [][]string      `json:"input"`
	Output   [][]string      `json:"output,omitempty"`
	Response json.RawMessage `json:"response,omitempty"`
	Pages    []string        `json:"pages,omitempty"`
}

func historyDigest(data []byte) string {
	digest := sha256.Sum256(data)
	return hex.EncodeToString(digest[:])
}

func (a *remoteCompactionAdapter) unifiedHistoryEnabled() bool {
	return a != nil && a.systemService != nil
}

func historyState(ctx context.Context) (*PersistenceState, error) {
	key, ok := contexts.GetAPIKey(ctx)
	project, found := contexts.GetProjectID(ctx)
	if !ok || !found || key == nil || key.ID <= 0 || key.ProjectID != project {
		return nil, errors.New("unified history owner is unavailable")
	}
	return &PersistenceState{APIKey: key}, nil
}

func (a *remoteCompactionAdapter) sealHistoryRecord(ctx context.Context, key string, body []byte) (string, error) {
	state, err := historyState(ctx)
	if err != nil {
		return "", err
	}
	aead, err := a.localCompactionCipher(ctx)
	if err != nil {
		return "", err
	}
	aad := fmt.Appendf(nil, historyOwnerScope+"%s", state.APIKey.ProjectID, state.APIKey.ID, key)
	compressed, err := compressHistoryRecord(body)
	if err != nil {
		return "", err
	}
	return sealNativeCompactionSource(aead, aad, compressed)
}

// The owner and decoder live only for one read operation. Large histories
// may contain thousands of small items. Each encrypted record still has
// its own authenticated key, decompression limit and content digest.
type historyRecordReader struct {
	owner        string
	aead         cipher.AEAD
	decoder      *zstd.Decoder
	limit        int
	scratch      nativeSourceBuffer
	storedDomain string
	storedAEAD   cipher.AEAD
	resolve      func(string) (cipher.AEAD, error)
}

func (a *remoteCompactionAdapter) historyReader(ctx context.Context, limit int) (*historyRecordReader, error) {
	state, err := historyState(ctx)
	if err != nil {
		return nil, err
	}
	aead, err := a.localCompactionCipher(ctx)
	if err != nil {
		return nil, err
	}
	z, err := zstd.NewReader(nil, zstd.WithDecoderConcurrency(1), zstd.WithDecoderMaxMemory(uint64(max(limit, historyBlockBytes))))
	if err != nil {
		return nil, err
	}
	return &historyRecordReader{
		owner:   fmt.Sprintf(historyOwnerScope, state.APIKey.ProjectID, state.APIKey.ID),
		aead:    aead,
		resolve: func(domain string) (cipher.AEAD, error) { return a.storedRecordCipher(ctx, domain) },
		decoder: z,
		limit:   limit,
	}, nil
}

// The v1 record's domain is authenticated in its key, owner scope and
// binary prefix. Read the stored domain without rewriting the record.
// Only database reads use this path. Client references remain Wivre-only.
func (r *historyRecordReader) openRecord(key, sealed string) ([]byte, error) {
	if strings.HasPrefix(sealed, nativeCompactionBinaryPrefix) || strings.HasPrefix(sealed, localCompactionSealedReferencePrefix) {
		return r.scratch.open(r.aead, []byte(r.owner+key), sealed)
	}
	domain, _, ok := strings.Cut(sealed[:min(len(sealed), 32)], "-")
	if !ok || domain == "" || !strings.HasPrefix(sealed, domain+nativeRecordSuffix) || r.resolve == nil {
		return nil, invalidLocalCompactionReference()
	}
	for i := range len(domain) {
		if domain[i] < 'a' || domain[i] > 'z' {
			return nil, invalidLocalCompactionReference()
		}
	}
	if r.storedDomain != domain {
		previous, err := r.resolve(domain)
		if err != nil {
			return nil, err
		}
		r.storedDomain, r.storedAEAD = domain, previous
	}
	scope := domain + strings.TrimPrefix(r.owner, "wivre")
	return r.scratch.openBinary(r.storedAEAD, []byte(scope+key), sealed, domain+nativeRecordSuffix)
}

func (r *historyRecordReader) read(key, sealed string) ([]byte, error) {
	compressed, err := r.openRecord(key, sealed)
	if err != nil {
		return nil, err
	}
	body, err := r.decoder.DecodeAll(compressed, nil)
	if err != nil || len(body) > r.limit {
		return nil, errors.New("invalid or oversized unified history record")
	}
	return body, nil
}

func (a *remoteCompactionAdapter) openHistoryRecord(ctx context.Context, key, sealed string, limit int) ([]byte, error) {
	reader, err := a.historyReader(ctx, limit)
	if err != nil {
		return nil, err
	}
	defer reader.decoder.Close()
	return reader.read(key, sealed)
}

// Bound encrypted rows held alongside the decoded result. The caller checks
// the expanded size again when the same verified block appears repeatedly.
func (a *remoteCompactionAdapter) loadHistoryBlocks(ctx context.Context, keys []string, budget int) (map[string][]byte, error) {
	if len(keys) == 0 {
		return nil, nil
	}
	slices.Sort(keys)
	keys = slices.Compact(keys)
	if len(keys) > 65536 {
		return nil, errors.New("too many history blocks")
	}
	reader, err := a.historyReader(ctx, historyBlockBytes)
	if err != nil {
		return nil, err
	}
	defer reader.decoder.Close()
	decoded := make(map[string][]byte, len(keys))
	for batch := range slices.Chunk(keys, 128) {
		entries, err := a.systemService.LoadUnifiedHistory(ctx, batch)
		if err != nil {
			return nil, err
		}
		for _, key := range batch {
			if entries[key] == "" {
				return nil, errors.New("history block is missing or expired")
			}
			part, err := reader.read(key, entries[key])
			if err != nil {
				return nil, err
			}
			budget -= len(part)
			if budget < 0 || key != "block:"+historyDigest(part) {
				return nil, errors.New("invalid or oversized history block")
			}
			decoded[key] = part
		}
	}
	return decoded, nil
}

// Large unchanged image items stay in the request buffer until the
// synchronous snapshot write finishes. The normal decoder still handles
// string input, duplicate object fields, invalid UTF-8 and malformed JSON.
func historyInputItems(raw json.RawMessage) ([]json.RawMessage, error) {
	if len(raw) >= historyBlockBytes && raw[0] == '[' {
		d := jsontext.NewDecoder(bytes.NewBuffer(raw))
		if _, err := d.ReadToken(); err == nil {
			var items []json.RawMessage
			for d.PeekKind() != ']' {
				value, err := d.ReadValue()
				if err != nil {
					return decodeResponseItems(raw)
				}
				end := int(d.InputOffset())
				items = append(items, raw[end-len(value):end:end])
			}
			if _, err := d.ReadToken(); err == nil {
				if _, err := d.ReadToken(); err == io.EOF {
					return items, nil
				}
			}
		}
	}
	return decodeResponseItems(raw)
}

func (a *remoteCompactionAdapter) saveHistorySnapshot(ctx context.Context, alias string, body, response []byte) error {
	if len(body)+len(response) > nativeCompactionMaxSourceBytes {
		return errors.New("unified history snapshot exceeds 64 MiB")
	}
	// History windows and compaction sources bypass the request log. Filter
	// the stored copy before splitting it into immutable, shared blocks.
	policy, err := a.systemService.StoragePolicy(ctx)
	if err != nil {
		return err
	}
	if policy.DiscardBase64Media {
		var valid bool
		body, valid = requestmedia.Discard(body)
		if !valid {
			return errors.New("invalid history request body")
		}
	}
	snapshot, blocks, err := packHistorySnapshot(body, response)
	if err != nil {
		return err
	}
	return a.publishHistorySnapshot(ctx, alias, snapshot, blocks)
}

func packHistorySnapshot(body, response []byte) (unifiedHistorySnapshot, map[string][]byte, error) {
	envelope, err := responses.ReadRequestFields(body)
	if err != nil {
		return unifiedHistorySnapshot{}, nil, fmt.Errorf("decode Responses request: %w", err)
	}
	input, err := historyInputItems(envelope["input"])
	if err != nil {
		return unifiedHistorySnapshot{}, nil, err
	}
	if gjson.GetBytes(body, "previous_response_id").String() != "" {
		return unifiedHistorySnapshot{}, nil, errors.New("cannot archive an unresolved history delta")
	}
	delete(envelope, "input")
	header, err := json.Marshal(envelope)
	if err != nil {
		return unifiedHistorySnapshot{}, nil, err
	}
	snapshot := unifiedHistorySnapshot{Version: 1, Envelope: header}
	blocks := make(map[string][]byte)
	pack := func(items []json.RawMessage) [][]string {
		result := make([][]string, 0, len(items))
		for _, item := range items {
			var ids []string
			for offset := 0; offset < len(item); offset += historyBlockBytes {
				part := item[offset:min(offset+historyBlockBytes, len(item))]
				key := "block:" + historyDigest(part)
				blocks[key] = part
				ids = append(ids, key)
			}
			result = append(result, ids)
		}
		return result
	}
	snapshot.Input = pack(input)
	if len(response) > 0 {
		var value map[string]json.RawMessage
		if err := json.Unmarshal(response, &value); err != nil {
			return unifiedHistorySnapshot{}, nil, err
		}
		var output []json.RawMessage
		if err := json.Unmarshal(value["output"], &output); err != nil {
			return unifiedHistorySnapshot{}, nil, err
		}
		snapshot.Output = pack(output)
		delete(value, "output")
		snapshot.Response, err = json.Marshal(value)
		if err != nil {
			return unifiedHistorySnapshot{}, nil, err
		}
	}
	return snapshot, blocks, nil
}

func (a *remoteCompactionAdapter) publishHistorySnapshot(ctx context.Context, alias string, snapshot unifiedHistorySnapshot, blocks map[string][]byte) error {
	manifest, err := json.Marshal(snapshot)
	if err != nil {
		return err
	}
	if len(manifest) > historyManifestLimit || len(blocks) > 65530 {
		return errors.New("unified history manifest exceeds limit")
	}
	root := "snapshot:" + historyDigest(manifest)
	encoded, pages, err := indexHistorySnapshot(snapshot, manifest, len(blocks), historyIndexItems)
	if err != nil {
		return err
	}
	blocks[root] = encoded
	blocks[alias] = []byte(root)
	keys := make([]string, 0, len(blocks))
	for key := range blocks {
		keys = append(keys, key)
	}
	return a.systemService.PublishUnifiedSnapshot(ctx, keys, func(key string) (string, error) {
		return a.sealHistoryRecord(ctx, key, blocks[key])
	}, func(txCtx context.Context) error {
		verify := []string{alias}
		if len(pages) != 0 {
			verify = append(verify, root)
		}
		published, err := a.systemService.LoadUnifiedHistory(txCtx, verify)
		if err != nil {
			return err
		}
		prior, err := a.openHistoryRecord(txCtx, alias, published[alias], 128)
		if err != nil {
			return err
		}
		if string(prior) != root {
			return errors.New("history identifier already belongs to a different immutable version")
		}
		if len(pages) != 0 {
			return a.publishHistoryPages(txCtx, root, published[root], manifest, encoded, pages)
		}
		return nil
	})
}

func (a *remoteCompactionAdapter) loadHistoryManifest(ctx context.Context, alias string) (unifiedHistorySnapshot, bool, error) {
	entries, err := a.systemService.LoadUnifiedHistory(ctx, []string{alias})
	if err != nil {
		return unifiedHistorySnapshot{}, false, err
	}
	if entries[alias] == "" {
		return unifiedHistorySnapshot{}, false, nil
	}
	rootBytes, err := a.openHistoryRecord(ctx, alias, entries[alias], 128)
	if err != nil {
		return unifiedHistorySnapshot{}, false, err
	}
	root := string(rootBytes)
	entries, err = a.systemService.LoadUnifiedHistory(ctx, []string{root})
	if err != nil {
		return unifiedHistorySnapshot{}, false, err
	}
	if entries[root] == "" {
		return unifiedHistorySnapshot{}, false, errors.New("history snapshot is missing or expired")
	}
	manifest, err := a.openHistoryRecord(ctx, root, entries[root], historyManifestLimit)
	if err != nil {
		return unifiedHistorySnapshot{}, false, err
	}
	snapshot, err := a.readHistoryIndex(ctx, root, manifest)
	if err != nil {
		return unifiedHistorySnapshot{}, false, err
	}
	return snapshot, true, nil
}

func (snapshot *unifiedHistorySnapshot) contentKeys() []string {
	keys := make([]string, 0)
	for _, items := range [][][]string{snapshot.Input, snapshot.Output} {
		for _, item := range items {
			keys = append(keys, item...)
		}
	}
	return keys
}

func (a *remoteCompactionAdapter) loadHistorySnapshot(ctx context.Context, alias string) ([]byte, []byte, bool, error) {
	snapshot, found, err := a.loadHistoryManifest(ctx, alias)
	if err != nil || !found {
		return nil, nil, false, err
	}
	keys := snapshot.contentKeys()
	total := len(snapshot.Envelope) + len(snapshot.Response)
	decoded, err := a.loadHistoryBlocks(ctx, keys, nativeCompactionMaxSourceBytes-total)
	if err != nil {
		return nil, nil, false, err
	}
	unpack := func(refs [][]string) ([]json.RawMessage, error) {
		items := make([]json.RawMessage, 0, len(refs))
		for _, ids := range refs {
			size := 0
			for _, id := range ids {
				size += len(decoded[id])
				if size > nativeCompactionMaxSourceBytes-total {
					return nil, errors.New("expanded history exceeds 64 MiB")
				}
			}
			total += size
			var item []byte
			if len(ids) == 1 {
				item = decoded[ids[0]]
			} else {
				item = make([]byte, 0, size)
				for _, id := range ids {
					item = append(item, decoded[id]...)
				}
			}
			if !json.Valid(item) {
				return nil, errors.New("invalid archived history item")
			}
			items = append(items, item)
		}
		return items, nil
	}
	input, err := unpack(snapshot.Input)
	if err != nil {
		return nil, nil, false, err
	}
	var envelope map[string]json.RawMessage
	if err := json.Unmarshal(snapshot.Envelope, &envelope); err != nil {
		return nil, nil, false, err
	}
	if err := setResponseEnvelopeInput(envelope, input); err != nil {
		return nil, nil, false, err
	}
	body, err := json.Marshal(envelope)
	if err != nil {
		return nil, nil, false, err
	}
	if requestmedia.HasDiscarded(body) {
		return nil, nil, false, shared.ResponsesRecoveryError()
	}
	var response []byte
	if len(snapshot.Response) > 0 {
		output, err := unpack(snapshot.Output)
		if err != nil {
			return nil, nil, false, err
		}
		var value map[string]json.RawMessage
		if err := json.Unmarshal(snapshot.Response, &value); err != nil {
			return nil, nil, false, err
		}
		value["output"], err = json.Marshal(output)
		if err != nil {
			return nil, nil, false, err
		}
		response, err = json.Marshal(value)
		if err != nil {
			return nil, nil, false, err
		}
	}
	return body, response, true, nil
}

func historyResponseAlias(id string) string { return "response:" + historyDigest([]byte(id)) }

func historyChannelID(state *PersistenceState) int {
	if state != nil && state.CurrentCandidate != nil && state.CurrentCandidate.Channel != nil {
		return state.CurrentCandidate.Channel.ID
	}
	return 0
}

func historyWireAlias(id string, channelID int) string {
	return "wire:" + historyDigest(fmt.Appendf(nil, "%d:%s", channelID, id))
}

// A distinct immutable namespace prevents old flattened archives from being
// mistaken for canonical checkpoint windows after an upgrade.
func historyCheckpointWindowAlias(ref *remoteCompactionReference) string {
	return "checkpoint:" + historyDigest([]byte("window-v2:"+remoteCompactionCacheKey(ref)))
}

func historyCheckpointAlias(ref *remoteCompactionReference) string {
	if isLocalCompactionReference(ref) {
		return "checkpoint:" + historyDigest([]byte(ref.ID))
	}
	return "checkpoint:" + remoteCompactionCacheKey(ref)
}

func (a *remoteCompactionAdapter) archiveHistoryResponse(ctx context.Context, body, response []byte) error {
	if !a.unifiedHistoryEnabled() {
		return nil
	}
	if !responsesBodyCanContinue(gjson.ParseBytes(response)) {
		return nil
	}
	id := gjson.GetBytes(response, "id").String()
	if id == "" {
		return nil
	}
	state, err := historyState(ctx)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()
	hasCheckpoint := false
	for _, item := range gjson.GetBytes(response, "output").Array() {
		if item.Get("type").String() == remoteCompactionItemType || item.Get("type").String() == legacyRemoteCompactionSummaryType {
			hasCheckpoint = true
		}
	}
	// A local compaction executor first emits assistant text internally. Only
	// its final checkpoint is an authoritative output for downstream deltas.
	archivalBody := body
	if original, ok := ctx.Value(unifiedHistoryOriginKey{}).([]byte); ok && len(original) > 0 {
		archivalBody = original
	}
	if !hasCheckpoint && mayHaveHistoryCheckpoint(archivalBody) &&
		gjson.GetBytes(archivalBody, `input.#(type=="compaction_trigger")`).Exists() {
		return nil
	}
	// Persist the accepted provider window independently of the raw archive.
	// A same-channel reconnect must never expand private ancestor checkpoints.
	channelID := 0
	if attempt := shared.GetResponsesAttempt(ctx); attempt != nil {
		channelID = attempt.Origin().ChannelID
		if reader, ok := ctx.Value(nativeHistoryReaderContextKey{}).(nativeHistoryReader); ok {
			if err := a.rememberNativeHistoryOrigins(ctx, body, response, reader); err != nil {
				return err
			}
		}
	}
	if !hasCheckpoint && channelID > 0 {
		if saved, err := a.appendHistoryPair(ctx, id, body, archivalBody, response); saved || err != nil {
			return err
		}
	}
	wireState := *state
	if channelID != 0 {
		wireState.CurrentCandidate = &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{ID: channelID}}}
	}
	wire, wireErr := a.resolveRetainedContinuation(ctx, &remoteCompactionSource{body: body}, &wireState, true)
	if wireErr == nil {
		if hasCheckpoint {
			envelope, input, err := decodeResponsesInput(wire.body)
			if err != nil {
				return err
			}
			if len(input) > 0 && rawInputItemType(input[len(input)-1]) == remoteCompactionTriggerType {
				if err := setResponseEnvelopeInput(envelope, input[:len(input)-1]); err != nil {
					return err
				}
				wire.body, err = json.Marshal(envelope)
				if err != nil {
					return err
				}
			}
		}
		if err := a.saveHistorySnapshot(ctx, historyWireAlias(id, channelID), wire.body, response); err != nil {
			return err
		}
		if attempt := shared.GetResponsesAttempt(ctx); attempt != nil {
			if err := a.saveHistoryWindow(ctx, id, attempt.Origin()); err != nil {
				return err
			}
		}
	} else if !missingHistoryPredecessor(wireErr) {
		return wireErr
	}
	body = archivalBody
	source, err := a.resolveCompactionSourceContinuation(ctx, &remoteCompactionSource{body: body}, state)
	if err != nil {
		return err
	}
	if hasCheckpoint {
		envelope, input, err := decodeResponsesInput(source.body)
		if err != nil {
			return err
		}
		if len(input) > 0 && rawInputItemType(input[len(input)-1]) == remoteCompactionTriggerType {
			if err := setResponseEnvelopeInput(envelope, input[:len(input)-1]); err != nil {
				return err
			}
			source.body, err = json.Marshal(envelope)
			if err != nil {
				return err
			}
		}
	}
	return a.saveHistorySnapshot(ctx, historyResponseAlias(id), source.body, response)
}
