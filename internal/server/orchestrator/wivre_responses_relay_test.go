package orchestrator

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestWivreRelayEnvelope(t *testing.T) {
	const trace = "abcdef0123456789abcdef0123456789"
	const message = "Invalid request. Please check your input parameters. [trace_id=" + trace + " code=30000]"
	failure := llm.ResponseError{StatusCode: 400, Detail: llm.ErrorDetail{
		Code: "invalid_request_unclassified", Type: "invalid_request_error", Message: message,
	}}
	require.Equal(t, trace, wivreRelayTrace(&failure))
	copy := failure
	copy.Detail.Message = strings.NewReplacer("trace_id=", "trace id=", "code=", "code= ").Replace(message)
	require.Equal(t, trace, wivreRelayTrace(&copy))
	for _, change := range []func(*llm.ResponseError){
		func(e *llm.ResponseError) { e.StatusCode = 401 },
		func(e *llm.ResponseError) { e.Detail.Code = "unknown_parameter" },
		func(e *llm.ResponseError) { e.Detail.Param = "input" },
		func(e *llm.ResponseError) { e.Detail.Type = "permission_error" },
		func(e *llm.ResponseError) { e.Detail.Message = "unexpected " + message },
		func(e *llm.ResponseError) { e.Detail.Message = strings.ReplaceAll(message, trace, "malformed") },
		func(e *llm.ResponseError) { e.Detail.Message = strings.ReplaceAll(message, "30000", "30001") },
		func(e *llm.ResponseError) { e.Detail.Message = "Invalid request. Please check your input parameters." },
	} {
		other := failure
		change(&other)
		require.Empty(t, wivreRelayTrace(&other))
	}
}

func TestWivreRelayReplayBoundary(t *testing.T) {
	const body = `{"model":"test","input":[{"type":"message","role":"user","content":"first"},{"role":"assistant","content":"second"},{"role":"user","content":"last"}]}`
	for _, tc := range []struct {
		name   string
		change func(*httpclient.Request)
	}{
		{"plain HTTP", func(r *httpclient.Request) { r.APIFormat = string(llm.APIFormatOpenAIResponse) }},
		{"unresolved reference", func(r *httpclient.Request) { r.Body = []byte(strings.Replace(body, `"model"`, `"previous_response_id":"exists","model"`, 1)) }},
		{"background", func(r *httpclient.Request) { r.Body = []byte(strings.Replace(body, `"model"`, `"background":true,"model"`, 1)) }},
		{"warmup", func(r *httpclient.Request) { r.Body = []byte(strings.Replace(body, `"model"`, `"generate":false,"model"`, 1)) }},
		{"item reference", func(r *httpclient.Request) { r.Body = []byte(strings.Replace(body, `"input":[`, `"input":[{"type":"item_reference","id":"server"},`, 1)) }},
		{"first turn", func(r *httpclient.Request) { r.Body = []byte(`{"model":"test","input":[{"role":"user","content":"first"}]}`) }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			req := &httpclient.Request{APIFormat: string(llm.APIFormatOpenAIResponseWebSocket), URL: "https://provider.example/responses", Body: []byte(body)}
			require.True(t, wivreRelayCanReplay(req))
			tc.change(req)
			require.False(t, wivreRelayCanReplay(req))
		})
	}
	for _, scenario := range []string{"normal", "canceled", "provider forbids", "delivered", "model changed", "key changed", "content changed"} {
		t.Run(scenario, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			failure := &httpclient.Error{StatusCode: 400, Body: []byte(`{"error":{"type":"invalid_request_error","code":"invalid_request_unclassified","message":"Invalid request. Please check your input parameters. [trace_id=abcdef0123456789abcdef0123456789 code=30000]"}}`)}
			request := &httpclient.Request{
				URL: "https://provider.example/responses", APIFormat: string(llm.APIFormatOpenAIResponse),
				Headers: http.Header{codexTurnStateHeader: {"stale"}, "Authorization": {"Bearer synthetic"}}, Body: []byte(body),
			}
			candidate := &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{ID: 57, Type: channel.TypeCodex}}}
			state := &PersistenceState{RawProviderRequest: request, CurrentCandidate: candidate, ChannelModelsCandidates: []*ChannelModelsCandidate{candidate, candidate}}
			_, outbound := NewPersistentTransformers(state, nil)
			m := &wivreRelayMiddleware{outbound: outbound}
			switch scenario {
			case "canceled":
				cancel()
			case "provider forbids":
				failure.Headers = http.Header{"X-Should-Retry": {"false"}}
			case "delivered":
				state.DeliveryAcknowledged = true
			}
			m.OnOutboundRawError(ctx, failure)
			switch scenario {
			case "canceled", "provider forbids", "delivered":
				require.Zero(t, state.responsesRejectedStatusRetryChannel)
				return
			}
			require.Equal(t, 57, state.responsesRejectedStatusRetryChannel)
			require.False(t, outbound.HasMoreChannels())
			retry := *request
			retry.Headers = request.Headers.Clone()
			switch scenario {
			case "key changed":
				retry.Headers.Set("Authorization", "Bearer rotated")
			case "content changed":
				retry.Body = []byte(strings.Replace(body, "first", "modified", 1))
			case "model changed":
				retry.Body = []byte(strings.Replace(body, "test", "alternative", 1))
			}
			result, err := m.OnOutboundRawRequest(ctx, &retry)
			if scenario != "normal" {
				require.ErrorIs(t, err, failure)
				return
			}
			require.NoError(t, err)
			require.Equal(t, "stale", request.Headers.Get(codexTurnStateHeader))
			require.Empty(t, result.Headers.Get(codexTurnStateHeader))
			require.True(t, result.ResponsesStateless)
			require.Equal(t, body, string(result.Body))
			m.OnOutboundRawError(ctx, failure)
			require.False(t, outbound.AllowRetry(failure))
		})
	}
}
