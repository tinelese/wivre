package biz

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
)

func TestPluginQuotaSourcesUseMatchingActiveAccounts(t *testing.T) {
	provider := objects.PluginProviderSpec{Protocol: "openai", BaseURL: "https://example.org/v1",
		Quota: &objects.PluginQuotaSpec{Path: "/account", Unit: "USD", Remaining: "balance"}}
	def := PluginQuotaDefinition{Installation: 17, PluginID: "test.provider", Version: "1.0.0", Provider: provider}
	ch := &ent.Channel{ID: 10, Type: channel.TypeOpenaiResponses, Status: channel.StatusEnabled, BaseURL: provider.BaseURL + "/",
		Credentials: objects.ChannelCredentials{APIKeys: []string{"first-demo-key", "second-demo-key", "", "second-demo-key"}},
		DisabledAPIKeys: []objects.DisabledAPIKey{{Key: "first-demo-key"}}}
	targets := pluginQuotaTargets(def, ch)
	require.Len(t, targets, 1)
	require.Equal(t, "https://example.org/account", targets[0].Endpoint)
	require.Equal(t, 2, targets[0].Account)
	require.Equal(t, "second-demo-key", targets[0].key)
	exposed, err := json.Marshal(targets[0])
	require.NoError(t, err)
	require.NotContains(t, string(exposed), "demo-key")
	for _, change := range []func(*ent.Channel){
		func(c *ent.Channel) { c.Type = channel.TypeAnthropic },
		func(c *ent.Channel) { c.Type = channel.TypeCodex },
		func(c *ent.Channel) { c.BaseURL += "v2" },
		func(c *ent.Channel) { c.BaseURL = "https://example.org.evil.test/v1" },
		func(c *ent.Channel) { c.Status = channel.StatusDisabled },
		func(c *ent.Channel) { c.Status = channel.StatusArchived },
		func(c *ent.Channel) { c.Credentials = objects.ChannelCredentials{APIKeys: []string{`{"secret":"bad"}`}} },
	} {
		copy := *ch
		change(&copy)
		require.Empty(t, pluginQuotaTargets(def, &copy))
	}
	ch.UpdatedAt = time.Now().UTC()
	require.NotEqual(t, targets[0].ID, pluginQuotaTargets(def, ch)[0].ID)
	def.Provider.Quota.Auth = "oauth"
	require.Empty(t, pluginQuotaTargets(def, ch))
	ch.Credentials = objects.ChannelCredentials{OAuth: &objects.OAuthCredentials{
		AccessToken: "access-demo", RefreshToken: "refresh-demo", ExpiresAt: time.Now().Add(time.Hour),
	}}
	targets = pluginQuotaTargets(def, ch)
	require.Len(t, targets, 1)
	require.Equal(t, "access-demo", targets[0].key)
	ch.DisabledAPIKeys = []objects.DisabledAPIKey{{Key: objects.OAuthCredentialRef}}
	require.Empty(t, pluginQuotaTargets(def, ch))
	ch.DisabledAPIKeys = nil
	ch.Credentials.OAuth.ExpiresAt = time.Now().Add(-time.Hour)
	require.Empty(t, pluginQuotaTargets(def, ch))
	def.Provider.Quota.Auth = "bearer"
	require.Empty(t, pluginQuotaTargets(def, ch))
}

func TestReadPluginQuotaOnlyAcceptsProviderData(t *testing.T) {
	q := objects.PluginQuotaSpec{Used: "data.0.used", Limit: "data.0.limit", ResetAt: "reset", Unit: "tokens"}
	for _, reset := range []string{`"2030-01-01T00:00:00Z"`, "1893456000"} {
		result, err := parsePluginQuota(q, []byte(`{"data":[{"used":"84.75","limit":100}],"reset":`+reset+`}`))
		require.NoError(t, err)
		require.Equal(t, 15.25, result.Remaining)
		require.Equal(t, 84.75, lo.FromPtr(result.Used))
		require.Equal(t, int64(1893456000), result.ResetAt.Unix())
	}
	for _, invalid := range []string{`{}`, `{"data":[{"used":2,"limit":4}],"reset":"tomorrow"}`, `{"data":[{"used":"NaN","limit":4}],"reset":null}`,
		`{"data":[{"used":null,"limit":4}]}`, `{"data":[{"used":"1e999","limit":4}]}`, `{"data":[{"used":2,"limit":false}]}`} {
		_, err := parsePluginQuota(q, []byte(invalid))
		require.ErrorIs(t, err, errQuotaResponse)
	}
	q = objects.PluginQuotaSpec{Auth: "x-api-key", Remaining: "available", Unit: "credits"}
	for _, scenario := range []string{"zero", "invalid", "oversize", "denied"} {
		t.Run(scenario, func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Method != http.MethodGet || r.Header.Get("Authorization") != "" || r.Header.Get("X-Api-Key") != "synthetic" {
					t.Error("unexpected authentication or method")
				}
				switch scenario {
				case "zero":
					_, _ = w.Write([]byte(`{"available":0,"private":"unexposed"}`))
				case "invalid":
					_, _ = w.Write([]byte(`{"available":"unexposed"}`))
				case "oversize":
					_, _ = w.Write([]byte(`{"available":42}` + strings.Repeat(" ", quotaBodyLimit)))
				case "denied":
					http.Error(w, "unexposed", http.StatusUnauthorized)
				}
			}))
			defer server.Close()
			target := pluginQuotaTarget{UpstreamQuotaSource: UpstreamQuotaSource{Endpoint: server.URL}, key: "synthetic", spec: q}
			result, err := readPluginQuota(t.Context(), server.Client(), target)
			if scenario == "zero" {
				require.NoError(t, err)
				require.Zero(t, result.Remaining)
				require.Nil(t, result.Limit)
				require.Nil(t, result.ResetAt)
				return
			}
			require.Error(t, err)
			require.Nil(t, result)
			require.NotContains(t, err.Error(), "unexposed")
			require.NotContains(t, err.Error(), "synthetic")
		})
	}
}
