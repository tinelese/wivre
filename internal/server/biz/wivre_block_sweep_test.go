// Compare media cut points on persistent SQLite, including index overhead.
// Invoked only by the matched-replay job, outside the timed runs.
package biz

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
)

func TestWivreMediaBlockSweep(t *testing.T) {
	out := os.Getenv("WIVRE_BLOCK_REPORT")
	if out == "" {
		return
	}
	type result struct {
		Case       string
		TargetKiB int
		References int
		Bytes      int64
	}
	var results []result
	for _, kind := range []string{"repeat", "rewrap", "patch", "unique"} {
		for _, kib := range []int{0, 12, 16, 20, 24, 28, 32, 40} {
			t.Run(fmt.Sprintf("%s/%d", kind, kib), func(t *testing.T) {
				client, db, backend := newPayloadReplayDatabase(t, "")
				ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
				project := client.Project.Create().SetName("sweep").SaveX(ctx)
				base := payloadReplayAllocatedBytes(t, ctx, db, backend)
				for sample, size := range []int{184323, 442370, 800003, 1048577, 1560229} {
					rng := rand.New(rand.NewSource(98012 + int64(sample)))
					data := make([]byte, size)
					for turn := range 24 {
						if turn == 0 || kind == "unique" {
							_, err := rng.Read(data)
							require.NoError(t, err)
						} else if kind == "patch" {
							data[rng.Intn(size)] ^= 1
						}
						wrapper := "test"
						if kind == "rewrap" {
							wrapper = strings.Repeat("a", 8+turn*7)
						}
						body := []byte(fmt.Sprintf(`{"model":"test","input":[{"role":"user","content":[{"type":"input_text","text":"%s"},{"type":"input_image","image_url":"data:image/png;base64,%s"}]},{"role":"user","content":"continue-%02d"}]}`,
							wrapper, base64.StdEncoding.EncodeToString(data), turn))
						plan := splitRequestHistory(body, true, kib<<10)
						plan.compress, plan.compressionLevel = true, 1
						for range 2 {
							owner := saveChunkPlan(t, client, ctx, project.ID, plan)
							if turn == 0 || turn == 23 {
								read, err := LoadChunkedRequestBody(ctx, client, project.ID, owner.ID, 0, owner.RequestBody)
								require.NoError(t, err)
								require.True(t, bytes.Equal(body, read))
							}
						}
					}
				}
				results = append(results, result{kind, kib, client.RequestBodyChunkRef.Query().CountX(ctx),
					payloadReplayAllocatedBytes(t, ctx, db, backend) - base})
			})
		}
	}
	report, err := json.MarshalIndent(results, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(out, report, 0o600))
}
