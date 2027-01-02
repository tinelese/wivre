package main

import (
	"fmt"
	"math"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/release"
)

func (u desktopUpdate) trackLabel() string {
	if u.betaTrack() {
		return locales.UpdateBeta()
	}
	return locales.UpdateStable()
}

func (u desktopUpdate) withVersion(message string) string {
	if u.result != nil && u.result.LatestVersion != "" {
		return message + "  " + u.result.LatestVersion
	}
	return message
}

func (u desktopUpdate) message() string {
	switch {
	case u.recovery:
		return desktopText("shell_update_recovery")
	case u.restored:
		return locales.UpdateRestored()
	case u.installing:
		return desktopText("shell_update_restarting")
	case u.downloading:
		message := desktopText("shell_update_downloading")
		if u.total > 0 && u.received >= u.total {
			message = locales.UpdateVerifying()
		}
		return u.withVersion(message)
	case u.installFailed:
		return u.withVersion(locales.UpdateInstallFailed())
	case u.downloadFailed:
		return u.withVersion(locales.UpdateDownloadFailed())
	case u.ready != nil:
		return locales.UpdateReady(u.ready.Tag)
	case u.openFailed:
		return locales.CouldntOpenBrowser()
	case u.checking:
		return desktopText("shell_checking_github")
	case u.failed:
		return locales.UpdateCheckFailed()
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

func (u desktopUpdate) guidance() string {
	switch u.problem {
	case "network":
		return locales.UpdateNetwork()
	case "timeout":
		return locales.UpdateTimeout()
	case "http":
		return locales.UpdateHttp()
	case "size":
		return locales.UpdateSize()
	case "integrity":
		return locales.UpdateIntegrity()
	case "storage":
		return locales.UpdateStorage()
	case "package":
		return locales.UpdatePackage()
	case "unavailable":
		return locales.UpdateUnavailable()
	case "target":
		return locales.UpdateTarget()
	case "install":
		return locales.UpdateStorage()
	}
	if u.downloadFailed || u.installFailed || u.failed {
		return desktopText("shell_update_failed")
	}
	if u.ready != nil && !u.installing {
		return locales.UpdateConfirm()
	}
	return ""
}

func (u desktopUpdate) transferLabel() string {
	switch {
	case u.total <= 0:
		return ""
	case u.hasError():
		// MiB rounded to one decimal can hide the last missing byte.
		return fmt.Sprintf("%d / %d B", u.received, u.total)
	default:
		const mib = 1 << 20
		pct := int(100 * float64(min(u.received, u.total)) / float64(u.total))
		return fmt.Sprintf("%d%%   ·   %.1f / %.1f MiB", pct, float64(u.received)/mib, float64(u.total)/mib)
	}
}

func drawUpdateProgress(c *ui.Context, p panelPalette, u desktopUpdate) {
	track := ui.Box(c.Key("update-progress")).WidthPercent(100).Height(6).Shrink(0).Radius(3).Background(p.raised)
	if u.downloading && u.total > 0 && u.received < u.total {
		fraction := float32(u.received) / float32(u.total)
		if fraction <= 0 {
			return
		}
		track.Draw(func(pt *ui.Painter, r ui.Rect) {
			pt.Fill(ui.Rect{X: r.X, Y: r.Y, W: r.W * fraction, H: r.H}, p.gold, 3)
		})
		return
	}
	// No invented percentage while checking, verifying or handing off.
	phase := float32(.25)
	if !c.Preferences().ReduceMotion {
		phase = track.Loop("updating", 1600*time.Millisecond, ui.Linear)
	}
	track.Draw(func(pt *ui.Painter, r ui.Rect) {
		t := float32(.5 - .5*math.Cos(2*math.Pi*float64(phase)))
		pt.Fill(ui.Rect{X: r.X + r.W*.7*t, Y: r.Y, W: r.W * .3, H: r.H}, p.gold, 3)
	})
}

func (s *shell) updateDetails(c *ui.Context, p panelPalette, u desktopUpdate) {
	if status := u.message(); status != "" {
		ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
			fg := p.text
			if u.hasError() {
				fg = p.dangerText
				ui.Icon(c, iconAlert).Size(17, 17).Shrink(0).TextColor(fg)
			}
			ui.Text(c, status).FontWeight(600).FontSize(13.5).TextColor(fg).Grow(1).MinWidth(0)
		})
	}
	if u.busy() {
		drawUpdateProgress(c, p, u)
	}
	if guide := u.guidance(); guide != "" {
		ui.Text(c, guide).FontSize(12.5).TextColor(p.soft)
	}
	if u.ready != nil && !u.installing && s.form.busy {
		ui.Text(c, locales.UpdateWait()).FontSize(12).TextColor(p.warning)
	}
	if u.downloading || u.downloadFailed || u.failed {
		detail := u.transferLabel()
		if u.httpStatus > 0 {
			if detail != "" {
				detail = "   ·   " + detail
			}
			detail = fmt.Sprintf("HTTP %d", u.httpStatus) + detail
		}
		if detail != "" {
			ui.Text(c, detail).Font("monospace").FontSize(12).TextColor(p.muted)
		}
	}
}

// The verified package is the final confirmation screen. Closing or delaying
// never starts the helper. Explicit cancellation discards the staged file.
func (s *shell) updateActions(c *ui.Context, p panelPalette, u desktopUpdate, dismiss func()) {
	if u.installing {
		return
	}
	ui.Row(c).Gap(8).Shrink(0).AlignItems(ui.Center).Children(func() {
		switch {
		case u.checking || u.downloading:
			if textButton(c.Key("cancel-update"), p, locales.Cancel(), p.raised, p.text).Height(34).Clicked() {
				s.cancelDesktopUpdate()
				if dismiss != nil {
					dismiss()
				}
			}
			if dismiss != nil {
				ui.Spacer(c)
				if textButton(c.Key("background"), p, locales.UpdateBackground(), p.raised, p.text).Height(34).Clicked() {
					dismiss()
				}
			}
		case u.ready != nil:
			if textButton(c.Key("discard"), p, locales.UpdateDiscard(), ui.Transparent, p.soft).Height(34).Clicked() {
				s.cancelDesktopUpdate()
				if dismiss != nil {
					dismiss()
				}
			}
			ui.Spacer(c)
			if dismiss != nil && textButton(c.Key("later"), p, locales.UpdateLater(), p.raised, p.text).Height(34).Clicked() {
				dismiss()
			}
			if textButton(c.Key("confirm-install"), p, desktopText("shell_update_install_restart"), p.primary, p.onPrimary).
				Height(34).Disabled(s.form.busy).Clicked() {
				s.installDesktopRelease()
			}
		default:
			if dismiss != nil {
				ui.Spacer(c)
				if textButton(c.Key("close"), p, locales.UpdateClose(), p.raised, p.text).Height(34).Clicked() {
					dismiss()
				}
			}
			if u.hasError() {
				if textButton(c.Key("retry"), p, locales.RetryNow(), p.primary, p.onPrimary).Height(34).Clicked() {
					s.checkDesktopTrack(u.betaTrack())
				}
			} else if dismiss == nil || u.result == nil {
				if textButton(c.Key("check"), p, locales.CheckForUpdates(), p.raised, p.text).Height(34).Clicked() {
					s.checkDesktopTrack(u.betaTrack())
				}
			}
		}
	})
}

func (s *shell) updatesCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(9).Children(func() {
		u := s.updateCheck
		ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
			ui.Text(c, "Wivre Desktop  ·  "+locales.CurrentVersion(appVersion())).FontSize(12).TextColor(p.soft).Grow(1).MinWidth(0)
			if desktopInPlaceUpdate {
				chip(c, p, u.trackLabel(), toneMuted)
			}
		})
		s.updateDetails(c, p, u)
		if desktopInPlaceUpdate {
			s.updateActions(c, p, u, nil)
			return
		}
		ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
			if textButton(c, p, locales.CheckForUpdates(), p.raised, p.text).Disabled(u.checking).Clicked() {
				s.checkDesktopTrack(u.betaTrack())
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
