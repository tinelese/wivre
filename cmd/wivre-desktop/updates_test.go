package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/egoist/mygo/i18n"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/release"
)

func TestLanguageChoices(t *testing.T) {
	codes, names, chosen := languageChoices("")
	if len(codes) != 8 || len(names) != len(codes) || names[0] != locales.FollowSystem() || chosen != names[0] {
		t.Fatalf("system = %q %q %q", codes, names, chosen)
	}
	if names[1] != i18n.Autonym("en") || names[2] == "" || names[2] == "zh-Hans" {
		t.Fatalf("autonyms = %q", names)
	}
	_, _, chosen = languageChoices("zh-Hans")
	if chosen != names[2] {
		t.Fatalf("chinese choice = %q, want %q", chosen, names[2])
	}
	_, _, chosen = languageChoices("en")
	if chosen != names[1] {
		t.Fatalf("english choice = %q, want %q", chosen, names[1])
	}
}

func TestRelativePast(t *testing.T) {
	now := time.Now()
	if relativePast(now) == "" || relativePast(now.Add(-3*time.Minute)) == "" || relativePast(now.Add(-48*time.Hour)) == "" {
		t.Fatal("a relative time was empty")
	}
}

func TestDesktopReleaseStates(t *testing.T) {
	if version := appVersion(); version != strings.TrimPrefix(build.Version, "v") {
		t.Fatalf("desktop release %q, build %q", version, build.Version)
	}
	if msg := (desktopUpdate{}).message(); msg != "" {
		t.Fatal(msg)
	}
	messages := map[string]bool{}
	for _, u := range []desktopUpdate{
		{checking: true}, {failed: true}, {openFailed: true}, {result: &release.Result{}},
		{result: &release.Result{LatestVersion: "v1.0.0-beta23"}},
		{result: &release.Result{HasUpdate: true, LatestVersion: "v1.0.0-beta31"}},
	} {
		msg := u.message()
		if msg == "" || messages[msg] {
			t.Fatalf("ambiguous update message %q", msg)
		}
		messages[msg] = true
		if u.result != nil && u.result.HasUpdate && !strings.Contains(msg, u.result.LatestVersion) {
			t.Fatal(msg)
		}
	}
}

func TestDesktopUpdateStateAndCancel(t *testing.T) {
	result := &release.Result{HasUpdate: true, LatestVersion: "v1.0.0-beta42"}
	dir := t.TempDir()
	path := filepath.Join(dir, ".wivre-update-42.exe")
	ready := &release.WindowsDesktopUpdate{Path: path, Tag: result.LatestVersion}
	seen := map[string]bool{}
	for _, u := range []desktopUpdate{
		{checking: true},
		{downloading: true, result: result},
		{ready: ready},
		{ready: ready, installing: true},
		{downloadFailed: true},
		{installFailed: true},
		{restored: true},
		{recovery: true},
	} {
		msg := u.message()
		if msg == "" || seen[msg] || strings.HasPrefix(msg, "shell_") {
			t.Fatalf("invalid update status %q", msg)
		}
		seen[msg] = true
		if (u.downloading || u.ready != nil && !u.installing) && !strings.Contains(msg, result.LatestVersion) {
			t.Fatal(msg)
		}
		if u.busy() != (u.checking || u.downloading || u.installing) {
			t.Fatalf("busy state for %q", msg)
		}
	}
	for _, installing := range []bool{false, true} {
		if err := os.WriteFile(path, []byte("stage"), 0o600); err != nil {
			t.Fatal(err)
		}
		ctx, cancel := context.WithCancel(t.Context())
		s := &shell{updateCheck: desktopUpdate{ready: ready, cancel: cancel, installing: installing}}
		s.cancelDesktopUpdate()
		if !errors.Is(ctx.Err(), context.Canceled) || s.updateCheck.ready != nil || s.updateCheck.busy() {
			t.Fatal("update job not canceled")
		}
		if _, err := os.Stat(path); (installing && err != nil) || (!installing && !errors.Is(err, os.ErrNotExist)) {
			t.Fatalf("stage cleanup during install=%v: %v", installing, err)
		}
	}
}

func TestDesktopUpdateDiagnostics(t *testing.T) {
	seen := map[string]bool{}
	for _, problem := range []string{"network", "timeout", "http", "size", "integrity", "storage", "package", "unavailable", "target"} {
		u := desktopUpdate{downloadFailed: true, problem: problem}
		got := u.guidance()
		if got == "" || seen[got] || got == desktopText("shell_update_failed") {
			t.Errorf("missing distinct diagnosis for %q: %q", problem, got)
		}
		seen[got] = true
	}
	u := desktopUpdate{downloadFailed: true}
	u.recordFailure(errors.New("https://example.invalid/asset?sig=private"), "package")
	if strings.Contains(u.message()+u.guidance(), "private") || strings.Contains(u.message()+u.guidance(), "example.invalid") {
		t.Fatal("the native UI echoed a private transport detail")
	}
	u.recordFailure(errDesktopImageChanged, "install")
	if u.guidance() != locales.UpdateIntegrity() {
		t.Fatal("a changed staged executable needs an integrity warning")
	}
}

func TestDesktopUpdateTransferProgress(t *testing.T) {
	u := desktopUpdate{downloading: true, includeBeta: true}
	if u.transferLabel() != "" || !u.betaTrack() {
		t.Fatal("the initial transfer must not invent a percentage or forget its track")
	}
	u.received, u.total = 16<<20, 64<<20
	if got := u.transferLabel(); got != "25%   ·   16.0 / 64.0 MiB" {
		t.Fatal(got)
	}
	u.received = u.total
	if u.message() != locales.UpdateVerifying() {
		t.Fatal("a complete transfer is still awaiting verification")
	}
	u.received--
	u.downloading, u.downloadFailed = false, true
	if got := u.transferLabel(); got != "67108863 / 67108864 B" {
		t.Fatal("failed transfers must show the exact byte counts", got)
	}
	s := &shell{updateCheck: desktopUpdate{checking: true, trackSelected: true, includeBeta: false}}
	s.cancelDesktopUpdate()
	if s.updateCheck.betaTrack() {
		t.Fatal("cancelling changed the selected release channel")
	}
}
