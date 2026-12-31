package gql

import (
	"context"
	"fmt"
	"strings"

	"entgo.io/ent/dialect"
	"entgo.io/ent/dialect/sql"
	"github.com/99designs/gqlgen/graphql"
	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/apikey"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/ent/usagelog"
	"github.com/tinelese/wivre/internal/ent/user"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/internal/server/biz"
)

// Direct callers expect the full result. For GraphQL, honor field selection,
// including fragments, aliases, and conditional directives.
func analyticsFieldRequested(ctx context.Context, fields ...string) bool {
	if !graphql.HasOperationContext(ctx) || graphql.GetFieldContext(ctx) == nil {
		return true
	}
	return lo.Some(graphql.CollectAllFields(ctx), fields)
}

// Both gateway usage and the dashboard are system-wide. A selected
// project's role must not change eligibility for either set of reports.
func hasGatewayReportScope(ctx context.Context, scope scopes.ScopeSlug) bool {
	principal, _ := authz.GetPrincipal(ctx)
	if principal.IsUser() || (principal.Type == authz.PrincipalTypePlugin && principal.UserID != nil) {
		return scopes.UserHasScope(ctx, scope)
	}
	// Service keys can have read_users at project level, which does
	// not include access to a system-wide directory.
	if principal.IsAPIKey() && scope == scopes.ScopeReadUsers {
		return false
	}
	return authz.HasScope(ctx, scope)
}

func gatewayDashboardContext(ctx context.Context) (context.Context, error) {
	if !hasGatewayReportScope(ctx, scopes.ScopeReadDashboard) {
		return ctx, xerrors.ForbiddenError("permission denied: required scope read_dashboard")
	}
	return authz.WithScopeDecision(ctx, scopes.ScopeReadDashboard), nil
}

func analyticsQueryContext(ctx context.Context, filter *AnalyticsFilter, dimension string) (context.Context, error) {
	needsUsers := dimension == "user" || (filter != nil && len(filter.UserIDs) > 0)
	if needsUsers && !hasGatewayReportScope(ctx, scopes.ScopeReadUsers) {
		return ctx, xerrors.ForbiddenError("permission denied")
	}
	ctx, err := gatewayDashboardContext(ctx)
	if err != nil {
		return ctx, err
	}
	if filter != nil {
		if filter.StartTime != nil && filter.EndTime != nil && filter.StartTime.After(*filter.EndTime) {
			return ctx, xerrors.ValidationError("analytics start time must not be after end time")
		}
		// The ID scalar parses any entity type. A valid ID from a different
		// picker must never select an unrelated row with the same integer ID.
		for _, group := range []struct {
			entity string
			ids    []*objects.GUID
		}{
			{ent.TypeProject, filter.ProjectIDs},
			{ent.TypeChannel, filter.ChannelIDs},
			{ent.TypeAPIKey, filter.APIKeyIDs},
			{ent.TypeUser, filter.UserIDs},
		} {
			for _, id := range group.ids {
				if id == nil || id.Type != group.entity || id.ID <= 0 {
					return ctx, xerrors.ValidationError("invalid analytics " + group.entity + " ID")
				}
			}
		}
	}
	return ctx, nil
}

// The GraphQL presenter exposes only the coded message, not the database
// error, while retaining the cause for server-side error handling.
func analyticsReadError(err error) error {
	return xerrors.NewCodedError(xerrors.ErrCodeInternalServerError, "failed to load analytics").WithCause(err)
}

// Both requests and usage_logs have these indexed foreign keys and UTC
// timestamps. Keep each row's own model and time, including mapped models,
// requests with no usage, and usage retained after request deletion.
func buildAnalyticsWhere(s *sql.Selector, filter *AnalyticsFilter, byUser bool) *sql.SelectTable {
	if filter == nil {
		filter = &AnalyticsFilter{}
	}
	if filter.StartTime != nil {
		s.Where(sql.GTE(s.C(usagelog.FieldCreatedAt), filter.StartTime.UTC()))
	}
	if filter.EndTime != nil {
		s.Where(sql.LTE(s.C(usagelog.FieldCreatedAt), filter.EndTime.UTC()))
	}
	if len(filter.ProjectIDs) > 0 {
		s.Where(sql.InInts(s.C(usagelog.FieldProjectID), objects.IntGuids(filter.ProjectIDs)...))
	}
	if len(filter.ChannelIDs) > 0 {
		s.Where(sql.InInts(s.C(usagelog.FieldChannelID), objects.IntGuids(filter.ChannelIDs)...))
	}
	if len(filter.ModelIDs) > 0 {
		models := lo.ToAnySlice(filter.ModelIDs)
		s.Where(sql.In(s.C(usagelog.FieldModelID), models...))
		// Retain the indexed predicate above. MySQL installations can use a
		// case-insensitive collation, but model identifiers are exact strings.
		if s.Dialect() == dialect.MySQL {
			s.Where(sql.In(analyticsModelColumn(s), models...))
		}
	}
	if len(filter.APIKeyIDs) > 0 {
		s.Where(sql.InInts(s.C(usagelog.FieldAPIKeyID), objects.IntGuids(filter.APIKeyIDs)...))
	}
	if !byUser && len(filter.UserIDs) == 0 {
		return nil
	}

	// Match through the key's creator, even for request totals. Both joins
	// are many-to-one. Intersect explicit keys in SQL so a user with many
	// keys cannot cause a large IN list or an extra directory round trip.
	keys := sql.Table(apikey.Table).As("analytics_owner_key")
	users := sql.Table(user.Table).As("analytics_owner")
	s.Join(keys).On(s.C(usagelog.FieldAPIKeyID), keys.C(apikey.FieldID)).
		On(s.C(usagelog.FieldProjectID), keys.C(apikey.FieldProjectID)).
		Where(sql.EQ(keys.C(apikey.FieldDeletedAt), 0))
	s.Join(users).On(keys.C(apikey.FieldUserID), users.C(user.FieldID)).
		Where(sql.EQ(users.C(user.FieldDeletedAt), 0))
	if len(filter.UserIDs) > 0 {
		s.Where(sql.InInts(keys.C(apikey.FieldUserID), objects.IntGuids(filter.UserIDs)...))
	}
	return users
}

// Preserve historical totals when a key is gone. Only join names that the
// caller can see, respecting the personal-key rule even in a system report.
func analyticsKeyNames(ctx context.Context, s *sql.Selector) *sql.SelectTable {
	keys := sql.Table(apikey.Table).As("analytics_key_name")
	s.LeftJoin(keys).On(s.C(usagelog.FieldAPIKeyID), keys.C(apikey.FieldID)).
		On(s.C(usagelog.FieldProjectID), keys.C(apikey.FieldProjectID)).
		OnP(sql.EQ(keys.C(apikey.FieldDeletedAt), 0))

	p, _ := authz.GetPrincipal(ctx)
	if p.IsSystem() || p.IsTest() || (p.IsUser() && scopes.IsDirectOwner(ctx)) {
		return keys
	}
	visible := []*sql.Predicate{sql.NEQ(keys.C(apikey.FieldType), apikey.TypePersonal)}
	if viewer, ok := contexts.GetUser(ctx); ok && viewer != nil && p.UserID != nil && *p.UserID == viewer.ID {
		if p.IsUser() || scopes.UserHasScope(ctx, scopes.ScopeReadAPIKeys) {
			visible = append(visible, sql.EQ(keys.C(apikey.FieldUserID), viewer.ID))
		}
		owned := lo.FilterMap(viewer.Edges.ProjectUsers, func(m *ent.UserProject, _ int) (int, bool) {
			if m == nil || !m.IsOwner {
				return 0, false
			}
			return m.ProjectID, true
		})
		if len(owned) > 0 {
			visible = append(visible, sql.InInts(keys.C(apikey.FieldProjectID), owned...))
		}
	}
	s.OnP(sql.Or(visible...))
	return keys
}

// All usage reports count a recorded zero as priced, and a missing price as
// unknown. Keeping the same projections prevents drift between the reports.
func analyticsUsageColumns(s *sql.Selector) []string {
	sum := func(field, alias string) string {
		return sql.As(fmt.Sprintf("COALESCE(SUM(%s), 0)", s.C(field)), alias)
	}
	return []string{
		sql.As(sql.Count(s.C(usagelog.FieldID)), "request_count"),
		sum(usagelog.FieldPromptTokens, "input_tokens"),
		sum(usagelog.FieldPromptCachedTokens, "cached_tokens"),
		sum(usagelog.FieldCompletionTokens, "output_tokens"),
		sum(usagelog.FieldTotalTokens, "total_tokens"),
		sql.As(sql.Count(s.C(usagelog.FieldTotalCost)), "priced_records"),
		sum(usagelog.FieldTotalCost, "cost"),
	}
}

// analyticsRow holds the common totals and each query's optional grouping fields.
type analyticsRow struct {
	Date            string   `json:"date"`
	FirstName       string   `json:"first_name"`
	LastName        string   `json:"last_name"`
	Email           string   `json:"email"`
	ID              string   `json:"id"`
	Name            string   `json:"name"`
	RequestCount    int      `json:"request_count"`
	InputTokens     int64    `json:"input_tokens"`
	CachedTokens    int64    `json:"cached_tokens"`
	OutputTokens    int64    `json:"output_tokens"`
	TotalTokens     int64    `json:"total_tokens"`
	PricedRecords   int      `json:"priced_records"`
	Cost            float64  `json:"cost"`
	TokensPerSecond *float64 `json:"tokens_per_second"`
	TtftMs          *float64 `json:"ttft_ms"`
}

// dimensionPerformanceStats contains the nullable performance measurements for one usage dimension item.
// A nil value means the selected logs did not have a completed execution with the required metric.
type dimensionPerformanceStats struct {
	ID              string   `json:"id"`
	TokensPerSecond *float64 `json:"tokens_per_second"`
	TtftMs          *float64 `json:"ttft_ms"`
}

// queryDimensionPerformanceStats aggregates performance for the same usage-log rows as the analytics table.
// It uses the newest completed attempt for each request and channel so retried attempts cannot inflate metrics.
func (r *queryResolver) queryDimensionPerformanceStats(
	ctx context.Context,
	filter *AnalyticsFilter,
	dimension string,
) (map[string]dimensionPerformanceStats, error) {
	var rawResults []dimensionPerformanceStats

	err := r.client.UsageLog.Query().
		Modify(func(s *sql.Selector) {
			executionTable := sql.Table(requestexecution.Table).As("analytics_execution")
			d := sql.Dialect(s.Dialect())
			latestExecutionTable := d.Table(requestexecution.Table).As("latest_analytics_execution")

			s.Join(executionTable).On(
				s.C(usagelog.FieldRequestID),
				executionTable.C(requestexecution.FieldRequestID),
			)
			s.OnP(sql.ColumnsEQ(
				s.C(usagelog.FieldChannelID),
				executionTable.C(requestexecution.FieldChannelID),
			))

			// The correlated subquery keeps the current table's date and dimension filters on usage_logs.
			// It only selects a single completed attempt for a request/channel pair to avoid retry double counting.
			latestExecutionID := d.Select(latestExecutionTable.C(requestexecution.FieldID)).
				From(latestExecutionTable).
				Where(sql.And(
					sql.ColumnsEQ(latestExecutionTable.C(requestexecution.FieldProjectID), s.C(usagelog.FieldProjectID)),
					sql.ColumnsEQ(latestExecutionTable.C(requestexecution.FieldRequestID), s.C(usagelog.FieldRequestID)),
					sql.ColumnsEQ(latestExecutionTable.C(requestexecution.FieldChannelID), s.C(usagelog.FieldChannelID)),
					sql.EQ(latestExecutionTable.C(requestexecution.FieldStatus), requestexecution.StatusCompleted),
					sql.GT(latestExecutionTable.C(requestexecution.FieldMetricsLatencyMs), 0),
				)).
				OrderBy(sql.Desc(latestExecutionTable.C(requestexecution.FieldCreatedAt)), sql.Desc(latestExecutionTable.C(requestexecution.FieldID))).
				Limit(1)
			s.Where(sql.EQ(executionTable.C(requestexecution.FieldID), latestExecutionID))

			users := buildAnalyticsWhere(s, filter, dimension == "user")
			dimensionIDColumn := analyticsDimensionColumn(s, users, dimension)

			// Throughput follows the requests table and biz.PerformanceRecord.Calculate:
			// only completion_tokens count (reasoning/audio tokens are a breakdown of it), streaming
			// requests exclude TTFT, and the generation time is clamped to biz.MinLatencyMs so cache
			// hits (TTFT >= latency) cannot contribute a zero duration.
			generationLatency := fmt.Sprintf(
				"CASE WHEN %s AND %s IS NOT NULL THEN %s - %s ELSE %s END",
				executionTable.C(requestexecution.FieldStream),
				executionTable.C(requestexecution.FieldMetricsFirstTokenLatencyMs),
				executionTable.C(requestexecution.FieldMetricsLatencyMs),
				executionTable.C(requestexecution.FieldMetricsFirstTokenLatencyMs),
				executionTable.C(requestexecution.FieldMetricsLatencyMs),
			)
			effectiveLatency := fmt.Sprintf(
				"CASE WHEN %[1]s < %[2]d THEN %[2]d ELSE %[1]s END",
				generationLatency,
				biz.MinLatencyMs,
			)
			throughput := fmt.Sprintf(
				"CASE WHEN SUM(%[1]s) > 0 THEN SUM(%[2]s) * 1000.0 / SUM(%[1]s) ELSE NULL END",
				effectiveLatency,
				s.C(usagelog.FieldCompletionTokens),
			)
			ttft := fmt.Sprintf(
				"AVG(CASE WHEN %s AND %s IS NOT NULL AND %s > 0 THEN %s END)",
				executionTable.C(requestexecution.FieldStream),
				executionTable.C(requestexecution.FieldMetricsFirstTokenLatencyMs),
				executionTable.C(requestexecution.FieldMetricsFirstTokenLatencyMs),
				executionTable.C(requestexecution.FieldMetricsFirstTokenLatencyMs),
			)

			s.Select(
				sql.As(dimensionIDColumn, "id"),
				sql.As(throughput, "tokens_per_second"),
				sql.As(ttft, "ttft_ms"),
			).GroupBy(dimensionIDColumn)
		}).
		Scan(ctx, &rawResults)
	if err != nil {
		return nil, fmt.Errorf("failed to get analytics performance stats by %s: %w", dimension, err)
	}

	return lo.KeyBy(rawResults, func(item dimensionPerformanceStats) string { return item.ID }), nil
}

func analyticsModelColumn(s *sql.Selector) string {
	column := s.C(usagelog.FieldModelID)
	if s.Dialect() == dialect.MySQL {
		return "CAST(" + column + " AS BINARY)"
	}
	return column
}

// The dimension ID and its attribution rules are shared by usage and speed.
func analyticsDimensionColumn(s *sql.Selector, users *sql.SelectTable, dimension string) string {
	switch dimension {
	case "channel":
		return s.C(usagelog.FieldChannelID)
	case "apiKey":
		s.Where(sql.NotNull(s.C(usagelog.FieldAPIKeyID)))
		return s.C(usagelog.FieldAPIKeyID)
	case "user":
		return users.C(user.FieldID)
	default: // model, validated by the resolver
		return analyticsModelColumn(s)
	}
}

func (r *queryResolver) queryAnalyticsDimensions(ctx context.Context, filter *AnalyticsFilter, dimension string) ([]analyticsRow, error) {
	var rows []analyticsRow
	err := r.client.UsageLog.Query().Modify(func(s *sql.Selector) {
		users := buildAnalyticsWhere(s, filter, dimension == "user")
		id := analyticsDimensionColumn(s, users, dimension)
		s.Select(analyticsUsageColumns(s)...).AppendSelectAs(id, "id").GroupBy(id)
		add := func(column, alias string) {
			s.AppendSelectAs(column, alias).GroupBy(column)
		}
		switch dimension {
		case "channel":
			ch := sql.Table(channel.Table)
			s.Join(ch).On(id, ch.C(channel.FieldID)).Where(sql.EQ(ch.C(channel.FieldDeletedAt), 0))
			add(ch.C(channel.FieldName), "name")
		case "apiKey":
			keys := analyticsKeyNames(ctx, s)
			s.AppendSelectAs(sql.Max(keys.C(apikey.FieldName)), "name")
		case "user":
			add(users.C(user.FieldFirstName), "first_name")
			add(users.C(user.FieldLastName), "last_name")
			add(users.C(user.FieldEmail), "email")
		}
		s.OrderBy(sql.Desc("total_tokens"), id)
	}).Scan(ctx, &rows)
	if err != nil {
		return nil, fmt.Errorf("failed to aggregate usage by %s: %w", dimension, err)
	}
	for i := range rows {
		row := &rows[i]
		switch dimension {
		case "model":
			row.Name = row.ID
		case "apiKey":
			if row.Name == "" {
				row.Name = "API Key #" + row.ID
			}
		case "user":
			row.Name = strings.TrimSpace(row.FirstName + " " + row.LastName)
			if row.Name == "" {
				row.Name = row.Email
			}
		}
	}
	return rows, nil
}

func dimStatsToDimensionStats(items []analyticsRow) []*AnalyticsDimensionStat {
	return lo.Map(items, func(item analyticsRow, _ int) *AnalyticsDimensionStat {
		return &AnalyticsDimensionStat{
			ID:                item.ID,
			Name:              item.Name,
			RequestCount:      item.RequestCount,
			InputTokens:       safeIntFromInt64(item.InputTokens),
			CachedInputTokens: safeIntFromInt64(item.CachedTokens),
			OutputTokens:      safeIntFromInt64(item.OutputTokens),
			TotalTokens:       safeIntFromInt64(item.TotalTokens),
			PricedRecords:     item.PricedRecords,
			Cost:              item.Cost,
			TokensPerSecond:   item.TokensPerSecond,
			TtftMs:            item.TtftMs,
		}
	})
}
