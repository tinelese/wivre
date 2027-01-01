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
	if s.lanWatchCancel != nil {
		s.lanWatchCancel()
		s.lanWatchCancel = nil
	}
	if s.lanServer != nil {
		s.lanServer.DeviceLAN.Stop()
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
				if gateway.DeviceLAN.Address() == "" {
					return
				}
				if !slices.Contains(desktopNetworks(), selected) {
					s.win.Update(func() {
						if ctx.Err() == nil {
							s.stopSharing()
							s.refreshLAN()
							s.lanMessage = desktopText("shell_check_the_local_network_and_port")
						}
					})
					return
				}
			}
		}
	}()
}

func (s *shell) refreshLAN() {
	s.lanOptions = desktopNetworks()
	if !slices.Contains(s.lanOptions, s.lanChoice) {
		s.stopSharing()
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
				s.stopSharing()
			} else {
				previous := s.lanChoice
				s.stopSharing()
				s.refreshLAN()
				if (previous != "" && previous != s.lanChoice) || s.lanServer.StartLAN(s.lanChoice) != nil {
					s.lanMessage = desktopText("shell_check_the_local_network_and_port")
				} else {
					s.watchSharing()
				}
			}
			url = s.lanBaseURL()
			on = url != ""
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
	} else if s.lanChoice != "" {
		ui.Text(c, s.lanChoice).Font("monospace").FontSize(11.5).TextColor(p.muted)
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
