//go:build wivre_native_test

package main

import (
	"image/png"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/server"
)

// Use the actual untrusted loopback WebView with no tray panel window.
// No call here starts a listener or requests a firewall rule.
func testWorkspaceSharing(t *testing.T, s *shell, waitFor func(string, func() bool)) {
	t.Helper()
	w := s.workspace
	original := w.Page().URL()
	dest := s.origin + "/device-lan"
	var first *mygo.Window
	var accepted bool
	mygo.RunOnMain(func() {
		s.page, s.form.port = pageSettings, "22110"
		s.requestWorkspaceSharing(w, dest, false)
		accepted = s.lanDialog != nil || s.lanOpen
		s.requestWorkspaceSharing(w, dest, true)
	})
	if accepted {
		t.Fatal("programmatic navigation opened a dialog")
	}
	waitFor("sharing confirmation above the local workspace", func() bool {
		shown := false
		mygo.RunOnMain(func() {
			first = s.lanDialog
			shown = first != nil && !first.IsDestroyed() && first.IsVisible() && first.Parent() == w.Window
		})
		return shown
	})
	mygo.RunOnMain(func() {
		s.requestWorkspaceSharing(w, dest, true)
	})
	// Update posts to the UI loop after the intercepted event returns.
	waitFor("the same dialog after a repeated click", func() bool {
		same := false
		mygo.RunOnMain(func() {
			same = first == s.lanDialog && !s.lanOpen && s.win == nil && s.lanWatchCancel == nil && !s.firewallBusy && s.lanBaseURL() == ""
		})
		return same
	})
	mygo.RunOnMain(first.Close)
	waitFor("workspace after dismissing LAN access", func() bool {
		clean := false
		mygo.RunOnMain(func() {
			clean = s.lanDialog == nil && !s.lanOpen && s.lanBaseURL() == "" && s.workspace == w && !w.IsDestroyed() &&
				w.Page().URL() == original && s.page == pageSettings && s.form.port == "22110"
		})
		return clean
	})
	t.Log("PASS LAN confirmation belongs to the workspace, with no tray window, navigation or automatic sharing")
}

func exerciseWorkspaceSharingControls(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	s.lanServer = &server.Server{}
	const wifi = "192.168.12.55/24"
	const shared = "http://192.168.12.55:18090/studio/v1"
	closed := 0
	screen := func(name, url string) *ui.Tester {
		t.Helper()
		v := ui.NewTester(func(c *ui.Context) {
			s.drawSharingDialog(c, url, func() { closed++ })
		}, sharingWidth, sharingHeight)
		v.Advance(350 * time.Millisecond)
		if !v.HasText(locales.LanTitle()) || !v.HasText(locales.LanNote()) {
			t.Fatal("missing local sharing explanation")
		}
		if dir := os.Getenv("WIVRE_TRAY_EVIDENCE"); dir != "" && name != "" {
			f, err := os.Create(filepath.Join(dir, "lan-"+name+".png"))
			if err != nil {
				t.Fatal(err)
			}
			if err := png.Encode(f, v.Image()); err != nil {
				_ = f.Close()
				t.Fatal(err)
			}
			if err := f.Close(); err != nil {
				t.Fatal(err)
			}
		}
		return v
	}
	s.prefs.Theme = themeLight
	s.setLANOptions([]string{wifi})
	off := screen("off", "")
	if !off.HasText(wifi) || !off.HasText(locales.LanStart()) || off.HasText(locales.LanStop()) {
		t.Fatal("expected a selected network and a single start action")
	}
	if off.HasText(desktopText("shell_remove_rule")) || off.HasText(desktopText("shell_allow_private_network")) {
		t.Fatal("firewall operations should stay inside the menu")
	}
	if off.HasText(locales.LanFirewall()) {
		if err := off.Click(locales.LanFirewall()); err != nil {
			t.Fatal(err)
		}
		off.Advance(300 * time.Millisecond)
		if !off.HasText(desktopText("shell_remove_rule")) || !off.HasText(desktopText("shell_allow_private_network")) {
			t.Fatal("missing firewall menu entries")
		}
		off.Key(0, ui.KeyEscape)
		off.Advance(300 * time.Millisecond)
		if closed != 0 || off.HasText(desktopText("shell_remove_rule")) {
			t.Fatal("Escape should close just the firewall menu")
		}
	}
	if err := off.Click(locales.Cancel()); err != nil {
		t.Fatal(err)
	}
	if closed != 1 || s.lanWatchCancel != nil || s.lanBaseURL() != "" {
		t.Fatal("Cancel did not leave sharing off")
	}
	s.setLANOptions([]string{wifi, "10.9.8.7/24"})
	multiple := screen("select", "")
	if !multiple.HasText(wifi) {
		t.Fatal("selected adapter missing")
	}
	multiple.Key(0, ui.KeyEscape)
	if closed != 2 || s.lanBaseURL() != "" {
		t.Fatal("Escape should dismiss without sharing")
	}
	// This documentation-only address can never be a private interface.
	// It disappears on refresh. The gateway must not guess another address.
	s.setLANOptions([]string{"192.0.2.55/24"})
	stale := screen("", "")
	if err := stale.Click(locales.LanStart()); err != nil {
		t.Fatal(err)
	}
	stale.Advance(300 * time.Millisecond)
	warning := desktopText("shell_check_the_local_network_and_port")
	if s.lanBaseURL() != "" || s.lanWatchCancel != nil || stale.HasText(warning) != (s.lanChoice != "") {
		t.Fatal("changed network should show the applicable next step without sharing")
	}
	s.setLANOptions([]string{wifi})
	s.reportSharingFailure()
	if !screen("unavailable", "").HasText(warning) {
		t.Fatal("missing network and port warning for an occupied address")
	}
	s.lanMessage = ""
	s.prefs.Theme = themeDark
	on := screen("on", shared)
	if !on.HasText(shared) || !on.HasText(locales.Copy()) || !on.HasText(locales.LanStop()) || on.HasText(locales.LanStart()) {
		t.Fatal("sharing address, copy or stop unavailable")
	}
	if err := on.Click(locales.LanDone()); err != nil || closed != 3 {
		t.Fatalf("Done did not close dialog: %v", err)
	}
	if off.HasText(locales.LanFirewall()) {
		s.lanMessage = desktopText("shell_windows_could_not_complete_the_change")
		if !screen("firewall", shared).HasText(s.lanMessage) {
			t.Fatal("missing firewall feedback")
		}
	}
	s.setLANOptions(nil)
	s.reportSharingFailure()
	none := screen("empty", "")
	if !none.HasText(locales.LanNoNetwork()) || none.HasText(warning) {
		t.Fatal("when disconnected, only ask to reconnect and refresh")
	}
	before := s.lanChoice
	if err := none.Click(locales.LanStart()); err != nil {
		t.Fatal(err)
	}
	if s.lanChoice != before || s.lanMessage != "" {
		t.Fatal("disabled button attempted to start a listener")
	}
	if s.lanOpen || s.firewallBusy || s.lanWatchCancel != nil || s.lanBaseURL() != "" {
		t.Fatal("showing controls changed the gateway")
	}
}
