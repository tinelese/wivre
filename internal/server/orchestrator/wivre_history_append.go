package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/llm/requestmedia"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

// Append only to an exact pair of completed, owner-scoped predecessors.
// The provider window and the original history can have different item
// IDs, headers and output. Share verified blocks, never the two manifests.
// A false result without an error selects the ordinary materializing path.
func (a *remoteCompactionAdapter) appendHistoryPair(ctx context.Context, id string, wire, original, response []byte) (bool, error) {
	if err := ctx.Err(); err != nil {
		return false, err
	}
	if len(wire) > historyBlockBytes || len(original) > historyBlockBytes || len(response) > historyBlockBytes {
		return false, nil
	}
	previous := gjson.GetBytes(wire, "previous_response_id").String()
	if previous == "" || previous == id || gjson.GetBytes(original, "previous_response_id").String() != previous ||
		gjson.GetBytes(response, "status").String() != "completed" ||
		mayHaveHistoryCheckpoint(wire) || mayHaveHistoryCheckpoint(original) || mayHaveHistoryCheckpoint(response) {
		return false, nil
	}
	attempt := shared.GetResponsesAttempt(ctx)
	if attempt == nil {
		return false, nil
	}
	policy, err := a.systemService.StoragePolicy(ctx)
	if err != nil || policy.DiscardBase64Media {
		return false, err
	}
	// No writes during preflight. If the combined read cannot be verified,
	// let the ordinary resolver check each view independently. A corrupt
	// original must still report an error, but must not cost us a valid
	// provider window. Never start a second read on cancellation.
	origin := attempt.Origin()
	window, found, err := a.loadHistoryOrigin(ctx, previous)
	if err != nil || !found || window.Origin != historyProviderOrigin(origin) {
		return false, ctx.Err()
	}
	var prior [2]unifiedHistorySnapshot
	var keys []string
	for i, alias := range []string{window.Alias, historyResponseAlias(previous)} {
		prior[i], found, err = a.loadHistoryManifest(ctx, alias)
		if err != nil || !found {
			return false, ctx.Err()
		}
		if gjson.GetBytes(prior[i].Response, "id").String() != previous ||
			gjson.GetBytes(prior[i].Response, "status").String() != "completed" ||
			gjson.GetBytes(prior[i].Envelope, "previous_response_id").Exists() {
			return false, nil
		}
		keys = append(keys, prior[i].contentKeys()...)
	}

	// One synchronous operation, one owner, no data retained across turns.
	// Do not broaden the reader budget for disjoint windows.
	verified, err := a.loadHistoryBlocks(ctx, keys, nativeCompactionMaxSourceBytes)
	if err != nil {
		return false, ctx.Err()
	}
	items := historyAppendItems{blocks: verified, sizes: make(map[string]int)}
	var pair [2]unifiedHistorySnapshot
	var blocks [2]map[string][]byte
	for i, delta := range [][]byte{wire, original} {
		pair[i], blocks[i], err = items.extend(prior[i], delta, response)
		if err != nil {
			return false, ctx.Err()
		}
	}
	policy, err = a.systemService.StoragePolicy(ctx)
	if err != nil || policy.DiscardBase64Media {
		return false, err
	}
	if err := a.publishHistorySnapshot(ctx, historyWireAlias(id, origin.ChannelID), pair[0], blocks[0]); err != nil {
		return false, err
	}
	if err := a.saveHistoryWindow(ctx, id, origin); err != nil {
		return false, err
	}
	return true, a.finishHistoryAppend(ctx, id, original, response, pair[1], blocks[1])
}

// The provider window is already committed. Recheck the storage setting
// before publishing the independent original, just as saveHistorySnapshot
// does. If it changed, materialize and filter only this second view.
func (a *remoteCompactionAdapter) finishHistoryAppend(ctx context.Context, id string, delta, response []byte, snapshot unifiedHistorySnapshot, blocks map[string][]byte) error {
	policy, err := a.systemService.StoragePolicy(ctx)
	if err != nil {
		return err
	}
	if !policy.DiscardBase64Media {
		return a.publishHistorySnapshot(ctx, historyResponseAlias(id), snapshot, blocks)
	}
	state, err := historyState(ctx)
	if err != nil {
		return err
	}
	source, err := a.resolveCompactionSourceContinuation(ctx, &remoteCompactionSource{body: delta}, state)
	if err != nil {
		return err
	}
	return a.saveHistorySnapshot(ctx, historyResponseAlias(id), source.body, response)
}

var errMaterializeHistory = errors.New("history requires full re-encoding")

type historyAppendItems struct {
	blocks  map[string][]byte
	sizes   map[string]int
	scratch []byte
}

// Project the exact length produced by the ordinary array marshal. Charge
// each occurrence, even if a block or a whole item appears many times.
func (a *historyAppendItems) measure(header []byte, field string, refs [][]string) (int, int, error) {
	var object map[string]json.RawMessage
	if json.Unmarshal(header, &object) != nil || object == nil ||
		mayHaveHistoryCheckpoint(header) || requestmedia.HasDiscarded(header) {
		return 0, 0, errMaterializeHistory
	}
	object[field] = json.RawMessage("[]")
	empty, err := json.Marshal(object)
	if err != nil {
		return 0, 0, err
	}
	length := len(empty) + max(0, len(refs)-1)
	total := 0
	for _, ids := range refs {
		// All keys have been authenticated and verified as block: + 64 hex
		// characters, so the ordered concatenation is unambiguous.
		key := strings.Join(ids, "")
		size, checked := a.sizes[key]
		if !checked {
			for i, id := range ids {
				part := a.blocks[id]
				if len(part) == 0 || i+1 < len(ids) && len(part) != historyBlockBytes {
					return 0, 0, errMaterializeHistory
				}
				size += len(part)
				if size > nativeCompactionMaxSourceBytes-length-total {
					return 0, 0, errMaterializeHistory
				}
			}
			if len(ids) == 0 {
				return 0, 0, errMaterializeHistory
			}
			raw := a.blocks[ids[0]]
			if len(ids) > 1 {
				// Used only for the normal-form check. The manifest and
				// publication always refer to the original, separate blocks.
				if cap(a.scratch) < size {
					a.scratch = make([]byte, 0, size)
				}
				raw = a.scratch[:0]
				for _, id := range ids {
					raw = append(raw, a.blocks[id]...)
				}
			}
			// An older record may contain insignificant spaces or unescaped
			// HTML. It is reusable only when its exact bytes survive encoding.
			canonical, err := json.Marshal(json.RawMessage(raw))
			if err != nil || !bytes.Equal(canonical, raw) || mayHaveHistoryCheckpoint(raw) ||
				bytes.Contains(raw, []byte(requestmedia.Marker)) {
				return 0, 0, errMaterializeHistory
			}
			a.sizes[key] = size
		}
		total += size
		if total > nativeCompactionMaxSourceBytes-length {
			return 0, 0, errMaterializeHistory
		}
	}
	return length + total, total, nil
}

func (a *historyAppendItems) extend(prior unifiedHistorySnapshot, delta, response []byte) (unifiedHistorySnapshot, map[string][]byte, error) {
	var none unifiedHistorySnapshot
	oldThread := shared.ReadCodexRequestMetadata(nil, prior.Envelope).ThreadID
	thread := shared.ReadCodexRequestMetadata(nil, delta).ThreadID
	model := gjson.GetBytes(delta, "model").String()
	if oldThread != thread || model == "" || model != gjson.GetBytes(prior.Envelope, "model").String() {
		return none, nil, errMaterializeHistory
	}
	inSize, inBytes, err := a.measure(prior.Envelope, "input", prior.Input)
	if err != nil {
		return none, nil, err
	}
	outSize, outBytes, err := a.measure(prior.Response, "output", prior.Output)
	if err != nil {
		return none, nil, err
	}
	if len(delta)+inSize+outSize > nativeCompactionMaxSourceBytes {
		return none, nil, errMaterializeHistory
	}
	envelope, input, err := decodeResponsesInput(delta)
	if err != nil || len(input) == 0 {
		return none, nil, errMaterializeHistory
	}
	delete(envelope, "previous_response_id")
	if err := setResponseEnvelopeInput(envelope, input); err != nil {
		return none, nil, err
	}
	body, err := json.Marshal(envelope)
	if err != nil {
		return none, nil, err
	}
	// Every prefix item contributes one comma before the nonempty delta.
	count := len(prior.Input) + len(prior.Output)
	if len(body)+inBytes+outBytes+count+len(response) > nativeCompactionMaxSourceBytes {
		return none, nil, errMaterializeHistory
	}
	next, blocks, err := packHistorySnapshot(body, response)
	if err != nil {
		return none, nil, err
	}
	next.Input = slices.Concat(prior.Input, prior.Output, next.Input)
	// Pass precisely this view's blocks to the publication transaction. It
	// rechecks soft deletes and can restore a concurrently vanished block.
	for _, key := range prior.contentKeys() {
		blocks[key] = a.blocks[key]
	}
	return next, blocks, nil
}
