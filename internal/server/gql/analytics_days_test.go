package gql

import (
	"context"
	"testing"
	"time"

	"entgo.io/ent/dialect"
	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/server/biz"
)

func TestAnalyticsDailyWindow(t *testing.T) {
	loc, err := time.LoadLocation("America/New_York")
	require.NoError(t, err)
	now := time.Date(2025, 11, 15, 12, 30, 10, 123000000, time.UTC)
	end := time.Date(2025, 3, 12, 4, 0, 0, 500000000, time.UTC)
	start := end.Add(-time.Hour)
	for _, tt := range []struct {
		name       string
		filter     *AnalyticsFilter
		start, end time.Time
	}{
		{"rolling", nil, time.Date(2025, 10, 17, 4, 0, 0, 0, time.UTC), now},
		{"historical end", &AnalyticsFilter{EndTime: &end}, time.Date(2025, 2, 11, 5, 0, 0, 0, time.UTC), end},
		{"open end", &AnalyticsFilter{StartTime: &start}, start, now},
		{"exact", &AnalyticsFilter{StartTime: &start, EndTime: &end}, start, end},
	} {
		t.Run(tt.name, func(t *testing.T) {
			var original AnalyticsFilter
			if tt.filter != nil {
				original = *tt.filter
			}
			got := analyticsDailyFilter(tt.filter, loc, now)
			require.Equal(t, tt.start, got.StartTime.UTC())
			require.Equal(t, tt.end, got.EndTime.UTC())
			if tt.filter != nil {
				require.Equal(t, original, *tt.filter)
			}
		})
	}
}

func TestAnalyticsDailyWindowWithSkippedMidnight(t *testing.T) {
	loc, err := time.LoadLocation("America/Sao_Paulo")
	require.NoError(t, err)
	end := time.Date(2018, 12, 3, 12, 0, 0, 0, time.UTC)
	window := analyticsDailyFilter(nil, loc, end)
	// November 4 began at 01:00. Advancing the cursor by 24 hours or using
	// the previous day's normalized 23:00 would lose the first hour or bucket.
	require.Equal(t, time.Date(2018, 11, 4, 3, 0, 0, 0, time.UTC), window.StartTime.UTC())
	first := analyticsDayLabel(*window.StartTime, loc)
	require.Equal(t, "2018-11-04", first.Format(time.DateOnly))
	require.Equal(t, "2018-12-03", first.AddDate(0, 0, 29).Format(time.DateOnly))
}

func TestAnalyticsDailyPricesAcrossOffsetChanges(t *testing.T) {
	for _, tt := range []struct {
		name        string
		start, end  time.Time
		first, last string
		days        int
	}{
		{
			"spring",
			time.Date(2025, 3, 8, 4, 30, 0, 0, time.UTC), time.Date(2025, 3, 10, 4, 30, 0, 0, time.UTC),
			"2025-03-07", "2025-03-10", 4,
		},
		{
			"autumn",
			time.Date(2025, 11, 1, 4, 30, 0, 0, time.UTC), time.Date(2025, 11, 3, 4, 30, 0, 0, time.UTC),
			"2025-11-01", "2025-11-02", 2,
		},
	} {
		t.Run(tt.name, func(t *testing.T) {
			r, ctx := newDashboardUsageTestResolver(t)
			require.NoError(t, r.systemService.SetGeneralSettings(ctx, biz.SystemGeneralSettings{Timezone: "America/New_York"}))
			add := func(at time.Time, price *float64) {
				r.client.UsageLog.Create().SetRequestID(1).SetModelID("served-model").SetCreatedAt(at).
					SetPromptTokens(5).SetPromptCachedTokens(2).SetCompletionTokens(3).SetTotalTokens(8).
					SetNillableTotalCost(price).SaveX(ctx)
			}
			add(tt.start.Add(-time.Second), lo.ToPtr(100.0))
			add(tt.start, nil)
			add(tt.end.Add(-time.Second), lo.ToPtr(0.0))
			add(tt.end, lo.ToPtr(1.25))
			add(tt.end.Add(time.Second), lo.ToPtr(100.0))

			filter := &AnalyticsFilter{StartTime: &tt.start, EndTime: &tt.end}
			rows, err := r.AnalyticsDailyStats(ctx, filter)
			require.NoError(t, err)
			require.Len(t, rows, tt.days)
			require.Equal(t, tt.first, rows[0].Date)
			require.Equal(t, 1, rows[0].RequestCount)
			require.Zero(t, rows[0].PricedRecords)
			for _, row := range rows[1 : len(rows)-1] {
				require.Zero(t, row.RequestCount)
				require.Zero(t, row.PricedRecords)
				require.Zero(t, row.TotalTokens)
			}
			last := rows[len(rows)-1]
			require.Equal(t, tt.last, last.Date)
			require.Equal(t, 2, last.RequestCount)
			require.Equal(t, 2, last.PricedRecords)
			require.Equal(t, 6, last.UncachedInputTokens)
			require.InDelta(t, 1.25, last.Cost, 1e-9)
			overview, err := r.AnalyticsOverview(ctx, filter)
			require.NoError(t, err)
			require.Equal(t, 3, overview.TotalRequests)
			require.Equal(t, 2, overview.PricedRecords)
			require.Equal(t, 24, overview.TotalTokens)
			require.InDelta(t, last.Cost, overview.TotalCost, 1e-9)
			require.Zero(t, overview.RequestVolume.Total)
		})
	}
}

func TestAnalyticsHistoricalEndDefaultsOnlyDailySeries(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	end := time.Date(2020, 5, 30, 8, 0, 0, 0, time.UTC)
	first := time.Date(2020, 5, 1, 0, 0, 0, 0, time.UTC)
	for _, at := range []time.Time{first.Add(-time.Second), first, end, end.Add(time.Second)} {
		r.client.UsageLog.Create().SetRequestID(1).SetModelID("historical").SetCreatedAt(at).SaveX(ctx)
	}
	filter := &AnalyticsFilter{EndTime: &end}
	rows, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.Len(t, rows, 30)
	require.Equal(t, "2020-05-01", rows[0].Date)
	require.Equal(t, "2020-05-30", rows[29].Date)
	require.Equal(t, 1, rows[0].RequestCount)
	require.Equal(t, 1, rows[29].RequestCount)
	require.Nil(t, filter.StartTime)
	for _, tt := range []struct {
		filter *AnalyticsFilter
		want   int
	}{
		{nil, 4}, {filter, 3}, {&AnalyticsFilter{StartTime: &first, EndTime: &end}, 2},
	} {
		overview, err := r.AnalyticsOverview(ctx, tt.filter)
		require.NoError(t, err)
		require.Equal(t, tt.want, overview.TotalRequests)
		stats, err := r.AnalyticsDimensionStats(ctx, tt.filter, "model")
		require.NoError(t, err)
		require.Len(t, stats, 1)
		require.Equal(t, tt.want, stats[0].RequestCount)
	}
}

// Capture Ent's actual SELECT to ensure missing bounds are applied before
// aggregation. A correct zero-filled response alone cannot detect a full scan.
type analyticsQueryCapture struct {
	postgresQueryCaptureDriver
	dialect string
	args    any
}

func (d *analyticsQueryCapture) Dialect() string { return d.dialect }

func (d *analyticsQueryCapture) Query(_ context.Context, query string, args, _ any) error {
	d.query, d.args = query, args
	return errCaptureAnalyticsPerformanceQuery
}

func TestAnalyticsDailySelectHasIndexedBounds(t *testing.T) {
	for _, name := range []string{dialect.SQLite, dialect.MySQL, dialect.Postgres} {
		t.Run(name, func(t *testing.T) {
			r, ctx := newDashboardUsageTestResolver(t)
			require.NoError(t, r.systemService.SetGeneralSettings(ctx, biz.SystemGeneralSettings{Timezone: "America/New_York"}))
			driver := &analyticsQueryCapture{dialect: name}
			r.client = ent.NewClient(ent.Driver(driver))
			t.Cleanup(func() { _ = r.client.Close() })
			end := time.Date(2025, 3, 12, 4, 0, 0, 0, time.UTC)
			_, err := r.AnalyticsDailyStats(ctx, &AnalyticsFilter{EndTime: &end})
			require.ErrorIs(t, err, errCaptureAnalyticsPerformanceQuery)
			require.Contains(t, driver.query, " WHERE ")
			require.Contains(t, driver.query, " >= ")
			require.Contains(t, driver.query, " <= ")
			require.Contains(t, driver.args, time.Date(2025, 2, 11, 5, 0, 0, 0, time.UTC))
			require.Contains(t, driver.args, end)
			if name == dialect.Postgres {
				require.Contains(t, driver.query, " AT TIME ZONE ")
				require.Contains(t, driver.args, "America/New_York")
			} else {
				require.Contains(t, driver.query, "CASE WHEN ")
				require.Contains(t, driver.args, time.Date(2025, 3, 9, 7, 0, 0, 0, time.UTC))
			}
		})
	}
}

func TestAnalyticsMappedModelAndSubsecondMidnight(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	const zone = "Asia/Kathmandu"
	require.NoError(t, r.systemService.SetGeneralSettings(ctx, biz.SystemGeneralSettings{Timezone: zone}))
	// The final fraction before local midnight must not be rounded into the
	// next day by SQLite's date conversion. Use a non-whole-hour UTC offset.
	after := time.Date(2026, 2, 28, 18, 15, 0, 0, time.UTC)
	before := after.Add(-time.Nanosecond)
	req := r.client.Request.Create().SetModelID("requested").SetCreatedAt(before).
		SetRequestBody([]byte("{}")).SetStatus(request.StatusCompleted).SetStream(false).SaveX(ctx)
	r.client.UsageLog.Create().SetRequestID(req.ID).SetCreatedAt(after).SetModelID("served").SetTotalCost(0).SaveX(ctx)
	r.client.UsageLog.Create().SetRequestID(req.ID + 1).SetCreatedAt(before).SetModelID("served").SetTotalCost(1.25).SaveX(ctx)
	filter := &AnalyticsFilter{StartTime: &before, EndTime: &after}
	days, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.Len(t, days, 2)
	require.Equal(t, "2026-02-28", days[0].Date)
	require.Equal(t, "2026-03-01", days[1].Date)
	require.Equal(t, 1, days[0].RequestCount)
	require.Equal(t, 1, days[1].RequestCount)
	require.InDelta(t, 1.25, days[0].Cost, 1e-8)
	require.Equal(t, 1, days[1].PricedRecords)
	require.Zero(t, days[1].Cost)
	for _, tt := range []struct {
		model          string
		requests, logs int
	}{
		{"requested", 1, 0}, {"served", 0, 2}, {"Served", 0, 0},
	} {
		filter.ModelIDs = []string{tt.model}
		total, err := r.AnalyticsOverview(ctx, filter)
		require.NoError(t, err)
		require.Equal(t, zone, total.Timezone)
		require.Equal(t, tt.requests, total.RequestVolume.Total)
		require.Equal(t, tt.logs, total.TotalRequests)
	}
}

func TestAnalyticsOpenPeriodsIncludeOlderUsageAndStopAtNow(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	now := time.Now().UTC()
	start := now.AddDate(0, 0, -45)
	for i, when := range []time.Time{start.Add(-time.Second), start, now.Add(-time.Minute), now.AddDate(0, 0, 1)} {
		r.client.UsageLog.Create().SetRequestID(i + 1).SetCreatedAt(when).SetModelID("historical").
			SetTotalTokens(5).SetTotalCost(0.125).SaveX(ctx)
	}
	filter := &AnalyticsFilter{StartTime: &start}
	overview, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 2, overview.TotalRequests)
	days, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.GreaterOrEqual(t, len(days), 46)
	require.Equal(t, 1, days[0].RequestCount)
	var records int
	var cost float64
	for _, row := range days {
		records += row.RequestCount
		cost += row.Cost
	}
	require.Equal(t, overview.TotalRequests, records)
	require.InDelta(t, overview.TotalCost, cost, 1e-8)
	models, err := r.AnalyticsDimensionStats(ctx, filter, "model")
	require.NoError(t, err)
	require.Len(t, models, 1)
	require.Equal(t, overview.TotalRequests, models[0].RequestCount)
	require.InDelta(t, overview.TotalCost, models[0].Cost, 1e-8)
	require.Nil(t, filter.EndTime)
}
