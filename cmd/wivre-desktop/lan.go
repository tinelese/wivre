package main

import (
	"context"
	"net"
	"net/netip"
	"runtime"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

func desktopNetworks() []string {
	var networks, virtual []string
	interfaces, _ := net.Interfaces()
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 || iface.Flags&net.FlagPointToPoint != 0 || iface.Flags&net.FlagBroadcast == 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		if strings.HasPrefix(name, "docker") || (strings.HasPrefix(name, "veth") && !strings.HasPrefix(name, "vethernet")) || strings.HasPrefix(name, "br-") || strings.HasPrefix(name, "virbr") {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			ip, err := netip.ParsePrefix(addr.String())
			if err == nil && ip.Addr().Is4() && ip.Addr().IsPrivate() && ip.Bits() >= 8 && ip.Bits() <= 30 {
				if virtualNetwork(name) {
					virtual = append(virtual, ip.String())
				} else {
					networks = append(networks, ip.String())
				}
			}
		}
	}
	return append(networks, virtual...)
}

// Virtual switches can be the only path on a VM. Offer them after physical
// adapters so Docker, WSL and host-only networks do not win by adapter order.
func virtualNetwork(name string) bool {
	for _, prefix := range []string{"vethernet", "vmnet", "vmware", "virtualbox", "vboxnet", "bridge", "tap", "tun"} {
		if strings.HasPrefix(name, prefix) {
			return true
		}
	}
	return false
}

func (s *shell) stopSharing() {
	watching := s.lanWatchCancel != nil
	if s.lanWatchCancel != nil {
		s.lanWatchCancel()
		s.lanWatchCancel = nil
	}
	if s.lanServer != nil {
		s.lanServer.DeviceLAN.Stop()
	}
	if watching {
		s.publishLAN()
	}
}

// Only watch while sharing is enabled. Removing the selected address stops
// the listener even if the tray is hidden. A new network needs a new opt-in.
func (s *shell) watchSharing() {
	ctx, cancel := context.WithCancel(context.Background())
	s.lanWatchCancel = cancel
	selected, gateway := s.lanChoice, s.lanServer
	go func() {
		defer recoverLog("desktop network")
		ticker := time.NewTicker(5 * time.Second)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				if gateway.DeviceLAN.Address() == "" || !slices.Contains(desktopNetworks(), selected) {
					s.win.Update(func() {
						if ctx.Err() == nil {
							s.stopSharing()
							s.refreshLAN()
							s.reportSharingFailure()
							s.invalidateSharingDialog()
						}
					})
					return
				}
			}
		}
	}()
}

// Without an adapter the address row already explains how to reconnect.
// A port warning is only useful when a network is available.
func (s *shell) reportSharingFailure() {
	s.lanMessage = ""
	if s.lanChoice != "" {
		s.lanMessage = desktopText("shell_check_the_local_network_and_port")
	}
}

func (s *shell) refreshLAN() {
	s.setLANOptions(desktopNetworks())
}

func (s *shell) setLANOptions(networks []string) {
	s.lanOptions = networks
	if !slices.Contains(s.lanOptions, s.lanChoice) {
		s.stopSharing()
		s.lanMessage = ""
		s.lanChoice = ""
		if len(s.lanOptions) > 0 {
			s.lanChoice = s.lanOptions[0]
		}
	}
}

func (s *shell) lanBaseURL() string {
	if s.lanServer == nil {
		return ""
	}
	addr := s.lanServer.DeviceLAN.Address()
	if addr == "" {
		return ""
	}
	return openAIBaseURL("http://" + addr + s.basePath)
}

func (s *shell) canShare() bool {
	return !s.offline && !s.quitting && s.lanServer != nil
}

// Tray-only navigation. The workspace owns its confirmation separately.
func (s *shell) openSharingPanel() {
	if !s.canShare() || s.focusSharingDialog() {
		return
	}
	s.stopRefresh()
	s.lanOpen = true
	if s.win != nil && !s.win.IsVisible() {
		s.show()
		return
	}
	s.refreshLAN()
}

func (s *shell) closeSharingPanel() {
	s.lanOpen = false
	if s.win != nil {
		s.startRefresh()
		s.reloadTab()
	}
}

func (s *shell) sharingShortcut(c *ui.Context, p panelPalette) {
	b := ui.ButtonBase(c.Key("lan-shortcut")).Shrink(0).Height(38).Radius(10).
		PaddingX(12).Gap(8).AlignItems(ui.Center).Label(locales.LanAccess())
	bg := p.card
	if b.Hovered() {
		bg = p.raised
	}
	b.Background(b.AnimateColor("bg", bg, hoverFade)).InsetShadow(0, 0, 0, 1, p.edge)
	b.Children(func() {
		ui.Icon(c, connectedIcon).Size(16, 16).TextColor(p.gold)
		ui.Text(c, locales.LanAccess()).Grow(1).MinWidth(0).FontSize(12.5).FontWeight(500).SingleLine()
		if s.lanBaseURL() == "" {
			statusPill(c, p, locales.Disabled(), toneMuted)
		} else {
			statusPill(c, p, locales.Running(), toneSuccess)
		}
		ui.Icon(c, launcherArrow).Size(15, 15).TextColor(p.soft)
	})
	if b.Clicked() {
		s.openSharingPanel()
	}
}

func (s *shell) sharingPanel(c *ui.Context, p panelPalette) {
	ui.Row(c).Height(40).Shrink(0).Gap(6).AlignItems(ui.Center).Children(func() {
		if iconButton(c, p, iconBack, locales.Back()).Clicked() {
			s.closeSharingPanel()
		}
		ui.Text(c, desktopText("shell_local_gateway")).Grow(1).FontSize(15).FontWeight(600)
		if iconButton(c, p, iconRefresh, locales.Refresh()).Clicked() {
			s.refreshLAN()
		}
	})
	ui.Scroll(c).Grow(1).MinHeight(0).Children(func() {
		card(c.Key("lan-panel"), p).Padding(16).Gap(12).Children(func() {
			s.sharingControls(c, p)
		})
	})
}

// Only native controls call this method. Recheck the address at the moment
// of consent. A second adapter must not silently replace the one on screen.
func (s *shell) setSharing(enable bool) {
	if !s.canShare() {
		return
	}
	s.lanMessage = ""
	if !enable {
		s.stopSharing()
	} else if s.lanBaseURL() == "" {
		selected := s.lanChoice
		s.refreshLAN()
		if selected == "" || selected != s.lanChoice || s.lanServer.StartLAN(selected) != nil {
			s.reportSharingFailure()
		} else {
			s.watchSharing()
			s.publishLAN()
		}
	}
	if s.win != nil {
		s.win.Invalidate()
	}
	s.invalidateSharingDialog()
}

func (s *shell) sharingControls(c *ui.Context, p panelPalette) {
	url := s.lanBaseURL()
	on := url != ""
	ui.Row(c).Gap(10).AlignItems(ui.Center).Children(func() {
		ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
			ui.Text(c, locales.LanAccess()).FontSize(12.5).FontWeight(500)
			ui.Text(c, locales.LanNote()).FontSize(11).TextColor(p.muted)
		})
		if ui.Switch(c.Key("lan"), &on).Label(locales.LanAccess()).Changed() {
			s.setSharing(on)
			url = s.lanBaseURL()
			on = url != ""
		}
	})
	s.sharingAddress(c, p, url)
	s.sharingFirewall(c, p, on)
}

func (s *shell) sharingAddress(c *ui.Context, p panelPalette, url string) {
	if url != "" {
		ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
			ui.Text(c, url).Font("monospace").FontSize(11.5).Grow(1).MinWidth(0)
			if s.copyButton(c, p, "lan-settings", false).Clicked() {
				s.copyText(url, "lan-settings")
			}
		})
	} else if len(s.lanOptions) > 1 {
		ui.Select(c.Key("lan-address"), &s.lanChoice, s.lanOptions).Label(locales.LanUrl()).Width(220)
	} else if s.lanChoice != "" {
		ui.Text(c, s.lanChoice).Font("monospace").FontSize(11.5).TextColor(p.muted)
	} else {
		ui.Text(c, locales.LanNoNetwork()).FontSize(12).TextColor(p.muted)
	}
}

func (s *shell) sharingFirewall(c *ui.Context, p panelPalette, on bool) {
	if runtime.GOOS == "windows" {
		ui.Text(c, desktopText("shell_if_blocked_allow_this_app_and")).FontSize(11).TextColor(p.muted)
		ui.Row(c).Gap(6).Children(func() {
			if on && textButton(c, p, desktopText("shell_allow_private_network"), p.raised, p.text).Disabled(s.firewallBusy).Clicked() {
				s.firewall(true)
			}
			if textButton(c, p, desktopText("shell_remove_rule"), p.raised, p.text).Disabled(s.firewallBusy).Clicked() {
				s.firewall(false)
			}
		})
	}
	if s.lanMessage != "" {
		ui.Text(c, s.lanMessage).FontSize(11).TextColor(p.muted)
	}
}

func (s *shell) firewall(enable bool) {
	if !s.canShare() || s.firewallBusy || (enable && s.lanBaseURL() == "") {
		return
	}
	port := s.lanServer.Config.Port
	s.firewallBusy = true
	s.lanMessage = ""
	go func() {
		defer recoverLog("desktop firewall")
		err := updateFirewall(enable, port)
		s.win.Update(func() {
			s.firewallBusy = false
			if err != nil {
				s.lanMessage = desktopText("shell_windows_could_not_complete_the_change")
			} else if enable {
				s.lanMessage = desktopText("shell_private_network_rule_added_check_the")
			} else {
				s.lanMessage = desktopText("shell_the_app_rule_was_removed")
			}
			s.invalidateSharingDialog()
		})
	}()
}
