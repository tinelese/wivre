package biz

import (
	"context"
	"encoding/json"
	"time"

	"github.com/shopspring/decimal"

	"github.com/tinelese/wivre/llm"
)

type sub2ProbeUsage struct {
	mode, unit                              string
	hasModelStats                           bool
	modelRequests                           int64
	requests, input, output, creation, read int64
	cost                                    decimal.Decimal
}

// usage.total is aggregated for this API key. Wallet balances and rolling
// daily/plan counters can include unrelated activity and resets.
func (p billingProbe) sub2Usage(ctx context.Context) *sub2ProbeUsage {
	var response struct {
		Mode       string     `json:"mode"`
		Unit       string     `json:"unit"`
		Valid      *bool      `json:"isValid"`
		RateLimits []struct{} `json:"rate_limits"`
		Models     []struct {
			Model    string `json:"model"`
			Requests *int64 `json:"requests"`
		} `json:"model_stats"`
		Usage struct {
			Total struct {
				Requests *int64          `json:"requests"`
				Input    *int64          `json:"input_tokens"`
				Output   *int64          `json:"output_tokens"`
				Creation *int64          `json:"cache_creation_tokens"`
				Read     *int64          `json:"cache_read_tokens"`
				Total    *int64          `json:"total_tokens"`
				Actual   json.RawMessage `json:"actual_cost"`
			} `json:"total"`
		} `json:"usage"`
	}
	if !p.read(ctx, "/v1/usage", &response) || (response.Valid != nil && !*response.Valid) ||
		(response.Mode != "quota_limited" && response.Mode != "unrestricted") {
		return nil
	}
	// Rate-only keys omit the top-level USD unit in the official handler.
	rateOnly := response.Mode == "quota_limited" && response.Unit == "" && len(response.RateLimits) > 0
	if response.Unit != "USD" && !rateOnly {
		return nil
	}
	total := response.Usage.Total
	if total.Requests == nil || *total.Requests < 0 || total.Total == nil || *total.Total < 0 {
		return nil
	}
	remaining := *total.Total
	for _, part := range []*int64{total.Input, total.Output, total.Creation, total.Read} {
		if part == nil || *part < 0 || *part > remaining {
			return nil
		}
		remaining -= *part
	}
	cost, ok := billingProbeDecimal(total.Actual)
	if remaining != 0 || !ok {
		return nil
	}
	// Per-model counts are optional, best-effort statistics over a rolling
	// window. Use them to veto a coincidental token match on a different model.
	var selected *int64
	for _, row := range response.Models {
		if row.Model == p.model {
			if selected != nil || row.Requests == nil || *row.Requests < 0 || *row.Requests > *total.Requests {
				return nil
			}
			selected = row.Requests
		}
	}
	var modelRequests int64
	if selected != nil {
		modelRequests = *selected
	}
	return &sub2ProbeUsage{
		mode: response.Mode, unit: response.Unit, requests: *total.Requests, cost: cost,
		hasModelStats: len(response.Models) > 0, modelRequests: modelRequests,
		input: *total.Input, output: *total.Output, creation: *total.Creation, read: *total.Read,
	}
}

func (p billingProbe) matchSub2(ctx context.Context, before *sub2ProbeUsage, usage *llm.Usage) (*ChannelProbeBillingResult, string) {
	if usage == nil || usage.PromptTokens <= 0 || usage.CompletionTokens <= 0 ||
		usage.TotalTokens <= 0 || usage.TotalTokens-usage.CompletionTokens != usage.PromptTokens {
		return nil, billingAmbiguous
	}
	// Wivre normalizes prompt tokens inclusively. Sub2API accounts for
	// uncached input, cache reads and cache creation in separate columns.
	var read, creation int64
	if details := usage.PromptTokensDetails; details != nil {
		read, creation = details.CachedTokens, details.WriteCachedTokens
	}
	if read < 0 || read > usage.PromptTokens || creation < 0 || creation > usage.PromptTokens-read {
		return nil, billingAmbiguous
	}
	input := usage.PromptTokens - read - creation
	for _, delay := range []time.Duration{0, 350 * time.Millisecond, time.Second} {
		if !waitForBilling(ctx, delay) {
			return nil, "stopped"
		}
		after := p.sub2Usage(ctx)
		if after == nil {
			return nil, billingUnavailable
		}
		if before.sameAs(after) {
			continue
		}
		if before.mode != after.mode || before.unit != after.unit || after.requests-before.requests != 1 ||
			((before.hasModelStats || after.hasModelStats) && after.modelRequests-before.modelRequests != 1) ||
			after.input-before.input != input || after.output-before.output != usage.CompletionTokens ||
			after.creation-before.creation != creation || after.read-before.read != read || after.cost.LessThan(before.cost) {
			return nil, billingAmbiguous
		}
		// A second, unchanged sample catches overlapping asynchronous writes.
		// Even a stable match is window evidence, never a request-ID receipt.
		if !waitForBilling(ctx, 350*time.Millisecond) {
			return nil, "stopped"
		}
		confirmed := p.sub2Usage(ctx)
		if confirmed == nil {
			return nil, billingUnavailable
		}
		if !after.sameAs(confirmed) {
			return nil, billingAmbiguous
		}
		return &ChannelProbeBillingResult{
			Provider: "sub2api", Source: "sub2api_window",
			Amount: after.cost.Sub(before.cost).String(), Unit: "USD",
		}, ""
	}
	return nil, billingPending
}

func (a *sub2ProbeUsage) sameAs(b *sub2ProbeUsage) bool {
	return a.mode == b.mode && a.unit == b.unit && a.requests == b.requests &&
		a.hasModelStats == b.hasModelStats && a.modelRequests == b.modelRequests &&
		a.input == b.input && a.output == b.output && a.creation == b.creation &&
		a.read == b.read && a.cost.Equal(b.cost)
}
