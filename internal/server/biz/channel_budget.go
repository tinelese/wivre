package biz

import (
	"context"
	"fmt"
	"sync"
	"time"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/usagelog"
	"github.com/tinelese/wivre/internal/objects"
)

type ChannelBudgetUsage struct {
	Used       float64
	ResetAt    time.Time
	Incomplete bool
	Exhausted  bool
}

// At most one aggregate per active channel every few seconds, independent of
// the number of concurrent candidates. No ticker, no upstream requests and
// no work on the routing path of channels without a budget.
type channelBudgetSnapshot struct {
	sync.Mutex
	start, asOf time.Time
	metadata    *UsageMetadata
}

func budgetPeriod(now time.Time, period string, loc *time.Location) (start, reset time.Time) {
	local := now.In(loc)
	start = time.Date(local.Year(), local.Month(), local.Day(), 0, 0, 0, 0, loc)
	switch period {
	case "week":
		start = start.AddDate(0, 0, -(int(local.Weekday())+6)%7)
		reset = start.AddDate(0, 0, 7)
	case "month":
		start = time.Date(local.Year(), local.Month(), 1, 0, 0, 0, 0, loc)
		reset = start.AddDate(0, 1, 0)
	default:
		reset = start.AddDate(0, 0, 1)
	}
	return start.UTC(), reset.UTC()
}

// BudgetUsage reads only a channel-level aggregate. Callers exposing it
// must already have authorized channel reads. Usage recorded without a
// price contributes to record and token counts but never becomes free.
func (svc *ProviderQuotaService) BudgetUsage(ctx context.Context, id int, budget *objects.ChannelBudget) (*ChannelBudgetUsage, error) {
	return svc.readBudgetUsage(ctx, id, budget, false)
}

// CurrentBudgetUsage refreshes user-initiated reads and the next routing
// decision together, even when the last route ran within the cache window.
func (svc *ProviderQuotaService) CurrentBudgetUsage(ctx context.Context, id int, budget *objects.ChannelBudget) (*ChannelBudgetUsage, error) {
	return svc.readBudgetUsage(ctx, id, budget, true)
}

func (svc *ProviderQuotaService) readBudgetUsage(ctx context.Context, id int, budget *objects.ChannelBudget, refresh bool) (*ChannelBudgetUsage, error) {
	if budget == nil {
		return nil, nil
	}
	if err := budget.Validate(); err != nil {
		return nil, err
	}
	now := time.Now().UTC()
	start, reset := budgetPeriod(now, budget.Period, svc.SystemService.TimeLocation(ctx))
	result := &ChannelBudgetUsage{ResetAt: reset}
	if budget.Metric == "cost" {
		settings, err := svc.SystemService.GeneralSettings(ctx)
		if err != nil {
			return nil, fmt.Errorf("read quota currency: %w", err)
		}
		if settings.CurrencyCode != budget.Currency {
			result.Incomplete = true
			return result, nil
		}
	}
	db := svc.entFromContext(ctx)
	read := func() (*UsageMetadata, error) {
		return authz.RunAsHost(ctx, db, "provider-quota-period-cost", func(hostCtx context.Context) (*UsageMetadata, error) {
			return aggregateUsageMetadata(hostCtx, ent.FromContext(hostCtx).UsageLog.Query().Where(
				usagelog.ChannelIDEQ(id), usagelog.CreatedAtGTE(start), usagelog.CreatedAtLTE(now),
			))
		})
	}
	var metadata *UsageMetadata
	if ent.TxFromContext(ctx) != nil {
		// Never publish uncommitted usage.
		data, err := read()
		if err != nil {
			return nil, fmt.Errorf("read channel budget: %w", err)
		}
		metadata = data
	} else {
		item, _ := svc.budgets.LoadOrStore(id, &channelBudgetSnapshot{})
		cache := item.(*channelBudgetSnapshot)
		cache.Lock()
		defer cache.Unlock()
		if refresh || cache.metadata == nil || !start.Equal(cache.start) || now.Sub(cache.asOf) >= 3*time.Second {
			data, err := read()
			if err != nil {
				return nil, fmt.Errorf("read channel budget: %w", err)
			}
			cache.metadata, cache.start, cache.asOf = data, start, now
		}
		metadata = cache.metadata
	}
	switch budget.Metric {
	case "records":
		result.Used = float64(metadata.UsageRecords)
	case "tokens":
		result.Used = float64(metadata.TotalTokens)
	case "cost":
		result.Used = metadata.TotalCost.InexactFloat64()
		result.Incomplete = metadata.PricedRecords < metadata.UsageRecords
	}
	result.Exhausted = result.Used >= budget.Limit
	return result, nil
}
