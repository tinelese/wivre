package main

import (
	"runtime"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

const (
	sharingWidth  = 480
	sharingHeight = 326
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
				s.cancelSharingStart()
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
	state := s.sharingState(url)
	if c.Shortcut(0, ui.KeyEscape) {
		if state == lanStarting {
			s.setSharing(false)
		} else {
			dismiss()
		}
	}
	ui.Column(c).Fill().Padding(18).Gap(12).Background(p.bg).Children(func() {
		ui.Row(c).Shrink(0).Gap(10).Height(30).AlignItems(ui.Center).Children(func() {
			ui.Icon(c, connectedIcon).Size(19, 19).TextColor(p.soft)
			ui.Text(c, locales.LanTitle()).FontWeight(600).FontSize(17).Grow(1).MinWidth(0).DragWindow()
			state.badge(c, p)
		})
		ui.Scroll(c).Grow(1).MinHeight(0).Children(func() {
			ui.Column(c).Gap(10).Children(func() {
				s.sharingDetails(c, p, state, url)
			})
		})
		ui.Row(c).Gap(8).Shrink(0).AlignItems(ui.Center).Children(func() {
			if runtime.GOOS == "windows" {
				s.firewallMenu(c, state == lanOn)
			}
			ui.Spacer(c)
			if state == lanOff {
				if textButton(c.Key("cancel"), p, locales.Cancel(), p.raised, p.text).Height(34).Clicked() {
					dismiss()
				}
			}
			s.sharingAction(c, p, state)
			if state == lanOn && textButton(c.Key("done"), p, locales.LanDone(), p.raised, p.text).Height(34).Clicked() {
				dismiss()
			}
		})
	})
}
