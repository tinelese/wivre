package biz

import (
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/shopspring/decimal"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/auth"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/anthropic"
)

func probeTestPrice() objects.ModelPrice {
	price, _ := (referenceRates{
		Input: lo.ToPtr(2.0), Output: lo.ToPtr(4.0), CacheRead: lo.ToPtr(0.25), CacheWrite: lo.ToPtr(3.0),
	}).modelPrice()
	return price
}

func TestChannelBillingProbeUsesGatewayRatesAndOneSavedKey(t *testing.T) {
	svc, db := setupTestChannelService(t)
	defer db.Close()
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), db))
	ch, err := db.Channel.Create().SetName("probe-pricing").SetType(channel.TypeOpenai).
		SetBaseURL(probeFixtureRoot + "/v1").SetStatus(channel.StatusDisabled).
		SetSupportedModels([]string{"sample"}).SetDefaultTestModel("sample").
		SetCredentials(objects.ChannelCredentials{APIKey: "wrong-first", APIKeys: []string{probeFixtureKey}}).
		SetSettings(&objects.ChannelSettings{
			HeaderOverrideOperations: []objects.OverrideOperation{
				{Op: objects.OverrideOpSet, Path: "X-Team", Value: "saved-team"},
				{Op: objects.OverrideOpRename, From: "Authorization", To: "X-Relay-Authorization"},
			},
		}).Save(ctx)
	require.NoError(t, err)
	_, err = svc.SaveChannelModelPrices(ctx, ch.ID, []SaveChannelModelPriceInput{{ModelID: "sample", Price: probeTestPrice()}})
	require.NoError(t, err)
	ch = db.Channel.GetX(ctx, ch.ID)
	var posts, reads int
	reject := false
	svc.httpClient = httpclient.NewHttpClientWithClient(&http.Client{Transport: billingTransport(func(req *http.Request) *http.Response {
		require.Equal(t, "meter.invalid:9443", req.URL.Host)
		require.Equal(t, "Bearer "+probeFixtureKey, req.Header.Get("X-Relay-Authorization"))
		require.Equal(t, "saved-team", req.Header.Get("X-Team"))
		require.Empty(t, req.Header.Get("Authorization"))
		require.Nil(t, req.GetBody)
		body, code := probeFixtureChat, http.StatusOK
		switch req.URL.Path {
		case "/team/a/v1/usage":
			require.Equal(t, http.MethodGet, req.Method)
			reads++
			body = sub2BillingSample(8, 100, 200, 20, 30, "902.001")
			if posts > 0 {
				body = sub2BillingSample(9, 107, 201, 21, 32, "902.001025")
			}
		case "/team/a/v1/chat/completions":
			require.Equal(t, http.MethodPost, req.Method)
			defer req.Body.Close()
			posts++
			if reject {
				code = http.StatusUnauthorized
			}
		default:
			t.Fatalf("unexpected upstream route %s", req.URL.Path)
		}
		return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}
	})})
	in := ChannelProbeInput{Kind: "billing", Model: "sample", Revision: ch.UpdatedAt, KeyIndex: lo.ToPtr(1)}
	got, err := svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.True(t, got.Success, "%+v", got)
	require.Equal(t, 3, reads)
	require.Equal(t, 1, posts)
	require.Equal(t, &ChannelProbeUsage{InputTokens: 7, OutputTokens: 1, CacheReadTokens: 2, CacheWriteTokens: 1}, got.Usage)
	require.Equal(t, "channel", got.PriceSource)
	require.Equal(t, "0.0000215", got.ExpectedCost)
	require.Equal(t, "USD", got.ExpectedUnit)
	require.Equal(t, "0.000025", got.Billing.Amount)
	require.Equal(t, "0.0000035", got.Difference)
	require.Len(t, got.CostItems, 4)
	require.Equal(t, "0.000014", got.CostItems[0].Subtotal)
	require.Equal(t, "0.25", got.CostItems[2].PricePerMillion)
	encoded, err := json.Marshal(got)
	require.NoError(t, err)
	for _, forbidden := range []string{"X-Relay", probeFixtureKey, "902.001", "888888", "saved-team", "private-output"} {
		require.NotContains(t, string(encoded), forbidden)
	}

	// A rejected paid request is not retried, nor converted to a zero.
	in.Provider = "local"
	reject = true
	got, err = svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.False(t, got.Success)
	require.Equal(t, "rejected", got.Reason)
	require.Equal(t, http.StatusUnauthorized, got.StatusCode)
	require.Nil(t, got.Usage)
	require.Empty(t, got.ExpectedCost)
	require.Nil(t, got.Billing)
	require.Equal(t, 2, posts)
	require.Equal(t, 3, reads)

	// An explicit local check sends one request and does no ledger I/O.
	reject = false
	got, err = svc.ProbeChannel(ctx, ch.ID, in)
	require.NoError(t, err)
	require.True(t, got.Success)
	require.Nil(t, got.Billing)
	require.Equal(t, "0.0000215", got.ExpectedCost)
	require.Empty(t, got.Difference)
	require.Equal(t, 3, posts)
	require.Equal(t, 3, reads)
	require.Equal(t, 1, db.ChannelModelPrice.Query().CountX(ctx))
	require.Equal(t, 1, db.ChannelModelPriceVersion.Query().CountX(ctx))
	require.Zero(t, db.UsageLog.Query().CountX(ctx))
	require.Equal(t, channel.StatusDisabled, db.Channel.GetX(ctx, ch.ID).Status)
}

func TestChannelBillingProbeGenericLedger(t *testing.T) {
	const before = `{"request_count":9,"total_tokens":1000,"total_cost":100.10000000000001}`
	const after = `{"request_count":10,"total_tokens":1011,"total_cost":100.10000000000003}`
	withUnit := func(body string) string { return strings.Replace(body, "{", `{"unit":"CNY",`, 1) }
	for _, tc := range []struct {
		name, first  string
		after        []string
		unit, reason string
	}{
		{"unlabelled currency", before, []string{after, after}, "unknown", ""},
		{"explicit unit", withUnit(before), []string{withUnit(after), withUnit(after)}, "CNY", ""},
		{"other activity", before, []string{strings.Replace(after, `"request_count":10`, `"request_count":11`, 1)}, "", billingAmbiguous},
		{"changed token count", before, []string{strings.Replace(after, "1011", "1012", 1)}, "", billingAmbiguous},
		{"changed unit", before, []string{withUnit(after)}, "", billingAmbiguous},
		{"unstable read", before, []string{after, before}, "", billingAmbiguous},
		{"unpriced sample", before, []string{
			strings.Replace(after, "000003", "000001", 1),
			strings.Replace(after, "000003", "000001", 1),
			strings.Replace(after, "000003", "000001", 1),
		}, "", billingPending},
	} {
		t.Run(tc.name, func(t *testing.T) {
			steps := []billingFixtureStep{
				{"/v1/usage", tc.first, 200, ""},
				{"/v1/chat/completions", probeFixtureChat, 200, ""},
			}
			for _, after := range tc.after {
				steps = append(steps, billingFixtureStep{"/v1/usage", after, 200, ""})
			}
			result := probeBilling(t.Context(), billingFixture(t, steps...), "sample", probeFixtureKey, "auto")
			require.Equal(t, 1, result.Requests)
			require.Equal(t, tc.reason, result.Reason)
			require.NotNil(t, result.Usage)
			if tc.reason == "" {
				require.True(t, result.Success)
				require.Equal(t, &ChannelProbeBillingResult{Provider: "usage", Source: "usage_window", Amount: "0.00000000000002", Unit: tc.unit}, result.Billing)
			} else {
				require.False(t, result.Success)
				require.Nil(t, result.Billing)
			}
			assertPrivateBillingResult(t, result)
		})
	}
}

func TestChannelBillingProbeAutoFallbackBeforeSpendOnly(t *testing.T) {
	newLog := `{"success":true,"data":[{"type":2,"request_id":"receipt","quota":17,"model_name":"sample","prompt_tokens":10,"completion_tokens":1}]}`
	ch := billingFixture(t,
		billingFixtureStep{"/v1/usage", "", 401, ""},
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, ""},
		billingFixtureStep{"/api/log/token", newLog, 200, ""},
		billingFixtureStep{"/api/log/token", newLog, 200, ""},
		billingFixtureStep{"/api/status", `{"success":true,"data":{"quota_per_unit":250000}}`, 200, ""},
	)
	result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "")
	require.True(t, result.Success, "%+v", result)
	require.Equal(t, 1, result.Requests)
	require.Equal(t, "newapi_window", result.Billing.Source)
	require.Equal(t, "0.000068", result.Billing.Amount)
	assertPrivateBillingResult(t, result)

	ch = billingFixture(t,
		billingFixtureStep{"/v1/usage", `{"message":"private-billing"}`, 403, ""},
		billingFixtureStep{"/api/log/token", "", 401, ""},
	)
	result = probeBilling(t.Context(), ch, "sample", probeFixtureKey, "auto")
	require.Equal(t, billingUnavailable, result.Reason)
	require.Zero(t, result.Requests)
	require.Zero(t, result.StatusCode)
	require.Nil(t, result.Usage)

	ch = billingFixture(t,
		billingFixtureStep{"/v1/usage", sub2BillingSample(0, 0, 0, 0, 0, "0"), 200, ""},
		billingFixtureStep{"/v1/chat/completions", probeFixtureChat, 200, ""},
		billingFixtureStep{"/v1/usage", "", 401, ""},
	)
	result = probeBilling(t.Context(), ch, "sample", probeFixtureKey, "")
	require.Equal(t, billingUnavailable, result.Reason)
	require.Equal(t, 1, result.Requests)
	require.NotNil(t, result.Usage)
	require.Nil(t, result.Billing)
}

func TestChannelBillingProbeAdapterOwnsAuth(t *testing.T) {
	ch := billingFixture(t,
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/custom/messages", `{"type":"message","id":"sample","model":"sample","role":"assistant","stop_reason":"end_turn","content":[{"type":"text","text":"ok"}]}`, 200, "new-charge"},
		billingFixtureStep{"/api/log/token", `{"success":true,"data":[` + probeFixtureLog + `]}`, 200, ""},
		billingFixtureStep{"/api/status", "", 404, ""},
	)
	// This Messages adapter uses Bearer. Replacing it by X-Api-Key would
	// break a channel that works in chat.
	ch.Type = channel.TypeOllamaAnthropic
	ch.BaseURL = "https://unused.invalid/v1"
	ch.Endpoints = []objects.ChannelEndpoint{{APIFormat: llm.APIFormatAnthropicMessage.String(), BaseURL: probeFixtureRoot, Path: "/custom/messages"}}
	out, err := anthropic.NewOutboundTransformerWithConfig(&anthropic.Config{
		BaseURL: probeFixtureRoot, EndpointPath: "/custom/messages",
		Type: anthropic.PlatformOllama, APIKeyProvider: auth.NewStaticKeyProvider(probeFixtureKey),
	})
	require.NoError(t, err)
	ch.Outbound = out
	result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
	require.True(t, result.Success, "%+v", result)
	require.Equal(t, 1, result.Requests)
}

func TestChannelBillingProbePinsWorkingLedgerHeader(t *testing.T) {
	ch := billingFixture(t)
	ch.Settings = &objects.ChannelSettings{HeaderOverrideOperations: []objects.OverrideOperation{
		{Op: objects.OverrideOpRename, From: "X-API-Key", To: "X-Team-Key"},
	}}
	out, err := anthropic.NewOutboundTransformer(ch.BaseURL, probeFixtureKey)
	require.NoError(t, err)
	ch.Outbound = out
	var reads, posts int
	ch.HTTPClient = httpclient.NewHttpClientWithClient(&http.Client{Transport: billingTransport(func(req *http.Request) *http.Response {
		require.Equal(t, "meter.invalid:9443", req.URL.Host)
		require.Empty(t, req.Header.Get("X-Api-Key"))
		code := http.StatusOK
		body := ""
		if reads == 0 {
			require.Equal(t, "Bearer "+probeFixtureKey, req.Header.Get("Authorization"))
			require.Empty(t, req.Header.Get("X-Team-Key"))
		} else {
			require.Empty(t, req.Header.Get("Authorization"))
			require.Equal(t, probeFixtureKey, req.Header.Get("X-Team-Key"))
		}
		switch req.URL.Path {
		case "/team/a/v1/usage":
			require.Equal(t, http.MethodGet, req.Method)
			reads++
			switch {
			case reads == 1:
				code = http.StatusUnauthorized
			case posts == 0:
				body = sub2BillingSample(0, 0, 0, 0, 0, "0")
			default:
				body = sub2BillingSample(1, 7, 1, 1, 2, `"0.00002"`)
			}
		case "/team/a/v1/messages":
			require.Equal(t, http.MethodPost, req.Method)
			defer req.Body.Close()
			posts++
			body = `{"type":"message","id":"sample","model":"sample","role":"assistant","stop_reason":"end_turn","content":[{"type":"text","text":"ok"}],"usage":{"input_tokens":7,"output_tokens":1,"cache_read_input_tokens":2,"cache_creation_input_tokens":1}}`
		default:
			t.Fatalf("unexpected route %s", req.URL.Path)
		}
		return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body)), Header: http.Header{}}
	})})
	result := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "auto")
	require.True(t, result.Success, "%+v", result)
	require.Equal(t, 4, reads)
	require.Equal(t, 1, posts)
	require.Equal(t, "0.00002", result.Billing.Amount)
	assertPrivateBillingResult(t, result)
}

func TestProbePriceCoverageUnitsAndCacheLifetime(t *testing.T) {
	usage := normalizedProbeUsage(&llm.Usage{
		PromptTokens: 20, CompletionTokens: 1, TotalTokens: 21,
		PromptTokensDetails: &llm.PromptTokensDetails{CachedTokens: 4, WriteCached5MinTokens: 2, WriteCached1HourTokens: 3},
	})
	require.NotNil(t, usage)
	require.Equal(t, int64(11), usage.InputTokens)
	require.Equal(t, int64(5), usage.CacheWriteTokens)
	price := probeTestPrice()
	price.Items[3].Pricing = objects.Pricing{}
	price.Items[3].PromptWriteCacheVariants = []objects.PromptWriteCacheVariant{
		{VariantCode: objects.PromptWriteCacheVariantCode5Min, Pricing: objects.Pricing{Mode: objects.PricingModeUsagePerUnit, UsagePerUnit: lo.ToPtr(decimal.NewFromInt(3))}},
		{VariantCode: objects.PromptWriteCacheVariantCode1Hour, Pricing: objects.Pricing{Mode: objects.PricingModeUsagePerUnit, UsagePerUnit: lo.ToPtr(decimal.NewFromInt(6))}},
	}
	rate := probePrice{unit: "CNY", source: "channel", price: &price, at: time.Now()}
	result := ChannelProbeResult{Usage: usage, Billing: &ChannelProbeBillingResult{Amount: "1", Unit: "USD"}}
	rate.apply(&result)
	require.Equal(t, "0.000051", result.ExpectedCost)
	require.Equal(t, "unit", result.PriceReason)
	require.Empty(t, result.Difference)
	require.Len(t, result.CostItems, 5)
	require.Equal(t, "3", result.CostItems[3].PricePerMillion)
	require.Equal(t, "6", result.CostItems[4].PricePerMillion)
	price.Items = price.Items[:3]
	result = ChannelProbeResult{Usage: usage}
	rate.apply(&result)
	require.Equal(t, "unpriced", result.PriceReason)
	require.Empty(t, result.ExpectedCost)
	require.Empty(t, result.CostItems)
	require.Nil(t, normalizedProbeUsage(&llm.Usage{
		PromptTokens: 8, CompletionTokens: 1, TotalTokens: 9,
		PromptTokensDetails: &llm.PromptTokensDetails{CachedTokens: 7, WriteCached1HourTokens: 2},
	}))
	require.Nil(t, normalizedProbeUsage(&llm.Usage{
		PromptTokens: 8, CompletionTokens: 1, TotalTokens: 9,
		PromptModalityTokenDetails: []llm.ModalityTokenCount{{Modality: "IMAGE", TokenCount: 7}},
	}))
}
