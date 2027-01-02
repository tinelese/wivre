//go:build !windows

package main

import (
	"os"
	"path/filepath"
	"runtime"
	"strconv"
	"syscall"

	"github.com/egoist/mygo"
)

func reportImportError(err error) {
	mygo.App.WhenReady(func() {
		importNotice(nil, importLinkError(err))
		mygo.App.Quit()
	})
	if err := mygo.App.Run(); err != nil {
		fatal(err)
	}
}

func desktopInstanceProfile(exe string) (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", err
	}
	return desktopDataDir(runtime.GOOS, home, exe)
}

func privateInstanceDir() (string, error) {
	uid := os.Getuid()
	name := ".wivre-" + strconv.Itoa(uid)
	for _, base := range []string{os.Getenv("XDG_RUNTIME_DIR"), os.TempDir(), "/tmp"} {
		dir := filepath.Join(base, name)
		if !filepath.IsAbs(dir) || len(dir) > 64 {
			continue
		}
		parent, err := os.Lstat(base)
		if err != nil || !parent.IsDir() {
			continue
		}
		owner := int(parent.Sys().(*syscall.Stat_t).Uid)
		if (owner != 0 && owner != uid) || (parent.Mode()&0o022 != 0 && parent.Mode()&os.ModeSticky == 0) {
			continue
		}
		if err := os.Mkdir(dir, 0o700); err != nil && !os.IsExist(err) {
			continue
		}
		info, err := os.Lstat(dir)
		if err == nil && info.IsDir() && info.Mode().Perm() == 0o700 && int(info.Sys().(*syscall.Stat_t).Uid) == uid {
			return dir, nil
		}
	}
	return "", errImportUnavailable
}
