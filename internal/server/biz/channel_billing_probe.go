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
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer"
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

// Serialize measurements for the same saved key even across different
// channels. A ledger delta still needs independent attribution checks.
func reserveProbe(key string) (release func(), ok bool) {
	if key == "" {
		return func() {}, true
	}
	fingerprint := sha256.Sum256([]byte(key))
	if _, busy := activeBillingProbes.LoadOrStore(fingerprint, struct{}{}); busy {
		return nil, false
	}
	return func() { activeBillingProbes.Delete(fingerprint) }, true
}

type billingProbe struct {
	channel *Channel
	root    string
	key     string
	model   string
	plan    probePlan
	prompt  *llm.Request
	// A read-only API may require the same API-key header as inference.
	// Once the source is chosen, reuse its successful header for all reads.
	inferenceHeader string
	ledgerHeader    string
	ledgerSelected  bool
}

func (plan probePlan) probeBilling(ctx context.Context, ch *Channel, model, key, provider string) ChannelProbeResult {
	ctx, cancel := context.WithTimeout(billingProbeContext{ctx}, 35*time.Second)
	defer cancel()
	if ctx.Err() != nil {
		return ChannelProbeResult{Reason: "stopped"}
	}
	switch provider {
	case "", "auto", "local", "newapi", "sub2api":
	default:
		return ChannelProbeResult{Reason: "configuration"}
	}
	if ch == nil || ch.Channel == nil || ch.Outbound == nil || key == "" || key != ch.apiKeyOverride || strings.ContainsAny(key, " \t\r\n") {
		return ChannelProbeResult{Reason: "configuration"}
	}
	out := plan.measurementOutbound(ch, model)
	if out == nil {
		return ChannelProbeResult{Reason: "unsupported"}
	}
	format := out.APIFormat()
	prepared, reason := plan.boundedMeasurement(ctx, ch, out, model, false)
	if reason != "" {
		return ChannelProbeResult{Reason: reason}
	}
	release, ok := reserveProbe(key)
	if !ok {
		return ChannelProbeResult{Reason: billingAmbiguous}
	}
	defer release()

	raw := prepared.request
	p := billingProbe{channel: ch, key: key, model: model, plan: plan, prompt: prepared.prompt, inferenceHeader: prepared.keyHeader}
	var beforeLogs []newAPIProbeLog
	var beforeUsage *keyUsageSnapshot
	if provider != "local" {
		p.root = billingProbeRoot(ch, format, model, raw)
		if p.root == "" {
			return ChannelProbeResult{Reason: "configuration"}
		}
		if wireModel := gjson.GetBytes(raw.Body, "model").String(); wireModel != "" {
			p.model = wireModel
		}
		// Select a key-scoped ledger before spending. A failed or ambiguous
		// post-read must never trigger fallback to a different source.
		if provider != "newapi" {
			beforeUsage = p.keyUsage(ctx)
			if provider == "sub2api" && beforeUsage != nil && beforeUsage.aggregate {
				beforeUsage = nil
			}
		}
		if beforeUsage == nil && provider != "sub2api" && ctx.Err() == nil {
			p.ledgerHeader = ""
			beforeLogs = p.newAPILogs(ctx)
		}
		if ctx.Err() != nil {
			return ChannelProbeResult{Reason: "stopped"}
		}
		if beforeLogs == nil && beforeUsage == nil {
			return ChannelProbeResult{Reason: billingUnavailable}
		}
		p.ledgerSelected = true
	}

	// Only this POST may incur an inference charge. Never retry it.
	reply := executeMeasurement(ctx, ch, out, raw, time.Now())
	result := ChannelProbeResult{Requests: 1, APIFormat: format.String(), StatusCode: reply.code, Reason: reply.reason}
	if ctx.Err() != nil {
		result.Reason = "stopped"
		return result
	}
	if reply.reason != "" {
		return result
	}
	result.Usage = normalizedProbeUsage(reply.usage)
	if result.Usage == nil {
		result.PriceReason = "usage"
	}
	switch {
	case provider == "local":
		result.Success = result.Usage != nil
		if !result.Success {
			result.Reason = "unexpected"
		}
		return result
	case beforeLogs != nil:
		result.Billing, result.Reason = p.matchNewAPI(ctx, beforeLogs, reply.headers.Values("X-Oneapi-Request-Id"), result.Usage)
	default:
		result.Billing, result.Reason = p.matchKeyUsage(ctx, beforeUsage, result.Usage)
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
	return validMeasurementPayload(body, format, model, false, false)
}

func validMeasurementPayload(body []byte, format llm.APIFormat, model string, stream, parallel bool) bool {
	if len(body) > 32<<10 {
		return false
	}
	budget := 1
	if parallel {
		budget = measurementStreamBudget
	}
	var payload struct {
		Model            string            `json:"model"`
		Stream           bool              `json:"stream"`
		Tools            []json.RawMessage `json:"tools"`
		N                *int              `json:"n"`
		Completion       *int              `json:"max_completion_tokens"`
		Tokens           *int              `json:"max_tokens"`
		Output           *int              `json:"max_output_tokens"`
		GenerationConfig struct {
			Candidates *int `json:"candidateCount"`
			Output     int  `json:"maxOutputTokens"`
		} `json:"generationConfig"`
	}
	if json.Unmarshal(body, &payload) != nil || len(payload.Tools) != 0 || (payload.N != nil && *payload.N != 1) ||
		gjson.GetBytes(body, "functions").Exists() || gjson.GetBytes(body, "web_search_options").Exists() ||
		gjson.GetBytes(body, "best_of").Exists() || gjson.GetBytes(body, "generationConfig.imageConfig").Exists() {
		return false
	}
	if format == llm.APIFormatGeminiContents {
		return payload.GenerationConfig.Output == budget && (payload.GenerationConfig.Candidates == nil || *payload.GenerationConfig.Candidates == 1)
	}
	if payload.Model != model || payload.Stream != stream {
		return false
	}
	switch format { //nolint:exhaustive // HTTP generation endpoints only.
	case llm.APIFormatOpenAIChatCompletion:
		return payload.Output == nil && ((lo.FromPtr(payload.Completion) == budget && payload.Tokens == nil) ||
			(lo.FromPtr(payload.Tokens) == budget && payload.Completion == nil))
	case llm.APIFormatOpenAIResponse:
		return lo.FromPtr(payload.Output) == 16 && payload.Completion == nil && payload.Tokens == nil
	case llm.APIFormatAnthropicMessage:
		return lo.FromPtr(payload.Tokens) == budget && payload.Completion == nil && payload.Output == nil
	default:
		return false
	}
}

// Derive the accounting mount only from the selected saved HTTP endpoint.
// Require an exact match with the adapter's request (including custom routes).
// An administrator's configured alternate base wins over the primary one.
// Never probe a different host or remove a tenant prefix on a failed lookup.
func billingProbeRoot(ch *Channel, format llm.APIFormat, model string, raw *httpclient.Request) string {
	base, route := ch.BaseURL, ""
	for _, ep := range ch.ResolveEndpoints() {
		if ep.APIFormat == format.String() {
			if ep.BaseURL != "" {
				base = ep.BaseURL
			}
			route = ep.Path
			break
		}
	}
	if len(raw.Query) != 0 && !(format == llm.APIFormatAnthropicMessage &&
		len(raw.Query) == 1 && raw.Query.Get("beta") == "true" && len(raw.Query["beta"]) == 1) {
		return ""
	}
	target := raw.URL
	if format == llm.APIFormatGeminiContents && strings.HasSuffix(target, ":streamGenerateContent?alt=sse") {
		target = strings.TrimSuffix(target, ":streamGenerateContent?alt=sse") + ":generateContent"
	}
	if full, exact := strings.CutSuffix(base, "##"); exact {
		if route != "" || target != full {
			return ""
		}
		// Only a recognizable complete inference path gives a safe mount.
		suffix := billingProbeSuffix(format, model)
		cut, ok := strings.CutSuffix(full, suffix)
		if suffix == "" || !ok || !strings.HasSuffix(cut, "/v1") && !strings.HasSuffix(cut, "/v1beta") {
			return ""
		}
		base = cut
	}
	skipVersion := strings.HasSuffix(base, "#")
	base = strings.TrimSuffix(base, "#")
	root, canonical := billingProbeURLs(base, format, model)
	if root == "" {
		return ""
	}
	if route != "" {
		if strings.ContainsAny(route, "?#%\\") || path.Clean(route) != route || !strings.HasPrefix(route, "/") {
			return ""
		}
		canonical = transformer.NormalizeBaseURL(base, "") + route
	} else if skipVersion {
		canonical = strings.TrimRight(base, "/") + billingProbeSuffix(format, model)
	}
	if target != canonical {
		return ""
	}
	return root
}

// A mount is derived only from an HTTP base and a documented API version.
func billingProbeURLs(base string, format llm.APIFormat, model string) (string, string) {
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Hostname() == "" || u.User != nil || strings.ContainsAny(base, "?#%\\") || model == "" {
		return "", ""
	}
	prefix := strings.TrimRight(u.Path, "/")
	if prefix != "" && path.Clean(prefix) != prefix {
		return "", ""
	}
	suffix := billingProbeSuffix(format, model)
	if suffix == "" {
		return "", ""
	}
	version := "v1"
	if format == llm.APIFormatGeminiContents && !strings.HasSuffix(prefix, "/v1") {
		version = "v1beta"
	}
	u.Path = strings.TrimSuffix(prefix, "/"+version)
	root := u.String()
	return root, root + "/" + version + suffix
}

func billingProbeSuffix(format llm.APIFormat, model string) string {
	switch format { //nolint:exhaustive // Explicit HTTP inference allowlist.
	case llm.APIFormatOpenAIChatCompletion:
		return "/chat/completions"
	case llm.APIFormatOpenAIResponse:
		return "/responses"
	case llm.APIFormatAnthropicMessage:
		return "/messages"
	case llm.APIFormatGeminiContents:
		if strings.ContainsAny(model, ":/?#%\\") {
			return ""
		}
		return "/models/" + model + ":generateContent"
	default:
		return ""
	}
}

func (p *billingProbe) read(ctx context.Context, endpoint string, data any) bool {
	ctx, cancel := context.WithTimeout(ctx, 4*time.Second)
	defer cancel()
	headers := []string{p.ledgerHeader}
	if !p.ledgerSelected && p.inferenceHeader != "" && endpoint != "/api/status" {
		headers = append(headers, p.inferenceHeader)
	}
	for _, header := range headers {
		req := &httpclient.Request{
			Method:  http.MethodGet,
			URL:     p.root + endpoint,
			Headers: http.Header{"Accept": {"application/json"}, "Cache-Control": {"no-cache"}},
		}
		if endpoint != "/api/status" {
			req.Auth = &httpclient.AuthConfig{Type: httpclient.AuthTypeBearer, APIKey: p.key}
			if header != "" {
				req.Auth.Type, req.Auth.HeaderKey = httpclient.AuthTypeAPIKey, header
			}
			if !p.plan.finalize(ctx, p.channel, p.prompt, req) {
				// Saved overrides may intentionally remove Authorization.
				// Never dispatch an anonymous read in its place.
				continue
			}
			req.Headers.Del("Cookie")
			if !hasProbeKey(req.Headers, p.key) {
				continue
			}
		}
		response, err := sendProbe(ctx, p.channel, req, 2<<20)
		if err != nil {
			return false
		}
		if response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden {
			continue
		}
		if response.StatusCode != http.StatusOK || json.Unmarshal(response.Body, data) != nil {
			return false
		}
		p.ledgerHeader = header
		return true
	}
	return false
}

// Only parse bounded decimal values. Keep arbitrary exponents out of decimal
// arithmetic and preserve precision before subtracting cumulative readings.
func billingProbeDecimal(raw json.RawMessage) (decimal.Decimal, bool) {
	if len(raw) == 0 || len(raw) > 40 {
		return decimal.Zero, false
	}
	number := string(raw)
	if raw[0] == '"' && json.Unmarshal(raw, &number) != nil {
		return decimal.Zero, false
	}
	value, err := decimal.NewFromString(number)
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
