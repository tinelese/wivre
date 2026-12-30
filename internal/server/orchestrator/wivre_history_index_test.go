package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"
	"testing"

	entsql "entgo.io/ent/dialect/sql"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/system"
)

func testPagedHistory(t *testing.T, count int) ([]byte, []byte) {
	t.Helper()
	items := make([]json.RawMessage, count)
	for i := range items {
		items[i] = json.RawMessage(fmt.Sprintf(`{"role":"user","content":"entry %04d"}`, i))
	}
	items[1] = json.RawMessage(fmt.Sprintf(`{"role":"user","content":"%s"}`, strings.Repeat("image", 40<<10)))
	items[3] = items[2]
	payload, err := json.Marshal(items)
	require.NoError(t, err)
	return []byte(`{"input":` + string(payload) + `,"model":"synthetic"}`), []byte(`{"id":"response","output":[{"role":"assistant","content":"answer"}]}`)
}

func publishedHistoryIndex(t *testing.T, ctx context.Context, a *remoteCompactionAdapter, alias string) (string, unifiedHistorySnapshot) {
	t.Helper()
	read := func(key string, limit int) []byte {
		rows, err := a.systemService.LoadUnifiedHistory(ctx, []string{key})
		require.NoError(t, err)
		raw, err := a.openHistoryRecord(ctx, key, rows[key], limit)
		require.NoError(t, err)
		return raw
	}
	root := string(read(alias, 128))
	var snapshot unifiedHistorySnapshot
	require.NoError(t, json.Unmarshal(read(root, historyManifestLimit), &snapshot))
	return root, snapshot
}

func TestWivreHistoryPageRoundTrip(t *testing.T) {
	ctx, client, state, a := unifiedHistoryFixture(t)
	var first string
	for _, n := range []int{historyIndexItems - 1, historyIndexItems, historyIndexItems + 1, 2*historyIndexItems + 3} {
		alias := historyResponseAlias(fmt.Sprint(n))
		body, reply := testPagedHistory(t, n)
		require.NoError(t, a.saveHistorySnapshot(ctx, alias, body, reply))
		root, snapshot := publishedHistoryIndex(t, ctx, a, alias)
		require.Len(t, snapshot.Pages, n/historyIndexItems)
		if len(snapshot.Pages) > 0 {
			require.Equal(t, 2, snapshot.Version)
			if first == "" {
				first = snapshot.Pages[0]
			}
			require.Equal(t, first, snapshot.Pages[0])
			require.Len(t, snapshot.Input, n%historyIndexItems)
		} else {
			require.Equal(t, 1, snapshot.Version)
		}
		cold := newRemoteCompactionAdapter(nil, nil, a.systemService)
		input, output, ok, err := cold.loadHistorySnapshot(ctx, alias)
		require.NoError(t, err)
		require.True(t, ok)
		require.JSONEq(t, string(body), string(input))
		require.JSONEq(t, string(reply), string(output))
		require.NoError(t, a.saveHistorySnapshot(ctx, alias, body, reply))
		if len(snapshot.Pages) < 2 {
			continue
		}
		for _, owner := range []*ent.APIKey{
			{ID: state.APIKey.ID + 1, ProjectID: state.APIKey.ProjectID},
			{ID: state.APIKey.ID, ProjectID: state.APIKey.ProjectID + 1},
		} {
			other := contexts.WithProjectID(contexts.WithAPIKey(contexts.CloneRequestContext(ctx), owner), owner.ProjectID)
			_, _, found, err := a.loadHistorySnapshot(other, alias)
			require.NoError(t, err)
			require.False(t, found)
		}
		_, _, found, err := a.loadHistorySnapshot(ctx, alias)
		require.NoError(t, err)
		require.True(t, found, "foreign lookups must leave the original reader intact")
		snapshot.Pages[0], snapshot.Pages[1] = snapshot.Pages[1], snapshot.Pages[0]
		wrong, err := json.Marshal(snapshot)
		require.NoError(t, err)
		_, err = a.readHistoryIndex(ctx, root, wrong)
		require.ErrorContains(t, err, "digest mismatch")
		page := client.System.Query().Where(system.KeyHasSuffix(":" + first)).OnlyX(ctx)
		require.NoError(t, page.Update().SetValue("damaged").Exec(ctx))
		_, _, _, err = a.loadHistorySnapshot(ctx, alias)
		require.Error(t, err)
		require.NoError(t, client.System.DeleteOne(page).Exec(ctx))
		_, _, _, err = a.loadHistorySnapshot(ctx, alias)
		require.ErrorContains(t, err, "missing or expired")
	}
}

func TestWivreHistoryIndexExistingInlineRoot(t *testing.T) {
	ctx, client, _, a := unifiedHistoryFixture(t)
	body, reply := testPagedHistory(t, 2*historyIndexItems+1)
	alias := historyResponseAlias("paged")
	require.NoError(t, a.saveHistorySnapshot(ctx, alias, body, reply))
	root, index := publishedHistoryIndex(t, ctx, a, alias)
	pageIDs := index.Pages
	require.NoError(t, a.expandHistoryPages(ctx, &index))
	logical, err := json.Marshal(index)
	require.NoError(t, err)
	require.Equal(t, "snapshot:"+historyDigest(logical), root)

	// Recreate the exact v1 record and physically remove index pages.
	v1, err := a.sealHistoryRecord(ctx, root, logical)
	require.NoError(t, err)
	row := client.System.Query().Where(system.KeyHasSuffix(":" + root)).OnlyX(ctx)
	require.NoError(t, row.Update().SetValue(v1).Exec(ctx))
	for _, pageID := range pageIDs {
		page := client.System.Query().Where(system.KeyHasSuffix(":" + pageID)).OnlyX(ctx)
		_, err := client.Driver().(*entsql.Driver).DB().ExecContext(ctx, "DELETE FROM systems WHERE id = ?", page.ID)
		require.NoError(t, err)
	}
	before := client.System.Query().CountX(ctx)
	require.NoError(t, a.saveHistorySnapshot(ctx, alias, body, reply))
	require.NoError(t, a.saveHistorySnapshot(ctx, historyResponseAlias("other"), body, reply))
	require.Equal(t, before+1, client.System.Query().CountX(ctx), "only the additional alias should be created")
	actual, _, ok, err := a.loadHistorySnapshot(ctx, alias)
	require.NoError(t, err)
	require.True(t, ok)
	require.JSONEq(t, string(body), string(actual))
}

func TestWivreHistoryPageCompetingBranches(t *testing.T) {
	ctx, client, _, a := unifiedHistoryFixture(t)
	alias := historyResponseAlias("branch")
	left, reply := testPagedHistory(t, 2*historyIndexItems+1)
	right := bytes.Replace(left, []byte("entry 0000"), []byte("other root"), 1)
	start, result := make(chan struct{}), make(chan error, 2)
	for _, input := range [][]byte{left, right} {
		go func() {
			<-start
			result <- a.saveHistorySnapshot(ctx, alias, input, reply)
		}()
	}
	close(start)
	one, two := <-result, <-result
	if one != nil {
		one, two = two, one
	}
	require.NoError(t, one)
	require.ErrorContains(t, two, "different immutable version")
	got, _, ok, err := a.loadHistorySnapshot(ctx, alias)
	require.NoError(t, err)
	require.True(t, ok)
	require.True(t, bytes.Contains(got, []byte("entry 0000")) != bytes.Contains(got, []byte("other root")))
	require.Equal(t, 1, client.System.Query().Where(system.KeyContains(":snapshot:")).CountX(ctx))
}

func TestWivreHistoryPageLimitsAndAliases(t *testing.T) {
	ctx, _, _, a := unifiedHistoryFixture(t)
	item := []string{"block:" + strings.Repeat("a", 64)}
	snapshot := unifiedHistorySnapshot{Version: 1, Envelope: json.RawMessage("{}")}
	for range historyIndexItems {
		snapshot.Input = append(snapshot.Input, item)
	}
	logical, err := json.Marshal(snapshot)
	require.NoError(t, err)
	_, pages, err := indexHistorySnapshot(snapshot, logical, 65534, historyIndexItems)
	require.NoError(t, err)
	require.Empty(t, pages)
	snapshot.Input[0] = make([]string, 1100)
	for i := range snapshot.Input[0] {
		snapshot.Input[0][i] = item[0]
	}
	large, err := json.Marshal(snapshot)
	require.NoError(t, err)
	encoded, pages, err := indexHistorySnapshot(snapshot, large, 1, historyIndexItems)
	require.NoError(t, err)
	require.Empty(t, pages)
	require.Equal(t, large, encoded)
	for _, invalid := range [][]string{nil, {"response:" + strings.Repeat("a", 64)}, make([]string, 65536/historyIndexItems+1)} {
		require.Error(t, a.expandHistoryPages(ctx, &unifiedHistorySnapshot{Version: 2, Pages: invalid}))
	}
}

func TestWivreHistoryLargeInputViews(t *testing.T) {
	image := strings.Repeat("a", historyBlockBytes)
	for _, input := range []string{
		`[ {"image": "` + image + `"}, 1.234567890123456789, "text",null ]`,
		`[{"a":1,"a":"` + image + `"}]`,
		`[{"x":"` + image + `"} ] [false]`,
		`["` + image + `"`,
		`"` + image + `"`,
	} {
		want, err := decodeResponseItems([]byte(input))
		items, got := historyInputItems([]byte(input))
		if err != nil {
			require.Error(t, got)
			continue
		}
		require.NoError(t, got)
		require.Equal(t, want, items)
	}
}

// Evaluate page boundaries against the actual 824 v1 indexes from the old
// build. Count encrypted record bytes once per unique page. Existing data
// blocks, alias records and SQL page overhead are excluded from this sweep.
func TestWivreHistoryIndexSweep(t *testing.T) {
	path, report := os.Getenv("WIVRE_RESTORE_DB"), os.Getenv("WIVRE_INDEX_REPORT")
	if path == "" || report == "" {
		return
	}
	ctx, adapter, _ := openWivreArchiveFixture(t, path)
	rows, err := ent.FromContext(ctx).System.Query().Where(system.KeyContains(":snapshot:")).All(ctx)
	require.NoError(t, err)
	require.Len(t, rows, 824)
	type estimate struct {
		Items      int
		Records    int
		Pages      int
		References int
		Bytes      int
	}
	var results []estimate
	for _, width := range []int{0, 8, 16, 24, 32, 48, 64, 96} {
		seen := make(map[string]bool)
		metrics := estimate{Items: width, Records: len(rows)}
		for _, row := range rows {
			if width == 0 {
				metrics.Bytes += len(row.Value)
				continue
			}
			key := row.Key[strings.LastIndex(row.Key, "snapshot:"):]
			logical, err := adapter.openHistoryRecord(ctx, key, row.Value, historyManifestLimit)
			require.NoError(t, err)
			snapshot, err := adapter.readHistoryIndex(ctx, key, logical)
			require.NoError(t, err)
			require.Equal(t, 1, snapshot.Version)
			index, pages, err := indexHistorySnapshot(snapshot, logical, len(snapshot.Input)+len(snapshot.Output), width)
			require.NoError(t, err)
			if len(pages) > 0 {
				metrics.References += len(snapshot.Input) / width
			}
			sealed, err := adapter.sealHistoryRecord(ctx, key, index)
			require.NoError(t, err)
			metrics.Bytes += len(sealed)
			for pageKey, page := range pages {
				if !seen[pageKey] {
					data, err := adapter.sealHistoryRecord(ctx, pageKey, page)
					require.NoError(t, err)
					metrics.Bytes += len(data)
					seen[pageKey] = true
				}
			}
		}
		metrics.Pages = len(seen)
		results = append(results, metrics)
	}
	raw, err := json.MarshalIndent(results, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(report, raw, 0o600))
}

func TestWivreSnapshotReaderBatchesAndBounds(t *testing.T) {
	ctx, _, _, a := unifiedHistoryFixture(t)
	var keys []string
	data, sealed := make(map[string][]byte), make(map[string]string)
	size := 0
	for i := range 261 {
		body := []byte(fmt.Sprintf("entry-%04d/%s", i, strings.Repeat("body", i%81)))
		key := "block:" + historyDigest(body)
		value, err := a.sealHistoryRecord(ctx, key, body)
		require.NoError(t, err)
		data[key], sealed[key] = body, value
		keys = append(keys, key)
		size += len(body)
	}
	require.NoError(t, a.systemService.SaveUnifiedHistory(ctx, sealed))
	decoded, err := a.loadHistoryBlocks(ctx, append(keys, keys...), size)
	require.NoError(t, err)
	require.Equal(t, data, decoded)
	_, err = a.loadHistoryBlocks(ctx, keys, size-1)
	require.ErrorContains(t, err, "oversized")
	reader, err := a.historyReader(ctx, historyBlockBytes)
	require.NoError(t, err)
	defer reader.decoder.Close()
	_, err = reader.read(keys[0], sealed[keys[1]])
	require.Error(t, err)
	_, err = reader.read(keys[0], sealed[keys[0]])
	require.NoError(t, err)
}
