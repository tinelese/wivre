package main

import (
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
