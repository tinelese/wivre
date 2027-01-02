package main

import (
	"context"
	"testing"

	"github.com/egoist/mygo"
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
		{origin + "/admin", target, true},
		{origin + "/admin/desktop-login", target, true},
		{origin + "/plugins-ui/other", target, true},
		{origin + "/%70lugins-ui/other", target, true},
		{origin + "/", "http://127.0.0.1:18090/device-lan", true},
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

func TestSharingPositionFollowsWorkspaceAndStaysOnScreen(t *testing.T) {
	for _, tc := range []struct {
		owner, area mygo.Rectangle
		want        mygo.Point
	}{
		{mygo.Rectangle{X: 100, Y: 150, Width: 1000, Height: 700}, mygo.Rectangle{Width: 1920, Height: 1080}, mygo.Point{X: 370, Y: 350}},
		{mygo.Rectangle{X: -1700, Y: 50, Width: 1200, Height: 900}, mygo.Rectangle{X: -1920, Width: 1920, Height: 1080}, mygo.Point{X: -1330, Y: 350}},
		{mygo.Rectangle{X: 1500, Y: 800, Width: 800, Height: 500}, mygo.Rectangle{Width: 1920, Height: 1040}, mygo.Point{X: 1460, Y: 740}},
		{mygo.Rectangle{X: -300, Y: -200, Width: 600, Height: 500}, mygo.Rectangle{X: 4, Y: 42, Width: 1366, Height: 726}, mygo.Point{X: 4, Y: 42}},
	} {
		if got := sharingPosition(tc.owner, tc.area, 460, 300); got != tc.want {
			t.Errorf("dialog at %v, want %v", got, tc.want)
		}
	}
}

func TestSharingOptionsNeverStartAListener(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	s.lanServer = &server.Server{}
	const wifi = "192.168.12.55/24"
	const ethernet = "10.9.8.7/24"
	s.setLANOptions([]string{wifi})
	if s.lanChoice != wifi {
		t.Fatal("single network was not selected")
	}
	s.setLANOptions([]string{ethernet, wifi})
	if s.lanChoice != wifi {
		t.Fatal("interface order changed the selected network")
	}
	s.setLANOptions(nil)
	if s.lanChoice != "" || s.lanWatchCancel != nil || s.lanBaseURL() != "" || s.firewallBusy {
		t.Fatal("missing private interface must leave the dialog disconnected")
	}
}
