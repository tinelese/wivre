package orchestrator

import (
	"context"
	"time"

	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/biz/provider_quota"
	"github.com/tinelese/wivre/llm"
)

// QuotaRoutingGate applies the quota routing policy for one request.
type QuotaRoutingGate struct {
	provider            ProviderQuotaStatusProvider
	defaultMode         objects.QuotaRoutingMode
	droppedCount        int
	reserveDroppedCount int
}

func NewQuotaRoutingGate(provider ProviderQuotaStatusProvider, settings biz.QuotaRoutingSettings) *QuotaRoutingGate {
	return &QuotaRoutingGate{
		provider:    provider,
		defaultMode: settings.DefaultMode,
	}
}

// DroppedCount reports how many candidates were removed from the preferred
// routing list by the last Filter call. Reserved last-resort candidates count
// as dropped for this metric: they are not routed to while the preferred list
// is usable, they are only retried after it is exhausted.
func (g *QuotaRoutingGate) DroppedCount() int {
	if g == nil {
		return 0
	}

	return g.droppedCount
}

// Filter evaluates every candidate before applying the two-phase routing rule.
// It returns the candidates eligible for the preferred routing list plus the
// pressured (sticky-only) candidates that backpressure removed only because an
// open candidate exists. The caller appends those after the preferred
// candidates, so a request whose preferred candidates all fail can still fall
// back to a channel that is close to its quota but not exhausted. Exhausted
// candidates are never returned as fallbacks: retrying them cannot succeed
// before the quota window resets.
func (g *QuotaRoutingGate) Filter(
	ctx context.Context,
	candidates []*ChannelModelsCandidate,
	req *llm.Request,
	stickyID int,
) (preferred, lastResort []*ChannelModelsCandidate) {
	if g != nil {
		g.droppedCount = 0
		g.reserveDroppedCount = 0
	}
	if g == nil || g.provider == nil || len(candidates) == 0 {
		return candidates, nil
	}

	limitType := provider_quota.RequestModality(req.Image != nil || isStandaloneImage(req))
	preferred = make([]*ChannelModelsCandidate, 0, len(candidates))
	for _, candidate := range candidates {
		if g.reserveBlocks(ctx, candidate, req) {
			g.reserveDroppedCount++
			g.logDecision(ctx, candidate, quotaRoutingDecision{reason: "quota_reserve_threshold"}, false)
			continue
		}
		decision := g.evaluate(ctx, candidate, limitType, stickyID)
		switch {
		case decision.keepPhaseOne:
			preferred = append(preferred, decision.candidate)
		case decision.keepPhaseTwo:
			lastResort = append(lastResort, decision.candidate)
		}
		g.logDecision(ctx, candidate, decision, false)
	}

	if len(preferred) == 0 && len(lastResort) > 0 {
		if log.DebugEnabled(ctx) {
			log.Debug(ctx, "quota routing phase two fallback", log.Int("candidate_count", len(lastResort)))
			for _, candidate := range lastResort {
				g.logDecision(ctx, candidate, quotaRoutingDecision{mode: objects.QuotaRoutingModeBackpressure, state: provider_quota.RoutingStickyOnly}, true)
			}
		}
		preferred, lastResort = lastResort, nil
	}
	g.droppedCount = len(candidates) - len(preferred)
	return preferred, lastResort
}

type quotaRoutingDecision struct {
	candidate    *ChannelModelsCandidate
	mode         objects.QuotaRoutingMode
	state        provider_quota.RoutingState
	reason       string
	keepPhaseOne bool
	keepPhaseTwo bool
}

func (g *QuotaRoutingGate) evaluate(
	ctx context.Context,
	candidate *ChannelModelsCandidate,
	limitType provider_quota.QuotaLimitType,
	stickyID int,
) quotaRoutingDecision {
	mode := g.defaultMode
	if candidate.Channel.Settings != nil && candidate.Channel.Settings.QuotaRoutingMode != "" {
		mode = candidate.Channel.Settings.QuotaRoutingMode
	}
	if mode != objects.QuotaRoutingModeRemoveOnExhausted &&
		mode != objects.QuotaRoutingModeBackpressure &&
		mode != objects.QuotaRoutingModeIgnoreQuota {
		mode = objects.QuotaRoutingModeRemoveOnExhausted
	}

	decision := quotaRoutingDecision{
		candidate: candidate,
		mode:      mode,
		state:     provider_quota.RoutingUnknown,
	}
	if mode == objects.QuotaRoutingModeIgnoreQuota {
		decision.keepPhaseOne = true
		decision.keepPhaseTwo = true
		decision.reason = "ignore_quota"
		return decision
	}

	status := g.provider.GetQuotaStatus(ctx, candidate.Channel.ID)
	if status == nil {
		decision.keepPhaseOne = true
		decision.keepPhaseTwo = true
		decision.reason = "quota_status_unknown"
		return decision
	}

	now := time.Now()
	if len(candidate.Models) > 0 {
		// Most routes retain every alias. Allocate and copy only on the
		// first exclusion, keeping a caller's reusable candidate untouched.
		var filtered *ChannelModelsCandidate
		hasFormats := len(candidate.modelAPIFormats) == len(candidate.Models)
		usableCount := 0
		for i, entry := range candidate.Models {
			limits := provider_quota.FilterLimitsForModel(status.Limits, entry.ActualModel)
			state, reason := provider_quota.EvaluateQuotaRouting(limits, string(status.Status), limitType, now)
			if state == provider_quota.RoutingExhausted {
				if filtered == nil {
					local := *candidate
					local.Models = make([]biz.ChannelModelEntry, i, len(candidate.Models)-1)
					copy(local.Models, candidate.Models[:i])
					local.modelAPIFormats = nil
					if hasFormats {
						local.modelAPIFormats = make([]string, i, len(candidate.Models)-1)
						copy(local.modelAPIFormats, candidate.modelAPIFormats[:i])
					}
					filtered = &local
				}
				continue
			}
			if usableCount == 0 {
				decision.state, decision.reason = state, reason
			}
			usableCount++
			if filtered != nil {
				filtered.Models = append(filtered.Models, entry)
				if hasFormats {
					filtered.modelAPIFormats = append(filtered.modelAPIFormats, candidate.modelAPIFormats[i])
				}
			}
		}
		if usableCount == 0 {
			decision.state = provider_quota.RoutingExhausted
			decision.reason = "exhausted"
			return decision
		}
		if filtered != nil {
			if hasFormats {
				filtered.APIFormat = filtered.modelAPIFormats[0]
			}
			decision.candidate = filtered
		}
	} else {
		decision.state, decision.reason = provider_quota.EvaluateQuotaRouting(
			status.Limits,
			string(status.Status),
			limitType,
			now,
		)
		if decision.state == provider_quota.RoutingExhausted {
			decision.reason = "exhausted"
			return decision
		}
	}

	switch mode {
	case objects.QuotaRoutingModeRemoveOnExhausted:
		decision.keepPhaseOne = true
		decision.keepPhaseTwo = true
	case objects.QuotaRoutingModeBackpressure:
		decision.keepPhaseOne = decision.state == provider_quota.RoutingOpen ||
			decision.state == provider_quota.RoutingUnknown ||
			(decision.state == provider_quota.RoutingStickyOnly && candidate.Channel.ID == stickyID && stickyID != 0)
		decision.keepPhaseTwo = decision.state == provider_quota.RoutingStickyOnly
	default:
		decision.keepPhaseOne = true
		decision.keepPhaseTwo = true
	}

	return decision
}

func (g *QuotaRoutingGate) logDecision(
	ctx context.Context,
	candidate *ChannelModelsCandidate,
	decision quotaRoutingDecision,
	phaseTwo bool,
) {
	if !log.DebugEnabled(ctx) {
		return
	}

	reason := decision.reason
	if phaseTwo {
		reason = "no_alternative_fallback"
	}
	log.Debug(ctx, "quota routing candidate decision",
		log.Int("channel_id", candidate.Channel.ID),
		log.String("mode", string(decision.mode)),
		log.String("state", string(decision.state)),
		log.String("reason", reason),
		log.Bool("phase_two", phaseTwo),
	)
}

// QuotaRoutingSelector keeps quota routing enabled when no load balancer is configured.
type QuotaRoutingSelector struct {
	wrapped CandidateSelector
	gate    *QuotaRoutingGate
}

// WithQuotaRoutingSelector keeps quota routing enabled when no load balancer is
// configured.
func WithQuotaRoutingSelector(wrapped CandidateSelector, gate *QuotaRoutingGate) *QuotaRoutingSelector {
	return &QuotaRoutingSelector{wrapped: wrapped, gate: gate}
}

func (s *QuotaRoutingSelector) Select(ctx context.Context, req *llm.Request) ([]*ChannelModelsCandidate, error) {
	// Even without a scoring strategy, preserve the same admission, parent
	// preference, routing tiers and association priorities.
	selector := WithLoadBalancedSelector(s.wrapped, nil, &biz.RetryPolicy{})
	selector.quotaGate = s.gate
	return selector.SelectAll(ctx, req)
}
