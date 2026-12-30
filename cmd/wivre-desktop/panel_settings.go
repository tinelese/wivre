package main

import (
	"context"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/log"
)

// panelPage is what the panel shows.
type panelPage int

const (
	pageOverview panelPage = iota
	pageSettings
)

// settingsForm is the settings page's state. It is touched on the main
// thread only; a test or save runs its ping off it and hands the result
// back through the window. seq only increases, including across visits, so
// a ping from an earlier form cannot match the one on screen.
type settingsForm struct {
	kind    int
	dsn     string
	drafts  map[int]string
	port    string
	lan     bool
	showDSN bool
	busy    bool
	status  string
	tone    statusTone
	seq     uint64
}

const (
	formConnecting  = "Connecting…"
	formConnected   = "Connected"
	formSaved       = "Saved. Restarting…"
	formDSNEmpty    = "DSN is empty"
	formDBFile      = "Could not open SQLite. Check the file path and folder permissions."
	formDBAccess    = "Access denied. Check the account, password and database permissions."
	formDBName      = "Select an existing database. Check the name in the DSN."
	formDBNetwork   = "Server unreachable. Check the host, port and database service."
	formDBTimeout   = "Connection timed out. Check that the database is available."
	formDBConnect   = "Connection failed. Check the DSN, server settings and TLS options."
	formPortInvalid = "Port must be from 1 to 65535"
	formForeignDB   = "Choose an empty database or an existing Wivre data directory."
	formSQLiteDSN   = "Choose a SQLite file or leave the field blank to use the default."
	formMySQLDSN    = "Enter a MySQL DSN in the format shown below."
	formPostgresDSN = "Enter a PostgreSQL URL or connection parameters."
)

// startOffline opens the panel on settings with why the server did not
// start. The panel loads nothing until the app relaunches.
func (s *shell) startOffline(err error) {
	s.offline = true
	s.startErr = err.Error()
	s.openSettings()
}

// openSettings fills the form from config.yml and drops any ping still
// running from the previous visit.
func (s *shell) openSettings() {
	seq := s.form.seq + 1
	s.form = settingsForm{seq: seq}
	if cfg, err := readDesktopSettings(s.configPath); err == nil {
		s.form.kind = dbKindIndex(cfg.DB.Dialect)
		s.form.dsn = cfg.DB.DSN
		s.form.port = strconv.Itoa(cfg.Port)
		s.form.lan = cfg.LAN
	} else {
		s.form.status, s.form.tone = err.Error(), toneDanger
	}
	s.page = pageSettings
}

func (s *shell) closeSettings() {
	if s.offline {
		return
	}
	s.form = settingsForm{seq: s.form.seq + 1}
	s.page = pageOverview
}

// changeDatabase keeps a draft for each driver only for this visit. A
// connection string is never reinterpreted as a different kind of database.
func (s *shell) changeDatabase(next int) {
	if next == s.form.kind || next < 0 || next >= len(dbKinds) {
		return
	}
	if s.form.drafts == nil {
		s.form.drafts = make(map[int]string, len(dbKinds))
	}
	s.form.drafts[s.form.kind] = s.form.dsn
	s.form.kind = next
	s.form.dsn = s.form.drafts[next]
	s.form.showDSN = false
	s.formEdited()
}

// formConfig is the database the form describes. An empty SQLite DSN is
// the default file in the data directory.
func (s *shell) formConfig() dbConfig {
	kind := dbKinds[s.form.kind]
	dsn := strings.TrimSpace(s.form.dsn)
	if dsn == "" && kind.Dialect == "sqlite3" && s.configPath != "" {
		dsn = sqliteDSN(filepath.Join(filepath.Dir(s.configPath), "wivre.db"))
	}
	return dbConfig{Dialect: kind.Dialect, DSN: dsn}
}

// testDatabase pings the form's database. save also writes config.yml
// and relaunches once the ping succeeds; a failed ping saves nothing.
func (s *shell) testDatabase(save bool) {
	if s.form.busy {
		return
	}
	port, err := parseListenPort(s.form.port)
	if err != nil {
		s.form.status, s.form.tone = err.Error(), toneDanger
		return
	}
	cfg := s.formConfig()
	if err := validateDesktopDSN(cfg); err != nil {
		s.form.status, s.form.tone = err.Error(), toneDanger
		return
	}
	lan := s.form.lan
	s.form.seq++
	seq := s.form.seq
	s.form.busy = true
	s.form.status, s.form.tone = formConnecting, toneMuted
	go func() {
		defer recoverLog("desktop settings ping")
		err := pingDB(context.Background(), cfg)
		s.win.Update(func() {
			if s.finishDatabaseTest(seq, save, desktopSettings{Port: port, LAN: lan, DB: cfg}, err) {
				mygo.App.Relaunch()
			}
		})
	}()
}

// The UI thread alone may persist a successful check. Check the generation
// even after moving away and back to the very same database.
func (s *shell) finishDatabaseTest(seq uint64, save bool, checked desktopSettings, err error) bool {
	if seq != s.form.seq || !s.form.busy {
		return false
	}
	s.form.busy = false
	if err != nil {
		s.form.status, s.form.tone = err.Error(), toneDanger
		return false
	}
	if !save {
		s.form.status, s.form.tone = formConnected, toneSuccess
		return false
	}
	if err := writeDesktopSettings(s.configPath, checked); err != nil {
		log.Warn(context.Background(), "desktop config not saved", log.Cause(err))
		s.form.status, s.form.tone = err.Error(), toneDanger
		return false
	}
	s.form.status, s.form.tone = formSaved, toneSuccess
	return true
}

// formStatusText is a known settings status in the language the app shows.
// Resolve the category on each draw so language changes also apply offline.
func formStatusText(status string) string {
	switch status {
	case formConnecting:
		return locales.Connecting()
	case formConnected:
		return locales.Connected()
	case formSaved:
		return locales.SavedRestarting()
	case formDSNEmpty:
		return locales.DsnEmpty()
	case formDBFile:
		return localized("无法打开 SQLite。请检查文件路径和目录权限。", formDBFile)
	case formDBAccess:
		return localized("数据库拒绝访问。请核对账号、密码和访问权限。", formDBAccess)
	case formDBName:
		return localized("找不到指定数据库。请检查连接地址中的库名。", formDBName)
	case formDBNetwork:
		return localized("无法连接服务器。请检查主机、端口和数据库服务。", formDBNetwork)
	case formDBTimeout:
		return localized("连接超时。请确认数据库是否可用。", formDBTimeout)
	case formDBConnect:
		return localized("连接失败。请核对连接地址、服务器设置和 TLS 选项。", formDBConnect)
	case formForeignDB:
		return localized("该数据库不属于 Wivre。请选择空库或 Wivre 的数据目录。", formForeignDB)
	case formSQLiteDSN:
		return localized("请选择 SQLite 文件，或留空使用默认位置。", formSQLiteDSN)
	case formMySQLDSN:
		return localized("请输入下方示例格式的 MySQL 连接地址。", formMySQLDSN)
	case formPostgresDSN:
		return localized("请输入 PostgreSQL 连接地址或连接参数。", formPostgresDSN)
	case formPortInvalid:
		return locales.PortInvalid()
	default:
		return status
	}
}

// formEdited drops a ping result that no longer matches the form.
func (s *shell) formEdited() {
	s.form.seq++
	s.form.busy = false
	s.form.status, s.form.tone = "", toneMuted
}

func (s *shell) settingsView(c *ui.Context, p panelPalette) {
	ui.Row(c).Shrink(0).Height(40).Padding(0, 2, 0, 0).Gap(4).AlignItems(ui.Center).Children(func() {
		if !s.offline {
			if iconButton(c, p, iconBack, locales.Back()).Clicked() {
				s.closeSettings()
			}
		} else {
			ui.Box(c).Size(6, 1)
			ui.Image(c, desktopMark).Size(24, 24).Shrink(0)
			ui.Box(c).Size(4, 1)
		}
		ui.Text(c, locales.Settings()).FontSize(15).FontWeight(600).LetterSpacing(-0.15).SingleLine()
	})

	ui.Scroll(c).Grow(1).MinHeight(0).Gap(8).Children(func() {
		if s.offline {
			s.startBanner(c, p)
		}
		s.languageCard(c, p)
		s.appearanceCard(c, p)
		if !s.offline {
			s.notifyCard(c, p)
		}
		s.serverCard(c, p)
		s.databaseCard(c, p)
		s.updatesCard(c, p)
	})

	ui.Row(c).Shrink(0).Padding(8, 0, 0, 0).Gap(8).AlignItems(ui.Center).
		BorderWidth(1, 0, 0, 0).BorderColor(p.hairline).Children(func() {
		if s.offline {
			if textButton(c, p, locales.Quit(), ui.Transparent, p.soft).Clicked() {
				mygo.App.Quit()
			}
		} else if textButton(c, p, locales.Cancel(), ui.Transparent, p.soft).Clicked() {
			s.closeSettings()
		}
		ui.Spacer(c)
		save := textButton(c, p, locales.SaveRestart(), p.primary, p.onPrimary).FontWeight(600).Disabled(s.form.busy)
		if save.Clicked() {
			s.testDatabase(true)
		}
	})
}

// startBanner says why Wivre did not start. The error stays on screen
// until a save relaunches the app.
func (s *shell) startBanner(c *ui.Context, p panelPalette) {
	ui.Row(c.Key("start-banner")).Shrink(0).Padding(10, 12).Gap(10).Radius(10).
		AlignItems(ui.Start).Background(p.dangerSoft).Children(func() {
		ui.Icon(c, iconAlert).Size(15, 15).TextColor(p.danger).Shrink(0)
		ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
			ui.Text(c, locales.CouldntStart()).FontSize(12.5).FontWeight(600).TextColor(p.dangerText)
			ui.Text(c, formStatusText(s.startErr)).FontSize(11.5).TextColor(p.soft).MaxLines(4)
		})
	})
}

func (s *shell) databaseCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(10).Children(func() {
		sectionLabel(c, p, locales.Database())
		labels := make([]string, len(dbKinds))
		for i, k := range dbKinds {
			labels[i] = k.Label
		}
		selected := s.form.kind
		if segmented(c, p, &selected, labels...) {
			s.changeDatabase(selected)
		}
		kind := dbKinds[s.form.kind]

		ui.Column(c).Gap(6).Children(func() {
			ui.Text(c, locales.Dsn()).FontSize(12).TextColor(p.muted)
			ui.Row(c).Gap(6).AlignItems(ui.Center).Children(func() {
				input := ui.TextInput(c.Key("dsn-"+kind.Dialect), &s.form.dsn).Grow(1).MinWidth(0).Font("monospace").FontSize(11.5).
					Placeholder(kind.Example).Label(locales.Dsn())
				if !s.form.showDSN && kind.Dialect != "sqlite3" {
					input.Password()
				}
				if input.Changed() {
					s.formEdited()
				}
				if input.Submitted() {
					s.testDatabase(false)
				}
				if kind.Dialect != "sqlite3" {
					icon, label := iconEye, locales.ShowDsn()
					if s.form.showDSN {
						icon, label = iconEyeOff, locales.HideDsn()
					}
					if iconButton(c, p, icon, label).Clicked() {
						s.form.showDSN = !s.form.showDSN
					}
				}
			})
			hint := locales.DsnExample(kind.Example)
			if kind.Dialect == "sqlite3" {
				hint = locales.SqliteHint()
			}
			ui.Text(c, hint).FontSize(11).TextColor(p.muted).MaxLines(3)
		})

		ui.Row(c).Gap(10).AlignItems(ui.Center).Children(func() {
			test := textButton(c, p, locales.TestConnection(), p.raised, p.text).Height(28).Disabled(s.form.busy)
			if test.Clicked() {
				s.testDatabase(false)
			}
			if s.form.status != "" {
				color := p.muted
				if s.form.tone != toneMuted {
					color, _ = p.tone(s.form.tone)
				}
				ui.Text(c, formStatusText(s.form.status)).FontSize(11.5).TextColor(color).MaxLines(3).Grow(1).MinWidth(0)
			}
		})
		ui.Text(c, locales.SaveNote()).
			FontSize(11).TextColor(p.muted)
	})
}

func (s *shell) serverCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(10).Children(func() {
		sectionLabel(c, p, locales.Server())
		ui.Column(c).Gap(6).Children(func() {
			ui.Text(c, locales.Port()).FontSize(12).TextColor(p.muted)
			input := ui.TextInput(c, &s.form.port).Font("monospace").FontSize(12.5).
				Placeholder(strconv.Itoa(desktopPort)).Label(locales.Port())
			if input.Changed() {
				s.formEdited()
			}
			ui.Text(c, locales.PortHint()).FontSize(11).TextColor(p.muted).MaxLines(3)
		})
		ui.Row(c).Gap(10).AlignItems(ui.Center).Children(func() {
			ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
				ui.Text(c, locales.LanAccess()).FontSize(12.5).FontWeight(500)
				ui.Text(c, locales.LanNote()).FontSize(11).TextColor(p.muted)
			})
			if ui.Switch(c.Key("lan"), &s.form.lan).Label(locales.LanAccess()).Changed() {
				s.formEdited()
			}
		})
	})
}

func (s *shell) appearanceCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(10).Children(func() {
		sectionLabel(c, p, locales.Appearance())
		mode := int(s.prefs.Theme)
		if segmented(c, p, &mode, locales.System(), locales.Light(), locales.Dark()) {
			s.setTheme(themeMode(mode))
		}
	})
}

func (s *shell) notifyCard(c *ui.Context, p panelPalette) {
	card(c, p).Padding(12).Gap(10).Children(func() {
		sectionLabel(c, p, locales.Notifications())
		on := s.prefs.Notify
		ui.Row(c).Gap(10).AlignItems(ui.Center).Children(func() {
			ui.Column(c).Grow(1).MinWidth(0).Gap(2).Children(func() {
				ui.Text(c, locales.NotifyAlerts()).FontSize(12.5).FontWeight(500)
				ui.Text(c, locales.NotifyNote()).FontSize(11).TextColor(p.muted)
			})
			if ui.Switch(c.Key("notify"), &on).Label(locales.NotifyAlerts()).Changed() {
				s.setNotify(on)
			}
		})
	})
}

// segmented is a segmented control with a capsule that slides to the
// choice, after mygo-music's.
func segmented(c *ui.Context, p panelPalette, selected *int, labels ...string) bool {
	const height, inset, radius = 28, 2, 7
	width := float32(0)
	for _, l := range labels {
		w, _ := c.MeasureText(0, ui.Span{Text: l, Size: 12.5})
		width = max(width, w+28)
	}
	capsule := p.card
	if p.dark {
		capsule = p.raised.MixOklab(p.text, 0.12)
	}
	before := *selected
	parts := ui.SegmentedBase(c, selected, len(labels))
	at := parts.Track.AnimateTo("at", float32(*selected), ui.Animation{Spring: ui.SpringOptions{Duration: 280 * time.Millisecond, Bounce: 0.08}})
	parts.Track.Height(height).Padding(inset).Radius(radius).Background(p.raised).AlignSelf(ui.Start).
		Draw(func(pt *ui.Painter, r ui.Rect) {
			pill := ui.Rect{X: r.X + inset + at*width, Y: r.Y + inset, W: width, H: r.H - 2*inset}
			if !p.dark {
				pt.Shadow(pill, radius-1, 0, 1, 2, 0, ui.RGBA(0, 0, 0, 0.12))
			}
			pt.Fill(pill, capsule, radius-1)
		}).Children(func() {
		for i, l := range labels {
			seg := parts.Segment(i).Width(width).Height(height - 2*inset).Center().Radius(radius - 1)
			color := p.soft
			if i == *selected {
				color = p.text
			}
			seg.Children(func() { ui.Text(c, l).FontSize(12.5).FontWeight(500).TextColor(color).SingleLine() })
		}
	})
	return *selected != before
}
