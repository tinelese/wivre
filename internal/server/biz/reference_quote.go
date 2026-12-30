package biz

import (
	"strings"
	"time"

	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm"
)

// The offline text catalog cannot safely infer unsupported modality or cache
// prices. A missing line item is distinct from an explicitly published zero.
func referenceCoversUsage(price *objects.ModelPrice, usage *llm.Usage) bool {
	if price == nil || usage == nil || usage.Realtime != nil {
		return false
	}
	if detail := usage.PromptTokensDetails; detail != nil {
		if detail.AudioTokens > 0 || detail.ImageTokens > 0 {
			return false
		}
		needsRead := detail.CachedTokens > 0
		needsWrite := detail.WriteCachedTokens > 0 || detail.WriteCached5MinTokens > 0 || detail.WriteCached1HourTokens > 0
		for _, item := range price.Items {
			if item.ItemCode == objects.PriceItemCodePromptCachedToken {
				needsRead = false
			}
			if item.ItemCode == objects.PriceItemCodeWriteCachedTokens {
				needsWrite = false
			}
		}
		if needsRead || needsWrite {
			return false
		}
	}
	if d := usage.CompletionTokensDetails; d != nil && (d.AudioTokens > 0 || d.ImageTokens != nil && *d.ImageTokens > 0) {
		return false
	}
	for _, parts := range [][]llm.ModalityTokenCount{usage.PromptModalityTokenDetails, usage.CompletionModalityTokenDetails} {
		for _, part := range parts {
			if part.TokenCount > 0 && !strings.EqualFold(part.Modality, "text") {
				return false
			}
		}
	}
	return true
}

func (r *linkedReference) quote(currency string, tokens int64, at time.Time) (*objects.ModelPrice, string, string) {
	if r.provider == "deepseek" {
		switch r.model {
		case "deepseek-flash", "deepseek-v4-flash", "deepseek-v4-flash-vision-exp", "deepseek-v4-pro":
			return deepSeekQuote(r.model, currency, at)
		}
	}
	if currency != "USD" {
		return nil, "currency", ""
	}
	return r.price(tokens), "catalog", r.reference
}

// Direct per-million reference rates, captured 2026-12-30. CNY and USD
// prices are independent schedules, never the result of an FX conversion.
// https://api-docs.deepseek.com/quick_start/pricing/
// https://api-docs.deepseek.com/zh-cn/quick_start/pricing/
func deepSeekQuote(id, currency string, at time.Time) (*objects.ModelPrice, string, string) {
	var input, output, cached float64
	switch currency {
	case "CNY":
		input, output, cached = 1, 4, 0.02
		if id == "deepseek-v4-pro" {
			input, output, cached = 4.5, 13.5, 0.15
		}
	case "USD":
		input, output, cached = 0.15, 0.6, 0.003
		if id == "deepseek-v4-pro" {
			input, output, cached = 0.66, 1.98, 0.022
		}
	default:
		return nil, "currency", ""
	}
	peak, known := deepSeekPeak(at)
	if !known {
		return nil, "calendar", ""
	}
	source := "offPeak"
	if peak {
		input, output, cached = input*2, output*2, cached*2
		source = "peak"
	}
	price, _ := (referenceRates{Input: &input, Output: &output, CacheRead: &cached}).modelPrice()
	return &price, source, "catalog:deepseek:" + id + ":20261230:" + currency + ":" + source
}

// UTC windows both fall on the same calendar date in mainland China.
// Weekends always remain off-peak, including administrative makeup days.
// https://www.beijing.gov.cn/cs/gncs/zcwj/202603/t20260327_4568275.html
// https://www.forestry.gov.cn/lyj/1/szxx/20261105/695102.html
func deepSeekPeak(at time.Time) (peak, known bool) {
	at = at.UTC()
	h := at.Hour()
	if at.Weekday() == time.Saturday || at.Weekday() == time.Sunday || !(h >= 1 && h < 4 || h >= 6 && h < 10) {
		return false, true
	}
	var days [][2]int
	switch at.Year() {
	case 2026:
		days = [][2]int{{101, 103}, {215, 223}, {404, 406}, {501, 505}, {619, 621}, {925, 927}, {1001, 1007}}
	case 2027:
		days = [][2]int{{101, 103}, {205, 213}, {403, 405}, {501, 505}, {609, 609}, {915, 915}, {1001, 1007}}
	default:
		return false, false
	}
	now := 100*int(at.Month()) + at.Day()
	for _, period := range days {
		if period[0] <= now && now <= period[1] {
			return false, true
		}
	}
	return true, true
}
