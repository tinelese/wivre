package api

import (
	"fmt"
	"net/http"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/samber/lo"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
)

const wivreRelayFailure = `{"type":"error","status":400,"error":{"code":"invalid_request_unclassified","type":"invalid_request_error","message":"Invalid request. Please check your input parameters. [trace_id=0123456789abcdef0123456789abcdef code=30000]"}}`
const wivreRelaySuccess = `{"type":"response.completed","response":{"id":"resp_recovered","object":"response","model":"synthetic-model","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"continued"}]}]}}`
const wivreRelayInput = `"model":"synthetic-model","input":[{"type":"message","role":"user","content":"start","internal_chat_message_metadata_passthrough":{"content_token_count":4}},{"type":"function_call","call_id":"call_1","name":"read","arguments":"{}"},{"type":"function_call_output","call_id":"call_1","output":"preserve-tool-result"},{"type":"message","role":"assistant","content":"interrupted response"},{"type":"message","role":"user","content":"continue"}]`

// Use both production listeners and the real retry loop. The upstream fixture
// rejects only the first opening, or rejects again to verify the single limit.
func TestWivreResponsesRelay(t *testing.T) {
	for _, tc := range []struct {
		mode    string
		retries int
		calls   int
	}{
		{"http", 4, 2}, {"ws", 4, 2}, {"sse", 4, 2}, {"repeat", 4, 2}, {"none", 0, 1}, {"partial", 4, 1},
	} {
		t.Run(tc.mode, func(t *testing.T) {
			var mu sync.Mutex
			var frames [][]byte
			collect := func(body []byte) int {
				mu.Lock()
				defer mu.Unlock()
				frames = append(frames, body)
				return len(frames)
			}
			upstream := responsesIntegrationServer(t, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if tc.mode == "ws" {
					conn, err := (&websocket.Upgrader{}).Upgrade(w, r, nil)
					if err != nil {
						t.Error(err)
						return
					}
					defer conn.Close()
					_ = conn.SetReadDeadline(time.Now().Add(10 * time.Second))
					_, body, err := conn.ReadMessage()
					if err != nil {
						t.Error(err)
						return
					}
					frame := wivreRelaySuccess
					if collect(body) == 1 {
						frame = wivreRelayFailure
					}
					if err := conn.WriteMessage(websocket.TextMessage, []byte(frame)); err != nil {
						t.Error(err)
					}
					return
				}
				body, err := readRequestBody(r)
				if err != nil {
					t.Error(err)
					return
				}
				if collect(body) == 1 || tc.mode == "repeat" {
					if tc.mode == "sse" || tc.mode == "partial" {
						w.Header().Set("Content-Type", "text/event-stream")
						_, _ = fmt.Fprint(w, "data: {\"type\":\"response.created\",\"response\":{\"id\":\"opening\",\"status\":\"in_progress\",\"output\":[]}}\n\n")
						if tc.mode == "partial" {
							_, _ = fmt.Fprint(w, "data: {\"type\":\"response.output_text.delta\",\"item_id\":\"part\",\"delta\":\"visible-content\"}\n\n")
							w.(http.Flusher).Flush()
						}
						_, _ = fmt.Fprintf(w, "data: %s\n\n", wivreRelayFailure)
						return
					}
					w.Header().Set("Content-Type", "application/json")
					w.WriteHeader(http.StatusBadRequest)
					_, _ = fmt.Fprint(w, wivreRelayFailure)
					return
				}
				w.Header().Set("Content-Type", "text/event-stream")
				_, _ = fmt.Fprintf(w, "data: %s\n\n", wivreRelaySuccess)
			}))
			client, handlers, project := newResponsesIntegrationFixture(t, upstream.URL, func(create *ent.ChannelCreate) {
				create.SetSettings(&objects.ChannelSettings{PassThroughBody: lo.ToPtr(true)})
				if tc.mode == "ws" {
					create.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
				}
			})
			ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
			policy := handlers.SystemService.RetryPolicyOrDefault(ctx)
			policy.Enabled, policy.MaxChannelRetries, policy.MaxSingleChannelRetries, policy.RetryDelayMs = true, 0, tc.retries, 0
			require.NoError(t, handlers.SystemService.SetRetryPolicy(ctx, policy))
			gateway := responsesIntegrationGateway(t, client, handlers, project)
			// Mirror a large interrupted conversation using only synthetic data.
			// The complete agent message and the tool result must survive retry.
			size := 5
			input := wivreRelayInput
			if tc.mode == "ws" {
				const pair = `{"type":"message","role":"user","content":"next"},{"type":"message","role":"assistant","content":"done"},`
				const agent = `{"type":"agent_message","id":"amsg_worker","author":"/root/worker","recipient":"/root","content":[{"type":"input_text","text":"synthetic result"}]},`
				const call = `{"type":"function_call",`
				input = strings.Replace(input, call, strings.Repeat(pair, 154)+agent+call, 1)
				size = 314
			}
			var reply []byte
			if tc.mode == "ws" {
				reply = responsesIntegrationTurn(t, responsesIntegrationDial(t, gateway), `{"type":"response.create",`+input+`}`)
			} else {
				_, reply = responsesIntegrationPost(t, gateway, "/v1/responses", `{"stream":true,`+input+`}`)
			}
			mu.Lock()
			defer mu.Unlock()
			require.Len(t, frames, tc.calls, string(reply))
			switch tc.mode {
			case "repeat", "none":
				require.Contains(t, string(reply), "0123456789abcdef0123456789abcdef")
			case "partial":
				require.Contains(t, string(reply), "visible-content")
			default:
				require.Contains(t, string(reply), "continued")
				require.NotContains(t, string(reply), "30000")
			}
			if len(frames) == 2 {
				const hint = "input.0.internal_chat_message_metadata_passthrough"
				require.True(t, gjson.GetBytes(frames[0], hint).Exists())
				require.False(t, gjson.GetBytes(frames[1], hint).Exists())
				require.False(t, gjson.GetBytes(frames[1], "previous_response_id").Exists())
				require.Equal(t, "synthetic-model", gjson.GetBytes(frames[1], "model").String())
				before := gjson.GetBytes(frames[0], "input").Array()
				after := gjson.GetBytes(frames[1], "input").Array()
				require.Len(t, before, size)
				require.Len(t, after, size)
				if tc.mode == "ws" {
					require.Equal(t, "amsg_worker", after[309].Get("id").String())
				}
				for i := 1; i < size; i++ {
					require.JSONEq(t, before[i].Raw, after[i].Raw, "input item %d", i)
				}
			}
		})
	}
}
