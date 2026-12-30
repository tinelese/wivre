package api

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"

	"github.com/klauspost/compress/zstd"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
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
	item := `{"type":"input_image","image_url":"` + mediaImagePair(t, 1450)[0] + `"}`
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
	mediaTurn(t, conn, []byte(`{"type":"response.create","model":"synthetic-model","input":"ok"}`), 1)
	require.Len(t, requests, 1)
	require.Less(t, len((<-requests).data), 4096)
	result, err := json.MarshalIndent(map[string]any{
		"httpBytes": len(body), "zstdBytes": len(zipped), "frameBytes": len(frame),
		"httpStatus": plain, "zstdStatus": compressed, "wsStatus": status,
		"frameLimit": responsesWebSocketMaxMessageSize, "decodedLimit": 64 << 20,
		"oversizedUpstreamCalls": 0, "sameSocketControl": true,
	}, "", "  ")
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(report, result, 0o600))
}
