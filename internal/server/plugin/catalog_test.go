package plugin

import (
	"context"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestWivreCatalog(t *testing.T) {
	t.Setenv("WIVRE_PLUGIN_MARKETS", "")
	ctx := context.Background()
	db := newPluginDB(t)
	m := newTestManager(t, db)
	// Check the shipped snapshot at issue time, independent of the test clock.
	body, err := bundledCatalog.ReadFile("catalog/registry.json")
	require.NoError(t, err)
	var stamp struct{ GeneratedAt, Expires time.Time }
	require.NoError(t, json.Unmarshal(body, &stamp))
	m.SetMarketClock(func() time.Time { return stamp.GeneratedAt })
	entries, err := m.MarketCatalog(ctx)
	require.NoError(t, err)
	require.Len(t, entries, 4)
	for _, e := range entries {
		require.False(t, e.SourceConflict)
		require.Equal(t, len(e.Versions), len(e.VersionDigests))
		_, _, err = m.InstallPinned(ctx, e.RegistryID, e.ID, e.Version, strings.Repeat("0", 64), nil, nil)
		require.ErrorContains(t, err, "changed since preview")
		for i, v := range e.Versions {
			result, data, err := m.InstallPinned(ctx, e.RegistryID, e.ID, v, e.VersionDigests[i], nil, nil)
			require.NoError(t, err)
			require.Equal(t, v, result.Plugin.Version)
			require.False(t, result.Plugin.Enabled)
			require.Equal(t, e.VersionDigests[i], sha256Hex(data))
			_, err = m.Install(ctx, data, nil, nil)
			require.ErrorContains(t, err, "bound to another source")
		}
	}
	m.SetMarketClock(func() time.Time { return stamp.Expires.Add(-time.Minute) })
	_, err = m.MarketCatalog(ctx)
	require.NoError(t, err)
	m.SetMarketClock(func() time.Time { return stamp.Expires })
	_, err = m.MarketCatalog(ctx)
	require.ErrorContains(t, err, "expired")
}
