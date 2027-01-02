package main

import (
	"path/filepath"
	"testing"
)

func TestDesktopCAClipboard(t *testing.T) {
	dir := t.TempDir()
	origin := "http://127.0.0.1:18090/team"
	s := shell{origin: origin, secretPath: ownerSecretPath(dir), httpsPort: 18443}
	local := origin + "/settings"
	target := origin + "/device-codex-ca"
	if got := s.caClipboardText(local, target, true); got != filepath.Join(dir, "tls", "wivre-ca.pem") {
		t.Fatalf("wrong CA location %q", got)
	}
	for _, tc := range []struct {
		source, dest string
		user         bool
	}{
		{local, target, false}, {local, target + "?path=server.pem", true},
		{"https://remote.invalid/settings", target, true}, {origin + "/admin/login", target, true},
		{origin + "/plugins-ui/example", target, true}, {origin + "2/settings", target, true},
		{local, origin + "/device-codex-key", true},
	} {
		if s.caClipboardText(tc.source, tc.dest, tc.user) != "" {
			t.Fatal("clipboard request should have been denied", tc)
		}
	}
	s.httpsPort = 0
	if s.caClipboardText(local, target, true) != "" {
		t.Fatal("offered unavailable CA")
	}
}

func TestWSLCAPath(t *testing.T) {
	for path, want := range map[string]string{
		"C:/Users/桌面/Wivre data/tls/wivre-ca.pem": "/mnt/c/Users/桌面/Wivre data/tls/wivre-ca.pem",
		"d:/Apps/wivre-ca.pem":                    "/mnt/d/Apps/wivre-ca.pem",
		"//share/file":                            "", "/etc/wivre": "", "C:file": "", "1:/folder": "", "": "",
	} {
		if got := wslCAPath(path); got != want {
			t.Errorf("WSL path for %q = %q, want %q", path, got, want)
		}
	}
}
