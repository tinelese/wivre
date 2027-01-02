package biz

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/transformer/openai/codex"
)

// detectableEndpointAPIFormats is the ordered set of protocol surfaces the
// endpoint detector probes. Only these three formats are auto-detected: if a
// channel speaks all of them it can relay virtually every client protocol
// without lossy transformations.
var detectableEndpointAPIFormats = []string{
	llm.APIFormatOpenAIChatCompletion.String(),
	llm.APIFormatOpenAIResponse.String(),
	llm.APIFormatAnthropicMessage.String(),
}

// endpointDetectTimeout bounds each upstream probe so a slow or hanging
// provider cannot stall the whole detection request.
const endpointDetectTimeout = 20 * time.Second

// Detection outcome reasons. They are stable values consumed by the frontend
// to explain why a protocol was or was not marked as supported.
const (
	endpointDetectReasonSupported   = "supported"
	endpointDetectReasonNotFound    = "not_found"
	endpointDetectReasonAuthError   = "auth_error"
	endpointDetectReasonRateLimited = "rate_limited"
	endpointDetectReasonServerError = "server_error"
	endpointDetectReasonUnreachable = "unreachable"
	endpointDetectReasonInvalid     = "invalid_request"
)

// DetectChannelEndpointsInput is the input for automatic endpoint detection.
type DetectChannelEndpointsInput struct {
	ChannelID objects.GUID `json:"channelID"`
	// Model optionally pins the model used for the probe. When empty the
	// channel default test model (or first supported model) is used.
	Model *string `json:"model,omitempty"`
}

// DetectedChannelEndpoint reports the detection outcome for a single protocol.
type DetectedChannelEndpoint struct {
	APIFormat  string `json:"apiFormat"`
	Supported  bool   `json:"supported"`
	StatusCode int    `json:"statusCode"`
	Reason     string `json:"reason"`
}

// DetectChannelEndpointsPayload is the result of automatic endpoint detection.
type DetectChannelEndpointsPayload struct {
	Endpoints []DetectedChannelEndpoint `json:"endpoints"`
}

// DetectChannelEndpoints probes the channel upstream for the three supported
// relay protocols (chat completions, responses and messages) and reports which
// ones the upstream actually exposes. It never mutates the channel; callers
// decide whether to persist the detected endpoints.
func (svc *ChannelService) DetectChannelEndpoints(
	ctx context.Context,
	input DetectChannelEndpointsInput,
) (*DetectChannelEndpointsPayload, error) {
	return svc.DetectChannelEndpointsWithPolicy(ctx, input, nil)
}

// DetectChannelEndpointsWithPolicy uses the same bounded HTTP dispatch and
// channel overrides as per-key probes. Only discovery may build a missing
// protocol on the saved base.
func (svc *ChannelService) DetectChannelEndpointsWithPolicy(ctx context.Context, input DetectChannelEndpointsInput, policy ChannelProbePolicy) (*DetectChannelEndpointsPayload, error) {
	if err := authz.RequireScope(ctx, scopes.ScopeWriteChannels); err != nil {
		return nil, err
	}
	db := svc.entFromContext(ctx)
	entity, err := authz.RunAsHost(ctx, db, "channel-endpoint-probe", func(host context.Context) (*ent.Channel, error) {
		return db.Channel.Get(host, input.ChannelID.ID)
	})
	if err != nil {
		return nil, fmt.Errorf("channel not found: %w", err)
	}

	if entity.Status == channel.StatusArchived || entity.Settings != nil && entity.Settings.Realtime != nil && entity.Settings.Realtime.Enabled {
		return nil, errors.New("this channel cannot run HTTP protocol checks")
	}

	var key string
	if len(entity.Credentials.GetAllAPIKeys()) != 0 && !entity.Credentials.IsOAuth() && entity.Type != channel.TypeGeminiVertex {
		key = svc.selectProbeKey(ctx, entity, nil)
		if key == "" {
			return nil, errors.New("no enabled key for endpoint detection")
		}
	}
	release, ok := reserveProbe(key)
	if !ok {
		return nil, errors.New("channel measurement in progress")
	}
	defer release()
	ch, err := svc.buildChannelWithOutbounds(entity, key)
	if err != nil {
		// A malformed explicit endpoint must not redirect an authenticated
		// request to an unrelated default URL.
		return nil, errors.New("invalid channel endpoint configuration")
	}
	defer svc.cleanupSwappedChannels([]*Channel{ch})
	model := resolveEndpointDetectModel(entity, input.Model)
	plan := probePlan{policy: policy, originalModel: model}
	if entry, ok := ch.GetModelEntries()[model]; ok {
		model = entry.ActualModel
	}

	results := make([]DetectedChannelEndpoint, len(detectableEndpointAPIFormats))
	var wg sync.WaitGroup

	for i, apiFormat := range detectableEndpointAPIFormats {
		wg.Add(1)

		go func(index int, format string) {
			defer wg.Done()
			defer func() {
				if recovered := recover(); recovered != nil {
					results[index] = DetectedChannelEndpoint{APIFormat: format, Reason: endpointDetectReasonUnreachable}
					log.Error(ctx, "endpoint detection: probe panicked",
						log.Int("channel_id", entity.ID),
						log.String("api_format", format),
						log.Any("panic", recovered))
				}
			}()

			results[index] = svc.detectChannelEndpoint(ctx, entity, ch, format, model, plan)
		}(i, apiFormat)
	}

	wg.Wait()

	return &DetectChannelEndpointsPayload{Endpoints: results}, nil
}

// detectChannelEndpoint probes a single api_format and classifies the result.
// A route is considered supported unless the upstream clearly reports that the
// path does not exist (404/405) or cannot be reached at all.
func (svc *ChannelService) detectChannelEndpoint(
	ctx context.Context,
	entity *ent.Channel,
	ch *Channel,
	apiFormat string,
	model string,
	plan probePlan,
) DetectedChannelEndpoint {
	result := DetectedChannelEndpoint{
		APIFormat: apiFormat,
		Reason:    endpointDetectReasonUnreachable,
	}

	// Reuse the outbound the channel already has for this format when present:
	// it carries the channel type's real platform, auth scheme, base URL and
	// path. Only fall back to a generic transformer for formats the channel does
	// not expose yet, which is exactly what detection is trying to discover.
	outbound := ch.Outbounds[apiFormat]
	if outbound == nil {
		var err error

		outbound, err = svc.buildNonDefaultEndpointOutbound(entity, ch, objects.ChannelEndpoint{APIFormat: apiFormat})
		if err != nil {
			log.Debug(ctx, "endpoint detection: cannot build outbound",
				log.String("channel", entity.Name),
				log.String("api_format", apiFormat),
				log.Cause(err))
			result.Reason = endpointDetectReasonInvalid

			return result
		}
		if closer, ok := outbound.(stoppableOutbound); ok {
			defer closer.Stop()
		}
	}

	probeCtx, cancel := context.WithTimeout(billingProbeContext{ctx}, endpointDetectTimeout)
	defer cancel()

	_, relay := outbound.(*codex.OutboundTransformer)
	if outbound.APIFormat() == llm.APIFormatOpenAIResponseWebSocket || relay && entity.Credentials.IsOAuth() {
		result.Reason = endpointDetectReasonInvalid
		return result
	}
	prepared, reason := plan.boundedMeasurement(probeCtx, ch, outbound, model, false)
	if reason != "" {
		result.Reason = endpointDetectReasonInvalid
		return result
	}
	resp, err := sendProbe(probeCtx, ch, prepared.request, 1<<20)
	if err != nil {
		return result
	}
	result.StatusCode = resp.StatusCode
	if resp.StatusCode >= 200 && resp.StatusCode < 300 {
		result.Supported = true
		result.Reason = endpointDetectReasonSupported
		return result
	}
	if resp.StatusCode < 400 {
		return result
	}

	switch {
	case resp.StatusCode == http.StatusNotFound || resp.StatusCode == http.StatusMethodNotAllowed:
		result.Reason = endpointDetectReasonNotFound
	case resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden:
		result.Reason = endpointDetectReasonAuthError
	case resp.StatusCode == http.StatusTooManyRequests:
		result.Supported = true
		result.Reason = endpointDetectReasonRateLimited
	case resp.StatusCode >= http.StatusInternalServerError:
		result.Reason = endpointDetectReasonServerError
	default:
		// Any other client error (400/422/...) means the route exists and the
		// upstream rejected the probe payload, so the protocol is available.
		result.Supported = true
		result.Reason = endpointDetectReasonSupported
	}

	return result
}

// buildEndpointDetectRequest builds a minimal, cheap probe request. The model is
// always sent even when empty so upstreams that validate the field still reply
// with a route-level 4xx instead of a routing 404.
func buildEndpointDetectRequest(model string) *llm.Request {
	return &llm.Request{
		Model:               model,
		Messages:            []llm.Message{{Role: "user", Content: llm.MessageContent{Content: lo.ToPtr("ping")}}},
		MaxCompletionTokens: lo.ToPtr(int64(1)),
		Stream:              lo.ToPtr(false),
	}
}

// resolveEndpointDetectModel picks the model used for probing, preferring an
// explicit request, then the channel default test model, then the first
// supported model.
func resolveEndpointDetectModel(entity *ent.Channel, requested *string) string {
	if requested != nil {
		if model := strings.TrimSpace(*requested); model != "" {
			return model
		}
	}

	if model := strings.TrimSpace(entity.DefaultTestModel); model != "" {
		return model
	}

	for _, model := range entity.SupportedModels {
		if trimmed := strings.TrimSpace(model); trimmed != "" {
			return trimmed
		}
	}

	return ""
}
