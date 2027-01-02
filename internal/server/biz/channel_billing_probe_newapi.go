package biz

import (
	"context"
	"encoding/json"
	"slices"
	"strings"
	"time"

	"github.com/shopspring/decimal"
)

// Decode only the fields needed to attribute the request. Log IDs are
// presentation indices and change when another request arrives.
type newAPIProbeLog struct {
	RequestID string `json:"request_id"`
	Model     string `json:"model_name"`
	Type      int    `json:"type"`
	Quota     *int64 `json:"quota"`
	Input     *int64 `json:"prompt_tokens"`
	Output    *int64 `json:"completion_tokens"`
}

func (p *billingProbe) newAPILogs(ctx context.Context) []newAPIProbeLog {
	var response struct {
		Success bool             `json:"success"`
		Data    []newAPIProbeLog `json:"data"`
	}
	if !p.read(ctx, "/api/log/token", &response) || !response.Success {
		return nil
	}
	return response.Data
}

func (p *billingProbe) matchNewAPI(ctx context.Context, before []newAPIProbeLog, ids []string, usage *ChannelProbeUsage) (*ChannelProbeBillingResult, string) {
	if len(ids) == 0 {
		return p.matchNewAPIWindow(ctx, before, usage)
	}
	if len(ids) != 1 || len(ids[0]) == 0 || len(ids[0]) > 64 || strings.ContainsAny(ids[0], " \t\r\n,") {
		return nil, billingAmbiguous
	}
	id := ids[0]
	for _, item := range before {
		if item.RequestID == id {
			return nil, billingAmbiguous
		}
	}
	// The key's total_used has no request count. It cannot disambiguate
	// concurrent spending, even if the aggregate delta looks plausible.
	for _, delay := range []time.Duration{0, 350 * time.Millisecond, time.Second} {
		if !waitForBilling(ctx, delay) {
			return nil, "stopped"
		}
		logs := p.newAPILogs(ctx)
		if logs == nil {
			return nil, billingUnavailable
		}
		var charge *int64
		for _, item := range logs {
			if item.RequestID != id {
				continue
			}
			// New API type 2 is consumption. A duplicate, refund or other
			// conflicting record prevents attribution of a single charge.
			if charge != nil || item.Type != 2 || item.Model != p.model || item.Quota == nil || *item.Quota < 0 {
				return nil, billingAmbiguous
			}
			charge = item.Quota
		}
		if charge != nil {
			return p.newAPIAmount(ctx, *charge), ""
		}
	}
	return nil, billingPending
}

func sameLogCharge(a, b newAPIProbeLog) bool {
	equal := func(x, y *int64) bool {
		return x == nil && y == nil || x != nil && y != nil && *x == *y
	}
	return a.RequestID == b.RequestID && a.Model == b.Model && a.Type == b.Type &&
		equal(a.Quota, b.Quota) && equal(a.Input, b.Input) && equal(a.Output, b.Output)
}

// Without a receipt ID, only accept an observable one-entry difference.
// A truncated page, refund, changed row or simultaneous charge makes the
// difference ambiguous. Never attribute an unqualified wallet balance change.
func (p *billingProbe) matchNewAPIWindow(ctx context.Context, before []newAPIProbeLog, usage *ChannelProbeUsage) (*ChannelProbeBillingResult, string) {
	if usage == nil {
		return nil, billingAmbiguous
	}
	for _, delay := range []time.Duration{0, 350 * time.Millisecond, time.Second} {
		if !waitForBilling(ctx, delay) {
			return nil, "stopped"
		}
		after := p.newAPILogs(ctx)
		if after == nil {
			return nil, billingUnavailable
		}
		if slices.EqualFunc(after, before, sameLogCharge) {
			continue
		}
		if len(after) != len(before)+1 || !slices.EqualFunc(after[1:], before, sameLogCharge) {
			return nil, billingAmbiguous
		}
		added := after[0]
		if added.Type != 2 || added.Model != p.model || added.Quota == nil || *added.Quota < 0 ||
			added.Input == nil || *added.Input != usage.totalTokens()-usage.OutputTokens ||
			added.Output == nil || *added.Output != usage.OutputTokens {
			return nil, billingAmbiguous
		}
		for _, prior := range before {
			if added.RequestID != "" && prior.RequestID == added.RequestID {
				return nil, billingAmbiguous
			}
		}
		if !waitForBilling(ctx, 350*time.Millisecond) {
			return nil, "stopped"
		}
		confirmed := p.newAPILogs(ctx)
		if confirmed == nil {
			return nil, billingUnavailable
		}
		if !slices.EqualFunc(confirmed, after, sameLogCharge) {
			return nil, billingAmbiguous
		}
		amount := p.newAPIAmount(ctx, *added.Quota)
		amount.Source = "newapi_window"
		return amount, ""
	}
	return nil, billingPending
}

func (p *billingProbe) newAPIAmount(ctx context.Context, quota int64) *ChannelProbeBillingResult {
	points := decimal.NewFromInt(quota)
	result := &ChannelProbeBillingResult{
		Provider: "newapi", Source: "newapi_log", Amount: points.String(), Unit: "quota",
	}
	// The public status response is independent of model marketplace access.
	// Never assume a default points-per-dollar exchange rate.
	var status struct {
		Success bool `json:"success"`
		Data    struct {
			QuotaPerUnit json.RawMessage `json:"quota_per_unit"`
			Currency     string          `json:"currency"`
			Unit         string          `json:"unit"`
		} `json:"data"`
	}
	if !p.read(ctx, "/api/status", &status) || !status.Success ||
		status.Data.Currency != "" && status.Data.Currency != "USD" || status.Data.Unit != "" && status.Data.Unit != "USD" {
		return result
	}
	rate, ok := billingProbeDecimal(status.Data.QuotaPerUnit)
	if ok && rate.IsPositive() {
		amount := points.DivRound(rate, 20)
		if quota == 0 || !amount.IsZero() {
			result.Amount, result.Unit = amount.String(), "USD"
		}
	}
	return result
}
