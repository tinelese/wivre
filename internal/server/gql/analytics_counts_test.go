package gql

import (
	"context"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
)

func TestAnalyticsCountsUseMatchingRequestsAndRecordedPrices(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	c := r.client
	ch := createDashboardUsageChannel(t, ctx, c, "test-channel")
	user := c.User.Create().SetEmail("record-pricing@example.invalid").SetPassword("fixture").SaveX(ctx)
	project := c.Project.Create().SetName("example-project").SaveX(ctx)
	key := c.APIKey.Create().SetName("example-key").SetKey("test-usage-key").SetUserID(user.ID).SetProjectID(project.ID).SaveX(ctx)
	start := time.Date(2026, 8, 19, 9, 12, 30, 0, time.UTC)
	end := start.Add(time.Hour)
	model := "model-a"
	add := func(at time.Time, status request.Status, model string) int {
		return c.Request.Create().SetStatus(status).SetModelID(model).SetCreatedAt(at).SetProjectID(project.ID).
			SetAPIKeyID(key.ID).SetChannelID(ch.ID).SetRequestBody([]byte("{}")).SetStream(false).SaveX(ctx).ID
	}
	logUsage := func(at time.Time, cost *float64) {
		id := add(at, request.StatusCompleted, model)
		c.UsageLog.Create().SetRequestID(id).SetCreatedAt(at).SetProjectID(project.ID).SetAPIKeyID(key.ID).SetChannelID(ch.ID).
			SetModelID(model).SetPromptTokens(10).SetCompletionTokens(2).SetTotalTokens(12).SetNillableTotalCost(cost).SaveX(ctx)
	}
	zero, quoted := 0.0, 1.25
	logUsage(start, nil)
	logUsage(start.Add(time.Minute), &zero)
	logUsage(end, &quoted)
	add(start.Add(time.Minute), request.StatusFailed, model)
	add(start.Add(time.Minute), request.StatusCanceled, model)
	add(start.Add(time.Minute), request.StatusProcessing, model)
	add(start.Add(time.Minute), request.StatusCompleted, "model-b")
	logUsage(end.Add(time.Second), &quoted)
	filter := &AnalyticsFilter{StartTime: &start, EndTime: &end, ModelIDs: []string{model},
		APIKeyIDs: []*objects.GUID{{Type: "APIKey", ID: key.ID}}, UserIDs: []*objects.GUID{{Type: "User", ID: user.ID}},
		ProjectIDs: []*objects.GUID{{Type: "Project", ID: project.ID}}, ChannelIDs: []*objects.GUID{{Type: "Channel", ID: ch.ID}}}
	got, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.NotEmpty(t, got.Timezone)
	require.Equal(t, 3, got.TotalRequests)
	require.Equal(t, 2, got.PricedRecords)
	require.Equal(t, 36, got.TotalTokens)
	require.InDelta(t, quoted, got.TotalCost, 1e-8)
	require.Equal(t, &AnalyticsRequestVolume{Total: 6, Completed: 3, Failed: 1}, got.RequestVolume)
	daily, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.Len(t, daily, 1)
	require.Equal(t, 3, daily[0].RequestCount)
	require.Equal(t, 2, daily[0].PricedRecords)
	require.InDelta(t, quoted, daily[0].Cost, 1e-8)
	for _, dim := range []string{"model", "channel", "apiKey", "user"} {
		items, err := r.AnalyticsDimensionStats(ctx, filter, dim)
		require.NoError(t, err, dim)
		require.Len(t, items, 1, dim)
		require.Equal(t, 3, items[0].RequestCount, dim)
		require.Equal(t, 2, items[0].PricedRecords, dim)
		require.InDelta(t, quoted, items[0].Cost, 1e-8, dim)
	}
	// Exercise each filter separately. In particular, an explicit key outside
	// the selected user's set must not broaden the request query.
	for _, ids := range [][]*objects.GUID{filter.ProjectIDs, filter.ChannelIDs, filter.APIKeyIDs, filter.UserIDs} {
		old := ids[0].ID
		ids[0].ID += 1000
		empty, e := r.AnalyticsOverview(ctx, filter)
		require.NoError(t, e, ids[0].Type)
		require.Zero(t, empty.TotalRequests, ids[0].Type)
		require.Zero(t, empty.PricedRecords, ids[0].Type)
		require.Equal(t, &AnalyticsRequestVolume{}, empty.RequestVolume, ids[0].Type)
		ids[0].ID = old
	}
	filter.ModelIDs = []string{"model-b"}
	noLogs, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Zero(t, noLogs.TotalRequests)
	require.Equal(t, &AnalyticsRequestVolume{Total: 1, Completed: 1}, noLogs.RequestVolume)
}

func TestDashboardPricesFollowVolumeRankAndKeepExplicitZero(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	c := r.client
	ch := createDashboardUsageChannel(t, ctx, c, "ranked")
	free, paid := 0.0, 2.75
	for range 3 {
		createDashboardUsageLog(t, ctx, c, ch.ID, "busy", 20, 1, nil, nil)
	}
	createDashboardUsageLog(t, ctx, c, ch.ID, "free", 20, 1, &free, nil)
	createDashboardUsageLog(t, ctx, c, ch.ID, "paid", 20, 1, &paid, nil)
	byModel, err := r.RequestStatsByModel(ctx, nil)
	require.NoError(t, err)
	require.Len(t, byModel, 3)
	require.Equal(t, "busy", byModel[0].ModelID)
	for _, row := range byModel {
		switch row.ModelID {
		case "busy":
			require.Zero(t, row.PricedRecords)
			require.Zero(t, row.Cost)
		case "free":
			require.Equal(t, 1, row.PricedRecords)
			require.Zero(t, row.Cost)
		case "paid":
			require.Equal(t, 1, row.PricedRecords)
			require.InDelta(t, paid, row.Cost, 1e-8)
		default:
			t.Fatal(row.ModelID)
		}
	}
	values, err := r.RequestStatsByChannel(ctx, nil)
	require.NoError(t, err)
	require.Len(t, values, 1)
	require.Equal(t, 5, values[0].Count)
	require.Equal(t, 2, values[0].PricedRecords)
	require.InDelta(t, paid, values[0].Cost, 1e-8)
	prices, err := r.CostStatsByChannel(ctx, nil)
	require.NoError(t, err)
	require.Len(t, prices, 1)
	require.Equal(t, 2, prices[0].PricedRecords)
	days, err := r.DailyRequestStats(ctx)
	require.NoError(t, err)
	var total, priced int
	for _, d := range days {
		total += d.Count
		priced += d.PricedRecords
	}
	require.Equal(t, 5, total)
	require.Equal(t, 2, priced)
}

func TestAnalyticsEarliestActivityIncludesUnloggedRequests(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	start := time.Date(2026, 8, 18, 4, 0, 0, 0, time.UTC)
	before, err := r.AnalyticsMetadata(ctx)
	require.NoError(t, err)
	require.Nil(t, before.EarliestActivityTime)
	req := r.client.Request.Create().SetCreatedAt(start).SetModelID("unlogged").SetRequestBody([]byte("{}")).SetStatus(request.StatusFailed).SetStream(false).SaveX(ctx)
	only, err := r.AnalyticsMetadata(ctx)
	require.NoError(t, err)
	require.Nil(t, only.EarliestTime)
	require.NotNil(t, only.EarliestActivityTime)
	require.True(t, start.Equal(*only.EarliestActivityTime))
	later := start.Add(20 * time.Minute)
	r.client.UsageLog.Create().SetCreatedAt(later).SetRequestID(req.ID).SetModelID("logged").SaveX(ctx)
	both, err := r.AnalyticsMetadata(ctx)
	require.NoError(t, err)
	require.True(t, both.EarliestTime.Equal(later))
	require.True(t, both.EarliestActivityTime.Equal(start))
	earlier := start.Add(-time.Hour)
	r.client.UsageLog.Create().SetCreatedAt(earlier).SetRequestID(req.ID + 1).SetModelID("earlier").SaveX(ctx)
	retained, err := r.AnalyticsMetadata(ctx)
	require.NoError(t, err)
	require.True(t, retained.EarliestActivityTime.Equal(earlier))
}

func TestAnalyticsGraphQLScopedVolumeOnlyWhenSelected(t *testing.T) {
	fx := newPluginEndpointFixture(t, "analytics_selected")
	project := fx.db.Project.Query().OnlyX(fx.setupCtx)
	for _, model := range []string{"alpha", "beta"} {
		row := fx.db.Request.Create().SetProjectID(project.ID).SetModelID(model).SetRequestBody([]byte("{}")).
			SetStream(false).SetStatus(request.StatusCompleted).SaveX(fx.setupCtx)
		log := fx.db.UsageLog.Create().SetRequestID(row.ID).SetProjectID(project.ID).SetModelID(model).SetTotalTokens(3)
		if model == "alpha" {
			log.SetTotalCost(0)
		}
		log.SaveX(fx.setupCtx)
	}
	fx.db.Request.Create().SetProjectID(project.ID).SetModelID("alpha").SetRequestBody([]byte("{}")).
		SetStream(false).SetStatus(request.StatusFailed).SaveX(fx.setupCtx)
	var scans atomic.Int32
	fx.db.Request.Intercept(ent.InterceptFunc(func(next ent.Querier) ent.Querier {
		return ent.QuerierFunc(func(ctx context.Context, q ent.Query) (ent.Value, error) {
			scans.Add(1)
			return next.Query(ctx, q)
		})
	}))
	_, legacy, raw := fx.postAdmin(fx.ownerToken, `query {
    analyticsMetadata { earliestTime }
    analyticsOverview { totalRequests pricedRecords totalCost }
 }`)
	require.NotContains(t, legacy, "errors", raw)
	overview := legacy["data"].(map[string]any)["analyticsOverview"].(map[string]any)
	require.Equal(t, float64(2), overview["totalRequests"])
	require.Equal(t, float64(1), overview["pricedRecords"])
	require.Equal(t, float64(0), overview["totalCost"])
	require.Zero(t, scans.Load(), "legacy usage clients must not also scan requests")

	_, next, raw := fx.postAdmin(fx.ownerToken, `query {
     analyticsOverview(filter:{modelIDs:["alpha"]}) { totalRequests ...Outcome }
 } fragment Outcome on AnalyticsOverview {
     gateway: requestVolume { total completed failed }
 }`)
	require.NotContains(t, next, "errors", raw)
	overview = next["data"].(map[string]any)["analyticsOverview"].(map[string]any)
	require.Equal(t, float64(1), overview["totalRequests"])
	require.Equal(t, map[string]any{"total": float64(2), "completed": float64(1), "failed": float64(1)}, overview["gateway"])
	require.Equal(t, int32(1), scans.Load())

	var usageScans atomic.Int32
	fx.db.UsageLog.Intercept(ent.InterceptFunc(func(next ent.Querier) ent.Querier {
		return ent.QuerierFunc(func(ctx context.Context, q ent.Query) (ent.Value, error) {
			usageScans.Add(1)
			return next.Query(ctx, q)
		})
	}))
	_, volumeOnly, raw := fx.postAdmin(fx.ownerToken, `query {
		analyticsOverview { gateway: requestVolume { total } totalCost @skip(if: true) }
	}`)
	require.NotContains(t, volumeOnly, "errors", raw)
	require.Equal(t, int32(0), usageScans.Load(), "request-only clients should not scan usage logs")
	require.Equal(t, int32(2), scans.Load())
	for _, tt := range []struct {
		query string
		scans int32
	}{
		{`{ analyticsDimensionStats(dimension:"model") { id cost pricedRecords } }`, 1},
		{`{ analyticsDimensionStats(dimension:"model") { speed: tokensPerSecond } }`, 2},
		{`{ analyticsDimensionStats(dimension:"model") { ...Timing } } fragment Timing on AnalyticsDimensionStat { ttftMs }`, 2},
		{`{ analyticsDimensionStats(dimension:"model",filter:{modelIDs:["absent"]}) { ttftMs } }`, 1},
	} {
		usageScans.Store(0)
		_, result, body := fx.postAdmin(fx.ownerToken, tt.query)
		require.NotContains(t, result, "errors", body)
		require.Equal(t, tt.scans, usageScans.Load(), tt.query)
	}
}
