package loopbacktls

import (
	"bytes"
	"crypto/x509"
	"encoding/pem"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func read(t *testing.T, path string) []byte {
	t.Helper()
	data, err := os.ReadFile(path)
	require.NoError(t, err)
	return data
}

func TestWorkspaceIdentity(t *testing.T) {
	dir := t.TempDir()
	now := time.Now()
	pair, err := load(dir, now)
	require.NoError(t, err)
	require.Len(t, pair.Certificate, 1)
	require.False(t, pair.Leaf.IsCA)
	require.NoError(t, pair.Leaf.VerifyHostname("127.0.0.1"))
	require.NoError(t, pair.Leaf.VerifyHostname("localhost"))
	require.Error(t, pair.Leaf.VerifyHostname("192.168.0.1"))
	require.Error(t, pair.Leaf.VerifyHostname("other.localhost"))
	public := filepath.Join(dir, "tls", CAFile)
	private := filepath.Join(dir, "tls", identityFile)
	caPEM := read(t, public)
	block, rest := pem.Decode(caPEM)
	require.NotNil(t, block)
	require.Equal(t, "CERTIFICATE", block.Type)
	require.Empty(t, rest)
	ca, err := x509.ParseCertificate(block.Bytes)
	require.NoError(t, err)
	require.True(t, ca.IsCA)
	require.True(t, ca.MaxPathLenZero)
	require.NotEqual(t, ca.RawSubjectPublicKeyInfo, pair.Leaf.RawSubjectPublicKeyInfo)
	require.NoError(t, pair.Leaf.CheckSignatureFrom(ca))
	require.Equal(t, 1, bytes.Count(read(t, private), []byte("BEGIN PRIVATE KEY")))
	if runtime.GOOS != "windows" {
		for path, mode := range map[string]os.FileMode{filepath.Dir(public): 0o700, private: 0o600, public: 0o600} {
			info, err := os.Stat(path)
			require.NoError(t, err)
			require.Equal(t, mode, info.Mode().Perm())
		}
	}
	other, err := load(t.TempDir(), now)
	require.NoError(t, err)
	require.Error(t, other.Leaf.CheckSignatureFrom(ca))
	for _, damage := range []string{"unchanged", "missing", "stale"} {
		if damage == "missing" {
			require.NoError(t, os.Remove(public))
		}
		if damage == "stale" {
			require.NoError(t, os.WriteFile(public, []byte("stale"), 0o600))
		}
		again, err := load(dir, now.Add(24*time.Hour))
		require.NoError(t, err)
		require.Equal(t, pair.Certificate, again.Certificate)
		require.Equal(t, caPEM, read(t, public))
	}
	renewed, err := load(dir, pair.Leaf.NotAfter.Add(-24*time.Hour))
	require.NoError(t, err)
	require.NotEqual(t, pair.Certificate, renewed.Certificate)
	require.NotEqual(t, caPEM, read(t, public))
	require.True(t, renewed.Leaf.NotAfter.After(pair.Leaf.NotAfter))
}

func TestUnsafeIdentity(t *testing.T) {
	dir := t.TempDir()
	_, err := load(dir, time.Now())
	require.NoError(t, err)
	public := filepath.Join(dir, "tls", CAFile)
	private := filepath.Join(dir, "tls", identityFile)
	ca := read(t, public)
	require.NoError(t, os.WriteFile(private, []byte("corrupt"), 0o600))
	_, err = load(dir, time.Now())
	require.Error(t, err)
	require.Equal(t, ca, read(t, public))
	require.Equal(t, "corrupt", string(read(t, private)))
}

func TestRejectLinks(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("symlink creation requires developer mode")
	}
	dir := t.TempDir()
	other := t.TempDir()
	require.NoError(t, os.Symlink(other, filepath.Join(dir, "tls")))
	_, err := load(dir, time.Now())
	require.Error(t, err)
	entries, err := os.ReadDir(other)
	require.NoError(t, err)
	require.Empty(t, entries)
	for _, name := range []string{CAFile, identityFile} {
		root := t.TempDir()
		require.NoError(t, os.Mkdir(filepath.Join(root, "tls"), 0o700))
		target := filepath.Join(other, name)
		require.NoError(t, os.Symlink(target, filepath.Join(root, "tls", name)))
		_, err := load(root, time.Now())
		require.Error(t, err)
		require.NoFileExists(t, target)
	}
}

func TestBusyPortStaysOnLoopback(t *testing.T) {
	first, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	defer first.Close()
	ln, _, err := listen(t.Context(), t.TempDir(), first.Addr().(*net.TCPAddr).Port)
	require.NoError(t, err)
	defer ln.Close()
	require.NotEqual(t, first.Addr(), ln.Addr())
	require.Equal(t, "127.0.0.1", ln.Addr().(*net.TCPAddr).IP.String())
}

func TestRejectSharedServerKey(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("Windows checks file ACLs instead of mode bits")
	}
	dir := t.TempDir()
	_, err := load(dir, time.Now())
	require.NoError(t, err)
	require.NoError(t, os.Chmod(filepath.Join(dir, "tls", identityFile), 0o644))
	_, err = load(dir, time.Now())
	require.Error(t, err)
}
