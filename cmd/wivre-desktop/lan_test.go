package main

import (
	"context"
	"testing"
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
