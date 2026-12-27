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
	"github.com/egoist/mygo/ui"
	"github.com/google/uuid"
	"github.com/tinelese/wivre/internal/server/api"
)

var desktopMark, _ = ui.DecodeImage(trayColor)

func localized(zh, en string) string {
	if strings.HasPrefix(mygo.App.Locale(), "zh") {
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
type dragBounds struct{ left, width, height float64 }

type workspaceWindow struct {
	*mygo.Window
	web     *mygo.WebView
	mu      sync.Mutex
	bar     ui.TitleBar
	drag    *dragBounds
	timer   *time.Timer
	retries int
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
	w.timer = time.AfterFunc(250*time.Millisecond, w.measureDragBounds)
	w.mu.Unlock()
}

func (w *workspaceWindow) measureDragBounds() {
	w.mu.Lock()
	page := w.web.Page()
	left, right := w.bar.Left, w.bar.Right
	w.timer = nil
	w.mu.Unlock()

	js := fmt.Sprintf("(()=>{document.documentElement.style.setProperty('--wivre-left','%.2fpx');document.documentElement.style.setProperty('--wivre-right','%.2fpx');const e=document.querySelector('.wivre-native-drag-zone');if(!e)return {left:0,width:0,height:0};const r=e.getBoundingClientRect();return {left:r.left,width:r.width,height:Math.min(r.height,56)}})()", left, right)
	value, err := mygo.EvalAs[struct{ Left, Width, Height float64 }](page, js)
	if err != nil {
		return
	}
	if value.Width < 16 || value.Height < 12 {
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
		w.drag = &dragBounds{left: value.Left, width: value.Width, height: value.Height}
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
		clear := ui.RGBA(0, 0, 0, 1)
		ui.Row(c).Absolute().Top(0).Left(bar.Left).Right(bar.Right).Height(7).Background(clear).DragWindow()
		if width >= 768 && drag != nil && drag.width >= 16 {
			ui.Row(c).Absolute().Top(0).Left(bar.Left+float32(drag.left)).
				Size(float32(drag.width), float32(drag.height)).Background(clear).DragWindow()
		}
	})
}

func managementWindow(base, entry, profile string) *workspaceWindow {
	useAccessoryPolicy()
	page := mygo.PageOptions{Session: mygo.NewSession("wivre-" + profile), Untrusted: true, DevTools: mygo.DevToolsDisabled}
	if profile == "local" {
		page.PreloadScript = "window.__WIVRE_LOCALE__ = " + strconv.Quote(normalizeDesktopLanguage(mygo.App.Locale())) + ";"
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
	var busy bool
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
		if busy {
			return
		}
		busy = true
		notice = localized("正在启动本机网关…", "Starting your gateway…")
		go func() {
			defer recoverLog("start local workspace")
			err := startDesktop()
			w.Update(func() {
				busy = false
				if err != nil {
					notice = localized("无法启动，请检查数据目录。", "Check the data directory and retry.")
					return
				}
				w.Destroy()
			})
		}()
	}
	connect := func() {
		if busy {
			return
		}
		base, err := remoteBase(address)
		if err != nil {
			notice = localized("请输入有效的 HTTPS 管理地址。", "Enter an HTTPS management URL.")
			return
		}
		busy = true
		notice = localized("正在验证网关…", "Verifying gateway…")
		go func() {
			defer recoverLog("check remote workspace")
			id, err := probeRemote(context.Background(), base)
			w.Update(func() {
				busy = false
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
				remote := managementWindow(base, base, fmt.Sprintf("%x", sha256.Sum256([]byte(base+id))))
				w.Hide()
				remote.OnClosed(func() { w.Show(); w.Focus() })
			})
		}()
	}
	w = mygo.NewWindow(mygo.WindowOptions{Title: "Wivre", Width: 540, Height: 500, MinWidth: 500, MinHeight: 480, Content: ui.View(func(c *ui.Context) {
		p := panelPaletteFor(c.Theme().Dark)
		usePanelTheme(c, p)
		ui.Column(c).Fill().Padding(30).Gap(16).Background(p.bg).Children(func() {
			ui.Row(c).Gap(12).AlignItems(ui.Center).Children(func() {
				ui.Image(c, desktopMark).Size(42, 42)
				ui.Text(c, "Wivre").FontSize(27).FontWeight(700).TextColor(p.text)
			})
			ui.Text(c, localized("在此设备运行 AI 网关", "Run an AI gateway on this device")).FontSize(15).TextColor(p.soft)
			if textButton(c, p, localized("启动本机网关", "Start local gateway"), p.primary, p.onPrimary).Height(44).Clicked() {
				startLocal()
			}
			ui.Text(c, localized("连接已有网关", "Connect to an existing gateway")).FontSize(15).TextColor(p.soft)
			if len(book) > 0 {
				names := make([]string, len(book))
				for i, entry := range book {
					names[i] = entry.Address
				}
				ui.Row(c).Gap(8).AlignItems(ui.Center).Children(func() {
					if ui.Select(c.Key("gateways"), &chosen, names).Width(330).Label(localized("最近使用", "Recent gateways")).Changed() && !busy {
						address = chosen
						notice = ""
					}
					if textButton(c, p, localized("移除地址", "Forget"), p.raised, p.text).Height(34).Clicked() && !busy {
						next := book.update(chosen, "")
						if err := next.save(dir); err == nil {
							book = next
							if len(book) > 0 {
								chosen = book[0].Address
							} else {
								chosen = ""
							}
							address = chosen
							notice = ""
						} else {
							notice = localized("未能移除地址。", "Could not remove the address.")
						}
					}
				})
			}
			field := ui.TextInput(c, &address).Placeholder("https://gateway.example.com/team/").Label("Gateway URL").FontSize(14)
			if textButton(c, p, localized("验证并连接", "Verify and connect"), p.raised, p.text).Height(42).Clicked() || field.Submitted() {
				connect()
			}
			if notice != "" {
				ui.Text(c, notice).FontSize(13).TextColor(p.soft)
			}
		})
	})})
	w.OnClose(func(e *mygo.CloseEvent) {
		if busy {
			e.PreventDefault()
		}
	})
}
