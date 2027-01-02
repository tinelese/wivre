// Package release checks the official public feed. Desktop, CLI and gateway
// compare the same versions. Only the desktop can request a staged download.
package release

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"regexp"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"
)

const (
	RepositoryURL = "https://github.com/tinelese/wivre"
	ReleasesURL   = RepositoryURL + "/releases"
	feedURL       = "https://api.github.com/repos/tinelese/wivre/releases?per_page=100"
	maxFeedSize   = 16 << 20
)

type Result struct {
	CurrentVersion string `json:"current_version"`
	LatestVersion  string `json:"latest_version"`
	HasUpdate      bool   `json:"has_update"`
	ReleaseURL     string `json:"release_url"`
}

type GitHubRelease struct {
	TagName     string    `json:"tag_name"`
	Prerelease  bool      `json:"prerelease"`
	Draft       bool      `json:"draft"`
	PublishedAt time.Time `json:"published_at"`
}

var betaSuffix = regexp.MustCompile(`(?i)^beta(?:\.?[0-9]+)?$`)

// IsBeta identifies the release track, accepting the desktop's unprefixed form.
func IsBeta(version string) bool {
	v, err := semver.StrictNewVersion(strings.TrimPrefix(version, "v"))
	return err == nil && betaSuffix.MatchString(v.Prerelease())
}

// Check uses the unauthenticated public feed only. An empty channel is a
// successful check without a release. Network and protocol failures are errors.
func Check(ctx context.Context, current string, includeBeta bool) (*Result, error) {
	client := &http.Client{Timeout: 15 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	result, err := check(ctx, client, feedURL, current, includeBeta)
	if retryDownload(ctx, err, 0) {
		return check(ctx, client, feedURL, current, includeBeta)
	}
	return result, err
}

func check(ctx context.Context, client *http.Client, endpoint, current string, includeBeta bool) (*Result, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return nil, fmt.Errorf("prepare update check: %w", err)
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "Wivre-Version-Checker")
	resp, err := client.Do(req)
	if err != nil {
		return nil, requestFailure(ctx, err, 0, 0)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, &downloadProblem{kind: "http", status: resp.StatusCode}
	}
	// Limit even decompressed responses. Do not treat truncated JSON, HTML,
	// or a proxy's successful null response as an empty release channel.
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxFeedSize+1))
	if err != nil {
		return nil, requestFailure(ctx, err, 0, 0)
	}
	if len(body) > maxFeedSize {
		return nil, fmt.Errorf("Wivre releases response too large")
	}
	var releases []GitHubRelease
	if err := json.Unmarshal(body, &releases); err != nil || releases == nil {
		return nil, fmt.Errorf("invalid GitHub releases response")
	}
	latest := selectLatestGitHubRelease(releases, includeBeta, time.Now().UTC())
	result := &Result{CurrentVersion: current, LatestVersion: latest, ReleaseURL: ReleasesURL}
	if latest != "" {
		result.HasUpdate = IsNewerVersion(current, latest)
		result.ReleaseURL += "/tag/" + latest
	}
	return result, nil
}

// Wivre uploads files while the release is a draft. Once published, a
// completed release is visible immediately, including the very first beta.
func selectLatestGitHubRelease(entries []GitHubRelease, includeBeta bool, now time.Time) string {
	var latest *semver.Version
	var tag string
	for _, r := range entries {
		if r.Draft || r.PublishedAt.IsZero() || r.PublishedAt.After(now) {
			continue
		}
		raw, ok := strings.CutPrefix(r.TagName, "v")
		if !ok {
			continue
		}
		v, err := semver.StrictNewVersion(raw)
		if err != nil || v.Metadata() != "" {
			continue
		}
		if r.Prerelease || v.Prerelease() != "" {
			if !includeBeta || !betaSuffix.MatchString(v.Prerelease()) {
				continue
			}
		}
		if latest == nil || compareVersions(v, latest) > 0 {
			tag, latest = r.TagName, v
		}
	}
	return tag
}
