package biz

import (
	"context"
	"encoding/base64"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestActiveToolResults(t *testing.T) {
	for _, body := range []string{`{}`, `{"choices":[{}]}`, `{"results":[]}`, `{"error":"bad","results":[{"url":"a"}]}`, `{"output":[{"type":"web_search_call","status":"failed"}]}`, "<html>login</html>"} {
		require.False(t, validSearchResult([]byte(body)))
	}
	for _, body := range []string{`{"results":[{"title":"example"}]}`, `{"output":[{"type":"web_search_call","status":"completed"}]}`} {
		require.True(t, validSearchResult([]byte(body)))
	}
	require.False(t, validProbeImage(&llm.ImageResponse{Data: []llm.ImageData{{B64JSON: "junk"}}}))
	require.Nil(t, newToolProbe("chat", "a"))
}

func TestActiveChannelProbe(t *testing.T) {
	svc, db := setupTestChannelService(t)
	defer db.Close()
	ctx := authz.WithTestBypass(ent.NewContext(context.Background(), db))
	var calls atomic.Int32
	pngBody := base64.StdEncoding.EncodeToString(newToolProbe("image_edit", "x").Image.Images[0])
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		if r.Header.Get("Authorization") != "Bearer second" {
			w.WriteHeader(403)
			return
		}
		body, _ := io.ReadAll(r.Body)
		w.Header().Set("Content-Type", "application/json")
		switch r.URL.Path {
		case "/v1/alpha/search":
			if !strings.Contains(string(body), "search_query") {
				w.WriteHeader(400)
				return
			}
			fmt.Fprint(w, `{"results":[{"title":"example"}]}`)
		case "/v1/images/generations", "/v1/images/edits":
			if strings.HasSuffix(r.URL.Path, "edits") && !strings.Contains(string(body), "image/png") {
				w.WriteHeader(400)
				return
			}
			fmt.Fprintf(w, `{"created":1,"data":[{"b64_json":"%s"}]}`, pngBody)
		case "/v1/chat/completions":
			w.Header().Set("X-RateLimit-Limit-Requests", "500")
			w.Header().Set("X-Concurrency-Limit", "6")
			fmt.Fprint(w, `{"id":"a","model":"sample","choices":[{"index":0,"message":{"role":"assistant","content":"ok"},"finish_reason":"stop"}]}`)
		default:
			w.WriteHeader(404)
		}
	}))
	defer upstream.Close()
	svc.httpClient = httpclient.NewHttpClientWithClient(upstream.Client())
	ch, err := db.Channel.Create().SetType(channel.TypeOpenai).SetStatus(channel.StatusEnabled).SetName("sample").SetBaseURL(upstream.URL + "/v1").SetCredentials(objects.ChannelCredentials{APIKeys: []string{"second"}}).SetSupportedModels([]string{"sample"}).SetDefaultTestModel("sample").Save(ctx)
	require.NoError(t, err)
	ch, err = db.Channel.Get(ctx, ch.ID)
	require.NoError(t, err)
	input := ChannelProbeInput{Model: "sample", Revision: ch.UpdatedAt}
	for _, kind := range []string{"search", "alpha_search", "image_generation", "image_edit", "concurrency"} {
		input.Kind = kind
		result, err := svc.ProbeChannel(ctx, ch.ID, input)
		require.NoError(t, err)
		require.True(t, result.Success, "%s: %+v", kind, result)
		if kind == "concurrency" {
			require.Equal(t, 6, result.Declared)
			require.Equal(t, 5, result.Requests)
			require.Equal(t, 5, result.Succeeded)
		}
	}
	require.Equal(t, int32(9), calls.Load())
	input.KeyIndex = lo.ToPtr(1)
	result, err := svc.ProbeChannel(ctx, ch.ID, input)
	require.NoError(t, err)
	require.Equal(t, "key", result.Reason)
	input.Revision = input.Revision.Add(-time.Second)
	_, err = svc.ProbeChannel(ctx, ch.ID, input)
	require.ErrorIs(t, err, ErrChannelUpdatedConcurrently)
	require.Equal(t, int32(9), calls.Load())

	// The selected slot is the index before disabled keys are removed.
	_, err = db.Channel.UpdateOneID(ch.ID).
		SetCredentials(objects.ChannelCredentials{APIKeys: []string{"first", "second", "third"}}).
		SetDisabledAPIKeys([]objects.DisabledAPIKey{{Key: "first", DisabledAt: time.Now()}}).Save(ctx)
	require.NoError(t, err)
	ch, err = db.Channel.Get(ctx, ch.ID)
	require.NoError(t, err)
	input.Revision = ch.UpdatedAt
	input.KeyIndex = lo.ToPtr(0)
	result, err = svc.ProbeChannel(ctx, ch.ID, input)
	require.NoError(t, err)
	require.Equal(t, "key", result.Reason)
	require.Equal(t, int32(9), calls.Load())
	input.KeyIndex = lo.ToPtr(1)
	result, err = svc.ProbeChannel(ctx, ch.ID, input)
	require.NoError(t, err)
	require.True(t, result.Success)
	require.Equal(t, 6, result.Declared)
	require.Equal(t, int32(14), calls.Load())

	// Save first, verify on the real credential and only then opt into routing.
	for _, status := range []channel.Status{channel.StatusDisabled, channel.StatusArchived} {
		err = db.Channel.UpdateOneID(ch.ID).SetDisabledAPIKeys([]objects.DisabledAPIKey{{Key: "first", DisabledAt: time.Now()}, {Key: "third", DisabledAt: time.Now()}}).SetStatus(status).Exec(ctx)
		require.NoError(t, err)
		draft, err := db.Channel.Get(ctx, ch.ID)
		require.NoError(t, err)
		input.Revision, input.Target = draft.UpdatedAt, 1
		for _, kind := range []string{"concurrency", "alpha_search"} {
			input.Kind = kind
			result, err = svc.ProbeChannel(ctx, draft.ID, input)
			require.NoError(t, err)
			if status == channel.StatusArchived {
				require.Equal(t, "disabled", result.Reason)
			} else {
				require.True(t, result.Success, "%s: %+v", kind, result)
			}
		}
		after, err := db.Channel.Get(ctx, ch.ID)
		require.NoError(t, err)
		require.Equal(t, status, after.Status)
		require.True(t, after.UpdatedAt.Equal(draft.UpdatedAt))
		require.Equal(t, int32(16), calls.Load())
	}
}

func TestCancelledProbeDoesNotSuggestConcurrency(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	result := probeConcurrency(ctx, nil, "fixture", 0)
	require.False(t, result.Success)
	require.Zero(t, result.Requests)
	require.Equal(t, "stopped", result.Reason)
}

func TestConcurrentLimitHeaders(t *testing.T) {
	for _, headers := range []http.Header{
		{"X-Ratelimit-Limit-Requests": {"600"}, "X-Ratelimit-Limit-Tokens": {"10000"}},
		{"X-Concurrency-Limit": {"-1"}},
		{"X-Concurrency-Limit": {"16", "2"}},
		{"X-Concurrency-Limit": {"1000000000"}},
	} {
		declared, _ := declaredConcurrency(headers)
		require.Zero(t, declared)
	}
}

func TestSearchDiscoveryBeforeRouting(t *testing.T) {
	ch := &Channel{Channel: &ent.Channel{Type: channel.TypeOpenai}}
	require.True(t, ch.allowsSearchProbe())
	require.False(t, ch.AllowsStandaloneSearch())
}
