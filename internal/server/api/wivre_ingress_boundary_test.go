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
	upstream, requests := mediaProvider(t, "")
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
	expectedImage := sha256.Sum256([]byte(image))
	var imageInput, maxInput, textInput, textWire int
	for step := 2; step <= count; step++ {
		id := fmt.Sprintf("resp_%02d", step-1)
		part := item
		if step == count {
			part = `{"type":"input_text","text":"after-images"}`
		}
		body := []byte(fmt.Sprintf(`{"type":"response.create","model":"synthetic-model","previous_response_id":%q,"input":[{"type":"message","role":"user","content":[%s]}]}`, id, part))
		hashes = append(hashes, sha256.Sum256(body))
		mediaTurn(t, conn, body, step)
		got := <-requests
		require.Equal(t, first.conn, got.conn)
		require.Equal(t, id, gjson.GetBytes(got.data, "previous_response_id").String())
		require.EqualValues(t, 1, gjson.GetBytes(got.data, "input.#").Int())
		if step != count {
			imageInput += len(body)
			maxInput = max(maxInput, len(body))
			require.Equal(t, expectedImage, sha256.Sum256([]byte(gjson.GetBytes(got.data, "input.0.content.0.image_url").String())))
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
		switch {
		case i == 0:
			require.True(t, bytes.Contains(rewritten, []byte("ok")))
		case i < count-1:
			require.True(t, bytes.Contains(rewritten, []byte(image)))
		default:
			require.True(t, bytes.Contains(rewritten, []byte("after-images")))
		}
	}
	inventory := mediaHistoryInventory(t, client.Driver().(*entsql.Driver).DB())
	result, err := json.MarshalIndent(map[string]any{
		"httpBytes": len(body), "zstdBytes": len(zipped), "frameBytes": len(frame),
		"httpStatus": plain, "zstdStatus": compressed, "wsStatus": status,
		"frameLimit": responsesWebSocketMaxMessageSize, "decodedLimit": 64 << 20,
		"oversizedUpstreamCalls": 0, "sameSocketControl": true,
		"separateConversation": map[string]any{
			"requestsVerified": count, "executionsVerified": count, "inputsWithImages": count - 2,
			"cumulativeImageFrames": imageInput, "largestFrame": maxInput, "followupFrame": textInput,
			"followupTCP": textWire, "history": inventory,
		},
	}, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(report, result, 0o600))
}
