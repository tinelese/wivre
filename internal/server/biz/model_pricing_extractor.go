// 职责: 从 OpenAI 兼容服务商的模型列表响应中提取模型价格。
// 关联文件:
//   internal/server/biz/model_fetcher.go
//   internal/server/biz/channel_model_sync.go
// 注意事项:
//   仅保留正价格，避免零成本字段覆盖已有价格。

package biz

import (
	"bytes"
	"encoding/json"
	"fmt"
	"reflect"
	"strings"

	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
)

// supportsEndpointPricing reports whether a channel fetches models from an
// OpenAI-compatible endpoint whose response may include pricing.
func supportsEndpointPricing(t channel.Type) bool {
	if !t.IsOpenAI() {
		return false
	}

	switch t {
	case channel.TypeCodex,
		channel.TypeGithub,
		channel.TypeGithubCopilot,
		channel.TypeAntigravity,
		channel.TypeCline,
		channel.TypeVolcengine,
		channel.TypeQiniu,
		channel.TypeQiniuAnthropic:
		return false
	default:
		return true
	}
}

// ExtractModelPricing parses the provider model list and returns its positive
// endpoint prices indexed by model ID.
func ExtractModelPricing(channelType channel.Type, body []byte) (map[string]*objects.ModelPrice, error) {
	if !supportsEndpointPricing(channelType) {
		return make(map[string]*objects.ModelPrice), nil
	}

	response, err := extractRawModelResponse(body)
	if err != nil {
		return nil, err
	}

	items := response.Data
	models := make([]ModelIdentify, 0, len(items))
	for _, item := range items {
		var model struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(item, &model); err != nil {
			return nil, fmt.Errorf("failed to parse model ID for pricing: %w", err)
		}
		models = append(models, ModelIdentify{ID: model.ID})
	}

	return extractModelPricingFromRawItems(response, models), nil
}

// extractModelPricingFromRawItems is shared with parseModelsResponse so that
// attaching pricing does not decode the response body a second time.
func extractModelPricingFromRawItems(response commonModelsResponse, models []ModelIdentify) map[string]*objects.ModelPrice {
	prices := make(map[string]*objects.ModelPrice)
	conflicting := make(map[string]bool)
	for i, item := range response.Data {
		modelID := models[i].ID
		if modelID == "" || conflicting[modelID] {
			continue
		}

		priceItems, ok := extractModelPriceItems(item, response.endpointPriceTerms)
		// An unpriced or unsupported row also makes a duplicate ID
		// ambiguous, regardless of which row happened to come first.
		if !ok {
			delete(prices, modelID)
			conflicting[modelID] = true
			continue
		}

		// Never let the order of duplicate IDs select a conflicting tariff.
		if prior := prices[modelID]; prior != nil && !reflect.DeepEqual(prior.Items, priceItems) {
			delete(prices, modelID)
			conflicting[modelID] = true
			continue
		}
		prices[modelID] = &objects.ModelPrice{Items: priceItems}
	}

	return prices
}

func extractRawModelResponse(body []byte) (commonModelsResponse, error) {
	var direct []json.RawMessage
	if err := json.Unmarshal(body, &direct); err == nil && direct != nil {
		return commonModelsResponse{Data: direct}, nil
	}

	var response commonModelsResponse
	if err := json.Unmarshal(body, &response); err != nil {
		if err := ExtractJSONArray(body, &response.Data); err != nil {
			return commonModelsResponse{}, fmt.Errorf("failed to parse response: %w", err)
		}
	}

	return response, nil
}

// A provider may qualify prices on the list, model or individual price fields.
// The application stores USD per million tokens. Unsupported terms must not be
// treated as dollars or silently scaled by a factor of one million.
type endpointPriceTerms struct {
	Currency     json.RawMessage `json:"currency"`
	CurrencyCode json.RawMessage `json:"currency_code"`
	Unit         json.RawMessage `json:"unit"`
	PriceUnit    json.RawMessage `json:"price_unit"`
	PricingUnit  json.RawMessage `json:"pricing_unit"`
}

type endpointTokenQuote struct {
	endpointPriceTerms
	Prompt           json.RawMessage `json:"prompt"`
	Completion       json.RawMessage `json:"completion"`
	InputCacheReads  json.RawMessage `json:"input_cache_reads"`
	InputCacheWrites json.RawMessage `json:"input_cache_writes"`
}

type endpointMillionQuote struct {
	endpointPriceTerms
	InputPerMillion        json.RawMessage `json:"input_per_million"`
	OutputPerMillion       json.RawMessage `json:"output_per_million"`
	CachedInputPerMillion  json.RawMessage `json:"cached_input_per_million"`
	CachedOutputPerMillion json.RawMessage `json:"cached_output_per_million"`
}

type endpointTextQuote struct {
	endpointPriceTerms
	Input struct {
		endpointPriceTerms
		Price json.RawMessage `json:"price"`
		Cache struct {
			endpointPriceTerms
			Read  json.RawMessage `json:"read"`
			Write json.RawMessage `json:"write"`
		} `json:"cache"`
	} `json:"input"`
	Output struct {
		endpointPriceTerms
		Price json.RawMessage `json:"price"`
	} `json:"output"`
}

func endpointTerm(raw json.RawMessage) string {
	var value string
	if err := json.Unmarshal(raw, &value); err != nil {
		return ""
	}
	return strings.ToLower(strings.TrimSpace(value))
}

// The three known shapes have different defaults. Reject conflicting declarations
// even when each declaration on its own would be supported.
func endpointScale(fallback int64, terms ...endpointPriceTerms) int64 {
	var scale int64
	for _, term := range terms {
		for _, currency := range []json.RawMessage{term.Currency, term.CurrencyCode} {
			if len(currency) > 0 && endpointTerm(currency) != "usd" {
				return 0
			}
		}
		for _, unit := range []json.RawMessage{term.Unit, term.PriceUnit, term.PricingUnit} {
			if len(unit) == 0 {
				continue
			}
			var candidate int64
			switch strings.NewReplacer(" ", "_", "-", "_").Replace(endpointTerm(unit)) {
			case "per_token", "token", "usd/token":
				candidate = 1_000_000
			case "per_million", "per_million_tokens", "per_1m_tokens", "usd/1m_tokens", "usd/million_tokens":
				candidate = 1
			default:
				return 0
			}
			if scale != 0 && scale != candidate {
				return 0
			}
			scale = candidate
		}
	}
	if scale == 0 {
		return fallback
	}
	return scale
}

func extractModelPriceItems(item json.RawMessage, list endpointPriceTerms) ([]objects.ModelPriceItem, bool) {
	var model struct {
		endpointPriceTerms
		Pricing  endpointTokenQuote `json:"pricing"`
		Metadata struct {
			endpointPriceTerms
			Pricing endpointMillionQuote `json:"pricing"`
		} `json:"metadata"`
		Cost struct {
			endpointPriceTerms
			Text endpointTextQuote `json:"text"`
		} `json:"cost"`
	}
	if err := json.Unmarshal(item, &model); err != nil {
		return nil, false
	}
	if scale := endpointScale(1_000_000, list, model.endpointPriceTerms, model.Pricing.endpointPriceTerms); scale > 0 {
		if items, ok := extractSyntheticPricing(model.Pricing, scale); ok {
			return items, true
		}
	}
	if endpointScale(1, list, model.endpointPriceTerms, model.Metadata.endpointPriceTerms, model.Metadata.Pricing.endpointPriceTerms) == 1 {
		if items, ok := extractMetadataPricing(model.Metadata.Pricing); ok {
			return items, true
		}
	}
	text := model.Cost.Text
	if endpointScale(1, list, model.endpointPriceTerms, model.Cost.endpointPriceTerms, text.endpointPriceTerms,
		text.Input.endpointPriceTerms, text.Output.endpointPriceTerms, text.Input.Cache.endpointPriceTerms) != 1 {
		return nil, false
	}
	return extractCostPricing(text)
}

func extractSyntheticPricing(raw endpointTokenQuote, scale int64) ([]objects.ModelPriceItem, bool) {
	items := make([]objects.ModelPriceItem, 0, 4)
	add := func(code objects.PriceItemCode, raw json.RawMessage) {
		value, ok := parseEndpointPrice(raw, scale == 1_000_000 || bytes.HasPrefix(bytes.TrimSpace(raw), []byte{'"'}))
		if !ok {
			return
		}
		items = append(items, modelPriceItem(code, value.Mul(decimal.NewFromInt(scale))))
	}

	add(objects.PriceItemCodeUsage, raw.Prompt)
	add(objects.PriceItemCodeCompletion, raw.Completion)
	add(objects.PriceItemCodePromptCachedToken, raw.InputCacheReads)
	add(objects.PriceItemCodeWriteCachedTokens, raw.InputCacheWrites)

	return items, len(items) > 0
}

func extractMetadataPricing(raw endpointMillionQuote) ([]objects.ModelPriceItem, bool) {
	items := make([]objects.ModelPriceItem, 0, 4)
	add := func(code objects.PriceItemCode, raw json.RawMessage) {
		value, ok := parseEndpointPrice(raw, false)
		if !ok {
			return
		}
		items = append(items, modelPriceItem(code, value))
	}

	add(objects.PriceItemCodeUsage, raw.InputPerMillion)
	add(objects.PriceItemCodeCompletion, raw.OutputPerMillion)
	add(objects.PriceItemCodePromptCachedToken, raw.CachedInputPerMillion)
	add(objects.PriceItemCodeWriteCachedTokens, raw.CachedOutputPerMillion)

	return items, len(items) > 0
}

func extractCostPricing(raw endpointTextQuote) ([]objects.ModelPriceItem, bool) {
	items := make([]objects.ModelPriceItem, 0, 4)
	add := func(code objects.PriceItemCode, raw json.RawMessage) {
		value, ok := parseEndpointPrice(raw, false)
		if !ok {
			return
		}
		items = append(items, modelPriceItem(code, value))
	}

	add(objects.PriceItemCodeUsage, raw.Input.Price)
	add(objects.PriceItemCodeCompletion, raw.Output.Price)
	add(objects.PriceItemCodePromptCachedToken, raw.Input.Cache.Read)

	writeItem, ok := extractCacheWritePrice(raw.Input.Cache.Write)
	if ok {
		items = append(items, writeItem)
	}

	return items, len(items) > 0
}

func extractCacheWritePrice(raw json.RawMessage) (objects.ModelPriceItem, bool) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 || bytes.Equal(trimmed, []byte("null")) {
		return objects.ModelPriceItem{}, false
	}

	if trimmed[0] != '{' {
		value, ok := parseEndpointPrice(trimmed, false)
		if !ok {
			return objects.ModelPriceItem{}, false
		}
		return modelPriceItem(objects.PriceItemCodeWriteCachedTokens, value), true
	}

	var variants map[string]json.RawMessage
	if err := json.Unmarshal(trimmed, &variants); err != nil {
		return objects.ModelPriceItem{}, false
	}

	fiveMin, hasFiveMin := firstPositivePrice(variants, "5m", "30m")
	oneHour, hasOneHour := firstPositivePrice(variants, "1h", "12h")
	if !hasFiveMin && !hasOneHour {
		return objects.ModelPriceItem{}, false
	}

	item := objects.ModelPriceItem{ItemCode: objects.PriceItemCodeWriteCachedTokens}
	if hasFiveMin && hasOneHour {
		// Aggregate cached-write usage has no TTL, so neither variant is a safe fallback.
		item.Pricing = objects.Pricing{}
	} else if hasFiveMin {
		item.Pricing = usagePricing(fiveMin)
	} else {
		item.Pricing = usagePricing(oneHour)
	}
	if hasFiveMin {
		item.PromptWriteCacheVariants = append(item.PromptWriteCacheVariants, objects.PromptWriteCacheVariant{
			VariantCode: objects.PromptWriteCacheVariantCode5Min,
			Pricing:     usagePricing(fiveMin),
		})
	}
	if hasOneHour {
		item.PromptWriteCacheVariants = append(item.PromptWriteCacheVariants, objects.PromptWriteCacheVariant{
			VariantCode: objects.PromptWriteCacheVariantCode1Hour,
			Pricing:     usagePricing(oneHour),
		})
	}

	return item, true
}

func firstPositivePrice(values map[string]json.RawMessage, keys ...string) (decimal.Decimal, bool) {
	for _, key := range keys {
		value, ok := parseEndpointPrice(values[key], false)
		if ok {
			return value, true
		}
	}

	return decimal.Zero, false
}

func parseEndpointPrice(raw json.RawMessage, allowDollarPrefix bool) (decimal.Decimal, bool) {
	trimmed := strings.TrimSpace(string(raw))
	if trimmed == "" || trimmed == "null" {
		return decimal.Zero, false
	}

	if trimmed[0] == '"' {
		var value string
		if err := json.Unmarshal(raw, &value); err != nil {
			return decimal.Zero, false
		}
		trimmed = strings.TrimSpace(value)
		if allowDollarPrefix {
			trimmed = strings.TrimPrefix(trimmed, "$")
			trimmed = strings.TrimSpace(trimmed)
		}
	} else if allowDollarPrefix {
		return decimal.Zero, false
	}

	if len(trimmed) > 80 {
		return decimal.Zero, false
	}
	value, err := decimal.NewFromString(trimmed)
	if err != nil || !value.IsPositive() || value.Exponent() < -64 || value.Exponent() > 32 {
		return decimal.Zero, false
	}

	return value, true
}

func modelPriceItem(code objects.PriceItemCode, value decimal.Decimal) objects.ModelPriceItem {
	return objects.ModelPriceItem{
		ItemCode: code,
		Pricing:  usagePricing(value),
	}
}

func usagePricing(value decimal.Decimal) objects.Pricing {
	return objects.Pricing{
		Mode:         objects.PricingModeUsagePerUnit,
		UsagePerUnit: &value,
	}
}
