package orchestrator

import (
	"context"
	"net/http"
	"slices"

	"github.com/samber/lo"

	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

// ChannelProbePolicy shares the chat selector and request middlewares with
// single-channel checks. Probes never enter the retry, failover or log path.
type ChannelProbePolicy struct{}

func (processor *TestChannelOrchestrator) DetectChannelEndpoints(ctx context.Context, input biz.DetectChannelEndpointsInput) (*biz.DetectChannelEndpointsPayload, error) {
	return processor.channelService.DetectChannelEndpointsWithPolicy(ctx, input, ChannelProbePolicy{})
}

func (ChannelProbePolicy) SelectProbeFormat(ctx context.Context, ch *biz.Channel, entry biz.ChannelModelEntry, requested llm.APIFormat) llm.APIFormat {
	if !allowsChannelModelForRequest(ch, entry, llm.RequestTypeChat) {
		return ""
	}
	endpoints, forced := applyForcedAPIFormatsForRequest(ctx, ch, []biz.ChannelModelEntry{entry}, entry.RequestModel, llm.RequestTypeChat, ch.ResolveEndpoints())
	// A probe can only open an HTTP resource. In particular, don't silently
	// turn a WebSocket-only model binding into a request to a default path.
	endpoints = slices.DeleteFunc(endpoints, func(ep objects.ChannelEndpoint) bool {
		return ep.APIFormat == llm.APIFormatOpenAIResponseWebSocket.String() ||
			ep.Transport == objects.ChannelEndpointTransportWebSocket
	})
	req := &llm.Request{Model: entry.RequestModel, APIFormat: requested, RequestType: llm.RequestTypeChat}
	selected := selectEndpointAPIFormat(ctx, ch, endpoints, req, forced, entry.ActualModel)
	if requested != "" && selected != requested.String() {
		return ""
	}
	return llm.APIFormat(selected)
}

func (ChannelProbePolicy) PrepareProbe(ch *biz.Channel, req *llm.Request) *llm.Request {
	req = applyTransformOptions(req, ch.Settings)
	req = applyReasoningEffortMapping(req, ch.Settings)
	if shouldForceStreamingForCandidate(&ChannelModelsCandidate{Channel: ch}, req) {
		req.Stream = lo.ToPtr(true)
		req.StreamOptions = &llm.StreamOptions{IncludeUsage: true}
	}
	return req
}

func (ChannelProbePolicy) ApplyProbeOverrides(ctx context.Context, ch *biz.Channel, model string, req *llm.Request, raw *httpclient.Request) error {
	out := &PersistentOutboundTransformer{state: &PersistenceState{
		OriginalModel:    model,
		LlmRequest:       req,
		CurrentCandidate: &ChannelModelsCandidate{Channel: ch},
	}}
	// Only chat probes validate a final serialized token and tool budget.
	// Never let a general chat override increase a tool probe's fixed size.
	if req.RequestType == llm.RequestTypeChat && raw.Method == http.MethodPost {
		if _, err := applyOverrideRequestBody(out).OnOutboundRawRequest(ctx, raw); err != nil {
			return err
		}
	}
	_, err := applyOverrideRequestHeaders(out).OnOutboundRawRequest(ctx, raw)
	return err
}
