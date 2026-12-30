// Exercise Wivre's actual migration, storage and reload paths using only
// disposable, local SQL containers provisioned by the manual hosted check.
package engines_test

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/db"
)

func TestWivreStorageEngines(t *testing.T) {
	out := os.Getenv("WIVRE_ENGINE_REPORT")
	if out == "" {
		t.Skip("only the disposable storage-engines job supplies database containers")
	}
	require.Equal(t, "github-hosted", os.Getenv("RUNNER_ENVIRONMENT"))
	password := os.Getenv("WIVRE_FIXTURE_PASS")
	require.Regexp(t, `^[a-f0-9]{32}$`, password)
	for _, engine := range []string{"postgres", "mysql"} {
		t.Run(engine, func(t *testing.T) {
			addr := os.Getenv("WIVRE_TEST_" + strings.ToUpper(engine))
			require.Regexp(t, `^127\.0\.0\.1:[0-9]{1,5}$`, addr)
			driver, dsn := "pgx", fmt.Sprintf("postgres://wivre_test:%s@%s/wivre_fixture?sslmode=disable", password, addr)
			if engine == "mysql" {
				driver, dsn = "mysql", fmt.Sprintf("wivre_test:%s@tcp(%s)/wivre_fixture?parseTime=true&charset=utf8mb4", password, addr)
			}
			ctx := authz.WithTestBypass(t.Context())
			conn, err := sql.Open(driver, dsn)
			require.NoError(t, err)
			defer conn.Close()
			require.Eventually(t, func() bool { return conn.PingContext(ctx) == nil }, 90*time.Second, time.Second)
			var version string
			require.NoError(t, conn.QueryRowContext(ctx, "SELECT VERSION()").Scan(&version))
			require.Regexp(t, `^[0-9]+[.]|^PostgreSQL `, version)

			// First refuse a foreign profile. Only drop the test table we just made.
			_, err = conn.ExecContext(ctx, "CREATE TABLE plugins (id INT PRIMARY KEY, name VARCHAR(32))")
			require.NoError(t, err)
			_, err = conn.ExecContext(ctx, "INSERT INTO plugins VALUES (1,'unchanged')")
			require.NoError(t, err)
			require.ErrorIs(t, db.Ping(ctx, engine, dsn), db.ErrForeignStorage)
			var guard string
			require.NoError(t, conn.QueryRowContext(ctx, "SELECT name FROM plugins WHERE id=1").Scan(&guard))
			require.Equal(t, "unchanged", guard)
			_, err = conn.ExecContext(ctx, "DROP TABLE plugins")
			require.NoError(t, err)

			// Incompressible media plus repeated text exercises WVB2 above 64 KiB.
			random := make([]byte, 196608)
			_, err = rand.New(rand.NewSource(1320)).Read(random)
			require.NoError(t, err)
			media := base64.StdEncoding.EncodeToString(random)
			body := []byte(" \n" + `{"messages":[{"role":"user","content":"` + media + `"},{"role":"user","content":"` + strings.Repeat("工作区 ", 225000) + `"}]}` + "\t")
			reply := objects.JSONRawMessage(`{"media":"` + media + `","answer":"` + strings.Repeat("ok ", 30000) + `"}`)
			short := []objects.JSONRawMessage{[]byte(`{"event":"delta","data":"a\u0000b\ud812"}`)}
			stream := []objects.JSONRawMessage{short[0], reply, []byte(`{"event":"last","data":1}`)}
			cfg := db.Config{Dialect: engine, DSN: dsn}
			client := db.NewEntClient(cfg)
			first := client.Project.Create().SetName("alpha").SaveX(ctx)
			second := client.Project.Create().SetName("beta").SaveX(ctx)
			var ids []int
			blocks := 0
			for _, events := range [][]objects.JSONRawMessage{stream, short} {
				plan := biz.PrepareChunkedRequestBody(body)
				require.NotNil(t, plan)
				tx, err := client.Tx(ctx)
				require.NoError(t, err)
				defer tx.Rollback()
				writer := tx.Client().Request.Create().SetProjectID(first.ID).SetModelID("fixture").
					SetRequestBody(plan.Manifest).SetRequestBodyChunked(true).SetStatus(request.StatusCompleted).SetStream(true)
				biz.StoreDatabaseResponse(writer, reply, biz.StorageOptimizationBalanced)
				biz.StoreDatabaseStream(writer, events, biz.StorageOptimizationBalanced)
				row, err := writer.Save(ctx)
				require.NoError(t, err)
				require.NoError(t, plan.Save(ctx, tx.Client(), first.ID, row.ID, 0))
				require.NoError(t, tx.Commit())
				ids = append(ids, row.ID)
				current := client.RequestBodyChunk.Query().CountX(ctx)
				require.Positive(t, current)
				if blocks != 0 {
					require.Equal(t, blocks, current)
				}
				blocks = current
			}
			refs := client.RequestBodyChunkRef.Query().CountX(ctx)
			require.Greater(t, refs, 64)
			require.NoError(t, client.Close())
			require.NoError(t, db.Ping(ctx, engine, dsn))
			reopened := db.NewEntClient(cfg)
			defer reopened.Close()
			// PostgreSQL supports filtered indexes. MySQL retains the full
			// unique indexes for nullable ownership columns.
			var positions int
			query := `SELECT count(*) FROM pg_indexes WHERE schemaname=current_schema() AND tablename='request_body_chunk_refs'
				AND indexdef LIKE 'CREATE UNIQUE INDEX%WHERE%IS NOT NULL%'`
			if engine == "mysql" {
				query = `SELECT count(DISTINCT index_name) FROM information_schema.statistics
					WHERE table_schema=database() AND table_name='request_body_chunk_refs'
					AND non_unique=0 AND seq_in_index=1 AND column_name IN ('execution_id','request_id')`
			}
			require.NoError(t, conn.QueryRowContext(ctx, query).Scan(&positions))
			require.Equal(t, 2, positions)
			var responseBytes, streamBytes int
			for i, id := range ids {
				row := reopened.Request.GetX(ctx, id)
				loaded, err := biz.LoadChunkedRequestBody(ctx, reopened, first.ID, id, 0, row.RequestBody)
				require.NoError(t, err)
				require.True(t, bytes.Equal(body, loaded), "exact request after restart")
				_, err = biz.LoadChunkedRequestBody(ctx, reopened, second.ID, id, 0, row.RequestBody)
				require.Error(t, err)
				require.Greater(t, len(row.ResponseFrame), 65535)
				decoded, err := biz.DecodeDatabaseResponse(row.ResponseBody, row.ResponseFrame)
				require.NoError(t, err)
				require.True(t, bytes.Equal(reply, decoded), "exact reply after restart")
				require.True(t, biz.HasStreamFrame(row.ResponseChunks))
				decodedEvents, err := biz.DecodeDatabaseStream(row.ResponseChunks, row.ResponseChunksFrame)
				require.NoError(t, err)
				expected := short
				if i == 0 {
					expected = stream
					responseBytes, streamBytes = len(row.ResponseFrame), len(row.ResponseChunksFrame)
					require.Greater(t, streamBytes, 65535)
				}
				require.Len(t, decodedEvents, len(expected))
				for j := range expected {
					require.True(t, bytes.Equal(expected[j], decodedEvents[j]), "exact event %d after restart", j)
				}
			}
			summary, err := json.Marshal(map[string]any{
				"version": version, "ownerIndexes": positions, "reopened": len(ids), "uniqueBlocks": blocks, "references": refs,
				"requestBytes": len(body), "replyBytes": len(reply), "responseFrameBytes": responseBytes,
				"streamFrameBytes": streamBytes, "foreignProfileRefused": true, "projectIsolation": true,
				"shortEscapesPreserved": true, "identicalRequestsReused": true,
			})
			require.NoError(t, err)
			require.NoError(t, os.WriteFile(filepath.Join(out, engine+".json"), summary, 0600))
		})
	}
}
