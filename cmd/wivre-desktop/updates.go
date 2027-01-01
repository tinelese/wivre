package main

import (
	"context"
	"os"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/release"
)

func relativePast(t time.Time) string {
	d := time.Since(t)
	if d < 0 {
		d = 0
	}
	locale := i18n.Locale()
	opts := i18n.RelativeTimeOptions{Auto: true}
	switch {
	case d < time.Minute:
		return i18n.FormatRelativeTime(locale, 0, i18n.RelativeSecond, opts)
	case d < time.Hour:
		return i18n.FormatRelativeTime(locale, -float64(int(d/time.Minute)), i18n.RelativeMinute, opts)
	case d < 24*time.Hour:
		return i18n.FormatRelativeTime(locale, -float64(int(d/time.Hour)), i18n.RelativeHour, opts)
	default:
		days := int(d / (24 * time.Hour))
		if days < 1 {
			days = 1
		}
		return i18n.FormatRelativeTime(locale, -float64(days), i18n.RelativeDay, opts)
	}
}

func appVersion() string {
	// A macOS bundle can report only a numeric version. Use the same full
	// release identifier as the linked gateway, including its beta number.
	if v := strings.TrimPrefix(build.Version, "v"); v != "" && v != "dev" {
		return v
	}
	if v := strings.TrimSpace(mygo.App.Version()); v != "" {
		return v
	}
	return panelBlank
}

// languageChoices are the settings picker: follow the system, or a language
// the catalogs ship. chosen is the one SetLocale kept, or follow the system.
func languageChoices(current string) (codes, names []string, chosen string) {
	codes = []string{"", "en", "zh-Hans", "ko", "ja", "es", "ru", "fr"}
	names = []string{locales.FollowSystem(), i18n.Autonym("en"), i18n.Autonym("zh-Hans"), "한국어", "日本語", "Español", "Русский", "Français"}
	chosen = names[0]
	for i, code := range codes {
		if code != "" && code == current {
			chosen = names[i]
		}
	}
	return codes, names, chosen
}

// trayMenu is the status-item menu. It is built when it opens, so a language
// change or a newly found update is in the next menu.
func (s *shell) trayMenu() *mygo.Menu {
	items := []*mygo.MenuItem{
		{Label: locales.OpenAdmin(), Click: func(*mygo.MenuItem, *mygo.Window) {
			if s.offline {
				s.show()
				return
			}
			s.openAdmin()
		}},
		{Label: locales.OpenPanel(), Click: func(*mygo.MenuItem, *mygo.Window) { s.show() }},
		{Label: locales.CopyApiBaseUrl(), Click: func(*mygo.MenuItem, *mygo.Window) {
			mygo.Clipboard.WriteText(openAIBaseURL(s.origin))
		}},
		mygo.Separator(),
	}
	if !s.interactive && !s.offline {
		items = slices.Insert(items, 1, &mygo.MenuItem{Label: browserActionLabel(), Click: func(*mygo.MenuItem, *mygo.Window) { s.openBrowser() }})
	}
	items = append(items, &mygo.MenuItem{Label: locales.Quit(), Role: mygo.RoleQuit})
	return mygo.NewMenu(items)
}

// refreshTrayMenu replaces the menu that stays installed. macOS and Windows
// build a new one on the right-click that opens it.
func (s *shell) refreshTrayMenu() {
	if s.tray == nil || !trayMenuStays() {
		return
	}
	s.tray.SetMenu(s.trayMenu())
}

func trayMenuStays() bool { return runtime.GOOS == "linux" }

// setLanguage shows code from now on and keeps it. "" follows the system.
func (s *shell) setLanguage(code string) {
	code = parseLanguage(code)
	if code == s.prefs.Language {
		return
	}
	s.prefs.Language = code
	s.savePrefs()
	mygo.App.SetLocale(code)
}

// applyLanguage shows the language settings saved, once the app can.
// MYGO_LOCALE (`mygo dev -lang`) wins for that run.
func (s *shell) applyLanguage() {
	if strings.TrimSpace(os.Getenv("MYGO_LOCALE")) != "" {
		return
	}
	mygo.App.SetLocale(s.prefs.Language)
}

func (s *shell) watchChrome() {
	mygo.App.OnLocaleChanged(func(string) {
		s.refreshTrayMenu()
		s.publishLanguage()
	})
}

// Desktop checks remain local even while a remote workspace is active.
// Only the UI goroutine reads or updates this state.
type desktopUpdate struct {
	checking   bool
	failed     bool
	openFailed bool
	result     *release.Result
}

func (u desktopUpdate) message() string {
	switch {
	case u.openFailed:
		return locales.CouldntOpenBrowser()
	case u.checking:
		return desktopText("shell_checking_github")
	case u.failed:
		return desktopText("shell_could_not_reach_github_try_again")
	case u.result == nil:
		return ""
	case u.result.LatestVersion == "":
		return desktopText("shell_no_public_release_on_this_track")
	case u.result.HasUpdate:
		return desktopText("shell_update_available") + u.result.LatestVersion
	default:
		return desktopText("shell_no_newer_release_available")
	}
}

func (s *shell) checkDesktopRelease() {
	if s.quitting || s.win == nil || s.updateCheck.checking {
		return
	}
	s.updateCheck = desktopUpdate{checking: true}
	version := appVersion()
	go func() {
		defer recoverLog("desktop version check")
		ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
		defer cancel()
		result, err := release.Check(ctx, version, release.IsBeta(version))
		s.win.Update(func() {
			if !s.quitting {
				s.updateCheck = desktopUpdate{failed: err != nil, result: result}
			}
		})
	}()
}

func (s *shell) updatesCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(8).Children(func() {
		ui.Text(c, "Wivre Desktop  ·  "+locales.CurrentVersion(appVersion())).FontSize(12).TextColor(p.soft).SingleLine()
		if text := s.updateCheck.message(); text != "" {
			ui.Text(c, text).FontSize(12).TextColor(p.soft).MaxLines(3)
		}
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			if textButton(c, p, locales.CheckForUpdates(), p.raised, p.text).Disabled(s.updateCheck.checking).Clicked() {
				s.checkDesktopRelease()
			}
			if textButton(c, p, desktopText("shell_releases"), ui.Transparent, p.soft).Clicked() {
				dest := release.ReleasesURL
				if found := s.updateCheck.result; found != nil && found.HasUpdate {
					dest = found.ReleaseURL
				}
				s.updateCheck.openFailed = mygo.Shell.OpenExternal(dest) != nil
			}
			if textButton(c, p, "GitHub", ui.Transparent, p.soft).Clicked() {
				s.updateCheck.openFailed = mygo.Shell.OpenExternal(release.RepositoryURL) != nil
			}
		})
	})
}

func (s *shell) languageCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(10).Children(func() {
		sectionLabel(c, p, locales.Language())
		codes, names, chosen := languageChoices(s.prefs.Language)
		if ui.Select(c.Key("language"), &chosen, names).Label(locales.Language()).Width(180).Changed() {
			code := codes[0]
			for i, name := range names {
				if name == chosen {
					code = codes[i]
				}
			}
			before := mygo.App.Locale()
			s.setLanguage(code)
			if before == mygo.App.Locale() {
				// "Follow system" may currently resolve to the explicit language.
				s.publishLanguage()
			}
		}
	})
}
