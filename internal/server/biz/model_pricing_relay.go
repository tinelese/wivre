package biz

import (
	"encoding/json"
	"slices"
	"strconv"
	"strings"
	"unicode"

	"github.com/samber/lo"
	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/internal/objects"
)

type providerPriceCatalog struct {
	source  string
	reason  string
	entries map[string]providerPriceEntry
	groups  []ChannelPriceGroup
}

// ChannelPriceGroup is a public catalog entry. A choice only filters the
// downloaded catalog. It is never a header, upstream path or account claim.
type ChannelPriceGroup struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Rate string `json:"rate"`
}

func validPriceGroup(name string) bool {
	if name == "" || len(name) > 128 || strings.TrimSpace(name) != name {
		return false
	}
	for _, r := range name {
		if !unicode.IsPrint(r) {
			return false
		}
	}
	return true
}

func (c *providerPriceCatalog) recordGroup(id, name string, rate decimal.Decimal) {
	if !validPriceGroup(name) || !rate.IsPositive() || len(c.groups) >= 256 {
		return
	}
	value := rate.String()
	if len(value) <= 48 {
		c.groups = append(c.groups, ChannelPriceGroup{ID: id, Name: name, Rate: value})
	}
}

func (c providerPriceCatalog) hasGroup(id string) bool {
	return slices.ContainsFunc(c.groups, func(g ChannelPriceGroup) bool { return g.ID == id })
}

type providerPriceEntry struct {
	price  *objects.ModelPrice
	reason string
}

// Without a verified account group, every public offer for the exact ID must
// agree. Do not resolve disagreements by catalog order or the cheapest group.
func (c providerPriceCatalog) add(id string, entry providerPriceEntry) {
	if id == "" || strings.TrimSpace(id) != id {
		return
	}
	if previous, exists := c.entries[id]; exists {
		if previous.price == nil || entry.price == nil || !previous.price.Equals(*entry.price) {
			c.entries[id] = providerPriceEntry{reason: "ambiguous"}
		}
		return
	}
	c.entries[id] = entry
}

// The first amount is already in USD / million. Remaining amounts are the
// provider's output and optional cache figures, multiplied by the same basis.
func tokenCatalogEntry(input, basis decimal.Decimal, output, read, write, hour json.RawMessage) providerPriceEntry {
	unsupported := providerPriceEntry{reason: "unsupported"}
	if !input.IsPositive() || !basis.IsPositive() {
		return unsupported
	}
	items := []objects.ModelPriceItem{modelPriceItem(objects.PriceItemCodeUsage, input)}
	amount, ok := parseEndpointPrice(output, false)
	if !ok {
		return unsupported
	}
	items = append(items, modelPriceItem(objects.PriceItemCodeCompletion, amount.Mul(basis)))
	if presentPrice(read) {
		v, ok := parseEndpointPrice(read, false)
		if !ok {
			return unsupported
		}
		items = append(items, modelPriceItem(objects.PriceItemCodePromptCachedToken, v.Mul(basis)))
	}
	if presentPrice(write) {
		v, ok := parseEndpointPrice(write, false)
		if !ok {
			return unsupported
		}
		item := modelPriceItem(objects.PriceItemCodeWriteCachedTokens, v.Mul(basis))
		if presentPrice(hour) {
			long, ok := parseEndpointPrice(hour, false)
			if !ok {
				return unsupported
			}
			item.PromptWriteCacheVariants = []objects.PromptWriteCacheVariant{
				{VariantCode: objects.PromptWriteCacheVariantCode5Min, Pricing: item.Pricing},
				{VariantCode: objects.PromptWriteCacheVariantCode1Hour, Pricing: usagePricing(long.Mul(basis))},
			}
			item.Pricing = objects.Pricing{}
		}
		items = append(items, item)
	} else if presentPrice(hour) {
		return unsupported
	}
	return providerPriceEntry{price: &objects.ModelPrice{Items: items}}
}

func presentPrice(raw json.RawMessage) bool {
	return len(raw) != 0 && string(raw) != "null"
}

// New API and compatible forks publish ratios in /api/pricing. quota_type=1
// denotes per-request prices. Expressions and plugins can override a ratio.
type newAPIPrice struct {
	endpointPriceTerms
	Name          string            `json:"model_name"`
	QuotaType     *int              `json:"quota_type"`
	Mode          string            `json:"billing_mode"`
	Expression    string            `json:"billing_expr"`
	Variants      []json.RawMessage `json:"billing_plugin_variants"`
	Enabled       []string          `json:"enable_groups"`
	LegacyEnabled []string          `json:"enable_group"`
	FixedPrice    float64           `json:"model_price"`
	ModelRatio    json.RawMessage   `json:"model_ratio"`
	Completion    json.RawMessage   `json:"completion_ratio"`
	CacheRead     json.RawMessage   `json:"cache_ratio"`
	CacheWrite    json.RawMessage   `json:"create_cache_ratio"`
	CreateHour    json.RawMessage   `json:"create_cache_1h_ratio"`
	Create12Hour  json.RawMessage   `json:"create_cache_12h_ratio"`
}

func parseNewAPIPricing(body []byte) providerPriceCatalog {
	return parseNewAPIGroup(body, "")
}

func parseNewAPIGroup(body []byte, selected string) providerPriceCatalog {
	var payload struct {
		endpointPriceTerms
		Success bool                       `json:"success"`
		Ratios  map[string]json.RawMessage `json:"group_ratio"`
		Usable  map[string]json.RawMessage `json:"usable_group"`
		Data    []newAPIPrice              `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil || !payload.Success || payload.Data == nil {
		return providerPriceCatalog{}
	}
	catalog := providerPriceCatalog{source: "new_api", entries: make(map[string]providerPriceEntry)}
	rates := make(map[string]decimal.Decimal, len(payload.Ratios)+1)
	for name, raw := range payload.Ratios {
		rates[name], _ = parseEndpointPrice(raw, false)
	}
	names := lo.Keys(rates)
	slices.Sort(names)
	for _, name := range names {
		if name != "all" {
			catalog.recordGroup("new_api:"+name, name, rates[name])
		}
	}
	if selected != "" && !catalog.hasGroup(selected) {
		catalog.reason = "ambiguous"
		return catalog
	}
	// Compute "all" once. A catalog can contain thousands of models and
	// every one of them can target the entire set of groups.
	rates["all"], _ = commonGroupRate(lo.Union(lo.Keys(rates), lo.Keys(payload.Usable)), rates)
	for _, item := range payload.Data {
		groups := item.Enabled
		if groups == nil {
			groups = item.LegacyEnabled
		}
		if selected != "" {
			name := strings.TrimPrefix(selected, "new_api:")
			if !slices.Contains(groups, "all") && !slices.Contains(groups, name) {
				continue
			}
			groups = []string{name}
		}
		if item.QuotaType == nil || *item.QuotaType != 0 || item.FixedPrice != 0 || presentPrice(item.Create12Hour) || (item.Mode != "" && item.Mode != "ratio") ||
			item.Expression != "" || len(item.Variants) > 0 || endpointScale(1, payload.endpointPriceTerms, item.endpointPriceTerms) != 1 {
			catalog.add(item.Name, providerPriceEntry{reason: "unsupported"})
			continue
		}
		group, ok := commonGroupRate(groups, rates)
		if !ok || (item.Enabled != nil && item.LegacyEnabled != nil) {
			catalog.add(item.Name, providerPriceEntry{reason: "ambiguous"})
			continue
		}
		// One model-ratio unit costs USD 2 per million input tokens.
		model, _ := parseEndpointPrice(item.ModelRatio, false)
		input := model.Mul(group).Mul(decimal.NewFromInt(2))
		hour := item.CreateHour
		if !presentPrice(hour) && presentPrice(item.CacheWrite) {
			// New API and new2api use 6 / 3.75 times the five-minute
			// ratio for Claude's one-hour write. Keep the calculation
			// decimal and avoid inferring a TTL for unrelated names.
			name := strings.TrimPrefix(strings.ToLower(item.Name), "anthropic/")
			if ratio, ok := parseEndpointPrice(item.CacheWrite, false); ok && strings.HasPrefix(name, "claude-") {
				hour = json.RawMessage(ratio.Mul(decimal.New(16, -1)).String())
			}
		}
		catalog.add(item.Name, tokenCatalogEntry(input, input, item.Completion, item.CacheRead, item.CacheWrite, hour))
	}
	return catalog
}

func commonGroupRate(groups []string, ratios map[string]decimal.Decimal) (decimal.Decimal, bool) {
	var rate decimal.Decimal
	for _, name := range groups {
		next := ratios[name]
		if name == "" || !next.IsPositive() || (!rate.IsZero() && !rate.Equal(next)) {
			return decimal.Zero, false
		}
		rate = next
	}
	return rate, rate.IsPositive()
}

// Sub2API /api/v1/model-plaza separates the channel's pricing from
// official_pricing. Only the former is a provider offer. Its rates are
// USD per token, before applying the group's effective multiplier.
type plazaTokenPricing struct {
	endpointPriceTerms
	Mode        string                     `json:"billing_mode"`
	Input       json.RawMessage            `json:"input_price"`
	Output      json.RawMessage            `json:"output_price"`
	CacheRead   json.RawMessage            `json:"cache_read_price"`
	CacheWrite  json.RawMessage            `json:"cache_write_price"`
	WriteHour   json.RawMessage            `json:"cache_write_1h_price"`
	Write12Hour json.RawMessage            `json:"cache_write_12h_price"`
	PerRequest  json.RawMessage            `json:"per_request_price"`
	Intervals   []json.RawMessage          `json:"intervals"`
	Effort      map[string]json.RawMessage `json:"reasoning_effort_multipliers"`
}

type plazaModel struct {
	endpointPriceTerms
	Name        string            `json:"name"`
	Pricing     plazaTokenPricing `json:"pricing"`
	TimePricing json.RawMessage   `json:"time_pricing"`
	LongContext string            `json:"long_context_basis"`
}

type plazaGroup struct {
	endpointPriceTerms
	ID       int64           `json:"id"`
	Name     string          `json:"name"`
	Rate     json.RawMessage `json:"rate_multiplier"`
	UserRate json.RawMessage `json:"user_rate_multiplier"`
	Peak     bool            `json:"peak_rate_enabled"`
	Models   []plazaModel    `json:"models"`
}

func parseSub2APIPricing(body []byte) providerPriceCatalog {
	return parseSub2APIGroup(body, "")
}

func parseSub2APIGroup(body []byte, selected string) providerPriceCatalog {
	var payload struct {
		endpointPriceTerms
		Code *int `json:"code"`
		Data struct {
			endpointPriceTerms
			Groups []plazaGroup `json:"groups"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &payload) != nil || payload.Code == nil || *payload.Code != 0 || payload.Data.Groups == nil {
		return providerPriceCatalog{}
	}
	catalog := providerPriceCatalog{source: "sub2api", entries: make(map[string]providerPriceEntry)}
	// Do not disambiguate two different groups with a reused identifier.
	idCounts := make(map[int64]int, len(payload.Data.Groups))
	for _, group := range payload.Data.Groups {
		idCounts[group.ID]++
	}
	for _, group := range payload.Data.Groups {
		rate := group.Rate
		if presentPrice(group.UserRate) {
			rate = group.UserRate
		}
		multiplier, ok := parseEndpointPrice(rate, false)
		id := "sub2api:" + strconv.FormatInt(group.ID, 10)
		if ok && group.ID > 0 && idCounts[group.ID] == 1 && !group.Peak && validPriceGroup(group.Name) {
			catalog.recordGroup(id, group.Name, multiplier)
		}
		if selected != "" && (selected != id || !catalog.hasGroup(selected)) {
			continue
		}
		basis := multiplier.Mul(decimal.NewFromInt(1_000_000))
		for _, model := range group.Models {
			if !ok {
				catalog.add(model.Name, providerPriceEntry{reason: "ambiguous"})
				continue
			}
			price := model.Pricing
			if group.Peak || presentPrice(model.TimePricing) || model.LongContext != "" ||
				price.Mode != "token" || len(price.Intervals) != 0 || len(price.Effort) != 0 ||
				presentPrice(price.PerRequest) || presentPrice(price.Write12Hour) ||
				endpointScale(1_000_000, payload.endpointPriceTerms, payload.Data.endpointPriceTerms,
					group.endpointPriceTerms, model.endpointPriceTerms, price.endpointPriceTerms) != 1_000_000 {
				catalog.add(model.Name, providerPriceEntry{reason: "unsupported"})
				continue
			}
			input, _ := parseEndpointPrice(price.Input, false)
			catalog.add(model.Name, tokenCatalogEntry(input.Mul(basis), basis, price.Output, price.CacheRead, price.CacheWrite, price.WriteHour))
		}
	}
	if selected != "" && !catalog.hasGroup(selected) {
		catalog.reason = "ambiguous"
	}
	return catalog
}
