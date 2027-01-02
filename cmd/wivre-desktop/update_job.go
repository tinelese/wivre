package main

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"time"

	"github.com/egoist/mygo"

	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/release"
)

type desktopFeedCheck func(context.Context, string, bool) (*release.Result, error)

var errDesktopImageChanged = errors.New("desktop executable changed after verification")

// The tray and workspace render a single native job. The web page only
// selects a release channel. It cannot provide a version, file or installer.
type desktopUpdate struct {
	checking, failed, openFailed            bool
	downloading, downloadFailed, installing bool
	installFailed, recovery, restored       bool
	includeBeta, trackSelected              bool
	result                                  *release.Result
	ready                                   *release.WindowsDesktopUpdate
	cancel                                  context.CancelFunc
	received, total                         int64
	problem                                 string
	httpStatus                              int
}

func (u desktopUpdate) busy() bool { return u.checking || u.downloading || u.installing }

func (u desktopUpdate) hasError() bool {
	return u.failed || u.downloadFailed || u.installFailed || u.openFailed || u.recovery || u.restored
}

func (u desktopUpdate) betaTrack() bool {
	if u.trackSelected || u.busy() || u.hasError() || u.ready != nil || u.result != nil {
		return u.includeBeta
	}
	return release.IsBeta(appVersion())
}

// Expose only bounded, structured diagnostics. A signed CDN URL, a local
// path or an arbitrary response body never belongs in a dialog.
func (u *desktopUpdate) recordFailure(err error, fallback string) {
	u.problem = release.DesktopErrorKind(err)
	if errors.Is(err, errDesktopImageChanged) {
		u.problem = "integrity"
	} else if u.problem == "" {
		switch {
		case errors.Is(err, context.DeadlineExceeded), os.IsTimeout(err):
			u.problem = "timeout"
		case errors.Is(err, os.ErrPermission):
			u.problem = "storage"
		default:
			u.problem = fallback
		}
	}
	status, received, total := release.DesktopErrorDetails(err)
	if status >= 100 && status < 600 {
		u.httpStatus = status
	}
	if total > 0 && received >= 0 {
		u.received, u.total = received, total
	}
}

func (s *shell) invalidateUpdate() {
	if s.quitting {
		return
	}
	if s.win != nil && !s.win.IsDestroyed() {
		s.win.Invalidate()
	}
	if d := s.updateDialog; d != nil && !d.IsDestroyed() {
		d.Invalidate()
	}
}

func (s *shell) updateChanged() {
	s.invalidateUpdate()
	if desktopInPlaceUpdate && !s.quitting {
		s.refreshTrayMenu()
	}
}

// Only an explicit tray menu action may bring up the tray. Opening it
// during a transfer or after an error must not start a second job.
func (s *shell) showTrayUpdates() {
	if s.quitting || s.win == nil || s.focusWorkspaceModal() {
		return
	}
	s.lanOpen = false
	if s.page != pageSettings {
		s.openSettings()
	}
	s.show()
}

func (s *shell) cancelDesktopUpdate() {
	u := s.updateCheck
	if u.cancel != nil {
		u.cancel()
	}
	if u.installing && u.cancel != nil && u.ready != nil {
		discardPreparingUpdate(u.ready)
	} else if u.ready != nil && !u.installing {
		_ = os.Remove(u.ready.Path)
	}
	s.updateCheck = desktopUpdate{trackSelected: u.trackSelected, includeBeta: u.includeBeta}
	s.updateChanged()
}

func (s *shell) checkDesktopTrack(includeBeta bool) {
	if s.quitting || s.updateCheck.busy() || s.updateCheck.ready != nil {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	s.updateCheck = desktopUpdate{checking: true, includeBeta: includeBeta, trackSelected: true, cancel: cancel}
	s.updateChanged()
	version := appVersion()
	check := s.checkFeed
	if check == nil {
		check = release.Check
	}
	go func() {
		defer recoverLog("desktop version check")
		result, err := check(ctx, version, includeBeta)
		mygo.RunOnMain(func() {
			if s.quitting || ctx.Err() != nil {
				return
			}
			cancel()
			s.updateCheck = desktopUpdate{result: result, failed: err != nil, includeBeta: includeBeta, trackSelected: true}
			if err != nil {
				s.updateCheck.recordFailure(err, "network")
			} else if result != nil && result.HasUpdate && desktopInPlaceUpdate {
				s.downloadDesktopRelease()
				return
			}
			s.updateChanged()
		})
	}()
}

// Keep progress reporting off the critical path for most writes. Always
// present the first count, a restarted transfer and the verification phase.
func (s *shell) downloadProgress(ctx context.Context) func(int64, int64) {
	var last time.Time
	var previous int64
	return func(received, total int64) {
		if ctx.Err() != nil || received < 0 || total <= 0 {
			return
		}
		if received >= previous && received < total && time.Since(last) < 150*time.Millisecond {
			return
		}
		last, previous = time.Now(), received
		mygo.RunOnMain(func() {
			if ctx.Err() != nil || s.quitting || !s.updateCheck.downloading {
				return
			}
			s.updateCheck.received, s.updateCheck.total = received, total
			s.invalidateUpdate()
		})
	}
}

func (s *shell) downloadDesktopRelease() {
	u := &s.updateCheck
	if s.quitting || u.busy() || u.ready != nil || u.result == nil || !u.result.HasUpdate || !desktopInPlaceUpdate {
		return
	}
	ctx, cancel := context.WithCancel(context.Background())
	u.downloading, u.cancel = true, cancel
	s.updateChanged()
	version, tag, beta := appVersion(), u.result.LatestVersion, u.includeBeta
	go func() {
		defer recoverLog("desktop update download")
		target, err := desktopUpdateTarget()
		fallback := "target"
		var staged *release.WindowsDesktopUpdate
		if err == nil {
			fallback = "package"
			staged, err = release.DownloadWindowsDesktopWithProgress(ctx, version, tag, beta, filepath.Dir(target), s.downloadProgress(ctx))
		}
		if err != nil && ctx.Err() == nil {
			log.Warn(context.Background(), "desktop download failed", log.Cause(err))
		}
		mygo.RunOnMain(func() {
			if s.quitting || ctx.Err() != nil {
				if staged != nil {
					_ = os.Remove(staged.Path)
				}
				return
			}
			cancel()
			u.cancel = nil
			u.downloading, u.downloadFailed, u.ready = false, err != nil, staged
			if err != nil {
				u.recordFailure(err, fallback)
			}
			s.updateChanged()
		})
	}()
}

func (s *shell) installDesktopRelease() {
	u := &s.updateCheck
	if s.quitting || s.form.busy || u.busy() || u.ready == nil || !desktopInPlaceUpdate {
		return
	}
	// Only the affirmative action on the verified version enters preparation.
	// Normal shutdown still requires acknowledgement from the verified helper.
	ctx, cancel := context.WithCancel(context.Background())
	u.installing, u.cancel = true, cancel
	s.updateChanged()
	ready := u.ready
	go func() {
		defer recoverLog("desktop update handoff")
		commit, err := prepareDesktopUpdate(ctx, ready)
		mygo.RunOnMain(func() {
			if s.quitting || ctx.Err() != nil {
				if commit != nil {
					_ = commit(false)
				}
				_ = os.Remove(ready.Path)
				return
			}
			if err == nil && !s.form.busy && commit != nil {
				err = commit(true)
				if err == nil {
					u.cancel = nil
					cancel()
					mygo.App.Quit()
					return
				}
			} else if commit != nil {
				_ = commit(false)
			}
			cancel()
			u.problem = "install"
			if err != nil {
				log.Warn(context.Background(), "desktop update preparation failed", log.Cause(err))
				u.recordFailure(err, "install")
			}
			_ = os.Remove(ready.Path)
			u.installing, u.installFailed, u.ready, u.cancel = false, true, nil, nil
			s.updateChanged()
		})
	}()
}
