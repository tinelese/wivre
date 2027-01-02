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

	// Exercise the real asynchronous check. A documentation-only address can
	// never be returned by desktopNetworks, so this does not bind a listener.
	mygo.RunOnMain(func() {
		s.setLANOptions([]string{"192.0.2.55/24"})
		s.setSharing(true)
		accepted = s.lanStarting != nil && s.sharingState("") == lanStarting
	})
	if !accepted {
		t.Fatal("native consent did not enter the pending state")
	}
	waitFor("failed start reported to the workspace", func() bool {
		value, err := mygo.EvalAs[bool](w.Page(), "window.__WIVRE_LAN__ === false && window.__WIVRE_LAN_STATE__ === 'failed'")
		return err == nil && value
	})
	mygo.RunOnMain(func() {
		accepted = s.lanErr == errLANChanged && s.lanBaseURL() == "" && s.lanWatchCancel == nil
		s.setSharing(false)
	})
	if !accepted {
		t.Fatal("changed network should explain the interruption without sharing")
	}
	waitFor("LAN status reset after turning off", func() bool {
		value, err := mygo.EvalAs[bool](w.Page(), "window.__WIVRE_LAN__ === false && window.__WIVRE_LAN_STATE__ === 'off'")
		return err == nil && value
	})
}

func exerciseWorkspaceSharingControls(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	s.lanServer = &server.Server{}
	s.lanServer.Config.Port = 18090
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
	if !off.HasText(wifi) || !off.HasText(locales.LanOff()) || !off.HasText(locales.LanStart()) || off.HasText(locales.LanStop()) {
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
	s.lanStarting = &lanStart{selected: wifi}
	pending := screen("starting", "")
	if !pending.HasText(locales.ShellStarting()) || pending.HasText(locales.LanStart()) || pending.HasText(locales.LanStop()) {
		t.Fatal("a pending confirmation should not accept a second start")
	}
	if err := pending.Click(locales.Cancel()); err != nil || s.lanStarting != nil {
		t.Fatalf("could not cancel a pending start: %v", err)
	}
	s.setLANOptions([]string{wifi})
	s.lanErr = lanPortInUse
	failed := screen("unavailable", "")
	if !failed.HasText(locales.LanFailed()) || !failed.HasText(locales.LanPortBusy("18090")) ||
		!failed.HasText(locales.RetryNow()) || failed.HasText(locales.LanOff()) || failed.HasText(locales.Copy()) {
		t.Fatal("missing distinct start failure, port number or retry")
	}
	if err := failed.Click(locales.LanKeepOff()); err != nil || s.sharingState("") != lanOff {
		t.Fatalf("could not return to the off state: %v", err)
	}
	s.lanErr = errLANLost
	s.setLANOptions(nil)
	lost := screen("interrupted", "")
	if !lost.HasText(locales.LanInterrupted()) || !lost.HasText(locales.LanLost()) || !lost.HasText(locales.Refresh()) ||
		lost.HasText(locales.LanStart()) || lost.HasText(locales.Copy()) {
		t.Fatal("network loss should remove copying and offer refresh")
	}
	if err := lost.Click(locales.Refresh()); err != nil {
		t.Fatal(err)
	}
	if s.lanWatchCancel != nil || s.lanStarting != nil || s.lanBaseURL() != "" {
		t.Fatal("refresh started sharing on a new network")
	}
	s.setLANOptions([]string{wifi})
	if !screen("reconnected", "").HasText(locales.RetryNow()) {
		t.Fatal("missing explicit confirmation after reconnecting")
	}
	s.lanErr = nil
	s.prefs.Theme = themeDark
	screen("off-dark", "")
	on := screen("on", shared)
	if !on.HasText(shared) || !on.HasText(locales.Copy()) || !on.HasText(locales.LanStop()) || on.HasText(locales.LanStart()) ||
		!on.HasText(locales.LanOn()) || !on.HasText(locales.LanClient()) {
		t.Fatal("sharing status, address, client instructions, copy or stop unavailable")
	}
	if err := on.Click(locales.LanDone()); err != nil || closed != 3 {
		t.Fatalf("Done did not close dialog: %v", err)
	}
	if off.HasText(locales.LanFirewall()) {
		s.firewallStatus = "shell_windows_could_not_complete_the_change"
		firewall := screen("firewall", shared)
		if !firewall.HasText(desktopText(s.firewallStatus)) || !firewall.HasText(locales.LanOn()) || firewall.HasText(locales.LanFailed()) {
			t.Fatal("firewall feedback should not replace the current LAN state")
		}
		s.firewallStatus = ""
	}
	s.setLANOptions(nil)
	none := screen("empty", "")
	if !none.HasText(locales.LanNoNetwork()) || !none.HasText(locales.Refresh()) || none.HasText(locales.LanStart()) || none.HasText(locales.LanFailed()) {
		t.Fatal("when disconnected, only ask to reconnect and refresh")
	}
	if s.lanOpen || s.firewallBusy || s.lanStarting != nil || s.lanWatchCancel != nil || s.lanBaseURL() != "" {
		t.Fatal("showing controls changed the gateway")
	}
}
