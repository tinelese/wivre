package responses

import (
	"context"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/llm/transformer/shared"
)

func nativeImageOwner(t *testing.T) (context.Context, *pooledWebSocketConn, shared.ResponsesOrigin) {
	t.Helper()
	origin := shared.ResponsesOrigin{
		ChannelID: 3, Model: "test", Endpoint: "ws://localhost/test", Format: "openai/responses-ws", Auth: "fixture", Generation: 4,
	}
	budget := shared.NewResponsesBudget(32)
	lane := shared.NewResponsesLane("owned", budget)
	t.Cleanup(lane.Close)
	require.True(t, lane.RegisterLease(origin, func() {}))
	attempt := new(shared.ResponsesAttempt)
	attempt.SetOrigin(origin)
	ctx := shared.WithResponsesAttempt(shared.WithResponsesLane(t.Context(), lane), attempt)
	return ctx, &pooledWebSocketConn{generation: origin.Generation, budget: budget}, origin
}

func TestNativeFullImageReplayRequiresLastAcceptedTurn(t *testing.T) {
	const output = `{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}`
	const terminal = `{"type":"response.completed","response":{"id":"turn","status":"completed","output":[` + output + `]}}`
	const followup = `{"type":"message","role":"user","content":[{"type":"input_text","text":"next"}]}`
	media := `{"type":"message","role":"user","content":[{"type":"input_image","image_url":"data:image/png;base64,` + strings.Repeat("a", 1<<16) + `"}]}`
	makePayload := func(t *testing.T, input string) map[string]any {
		body := `{"model":"test","instructions":"original","metadata":{"n":9007199254740993},"input":[` + input + `]}`
		payload, err := buildWebSocketCreatePayload([]byte(body))
		require.NoError(t, err)
		return payload
	}
	for _, scenario := range []string{
		"match", "changed-pixel", "rewritten-output", "wrong-connection", "new-account", "unacknowledged", "released", "opt-out",
		"stateless", "explicit", "incomplete", "sparse", "steer", "interrupt", "instructions", "numeric-setting", "no-suffix",
		"prompt", "context_management", "conversation", "assistant", "different-lane", "empty-output", "opaque", "foreign-image", "server-id", "changed-id", "normalized", "partial",
	} {
		t.Run(scenario, func(t *testing.T) {
			ctx, pc, origin := nativeImageOwner(t)
			lane := shared.GetResponsesLane(ctx)
			first := &webSocketLease{pooled: pc, native: true, generation: pc.generation}
			first.prepareNativeImages(ctx, makePayload(t, media), true)
			require.NotNil(t, first.media)
			end := terminal
			switch scenario {
			case "server-id", "changed-id":
				end = strings.Replace(end, `"type":"message"`, `"type":"message","status":"completed","id":"temporary"`, 1)
			case "steer", "interrupt":
				first.media.observe("response." + scenario + ".accepted")
			case "sparse":
				first.media.observe("response.output_item.done")
				first.media.observe("response.output_item.done")
			case "incomplete":
				end = strings.Replace(end, `"status":"completed"`, `"status":"incomplete"`, 1)
			case "empty-output":
				end = strings.Replace(end, output, "", 1)
			case "opaque":
				end = strings.Replace(end, output, `{"type":"reasoning","id":"rs_x"}`, 1)
			}
			first.rememberNativeImages("turn", []byte(end))
			if scenario == "match" {
				require.Equal(t, 32, pc.retainedBytes)
				require.Empty(t, pc.lastTurn.output)
			}
			if scenario != "unacknowledged" {
				lane.Remember(shared.ResponsesRecord{ID: "turn", Origin: origin})
			}
			next := &webSocketLease{pooled: pc, native: true, reused: true, generation: pc.generation}
			input := media + "," + output + "," + followup
			switch scenario {
			case "normalized":
				input = strings.Replace(input, `"role":"assistant"`, `"role":"assistant","status":"completed"`, 1)
			case "partial":
				input = strings.Replace(input, `"role":"assistant"`, `"role":"assistant","status":"in_progress"`, 1)
			case "changed-id":
				input = strings.Replace(input, `"role":"assistant"`, `"role":"assistant","id":"other"`, 1)
			case "changed-pixel":
				input = strings.Replace(input, "aaaa", "aaab", 1)
			case "foreign-image":
				input = strings.Replace(input, "data:image/png;base64,", "https://example.invalid/", 1)
			case "rewritten-output":
				input = strings.Replace(input, `"ok"`, `"changed"`, 1)
			case "wrong-connection":
				next.generation++
			case "new-account":
				origin.Auth = "other"
				shared.GetResponsesAttempt(ctx).SetOrigin(origin)
			case "different-lane":
				ctx, _, _ = nativeImageOwner(t)
			case "released":
				lane.ForgetLease(origin)
			case "no-suffix":
				input = media + "," + output
			case "assistant":
				input = media + "," + output + "," + output
			}
			payload := makePayload(t, input)
			switch scenario {
			case "stateless":
				next.stateless = true
			case "explicit":
				payload["previous_response_id"] = "explicit"
			case "instructions":
				payload["instructions"] = "different"
			case "numeric-setting":
				payload["metadata"] = map[string]any{"n": int64(9007199254740992)}
			case "prompt", "context_management", "conversation":
				payload[scenario] = map[string]any{}
			}
			count := len(payload["input"].([]any))
			next.prepareNativeImages(ctx, payload, scenario != "opt-out")
			switch scenario {
			case "match", "server-id", "normalized":
				require.Equal(t, "turn", payload["previous_response_id"])
				require.Len(t, payload["input"], 1)
			case "explicit":
				require.Equal(t, "explicit", payload["previous_response_id"])
				require.Len(t, payload["input"], count)
			default:
				require.NotContains(t, payload, "previous_response_id")
				require.Len(t, payload["input"], count)
			}
			require.Zero(t, pc.retainedBytes)
			_, id := pc.previousTurn()
			require.Equal(t, "turn", id)
		})
	}
}

func TestNativeToolScreenshotsFollowOnlyExactHistory(t *testing.T) {
	const start = `{"type":"message","role":"user","content":"inspect"},`
	const call = `{"type":"function_call","call_id":"call_1","name":"screen","arguments":"{}"}`
	const answer = `{"type":"custom_tool_call","call_id":"call_2","name":"click","input":"here"}`
	const extra = `{"type":"custom_tool_call_output","call_id":"call_2","output":"ok"}`
	payload := func(t *testing.T, items string) map[string]any {
		t.Helper()
		p, err := buildWebSocketCreatePayload([]byte(`{"model":"test","input":[` + items + `]}`))
		require.NoError(t, err)
		return p
	}
	data := strings.Repeat("a", minInlineImage)
	result := `{"type":"function_call_output","call_id":"call_1","output":[{"type":"input_text","text":"screen"},{"type":"input_image","image_url":"data:image/png;base64,` + data + `"}]}`
	original := start + call + "," + result
	for _, tc := range []struct{ name, replace, with string }{
		{"match", "", ""},
		{"pixel", "aaaa", "aaab"},
		{"name", "click", "submit"},
		{"input", "here", "there"},
		{"remote", "data:image/png;base64,", "https://example.invalid/"},
		{"file", `"image_url":`, `"file_id":"file_x","image_url":`},
		{"encrypted", `"arguments":`, `"encrypted_function_args":"opaque","arguments":`},
		{"wrong-kind", "custom_tool_call_output", "function_call_output"},
		{"unpaired", `"call_2","output":`, `"call_9","output":`},
		{"duplicate", `"call_2"`, `"call_1"`},
		{"foreign-output", `"output":"ok"`, `"output":[{"type":"input_image","image_url":"https://example.invalid"}]`},
		{"opaque", `"output":"ok"`, `"output":[{"type":"item_reference","id":"foreign"}]`},
	} {
		t.Run(tc.name, func(t *testing.T) {
			ctx, pc, origin := nativeImageOwner(t)
			first := &webSocketLease{pooled: pc, native: true, generation: pc.generation}
			first.prepareNativeImages(ctx, payload(t, original), true)
			require.NotNil(t, first.media)
			output := strings.Replace(answer, "{", `{"id":"fc_1","status":"completed",`, 1)
			first.rememberNativeImages("turn", []byte(`{"type":"response.completed","response":{"id":"turn","status":"completed","output":[`+output+`]}}`))
			shared.GetResponsesLane(ctx).Remember(shared.ResponsesRecord{ID: "turn", Origin: origin})
			next := &webSocketLease{pooled: pc, native: true, reused: true, generation: pc.generation}
			input := original + "," + answer + "," + extra
			if tc.replace != "" {
				input = strings.ReplaceAll(input, tc.replace, tc.with)
			}
			p := payload(t, input)
			next.prepareNativeImages(ctx, p, true)
			if tc.name == "match" {
				require.Equal(t, "turn", p["previous_response_id"])
				require.Len(t, p["input"], 1)
				require.Equal(t, "call_2", p["input"].([]any)[0].(map[string]any)["call_id"])
			} else {
				require.NotContains(t, p, "previous_response_id")
				require.Len(t, p["input"], 5)
			}
			require.Zero(t, pc.retainedBytes)
		})
	}
}

func TestNativeImageHistoryRespectsClientIdentity(t *testing.T) {
	const field = "x-codex-turn-metadata"
	before := map[string]any{"thread_id": "one", "turn_id": "old", "root_turn_id": "root", "x-codex-window-id": "one:0",
		field: `{"thread_id":"one","turn_id":"old","request_kind":"turn"}`}
	after := map[string]any{"thread_id": "one", "turn_id": "new", "root_turn_id": "root", "x-codex-window-id": "one:0",
		field: `{"thread_id":"one","turn_id":"new","request_kind":"turn"}`}
	require.Equal(t, imageHistoryIdentity(before), imageHistoryIdentity(after))
	require.Equal(t, "new", after["turn_id"])
	require.Contains(t, after[field], "new")
	for _, key := range []string{"thread_id", "root_turn_id", "x-codex-window-id", "unknown"} {
		raw := after[key]
		after[key] = "other"
		require.NotEqual(t, imageHistoryIdentity(before), imageHistoryIdentity(after), key)
		if raw == nil {
			delete(after, key)
		} else {
			after[key] = raw
		}
	}
	for _, raw := range []string{
		`{"thread_id":"one","turn_id":"mismatch","request_kind":"turn"}`,
		`{"thread_id":"one","turn_id":"new","request_kind":"memory"}`,
		`{"thread_id":"two","turn_id":"new","request_kind":"turn"}`,
		`{"thread_id":"one","turn_id":"new","turn_id":"x","request_kind":"turn"}`,
		`{"thread_id":"one","turn_id":"new",`,
	} {
		after[field] = raw
		require.NotEqual(t, imageHistoryIdentity(before), imageHistoryIdentity(after))
	}
	require.NotEqual(t, imageHistoryIdentity(map[string]any{"turn_id": "old"}), imageHistoryIdentity(map[string]any{"turn_id": "new"}))
}
