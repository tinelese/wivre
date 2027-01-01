package biz

import (
	"encoding/json"
	"io"
	"net/http"
	"net/http/cookiejar"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestRelayPriceGroupSelection(t *testing.T) {
	newAPI := []byte(`{
		"success":true, "group_ratio":{"basic":1,"vip":0.25,"bad\nname":0.5,"free":0},
		"data":[
			{"model_name":"multi","enable_groups":["basic","vip"],"model_ratio":2,"completion_ratio":3,"quota_type":0},
			{"model_name":"all","enable_group":["all"],"model_ratio":1,"completion_ratio":2,"quota_type":0},
			{"model_name":"onlyBasic","enable_groups":["basic"],"model_ratio":1,"completion_ratio":2,"quota_type":0},
			{"model_name":"fixed","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":1,"model_price":5},
			{"model_name":"same","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"same","enable_groups":["vip"],"model_ratio":3,"completion_ratio":2,"quota_type":0}
		]}`)
	preview := parseNewAPIPricing(newAPI)
	require.Equal(t, "ambiguous", preview.entries["multi"].reason)
	require.Equal(t, []ChannelPriceGroup{
		{ID: "new_api:basic", Name: "basic", Rate: "1"},
		{ID: "new_api:vip", Name: "vip", Rate: "0.25"},
	}, preview.groups)
	vip := parseNewAPIGroup(newAPI, "new_api:vip")
	require.NotNil(t, vip.entries["multi"].price)
	require.Equal(t, "1", findModelPriceItem(t, vip.entries["multi"].price, objects.PriceItemCodeUsage).Pricing.UsagePerUnit.String())
	require.Equal(t, "3", findModelPriceItem(t, vip.entries["multi"].price, objects.PriceItemCodeCompletion).Pricing.UsagePerUnit.String())
	require.NotNil(t, vip.entries["all"].price)
	require.NotContains(t, vip.entries, "onlyBasic")
	require.Equal(t, "unsupported", vip.entries["fixed"].reason)
	require.Equal(t, "ambiguous", vip.entries["same"].reason)
	for _, id := range []string{"new_api:missing", "new_api:all", "new_api:free", "sub2api:7"} {
		require.Empty(t, parseNewAPIGroup(newAPI, id).entries)
	}

	plaza := []byte(`{"code":0,"data":{"groups":[
		{"id":4,"name":"Studio","rate_multiplier":1,"models":[
			{"name":"multi","pricing":{"billing_mode":"token","input_price":1e-6,"output_price":2e-6}}]},
		{"id":7,"name":"Studio","rate_multiplier":2,"user_rate_multiplier":0.5,"models":[
			{"name":"multi","pricing":{"billing_mode":"token","input_price":1e-6,"output_price":4e-6}}]},
		{"id":8,"name":"Peak","peak_rate_enabled":true,"rate_multiplier":1,"models":[]}
	]}}`)
	require.Equal(t, "ambiguous", parseSub2APIPricing(plaza).entries["multi"].reason)
	chosen := parseSub2APIGroup(plaza, "sub2api:7")
	require.Len(t, chosen.groups, 2)
	require.Equal(t, "0.5", chosen.groups[1].Rate)
	require.NotNil(t, chosen.entries["multi"].price)
	require.Equal(t, "2", findModelPriceItem(t, chosen.entries["multi"].price, objects.PriceItemCodeCompletion).Pricing.UsagePerUnit.String())
	require.Empty(t, parseSub2APIGroup(plaza, "sub2api:8").entries)
	reused := strings.Replace(string(plaza), `"id":4`, `"id":7`, 1)
	require.Empty(t, parseSub2APIGroup([]byte(reused), "sub2api:7").entries)
}

func TestNewAPICatalogQuotesOnlyUnambiguousModelRates(t *testing.T) {
	catalog := parseNewAPIPricing([]byte(`{
		"success":true, "group_ratio":{"basic":0.4,"equal":"0.40","vip":0.25,"free":0},
		"data":[
			{"model_name":"gpt-6.3-astra","enable_groups":["basic","equal"],"model_ratio":1.25,"completion_ratio":6,"cache_ratio":"0.125","create_cache_ratio":1.25,"quota_type":0},
			{"model_name":"legacy","enable_group":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"multi","enable_groups":["basic","vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"all","enable_groups":["all"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"unknown","enable_groups":["private"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"free","enable_groups":["free"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"fixed","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":1,"model_price":5},
			{"model_name":"missing","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2},
			{"model_name":"tiered","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0,"billing_mode":"tiered_expr"},
			{"model_name":"plugin","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0,"billing_plugin_variants":[{}]},
			{"model_name":"currency","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0,"currency":"CNY"},
			{"model_name":"unit","enable_groups":["vip"],"model_ratio":2,"completion_ratio":2,"quota_type":0,"unit":"per_token"},
			{"model_name":"duplicate","enable_groups":["basic"],"model_ratio":2,"completion_ratio":2,"quota_type":0},
			{"model_name":"duplicate","enable_groups":["basic"],"model_ratio":2,"completion_ratio":3,"quota_type":0}
		]}`))
	require.Equal(t, "new_api", catalog.source)
	price := catalog.entries["gpt-6.3-astra"].price
	require.NotNil(t, price)
	require.NoError(t, price.Validate())
	for code, value := range map[objects.PriceItemCode]string{
		objects.PriceItemCodeUsage: "1", objects.PriceItemCodeCompletion: "6",
		objects.PriceItemCodePromptCachedToken: "0.125", objects.PriceItemCodeWriteCachedTokens: "1.25",
	} {
		require.Equal(t, value, findModelPriceItem(t, price, code).Pricing.UsagePerUnit.String())
	}
	require.NotNil(t, catalog.entries["legacy"].price)
	for _, id := range []string{"multi", "all", "unknown", "free", "duplicate"} {
		require.Equal(t, "ambiguous", catalog.entries[id].reason, id)
		require.Nil(t, catalog.entries[id].price, id)
	}
	for _, id := range []string{"fixed", "missing", "tiered", "plugin", "currency", "unit"} {
		require.Equal(t, "unsupported", catalog.entries[id].reason, id)
		require.Nil(t, catalog.entries[id].price, id)
	}
}

func TestNewAPIWriteCacheDurations(t *testing.T) {
	catalog := parseNewAPIPricing([]byte(`{
		"success":true,"group_ratio":{"basic":1},"data":[
			{"model_name":"claude-sonnet","enable_groups":["basic"],"model_ratio":1.5,"completion_ratio":5,"quota_type":0,"create_cache_ratio":1.25},
			{"model_name":"anthropic/claude-haiku","enable_groups":["basic"],"model_ratio":1.5,"completion_ratio":5,"quota_type":0,"create_cache_ratio":"1.25"},
			{"model_name":"claude-custom","enable_groups":["basic"],"model_ratio":1.5,"completion_ratio":5,"quota_type":0,"create_cache_ratio":1.25,"create_cache_1h_ratio":2.5},
			{"model_name":"extended","enable_groups":["basic"],"model_ratio":1.5,"completion_ratio":5,"quota_type":0,"create_cache_ratio":1.25,"create_cache_12h_ratio":2.5}
		]}`))
	for id, expected := range map[string]string{"claude-sonnet": "6", "anthropic/claude-haiku": "6", "claude-custom": "7.5"} {
		price := catalog.entries[id].price
		require.NotNil(t, price)
		require.NoError(t, price.Validate())
		write := findModelPriceItem(t, price, objects.PriceItemCodeWriteCachedTokens)
		require.Empty(t, write.Pricing.Mode)
		require.Len(t, write.PromptWriteCacheVariants, 2)
		require.Equal(t, "3.75", write.PromptWriteCacheVariants[0].Pricing.UsagePerUnit.String())
		require.Equal(t, expected, write.PromptWriteCacheVariants[1].Pricing.UsagePerUnit.String())
	}
	require.Equal(t, "unsupported", catalog.entries["extended"].reason)
	require.Nil(t, catalog.entries["extended"].price)
}

func TestSub2APICatalogScalesEffectivePriceAndRejectsVariableTariffs(t *testing.T) {
	catalog := parseSub2APIPricing([]byte(`{"code":0,"data":{"groups":[
		{"rate_multiplier":2,"user_rate_multiplier":"0.75","models":[
			{"name":"exact","pricing":{"billing_mode":"token","input_price":0.0000012,"output_price":"4e-6","cache_read_price":0.0000002,"cache_write_price":0.000003,"cache_write_1h_price":0.000006,"per_request_price":null,"intervals":[]},"official_pricing":{"input_price":1,"output_price":2}},
			{"name":"official","pricing":null,"official_pricing":{"input_price":1,"output_price":2}},
			{"name":"tiered","pricing":{"billing_mode":"token","input_price":1,"output_price":2,"intervals":[{}]}},
			{"name":"time","time_pricing":{"periods":[{}]},"pricing":{"billing_mode":"token","input_price":1,"output_price":2}},
			{"name":"effort","pricing":{"billing_mode":"token","input_price":1,"output_price":2,"reasoning_effort_multipliers":{"high":1.2}}},
			{"name":"fee","pricing":{"billing_mode":"per_request","input_price":1,"output_price":2}},
			{"name":"units","pricing":{"billing_mode":"token","unit":"per_million","input_price":1,"output_price":2}},
			{"name":"ttl","pricing":{"billing_mode":"token","input_price":1,"output_price":2,"cache_write_12h_price":1}},
			{"name":"missing","pricing":{"billing_mode":"token","input_price":1}},
			{"name":"extreme","pricing":{"billing_mode":"token","input_price":1,"output_price":1e9999999}},
			{"name":"conflict","pricing":{"billing_mode":"token","input_price":1,"output_price":2}}
		]},
		{"rate_multiplier":1,"models":[{"name":"conflict","pricing":{"billing_mode":"token","input_price":1,"output_price":2}}]},
		{"rate_multiplier":1,"peak_rate_enabled":true,"models":[{"name":"peak","pricing":{"billing_mode":"token","input_price":1,"output_price":2}}]}
	]}}`))
	require.Equal(t, "sub2api", catalog.source)
	price := catalog.entries["exact"].price
	require.NotNil(t, price)
	require.NoError(t, price.Validate())
	require.Equal(t, "0.9", findModelPriceItem(t, price, objects.PriceItemCodeUsage).Pricing.UsagePerUnit.String())
	require.Equal(t, "3", findModelPriceItem(t, price, objects.PriceItemCodeCompletion).Pricing.UsagePerUnit.String())
	require.Equal(t, "0.15", findModelPriceItem(t, price, objects.PriceItemCodePromptCachedToken).Pricing.UsagePerUnit.String())
	write := findModelPriceItem(t, price, objects.PriceItemCodeWriteCachedTokens)
	require.Empty(t, write.Pricing.Mode)
	require.Len(t, write.PromptWriteCacheVariants, 2)
	require.Equal(t, "2.25", write.PromptWriteCacheVariants[0].Pricing.UsagePerUnit.String())
	require.Equal(t, "4.5", write.PromptWriteCacheVariants[1].Pricing.UsagePerUnit.String())
	require.Equal(t, "ambiguous", catalog.entries["conflict"].reason)
	for _, id := range []string{"official", "tiered", "time", "effort", "fee", "units", "ttl", "missing", "extreme", "peak"} {
		require.Equal(t, "unsupported", catalog.entries[id].reason, id)
		require.Nil(t, catalog.entries[id].price, id)
	}
}

func TestDuplicateModelIDWithMissingOrForeignPrice(t *testing.T) {
	const usd = `{"id":"same","pricing":{"prompt":"0.000001","completion":"0.000004"}}`
	for _, other := range []string{
		`{"id":"same"}`,
		`{"id":"same","pricing":{"currency":"EUR","prompt":"0.000001","completion":"0.000004"}}`,
		`{"id":"same","pricing":{"unit":"per_request","prompt":1,"completion":4}}`,
	} {
		for _, pair := range []string{usd + "," + other, other + "," + usd} {
			raw := []byte(`{"data":[` + pair + `]}`)
			prices, err := ExtractModelPricing(channel.TypeOpenai, raw)
			require.NoError(t, err)
			require.Empty(t, prices)
			require.Empty(t, thirdPartyCodexPrices(raw))
			models, err := (&ModelFetcher{}).parseModelsResponse(channel.TypeOpenai, raw)
			require.NoError(t, err)
			require.NotEmpty(t, models)
			for _, model := range models {
				require.Equal(t, "same", model.ID)
				require.Nil(t, model.Pricing)
			}
		}
	}
}

func TestThirdPartyCodexRetainsOnlyDeclaredPriceIDs(t *testing.T) {
	for _, body := range []string{
		`{"models":[{"slug":"gpt-6.1-sol","pricing":{"prompt":"0.000001", "completion":"0.000004"}}]}`,
		`{"data":[{"id":"gpt-6.1-sol","metadata":{"pricing":{"input_per_million":1,"output_per_million":4}}}]}`,
	} {
		models, err := parseThirdPartyCodexModels([]byte(body))
		require.NoError(t, err)
		require.Equal(t, "gpt-6.1-sol", models[0].ID)
		require.True(t, completeTokenQuote(models[0].Pricing))
		for _, alias := range models[1:] {
			require.Nil(t, alias.Pricing)
		}
	}
}

func TestChannelPricePreviewSavedCodex(t *testing.T) {
	const model = "gpt-6.3-astra"
	const plaza = "/api/v1/model-plaza"
	svc, db := setupTestChannelService(t)
	defer db.Close()
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), db))
	ch, err := db.Channel.Create().SetName("price-relay").SetType(channel.TypeCodex).
		SetBaseURL("https://relay.example/v1").SetSupportedModels([]string{model, "custom"}).
		SetDefaultTestModel(model).SetCredentials(objects.ChannelCredentials{APIKey: "saved-test-key"}).
		SetSettings(&objects.ChannelSettings{HeaderOverrideOperations: []objects.OverrideOperation{
			{Op: "set", Path: "X-Private", Value: "private-header"},
		}}).Save(ctx)
	require.NoError(t, err)
	ch, err = db.Channel.Get(ctx, ch.ID)
	require.NoError(t, err)

	jar, err := cookiejar.New(nil)
	require.NoError(t, err)
	jar.SetCookies(&url.URL{Scheme: "https", Host: "relay.example", Path: "/"}, []*http.Cookie{{Name: "private", Value: "cookie"}})
	var paths []string
	plazaStatus := http.StatusNotFound
	plazaBody := `{"code":404,"message":"Model plaza is not enabled"}`
	change := false
	svc.httpClient = httpclient.NewHttpClientWithClient(&http.Client{Jar: jar, Transport: roundTripperFunc(func(req *http.Request) (*http.Response, error) {
		require.Equal(t, "relay.example", req.URL.Host)
		require.Equal(t, http.MethodGet, req.Method)
		paths = append(paths, req.URL.Path)
		status, body := plazaStatus, plazaBody
		headers := make(http.Header)
		switch req.URL.Path {
		case "/v1/models":
			require.Equal(t, "Bearer saved-test-key", req.Header.Get("Authorization"))
			require.Equal(t, "private-header", req.Header.Get("X-Private"))
			require.NotEmpty(t, req.URL.Query().Get("client_version"))
			status, body = 200, `{"data":[{"id":"gpt-6.3-astra"},{"id":"custom","pricing":{"prompt":"0.000001","completion":"0.000004"}}]}`
		case plaza, "/api/pricing":
			require.Empty(t, req.URL.RawQuery)
			for _, h := range []string{"Authorization", "X-Private", "Cookie", "X-Api-Key", "Version"} {
				require.Empty(t, req.Header.Get(h), h)
			}
			if req.URL.Path == "/api/pricing" {
				status, body = http.StatusOK, `{"success":true,"group_ratio":{"basic":1},"data":[{"model_name":"gpt-6.3-astra-high","quota_type":0,"model_ratio":1,"completion_ratio":2,"enable_groups":["basic"]}]}`
			}
			if status == http.StatusFound {
				headers.Set("Location", "https://other.example/untrusted")
			}
			if change {
				_, err := db.Channel.UpdateOneID(ch.ID).SetUpdatedAt(ch.UpdatedAt.Add(time.Minute)).Save(ctx)
				require.NoError(t, err)
			}
		default:
			t.Fatalf("unexpected price path %s", req.URL.Path)
		}
		return &http.Response{StatusCode: status, Header: headers, Body: io.NopCloser(strings.NewReader(body))}, nil
	})})
	operator := &ent.User{ID: 7, IsOwner: true}
	userCtx := authz.NewUserContext(contexts.WithUser(t.Context(), operator), operator.ID)
	_, err = svc.QuoteChannelPrices(userCtx, ch.ID, ch.UpdatedAt.Add(time.Second), nil)
	require.ErrorIs(t, err, ErrChannelUpdatedConcurrently)
	_, err = svc.QuoteChannelPrices(userCtx, ch.ID, ch.UpdatedAt, []string{"unlisted"})
	require.Error(t, err)
	require.Empty(t, paths)

	quote := func(ids ...string) ChannelPriceQuote {
		t.Helper()
		paths = nil
		result, err := svc.QuoteChannelPrices(userCtx, ch.ID, ch.UpdatedAt, ids)
		require.NoError(t, err)
		return result
	}
	result := quote(model)
	require.Equal(t, []string{plaza, "/v1/models"}, paths)
	require.Equal(t, "plaza_disabled", result.Reason)
	require.Equal(t, "none", result.Source)
	require.Empty(t, result.Models)
	result = quote("custom")
	require.Equal(t, "models", result.Source)
	require.Empty(t, result.Reason)
	require.Len(t, result.Models, 1)

	plazaStatus = http.StatusFound
	result = quote(model)
	require.Equal(t, []string{plaza, "/api/pricing", "/v1/models"}, paths)
	require.Equal(t, "no_match", result.Reason)
	require.Empty(t, result.Models)

	plazaStatus = http.StatusOK
	plazaBody = `{"code":0,"data":{"groups":[
		{"rate_multiplier":1,"models":[{"name":"custom","pricing":{"billing_mode":"token","input_price":1e-6,"output_price":2e-6}}]},
		{"rate_multiplier":2,"models":[{"name":"custom","pricing":{"billing_mode":"token","input_price":1e-6,"output_price":2e-6}}]}
	]}}`
	result = quote("custom")
	require.Equal(t, []string{plaza}, paths)
	require.Equal(t, "ambiguous", result.Reason)
	require.Empty(t, result.Models)
	result = quote()
	require.Equal(t, []string{plaza, "/v1/models"}, paths)
	require.Equal(t, "ambiguous", result.Reason)
	require.Empty(t, result.Models)

	plazaBody = `{"code":0,"data":{"groups":[{"rate_multiplier":0.5,"models":[{"name":"gpt-6.3-astra","pricing":{"billing_mode":"token","input_price":1e-6,"output_price":4e-6}}]}]}}`
	result = quote(model)
	require.Equal(t, []string{plaza}, paths)
	require.Equal(t, "sub2api", result.Source)
	require.Empty(t, result.Reason)
	result = quote()
	require.Equal(t, "mixed", result.Source)
	require.Len(t, result.Models, 2)
	require.Equal(t, "sub2api", result.Models[0].Source)
	require.Equal(t, "models", result.Models[1].Source)
	body, err := json.Marshal(result)
	require.NoError(t, err)
	require.Contains(t, string(body), `"usagePerUnit":"0.5"`)
	require.NotContains(t, string(body), "saved-test-key")
	require.NotContains(t, string(body), "private-header")
	require.Zero(t, db.ChannelModelPrice.Query().CountX(ctx))
	change = true
	_, err = svc.QuoteChannelPrices(userCtx, ch.ID, ch.UpdatedAt, []string{model})
	require.ErrorIs(t, err, ErrChannelUpdatedConcurrently)
}

func TestPublicPriceBase(t *testing.T) {
	for base, expected := range map[string]string{
		"https://relay.example/v1":               "https://relay.example",
		"wss://relay.example/mount/v1/#":         "https://relay.example/mount",
		"https://relay.example":                  "https://relay.example",
		"https://relay.example/v1?key=sensitive": "",
		"https://user:password@relay.example/v1": "",
		"https://relay.example/v1#secret":        "",
		"https://relay.example/custom":           "",
		"https://relay.example/../v1":            "",
		"https://api.openai.com/v1":              "",
		"https://chatgpt.com/backend-api/codex#": "",
	} {
		require.Equal(t, expected, publicPriceBase(&ent.Channel{Type: channel.TypeCodex, BaseURL: base}), base)
	}
}
