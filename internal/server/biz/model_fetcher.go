package biz

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/oauth"
	"github.com/tinelese/wivre/llm/transformer/cline"
	"github.com/tinelese/wivre/llm/transformer/gemini/vertex"
	mistralvibe "github.com/tinelese/wivre/llm/transformer/mistral/vibe"
	"github.com/tinelese/wivre/llm/transformer/openai/codex"
	"github.com/tinelese/wivre/llm/transformer/openai/copilot"
	openairt "github.com/tinelese/wivre/llm/transformer/openai/realtime"
	"github.com/tinelese/wivre/llm/transformer/xai/subscription"
)

const providerConfCacheDuration = 1 * time.Hour

// ModelFetcher handles fetching models from provider APIs.
type ModelFetcher struct {
	httpClient                *httpclient.HttpClient
	channelService            *ChannelService
	clineRecommendedModelsURL string
	copilotFetcher            *providerConfFetcher
	geminiVertexFetcher       *providerConfFetcher
}

// providerConfFetcher handles fetching models from PublicProviderConf with caching.
type providerConfFetcher struct {
	modelsCache    []ModelIdentify
	cacheMu        sync.RWMutex
	cacheTimestamp time.Time
	cacheDuration  time.Duration
	providerURL    string
}

// fetch fetches models with caching using double-check locking.
func (f *providerConfFetcher) fetch(ctx context.Context, httpClient *httpclient.HttpClient) []ModelIdentify {
	f.cacheMu.RLock()
	if len(f.modelsCache) > 0 && time.Since(f.cacheTimestamp) < f.cacheDuration {
		models := make([]ModelIdentify, len(f.modelsCache))
		copy(models, f.modelsCache)
		f.cacheMu.RUnlock()
		return models
	}
	f.cacheMu.RUnlock()

	f.cacheMu.Lock()
	defer f.cacheMu.Unlock()

	// Double-check after acquiring write lock
	if len(f.modelsCache) > 0 && time.Since(f.cacheTimestamp) < f.cacheDuration {
		models := make([]ModelIdentify, len(f.modelsCache))
		copy(models, f.modelsCache)
		return models
	}

	models, err := f.fetchFromSource(ctx, httpClient)
	if err != nil {
		slog.ErrorContext(ctx, "failed to fetch public model catalog", "reason", catalogRequestError(err))
		// If fetch failed but cache exists, return defensive copy
		if len(f.modelsCache) > 0 {
			cached := make([]ModelIdentify, len(f.modelsCache))
			copy(cached, f.modelsCache)
			return cached
		}
		return nil
	}
	if len(models) > 0 {
		// Store a copy in cache to avoid shared backing array
		f.modelsCache = make([]ModelIdentify, len(models))
		copy(f.modelsCache, models)
		f.cacheTimestamp = time.Now()

		// Return a copy to callers
		copied := make([]ModelIdentify, len(models))
		copy(copied, models)
		return copied
	}

	return nil
}

// fetchFromSource fetches models from PublicProviderConf.
func (f *providerConfFetcher) fetchFromSource(ctx context.Context, httpClient *httpclient.HttpClient) ([]ModelIdentify, error) {
	req := &httpclient.Request{
		Method: http.MethodGet,
		URL:    f.providerURL,
		Headers: http.Header{
			"Accept": []string{"application/json"},
		},
	}

	resp, err := httpClient.Do(ctx, req)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch models: %w", err)
	}

	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("failed to fetch models: non-OK status %d", resp.StatusCode)
	}

	type providerConfResponse struct {
		ID     string `json:"id"`
		Models []struct {
			ID string `json:"id"`
		} `json:"models"`
	}

	var conf providerConfResponse
	if err := json.Unmarshal(resp.Body, &conf); err != nil {
		return nil, fmt.Errorf("failed to parse provider conf: %w", err)
	}

	if conf.ID == "" {
		return nil, fmt.Errorf("provider ID not found in response")
	}

	// Build models slice, filtering out empty IDs
	models := make([]ModelIdentify, 0, len(conf.Models))
	for _, m := range conf.Models {
		if m.ID != "" {
			models = append(models, ModelIdentify{ID: m.ID})
		}
	}

	return models, nil
}

// NewModelFetcher creates a new ModelFetcher instance.
func NewModelFetcher(httpClient *httpclient.HttpClient, channelService *ChannelService) *ModelFetcher {
	return &ModelFetcher{
		httpClient:                httpClient,
		channelService:            channelService,
		clineRecommendedModelsURL: cline.RecommendedModelsURL,
		copilotFetcher: &providerConfFetcher{
			cacheDuration: providerConfCacheDuration,
			providerURL:   copilot.ProviderConfURL,
		},
		geminiVertexFetcher: &providerConfFetcher{
			cacheDuration: providerConfCacheDuration,
			providerURL:   vertex.ProviderConfURL,
		},
	}
}

// FetchModelsInput represents the input for fetching models.
type FetchModelsInput struct {
	Proxy       *objects.ProxyConfig
	ChannelType string
	BaseURL     string
	//nolint:gosec // G117: Field name contains "APIKey" but this is input data, not a hardcoded secret
	APIKey            *string
	ProjectID         *string
	Region            *string
	ChannelID         *int
	SavedKeyIndex     *int
	ExpectedUpdatedAt *time.Time
}

// FetchModelsResult represents the result of fetching models.
// CodexCatalogVersion is set only when Models came from a catalog queried with it.
type FetchModelsResult struct {
	Models                    []ModelIdentify
	Error                     *string
	Fallback                  bool
	FallbackReason            *ModelCatalogFallbackReason
	CodexCatalogVersion       *CodexCatalogVersion
	CodexCatalogSkippedReason *string
}

const (
	codexCatalogNoCredentials  = "no_credentials"
	codexCatalogUnsupportedURL = "unsupported_url"
)

func staticModelResult(models []ModelIdentify, typ channel.Type, codexSkippedReason string) *FetchModelsResult {
	result := &FetchModelsResult{Models: models}
	if typ == channel.TypeCodex {
		result.Fallback = true
		result.CodexCatalogSkippedReason = &codexSkippedReason
	}
	return result
}

var qiniuFallbackModels = []ModelIdentify{{ID: "deepseek-v3"}}

func isQiniuChannelType(channelType channel.Type) bool {
	return channelType == channel.TypeQiniu || channelType == channel.TypeQiniuAnthropic
}

func isCommandCodeChannelType(channelType channel.Type) bool {
	return channelType == channel.TypeCommandcode || channelType == channel.TypeCommandcodeAnthropic
}

// Command Code exposes model IDs without protocol metadata. Its Anthropic
// models currently use the Claude family prefixes, so route those models to
// the Anthropic channel and keep the remaining models on the OpenAI channel.
func isCommandCodeAnthropicModel(modelID string) bool {
	normalized := strings.ToLower(strings.TrimSpace(modelID))
	return normalized == "claude" ||
		strings.HasPrefix(normalized, "claude-") ||
		strings.HasPrefix(normalized, "anthropic/claude-")
}

func filterCommandCodeModels(channelType channel.Type, models []ModelIdentify) []ModelIdentify {
	if !isCommandCodeChannelType(channelType) {
		return models
	}

	wantAnthropic := channelType == channel.TypeCommandcodeAnthropic
	return lo.Filter(models, func(model ModelIdentify, _ int) bool {
		return isCommandCodeAnthropicModel(model.ID) == wantAnthropic
	})
}

func (f *ModelFetcher) getDefaultModelsByType(ctx context.Context, typ channel.Type) []ModelIdentify {
	//nolint:exhaustive // only supports default model fetching for specific channel types.
	switch typ {
	case channel.TypeCodex:
		return lo.Map(codex.DefaultModels(), func(id string, _ int) ModelIdentify { return ModelIdentify{ID: id} })
	case channel.TypeClaudecode:
		return defaultClaudeCodeModels()
	case channel.TypeXaiSubscription:
		return lo.Map(subscription.DefaultModels(), func(id string, _ int) ModelIdentify { return ModelIdentify{ID: id} })
	case channel.TypeGithubCopilot:
		return f.fetchCopilotModels(ctx)
	case channel.TypeGeminiVertex:
		return f.fetchGeminiVertexModels(ctx)
	default:
		return nil
	}
}

// isOfficialOnlyType returns true for channel types where default models should
// only be returned for official (OAuth) channels. Non-official channels of these
// types should fetch models from the provider API instead.
func isOfficialOnlyType(typ channel.Type) bool {
	return typ == channel.TypeClaudecode || typ == channel.TypeCodex || typ == channel.TypeXaiSubscription
}

// fetchCopilotModels fetches GitHub Copilot models from PublicProviderConf with caching.
func (f *ModelFetcher) fetchCopilotModels(ctx context.Context) []ModelIdentify {
	return f.copilotFetcher.fetch(ctx, f.httpClient)
}

// fetchGeminiVertexModels fetches Gemini Vertex models from PublicProviderConf with caching.
func (f *ModelFetcher) fetchGeminiVertexModels(ctx context.Context) []ModelIdentify {
	return f.geminiVertexFetcher.fetch(ctx, f.httpClient)
}

// clineRecommendedModel identifies a model returned by Cline's recommended-models endpoint.
type clineRecommendedModel struct {
	ID string `json:"id"`
}

// clineRecommendedModelsResponse groups Cline models by recommendation and billing category.
type clineRecommendedModelsResponse struct {
	Recommended []clineRecommendedModel `json:"recommended"`
	Free        []clineRecommendedModel `json:"free"`
	ClinePass   []clineRecommendedModel `json:"clinePass"`
}

// clineFallbackModels returns the static Cline Pass models used when discovery is degraded.
func clineFallbackModels() []ModelIdentify {
	return lo.Map(cline.DefaultModels(), func(id string, _ int) ModelIdentify {
		return ModelIdentify{ID: id}
	})
}

// appendUniqueClineModels appends non-empty model IDs while preserving their first-seen order.
func appendUniqueClineModels(models []ModelIdentify, seen map[string]struct{}, entries []clineRecommendedModel) []ModelIdentify {
	for _, entry := range entries {
		id := strings.TrimSpace(entry.ID)
		if id == "" {
			continue
		}
		if _, ok := seen[id]; ok {
			continue
		}

		seen[id] = struct{}{}
		models = append(models, ModelIdentify{ID: id})
	}

	return models
}

// hasUsableClineModel reports whether a model group contains at least one non-empty ID.
func hasUsableClineModel(entries []clineRecommendedModel) bool {
	return lo.SomeBy(entries, func(entry clineRecommendedModel) bool {
		return strings.TrimSpace(entry.ID) != ""
	})
}

// fetchClineRecommendedModels fetches the public Cline catalog and reports whether static fallback data was used.
func (f *ModelFetcher) fetchClineRecommendedModels(ctx context.Context, httpClient *httpclient.HttpClient) ([]ModelIdentify, bool) {
	fallback := clineFallbackModels()
	req := &httpclient.Request{
		Method: http.MethodGet,
		URL:    f.clineRecommendedModelsURL,
		Headers: http.Header{
			"Accept": []string{"application/json"},
		},
	}

	resp, err := httpClient.Do(ctx, req)
	if err != nil {
		slog.WarnContext(ctx, "failed to fetch Cline recommended models", "reason", catalogRequestError(err))
		return fallback, true
	}
	if resp.StatusCode != http.StatusOK {
		slog.Warn("failed to fetch Cline recommended models", "statusCode", resp.StatusCode)
		return fallback, true
	}

	var response clineRecommendedModelsResponse
	if err := json.Unmarshal(resp.Body, &response); err != nil {
		slog.WarnContext(ctx, "invalid Cline recommended models response")
		return fallback, true
	}

	models := make([]ModelIdentify, 0, len(response.Recommended)+len(response.Free)+len(response.ClinePass))
	seen := make(map[string]struct{}, cap(models))
	models = appendUniqueClineModels(models, seen, response.Recommended)
	models = appendUniqueClineModels(models, seen, response.Free)

	models = appendUniqueClineModels(models, seen, response.ClinePass)
	usedFallback := !hasUsableClineModel(response.ClinePass)
	if usedFallback {
		fallbackEntries := lo.Map(fallback, func(model ModelIdentify, _ int) clineRecommendedModel {
			return clineRecommendedModel{ID: model.ID}
		})
		models = appendUniqueClineModels(models, seen, fallbackEntries)
	}

	if len(models) == 0 {
		return fallback, true
	}

	return models, usedFallback
}

func (f *ModelFetcher) tryReturnDefaultModels(ctx context.Context, channelType string) (*FetchModelsResult, bool) {
	typ := channel.Type(channelType)

	// Official-only types (claudecode, codex) should not return defaults unconditionally;
	// they only return defaults when the channel is confirmed as official (OAuth).
	if isOfficialOnlyType(typ) {
		return nil, false
	}

	models := f.getDefaultModelsByType(ctx, typ)
	if models != nil {
		return &FetchModelsResult{Models: models}, true
	}

	return nil, false
}

func fetchModelsInputMatchesChannel(input FetchModelsInput, ch *ent.Channel) bool {
	if ch == nil {
		return false
	}

	if input.ChannelType != ch.Type.String() {
		return false
	}
	saved := ch.BaseURL
	// The Codex editor presents historical WebSocket URLs as HTTP(S)
	// while the stored socket transport remains independently configured.
	if ch.Type == channel.TypeCodex {
		if strings.HasPrefix(saved, "wss://") {
			saved = "https://" + strings.TrimPrefix(saved, "wss://")
		} else if strings.HasPrefix(saved, "ws://") {
			saved = "http://" + strings.TrimPrefix(saved, "ws://")
		}
	}
	address := strings.TrimRight(input.BaseURL, "/")
	return address == strings.TrimRight(ch.BaseURL, "/") || address == strings.TrimRight(saved, "/")
}

// 仅显式保存的 OpenAI Realtime 地址可授权复用密钥，连接默认值不参与匹配。
func fetchModelsInputMatchesOpenAIRealtime(input FetchModelsInput, ch *ent.Channel) bool {
	if ch == nil || ch.Type != channel.TypeOpenai || input.ChannelType != ch.Type.String() || ch.Settings == nil {
		return false
	}
	cfg := ch.Settings.Realtime
	if cfg == nil || !cfg.Enabled || cfg.BaseURL == "" || ValidateChannelRealtime(ch.Type, cfg) != nil {
		return false
	}
	base, err := openairt.ModelsBaseURL(cfg.BaseURL, cfg.Path)
	return err == nil && input.BaseURL == base
}

type modelFetchMode int

const (
	previewModels modelFetchMode = iota
	syncModelsNow
	syncModelsPeriodically
	previewModelPrices
)

func (f *ModelFetcher) FetchModels(ctx context.Context, input FetchModelsInput) (*FetchModelsResult, error) {
	result, err := f.fetchModels(ctx, input, previewModels)
	if err != nil || input.ChannelID == nil || input.ExpectedUpdatedAt == nil || result == nil || result.Error != nil {
		return result, err
	}
	// The channel may have changed while the provider returned the list.
	current, err := f.channelService.entFromContext(ctx).Channel.Get(ctx, *input.ChannelID)
	if err != nil || !input.ExpectedUpdatedAt.Equal(current.UpdatedAt) {
		return staleCatalogPreview(), nil
	}
	return result, nil
}

func staleCatalogPreview() *FetchModelsResult {
	return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr("channel_preview_changed")}
}

//nolint:maintidx // Handles every channel type in one pass and is hard to split.
func (f *ModelFetcher) fetchModels(ctx context.Context, input FetchModelsInput, mode modelFetchMode) (*FetchModelsResult, error) {
	if input.ChannelType == channel.TypeVolcengine.String() {
		return &FetchModelsResult{Models: []ModelIdentify{}}, nil
	}

	var savedChannel *ent.Channel
	if input.ChannelID != nil {
		ch, err := f.channelService.entFromContext(ctx).Channel.Get(ctx, *input.ChannelID)
		if err != nil {
			return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr("failed to get channel")}, nil
		}
		savedChannel = ch
	}

	var selectedKey string
	if input.ExpectedUpdatedAt != nil && (savedChannel == nil || !input.ExpectedUpdatedAt.Equal(savedChannel.UpdatedAt)) {
		return staleCatalogPreview(), nil
	}
	if input.SavedKeyIndex != nil {
		// A slot is meaningful only in the exact saved revision. Never
		// substitute the first key when the selected one is unavailable.
		if (mode != previewModels && mode != previewModelPrices) || input.ExpectedUpdatedAt == nil || savedChannel == nil || input.APIKey != nil {
			return staleCatalogPreview(), nil
		}
		selectedKey = savedProbeKey(savedChannel, *input.SavedKeyIndex)
		if selectedKey == "" {
			return staleCatalogPreview(), nil
		}
	}

	proxy, err := modelCatalogProxy(input.Proxy, savedChannel)
	if err != nil {
		return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr(err.Error())}, nil
	}
	if proxy != nil {
		// All catalog branches, including token refresh and provider defaults,
		// use the same per-request client. Never mutate the shared fetcher.
		f = f.withCatalogProxy(proxy)
		defer f.httpClient.CloseIdleConnections()
	}

	if input.ChannelType == channel.TypeAntigravity.String() {
		models, err := f.fetchAntigravityModels(ctx, input, savedChannel)
		if err != nil {
			return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr(err.Error())}, nil
		}
		return &FetchModelsResult{Models: models}, nil
	}

	if input.ChannelType == channel.TypeCline.String() {
		models, fallback := f.fetchClineRecommendedModels(ctx, f.httpClient)
		return &FetchModelsResult{Models: models, Fallback: fallback}, nil
	}

	if result, ok := f.tryReturnDefaultModels(ctx, input.ChannelType); ok {
		return result, nil
	}

	var (
		apiKey            string
		headerOverrideOps []objects.OverrideOperation
		codexChannel      *ent.Channel
	)

	if input.APIKey != nil && *input.APIKey != "" {
		apiKey = *input.APIKey
	}

	if ch := savedChannel; ch != nil {
		matchesChannel := fetchModelsInputMatchesChannel(input, ch)
		savedEndpoint := matchesChannel || fetchModelsInputMatchesOpenAIRealtime(input, ch)
		// An HTTP forward proxy can read the entire request to a cleartext
		// endpoint. A newly selected proxy may only see fresh draft credentials.
		exposesHeaders := catalogProxyExposesSavedHeaders(input, proxy, ch)
		if apiKey == "" && (!savedEndpoint || exposesHeaders) {
			return &FetchModelsResult{
				Models: []ModelIdentify{},
				Error:  lo.ToPtr("API key is required when channel type, base URL or cleartext proxy is changed"),
			}, nil
		}
		if ch.Type == channel.TypeClaudecode && apiKey == "" &&
			ch.Credentials.IsOAuth() && matchesChannel {
			return f.claudeCodeCatalog(ctx, input, "", ch, mode), nil
		}

		if matchesChannel && ch.Type != channel.TypeClaudecode && ch.Credentials.IsOAuth() && (ch.Type != channel.TypeCodex || apiKey == "") {
			if ch.Type == channel.TypeCodex && codex.SupportsModelCatalog(ch.BaseURL) {
				codexChannel = ch
			} else if models := f.getDefaultModelsByType(ctx, ch.Type); models != nil {
				return staticModelResult(models, ch.Type, codexCatalogUnsupportedURL), nil
			}
		}

		if apiKey == "" {
			if selectedKey != "" {
				apiKey = selectedKey
			} else if ch.Credentials.IsOAuth() {
				apiKey = ch.Credentials.APIKey
			} else {
				// Never use a disabled key for a saved channel's catalog.
				enabled := ch.Credentials.GetEnabledAPIKeys(ch.DisabledAPIKeys)
				for _, key := range enabled {
					if _, bound := ch.Credentials.VertexAPIKey(key); !bound || ch.Type == channel.TypeGeminiVertex {
						apiKey = key
						break
					}
				}
				if apiKey == "" && len(ch.Credentials.GetAllAPIKeys()) > 0 && len(ch.Credentials.VertexServiceAccounts) == 0 {
					return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr("No enabled API key available")}, nil
				}
			}
			input.ChannelType = ch.Type.String()
			if matchesChannel {
				input.BaseURL = ch.BaseURL
			}
		}

		if ch.Type == channel.TypeGeminiVertex {
			if credential, ok := ch.Credentials.VertexAPIKey(apiKey); ok {
				if input.ProjectID == nil || strings.TrimSpace(*input.ProjectID) == "" {
					input.ProjectID = lo.ToPtr(credential.ProjectID)
				}
				if input.Region == nil || strings.TrimSpace(*input.Region) == "" {
					input.Region = lo.ToPtr(credential.Region)
				}
			}
		}

		// Header overrides can contain secrets under arbitrary names. A draft
		// key for a new destination does not authorize copying saved headers.
		if !exposesHeaders && (mode != previewModels || matchesChannel) {
			headerOverrideOps = channelHeaderOverrideOperations(ch)
		}
	}

	channelType := channel.Type(input.ChannelType)
	if channelType == channel.TypeClaudecode {
		if apiKey == "" {
			return claudeCodePreset(catalogNoCredentials), nil
		}
		if isClaudeCodeCatalogCredential(apiKey) {
			return f.claudeCodeCatalog(ctx, input, apiKey, savedChannel, mode), nil
		}
	}
	thirdPartyCodexCatalog := channelType == channel.TypeCodex && codexChannel == nil && !isOAuthJSON(apiKey)

	if apiKey == "" && codexChannel == nil {
		if isQiniuChannelType(channelType) {
			return &FetchModelsResult{
				Models: qiniuFallbackModels,
			}, nil
		}
		if isOfficialOnlyType(channelType) {
			if models := f.getDefaultModelsByType(ctx, channelType); models != nil {
				return staticModelResult(models, channelType, codexCatalogNoCredentials), nil
			}
		}
		return &FetchModelsResult{
			Models: []ModelIdentify{},
			Error:  lo.ToPtr("API key is required"),
		}, nil
	}

	if codexChannel == nil && isOAuthJSON(apiKey) {
		if channelType == channel.TypeCodex && codex.SupportsModelCatalog(input.BaseURL) {
			codexChannel = &ent.Channel{
				Type: channelType, BaseURL: input.BaseURL,
				Credentials: objects.ChannelCredentials{APIKey: apiKey},
			}
		} else if models := f.getDefaultModelsByType(ctx, channelType); models != nil {
			return staticModelResult(models, channelType, codexCatalogUnsupportedURL), nil
		}
	}

	// Validate channel type
	if err := channel.TypeValidator(channelType); err != nil {
		return &FetchModelsResult{
			Models: []ModelIdentify{},
			Error:  lo.ToPtr(fmt.Sprintf("invalid channel type: %v", err)),
		}, nil
	}
	if isCommandCodeChannelType(channelType) {
		if err := validateCommandCodeBaseURL(input.BaseURL); err != nil {
			return &FetchModelsResult{
				Models: []ModelIdentify{},
				Error:  lo.ToPtr(err.Error()),
			}, nil
		}
	}

	modelsURL, authHeaders := f.prepareModelsEndpointWithVertexBinding(channelType, input.BaseURL, input.ProjectID, input.Region)

	// GitHub Copilot uses cached provider conf instead of API endpoint
	if channelType == channel.TypeGithubCopilot {
		models := f.fetchCopilotModels(ctx)
		if models == nil {
			return &FetchModelsResult{
				Models: []ModelIdentify{},
				Error:  lo.ToPtr("failed to fetch copilot models"),
			}, nil
		}
		return &FetchModelsResult{
			Models: models,
			Error:  nil,
		}, nil
	}

	req := &httpclient.Request{
		Method:  http.MethodGet,
		URL:     modelsURL,
		Headers: authHeaders,
	}
	httpClient := f.httpClient
	if codexChannel != nil || thirdPartyCodexCatalog || len(headerOverrideOps) > 0 {
		httpClient = httpClient.WithRejectRedirects()
	} else if isCommandCodeChannelType(channelType) {
		httpClient = httpClient.WithRejectHTTPSDowngrade()
	}

	var catalogBaseURL string
	if thirdPartyCodexCatalog {
		catalogBaseURL = httpModelsBaseURL(input.BaseURL)
		parsedCatalogURL, err := url.Parse(strings.TrimRight(catalogBaseURL, "/#"))
		if err != nil || (parsedCatalogURL.Scheme != "http" && parsedCatalogURL.Scheme != "https") || parsedCatalogURL.Host == "" {
			return &FetchModelsResult{
				Models: []ModelIdentify{},
				Error:  lo.ToPtr("failed to prepare Codex models request: Codex catalog URL must use HTTP or HTTPS"),
			}, nil
		}
	}

	var catalogVersion *CodexCatalogVersion
	if codexChannel != nil || thirdPartyCodexCatalog {
		// The global npm refresh uses the environment transport and updates
		// shared state. Other routes must use the cached or built-in version.
		if (proxy == nil || proxy.Type == httpclient.ProxyTypeEnvironment) &&
			mode != syncModelsPeriodically && mode != previewModelPrices && f.channelService != nil {
			f.channelService.refreshCodexRelease(ctx)
		}
		version := f.channelService.resolveCodexClientVersion(headerOverrideOps)
		catalogVersion = &version
	}
	parse := func(body []byte) ([]ModelIdentify, error) {
		return f.parseModelsResponse(channelType, body)
	}
	if codexChannel != nil {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(ctx, 15*time.Second)
		defer cancel()
		var err error
		req, err = f.prepareCodexModelsRequest(ctx, codexChannel, httpClient, catalogVersion.Version)
		if err != nil {
			return &FetchModelsResult{Models: f.getDefaultModelsByType(ctx, channel.TypeCodex), Fallback: true}, nil
		}
		parse = parseCodexModels
	} else if thirdPartyCodexCatalog {
		var err error
		req, err = codex.ModelsRequest(ctx, oauth.NewAPIKeyTokenProvider(func(context.Context) string {
			return apiKey
		}), catalogBaseURL, catalogVersion.Version)
		if err != nil {
			return &FetchModelsResult{Models: []ModelIdentify{}, Error: lo.ToPtr("failed to prepare Codex models request")}, nil
		}
		parse = parseThirdPartyCodexModels
	} else if isCommandCodeChannelType(channelType) {
		// Command Code authenticates with a Bearer API key, never X-Api-Key.
		req.Headers.Set("Authorization", "Bearer "+apiKey)
	} else if channelType.UsesAnthropicModelAPI() {
		req.Headers.Set("X-Api-Key", apiKey)
	} else if channelType.IsGemini() {
		req.Headers.Set("X-Goog-Api-Key", apiKey)
	} else {
		req.Headers.Set("Authorization", "Bearer "+apiKey)
	}

	if req.Headers == nil {
		req.Headers = make(http.Header)
	}
	// Channel header overrides win over the standard auth headers, matching the
	// chat/completion path.
	ApplyModelFetchHeaderOverrides(req.Headers, headerOverrideOps)
	// The transport alone owns proxy authentication.
	req.Headers.Del("Proxy-Authorization")
	if catalogVersion != nil {
		// Keep the query and version header aligned, including after copy or rename.
		// A deleted header remains absent.
		if _, ok := req.Headers["Version"]; ok {
			req.Headers.Set("Version", catalogVersion.Version)
		}
	}

	if channelType.IsGemini() {
		models, err := f.fetchGeminiModels(ctx, httpClient, req)
		if err != nil {
			return &FetchModelsResult{
				Models: []ModelIdentify{},
				Error:  lo.ToPtr("failed to fetch models: " + catalogRequestError(err)),
			}, nil
		}

		return &FetchModelsResult{
			Models: lo.Uniq(models),
			Error:  nil,
		}, nil
	}

	do := httpClient.Do
	var priceAuthRequired bool
	if mode == previewModelPrices {
		if channelType.UsesAnthropicModelAPI() {
			// Compatible relays can publish the same price fields in their
			// Anthropic data array. This is only used for manual previews.
			parse = func(body []byte) ([]ModelIdentify, error) {
				return f.parseModelsResponse(channel.TypeOpenai, body)
			}
		}
		do = func(ctx context.Context, req *httpclient.Request) (*httpclient.Response, error) {
			saved, err := url.Parse(httpModelsBaseURL(input.BaseURL))
			if err != nil || saved.Hostname() == "" || saved.User != nil {
				return nil, fmt.Errorf("invalid catalog base")
			}
			target, err := url.Parse(req.URL)
			if err != nil || target.User != nil || !strings.EqualFold(saved.Host, target.Host) ||
				!strings.EqualFold(saved.Scheme, target.Scheme) || selectedKey != "" && !hasProbeKey(req.Headers, selectedKey) {
				return nil, fmt.Errorf("catalog route or key changed")
			}
			response, err := readPriceCatalog(ctx, httpClient, req)
			priceAuthRequired = err == nil && (response.StatusCode == http.StatusUnauthorized || response.StatusCode == http.StatusForbidden)
			return response, err
		}
	}
	execute := do
	if channelType.UsesAnthropicModelAPI() && !isCommandCodeChannelType(channelType) {
		execute = func(ctx context.Context, req *httpclient.Request) (*httpclient.Response, error) {
			resp, err := do(ctx, req)
			if err != nil || resp.StatusCode != http.StatusOK {
				req.Headers.Del("X-Api-Key")
				req.Headers.Set("Authorization", "Bearer "+apiKey)
				return do(ctx, req)
			}
			return resp, nil
		}
	}
	models, err := fetchModels(ctx, req, execute, parse)
	if err != nil {
		if priceAuthRequired {
			return nil, errPriceCatalogAuth
		}
		if codexChannel != nil {
			return &FetchModelsResult{Models: f.getDefaultModelsByType(ctx, channel.TypeCodex), Fallback: true}, nil
		}
		if isQiniuChannelType(channelType) {
			return &FetchModelsResult{
				Models: qiniuFallbackModels,
			}, nil
		}
		return &FetchModelsResult{
			Models: []ModelIdentify{},
			Error:  lo.ToPtr("failed to fetch models: " + catalogRequestError(err)),
		}, nil
	}

	if isCommandCodeChannelType(channelType) {
		models = filterCommandCodeModels(channelType, models)
	}

	return &FetchModelsResult{
		Models:              models,
		Error:               nil,
		CodexCatalogVersion: catalogVersion,
	}, nil
}

func fetchModels(
	ctx context.Context,
	req *httpclient.Request,
	execute func(context.Context, *httpclient.Request) (*httpclient.Response, error),
	parse func([]byte) ([]ModelIdentify, error),
) ([]ModelIdentify, error) {
	resp, err := execute(ctx, req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("unexpected status: %d", resp.StatusCode)
	}
	models, err := parse(resp.Body)
	if err != nil {
		return nil, fmt.Errorf("failed to parse models response: %w", err)
	}
	return lo.Uniq(models), nil
}

func (f *ModelFetcher) prepareCodexModelsRequest(ctx context.Context, ch *ent.Channel, client *httpclient.HttpClient, version string) (*httpclient.Request, error) {
	creds, err := ch.Credentials.ResolveOAuthCredentials()
	if err != nil {
		return nil, err
	}
	params := codex.TokenProviderParams{Credentials: creds, HTTPClient: client}
	if ch.ID != 0 {
		params.OnRefreshed = f.channelService.onTokenRefreshed(ch)
	}
	return codex.ModelsRequest(ctx, codex.NewTokenProvider(params), ch.BaseURL, version)
}

func parseCodexModels(body []byte) ([]ModelIdentify, error) {
	ids, err := codex.ParseModelCatalog(body)
	if err != nil {
		return nil, err
	}
	return lo.Map(ids, func(id string, _ int) ModelIdentify { return ModelIdentify{ID: id} }), nil
}

func parseThirdPartyCodexModels(body []byte) ([]ModelIdentify, error) {
	ids, err := codex.ParseThirdPartyModelCatalog(body)
	if err != nil {
		return nil, err
	}
	prices := thirdPartyCodexPrices(body)
	return lo.Map(ids, func(id string, _ int) ModelIdentify {
		return ModelIdentify{ID: id, Pricing: prices[id]}
	}), nil
}

type geminiListModelsResponse struct {
	Models        []GeminiModelResponse `json:"models"`
	NextPageToken string                `json:"nextPageToken"`
}

func (f *ModelFetcher) fetchGeminiModels(ctx context.Context, httpClient *httpclient.HttpClient, req *httpclient.Request) ([]ModelIdentify, error) {
	const maxPages = 50
	const pageSize = 1000

	allModels := make([]ModelIdentify, 0, 128)
	pageToken := ""
	seenTokens := make(map[string]struct{}, 8)

	for i := 0; i < maxPages; i++ {
		pageURL, err := withGeminiModelsPagination(req.URL, pageSize, pageToken)
		if err != nil {
			return nil, err
		}

		req.URL = pageURL

		resp, err := httpClient.Do(ctx, req)
		if err != nil {
			return nil, err
		}

		if resp.StatusCode != http.StatusOK {
			return nil, fmt.Errorf("unexpected status: %s", resp.RawResponse.Status)
		}

		var page geminiListModelsResponse
		if err := json.Unmarshal(resp.Body, &page); err != nil {
			models, parseErr := f.parseModelsResponse(channel.TypeGemini, resp.Body)
			if parseErr != nil {
				return nil, fmt.Errorf("failed to parse models response: paginated unmarshal: %w; fallback parse: %w", err, parseErr)
			}
			allModels = append(allModels, models...)
			return allModels, nil
		}

		for _, model := range page.Models {
			allModels = append(allModels, ModelIdentify{
				ID: strings.TrimPrefix(model.Name, "models/"),
			})
		}

		if page.NextPageToken == "" {
			return allModels, nil
		}

		if _, ok := seenTokens[page.NextPageToken]; ok {
			return allModels, nil
		}

		seenTokens[page.NextPageToken] = struct{}{}
		pageToken = page.NextPageToken
	}

	return allModels, nil
}

func withGeminiModelsPagination(modelsURL string, pageSize int, pageToken string) (string, error) {
	parsed, err := url.Parse(modelsURL)
	if err != nil {
		return "", err
	}

	query := parsed.Query()
	if pageSize > 0 {
		query.Set("pageSize", strconv.Itoa(pageSize))
	}
	if pageToken != "" {
		query.Set("pageToken", pageToken)
	} else {
		query.Del("pageToken")
	}

	parsed.RawQuery = query.Encode()
	return parsed.String(), nil
}

// prepareModelsEndpoint returns the models endpoint URL and auth headers for the given channel type.
func (f *ModelFetcher) prepareModelsEndpoint(channelType channel.Type, baseURL string) (string, http.Header) {
	return f.prepareModelsEndpointWithVertexBinding(channelType, baseURL, nil, nil)
}

func (f *ModelFetcher) prepareModelsEndpointWithVertexBinding(channelType channel.Type, baseURL string, projectID, region *string) (string, http.Header) {
	headers := make(http.Header)

	baseURL = strings.TrimSuffix(baseURL, "/")

	useRawURL := false

	if before, ok := strings.CutSuffix(baseURL, "#"); ok {
		baseURL = before
		useRawURL = true
	}

	baseURL = httpModelsBaseURL(baseURL)

	switch {
	case channelType.IsAnthropic() || channelType == channel.TypeClaudecode:
		headers.Set("Anthropic-Version", "2023-06-01")

		baseURL = strings.TrimSuffix(baseURL, "/anthropic")
		baseURL = strings.TrimSuffix(baseURL, "/claude")

		if useRawURL {
			return baseURL + "/models", headers
		}

		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v1/models", headers
	case channelType == channel.TypeZhipuAnthropic || channelType == channel.TypeZaiAnthropic:
		if useRawURL {
			return baseURL + "/models", headers
		}

		baseURL = strings.TrimSuffix(baseURL, "/anthropic")

		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/paas/v4/models", headers
	case channelType == channel.TypeZai || channelType == channel.TypeZhipu:
		if useRawURL {
			return baseURL + "/models", headers
		}

		baseURL = strings.TrimSuffix(baseURL, "/v4")

		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v4/models", headers
	case channelType == channel.TypeDoubao || channelType == channel.TypeVolcengine:
		baseURL = strings.TrimSuffix(baseURL, "/v3")

		return baseURL + "/v3/models", headers
	case channelType == channel.TypeDoubaoAnthropic:
		baseURL = strings.TrimSuffix(baseURL, "/compatible")

		return baseURL + "/v3/models", headers
	case isCommandCodeChannelType(channelType):
		baseURL = strings.TrimSuffix(baseURL, "/anthropic")
		baseURL = strings.TrimSuffix(baseURL, "/claude")

		if useRawURL {
			return baseURL + "/models", headers
		}

		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v1/models", headers
	case channelType.IsAnthropicLike():
		baseURL = strings.TrimSuffix(baseURL, "/anthropic")
		baseURL = strings.TrimSuffix(baseURL, "/claude")

		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v1/models", headers
	case channelType == channel.TypeGeminiVertex:
		if projectID != nil && region != nil {
			project := strings.TrimSpace(*projectID)
			location := strings.TrimSpace(*region)
			if project != "" && location != "" {
				return fmt.Sprintf("%s/projects/%s/locations/%s/publishers/google/models", baseURL, url.PathEscape(project), url.PathEscape(location)), headers
			}
		}
		if strings.HasSuffix(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v1/models", headers
	case channelType.IsGemini():
		if useRawURL || strings.Contains(baseURL, "/v1") {
			return strings.TrimRight(baseURL, "/") + "/models", headers
		}

		return baseURL + "/v1beta/models", headers
	case channelType == channel.TypeGithub:
		// GitHub Models uses a separate catalog endpoint
		return "https://models.github.ai/catalog/models", headers
	case channelType == channel.TypeGithubCopilot:
		// GitHub Copilot models are fetched from cached provider conf, not via API endpoint
		// Return empty URL to indicate no direct model API - use fetchCopilotModels instead
		return "", headers
	default:
		if channelType == channel.TypeMistralVibe {
			headers.Set("User-Agent", mistralvibe.DefaultUserAgent)
		}
		if useRawURL {
			return baseURL + "/models", headers
		}

		if strings.Contains(baseURL, "/v1") {
			return baseURL + "/models", headers
		}

		return baseURL + "/v1/models", headers
	}
}

// httpModelsBaseURL converts a channel's WebSocket endpoint to the matching
// HTTP endpoint used by the provider's model listing API.
func httpModelsBaseURL(baseURL string) string {
	parsed, err := url.Parse(baseURL)
	if err != nil {
		return baseURL
	}

	switch parsed.Scheme {
	case "ws":
		parsed.Scheme = "http"
	case "wss":
		parsed.Scheme = "https"
	}

	return parsed.String()
}

type GeminiModelResponse struct {
	Name        string `json:"name"`
	BaseModelID string `json:"baseModelId"`
	Version     string `json:"version"`
	DisplayName string `json:"displayName"`
	Description string `json:"description"`
}

type commonModelsResponse struct {
	endpointPriceTerms
	Data   []json.RawMessage     `json:"data"`
	Models []GeminiModelResponse `json:"models"`
}

var jsonArrayRegex = regexp.MustCompile(`\[[^\]]*\]`)

// ExtractJSONArray uses regex to extract JSON array from body and unmarshal to target.
func ExtractJSONArray(body []byte, target any) error {
	matches := jsonArrayRegex.FindAll(body, -1)
	if len(matches) == 0 {
		return fmt.Errorf("no JSON array found in response")
	}

	for _, match := range matches {
		if err := json.Unmarshal(match, target); err == nil {
			return nil
		}
	}

	return fmt.Errorf("failed to unmarshal any JSON array")
}

// parseModelsResponse parses the models response from the provider API.
func (f *ModelFetcher) parseModelsResponse(channelType channel.Type, body []byte) ([]ModelIdentify, error) {
	response, err := extractRawModelResponse(body)
	if err != nil {
		return nil, err
	}

	rawItems, geminiModels := response.Data, response.Models
	models := make([]ModelIdentify, 0, len(rawItems)+len(geminiModels))
	for _, rawItem := range rawItems {
		var model struct {
			ID string `json:"id"`
		}
		if err := json.Unmarshal(rawItem, &model); err != nil {
			return nil, fmt.Errorf("failed to parse model: %w", err)
		}
		models = append(models, ModelIdentify{ID: model.ID})
	}

	for _, model := range geminiModels {
		// remove "models/" prefix for gemini.
		models = append(models, ModelIdentify{ID: strings.TrimPrefix(model.Name, "models/")})
	}

	if supportsEndpointPricing(channelType) {
		prices := extractModelPricingFromRawItems(response, models[:len(rawItems)])
		for i := range models {
			models[i].Pricing = prices[models[i].ID]
		}
	}

	return models, nil
}
