package main

import (
	"context"
	"testing"

	"github.com/tinelese/wivre/internal/server"
)

func TestDesktopLANRequiresExplicitSharing(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	if s.lanBaseURL() != "" || s.lanWatchCancel != nil {
		t.Fatal("sharing on a fresh launch")
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.lanWatchCancel = cancel
	s.stopSharing()
	s.stopSharing()
	if ctx.Err() == nil || s.lanWatchCancel != nil {
		t.Fatal("stale address watcher after switch-off")
	}
	for _, name := range []string{"vethernet (wsl)", "vmnet0", "virtualbox host-only network", "bridge0"} {
		if !virtualNetwork(name) {
			t.Fatalf("defaulting to %s before Wi-Fi", name)
		}
	}
	for _, name := range []string{"ethernet", "wi-fi", "en0", "wlan0"} {
		if virtualNetwork(name) {
			t.Fatalf("unexpected virtual adapter %s", name)
		}
	}
}

func TestSharingPanelNeedsAnExplicitLocalNavigation(t *testing.T) {
	const origin = "http://127.0.0.1:18090/studio"
	const target = origin + "/device-lan"
	s := newShell(origin, desktopSession{})
	if s.allowSharingPanel(origin+"/", target, true) {
		t.Fatal("offered sharing without a shareable server")
	}
	s.lanServer = &server.Server{}
	if !s.allowSharingPanel(origin+"/", target, true) {
		t.Fatal("local workspace shortcut did not open the panel")
	}
	for _, attempt := range []struct {
		current, destination string
		gesture              bool
	}{
		{origin + "/", target, false},
		{origin + "/admin/desktop-login?code=fixture", target, true},
		{origin + "/", target + "?on=true", true},
		{origin + "/", target + "#disable", true},
		{"https://example.org/studio/", target, true},
		{"http://127.0.0.1:18091/studio/", target, true},
		{"http://127.0.0.1:18090/studio2/", target, true},
		{origin + "/%2e%2e/", target, true},
	} {
		if s.allowSharingPanel(attempt.current, attempt.destination, attempt.gesture) {
			t.Errorf("accepted %+v", attempt)
		}
	}
	s.page = pageSettings
	s.form.port = "23456"
	s.openSharingPanel()
	if !s.lanOpen || s.lanBaseURL() != "" || s.lanWatchCancel != nil || s.firewallBusy {
		t.Fatal("opening the panel must not change networking")
	}
	s.closeSharingPanel()
	if s.lanOpen || s.page != pageSettings || s.form.port != "23456" {
		t.Fatal("opening the panel lost a settings draft")
	}
	s.offline = true
	if s.allowSharingPanel(origin+"/", target, true) {
		t.Fatal("offered sharing when offline")
	}
}
