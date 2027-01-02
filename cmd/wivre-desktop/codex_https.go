package main

import (
	"path/filepath"
	"strings"

	"github.com/tinelese/wivre/internal/pkg/loopbacktls"
)

func (s *shell) publicCAPath() string {
	return filepath.Join(filepath.Dir(s.secretPath), "tls", loopbacktls.CAFile)
}

// The WebView receives only the port and the availability of a WSL path.
// Never expose the workspace directory or read a private key for this action.
func (s *shell) caClipboardText(current, target string, gesture bool) string {
	if s.httpsPort <= 0 || !gesture || !localControlDocument(s.origin, current) || !filepath.IsAbs(s.secretPath) {
		return ""
	}
	path := s.publicCAPath()
	switch target {
	case s.origin + "/device-codex-ca":
		return path
	case s.origin + "/device-codex-ca-wsl":
		return wslCAPath(filepath.ToSlash(path))
	}
	return ""
}

// This convenience path applies only to drive-letter paths with WSL's
// default automount layout. Unusual mounts can use the native path instead.
func wslCAPath(path string) string {
	if len(path) < 4 || path[1:3] != ":/" || !((path[0] >= 'A' && path[0] <= 'Z') || (path[0] >= 'a' && path[0] <= 'z')) {
		return ""
	}
	return "/mnt/" + strings.ToLower(path[:1]) + path[2:]
}
