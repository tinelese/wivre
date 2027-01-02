package main

import (
	"crypto/sha256"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/egoist/mygo"
)

// Scope MyGo's instance lock to the installation and workspace. Windows
// portable copies can be run independently and may override their data root.
func desktopInstanceName(exe, dir string) string {
	identity := filepath.Clean(exe) + "\x00" + filepath.Clean(dir)
	if runtime.GOOS == "windows" {
		identity = strings.ToLower(identity)
	}
	return fmt.Sprintf("Wivre-%x", sha256.Sum256([]byte(identity)))
}

// MyGo 0.11.1 selects the first runtime directory with a socket path under
// 100 bytes. Pin it to a private directory for the duration of lock acquisition
// and restore the GTK environment before the application starts.
func takeDesktopInstanceLock(dir, name, payload string) (bool, error) {
	oldRuntime, existed := os.LookupEnv("XDG_RUNTIME_DIR")
	if err := os.Setenv("XDG_RUNTIME_DIR", dir); err != nil {
		return true, err
	}
	defer func() {
		if existed {
			_ = os.Setenv("XDG_RUNTIME_DIR", oldRuntime)
		} else {
			_ = os.Unsetenv("XDG_RUNTIME_DIR")
		}
	}()
	previous := mygo.App.Name()
	mygo.App.SetName(name)
	defer mygo.App.SetName(previous)

	// Never forward the original command line, update handles or flags.
	// Use an internal message for the single validated encrypted envelope.
	args := os.Args
	os.Args = []string{args[0]}
	if payload != "" {
		os.Args = append(os.Args, "--channel-envelope", payload)
	}
	defer func() { os.Args = args }()
	return mygo.App.RequestSingleInstanceLock(), nil
}

func prepareDesktopImports() (*desktopImports, bool) {
	links := &desktopImports{}
	links.first, links.err = desktopImportArgument(os.Args[1:])
	if links.first != "" || links.err != nil {
		// MyGo's Relaunch must never replay a URL or keep a failed URL.
		os.Args = []string{os.Args[0]}
	}
	if links.err != nil {
		return links, true
	}
	if runtime.GOOS == "darwin" {
		// Launch Services delivers Apple events to the owning app directly.
		mygo.App.OnOpenURL(links.receive)
		return links, true
	}
	exe, err := os.Executable()
	profile, profileErr := desktopInstanceProfile(exe)
	if err == nil && profileErr == nil && links.first != "" && !existingImportProfile(profile) {
		// Check before the app can lock, create or migrate a profile.
		links.first, links.err = "", errImportSetup
		return links, true
	}
	runtimeDir, runtimeErr := privateInstanceDir()
	if err != nil || profileErr != nil || runtimeErr != nil {
		// Ordinary startup and update recovery must remain possible when
		// the machine does not support a private channel.
		if links.first != "" {
			links.first, links.err = "", errImportUnavailable
		}
		return links, true
	}
	mygo.App.OnSecondInstance(func(args []string, _ string) {
		switch {
		case len(args) == 2 && args[0] == "--channel-envelope":
			links.receive(importURLPrefix + args[1])
		case len(args) == 0:
			links.focus()
		}
	})
	first, err := takeDesktopInstanceLock(runtimeDir, desktopInstanceName(exe, profile), links.first)
	if err != nil && links.first != "" {
		links.first, links.err = "", errImportUnavailable
	}
	return links, first
}
