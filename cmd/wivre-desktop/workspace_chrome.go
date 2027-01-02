package main

import (
	"fmt"
	"net/url"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"
)

// A link can only reveal the native panel. No URL, gesture or script can
// flip the switch, select an adapter or request a firewall change.
func (s *shell) allowSharingPanel(current, target string, gesture bool) bool {
	return gesture && s.canShare() && target == s.origin+"/device-lan" && localControlDocument(s.origin, current)
}

// Keep the legacy boolean for older workspaces. The address, failure
// details and any action that changes the listener stay native.
// Revisions keep a delayed evaluation from undoing a newer notification.
func (s *shell) publishLAN() {
	w := s.workspace
	if !s.canShare() || w == nil || w.IsDestroyed() || !workspaceDocument(s.origin, w.Page().URL()) {
		return
	}
	w.lanUpdate++
	page := w.Page()
	state := s.sharingState(s.lanBaseURL())
	script := fmt.Sprintf(`(() => {
		if (window.top !== window || !location.href.startsWith(%q) || (window.__WIVRE_LAN_REV__ || 0) >= %d) return;
		window.__WIVRE_LAN_REV__ = %d;
		window.__WIVRE_LAN__ = %t;
		window.__WIVRE_LAN_STATE__ = %q;
		window.dispatchEvent(new Event('wivre:lan'));
	})()`, s.origin+"/", w.lanUpdate, w.lanUpdate, state == lanOn, state)
	go func() {
		defer recoverLog("publish workspace LAN state")
		_, _ = page.Eval(script)
	}()
}

func nativeSystemLanguage() string {
	return normalizeDesktopLanguage(i18n.Match(mygo.App.PreferredLanguages(), mygo.App.Languages()))
}

func workspaceChoice(language string) string {
	if parseLanguage(language) == "" {
		return "system"
	}
	return normalizeDesktopLanguage(language)
}

func panelChoice(choice string) (string, bool) {
	switch choice {
	case "en", "zh", "ko", "ja", "es", "ru", "fr":
		return parseLanguage(choice), true
	case "system":
		return "", true
	default:
		return "", false
	}
}

func (w *workspaceWindow) startChromeObserver(local *shell) {
	w.mu.Lock()
	if w.observing || w.IsDestroyed() {
		w.mu.Unlock()
		return
	}
	w.observing = true
	w.mu.Unlock()
	go w.observeChrome(w.Page(), local)
}

// The WebView remains untrusted. Wait for a DOM notification rather than
// polling or exposing a native method or an HTTP endpoint. Eval ends on
// navigation or close. A remote gateway can only signal a layout change.
func (w *workspaceWindow) observeChrome(page *mygo.Page, local *shell) {
	defer recoverLog("observe workspace chrome")
	defer func() {
		w.mu.Lock()
		w.observing = false
		w.mu.Unlock()
	}()
	var revision uint64
	var previous string
	for {
		script := fmt.Sprintf(`new Promise(resolve => {
			const read = () => resolve({revision: window.__WIVRE_REVISION__ || 0,
				choice: window.__WIVRE_CHOICE__ || ''});
			if ((window.__WIVRE_REVISION__ || 0) !== %d) read();
			else window.addEventListener('wivre:chrome', read, {once:true});
		})`, revision)
		view, err := mygo.EvalAs[struct {
			Revision uint64 `json:"revision"`
			Choice   string `json:"choice"`
		}](page, script)
		if err != nil || view.Revision <= revision {
			return
		}
		revision = view.Revision
		w.updateInsets()
		if local != nil && previous != view.Choice {
			previous = view.Choice
			if code, ok := panelChoice(view.Choice); ok {
				w.Update(func() {
					if !local.quitting && local.workspace == w && !w.IsDestroyed() {
						local.setLanguage(code)
					}
				})
			}
		}
		// Coalesce notifications during live resize. The revision check also
		// picks up any change that arrived before the next listener.
		time.Sleep(45 * time.Millisecond)
	}
}

func (s *shell) publishLanguage() {
	if s.workspace == nil || s.workspace.IsDestroyed() || s.quitting {
		return
	}
	page := s.workspace.Page()
	script := fmt.Sprintf(`window.dispatchEvent(new CustomEvent('wivre:language',
		{detail:{choice:%q,system:%q}}))`, workspaceChoice(s.prefs.Language), nativeSystemLanguage())
	go func() {
		defer recoverLog("publish workspace language")
		_, _ = page.Eval(script)
	}()
}

// Only the local control plane can ask the host to open its own updater.
// Download selection, verification and final consent all stay in native code.
func allowUpdatePanel(origin, current, target string, gesture bool) bool {
	return gesture && (target == origin+"/device-update" || target == origin+"/device-update-beta") && localControlDocument(origin, current)
}

func localControlDocument(origin, current string) bool {
	if !workspaceDocument(origin, current) {
		return false
	}
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "http" || u.User != nil || !loopbackHost(u.Hostname()) || !cleanPath(u) ||
		u.RawQuery != "" || u.ForceQuery || u.Fragment != "" {
		return false
	}
	page, err := url.Parse(current)
	if err != nil {
		return false
	}
	route, ok := strings.CutPrefix(page.Path, u.Path+"/")
	return ok && route != "admin" && !strings.HasPrefix(route, "admin/") && route != "plugins-ui" && !strings.HasPrefix(route, "plugins-ui/")
}
