package biz

import (
	"context"
	"encoding/json"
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
}

func (p billingProbe) newAPILogs(ctx context.Context) []newAPIProbeLog {
	var response struct {
		Success bool             `json:"success"`
		Data    []newAPIProbeLog `json:"data"`
	}
	if !p.read(ctx, "/api/log/token", &response) || !response.Success {
		return nil
	}
	return response.Data
}

func (p billingProbe) matchNewAPI(ctx context.Context, before []newAPIProbeLog, ids []string) (*ChannelProbeBillingResult, string) {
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

func (p billingProbe) newAPIAmount(ctx context.Context, quota int64) *ChannelProbeBillingResult {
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
		} `json:"data"`
	}
	if !p.read(ctx, "/api/status", &status) || !status.Success {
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
