package biz

import (
	"bytes"
	"encoding/base64"
	"fmt"
	"math/rand"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/stretchr/testify/require"
	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/ent/migrate"
)

// Run the longer rotating sample with WIVRE_STORAGE_MATRIX=1. Include the full
// SQLite transaction, CDC, references and decoding, without the network or LLM.
func TestWivreStorageMatrix(t *testing.T) {
	rounds, samples := 1, 6
	if os.Getenv("WIVRE_STORAGE_MATRIX") == "1" {
		rounds, samples = 6, 48
	}
	rng := rand.New(rand.NewSource(42))
	common := bytes.Repeat([]byte("system instruction and tool definition; preserve context. "), 1500)
	inputs := make([][]byte, samples)
	for i := range inputs {
		var text bytes.Buffer
		fmt.Fprintf(&text, `{"input":[{"role":"system","content":"%s"},{"role":"user","content":"`, common)
		switch i % 3 {
		case 0:
			for j := range 1300 {
				fmt.Fprintf(&text, "command %d status %d result %08x ", j, j%2, rng.Uint32())
			}
		case 1:
			data := make([]byte, 49152)
			_, err := rng.Read(data)
			require.NoError(t, err)
			text.WriteString(base64.StdEncoding.EncodeToString(data))
		case 2:
			for j := range 2400 {
				fmt.Fprintf(&text, "key%d=%d ", j%87, rng.Intn(5000))
			}
		}
		text.WriteString(`"}]}`)
		inputs[i] = text.Bytes()
	}
	modes := []string{StorageOptimizationSpeed, StorageOptimizationBalanced, StorageOptimizationSpace}
	for round := range rounds {
		for pos := range modes {
			mode := modes[(pos+round)%len(modes)]
			t.Run(fmt.Sprintf("%d-%s", round, mode), func(t *testing.T) {
				policy := StoragePolicy{OptimizationMode: mode}
				svc := &SystemService{}
				path := filepath.Join(t.TempDir(), "matrix.db")
				client := enttest.Open(t, dialect.SQLite, "file:"+path+"?_pragma=journal_mode(WAL)", enttest.WithMigrateOptions(migrate.WithForeignKeys(false)))
				defer client.Close()
				db := client.Driver().(*entsql.Driver).DB()
				db.SetMaxOpenConns(1)
				ctx := authz.WithTestBypass(t.Context())
				project, err := client.Project.Create().SetName("matrix").Save(ctx)
				require.NoError(t, err)
				var elapsed, read []int64
				var logical int
				for _, raw := range inputs {
					logical += len(raw)
					start := time.Now()
					row := saveChunkPlan(t, client, ctx, project.ID, svc.PrepareChunkedRequestBody(raw, &policy))
					elapsed = append(elapsed, time.Since(start).Microseconds())
					start = time.Now()
					recovered, err := LoadChunkedRequestBody(ctx, client, project.ID, row.ID, 0, row.RequestBody)
					read = append(read, time.Since(start).Microseconds())
					require.NoError(t, err)
					require.Equal(t, raw, []byte(recovered))
				}
				var stored, refs int
				require.NoError(t, db.QueryRow("select sum(length(data)) from request_body_chunks").Scan(&stored))
				require.NoError(t, db.QueryRow("select count(*) from request_body_chunk_refs").Scan(&refs))
				_, err = db.Exec("pragma wal_checkpoint(truncate)")
				require.NoError(t, err)
				stat, err := os.Stat(path)
				require.NoError(t, err)
				slices.Sort(elapsed)
				slices.Sort(read)
				t.Logf("MATRIX %d %s n=%d logical=%d stored=%d file=%d refs=%d write50us=%d write95us=%d write99us=%d read95us=%d", round, mode, samples, logical, stored, stat.Size(), refs, elapsed[samples/2], elapsed[samples*95/100], elapsed[samples*99/100], read[samples*95/100])
			})
		}
	}
}

func TestWivreStoredResponsePreferences(t *testing.T) {
	for _, tc := range []struct {
		mode      string
		threshold int
	}{
		{"", 64 << 10}, {StorageOptimizationSpeed, 24 << 10}, {StorageOptimizationBalanced, 16 << 10}, {StorageOptimizationSpace, 4 << 10},
	} {
		for _, size := range []int{tc.threshold - 1, tc.threshold, 128 << 10} {
			raw := append([]byte("{\"text\":\""), bytes.Repeat([]byte{'a'}, size-11)...)
			raw = append(raw, '"', '}')
			require.Len(t, raw, size)
			stored := compressStoredResponseForDatabase(t.Context(), raw, tc.mode)
			require.Equal(t, size >= tc.threshold, isCompressedStoredPayload(stored))
			decoded, err := DecodeStoredPayload(stored)
			require.NoError(t, err)
			require.Equal(t, raw, decoded)
		}
		unsafeJSON := []byte("{\"tool\":\"\\u0000\"}")
		stored := compressStoredResponseForDatabase(t.Context(), unsafeJSON, tc.mode)
		require.True(t, isCompressedStoredPayload(stored))
		decoded, err := DecodeStoredPayload(stored)
		require.NoError(t, err)
		require.Equal(t, unsafeJSON, decoded)
	}
}

func TestWivreResponseMatrix(t *testing.T) {
	if os.Getenv("WIVRE_STORAGE_MATRIX") != "1" {
		return
	}
	rng := rand.New(rand.NewSource(2026))
	var inputs [][]byte
	for i := range 80 {
		n := []int{1800, 6000, 10000, 18000, 32000, 48000, 96000, 131072}[i%8]
		var b bytes.Buffer
		b.WriteString("{\"text\":\"")
		for b.Len() < n-2 {
			fmt.Fprintf(&b, "item %d status %d output %08x; ", b.Len()/44, i%3, rng.Uint32())
		}
		b.WriteString("\"}")
		inputs = append(inputs, b.Bytes())
	}
	modes := []string{StorageOptimizationSpeed, StorageOptimizationBalanced, StorageOptimizationSpace}
	for round := range 6 {
		for pos := range modes {
			mode := modes[(pos+round)%len(modes)]
			var logical, stored int
			var durations []int64
			for _, raw := range inputs {
				logical += len(raw)
				start := time.Now()
				marker, frame := packResponse(raw, mode)
				durations = append(durations, time.Since(start).Microseconds())
				stored += len(marker) + len(frame)
				recovered, err := DecodeDatabaseResponse(marker, frame)
				require.NoError(t, err)
				require.Equal(t, raw, recovered)
			}
			slices.Sort(durations)
			t.Logf("RESPONSE %d %s n=%d logical=%d stored=%d write50us=%d write95us=%d write99us=%d", round, mode, len(inputs), logical, stored, durations[len(inputs)/2], durations[len(inputs)*95/100], durations[len(inputs)*99/100])
		}
	}
}
