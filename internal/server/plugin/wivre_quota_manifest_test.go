package plugin

import (
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/objects"
)

func TestQuotaChangesNeedUpgradeReview(t *testing.T) {
	manifest := func(path, field string) *objects.PluginManifest {
		return &objects.PluginManifest{Providers: []objects.PluginProviderSpec{{
			Name: "Sample", ID: "sample", BaseURL: "https://example.org",
			Quota: &objects.PluginQuotaSpec{Path: path, Unit: "credits", Remaining: field},
		}}}
	}
	initial := manifest("/balance", "left")
	require.Empty(t, DiffManifest(initial, manifest("/balance", "left")).Hooks)
	require.Len(t, DiffManifest(initial, manifest("/balance", "available")).Hooks, 1)
	require.Contains(t, DiffManifest(initial, manifest("/new", "left")).Hooks[0], "GET /new")
}
