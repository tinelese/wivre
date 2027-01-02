package main

import (
	"errors"
	"os"
	"strconv"

	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

// Only these five values cross into the WebView. Adapter names, addresses
// and OS errors stay in the native confirmation.
type lanState string

const (
	lanOff         lanState = "off"
	lanStarting    lanState = "starting"
	lanOn          lanState = "on"
	lanFailed      lanState = "failed"
	lanInterrupted lanState = "interrupted"
)

var (
	errLANChanged = errors.New("selected network changed before sharing")
	errLANLost    = errors.New("shared network disconnected")
	errLANStopped = errors.New("LAN listener stopped")
)

func (s *shell) sharingState(url string) lanState {
	switch {
	case url != "":
		return lanOn
	case s.lanStarting != nil:
		return lanStarting
	case s.lanWatchCancel != nil || errors.Is(s.lanErr, errLANLost) || errors.Is(s.lanErr, errLANStopped):
		return lanInterrupted
	case s.lanErr != nil:
		return lanFailed
	default:
		return lanOff
	}
}

func (state lanState) label() string {
	switch state {
	case lanOn:
		return locales.LanOn()
	case lanStarting:
		return locales.ShellStarting()
	case lanFailed:
		return locales.LanFailed()
	case lanInterrupted:
		return locales.LanInterrupted()
	default:
		return locales.LanOff()
	}
}

func (state lanState) problem() bool {
	return state == lanFailed || state == lanInterrupted
}

func (state lanState) colors(p panelPalette) (bg, fg, border ui.Color) {
	switch state {
	case lanOn:
		return ui.Hex("#c52432"), ui.Hex("#ffffff"), ui.Hex("#ff868e")
	case lanStarting:
		return p.raised, p.text, p.muted
	case lanFailed, lanInterrupted:
		return ui.Hex("#ffca66"), ui.Hex("#402300"), ui.Hex("#bd7700")
	default:
		return ui.Hex("#000000"), ui.Hex("#ffffff"), ui.Hex("#9c9598")
	}
}

func (state lanState) accessibleName() string {
	return locales.LanTitle() + " · " + state.label()
}

func (state lanState) normal() bool {
	return state == lanOn || state == lanOff
}

func (state lanState) heading(c *ui.Context, p panelPalette, dialog bool) {
	bg, fg, edge := state.colors(p)
	ui.Row(c).Shrink(0).Gap(9).Height(30).AlignItems(ui.Center).Children(func() {
		ui.Row(c).Shrink(0).Size(28, 28).Center().Radius(8).Background(bg).InsetShadow(0, 0, 0, 1, edge).Children(func() {
			ui.Icon(c, connectedIcon).Size(17, 17).TextColor(fg)
		})
		title := ui.Text(c, locales.LanTitle()).FontWeight(600).FontSize(13).Grow(1).MinWidth(0).Label(state.accessibleName())
		if dialog {
			title.FontSize(17).DragWindow()
		}
		if !state.normal() {
			state.badge(c, p)
		}
	})
}

func (state lanState) badge(c *ui.Context, p panelPalette) {
	bg, fg, edge := state.colors(p)
	ui.Row(c).Shrink(0).Height(24).PaddingX(9).Gap(5).Radius(999).AlignItems(ui.Center).
		Background(bg).InsetShadow(0, 0, 0, 1, edge).Children(func() {
		if state.problem() {
			ui.Icon(c, iconAlert).Size(14, 14).TextColor(fg)
		} else {
			dot(c, fg, 6)
		}
		ui.Text(c, state.label()).FontSize(11.5).FontWeight(600).TextColor(fg).SingleLine()
	})
}

func lanFailureText(err error, port int) string {
	switch {
	case errors.Is(err, errLANChanged), errors.Is(err, lanAddressGone):
		return locales.LanChanged()
	case errors.Is(err, errLANLost):
		return locales.LanLost()
	case err == nil, errors.Is(err, errLANStopped):
		return locales.LanStopped()
	case errors.Is(err, lanPortInUse):
		return locales.LanPortBusy(strconv.Itoa(port))
	case errors.Is(err, lanPortDenied), errors.Is(err, os.ErrPermission):
		return locales.LanDenied(strconv.Itoa(port))
	default:
		return locales.LanBindError(err.Error())
	}
}
