package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"math/rand"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/system"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

func TestWivreHistoryAppend(t *testing.T) {
	ctx, client, state, a := unifiedHistoryFixture(t)
	channel := historyChannelID(state)
	origin := shared.ResponsesOrigin{ChannelID: channel, Model: "synthetic", Format: "openai/responses-ws", Endpoint: "wss://example.invalid", Auth: "fixture"}
	attempt := &shared.ResponsesAttempt{}
	attempt.SetOrigin(origin)
	ctx = shared.WithResponsesAttempt(ctx, attempt)
	accepted := []byte(`{"id":"before","status":"completed","output":[{"type":"function_call","call_id":"c1","name":"run","arguments":"{}"}]}`)
	body, _ := testPagedHistory(t, 2*historyIndexItems+4)
	original := bytes.Replace(body, []byte("entry 0000"), []byte("original history"), 1)
	require.NoError(t, a.saveHistorySnapshot(ctx, historyWireAlias("before", channel), body, accepted))
	require.NoError(t, a.saveHistorySnapshot(ctx, historyResponseAlias("before"), original, accepted))
	require.NoError(t, a.saveHistoryWindow(ctx, "before", origin))
	next := []byte(`{"previous_response_id":"before","model":"synthetic","input":[{"type":"function_call_output","call_id":"c1","output":"new & final"}]}`)
	raw := bytes.Replace(next, []byte("new & final"), []byte("original reply"), 1)
	done := []byte(`{"id":"after","status":"completed","output":[{"type":"message","role":"assistant","content":"ok"}]}`)
	for _, owner := range []*ent.APIKey{
		{ID: state.APIKey.ID + 1, ProjectID: state.APIKey.ProjectID},
		{ID: state.APIKey.ID, ProjectID: state.APIKey.ProjectID + 1},
	} {
		other := contexts.WithProjectID(contexts.WithAPIKey(contexts.CloneRequestContext(ctx), owner), owner.ProjectID)
		ok, err := a.appendHistoryPair(other, "after", next, raw, done)
		require.NoError(t, err)
		require.False(t, ok)
	}
	active, err := historyState(ctx)
	require.NoError(t, err)
	require.Equal(t, state.APIKey.ID, active.APIKey.ID)
	require.Equal(t, state.APIKey.ProjectID, active.APIKey.ProjectID)
	for _, rejected := range [][]byte{
		bytes.Replace(next, []byte("synthetic"), []byte("other"), 1),
		bytes.Replace(next, []byte("new & final"), []byte("compaction_trigger"), 1),
		bytes.Replace(next, []byte(`"model"`), []byte(`"client_metadata":{"thread_id":"other"},"model"`), 1),
	} {
		saved, err := a.appendHistoryPair(ctx, "after", rejected, raw, done)
		require.NoError(t, err)
		require.False(t, saved)
	}
	altered := origin
	altered.Auth = "other"
	attempt.SetOrigin(altered)
	saved, err := a.appendHistoryPair(ctx, "after", next, raw, done)
	require.NoError(t, err)
	require.False(t, saved)
	attempt.SetOrigin(origin)
	policy := &biz.StoragePolicy{StoreRequestBody: true, StoreResponseBody: true, DiscardBase64Media: true}
	require.NoError(t, a.systemService.SetStoragePolicy(ctx, policy))
	saved, err = a.appendHistoryPair(ctx, "after", next, raw, done)
	require.NoError(t, err)
	require.False(t, saved)
	policy.DiscardBase64Media = false
	require.NoError(t, a.systemService.SetStoragePolicy(ctx, policy))

	saved, err = a.appendHistoryPair(ctx, "after", next, raw, done)
	require.NoError(t, err)
	require.True(t, saved)
	// Derive independent roots through the general materializing resolver.
	for _, wire := range []bool{true, false} {
		delta, alias := raw, historyResponseAlias("after")
		if wire {
			delta, alias = next, historyWireAlias("after", channel)
		}
		want, err := a.resolveRetainedContinuation(ctx, &remoteCompactionSource{body: delta}, state, wire)
		require.NoError(t, err)
		control := historyResponseAlias(fmt.Sprint("control-", wire))
		require.NoError(t, a.saveHistorySnapshot(ctx, control, want.body, done))
		root, _ := publishedHistoryIndex(t, ctx, a, alias)
		expected, _ := publishedHistoryIndex(t, ctx, a, control)
		require.Equal(t, expected, root)
		got, result, found, err := a.loadHistorySnapshot(ctx, alias)
		require.NoError(t, err)
		require.True(t, found)
		require.Equal(t, want.body, got)
		require.JSONEq(t, string(done), string(result))
	}
	// A live alias must not redirect to a different immutable branch.
	before := client.System.Query().CountX(ctx)
	saved, err = a.appendHistoryPair(ctx, "after", bytes.Replace(next, []byte("new"), []byte("other"), 1), raw, done)
	require.ErrorContains(t, err, "different immutable version")
	require.False(t, saved)
	require.Equal(t, before, client.System.Query().CountX(ctx))

	cancelled, cancel := context.WithCancel(ctx)
	cancel()
	_, err = a.appendHistoryPair(cancelled, "after", next, raw, done)
	require.ErrorIs(t, err, context.Canceled)

	ctx = withUnifiedHistoryOrigin(ctx, raw)
	prior, found, err := a.loadHistoryManifest(ctx, historyResponseAlias("before"))
	require.NoError(t, err)
	require.True(t, found)
	unique := client.System.Query().Where(system.KeyHasSuffix(":" + prior.Input[0][0])).OnlyX(ctx)
	sharedBlock := client.System.Query().Where(system.KeyHasSuffix(":" + prior.Input[1][0])).OnlyX(ctx)
	for _, remove := range []bool{false, true} {
		for _, both := range []bool{false, true} {
			block := unique
			if both {
				block = sharedBlock
			}
			if remove {
				require.NoError(t, block.Update().SetDeletedAt(1234).Exec(ctx))
			} else {
				require.NoError(t, block.Update().SetValue("damaged").Exec(ctx))
			}
			id := fmt.Sprintf("damage-%t-%t", remove, both)
			reply := bytes.Replace(done, []byte("after"), []byte(id), 1)
			require.Error(t, a.archiveHistoryResponse(ctx, next, reply))
			cold := newRemoteCompactionAdapter(nil, nil, a.systemService)
			wire, got, _, found, err := cold.loadHistoryWindow(ctx, id)
			require.NoError(t, err)
			require.Equal(t, !both, found)
			if !both {
				require.Contains(t, string(wire), "entry 0000")
				require.JSONEq(t, string(reply), string(got))
			}
			for _, alias := range []string{historyResponseAlias(id), historyWireAlias(id, channel)} {
				_, found, err := cold.loadHistoryManifest(ctx, alias)
				require.NoError(t, err)
				require.Equal(t, !both && alias == historyWireAlias(id, channel), found)
			}
			if !remove {
				require.NoError(t, block.Update().SetValue(block.Value).Exec(ctx))
			}
		}
	}
}

func TestWivreHistoryAppendStoragePolicyChangesBetweenViews(t *testing.T) {
	ctx, _, state, a := unifiedHistoryFixture(t)
	origin := shared.ResponsesOrigin{ChannelID: historyChannelID(state), Endpoint: "wss://example.invalid", Auth: "fixture", Model: "synthetic"}
	body := []byte(`{"model":"synthetic","input":[{"role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,YWJj"}]}]}`)
	reply := []byte(`{"id":"start","status":"completed","output":[]}`)
	delta := []byte(`{"model":"synthetic","previous_response_id":"start","input":[{"role":"user","content":"keep"}]}`)
	done := []byte(`{"id":"end","status":"completed","output":[]}`)
	require.NoError(t, a.saveHistorySnapshot(ctx, historyResponseAlias("start"), body, reply))
	source, err := a.resolveCompactionSourceContinuation(ctx, &remoteCompactionSource{body: delta}, state)
	require.NoError(t, err)
	snapshot, blocks, err := packHistorySnapshot(source.body, done)
	require.NoError(t, err)
	require.NoError(t, a.saveHistorySnapshot(ctx, historyWireAlias("end", origin.ChannelID), source.body, done))
	require.NoError(t, a.saveHistoryWindow(ctx, "end", origin))

	require.NoError(t, a.systemService.SetStoragePolicy(ctx, &biz.StoragePolicy{StoreRequestBody: true, StoreResponseBody: true, DiscardBase64Media: true}))
	require.NoError(t, a.finishHistoryAppend(ctx, "end", delta, done, snapshot, blocks))
	cold := newRemoteCompactionAdapter(nil, nil, a.systemService)
	wire, _, _, found, err := cold.loadHistoryWindow(ctx, "end")
	require.NoError(t, err)
	require.True(t, found)
	require.Equal(t, source.body, wire)
	_, _, _, err = cold.loadHistorySnapshot(ctx, historyResponseAlias("end"))
	require.ErrorIs(t, err, shared.ErrResponsesContinuationUnavailable)
	require.NoError(t, a.saveHistorySnapshot(ctx, historyResponseAlias("filtered"), source.body, done))
	root, _ := publishedHistoryIndex(t, ctx, cold, historyResponseAlias("end"))
	want, _ := publishedHistoryIndex(t, ctx, cold, historyResponseAlias("filtered"))
	require.Equal(t, want, root)
}

func TestWivreHistoryAppendNormalFormAndBudget(t *testing.T) {
	id := "block:" + strings.Repeat("0", 64)
	header := json.RawMessage(`{"model":"synthetic"}`)
	for _, raw := range []string{
		`{"text": "<ok>"}`, `{"text":"\u00a0"}`, `{"type":"compaction"}`,
		`{"image_url":"[AxonHub: Base64 media discarded]"}`, `{"broken"`,
	} {
		items := historyAppendItems{blocks: map[string][]byte{id: []byte(raw)}, sizes: map[string]int{}}
		_, _, err := items.measure(header, "input", [][]string{{id}})
		require.ErrorIs(t, err, errMaterializeHistory)
	}
	item := []byte(`"` + strings.Repeat("a", historyBlockBytes-2) + `"`)
	items := historyAppendItems{blocks: map[string][]byte{id: item}, sizes: map[string]int{}}
	refs := make([][]string, nativeCompactionMaxSourceBytes/historyBlockBytes)
	for i := range refs {
		refs[i] = []string{id}
	}
	_, _, err := items.measure(header, "input", refs)
	require.ErrorIs(t, err, errMaterializeHistory)
	n, bytesRead, err := items.measure(header, "input", refs[:2])
	require.NoError(t, err)
	require.Equal(t, 2*historyBlockBytes, bytesRead)
	require.Equal(t, len(`{"input":[],"model":"synthetic"}`)+1+bytesRead, n)

	// Fill the final reference exactly, counting every comma and header.
	prefix, _, err := items.measure(header, "input", refs[:len(refs)-1])
	require.NoError(t, err)
	for _, extra := range []int{0, 1} {
		last := "block:" + strings.Repeat(fmt.Sprint(extra+1), 64)
		refs[len(refs)-1] = []string{last}
		items.blocks[last] = []byte(`"` + strings.Repeat("b", nativeCompactionMaxSourceBytes-prefix-3+extra) + `"`)
		size, _, err := items.measure(header, "input", refs)
		if extra == 0 {
			require.NoError(t, err)
			require.Equal(t, nativeCompactionMaxSourceBytes, size)
		} else {
			require.ErrorIs(t, err, errMaterializeHistory)
		}
	}
}

func TestWivreHistoryAppendReaderOwnsDecodedBlocks(t *testing.T) {
	ctx, _, _, a := unifiedHistoryFixture(t)
	reader, err := a.historyReader(ctx, historyBlockBytes)
	require.NoError(t, err)
	defer reader.decoder.Close()

	random := rand.New(rand.NewSource(26008))
	keep := make([]byte, historyBlockBytes)
	_, _ = random.Read(keep)
	first := "block:" + historyDigest(keep)
	stored, err := a.sealHistoryRecord(ctx, first, keep)
	require.NoError(t, err)
	retained, err := reader.read(first, stored)
	require.NoError(t, err)
	require.Equal(t, keep, retained)
	// A full, incompressible block is followed by short and mixed blocks,
	// a malformed envelope and a failed identity check in the same reader.
	slot := &reader.scratch.payload[0]
	for i := range 24 {
		other := make([]byte, historyBlockBytes/2-i)
		_, _ = random.Read(other)
		key := "block:" + historyDigest(other)
		entry, err := a.sealHistoryRecord(ctx, key, other)
		require.NoError(t, err)
		_, err = reader.read(key, nativeCompactionBinaryPrefix+"!")
		require.Error(t, err)
		_, err = reader.read(key, stored)
		require.Error(t, err)
		next, err := reader.read(key, entry)
		require.NoError(t, err)
		require.Equal(t, other, next)
		require.Same(t, slot, &reader.scratch.payload[0])
		require.Equal(t, keep, retained)
	}
	clear(reader.scratch.payload)
	require.Equal(t, keep, retained)
}
