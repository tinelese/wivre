package main

import (
	"encoding/base64"
	json "encoding/json/v2"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/i18n"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

const (
	maxDesktopImportURL = 24 << 10
	importURLPrefix     = "wivre://import#"
	importPagePrefix    = "/channels#wivre-import="
)

var (
	errImportLink        = errors.New("invalid encrypted channel link")
	errImportTooLarge    = errors.New("channel link exceeds size limit")
	errImportSetup       = errors.New("an initialized local desktop workspace is required")
	errImportUnavailable = errors.New("cannot open a private desktop channel")
)

// Only a canonical, unpadded encoding of the encrypted document is allowed.
// Strict decoding still skips line breaks, so exclude them explicitly.
func importBase64(value string) ([]byte, bool) {
	if value == "" || strings.ContainsAny(value, "\r\n") {
		return nil, false
	}
	b, err := base64.RawURLEncoding.Strict().DecodeString(value)
	return b, err == nil
}

func parseDesktopImport(raw string) (string, error) {
	if len(raw) > maxDesktopImportURL {
		return "", errImportTooLarge
	}
	head, fragment, ok := strings.Cut(raw, "#")
	if !ok || (head != "wivre://import" && head != "wivre://import/") {
		return "", errImportLink
	}
	data, ok := importBase64(fragment)
	if !ok {
		return "", errImportLink
	}
	// json/v2 rejects duplicate keys, invalid UTF-8, BOMs and trailing data.
	// A map preserves the difference between an omitted and a null wrappedKey.
	var doc map[string]string
	if json.Unmarshal(data, &doc) != nil || doc["format"] != "wivre.channels" ||
		len(doc["nonce"]) != 16 || len(doc["sealed"]) < 22 {
		return "", errImportLink
	}
	if _, ok := importBase64(doc["nonce"]); !ok {
		return "", errImportLink
	}
	if _, ok := importBase64(doc["sealed"]); !ok {
		return "", errImportLink
	}
	if wrapped, exists := doc["wrappedKey"]; exists {
		if _, valid := importBase64(wrapped); !valid || len(wrapped) != 512 || len(doc) != 4 {
			return "", errImportLink
		}
	} else if len(doc) != 3 {
		return "", errImportLink
	}
	return fragment, nil
}

// A link is one positional argument, never an additional argument to a
// startup, update or helper command. Leave ordinary launches untouched.
func desktopImportArgument(args []string) (string, error) {
	for _, arg := range args {
		scheme, _, found := strings.Cut(arg, ":")
		if (found && strings.EqualFold(strings.TrimSpace(scheme), "wivre")) || strings.Contains(arg, "://") || arg == "--channel-envelope" {
			if len(args) != 1 {
				return "", errImportLink
			}
			return parseDesktopImport(arg)
		}
	}
	return "", nil
}

func existingImportProfile(dir string) bool {
	if !filepath.IsAbs(dir) {
		return false
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() {
		return false
	}
	return existingImportFile(filepath.Join(dir, "config.yml")) && existingImportFile(ownerSecretPath(dir))
}

func existingImportFile(path string) bool {
	info, err := os.Lstat(path)
	return err == nil && info.Mode().IsRegular() && info.Size() > 0
}

func importNotice(parent *mygo.Window, message string) {
	if parent != nil && parent.IsDestroyed() {
		parent = nil
	}
	_, _ = mygo.Dialog.Message(mygo.MessageOptions{
		Parent: parent, Title: "Wivre", Message: locales.ImportTitle(), Detail: message,
		Buttons: []string{locales.UpdateClose()},
	})
}

func importLinkError(err error) string {
	return localizedImportError(locales.In(i18n.Locale()), err)
}

func localizedImportError(msgs locales.Messages, err error) string {
	switch {
	case errors.Is(err, errImportTooLarge):
		return msgs.ImportLarge()
	case errors.Is(err, errImportSetup):
		return msgs.ImportSetup()
	case errors.Is(err, errImportUnavailable):
		return msgs.ImportUnavailable()
	default:
		return msgs.ImportInvalid()
	}
}

// This object belongs to the native UI loop. Remote windows are only used
// for focus. At most one encrypted envelope is retained during startup.
type desktopImports struct {
	first    string
	err      error
	launcher *mygo.Window
	remote   *workspaceWindow
	start    func(string)
	local    *shell
}

func (links *desktopImports) receive(raw string) {
	payload, err := parseDesktopImport(raw)
	if links.local == nil && links.start == nil {
		if links.first == "" && links.err == nil {
			links.first, links.err = payload, err
		}
		return
	}
	if err != nil {
		importNotice(nil, importLinkError(err))
		return
	}
	links.open(payload)
}

func (links *desktopImports) open(payload string) {
	if links.local != nil {
		links.local.requestChannelImport(payload)
	} else if links.remote == nil && links.launcher != nil && !links.launcher.IsDestroyed() && links.start != nil {
		links.launcher.Show()
		links.launcher.Focus()
		links.start(payload)
	} else {
		importNotice(nil, locales.ImportLocal())
	}
}

func (links *desktopImports) focus() {
	if s := links.local; s != nil {
		if s.focusWorkspaceModal() {
			return
		}
		if w := s.workspace; w != nil && !w.IsDestroyed() {
			w.Show()
			w.Focus()
		} else if !s.offline {
			s.openAdmin()
		} else if s.win != nil {
			s.show()
		}
	} else if w := links.remote; w != nil && !w.IsDestroyed() {
		w.Show()
		w.Focus()
	} else if w := links.launcher; w != nil && !w.IsDestroyed() {
		w.Show()
		w.Focus()
	}
}

// A stalled WebView or an interrupted sign-in must not replay an older
// envelope on a later visit to the workspace.
func (s *shell) expireChannelImport() {
	if s.importPayload == "" || s.importTimer != nil {
		return
	}
	var timer *time.Timer
	timer = time.AfterFunc(30*time.Second, func() {
		defer recoverLog("expire channel import")
		mygo.RunOnMain(func() {
			if !s.quitting && s.importTimer == timer {
				s.cancelChannelImport()
			}
		})
	})
	s.importTimer = timer
}

func (s *shell) takeChannelImport() string {
	if s.importTimer != nil {
		s.importTimer.Stop()
		s.importTimer = nil
	}
	payload := s.importPayload
	s.importPayload = ""
	return payload
}

func (s *shell) cancelChannelImport() {
	if s.takeChannelImport() != "" {
		importNotice(nil, locales.ImportLocal())
	}
}

func (s *shell) importDestination(current string) string {
	if s.offline || s.interactive || s.quitting || !localControlDocument(s.origin, current) ||
		strings.HasPrefix(current, s.origin+"/sign-in") {
		return ""
	}
	return s.origin + importPagePrefix
}

// The protocol only opens an import preview. Permissions, decryption and
// confirmation belong to the existing authenticated channels UI.
func (s *shell) requestChannelImport(payload string) {
	if s.offline || s.quitting || s.interactive {
		importNotice(nil, locales.ImportLocal())
		return
	}
	if s.importPayload != "" || s.updateCheck.installing || s.focusWorkspaceModal() {
		importNotice(nil, locales.ImportBusy())
		return
	}
	s.importPayload = payload
	defer s.expireChannelImport()
	if s.workspace == nil || s.workspace.IsDestroyed() {
		// Sign in via the regular desktop flow without putting the fragment
		// in its one-time grant. The completed local document consumes it.
		if s.launcher == nil {
			s.openAdmin()
		}
		return
	}
	if s.launcher == nil {
		s.deliverChannelImport(s.workspace)
	}
}

func (s *shell) deliverChannelImport(w *workspaceWindow) {
	if s.importPayload == "" || s.quitting || w == nil || w != s.workspace || w.IsDestroyed() {
		return
	}
	current := w.Page().URL()
	if current == "" || current == "about:blank" || strings.HasPrefix(current, s.origin+"/admin/desktop-login?") {
		return
	}
	payload := s.takeChannelImport()
	destination := s.importDestination(current)
	if destination == "" {
		importNotice(w.Window, locales.ImportLocal())
		return
	}
	if s.focusWorkspaceModal() || s.updateCheck.installing {
		importNotice(w.Window, locales.ImportBusy())
		return
	}
	w.Show()
	w.Focus()
	if err := w.Page().LoadURL(destination + payload); err != nil {
		importNotice(w.Window, locales.ImportLocal())
	}
}
