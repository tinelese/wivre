package biz

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/openai"
)

func probeConcurrency(ctx context.Context, ch *Channel, model string, target int) ChannelProbeResult {
	return (probePlan{}).probeConcurrency(ctx, ch, model, target)
}

func TestConcurrencyProbeIntervals(t *testing.T) {
	ok := func(written, firstByte, finished time.Duration) concurrencyAttempt {
		return concurrencyAttempt{ok: true, code: 200, written: written, firstByte: firstByte, finished: finished}
	}
	// The fifth request was written exactly when the first response started.
	// Its body was still in flight. That gives two different, valid peaks.
	wave := []concurrencyAttempt{ok(1, 5, 8), ok(2, 6, 9), ok(3, 7, 10), ok(4, 8, 11), ok(5, 9, 12)}
	require.Equal(t, ChannelProbeResult{Reason: "concurrency_unknown", Target: 5, Requests: 5, Succeeded: 5, Observed: 5, Overlap: 4}, summarizeConcurrency(wave, false))

	wave[0].finished = 5
	require.Equal(t, ChannelProbeResult{Reason: "concurrency_unknown", Target: 5, Requests: 5, Succeeded: 5, Observed: 4, Overlap: 4}, summarizeConcurrency(wave, false))

	// An error or rejected request can span all the others. It must never
	// inflate either peak, nor turn a budget header into a parallel limit.
	mixed := []concurrencyAttempt{
		ok(3, 8, 10), ok(4, 6, 9),
		{code: 503, written: 1, firstByte: 12, finished: 13},
		{code: 429, written: 2, firstByte: 11, finished: 12, headers: http.Header{"X-Ratelimit-Limit-Requests": {"60"}}},
		{code: 200, written: 1, firstByte: 13, finished: 14},
		{written: 1}, {},
	}
	require.Equal(t, ChannelProbeResult{Reason: "rejected", StatusCode: 429, Target: 7, Requests: 6, Succeeded: 2, Limited: 1, Observed: 2, Overlap: 2}, summarizeConcurrency(mixed, false))
	mixed[3].headers.Set("X-Concurrency-Limit", "8")
	require.Equal(t, 8, summarizeConcurrency(mixed, false).Declared)
	mixed[0].headers = http.Header{"X-Concurrency-Limit": {"7"}}
	require.Zero(t, summarizeConcurrency(mixed, false).Declared)
}

func TestConcurrencyProbeMissingTiming(t *testing.T) {
	wave := []concurrencyAttempt{{ok: true, code: 200, finished: 10}}
	want := ChannelProbeResult{Reason: "concurrency_unknown", Target: 1, Requests: 1, Succeeded: 1}
	require.Equal(t, want, summarizeConcurrency(wave, false))
	wave[0].written = 2
	want.Observed = 1
	for _, first := range []time.Duration{0, 1, 2, 11} {
		wave[0].firstByte = first
		require.Equal(t, want, summarizeConcurrency(wave, false))
	}
	wave[0].headers = http.Header{"X-Concurrency-Limit": {"6"}}
	want.Reason, want.Success, want.Declared = "", true, 6
	require.Equal(t, want, summarizeConcurrency(wave, false))
	want.Reason, want.Success = "stopped", false
	require.Equal(t, want, summarizeConcurrency(wave, true))
}

func concurrencyFixture(t *testing.T, transport roundTripperFunc) *Channel {
	t.Helper()
	out, err := openai.NewOutboundTransformer("https://fixture.invalid/v1", "fixture")
	require.NoError(t, err)
	return &Channel{
		Channel:    &ent.Channel{},
		Outbound:   out,
		HTTPClient: httpclient.NewHttpClientWithClient(&http.Client{Transport: transport}),
	}
}

func TestConcurrencyProbeSingleBatch(t *testing.T) {
	for _, tc := range []struct{ target, width int }{{0, 5}, {1, 1}, {7, 7}, {10, 10}} {
		var calls atomic.Int32
		sent := make(chan struct{})
		ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
			defer req.Body.Close()
			var body struct {
				MaxCompletionTokens int  `json:"max_completion_tokens"`
				MaxTokens           int  `json:"max_tokens"`
				Stream              bool `json:"stream"`
			}
			if err := json.NewDecoder(req.Body).Decode(&body); err != nil || !body.Stream || body.MaxCompletionTokens+body.MaxTokens != measurementStreamBudget {
				t.Errorf("expected a bounded stream, got %+v, error %v", body, err)
			}
			trace := httptrace.ContextClientTrace(req.Context())
			trace.WroteRequest(httptrace.WroteRequestInfo{})
			if int(calls.Add(1)) == tc.width {
				close(sent)
			}
			select {
			case <-req.Context().Done():
				return nil, req.Context().Err()
			case <-sent:
			}
			trace.GotFirstResponseByte()
			return &http.Response{
				StatusCode: 200,
				Header:     http.Header{"X-Concurrency-Limit": {"12"}},
				Body:       io.NopCloser(strings.NewReader(`{"choices":[{"message":{"role":"assistant","content":"a"},"finish_reason":"length"}]}`)),
			}, nil
		})
		ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
		got := probeConcurrency(ctx, ch, "sample", tc.target)
		cancel()
		require.Equal(t, tc.width, int(calls.Load()))
		require.Equal(t, ChannelProbeResult{
			Success: true, Target: tc.width, Requests: tc.width, Succeeded: tc.width,
			Observed: tc.width, Overlap: tc.width, Declared: 12, APIFormat: "openai/chat_completions",
		}, got)
	}
	for _, invalid := range []int{-1, 11} {
		require.Equal(t, ChannelProbeResult{Reason: "target"}, probeConcurrency(t.Context(), nil, "sample", invalid))
	}
}

func TestConcurrencyProbeInterrupted(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		httptrace.ContextClientTrace(req.Context()).WroteRequest(httptrace.WroteRequestInfo{})
		cancel()
		return nil, req.Context().Err()
	})
	require.Equal(t, ChannelProbeResult{Target: 1, Requests: 1, Reason: "stopped", APIFormat: "openai/chat_completions"}, probeConcurrency(ctx, ch, "sample", 1))

	ch = concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		err := errors.New("request not written")
		httptrace.ContextClientTrace(req.Context()).WroteRequest(httptrace.WroteRequestInfo{Err: err})
		return nil, err
	})
	require.Equal(t, ChannelProbeResult{Target: 1, Reason: "network", APIFormat: "openai/chat_completions"}, probeConcurrency(t.Context(), ch, "sample", 1))
}

func TestConcurrencyProbeInvalidResponses(t *testing.T) {
	var calls atomic.Int32
	replies := []string{
		`{"choices":[{}]}`,
		`{"error":{"message":"bad"},"choices":[{"message":{"role":"assistant","content":"x"}}]}`,
		`{"choices":[{"message":{"role":"assistant","content":"x"},"finish_reason":"error"}]}`,
		`<html>login</html>`,
	}
	ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		i := int(calls.Add(1)) - 1
		status, body := http.StatusTooManyRequests, ""
		if i < len(replies) {
			status, body = http.StatusOK, replies[i]
		}
		return &http.Response{
			StatusCode: status,
			Header:     http.Header{"X-RateLimit-Limit-Requests": {"500"}},
			Body:       io.NopCloser(strings.NewReader(body)),
		}, nil
	})
	got := probeConcurrency(t.Context(), ch, "sample", 5)
	require.Equal(t, int32(5), calls.Load())
	require.Equal(t, ChannelProbeResult{Reason: "rejected", Target: 5, Requests: 5, Limited: 1, StatusCode: 429, APIFormat: "openai/chat_completions"}, got)
}
