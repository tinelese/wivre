package orchestrator

import (
	"context"
	"net/http"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

const relayBlankItem = `{"type":"message","id":"msg_subfirst_0123456789abcdef0123456789abcdef","role":"assistant","content":[{"type":"output_text","text":" ","annotations":[],"logprobs":[]}]}`
const relayNextCall = `{"type":"custom_tool_call","id":"ctc_native","call_id":"call_tool","name":"inspect","input":"literal data"}`
const relayToolResult = `{"type":"custom_tool_call_output","id":"ctco_native","call_id":"call_tool","output":[{"type":"input_text","text":"ok"}]}`

func TestWivreRelayToolPreludeAcrossSocketAndFullHistory(t *testing.T) {
	prefix := `{"model":"gpt-6-astra","input":[{"type":"message","role":"user","content":"continue","internal_chat_message_metadata_passthrough":{"source":"fixture"}},{"type":"compaction","id":"cmp_native","encrypted_content":"opaque-checkpoint"},{"type":"reasoning","id":"rs_native","encrypted_content":"opaque-reasoning","summary":[]}`
	answer := `{"id":"resp_fixture","status":"completed","output":[` + relayBlankItem + `,` + relayNextCall + `]}`
	ctx := shared.WithSessionScope(t.Context(), "api-key:fixture")
	store := newResponsesSessionStore(func(context.Context, string) ([]byte, []byte, bool, error) {
		return []byte(prefix + `]}`), []byte(answer), true, nil
	})
	expanded, _ := prepareResponsesSessionForTest(t, store, ctx, []byte(`{"model":"gpt-6-astra","previous_response_id":"resp_fixture","input":[`+relayToolResult+`]}`))
	full := []byte(prefix + "," + relayBlankItem + "," + relayNextCall + "," + relayToolResult + "]}")
	for _, input := range [][]byte{expanded, full} {
		original := string(input)
		require.Contains(t, original, "msg_subfirst_")
		request := &httpclient.Request{URL: "https://relay.example/responses", APIFormat: string(llm.APIFormatOpenAIResponse),
			Body: input, JSONBody: input, Headers: http.Header{"Content-Length": {"1234"}, codexTurnStateHeader: {"stale"}}}
		candidate := &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{ID: 12, Type: channel.TypeCodex}}}
		state := &PersistenceState{RawProviderRequest: request, CurrentCandidate: candidate, ChannelModelsCandidates: []*ChannelModelsCandidate{candidate}}
		_, outbound := NewPersistentTransformers(state, nil)
		m := &wivreRelayMiddleware{outbound: outbound}
		for attempt := 0; attempt < 2; attempt++ {
			wire, err := m.OnOutboundRawRequest(ctx, request)
			require.NoError(t, err)
			require.Same(t, wire, state.RawProviderRequest)
			require.Equal(t, wire.Body, wire.JSONBody)
			require.Empty(t, wire.Headers.Get("Content-Length"))
			require.NotContains(t, string(wire.Body), "msg_subfirst_")
			items := gjson.GetBytes(wire.Body, "input").Array()
			require.Len(t, items, 5)
			require.Equal(t, "opaque-checkpoint", items[1].Get("encrypted_content").String())
			require.Equal(t, "opaque-reasoning", items[2].Get("encrypted_content").String())
			require.JSONEq(t, relayNextCall, items[3].Raw)
			require.JSONEq(t, relayToolResult, items[4].Raw)
			require.Equal(t, attempt == 1, wire.ResponsesStateless)
			failure := &httpclient.Error{StatusCode: 400, Body: []byte(`{"error":{"type":"invalid_request_error","code":"invalid_request_unclassified","message":"Invalid request. Please check your input parameters. [trace_id=abcdef0123456789abcdef0123456789 code=30000]"}}`)}
			m.OnOutboundRawError(ctx, failure)
			require.Equal(t, attempt == 0, outbound.AllowRetry(failure))
		}
		require.Equal(t, original, string(request.Body))
		require.Equal(t, "1234", request.Headers.Get("Content-Length"))
	}
}

func TestWivreRelayPreservesOtherMessages(t *testing.T) {
	body := `{"input":[` + relayBlankItem + `,` + relayNextCall + `]}`
	for _, input := range []string{
		strings.Replace(body, "subfirst_", "native_", 1),
		strings.Replace(body, "assistant", "user", 1),
		strings.Replace(body, `"text":" "`, `"text":"answer"`, 1),
		strings.Replace(body, `"annotations":[]`, `"annotations":[{}]`, 1),
		strings.Replace(body, `"role":`, `"metadata":{},"role":`, 1),
		strings.Replace(body, `"input":[`, `"previous_response_id":"existing","input":[`, 1),
		strings.Replace(body, `"input":[`, `"input":[{"type":"item_reference","id":"msg_subfirst_0123456789abcdef0123456789abcdef"},`, 1),
		`{"input":[` + relayBlankItem + `]}`,
	} {
		before := &httpclient.Request{Body: []byte(input), APIFormat: string(llm.APIFormatOpenAIResponse)}
		got, err := withoutRelayToolPreludes(before)
		require.NoError(t, err)
		require.Same(t, before, got)
	}
}
