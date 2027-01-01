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
	"github.com/tinelese/wivre/llm"
)

// Requests per minute, token budgets, remaining slots and generic 429s are
// not concurrency ceilings. Some gateways expose an explicit parallel limit.
func declaredConcurrency(headers http.Header) int {
	limit := 0
	for _, name := range []string{"X-RateLimit-Limit-Concurrent-Requests", "X-RateLimit-Limit-Concurrency", "X-Concurrency-Limit"} {
		for _, v := range headers.Values(name) {
			parsed, err := strconv.Atoi(strings.TrimSpace(v))
			if err != nil || parsed < 1 || parsed > 100000 || (limit > 0 && parsed != limit) {
				return 0
			}
			limit = parsed
		}
	}
	return limit
}

type concurrencyAttempt struct {
	ok                 bool
	code, declared     int
	written, firstByte atomic.Int64
}

func testParallelRequest(ctx context.Context, ch *Channel, model string, result *concurrencyAttempt) {
	req := buildEndpointDetectRequest(model)
	req.RequestType = llm.RequestTypeChat
	req.APIFormat = ch.Outbound.APIFormat()
	if !ch.AllowsWorkload(req, false) {
		return
	}
	raw, err := ch.Outbound.TransformRequest(ctx, req)
	if err != nil || raw == nil {
		return
	}
	trace := &httptrace.ClientTrace{
		WroteRequest: func(info httptrace.WroteRequestInfo) {
			if info.Err == nil {
				result.written.Store(time.Now().UnixNano())
			}
		},
		GotFirstResponseByte: func() { result.firstByte.CompareAndSwap(0, time.Now().UnixNano()) },
	}
	response, err := sendProbe(httptrace.WithClientTrace(ctx, trace), ch, raw, 1<<20)
	if err != nil {
		return
	}
	result.code = response.StatusCode
	if result.code < 200 || result.code >= 300 {
		return
	}
	transformed, err := ch.Outbound.TransformResponse(ctx, response)
	if err != nil || transformed == nil || len(transformed.Choices) == 0 {
		return
	}
	result.ok = true
	result.declared = declaredConcurrency(response.Headers)
}

// Bound traffic to seven one-token calls. Only count a wave if every request
// finished successfully and all requests were on the wire before any reply.
// A provider may queue internally, so this is an observation, never a ceiling.
func probeConcurrency(ctx context.Context, ch *Channel, model string) ChannelProbeResult {
	ctx, cancel := context.WithTimeout(ctx, 35*time.Second)
	defer cancel()
	var result ChannelProbeResult
	for _, width := range []int{1, 2, 4} {
		if ctx.Err() != nil {
			result.Reason = "stopped"
			return result
		}
		wave := make([]concurrencyAttempt, width)
		var wg sync.WaitGroup
		for i := range wave {
			wg.Add(1)
			go func(index int) {
				defer wg.Done()
				defer func() {
					if recover() != nil {
						log.Error(ctx, "channel probe worker failed", log.Int("channel_id", ch.ID))
					}
				}()
				testParallelRequest(ctx, ch, model, &wave[index])
			}(i)
		}
		wg.Wait()
		result.Requests += width
		if ctx.Err() != nil {
			result.Reason = "stopped"
			return result
		}
		var last, first int64
		for i := range wave {
			attempt := &wave[i]
			if !attempt.ok {
				result.StatusCode = attempt.code
				result.Reason = "stopped"
				return result
			}
			if width == 1 && attempt.declared > 0 {
				result.Success = true
				result.Declared = attempt.declared
				return result
			}
			if attempt.written.Load() == 0 || attempt.firstByte.Load() == 0 {
				result.Reason = "timing"
				return result
			}
			last = max(last, attempt.written.Load())
			if i == 0 || attempt.firstByte.Load() < first {
				first = attempt.firstByte.Load()
			}
		}
		if last >= first {
			result.Reason = "timing"
			return result
		}
		result.Observed = width
	}
	result.Success = result.Observed > 0
	return result
}
