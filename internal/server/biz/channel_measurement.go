package biz

import (
	"context"
	"net/http"
	"net/url"
	"strings"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
	"github.com/tinelese/wivre/llm/transformer/openai/codex"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
)

// Use the same resolved adapter to send and decode a measurement. Never
// replace a custom path with the primary adapter's default URL.
func measurementOutbound(ch *Channel) transformer.Outbound {
	if ch == nil || ch.Channel == nil || ch.Outbound == nil || ch.Credentials.IsOAuth() {
		return nil
	}
	out := ch.Outbound
	format := out.APIFormat()
	if format == llm.APIFormatOpenAIResponseWebSocket {
		format = llm.APIFormatOpenAIResponse
	}
	if configured := ch.Outbounds[format.String()]; configured != nil {
		out = configured
	}
	if out.APIFormat() != format {
		return nil
	}
	return out
}

func measurementRequest(model string, format llm.APIFormat) *llm.Request {
	req := buildEndpointDetectRequest(model)
	req.RequestType, req.APIFormat = llm.RequestTypeChat, format
	if format == llm.APIFormatOpenAIResponse {
		// Gateways implementing Responses can reject smaller budgets.
		req.MaxCompletionTokens = lo.ToPtr(int64(16))
	}
	return req
}

// The Codex adapter requires SSE and removes output limits. An API-key
// relay can instead accept a standard bounded Responses request. Build it
// on the exact existing endpoint, with no account or session metadata.
// An official account or a WebSocket-only channel cannot use this path.
func boundedRelayRequest(ctx context.Context, ch *Channel, raw *httpclient.Request, model string) *httpclient.Request {
	if raw == nil || raw.Auth == nil || raw.Auth.APIKey == "" || ch.Credentials.IsOAuth() ||
		raw.Method != http.MethodPost || len(raw.Query) != 0 {
		return nil
	}
	u, err := url.Parse(raw.URL)
	if err != nil || u.Scheme != "https" && u.Scheme != "http" || u.Hostname() == "" ||
		u.User != nil || u.Fragment != "" || u.RawQuery != "" || strings.EqualFold(strings.TrimSuffix(u.Hostname(), "."), "chatgpt.com") {
		return nil
	}
	// The Responses transformer's raw URL mode preserves a custom route.
	adapter, err := responses.NewOutboundTransformer(raw.URL+"##", raw.Auth.APIKey)
	if err != nil {
		return nil
	}
	req := measurementRequest(model, llm.APIFormatOpenAIResponse)
	req.Store = lo.ToPtr(false)
	prepared, err := adapter.TransformRequest(ctx, req)
	if err != nil || prepared == nil || prepared.URL != raw.URL {
		return nil
	}
	return prepared
}

func boundedMeasurement(ctx context.Context, ch *Channel, out transformer.Outbound, model string) (*httpclient.Request, string) {
	format := out.APIFormat()
	req := measurementRequest(model, format)
	if !ch.AllowsWorkload(req, false) {
		return nil, "disabled"
	}
	raw, err := out.TransformRequest(ctx, req)
	if err != nil || raw == nil {
		return nil, "configuration"
	}
	if _, relay := out.(*codex.OutboundTransformer); relay && format == llm.APIFormatOpenAIResponse {
		raw = boundedRelayRequest(ctx, ch, raw, model)
	}
	if raw == nil || raw.Method != http.MethodPost || !validBillingProbePayload(raw.Body, format, model) {
		return nil, "unsupported"
	}
	if ch.apiKeyOverride != "" && (raw.Auth == nil || raw.Auth.APIKey != ch.apiKeyOverride) {
		return nil, "configuration"
	}
	return raw, ""
}

func streamedMeasurement(resp *httpclient.Response) bool {
	media, _, _ := strings.Cut(resp.Headers.Get("Content-Type"), ";")
	return strings.EqualFold(strings.TrimSpace(media), "text/event-stream")
}
