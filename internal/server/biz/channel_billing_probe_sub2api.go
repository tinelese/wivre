package biz

import (
	"context"
	"encoding/json"
	"time"

	"github.com/shopspring/decimal"
)

// Key-scoped cumulative counters. The simple /v1/usage contract exposes
// totals only. Sub2API additionally separates cache creation and reads.
type keyUsageSnapshot struct {
	mode, unit                                     string
	aggregate                                      bool
	hasModelStats                                  bool
	modelRequests                                  int64
	requests, total, input, output, creation, read int64
	cost                                           decimal.Decimal
}

func (p *billingProbe) keyUsage(ctx context.Context) *keyUsageSnapshot {
	var response struct {
		Error        json.RawMessage `json:"error"`
		Success      *bool           `json:"success"`
		RequestCount *int64          `json:"request_count"`
		TotalTokens  *int64          `json:"total_tokens"`
		TotalCost    json.RawMessage `json:"total_cost"`
		Mode         string          `json:"mode"`
		Unit         string          `json:"unit"`
		Valid        *bool           `json:"isValid"`
		RateLimits   []struct{}      `json:"rate_limits"`
		Models       []struct {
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
		(response.Success != nil && !*response.Success) || presentPrice(response.Error) {
		return nil
	}

	// Wivre and compatible gateways report totals for the authenticated key.
	// The legacy three-field shape has no currency. Never infer USD from
	// the local system setting or an upstream wallet's display preferences.
	if response.Mode == "" {
		cost, ok := billingProbeDecimal(response.TotalCost)
		if !ok || response.RequestCount == nil || *response.RequestCount < 0 || response.TotalTokens == nil || *response.TotalTokens < 0 ||
			response.Usage.Total.Requests != nil {
			return nil
		}
		unit := response.Unit
		switch unit {
		case "":
			unit = "unknown"
		case "USD", "CNY":
		default:
			return nil
		}
		return &keyUsageSnapshot{aggregate: true, requests: *response.RequestCount, total: *response.TotalTokens, unit: unit, cost: cost}
	}
	if response.Mode != "quota_limited" && response.Mode != "unrestricted" {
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
	return &keyUsageSnapshot{
		mode: response.Mode, unit: response.Unit, requests: *total.Requests, total: *total.Total, cost: cost,
		hasModelStats: len(response.Models) > 0, modelRequests: modelRequests,
		input: *total.Input, output: *total.Output, creation: *total.Creation, read: *total.Read,
	}
}

func (p *billingProbe) matchKeyUsage(ctx context.Context, before *keyUsageSnapshot, usage *ChannelProbeUsage) (*ChannelProbeBillingResult, string) {
	if usage == nil {
		return nil, billingAmbiguous
	}
	for _, delay := range []time.Duration{0, 350 * time.Millisecond, time.Second} {
		if !waitForBilling(ctx, delay) {
			return nil, "stopped"
		}
		after := p.keyUsage(ctx)
		if after == nil {
			return nil, billingUnavailable
		}
		if before.sameAs(after) {
			continue
		}
		if before.mode != after.mode || before.unit != after.unit || before.aggregate != after.aggregate ||
			after.requests-before.requests != 1 || after.total-before.total != usage.totalTokens() || after.cost.LessThan(before.cost) {
			return nil, billingAmbiguous
		}
		if !before.aggregate && (((before.hasModelStats || after.hasModelStats) && after.modelRequests-before.modelRequests != 1) ||
			after.input-before.input != usage.InputTokens || after.output-before.output != usage.OutputTokens ||
			after.creation-before.creation != usage.CacheWriteTokens || after.read-before.read != usage.CacheReadTokens) {
			return nil, billingAmbiguous
		}
		// Missing pricing and delayed settlement can both produce a zero
		// difference. Only an explicit per-request receipt can confirm free use.
		if after.cost.Equal(before.cost) {
			continue
		}
		// A second, unchanged sample catches overlapping asynchronous writes.
		// Even a stable match is window evidence, never a request-ID receipt.
		if !waitForBilling(ctx, 350*time.Millisecond) {
			return nil, "stopped"
		}
		confirmed := p.keyUsage(ctx)
		if confirmed == nil {
			return nil, billingUnavailable
		}
		if !after.sameAs(confirmed) {
			return nil, billingAmbiguous
		}
		result := &ChannelProbeBillingResult{
			Provider: "sub2api", Source: "sub2api_window",
			Amount: after.cost.Sub(before.cost).String(), Unit: "USD",
		}
		if before.aggregate {
			result.Provider, result.Source, result.Unit = "usage", "usage_window", before.unit
		}
		return result, ""
	}
	return nil, billingPending
}

func (a *keyUsageSnapshot) sameAs(b *keyUsageSnapshot) bool {
	return a.mode == b.mode && a.unit == b.unit && a.requests == b.requests && a.total == b.total && a.aggregate == b.aggregate &&
		a.hasModelStats == b.hasModelStats && a.modelRequests == b.modelRequests &&
		a.input == b.input && a.output == b.output && a.creation == b.creation &&
		a.read == b.read && a.cost.Equal(b.cost)
}
