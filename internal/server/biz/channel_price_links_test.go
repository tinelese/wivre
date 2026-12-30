package biz

import (
	"context"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/model"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
)

func TestPriceLinkExactProviderAndContext(t *testing.T) {
	idx := buildReferenceIndex([]byte(`{"providers":{
		"openai":{"models":[
			{"id":"shared","cost":{"input":1,"output":3,"cache_read":0,
				"tiers":[{"tier":{"type":"context","size":10},"input":2,"output":7}]}},
			{"id":"absent","cost":{"input":1}},
			{"id":"negative","cost":{"input":1,"output":-1}}
		]},
		"google":{"models":[{"id":"shared","cost":{"input":0,"output":0}}]}
	}}`))
	ref := idx.find(channel.TypeCodex, "shared")
	require.NotNil(t, ref)
	require.Equal(t, "openai", ref.provider)
	require.Same(t, ref, idx.find(channel.TypeOpenaiResponses, "shared-high"))
	require.Same(t, ref, idx.find(channel.TypeOpenaiResponses, "openai/shared"))
	require.Equal(t, []int{10}, ref.thresholds)
	require.Equal(t, "1", ref.price(10).Items[0].Pricing.UsagePerUnit.String())
	require.Equal(t, "7", ref.price(11).Items[1].Pricing.UsagePerUnit.String())
	require.Equal(t, "0", ref.price(11).Items[2].Pricing.UsagePerUnit.String())
	require.Equal(t, "google", idx.find(channel.TypeAntigravity, "shared").provider)
	require.Nil(t, idx.find(channel.TypeXai, "shared"))
	for _, id := range []string{"absent", "negative", "SHARED", "shared-2026", "notopenai/shared"} {
		require.Nil(t, idx.find(channel.TypeCodex, id))
	}
}

func TestPriceLinkPreviewMatchesUsageWithoutSaving(t *testing.T) {
	svc, client := setupTestChannelService(t)
	defer client.Close()
	ctx := channelAutoPriceTestContext(client)
	const id = "gpt-6.3-astra"
	ch := createAutoPriceTestChannel(t, ctx, client, "Offline price", []string{id, "unlisted", "own-rate"})
	createModelLibraryEntry(t, ctx, client, "own-rate", model.StatusEnabled, objects.ModelCardCost{Input: 0.125})
	_, err := svc.AutomaticChannelPrices(context.Background(), ch.ID)
	require.Error(t, err)
	preview, err := svc.AutomaticChannelPrices(ctx, ch.ID)
	require.NoError(t, err)
	require.Len(t, preview, 3)
	require.Equal(t, "catalog", preview[0].Source)
	require.Equal(t, "openai", preview[0].Provider)
	require.Equal(t, "unmatched", preview[1].Source)
	require.Nil(t, preview[1].Price)
	require.Equal(t, "library", preview[2].Source)
	require.Zero(t, client.ChannelModelPrice.Query().CountX(ctx))

	enabled := &Channel{Channel: ch}
	svc.SetEnabledChannelsForTest([]*Channel{enabled})
	logs := &UsageLogService{ChannelService: svc}
	usage := &llm.Usage{PromptTokens: 10, CompletionTokens: 3, TotalTokens: 13}
	_, total, ref := logs.computeUsageCost(ctx, ch.ID, id, usage)
	require.NotNil(t, total)
	require.True(t, strings.HasPrefix(ref, "catalog:openai:"+id+":"))
	require.InDelta(t, (8.0*10+40*3)/1e6, *total, 1e-10)
	_, total, _ = logs.computeUsageCost(ctx, ch.ID, "unlisted", usage)
	require.Nil(t, total)
	require.NoError(t, svc.SystemService.SetGeneralSettings(ctx, SystemGeneralSettings{CurrencyCode: "CNY"}))
	preview, err = svc.AutomaticChannelPrices(ctx, ch.ID)
	require.NoError(t, err)
	require.Equal(t, "currency", preview[0].Source)
	require.Nil(t, preview[0].Price)
	_, total, _ = logs.computeUsageCost(ctx, ch.ID, id, usage)
	require.Nil(t, total)
	enabled.cachedModelPrices = map[string]*ent.ChannelModelPrice{
		id: {Price: *preview[2].Price, ReferenceID: "manual"},
	}
	_, total, ref = logs.computeUsageCost(ctx, ch.ID, id, usage)
	require.NotNil(t, total)
	require.InDelta(t, 0.125*10/1e6, *total, 1e-10)
	require.Equal(t, "manual", ref)
}

func TestDeepSeekAutomaticReference(t *testing.T) {
	ctx := WithModelLibraryPriceMemo(t.Context())
	require.False(t, modelLibraryPriceMemoFromContext(ctx).quotedAt.IsZero())
	for _, tc := range []struct {
		when string
		want string
	}{
		{"2026-12-30T00:59:59Z", "offPeak"}, {"2026-12-30T01:00:00Z", "peak"},
		{"2026-12-30T03:59:59Z", "peak"}, {"2026-12-30T04:00:00Z", "offPeak"},
		{"2026-12-30T06:00:00Z", "peak"}, {"2026-12-30T10:00:00Z", "offPeak"},
		{"2027-02-08T06:15:00Z", "offPeak"}, {"2027-02-14T06:15:00Z", "offPeak"},
		{"2027-02-15T06:15:00Z", "peak"}, {"2028-01-10T06:15:00Z", "calendar"},
	} {
		at, err := time.Parse(time.RFC3339, tc.when)
		require.NoError(t, err)
		for _, model := range []string{"deepseek-flash", "deepseek-v4-flash", "deepseek-v4-pro"} {
			r := bundledReferences().find(channel.TypeDeepseek, model)
			require.NotNil(t, r)
			for _, code := range []string{"USD", "CNY"} {
				price, source, ref := r.quote(code, 10, at)
				require.Equal(t, tc.want, source)
				if tc.want == "calendar" {
					require.Nil(t, price)
					continue
				}
				require.Contains(t, ref, code)
				want := 0.15
				if code == "CNY" {
					want = 1
				}
				if model == "deepseek-v4-pro" {
					want = 0.66
					if code == "CNY" {
						want = 4.5
					}
				}
				if source == "peak" {
					want *= 2
				}
				require.Equal(t, want, price.Items[0].Pricing.UsagePerUnit.InexactFloat64())
			}
		}
	}
}

func TestAutomaticRatesDoNotTreatUncoveredUsageAsFree(t *testing.T) {
	idx := buildReferenceIndex([]byte(`{"providers":{"openai":{"models":[{"id":"a","cost":{"input":1,"output":2}},{"id":"b","cost":{"input":1,"output":2,"cache_read":0}}]}}}`))
	require.Len(t, idx["a"], 1)
	require.Len(t, idx["b"], 1)
	withCache := &llm.Usage{PromptTokens: 50, PromptTokensDetails: &llm.PromptTokensDetails{CachedTokens: 20}}
	require.False(t, referenceCoversUsage(idx["a"][0].price(50), withCache))
	require.True(t, referenceCoversUsage(idx["b"][0].price(50), withCache))
	withCache.PromptTokensDetails.WriteCached1HourTokens = 10
	require.False(t, referenceCoversUsage(idx["b"][0].price(50), withCache))
	require.False(t, referenceCoversUsage(idx["a"][0].price(50), &llm.Usage{CompletionTokensDetails: &llm.CompletionTokensDetails{AudioTokens: 3}}))
}
