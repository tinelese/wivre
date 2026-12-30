// Identical paired-owner persistence and integrity workload on both Wivre
// revisions. This is opt-in and uses disposable, file-backed SQLite only.
package biz

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/rand"
	"os"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

type ownerRun struct {
	Name          string
	RequestDigest string
	LogicalBytes  int64
	DatabaseBytes int64
	Blocks        int
	References    int
	SaveUS        []int64
	LoadUS        []int64
	SaveAlloc     []uint64
	LoadAlloc     []uint64
}

func TestWivreOwnerReplay(t *testing.T) {
	path := os.Getenv("WIVRE_OWNER_REPORT")
	if path == "" {
		return
	}
	var runs []ownerRun
	for _, name := range []string{"small", "text", "image", "changed", "unique", "rewrap", "patch"} {
		t.Run(name, func(t *testing.T) {
			runs = append(runs, replayOwnerPair(t, name))
		})
	}
	if !t.Failed() {
		result, err := json.MarshalIndent(runs, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(path, result, 0o600))
	}
}

func replayOwnerPair(t *testing.T, name string) ownerRun {
	t.Helper()
	client, db, backend := newPayloadReplayDatabase(t, "")
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	project := client.Project.Create().SetName("owner-replay").SaveX(ctx)
	ctx = contexts.WithProjectID(ctx, project.ID)
	storageRow := client.DataStorage.Create().SetName("primary").SetDescription("replay").
		SetPrimary(true).SetType("database").SetSettings(&objects.DataStorageSettings{}).SaveX(ctx)
	channelRow := client.Channel.Create().SetName("replay").SetType(channel.TypeOpenai).
		SetBaseURL("https://example.test").SetCredentials(objects.ChannelCredentials{APIKey: "synthetic"}).
		SetSupportedModels([]string{"test"}).SetDefaultTestModel("test").SaveX(ctx)
	system := NewSystemService(SystemServiceParams{Ent: client})
	channels := NewChannelServiceForTest(client)
	t.Cleanup(channels.Stop)
	t.Cleanup(channels.modelCache.Stop)
	storage := NewDataStorageService(DataStorageServiceParams{SystemService: system, Client: client})
	svc := NewRequestService(client, system.CacheConfig, system, NewUsageLogService(client, system, channels), storage, NewLiveStreamRegistry())
	policy := defaultStoragePolicy
	policy.StoreRequestBody = true
	policy.DiscardBase64Media = false
	policy.RequestBodyZstd = nil
	policy.OptimizationMode = StorageOptimizationBalanced
	require.NoError(t, system.SetStoragePolicy(ctx, &policy))
	require.NoError(t, system.SetDefaultDataStorageID(ctx, storageRow.ID))
	_, err := system.StoragePolicy(ctx)
	require.NoError(t, err)
	_, err = storage.GetDefaultDataStorage(ctx)
	require.NoError(t, err)
	_, err = storage.GetDataStorageByID(ctx, storageRow.ID)
	require.NoError(t, err)
	base := payloadReplayAllocatedBytes(t, ctx, db, backend)
	values := ownerRun{Name: name}
	proof := sha256.New()
	entropy := make([]byte, (1<<20)+1)
	rng := rand.New(rand.NewSource(125026))
	parts := []string{}
	for turn := range 32 {
		switch name {
		case "small":
			parts = []string{fmt.Sprintf(`{"role":"user","content":"hello-%02d"}`, turn)}
		case "text":
			for i := range 24 {
				parts = append(parts, fmt.Sprintf(`{"type":"message","role":"user","content":"%x %s"}`, rng.Uint64(), strings.Repeat("note with 中文 ", 110+i)))
			}
		default:
			if turn == 0 || name == "unique" || name == "patch" {
				if name == "patch" && turn != 0 {
					entropy[rng.Intn(len(entropy))] ^= 1
				} else {
					_, err := rng.Read(entropy)
					require.NoError(t, err)
				}
				url := base64.StdEncoding.EncodeToString(entropy)
				parts = []string{`{"type":"message","role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,` + url + `"}]}`}
			}
			parts = append(parts, fmt.Sprintf(`{"type":"message","role":"user","content":"continue-%02d"}`, turn))
		}
		in := []byte(`{"model":"test","input":[` + strings.Join(parts, ",") + `]}`)
		out := bytes.Clone(in)
		if name == "rewrap" {
			out = bytes.Replace(out, []byte(`"image_url":"data:`), []byte(fmt.Sprintf(`"note":"%s","image_url":"data:`, strings.Repeat("a", 7+turn*11))), 1)
		}
		if name == "changed" {
			out[bytes.Index(out, []byte("continue"))] = 'C'
		}
		proof.Write(in)
		proof.Write(out)
		values.LogicalBytes += int64(len(in) + len(out))
		inbound := &httpclient.Request{Body: in, JSONBody: in}
		outbound := httpclient.Request{Body: out, JSONBody: out}
		var start, saved, read runtime.MemStats
		runtime.ReadMemStats(&start)
		begin := time.Now()
		call := WithRequestBodyIndex(ctx, inbound)
		req, err := svc.CreateRequest(call, &llm.Request{Model: "test"}, inbound, llm.APIFormatOpenAIResponse)
		require.NoError(t, err)
		exec, err := svc.CreateRequestExecution(call, &Channel{Channel: channelRow}, "test", req, outbound, llm.APIFormatOpenAIResponse, false)
		elapsed := time.Since(begin)
		require.NoError(t, err)
		runtime.ReadMemStats(&saved)
		begin = time.Now()
		parent, err := svc.LoadRequestBody(ctx, client.Request.GetX(ctx, req.ID))
		require.NoError(t, err)
		child, err := svc.LoadRequestExecutionRequestBody(ctx, client.RequestExecution.GetX(ctx, exec.ID))
		retrieved := time.Since(begin)
		require.NoError(t, err)
		runtime.ReadMemStats(&read)
		require.True(t, bytes.Equal(in, parent) && bytes.Equal(out, child), "body mismatch at turn %d", turn)
		values.SaveUS = append(values.SaveUS, elapsed.Microseconds())
		values.LoadUS = append(values.LoadUS, retrieved.Microseconds())
		values.SaveAlloc = append(values.SaveAlloc, saved.TotalAlloc-start.TotalAlloc)
		values.LoadAlloc = append(values.LoadAlloc, read.TotalAlloc-saved.TotalAlloc)
	}
	values.Blocks = client.RequestBodyChunk.Query().CountX(ctx)
	values.References = client.RequestBodyChunkRef.Query().CountX(ctx)
	values.DatabaseBytes = payloadReplayAllocatedBytes(t, ctx, db, backend) - base
	values.RequestDigest = fmt.Sprintf("%x", proof.Sum(nil))
	return values
}
