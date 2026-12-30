package biz

import (
	"context"
	"fmt"
	"slices"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

func TestTraceStickyKeyProvider_TransportSessionWithoutTrace(t *testing.T) {
	keys := []string{"credential-a", "credential-b", "credential-c", "credential-d"}
	ch := &Channel{Channel: &ent.Channel{Credentials: objects.ChannelCredentials{APIKeys: keys}}, cachedEnabledAPIKeys: keys}
	provider := NewTraceStickyKeyProvider(ch)
	selected := make(map[string]bool)
	for session := range 100 {
		ctx := shared.WithSessionID(shared.WithSessionScope(t.Context(), "api-key:1"), fmt.Sprintf("session-%d", session))
		key := provider.Get(ctx)
		selected[key] = true
		for range 20 {
			require.Equal(t, key, provider.Get(ctx), "turns in one transport session must keep their upstream credential without persisted tracing")
		}
		require.Equal(t, key, NewTraceStickyKeyProvider(ch).Get(ctx), "rebuilding an unchanged channel snapshot must preserve affinity")
	}
	require.Greater(t, len(selected), 1, "independent conversations must still distribute across credentials")
}

func TestTraceStickyKeyProvider_AffinityPrecedenceAndOwnership(t *testing.T) {
	ctx := shared.WithSessionID(shared.WithSessionScope(t.Context(), "api-key:1"), "same-client-session")
	seed := channelAPIKeyAffinitySeed(ctx)
	require.NotEmpty(t, seed)
	require.NotEqual(t, seed, channelAPIKeyAffinitySeed(shared.WithSessionScope(ctx, "api-key:2")))
	require.Empty(t, channelAPIKeyAffinitySeed(shared.WithSessionID(t.Context(), "unscoped-session")))
	require.Empty(t, channelAPIKeyAffinitySeed(context.Background()))

	ctx = contexts.WithThread(ctx, &ent.Thread{ID: 31})
	require.Equal(t, "thread:31", channelAPIKeyAffinitySeed(ctx))
	ctx = contexts.WithTrace(ctx, &ent.Trace{TraceID: "existing-trace-seed"})
	require.Equal(t, "existing-trace-seed", channelAPIKeyAffinitySeed(ctx), "keep existing trace hashing stable across upgrades")
}

func TestTraceStickyKeyProvider_DisabledCachedCredentialIsReplaced(t *testing.T) {
	keys := []string{"credential-a", "credential-b", "credential-c"}
	ch := &Channel{Channel: &ent.Channel{Credentials: objects.ChannelCredentials{APIKeys: keys}}, cachedEnabledAPIKeys: keys}
	provider := NewTraceStickyKeyProvider(ch)
	ctx := shared.WithSessionID(shared.WithSessionScope(t.Context(), "api-key:1"), "continuing-session")
	previous := provider.Get(ctx)
	ch.cachedEnabledAPIKeys = slices.DeleteFunc(slices.Clone(keys), func(key string) bool { return key == previous })
	next := provider.Get(ctx)
	require.NotEqual(t, previous, next)
	require.Contains(t, ch.cachedEnabledAPIKeys, next)
	require.Equal(t, next, provider.Get(ctx))
}

func TestSharedStickyAffinitySurvivesSnapshotAndRespectsOptOut(t *testing.T) {
	keys := []string{"fixture-a", "fixture-b", "fixture-c", "fixture-d"}
	state := new(apiKeySelectionState)
	provider := func(disabled ...string) *sharedStickyKeyProvider {
		ch := withStrategy(newKeyChannel(42, keys, disabled...), objects.APIKeyStrategySticky)
		ch.apiKeyState = state
		return newSharedStickyKeyProvider(ch)
	}
	for _, source := range []string{"thread", "transport", "prompt"} {
		t.Run(source, func(t *testing.T) {
			ctx := contexts.EnsureContainer(shared.WithSessionScope(t.Context(), "project:1"))
			switch source {
			case "thread":
				ctx = contexts.WithThread(ctx, &ent.Thread{ID: 888})
			case "transport":
				ctx = shared.WithSessionID(ctx, "tenant-session")
			}
			ctx = WithPromptAffinity(ctx, "private-prefix")
			seed := channelAPIKeyAffinitySeed(ctx)
			require.NotEmpty(t, seed)
			require.NotContains(t, seed, "private-prefix")
			expect := rendezvousSelect(keys, seed)
			require.Equal(t, expect, provider().Get(ctx))
			require.Equal(t, expect, provider().Get(ctx))
			changed := provider(expect).Get(ctx)
			require.NotEqual(t, expect, changed)
			require.Equal(t, changed, provider().Get(ctx))
		})
	}
	require.Empty(t, channelAPIKeyAffinitySeed(WithPromptAffinity(t.Context(), "private-prefix")))
	ctx := shared.WithSessionScope(t.Context(), "project:1")
	require.Empty(t, channelAPIKeyAffinitySeed(WithPromptAffinity(ctx, "")))
	require.NotEqual(t, channelAPIKeyAffinitySeed(WithPromptAffinity(ctx, "private-prefix")),
		channelAPIKeyAffinitySeed(WithPromptAffinity(shared.WithSessionScope(ctx, "project:2"), "private-prefix")))
	ctx = shared.WithSessionID(ctx, "session")
	require.Equal(t, channelAPIKeyAffinitySeed(ctx), channelAPIKeyAffinitySeed(WithPromptAffinity(ctx, "private-prefix")))
}
