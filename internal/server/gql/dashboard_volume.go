package gql

import (
	"context"

	"entgo.io/ent/dialect/sql"

	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/pkg/xtime"
)

// Collect the breakdown and total in the same statement so an incoming request
// cannot be counted in just one of the two. Do not load any request bodies.
// Existing usage-log consumers can still request the separate requestStats field.
func (r *queryResolver) countDashboardRequests(ctx context.Context, stats *DashboardOverview, periods *xtime.CalendarPeriods) error {
	return r.queryRequestTotals(ctx, stats, periods, nil)
}

// apply allows analytics to use the same status definitions and an explicit
// time range. The base query retains the request entity's access policies.
func (r *queryResolver) queryRequestTotals(ctx context.Context, stats *DashboardOverview, periods *xtime.CalendarPeriods, apply func(*sql.Selector)) error {
	var groups []struct {
		Status   request.Status `json:"status"`
		Total    int            `json:"total_count"`
		Today    int            `json:"today_count"`
		Week     int            `json:"week_count"`
		LastWeek int            `json:"previous_count"`
		Month    int            `json:"month_count"`
	}
	err := r.client.Request.Query().Modify(func(s *sql.Selector) {
		if apply != nil {
			apply(s)
		}
		status := s.C(request.FieldStatus)
		s.Select(status, sql.As(sql.Count("*"), "total_count")).GroupBy(status)
		if periods == nil {
			return
		}
		created := s.C(request.FieldCreatedAt)
		add := func(alias string, window xtime.Period) {
			s.AppendSelectExprAs(sql.ExprFunc(func(b *sql.Builder) {
				b.WriteString("COUNT(CASE WHEN ").
					Join(sql.And(sql.GTE(created, window.Start), sql.LT(created, window.End))).
					WriteString(" THEN 1 END)")
			}), alias)
		}
		add("today_count", periods.Today)
		add("week_count", periods.ThisWeek)
		add("previous_count", periods.LastWeek)
		add("month_count", periods.ThisMonth)
	}).Scan(ctx, &groups)
	if err != nil {
		return err
	}
	for _, g := range groups {
		stats.TotalRequests += g.Total
		switch g.Status {
		case request.StatusCompleted:
			stats.CompletedRequests += g.Total
		case request.StatusFailed:
			stats.FailedRequests += g.Total
		}
		stats.RequestVolume.RequestsToday += g.Today
		stats.RequestVolume.RequestsThisWeek += g.Week
		stats.RequestVolume.RequestsLastWeek += g.LastWeek
		stats.RequestVolume.RequestsThisMonth += g.Month
	}
	return nil
}
