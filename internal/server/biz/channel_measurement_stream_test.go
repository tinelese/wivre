package biz

import (
	"context"
	"io"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/llm"
)

const (
	probeRoleFrame  = "data: {\"choices\":[{\"index\":0,\"delta\":{\"role\":\"assistant\"}}]}\n\n: ping\n\n"
	probeFirstFrame = "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\"one\"}}]}\n\n"
	probeLastFrame  = "data: {\"choices\":[{\"index\":0,\"delta\":{\"content\":\" two\"},\"finish_reason\":\"stop\"}]}\n\ndata: [DONE]\n\n"
)

type queuedProbeGroup struct {
	started, finished       atomic.Int32
	allStarted, allFinished chan struct{}
}

type queuedProbeBody struct {
	ctx   context.Context
	group *queuedProbeGroup
	wait  <-chan struct{}
	step  int
}

// Each group's second text frame waits for all five first text frames to
// have been consumed. The first ten role frames are intentionally immediate.
func (b *queuedProbeBody) Read(data []byte) (int, error) {
	step := b.step
	b.step++
	switch step {
	case 0:
		return copy(data, probeRoleFrame), nil
	case 1:
		select {
		case <-b.ctx.Done():
			return 0, b.ctx.Err()
		case <-b.wait:
			return copy(data, probeFirstFrame), nil
		}
	case 2:
		if b.group.started.Add(1) == 5 {
			close(b.group.allStarted)
		}
		select {
		case <-b.ctx.Done():
			return 0, b.ctx.Err()
		case <-b.group.allStarted:
		}
		if !waitForBilling(b.ctx, 15*time.Millisecond) {
			return 0, b.ctx.Err()
		}
		return copy(data, probeLastFrame), nil
	case 3:
		if b.group.finished.Add(1) == 5 {
			close(b.group.allFinished)
		}
	}
	return 0, io.EOF
}

func TestConcurrencyProbeTenWrittenFiveGenerating(t *testing.T) {
	var calls atomic.Int32
	sent := make(chan struct{})
	groups := [2]queuedProbeGroup{}
	for i := range groups {
		groups[i].allStarted = make(chan struct{})
		groups[i].allFinished = make(chan struct{})
	}
	ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		data, err := io.ReadAll(req.Body)
		if err != nil || !validMeasurementPayload(data, llm.APIFormatOpenAIChatCompletion, "sample", true, true) ||
			req.Header.Get("Accept") != "text/event-stream" || req.Header.Get("Authorization") != "Bearer fixture" {
			t.Error("expected one bounded stream using the pinned key")
		}
		trace := httptrace.ContextClientTrace(req.Context())
		trace.WroteRequest(httptrace.WroteRequestInfo{})
		n := calls.Add(1)
		if n == 10 {
			close(sent)
		}
		select {
		case <-req.Context().Done():
			return nil, req.Context().Err()
		case <-sent:
		}
		trace.GotFirstResponseByte()
		group, wait := &groups[0], sent
		if n > 5 {
			group, wait = &groups[1], groups[0].allFinished
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": {"text/event-stream"}},
			Body:       io.NopCloser(&queuedProbeBody{ctx: req.Context(), group: group, wait: wait}),
		}, nil
	})
	ch.apiKeyOverride = "fixture"
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	got := probeConcurrency(ctx, ch, "sample", 10)
	require.Equal(t, int32(10), calls.Load())
	require.Equal(t, 10, got.Succeeded)
	require.Equal(t, 10, got.Observed)
	require.Equal(t, 10, got.Overlap)
	require.Zero(t, got.Declared)
	require.Equal(t, 5, got.Measured)
	require.True(t, got.Queued)
	require.Equal(t, "queued", got.Reason)
	require.False(t, got.Success)
}

func TestConcurrencyProbeBufferedAndIncompleteStreams(t *testing.T) {
	for _, tc := range []struct{ name, body, reason string }{
		{"buffered", probeRoleFrame + probeFirstFrame + probeLastFrame, "concurrency_unknown"},
		{"truncated", probeRoleFrame + probeFirstFrame, "unexpected"},
		{"data after done", probeFirstFrame + probeLastFrame + probeFirstFrame, "unexpected"},
		{"only metadata", probeRoleFrame + "data: [DONE]\n\n", "unexpected"},
		{"provider error", probeFirstFrame + "data: {\"error\":{\"message\":\"failure\"}}\n\n", "unexpected"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
				defer req.Body.Close()
				return &http.Response{
					StatusCode: 200,
					Header:     http.Header{"Content-Type": {"text/event-stream; charset=utf-8"}},
					Body:       io.NopCloser(strings.NewReader(tc.body)),
				}, nil
			})
			result := probeConcurrency(t.Context(), ch, "sample", 1)
			require.False(t, result.Success)
			require.Equal(t, tc.reason, result.Reason)
			require.Zero(t, result.Measured)
			require.Zero(t, result.Declared)
		})
	}
}

func TestConcurrencyProbeDeclaredAndMeasuredAreIndependent(t *testing.T) {
	a := concurrencyAttempt{
		ok: true, code: 200, written: time.Millisecond, finished: 100 * time.Millisecond,
		firstToken: 20 * time.Millisecond, lastToken: 80 * time.Millisecond,
	}
	result := summarizeConcurrency([]concurrencyAttempt{a, a}, false)
	require.True(t, result.Success)
	require.Equal(t, 2, result.Measured)
	require.Zero(t, result.Declared)
	a.headers = http.Header{"X-Concurrency-Limit": {"1"}}
	result = summarizeConcurrency([]concurrencyAttempt{a, a}, false)
	require.False(t, result.Success)
	require.Equal(t, 1, result.Declared)
	require.Equal(t, "concurrency_unknown", result.Reason)
	require.Zero(t, result.Measured)
	b := a
	b.headers = http.Header{"X-Concurrency-Limit": {"2"}}
	result = summarizeConcurrency([]concurrencyAttempt{a, b}, false)
	require.Equal(t, "concurrency_unknown", result.Reason)
	require.False(t, result.Success)
	require.Zero(t, result.Declared)
	require.Zero(t, result.Measured)
	a.firstToken, a.lastToken = 0, 0
	result = summarizeConcurrency([]concurrencyAttempt{a, a}, false)
	require.True(t, result.Queued)
	require.Equal(t, 1, result.Declared)
	require.Zero(t, result.Measured)
}
