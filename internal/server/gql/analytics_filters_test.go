package gql

import (
	"context"
	"errors"
	"strconv"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/apikey"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
)

func TestAnalyticsSystemPermissions(t *testing.T) {
	r, _ := newDashboardUsageTestResolver(t)
	userContext := func(owner bool, grants ...string) context.Context {
		user := &ent.User{ID: 7, IsOwner: owner, Scopes: grants}
		user.Edges.ProjectUsers = []*ent.UserProject{{ProjectID: 3, IsOwner: true, Scopes: []string{"read_users"}}}
		ctx := authz.NewUserContext(ent.NewContext(t.Context(), r.client), user.ID)
		return contexts.WithProjectID(contexts.WithUser(ctx, user), 3)
	}
	owner := userContext(true)
	plugin, err := authz.DelegatePlugin(owner, 91, []string{"read_dashboard"})
	require.NoError(t, err)
	service := contexts.WithAPIKey(authz.NewAPIKeyContext(t.Context(), 7, 3),
		&ent.APIKey{ID: 7, ProjectID: 3, Scopes: []string{"read_dashboard", "read_users"}})
	for _, tt := range []struct {
		name      string
		ctx       context.Context
		dashboard bool
		directory bool
	}{
		{"anonymous", t.Context(), false, false},
		{"project owner", userContext(false), false, false},
		{"dashboard and project owner", userContext(false, "read_dashboard"), true, false},
		{"system users only", userContext(false, "read_users"), false, false},
		{"both system permissions", userContext(false, "read_dashboard", "read_users"), true, true},
		{"system owner", owner, true, true},
		{"plugin limited to dashboard", plugin, true, false},
		{"project service account", service, true, false},
	} {
		t.Run(tt.name, func(t *testing.T) {
			check := func(err error, allowed bool) {
				t.Helper()
				if allowed {
					require.NoError(t, err)
					return
				}
				require.Error(t, err)
				require.Equal(t, xerrors.ErrCodeForbidden, presentGraphqlError(tt.ctx, err).Extensions["code"])
			}
			filter := &AnalyticsFilter{UserIDs: []*objects.GUID{{Type: "User", ID: 1}}}
			// Exercise an uncached breakdown, a gateway-wide aggregate
			// and a shared performance result under the same grants.
			_, err := r.RequestStatsByModel(tt.ctx, nil)
			check(err, tt.dashboard)
			_, err = r.TopRequestsProjects(tt.ctx)
			check(err, tt.dashboard)
			_, err = r.ModelPerformanceStats(tt.ctx)
			check(err, tt.dashboard)
			_, err = r.AnalyticsMetadata(tt.ctx)
			check(err, tt.dashboard)
			_, err = r.AnalyticsDimensionStats(tt.ctx, nil, "model")
			check(err, tt.dashboard)
			_, err = r.AnalyticsDimensionStats(tt.ctx, nil, "user")
			check(err, tt.directory)
			_, err = r.AnalyticsDimensionStats(tt.ctx, filter, "model")
			check(err, tt.directory)
			_, err = r.AnalyticsDailyStats(tt.ctx, filter)
			check(err, tt.directory)
			_, err = r.AnalyticsOverview(tt.ctx, filter)
			check(err, tt.directory)
		})
	}
}

func TestAnalyticsFilterErrors(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	aggregateErr := errors.New("private database detail")
	r.client.UsageLog.Intercept(ent.InterceptFunc(func(ent.Querier) ent.Querier {
		return ent.QuerierFunc(func(context.Context, ent.Query) (ent.Value, error) {
			return nil, aggregateErr
		})
	}))
	reversed := time.Date(2025, 5, 7, 0, 0, 0, 0, time.UTC)
	before := reversed.Add(-time.Millisecond)
	for _, tt := range []struct {
		name   string
		filter *AnalyticsFilter
		code   xerrors.ErrorCode
	}{
		{"aggregate failed", &AnalyticsFilter{UserIDs: []*objects.GUID{{Type: "User", ID: 1}}}, xerrors.ErrCodeInternalServerError},
		{"reversed bounds", &AnalyticsFilter{StartTime: &reversed, EndTime: &before}, xerrors.ErrCodeValidationFailed},
		{"wrong project type", &AnalyticsFilter{ProjectIDs: []*objects.GUID{{Type: "User", ID: 1}}}, xerrors.ErrCodeValidationFailed},
		{"wrong channel type", &AnalyticsFilter{ChannelIDs: []*objects.GUID{{Type: "APIKey", ID: 1}}}, xerrors.ErrCodeValidationFailed},
		{"bad key", &AnalyticsFilter{APIKeyIDs: []*objects.GUID{{Type: "APIKey", ID: 0}}}, xerrors.ErrCodeValidationFailed},
		{"missing user ID", &AnalyticsFilter{UserIDs: []*objects.GUID{nil}}, xerrors.ErrCodeValidationFailed},
	} {
		t.Run(tt.name, func(t *testing.T) {
			overview, overviewErr := r.AnalyticsOverview(ctx, tt.filter)
			days, dailyErr := r.AnalyticsDailyStats(ctx, tt.filter)
			items, dimensionErr := r.AnalyticsDimensionStats(ctx, tt.filter, "model")
			require.Nil(t, overview)
			require.Nil(t, days)
			require.Nil(t, items)
			for _, err := range []error{overviewErr, dailyErr, dimensionErr} {
				require.Error(t, err)
				if tt.code == xerrors.ErrCodeInternalServerError {
					require.ErrorIs(t, err, aggregateErr)
				}
				public := presentGraphqlError(ctx, err)
				require.Equal(t, tt.code, public.Extensions["code"])
				require.NotContains(t, public.Message, aggregateErr.Error())
			}
		})
	}
}

func TestAnalyticsUserAndKeyIntersectionCanBeEmpty(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	user := r.client.User.Create().SetEmail("usage@example.invalid").SetPassword("fixture").SaveX(ctx)
	key := r.client.APIKey.Create().SetName("usage").SetKey("usage-fixture").SetUserID(user.ID).SaveX(ctx)
	createDashboardUsageLog(t, ctx, r.client, 1, "served-model", 15, 5, nil, &key.ID)
	filter := &AnalyticsFilter{
		UserIDs:   []*objects.GUID{{Type: "User", ID: user.ID}},
		APIKeyIDs: []*objects.GUID{{Type: "APIKey", ID: key.ID + 1}},
	}
	overview, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Zero(t, overview.TotalRequests)
	days, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.Len(t, days, 30)
	for _, day := range days {
		require.Zero(t, day.RequestCount)
	}
	items, err := r.AnalyticsDimensionStats(ctx, filter, "model")
	require.NoError(t, err)
	require.Empty(t, items)
	filter.APIKeyIDs = append(filter.APIKeyIDs, &objects.GUID{Type: "APIKey", ID: key.ID})
	overview, err = r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 1, overview.TotalRequests)
	require.Equal(t, 20, overview.TotalTokens)
}

func TestAnalyticsUserAttributionIsProjectConsistent(t *testing.T) {
	r, ctx := newDashboardUsageTestResolver(t)
	c := r.client
	owner := c.User.Create().SetEmail("active@example.invalid").SetFirstName("Active").SetPassword("test").SaveX(ctx)
	retired := c.User.Create().SetEmail("former@example.invalid").SetPassword("test").SaveX(ctx)
	first := c.Project.Create().SetName("project-1").SaveX(ctx)
	second := c.Project.Create().SetName("project-2").SaveX(ctx)
	key := func(name string, userID, projectID int) *ent.APIKey {
		return c.APIKey.Create().SetKey("fixture-" + name).SetName(name).SetUserID(userID).SetProjectID(projectID).SaveX(ctx)
	}
	one, two := key("one", owner.ID, first.ID), key("two", owner.ID, second.ID)
	gone, former := key("gone", owner.ID, first.ID), key("former", retired.ID, first.ID)
	at := time.Date(2026, 3, 1, 12, 0, 0, 0, time.UTC)
	add := func(k *ent.APIKey, projectID int) {
		row := c.Request.Create().SetCreatedAt(at).SetStatus(request.StatusCompleted).SetModelID("model").
			SetProjectID(projectID).SetAPIKeyID(k.ID).SetStream(false).SetRequestBody([]byte("{}")).SaveX(ctx)
		c.UsageLog.Create().SetRequestID(row.ID).SetCreatedAt(at).SetProjectID(projectID).SetAPIKeyID(k.ID).
			SetModelID("model").SetTotalTokens(10).SetTotalCost(0).SaveX(ctx)
	}
	add(one, first.ID)
	add(two, second.ID)
	add(one, second.ID) // Stale key reference must not attribute a different project's activity.
	add(gone, first.ID)
	add(former, first.ID)
	c.APIKey.UpdateOneID(gone.ID).SetDeletedAt(1).ExecX(ctx)
	c.User.UpdateOneID(retired.ID).SetDeletedAt(1).ExecX(ctx)

	// No resolver should fetch all keys for the selected users or issue an
	// additional key-name lookup. A separate read would also risk skew.
	c.APIKey.Intercept(ent.InterceptFunc(func(ent.Querier) ent.Querier {
		return ent.QuerierFunc(func(context.Context, ent.Query) (ent.Value, error) {
			return nil, errors.New("unexpected API key directory lookup")
		})
	}))
	filter := &AnalyticsFilter{StartTime: &at, EndTime: &at}
	all, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 5, all.TotalRequests)
	require.Equal(t, 5, all.RequestVolume.Total)
	users, err := r.AnalyticsDimensionStats(ctx, filter, "user")
	require.NoError(t, err)
	require.Len(t, users, 1)
	require.Equal(t, "Active", users[0].Name)
	require.Equal(t, 2, users[0].RequestCount)

	filter.UserIDs = []*objects.GUID{{Type: "User", ID: owner.ID}, {Type: "User", ID: retired.ID}}
	filter.APIKeyIDs = []*objects.GUID{{Type: "APIKey", ID: one.ID}, {Type: "APIKey", ID: two.ID}, {Type: "APIKey", ID: gone.ID}, {Type: "APIKey", ID: former.ID}}
	filter.ProjectIDs = []*objects.GUID{{Type: "Project", ID: second.ID}}
	selected, err := r.AnalyticsOverview(ctx, filter)
	require.NoError(t, err)
	require.Equal(t, 1, selected.TotalRequests)
	require.Equal(t, 1, selected.PricedRecords)
	require.Equal(t, &AnalyticsRequestVolume{Total: 1, Completed: 1}, selected.RequestVolume)
	days, err := r.AnalyticsDailyStats(ctx, filter)
	require.NoError(t, err)
	require.Len(t, days, 1)
	require.Equal(t, selected.TotalRequests, days[0].RequestCount)
	for dimension, name := range map[string]string{"model": "model", "user": "Active", "apiKey": "two"} {
		rows, err := r.AnalyticsDimensionStats(ctx, filter, dimension)
		require.NoError(t, err)
		require.Len(t, rows, 1, dimension)
		require.Equal(t, name, rows[0].Name)
		require.Equal(t, selected.TotalRequests, rows[0].RequestCount)
		require.Equal(t, selected.TotalTokens, rows[0].TotalTokens)
		require.Equal(t, selected.PricedRecords, rows[0].PricedRecords)
	}
}

func TestAnalyticsPersonalKeyNamesRespectOwnership(t *testing.T) {
	r, setup := newDashboardUsageTestResolver(t)
	key := r.client.APIKey.Create().SetName("private label").SetKey("personal-fixture").
		SetType(apikey.TypePersonal).SetUserID(7).SetProjectID(1).SaveX(setup)
	createDashboardUsageLog(t, setup, r.client, 1, "model", 3, 4, nil, &key.ID)
	as := func(id, ownsProject int) context.Context {
		viewer := &ent.User{ID: id, Scopes: []string{"read_dashboard"}}
		viewer.Edges.ProjectUsers = []*ent.UserProject{{ProjectID: ownsProject, IsOwner: true}}
		ctx := authz.NewUserContext(ent.NewContext(t.Context(), r.client), viewer.ID)
		return contexts.WithUser(ctx, viewer)
	}
	redacted := "API Key #" + strconv.Itoa(key.ID)
	plugin, err := authz.DelegatePlugin(as(7, 1), 20, []string{"read_dashboard"})
	require.NoError(t, err)
	for _, tt := range []struct {
		ctx  context.Context
		want string
	}{
		{as(7, 2), key.Name},
		{as(8, 1), key.Name},
		{as(8, 2), redacted},
		{plugin, redacted},
	} {
		rows, err := r.AnalyticsDimensionStats(tt.ctx, nil, "apiKey")
		require.NoError(t, err)
		require.Len(t, rows, 1)
		require.Equal(t, tt.want, rows[0].Name)
		require.Equal(t, 7, rows[0].TotalTokens)
	}
	r.client.APIKey.UpdateOneID(key.ID).SetDeletedAt(1).ExecX(setup)
	rows, err := r.AnalyticsDimensionStats(as(7, 1), nil, "apiKey")
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, redacted, rows[0].Name)
}
