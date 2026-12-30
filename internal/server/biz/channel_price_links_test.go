package biz

import (
	"context"
	"strings"
	"testing"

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
