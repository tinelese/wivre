package plugin

import (
	"bytes"
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

func assertPackedFiles(t *testing.T, data []byte, want map[string][]byte) {
	t.Helper()
	files, err := wivplug.Open(data)
	require.NoError(t, err)
	require.Len(t, files, len(want))
	for _, file := range files {
		body, err := file.Bytes()
		require.NoError(t, err)
		require.Contains(t, want, file.Name)
		require.Equal(t, want[file.Name], body, file.Name)
	}
}

func TestWivrePackageAndLegacyCompatibility(t *testing.T) {
	source := map[string][]byte{
		"manifest.json":    []byte(validManifestJSON),
		"plugin.js":        []byte("import { label } from './ui/helper.js'; export const value = label;"),
		"ui/page.html":     bytes.Repeat([]byte("<strong>Wivre</strong>"), 200),
		"ui/helper.js":     []byte("export const label = 'Wivre'"),
		"ui/nested/资源.dat": {0x00, 0x80, 0xff},
	}
	current, err := wivplug.Encode(source)
	require.NoError(t, err)
	legacy := mustZipBytes(t, source)
	for label, data := range map[string][]byte{"Wivre": current, "legacy ZIP": legacy} {
		t.Run(label, func(t *testing.T) {
			contents, err := readPackage(data)
			require.NoError(t, err)
			require.NotContains(t, contents.sources, "ui/helper.js")
			require.NotContains(t, contents.sources, "ui/page.html")
			_, err = compileContents(contents)
			require.NoError(t, err)
			require.Equal(t, source["ui/helper.js"], contents.sources["ui/helper.js"])
			require.NotContains(t, contents.sources, "ui/page.html")

			pkg, err := ParsePackage(data)
			require.NoError(t, err)
			require.Equal(t, "acme.failover-guard", pkg.Manifest.ID)
			require.Equal(t, fmt.Sprintf("%x", sha256.Sum256(data)), pkg.SHA256)
			require.Len(t, pkg.Files, len(source))

			dest := t.TempDir()
			files, err := ExtractPackageUI(data, dest)
			require.NoError(t, err)
			require.Equal(t, []string{"ui/helper.js", "ui/nested/资源.dat", "ui/page.html"}, files)
			for _, name := range files {
				got, err := os.ReadFile(filepath.Join(dest, name))
				require.NoError(t, err)
				require.Equal(t, source[name], got)
			}
			require.NoFileExists(t, filepath.Join(dest, "plugin.js"))
			require.NoFileExists(t, filepath.Join(dest, "manifest.json"))
		})
	}
}

func TestWivrePackageRejectsInvalidContent(t *testing.T) {
	data, err := wivplug.Encode(map[string][]byte{
		"manifest.json": []byte(manifestWithoutUI(t)), "README.md": []byte("unrelated"),
	})
	require.NoError(t, err)
	_, err = ParsePackage(data)
	require.ErrorContains(t, err, "not allowed")

	data, err = wivplug.Encode(map[string][]byte{"manifest.json": []byte(validManifestJSON)})
	require.NoError(t, err)
	_, err = ParsePackage(data)
	require.ErrorContains(t, err, "does not exist")
	_, err = ParsePackage([]byte("WIVPLUG\x01\x01"))
	require.ErrorIs(t, err, wivplug.ErrSealed)

	// A malformed Wivre header cannot fall back to a valid appended ZIP.
	legacy := mustZip(t, map[string]string{"manifest.json": manifestWithoutUI(t)})
	_, err = ParsePackage(append([]byte("WIVPLUG\x02\x00"), legacy...))
	require.ErrorContains(t, err, "unsupported Wivre")
	data[len(data)-1] ^= 1
	dest := filepath.Join(t.TempDir(), "output")
	_, err = ExtractPackageUI(data, dest)
	require.ErrorContains(t, err, "checksum")
	require.NoDirExists(t, dest)
}

func TestWivrePackageUIConfined(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("creating symlinks on Windows can require special privileges")
	}
	source := map[string][]byte{"manifest.json": []byte(validManifestJSON), "ui/page.html": []byte("new page")}
	data, err := wivplug.Encode(source)
	require.NoError(t, err)
	for _, archive := range [][]byte{data, mustZipBytes(t, source)} {
		dest, other := t.TempDir(), t.TempDir()
		require.NoError(t, os.Symlink(other, filepath.Join(dest, "ui")))
		_, err := ExtractPackageUI(archive, dest)
		require.Error(t, err)
		require.NoFileExists(t, filepath.Join(other, "page.html"))
	}
}

// This exercises the signed index, legacy upgrade, database and a fresh
// manager. Only the installed plaintext package should survive a restart.
func TestWivrePackageSignedMarketUpgradeAndReload(t *testing.T) {
	const id = "acme.failover-guard"
	ctx := pluginCtx()
	old := marketZip(t, "1.0.0", nil)
	page := bytes.Repeat([]byte("<html>Wivre 1.1</html>\n"), 500)
	next, err := wivplug.Encode(map[string][]byte{
		"manifest.json": mutateManifest(t, func(_ *testing.T, m map[string]any) {
			m["version"] = "1.1.0"
		}),
		"ui/page.html": page,
	})
	require.NoError(t, err)
	private, err := wivplug.Seal(next, []byte("test-only transfer secret"))
	require.NoError(t, err)
	index := marketIndex(t, marketPlugin(id, "Failover Guard", "Notify",
		marketVersionSpec("1.0.0", marketPackageURL("old.axplugin"), sha256Hex(old), "^1.0.0"),
		marketVersionSpec("1.1.0", marketPackageURL("next.wivplug"), sha256Hex(next), "^1.0.0"),
		marketVersionSpec("1.2.0", marketPackageURL("private.wivplug"), sha256Hex(private), "^1.0.0"),
	))
	manager, db, server := newMarket(t, map[string]marketRoute{
		marketIndexPath(t):                   {body: index},
		marketPackagePath("old.axplugin"):    {body: old},
		marketPackagePath("next.wivplug"):    {body: old},
		marketPackagePath("private.wivplug"): {body: private},
	})
	_, _, err = manager.InstallFromMarket(ctx, id, "1.2.0", nil, nil)
	require.ErrorIs(t, err, wivplug.ErrSealed)
	require.Zero(t, countPlugins(t, db))

	first, _, err := manager.InstallFromMarket(ctx, id, "1.0.0", nil, nil)
	require.NoError(t, err)
	require.NoError(t, manager.Enable(ctx, first.Plugin.ID, []string{"read_channels"}, nil))
	_, _, err = manager.InstallFromMarket(ctx, id, "1.1.0", nil, nil)
	require.ErrorContains(t, err, "sha256")
	require.Equal(t, "1.0.0", onlyPlugin(t, db).Version)

	server.set(marketPackagePath("next.wivplug"), marketRoute{body: next})
	upgraded, downloaded, err := manager.InstallPinned(ctx, "", id, "1.1.0", sha256Hex(next), nil, nil)
	require.NoError(t, err)
	require.Nil(t, upgraded.Preview)
	require.Equal(t, first.Plugin.ID, upgraded.Plugin.ID)
	require.Equal(t, next, downloaded)
	stored := onlyPlugin(t, db)
	require.Equal(t, next, stored.Package)
	require.Equal(t, sha256Hex(next), stored.PackageSha256)
	require.Equal(t, manager.marketSources[0].identity(), stored.RegistryIdentity)

	require.NoError(t, manager.Stop(ctx))
	reloaded := newTestManager(t, db)
	current := reloaded.Current().ByID(first.Plugin.ID)
	require.NotNil(t, current)
	require.Equal(t, RuntimeStatusActive, current.Status)
	require.Equal(t, "1.1.0", current.Version)
	require.Equal(t, []string{"read_channels"}, current.GrantedPermissions)
	rendered, err := current.ReadFile("ui/page.html")
	require.NoError(t, err)
	require.Equal(t, page, rendered)
}
