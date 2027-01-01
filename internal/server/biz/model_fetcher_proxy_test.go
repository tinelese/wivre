package biz

import (
	"encoding/base64"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync/atomic"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/antigravity"
)

func TestSavedCatalogKeepsExactTenantPathForWebSocketRelays(t *testing.T) {
	ctx := authz.WithTestBypass(t.Context())
	db := enttest.NewEntClient(t, "sqlite3", "file:catalog_socket_path?mode=memory&_fk=0")
	defer db.Close()
	ch := db.Channel.Create().SetName("websocket-test").SetType(channel.TypeCodex).
		SetBaseURL("wss://relay.invalid/team/v1/").SetCredentials(objects.ChannelCredentials{APIKey: "fixture"}).
		SetDefaultTestModel("test").SetSupportedModels([]string{"test"}).SaveX(ctx)
	check := func(url string) bool {
		return fetchModelsInputMatchesChannel(FetchModelsInput{ChannelType: ch.Type.String(), BaseURL: url}, ch)
	}
	require.True(t, check("https://relay.invalid/team/v1"))
	require.True(t, check(ch.BaseURL))
	require.False(t, check("https://relay.invalid/other/v1"))
	require.False(t, check("http://relay.invalid/team/v1"))
}

func TestFetchModelsUsesRetainedKeyFromSameRevision(t *testing.T) {
	ctx := authz.WithTestBypass(t.Context())
	db := enttest.NewEntClient(t, "sqlite3", "file:catalog_retained_key?mode=memory&_fk=0")
	defer db.Close()
	var calls atomic.Int32
	host := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls.Add(1)
		assert.Equal(t, "Bearer retained-key", r.Header.Get("Authorization"))
		assert.Equal(t, "/tenant/v1/models", r.URL.Path)
		_, _ = fmt.Fprint(w, `{"data":[{"id":"retained-model"}]}`)
	}))
	defer host.Close()
	ch := db.Channel.Create().SetName("retained-key-test").SetType(channel.TypeOpenai).
		SetBaseURL(host.URL + "/tenant/v1").SetCredentials(objects.ChannelCredentials{
		APIKey: "previous-key", APIKeys: []string{"unavailable-key", "retained-key"},
	}).SetDisabledAPIKeys([]objects.DisabledAPIKey{{Key: "unavailable-key", DisabledAt: time.Now()}}).
		SetDefaultTestModel("old").SetSupportedModels([]string{"old"}).SaveX(ctx)
	ch = db.Channel.GetX(ctx, ch.ID)
	fetcher := NewModelFetcher(httpclient.NewHttpClient(), &ChannelService{AbstractService: &AbstractService{db: db}})
	input := FetchModelsInput{
		ChannelID: &ch.ID, ChannelType: ch.Type.String(), BaseURL: ch.BaseURL + "/",
		SavedKeyIndex: lo.ToPtr(2), ExpectedUpdatedAt: &ch.UpdatedAt,
	}
	result, err := fetcher.FetchModels(ctx, input)
	require.NoError(t, err)
	require.Nil(t, result.Error)
	require.Len(t, result.Models, 1)
	require.Equal(t, "retained-model", result.Models[0].ID)
	require.Equal(t, int32(1), calls.Load())

	for _, change := range []func(*FetchModelsInput){
		func(in *FetchModelsInput) { in.ExpectedUpdatedAt = nil },
		func(in *FetchModelsInput) { in.ExpectedUpdatedAt = lo.ToPtr(ch.UpdatedAt.Add(-time.Second)) },
		func(in *FetchModelsInput) { in.ChannelID = nil },
		func(in *FetchModelsInput) { in.SavedKeyIndex = lo.ToPtr(-1) },
		func(in *FetchModelsInput) { in.SavedKeyIndex = lo.ToPtr(1) },
		func(in *FetchModelsInput) { in.SavedKeyIndex = lo.ToPtr(3) },
		func(in *FetchModelsInput) { in.APIKey = lo.ToPtr("mixed-source") },
		func(in *FetchModelsInput) { in.BaseURL = host.URL + "/another/v1" },
		func(in *FetchModelsInput) {
			in.Proxy = &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: host.URL}
		},
	} {
		bad := input
		change(&bad)
		result, err := fetcher.FetchModels(ctx, bad)
		require.NoError(t, err)
		require.NotNil(t, result.Error)
		require.Empty(t, result.Models)
		require.Equal(t, int32(1), calls.Load(), "invalid saved slot caused a request")
	}
}

func TestFetchModelsDraftProxyOverridesSavedRoute(t *testing.T) {
	ctx := authz.WithTestBypass(t.Context())
	db := enttest.NewEntClient(t, "sqlite3", "file:catalog_proxy_routes?mode=memory&_fk=0")
	defer db.Close()

	var directCalls, savedCalls, draftCalls atomic.Int32
	endpoint := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		directCalls.Add(1)
		assert.Equal(t, "Bearer saved-key", r.Header.Get("Authorization"))
		assert.Empty(t, r.Header.Get("Proxy-Authorization"))
		_, _ = fmt.Fprint(w, `{"data":[{"id":"direct"}]}`)
	}))
	defer endpoint.Close()
	savedProxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		savedCalls.Add(1)
		assert.Equal(t, endpoint.URL+"/v1/models", r.URL.String())
		assert.Equal(t, "Bearer saved-key", r.Header.Get("Authorization"))
		assert.Equal(t, "saved-value", r.Header.Get("X-Private"))
		assert.NotEmpty(t, r.Header.Get("Proxy-Authorization"))
		_, _ = fmt.Fprint(w, `{"data":[{"id":"saved"}]}`)
	}))
	defer savedProxy.Close()
	draftProxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		draftCalls.Add(1)
		assert.Equal(t, endpoint.URL+"/v1/models", r.URL.String())
		assert.Equal(t, "Bearer draft-key", r.Header.Get("Authorization"))
		assert.Empty(t, r.Header.Get("X-Private"))
		assert.Empty(t, r.Header.Get("Proxy-Authorization"))
		assert.True(t, r.Close, "honor disableConnectionReuse")
		_, _ = fmt.Fprint(w, `{"data":[{"id":"draft"}]}`)
	}))
	defer draftProxy.Close()
	saved := &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: savedProxy.URL, Username: "stored-user", Password: "stored-password"}
	ch := db.Channel.Create().SetName("catalog-route").SetType(channel.TypeOpenai).
		SetBaseURL(endpoint.URL).SetCredentials(objects.ChannelCredentials{APIKey: "saved-key"}).
		SetSettings(&objects.ChannelSettings{Proxy: saved, HeaderOverrideOperations: []objects.OverrideOperation{
			{Op: objects.OverrideOpSet, Path: "X-Private", Value: "saved-value"},
			{Op: objects.OverrideOpSet, Path: "Proxy-Authorization", Value: "never-forward"},
		}}).SetDefaultTestModel("old").SetSupportedModels([]string{"old"}).SaveX(ctx)

	fetcher := NewModelFetcher(httpclient.NewHttpClient(), &ChannelService{AbstractService: &AbstractService{db: db}})
	input := FetchModelsInput{ChannelID: &ch.ID, ChannelType: ch.Type.String(), BaseURL: ch.BaseURL}
	draft := &httpclient.ProxyConfig{Type: "URL", URL: draftProxy.URL, DisableConnectionReuse: true}
	for _, tc := range []struct {
		name  string
		proxy *httpclient.ProxyConfig
		key   *string
		model string
	}{
		{"omitted", nil, nil, "saved"},
		{"explicit direct", &httpclient.ProxyConfig{Type: httpclient.ProxyTypeDisabled}, nil, "direct"},
		{"environment bypasses loopback", &httpclient.ProxyConfig{Type: "ENVIRONMENT"}, nil, "direct"},
		{"new cleartext proxy needs fresh key", draft, nil, ""},
		{"draft replaces whole proxy", draft, lo.ToPtr("draft-key"), "draft"},
		{"unknown type", &httpclient.ProxyConfig{Type: "other"}, nil, ""},
		{"missing URL", &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL}, nil, ""},
		{"malformed URL", &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: "http://private:secret@%invalid"}, nil, ""},
		{"invalid scheme", &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: "ftp://private:secret@proxy.invalid"}, nil, ""},
		{"saved route unchanged", nil, nil, "saved"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			in := input
			in.Proxy, in.APIKey = tc.proxy, tc.key
			result, err := fetcher.FetchModels(ctx, in)
			require.NoError(t, err)
			if tc.model == "" {
				require.NotNil(t, result.Error)
				require.NotContains(t, *result.Error, "secret")
				require.Empty(t, result.Models)
				return
			}
			require.Nil(t, result.Error)
			require.Equal(t, []ModelIdentify{{ID: tc.model}}, result.Models)
		})
	}
	require.EqualValues(t, 2, directCalls.Load())
	require.EqualValues(t, 2, savedCalls.Load())
	require.EqualValues(t, 1, draftCalls.Load())
	require.Equal(t, saved, db.Channel.GetX(ctx, ch.ID).Settings.Proxy)
	require.Equal(t, httpclient.ProxyType("URL"), draft.Type, "must not mutate the draft")
}

func TestFetchModelsDraftProxyChangedDestinationDropsSavedHeaders(t *testing.T) {
	ctx := authz.WithTestBypass(t.Context())
	db := enttest.NewEntClient(t, "sqlite3", "file:catalog_proxy_headers?mode=memory&_fk=0")
	defer db.Close()
	ch := db.Channel.Create().SetName("catalog-headers").SetType(channel.TypeOpenai).
		SetBaseURL("https://original.invalid").SetCredentials(objects.ChannelCredentials{APIKey: "saved-key"}).
		SetSettings(&objects.ChannelSettings{OverrideHeaders: []objects.HeaderEntry{
			{Key: "X-Private", Value: "saved-value"}, {Key: "Authorization", Value: "Bearer stored-override"},
		}}).SetDefaultTestModel("old").SetSupportedModels([]string{"old"}).SaveX(ctx)
	var requests atomic.Int32
	host := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		assert.Empty(t, r.Header.Get("X-Private"))
		assert.Equal(t, "Bearer draft-key", r.Header.Get("Authorization"))
		_, _ = fmt.Fprint(w, `{"data":[{"id":"replacement"}]}`)
	}))
	defer host.Close()
	fetcher := NewModelFetcher(httpclient.NewHttpClient(), &ChannelService{AbstractService: &AbstractService{db: db}})
	input := FetchModelsInput{ChannelID: &ch.ID, ChannelType: ch.Type.String(), BaseURL: host.URL,
		Proxy: &httpclient.ProxyConfig{Type: httpclient.ProxyTypeDisabled}}
	result, err := fetcher.FetchModels(ctx, input)
	require.NoError(t, err)
	require.NotNil(t, result.Error)
	require.Zero(t, requests.Load())
	input.APIKey = lo.ToPtr("draft-key")
	result, err = fetcher.FetchModels(ctx, input)
	require.NoError(t, err)
	require.Nil(t, result.Error)
	require.Equal(t, []ModelIdentify{{ID: "replacement"}}, result.Models)
	require.EqualValues(t, 1, requests.Load())
}

func TestFetchModelsDraftProxyOfficialCatalogs(t *testing.T) {
	const oauthKey = `{"access_token":"synthetic-access","refresh_token":"synthetic-refresh","expires_at":"2099-01-01T00:00:00Z"}`
	catalogHost, err := url.Parse(antigravity.GetInitialEndpoint(antigravity.QuotaAntigravity))
	require.NoError(t, err)
	refreshHost, err := url.Parse(antigravity.TokenURL)
	require.NoError(t, err)
	for _, tc := range []struct {
		name                       string
		typ                        channel.Type
		endpoint, key, connectHost string
		fallback                   bool
	}{
		{"OpenAI", channel.TypeOpenai, "https://api.openai.com/v1", "synthetic-key", "api.openai.com", false},
		{"Codex", channel.TypeCodex, "https://chatgpt.com/backend-api/codex#", oauthKey, "chatgpt.com", true},
		{"Codex relay", channel.TypeCodex, "https://relay.invalid/v1", "synthetic-key", "relay.invalid", false},
		{"Claude Code", channel.TypeClaudecode, claudeCodeAPI, oauthKey, "api.anthropic.com", true},
		{"Antigravity catalog", channel.TypeAntigravity, antigravity.EndpointDaily, oauthKey, catalogHost.Hostname(), false},
		{"Antigravity refresh", channel.TypeAntigravity, antigravity.EndpointDaily, "synthetic-refresh|project", refreshHost.Hostname(), false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var proxyCalls, registryCalls, directCalls atomic.Int32
			registry := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				registryCalls.Add(1)
				w.WriteHeader(http.StatusBadGateway)
			}))
			defer registry.Close()
			svc := &ChannelService{AbstractService: &AbstractService{}}
			svc.codexVersions.registryURL = registry.URL
			proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				proxyCalls.Add(1)
				assert.Equal(t, http.MethodConnect, r.Method)
				assert.Equal(t, tc.connectHost+":443", r.Host)
				assert.Equal(t, "Basic "+base64.StdEncoding.EncodeToString([]byte("proxy-user:proxy-password")), r.Header.Get("Proxy-Authorization"))
				assert.Empty(t, r.Header.Get("Authorization"))
				assert.Empty(t, r.Header.Get("X-Api-Key"))
				assert.Empty(t, r.Header.Get("X-Goog-Api-Key"))
				http.Error(w, "synthetic-access proxy-password", http.StatusBadGateway)
			}))
			defer proxy.Close()
			client := httpclient.NewHttpClientWithClient(&http.Client{Transport: roundTripperFunc(func(*http.Request) (*http.Response, error) {
				directCalls.Add(1)
				return nil, fmt.Errorf("unexpected request outside draft proxy")
			})})
			result, err := NewModelFetcher(client, svc).FetchModels(t.Context(), FetchModelsInput{
				ChannelType: tc.typ.String(), BaseURL: tc.endpoint, APIKey: &tc.key,
				Proxy: &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: proxy.URL, Username: "proxy-user", Password: "proxy-password"},
			})
			require.NoError(t, err)
			require.EqualValues(t, 1, proxyCalls.Load())
			require.Zero(t, directCalls.Load())
			require.Zero(t, registryCalls.Load())
			require.Equal(t, tc.fallback, result.Fallback)
			if tc.fallback {
				require.Nil(t, result.Error)
				require.NotEmpty(t, result.Models)
			} else {
				require.NotNil(t, result.Error)
				require.NotContains(t, *result.Error, "synthetic-")
				require.NotContains(t, *result.Error, "proxy-password")
				require.NotContains(t, *result.Error, proxy.URL)
			}
		})
	}
}

func TestFetchModelsDraftProxyPublicCatalogIsolation(t *testing.T) {
	for _, typ := range []channel.Type{channel.TypeGithubCopilot, channel.TypeGeminiVertex, channel.TypeCline} {
		t.Run(typ.String(), func(t *testing.T) {
			var directCalls, proxyCalls atomic.Int32
			response := func(w http.ResponseWriter, r *http.Request, model string) {
				assert.Empty(t, r.Header.Get("Authorization"))
				assert.Empty(t, r.Header.Get("X-Api-Key"))
				assert.Empty(t, r.Header.Get("X-Goog-Api-Key"))
				if typ == channel.TypeCline {
					_, _ = fmt.Fprintf(w, `{"clinePass":[{"id":%q}]}`, model)
				} else {
					_, _ = fmt.Fprintf(w, `{"id":"public","models":[{"id":%q}]}`, model)
				}
			}
			endpoint := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				directCalls.Add(1)
				response(w, r, "direct")
			}))
			defer endpoint.Close()
			proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				proxyCalls.Add(1)
				assert.Equal(t, endpoint.URL+"/catalog", r.URL.String())
				response(w, r, "draft")
			}))
			defer proxy.Close()
			fetcher := NewModelFetcher(httpclient.NewHttpClientWithClient(endpoint.Client()), nil)
			fetcher.copilotFetcher.providerURL = endpoint.URL + "/catalog"
			fetcher.geminiVertexFetcher.providerURL = endpoint.URL + "/catalog"
			fetcher.clineRecommendedModelsURL = endpoint.URL + "/catalog"
			for _, want := range []string{"direct", "draft", "direct"} {
				in := FetchModelsInput{ChannelType: typ.String(), APIKey: lo.ToPtr("unused-key")}
				if want == "draft" {
					in.Proxy = &httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: proxy.URL}
				}
				result, err := fetcher.FetchModels(t.Context(), in)
				require.NoError(t, err)
				require.Nil(t, result.Error)
				require.False(t, result.Fallback)
				require.Equal(t, []ModelIdentify{{ID: want}}, result.Models)
			}
			require.EqualValues(t, 1, proxyCalls.Load())
			if typ == channel.TypeCline {
				require.EqualValues(t, 2, directCalls.Load())
			} else {
				require.EqualValues(t, 1, directCalls.Load(), "the default route keeps its own cache")
			}
		})
	}
}
