package objects

import (
	"bytes"
	"encoding/json"
	"errors"
	"net/url"
	"regexp"
	"strings"
)

// PluginQuotaSpec declares a read-only upstream balance. All quantities are
// field paths in the provider's JSON, never values chosen by the extension.
type PluginQuotaSpec struct {
	Path      string `json:"path"`
	Auth      string `json:"auth,omitempty"`
	Unit      string `json:"unit"`
	Remaining string `json:"remaining,omitempty"`
	Used      string `json:"used,omitempty"`
	Limit     string `json:"limit,omitempty"`
	ResetAt   string `json:"resetAt,omitempty"`
}

func (q *PluginQuotaSpec) UnmarshalJSON(data []byte) error {
	type spec PluginQuotaSpec
	decoder := json.NewDecoder(bytes.NewReader(data))
	decoder.DisallowUnknownFields()
	return decoder.Decode((*spec)(q))
}

var (
	quotaEndpointPath = regexp.MustCompile(`^(/[A-Za-z0-9_-]+)+/?$`)
	quotaFieldPath    = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_-]*(\.[A-Za-z0-9_-]+){0,11}$`)
)

// QuotaEndpoint checks the descriptor on installation and again at use. The
// operator's channel and the preset must agree on the entire HTTPS base URL.
// Only the path may differ for the account endpoint, including its API version.
func (p PluginProviderSpec) QuotaEndpoint() (string, error) {
	q := p.Quota
	if q == nil || len(q.Path) > 256 || !quotaEndpointPath.MatchString(q.Path) {
		return "", errors.New("quota requires an absolute path without a host, query or fragment")
	}
	u, err := url.Parse(p.BaseURL)
	if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.Opaque != "" ||
		u.RawQuery != "" || u.ForceQuery || strings.ContainsAny(p.BaseURL, "#\\") || len(p.BaseURL) > 1024 {
		return "", errors.New("quota requires a plain HTTPS provider base URL")
	}
	switch q.Auth {
	case "", "bearer", "x-api-key", "oauth":
	default:
		return "", errors.New("unsupported quota authentication")
	}
	switch q.Unit {
	case "USD", "CNY", "EUR", "tokens", "requests", "credits":
	default:
		return "", errors.New("unsupported quota unit")
	}
	if q.Remaining == "" && (q.Limit == "" || q.Used == "") {
		return "", errors.New("quota must map remaining, or both limit and used")
	}
	seen := make(map[string]bool)
	for _, field := range []string{q.Remaining, q.Limit, q.Used, q.ResetAt} {
		if field == "" {
			continue
		}
		if len(field) > 160 || !quotaFieldPath.MatchString(field) || seen[field] {
			return "", errors.New("quota mappings must be distinct plain JSON field paths")
		}
		seen[field] = true
	}
	u.Path, u.RawPath = q.Path, ""
	return u.String(), nil
}
