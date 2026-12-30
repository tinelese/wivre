// Share immutable chunk boundaries and hashes between one stored request
// and its next execution. Each owner still acquires its own database locks,
// resolves current block IDs and writes a separate set of GC references.
package biz

import (
	"bytes"
	"context"
	"slices"
	"sync/atomic"

	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/llm/httpclient"
)

type requestBlockIndex struct {
	digest   string
	hashes   []string
	unique   []string
	position map[string]int
}

// Finish CPU-only work before starting the owner's write transaction.
func indexRequestBlocks(blocks [][]byte, digest string) *requestBlockIndex {
	index := &requestBlockIndex{
		digest:   digest,
		hashes:   make([]string, len(blocks)),
		position: make(map[string]int, len(blocks)),
	}
	for i, block := range blocks {
		key := requestBodyHash(block)
		index.hashes[i] = key
		index.position[key] = i
	}
	index.unique = make([]string, 0, len(index.position))
	for hash := range index.position {
		index.unique = append(index.unique, hash)
	}
	// All writers acquire overlapping chunk locks in the same order.
	slices.Sort(index.unique)
	return index
}

type requestIndexKey struct{}

type committedRequestIndex struct {
	projectID, requestID, storageID int
	size                           int
	discardMedia                   bool
	lengths                        []int
	layout                         ChunkedRequestBody
}

// WithRequestBodyIndex creates a one-use slot for large inbound requests.
// The slot contains no body slices, cached database IDs or cross-request state.
func WithRequestBodyIndex(ctx context.Context, raw *httpclient.Request) context.Context {
	if raw == nil || max(len(raw.JSONBody), len(raw.Body)) < requestBodyChunkThreshold {
		return ctx
	}
	return context.WithValue(ctx, requestIndexKey{}, new(atomic.Pointer[committedRequestIndex]))
}

func retainRequestIndex(ctx context.Context, owner *ent.Request, plan *ChunkedRequestBody, size int, policy *StoragePolicy) {
	slot, _ := ctx.Value(requestIndexKey{}).(*atomic.Pointer[committedRequestIndex])
	if slot == nil || plan == nil || plan.index == nil {
		return
	}
	record := &committedRequestIndex{
		projectID: owner.ProjectID, requestID: owner.ID, storageID: owner.DataStorageID,
		size: size, discardMedia: policy.DiscardBase64Media, lengths: make([]int, len(plan.chunks)), layout: *plan,
	}
	record.layout.chunks = nil
	record.layout.Manifest = bytes.Clone(plan.Manifest)
	for i, section := range plan.chunks {
		record.lengths[i] = len(section)
	}
	slot.Store(record)
}

// Only the digest of the complete post-policy payload authorizes reuse.
// Changed envelopes, outbound overrides and policy changes take the ordinary
// path. Nothing in the index relies on the first owner surviving cleanup.
func (s *SystemService) planRequestWrite(ctx context.Context, body []byte, policy *StoragePolicy, parent *ent.Request) *ChunkedRequestBody {
	slot, _ := ctx.Value(requestIndexKey{}).(*atomic.Pointer[committedRequestIndex])
	if parent != nil && slot != nil {
		record := slot.Swap(nil)
		if record != nil && parent.RequestBodyChunked && parent.ID == record.requestID &&
			parent.ProjectID == record.projectID && record.storageID == parent.DataStorageID &&
			len(body) == record.size && record.discardMedia == policy.DiscardBase64Media &&
			record.layout.compress == s.RequestBodyZstdEnabled(policy) &&
			record.layout.compressionLevel == s.RequestBodyZstdLevel(policy) &&
			record.layout.skipSmall == (policy.OptimizationMode == StorageOptimizationSpeed) &&
			bytes.Equal(record.layout.Manifest, parent.RequestBody) && requestBodyHash(body) == record.layout.index.digest {
			plan := record.layout
			plan.chunks = make([][]byte, len(record.lengths))
			pos := 0
			for i, size := range record.lengths {
				end := pos + size
				plan.chunks[i] = body[pos:end:end]
				pos = end
			}
			return &plan
		}
	}
	if len(body) < requestBodyChunkThreshold || !gjson.ValidBytes(body) {
		return nil
	}
	return s.planStoredRequest(body, policy)
}
