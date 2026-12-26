package gql

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/pkg/xtime"
)

func TestDashboardVolumeBoundariesAndTerminalStatus(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	// Wednesday 00:00 in UTC+8. Check the inclusive local day boundary
	// as well as the exclusive end of last week, current week and month.
	start := time.Date(2026, 12, 8, 16, 0, 0, 0, time.UTC)
	day := 24 * time.Hour
	windows := xtime.CalendarPeriods{
		Today:     xtime.Period{Start: start, End: start.Add(day)},
		ThisWeek:  xtime.Period{Start: start.Add(-2 * day), End: start.Add(5 * day)},
		LastWeek:  xtime.Period{Start: start.Add(-9 * day), End: start.Add(-2 * day)},
		ThisMonth: xtime.Period{Start: start.Add(-8 * day), End: start.Add(23 * day)},
	}
	check := func() *DashboardOverview {
		out := &DashboardOverview{RequestVolume: &RequestStats{}}
		require.NoError(t, r.countDashboardRequests(ctx, out, &windows))
		return out
	}
	require.Equal(t, 0, check().TotalRequests)
	add := func(when time.Time, status request.Status) {
		r.client.Request.Create().SetCreatedAt(when).SetModelID("model").
			SetRequestBody([]byte(`{}`)).SetStatus(status).SetStream(false).SaveX(ctx)
	}
	add(start, request.StatusCompleted)
	add(start.Add(time.Minute), request.StatusFailed)
	add(start.Add(2*time.Minute), request.StatusCanceled)
	add(start.Add(3*time.Minute), request.StatusProcessing)
	add(start.Add(4*time.Minute), request.StatusPending)
	add(windows.Today.End, request.StatusCompleted)
	add(windows.ThisWeek.Start, request.StatusCompleted)
	add(windows.ThisWeek.Start.Add(-time.Second), request.StatusFailed)
	add(windows.LastWeek.Start, request.StatusCanceled)
	add(windows.ThisMonth.End, request.StatusCompleted)
	got := check()
	require.Equal(t, 10, got.TotalRequests)
	require.Equal(t, 4, got.CompletedRequests)
	require.Equal(t, 2, got.FailedRequests)
	require.Equal(t, RequestStats{RequestsToday: 5, RequestsThisWeek: 7, RequestsLastWeek: 2, RequestsThisMonth: 8}, *got.RequestVolume)
	withoutPeriods := &DashboardOverview{RequestVolume: &RequestStats{}}
	require.NoError(t, r.countDashboardRequests(ctx, withoutPeriods, nil))
	require.Equal(t, got.TotalRequests, withoutPeriods.TotalRequests)
	require.Empty(t, *withoutPeriods.RequestVolume)
}

func TestDashboardVolumeGraphQLPreservesUsageCounts(t *testing.T) {
	fx := newPluginEndpointFixture(t, "dashboard_volume")
	project := fx.db.Project.Query().OnlyX(fx.setupCtx)
	for _, status := range []request.Status{request.StatusCompleted, request.StatusFailed, request.StatusCanceled, request.StatusProcessing, request.StatusPending} {
		row := fx.db.Request.Create().SetProjectID(project.ID).SetModelID("alpha").SetRequestBody([]byte(`{}`)).
			SetStream(false).SetStatus(status).SaveX(fx.setupCtx)
		if status == request.StatusCompleted {
			fx.db.UsageLog.Create().SetRequestID(row.ID).SetProjectID(project.ID).SetModelID("alpha").
				SetPromptTokens(3).SetCompletionTokens(2).SetTotalTokens(5).SaveX(fx.setupCtx)
		}
	}
	_, payload, raw := fx.postAdmin(fx.ownerToken, `query { dashboardOverview {
        totalRequests completedRequests failedRequests
        ...Counts
    }}
    fragment Counts on DashboardOverview {
        actual: requestVolume { requestsToday }
        billed: requestStats { requestsToday }
    }`)
	require.NotContains(t, payload, "errors", raw)
	summary := payload["data"].(map[string]any)["dashboardOverview"].(map[string]any)
	require.Equal(t, float64(5), summary["totalRequests"])
	require.Equal(t, float64(1), summary["failedRequests"])
	require.Equal(t, float64(1), summary["completedRequests"])
	require.Equal(t, float64(5), summary["actual"].(map[string]any)["requestsToday"])
	require.Equal(t, float64(1), summary["billed"].(map[string]any)["requestsToday"])
}
