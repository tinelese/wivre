package main

import (
	"context"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/log"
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
	if u := s.updateCheck; u.ready != nil && !u.installing {
		items = append(items, &mygo.MenuItem{Label: locales.UpdateReady(u.ready.Tag), Click: func(*mygo.MenuItem, *mygo.Window) { s.openDesktopUpdates(u.includeBeta) }})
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

// Only the UI goroutine owns this state. The web workspace controls the
// frequency of passive checks. A local click asks us to check the selected
// channel again without accepting a version, URL or path from the page.
type desktopUpdate struct {
	checking, failed, openFailed            bool
	downloading, downloadFailed, installing bool
	includeBeta, recovery                   bool
	result                                  *release.Result
	ready                                   *release.WindowsDesktopUpdate
	cancel                                  context.CancelFunc
}

func (u desktopUpdate) busy() bool { return u.checking || u.downloading || u.installing }

func (u desktopUpdate) message() string {
	switch {
	case u.recovery:
		return desktopText("shell_update_recovery")
	case u.installing:
		return desktopText("shell_update_restarting")
	case u.downloading:
		return desktopText("shell_update_downloading") + "  " + u.result.LatestVersion
	case u.downloadFailed:
		return desktopText("shell_update_failed")
	case u.ready != nil:
		return locales.UpdateReady(u.ready.Tag)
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

func (s *shell) openDesktopUpdates(includeBeta bool) {
	if !desktopInPlaceUpdate || s.quitting || s.win == nil {
		return
	}
	s.lanOpen = false
	if s.page != pageSettings {
		s.openSettings()
	}
	s.show()
	u := s.updateCheck
	if u.installing || u.includeBeta == includeBeta && (u.busy() || u.ready != nil) {
		return
	}
	s.cancelDesktopUpdate()
	s.checkDesktopTrack(includeBeta)
}

func (s *shell) cancelDesktopUpdate() {
	u := s.updateCheck
	if u.cancel != nil {
		u.cancel()
	}
	if u.installing && u.cancel != nil && u.ready != nil {
		discardPreparingUpdate(u.ready)
	} else if u.ready != nil && !u.installing {
		_ = os.Remove(u.ready.Path)
	}
	s.updateCheck = desktopUpdate{}
}

func (s *shell) checkDesktopRelease() {
	s.checkDesktopTrack(release.IsBeta(appVersion()))
}

func (s *shell) checkDesktopTrack(includeBeta bool) {
	if s.quitting || s.win == nil || s.updateCheck.busy() || s.updateCheck.ready != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.updateCheck = desktopUpdate{checking: true, includeBeta: includeBeta, cancel: cancel}
	version := appVersion()
	win := s.win
	go func() {
		defer recoverLog("desktop version check")
		result, err := release.Check(ctx, version, includeBeta)
		win.Update(func() {
			if s.quitting || ctx.Err() != nil {
				return
			}
			s.updateCheck = desktopUpdate{result: result, failed: err != nil, includeBeta: includeBeta}
			cancel()
			if err == nil && result.HasUpdate && desktopInPlaceUpdate {
				s.downloadDesktopRelease()
			}
		})
	}()
}

func (s *shell) downloadDesktopRelease() {
	u := &s.updateCheck
	if s.quitting || s.win == nil || u.busy() || u.ready != nil || u.result == nil || !u.result.HasUpdate || !desktopInPlaceUpdate {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	u.downloading, u.downloadFailed, u.openFailed, u.cancel = true, false, false, cancel
	version, tag, beta, win := appVersion(), u.result.LatestVersion, u.includeBeta, s.win
	go func() {
		defer recoverLog("desktop update download")
		target, err := desktopUpdateTarget()
		var staged *release.WindowsDesktopUpdate
		if err == nil {
			staged, err = release.DownloadWindowsDesktop(ctx, version, tag, beta, filepath.Dir(target))
		}
		if err != nil && ctx.Err() == nil {
			log.Warn(context.Background(), "desktop download failed", log.Cause(err))
		}
		win.Update(func() {
			if s.quitting || ctx.Err() != nil {
				if staged != nil {
					_ = os.Remove(staged.Path)
				}
				return
			}
			cancel()
			u.cancel = nil
			u.downloading, u.downloadFailed, u.ready = false, err != nil, staged
		})
	}()
}

func (s *shell) installDesktopRelease() {
	u := &s.updateCheck
	if s.quitting || s.win == nil || s.form.busy || u.busy() || u.ready == nil || !desktopInPlaceUpdate {
		return
	}
	// Preparation is reversible. Only a positive acknowledgement from the
	// verified helper allows a normal quit and the existing server shutdown.
	ctx, cancel := context.WithCancel(context.Background())
	u.installing, u.cancel = true, cancel
	ready, win := u.ready, s.win
	go func() {
		defer recoverLog("desktop update handoff")
		commit, err := prepareDesktopUpdate(ctx, ready)
		win.Update(func() {
			if s.quitting || ctx.Err() != nil {
				if commit != nil {
					_ = commit(false)
				}
				_ = os.Remove(ready.Path)
				return
			}
			if err == nil && !s.form.busy {
				err = commit(true)
				if err == nil {
					u.cancel = nil
					cancel()
					mygo.App.Quit()
					return
				}
			} else if commit != nil {
				_ = commit(false)
			}
			cancel()
			if err != nil {
				log.Warn(context.Background(), "desktop update preparation failed", log.Cause(err))
			}
			_ = os.Remove(ready.Path)
			u.installing, u.downloadFailed, u.ready, u.cancel = false, true, nil, nil
		})
	}()
}

func (s *shell) updatesCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(8).Children(func() {
		ui.Text(c, "Wivre Desktop  ·  "+locales.CurrentVersion(appVersion())).FontSize(12).TextColor(p.soft).SingleLine()
		u := s.updateCheck
		if text := u.message(); text != "" {
			ink := p.soft
			if u.failed || u.recovery || u.downloadFailed || u.openFailed {
				ink = p.dangerText
			}
			ui.Text(c, text).FontSize(12).TextColor(ink).MaxLines(4)
		}
		if desktopInPlaceUpdate {
			ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
				switch {
				case u.installing:
					return
				case u.downloading || u.checking:
					if textButton(c, p, locales.Cancel(), p.raised, p.text).Clicked() {
						s.cancelDesktopUpdate()
					}
				case u.ready != nil:
					if textButton(c, p, desktopText("shell_update_install_restart"), p.primary, p.onPrimary).Disabled(s.form.busy).Clicked() {
						s.installDesktopRelease()
					} else if textButton(c, p, locales.Cancel(), ui.Transparent, p.soft).Clicked() {
						s.cancelDesktopUpdate()
					}
				case u.downloadFailed:
					if textButton(c, p, locales.RetryNow(), p.raised, p.text).Clicked() {
						s.checkDesktopTrack(u.includeBeta)
					}
				default:
					if textButton(c, p, locales.CheckForUpdates(), p.raised, p.text).Clicked() {
						if u.result != nil || u.failed {
							s.checkDesktopTrack(u.includeBeta)
						} else {
							s.checkDesktopRelease()
						}
					}
				}
			})
			return
		}
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			if textButton(c, p, locales.CheckForUpdates(), p.raised, p.text).Disabled(u.checking).Clicked() {
				s.checkDesktopRelease()
			}
			if textButton(c, p, desktopText("shell_releases"), ui.Transparent, p.soft).Clicked() {
				dest := release.ReleasesURL
				if found := u.result; found != nil && found.HasUpdate {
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
