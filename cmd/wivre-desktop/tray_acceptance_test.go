//go:build wivre_native_test

// This executable runs in an isolated native UI session. It is never built
// into the desktop client. No application database, account or external URL.
package main

import (
	"context"
	"fmt"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	gateway "github.com/tinelese/wivre/internal/server"
)

func TestMain(m *testing.M) {
	result := make(chan int, 1)
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.WhenReady(func() {
		go func() {
			defer recoverLog("native acceptance")
			defer mygo.App.Quit()
			result <- m.Run()
		}()
	})
	if err := mygo.App.Run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	select {
	case rc := <-result:
		os.Exit(rc)
	default:
		os.Exit(1)
	}
}

func TestNativeChromeAndTray(t *testing.T) {
	const html = `<!doctype html><html><body style="margin:0">
		<div class="wivre-native-drag-zone" style="height:56px;margin:0 auto;width:60%"></div>
		<script>
		window.received = '';
		window.addEventListener('wivre:language', e => {window.received=e.detail.choice});
		window.change = value => {
			window.__WIVRE_CHOICE__=value;
			window.__WIVRE_REVISION__=(window.__WIVRE_REVISION__||0)+1;
			window.dispatchEvent(new Event('wivre:chrome'));
		};
		window.change('zh');
		</script></body></html>`
	var importPage atomic.Bool
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.Contains(r.RequestURI, "wivre-import") || strings.Contains(r.RequestURI, encodeImportFixture(importFixture)) {
			t.Error("import payload reached the HTTP server")
		}
		if r.RequestURI == "/channels" {
			importPage.Store(true)
		}
		w.Header().Set("Content-Type", "text/html;charset=utf-8")
		_, _ = fmt.Fprint(w, html)
	}))
	defer server.Close()
	local := newShell(server.URL, desktopSession{})
	local.lanServer = &gateway.Server{}
	local.httpsPort = 19443
	local.secretPath = ownerSecretPath(t.TempDir())
	local.prefsPath = panelPrefsPath(t.TempDir())
	local.prefs.Language = "en"
	var trayErr error
	mygo.RunOnMain(func() {
		local.applyLanguage()
		local.tray, trayErr = mygo.NewTray(mygo.TrayOptions{Icon: trayIcon(), ToolTip: "Wivre"})
		local.watchChrome()
		local.workspace = managementWindow(server.URL+"/", server.URL+"/", "chrome-check", local)
	})
	if trayErr != nil {
		t.Fatal(trayErr)
	}
	defer mygo.RunOnMain(func() {
		local.quitting = true
		local.workspace.Close()
		local.tray.Destroy()
	})
	view := local.workspace
	waitFor := func(label string, condition func() bool) {
		t.Helper()
		for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); {
			if condition() {
				return
			}
			time.Sleep(100 * time.Millisecond)
		}
		check, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		dom, err := view.Page().EvalContext(check, `JSON.stringify({ready:document.readyState,choice:window.__WIVRE_CHOICE__,
			revision:window.__WIVRE_REVISION__,embedded:window.__WIVRE_VIEW__===true,element:!!document.querySelector('.wivre-native-drag-zone')})`)
		t.Logf("native fixture embedded=%v state=%v error=%v", view.web != nil, dom, err)
		mygo.RunOnMain(func() {
			view.mu.Lock()
			defer view.mu.Unlock()
			t.Logf("listener=%v bounds=%+v locale=%s saved=%s menu=%q", view.observing, view.drag, mygo.App.Locale(),
				readPanelPrefs(local.prefsPath).Language, local.trayMenu().Items()[0].Label)
		})
		t.Fatal("timeout waiting for", label)
	}
	menuMatches := func(code, label string) bool {
		ok := false
		mygo.RunOnMain(func() {
			items := local.trayMenu().Items()
			ok = local.prefs.Language == code && len(items) > 2 && items[0].Label == label
		})
		return ok && readPanelPrefs(local.prefsPath).Language == code
	}
	waitFor("Chinese native menu following DOM ready", func() bool { return menuMatches("zh-Hans", "打开管理页") })
	t.Log("PASS WebView changed the native tray to zh-Hans")
	if view.web != nil {
		waitFor("center title-bar target", func() bool {
			view.mu.Lock()
			defer view.mu.Unlock()
			return view.drag != nil && view.drag.Width > 250 && view.drag.Height >= 48
		})
		if _, err := view.Page().Eval(`document.querySelector(".wivre-native-drag-zone").style.width="160px";window.change("en")`); err != nil {
			t.Fatal(err)
		}
		waitFor("updated title-bar target", func() bool {
			view.mu.Lock()
			defer view.mu.Unlock()
			return view.drag != nil && view.drag.Width >= 159 && view.drag.Width <= 161
		})
		t.Log("PASS native title-bar geometry updated after layout change")
	} else if _, err := view.Page().Eval(`window.change("en")`); err != nil {
		t.Fatal(err)
	}
	waitFor("English status-item menu", func() bool { return menuMatches("en", "Open admin") })
	t.Log("PASS WebView changed the native tray to English")
	waitFor("LAN sharing defaults to off in the local workspace", func() bool {
		value, err := mygo.EvalAs[bool](view.Page(), "window.__WIVRE_LAN__ === false && window.__WIVRE_LAN_STATE__ === 'off'")
		return err == nil && value
	})
	waitFor("desktop advertises its assigned Codex HTTPS port without native paths", func() bool {
		value, err := mygo.EvalAs[bool](view.Page(), `(() => {
			const hint = window.__WIVRE_CODEX_TLS__;
			return !!hint && hint.port === 19443 && typeof hint.wsl === 'boolean' &&
				Object.keys(hint).sort().join(',') === 'port,wsl';
		})()`)
		return err == nil && value
	})
	t.Log("PASS desktop advertises the assigned loopback HTTPS port")
	testWorkspaceSharing(t, local, waitFor)
	testWorkspaceUpdate(t, local, waitFor)
	t.Run("workspace update controls", exerciseUpdateControls)
	t.Run("LAN dialog controls", exerciseWorkspaceSharingControls)
	t.Run("LAN shortcut", exerciseSharingPanel)
	t.Run("local launch animation", exerciseLocalLaunch)
	t.Run("database inputs", exerciseDatabasePanel)
	mygo.RunOnMain(func() { local.setLanguage("zh-Hans") })
	waitFor("language update back to WebView", func() bool {
		value, err := mygo.EvalAs[string](view.Page(), "window.received")
		return err == nil && value == "zh"
	})
	if _, err := view.Page().Eval(`window.change("system")`); err != nil {
		t.Fatal(err)
	}
	want := "Open admin"
	if nativeSystemLanguage() == "zh" {
		want = "打开管理页"
	}
	waitFor("follow-system menu", func() bool { return menuMatches("", want) })
	t.Log("PASS two-way locale and follow-system preference")
	links := desktopImports{local: local}
	for _, doc := range []string{importFixture, importFixture + " "} {
		payload := encodeImportFixture(doc)
		mygo.RunOnMain(func() { links.receive(importURLPrefix + payload) })
		waitFor("local encrypted import preview", func() bool {
			path, err := mygo.EvalAs[string](view.Page(), "location.pathname+location.hash")
			return err == nil && path == importPagePrefix+payload && importPage.Load()
		})
	}
	mygo.RunOnMain(func() {
		if local.importPayload != "" || local.workspace != view || local.win != nil {
			t.Error("import replayed, replaced the workspace or opened the tray")
		}
	})
	t.Log("PASS encrypted links open the existing local window and keep the payload out of HTTP")
}

func exerciseSharingPanel(t *testing.T) {
	s := newShell("http://127.0.0.1:18090", desktopSession{})
	s.lanServer = &gateway.Server{}
	s.hasSnapshot = true
	tray := ui.NewTester(s.view, panelWidth, panelHeight)
	if !tray.HasText(locales.LanTitle()) || tray.HasText(locales.LanOff()) {
		t.Fatal("the tray should show the title without a separate off label")
	}
	if err := tray.Click(locales.LanTitle()); err != nil {
		t.Fatal(err)
	}
	tray.Advance(300 * time.Millisecond)
	if !s.lanOpen || !tray.HasText(locales.LanNote()) || s.lanBaseURL() != "" || s.lanWatchCancel != nil {
		t.Fatal("the overview link should reveal the native warning and leave sharing off")
	}
	tray.Key(0, ui.KeyEscape)
	if s.lanOpen || !tray.HasText(locales.LanTitle()) {
		t.Fatal("Escape did not return to the tray overview")
	}
	s.lanErr = lanPortDenied
	failed := ui.NewTester(s.view, panelWidth, panelHeight)
	if !failed.HasText(locales.LanFailed()) || failed.HasText(locales.LanOff()) {
		t.Fatal("the tray hid a failed start")
	}
}

func exerciseLocalLaunch(t *testing.T) {
	var chosen, address, notice string
	v := launcherView{chosen: &chosen, address: &address, notice: &notice}
	v.start = func() { v.pending = launchingLocal }
	win := ui.NewTester(func(c *ui.Context) { drawLauncher(c, &v) }, 748, 534)
	if err := win.Click(desktopText("shell_start_local_gateway")); err != nil {
		t.Fatal(err)
	}
	win.Advance(400 * time.Millisecond)
	label := desktopText("shell_starting_your_gateway")
	if !win.HasText(label) || !win.FramePending() {
		t.Fatal("starting the local gateway did not display a moving progress indicator")
	}
	win.SetPreferences(ui.Preferences{ReduceMotion: true, TextScale: 1})
	if !win.HasText(label) || win.FramePending() {
		t.Fatal("reduced motion should retain the status and stop requesting frames")
	}
}

// Drive the same controls as the tray, including deferred input handling
// and the widget's private text buffer. No test driver is allowed to connect.
func exerciseDatabasePanel(t *testing.T) {
	panel := settingsShell(t)
	panel.openSettings()
	initial := panel.formConfig()
	tester := ui.NewTester(func(c *ui.Context) {
		palette := panelPaletteFor(true)
		usePanelTheme(c, palette)
		ui.Column(c).Fill().Padding(12).Background(palette.bg).Children(func() {
			panel.databaseCard(c, palette)
		})
	}, panelWidth, 360)
	click := func(label string) {
		t.Helper()
		if err := tester.Click(label); err != nil {
			t.Fatal(err)
		}
		tester.Advance(400 * time.Millisecond)
	}
	selectDriver := func(index int, dsn string) {
		t.Helper()
		want := dbKinds[index]
		click(want.Label)
		if cfg := panel.formConfig(); cfg.Dialect != want.Dialect || cfg.DSN != dsn || panel.form.showDSN || panel.form.status != "" {
			t.Fatalf("after clicking %s got dialect=%s, bytes=%d, status=%q", want.Label, cfg.Dialect, len(cfg.DSN), panel.form.status)
		}
	}
	typeIntoField := func(value string) {
		t.Helper()
		tester.Key(0, ui.KeyTab)
		tester.Type(value)
		if panel.form.dsn != value {
			t.Fatalf("DSN input did not replace the empty draft, length %d", len(panel.form.dsn))
		}
	}
	selectDriver(1, "")
	if dir := os.Getenv("WIVRE_TRAY_EVIDENCE"); dir != "" {
		f, err := os.Create(filepath.Join(dir, "tray-mysql.png"))
		if err != nil {
			t.Fatal(err)
		}
		if err := png.Encode(f, tester.Image()); err != nil {
			_ = f.Close()
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	}
	const mysql = "demo@tcp(localhost:3306)/sample"
	const postgres = "postgres://demo@localhost/sample"
	typeIntoField(mysql)
	selectDriver(2, "")
	click(locales.TestConnection())
	if panel.form.status != formDSNEmpty || !tester.HasText(locales.DsnEmpty()) {
		t.Fatal("expected local empty-field validation in the visible language")
	}
	selectDriver(1, mysql)
	selectDriver(2, "")
	typeIntoField(postgres)
	selectDriver(0, initial.DSN)
	selectDriver(2, postgres)
	selectDriver(1, mysql)
	t.Log("PASS real tray control clicks, password typing, localized validation, driver-specific drafts and SQLite restore")
}
