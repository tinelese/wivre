package biz

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"math"
	"slices"
	"strings"
	"sync"

	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/model"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
)

// ChannelPriceLink describes the reference used when a channel has no override.
type ChannelPriceLink struct {
	ModelID           string
	ReferenceModel    string
	Provider          string
	Source            string
	Price             *objects.ModelPrice
	ContextThresholds []int
}

// Reference prices are versioned with Wivre. Never contact the network,
// refresh mirrors or retain provider credentials while billing a request.
// A signed-in administrator can override a model or enter a converted rate.
type referenceRates struct {
	Input      *float64 `json:"input"`
	Output     *float64 `json:"output"`
	CacheRead  *float64 `json:"cache_read"`
	CacheWrite *float64 `json:"cache_write"`
}

type referenceSchedule struct {
	referenceRates
	Tiers []struct {
		referenceRates
		Tier struct {
			Size int    `json:"size"`
			Type string `json:"type"`
		} `json:"tier"`
	} `json:"tiers"`
	Legacy *referenceRates `json:"context_over_200k"`
}

type linkedReference struct {
	provider, model, reference string
	thresholds                 []int
	prices                     []objects.ModelPrice
}

func (r *linkedReference) price(contextTokens int64) *objects.ModelPrice {
	// Context tiers choose a price for the entire request, including output
	// and cache, based on the prompt before subtracting cached tokens.
	for i, size := range r.thresholds {
		if contextTokens <= int64(size) {
			return &r.prices[i]
		}
	}
	return &r.prices[len(r.thresholds)]
}

func (r referenceRates) modelPrice() (objects.ModelPrice, bool) {
	if r.Input == nil || r.Output == nil {
		return objects.ModelPrice{}, false
	}
	items := make([]objects.ModelPriceItem, 0, 4)
	for _, pair := range []struct {
		code objects.PriceItemCode
		rate *float64
	}{
		{objects.PriceItemCodeUsage, r.Input},
		{objects.PriceItemCodeCompletion, r.Output},
		{objects.PriceItemCodePromptCachedToken, r.CacheRead},
		{objects.PriceItemCodeWriteCachedTokens, r.CacheWrite},
	} {
		if pair.rate == nil {
			continue
		}
		v := *pair.rate
		if v < 0 || math.IsInf(v, 0) || math.IsNaN(v) {
			return objects.ModelPrice{}, false
		}
		rate := decimal.NewFromFloat(v)
		items = append(items, objects.ModelPriceItem{ItemCode: pair.code, Pricing: objects.Pricing{
			Mode: objects.PricingModeUsagePerUnit, UsagePerUnit: &rate,
		}})
	}
	return objects.ModelPrice{Items: items}, true
}

func newLinkedReference(provider, id string, cost referenceSchedule) *linkedReference {
	base, ok := cost.modelPrice()
	if !ok || provider == "" || id == "" {
		return nil
	}
	b, _ := json.Marshal(cost)
	hash := sha256.Sum256(b)
	result := &linkedReference{
		model: id, provider: provider, thresholds: []int{}, prices: []objects.ModelPrice{base},
		reference: fmt.Sprintf("catalog:%s:%s:%x", provider, id, hash[:8]),
	}
	bySize := map[int]referenceRates{}
	for _, t := range cost.Tiers {
		if _, exists := bySize[t.Tier.Size]; exists || t.Tier.Type != "context" || t.Tier.Size <= 0 {
			return nil
		}
		bySize[t.Tier.Size] = t.referenceRates
	}
	if len(cost.Tiers) == 0 && cost.Legacy != nil {
		bySize[200000] = *cost.Legacy
	}
	for threshold := range bySize {
		result.thresholds = append(result.thresholds, threshold)
	}
	slices.Sort(result.thresholds)
	rates := cost.referenceRates
	for _, threshold := range result.thresholds {
		next := bySize[threshold]
		if next.Input != nil {
			rates.Input = next.Input
		}
		if next.Output != nil {
			rates.Output = next.Output
		}
		if next.CacheRead != nil {
			rates.CacheRead = next.CacheRead
		}
		if next.CacheWrite != nil {
			rates.CacheWrite = next.CacheWrite
		}
		price, ok := rates.modelPrice()
		if !ok {
			return nil
		}
		result.prices = append(result.prices, price)
	}
	return result
}

type referenceIndex map[string][]*linkedReference

func buildReferenceIndex(data []byte) referenceIndex {
	var file struct {
		Providers map[string]struct {
			Models []struct {
				ID        string            `json:"id"`
				Canonical string            `json:"canonical_model_id"`
				Cost      referenceSchedule `json:"cost"`
			} `json:"models"`
		} `json:"providers"`
	}
	if json.Unmarshal(data, &file) != nil {
		return nil
	}
	index := referenceIndex{}
	for provider, source := range file.Providers {
		for _, entry := range source.Models {
			r := newLinkedReference(provider, entry.ID, entry.Cost)
			if r == nil {
				continue
			}
			keys := []string{entry.ID, provider + "/" + entry.ID}
			if entry.Canonical != "" && catalogLastIDSegment(entry.Canonical) == catalogLastIDSegment(entry.ID) {
				keys = append(keys, entry.Canonical)
			}
			for _, key := range uniqueNonEmptyModelIDs(keys) {
				index[key] = append(index[key], r)
			}
		}
	}
	return index
}

var bundledReferences = sync.OnceValue(func() referenceIndex {
	return buildReferenceIndex(catalogFallbackJSON)
})

func (index referenceIndex) find(kind channel.Type, id string) *linkedReference {
	brand, _, _ := strings.Cut(string(kind), "_")
	switch brand {
	case "codex":
		brand = "openai"
	case "claudecode":
		brand = "anthropic"
	case "gemini", "antigravity":
		brand = "google"
	}
	for _, candidate := range modelLibraryPriceModelIDCandidates(id) {
		options := index[candidate]
		if len(options) == 0 {
			continue
		}
		if len(options) == 1 {
			return options[0]
		}
		var own *linkedReference
		for _, option := range options {
			if option.provider == brand {
				if own != nil {
					return nil
				}
				own = option
			}
		}
		return own
	}
	return nil
}

// AutomaticChannelPrices reports the fallback available behind each
// override, including disabled channels. Batch the preview to avoid one
// database read per supported model in a large channel.
func (svc *ChannelService) AutomaticChannelPrices(ctx context.Context, id int) ([]*ChannelPriceLink, error) {
	if err := authz.RequireScope(ctx, scopes.ScopeReadChannels); err != nil {
		return nil, err
	}
	db := svc.entFromContext(ctx)
	ch, err := db.Channel.Query().Where(channel.ID(id)).
		Select(channel.FieldType, channel.FieldSupportedModels).Only(ctx)
	if err != nil {
		return nil, fmt.Errorf("read supported models: %w", err)
	}
	settings, err := svc.SystemService.GeneralSettings(ctx)
	if err != nil {
		return nil, fmt.Errorf("read pricing currency: %w", err)
	}
	ids := uniqueNonEmptyModelIDs(ch.SupportedModels)
	var candidates []string
	for _, key := range ids {
		candidates = append(candidates, modelLibraryPriceModelIDCandidates(key)...)
	}
	candidates = uniqueNonEmptyModelIDs(candidates)
	prices := map[string]*objects.ModelPrice{}
	for start := 0; start < len(candidates); start += channelModelPriceQueryBatchSize {
		end := min(start+channelModelPriceQueryBatchSize, len(candidates))
		items, err := authz.RunAsHost(ctx, db, "model-price-fallback", func(hostCtx context.Context) ([]*ent.Model, error) {
			return ent.FromContext(hostCtx).Model.Query().
				Where(model.ModelIDIn(candidates[start:end]...), model.StatusIn(model.StatusEnabled, model.StatusDisabled)).
				Select(model.FieldModelID, model.FieldModelCard).All(hostCtx)
		})
		if err != nil {
			return nil, fmt.Errorf("read model library rates: %w", err)
		}
		for _, item := range items {
			if price, ok := modelCardToChannelModelPrice(item.ModelCard); ok {
				prices[item.ModelID] = &price
			}
		}
	}
	links := make([]*ChannelPriceLink, 0, len(ids))
	for _, key := range ids {
		link := &ChannelPriceLink{ModelID: key, Source: "unmatched", ContextThresholds: []int{}}
		links = append(links, link)
		for _, candidate := range modelLibraryPriceModelIDCandidates(key) {
			if price := prices[candidate]; price != nil {
				link.Source, link.ReferenceModel, link.Price = "library", candidate, price
				break
			}
		}
		if link.Price != nil {
			continue
		}
		if r := bundledReferences().find(ch.Type, key); r != nil {
			link.ReferenceModel, link.Provider = r.model, r.provider
			if settings.CurrencyCode != "USD" {
				link.Source = "currency"
				continue
			}
			link.Source, link.Price, link.ContextThresholds = "catalog", r.price(0), r.thresholds
		}
	}
	return links, nil
}
