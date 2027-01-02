package biz

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/auth"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/anthropic"
	"github.com/tinelese/wivre/llm/transformer/gemini"
	"github.com/tinelese/wivre/llm/transformer/openai"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

const (
	probeFixtureKey  = "synthetic-billing-key"
	probeFixtureRoot = "https://meter.invalid:9443/team/a"
	probeFixtureChat = `{"id":"reply","model":"sample","choices":[{"message":{"role":"assistant","content":"private-output"},"finish_reason":"stop"}],"usage":{"prompt_tokens":10,"completion_tokens":1,"total_tokens":11,"prompt_tokens_details":{"cached_tokens":2,"cache_write_tokens":1},"cost":888888}}`
	probeFixtureLogs = `{"success":true,"data":[]}`
	probeFixtureLog  = `{"type":2,"request_id":"new-charge","quota":17,"model_name":"sample","other":"private-details"}`
)

func probeBilling(ctx context.Context, ch *Channel, model, key, provider string) ChannelProbeResult {
	return (probePlan{}).probeBilling(ctx, ch, model, key, provider)
}

type billingTransport func(*http.Request) *http.Response

func (f billingTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r), nil
}

type billingFixtureStep struct {
	path   string
	body   string
	status int
	id     string
}

// A scripted transport fails on unexpected hosts, routes or repeated POSTs.
// No server, real credential, external network or model marketplace is needed.
func billingFixture(t *testing.T, steps ...billingFixtureStep) *Channel {
	t.Helper()
	base := probeFixtureRoot + "/v1"
	out, err := openai.NewOutboundTransformer(base, probeFixtureKey)
	require.NoError(t, err)
	client := &http.Client{Transport: billingTransport(func(r *http.Request) *http.Response {
		require.NotEmpty(t, steps, "unexpected call to %s", r.URL.Path)
		step := steps[0]
		steps = steps[1:]
		require.Equal(t, probeFixtureRoot+step.path, r.URL.String())
		wantAuth := "Bearer " + probeFixtureKey
		switch step.path {
		case "/api/status":
			wantAuth = ""
		case "/v1/messages":
			require.Equal(t, probeFixtureKey, r.Header.Get("X-API-Key"))
			require.Equal(t, "2023-06-01", r.Header.Get("Anthropic-Version"))
			wantAuth = ""
		case "/v1beta/models/sample:generateContent":
			require.Equal(t, probeFixtureKey, r.Header.Get("X-Goog-Api-Key"))
			wantAuth = ""
		}
		require.Equal(t, wantAuth, r.Header.Get("Authorization"))
		require.Empty(t, r.Header.Get("Cookie"))
		if step.path == "/api/log/token" || step.path == "/v1/usage" || step.path == "/api/status" {
			require.Equal(t, http.MethodGet, r.Method)
			require.Nil(t, r.Body)
		} else {
			require.Equal(t, http.MethodPost, r.Method)
			data, err := io.ReadAll(r.Body)
			require.NoError(t, err)
			require.NoError(t, r.Body.Close())
			require.NotContains(t, string(data), probeFixtureKey)
			require.NotContains(t, string(data), "private-")
			require.Contains(t, string(data), "ping")
			require.NotContains(t, string(data), `"stream":true`)
			switch step.path {
			case "/v1/chat/completions":
				require.Contains(t, string(data), `"max_completion_tokens":1`)
			case "/v1/responses":
				require.Contains(t, string(data), `"max_output_tokens":16`)
			case "/v1/messages":
				require.Contains(t, string(data), `"max_tokens":1`)
			case "/v1beta/models/sample:generateContent":
				require.Contains(t, string(data), `"maxOutputTokens":1`)
			}
		}
		h := http.Header{"Content-Type": {"application/json"}}
		if step.id != "" {
			h.Add("X-Oneapi-Request-Id", step.id)
		}
		if step.status == http.StatusTemporaryRedirect {
			h.Set("Location", "https://other.invalid/redirect")
		}
		return &http.Response{StatusCode: step.status, Header: h, Body: io.NopCloser(strings.NewReader(step.body)), Request: r}
	})}
	t.Cleanup(func() { require.Empty(t, steps) })
	return &Channel{Channel: &ent.Channel{BaseURL: base}, Outbound: out, HTTPClient: httpclient.NewHttpClientWithClient(client), apiKeyOverride: probeFixtureKey}
}

func assertPrivateBillingResult(t *testing.T, result ChannelProbeResult) {
	t.Helper()
	data, err := json.Marshal(result)
	require.NoError(t, err)
	for _, forbidden := range []string{probeFixtureKey, "meter.invalid", "new-charge", "private-", "888888", "actual_cost", "quota_per_unit", "remaining", "request_id", "prompt_tokens"} {
		require.NotContains(t, string(data), forbidden)
	}
}

func TestChannelBillingProbeNewAPI(t *testing.T) {
	for _, tc := range []struct{ name, log, status, unit, amount string }{
		{"site conversion", probeFixtureLog, `{"success":true,"data":{"quota_per_unit":250000}}`, "USD", "0.000068"},
		{"decimal rate", probeFixtureLog, `{"success":true,"data":{"quota_per_unit":250000.0}}`, "USD", "0.000068"},
		{"missing exchange rate", probeFixtureLog, `{"success":true,"data":{}}`, "quota", "17"},
		{"zero rate", probeFixtureLog, `{"success":true,"data":{"quota_per_unit":0}}`, "quota", "17"},
		{"non-USD unit", probeFixtureLog, `{"success":true,"data":{"quota_per_unit":250000,"currency":"CNY"}}`, "quota", "17"},
		{"explicit zero", strings.ReplaceAll(probeFixtureLog, "17", "0"), `{"success":true,"data":{"quota_per_unit":500000}}`, "USD", "0"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ch := billingFixture(t,
				billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
				billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, "new-charge"},
				billingFixtureStep{"/api/log/token", `{"success":true,"data":[{"type":2,"request_id":"other","model_name":"sample","quota":888888},` + tc.log + `]}`, 200, ""},
				billingFixtureStep{"/api/status", tc.status, 200, ""},
			)
			result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
			require.True(t, result.Success)
			require.Equal(t, 1, result.Requests)
			require.Equal(t, &ChannelProbeBillingResult{Provider: "newapi", Source: "newapi_log", Unit: tc.unit, Amount: tc.amount}, result.Billing)
			assertPrivateBillingResult(t, result)
		})
	}
}

func TestChannelBillingProbeNewAPIConflictingEvidence(t *testing.T) {
	wrap := func(item string) string { return `{"success":true,"data":[` + item + `]}` }
	for _, tc := range []struct{ name, before, id, after string }{
		{"missing id and token evidence", probeFixtureLogs, "", wrap(probeFixtureLog)},
		{"replayed id", wrap(probeFixtureLog), "new-charge", ""},
		{"duplicate", probeFixtureLogs, "new-charge", wrap(probeFixtureLog + "," + probeFixtureLog)},
		{"wrong model", probeFixtureLogs, "new-charge", wrap(strings.ReplaceAll(probeFixtureLog, "sample", "elsewhere"))},
		{"null charge", probeFixtureLogs, "new-charge", wrap(strings.ReplaceAll(probeFixtureLog, "17", "null"))},
		{"refund", probeFixtureLogs, "new-charge", wrap(strings.ReplaceAll(probeFixtureLog, `"type":2`, `"type":6`))},
	} {
		t.Run(tc.name, func(t *testing.T) {
			steps := []billingFixtureStep{
				{"/api/log/token", tc.before, 200, ""},
				{"/v1/chat/completions", probeFixtureChat, 200, tc.id},
			}
			if tc.after != "" {
				steps = append(steps, billingFixtureStep{"/api/log/token", tc.after, 200, ""})
			}
			result := probeBilling(t.Context(), billingFixture(t, steps...), "sample", probeFixtureKey, "newapi")
			require.Equal(t, billingAmbiguous, result.Reason)
			require.Nil(t, result.Billing)
			assertPrivateBillingResult(t, result)
		})
	}
}

func TestChannelBillingProbeProtocols(t *testing.T) {
	for _, tc := range []struct{ path, response string }{
		{"/v1/responses", `{"id":"sample","model":"sample","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}]}`},
		{"/v1/messages", `{"type":"message","id":"sample","model":"sample","role":"assistant","stop_reason":"end_turn","content":[{"type":"text","text":"ok"}]}`},
		{"/v1beta/models/sample:generateContent", `{"candidates":[{"content":{"parts":[{"text":"ok"}],"role":"model"},"finishReason":"STOP"}]}`},
	} {
		t.Run(tc.path, func(t *testing.T) {
			ch := billingFixture(t,
				billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
				billingFixtureStep{tc.path, tc.response, 200, "new-charge"},
				billingFixtureStep{"/api/log/token", `{"success":true,"data":[` + probeFixtureLog + `]}`, 200, ""},
				billingFixtureStep{"/api/status", "", 404, ""},
			)
			var err error
			switch tc.path {
			case "/v1/responses":
				ch.Outbound, err = responses.NewOutboundTransformer(ch.BaseURL, probeFixtureKey)
			case "/v1/messages":
				ch.Outbound, err = anthropic.NewOutboundTransformer(ch.BaseURL, probeFixtureKey)
			default:
				ch.BaseURL = probeFixtureRoot + "/v1beta"
				ch.Outbound, err = gemini.NewOutboundTransformer(ch.BaseURL, probeFixtureKey)
			}
			require.NoError(t, err)
			result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
			require.True(t, result.Success, "%+v", result)
			require.Equal(t, "quota", result.Billing.Unit)
		})
	}
}

func sub2BillingSample(requests, input, output, creation, read int, cost string) string {
	return fmt.Sprintf(`{"mode":"unrestricted","unit":"USD","remaining":888888,"usage":{"total":{"requests":%d,"input_tokens":%d,"output_tokens":%d,"cache_creation_tokens":%d,"cache_read_tokens":%d,"total_tokens":%d,"actual_cost":%s,"cost":888888}}}`,
		requests, input, output, creation, read, input+output+creation+read, cost)
}

func TestChannelBillingProbeSub2API(t *testing.T) {
	before := sub2BillingSample(8, 100, 200, 20, 30, "902.001")
	after := sub2BillingSample(9, 107, 201, 21, 32, "902.00100001")
	mixed := sub2BillingSample(10, 114, 202, 22, 34, "902.00100002")
	for _, tc := range []struct {
		name, reason string
		post         []string
	}{
		{"delayed settlement", "", []string{before, after, after}},
		{"different model", billingAmbiguous, []string{strings.Replace(after, `"usage":`, `"model_stats":[{"model":"other","requests":1}],"usage":`, 1)}},
		{"pending", billingPending, []string{before, before, before}},
		{"concurrent requests", billingAmbiguous, []string{mixed}},
		{"concurrent settlement", billingAmbiguous, []string{after, mixed}},
		{"different cache split", billingAmbiguous, []string{sub2BillingSample(9, 108, 201, 20, 32, "902.00100001")}},
		{"different output", billingAmbiguous, []string{sub2BillingSample(9, 106, 202, 21, 32, "902.00100001")}},
		{"counter reset", billingAmbiguous, []string{sub2BillingSample(1, 7, 1, 1, 2, "0.01")}},
		{"charge rolled back", billingAmbiguous, []string{sub2BillingSample(9, 107, 201, 21, 32, "900")}},
		{"partial read", billingUnavailable, []string{`{"mode":"unrestricted","unit":"USD","remaining":888888}`}},
		{"missing charge", billingUnavailable, []string{strings.ReplaceAll(after, "actual_cost", "private-cost")}},
		{"different currency", billingUnavailable, []string{strings.ReplaceAll(after, "USD", "EUR")}},
		{"bad count", billingUnavailable, []string{strings.ReplaceAll(after, `"total_tokens":361`, `"total_tokens":360`)}},
		{"unbounded number", billingUnavailable, []string{sub2BillingSample(9, 107, 201, 21, 32, "1e999999")}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			steps := []billingFixtureStep{
				{"/v1/usage", before, 200, ""},
				{"/v1/chat/completions", probeFixtureChat, 200, ""},
			}
			for _, body := range tc.post {
				steps = append(steps, billingFixtureStep{"/v1/usage", body, 200, ""})
			}
			result := probeBilling(t.Context(), billingFixture(t, steps...), "sample", probeFixtureKey, "sub2api")
			require.Equal(t, 1, result.Requests)
			require.Equal(t, tc.reason, result.Reason)
			if tc.reason == "" {
				require.True(t, result.Success)
				require.Equal(t, &ChannelProbeBillingResult{Provider: "sub2api", Source: "sub2api_window", Amount: "0.00000001", Unit: "USD"}, result.Billing)
			} else {
				require.False(t, result.Success)
				require.Nil(t, result.Billing)
			}
			assertPrivateBillingResult(t, result)
		})
	}
}

func TestChannelBillingProbeReadBeforeSpend(t *testing.T) {
	for _, step := range []billingFixtureStep{
		{"/api/log/token", `{"success":false,"data":[],"message":"private-upstream"}`, 200, ""},
		{"/api/log/token", `{"success":true,"data":null}`, 200, ""},
		{"/api/log/token", "<html>login</html>", 200, ""},
		{"/api/log/token", "", 307, ""},
		{"/v1/usage", `{"mode":"unrestricted","unit":"USD","remaining":888888}`, 200, ""},
		{"/v1/usage", `{"message":"private-upstream"}`, 403, ""},
	} {
		provider := "newapi"
		if step.path == "/v1/usage" {
			provider = "sub2api"
		}
		result := probeBilling(t.Context(), billingFixture(t, step), "sample", probeFixtureKey, provider)
		require.Equal(t, billingUnavailable, result.Reason)
		require.Zero(t, result.Requests)
		require.Nil(t, result.Billing)
		assertPrivateBillingResult(t, result)
	}
}

func TestChannelBillingProbeDoesNotRetryOrFollow(t *testing.T) {
	for _, tc := range []struct {
		code   int
		reason string
	}{{307, "rejected"}, {429, "rejected"}, {200, "unexpected"}} {
		ch := billingFixture(t,
			billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
			billingFixtureStep{"/v1/chat/completions", `{"error":{"message":"private-upstream"}}`, tc.code, ""},
		)
		result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
		require.Equal(t, tc.reason, result.Reason)
		require.Equal(t, 1, result.Requests)
		require.Nil(t, result.Billing)
		assertPrivateBillingResult(t, result)
	}
}

func TestChannelBillingProbeIsolation(t *testing.T) {
	ch := billingFixture(t)
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	require.Equal(t, "stopped", probeBilling(ctx, ch, "sample", probeFixtureKey, "newapi").Reason)
	require.Equal(t, "configuration", probeBilling(t.Context(), ch, "sample", "wrong-slot", "newapi").Reason)
	require.Equal(t, "configuration", probeBilling(t.Context(), ch, "sample", probeFixtureKey, "unknown").Reason)

	for _, base := range []string{
		"https://other.invalid/team/a/v1", "https://meter.invalid/team/a/v1",
		"https://meter.invalid:9443/team/b/v1", probeFixtureRoot + "/../b/v1",
		"https://example@meter.invalid:9443/team/a/v1", probeFixtureRoot + "/v1?token=fake",
		probeFixtureRoot + "/%2e%2e/b/v1", probeFixtureRoot + "/v1#untrusted",
	} {
		ch.BaseURL = base
		require.Equal(t, "configuration", probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi").Reason)
	}
	root, target := billingProbeURLs(probeFixtureRoot+"/v1/", llm.APIFormatOpenAIChatCompletion, "sample")
	require.Equal(t, probeFixtureRoot, root)
	require.Equal(t, probeFixtureRoot+"/v1/chat/completions", target)
	root, _ = billingProbeURLs(probeFixtureRoot, llm.APIFormatGeminiContents, "../other")
	require.Empty(t, root)
}

func TestChannelBillingProbePrivateContextAndOverlap(t *testing.T) {
	ch := billingFixture(t,
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, "new-charge"},
		billingFixtureStep{"/api/log/token", `{"success":true,"data":[` + probeFixtureLog + `]}`, 200, ""},
		billingFixtureStep{"/api/status", "", 404, ""},
	)
	ctx := shared.WithSessionID(contexts.WithChannelAPIKey(t.Context(), "private-existing"), "private-session")
	var err error
	ch.Outbound, err = openai.NewOutboundTransformerWithConfig(&openai.Config{
		BaseURL: ch.BaseURL, PlatformType: openai.PlatformOpenAI,
		APIKeyProvider: NewChannelAPIKeyContextProvider(auth.NewStaticKeyProvider(probeFixtureKey)),
	})
	require.NoError(t, err)
	transport := ch.HTTPClient.GetNativeClient().Transport.(billingTransport)
	var overlapping *ChannelProbeResult
	ch.HTTPClient.GetNativeClient().Transport = billingTransport(func(r *http.Request) *http.Response {
		_, found := shared.GetSessionID(r.Context())
		require.False(t, found)
		_, found = contexts.GetChannelAPIKey(r.Context())
		require.False(t, found)
		if overlapping == nil {
			overlapping = &ChannelProbeResult{}
			*overlapping = probeBilling(ctx, ch, "sample", probeFixtureKey, "newapi")
		}
		return transport(r)
	})
	require.True(t, probeBilling(ctx, ch, "sample", probeFixtureKey, "newapi").Success)
	require.Equal(t, &ChannelProbeResult{Reason: billingAmbiguous}, overlapping)
	callerKey, ok := contexts.GetChannelAPIKey(ctx)
	require.True(t, ok)
	require.Equal(t, "private-existing", callerKey)
}

func TestChannelBillingProbePayloadLimits(t *testing.T) {
	for _, body := range []string{
		`{"model":"sample"}`,
		`{"model":"sample","max_tokens":8192}`,
		`{"model":"sample","max_tokens":1,"n":2}`,
		`{"model":"sample","max_completion_tokens":1,"max_tokens":8192}`,
		`{"model":"sample","max_completion_tokens":1,"stream":true}`,
		`{"model":"sample","max_completion_tokens":1,"tools":[{"type":"web_search"}]}`,
		`{"model":"other","max_tokens":1}`,
	} {
		require.False(t, validBillingProbePayload([]byte(body), llm.APIFormatOpenAIChatCompletion, "sample"))
	}
}

func TestChannelBillingProbeDelayedNewAPI(t *testing.T) {
	ch := billingFixture(t,
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, "new-charge"},
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/api/log/token", `{"success":true,"data":[` + probeFixtureLog + `]}`, 200, ""},
		billingFixtureStep{"/api/status", `{"success":true,"data":{"quota_per_unit":500000}}`, 200, ""},
	)
	result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
	require.True(t, result.Success)
	require.Equal(t, 1, result.Requests)
	require.Equal(t, "0.000034", result.Billing.Amount)
}

func TestChannelBillingProbeSub2RateOnly(t *testing.T) {
	sample := func(count int, body string) string {
		header := fmt.Sprintf(`"mode":"quota_limited","rate_limits":[{"window":"5h"}],"model_stats":[{"model":"sample","requests":%d}]`, count)
		return strings.Replace(body, `"mode":"unrestricted","unit":"USD"`, header, 1)
	}
	before := sample(4, sub2BillingSample(8, 100, 200, 20, 30, "902.001"))
	after := sample(5, sub2BillingSample(9, 107, 201, 21, 32, "902.00100001"))
	ch := billingFixture(t,
		billingFixtureStep{"/v1/usage", before, 200, ""},
		billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, ""},
		billingFixtureStep{"/v1/usage", after, 200, ""},
		billingFixtureStep{"/v1/usage", after, 200, ""},
	)
	result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "sub2api")
	require.True(t, result.Success, "%+v", result)
	require.Equal(t, &ChannelProbeBillingResult{Provider: "sub2api", Source: "sub2api_window", Amount: "0.00000001", Unit: "USD"}, result.Billing)
}
