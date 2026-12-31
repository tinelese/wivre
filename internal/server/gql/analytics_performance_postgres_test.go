package gql

import (
	"context"
	"errors"
	"testing"

	"entgo.io/ent/dialect"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
)

var errCaptureAnalyticsPerformanceQuery = errors.New("capture analytics performance query")

// postgresQueryCaptureDriver captures the SQL emitted for a PostgreSQL analytics query.
type postgresQueryCaptureDriver struct {
	query string
}

// Exec stops unexpected write operations because this driver is only used for SELECT generation.
func (*postgresQueryCaptureDriver) Exec(context.Context, string, any, any) error {
	return errCaptureAnalyticsPerformanceQuery
}

// Query captures the generated SQL and stops execution before a database connection is required.
func (d *postgresQueryCaptureDriver) Query(_ context.Context, query string, _ any, _ any) error {
	d.query = query
	return errCaptureAnalyticsPerformanceQuery
}

// Tx is unsupported because the analytics performance query does not open transactions.
func (*postgresQueryCaptureDriver) Tx(context.Context) (dialect.Tx, error) {
	return nil, errCaptureAnalyticsPerformanceQuery
}

// Close has no resources to release for the capture-only driver.
func (*postgresQueryCaptureDriver) Close() error {
	return nil
}

// Dialect makes Ent render the production query with PostgreSQL identifier rules.
func (*postgresQueryCaptureDriver) Dialect() string {
	return dialect.Postgres
}

// TestAnalyticsPerformanceStatsPostgresQualifiesUsageLogFilters verifies that
// filters remain qualified after the performance query joins executions.
func TestAnalyticsPerformanceStatsPostgresQualifiesUsageLogFilters(t *testing.T) {
	driver := &postgresQueryCaptureDriver{}
	resolver := &queryResolver{&Resolver{client: ent.NewClient(ent.Driver(driver))}}
	t.Cleanup(func() { _ = resolver.client.Close() })

	ctx := authz.WithTestBypass(t.Context())
	filter := &AnalyticsFilter{
		ProjectIDs: []*objects.GUID{{Type: "Project", ID: 1}},
		ChannelIDs: []*objects.GUID{{Type: "Channel", ID: 2}},
		APIKeyIDs:  []*objects.GUID{{Type: "APIKey", ID: 3}},
		UserIDs:    []*objects.GUID{{Type: "User", ID: 4}},
		ModelIDs:   []string{"test-model"},
	}
	_, err := resolver.queryDimensionPerformanceStats(ctx, filter, "apiKey")
	require.ErrorIs(t, err, errCaptureAnalyticsPerformanceQuery)
	require.NotContains(t, driver.query, "`")
	require.Contains(t, driver.query, `"latest_analytics_execution"."project_id" = "usage_logs"."project_id"`)
	require.Contains(t, driver.query, `"analytics_owner_key"."user_id" IN`)
	require.Contains(t, driver.query, `"usage_logs"."project_id" IN`)
	require.Contains(t, driver.query, `"usage_logs"."channel_id" IN`)
	require.Contains(t, driver.query, `"usage_logs"."model_id" IN`)
	require.Contains(t, driver.query, `"usage_logs"."api_key_id" IN`)
	require.NotContains(t, driver.query, ` AND "project_id" IN`)
	require.NotContains(t, driver.query, ` AND "channel_id" IN`)
	require.NotContains(t, driver.query, ` AND "model_id" IN`)
	require.NotContains(t, driver.query, ` AND "api_key_id" IN`)
}

func TestAnalyticsDimensionQueryDialects(t *testing.T) {
	for _, name := range []string{dialect.SQLite, dialect.MySQL, dialect.Postgres} {
		t.Run(name, func(t *testing.T) {
			driver := &analyticsQueryCapture{dialect: name}
			r := &queryResolver{&Resolver{client: ent.NewClient(ent.Driver(driver))}}
			t.Cleanup(func() { _ = r.client.Close() })
			ctx := authz.WithTestBypass(t.Context())
			filter := &AnalyticsFilter{
				ModelIDs:   []string{"Model-A"},
				ProjectIDs: []*objects.GUID{{Type: "Project", ID: 1}},
				UserIDs:    []*objects.GUID{{Type: "User", ID: 2}},
			}
			for _, dimension := range []string{"model", "apiKey", "user", "channel"} {
				_, err := r.AnalyticsDimensionStats(ctx, filter, dimension)
				require.ErrorIs(t, err, errCaptureAnalyticsPerformanceQuery)
				require.Contains(t, driver.query, "analytics_owner_key")
				require.Contains(t, driver.query, "deleted_at")
				require.Contains(t, driver.query, " GROUP BY ")
				require.NotContains(t, driver.query, "request_body")
				require.NotContains(t, driver.query, "request_executions")
				require.NotContains(t, driver.query, "Model-A")
				require.Contains(t, driver.args, "Model-A")
				if name == dialect.Postgres {
					require.NotContains(t, driver.query, "`")
					require.NotContains(t, driver.query, "?")
				}
				if dimension == "apiKey" {
					require.Contains(t, driver.query, "LEFT JOIN")
					require.Contains(t, driver.query, "analytics_key_name")
				}
				if dimension == "model" && name == dialect.MySQL {
					require.Contains(t, driver.query, "GROUP BY CAST(")
					require.Contains(t, driver.query, " AS BINARY) IN ")
				}
			}
		})
	}
}
