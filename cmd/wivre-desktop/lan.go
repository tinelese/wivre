package main

import (
	"context"
	"net"
	"net/netip"
	"slices"
	"strings"
	"time"

	"github.com/egoist/mygo"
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
	s.lanStarting = nil
	if s.lanWatchCancel != nil {
		s.lanWatchCancel()
		s.lanWatchCancel = nil
	}
	if s.lanServer != nil {
		s.lanServer.DeviceLAN.Stop()
	}
}

func (s *shell) sharingChanged() {
	s.publishLAN()
	if s.win != nil && !s.win.IsDestroyed() {
		s.win.Invalidate()
	}
	s.invalidateSharingDialog()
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
				networks := desktopNetworks()
				if gateway.DeviceLAN.Address() == "" || !slices.Contains(networks, selected) {
					mygo.RunOnMain(func() {
						if ctx.Err() == nil {
							s.setLANOptions(networks)
						}
					})
					return
				}
			}
		}
	}()
}

func (s *shell) refreshLAN() {
	if s.lanStarting == nil {
		s.setLANOptions(desktopNetworks())
	}
}

func (s *shell) setLANOptions(networks []string) {
	s.lanOptions = networks
	lost := !slices.Contains(networks, s.lanChoice)
	if lost {
		if s.sharingState("") == lanFailed {
			// A previous port error belongs to the old interface.
			s.lanErr = errLANChanged
		}
		s.lanChoice = ""
		if len(s.lanOptions) > 0 {
			s.lanChoice = s.lanOptions[0]
		}
	}
	listening := s.lanBaseURL() != ""
	if (lost && listening) || (!listening && s.lanWatchCancel != nil) {
		s.stopSharing()
		s.lanErr = errLANStopped
		if lost {
			s.lanErr = errLANLost
		}
		s.firewallStatus = ""
		s.sharingChanged()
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
	if !s.canShare() || s.focusWorkspaceModal() {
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
	s.cancelSharingStart()
	s.lanOpen = false
	if s.win != nil {
		s.startRefresh()
		s.reloadTab()
	}
}

func (s *shell) sharingShortcut(c *ui.Context, p panelPalette) {
	state := s.sharingState(s.lanBaseURL())
	bg, fg, edge := state.colors(p)
	b := ui.ButtonBase(c.Key("lan-shortcut")).Shrink(0).Height(38).Radius(10).
		PaddingX(12).Gap(8).AlignItems(ui.Center).Label(state.accessibleName())
	if b.Hovered() {
		bg = bg.MixOklab(fg, 0.10)
	}
	b.Background(bg).InsetShadow(0, 0, 0, 1, edge)
	b.Children(func() {
		ui.Icon(c, connectedIcon).Size(16, 16).TextColor(fg)
		ui.Text(c, locales.LanTitle()).Grow(1).MinWidth(0).FontSize(12.5).FontWeight(500).TextColor(fg).SingleLine()
		if state.problem() {
			ui.Icon(c, iconAlert).Size(15, 15).TextColor(fg).Shrink(0)
		}
		if !state.normal() {
			ui.Text(c, state.label()).FontSize(12).FontWeight(600).TextColor(fg).Shrink(0).SingleLine()
		}
		ui.Icon(c, launcherArrow).Size(15, 15).TextColor(fg)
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
	})
	ui.Scroll(c).Grow(1).MinHeight(0).Children(func() {
		card(c.Key("lan-panel"), p).Padding(16).Gap(12).Children(func() {
			s.sharingControls(c, p)
		})
	})
}

// Keep the UI responsive when the OS takes time to enumerate interfaces.
// The request identity ties the result to this specific native confirmation.
type lanStart struct{ selected string }

func (s *shell) cancelSharingStart() {
	if s.lanStarting != nil {
		s.setSharing(false)
	}
}

func (s *shell) setSharing(enable bool) {
	if !s.canShare() || (enable && (s.lanStarting != nil || s.lanChoice == "" || s.lanBaseURL() != "")) {
		return
	}
	s.lanErr = nil
	s.firewallStatus = ""
	if !enable {
		s.stopSharing()
		s.sharingChanged()
		return
	}
	if s.lanWatchCancel != nil {
		s.stopSharing()
	}
	start := &lanStart{selected: s.lanChoice}
	s.lanStarting = start
	s.sharingChanged()
	go func() {
		defer recoverLog("check desktop sharing network")
		networks := desktopNetworks()
		mygo.RunOnMain(func() { s.finishSharingStart(start, networks) })
	}()
}

// Bind on the UI thread only after rechecking consent. A cancelled request
// or a replacement adapter must never open a listener.
func (s *shell) finishSharingStart(start *lanStart, networks []string) {
	if s.lanStarting != start {
		return
	}
	s.lanStarting = nil
	if !s.canShare() {
		return
	}
	s.setLANOptions(networks)
	if start.selected != s.lanChoice {
		s.lanErr = errLANChanged
	} else {
		s.lanErr = s.lanServer.StartLAN(start.selected)
		if s.lanErr == nil {
			s.watchSharing()
		}
	}
	s.sharingChanged()
}

func (s *shell) firewall(enable bool) {
	if !s.canShare() || s.firewallBusy || (enable && s.lanBaseURL() == "") {
		return
	}
	port := s.lanServer.Config.Port
	s.firewallBusy = true
	s.firewallStatus = ""
	go func() {
		defer recoverLog("desktop firewall")
		err := updateFirewall(enable, port)
		mygo.RunOnMain(func() {
			s.firewallBusy = false
			if s.quitting {
				return
			}
			if err != nil {
				s.firewallStatus = "shell_windows_could_not_complete_the_change"
			} else if enable {
				s.firewallStatus = "shell_private_network_rule_added_check_the"
			} else {
				s.firewallStatus = "shell_the_app_rule_was_removed"
			}
			if s.win != nil {
				s.win.Invalidate()
			}
			s.invalidateSharingDialog()
		})
	}()
}
