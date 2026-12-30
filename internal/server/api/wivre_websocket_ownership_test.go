package api

import (
	"bytes"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"
)

func TestWivreLargeWarmupOwnsItsHistory(t *testing.T) {
	session := new(responsesWebSocketSession)
	raw := httptest.NewRequest(http.MethodGet, "/v1/responses", nil)
	original := strings.Repeat("x", 65536)
	frame := []byte(`{"type":"response.create","model":"demo","generate":false,"input":[{"type":"message","content":"` + original + `"}]}`)
	_, warmup, invalid := session.prepareRequest(raw, frame)
	require.Nil(t, invalid)
	require.NotNil(t, warmup)
	clear(frame)

	next := []byte(`{"type":"response.create","model":"demo","previous_response_id":"` + warmup.ID + `","input":[{"type":"message","content":"more"}]}`)
	request, _, invalid := session.prepareRequest(raw, next)
	require.Nil(t, invalid)
	require.Equal(t, original, gjson.GetBytes(request.Body, "input.0.content").String())
	require.Equal(t, "more", gjson.GetBytes(request.Body, "input.1.content").String())
	require.Equal(t, next, request.JSONBody)
	clear(request.Body)
	require.Contains(t, string(request.JSONBody), "response.create")
	require.True(t, bytes.Contains(session.warmupPayload["input"], []byte(original)))
}
