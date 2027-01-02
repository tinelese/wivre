package biz

import (
	"context"
	"strings"
	"time"

	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channelmodelprice"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
)

// ChannelProbeUsage has disjoint buckets. The gateway's unified prompt count
// includes cache reads and writes. The response must not charge them twice.
type ChannelProbeUsage struct {
	InputTokens      int64 `json:"inputTokens"`
	OutputTokens     int64 `json:"outputTokens"`
	CacheReadTokens  int64 `json:"cacheReadTokens"`
	CacheWriteTokens int64 `json:"cacheWriteTokens"`
	write5m, write1h int64
}

type ChannelProbeCostItem struct {
	ItemCode        objects.PriceItemCode               `json:"itemCode"`
	Quantity        int64                               `json:"quantity"`
	Subtotal        string                              `json:"subtotal"`
	PricePerMillion string                              `json:"pricePerMillion,omitempty"`
	Variant         objects.PromptWriteCacheVariantCode `json:"variant,omitempty"`
}

func (u *ChannelProbeUsage) totalTokens() int64 {
	return u.InputTokens + u.OutputTokens + u.CacheReadTokens + u.CacheWriteTokens
}

// Only carry counts across this boundary. In particular, ignore an upstream
// usage.cost, balance, raw text, thinking, request IDs and arbitrary metadata.
func normalizedProbeUsage(usage *llm.Usage) *ChannelProbeUsage {
	if usage == nil || usage.PromptTokens <= 0 || usage.CompletionTokens <= 0 ||
		usage.TotalTokens <= 0 || usage.TotalTokens-usage.CompletionTokens != usage.PromptTokens ||
		usage.Realtime != nil {
		return nil
	}
	u := &ChannelProbeUsage{InputTokens: usage.PromptTokens, OutputTokens: usage.CompletionTokens}
	if detail := usage.PromptTokensDetails; detail != nil {
		u.CacheReadTokens = detail.CachedTokens
		u.write5m, u.write1h = detail.WriteCached5MinTokens, detail.WriteCached1HourTokens
		if detail.AudioTokens != 0 || detail.ImageTokens != 0 || u.CacheReadTokens < 0 || u.CacheReadTokens > u.InputTokens ||
			u.write5m < 0 || u.write5m > u.InputTokens-u.CacheReadTokens || u.write1h < 0 ||
			u.write1h > u.InputTokens-u.CacheReadTokens-u.write5m || detail.WriteCachedTokens < 0 ||
			detail.WriteCachedTokens > u.InputTokens-u.CacheReadTokens ||
			detail.WriteCachedTokens != 0 && detail.WriteCachedTokens < u.write5m+u.write1h {
			return nil
		}
		u.CacheWriteTokens = max(detail.WriteCachedTokens, u.write5m+u.write1h)
		u.InputTokens -= u.CacheReadTokens + u.CacheWriteTokens
	}
	if d := usage.CompletionTokensDetails; d != nil && (d.AudioTokens != 0 || d.ImageTokens != nil && *d.ImageTokens != 0) {
		return nil
	}
	for _, parts := range [][]llm.ModalityTokenCount{usage.PromptModalityTokenDetails, usage.CompletionModalityTokenDetails} {
		for _, part := range parts {
			if part.TokenCount < 0 || part.TokenCount > 0 && !strings.EqualFold(part.Modality, "text") {
				return nil
			}
		}
	}
	return u
}

func (u *ChannelProbeUsage) gatewayUsage() *llm.Usage {
	return &llm.Usage{
		PromptTokens: u.totalTokens() - u.OutputTokens, CompletionTokens: u.OutputTokens, TotalTokens: u.totalTokens(),
		PromptTokensDetails: &llm.PromptTokensDetails{
			CachedTokens: u.CacheReadTokens, WriteCachedTokens: u.CacheWriteTokens,
			WriteCached5MinTokens: u.write5m, WriteCached1HourTokens: u.write1h,
		},
	}
}

type probePrice struct {
	price        *objects.ModelPrice
	reference    *linkedReference
	unit, source string
	at           time.Time
}

// Capture the same precedence as usage logging before starting the paid
// request. A disabled draft has no enabled-channel cache entry. Read its
// saved price directly. A query error is never permission to use a fallback.
func (svc *ChannelService) probePrice(ctx context.Context, ch *ent.Channel, model string) probePrice {
	settings, err := svc.SystemService.GeneralSettings(ctx)
	if err != nil || settings.CurrencyCode == "" {
		return probePrice{}
	}
	rate := probePrice{unit: settings.CurrencyCode, at: time.Now()}
	db := svc.entFromContext(ctx)
	saved, err := authz.RunAsHost(ctx, db, "channel-probe-price", func(host context.Context) (*ent.ChannelModelPrice, error) {
		return db.ChannelModelPrice.Query().
			Where(channelmodelprice.ChannelID(ch.ID), channelmodelprice.ModelID(model)).
			Only(host)
	})
	if err == nil {
		rate.price, rate.source = &saved.Price, "channel"
		return rate
	}
	if !ent.IsNotFound(err) {
		return probePrice{}
	}
	price, ok, err := svc.resolveLibraryRate(ctx, model)
	if err != nil {
		return probePrice{}
	}
	if ok {
		rate.price, rate.source = price, "library"
		return rate
	}
	rate.reference, rate.source = bundledReferences().find(ch.Type, model), "catalog"
	return rate
}

func (rate probePrice) apply(result *ChannelProbeResult) {
	if result.Usage == nil {
		return
	}
	result.PriceReason = "unpriced"
	usage := result.Usage.gatewayUsage()
	if rate.reference != nil {
		rate.price, _, _ = rate.reference.quote(rate.unit, usage.PromptTokens, rate.at)
	}
	if rate.price == nil || rate.unit == "" || rate.price.Validate() != nil {
		return
	}
	items := effectivePriceItems(*rate.price, rate.at)
	if !referenceCoversUsage(&objects.ModelPrice{Items: items}, usage) {
		return
	}
	rates := make(map[objects.PriceItemCode]objects.ModelPriceItem, len(items))
	for _, item := range items {
		if _, duplicate := rates[item.ItemCode]; duplicate {
			return
		}
		rates[item.ItemCode] = item
	}
	// A partial tariff must never display a smaller total that silently
	// counts a nonzero bucket as free.
	if _, ok := rates[objects.PriceItemCodeUsage]; !ok && result.Usage.InputTokens > 0 {
		return
	}
	if _, ok := rates[objects.PriceItemCodeCompletion]; !ok {
		return
	}

	parts, total := computeUsageCostWithItems(usage, items, llm.APIFormat(result.APIFormat))
	breakdown := make([]ChannelProbeCostItem, 0, len(parts))
	for _, part := range parts {
		item := rates[part.ItemCode]
		pricing := item.Pricing
		if part.PromptWriteCacheVariantCode != "" {
			pricing = item.FindPromptWriteCacheVariantPricing(part.PromptWriteCacheVariantCode)
		}
		if part.Quantity == 0 && pricing.Mode == "" {
			continue
		}
		if pricing.Validate() != nil || part.Subtotal.IsNegative() {
			return
		}
		line := ChannelProbeCostItem{
			ItemCode: part.ItemCode, Quantity: part.Quantity, Subtotal: part.Subtotal.String(),
			Variant: part.PromptWriteCacheVariantCode,
		}
		if pricing.Mode == objects.PricingModeUsagePerUnit {
			line.PricePerMillion = pricing.UsagePerUnit.String()
		}
		breakdown = append(breakdown, line)
	}
	if len(breakdown) == 0 {
		return
	}
	result.ExpectedCost, result.ExpectedUnit = total.String(), rate.unit
	result.CostItems, result.PriceSource, result.PriceReason = breakdown, rate.source, ""
	if result.Billing == nil {
		return
	}
	if result.Billing.Unit != rate.unit || result.Billing.Unit == "quota" || result.Billing.Unit == "unknown" {
		result.PriceReason = "unit"
		return
	}
	if amount, err := decimal.NewFromString(result.Billing.Amount); err == nil {
		result.Difference = amount.Sub(total).String()
	}
}
