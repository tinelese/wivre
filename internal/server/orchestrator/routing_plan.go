package orchestrator

import (
	"cmp"
	"context"
	"slices"
	"time"

	"github.com/viterin/partial"

	"github.com/tinelese/wivre/internal/server/biz"
)

// Chat and Realtime share ordering rules, limit windows, breaker and cursor.
func newRoutingLoadBalancers(channels *biz.ChannelService, manager *ChannelLimiterManager) map[string]*LoadBalancer {
	var metrics ChannelMetricsProvider
	var selections ChannelSelectionTracker
	if channels != nil {
		metrics, selections = channels, channels
	}
	limits := NewRateLimitAwareStrategy(manager.requestTracker, manager)
	failover := NewLoadBalancer(nil, selections, limits)
	failover.primaryBackup = true
	protected := NewLoadBalancer(nil, selections, limits)
	protected.primaryBackup = true
	protected.modelBreaker = manager.modelBreaker

	return map[string]*LoadBalancer{
		biz.LoadBalancerStrategyAdaptive: NewLoadBalancer(metrics, selections,
			NewErrorAwareStrategy(), NewWeightRoundRobinStrategy(), NewLatencyAwareStrategy(), limits),
		biz.LoadBalancerStrategyFailover:       failover,
		biz.LoadBalancerStrategyCircuitBreaker: protected,
		biz.LoadBalancerStrategyRoundRobin: NewLoadBalancer(metrics, selections, limits).
			WithoutWeightTieBreaker().WithRoundRobinHealthFilter(NewRoundRobinHealthStrategy()).
			WithSharedRoundRobinCursor(manager.RoundRobinCursorStore()),
	}
}

// These are ordering classes, not admission grants. A concurrent request can
// consume a slot or acquire a probe after the plan is assembled. Dispatch
// remains responsible for checking the actual limits and taking the lease.
type routingAvailability uint8

const (
	routeAvailable routingAvailability = iota
	routeDegraded
	routeRateLimited
	routeCircuitOpen
)

type routingSnapshot struct {
	availability routingAvailability
	rateScore    float64
	exhaustedBy  string
	rateDetails  map[string]any
	metrics      *biz.AggregatedMetrics
	metricsErr   error
}

// forRequest snapshots readiness before pinning or top-K truncation, including
// singleton groups. The configured balancer and strategies are shared across
// requests and must never hold request-scoped state.
func (lb *LoadBalancer) forRequest(ctx context.Context, model string, pools ...[]*ChannelModelsCandidate) *LoadBalancer {
	if lb == nil || lb.snapshot != nil {
		return lb
	}
	total := 0
	for _, pool := range pools {
		total += len(pool)
	}
	if total < 2 && lb.modelBreaker == nil {
		// Dispatch checks the actual limits. With no choice to rank only
		// a breaker needs an early read, for lazy recovery of expired state.
		return lb
	}
	var limits *RateLimitAwareStrategy
	limitIndex := -1
	for i, strategy := range lb.strategies {
		if s, ok := strategy.(*RateLimitAwareStrategy); ok {
			limits, limitIndex = s, i
			break
		}
	}
	if limits == nil && lb.modelBreaker == nil && lb.roundRobinHealthFilter == nil && !lb.primaryBackup {
		return lb
	}
	local := *lb
	local.snapshot = make(map[int]routingSnapshot, total)
	debug := lb.debug || IsDebugEnabled(ctx)
	for _, pool := range pools {
		for _, candidate := range pool {
			channel := candidate.Channel
			if _, exists := local.snapshot[channel.ID]; exists {
				continue
			}
			var snapshot routingSnapshot
			if lb.roundRobinHealthFilter != nil {
				snapshot.metrics, snapshot.metricsErr = lb.channelMetrics(ctx, channel)
				if lb.roundRobinHealthFilter.IsUnhealthy(snapshot.metrics) {
					snapshot.availability = routeDegraded
				}
			}
			if limits != nil {
				if debug {
					snapshot.rateDetails = make(map[string]any)
				}
				snapshot.rateScore, snapshot.exhaustedBy = limits.score(channel, snapshot.rateDetails)
				if snapshot.exhaustedBy != "" {
					snapshot.availability = routeRateLimited
				}
			}
			if lb.modelBreaker != nil && model != "" {
				// This also applies the breaker's lazy recovery on singleton
				// and sticky paths. Only dispatch may consume a probe.
				weight := lb.modelBreaker.GetEffectiveWeight(ctx, channel.ID, model, 1)
				switch {
				case weight <= 0:
					snapshot.availability = routeCircuitOpen
				case weight < 1:
					snapshot.availability = max(snapshot.availability, routeDegraded)
				}
			}
			local.snapshot[channel.ID] = snapshot
		}
	}
	if limits != nil && !lb.primaryBackup {
		local.strategies = slices.Clone(lb.strategies)
		frozen := *limits
		frozen.snapshot = local.snapshot
		local.strategies[limitIndex] = &frozen
	}
	return &local
}

func (lb *LoadBalancer) availability(candidate *ChannelModelsCandidate) routingAvailability {
	if lb == nil || candidate == nil || candidate.Channel == nil {
		return routeAvailable
	}
	return lb.snapshot[candidate.Channel.ID].availability
}

// sortPrimaryBackup uses a lexicographic comparison. Neither spare capacity
// nor a tie-break can outweigh an administrator's explicit primary channel.
func (lb *LoadBalancer) sortPrimaryBackup(ctx context.Context, candidates []*ChannelModelsCandidate, model string, topK int, track bool) []*ChannelModelsCandidate {
	started := time.Now()
	ordered := slices.Clone(candidates)
	partial.SortFunc(ordered, topK, func(a, b *ChannelModelsCandidate) int {
		aHealth, bHealth := lb.snapshot[a.Channel.ID], lb.snapshot[b.Channel.ID]
		return cmp.Or(
			cmp.Compare(aHealth.availability, bHealth.availability),
			cmp.Compare(max(b.Channel.OrderingWeight, 0), max(a.Channel.OrderingWeight, 0)),
			cmp.Compare(bHealth.rateScore, aHealth.rateScore),
			cmp.Compare(a.Channel.ID, b.Channel.ID),
		)
	})
	ordered = ordered[:topK]
	if lb.debug || IsDebugEnabled(ctx) {
		decisions := make([]ChannelDecision, len(ordered))
		for i, candidate := range ordered {
			snapshot := lb.snapshot[candidate.Channel.ID]
			weight := float64(max(candidate.Channel.OrderingWeight, 0))
			decisions[i] = ChannelDecision{
				Channel: candidate.Channel, FinalRank: i + 1, TotalScore: weight,
				StrategyScores: []StrategyScore{
					{StrategyName: "AvailabilityClass", Score: float64(snapshot.availability)},
					{StrategyName: "Weight", Score: weight},
					{StrategyName: "RateLimitAware", Score: snapshot.rateScore},
				},
			}
		}
		lb.logDecision(ctx, candidates, model, decisions, topK, time.Since(started))
	}
	if track && len(ordered) != 0 {
		lb.TrackSelection(ordered[0])
	}
	return ordered
}

// bestRoute returns the highest eligible tier at the best availability.
// Neither pinning nor checking a lower-priority association allocates a pool.
func (lb *LoadBalancer) bestRoute(candidates []*ChannelModelsCandidate) (routingAvailability, int) {
	health, tier := routeCircuitOpen, routingTierFallbackOrder
	for _, candidate := range candidates {
		state := lb.availability(candidate)
		if state < health {
			health, tier = state, candidateRoutingTierOrder(candidate)
		} else if state == health {
			tier = min(tier, candidateRoutingTierOrder(candidate))
		}
		if health == routeAvailable && tier == routingTierPreferredOrder {
			break
		}
	}
	return health, tier
}

func (lb *LoadBalancer) canPin(id int, candidates []*ChannelModelsCandidate, best routingAvailability, tier int) bool {
	for _, candidate := range candidates {
		if candidate.Channel.ID != id {
			continue
		}
		state := lb.availability(candidate)
		return state != routeCircuitOpen && (state < best || state == best && candidateRoutingTierOrder(candidate) <= tier)
	}
	return false
}

// orderPools places channels with ordinary quota before pressured channels,
// then puts temporary rate limits last. Never spend a retry slot on a known
// open circuit. If every circuit is open, retain one candidate so dispatch
// can atomically recheck its probe lease and report a circuit error.
func (lb *LoadBalancer) orderPools(ordinary, pressured []*ChannelModelsCandidate) ([]*ChannelModelsCandidate, []*ChannelModelsCandidate) {
	if lb == nil || lb.snapshot == nil || len(pressured) == 0 && lb.modelBreaker == nil {
		return ordinary, pressured
	}
	var limited, blocked []*ChannelModelsCandidate
	ready := func(pool []*ChannelModelsCandidate) []*ChannelModelsCandidate {
		var usable []*ChannelModelsCandidate
		for i, candidate := range pool {
			state := lb.availability(candidate)
			if state < routeRateLimited {
				if usable != nil {
					usable = append(usable, candidate)
				}
				continue
			}
			if usable == nil {
				usable = make([]*ChannelModelsCandidate, i, len(pool))
				copy(usable, pool[:i])
			}
			if state == routeCircuitOpen {
				blocked = append(blocked, candidate)
			} else {
				limited = append(limited, candidate)
			}
		}
		if usable == nil {
			return pool
		}
		return usable
	}
	ordinary, pressured = ready(ordinary), ready(pressured)
	if len(ordinary) == 0 {
		ordinary, pressured = pressured, nil
	}
	if len(ordinary) == 0 {
		if len(limited) != 0 {
			return limited, nil
		}
		return blocked[:min(1, len(blocked))], nil
	}
	if len(limited) == 0 {
		return ordinary, pressured
	}
	if len(pressured) == 0 {
		// Availability is the outer sort key. Existing manual-switch
		// behavior is preserved when there are no quota standbys.
		return slices.Concat(ordinary, limited), nil
	}
	return ordinary, slices.Concat(pressured, limited)
}
