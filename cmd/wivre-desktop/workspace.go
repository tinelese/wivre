package main

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"path"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/transfer"
	"github.com/egoist/mygo/ui"
	"github.com/google/uuid"
	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
	"github.com/tinelese/wivre/internal/server/api"
)

var desktopMark, _ = ui.DecodeImage(trayColor)

func desktopText(key string) string {
	// The native event loop might not have started yet.
	return locales.Catalog.Format(i18n.Locale(), key, nil)
}

func remoteBase(raw string) (string, error) {
	raw = strings.TrimSpace(raw)
	if !strings.Contains(raw, "://") {
		raw = "https://" + raw
	}
	u, err := url.Parse(raw)
	if err != nil || u.Hostname() == "" || u.Scheme != "https" || u.User != nil || u.RawQuery != "" || u.ForceQuery || strings.ContainsAny(raw, "#\\") || strings.HasSuffix(u.Host, ":") || !cleanPath(u) {
		return "", fmt.Errorf("invalid gateway URL")
	}
	if u.Port() != "" {
		p, e := strconv.Atoi(u.Port())
		if e != nil || p < 1 || p > 65535 {
			return "", fmt.Errorf("invalid port")
		}
	}
	u.Host = strings.ToLower(u.Host)
	u.Path = strings.TrimSuffix(u.Path, "/") + "/"
	return u.String(), nil
}
func cleanPath(u *url.URL) bool {
	p := strings.ToLower(u.EscapedPath())
	if strings.Contains(p, "%2f") || strings.Contains(p, "%5c") || strings.Contains(p, "%25") || strings.Contains(u.Path, "\\") {
		return false
	}
	return u.Path == "" || strings.TrimSuffix(u.Path, "/") == strings.TrimSuffix(path.Clean(u.Path), "/")
}
func insideWorkspace(base, raw string) bool {
	a, e := url.Parse(base)
	if e != nil {
		return false
	}
	b, e := url.Parse(raw)
	return e == nil && a.Scheme == b.Scheme && strings.EqualFold(a.Host, b.Host) && b.User == nil && cleanPath(b) && strings.HasPrefix(b.Path, a.Path)
}
func probeRemote(ctx context.Context, base string) (string, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+"meta/wivre.json", nil)
	if err != nil {
		return "", err
	}
	client := &http.Client{Timeout: 8 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer res.Body.Close()
	var meta api.WivreMetadataResponse
	raw, err := io.ReadAll(io.LimitReader(res.Body, 32769))
	if err != nil || len(raw) > 32768 || res.StatusCode != 200 || json.Unmarshal(raw, &meta) != nil || meta.Product != "wivre" || meta.ManagementProtocolVersion != 1 || uuid.Validate(meta.InstanceID) != nil {
		return "", fmt.Errorf("invalid gateway metadata")
	}
	return meta.InstanceID, nil
}

// A web page which cannot call native methods also cannot drag its window
// through CSS. Keep the site isolated and let native UI own the drag handle.
// Both the web toolbar and the OS caption buttons use the same top 56 DIPs.
// MyGo EvalAs uses encoding/json/v2, which matches field names exactly.
type dragBounds struct {
	Left   float64 `json:"left"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
}

type workspaceWindow struct {
	*mygo.Window
	web       *mygo.WebView
	mu        sync.Mutex
	bar       ui.TitleBar
	drag      *dragBounds
	timer     *time.Timer
	retries   int
	observing bool
	lanUpdate uint64
}

func (w *workspaceWindow) Page() *mygo.Page {
	if w.web != nil {
		return w.web.Page()
	}
	return w.Window.Page()
}

func (w *workspaceWindow) updateInsets() {
	w.mu.Lock()
	if w.web == nil {
		w.mu.Unlock()
		return
	}
	if w.timer != nil {
		w.timer.Stop()
	}
	w.retries = 0
	w.timer = time.AfterFunc(90*time.Millisecond, w.measureDragBounds)
	w.mu.Unlock()
}

func (w *workspaceWindow) measureDragBounds() {
	w.mu.Lock()
	page := w.web.Page()
	left, right := w.bar.Left, w.bar.Right
	w.timer = nil
	w.mu.Unlock()

	js := fmt.Sprintf("(()=>{document.documentElement.style.setProperty('--wivre-left','%.2fpx');document.documentElement.style.setProperty('--wivre-right','%.2fpx');const e=document.querySelector('.wivre-native-drag-zone');if(!e)return {left:0,width:0,height:0};const r=e.getBoundingClientRect();return {left:r.left,width:r.width,height:Math.min(r.height,56)}})()", left, right)
	value, err := mygo.EvalAs[dragBounds](page, js)
	if err != nil || value.Width < 16 || value.Height < 12 {
		w.mu.Lock()
		retry := w.retries < 8 && w.web != nil
		if retry {
			w.retries++
			w.timer = time.AfterFunc(450*time.Millisecond, w.measureDragBounds)
		}
		w.mu.Unlock()
		if !retry {
			w.Update(func() {
				w.mu.Lock()
				w.drag = nil
				w.mu.Unlock()
				w.Invalidate()
			})
		}
		return
	}
	w.Update(func() {
		w.mu.Lock()
		w.drag = &value
		w.mu.Unlock()
		w.Invalidate()
	})
}

func (w *workspaceWindow) draw(c *ui.Context) {
	w.mu.Lock()
	web, previousBar, drag := w.web, w.bar, w.drag
	w.mu.Unlock()
	if web == nil {
		return
	}
	bar := c.TitleBar()
	if bar != previousBar {
		w.mu.Lock()
		w.bar = bar
		w.mu.Unlock()
		w.updateInsets()
	}
	width, _ := c.Size()
	ui.Column(c).Fill().Children(func() {
		ui.WebView(c, web).Grow(1)
		// Keep a narrow drag target below the native caption buttons without
		// painting over the web header. An opaque fill here created the black
		// strip visible above the Wivre toolbar on Windows.
		ui.Row(c).Absolute().Top(0).Left(bar.Left).Right(bar.Right).Height(7).DragWindow()
		if width >= 600 && drag != nil && drag.Width >= 16 {
			ui.Row(c).Absolute().Top(0).Left(float32(drag.Left)).
				Size(float32(drag.Width), float32(drag.Height)).DragWindow()
		}
	})
}

// Only an explicit click on a supported account consent URL can leave an
// untrusted WebView. Never create a privileged child or forward callbacks.
func accountConsentURL(raw string) bool {
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.Fragment != "" || u.RawPath != "" || u.Query().Get("response_type") != "code" {
		return false
	}
	switch u.Host + u.Path {
	case "auth.openai.com/oauth/authorize", "claude.ai/oauth/authorize",
		"accounts.google.com/o/oauth2/v2/auth", "auth.x.ai/oauth2/authorize":
		return true
	default:
		return false
	}
}

func managementWindow(base, entry, profile string, local *shell) *workspaceWindow {
	useAccessoryPolicy()
	page := mygo.PageOptions{Session: mygo.NewSession("wivre-" + profile), Untrusted: true, DevTools: mygo.DevToolsDisabled}
	page.PreloadScript = "window.__WIVRE_VIEW__ = true;"
	hidden := local != nil && local.launcher != nil
	background := "light-dark(#f8f6f4, #100f12)"
	if local != nil {
		page.PreloadScript += "window.__WIVRE_LOCALE__ = " + strconv.Quote(nativeSystemLanguage()) +
			";window.__WIVRE_PREFERRED__ = " + strconv.Quote(workspaceChoice(local.prefs.Language)) + ";"
		if desktopInPlaceUpdate {
			// A capability hint only. Web content cannot pass a URL or an executable.
			page.PreloadScript += fmt.Sprintf("if(window.top===window && location.href.startsWith(%q))window.__WIVRE_UPDATE__=true;", base)
		}
		if local.httpsPort > 0 {
			hasWSLPath := wslCAPath(filepath.ToSlash(local.publicCAPath())) != ""
			page.PreloadScript += fmt.Sprintf("if(window.top===window && location.href.startsWith(%q))window.__WIVRE_CODEX_TLS__={port:%d,wsl:%t};", base, local.httpsPort, hasWSLPath)
		}
		if local.canShare() {
			state := local.sharingState(local.lanBaseURL())
			page.PreloadScript += fmt.Sprintf("if(window.top===window && location.href.startsWith(%q)){window.__WIVRE_LAN__=%t;window.__WIVRE_LAN_STATE__=%q;}", base, state == lanOn, state)
		}
	}
	w := &workspaceWindow{}
	w.Window = mygo.NewWindow(mygo.WindowOptions{Title: "Wivre", Width: 1320, Height: 850,
		Hidden: hidden, BackgroundColor: background,
		MinWidth: 600, MinHeight: 480, TitleBarStyle: mygo.TitleBarHidden, TitleBarHeight: 56, Content: ui.View(w.draw)})
	view, err := w.Window.NewWebView(mygo.WebViewOptions{URL: entry, Page: page, BackgroundColor: background})
	if err != nil {
		// A runtime without embedded WebViews still has a normal, movable
		// system window. Never fall back to a privileged browsing context.
		first := w.Window
		w.Window = mygo.NewWindow(mygo.WindowOptions{Title: "Wivre", Width: 1320, Height: 850, MinWidth: 600, MinHeight: 480, URL: entry, Page: page,
			Hidden: hidden, BackgroundColor: background})
		first.Close()
	} else {
		w.web = view
		w.web.Page().OnDOMReady(w.updateInsets)
		time.AfterFunc(time.Second, w.updateInsets)
		w.web.Page().OnDidNavigate(func(string) { time.AfterFunc(750*time.Millisecond, w.updateInsets) })
		w.Window.OnResize(func() { w.updateInsets() })
		w.Window.Invalidate()
	}
	// WebView2 may finish loading without forwarding the untrusted
	// page's DOM-ready event. Both paths share one observer.
	observe := func() { w.startChromeObserver(local) }
	w.Page().OnDOMReady(observe)
	w.Page().OnDidFinishLoad(observe)
	if local != nil {
		w.Page().OnDidFinishLoad(func() {
			if local.workspace == w {
				local.publishLAN()
				if local.launcher == nil && local.importPayload != "" {
					w.Update(func() { local.deliverChannelImport(w) })
				}
			}
		})
		w.OnClosed(func() {
			if local.workspace == w {
				local.takeChannelImport()
			}
		})
		if hidden {
			local.revealWhenReady(w)
		}
	}
	time.AfterFunc(time.Second, observe)
	w.Page().SetWindowOpenHandler(func(e mygo.WindowOpenRequest) *mygo.WindowOptions {
		if e.UserInitiated && accountConsentURL(e.URL) {
			w.Update(func() {
				if !w.IsDestroyed() {
					_ = mygo.Shell.OpenExternal(e.URL)
				}
			})
		}
		return nil
	})
	w.Page().OnWillNavigate(func(e *mygo.NavigateEvent) {
		if local != nil && (e.URL == local.origin+"/device-update" || e.URL == local.origin+"/device-update-beta") {
			e.PreventDefault()
			if desktopInPlaceUpdate {
				local.requestWorkspaceUpdate(w, e.URL, e.UserInitiated)
			}
			return
		}
		if local != nil && (e.URL == local.origin+"/device-codex-ca" || e.URL == local.origin+"/device-codex-ca-wsl") {
			e.PreventDefault()
			if local.workspace == w && !local.quitting && !local.offline {
				if value := local.caClipboardText(w.Page().URL(), e.URL, e.UserInitiated); value != "" {
					event := "wivre:ca-copied"
					if err := mygo.Clipboard.Write(transfer.TextData(value)); err != nil {
						event = "wivre:ca-copy-failed"
					}
					page := w.Page()
					go func() {
						defer recoverLog("confirm CA clipboard action")
						_, _ = page.Eval(fmt.Sprintf("window.dispatchEvent(new Event(%q))", event))
					}()
				}
			}
			return
		}
		if local != nil && e.URL == local.origin+"/device-lan" {
			e.PreventDefault()
			local.requestWorkspaceSharing(w, e.URL, e.UserInitiated)
			return
		}
		if insideWorkspace(base, e.URL) {
			return
		}
		e.PreventDefault()
		dest, err := url.Parse(e.URL)
		if !e.UserInitiated || err != nil || dest.Scheme != "https" || dest.Hostname() == "" || dest.User != nil {
			return
		}
		ans, err := mygo.Dialog.Message(mygo.MessageOptions{Parent: w.Window, Title: "Wivre", Message: desktopText("shell_open_external_link_in_your_browser"), Detail: dest.Host, Buttons: []string{desktopText("cancel"), desktopText("shell_open")}})
		if err == nil && ans.Button == 1 {
			_ = mygo.Shell.OpenExternal(dest.String())
		}
	})
	return w
}

// Keep the native chooser alive through login. The intermediate handoff
// document redirects immediately and must never be the scene we reveal.
func (s *shell) revealWhenReady(w *workspaceWindow) {
	var timeout *time.Timer
	reveal := func() {
		if s.launcher == nil || s.workspace != w || w.IsDestroyed() || s.quitting {
			return
		}
		timeout.Stop()
		w.Show()
		w.Focus()
		s.finishLaunch()
		s.presentRestoredUpdate()
		s.deliverChannelImport(w)
	}
	// Some WebViews defer rendering until the window is visible. Always
	// release the launcher if no page event arrives or the renderer fails.
	timeout = time.AfterFunc(4*time.Second, func() { w.Update(reveal) })
	w.Page().OnDidFinishLoad(func() {
		if s.launcher == nil || !workspaceDocument(s.origin, w.Page().URL()) {
			return
		}
		page := w.Page()
		go func() {
			defer recoverLog("wait for local workspace")
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			ready, err := page.EvalContext(ctx, fmt.Sprintf(`new Promise(resolve => {
				const root = document.getElementById('root');
				if (!root) return resolve(false);
				const observer = new MutationObserver(check);
				function check() {
					if (!root.childElementCount) return;
					observer.disconnect();
					if (!%t && root.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
						root.animate([{opacity:.72}, {opacity:1}], {duration:210, easing:'ease-out'});
					}
					resolve(true);
				}
				observer.observe(root, {childList:true});
				check();
				setTimeout(() => {observer.disconnect(); resolve(false)}, 1500);
			})`, mygo.Theme.Preferences().ReduceMotion))
			if err == nil && ready == true {
				w.Update(reveal)
			}
		}()
	})
}

func workspaceDocument(origin, raw string) bool {
	return insideWorkspace(origin+"/", raw) && !strings.HasPrefix(raw, origin+"/admin/desktop-login?")
}

func (s *shell) finishLaunch() {
	if s.launcher != nil {
		s.launcher.Destroy()
		s.launcher = nil
	}
}

func showLauncher(startImmediately bool, links *desktopImports) {
	hideNativeApplicationMenu()
	var w *mygo.Window
	var address, notice, chosen string
	var pending launcherAction
	dir, _ := ensureDataDir()
	book, loadErr := readGateways(dir)
	if len(book) > 0 {
		address = book[0].Address
		chosen = address
	}
	if loadErr != nil {
		notice = desktopText("shell_saved_gateways_unavailable_new_connections_will")
	}
	start := func(payload string) {
		if pending != idle {
			if payload != "" {
				importNotice(w, locales.ImportBusy())
			}
			return
		}
		if payload != "" && !existingImportProfile(dir) {
			importNotice(w, locales.ImportSetup())
			return
		}
		pending = launchingLocal
		notice = ""
		w.Invalidate()
		go func() {
			defer recoverLog("start local workspace")
			if err := startDesktop(w, links, payload); err != nil {
				w.Update(func() {
					pending = idle
					notice = desktopText("shell_check_the_data_directory_and_retry")
					if payload != "" {
						importNotice(w, locales.ImportSetup())
					}
				})
			}
		}()
	}
	startLocal := func() { start("") }
	connect := func() {
		if pending != idle {
			return
		}
		base, err := remoteBase(address)
		if err != nil {
			notice = desktopText("shell_enter_an_https_management_url")
			return
		}
		pending = checkingRemote
		notice = desktopText("shell_verifying_gateway")
		go func() {
			defer recoverLog("check remote workspace")
			id, err := probeRemote(context.Background(), base)
			w.Update(func() {
				pending = idle
				notice = ""
				if err != nil {
					notice = desktopText("shell_check_the_address_connection_and_certificate")
					return
				}
				title := desktopText("shell_connect_to_this_wivre_gateway")
				if oldID := book.identity(base); oldID != "" && oldID != id {
					title = desktopText("shell_gateway_identity_changed_verify_before_continuing")
				}
				answer, e := mygo.Dialog.Message(mygo.MessageOptions{Parent: w, Title: "Wivre", Message: title, Detail: base + "\n" + id, Buttons: []string{desktopText("cancel"), desktopText("shell_connect")}})
				if e != nil || answer.Button != 1 {
					return
				}
				next := book.update(base, id)
				if loadErr == nil && next.save(dir) == nil {
					book = next
					chosen = base
					address = base
				} else {
					notice = desktopText("shell_connected_but_the_address_could_not")
				}
				remote := managementWindow(base, base, fmt.Sprintf("%x", sha256.Sum256([]byte(base+id))), nil)
				links.remote = remote
				w.Hide()
				remote.OnClosed(func() { links.remote = nil; w.Show(); w.Focus() })
			})
		}()
	}
	forget := func() {
		next := book.update(chosen, "")
		if err := next.save(dir); err != nil {
			notice = desktopText("shell_could_not_forget_this_address")
			return
		}
		book = next
		chosen = ""
		if len(book) > 0 {
			chosen = book[0].Address
		}
		address, notice = chosen, ""
	}
	w = mygo.NewWindow(mygo.WindowOptions{
		Title: "Wivre", Width: 748, Height: 534, MinWidth: 592, MinHeight: 512,
		TitleBarStyle: mygo.TitleBarHidden, TitleBarHeight: 54,
		Vibrancy:        mygo.VibrancyGlass,
		BackgroundColor: "light-dark(rgba(247, 245, 243, 0.88), rgba(14, 13, 16, 0.88))",
		Content: ui.View(func(c *ui.Context) {
			drawLauncher(c, &launcherView{
				book: book, chosen: &chosen, address: &address, notice: &notice, pending: pending,
				start: startLocal, connect: connect, forget: forget,
			})
		}),
	})
	w.OnClose(func(e *mygo.CloseEvent) {
		if pending != idle {
			e.PreventDefault()
		}
	})
	links.launcher, links.start = w, start
	if links.err != nil {
		err := links.err
		links.err = nil
		importNotice(w, importLinkError(err))
	} else if links.first != "" {
		payload := links.first
		links.first = ""
		start(payload)
	} else if startImmediately {
		startLocal()
	}
}
