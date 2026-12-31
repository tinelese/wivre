package gql

import (
	"time"

	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/sql"

	"github.com/tinelese/wivre/internal/ent/usagelog"
)

// analyticsDayLabel is a calendar cursor, not a query timestamp. Iterating
// civil dates in UTC also progresses in zones where local midnight is skipped.
func analyticsDayLabel(t time.Time, loc *time.Location) time.Time {
	y, m, d := t.In(loc).Date()
	return time.Date(y, m, d, 0, 0, 0, 0, time.UTC)
}

// The UI sends rolling periods and "since first use" with an open end.
// Pin the cutoff once per resolver so all its SQL statements see the same
// time range. Legacy unbounded totals still cover the entire archive.
func analyticsAsOf(filter *AnalyticsFilter, now time.Time) *AnalyticsFilter {
	if filter == nil || filter.StartTime == nil || filter.EndTime != nil {
		return filter
	}
	window := *filter
	window.EndTime = &now
	return &window
}

// Only the daily series has a default lookback. Apply it to the indexed
// created_at predicate as well as the calendar, even for a historical end.
// Keep all user-specified instants intact and never mutate a shared filter.
func analyticsDailyFilter(filter *AnalyticsFilter, loc *time.Location, now time.Time) AnalyticsFilter {
	var window AnalyticsFilter
	if filter != nil {
		window = *filter
	}
	if window.EndTime == nil {
		window.EndTime = &now
	}
	if window.StartTime == nil {
		first := analyticsDayLabel(*window.EndTime, loc).AddDate(0, 0, -29)
		y, m, d := first.Date()
		start := time.Date(y, m, d, 0, 0, 0, 0, loc)
		// Some spring transitions normalize the missing midnight backwards.
		if analyticsDayLabel(start, loc).Before(first) {
			_, next := start.ZoneBounds()
			if !next.IsZero() {
				start = next
			}
		}
		window.StartTime = &start
	}
	return window
}

// SQLite has no IANA time zones. MySQL's named time zones require optional
// server tables. Resolve offsets in Go and bind only transitions within the
// query window. Most windows use a single offset and no CASE expression.
func analyticsDateExpression(s *sql.Selector, loc *time.Location, start, end time.Time) sql.Querier {
	column := s.C(usagelog.FieldCreatedAt)
	return sql.ExprFunc(func(b *sql.Builder) {
		switch s.Dialect() {
		case dialect.Postgres:
			b.WriteString("to_char(").WriteString(column).WriteString(" AT TIME ZONE ").
				Arg(loc.String()).WriteString(", 'YYYY-MM-DD')")
		case dialect.MySQL:
			b.WriteString("DATE_FORMAT(TIMESTAMPADD(SECOND, ")
			writeAnalyticsOffset(b, column, start.In(loc), end)
			b.WriteString(", ").WriteString(column).WriteString("), '%Y-%m-%d')")
		case dialect.SQLite:
			// Truncate sub-second text before conversion so 23:59:59.999… isn't rounded up.
			b.WriteString("date(substr(").WriteString(column).WriteString(", 1, 19), printf('%+d seconds', ")
			writeAnalyticsOffset(b, column, start.In(loc), end)
			b.WriteString("))")
		default:
			b.WriteString("DATE(").WriteString(column).WriteString(")")
		}
	})
}

func writeAnalyticsOffset(b *sql.Builder, column string, start, end time.Time) {
	_, offset := start.Zone()
	hasTransition := false
	for cursor := start; ; {
		_, next := cursor.ZoneBounds()
		if next.IsZero() || !next.After(cursor) || next.After(end) {
			break
		}
		cursor = next
		_, nextOffset := cursor.Zone()
		if nextOffset == offset {
			continue
		}
		if !hasTransition {
			b.WriteString("CASE")
			hasTransition = true
		}
		b.WriteString(" WHEN ").Join(sql.LT(column, cursor.UTC())).WriteString(" THEN ").Arg(offset)
		offset = nextOffset
	}
	if hasTransition {
		b.WriteString(" ELSE ").Arg(offset).WriteString(" END")
	} else {
		b.Arg(offset)
	}
}
