package provider_quota

import (
	"context"
	"net/http"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestClaudeCodeQuotaUsageReadOnly(t *testing.T) {
	client := newCodexQuotaTestHTTPClient(roundTripFunc(func(req *http.Request) (*http.Response, error) {
		require.Equal(t, http.MethodGet, req.Method)
		require.Equal(t, "https://relay.example/api/oauth/usage", req.URL.String())
		require.Equal(t, "Bearer synthetic", req.Header.Get("Authorization"))
		require.Nil(t, req.Body)
		return codexQuotaTestResponse(`{"five_hour":{"utilization":95,"resets_at":"2030-01-01T00:00:00Z"},"seven_day":{"utilization":10},"seven_day_opus":{"utilization":100},"extra_usage":{"is_enabled":true},"metadata":"ignored"}`), nil
	}))
	data, err := NewClaudeCodeQuotaChecker(client).CheckUsage(context.Background(), &ent.Channel{
		BaseURL:     "https://relay.example/v1",
		Credentials: objects.ChannelCredentials{OAuth: &objects.OAuthCredentials{AccessToken: "synthetic"}},
	})
	require.NoError(t, err)
	require.Len(t, data.Limits, 2)
	require.Equal(t, .95, data.Limits[0].UsageRatio)
	require.Equal(t, QuotaWindow5h, data.Limits[0].Window)
	require.Equal(t, .1, data.Limits[1].UsageRatio)
	require.Equal(t, QuotaWindow7d, data.Limits[1].Window)
}

func TestClaudeCodeQuotaUsageMissingIsNotZero(t *testing.T) {
	data, err := parseClaudeCodeUsage([]byte(`{"five_hour":{"resets_at":null},"seven_day":null}`))
	require.NoError(t, err)
	require.Empty(t, data.Limits)
	data, err = parseClaudeCodeUsage([]byte(`{"five_hour":{"utilization":0,"resets_at":null}}`))
	require.NoError(t, err)
	require.Len(t, data.Limits, 1, "an unused window may not have a reset time yet")
	require.Zero(t, data.Limits[0].UsageRatio)
}

func TestUsageAdmissionPreservesOldResetsAndExplicitDenial(t *testing.T) {
	codex, err := parseCodexUsage([]byte(`{"rate_limit":{"allowed":false,"primary_window":{"used_percent":12,"limit_window_seconds":18000,"reset_at":10000}}}`), true)
	require.NoError(t, err)
	require.Equal(t, "exhausted", codex.Status)
	require.Nil(t, codex.RawData)
	claude, err := parseClaudeCodeUsage([]byte(`{"five_hour":{"utilization":12,"resets_at":"1970-01-01T02:46:40Z"}}`))
	require.NoError(t, err)
	for _, data := range []QuotaData{codex, claude} {
		require.Len(t, data.Limits, 1)
		require.NotNil(t, data.Limits[0].NextResetAt)
		require.True(t, data.Limits[0].NextResetAt.Equal(time.Unix(10000, 0)))
		require.Equal(t, .12, data.Limits[0].UsageRatio)
	}
}

func TestClaudeUsageReadFailureRetainsOnlyRetryMetadata(t *testing.T) {
	client := newCodexQuotaTestHTTPClient(roundTripFunc(func(req *http.Request) (*http.Response, error) {
		resp := codexQuotaTestResponse(`{"error":"sensitive-body"}`)
		resp.StatusCode = http.StatusTooManyRequests
		resp.Header = http.Header{"Retry-After": {"2"}, "X-Private": {"sensitive-header"}}
		return resp, nil
	}))
	_, err := NewClaudeCodeQuotaChecker(client).CheckUsage(t.Context(), &ent.Channel{
		Credentials: objects.ChannelCredentials{OAuth: &objects.OAuthCredentials{AccessToken: "synthetic"}},
	})
	var upstream *httpclient.Error
	require.ErrorAs(t, err, &upstream)
	require.Equal(t, http.StatusTooManyRequests, upstream.StatusCode)
	require.Equal(t, http.Header{"Retry-After": {"2"}}, upstream.Headers)
	require.Empty(t, upstream.URL)
	require.Empty(t, upstream.Body)
}
