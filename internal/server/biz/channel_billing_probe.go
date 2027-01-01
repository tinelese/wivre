package biz

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"net/http"
	"net/url"
	"path"
	"strings"
	"sync"
	"time"

	"github.com/samber/lo"
	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

// ChannelProbeBillingResult contains the single test charge only. Decimal
// strings preserve small charges without disclosing the underlying ledger.
type ChannelProbeBillingResult struct {
	Provider string `json:"provider"`
	Source   string `json:"source"`
	Amount   string `json:"amount"`
	Unit     string `json:"unit"`
}

const (
	billingUnavailable = "billing_unavailable"
	billingPending     = "billing_pending"
	billingAmbiguous   = "billing_ambiguous"
)

// Don't overlap two locally initiated measurements on the same upstream key.
// Other callers may still use it, so this never replaces ledger validation.
var activeBillingProbes sync.Map

// Preserve cancellation and deadlines, but do not share the caller's mutable
// credential container or let its session ID become an upstream cache key.
type billingProbeContext struct{ context.Context }

func (billingProbeContext) Value(any) any { return nil }

type billingProbe struct {
	channel *Channel
	root    string
	key     string
	model   string
}

func probeBilling(ctx context.Context, ch *Channel, model, key, provider string) ChannelProbeResult {
	ctx, cancel := context.WithTimeout(billingProbeContext{ctx}, 35*time.Second)
	defer cancel()
	if ctx.Err() != nil {
		return ChannelProbeResult{Reason: "stopped"}
	}
	if (provider != "newapi" && provider != "sub2api") || ch == nil || ch.Channel == nil || ch.Outbound == nil || key == "" || key != ch.apiKeyOverride || strings.ContainsAny(key, " \t\r\n") {
		return ChannelProbeResult{Reason: "configuration"}
	}
	out := ch.Outbound
	if configured := ch.Outbounds[out.APIFormat().String()]; configured != nil {
		out = configured
	}
	req := buildEndpointDetectRequest(model)
	req.RequestType, req.APIFormat = llm.RequestTypeChat, out.APIFormat()
	if !ch.AllowsWorkload(req, false) {
		return ChannelProbeResult{Reason: "disabled"}
	}
	root, target := billingProbeURLs(ch.BaseURL, req.APIFormat, model)
	if root == "" {
		return ChannelProbeResult{Reason: "configuration"}
	}
	if req.APIFormat == llm.APIFormatOpenAIResponse {
		// Responses endpoints can reject smaller output budgets.
		req.MaxCompletionTokens = lo.ToPtr(int64(16))
	}
	raw, err := out.TransformRequest(ctx, req)
	if err != nil || raw == nil || raw.URL != target || raw.Method != http.MethodPost || len(raw.Query) != 0 || raw.Auth == nil || raw.Auth.APIKey != key || !validBillingProbePayload(raw.Body, req.APIFormat, model) {
		return ChannelProbeResult{Reason: "configuration"}
	}
	// No custom header overrides, forwarded credentials or account metadata.
	raw.Headers = http.Header{"Accept": {"application/json"}, "Content-Type": {"application/json"}}
	raw.Auth = &httpclient.AuthConfig{Type: httpclient.AuthTypeBearer, APIKey: key}
	switch req.APIFormat { //nolint:exhaustive // Other supported formats use Bearer.
	case llm.APIFormatAnthropicMessage:
		raw.Headers.Set("Anthropic-Version", "2023-06-01")
		raw.Auth.Type, raw.Auth.HeaderKey = httpclient.AuthTypeAPIKey, "X-API-Key"
	case llm.APIFormatGeminiContents:
		raw.Auth.Type, raw.Auth.HeaderKey = httpclient.AuthTypeAPIKey, "X-Goog-Api-Key"
	}

	fingerprint := sha256.Sum256([]byte(key))
	if _, busy := activeBillingProbes.LoadOrStore(fingerprint, struct{}{}); busy {
		return ChannelProbeResult{Reason: billingAmbiguous}
	}
	defer activeBillingProbes.Delete(fingerprint)

	p := billingProbe{channel: ch, root: root, key: key, model: model}
	// Confirm that the provider exposes the matching read API before spending.
	var beforeLogs []newAPIProbeLog
	var beforeUsage *sub2ProbeUsage
	if provider == "newapi" {
		beforeLogs = p.newAPILogs(ctx)
	} else {
		beforeUsage = p.sub2Usage(ctx)
	}
	if ctx.Err() != nil {
		return ChannelProbeResult{Reason: "stopped"}
	}
	if beforeLogs == nil && beforeUsage == nil {
		return ChannelProbeResult{Reason: billingUnavailable}
	}

	// Only this POST may incur an inference charge. Never retry it.
	result := ChannelProbeResult{Requests: 1}
	resp, err := sendProbe(ctx, ch, raw, 1<<20)
	if err != nil {
		result.Reason = "network"
		if ctx.Err() != nil {
			result.Reason = "stopped"
		}
		return result
	}
	result.StatusCode = resp.StatusCode
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		result.Reason = "rejected"
		return result
	}
	answer, err := out.TransformResponse(ctx, resp)
	if err != nil || answer == nil || answer.Error != nil || len(answer.Choices) != 1 ||
		answer.Choices[0].Message == nil || lo.FromPtr(answer.Choices[0].FinishReason) == "error" {
		result.Reason = "unexpected"
		return result
	}

	if provider == "newapi" {
		result.Billing, result.Reason = p.matchNewAPI(ctx, beforeLogs, resp.Headers.Values("X-Oneapi-Request-Id"))
	} else {
		result.Billing, result.Reason = p.matchSub2(ctx, beforeUsage, answer.Usage)
	}
	if ctx.Err() != nil {
		result.Billing, result.Reason = nil, "stopped"
	}
	result.Success = result.Billing != nil
	return result
}

// A provider-specific adapter can silently discard output limits, force
// streaming or add tools. Do not send a paid request in those cases.
func validBillingProbePayload(body []byte, format llm.APIFormat, model string) bool {
	var payload struct {
		Model            string            `json:"model"`
		Stream           bool              `json:"stream"`
		Tools            []json.RawMessage `json:"tools"`
		N                *int              `json:"n"`
		Completion       *int              `json:"max_completion_tokens"`
		Tokens           *int              `json:"max_tokens"`
		Output           *int              `json:"max_output_tokens"`
		GenerationConfig struct {
			Output int `json:"maxOutputTokens"`
		} `json:"generationConfig"`
	}
	if json.Unmarshal(body, &payload) != nil || payload.Stream || len(payload.Tools) != 0 || (payload.N != nil && *payload.N != 1) {
		return false
	}
	if format == llm.APIFormatGeminiContents {
		return payload.GenerationConfig.Output == 1
	}
	if payload.Model != model {
		return false
	}
	switch format { //nolint:exhaustive // HTTP generation endpoints only.
	case llm.APIFormatOpenAIChatCompletion:
		return (lo.FromPtr(payload.Completion) == 1 && payload.Tokens == nil) ||
			(lo.FromPtr(payload.Tokens) == 1 && payload.Completion == nil)
	case llm.APIFormatOpenAIResponse:
		return lo.FromPtr(payload.Output) == 16
	case llm.APIFormatAnthropicMessage:
		return lo.FromPtr(payload.Tokens) == 1
	default:
		return false
	}
}

// Only canonical gateway routes under the saved deployment prefix qualify.
// Reject custom raw URLs and mismatched endpoints instead of guessing a host
// or stripping a reverse proxy's tenant path.
func billingProbeURLs(base string, format llm.APIFormat, model string) (string, string) {
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil || strings.ContainsAny(base, "?#%\\") || model == "" {
		return "", ""
	}
	prefix := strings.TrimRight(u.Path, "/")
	if prefix != "" && path.Clean(prefix) != prefix {
		return "", ""
	}
	version, suffix := "v1", ""
	switch format { //nolint:exhaustive // Explicit HTTP inference allowlist.
	case llm.APIFormatOpenAIChatCompletion:
		suffix = "/chat/completions"
	case llm.APIFormatOpenAIResponse:
		suffix = "/responses"
	case llm.APIFormatAnthropicMessage:
		suffix = "/messages"
	case llm.APIFormatGeminiContents:
		if strings.ContainsAny(model, ":/?#%\\") {
			return "", ""
		}
		if !strings.HasSuffix(prefix, "/v1") {
			version = "v1beta"
		}
		suffix = "/models/" + model + ":generateContent"
	default:
		return "", ""
	}
	u.Path = strings.TrimSuffix(prefix, "/"+version)
	root := u.String()
	return root, root + "/" + version + suffix
}

func (p billingProbe) read(ctx context.Context, endpoint string, data any) bool {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	req := &httpclient.Request{
		Method:  http.MethodGet,
		URL:     p.root + endpoint,
		Headers: http.Header{"Accept": {"application/json"}, "Cache-Control": {"no-cache"}},
	}
	if endpoint != "/api/status" {
		req.Auth = &httpclient.AuthConfig{Type: httpclient.AuthTypeBearer, APIKey: p.key}
	}
	response, err := sendProbe(ctx, p.channel, req, 2<<20)
	return err == nil && response.StatusCode == http.StatusOK && json.Unmarshal(response.Body, data) == nil
}

// Only parse bounded JSON numbers. Keep arbitrary exponents out of decimal
// arithmetic and preserve precision before subtracting cumulative readings.
func billingProbeDecimal(raw json.RawMessage) (decimal.Decimal, bool) {
	if len(raw) == 0 || len(raw) > 40 {
		return decimal.Zero, false
	}
	value, err := decimal.NewFromString(string(raw))
	if err != nil || value.Exponent() < -30 || value.Exponent() > 16 || value.IsNegative() {
		return decimal.Zero, false
	}
	return value, true
}

func waitForBilling(ctx context.Context, delay time.Duration) bool {
	select {
	case <-ctx.Done():
		return false
	case <-time.After(delay):
		return true
	}
}
