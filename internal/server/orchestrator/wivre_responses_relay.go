package orchestrator

import (
	"context"
	"crypto/sha256"
	"errors"
	"regexp"
	"strings"

	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/pipeline"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
)

// This specific relay envelope names no bad field. It does not authorize
// rewriting messages, IDs, tools, model options, or opaque provider data.
var wivreRelayRejection = regexp.MustCompile(`^Invalid request\. Please check your input parameters\. \[trace[_ ]id=([a-fA-F0-9]{32}) code= *30000\]$`)

func wivreRelayTrace(err error) string {
	code, message, param, bad := responsesBadRequestDetails(err)
	if !bad || code != "invalid_request_unclassified" || param != "" || len(message) > 160 {
		return ""
	}
	var kind string
	if raw, ok := errors.AsType[*httpclient.Error](err); ok {
		if !gjson.ValidBytes(raw.Body) {
			return ""
		}
		kind = gjson.GetBytes(raw.Body, "error.type").String()
	} else if parsed, ok := errors.AsType[*llm.ResponseError](err); ok {
		kind = parsed.Detail.Type
	}
	if kind != "" && kind != "invalid_request_error" {
		return ""
	}
	match := wivreRelayRejection.FindStringSubmatch(message)
	if match == nil {
		return ""
	}
	return match[1]
}

// Request-scoped only. The normal pipeline owns the pre-output boundary,
// retry budget, channel refresh, execution persistence and cancellation.
type wivreRelayAttempt struct {
	scope   responsesMetadataCapabilityKey
	format  string
	input   [sha256.Size]byte
	failure error
	pending bool
}

type wivreRelayMiddleware struct {
	pipeline.DummyMiddleware
	outbound *PersistentOutboundTransformer
}

func (m *wivreRelayMiddleware) Name() string { return "wivre-responses-relay" }

func (m *wivreRelayMiddleware) OnOutboundRawError(ctx context.Context, err error) {
	state := m.outbound.state
	ch := m.outbound.GetCurrentChannel()
	if state == nil || ch == nil || ch.Channel == nil || ctx.Err() != nil ||
		(ch.Type != channel.TypeCodex && ch.Type != channel.TypeOpenaiResponses && ch.Type != channel.TypeOpenai) {
		return
	}
	request := state.RawProviderRequest
	if request == nil || !responses.IsResponsesFormat(llm.APIFormat(request.APIFormat)) {
		return
	}
	trace := wivreRelayTrace(err)
	if trace == "" {
		return
	}
	if state.wivreRelay != nil {
		log.Warn(ctx, "Responses relay still rejected the request", log.Int("channel_id", ch.ID), log.String("upstream_trace_id", trace))
		return
	}
	attempt := &wivreRelayAttempt{failure: err}
	state.wivreRelay = attempt
	if raw, ok := errors.AsType[*httpclient.Error](err); ok && strings.EqualFold(strings.TrimSpace(raw.Headers.Get("X-Should-Retry")), "false") {
		return
	}
	if state.DeliveryAcknowledged || state.StreamCompleted || state.AccountingFinal || request.ResponsesStateless ||
		!wivreRelayCanReplay(request) {
		log.Warn(ctx, "Responses relay rejected input without an actionable parameter", log.Int("channel_id", ch.ID), log.String("upstream_trace_id", trace))
		return
	}
	attempt.scope = responsesMetadataKey(ch.ID, request)
	attempt.format = request.APIFormat
	attempt.input = sha256.Sum256([]byte(gjson.GetBytes(request.Body, "input").Raw))
	attempt.pending = true
	state.responsesRejectedStatusRetryChannel = ch.ID
	log.Info(ctx, "Responses relay rejected a full history before output, scheduling one stateless attempt",
		log.Int("channel_id", ch.ID), log.String("upstream_trace_id", trace))
}

func wivreRelayCanReplay(request *httpclient.Request) bool {
	if request.URL == "" || gjson.GetBytes(request.Body, "model").String() == "" ||
		gjson.GetBytes(request.Body, "background").Bool() || gjson.GetBytes(request.Body, "prompt").Exists() ||
		gjson.GetBytes(request.Body, "generate").Type == gjson.False {
		return false
	}
	if _, safe := responsesResourceHistorySupportsRecoveryWithAgents(request.Body, true); !safe {
		return false
	}
	// Only an explicit history can replace a socket delta. For HTTP require an
	// actual change to optional transport metadata. Never repeat a bare POST.
	hasHistory := false
	extra := request.Headers.Get(codexTurnStateHeader) != ""
	for _, item := range gjson.GetBytes(request.Body, "input").Array() {
		kind := item.Get("type").String()
		switch kind {
		case "compaction_trigger":
			return false
		case "agent_message", "function_call_output", "custom_tool_call_output":
			hasHistory = true
		case "message", "":
			hasHistory = hasHistory || item.Get("role").String() == "assistant"
		}
		extra = extra || (responsesInputSupportsInternalMetadata(kind) && item.Get("internal_chat_message_metadata_passthrough").Exists())
	}
	return hasHistory && (extra || request.APIFormat == string(llm.APIFormatOpenAIResponseWebSocket))
}

func (m *wivreRelayMiddleware) OnOutboundRawRequest(ctx context.Context, request *httpclient.Request) (*httpclient.Request, error) {
	state := m.outbound.state
	clean, err := withoutRelayToolPreludes(request)
	if err != nil {
		return nil, err
	}
	if clean != request {
		request = clean
		state.RawProviderRequest = clean
	}
	attempt := state.wivreRelay
	if attempt == nil || !attempt.pending {
		return request, nil
	}
	attempt.pending = false
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	ch := m.outbound.GetCurrentChannel()
	if request == nil || ch == nil || ch.Channel == nil || request.APIFormat != attempt.format ||
		responsesMetadataKey(ch.ID, request) != attempt.scope ||
		sha256.Sum256([]byte(gjson.GetBytes(request.Body, "input").Raw)) != attempt.input || !wivreRelayCanReplay(request) {
		return nil, attempt.failure
	}
	// This hint belongs only to the client. Do not persist a provider-wide
	// capability on an unclassified 400, even if the second attempt works.
	body, changed, err := stripResponsesRejectedStatus(request.Body, []responsesRejectedStatusRule{{
		index: -1, field: "internal_chat_message_metadata_passthrough",
	}})
	if err != nil {
		return nil, err
	}
	next := *request
	next.Headers = request.Headers.Clone()
	next.Headers.Del(codexTurnStateHeader)
	if changed {
		next.Body = body
		if len(request.JSONBody) > 0 {
			next.JSONBody = body
		}
		next.Headers.Del("Content-Length")
	}
	next.ResponsesStateless = true
	state.RawProviderRequest = &next
	return &next, nil
}
