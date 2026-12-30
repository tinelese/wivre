package orchestrator

import (
	"bytes"
	"encoding/json"
	"fmt"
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
		other := contexts.WithProjectID(contexts.WithAPIKey(ctx, owner), owner.ProjectID)
		ok, err := a.appendHistoryPair(other, "after", next, raw, done)
		require.NoError(t, err)
		require.False(t, ok)
	}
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

	prior, found, err := a.loadHistoryManifest(ctx, historyWireAlias("before", channel))
	require.NoError(t, err)
	require.True(t, found)
	block := client.System.Query().Where(system.KeyHasSuffix(":" + prior.Input[1][0])).OnlyX(ctx)
	for _, remove := range []bool{false, true} {
		if remove {
			require.NoError(t, block.Update().SetDeletedAt(1234).Exec(ctx))
		} else {
			require.NoError(t, block.Update().SetValue("damaged").Exec(ctx))
		}
		saved, err = a.appendHistoryPair(ctx, "after", next, raw, done)
		require.Error(t, err)
		require.False(t, saved)
	}
}

func TestWivreHistoryAppendNormalFormAndBudget(t *testing.T) {
	id := "block:" + strings.Repeat("0", 64)
	header := json.RawMessage(`{"model":"synthetic"}`)
	for _, raw := range []string{
		`{"text": "<ok>"}`, `{"text":"\u00a0"}`, `{"type":"compaction"}`,
		`{"image_url":"[AxonHub: Base64 media discarded]"}`, `{"broken"`,
	} {
		items := historyAppendItems{map[string][]byte{id: []byte(raw)}, map[string]int{}}
		_, _, err := items.measure(header, "input", [][]string{{id}})
		require.ErrorIs(t, err, errMaterializeHistory)
	}
	item := []byte(`"` + strings.Repeat("a", historyBlockBytes-2) + `"`)
	items := historyAppendItems{map[string][]byte{id: item}, map[string]int{}}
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
}
