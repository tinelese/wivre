package main

import (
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
)

func TestLocalRelease(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "provider")
	keys := filepath.Join(dir, "keys")
	catalog := filepath.Join(dir, "release")
	packaged := filepath.Join(dir, "provider.axplugin")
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
	require.Equal(t, "https://registry.example.org/apps/example.test-1.0.0.axplugin", index.Plugins[0].Versions[0]["url"])
	require.NoFileExists(t, filepath.Join(catalog, "registry.key"))
	require.Equal(t, data, read(filepath.Join(catalog, "example.test-1.0.0.axplugin")))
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
