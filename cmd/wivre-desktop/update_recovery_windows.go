//go:build windows && amd64

package main

import (
	"os"
	"strconv"
	"strings"
	"time"

	"golang.org/x/sys/windows"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/release"
)

// Signal before the gateway can open a database. Once the helper sees this
// event it must not start an older binary against the same data.
func markDesktopDataUse() error {
	if len(os.Args) != 4 || os.Args[1] != "--local" || os.Args[2] != updateResumed {
		return nil
	}
	events := strings.Split(os.Args[3], ",")
	if len(events) != 3 {
		return errUpdatePending
	}
	parent, helper, err := updateParent()
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	target, err := desktopUpdateTarget()
	if err != nil || !updateSiblings(target, helper) {
		return errUpdatePending
	}
	return signalDesktopReady(events[1])
}

func (s *shell) acknowledgeDesktopStart(mode, event string) error {
	if mode != updateResumed {
		return signalDesktopReady(event)
	}
	events := strings.Split(event, ",")
	if len(events) != 3 {
		return errUpdatePending
	}
	signal, unused := events[0], events[2]
	if s.offline {
		signal, unused = unused, signal
		s.updateCheck = desktopUpdate{recovery: true, includeBeta: release.IsBeta(build.Version)}
	}
	if n, err := strconv.ParseUint(unused, 10, 64); err == nil && n != 0 {
		_ = windows.CloseHandle(windows.Handle(n))
	}
	return signalDesktopReady(signal)
}

// A canceled helper must see EOF and exit before Windows releases its file.
// Only discard the verified download that belongs to this attempt.
func discardPreparingUpdate(ready *release.WindowsDesktopUpdate) {
	target, err := desktopUpdateTarget()
	if err != nil || !updateSiblings(target, ready.Path) {
		return
	}
	removeStagedImage(updateImage{ready.Path, ready.SHA256})
}

func removeStagedImage(img updateImage) {
	f, err := img.verified()
	if err != nil {
		return
	}
	info, err := f.Stat()
	_ = f.Close()
	if err != nil {
		return
	}
	until := time.Now().Add(3 * time.Second)
	for {
		current, err := os.Lstat(img.path)
		if err != nil || !os.SameFile(info, current) || os.Remove(img.path) == nil || !time.Now().Before(until) {
			return
		}
		time.Sleep(50 * time.Millisecond)
	}
}
