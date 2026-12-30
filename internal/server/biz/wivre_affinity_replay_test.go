// Exercise the production shared sticky provider, including a rebuilt
// channel snapshot. Same-key transitions measure routing, not cached tokens.
package biz

import (
	"encoding/json"
	"fmt"
	"os"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/transformer/shared"
)

func TestWivreKeyAffinityReplay(t *testing.T) {
	report := os.Getenv("WIVRE_AFFINITY_REPORT")
	baseline := report != "" && os.Getenv("WIVRE_REPLAY_BASELINE") == "beta25"
	type result struct {
		Source                     string
		Transitions, Same, Choices int
	}
	var results []result
	for _, source := range []string{"trace", "thread", "transport"} {
		keys := []string{"fixture-a", "fixture-b", "fixture-c", "fixture-d"}
		state := new(apiKeySelectionState)
		stats := result{Source: source}
		seen := map[string]bool{}
		previous := make([]string, 128)
		for turn := range 25 {
			ch := withStrategy(newKeyChannel(42, keys), objects.APIKeyStrategySticky)
			ch.apiKeyState = state
			provider, err := getAPIKeyProvider(ch)
			require.NoError(t, err)
			for index := range previous {
				ctx := shared.WithSessionScope(t.Context(), "api_key:1:project:2")
				ctx = contexts.EnsureContainer(shared.WithSessionID(ctx, fmt.Sprintf("session-%d", index)))
				switch source {
				case "thread":
					ctx = contexts.WithThread(ctx, &ent.Thread{ID: 101 + index})
				case "trace":
					ctx = contexts.WithTrace(ctx, &ent.Trace{TraceID: fmt.Sprintf("trace-%d", index)})
				}
				selected := provider.Get(ctx)
				require.Contains(t, keys, selected)
				seen[selected] = true
				if turn > 0 {
					stats.Transitions++
					if selected == previous[index] {
						stats.Same++
					}
				}
				previous[index] = selected
			}
		}
		stats.Choices = len(seen)
		require.Greater(t, stats.Choices, 1)
		if !baseline || source == "trace" {
			require.Equal(t, stats.Transitions, stats.Same, source)
		}
		results = append(results, stats)
	}
	if report != "" {
		row, err := json.MarshalIndent(results, "", "  ")
		require.NoError(t, err)
		require.NoError(t, os.WriteFile(report, row, 0o600))
	}
}
