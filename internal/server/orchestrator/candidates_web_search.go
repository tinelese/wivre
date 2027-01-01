package orchestrator

import (
	"context"

	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/llm"
)

// WebSearchSelector prefers Codex channels that support the standalone
// openai/search protocol. Otherwise keep eligible ordinary search routes in
// their existing order. Never add channels outside the profile-filtered set.
type WebSearchSelector struct {
	wrapped CandidateSelector
}

func WithWebSearchSelector(wrapped CandidateSelector) *WebSearchSelector {
	return &WebSearchSelector{wrapped: wrapped}
}

func (s *WebSearchSelector) Select(ctx context.Context, req *llm.Request) ([]*ChannelModelsCandidate, error) {
	candidates, err := s.wrapped.Select(ctx, req)
	if err != nil {
		return nil, err
	}
	candidates = filterSearchOnlyCandidates(candidates, req, ctx)

	if len(candidates) == 0 || req == nil || req.APIFormat != llm.APIFormatOpenAISearch ||
		(req.RequestType != "" && req.RequestType != llm.RequestTypeSearch) {
		return candidates, nil
	}

	// Never upgrade a generation-only model restriction to a search endpoint.
	// Legacy selectors may leave the format unset until dispatch.
	eligible := func(candidate *ChannelModelsCandidate) bool {
		return candidate != nil &&
			(candidate.APIFormat == "" || candidate.APIFormat == llm.APIFormatOpenAISearch.String()) &&
			candidate.Channel.AllowsStandaloneSearch()
	}
	preferred := false
	for _, candidate := range candidates {
		if candidate != nil && candidate.Channel != nil && candidate.Channel.Type == channel.TypeCodex && eligible(candidate) {
			preferred = true
			break
		}
	}
	keep := func(candidate *ChannelModelsCandidate) bool {
		return eligible(candidate) && (!preferred || candidate.Channel.Type == channel.TypeCodex)
	}
	// Most requests already contain only eligible Codex candidates. Reuse that
	// immutable slice; copy only when an exclusion is actually necessary.
	selected := candidates
	for i, candidate := range candidates {
		if keep(candidate) {
			continue
		}
		selected = make([]*ChannelModelsCandidate, 0, len(candidates)-1)
		selected = append(selected, candidates[:i]...)
		for _, remaining := range candidates[i+1:] {
			if keep(remaining) {
				selected = append(selected, remaining)
			}
		}
		break
	}
	if log.DebugEnabled(ctx) {
		log.Debug(ctx, "selected standalone web search channels",
			log.Int("candidate_count", len(candidates)),
			log.Int("eligible_candidate_count", len(selected)),
			log.Bool("preferred_codex", preferred))
	}
	return selected, nil
}
