package orchestrator

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/transformer"
	openairesponses "github.com/tinelese/wivre/llm/transformer/openai/responses"
)

func standaloneSearchCandidate(id int, provider channel.Type, policy objects.WebSearchPolicy) *ChannelModelsCandidate {
	return &ChannelModelsCandidate{
		Channel: &biz.Channel{Channel: &ent.Channel{
			ID: id, Type: provider,
			Policies: objects.ChannelPolicies{WebSearch: policy},
		}},
		Models:    []biz.ChannelModelEntry{{RequestModel: "fixture", ActualModel: "fixture"}},
		APIFormat: llm.APIFormatOpenAISearch.String(),
	}
}

func TestWebSearchOrdinaryRoutes(t *testing.T) {
	req := &llm.Request{RequestType: llm.RequestTypeSearch, APIFormat: llm.APIFormatOpenAISearch}
	responses := standaloneSearchCandidate(1, channel.TypeOpenaiResponses, objects.WebSearchPolicyNative)
	custom := standaloneSearchCandidate(2, channel.TypeOpenai, objects.WebSearchPolicyNative)
	custom.Channel.Endpoints = []objects.ChannelEndpoint{{APIFormat: llm.APIFormatOpenAISearch.String(), Path: "/custom/search"}}
	chat := standaloneSearchCandidate(3, channel.TypeOpenai, objects.WebSearchPolicyNative)
	disabled := standaloneSearchCandidate(4, channel.TypeOpenaiResponses, objects.WebSearchPolicyOtherChannels)
	mcp := standaloneSearchCandidate(5, channel.TypeCodex, objects.WebSearchPolicyMCPOnly)
	realtime := standaloneSearchCandidate(6, channel.TypeOpenai, objects.WebSearchPolicyNative)
	realtime.Channel.Endpoints = custom.Channel.Endpoints
	realtime.Channel.Settings = &objects.ChannelSettings{Realtime: &objects.ChannelRealtimeConfig{Enabled: true}}
	candidates := []*ChannelModelsCandidate{disabled, custom, chat, responses, mcp, realtime}
	selector := WithWebSearchSelector(&mockSelector{candidates: candidates})
	got, err := selector.Select(t.Context(), req)
	require.NoError(t, err)
	require.Equal(t, []*ChannelModelsCandidate{custom, responses}, got)
	require.Same(t, disabled, candidates[0], "filtering must not mutate shared candidates")

	// Policy also guards dispatch and a reloaded channel on retry.
	require.False(t, disabled.Channel.AllowsStandaloneSearch())
	require.False(t, chat.Channel.AllowsStandaloneSearch())
	require.False(t, realtime.Channel.AllowsStandaloneSearch())
	require.True(t, custom.Channel.AllowsStandaloneSearch())
	require.True(t, responses.Channel.AllowsStandaloneSearch())
	custom.Channel.Outbounds = map[string]transformer.Outbound{}
	require.False(t, custom.Channel.AllowsStandaloneSearch(), "a built channel must have a search transformer")
	custom.Channel.Outbounds[llm.APIFormatOpenAISearch.String()] = &openairesponses.SearchOutboundTransformer{}
	require.True(t, custom.Channel.AllowsStandaloneSearch())
	custom.Channel.Policies.WebSearch = objects.WebSearchPolicyOtherChannels
	responses.Channel.Policies.WebSearch = objects.WebSearchPolicyOtherChannels
	got, err = selector.Select(t.Context(), req)
	require.NoError(t, err)
	require.Empty(t, got)

	// Standalone routing must leave ordinary requests and their tools alone.
	ordinary := &llm.Request{RequestType: llm.RequestTypeChat, APIFormat: llm.APIFormatOpenAIResponse, Tools: []llm.Tool{{Type: "web_search"}}}
	got, err = WithWebSearchSelector(&mockSelector{candidates: []*ChannelModelsCandidate{disabled, custom}}).Select(t.Context(), ordinary)
	require.NoError(t, err)
	require.Equal(t, []*ChannelModelsCandidate{disabled, custom}, got)
	require.Same(t, ordinary, applyWebSearchPolicy(ordinary, custom.Channel))
}

func TestWebSearchOrdinaryRoutesRespectProfileAndCodex(t *testing.T) {
	req := &llm.Request{RequestType: llm.RequestTypeSearch, APIFormat: llm.APIFormatOpenAISearch}
	ordinary := standaloneSearchCandidate(1, channel.TypeOpenaiResponses, objects.WebSearchPolicyNative)
	codex := standaloneSearchCandidate(2, channel.TypeCodex, objects.WebSearchPolicyMCPOnly)
	codex.Channel.Settings = &objects.ChannelSettings{CodexSearchOnly: true}
	source := &mockSelector{candidates: []*ChannelModelsCandidate{ordinary, codex}}
	check := func(allowed []int, want ...*ChannelModelsCandidate) {
		t.Helper()
		got, err := WithWebSearchSelector(WithSelectedChannelsSelector(source, allowed)).Select(t.Context(), req)
		require.NoError(t, err)
		require.Len(t, got, len(want))
		for i, candidate := range want {
			require.Same(t, candidate, got[i])
		}
	}
	check([]int{1, 2}, codex)
	check([]int{1}, ordinary)
	check([]int{9})
	codex.Channel.Policies.WebSearch = objects.WebSearchPolicyOtherChannels
	check([]int{1, 2}, ordinary)
	check([]int{2})
	ordinary.Channel.Policies.WebSearch = objects.WebSearchPolicyOtherChannels
	check([]int{1, 2})
}

func TestWebSearchRequiresExplicitEndpointPerModel(t *testing.T) {
	req := &llm.Request{Model: "fixture", RequestType: llm.RequestTypeSearch, APIFormat: llm.APIFormatOpenAISearch}
	mixed := standaloneSearchCandidate(1, channel.TypeOpenaiResponses, objects.WebSearchPolicyNative)
	mixed.Channel.Settings = &objects.ChannelSettings{ModelProtocols: []objects.ModelProtocol{
		{Model: "generation", APIFormats: []string{llm.APIFormatOpenAIResponse.String()}},
	}}
	mixed.Models = []biz.ChannelModelEntry{
		{RequestModel: "fixture", ActualModel: "generation"},
		{RequestModel: "fixture", ActualModel: "search"},
	}
	chat := standaloneSearchCandidate(2, channel.TypeOpenai, objects.WebSearchPolicyNative)
	got := populateAPIFormat(t.Context(), []*ChannelModelsCandidate{chat, mixed}, req)
	require.Len(t, got, 1)
	require.Same(t, mixed, got[0])
	require.Len(t, mixed.Models, 1)
	require.Equal(t, "search", mixed.Models[0].ActualModel)
	require.Equal(t, llm.APIFormatOpenAISearch.String(), mixed.APIFormat)
	require.Equal(t, []string{mixed.APIFormat}, mixed.modelAPIFormats)
}
