package orchestrator

import (
	"testing"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm"
)

var searchCandidateBenchmarkSink []*ChannelModelsCandidate

func BenchmarkSearchOnlyGenerationFilter(b *testing.B) {
	candidates := make([]*ChannelModelsCandidate, 32)
	for i := range candidates {
		candidates[i] = &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{Type: channel.TypeCodex}}}
	}
	req := &llm.Request{RequestType: llm.RequestTypeChat, APIFormat: llm.APIFormatOpenAIResponse}
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		searchCandidateBenchmarkSink = filterSearchOnlyCandidates(candidates, req, b.Context())
	}
}

func BenchmarkStandaloneSearchSelection(b *testing.B) {
	candidates := make([]*ChannelModelsCandidate, 32)
	for i := range candidates {
		candidates[i] = &ChannelModelsCandidate{Channel: &biz.Channel{Channel: &ent.Channel{Type: channel.TypeCodex}}}
	}
	selector := WithWebSearchSelector(&mockSelector{candidates: candidates})
	req := &llm.Request{RequestType: llm.RequestTypeSearch, APIFormat: llm.APIFormatOpenAISearch}
	b.ReportAllocs()
	b.ResetTimer()
	for b.Loop() {
		var err error
		searchCandidateBenchmarkSink, err = selector.Select(b.Context(), req)
		if err != nil {
			b.Fatal(err)
		}
	}
}
