package main

import (
	"runtime"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// Keep trusted desktop controls above their originating workspace, including
// on secondary displays. macOS presents a sheet instead of an owned window.
func (s *shell) workspaceModal(w *workspaceWindow, title string, width, height int, draw func(*ui.Context, func())) *mygo.Window {
	bounds := w.Bounds()
	var pos *mygo.Point
	if runtime.GOOS != "darwin" && bounds.Width > 0 && bounds.Height > 0 {
		display := mygo.Screen.DisplayNearestPoint(mygo.Point{
			X: bounds.X + bounds.Width/2, Y: bounds.Y + bounds.Height/2,
		})
		center := workspaceModalPosition(bounds, display.WorkArea, width, height)
		pos = &center
	}
	var dialog *mygo.Window
	dismiss := func() {
		if dialog != nil {
			dialog.Update(func() {
				if !dialog.IsDestroyed() {
					dialog.Close()
				}
			})
		}
	}
	dialog = mygo.NewWindow(mygo.WindowOptions{
		Parent: w.Window, Modal: true, Title: title, Width: width, Height: height,
		Position: pos, Frameless: true, CornerRadius: panelRadius, SkipTaskbar: true,
		DisableResize: true, DisableMaximize: true, DisableMinimize: true, DisableFullScreen: true,
		BackgroundColor: panelBackgroundColor(s.prefs.Theme),
		Content:         ui.View(func(c *ui.Context) { draw(c, dismiss) }),
	})
	return dialog
}

func workspaceModalPosition(owner, work mygo.Rectangle, width, height int) mygo.Point {
	x, y := owner.X+(owner.Width-width)/2, owner.Y+(owner.Height-height)/2
	if work.Width > 0 && work.Height > 0 {
		x = max(work.X, min(x, work.X+work.Width-width))
		y = max(work.Y, min(y, work.Y+work.Height-height))
	}
	return mygo.Point{X: x, Y: y}
}

func (s *shell) focusWorkspaceModal() bool {
	for _, d := range []*mygo.Window{s.lanDialog, s.updateDialog} {
		if d != nil && !d.IsDestroyed() {
			d.Focus()
			return true
		}
	}
	return false
}
