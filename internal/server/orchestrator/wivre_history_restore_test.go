package orchestrator

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	_ "github.com/tinelese/wivre/internal/pkg/sqlite"
	"github.com/tinelese/wivre/internal/server/biz"
)

// Compiled against both sides of the hosted comparison. This process has
// never seen a live socket or session. Read only the synthetic database
// written by TestWivreMediaLoop, without migrating it or issuing requests.
func TestWivreArchiveColdRead(t *testing.T) {
	path, report := os.Getenv("WIVRE_RESTORE_DB"), os.Getenv("WIVRE_RESTORE_REPORT")
	if path == "" || report == "" {
		return
	}
	ctx, adapter, channel := openWivreArchiveFixture(t, path)

	var reads, allocations []int64
	h := sha256.New()
	var rawBytes int64
	rounds := 412
	if os.Getenv("WIVRE_LOOP_SCALE") == "probe" {
		rounds = 9
	}
	for turn := 1; turn <= rounds; turn++ {
		id := fmt.Sprintf("resp_%02d", turn)
		for _, alias := range []string{historyWireAlias(id, channel), historyResponseAlias(id)} {
			var before, after runtime.MemStats
			runtime.ReadMemStats(&before)
			start := time.Now()
			request, response, found, err := adapter.loadHistorySnapshot(ctx, alias)
			elapsed := time.Since(start)
			runtime.ReadMemStats(&after)
			require.NoError(t, err)
			require.True(t, found, "missing archive at turn %d", turn)
			require.Equal(t, id, gjson.GetBytes(response, "id").String())
			require.False(t, gjson.GetBytes(request, "previous_response_id").Exists())
			input := gjson.GetBytes(request, "input")
			output := gjson.GetBytes(response, "output")
			require.True(t, input.IsArray() && output.IsArray())
			require.True(t, strings.Contains(input.Raw, fmt.Sprintf("next-%03d", turn)), "missing input at turn %d", turn)
			require.True(t, strings.Contains(output.Raw, fmt.Sprintf("ok-%02d", turn)), "missing output at turn %d", turn)
			// Both roles are checked independently and in order. Ignore any
			// unrelated, time-dependent transport headers outside these arrays.
			fmt.Fprintf(h, "%s/%d/", id, len(input.Raw))
			_, _ = io.WriteString(h, input.Raw)
			fmt.Fprintf(h, "/%d/", len(output.Raw))
			_, _ = io.WriteString(h, output.Raw)
			rawBytes += int64(len(input.Raw) + len(output.Raw))
			reads = append(reads, elapsed.Microseconds())
			allocations = append(allocations, int64(after.TotalAlloc-before.TotalAlloc))
		}
	}
	result, err := json.MarshalIndent(map[string]any{
		"snapshots": len(reads), "logicalBytes": rawBytes, "inputOutputSHA256": fmt.Sprintf("%x", h.Sum(nil)),
		"readUS": reads, "allocBytes": allocations,
	}, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(report, result, 0o600))
}

func openWivreArchiveFixture(t *testing.T, path string) (context.Context, *remoteCompactionAdapter, int) {
	t.Helper()
	client, err := ent.Open("sqlite3", "file:"+filepath.ToSlash(path)+"?mode=ro&_pragma=query_only(1)")
	require.NoError(t, err)
	t.Cleanup(func() { require.NoError(t, client.Close()) })
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	project, err := client.Project.Query().OnlyID(ctx)
	require.NoError(t, err)
	channel, err := client.Channel.Query().OnlyID(ctx)
	require.NoError(t, err)
	ctx = contexts.WithAPIKey(contexts.WithProjectID(ctx, project), &ent.APIKey{ID: 101, ProjectID: project})
	service := biz.NewSystemService(biz.SystemServiceParams{Ent: client})
	adapter := newRemoteCompactionAdapter(nil, nil, service)
	return ctx, adapter, channel
}
