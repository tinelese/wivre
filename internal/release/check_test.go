package release

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestSelectLatestGitHubRelease(t *testing.T) {
	now := time.Date(2026, time.July, 30, 12, 0, 0, 0, time.UTC)
	releases := []GitHubRelease{
		{TagName: "v1.0.0-beta6", PublishedAt: now.Add(-time.Hour)},
		{TagName: "v1.0.0-rc1", PublishedAt: now.Add(-2 * time.Hour)},
		{TagName: "v0.9.43", PublishedAt: now.Add(-3 * time.Hour)},
	}

	t.Run("stable check skips beta releases", func(t *testing.T) {
		got := selectLatestGitHubRelease(releases, false, now)
		require.Equal(t, "v0.9.43", got)
	})

	t.Run("beta check includes beta releases", func(t *testing.T) {
		got := selectLatestGitHubRelease(releases, true, now)
		require.Equal(t, "v1.0.0-beta6", got)
	})

	t.Run("selects higher stable release after lower beta release", func(t *testing.T) {
		got := selectLatestGitHubRelease([]GitHubRelease{
			{TagName: "v1.9.0-beta1", PublishedAt: now.Add(-time.Hour)},
			{TagName: "v2.0.0", PublishedAt: now.Add(-2 * time.Hour)},
		}, true, now)
		require.Equal(t, "v2.0.0", got)
	})

	t.Run("selects highest eligible stable release", func(t *testing.T) {
		got := selectLatestGitHubRelease([]GitHubRelease{
			{TagName: "v0.9.42", PublishedAt: now.Add(-time.Hour)},
			{TagName: "v0.9.43", PublishedAt: now.Add(-2 * time.Hour)},
		}, false, now)
		require.Equal(t, "v0.9.43", got)
	})

	t.Run("beta check still excludes other prereleases", func(t *testing.T) {
		got := selectLatestGitHubRelease([]GitHubRelease{
			{TagName: "v1.0.0-rc1", PublishedAt: now.Add(-time.Hour)},
			{TagName: "v0.9.43", PublishedAt: now.Add(-2 * time.Hour)},
		}, true, now)
		require.Equal(t, "v0.9.43", got)
	})

	t.Run("skips drafts future releases and other service tags", func(t *testing.T) {
		got := selectLatestGitHubRelease([]GitHubRelease{
			{TagName: "v1.0.0-beta6", Draft: true, PublishedAt: now.Add(-time.Hour)},
			{TagName: "v1.0.0-beta5", PublishedAt: now.Add(time.Minute)},
			{TagName: "other-service/v2.0.0", PublishedAt: now.Add(-time.Hour)},
			{TagName: "v1.0.0-beta4", Prerelease: true, PublishedAt: now.Add(-2 * time.Hour)},
		}, true, now)
		require.Equal(t, "v1.0.0-beta4", got)
	})

	t.Run("selects the highest beta across the ten boundary", func(t *testing.T) {
		got := selectLatestGitHubRelease([]GitHubRelease{
			{TagName: "v1.0.0-beta9", Prerelease: true, PublishedAt: now.Add(-96 * time.Hour)},
			{TagName: "v1.0.0-beta10", Prerelease: true, PublishedAt: now.Add(-24 * time.Hour)},
		}, true, now)
		require.Equal(t, "v1.0.0-beta10", got)
	})

	t.Run("no stable release is a successful empty check", func(t *testing.T) {
		require.Empty(t, selectLatestGitHubRelease(releases[:2], false, now))
	})
	t.Run("strict release tags", func(t *testing.T) {
		var data []GitHubRelease
		for _, tag := range []string{"v2", "v2.1", "2.0.0", "v2.0.0-preview-beta", "v2.0.0-alpha", "v2.0.0-betadata", "v2.0.0-beta9-dev", "v2.0.0+beta1", "v2.0.0/next", "tools/v2.0.0"} {
			data = append(data, GitHubRelease{TagName: tag, PublishedAt: now})
		}
		data = append(data, GitHubRelease{TagName: "v3.0.0", Prerelease: true, PublishedAt: now}, GitHubRelease{TagName: "v5.0.0"})
		require.Empty(t, selectLatestGitHubRelease(data, true, now))
		require.Empty(t, selectLatestGitHubRelease(data, false, now))
		data = append(data, GitHubRelease{TagName: "v1.0.0-beta27", PublishedAt: now})
		require.Equal(t, "v1.0.0-beta27", selectLatestGitHubRelease(data, true, now))
	})
}

func TestBetaChannel(t *testing.T) {
	for _, s := range []string{"v1.0.0-beta27", "1.0.0-beta.10", "v1.0.0-BETA", "1.0.0-beta"} {
		require.True(t, IsBeta(s), s)
	}
	for _, s := range []string{"v1.2.3", "dev", "v1.0.0-beta4-alpha", "v1.0.0-dev-beta", "other/v1.0.0-beta"} {
		require.False(t, IsBeta(s), s)
	}
}

func TestCheckReleaseFeed(t *testing.T) {
	for _, tc := range []struct {
		name                  string
		status                int
		body                  string
		beta                  bool
		latest                string
		wantUpdate, wantError bool
	}{
		{"empty", 200, "[]", true, "", false, false},
		{"stable only", 200, `[{"tag_name":"v1.0.0-beta27","published_at":"2025-01-02T00:00:00Z","prerelease":true}]`, false, "", false, false},
		{"upgrade", 200, `[{"tag_name":"v1.0.0-beta27","published_at":"2025-01-02T00:00:00Z","prerelease":true}]`, true, "v1.0.0-beta27", true, false},
		{"no downgrade", 200, `[{"tag_name":"v1.0.0-beta9","published_at":"2025-01-02T00:00:00Z","prerelease":true}]`, true, "v1.0.0-beta9", false, false},
		{"stable", 200, `[{"tag_name":"v1.0.0","published_at":"2025-01-02T00:00:00Z"}]`, false, "v1.0.0", true, false},
		{"blocked", 403, "{}", false, "", false, true},
		{"missing", 404, "{}", true, "", false, true},
		{"html", 200, "<html>", true, "", false, true},
		{"null", 200, "null", true, "", false, true},
		{"trailing", 200, "[] false", true, "", false, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.Header.Get("Authorization") != "" || r.Header.Get("Accept") != "application/vnd.github+json" {
					t.Error("unexpected headers")
				}
				w.WriteHeader(tc.status)
				_, _ = fmt.Fprint(w, tc.body)
			}))
			defer srv.Close()
			result, err := check(t.Context(), srv.Client(), srv.URL, "1.0.0-beta23", tc.beta)
			if tc.wantError {
				require.Error(t, err)
				return
			}
			require.NoError(t, err)
			want := ReleasesURL
			if tc.latest != "" {
				want += "/tag/" + tc.latest
			}
			require.Equal(t, &Result{CurrentVersion: "1.0.0-beta23", LatestVersion: tc.latest, HasUpdate: tc.wantUpdate, ReleaseURL: want}, result)
		})
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	_, err := Check(ctx, "1.0.0-beta23", true)
	require.True(t, errors.Is(err, context.Canceled))
}
