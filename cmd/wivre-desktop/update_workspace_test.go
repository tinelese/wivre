//go:build wivre_native_test

package main

import (
	"context"
	"image/png"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/release"
)

// The workspace fixture has no tray panel. A single user gesture must open
// an owned dialog and start the feed check, without connecting to GitHub.
func testWorkspaceUpdate(t *testing.T, s *shell, waitFor func(string, func() bool)) {
	t.Helper()
	w := s.workspace
	original := w.Page().URL()
	target := s.origin + "/device-update-beta"
	var calls atomic.Int32
	var requestedBeta atomic.Bool
	finish := make(chan struct{})
	var accepted bool
	mygo.RunOnMain(func() {
		s.page, s.form.port = pageSettings, "22610"
		s.checkFeed = func(ctx context.Context, version string, beta bool) (*release.Result, error) {
			requestedBeta.Store(beta)
			calls.Add(1)
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-finish:
				return &release.Result{CurrentVersion: version, LatestVersion: "v" + version}, nil
			}
		}
		s.requestWorkspaceUpdate(w, target, false)
		s.requestWorkspaceUpdate(w, target+"?file=untrusted", true)
		accepted = s.updateDialog != nil || s.updateCheck.busy()
		s.requestWorkspaceUpdate(w, target, true)
	})
	defer mygo.RunOnMain(func() {
		s.cancelDesktopUpdate()
		s.checkFeed = nil
		if s.updateDialog != nil {
			s.updateDialog.Close()
		}
	})
	if accepted {
		t.Fatal("accepted an automatic or modified update request")
	}
	var first *mygo.Window
	waitFor("update check started above the workspace", func() bool {
		shown := false
		mygo.RunOnMain(func() {
			first = s.updateDialog
			shown = first != nil && !first.IsDestroyed() && first.IsVisible() && first.Parent() == w.Window &&
				s.win == nil && s.updateCheck.checking && s.updateCheck.includeBeta
		})
		return shown && calls.Load() == 1 && requestedBeta.Load()
	})
	mygo.RunOnMain(func() {
		s.requestWorkspaceUpdate(w, target, true)
		s.requestWorkspaceSharing(w, s.origin+"/device-lan", true)
	})
	waitFor("the same update after a repeated click", func() bool {
		same := false
		mygo.RunOnMain(func() {
			same = s.updateDialog == first && s.lanDialog == nil && s.updateCheck.checking
		})
		return same && calls.Load() == 1
	})
	mygo.RunOnMain(first.Close)
	waitFor("check continues after closing the dialog", func() bool {
		ok := false
		mygo.RunOnMain(func() {
			ok = s.updateDialog == nil && s.updateCheck.checking && s.win == nil && s.workspace == w &&
				s.page == pageSettings && s.form.port == "22610" && w.Page().URL() == original
		})
		return ok
	})
	mygo.RunOnMain(func() { s.requestWorkspaceUpdate(w, target, true) })
	waitFor("reopened dialog follows the same job", func() bool {
		shown := false
		mygo.RunOnMain(func() {
			shown = s.updateDialog != nil && s.updateDialog != first && s.updateDialog.IsVisible() && s.updateCheck.checking
		})
		return shown && calls.Load() == 1
	})
	close(finish)
	waitFor("result delivered to the workspace without the tray", func() bool {
		done := false
		mygo.RunOnMain(func() {
			u := s.updateCheck
			done = !u.busy() && !u.hasError() && u.result != nil && !u.result.HasUpdate &&
				s.updateDialog != nil && s.win == nil && w.Page().URL() == original
		})
		return done && calls.Load() == 1
	})
	t.Log("PASS one local gesture checks the selected update channel in the original workspace")
}

func exerciseUpdateControls(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	s.prefs.Theme = themeLight
	result := &release.Result{HasUpdate: true, LatestVersion: "v1.0.0-beta99"}
	closed := 0
	screen := func(name string) *ui.Tester {
		t.Helper()
		v := ui.NewTester(func(c *ui.Context) {
			s.drawUpdateDialog(c, func() { closed++ })
		}, updateDialogWidth, updateDialogHeight)
		v.Advance(350 * time.Millisecond)
		if !v.HasText(s.updateCheck.message()) || !v.HasText(locales.CurrentVersion(appVersion())) || !v.HasText(s.updateCheck.trackLabel()) {
			t.Fatalf("missing update status or release channel on %s", name)
		}
		if dir := os.Getenv("WIVRE_TRAY_EVIDENCE"); dir != "" {
			f, err := os.Create(filepath.Join(dir, "update-"+name+".png"))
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
	s.updateCheck = desktopUpdate{checking: true, includeBeta: true}
	check := screen("checking")
	if !check.HasText(locales.Cancel()) || !check.HasText(locales.UpdateBackground()) {
		t.Fatal("missing cancel and background actions")
	}
	check.SetPreferences(ui.Preferences{ReduceMotion: true, TextScale: 1})
	check.Advance(400 * time.Millisecond)
	if check.FramePending() {
		t.Fatal("checking should respect reduced motion")
	}
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	s.updateCheck = desktopUpdate{result: result, downloading: true, includeBeta: true, cancel: cancel}
	progress := s.downloadProgress(ctx)
	progress(12<<20, 32<<20)
	download := screen("downloading")
	if s.updateCheck.received != 12<<20 || !download.HasText(s.updateCheck.transferLabel()) || download.HasText(desktopText("shell_update_install_restart")) {
		t.Fatal("download needs actual progress and must not offer installation")
	}
	if err := download.Click(locales.UpdateBackground()); err != nil || closed != 1 || ctx.Err() != nil || !s.updateCheck.downloading {
		t.Fatalf("background action cancelled the transfer: %v", err)
	}
	tray := ui.NewTester(func(c *ui.Context) {
		p := panelPaletteFor(false)
		usePanelTheme(c, p)
		ui.Column(c).Fill().Padding(12).Background(p.bg).Children(func() { s.updatesCard(c, p) })
	}, panelWidth, 260)
	if !tray.HasText(s.updateCheck.transferLabel()) || !tray.HasText(s.updateCheck.message()) {
		t.Fatal("the tray did not follow the workspace transfer")
	}
	progress(32<<20, 32<<20)
	verify := screen("verifying")
	if err := verify.Click(locales.Cancel()); err != nil || ctx.Err() == nil || s.updateCheck.busy() {
		t.Fatalf("failed to cancel verification: %v", err)
	}
	progress(1, 5)
	if s.updateCheck.total != 0 {
		t.Fatal("the cancelled download overwrote a newer job")
	}
	s.updateCheck = desktopUpdate{result: result, downloadFailed: true, problem: "size", received: 4298, total: 4300, includeBeta: true}
	failed := screen("incomplete")
	if !failed.HasText(locales.UpdateSize()) || !failed.HasText("4298 / 4300 B") || !failed.HasText(locales.RetryNow()) ||
		failed.HasText(desktopText("shell_update_install_restart")) {
		t.Fatal("missing failed transfer details or retry action")
	}
	retried := make(chan bool, 1)
	s.checkFeed = func(ctx context.Context, _ string, beta bool) (*release.Result, error) {
		retried <- beta
		<-ctx.Done()
		return nil, ctx.Err()
	}
	if err := failed.Click(locales.RetryNow()); err != nil || !s.updateCheck.checking {
		t.Fatalf("retry did not start a fresh release check: %v", err)
	}
	select {
	case beta := <-retried:
		if !beta {
			t.Fatal("retry changed the release channel")
		}
	case <-time.After(5 * time.Second):
		t.Fatal("retry did not request the release feed")
	}
	s.cancelDesktopUpdate()
	s.checkFeed = nil
	s.prefs.Theme = themeDark
	s.updateCheck = desktopUpdate{result: result, downloadFailed: true, problem: "http", httpStatus: 429}
	if v := screen("http"); !v.HasText("HTTP 429") || !v.HasText(locales.UpdateHttp()) {
		t.Fatal("missing HTTP status and recovery action")
	}
	path := filepath.Join(t.TempDir(), "stage.tmp")
	if err := os.WriteFile(path, []byte("fixture"), 0o600); err != nil {
		t.Fatal(err)
	}
	ready := &release.WindowsDesktopUpdate{Tag: result.LatestVersion, Path: path}
	s.updateCheck = desktopUpdate{result: result, ready: ready, includeBeta: true}
	confirm := screen("ready")
	if !confirm.HasText(locales.UpdateConfirm()) || !confirm.HasText(desktopText("shell_update_install_restart")) {
		t.Fatal("missing explicit restart confirmation")
	}
	if err := confirm.Click(locales.UpdateLater()); err != nil || s.updateCheck.ready != ready || s.updateCheck.installing {
		t.Fatalf("deferring changed the verified package: %v", err)
	}
	if _, err := os.Stat(path); err != nil {
		t.Fatal(err)
	}
	s.form.busy = true
	if waiting := screen("waiting"); !waiting.HasText(locales.UpdateWait()) {
		t.Fatal("missing settings operation notice")
	}
	s.form.busy = false
	discard := screen("deferred")
	if err := discard.Click(locales.UpdateDiscard()); err != nil || s.updateCheck.ready != nil || s.updateCheck.installing {
		t.Fatalf("discard did not leave the updater idle: %v", err)
	}
	if _, err := os.Stat(path); !os.IsNotExist(err) {
		t.Fatalf("staged file was retained after discard: %v", err)
	}
	s.updateCheck = desktopUpdate{restored: true}
	if !screen("restored").HasText(locales.RetryNow()) {
		t.Fatal("missing recovery from rollback")
	}
}
