package biz

import (
	"context"
	"io"
	"net/http"
	"net/http/httptrace"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/auth"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/oauth"
	"github.com/tinelese/wivre/llm/transformer"
	"github.com/tinelese/wivre/llm/transformer/openai"
	"github.com/tinelese/wivre/llm/transformer/openai/codex"
	"github.com/tinelese/wivre/llm/transformer/openai/responses"
)

const boundedRelayReply = `{"id":"sample","model":"sample","status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"output_text","text":"ok"}]}]}`

func relayProbeAdapter(t *testing.T, base string, transport string) transformer.Outbound {
	t.Helper()
	tokens := oauth.NewAPIKeyTokenProvider(auth.NewStaticKeyProvider(probeFixtureKey).Get)
	out, err := codex.NewOutboundTransformer(codex.Params{BaseURL: base, TokenProvider: tokens, Transport: transport})
	require.NoError(t, err)
	return out
}

func TestChannelBillingProbeCodexRelay(t *testing.T) {
	ch := billingFixture(t,
		billingFixtureStep{"/api/log/token", probeFixtureLogs, 200, ""},
		billingFixtureStep{"/v1/responses", boundedRelayReply, 200, "new-charge"},
		billingFixtureStep{"/api/log/token", `{"success":true,"data":[` + probeFixtureLog + `]}`, 200, ""},
		billingFixtureStep{"/api/status", "", 404, ""},
	)
	ch.Outbound = relayProbeAdapter(t, ch.BaseURL, "")
	got := probeBilling(t.Context(), ch, "sample", probeFixtureKey, "newapi")
	require.True(t, got.Success, "%+v", got)
	require.Equal(t, "17", got.Billing.Amount)
}

func TestConcurrencyProbeHTTPRelay(t *testing.T) {
	var calls atomic.Int32
	ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		body, err := io.ReadAll(req.Body)
		if err != nil || req.URL.String() != probeFixtureRoot+"/v1/responses" ||
			!validMeasurementPayload(body, llm.APIFormatOpenAIResponse, "sample", true, true) ||
			req.Header.Get("Authorization") != "Bearer "+probeFixtureKey || req.Header.Get("Accept") != "text/event-stream" {
			t.Error("expected one bounded SSE request on the selected key and exact relay path")
		}
		calls.Add(1)
		trace := httptrace.ContextClientTrace(req.Context())
		trace.WroteRequest(httptrace.WroteRequestInfo{})
		trace.GotFirstResponseByte()
		return &http.Response{
			StatusCode: 200,
			Header:     http.Header{"X-Concurrency-Limit": {"3"}},
			Body:       io.NopCloser(strings.NewReader(boundedRelayReply)),
		}, nil
	})
	ch.Outbound = relayProbeAdapter(t, probeFixtureRoot+"/v1", "")
	ch.apiKeyOverride = probeFixtureKey
	got := probeConcurrency(t.Context(), ch, "sample", 3)
	require.True(t, got.Success, "%+v", got)
	require.Equal(t, int32(3), calls.Load())

	ch.Outbound = relayProbeAdapter(t, probeFixtureRoot+"/v1", responses.TransportWebSocket)
	require.Equal(t, "unsupported", probeConcurrency(t.Context(), ch, "sample", 5).Reason)
	ch.Outbound = relayProbeAdapter(t, "https://chatgpt.com/backend-api/codex#", "")
	require.Equal(t, "unsupported", probeConcurrency(t.Context(), ch, "sample", 5).Reason)
	require.Equal(t, int32(3), calls.Load())
}

func TestConcurrencyProbeUsesConfiguredRouteAndRejectsMalformedSSE(t *testing.T) {
	var calls atomic.Int32
	ch := concurrencyFixture(t, func(req *http.Request) (*http.Response, error) {
		defer req.Body.Close()
		if req.URL.Path != "/team/test-chat" {
			t.Error("the primary endpoint must not receive an override measurement")
		}
		headers := http.Header{"X-Concurrency-Limit": {"3"}}
		if calls.Add(1) > 1 {
			headers.Set("Content-Type", "text/event-stream; charset=utf-8")
		}
		return &http.Response{StatusCode: 200, Header: headers, Body: io.NopCloser(strings.NewReader(probeFixtureChat))}, nil
	})
	out, err := openai.NewOutboundTransformerWithConfig(&openai.Config{
		BaseURL: "https://fixture.invalid", PlatformType: openai.PlatformOpenAI,
		APIKeyProvider: auth.NewStaticKeyProvider("fixture"), EndpointPath: "/team/test-chat",
	})
	require.NoError(t, err)
	ch.Outbounds = map[string]transformer.Outbound{out.APIFormat().String(): out}
	first := probeConcurrency(t.Context(), ch, "sample", 1)
	require.True(t, first.Success, "%+v", first)
	require.Equal(t, 3, first.Declared)
	second := probeConcurrency(t.Context(), ch, "sample", 1)
	require.Equal(t, "unexpected", second.Reason)
	require.Zero(t, second.Declared)
	require.Equal(t, int32(2), calls.Load())
}

type unboundedAdapter struct{ transformer.Outbound }

func (u unboundedAdapter) TransformRequest(ctx context.Context, req *llm.Request) (*httpclient.Request, error) {
	raw, err := u.Outbound.TransformRequest(ctx, req)
	if err == nil {
		raw.Body = []byte(`{"model":"sample","stream":true}`)
	}
	return raw, err
}

func TestConcurrencyProbeRefusesUnboundedBatch(t *testing.T) {
	ch := concurrencyFixture(t, func(*http.Request) (*http.Response, error) {
		t.Error("an unbounded adapter reached HTTP")
		return nil, context.Canceled
	})
	ch.Outbound = unboundedAdapter{ch.Outbound}
	got := probeConcurrency(t.Context(), ch, "sample", 10)
	require.Equal(t, "unsupported", got.Reason)
	require.Zero(t, got.Requests)
}
