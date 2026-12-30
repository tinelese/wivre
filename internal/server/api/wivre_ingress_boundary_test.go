package api

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	entsql "entgo.io/ent/dialect/sql"
	"github.com/klauspost/compress/zstd"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/objects"
)

// Exercise an 84 MB request through both production handlers. The WS frame
// budget and the decoded request budget are independent. Rejecting a large
// input must never invoke a provider or break the next valid request.
func TestWivreIngressBoundary(t *testing.T) {
	report := os.Getenv("WIVRE_BOUNDARY_REPORT")
	if report == "" {
		return
	}
	upstream, requests := mediaProvider(t, "after-chain")
	client, handlers, project := newResponsesIntegrationFixture(t, upstream.URL, func(c *ent.ChannelCreate) {
		c.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
		c.SetSettings(&objects.ChannelSettings{
			PreferResponsesWebSocket: true,
			ModelProtocols:           []objects.ModelProtocol{{Model: "synthetic-model", APIFormats: []string{"openai/responses-ws"}}},
		})
	})
	setupMediaHistory(t, client, handlers)
	gateway := responsesIntegrationGateway(t, client, handlers, project)
	image := mediaImagePair(t, 1450)[0]
	item := `{"type":"input_image","image_url":"` + image + `"}`
	payload := `"model":"synthetic-model","input":[{"type":"message","role":"user","content":[` +
		strings.Repeat(item+",", 9) + item + `]}]}`
	body := []byte("{" + payload)
	require.Greater(t, len(body), 84_000_000)
	require.Less(t, len(body), responsesWebSocketMaxMessageSize)
	post := func(raw []byte, encoding string) int {
		t.Helper()
		req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, gateway.URL+"/v1/responses", bytes.NewReader(raw))
		require.NoError(t, err)
		req.Header.Set("Content-Type", "application/json")
		if encoding != "" {
			req.Header.Set("Content-Encoding", encoding)
		}
		resp, err := gateway.Client().Do(req)
		require.NoError(t, err)
		defer resp.Body.Close()
		detail, err := io.ReadAll(io.LimitReader(resp.Body, 4096))
		require.NoError(t, err)
		require.Equal(t, http.StatusRequestEntityTooLarge, resp.StatusCode)
		require.Contains(t, string(detail), "67108864")
		require.Empty(t, requests)
		return resp.StatusCode
	}
	plain := post(body, "")
	writer, err := zstd.NewWriter(nil, zstd.WithEncoderConcurrency(1), zstd.WithWindowSize(16<<20))
	require.NoError(t, err)
	zipped := writer.EncodeAll(body, nil)
	require.NoError(t, writer.Close())
	require.Less(t, len(zipped), 64<<20)
	compressed := post(zipped, "zstd")
	conn := responsesIntegrationDial(t, gateway)
	frame := `{"type":"response.create",` + payload
	event := responsesIntegrationTurn(t, conn, frame)
	require.Equal(t, "error", gjson.GetBytes(event, "type").String())
	status := gjson.GetBytes(event, "status").Int()
	require.EqualValues(t, http.StatusBadRequest, status)
	require.Contains(t, gjson.GetBytes(event, "error.message").String(), "67108864")
	require.Empty(t, requests)
	control := []byte(`{"type":"response.create","model":"synthetic-model","input":"ok"}`)
	mediaTurn(t, conn, control, 1)
	require.Len(t, requests, 1)
	first := <-requests
	require.Less(t, len(first.data), 4096)

	// Positive control. These are ten existing conversation turns with
	// separate replies, never a silent split of one user request. The final
	// text turn should send only the new item to the same upstream socket.
	const count = 12
	hashes := [][32]byte{sha256.Sum256(control)}
	var imageDigests []string
	// Keep the fields visible to both execution storage and WS transport.
	// The actual frame has a transport type and may omit stream=true.
	inputDigest := func(body []byte) string {
		return mediaDigest(t, []byte(gjson.GetBytes(body, "input").Raw))
	}
	executed := []string{inputDigest(first.data)}
	var imageInput, maxInput, textInput, textWire int
	for step := 2; step <= count; step++ {
		id := fmt.Sprintf("resp_%02d", step-1)
		part := `{"type":"input_text","text":"after-images"}`
		if step < count {
			image = mediaImagePair(t, 1446+step)[0]
			part = `{"type":"input_image","image_url":"` + image + `"}`
			imageDigests = append(imageDigests, fmt.Sprintf("%x", sha256.Sum256([]byte(image))))
		}
		body := []byte(fmt.Sprintf(`{"type":"response.create","model":"synthetic-model","previous_response_id":%q,"input":[{"type":"message","role":"user","content":[%s]}]}`, id, part))
		hashes = append(hashes, sha256.Sum256(body))
		mediaTurn(t, conn, body, step)
		got := <-requests
		executed = append(executed, inputDigest(got.data))
		require.Equal(t, first.conn, got.conn)
		require.Equal(t, id, gjson.GetBytes(got.data, "previous_response_id").String())
		require.EqualValues(t, 1, gjson.GetBytes(got.data, "input.#").Int())
		if step != count {
			imageInput += len(body)
			maxInput = max(maxInput, len(body))
			require.Equal(t, sha256.Sum256([]byte(image)), sha256.Sum256([]byte(gjson.GetBytes(got.data, "input.0.content.0.image_url").String())))
		} else {
			textInput, textWire = len(body), int(got.wire)
			require.Equal(t, "after-images", gjson.GetBytes(got.data, "input.0.content.0.text").String())
			require.Less(t, textWire, 4096)
		}
	}
	require.Greater(t, imageInput, 84_000_000)
	require.Empty(t, requests)
	ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
	require.Eventually(t, func() bool {
		n, err := client.RequestExecution.Query().Where(requestexecution.StatusEQ(requestexecution.StatusCompleted)).Count(ctx)
		return err == nil && n == count
	}, 10*time.Second, 20*time.Millisecond)
	service := handlers.ResponseCompletionHandlers.ChatCompletionOrchestrator.RequestService
	parent := client.Request.Query().Order(ent.Asc(request.FieldID)).AllX(ctx)
	child := client.RequestExecution.Query().Order(ent.Asc(requestexecution.FieldID)).AllX(ctx)
	require.Len(t, parent, count)
	require.Len(t, child, count)
	for i, row := range parent {
		require.Equal(t, row.ID, child[i].RequestID)
		raw, err := service.LoadRequestBody(ctx, row)
		require.NoError(t, err)
		require.Equal(t, hashes[i], sha256.Sum256(raw))
		rewritten, err := service.LoadRequestExecutionRequestBody(ctx, child[i])
		require.NoError(t, err)
		require.Equal(t, executed[i], inputDigest(rewritten), "execution input %d", i+1)
		require.Equal(t, "synthetic-model", gjson.GetBytes(rewritten, "model").String())
		if i != 0 {
			require.Equal(t, fmt.Sprintf("resp_%02d", i), gjson.GetBytes(rewritten, "previous_response_id").String())
		}
	}
	db := client.Driver().(*entsql.Driver).DB()
	inventory := mediaHistoryInventory(t, db)
	if dest := os.Getenv("WIVRE_RESTORE_DB"); dest != "" {
		_, err = db.ExecContext(ctx, "VACUUM INTO ?", dest)
		require.NoError(t, err)
	}

	// Retire the original lane. Each new connection tests an independent branch
	// from exactly the same database. At most one full correction is allowed.
	require.NoError(t, conn.Close())
	reconnect := map[string]any{}
	successful := 0
	for _, prior := range []int{1, 2, 3, 5, 8, 9, count} {
		fresh := responsesIntegrationDial(t, gateway)
		id := fmt.Sprintf("resp_%02d", prior)
		next := fmt.Sprintf(`{"type":"response.create","model":"synthetic-model","previous_response_id":%q,"input":[{"type":"message","role":"user","content":[{"type":"input_text","text":"after-reconnect"}]}]}`, id)
		terminal := responsesIntegrationTurn(t, fresh, next)
		kind := gjson.GetBytes(terminal, "type").String()
		code := gjson.GetBytes(terminal, "error.code").String()
		calls, full := len(requests), 0
		for len(requests) > 0 {
			sent := <-requests
			if previous := gjson.GetBytes(sent.data, "previous_response_id"); previous.Exists() {
				require.Equal(t, id, previous.String())
				continue
			}
			full++
			require.LessOrEqual(t, prior, 8, "over-budget replay must not send truncated history")
			seen := 0
			for _, v := range gjson.GetBytes(sent.data, "input").Array() {
				if link := v.Get("content.0.image_url"); link.Exists() {
					require.Less(t, seen, 7)
					require.Equal(t, imageDigests[seen], fmt.Sprintf("%x", sha256.Sum256([]byte(link.String()))))
					seen++
				}
			}
			require.Equal(t, prior-1, seen)
			require.Contains(t, string(sent.data[len(sent.data)-min(len(sent.data), 8192):]), "after-reconnect")
		}
		t.Logf("boundary turn=%d status=%s code=%.80s calls=%d full=%d", prior, kind, code, calls, full)
		if prior <= 8 {
			if kind != "response.completed" || full != 1 || calls != 1 {
				t.Errorf("reconnect within logical limit failed for %s", id)
			} else {
				successful++
			}
		} else {
			require.Equal(t, "error", kind)
			require.Equal(t, "previous_response_not_found", code)
			require.Contains(t, gjson.GetBytes(terminal, "error.message").String(), "shorter context")
			require.Zero(t, calls)
			require.Zero(t, full)
		}
		reconnect[id] = map[string]any{"type": kind, "code": code, "upstreamCalls": calls, "fullCorrections": full}
		require.NoError(t, fresh.Close())
	}
	require.Eventually(t, func() bool {
		n, err := client.UsageLog.Query().Count(ctx)
		return err == nil && n == count+successful
	}, 5*time.Second, 50*time.Millisecond)
	usage := client.UsageLog.Query().AllX(ctx)
	accounted := map[int]bool{}
	for _, row := range usage {
		require.False(t, accounted[row.RequestID])
		accounted[row.RequestID] = true
		require.EqualValues(t, 60, row.TotalTokens)
	}
	require.Len(t, accounted, count+successful)
	result, err := json.MarshalIndent(map[string]any{
		"httpBytes": len(body), "zstdBytes": len(zipped), "frameBytes": len(frame),
		"httpStatus": plain, "zstdStatus": compressed, "wsStatus": status,
		"frameLimit": responsesWebSocketMaxMessageSize, "decodedLimit": 64 << 20,
		"oversizedUpstreamCalls": 0, "sameSocketControl": true,
		"reconnect": reconnect, "usageEntries": len(accounted), "imageDigests": imageDigests,
		"separateConversation": map[string]any{
			"requestsVerified": count, "executionsVerified": count, "inputsWithImages": count - 2,
			"cumulativeImageFrames": imageInput, "largestFrame": maxInput, "followupFrame": textInput,
			"followupTCP": textWire, "history": inventory,
		},
	}, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(report, result, 0o600))
}

// The existing relay fixture exercises raw pass-through. Normal transformed
// channels also build a new JSON body from the typed request. Check the
// actual upstream frame as well as the returned result on that path.
func TestWivreTransformedContinuation(t *testing.T) {
	for _, provider := range []channel.Type{channel.TypeOpenaiResponses, channel.TypeCodex} {
		for _, kind := range []string{"reconnect", "expired", "new-window"} {
			t.Run(string(provider)+"/"+kind, func(t *testing.T) {
				reject := ""
				if kind == "expired" {
					reject = "early"
				}
				upstream, calls := mediaProvider(t, reject)
				client, handlers, project := newResponsesIntegrationFixture(t, upstream.URL, func(c *ent.ChannelCreate) {
					c.SetType(provider)
					c.SetEndpoints([]objects.ChannelEndpoint{{APIFormat: "openai/responses-ws"}})
					c.SetSettings(&objects.ChannelSettings{
						PreferResponsesWebSocket: true,
						ModelProtocols:           []objects.ModelProtocol{{Model: "synthetic-model", APIFormats: []string{"openai/responses-ws"}}},
					})
				})
				setupMediaHistory(t, client, handlers)
				server := responsesIntegrationGateway(t, client, handlers, project)
				conn := responsesIntegrationDial(t, server)
				const first = `{"type":"response.create","model":"synthetic-model","client_metadata":{"x-codex-window-id":"a:1"},"input":[{"role":"user","content":"first user"}]}`
				mediaTurn(t, conn, []byte(first), 1)
				<-calls
				window, index := "a:1", 2
				switch kind {
				case "reconnect":
					require.NoError(t, conn.Close())
					conn = responsesIntegrationDial(t, server)
				case "expired":
					index = 3
				case "new-window":
					window = "a:2"
				}
				next := fmt.Sprintf(`{"type":"response.create","model":"synthetic-model","client_metadata":{"x-codex-window-id":%q},"previous_response_id":"resp_01","input":[{"role":"user","content":"second user"}]}`, window)
				mediaTurn(t, conn, []byte(next), index)
				if kind == "expired" {
					require.Equal(t, "resp_01", gjson.GetBytes((<-calls).data, "previous_response_id").String())
				}
				recovered := (<-calls).data
				require.False(t, gjson.GetBytes(recovered, "previous_response_id").Exists())
				text := gjson.GetBytes(recovered, "input").Raw
				require.Contains(t, text, "second user")
				if kind == "new-window" {
					require.NotContains(t, text, "first user")
					require.NotContains(t, text, "ok-01")
				} else {
					require.Contains(t, text, "first user")
					require.Contains(t, text, "ok-01")
				}
				require.Empty(t, calls)
				ctx := authz.WithTestBypass(ent.NewContext(t.Context(), client))
				require.Eventually(t, func() bool {
					n, err := client.UsageLog.Query().Count(ctx)
					return err == nil && n == 2
				}, 3*time.Second, 10*time.Millisecond)
			})
		}
	}
}
