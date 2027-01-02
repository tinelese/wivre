package biz

import (
	"bytes"
	"context"
	"net/http"
	"net/url"
	"slices"
	"strings"

	"github.com/samber/lo"
	"github.com/tidwall/gjson"
	"github.com/tidwall/sjson"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
	"github.com/tinelese/wivre/llm/transformer/openai/codex"
)

// ChannelProbePolicy is supplied by the HTTP handler, never by a client.
// It lets a bounded check use the same channel rules as an ordinary chat
// without starting another gateway request or triggering automatic retries.
type ChannelProbePolicy interface {
	SelectProbeFormat(context.Context, *Channel, ChannelModelEntry, llm.APIFormat) llm.APIFormat
	PrepareProbe(*Channel, *llm.Request) *llm.Request
	ApplyProbeOverrides(context.Context, *Channel, string, *llm.Request, *httpclient.Request) error
}

type probePlan struct {
	policy        ChannelProbePolicy
	originalModel string
	format        llm.APIFormat
}

// Use the same resolved adapter to send and decode a measurement. Never
// replace a custom path with the primary adapter's default URL.
func (p probePlan) measurementOutbound(ch *Channel, model string) transformer.Outbound {
	if ch == nil || ch.Channel == nil || ch.Outbound == nil || ch.Credentials.IsOAuth() {
		return nil
	}
	format := p.format
	if p.policy == nil {
		if forced := ch.ForcedAPIFormats(model); len(forced) > 0 {
			if format == "" {
				format = llm.APIFormat(forced[0])
			} else if !slices.Contains(forced, format.String()) {
				return nil
			}
		}
	}
	if format == "" {
		format = ch.Outbound.APIFormat()
		if format == llm.APIFormatOpenAIResponseWebSocket {
			format = llm.APIFormatOpenAIResponse
		}
	}
	switch format {
	case llm.APIFormatOpenAIChatCompletion, llm.APIFormatOpenAIResponse, llm.APIFormatAnthropicMessage, llm.APIFormatGeminiContents:
	default:
		return nil
	}
	out := ch.Outbounds[format.String()]
	if out == nil && len(ch.Outbounds) == 0 {
		out = ch.Outbound
	}
	if out == nil || out.APIFormat() != format {
		return nil
	}
	return out
}

const measurementStreamBudget = 16

func measurementRequest(model string, format llm.APIFormat) *llm.Request {
	req := buildEndpointDetectRequest(model)
	req.RequestType, req.APIFormat = llm.RequestTypeChat, format
	if format == llm.APIFormatOpenAIResponse {
		// Gateways implementing Responses can reject smaller budgets.
		req.MaxCompletionTokens = lo.ToPtr(int64(16))
		req.Store = lo.ToPtr(false)
	}
	return req
}

// The Codex adapter removes output limits. A relay may accept a bounded
// Responses call. Preserve the adapter's URL, headers, model and service tier.
// No official account, WebSocket or fallback request is eligible.
func boundedRelayRequest(raw *httpclient.Request, stream bool) *httpclient.Request {
	if raw == nil || raw.Auth == nil || raw.Auth.APIKey == "" || raw.Method != http.MethodPost || len(raw.Query) != 0 {
		return nil
	}
	u, err := url.Parse(raw.URL)
	if err != nil || u.Scheme != "https" && u.Scheme != "http" || u.Hostname() == "" ||
		u.User != nil || u.Fragment != "" || u.RawQuery != "" || strings.EqualFold(strings.TrimSuffix(u.Hostname(), "."), "chatgpt.com") {
		return nil
	}
	raw.Body, err = sjson.SetBytes(raw.Body, "max_output_tokens", 16)
	if err != nil {
		return nil
	}
	raw.Body, err = sjson.SetBytes(raw.Body, "stream", stream)
	if err != nil {
		return nil
	}
	if !stream {
		raw.Headers.Set("Accept", "application/json")
	}
	return raw
}

// Like the gateway pipeline, finalize adapter credentials first, then run
// channel overrides. Header renames are supported. Silently substituting
// another credential would invalidate both the ledger and the concurrency test.
func (p probePlan) finalize(ctx context.Context, ch *Channel, req *llm.Request, raw *httpclient.Request) bool {
	if raw.Headers == nil {
		raw.Headers = make(http.Header)
	}
	key := ch.apiKeyOverride
	if key != "" && raw.Auth != nil && raw.Auth.APIKey != key {
		return false
	}
	if _, err := httpclient.FinalizeAuthHeaders(raw); err != nil {
		return false
	}
	if p.policy != nil {
		if err := p.policy.ApplyProbeOverrides(ctx, ch, p.originalModel, req, raw); err != nil {
			return false
		}
	} else {
		ApplyModelFetchHeaderOverrides(raw.Headers, ch.GetHeaderOverrideOperations())
	}
	raw.Headers.Del("Proxy-Authorization")
	if key == "" {
		return true
	}
	return hasProbeKey(raw.Headers, key)
}

func hasProbeKey(headers http.Header, key string) bool {
	found := false
	for name, values := range headers {
		for _, value := range values {
			switch {
			case value == key || value == "Bearer "+key:
				found = true
			case strings.EqualFold(name, "Authorization") || strings.EqualFold(name, "X-Api-Key") || strings.EqualFold(name, "X-Goog-Api-Key"):
				return false
			}
		}
	}
	return found
}

type preparedMeasurement struct {
	request   *httpclient.Request
	prompt    *llm.Request
	keyHeader string
}

func (p probePlan) boundedMeasurement(ctx context.Context, ch *Channel, out transformer.Outbound, model string, parallel bool) (*preparedMeasurement, string) {
	format := out.APIFormat()
	req := measurementRequest(model, format)
	if parallel {
		// One token has no observable generation interval. Request a short
		// sequence so actual output, excluding TTFB and trailers, can overlap.
		req.Stream = lo.ToPtr(true)
		req.MaxCompletionTokens = lo.ToPtr(int64(measurementStreamBudget))
		req.Messages[0].Content.Content = lo.ToPtr("Count from one to ten in words, separated by spaces.")
	}
	if p.policy != nil {
		req = p.policy.PrepareProbe(ch, req)
	}
	if !ch.AllowsWorkload(req, false) {
		return nil, "disabled"
	}
	stream := lo.FromPtr(req.Stream)
	raw, err := out.TransformRequest(ctx, req)
	if err != nil || raw == nil {
		return nil, "configuration"
	}
	if _, relay := out.(*codex.OutboundTransformer); relay && format == llm.APIFormatOpenAIResponse {
		raw = boundedRelayRequest(raw, stream)
		if raw != nil {
			if base, _, speed := codex.SpeedModel(model); speed && gjson.GetBytes(raw.Body, "model").String() == base {
				model = base
			}
		}
	}
	if raw == nil || raw.Method != http.MethodPost {
		return nil, "unsupported"
	}
	// Capture the adapter's scheme before finalization. The header override
	// can rename it, and must run exactly once on each accounting GET too.
	prepared := &preparedMeasurement{request: raw, prompt: req}
	if raw.Auth != nil && raw.Auth.Type == httpclient.AuthTypeAPIKey {
		switch name := http.CanonicalHeaderKey(raw.Auth.HeaderKey); name {
		case "X-Api-Key", "X-Goog-Api-Key":
			prepared.keyHeader = name
		}
	}
	original := raw.Body
	if !p.finalize(ctx, ch, req, raw) {
		return nil, "configuration"
	}
	if !bytes.Equal(original, raw.Body) {
		// Do not turn a fixed sample into a large prompt, a continuation or a
		// second workload via saved overrides.
		for _, field := range []string{"messages", "input", "instructions", "system", "contents", "systemInstruction", "previous_response_id", "conversation"} {
			if gjson.GetBytes(original, field).Raw != gjson.GetBytes(raw.Body, field).Raw {
				return nil, "unsupported"
			}
		}
	}
	if !validMeasurementPayload(raw.Body, format, model, stream, parallel) {
		return nil, "unsupported"
	}
	if stream {
		if accept := raw.Headers.Get("Accept"); accept == "" || strings.EqualFold(accept, "application/json") {
			raw.Headers.Set("Accept", "text/event-stream")
		}
		raw.Headers.Set("Cache-Control", "no-cache")
	}
	return prepared, ""
}

func streamedMeasurement(resp *httpclient.Response) bool {
	media, _, _ := strings.Cut(resp.Headers.Get("Content-Type"), ";")
	return strings.EqualFold(strings.TrimSpace(media), "text/event-stream")
}
