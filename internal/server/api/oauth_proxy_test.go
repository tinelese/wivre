package api

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/llm/httpclient"
)

func TestOAuthDraftRoutes(t *testing.T) {
	// Both "provider" and "proxy" answer locally. The proxy never forwards.
	var providerCalls, proxyCalls atomic.Int32
	provider := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		providerCalls.Add(1)
		if r.Header.Get("Proxy-Authorization") != "" {
			t.Error("a direct request included proxy credentials")
		}
		_, _ = io.WriteString(w, "direct")
	}))
	defer provider.Close()
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		proxyCalls.Add(1)
		if r.URL.String() != provider.URL+"/token" {
			t.Error("wrong exchange route")
		}
		_, _ = io.WriteString(w, "proxy")
	}))
	defer proxy.Close()

	base := httpclient.NewHttpClientWithProxy(&httpclient.ProxyConfig{Type: httpclient.ProxyTypeURL, URL: proxy.URL})
	defer base.CloseIdleConnections()
	for _, tc := range []struct {
		draft *httpclient.ProxyConfig
		want  string
	}{
		{nil, "proxy"},
		{&httpclient.ProxyConfig{Type: "DISABLED", URL: proxy.URL, Username: "unused", Password: "unused"}, "direct"},
		{&httpclient.ProxyConfig{Type: "environment"}, "direct"},
		{&httpclient.ProxyConfig{Type: "url", URL: proxy.URL, DisableConnectionReuse: true}, "proxy"},
		{nil, "proxy"},
	} {
		client, err := oauthRequestClient(base, tc.draft)
		require.NoError(t, err)
		if tc.draft != nil {
			require.NotSame(t, base, client)
			defer client.CloseIdleConnections()
		}
		req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, provider.URL+"/token", strings.NewReader("fixture"))
		require.NoError(t, err)
		resp, err := client.GetNativeClient().Do(req)
		require.NoError(t, err)
		got, err := io.ReadAll(resp.Body)
		_ = resp.Body.Close()
		require.NoError(t, err)
		require.Equal(t, tc.want, string(got))
	}
	require.Equal(t, int32(2), providerCalls.Load())
	require.Equal(t, int32(3), proxyCalls.Load())

	for _, draft := range []httpclient.ProxyConfig{
		{Type: "url"}, {Type: "url", URL: "invalid"}, {Type: "other"},
		{Type: "url", URL: "file://private-location"}, {Type: "url", URL: "http://private-location:%"},
	} {
		client, err := oauthRequestClient(base, &draft)
		require.Error(t, err)
		require.NotContains(t, err.Error(), "private-location")
		require.Nil(t, client)
	}
	direct, err := oauthRequestClient(base, &httpclient.ProxyConfig{Type: httpclient.ProxyTypeDisabled})
	require.NoError(t, err)
	defer direct.CloseIdleConnections()
	u, err := direct.ProxyFunc()(&http.Request{URL: &url.URL{Scheme: "https", Host: "provider.invalid"}})
	require.NoError(t, err)
	require.Nil(t, u)
}
