package main

import (
	"runtime"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

const (
	sharingWidth  = 468
	sharingHeight = 254
)

// The link requests a native confirmation. A web navigation cannot choose
// an interface, start a listener, or change the firewall.
func (s *shell) requestWorkspaceSharing(w *workspaceWindow, target string, gesture bool) {
	if w == nil || s.workspace != w || w.IsDestroyed() || !s.allowSharingPanel(w.Page().URL(), target, gesture) {
		return
	}
	// Let the intercepted navigation unwind before presenting a modal.
	w.Update(func() {
		if s.workspace != w || w.IsDestroyed() || !s.allowSharingPanel(w.Page().URL(), target, gesture) {
			return
		}
		if s.focusSharingDialog() {
			return
		}

		s.refreshLAN()
		bounds := w.Bounds()
		height := sharingHeight
		var pos *mygo.Point
		if runtime.GOOS != "darwin" && bounds.Width > 0 && bounds.Height > 0 {
			display := mygo.Screen.DisplayNearestPoint(mygo.Point{
				X: bounds.X + bounds.Width/2, Y: bounds.Y + bounds.Height/2,
			})
			center := sharingPosition(bounds, display.WorkArea, sharingWidth, height)
			pos = &center
		}
		// macOS presents a sheet. The other hosts place an owned window
		// over the workspace, including on a secondary display.
		var dialog *mygo.Window
		dismiss := func() {
			if dialog != nil {
				dialog.Update(func() {
					if s.lanDialog == dialog && !dialog.IsDestroyed() {
						dialog.Close()
					}
				})
			}
		}
		dialog = mygo.NewWindow(mygo.WindowOptions{
			Parent: w.Window, Modal: true,
			Title: locales.LanTitle(), Width: sharingWidth, Height: height,
			Position: pos, Frameless: true, CornerRadius: panelRadius, SkipTaskbar: true,
			DisableResize: true, DisableMaximize: true, DisableMinimize: true, DisableFullScreen: true,
			BackgroundColor: panelBackgroundColor(s.prefs.Theme),
			Content:         ui.View(func(c *ui.Context) { s.drawSharingDialog(c, s.lanBaseURL(), dismiss) }),
		})
		s.lanDialog = dialog
		dialog.OnClosed(func() {
			if s.lanDialog == dialog {
				s.lanDialog = nil
			}
		})
	})
}

func sharingPosition(owner, work mygo.Rectangle, width, height int) mygo.Point {
	x, y := owner.X+(owner.Width-width)/2, owner.Y+(owner.Height-height)/2
	if work.Width > 0 && work.Height > 0 {
		x = max(work.X, min(x, work.X+work.Width-width))
		y = max(work.Y, min(y, work.Y+work.Height-height))
	}
	return mygo.Point{X: x, Y: y}
}

func (s *shell) focusSharingDialog() bool {
	if d := s.lanDialog; d != nil && !d.IsDestroyed() {
		d.Focus()
		return true
	}
	return false
}

func (s *shell) invalidateSharingDialog() {
	if d := s.lanDialog; d != nil && !d.IsDestroyed() {
		d.Invalidate()
	}
}

// A Windows firewall rule can outlive sharing. Keep removal reachable
// from the same menu when the listener is off.
func (s *shell) firewallMenu(c *ui.Context, on bool) {
	note := desktopText("shell_if_blocked_allow_this_app_and")
	ui.PopoverMenuButton(c.Key("lan-firewall"), locales.LanFirewall(), func(m *ui.Menu) {
		if m.Item(desktopText("shell_allow_private_network")).Disabled(!on || s.firewallBusy).Tooltip(note).Chosen() {
			s.firewall(true)
		}
		if m.Item(desktopText("shell_remove_rule")).Disabled(s.firewallBusy).Chosen() {
			s.firewall(false)
		}
	}, ui.PopoverMenuButtonOptions{At: ui.AnchorTopStart, Self: ui.AnchorBottomStart}).Tooltip(note)
}

func (s *shell) drawSharingDialog(c *ui.Context, url string, dismiss func()) {
	p := panelPaletteFor(s.prefs.Theme.dark(c.Theme().Dark))
	usePanelTheme(c, p)
	on := url != ""
	if c.Shortcut(0, ui.KeyEscape) {
		dismiss()
	}
	ui.Column(c).Fill().Padding(18).Gap(12).Background(p.bg).Children(func() {
		ui.Row(c).Shrink(0).Gap(10).Height(30).AlignItems(ui.Center).Children(func() {
			ui.Icon(c, connectedIcon).Size(19, 19).TextColor(p.gold)
			ui.Text(c, locales.LanTitle()).FontWeight(600).FontSize(17).Grow(1).MinWidth(0).DragWindow()
			if on {
				statusPill(c, p, locales.Running(), toneSuccess)
			} else if iconButton(c, p, iconRefresh, locales.Refresh()).Clicked() {
				s.lanMessage = ""
				s.refreshLAN()
			}
		})
		ui.Scroll(c).Grow(1).MinHeight(0).Children(func() {
			gap, inset := float32(12), float32(12)
			if s.lanMessage != "" {
				gap, inset = 6, 7
			}
			ui.Column(c).Gap(gap).Children(func() {
				card(c.Key("network"), p).Padding(inset, 12).Gap(7).Children(func() {
					s.sharingAddress(c, p, url)
				})
				if s.lanMessage != "" {
					ui.Text(c, s.lanMessage).FontSize(12).TextColor(p.soft)
				}
				ui.Text(c, locales.LanNote()).FontSize(12.5).TextColor(p.soft)
			})
		})
		ui.Row(c).Gap(8).Shrink(0).AlignItems(ui.Center).Children(func() {
			if runtime.GOOS == "windows" {
				s.firewallMenu(c, on)
			}
			if on {
				if textButton(c.Key("stop"), p, locales.LanStop(), p.dangerSoft, p.dangerText).Height(36).Clicked() {
					s.setSharing(false)
				}
				ui.Spacer(c)
				if textButton(c.Key("done"), p, locales.LanDone(), p.primary, p.onPrimary).Height(36).Clicked() {
					dismiss()
				}
				return
			}
			ui.Spacer(c)
			if textButton(c.Key("cancel"), p, locales.Cancel(), p.raised, p.text).Height(36).Clicked() {
				dismiss()
			}
			if textButton(c.Key("start"), p, locales.LanStart(), p.primary, p.onPrimary).Height(36).
				Disabled(!s.canShare() || s.lanChoice == "").Clicked() {
				s.setSharing(true)
			}
		})
	})
}
