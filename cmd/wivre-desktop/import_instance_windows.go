package main

import (
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"

	"github.com/tinelese/wivre/cmd/wivre-desktop/locales"
)

// An invalid invocation must not open a WebView, lock the profile or create
// MyGo crash logs in a different data directory.
func reportImportError(err error) {
	lang := "en"
	if preferred, e := windows.GetUserPreferredUILanguages(windows.MUI_LANGUAGE_NAME); e == nil && len(preferred) > 0 {
		lang = preferred[0]
	}
	msgs := locales.In(lang)
	message, _ := windows.UTF16PtrFromString(localizedImportError(msgs, err))
	title, _ := windows.UTF16PtrFromString("Wivre · " + msgs.ImportTitle())
	_, _ = windows.MessageBox(0, message, title, windows.MB_OK|windows.MB_ICONWARNING)
}

func desktopInstanceProfile(exe string) (string, error) {
	p, err := windowsProfile(exe, os.Getenv(desktopDataDirEnv), os.Getenv("APPDATA"), os.Getenv("LOCALAPPDATA"), os.Getenv("WEBVIEW2_USER_DATA_FOLDER"))
	if err != nil || !localProfilePath(p.dir) {
		return "", errUnsafeProfile
	}
	fs := profileFiles{reparse: windowsReparse}
	return p.dir, fs.checkPath(p.dir)
}

func privateInstanceDir() (string, error) {
	fs := profileFiles{reparse: windowsReparse}
	for _, base := range []string{os.TempDir(), filepath.Join(os.Getenv("LOCALAPPDATA"), "Temp")} {
		dir := filepath.Join(base, "WivreIPC")
		if !localProfilePath(dir) || fs.checkPath(dir) != nil {
			continue
		}
		if err := createPrivateProfile(dir); err != nil && !os.IsExist(err) {
			continue
		}
		info, err := os.Lstat(dir)
		if err != nil || !info.IsDir() || fs.unsafe(info) || checkPrivateProfile(dir) != nil {
			continue
		}
		// The AF_UNIX limit counts bytes, so a user name in a non-Latin
		// script may need the short spelling of the same verified directory.
		if len(dir) > 64 {
			long, err := windows.UTF16PtrFromString(dir)
			if err != nil {
				continue
			}
			var short [windows.MAX_PATH]uint16
			n, err := windows.GetShortPathName(long, &short[0], uint32(len(short)))
			if err != nil || n == 0 || n >= uint32(len(short)) {
				continue
			}
			dir = windows.UTF16ToString(short[:n])
		}
		if len(dir) <= 64 {
			return dir, nil
		}
	}
	return "", errImportUnavailable
}
