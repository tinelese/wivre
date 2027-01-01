package main

import (
	"net"
	"net/netip"
	"runtime"
	"slices"
	"strings"

	"github.com/egoist/mygo/ui"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

func desktopNetworks() []string {
	var networks []string
	interfaces, _ := net.Interfaces()
	for _, iface := range interfaces {
		if iface.Flags&net.FlagUp == 0 || iface.Flags&net.FlagLoopback != 0 || iface.Flags&net.FlagPointToPoint != 0 || iface.Flags&net.FlagBroadcast == 0 {
			continue
		}
		name := strings.ToLower(iface.Name)
		if strings.HasPrefix(name, "docker") || strings.HasPrefix(name, "veth") || strings.HasPrefix(name, "br-") || strings.HasPrefix(name, "virbr") {
			continue
		}
		addrs, _ := iface.Addrs()
		for _, addr := range addrs {
			ip, err := netip.ParsePrefix(addr.String())
			if err == nil && ip.Addr().Is4() && ip.Addr().IsPrivate() && ip.Bits() >= 8 && ip.Bits() <= 30 {
				networks = append(networks, ip.String())
			}
		}
	}
	return networks
}

func (s *shell) refreshLAN() {
	s.lanOptions = desktopNetworks()
	if !slices.Contains(s.lanOptions, s.lanChoice) {
		if s.lanServer != nil {
			s.lanServer.DeviceLAN.Stop()
		}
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

func (s *shell) sharingControls(c *ui.Context, p panelPalette) {
	url := s.lanBaseURL()
	on := url != ""
	ui.Row(c).Gap(10).AlignItems(ui.Center).Children(func() {
		ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
			ui.Text(c, locales.LanAccess()).FontSize(12.5).FontWeight(500)
			ui.Text(c, locales.LanNote()).FontSize(11).TextColor(p.muted)
		})
		if ui.Switch(c.Key("lan"), &on).Label(locales.LanAccess()).Changed() {
			s.lanMessage = ""
			if !on {
				s.lanServer.DeviceLAN.Stop()
			} else {
				s.refreshLAN()
				if s.lanServer.StartLAN(s.lanChoice) != nil {
					s.lanMessage = desktopText("shell_check_the_local_network_and_port")
				}
			}
		}
	})
	if url != "" {
		ui.Row(c).AlignItems(ui.Center).Children(func() {
			ui.Text(c, url).Font("monospace").FontSize(11.5).Grow(1).MinWidth(0)
			if s.copyButton(c, p, "lan-settings", false).Clicked() {
				s.copyText(url, "lan-settings")
			}
		})
	} else if len(s.lanOptions) > 1 {
		ui.Select(c.Key("lan-address"), &s.lanChoice, s.lanOptions).Label(locales.LanUrl()).Width(220)
	}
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
		})
	}()
}
