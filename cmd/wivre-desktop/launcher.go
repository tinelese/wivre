package main

import (
	_ "embed"
	"math"
	"time"

	"github.com/egoist/mygo/ui"
)

//go:embed resources/icon.png
var launcherIconPNG []byte

var launcherMark, _ = ui.DecodeBitmapScaled(launcherIconPNG, 210)

type launcherAction uint8

const (
	idle launcherAction = iota
	launchingLocal
	checkingRemote
)

type launcherView struct {
	book                    gatewayBook
	chosen, address, notice *string
	pending                 launcherAction
	start, connect, forget  func()
}

// The chooser lives before either gateway exists. Use native paths and fields
// here so no server, saved session, or WebView is needed just to start Wivre.
func launcherIcon(path string) *ui.SVG {
	return ui.MustParseSVG([]byte(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="` + path + `"/></svg>`))
}

var (
	onDeviceIcon  = launcherIcon("M3 5 Q3 4 4 4 H20 Q21 4 21 5 V15 Q21 16 20 16 H4 Q3 16 3 15 Z M12 16 V20 M7 20 H17 M8 8 L10.5 10 L8 12 M13 12 H16")
	connectedIcon = launcherIcon("M2 12 A10 10 0 1 1 22 12 A10 10 0 1 1 2 12 M2 12 H22 M12 2 C6.5 7 6.5 17 12 22 C17.5 17 17.5 7 12 2")
	launcherArrow = launcherIcon("M4 12 H20 M14 6 L20 12 L14 18")
	launcherLock  = launcherIcon("M5 11 H19 V21 H5 Z M8 11 V7 A4 4 0 0 1 16 7 V11 M12 15 V17")
)

// A warm ridge behind the glass. Keep the left side of the heading clear
// and the native caption buttons over a quiet, high-contrast background.
func drawRidge(p *ui.Painter, r ui.Rect) {
	glow := ui.Hex("#ff4725")
	for _, bloom := range []struct{ x, y, radius, opacity float32 }{
		{.88, .25, .40, .23}, {.04, .98, .36, .14}, {.72, .31, .15, .15},
	} {
		p.FillRadialGradient(r, ui.RadialGradient{
			Center: ui.Point{X: bloom.x, Y: bloom.y}, Radius: r.W * bloom.radius,
			Stops: []ui.GradientStop{{Color: glow.Alpha(bloom.opacity), At: 0}, {Color: glow.Alpha(0), At: 1}},
		}, 0)
	}
	w := r.W
	h := min(float32(200), r.H*.38)
	for i := 0; i < 24; i++ {
		t := float32(i) / 23
		ridge := (&ui.Path{}).MoveTo(r.X+w*.31, r.Y+h*(1.16+t*.08)).
			CubeTo(r.X+w*.56, r.Y+h*(.87-t*.6), r.X+w*.71, r.Y+h*(.99+t*.12), r.X+w*.81, r.Y+h*(.63+t*.09)).
			CubeTo(r.X+w*.89, r.Y+h*(.32+t*.20), r.X+w*.97, r.Y+h*(.35+t*.36), r.X+w*1.01, r.Y+h*(.28+t*.4))
		opacity := float32(.08) + t*.09
		if i == 0 || i == 23 {
			opacity = .65
		}
		p.StrokePathGradient(ridge, 1, ui.LinearGradient{Angle: 90, From: glow.Alpha(0), To: glow.Alpha(opacity)})
	}
}

func drawLauncher(c *ui.Context, v *launcherView) {
	p := panelPaletteFor(c.Theme().Dark)
	bg, base := ui.Hex("#f8f6f4"), ui.Hex("#eeeae6")
	if p.dark {
		bg, base = ui.Hex("#100f12"), ui.Hex("#1e1418")
	}
	// Composite a complete fallback for desktops without a system material.
	if c.Vibrancy() {
		bg, base = bg.Alpha(.82), base.Alpha(.72)
	}
	p.bg = bg
	usePanelTheme(c, p)
	width, _ := c.Size()
	bar := c.TitleBar()
	pad := float32(26)
	if width < 680 {
		pad = 16
	}
	ui.Column(c).Fill().Gradient(bg, base, 145).Draw(drawRidge).Children(func() {
		ui.Row(c).Shrink(0).Height(max(bar.Height, float32(54))).DragWindow().
			Padding(0, bar.Right+pad, 0, bar.Left+pad).Gap(9).AlignItems(ui.Center).Children(func() {
			ui.Image(c, desktopMark).Size(32, 32).Shrink(0)
			ui.Text(c, "Wivre").FontSize(19).FontWeight(700).LetterSpacing(-.45).TextColor(p.text).SingleLine()
		})
		if v.pending == launchingLocal {
			drawLaunchProgress(c, p)
			return
		}
		choices := ui.Column(c.Key("gateway-choices")).Grow(1).MinHeight(0).PaddingX(pad).MaxWidth(960).AlignSelf(ui.Center).WidthPercent(100).Justify(ui.Center)
		if !c.Preferences().ReduceMotion {
			choices.Transition(ui.ElementTransition{Enter: &ui.Motion{Y: 8}, Exit: &ui.Motion{Y: -8, Scale: .985}, Duration: 150 * time.Millisecond})
		}
		choices.Children(func() {
			ui.Column(c).Shrink(0).Padding(10, 0, 22, 0).Gap(7).Children(func() {
				ui.Text(c, desktopText("shell_choose_a_gateway")).FontSize(28).FontWeight(700).LetterSpacing(-.6).TextColor(p.text).SingleLine()
				ui.Text(c, desktopText("shell_run_wivre_here_or_connect_to")).FontSize(14).TextColor(p.soft).SingleLine()
			})
			ui.Row(c).Grow(1).MinHeight(0).MaxHeight(314).Gap(16).AlignItems(ui.Stretch).Children(func() {
				v.card(c, p, true, pad)
				v.card(c, p, false, pad)
			})
			ui.Row(c).Shrink(0).Height(54).AlignItems(ui.Center).Gap(7).Children(func() {
				if *v.notice != "" {
					ink := p.dangerText
					if v.pending != idle {
						ink = p.soft
					}
					ui.Text(c, *v.notice).Grow(1).MinWidth(0).FontSize(13).TextColor(ink)
				} else {
					ui.Icon(c, launcherLock).Size(15, 15).TextColor(p.muted)
					ui.Text(c, desktopText("shell_wivre_verifies_the_remote_gateway_before")).FontSize(12).TextColor(p.muted)
				}
			})
		})
	})
}

// The indicator is indeterminate. Startup can include a database connection
// and a one-use login, and neither has a meaningful percentage.
func drawLaunchProgress(c *ui.Context, p panelPalette) {
	still := c.Preferences().ReduceMotion
	content := ui.Column(c.Key("local-progress")).Grow(1).MinHeight(0).Center().Gap(18).Padding(0, 24, 54, 24)
	if !still {
		content.Transition(ui.ElementTransition{Enter: &ui.Motion{Y: 10, Scale: .98}, Duration: 240 * time.Millisecond})
	}
	content.Children(func() {
		ui.Image(c, launcherMark).Size(70, 70).Radius(17).Clip()
		ui.Text(c, desktopText("shell_starting_your_gateway")).FontSize(18).FontWeight(600).TextColor(p.text)
		if still {
			return
		}
		track := ui.Box(c).Size(180, 4).Radius(2).Background(p.gold.Alpha(.13))
		phase := track.Loop("launch", 1750*time.Millisecond, ui.Linear)
		track.Draw(func(pt *ui.Painter, r ui.Rect) {
			t := float32(.5 - .5*math.Cos(2*math.Pi*float64(phase)))
			w := r.W * (.25 + .4*t*(1-t))
			pt.Fill(ui.Rect{X: r.X + (r.W-w)*t, Y: r.Y, W: w, H: r.H}, p.gold, r.H/2)
		})
	})
}

func (v *launcherView) card(c *ui.Context, p panelPalette, local bool, pad float32) {
	white, ink := ui.Hex("#ffffff"), ui.Hex("#351818")
	surface, shade, edge, shadeEdge := white.Alpha(.90), white.Alpha(.57), white, ink.Alpha(.12)
	if p.dark {
		surface, shade, edge, shadeEdge = ui.Hex("#352d30").Alpha(.82), ui.Hex("#1c1b20").Alpha(.74), white.Alpha(.26), white.Alpha(.08)
	}
	title, icon := desktopText("shell_remote_gateway"), connectedIcon
	if local {
		title, icon = desktopText("shell_local_gateway"), onDeviceIcon
	}
	ui.Column(c).Grow(1).Basis(0).MinWidth(0).Padding(min(pad, float32(22))).Gap(13).Radius(23).
		Gradient(surface, shade, 147).BorderWidth(1).BorderLinearGradient(ui.LinearGradient{Angle: 145, From: edge, To: shadeEdge}).
		Shadow(0, 10, 26, 0, ui.Hex("#180806").Alpha(.10)).InsetShadow(0, 1, 1, 0, white.Alpha(.08)).Children(func() {
		ui.Row(c).AlignItems(ui.Center).Shrink(0).Gap(11).Children(func() {
			ui.Row(c).Size(42, 42).Center().Radius(14).Background(p.gold.Alpha(.10)).BorderWidth(1).BorderColor(p.gold.Alpha(.15)).Children(func() {
				ui.Icon(c, icon).Size(23, 23).TextColor(p.gold)
			})
			ui.Text(c, title).FontSize(17).FontWeight(650).TextColor(p.text).SingleLine()
		})
		if local {
			ui.Text(c, desktopText("shell_start_immediately_with_your_device_identity")).FontSize(14).LineHeight(1.4).TextColor(p.text)
			ui.Text(c, desktopText("shell_settings_keys_and_request_history_are")).FontSize(13).LineHeight(1.4).TextColor(p.muted)
			ui.Box(c).Grow(1)
			if v.action(c, p, desktopText("shell_start_local_gateway")) {
				v.start()
			}
			return
		}
		if len(v.book) > 0 {
			names := make([]string, len(v.book))
			for i, g := range v.book {
				names[i] = g.Address
			}
			ui.Row(c).AlignItems(ui.Center).Gap(6).Shrink(0).Children(func() {
				if ui.Select(c.Key("gateways"), v.chosen, names).Grow(1).Basis(0).MinWidth(0).Height(36).
					Label(desktopText("shell_recent_gateways")).Disabled(v.pending != idle).Changed() && v.pending == idle {
					*v.address, *v.notice = *v.chosen, ""
				}
				if textButton(c, p, desktopText("shell_forget"), p.raised, p.text).Height(36).Shrink(0).Disabled(v.pending != idle).Clicked() && v.pending == idle {
					v.forget()
				}
			})
		} else {
			ui.Text(c, desktopText("shell_enter_the_https_address_of_your")).FontSize(14).LineHeight(1.4).TextColor(p.soft)
		}
		ui.Box(c).Grow(1)
		field := ui.TextInput(c, v.address).Label(desktopText("shell_gateway_address")).Placeholder("https://gateway.example.com").
			FontSize(13.5).Height(44).Radius(12).Disabled(v.pending != idle).Shrink(0)
		if field.Changed() && v.pending == idle {
			*v.notice = ""
		}
		label := desktopText("shell_verify_and_connect")
		if v.pending == checkingRemote {
			label = desktopText("shell_verifying")
		}
		if v.action(c, p, label) || field.Submitted() {
			v.connect()
		}
	})
}

func (v *launcherView) action(c *ui.Context, p panelPalette, label string) bool {
	b := ui.ButtonBase(c).Height(46).Shrink(0).Radius(14).Gap(9).Center().Label(label).Disabled(v.pending != idle)
	red := ui.Hex("#bf3020")
	if b.Hovered() {
		red = ui.Hex("#d33823")
	}
	if v.pending != idle {
		red = ui.Hex("#904239")
	}
	white := ui.Hex("#ffffff")
	b.Gradient(b.AnimateColor("accent", red, hoverFade), ui.Hex("#ab231b"), 115).
		BorderWidth(1).BorderColor(white.Alpha(.19)).InsetShadow(0, 1, 1, 0, white.Alpha(.12)).
		Shadow(0, 4, 12, 0, red.Alpha(.18)).TextColor(white)
	pressPose(b, .98)
	b.Children(func() {
		ui.Text(c, label).FontSize(14).FontWeight(600).SingleLine()
		ui.Icon(c, launcherArrow).Size(17, 17).TextColor(white)
	})
	return b.Clicked() && v.pending == idle
}
