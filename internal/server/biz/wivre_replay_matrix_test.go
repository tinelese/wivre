// Both trees compile this identical fixture in the storage-lab job. Use
// public persistence calls and compare fully committed on-disk databases.
package biz

import (
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestWivreReplayMatrix(t *testing.T) {
	if os.Getenv("WIVRE_STORAGE_MATRIX") != "1" {
		return
	}
	modes := []string{StorageOptimizationSpeed, StorageOptimizationBalanced, StorageOptimizationSpace}
	for round := range 6 {
		for pos := range modes {
			mode := modes[(pos+round)%len(modes)]
			for _, kind := range []string{"STREAM", "DIALOG"} {
				t.Run(fmt.Sprintf("%s-%d-%s", kind, round, mode), func(t *testing.T) {
					runWivreReplayTrial(t, kind, round, mode)
				})
			}
		}
	}
}

func runWivreReplayTrial(t *testing.T, kind string, round int, mode string) {
	client, db, backend := newPayloadReplayDatabase(t, "")
	ctx := ent.NewContext(authz.WithTestBypass(t.Context()), client)
	project := client.Project.Create().SetName("replay").SaveX(ctx)
	system := NewSystemService(SystemServiceParams{Ent: client})
	channels := NewChannelServiceForTest(client)
	t.Cleanup(channels.Stop)
	t.Cleanup(channels.modelCache.Stop)
	storage := NewDataStorageService(DataStorageServiceParams{SystemService: system, Client: client})
	primary := client.DataStorage.Create().SetName("primary").SetDescription("Wivre replay").
		SetPrimary(true).SetType("database").SetSettings(&objects.DataStorageSettings{}).SaveX(ctx)
	svc := NewRequestService(client, system.CacheConfig, system, NewUsageLogService(client, system, channels), storage, NewLiveStreamRegistry())
	policy := defaultStoragePolicy
	policy.StoreRequestBody, policy.StoreResponseBody, policy.StoreChunks = true, true, true
	policy.OptimizationMode = mode
	policy.RequestBodyZstd = nil
	require.NoError(t, system.SetStoragePolicy(ctx, &policy))
	require.NoError(t, system.SetDefaultDataStorageID(ctx, primary.ID))
	initial := payloadReplayAllocatedBytes(t, ctx, db, backend)
	rng := rand.New(rand.NewSource(90210))
	var elapsed, reads []int64
	logical := 0
	var transcripts [3][]string
	const samples = 36
	for i := range samples {
		if kind == "STREAM" {
			row := client.Request.Create().SetProjectID(project.ID).SetDataStorageID(primary.ID).
				SetRequestBody([]byte("{}")).SetModelID("replay").SetStream(true).SetStatus(request.StatusProcessing).SaveX(ctx)
			events := make([]*httpclient.StreamEvent, []int{64, 192, 384, 768}[i%4])
			var text strings.Builder
			expected := make([]objects.JSONRawMessage, len(events))
			for n := range events {
				delta := fmt.Sprintf("段落-%08x ", rng.Uint32())
				text.WriteString(delta)
				events[n] = &httpclient.StreamEvent{Type: "message.delta", Data: []byte(fmt.Sprintf(
					`{"id":"chat-%d","choices":[{"index":0,"delta":{"content":"%s"}}],"sequence":%d}`, i, delta, n))}
				var err error
				expected[n], err = marshalStreamEventForStorage(events[n])
				require.NoError(t, err)
				logical += len(expected[n])
			}
			body := map[string]string{"answer": text.String()}
			answer, err := json.Marshal(body)
			require.NoError(t, err)
			logical += len(answer)
			start := time.Now()
			err = svc.UpdateRequestFinalized(ctx, row, request.StatusCompleted, "", body, nil, events...)
			elapsed = append(elapsed, time.Since(start).Microseconds())
			require.NoError(t, err)
			start = time.Now()
			current := client.Request.GetX(ctx, row.ID)
			reply, err := svc.LoadResponseBody(ctx, current)
			require.NoError(t, err)
			chunks, err := svc.LoadResponseChunks(ctx, current)
			reads = append(reads, time.Since(start).Microseconds())
			require.NoError(t, err)
			require.Equal(t, answer, []byte(reply))
			require.Equal(t, expected, chunks)
		} else {
			index := i % len(transcripts)
			name := []string{"input", "messages", "contents"}[index]
			lines := 48
			if len(transcripts[index]) == 0 {
				lines = 4000
			}
			var text strings.Builder
			for n := range lines {
				fmt.Fprintf(&text, "tool %d file %08x result %08x ", n%37, rng.Uint32(), rng.Uint32())
			}
			message := fmt.Sprintf(`{"role":"user","content":"%s"}`, text.String())
			if index == 2 {
				message = fmt.Sprintf(`{"role":"user","parts":[{"text":"%s"}]}`, text.String())
			}
			transcripts[index] = append(transcripts[index], message)
			body := []byte(fmt.Sprintf(`{"id":%d,"%s":[%s],"trace":"turn-%d"}`, i, name, strings.Join(transcripts[index], ","), i))
			logical += len(body)
			start := time.Now()
			plan := system.PrepareChunkedRequestBody(body, &policy)
			row := saveChunkPlan(t, client, ctx, project.ID, plan)
			elapsed = append(elapsed, time.Since(start).Microseconds())
			start = time.Now()
			raw, err := LoadChunkedRequestBody(ctx, client, project.ID, row.ID, 0, row.RequestBody)
			reads = append(reads, time.Since(start).Microseconds())
			require.NoError(t, err)
			require.Equal(t, body, []byte(raw))
		}
	}
	slices.Sort(elapsed)
	slices.Sort(reads)
	stored := payloadReplayAllocatedBytes(t, ctx, db, backend) - initial
	t.Logf("%s %d %s n=%d logical=%d stored=%d write50us=%d write95us=%d write99us=%d read95us=%d",
		kind, round, mode, samples, logical, stored, elapsed[samples/2], elapsed[samples*95/100], elapsed[samples*99/100], reads[samples*95/100])
}
