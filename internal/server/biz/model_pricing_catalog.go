package biz

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/llm/httpclient"
)

var errPriceCatalogAuth = errors.New("model catalog authorization required")

// ChannelPriceQuote is a read-only import preview. All rates are USD per
// million tokens. Public prices do not include private account discounts.
type ChannelPriceQuote struct {
	Source string               `json:"source"`
	Reason string               `json:"reason,omitempty"`
	Models []ChannelQuotedModel `json:"models"`
	Groups []ChannelPriceGroup  `json:"groups,omitempty"`
	Group  *ChannelPriceGroup   `json:"group,omitempty"`
}

type ChannelQuotedModel struct {
	ModelIdentify
	Source string `json:"source"`
}

// QuoteChannelPrices uses only the saved channel's identity and model IDs.
func (svc *ChannelService) QuoteChannelPrices(ctx context.Context, id int, revision time.Time, models []string) (ChannelPriceQuote, error) {
	return svc.QuoteChannelGroupPrices(ctx, id, revision, models, "")
}

// QuoteChannelGroupPrices rechecks the live public price table on a manual
// selection. Missing groups must never fall back to an unrelated rate.
func (svc *ChannelService) QuoteChannelGroupPrices(ctx context.Context, id int, revision time.Time, models []string, group string) (ChannelPriceQuote, error) {
	return svc.QuoteChannelGroupPricesForKey(ctx, id, revision, models, group, nil)
}

// QuoteChannelGroupPricesForKey pins only the authenticated model lookup.
// Public price directories never receive the selected key or saved headers.
func (svc *ChannelService) QuoteChannelGroupPricesForKey(ctx context.Context, id int, revision time.Time, models []string, group string, keyIndex *int) (ChannelPriceQuote, error) {
	if authz.RequireDirectUser(ctx) != nil ||
		authz.RequireSystemUserScope(ctx, scopes.ScopeReadChannels) != nil ||
		authz.RequireSystemUserScope(ctx, scopes.ScopeWriteChannels) != nil {
		return ChannelPriceQuote{}, xerrors.ForbiddenError("channel pricing requires channel management permissions")
	}
	db := svc.entFromContext(ctx)
	return authz.RunAsHost(ctx, db, "channel-price-preview", func(ctx context.Context) (ChannelPriceQuote, error) {
		ch, err := db.Channel.Get(ctx, id)
		if err != nil {
			return ChannelPriceQuote{}, err
		}
		if !revision.Equal(ch.UpdatedAt) {
			return ChannelPriceQuote{}, ErrChannelUpdatedConcurrently
		}
		if keyIndex != nil && savedProbeKey(ch, *keyIndex) == "" {
			return ChannelPriceQuote{}, ErrChannelUpdatedConcurrently
		}

		ids := uniqueNonEmptyModelIDs(ch.SupportedModels)
		if models != nil {
			allowed := lo.SliceToMap(ids, func(id string) (string, bool) { return id, true })
			for _, model := range models {
				if !allowed[model] {
					return ChannelPriceQuote{}, errors.New("price preview requires a supported model")
				}
			}
			ids = lo.Uniq(models)
		}
		if len(ids) == 0 {
			return ChannelPriceQuote{}, errors.New("price preview requires at least one model")
		}

		result := svc.previewProviderPrices(ctx, ch, ids, group, keyIndex)
		// A quote from a channel that changed during the HTTP requests cannot
		// safely be applied to the new provider or credentials.
		current, err := db.Channel.Query().Where(channel.ID(id)).Select(channel.FieldUpdatedAt).Only(ctx)
		if err != nil {
			return ChannelPriceQuote{}, err
		}
		if !revision.Equal(current.UpdatedAt) {
			return ChannelPriceQuote{}, ErrChannelUpdatedConcurrently
		}
		return result, nil
	})
}

func (svc *ChannelService) previewProviderPrices(ctx context.Context, ch *ent.Channel, ids []string, group string, keyIndex *int) ChannelPriceQuote {
	result := ChannelPriceQuote{Source: "none", Models: []ChannelQuotedModel{}}
	if ch.Credentials.IsOAuth() || (!supportsEndpointPricing(ch.Type) && ch.Type != channel.TypeCodex && ch.Type != channel.TypeAnthropic) {
		result.Reason = "unsupported"
		return result
	}

	// Public catalogs get fresh, anonymous requests. The saved key is only
	// used by the existing authenticated model preview, and only for gaps.
	public := providerPriceCatalog{}
	if base := publicPriceBase(ch); base != "" {
		client := svc.getHttpClient(ch.Settings)
		if client != svc.httpClient {
			defer client.GetNativeClient().CloseIdleConnections()
		}
		public = fetchPublicPrices(ctx, client, base, ch.Type, group)
	}

	inline := make(map[string]*objects.ModelPrice)
	// A directory explicitly reporting multiple prices or a variable tariff
	// must not be flattened by a less expressive model listing.
	if group == "" && lo.SomeBy(ids, func(id string) bool {
		_, exists := public.entries[id]
		return !exists
	}) {
		fetcher := NewModelFetcher(svc.httpClient, svc)
		preview, err := fetcher.fetchModels(ctx, FetchModelsInput{
			ChannelID: &ch.ID, ChannelType: ch.Type.String(), BaseURL: ch.BaseURL,
			SavedKeyIndex: keyIndex, ExpectedUpdatedAt: &ch.UpdatedAt,
		}, previewModelPrices)
		if err != nil || preview == nil || preview.Error != nil || preview.Fallback || preview.FallbackReason != nil || preview.CodexCatalogSkippedReason != nil {
			if errors.Is(err, errPriceCatalogAuth) {
				public.reason = "auth_required"
			}
			if public.reason == "" && public.entries == nil {
				public.reason = "unavailable"
			}
		} else {
			for _, model := range preview.Models {
				if completeTokenQuote(model.Pricing) {
					inline[model.ID] = model.Pricing
				}
			}
		}
	}

	for _, id := range ids {
		entry := public.entries[id]
		price, source := entry.price, public.source
		if price == nil && entry.reason == "" {
			price, source = inline[id], "models"
		}
		if price == nil {
			reason := entry.reason
			if reason == "" {
				reason = public.reason
			}
			if reason == "" {
				reason = "no_match"
			}
			if result.Reason == "" || result.Reason == "no_match" || reason == "ambiguous" {
				result.Reason = reason
			}
			continue
		}

		if result.Source == "none" {
			result.Source = source
		} else if result.Source != source {
			result.Source = "mixed"
		}
		result.Models = append(result.Models, ChannelQuotedModel{
			ModelIdentify: ModelIdentify{ID: id, Pricing: price}, Source: source,
		})
	}
	if group != "" && len(result.Models) > 0 {
		for _, selected := range public.groups {
			if selected.ID == group {
				result.Group = &selected
				break
			}
		}
	}
	if result.Reason == "ambiguous" || (group != "" && len(result.Models) == 0) {
		result.Groups = public.groups
	}
	return result
}

func completeTokenQuote(price *objects.ModelPrice) bool {
	if price == nil {
		return false
	}
	var input, output bool
	for _, item := range price.Items {
		if item.ItemCode == objects.PriceItemCodeUsage {
			input = true
		}
		if item.ItemCode == objects.PriceItemCodeCompletion {
			output = true
		}
	}
	return input && output
}

// The Codex picker can also be backed by a relay's OpenAI data array.
// Preserve prices only for the explicitly listed id/slug, never for local
// speed aliases. The official OAuth catalog takes a different parser.
func thirdPartyCodexPrices(body []byte) map[string]*objects.ModelPrice {
	if !bytes.Contains(body, []byte(`"pricing"`)) && !bytes.Contains(body, []byte(`"cost"`)) {
		return nil
	}
	var envelope struct {
		endpointPriceTerms
		Data   []json.RawMessage `json:"data"`
		Models []json.RawMessage `json:"models"`
	}
	if json.Unmarshal(body, &envelope) != nil {
		return nil
	}
	items := envelope.Data
	if items == nil {
		items = envelope.Models
	}
	parsed := make([]ModelIdentify, len(items))
	for i, item := range items {
		var model struct {
			ID   string `json:"id"`
			Slug string `json:"slug"`
		}
		if json.Unmarshal(item, &model) != nil {
			continue
		}
		parsed[i].ID = model.ID
		if envelope.Data == nil {
			parsed[i].ID = model.Slug
		}
	}
	return extractModelPricingFromRawItems(commonModelsResponse{
		endpointPriceTerms: envelope.endpointPriceTerms, Data: items,
	}, parsed)
}

// Never apply header overrides, userinfo, query parameters or cookies from
// the model request to a public price directory. Keep a reverse proxy mount
// prefix only when the configured URL ends in the standard /v1 resource.
func publicPriceBase(ch *ent.Channel) string {
	switch ch.Type {
	case channel.TypeCodex, channel.TypeOpenai, channel.TypeOpenaiResponses, channel.TypeAnthropic:
	default:
		return ""
	}
	u, err := url.Parse(httpModelsBaseURL(strings.TrimSuffix(ch.BaseURL, "#")))
	if err != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") ||
		u.User != nil || u.RawPath != "" || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return ""
	}
	switch strings.ToLower(strings.TrimSuffix(u.Hostname(), ".")) {
	case "api.openai.com", "chatgpt.com", "api.anthropic.com":
		return ""
	}
	u.Path = strings.TrimRight(u.Path, "/")
	if u.Path != "" {
		prefix, ok := strings.CutSuffix(u.Path, "/v1")
		if !ok || strings.Contains(prefix, "//") || strings.Contains(prefix, "/.") || strings.Contains(prefix, "\\") {
			return ""
		}
		u.Path = prefix
	}
	return u.String()
}

func readPriceCatalog(ctx context.Context, client *httpclient.HttpClient, req *httpclient.Request) (*httpclient.Response, error) {
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	raw, err := client.BuildHttpRequest(ctx, req)
	if err != nil {
		return nil, err
	}
	raw.Header.Set("Accept", "application/json")
	native := client.WithRejectRedirects().GetNativeClient()
	native.Jar = nil
	resp, err := native.Do(raw)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := httpclient.ReadAllLimited(resp.Body, 8<<20)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusOK && !validPriceCatalog(body) {
		return nil, errors.New("invalid provider catalog")
	}
	return &httpclient.Response{StatusCode: resp.StatusCode, Body: body}, nil
}

func validPriceCatalog(body []byte) bool {
	body = bytes.TrimSpace(body)
	if len(body) == 0 {
		return false
	}
	if body[0] == '[' {
		return json.Valid(body)
	}
	var status struct {
		Success *bool           `json:"success"`
		Error   json.RawMessage `json:"error"`
	}
	return body[0] == '{' && json.Unmarshal(body, &status) == nil &&
		(status.Success == nil || *status.Success) && !presentPrice(status.Error)
}

func fetchPublicPrices(ctx context.Context, client *httpclient.HttpClient, base string, typ channel.Type, group string) providerPriceCatalog {
	const (
		newAPI = "/api/pricing"
		plaza  = "/api/v1/model-plaza"
	)
	paths := []string{newAPI, plaza}
	if typ == channel.TypeCodex {
		paths = []string{plaza, newAPI}
	}
	if group != "" {
		switch {
		case strings.HasPrefix(group, "sub2api:"):
			paths = []string{plaza}
		case strings.HasPrefix(group, "new_api:"):
			paths = []string{newAPI}
		default:
			return providerPriceCatalog{reason: "ambiguous"}
		}
	}
	var fallback providerPriceCatalog
	for _, path := range paths {
		resp, err := readPriceCatalog(ctx, client, &httpclient.Request{Method: http.MethodGet, URL: base + path})
		if err != nil {
			continue
		}
		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
			fallback.reason = "auth_required"
			continue
		}
		if path == plaza && resp.StatusCode == http.StatusNotFound {
			var status struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
			}
			if json.Unmarshal(resp.Body, &status) == nil && status.Code == http.StatusNotFound && status.Message == "Model plaza is not enabled" {
				return providerPriceCatalog{reason: "plaza_disabled"}
			}
		}
		if resp.StatusCode != http.StatusOK {
			continue
		}
		var catalog providerPriceCatalog
		if path == plaza {
			catalog = parseSub2APIGroup(resp.Body, group)
		} else {
			catalog = parseNewAPIGroup(resp.Body, group)
		}
		if catalog.entries != nil {
			return catalog
		}
	}
	return fallback
}
