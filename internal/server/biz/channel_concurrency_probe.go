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
func declaredConcurrency(responses ...http.Header) (int, bool) {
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
					return 0, false
				}
				limit = parsed
			}
		}
	}
	return limit, true
}

type concurrencyAttempt struct {
	ok                           bool
	firstToken, lastToken        time.Duration
	reason                       string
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
	reply := executeMeasurement(httptrace.WithClientTrace(ctx, trace), ch, out, raw, start)
	result.finished = time.Since(start)
	result.written = time.Duration(written.Load())
	result.firstByte = time.Duration(firstByte.Load())
	result.code, result.reason = reply.code, reply.reason
	result.ok = ctx.Err() == nil && reply.reason == ""
	if result.ok || result.code == http.StatusTooManyRequests {
		result.headers = reply.headers
	}
	if result.ok {
		result.firstToken, result.lastToken = reply.firstToken, reply.lastToken
	}
}

// Activity rests on two distinct deliveries of model text. A short interval
// can be an already buffered frame split across network reads. Ignore role,
// keepalive, usage and terminal events and the whole wait for first output.
func (a concurrencyAttempt) hasActivity() bool {
	return a.ok && a.firstToken > 0 && a.lastToken-a.firstToken >= 5*time.Millisecond &&
		a.lastToken <= a.finished
}

// With at most ten samples, checking every start is sufficient. Each
// interval excludes its end, so adjacent requests never count as concurrent.
func summarizeConcurrency(wave []concurrencyAttempt, stopped bool) ChannelProbeResult {
	result := ChannelProbeResult{Target: len(wave)}
	var headers []http.Header
	var active int
	for _, attempt := range wave {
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
			if result.Reason == "" {
				result.Reason = attempt.reason
			}
			continue
		}
		result.Succeeded++
		headers = append(headers, attempt.headers)
		if attempt.hasActivity() {
			active++
			concurrent := 0
			for _, other := range wave {
				if other.hasActivity() && other.firstToken <= attempt.firstToken && attempt.firstToken < other.lastToken {
					concurrent++
				}
			}
			result.Measured = max(result.Measured, concurrent)
		}
		// These two HTTP peaks are diagnostics only, never a capacity claim.
		start := attempt.written
		if start <= 0 || start >= attempt.finished {
			continue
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
	declared, consistent := declaredConcurrency(headers...)
	result.Declared = declared
	switch {
	case stopped || result.Target == 0:
		result.Reason = "stopped"
	case result.Succeeded != result.Target:
		if result.StatusCode >= 300 {
			result.Reason = "rejected"
		} else if result.Reason == "" {
			result.Reason = "stopped"
		}
	case !consistent || result.Declared > 0 && result.Measured > result.Declared:
		// A buffered or multiplexed stream can contradict a declaration.
		// Keep the declaration, but do not offer a measured figure.
		result.Measured, result.Reason = 0, "concurrency_unknown"
	case result.Observed == result.Target && (active == result.Target && result.Measured < result.Target ||
		result.Declared > 0 && result.Declared < result.Target):
		result.Queued, result.Reason = true, "queued"
	case result.Declared == 0 && (result.Measured == 0 || active < result.Target || result.Measured < result.Target):
		result.Reason = "concurrency_unknown"
	default:
		result.Success = true
	}
	return result
}

// One bounded wave on one selected key. No baseline or second paid batch.
func (p probePlan) probeConcurrency(ctx context.Context, ch *Channel, model string, target int) ChannelProbeResult {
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
	out := p.measurementOutbound(ch, model)
	if out == nil {
		return ChannelProbeResult{Target: target, Reason: "unsupported"}
	}
	// Check every serialized payload before any request is handed to HTTP.
	// Adapters may drop token limits, add tools or force streaming.
	batch := make([]*httpclient.Request, target)
	for i := range batch {
		prepared, reason := p.boundedMeasurement(ctx, ch, out, model, true)
		if reason != "" {
			return ChannelProbeResult{Target: target, Reason: reason}
		}
		batch[i] = prepared.request
	}
	release, ok := reserveProbe(ch.apiKeyOverride)
	if !ok {
		return ChannelProbeResult{Target: target, Reason: billingAmbiguous}
	}
	defer release()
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
	result := summarizeConcurrency(wave, ctx.Err() != nil)
	result.APIFormat = out.APIFormat().String()
	return result
}
