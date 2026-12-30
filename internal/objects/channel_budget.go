package objects

import (
	"fmt"
	"math"
)

// ChannelBudget is a local limit on recorded usage. It is never an upstream
// balance. A plugin may propose it, but the operator must apply it to a channel.
type ChannelBudget struct {
	Metric   string  `json:"metric"`
	Period   string  `json:"period"`
	Limit    float64 `json:"limit"`
	Currency string  `json:"currency,omitempty"`
}

func (b *ChannelBudget) Validate() error {
	if b == nil {
		return nil
	}
	if b.Period != "day" && b.Period != "week" && b.Period != "month" {
		return fmt.Errorf("quota period must be day, week or month")
	}
	if b.Limit <= 0 || math.IsNaN(b.Limit) || math.IsInf(b.Limit, 0) || b.Limit > 9007199254740991 {
		return fmt.Errorf("quota limit must be a positive, finite number")
	}
	switch b.Metric {
	case "records", "tokens":
		if math.Trunc(b.Limit) != b.Limit || b.Currency != "" {
			return fmt.Errorf("record and token limits require whole units without a currency")
		}
	case "cost":
		if len(b.Currency) != 3 {
			return fmt.Errorf("cost limit requires a three-letter currency code")
		}
		for _, char := range b.Currency {
			if char < 'A' || char > 'Z' {
				return fmt.Errorf("invalid budget currency")
			}
		}
	default:
		return fmt.Errorf("quota metric must be records, tokens or cost")
	}
	return nil
}
