package orchestrator

import (
	"testing"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

func serviceTierTestOutbound(provider channel.Type, speed objects.CodexSpeedPolicy) *PersistentOutboundTransformer {
	return &PersistentOutboundTransformer{state: &PersistenceState{
		CurrentCandidate: &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{
			Type:     provider,
			Policies: objects.ChannelPolicies{CodexSpeed: speed},
		}}},
		LlmRequest: &llm.Request{RequestType: llm.RequestTypeChat, Model: "fixture"},
	}}
}

func TestChannelServiceTierDefaults(t *testing.T) {
	for _, route := range []struct {
		provider channel.Type
		format   llm.APIFormat
	}{
		{channel.TypeOpenai, llm.APIFormatOpenAIChatCompletion},
		{channel.TypeOpenaiResponses, llm.APIFormatOpenAIResponse},
		{channel.TypeOpenaiResponses, llm.APIFormatOpenAIResponseWebSocket},
	} {
		t.Run(route.format.String(), func(t *testing.T) {
			for _, tc := range []struct {
				speed objects.CodexSpeedPolicy
				want  string
			}{
				{objects.CodexSpeedStandard, "default"},
				{objects.CodexSpeedFast, "priority"},
				{objects.CodexSpeedAuto, ""},
				{objects.CodexSpeedUltrafast, ""},
				{"", ""},
			} {
				out := serviceTierTestOutbound(route.provider, tc.speed)
				mw := applyChannelServiceTier(out)
				const raw = `{"model":"fixture","extension":{"n":9007199254740993}}`
				inbound := &httpclient.Request{Body: []byte(raw)}
				out.state.LlmRequest.RawRequest = inbound
				wire := &httpclient.Request{APIFormat: route.format.String(), Body: inbound.Body}
				got, err := mw.OnOutboundRawRequest(t.Context(), wire)
				require.NoError(t, err)
				require.Equal(t, raw, string(inbound.Body))
				require.Equal(t, "9007199254740993", gjson.GetBytes(got.Body, "extension.n").Raw)
				require.Equal(t, tc.want, gjson.GetBytes(got.Body, "service_tier").String())
				if tc.want == "" {
					require.Equal(t, raw, string(got.Body))
				}
				for _, provided := range []string{`"auto"`, `"flex"`, `"priority"`, `"default"`, `null`, `""`} {
					body := `{"model":"fixture","service_tier":` + provided + `}`
					wire = &httpclient.Request{APIFormat: route.format.String(), Body: []byte(body)}
					got, err = mw.OnOutboundRawRequest(t.Context(), wire)
					require.NoError(t, err)
					require.Equal(t, body, string(got.Body))
				}
			}
		})
	}
}

func TestChannelServiceTierIsolation(t *testing.T) {
	const raw = `{"model":"fixture"}`
	for _, provider := range []channel.Type{channel.TypeCodex, channel.TypeFenno, channel.TypeXaiResponses, channel.TypeAnthropic} {
		out := serviceTierTestOutbound(provider, objects.CodexSpeedFast)
		wire := &httpclient.Request{APIFormat: llm.APIFormatOpenAIResponse.String(), Body: []byte(raw)}
		got, err := applyChannelServiceTier(out).OnOutboundRawRequest(t.Context(), wire)
		require.NoError(t, err)
		require.Equal(t, raw, string(got.Body), provider)
	}
	out := serviceTierTestOutbound(channel.TypeOpenaiResponses, objects.CodexSpeedFast)
	mw := applyChannelServiceTier(out)
	checkUnchanged := func(wire *httpclient.Request) {
		t.Helper()
		before := string(wire.Body)
		got, err := mw.OnOutboundRawRequest(t.Context(), wire)
		require.NoError(t, err)
		require.Equal(t, before, string(got.Body))
	}
	for _, format := range []llm.APIFormat{llm.APIFormatOpenAISearch, llm.APIFormatOpenAIResponseCompact, llm.APIFormatOpenAIImageGeneration, llm.APIFormatOpenAIRealtimeWebSocket, llm.APIFormatAnthropicMessage} {
		checkUnchanged(&httpclient.Request{APIFormat: format.String(), Body: []byte(raw)})
	}
	wire := &httpclient.Request{APIFormat: llm.APIFormatOpenAIResponse.String(), Body: []byte(raw)}
	for _, body := range []string{"", `[]`, `{"broken":`, `null`} {
		checkUnchanged(&httpclient.Request{APIFormat: wire.APIFormat, Body: []byte(body)})
	}
	wire.ContentType = "multipart/form-data"
	checkUnchanged(wire)
	wire.ContentType = "application/json"
	out.state.LlmRequest.RequestType = llm.RequestTypeImage
	checkUnchanged(wire)
	out.state.LlmRequest.RequestType = llm.RequestTypeChat
	out.state.LlmRequest.ServiceTier = lo.ToPtr("flex")
	checkUnchanged(wire)
	out.state.LlmRequest.ServiceTier = nil
	out.state.LlmRequest.RawRequest = &httpclient.Request{Body: []byte(`{"service_tier":null}`)}
	checkUnchanged(wire)
	out.state.LlmRequest.RawRequest = nil
	out.state.RawRequest = &httpclient.Request{JSONBody: []byte(`{"service_tier":"flex"}`)}
	checkUnchanged(wire)
}

func TestChannelServiceTierPassThroughAndRetry(t *testing.T) {
	const raw = `{"model":"fixture","messages":[],"extension":true}`
	out := serviceTierTestOutbound(channel.TypeOpenai, objects.CodexSpeedFast)
	out.GetCurrentChannel().Settings = &objects.ChannelSettings{
		PassThroughBody:        lo.ToPtr(true),
		BodyOverrideOperations: []objects.OverrideOperation{{Op: objects.OverrideOpSet, Path: "service_tier", Value: "flex"}},
	}
	out.state.LlmRequest.RawRequest = &httpclient.Request{Body: []byte(raw)}
	out.state.LlmRequest.APIFormat = llm.APIFormatOpenAIChatCompletion
	wire := &httpclient.Request{APIFormat: llm.APIFormatOpenAIChatCompletion.String(), Body: []byte(`{"messages":[]}`)}
	wire, err := applyPassThroughRequestBody(out, nil).OnOutboundRawRequest(t.Context(), wire)
	require.NoError(t, err)
	require.True(t, out.state.PassThroughApplied)
	mw := applyChannelServiceTier(out)
	wire, err = mw.OnOutboundRawRequest(t.Context(), wire)
	require.NoError(t, err)
	require.Equal(t, "priority", gjson.GetBytes(wire.Body, "service_tier").String())
	require.True(t, gjson.GetBytes(wire.Body, "extension").Bool())
	wire, err = applyOverrideRequestBody(out).OnOutboundRawRequest(t.Context(), wire)
	require.NoError(t, err)
	require.Equal(t, "flex", gjson.GetBytes(wire.Body, "service_tier").String())
	require.Equal(t, raw, string(out.state.LlmRequest.RawRequest.Body))
	out.state.CurrentCandidate = serviceTierTestOutbound(channel.TypeOpenai, objects.CodexSpeedStandard).state.CurrentCandidate
	wire = &httpclient.Request{APIFormat: llm.APIFormatOpenAIChatCompletion.String(), Body: out.state.LlmRequest.RawRequest.Body}
	wire, err = mw.OnOutboundRawRequest(t.Context(), wire)
	require.NoError(t, err)
	require.Equal(t, "default", gjson.GetBytes(wire.Body, "service_tier").String())
	require.Equal(t, raw, string(out.state.LlmRequest.RawRequest.Body))
}
