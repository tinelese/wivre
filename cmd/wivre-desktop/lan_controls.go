package main

import (
	"runtime"

	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

// Settings, the tray shortcut and the workspace dialog all use the same
// status, confirmation details and action. Only the dialog has a window title.
func (s *shell) sharingControls(c *ui.Context, p panelPalette) {
	url := s.lanBaseURL()
	state := s.sharingState(url)
	ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
		ui.Text(c, locales.LanTitle()).Grow(1).MinWidth(0).FontSize(13).FontWeight(600)
		state.badge(c, p)
	})
	s.sharingDetails(c, p, state, url)
	ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
		if runtime.GOOS == "windows" {
			s.firewallMenu(c, state == lanOn)
		}
		ui.Spacer(c)
		s.sharingAction(c, p, state)
	})
}

func (s *shell) sharingDetails(c *ui.Context, p panelPalette, state lanState, url string) {
	if state.problem() {
		ui.Row(c.Key("lan-error")).Shrink(0).Radius(9).Padding(10).Gap(8).AlignItems(ui.Center).
			Background(p.warningSoft).InsetShadow(0, 0, 0, 1, p.warning.Alpha(.55)).Children(func() {
			ui.Icon(c, iconAlert).Size(18, 18).TextColor(p.warning).Shrink(0)
			ui.Text(c, lanFailureText(s.lanErr, s.lanServer.Config.Port)).FontSize(12.5).FontWeight(500).
				TextColor(p.text).Grow(1).MinWidth(0)
		})
	}
	ui.Column(c.Key("lan-address")).Shrink(0).Padding(10, 12).Gap(6).Radius(10).
		Background(p.raised).Children(func() {
		if state == lanOn {
			ui.Text(c, locales.LanUrl()+" · "+locales.BaseUrl()).FontSize(11.5).FontWeight(500).TextColor(p.soft)
			ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
				ui.Text(c, url).Font("monospace").FontSize(12.5).Grow(1).MinWidth(0).TextColor(p.text)
				if s.copyButton(c, p, "lan-settings", true).Clicked() {
					s.copyText(url, "lan-settings")
				}
			})
			ui.Text(c, locales.LanClient()).FontSize(12).TextColor(p.soft)
			return
		}
		ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
			ui.Text(c, locales.LanNetwork()).FontSize(12).FontWeight(500).Grow(1).MinWidth(0).TextColor(p.soft)
			if state != lanStarting && s.lanChoice != "" && iconButton(c, p, iconRefresh, locales.Refresh()).Clicked() {
				s.refreshLAN()
			}
		})
		switch {
		case len(s.lanOptions) > 1 && state != lanStarting:
			if ui.Select(c.Key("lan-interface"), &s.lanChoice, s.lanOptions).Label(locales.LanNetwork()).Width(220).Changed() && state.problem() {
				s.lanErr = nil
				s.sharingChanged()
			}
		case s.lanChoice != "":
			ui.Text(c, s.lanChoice).Font("monospace").FontSize(13).TextColor(p.text)
		default:
			ui.Text(c, locales.LanNoNetwork()).FontSize(12.5).TextColor(p.text)
		}
	})
	ui.Text(c, locales.LanNote()).FontSize(12).TextColor(p.soft)
	if s.firewallBusy {
		ui.Text(c, locales.LanFirewallBusy()).FontSize(12).TextColor(p.muted)
	} else if s.firewallStatus != "" {
		fg := p.soft
		if s.firewallStatus == "shell_windows_could_not_complete_the_change" {
			fg = p.dangerText
		}
		ui.Text(c, desktopText(s.firewallStatus)).FontSize(12).TextColor(fg)
	}
}

func (s *shell) sharingAction(c *ui.Context, p panelPalette, state lanState) {
	switch state {
	case lanOn:
		if textButton(c.Key("stop"), p, locales.LanStop(), p.dangerSoft, p.dangerText).Height(34).Clicked() {
			s.setSharing(false)
		}
	case lanStarting:
		if textButton(c.Key("cancel-start"), p, locales.Cancel(), p.raised, p.text).Height(34).Clicked() {
			s.setSharing(false)
		}
	default:
		if state.problem() && textButton(c.Key("keep-off"), p, locales.LanKeepOff(), p.raised, p.text).Height(34).PaddingX(8).Clicked() {
			s.setSharing(false)
			return
		}
		if s.lanChoice == "" {
			if textButton(c.Key("refresh-networks"), p, locales.Refresh(), p.primary, p.onPrimary).Height(34).Clicked() {
				s.refreshLAN()
			}
			return
		}
		label := locales.LanStart()
		if state.problem() {
			label = locales.RetryNow()
		}
		if textButton(c.Key("start"), p, label, p.primary, p.onPrimary).Height(34).PaddingX(9).Disabled(!s.canShare()).Clicked() {
			s.setSharing(true)
		}
	}
}
