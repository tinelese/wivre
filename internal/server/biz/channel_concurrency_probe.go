package biz

import (
	"context"
	"net/http"
	"net/http/httptrace"
	"strconv"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
)

// Only explicit, consistent declarations count. Request and token budgets,
// remaining slots and generic 429s cannot establish a concurrency ceiling.
func declaredConcurrency(responses ...http.Header) int {
	limit := 0
	for _, headers := range responses {
		for name, values := range headers {
			switch http.CanonicalHeaderKey(name) {
			case "X-Ratelimit-Limit-Concurrent-Requests", "X-Ratelimit-Limit-Concurrency", "X-Concurrency-Limit":
			default:
				continue
			}
			for _, v := range values {
				parsed, err := strconv.Atoi(strings.TrimSpace(v))
				if err != nil || parsed < 1 || parsed > 100000 || (limit > 0 && parsed != limit) {
					return 0
				}
				limit = parsed
			}
		}
	}
	return limit
}

type concurrencyAttempt struct {
	ok, streamed                 bool
	code                         int
	headers                      http.Header
	written, firstByte, finished time.Duration
}

func testParallelRequest(ctx context.Context, ch *Channel, out transformer.Outbound, raw *httpclient.Request, start time.Time, result *concurrencyAttempt) {
	// Trace hooks may run concurrently and after Do returns. Snapshot them
	// once and never join timestamps across different transport attempts.
	var written, firstByte atomic.Int64
	trace := &httptrace.ClientTrace{
		WroteRequest: func(info httptrace.WroteRequestInfo) {
			if info.Err == nil && !written.CompareAndSwap(0, int64(time.Since(start))) {
				written.Store(-1)
			}
		},
		GotFirstResponseByte: func() { firstByte.CompareAndSwap(0, int64(time.Since(start))) },
	}
	response, err := sendProbe(httptrace.WithClientTrace(ctx, trace), ch, raw, 1<<20)
	result.finished = time.Since(start)
	result.written = time.Duration(written.Load())
	result.firstByte = time.Duration(firstByte.Load())
	if err != nil {
		return
	}
	result.code = response.StatusCode
	if result.code == http.StatusTooManyRequests {
		result.headers = response.Headers
		return
	}
	if ctx.Err() != nil || result.code < 200 || result.code >= 300 {
		return
	}
	if streamedMeasurement(response) {
		result.streamed = true
		return
	}
	answer, err := out.TransformResponse(ctx, response)
	if err != nil || answer == nil || answer.Error != nil {
		return
	}
	for _, choice := range answer.Choices {
		msg := choice.Message
		if msg == nil || (choice.FinishReason != nil && *choice.FinishReason == "error") {
			continue
		}
		// A short output cap can end a reasoning response before visible text.
		truncated := msg.Role == "assistant" && choice.FinishReason != nil && *choice.FinishReason == "length"
		if truncated || msg.Content.Content != nil || len(msg.Content.MultipleContent) > 0 || msg.ReasoningContent != nil || msg.Reasoning != nil {
			result.ok = true
			result.headers = response.Headers
			return
		}
	}
}

// With at most ten samples, checking every start is sufficient. Each
// interval excludes its end, so adjacent requests never count as concurrent.
func summarizeConcurrency(wave []concurrencyAttempt, stopped bool) ChannelProbeResult {
	result := ChannelProbeResult{Target: len(wave)}
	var headers []http.Header
	missingTiming, streamed := false, false
	for _, attempt := range wave {
		streamed = streamed || attempt.streamed
		if attempt.written != 0 || attempt.code != 0 {
			result.Requests++
		}
		if attempt.code == http.StatusTooManyRequests {
			result.Limited++
			result.StatusCode = attempt.code
			headers = append(headers, attempt.headers)
			continue
		}
		if !attempt.ok {
			if result.StatusCode == 0 && attempt.code >= 300 {
				result.StatusCode = attempt.code
			}
			continue
		}
		result.Succeeded++
		headers = append(headers, attempt.headers)
		start := attempt.written
		if start <= 0 || start >= attempt.finished {
			missingTiming = true
			continue
		}
		if attempt.firstByte <= start || attempt.firstByte > attempt.finished {
			missingTiming = true
		}
		inFlight, waiting := 0, 0
		for _, other := range wave {
			if !other.ok || other.written <= 0 || other.written > start || start >= other.finished {
				continue
			}
			inFlight++
			if start < other.firstByte && other.firstByte <= other.finished {
				waiting++
			}
		}
		result.Observed = max(result.Observed, inFlight)
		result.Overlap = max(result.Overlap, waiting)
	}
	result.Declared = declaredConcurrency(headers...)
	switch {
	case streamed:
		result.Reason = "unsupported"
	case stopped || result.Succeeded != result.Target || result.Target == 0:
		result.Reason = "stopped"
	case result.Declared == 0 && (missingTiming || result.Observed < result.Target):
		result.Reason = "timing"
	default:
		result.Success = true
	}
	return result
}

// Send one bounded batch of short requests on the selected channel and
// key. Both peaks are client observations. An upstream may queue internally.
func probeConcurrency(ctx context.Context, ch *Channel, model string, target int) ChannelProbeResult {
	if target == 0 {
		target = 5
	}
	if target < 1 || target > 10 {
		return ChannelProbeResult{Reason: "target"}
	}
	ctx, cancel := context.WithTimeout(billingProbeContext{ctx}, 35*time.Second)
	defer cancel()
	if ctx.Err() != nil {
		return ChannelProbeResult{Target: target, Reason: "stopped"}
	}
	out := measurementOutbound(ch)
	if out == nil {
		return ChannelProbeResult{Target: target, Reason: "unsupported"}
	}
	// Check every serialized payload before any request is handed to HTTP.
	// Adapters may drop token limits, add tools or force streaming.
	batch := make([]*httpclient.Request, target)
	for i := range batch {
		raw, reason := boundedMeasurement(ctx, ch, out, model)
		if reason != "" {
			return ChannelProbeResult{Target: target, Reason: reason}
		}
		batch[i] = raw
	}
	wave := make([]concurrencyAttempt, target)
	start := time.Now()
	var ready, done sync.WaitGroup
	ready.Add(target)
	done.Add(target)
	for i := range wave {
		go func() {
			defer done.Done()
			defer func() {
				if recover() != nil {
					cancel()
					log.Error(ctx, "channel probe worker failed", log.Int("channel_id", ch.ID))
				}
			}()
			ready.Done()
			ready.Wait()
			if ctx.Err() == nil {
				testParallelRequest(ctx, ch, out, batch[i], start, &wave[i])
			}
		}()
	}
	done.Wait()
	return summarizeConcurrency(wave, ctx.Err() != nil)
}
