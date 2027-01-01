package plugin

import (
	"context"
	"crypto/ed25519"
	"encoding/base64"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// An operator may recover the same registry ID and URL but lose its signing key.
// A matching package name or a valid new signature cannot rebind an installation.
func TestCatalogPublisherChangeRequiresExplicitMigration(t *testing.T) {
	t.Setenv("WIVRE_PLUGIN_MARKETS", "")
	ctx := context.Background()
	m := newTestManager(t, newPluginDB(t))
	require.Len(t, m.marketSources, 1)
	current := m.marketSources[0]
	pub, err := bundledCatalog.ReadFile("catalog/registry.pub")
	require.NoError(t, err)
	require.Equal(t, current.VerificationKey, strings.TrimSpace(string(pub)))
	index, err := bundledCatalog.ReadFile("catalog/registry.json")
	require.NoError(t, err)
	var metadata struct{ GeneratedAt time.Time }
	require.NoError(t, json.Unmarshal(index, &metadata))
	m.SetMarketClock(func() time.Time { return metadata.GeneratedAt })

	// Model an already verified install from the previous publisher.
	previous := current
	oldPublicKey, _, err := ed25519.GenerateKey(nil)
	require.NoError(t, err)
	previous.VerificationKey = base64.RawStdEncoding.EncodeToString(oldPublicKey)
	require.NotEqual(t, current.identity(), previous.identity())
	const id = "wivre.deepseek"
	pkg, err := bundledCatalog.ReadFile("catalog/legacy/" + id + "-1.0.0.axplugin")
	require.NoError(t, err)
	_, err = m.installFromSource(ctx, pkg, nil, nil, previous.identity())
	require.NoError(t, err)

	entries, err := m.MarketCatalog(ctx)
	require.NoError(t, err)
	var offer *MarketEntry
	for _, e := range entries {
		if e.ID == id {
			offer = e
		} else {
			require.False(t, e.SourceConflict)
		}
	}
	require.NotNil(t, offer)
	require.True(t, offer.SourceConflict)
	require.NotNil(t, offer.InstalledVersion)
	require.Equal(t, "1.0.0", *offer.InstalledVersion)
	require.Contains(t, offer.Versions, "1.1.0")
	for i, version := range offer.Versions {
		_, _, err := m.InstallPinned(ctx, current.ID, id, version, offer.VersionDigests[i], nil, nil)
		require.ErrorContains(t, err, "bound to another source")
	}
	rows, err := m.installedMarketVersions(ctx)
	require.NoError(t, err)
	require.Len(t, rows, 1)
	require.Equal(t, previous.identity(), rows[id].RegistryIdentity)
	require.Equal(t, "1.0.0", rows[id].Version)
	require.Equal(t, sha256Hex(pkg), rows[id].PackageSHA256)
}
