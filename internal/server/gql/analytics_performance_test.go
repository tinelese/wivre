package gql

import (
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
)

// TestAnalyticsDimensionStatsIncludesPerformanceMetrics verifies that model rows
// expose throughput and average TTFT calculated from their completed executions.
func TestAnalyticsDimensionStatsIncludesPerformanceMetrics(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:analytics-performance?mode=memory&_fk=0")
	defer client.Close()

	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	resolver := &queryResolver{&Resolver{
		client:        client,
		systemService: biz.NewSystemService(biz.SystemServiceParams{Ent: client}),
	}}

	ch, err := client.Channel.Create().
		SetType(channel.TypeOpenaiFake).
		SetName("Performance channel").
		SetStatus(channel.StatusEnabled).
		SetSupportedModels([]string{"performance-model"}).
		SetDefaultTestModel("performance-model").
		SetCredentials(objects.ChannelCredentials{}).
		Save(ctx)
	require.NoError(t, err)

	for _, sample := range []struct {
		completionTokens int64
		reasoningTokens  int64
		audioTokens      int64
		latencyMs        int64
		firstTokenMs     int64
	}{
		// Reasoning and audio tokens are a breakdown of completion tokens and must not be re-added.
		{completionTokens: 100, reasoningTokens: 20, audioTokens: 30, latencyMs: 2500, firstTokenMs: 500},
		{completionTokens: 100, latencyMs: 2500, firstTokenMs: 1500},
		// Cache hit: TTFT equals latency, so the generation time is clamped to biz.MinLatencyMs.
		{completionTokens: 50, latencyMs: 2500, firstTokenMs: 2500},
	} {
		req, createErr := client.Request.Create().
			SetModelID("performance-model").
			SetRequestBody(objects.JSONRawMessage(`{}`)).
			SetStatus(request.StatusCompleted).
			SetChannelID(ch.ID).
			SetStream(true).
			Save(ctx)
		require.NoError(t, createErr)

		_, createErr = client.RequestExecution.Create().
			SetRequestID(req.ID).
			SetChannelID(ch.ID).
			SetModelID("performance-model").
			SetRequestBody(objects.JSONRawMessage(`{}`)).
			SetStatus(requestexecution.StatusCompleted).
			SetStream(true).
			SetMetricsLatencyMs(sample.latencyMs).
			SetMetricsFirstTokenLatencyMs(sample.firstTokenMs).
			Save(ctx)
		require.NoError(t, createErr)

		_, createErr = client.UsageLog.Create().
			SetRequestID(req.ID).
			SetChannelID(ch.ID).
			SetModelID("performance-model").
			SetPromptTokens(10).
			SetCompletionTokens(sample.completionTokens).
			SetCompletionReasoningTokens(sample.reasoningTokens).
			SetCompletionAudioTokens(sample.audioTokens).
			SetTotalTokens(10 + sample.completionTokens).
			Save(ctx)
		require.NoError(t, createErr)
	}

	// 250 completion tokens over 2000 + 1000 + MinLatencyMs milliseconds of generation time.
	expectedTokensPerSecond := 250.0 * 1000 / float64(3000+biz.MinLatencyMs)
	expectedTTFTMs := 1500.0

	stats, err := resolver.AnalyticsDimensionStats(ctx, nil, "model")
	require.NoError(t, err)
	require.Len(t, stats, 1)
	require.NotNil(t, stats[0].TokensPerSecond)
	require.InDelta(t, expectedTokensPerSecond, *stats[0].TokensPerSecond, 0.001)
	require.NotNil(t, stats[0].TtftMs)
	require.InDelta(t, expectedTTFTMs, *stats[0].TtftMs, 0.001)

	channelStats, err := resolver.AnalyticsDimensionStats(ctx, nil, "channel")
	require.NoError(t, err)
	require.Len(t, channelStats, 1)
	require.NotNil(t, channelStats[0].TokensPerSecond)
	require.InDelta(t, expectedTokensPerSecond, *channelStats[0].TokensPerSecond, 0.001)
	require.NotNil(t, channelStats[0].TtftMs)
	require.InDelta(t, expectedTTFTMs, *channelStats[0].TtftMs, 0.001)
}

func TestAnalyticsPerformanceChoosesLatestValidAttemptInProject(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	c := r.client
	ch := createDashboardUsageChannel(t, ctx, c, "retries")
	u := c.User.Create().SetEmail("metering@example.invalid").SetPassword("test").SaveX(ctx)
	key := c.APIKey.Create().SetName("retries").SetKey("fixture-retries").SetUserID(u.ID).SaveX(ctx)
	at := time.Date(2026, 2, 10, 12, 0, 0, 0, time.UTC)
	req := c.Request.Create().SetModelID("requested").SetRequestBody([]byte("{}")).SetChannelID(ch.ID).
		SetAPIKeyID(key.ID).SetStatus(request.StatusCompleted).SetStream(true).SaveX(ctx)
	add := func(when time.Time, project, channel int, status requestexecution.Status, latency int64) {
		c.RequestExecution.Create().SetRequestID(req.ID).SetCreatedAt(when).SetProjectID(project).
			SetModelID("served").SetChannelID(channel).SetRequestBody([]byte("{}")).SetStream(true).
			SetStatus(status).SetMetricsLatencyMs(latency).SetMetricsFirstTokenLatencyMs(500).SaveX(ctx)
	}
	// Execution times are outside the usage window. Backfilled old rows may
	// have higher IDs, and other projects and channels can never supply timing.
	before := at.Add(-time.Minute)
	add(before, key.ProjectID, ch.ID, requestexecution.StatusCompleted, 2500)
	add(before.Add(-time.Second), key.ProjectID, ch.ID, requestexecution.StatusCompleted, 1500)
	add(at, key.ProjectID, ch.ID, requestexecution.StatusFailed, 5000)
	add(at, key.ProjectID, ch.ID, requestexecution.StatusCompleted, 0)
	add(at, key.ProjectID+1, ch.ID, requestexecution.StatusCompleted, 5000)
	add(at, key.ProjectID, ch.ID+1, requestexecution.StatusCompleted, 5000)

	for _, id := range []int{req.ID, req.ID + 1} {
		c.UsageLog.Create().SetRequestID(id).SetAPIKeyID(key.ID).SetCreatedAt(at).SetChannelID(ch.ID).
			SetModelID("served").SetCompletionTokens(100).SetTotalTokens(100).SaveX(ctx)
	}
	filter := &AnalyticsFilter{StartTime: &at, EndTime: &at, ModelIDs: []string{"served"},
		ProjectIDs: []*objects.GUID{{Type: "Project", ID: key.ProjectID}},
		ChannelIDs: []*objects.GUID{{Type: "Channel", ID: ch.ID}},
		UserIDs:    []*objects.GUID{{Type: "User", ID: u.ID}},
		APIKeyIDs:  []*objects.GUID{{Type: "APIKey", ID: key.ID}}}
	for _, dim := range []string{"model", "channel", "apiKey", "user"} {
		rows, err := r.AnalyticsDimensionStats(ctx, filter, dim)
		require.NoError(t, err, dim)
		require.Len(t, rows, 1, dim)
		require.Equal(t, 2, rows[0].RequestCount)
		require.Equal(t, 200, rows[0].TotalTokens)
		require.NotNil(t, rows[0].TokensPerSecond, dim)
		require.InDelta(t, 50.0, *rows[0].TokensPerSecond, 1e-6, dim)
		require.NotNil(t, rows[0].TtftMs, dim)
		require.InDelta(t, 500.0, *rows[0].TtftMs, 1e-6, dim)
	}
}
