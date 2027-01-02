package biz

import (
	"io"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestChannelPricePreviewPinsSavedSlotWithoutPublishingCredentials(t *testing.T) {
	svc, db := setupTestChannelService(t)
	defer db.Close()
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), db))
	ch := db.Channel.Create().SetType(channel.TypeOpenai).SetName("quote-with-slot").
		SetBaseURL("https://quote.invalid/team/v1").SetSupportedModels([]string{"sample"}).
		SetDefaultTestModel("sample").
		SetCredentials(objects.ChannelCredentials{APIKeys: []string{"disabled", "wrong-first", "chosen"}}).
		SetDisabledAPIKeys([]objects.DisabledAPIKey{{Key: "disabled", DisabledAt: time.Now()}}).
		SetSettings(&objects.ChannelSettings{HeaderOverrideOperations: []objects.OverrideOperation{
			{Op: objects.OverrideOpSet, Path: "X-Team", Value: "private-team"},
		}}).SaveX(ctx)
	ch = db.Channel.GetX(ctx, ch.ID)
	owner := &ent.User{ID: 19, IsOwner: true}
	operator := authz.NewUserContext(contexts.WithUser(t.Context(), owner), owner.ID)
	var authenticated, public int
	svc.httpClient = httpclient.NewHttpClientWithClient(&http.Client{Transport: billingTransport(func(r *http.Request) *http.Response {
		require.Equal(t, "quote.invalid", r.URL.Host)
		require.Equal(t, http.MethodGet, r.Method)
		require.Empty(t, r.Header.Get("Cookie"))
		status, body := http.StatusUnauthorized, ""
		switch r.URL.Path {
		case "/team/api/pricing", "/team/api/v1/model-plaza":
			public++
			require.Empty(t, r.Header.Get("Authorization"))
			require.Empty(t, r.Header.Get("X-Team"))
		case "/team/v1/models":
			authenticated++
			require.Equal(t, "private-team", r.Header.Get("X-Team"))
			if r.Header.Get("Authorization") == "Bearer chosen" {
				status = http.StatusOK
				body = `{"data":[{"id":"sample","pricing":{"prompt":"0.000003","completion":"0.000011"}}]}`
			}
		default:
			t.Fatalf("unexpected quote URL %s", r.URL.Path)
		}
		return &http.Response{StatusCode: status, Header: http.Header{}, Body: io.NopCloser(strings.NewReader(body))}
	})})
	for _, key := range []int{-1, 0, 3} {
		_, err := svc.QuoteChannelGroupPricesForKey(operator, ch.ID, ch.UpdatedAt, nil, "", lo.ToPtr(key))
		require.ErrorIs(t, err, ErrChannelUpdatedConcurrently)
	}
	require.Zero(t, authenticated)
	require.Zero(t, public)

	quote, err := svc.QuoteChannelGroupPricesForKey(operator, ch.ID, ch.UpdatedAt, nil, "", lo.ToPtr(1))
	require.NoError(t, err)
	require.Empty(t, quote.Models)
	require.Equal(t, "auth_required", quote.Reason)
	require.Equal(t, 1, authenticated)

	quote, err = svc.QuoteChannelGroupPricesForKey(operator, ch.ID, ch.UpdatedAt, nil, "", lo.ToPtr(2))
	require.NoError(t, err)
	require.Empty(t, quote.Reason)
	require.Equal(t, "models", quote.Source)
	require.Len(t, quote.Models, 1)
	require.Equal(t, "3", findModelPriceItem(t, quote.Models[0].Pricing, objects.PriceItemCodeUsage).Pricing.UsagePerUnit.String())
	require.Equal(t, "11", findModelPriceItem(t, quote.Models[0].Pricing, objects.PriceItemCodeCompletion).Pricing.UsagePerUnit.String())
	require.Equal(t, 2, authenticated)
	require.Equal(t, 4, public)
	require.Zero(t, db.ChannelModelPrice.Query().CountX(ctx))
	require.Zero(t, db.ChannelModelPriceVersion.Query().CountX(ctx))
}
