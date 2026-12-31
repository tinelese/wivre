package orchestrator

import (
	"context"
	"io"
	"net/http"
	"testing"
	"time"

	"github.com/samber/lo"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/providerquotastatus"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/biz/provider_quota"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
	"github.com/tinelese/wivre/llm/pipeline"
	"github.com/tinelese/wivre/llm/transformer/openai"
)

func TestRoutingReadinessPrecedesTierAndAffinity(t *testing.T) {
	for _, strategy := range []string{biz.LoadBalancerStrategyAdaptive, biz.LoadBalancerStrategyFailover, biz.LoadBalancerStrategyCircuitBreaker, biz.LoadBalancerStrategyRoundRobin} {
		t.Run(strategy, func(t *testing.T) {
			ctx := contexts.WithTrace(t.Context(), &ent.Trace{ID: 11, ThreadID: 22})
			manager := NewChannelLimiterManager()
			manager.requestTracker.SetCooldown(1, time.Now().Add(time.Hour))
			lb := newRoutingLoadBalancers(nil, manager)[strategy]
			limited := stickyTestCandidateWithTier(1, -10, objects.RoutingTierPreferred)
			limited.Channel.OrderingWeight = 100
			fallback := stickyTestCandidateWithTier(2, 0, objects.RoutingTierStandard)
			thread := stickyTestCandidateWithTier(3, 10, objects.RoutingTierStandard)
			selector := WithTraceStickyLoadBalancedSelector(
				&staticChannelSelector{candidates: []*ChannelModelsCandidate{limited, fallback, thread}},
				lb,
				&biz.RetryPolicy{Enabled: true, MaxChannelRetries: 2, TraceStickyMode: biz.TraceStickyPreferPreviousChannel},
				&fakePreviousChannelProvider{traceChannelIDs: map[int]int{11: 1}, threadChannelIDs: map[int]int{22: 3}},
			)
			got, err := selector.Select(ctx, &llm.Request{Model: "m"})
			require.NoError(t, err)
			require.Equal(t, []int{3, 2, 1}, quotaRoutingIDs(got))
			require.True(t, got[0].TraceSticky)
			require.False(t, thread.TraceSticky, "the original candidate is reusable")
			require.Nil(t, lb.snapshot, "channel state must not leak across requests")
		})
	}
}

func TestAdaptiveZeroWeightUsesDefaultForColdStartTies(t *testing.T) {
	lb := newRoutingLoadBalancers(nil, NewChannelLimiterManager())[biz.LoadBalancerStrategyAdaptive]
	candidates := metricsTestCandidates(1, 2)
	candidates[0].Channel.OrderingWeight = 1
	for _, ctx := range []context.Context{t.Context(), EnableDebugMode(t.Context(), nil)} {
		for _, weight := range []int{0, 100} {
			candidates[1].Channel.OrderingWeight = weight
			got := lb.Sort(ctx, candidates, "m", false, 1)
			require.Equal(t, []int{2}, quotaRoutingIDs(got))
		}
	}
}

func TestRoutingFailoverUsesWeightThenHeadroomThenID(t *testing.T) {
	for _, strategy := range []string{biz.LoadBalancerStrategyFailover, biz.LoadBalancerStrategyCircuitBreaker} {
		t.Run(strategy, func(t *testing.T) {
			manager := NewChannelLimiterManager()
			lb := newRoutingLoadBalancers(nil, manager)[strategy]
			primary := stickyTestCandidate(4, 0)
			primary.Channel.Settings = &objects.ChannelSettings{RateLimit: &objects.ChannelRateLimit{RPM: lo.ToPtr(int64(2))}}
			primary.Channel.OrderingWeight = 1
			others := []*ChannelModelsCandidate{stickyTestCandidate(3, 0), primary, stickyTestCandidate(2, 0)}
			require.True(t, manager.requestTracker.TryAcquireRequest(4, 2))
			for _, ctx := range []context.Context{t.Context(), EnableDebugMode(t.Context(), nil)} {
				require.Equal(t, []int{4, 2, 3}, quotaRoutingIDs(lb.Sort(ctx, others, "m", false, 0)))
				primary.Channel.OrderingWeight = 0
				require.Equal(t, []int{2, 3, 4}, quotaRoutingIDs(lb.Sort(ctx, others, "m", false, 0)))
				primary.Channel.OrderingWeight = 1
			}
			require.True(t, manager.requestTracker.TryAcquireRequest(4, 2))
			primary.Channel.OrderingWeight = 100
			require.Equal(t, []int{2, 3, 4}, quotaRoutingIDs(lb.Sort(t.Context(), others, "m", false, 0)))
		})
	}
}

func TestRoutingCircuitIsolationBeforeTruncationAndStickySelection(t *testing.T) {
	ctx := contexts.WithTrace(t.Context(), &ent.Trace{ID: 11})
	manager := NewChannelLimiterManager()
	breaker := manager.modelBreaker
	lb := newRoutingLoadBalancers(nil, manager)[biz.LoadBalancerStrategyCircuitBreaker]
	first := stickyTestCandidateWithTier(1, 0, objects.RoutingTierPreferred)
	second := stickyTestCandidateWithTier(2, 10, objects.RoutingTierFallback)
	base := &staticChannelSelector{candidates: []*ChannelModelsCandidate{first, second}}
	selector := WithTraceStickyLoadBalancedSelector(base, lb, &biz.RetryPolicy{TraceStickyMode: biz.TraceStickyPreferPreviousChannel},
		&fakePreviousChannelProvider{traceChannelIDs: map[int]int{11: 1}})
	for range biz.DefaultModelCircuitBreakerPolicy().OpenThreshold {
		breaker.RecordError(ctx, 1, "m", false)
	}
	got, err := selector.Select(ctx, &llm.Request{Model: "m"})
	require.NoError(t, err)
	require.Equal(t, []int{2}, quotaRoutingIDs(got), "zero automatic retries must still choose a viable first attempt")
	require.False(t, got[0].TraceSticky)

	other, err := selector.Select(ctx, &llm.Request{Model: "other"})
	require.NoError(t, err)
	require.Equal(t, []int{1}, quotaRoutingIDs(other))
	require.True(t, other[0].TraceSticky)

	base.candidates = []*ChannelModelsCandidate{first}
	tracker := &mockSelectionTracker{}
	lb.selectionTracker = tracker
	got, err = selector.Select(ctx, &llm.Request{Model: "m"})
	require.NoError(t, err)
	require.Len(t, got, 1)
	require.Empty(t, tracker.selections, "a blocked route must not inflate the adaptive load window")
	outbound := &PersistentOutboundTransformer{state: &PersistenceState{
		OriginalModel: "m", CurrentCandidate: got[0],
		RoutingPolicy: EffectiveRoutingPolicy{LoadBalancerStrategy: biz.LoadBalancerStrategyCircuitBreaker},
	}}
	guard := &modelCircuitBreakerTracker{outbound: outbound, modelCircuitBreaker: breaker}
	_, err = guard.OnOutboundRawRequest(ctx, &httpclient.Request{})
	require.ErrorIs(t, err, errSkipCandidateByCircuitBreaker, "an unavailable singleton cannot pass the atomic dispatch check")
}

func TestRoutingRoundRobinSeparatesTierCursorsAndReusesMetrics(t *testing.T) {
	manager := NewChannelLimiterManager()
	balancer := newRoutingLoadBalancers(nil, manager)[biz.LoadBalancerStrategyRoundRobin]
	metrics := newCountingMetricsProvider()
	balancer.metricsProvider = metrics
	preferred := stickyTestCandidateWithTier(2, 0, objects.RoutingTierPreferred)
	standard := []*ChannelModelsCandidate{stickyTestCandidate(1, 0), stickyTestCandidate(3, 0)}
	base := &staticChannelSelector{candidates: append([]*ChannelModelsCandidate{preferred}, standard...)}
	selector := WithLoadBalancedSelector(base, balancer, &biz.RetryPolicy{Enabled: true, MaxChannelRetries: 2})
	req := &llm.Request{Model: "m"}
	got, err := selector.Select(t.Context(), req)
	require.NoError(t, err)
	require.Equal(t, []int{2, 1, 3}, quotaRoutingIDs(got))
	require.Equal(t, map[int]int{1: 1, 2: 1, 3: 1}, metrics.calls)
	base.candidates = standard
	for _, id := range []int{1, 3, 1} {
		got, err = selector.SelectAll(t.Context(), req)
		require.NoError(t, err)
		require.Equal(t, id, got[0].Channel.ID)
	}
}

func TestRoutingQuotaAndStickyFallbackDoNotAdvanceRoundRobin(t *testing.T) {
	ctx := contexts.WithTrace(t.Context(), &ent.Trace{ID: 10})
	base := []*ChannelModelsCandidate{quotaRoutingCandidate(1, ""), quotaRoutingCandidate(2, ""), quotaRoutingCandidate(3, "")}
	statuses := map[int]*biz.QuotaChannelStatus{2: quotaStickyOnlyStatus(), 3: quotaStickyOnlyStatus()}
	selector, _ := newQuotaRoutingSelector(base, statuses, biz.QuotaRoutingSettings{DefaultMode: objects.QuotaRoutingModeBackpressure})
	selector.loadBalancer = newRoutingLoadBalancers(nil, NewChannelLimiterManager())[biz.LoadBalancerStrategyRoundRobin]
	req := &llm.Request{Model: "m"}
	got, err := selector.Select(ctx, req)
	require.NoError(t, err)
	require.Equal(t, []int{2, 1, 3}, quotaRoutingIDs(got))
	require.True(t, got[0].TraceSticky)
	clear(statuses)
	for _, id := range []int{1, 2, 3} {
		got, err = selector.Select(t.Context(), req)
		require.NoError(t, err)
		require.Equal(t, id, got[0].Channel.ID)
	}
}

func TestRoutingHardLimitsPrecedeTierAndGuardian(t *testing.T) {
	ctx := WithSafeguardsReview(WithSafeguardsParent(t.Context()))
	link, ok := guardianReviewLink(ctx)
	require.True(t, ok)
	link.parent.attempt = &guardianParentAttempt{channelID: 1, responseID: "parent"}
	manager := NewChannelLimiterManager()
	parent := stickyTestCandidateWithTier(1, 0, objects.RoutingTierPreferred)
	parent.Channel.Settings = &objects.ChannelSettings{RateLimit: &objects.ChannelRateLimit{TPM: lo.ToPtr(int64(10))}}
	manager.requestTracker.AddTokens(1, 10)
	queued := stickyTestCandidateWithTier(2, 0, objects.RoutingTierPreferred)
	queued.Channel.Settings = &objects.ChannelSettings{RateLimit: &objects.ChannelRateLimit{MaxConcurrent: lo.ToPtr(int64(1)), QueueSize: lo.ToPtr(int64(1))}}
	limiter := manager.GetOrCreate(queued.Channel)
	limiter.inFlight = 1
	limiter.waiters.PushBack(&slotReq{})
	fallback := stickyTestCandidateWithTier(3, 0, objects.RoutingTierFallback)
	for strategy, lb := range newRoutingLoadBalancers(nil, manager) {
		selector := WithLoadBalancedSelector(&staticChannelSelector{candidates: []*ChannelModelsCandidate{parent, queued, fallback}}, lb, &biz.RetryPolicy{})
		got, err := selector.Select(ctx, &llm.Request{Model: "m"})
		require.NoError(t, err)
		require.Equal(t, []int{3}, quotaRoutingIDs(got), strategy)
	}
}

func TestRoutingStandbysUseTierAndWeightBeforeRetryLimit(t *testing.T) {
	ordinary := quotaRoutingCandidate(1, "")
	standby := quotaRoutingCandidate(2, "")
	standby.Priority = -10
	standby.Channel.Policies.RoutingTier = objects.RoutingTierFallback
	preferred := quotaRoutingCandidate(3, "")
	preferred.Channel.Policies.RoutingTier = objects.RoutingTierPreferred
	primary := quotaRoutingCandidate(4, "")
	primary.Channel.Policies.RoutingTier = objects.RoutingTierPreferred
	primary.Channel.OrderingWeight = 100
	reserved := quotaRoutingCandidate(5, objects.QuotaRoutingModeIgnoreQuota)
	reserved.Channel.Type = channel.TypeCodex
	reserved.Channel.Settings.QuotaReserve = &objects.ChannelQuotaReserve{FiveHourPercent: lo.ToPtr(80)}
	reserved.Channel.Policies.RoutingTier = objects.RoutingTierPreferred
	reserved.Priority = -100

	selector, _ := newQuotaRoutingSelector(
		[]*ChannelModelsCandidate{ordinary, standby, preferred, primary, reserved},
		map[int]*biz.QuotaChannelStatus{
			1: quotaRoutingStatus(providerquotastatus.StatusAvailable),
			2: quotaStickyOnlyStatus(), 3: quotaStickyOnlyStatus(), 4: quotaStickyOnlyStatus(), 5: quotaStickyOnlyStatus(),
		},
		biz.QuotaRoutingSettings{DefaultMode: objects.QuotaRoutingModeBackpressure},
	)
	manager := NewChannelLimiterManager()
	selector.loadBalancer = newRoutingLoadBalancers(nil, manager)[biz.LoadBalancerStrategyFailover]
	selector.retryPolicy.MaxChannelRetries = 1
	req := &llm.Request{Model: "m"}
	got, err := selector.Select(t.Context(), req)
	require.NoError(t, err)
	require.Equal(t, []int{1, 4}, quotaRoutingIDs(got))
	got, err = selector.SelectAll(t.Context(), req)
	require.NoError(t, err)
	require.Equal(t, []int{1, 4, 3, 2}, quotaRoutingIDs(got))
	manager.requestTracker.SetCooldown(1, time.Now().Add(time.Hour))
	selector.retryPolicy.Enabled = false
	got, err = selector.Select(t.Context(), req)
	require.NoError(t, err)
	require.Equal(t, []int{4}, quotaRoutingIDs(got), "a pressured, admissible candidate can replace an unavailable primary")
}

func TestRealtimeStickyRouteKeepsOnlyAdmittedModelAndQuote(t *testing.T) {
	ctx := contexts.WithTrace(t.Context(), &ent.Trace{ID: 10})
	index := make(realtimeRouteIndex)
	original := stickyTestCandidate(2, 0)
	specs := []realtimeCandidateRoute{
		{entry: biz.ChannelModelEntry{ActualModel: "claude-sonnet-4-6"}, format: "first", url: "wss://first.invalid", price: &biz.RealtimePriceSnapshot{}},
		{entry: biz.ChannelModelEntry{ActualModel: "gemini-3.8-flash"}, format: "second", url: "wss://second.invalid", price: &biz.RealtimePriceSnapshot{}},
	}
	selector, _ := newQuotaRoutingSelector(nil, map[int]*biz.QuotaChannelStatus{
		2: {Status: providerquotastatus.StatusAvailable, Limits: []provider_quota.QuotaLimitStatus{
			{Type: provider_quota.QuotaLimitTypeToken, Status: "exhausted", UsageRatio: 1, Window: "claude_gpt_7d", AvailabilityGroup: "antigravity_pool:claude_gpt"},
			{Type: provider_quota.QuotaLimitTypeToken, Status: "available", UsageRatio: 0.1, Window: "gemini_7d", AvailabilityGroup: "antigravity_pool:gemini"},
		}},
	}, biz.QuotaRoutingSettings{DefaultMode: objects.QuotaRoutingModeRemoveOnExhausted})
	selector.wrapped = realtimeCandidateEligibilitySelector{
		wrapped:  &staticChannelSelector{candidates: []*ChannelModelsCandidate{original}},
		eligible: func(candidate *ChannelModelsCandidate) bool { return index.register(candidate, specs) },
	}
	got, err := selector.SelectAll(ctx, &llm.Request{Model: "m", RequestType: llm.RequestTypeRealtime})
	require.NoError(t, err)
	require.Len(t, got, 1)
	require.True(t, got[0].TraceSticky)
	require.NotSame(t, original, got[0])
	require.Empty(t, original.Models)
	route, found := index.lookup(got[0])
	require.True(t, found)
	require.Equal(t, specs[1].entry, route.entry)
	require.Equal(t, specs[1].url, route.url)
	require.Same(t, specs[1].price, route.price)
	got[0].modelAPIFormats[0] = "first"
	_, found = index.lookup(got[0])
	require.False(t, found)
}

func TestAutomaticRetryIgnoresManualOnlyTarget(t *testing.T) {
	candidates := metricsTestCandidates(1, 2, 3)
	for _, candidate := range candidates {
		candidate.Models = []biz.ChannelModelEntry{{ActualModel: "m"}}
		candidate.TraceSticky = true
	}
	state := &PersistenceState{
		Settings:         &RequestSettings{RetryPolicy: biz.RetryPolicy{Enabled: true, MaxSingleChannelRetries: 1}},
		CurrentCandidate: candidates[0], ChannelModelsCandidates: candidates,
	}
	outbound := &PersistentOutboundTransformer{state: state}
	capacity := &llm.ResponseError{StatusCode: http.StatusInternalServerError, Detail: llm.ErrorDetail{Message: "model capacity reached"}}
	check := func(same bool) {
		t.Helper()
		require.True(t, outbound.HasAlternativeChannel())
		require.Equal(t, same, outbound.CanRetry(&httpclient.Error{StatusCode: http.StatusTooManyRequests}))
		require.Equal(t, same, outbound.CanRetry(&httpclient.Error{StatusCode: http.StatusServiceUnavailable}))
		require.Equal(t, same, outbound.CanRetry(io.ErrUnexpectedEOF))
		require.Equal(t, same, outbound.CanRetry(capacity))
		require.Equal(t, same, canRetryLocalCompactionStream(outbound, capacity))
	}
	check(true)
	state.Settings.RetryPolicy.MaxChannelRetries = 1
	check(false)
	require.NoError(t, outbound.NextChannel(t.Context()))
	check(true)
	require.NoError(t, outbound.NextAlternativeChannel(t.Context()))
	require.Equal(t, 3, outbound.GetCurrentChannel().ID)
	require.Equal(t, 1, outbound.automaticChannelSwitches)
}

type routingDeadlineExecutor struct {
	mockExecutor
	timeout time.Duration
}

func (executor *routingDeadlineExecutor) Do(ctx context.Context, req *httpclient.Request) (*httpclient.Response, error) {
	if deadline, ok := ctx.Deadline(); ok {
		executor.timeout = time.Until(deadline)
	}
	return executor.mockExecutor.Do(ctx, req)
}

func TestDisabledRetriesKeepTimeoutAndEmptyDetection(t *testing.T) {
	provider, err := openai.NewOutboundTransformer("https://example.invalid", "synthetic")
	require.NoError(t, err)
	policy := biz.RetryPolicy{Enabled: false, MaxChannelRetries: 2, MaxSingleChannelRetries: 2,
		NonStreamResponseTimeoutSeconds: 45, EmptyResponseDetection: true}
	candidates := metricsTestCandidates(1, 2)
	for _, candidate := range candidates {
		candidate.Channel.Outbound = provider
		candidate.Channel.Settings = &objects.ChannelSettings{MaxSingleChannelRetries: lo.ToPtr(2)}
		candidate.APIFormat = llm.APIFormatOpenAIChatCompletion.String()
		candidate.Models = []biz.ChannelModelEntry{{RequestModel: "m", ActualModel: "m"}}
	}
	state := &PersistenceState{OriginalModel: "m", Settings: &RequestSettings{RetryPolicy: policy}, ChannelModelsCandidates: candidates}
	outbound := &PersistentOutboundTransformer{state: state}
	executor := &routingDeadlineExecutor{}
	executor.response = &httpclient.Response{StatusCode: http.StatusOK, Body: buildMockOpenAIResponse("id", "m", "", 1, 0)}
	processor := pipeline.NewFactory(executor).Pipeline(openai.NewInboundTransformer(), outbound, routingPipelineOptions(&policy, pipeline.NewManualSwitchControl())...)
	_, err = processor.Process(context.Background(), buildTestRequest("m", "input", false))
	require.ErrorIs(t, err, pipeline.ErrEmptyResponse)
	require.EqualValues(t, 1, executor.requestCalls.Load())
	require.Positive(t, executor.timeout)
	require.LessOrEqual(t, executor.timeout, 45*time.Second)
}

type routingAffinityReads struct {
	trace, thread int
}

func (reads *routingAffinityReads) GetPreviousChannelID(context.Context, int) (int, error) {
	reads.trace++
	return 1, nil
}

func (reads *routingAffinityReads) GetPreviousChannelIDByThread(context.Context, int) (int, error) {
	reads.thread++
	return 3, nil
}

func TestRoutingThreadCanReusePressuredChannelAfterExhaustedTrace(t *testing.T) {
	ctx := contexts.WithTrace(t.Context(), &ent.Trace{ID: 11, ThreadID: 22})
	candidates := []*ChannelModelsCandidate{quotaRoutingCandidate(1, ""), quotaRoutingCandidate(2, ""), quotaRoutingCandidate(3, "")}
	selector, gate := newQuotaRoutingSelector(candidates, map[int]*biz.QuotaChannelStatus{
		1: quotaExhaustedStatus(), 2: quotaRoutingStatus(providerquotastatus.StatusAvailable), 3: quotaStickyOnlyStatus(),
	}, biz.QuotaRoutingSettings{DefaultMode: objects.QuotaRoutingModeBackpressure})
	reads := &routingAffinityReads{}
	selector.previousChannelProvider = reads
	selector.retryPolicy.Enabled = false
	req := &llm.Request{Model: "m"}
	got, err := selector.Select(ctx, req)
	require.NoError(t, err)
	require.Equal(t, []int{3}, quotaRoutingIDs(got))
	require.True(t, got[0].TraceSticky)
	require.Equal(t, 1, gate.DroppedCount())
	require.Equal(t, routingAffinityReads{trace: 1, thread: 1}, *reads)

	candidates[2].Channel.Policies.RoutingTier = objects.RoutingTierFallback
	got, err = selector.WithManualSwitchCandidate().Select(ctx, req)
	require.NoError(t, err)
	require.Equal(t, []int{2}, quotaRoutingIDs(got), "a lower-tier session cannot bypass ordinary routes or create a manual standby")
	require.False(t, got[0].TraceSticky)
	require.Equal(t, routingAffinityReads{trace: 2, thread: 2}, *reads)
}

func TestRoutingSwitchesCountPhysicalChannelsAndResetAttemptState(t *testing.T) {
	base := metricsTestCandidates(1, 1, 2, 1, 3)
	for index, candidate := range base {
		candidate.Priority = index
		candidate.Models = []biz.ChannelModelEntry{{ActualModel: "m"}}
		candidate.modelAPIFormats = []string{llm.APIFormatOpenAIResponse.String()}
	}
	policy := biz.RetryPolicy{Enabled: true, MaxChannelRetries: 1}
	selector := WithLoadBalancedSelector(&staticChannelSelector{candidates: base}, nil, &policy).WithManualSwitchCandidate()
	plan, err := selector.Select(t.Context(), &llm.Request{Model: "m"})
	require.NoError(t, err)
	require.Equal(t, []int{1, 1, 2, 1, 3}, quotaRoutingIDs(plan))
	state := &PersistenceState{
		CurrentCandidate: plan[0], ChannelModelsCandidates: plan, Settings: &RequestSettings{RetryPolicy: policy},
	}
	outbound := &PersistentOutboundTransformer{state: state}
	require.True(t, outbound.hasAutomaticAlternativeChannel())
	require.NoError(t, outbound.NextChannel(t.Context()))
	require.Equal(t, 2, outbound.GetCurrentChannel().ID)
	require.False(t, outbound.hasAutomaticAlternativeChannel())
	require.True(t, outbound.HasAlternativeChannel())
	state.responsesRejectedStatusRetryChannel = 2
	state.responsesCompactionSkipChannel = 2
	state.SkipRequestBodyPassThrough = true
	state.StreamCompleted = true
	require.NoError(t, outbound.NextAlternativeChannel(t.Context()))
	require.Equal(t, 3, outbound.GetCurrentChannel().ID)
	require.Equal(t, llm.APIFormatOpenAIResponse.String(), state.CurrentCandidate.APIFormat)
	require.False(t, state.StreamCompleted)
	require.False(t, state.SkipRequestBodyPassThrough)
	require.Zero(t, state.responsesRejectedStatusRetryChannel)
	require.Zero(t, state.responsesCompactionSkipChannel)
	require.Equal(t, 1, outbound.automaticChannelSwitches)
	require.False(t, outbound.HasAlternativeChannel())
}

func TestRoutingRealtimeSharesBreakerAndLimitsWithChat(t *testing.T) {
	ctx := t.Context()
	manager := NewChannelLimiterManager()
	service := NewRealtimeService(RealtimeServiceParams{System: &biz.SystemService{}, ChannelLimiterManager: manager})
	chat := newRoutingLoadBalancers(nil, manager)
	target := &RealtimeTarget{Channel: stickyTestCandidate(1, 0).Channel, RoutingModel: "mapped", CircuitBreakerEnabled: true}
	target.Channel.OrderingWeight = 100
	choices := []*ChannelModelsCandidate{{Channel: target.Channel}, stickyTestCandidate(2, 0)}
	for range biz.DefaultModelCircuitBreakerPolicy().HalfOpenThreshold {
		service.RecordRealtimeFailure(ctx, target)
	}
	service.RecordRealtimeSuccessAt(ctx, target, time.Now().Add(-time.Hour), nil, 0)
	guarded := chat[biz.LoadBalancerStrategyCircuitBreaker]
	require.Equal(t, []int{2, 1}, quotaRoutingIDs(guarded.Sort(ctx, choices, "mapped", false, 0)))
	require.Equal(t, []int{1, 2}, quotaRoutingIDs(guarded.Sort(ctx, choices, "other", false, 0)))
	manager.requestTracker.SetCooldown(1, time.Now().Add(time.Hour))
	realtime := service.LoadBalancers[biz.LoadBalancerStrategyFailover]
	require.Equal(t, []int{2, 1}, quotaRoutingIDs(realtime.Sort(ctx, choices, "other", true, 0)))
}

func TestRoutingLocalCompactionRechecksQuotaAndChannelRetryLimit(t *testing.T) {
	for _, retries := range []int{0, 1} {
		outbound := newCodexResponsesPassThroughOutbound()
		outbound.state.Settings = &RequestSettings{RetryPolicy: biz.RetryPolicy{Enabled: true, MaxSingleChannelRetries: 2}}
		outbound.state.LlmRequest.Model = "m"
		channelSettings := outbound.GetCurrentChannel().Settings
		channelSettings.MaxSingleChannelRetries = lo.ToPtr(retries)
		channelSettings.QuotaReserve = &objects.ChannelQuotaReserve{FiveHourPercent: lo.ToPtr(80)}
		outbound.state.quotaReserveProvider = &mockQuotaStatusProvider{statuses: map[int]*biz.QuotaChannelStatus{1: quotaStickyOnlyStatus()}}
		executor := &localCompactionRetryExecutor{failure: io.ErrUnexpectedEOF}
		adapter := newRemoteCompactionAdapter(nil, nil, nil)
		stream, _, err := adapter.startLocalCompactionStream(t.Context(), outbound, outbound.state.RawProviderRequest, executor)
		require.Nil(t, stream)
		require.Len(t, executor.bodies, 1)
		if retries == 0 {
			require.ErrorIs(t, err, io.ErrUnexpectedEOF)
		} else {
			require.True(t, isQuotaReserveError(err), "a retry must be denied before the next upstream call: %v", err)
		}
	}
}
