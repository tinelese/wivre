package main

import (
	"context"
	"fmt"
	"net"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/tinelese/wivre/conf"
)

// Run this one test in its own process: it starts the real desktop gateway,
// with a temporary profile and the same packed UI as the native WebView.
func TestDesktopBrowserAcceptance(t *testing.T) {
	out := os.Getenv("WIVRE_BROWSER_ACCEPTANCE")
	if out == "" {
		t.Skip("requires the desktop/browser acceptance environment")
	}
	script, err := filepath.Abs("../../scripts/wivre/acceptance/browser-login.mjs")
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	t.Setenv("XDG_CONFIG_HOME", dir)
	clearWivreEnv()
	if err := os.Mkdir(filepath.Join(dir, "logs"), 0700); err != nil {
		t.Fatal(err)
	}
	listener, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	port := listener.Addr().(*net.TCPAddr).Port
	if err := listener.Close(); err != nil {
		t.Fatal(err)
	}
	cfg := strings.Replace(configYAML(dir), fmt.Sprintf("  port: %d", desktopPort), fmt.Sprintf("  port: %d\n  base_path: /desk", port), 1)
	path := filepath.Join(dir, "config.yml")
	if err := os.WriteFile(path, []byte(cfg), 0600); err != nil {
		t.Fatal(err)
	}
	conf.SetConfigFile(path)
	secretPath := ownerSecretPath(dir)
	started, stop, err := startServer("zh", secretPath, false)
	defer stop.stop()
	if err != nil {
		t.Fatal(err)
	}
	if started.baseURL != fmt.Sprintf("http://127.0.0.1:%d/desk", port) {
		t.Fatal("unexpected desktop test base")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	if _, err := openDesktopSession(ctx, started.baseURL, secretPath, nil, started.account.ensure, false); err != nil {
		t.Fatal("failed to start the temporary desktop account")
	}
	started.systemHandlers.EnableDesktopBrowser()
	// Wait for Chromium to reach the login page before starting the 60s handoff.
	probe := exec.CommandContext(ctx, "node", script, started.baseURL, out)
	probe.Stderr = os.Stderr
	ready, err := probe.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	send, err := probe.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := probe.Start(); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if probe.ProcessState == nil {
			_ = probe.Process.Kill()
			_ = probe.Wait()
		}
	}()
	var state string
	if _, err := fmt.Fscanln(ready, &state); err != nil || state != "ready" {
		t.Fatal("browser did not reach the local login prompt")
	}
	target, err := browserLoginURL(ctx, started.baseURL, secretPath)
	if err != nil {
		t.Fatal("could not mint the native browser handoff")
	}
	if _, err := fmt.Fprintln(send, target); err != nil {
		t.Fatal("could not pass the one-time link")
	}
	_ = send.Close()
	if err := probe.Wait(); err != nil {
		t.Fatal("browser acceptance failed")
	}
	t.Log("PASS browser sign-in from a real isolated desktop gateway")
}
