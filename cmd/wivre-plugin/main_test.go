package main

import (
	"bytes"
	"crypto/ed25519"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/pkg/xfile"
	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

func TestLocalRelease(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "provider")
	keys := filepath.Join(dir, "keys")
	catalog := filepath.Join(dir, "release")
	packaged := filepath.Join(dir, "provider.wivplug")
	require.Error(t, run([]string{"init", src, "invalid plugin"}))
	require.NoDirExists(t, src)
	require.NoError(t, run([]string{"init", src, "example.test"}))
	require.NoError(t, run([]string{"validate", src}))
	require.NoError(t, run([]string{"test", src}))
	require.NoError(t, run([]string{"pack", src, packaged}))
	require.Error(t, run([]string{"pack", src, packaged}))
	data, err := os.ReadFile(packaged)
	require.NoError(t, err)
	again, err := archive(src)
	require.NoError(t, err)
	require.Equal(t, data, again)
	sum := fmt.Sprintf("%x", sha256.Sum256(data))
	require.NoError(t, run([]string{"verify", packaged, sum}))
	require.ErrorContains(t, run([]string{"verify", packaged, strings.Repeat("0", 64)}), "digest mismatch")
	require.NoError(t, run([]string{"keygen", keys}))
	require.Error(t, run([]string{"keygen", keys}))
	keyFile := filepath.Join(keys, "registry.key")
	mode, err := os.Stat(keyFile)
	require.NoError(t, err)
	if runtime.GOOS != "windows" {
		require.Equal(t, os.FileMode(0600), mode.Mode().Perm())
	}
	args := []string{"publish", catalog, "https://registry.example.org/apps", keyFile, packaged}
	require.Error(t, run(append(args, packaged)))
	require.Error(t, run([]string{"publish", catalog, "http://example.org", keyFile, packaged}))
	require.NoDirExists(t, catalog)
	require.NoError(t, run(args))
	require.Error(t, run(args))
	read := func(path string) []byte {
		t.Helper()
		buf, err := os.ReadFile(path)
		require.NoError(t, err)
		return buf
	}
	pub := read(filepath.Join(keys, "registry.pub"))
	require.Equal(t, pub, read(filepath.Join(catalog, "registry.pub")))
	decode := func(b []byte) []byte {
		t.Helper()
		raw, err := base64.RawStdEncoding.DecodeString(strings.TrimSpace(string(b)))
		require.NoError(t, err)
		return raw
	}
	body := read(filepath.Join(catalog, "registry.json"))
	sig := decode(read(filepath.Join(catalog, "registry.json.sig")))
	require.True(t, ed25519.Verify(decode(pub), body, sig))
	var index struct{ Plugins []entry }
	require.NoError(t, json.Unmarshal(body, &index))
	require.Len(t, index.Plugins, 1)
	require.Equal(t, sum, index.Plugins[0].Versions[0]["sha256"])
	require.Equal(t, "https://registry.example.org/apps/example.test-1.0.0.wivplug", index.Plugins[0].Versions[0]["url"])
	require.NoFileExists(t, filepath.Join(catalog, "registry.key"))
	require.Equal(t, data, read(filepath.Join(catalog, "example.test-1.0.0.wivplug")))
}

func TestPackagingExcludesUnrelatedFiles(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "plugin")
	require.NoError(t, run([]string{"init", root, "example.files"}))
	expected, err := archive(root)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(root, ".env"), []byte("fixture"), 0600))
	actual, err := archive(root)
	require.NoError(t, err)
	require.Equal(t, expected, actual)
	require.NoError(t, os.Mkdir(filepath.Join(root, "ui"), 0755))
	require.NoError(t, os.WriteFile(filepath.Join(root, "ui", ".env"), []byte("fixture"), 0600))
	_, err = archive(root)
	require.ErrorContains(t, err, "hidden resource")
}

func TestExplicitLegacyAndMultipleVersions(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "plugin")
	keys := filepath.Join(dir, "keys")
	out := filepath.Join(dir, "registry")
	old := filepath.Join(dir, "old.axplugin")
	current := filepath.Join(dir, "current.wivplug")
	require.NoError(t, run([]string{"init", root, "example.mixed"}))
	require.NoError(t, run([]string{"keygen", keys}))

	require.ErrorContains(t, run([]string{"pack", root, old}), "pack-legacy")
	require.ErrorContains(t, run([]string{"pack-legacy", root, current}), ".axplugin")
	require.NoError(t, run([]string{"pack-legacy", root, old}))
	legacy, err := os.ReadFile(old)
	require.NoError(t, err)
	require.True(t, bytes.HasPrefix(legacy, []byte("PK")))
	legacySHA := fmt.Sprintf("%x", sha256.Sum256(legacy))
	require.NoError(t, run([]string{"verify", old, legacySHA}))

	// A filename cannot relabel an existing package. Verification and
	// publication use its bytes even when the input was renamed.
	renamed := filepath.Join(dir, "old.wivplug")
	require.NoError(t, os.Rename(old, renamed))
	require.NoError(t, run([]string{"verify", renamed, legacySHA}))
	duplicate := filepath.Join(dir, "duplicate.wivplug")
	require.NoError(t, run([]string{"pack", root, duplicate}))
	publish := []string{"publish", out, "https://registry.example.org/packages", filepath.Join(keys, "registry.key")}
	require.ErrorContains(t, run(append(publish, renamed, duplicate)), "duplicate release")
	require.NoDirExists(t, out)

	manifest := filepath.Join(root, "manifest.json")
	data, err := os.ReadFile(manifest)
	require.NoError(t, err)
	var m map[string]any
	require.NoError(t, json.Unmarshal(data, &m))
	m["version"] = "1.10.0"
	m["name"] = "New provider"
	data, err = json.Marshal(m)
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(manifest, data, 0644))
	require.NoError(t, run([]string{"pack", root, current}))
	packed, err := os.ReadFile(current)
	require.NoError(t, err)
	require.True(t, wivplug.HasMagic(packed))
	require.NoError(t, run(append(publish, current, renamed)))
	body, err := os.ReadFile(filepath.Join(out, "registry.json"))
	require.NoError(t, err)
	var index struct{ Plugins []entry }
	require.NoError(t, json.Unmarshal(body, &index))
	require.Len(t, index.Plugins, 1)
	require.Equal(t, "New provider", index.Plugins[0].Name)
	versions := index.Plugins[0].Versions
	require.Len(t, versions, 2)
	require.Equal(t, "1.0.0", versions[0]["version"])
	require.Equal(t, legacySHA, versions[0]["sha256"])
	require.Equal(t, "https://registry.example.org/packages/example.mixed-1.0.0.axplugin", versions[0]["url"])
	require.Equal(t, "1.10.0", versions[1]["version"])
	require.Equal(t, fmt.Sprintf("%x", sha256.Sum256(packed)), versions[1]["sha256"])
	require.Equal(t, "https://registry.example.org/packages/example.mixed-1.10.0.wivplug", versions[1]["url"])
}

func TestSealedTransfer(t *testing.T) {
	dir := t.TempDir()
	root := filepath.Join(dir, "plugin")
	plain := filepath.Join(dir, "example.wivplug")
	sealed := filepath.Join(dir, "private.wivplug")
	restored := filepath.Join(dir, "restored.wivplug")
	passphrase := filepath.Join(dir, "passphrase")
	invalid := filepath.Join(dir, "different")
	require.NoError(t, run([]string{"init", root, "example.sealed"}))
	require.NoError(t, run([]string{"pack", root, plain}))
	require.NoError(t, xfile.WritePrivate(passphrase, []byte("test-only package passphrase\r\n")))
	require.NoError(t, xfile.WritePrivate(invalid, []byte("test-only incorrect passphrase\n")))
	require.NoError(t, run([]string{"seal", plain, sealed, passphrase}))
	priv, err := os.ReadFile(sealed)
	require.NoError(t, err)
	digest := fmt.Sprintf("%x", sha256.Sum256(priv))
	require.ErrorContains(t, run([]string{"verify", sealed, strings.Repeat("0", 64), "missing-file"}), "digest mismatch")
	require.ErrorIs(t, run([]string{"verify", sealed, digest}), wivplug.ErrSealed)
	require.NoError(t, run([]string{"verify", sealed, digest, passphrase}))
	out := filepath.Join(dir, "registry")
	require.ErrorIs(t, run([]string{"publish", out, "https://example.org/plugins", "missing-key", sealed}), wivplug.ErrSealed)
	require.NoDirExists(t, out)
	require.ErrorContains(t, run([]string{"unseal", sealed, restored, invalid}), "authentication failed")
	require.NoFileExists(t, restored)
	require.NoError(t, run([]string{"unseal", sealed, restored, passphrase}))
	require.Error(t, run([]string{"unseal", sealed, restored, passphrase}))
	before, err := os.ReadFile(plain)
	require.NoError(t, err)
	after, err := os.ReadFile(restored)
	require.NoError(t, err)
	require.Equal(t, before, after)
	plainSHA := fmt.Sprintf("%x", sha256.Sum256(before))
	require.NoError(t, run([]string{"verify", restored, plainSHA}))
	require.Error(t, run([]string{"verify", restored, plainSHA, passphrase}))
	if runtime.GOOS != "windows" {
		for _, path := range []string{sealed, restored} {
			info, err := os.Stat(path)
			require.NoError(t, err)
			require.Equal(t, os.FileMode(0600), info.Mode().Perm())
		}
		require.NoError(t, os.Chmod(passphrase, 0644))
		require.ErrorContains(t, run([]string{"seal", plain, sealed, passphrase}), "owner-only")
	}
}

func TestTransferDoesNotExecuteCode(t *testing.T) {
	dir := t.TempDir()
	plain := filepath.Join(dir, "example.wivplug")
	sealed := filepath.Join(dir, "private.wivplug")
	restored := filepath.Join(dir, "restored.wivplug")
	passphrase := filepath.Join(dir, "passphrase")
	data, err := wivplug.Encode(map[string][]byte{
		"manifest.json": []byte("{}"), "plugin.js": []byte("throw new Error('must not run');"),
	})
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(plain, data, 0600))
	require.NoError(t, run([]string{"passgen", passphrase}))
	require.Error(t, run([]string{"passgen", passphrase}))
	line, err := xfile.ReadPrivate(passphrase, 128)
	require.NoError(t, err)
	defer clear(line)
	decoded, err := base64.RawURLEncoding.DecodeString(strings.TrimSuffix(string(line), "\n"))
	require.NoError(t, err)
	defer clear(decoded)
	require.Len(t, decoded, 32)
	require.NoError(t, run([]string{"seal", plain, sealed, passphrase}))
	require.NoError(t, run([]string{"unseal", sealed, restored, passphrase}))
	got, err := os.ReadFile(restored)
	require.NoError(t, err)
	require.Equal(t, data, got)
	// Full verification still performs manifest validation.
	require.Error(t, run([]string{"verify", restored, fmt.Sprintf("%x", sha256.Sum256(got))}))
}
