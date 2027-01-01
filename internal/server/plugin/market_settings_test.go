package plugin

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestMarketSourceSettings(t *testing.T) {
	ctx := pluginCtx()
	index := marketIndex(t, marketPlugin("acme.failover-guard", "Guard", "Notify", marketVersionSpec("1.2.0", marketPackageURL("test.axplugin"), sha256Hex([]byte("example")), "^1.0.0")))
	m, db, _ := newMarket(t, map[string]marketRoute{"/team/registry.json": {body: index}})
	cfg, err := m.MarketSettings(ctx)
	require.NoError(t, err)
	require.True(t, cfg.Bundled)
	cfg.Bundled = false
	src := m.marketSources[0]
	src.ID = "team"
	src.IndexURL = "https://team.example.org/team/registry.json"
	cfg.Sources = []MarketSource{src, src}
	require.ErrorIs(t, m.SaveMarketSettings(ctx, cfg), ErrMarketInvalid)
	cfg.Sources = []MarketSource{src}
	cfg.Sources[0].IndexURL = "https://team.example.org/missing"
	require.ErrorIs(t, m.SaveMarketSettings(ctx, cfg), ErrMarketVerify)
	cfg.Sources[0] = src
	require.NoError(t, m.SaveMarketSettings(ctx, cfg))
	require.ErrorIs(t, m.SaveMarketSettings(ctx, cfg), ErrMarketConflict)
	restarted := newTestManager(t, db)
	got, err := restarted.activeSources(ctx)
	require.NoError(t, err)
	require.Equal(t, cfg.Sources, got)
	offers, err := m.MarketCatalog(ctx)
	require.NoError(t, err)
	require.Len(t, offers, 1)
	require.Equal(t, "team", offers[0].RegistryID)
	cfg, err = m.MarketSettings(ctx)
	require.NoError(t, err)
	cfg.Sources = []MarketSource{}
	require.NoError(t, m.SaveMarketSettings(ctx, cfg))
	got, err = restarted.activeSources(ctx)
	require.NoError(t, err)
	require.Empty(t, got)
	t.Setenv("WIVRE_PLUGIN_MARKETS", "[]")
	managed := newTestManager(t, db)
	pinned, err := managed.MarketSettings(ctx)
	require.NoError(t, err)
	require.True(t, pinned.Managed)
	require.ErrorIs(t, managed.SaveMarketSettings(ctx, pinned), ErrMarketConflict)
}
