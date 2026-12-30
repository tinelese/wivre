package biz

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/samber/lo"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

// Definitions are assembled from active installations, never request variables.
type PluginQuotaDefinition struct {
	Installation int
	PluginID     string
	Version      string
	Name         string
	Provider     objects.PluginProviderSpec
}

type UpstreamQuotaSource struct {
	ID       string
	Plugin   string
	Provider string
	Channel  string
	Endpoint string
	Account  int
}

type UpstreamQuotaReading struct {
	Remaining float64
	Limit     *float64
	Used      *float64
	Unit      string
	ResetAt   *time.Time
	CheckedAt time.Time
}

type pluginQuotaTarget struct {
	UpstreamQuotaSource
	spec  objects.PluginQuotaSpec
	key   string
	proxy *httpclient.ProxyConfig
}

// Keep account numbers stable when one of several credentials is disabled.
func pluginQuotaAccounts(ch *ent.Channel, auth string) []string {
	credentials := ch.Credentials
	if credentials.IsOAuth() {
		if auth != "oauth" || len(credentials.GetEnabledCredentialRefs(ch.DisabledAPIKeys)) == 0 {
			return nil
		}
		current, err := credentials.ResolveOAuthCredentials()
		if err != nil || current == nil || !current.ExpiresAt.IsZero() && !current.ExpiresAt.After(time.Now()) {
			return nil
		}
		return []string{current.AccessToken}
	}
	if auth == "oauth" || credentials.OAuth != nil {
		return nil
	}
	// A generic protocol can use its own simple keys. Never substitute
	// management credentials, OAuth JSON or service account references.
	simple := objects.ChannelCredentials{APIKey: credentials.APIKey, APIKeys: credentials.APIKeys}
	enabled := lo.SliceToMap(simple.GetEnabledAPIKeys(ch.DisabledAPIKeys), func(key string) (string, bool) { return key, true })
	keys := simple.GetAllAPIKeys()
	for i, key := range keys {
		if !enabled[key] {
			keys[i] = ""
		}
		delete(enabled, key)
	}
	return keys
}

func pluginQuotaTargets(def PluginQuotaDefinition, ch *ent.Channel) []pluginQuotaTarget {
	p := def.Provider
	if ch.Status != channel.StatusEnabled || p.Quota == nil ||
		strings.TrimSuffix(ch.BaseURL, "/") != strings.TrimSuffix(p.BaseURL, "/") {
		return nil
	}
	if !(p.Protocol == "openai" && (ch.Type == channel.TypeOpenai || ch.Type == channel.TypeOpenaiResponses) ||
		p.Protocol == "anthropic" && ch.Type == channel.TypeAnthropic) {
		return nil
	}
	endpoint, err := p.QuotaEndpoint()
	if err != nil {
		return nil
	}
	var targets []pluginQuotaTarget
	for i, key := range pluginQuotaAccounts(ch, p.Quota.Auth) {
		key = strings.TrimSpace(key)
		if key == "" || key == objects.OAuthCredentialRef || strings.HasPrefix(key, "{") ||
			strings.HasPrefix(key, "[") || strings.ContainsAny(key, "\r\n\t ") {
			continue
		}
		// Bind an opaque selection to a revision and key slot. The identifier
		// contains neither a credential nor any derivative of a credential.
		data, err := json.Marshal([]any{"wivre-quota-v1", def.Installation, def.PluginID, def.Version,
			p.ID, p.Protocol, endpoint, p.Quota, ch.ID, ch.UpdatedAt, i})
		if err != nil {
			continue
		}
		digest := sha256.Sum256(data)
		target := pluginQuotaTarget{
			UpstreamQuotaSource: UpstreamQuotaSource{
				ID: hex.EncodeToString(digest[:]), Plugin: def.Name, Provider: p.Name,
				Channel: ch.Name, Account: i + 1, Endpoint: endpoint,
			},
			key: key, spec: *p.Quota,
		}
		if ch.Settings != nil {
			target.proxy = ch.Settings.Proxy
		}
		targets = append(targets, target)
	}
	return targets
}

func (svc *ProviderQuotaService) pluginTargets(ctx context.Context, defs []PluginQuotaDefinition) ([]pluginQuotaTarget, error) {
	if len(defs) == 0 {
		return nil, nil
	}
	byBase := lo.GroupBy(defs, func(d PluginQuotaDefinition) string { return strings.TrimSuffix(d.Provider.BaseURL, "/") })
	channels, err := svc.entFromContext(ctx).Channel.Query().
		Where(channel.StatusEQ(channel.StatusEnabled), channel.TypeIn(channel.TypeOpenai, channel.TypeOpenaiResponses, channel.TypeAnthropic)).
		Select(channel.FieldID, channel.FieldName, channel.FieldUpdatedAt, channel.FieldType, channel.FieldBaseURL,
			channel.FieldCredentials, channel.FieldDisabledAPIKeys, channel.FieldSettings, channel.FieldStatus).
		Order(ent.Asc(channel.FieldName), ent.Asc(channel.FieldID)).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("read quota source channels: %w", err)
	}
	var targets []pluginQuotaTarget
	for _, ch := range channels {
		for _, def := range byBase[strings.TrimSuffix(ch.BaseURL, "/")] {
			targets = append(targets, pluginQuotaTargets(def, ch)...)
		}
	}
	return targets, nil
}

func (svc *ProviderQuotaService) PluginQuotaSources(ctx context.Context, defs []PluginQuotaDefinition) ([]UpstreamQuotaSource, error) {
	targets, err := svc.pluginTargets(ctx, defs)
	if err != nil {
		return nil, err
	}
	return lo.Map(targets, func(t pluginQuotaTarget, _ int) UpstreamQuotaSource { return t.UpstreamQuotaSource }), nil
}

// Re-resolve both the installed provider and live channel before each query.
// A disabled key, edited channel, removed installation or upgrade invalidates
// the selection. The browser can supply no URLs, headers or credentials.
func (svc *ProviderQuotaService) QueryPluginQuota(ctx context.Context, defs []PluginQuotaDefinition, id string) (*UpstreamQuotaReading, error) {
	if len(id) != sha256.Size*2 {
		return nil, errQuotaSourceChanged
	}
	targets, err := svc.pluginTargets(ctx, defs)
	if err != nil {
		return nil, err
	}
	for _, target := range targets {
		if target.ID == id {
			client := svc.httpClient
			if target.proxy != nil {
				client = client.WithProxy(target.proxy)
				defer client.GetNativeClient().CloseIdleConnections()
			}
			return readPluginQuota(ctx, client.WithRejectRedirects().GetNativeClient(), target)
		}
	}
	return nil, errQuotaSourceChanged
}

const quotaBodyLimit = 64 << 10

var (
	errQuotaSourceChanged = errors.New("provider quota source unavailable, refresh the source list")
	errQuotaUnavailable   = errors.New("provider quota request failed")
	errQuotaResponse      = errors.New("provider quota response does not match its manifest")
	quotaDecimal          = regexp.MustCompile(`^-?[0-9]+(\.[0-9]+)?([eE][+-]?[0-9]+)?$`)
)

func readPluginQuota(ctx context.Context, client *http.Client, target pluginQuotaTarget) (*UpstreamQuotaReading, error) {
	ctx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, target.Endpoint, nil)
	if err != nil {
		return nil, errQuotaUnavailable
	}
	req.Header.Set("Accept", "application/json")
	if target.spec.Auth == "x-api-key" {
		req.Header.Set("X-Api-Key", target.key)
	} else {
		req.Header.Set("Authorization", "Bearer "+target.key)
	}
	res, err := client.Do(req)
	if err != nil {
		return nil, errQuotaUnavailable
	}
	defer res.Body.Close()
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, fmt.Errorf("%w (HTTP %d)", errQuotaUnavailable, res.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(res.Body, quotaBodyLimit+1))
	if err != nil || len(data) > quotaBodyLimit {
		return nil, errQuotaResponse
	}
	return parsePluginQuota(target.spec, data)
}

func pluginQuotaNumber(data []byte, path string) (*float64, bool) {
	if path == "" {
		return nil, true
	}
	raw := gjson.GetBytes(data, path)
	if raw.Type != gjson.Number && raw.Type != gjson.String {
		return nil, false
	}
	text := strings.TrimSpace(raw.String())
	if len(text) > 64 || !quotaDecimal.MatchString(text) {
		return nil, false
	}
	value, err := strconv.ParseFloat(text, 64)
	if err != nil || math.IsNaN(value) || math.IsInf(value, 0) {
		return nil, false
	}
	return &value, true
}

func parsePluginQuota(q objects.PluginQuotaSpec, data []byte) (*UpstreamQuotaReading, error) {
	if !json.Valid(data) || !gjson.ParseBytes(data).IsObject() {
		return nil, errQuotaResponse
	}
	left, okLeft := pluginQuotaNumber(data, q.Remaining)
	limit, okLimit := pluginQuotaNumber(data, q.Limit)
	used, okUsed := pluginQuotaNumber(data, q.Used)
	if !okLeft || !okLimit || !okUsed || limit != nil && *limit < 0 || used != nil && *used < 0 {
		return nil, errQuotaResponse
	}
	if left == nil {
		if limit == nil || used == nil {
			return nil, errQuotaResponse
		}
		left = lo.ToPtr(max(0, *limit-*used))
	}
	reading := &UpstreamQuotaReading{Remaining: *left, Limit: limit, Used: used, Unit: q.Unit, CheckedAt: time.Now().UTC()}
	if q.ResetAt != "" {
		raw := gjson.GetBytes(data, q.ResetAt)
		if raw.Type == gjson.Null && raw.Exists() {
			return reading, nil
		}
		value := raw.String()
		when, err := time.Parse(time.RFC3339, value)
		if err != nil {
			seconds, parseErr := strconv.ParseInt(value, 10, 64)
			if parseErr != nil || seconds < 0 || seconds > 253402300799 {
				return nil, errQuotaResponse
			}
			when = time.Unix(seconds, 0)
		}
		reading.ResetAt = lo.ToPtr(when.UTC())
	}
	return reading, nil
}
