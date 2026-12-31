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
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
	"github.com/egoist/mygo/ui"
	"github.com/google/uuid"
	"github.com/tinelese/wivre/internal/server/api"
)

var desktopMark, _ = ui.DecodeImage(trayColor)

func localized(zh, en string) string {
	// Read the same catalog locale as locales.*. mygo.App.Locale dispatches
	// onto the native event loop and blocks before the first window opens.
	if normalizeDesktopLanguage(i18n.Locale()) == "zh" {
		return zh
	}
	return en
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
	web     *mygo.WebView
	mu      sync.Mutex
	bar     ui.TitleBar
	drag    *dragBounds
	timer   *time.Timer
	retries int
	observing bool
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
	if local != nil {
		page.PreloadScript += "window.__WIVRE_LOCALE__ = " + strconv.Quote(nativeSystemLanguage()) +
			";window.__WIVRE_PREFERRED__ = " + strconv.Quote(workspaceChoice(local.prefs.Language)) + ";"
	}
	w := &workspaceWindow{}
	w.Window = mygo.NewWindow(mygo.WindowOptions{Title: "Wivre", Width: 1320, Height: 850,
		MinWidth: 600, MinHeight: 480, TitleBarStyle: mygo.TitleBarHidden, TitleBarHeight: 56, Content: ui.View(w.draw)})
	view, err := w.Window.NewWebView(mygo.WebViewOptions{URL: entry, Page: page})
	if err != nil {
		// A runtime without embedded WebViews still has a normal, movable
		// system window. Never fall back to a privileged browsing context.
		first := w.Window
		w.Window = mygo.NewWindow(mygo.WindowOptions{Title: "Wivre", Width: 1320, Height: 850, MinWidth: 600, MinHeight: 480, URL: entry, Page: page})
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
		if insideWorkspace(base, e.URL) {
			return
		}
		e.PreventDefault()
		dest, err := url.Parse(e.URL)
		if !e.UserInitiated || err != nil || dest.Scheme != "https" || dest.Hostname() == "" || dest.User != nil {
			return
		}
		ans, err := mygo.Dialog.Message(mygo.MessageOptions{Parent: w.Window, Title: "Wivre", Message: localized("在浏览器打开外部链接？", "Open external link in your browser?"), Detail: dest.Host, Buttons: []string{localized("取消", "Cancel"), localized("打开", "Open")}})
		if err == nil && ans.Button == 1 {
			_ = mygo.Shell.OpenExternal(dest.String())
		}
	})
	return w
}
func showLauncher() {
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
		notice = localized("已保存的地址无法读取，新连接仅本次有效。", "Saved gateways unavailable. New connections will not be saved.")
	}
	startLocal := func() {
		if pending != idle {
			return
		}
		pending = launchingLocal
		notice = localized("正在启动本机网关…", "Starting your gateway…")
		go func() {
			defer recoverLog("start local workspace")
			err := startDesktop()
			w.Update(func() {
				pending = idle
				if err != nil {
					notice = localized("无法启动，请检查数据目录。", "Check the data directory and retry.")
					return
				}
				w.Destroy()
			})
		}()
	}
	connect := func() {
		if pending != idle {
			return
		}
		base, err := remoteBase(address)
		if err != nil {
			notice = localized("请输入有效的 HTTPS 管理地址。", "Enter an HTTPS management URL.")
			return
		}
		pending = checkingRemote
		notice = localized("正在验证网关…", "Verifying gateway…")
		go func() {
			defer recoverLog("check remote workspace")
			id, err := probeRemote(context.Background(), base)
			w.Update(func() {
				pending = idle
				notice = ""
				if err != nil {
					notice = localized("无法验证，请检查地址、网络和 HTTPS 证书。", "Check the address, connection and certificate.")
					return
				}
				title := localized("连接到此 Wivre 网关？", "Connect to this Wivre gateway?")
				if oldID := book.identity(base); oldID != "" && oldID != id {
					title = localized("实例标识已变更，请核对新网关。", "Gateway identity changed. Verify before continuing.")
				}
				answer, e := mygo.Dialog.Message(mygo.MessageOptions{Parent: w, Title: "Wivre", Message: title, Detail: base + "\n" + id, Buttons: []string{localized("取消", "Cancel"), localized("连接", "Connect")}})
				if e != nil || answer.Button != 1 {
					return
				}
				next := book.update(base, id)
				if loadErr == nil && next.save(dir) == nil {
					book = next
					chosen = base
					address = base
				} else {
					notice = localized("连接已建立，但无法保存地址。", "Connected, but the address could not be saved.")
				}
				remote := managementWindow(base, base, fmt.Sprintf("%x", sha256.Sum256([]byte(base+id))), nil)
				w.Hide()
				remote.OnClosed(func() { w.Show(); w.Focus() })
			})
		}()
	}
	forget := func() {
		next := book.update(chosen, "")
		if err := next.save(dir); err != nil {
			notice = localized("未能移除地址。", "Could not forget this address.")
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
}
