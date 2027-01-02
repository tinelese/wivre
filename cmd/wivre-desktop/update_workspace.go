package main

import (
	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

const (
	updateDialogWidth  = 488
	updateDialogHeight = 288
)

// Deferring until after navigation returns avoids entering a nested modal
// loop in the WebView. Recheck the owner, local document and gesture there.
func (s *shell) requestWorkspaceUpdate(w *workspaceWindow, target string, gesture bool) {
	allowed := func() bool {
		return !s.quitting && !s.offline && w != nil && s.workspace == w && !w.IsDestroyed() &&
			allowUpdatePanel(s.origin, w.Page().URL(), target, gesture)
	}
	if !allowed() {
		return
	}
	w.Update(func() {
		if !allowed() || s.focusWorkspaceModal() {
			return
		}
		s.showUpdateDialog(w)
		includeBeta := target == s.origin+"/device-update-beta"
		u := s.updateCheck
		if u.installing || u.includeBeta == includeBeta && (u.busy() || u.ready != nil) {
			return
		}
		// An explicit channel change invalidates the old transfer or package.
		if u.busy() || u.ready != nil {
			s.cancelDesktopUpdate()
		}
		s.checkDesktopTrack(includeBeta)
	})
}

// The restored process starts before its workspace becomes visible. Report
// rollback there once startup is complete. Offline recovery stays in settings.
func (s *shell) presentRestoredUpdate() {
	w := s.workspace
	if !s.updateCheck.restored || s.launcher != nil || s.offline || s.quitting || w == nil || w.IsDestroyed() || !w.IsVisible() {
		return
	}
	if !s.focusWorkspaceModal() {
		s.showUpdateDialog(w)
	}
}

func (s *shell) showUpdateDialog(w *workspaceWindow) {
	dialog := s.workspaceModal(w, locales.Updates(), updateDialogWidth, updateDialogHeight, s.drawUpdateDialog)
	s.updateDialog = dialog
	dialog.OnClose(func(e *mygo.CloseEvent) {
		if s.updateCheck.installing && !s.quitting {
			e.PreventDefault()
		}
	})
	dialog.OnClosed(func() {
		if s.updateDialog == dialog {
			s.updateDialog = nil
		}
	})
}

func (s *shell) drawUpdateDialog(c *ui.Context, dismiss func()) {
	p := panelPaletteFor(s.prefs.Theme.dark(c.Theme().Dark))
	usePanelTheme(c, p)
	u := s.updateCheck
	if c.Shortcut(0, ui.KeyEscape) && !u.installing {
		dismiss()
	}
	ui.Column(c).Fill().Padding(18).Gap(14).Background(p.bg).Children(func() {
		ui.Row(c).Shrink(0).Gap(11).AlignItems(ui.Center).Children(func() {
			ui.Image(c, desktopMark).Size(36, 36).Shrink(0)
			ui.Column(c).Grow(1).MinWidth(0).Gap(2).DragWindow().Children(func() {
				ui.Text(c, "Wivre Desktop  ·  "+locales.Updates()).FontWeight(600).FontSize(17)
				ui.Text(c, locales.CurrentVersion(appVersion())).FontSize(12).TextColor(p.muted)
			})
			chip(c, p, u.trackLabel(), toneMuted)
		})
		ui.Scroll(c).Grow(1).MinHeight(0).Children(func() {
			card(c.Key("update-info"), p).Padding(14).Gap(10).Children(func() {
				s.updateDetails(c, p, u)
			})
		})
		s.updateActions(c, p, u, dismiss)
	})
}
