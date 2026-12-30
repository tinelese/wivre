package biz

import (
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
)

func TestChannelBudgetCalendar(t *testing.T) {
	loc, err := time.LoadLocation("America/New_York")
	require.NoError(t, err)
	now := time.Date(2026, time.March, 8, 16, 0, 0, 0, loc)
	from, until := budgetPeriod(now, "day", loc)
	require.Equal(t, 23*time.Hour, until.Sub(from))
	from, until = budgetPeriod(now, "week", loc)
	require.Equal(t, time.Monday, from.In(loc).Weekday())
	require.Equal(t, 9, until.In(loc).Day())
	from, until = budgetPeriod(now, "month", loc)
	require.Equal(t, 1, from.In(loc).Day())
	require.Equal(t, time.April, until.In(loc).Month())
}

func TestChannelBudgetUsageAndCollection(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:ent?mode=memory&_fk=0")
	defer client.Close()
	ctx := channelAutoPriceTestContext(client)
	system := NewChannelServiceForTest(client).SystemService
	svc := &ProviderQuotaService{AbstractService: &AbstractService{db: client}, SystemService: system}
	keys, err := svc.CollectionProviderTypes(ctx)
	require.NoError(t, err)
	require.Equal(t, []string{"codex", "claudecode", "antigravity", "xai_subscription", "deepseek", "minimax", "zai"}, keys)
	ch := newPeriodQuotaTestChannel(t, ctx, client)
	_, err = ch.Update().SetType(channel.TypeGithubCopilot).Save(ctx)
	require.NoError(t, err)
	keys, err = svc.CollectionProviderTypes(ctx)
	require.NoError(t, err)
	require.Contains(t, keys, "github_copilot")
	now := time.Now()
	start, _ := budgetPeriod(now, "month", system.TimeLocation(ctx))
	createPeriodQuotaUsageLog(t, ctx, client, ch.ID, start.Add(-time.Second), lo.ToPtr(500.0))
	createPeriodQuotaUsageLog(t, ctx, client, ch.ID, start, lo.ToPtr(1.75))
	createPeriodQuotaUsageLog(t, ctx, client, ch.ID, now, nil)
	createPeriodQuotaUsageLog(t, ctx, client, ch.ID+1, now, lo.ToPtr(999.0))
	for _, test := range []struct {
		metric, currency string
		limit, used      float64
		incomplete       bool
		exhausted        bool
	}{
		{"records", "", 2, 2, false, true},
		{"tokens", "", 201, 200, false, false},
		{"cost", "USD", 1.5, 1.75, true, true},
		{"cost", "CNY", 1.5, 0, true, false},
	} {
		budget := &objects.ChannelBudget{Period: "month", Metric: test.metric, Currency: test.currency, Limit: test.limit}
		state, err := svc.BudgetUsage(ctx, ch.ID, budget)
		require.NoError(t, err)
		require.Equal(t, test.used, state.Used)
		require.Equal(t, test.incomplete, state.Incomplete)
		require.Equal(t, test.exhausted, state.Exhausted)
		require.True(t, state.ResetAt.After(now))
	}
	createPeriodQuotaUsageLog(t, ctx, client, ch.ID, time.Now(), lo.ToPtr(0.75))
	updated, err := svc.CurrentBudgetUsage(ctx, ch.ID, &objects.ChannelBudget{Period: "month", Metric: "tokens", Limit: 300})
	require.NoError(t, err)
	require.Equal(t, float64(300), updated.Used)
	require.True(t, updated.Exhausted)
	original := &objects.ChannelSettings{UsageBudget: &objects.ChannelBudget{Period: "day", Metric: "tokens", Limit: 100}}
	require.NotNil(t, (&UpdateChannelSettingsInput{}).Apply(original).UsageBudget)
	require.Nil(t, (&UpdateChannelSettingsInput{UsageBudgetSet: true}).Apply(original).UsageBudget)
}
