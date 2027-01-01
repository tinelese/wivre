//go:build windows && amd64

package main

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/release"
)

const (
	desktopInPlaceUpdate = true
	updateHelper         = "--wivre-apply-update"
	updateResumed        = "--wivre-updated"
	updateRestored       = "--wivre-update-restored"
)

var (
	errDesktopImageChanged = errors.New("desktop executable changed after verification")
	updateHelperName       = regexp.MustCompile(`^\.wivre-update-[0-9]+\.exe$`)
	errUpdatePending       = errors.New("desktop startup has not been confirmed")
)

func desktopUpdateTarget() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", err
	}
	if !validUpdatePath(exe) || !strings.EqualFold(filepath.Base(exe), "Wivre.exe") {
		return "", errors.New("expected the installed or portable Wivre.exe")
	}
	return exe, nil
}

// Restrict the handoff to two ordinary files in one local directory. No
// destination, command, working directory or extra arguments come from a URL.
func validUpdatePath(path string) bool {
	if !filepath.IsAbs(path) || len(filepath.VolumeName(path)) != 2 || filepath.Clean(path) != path || strings.Contains(path[2:], ":") {
		return false
	}
	// Windows can spell the same directory using a short (8.3) name or its
	// long name. Check the attributes of each component instead of comparing
	// EvalSymlinks strings. Reparse points remain disallowed throughout.
	for current := path; filepath.Dir(current) != current; current = filepath.Dir(current) {
		base := filepath.Base(current)
		if !filepath.IsLocal(base) || strings.TrimRight(base, " .") != base {
			return false
		}
		name, err := windowsPath(current)
		if err != nil {
			return false
		}
		attrs, err := windows.GetFileAttributes(name)
		if err != nil || attrs&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0 ||
			(attrs&windows.FILE_ATTRIBUTE_DIRECTORY != 0) != (current != path) {
			return false
		}
	}
	return true
}

func updateSiblings(target, helper string) bool {
	if !validUpdatePath(target) || !validUpdatePath(helper) || !strings.EqualFold(filepath.Base(target), "Wivre.exe") ||
		!updateHelperName.MatchString(filepath.Base(helper)) {
		return false
	}
	a, err := os.Stat(filepath.Dir(target))
	b, err2 := os.Stat(filepath.Dir(helper))
	return err == nil && err2 == nil && os.SameFile(a, b)
}

// Keep the source open without write or delete sharing from verification
// through CreateProcess. Check the handle itself, not just its path.
func lockUpdateImage(path string) (*os.File, error) {
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(name, windows.GENERIC_READ, windows.FILE_SHARE_READ, nil, windows.OPEN_EXISTING, windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return nil, err
	}
	var info windows.ByHandleFileInformation
	if err := windows.GetFileInformationByHandle(h, &info); err != nil || info.NumberOfLinks != 1 ||
		info.FileAttributes&(windows.FILE_ATTRIBUTE_REPARSE_POINT|windows.FILE_ATTRIBUTE_DIRECTORY) != 0 {
		_ = windows.CloseHandle(h)
		return nil, errors.New("unsafe desktop executable path")
	}
	return os.NewFile(uintptr(h), path), nil
}

type updateImage struct {
	path string
	sum  [sha256.Size]byte
}

func copyAndHashDesktop(dst io.Writer, src io.Reader) ([sha256.Size]byte, error) {
	var digest [sha256.Size]byte
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(dst, hash), io.LimitReader(src, release.MaxDesktopExecutable+1))
	if err != nil {
		return digest, err
	}
	if n <= 0 || n > release.MaxDesktopExecutable {
		return digest, errors.New("invalid update image size")
	}
	copy(digest[:], hash.Sum(nil))
	return digest, nil
}

func (img updateImage) verified() (*os.File, error) {
	f, err := lockUpdateImage(img.path)
	if err != nil {
		return nil, err
	}
	digest, err := copyAndHashDesktop(io.Discard, f)
	if err != nil || img.sum != digest {
		_ = f.Close()
		return nil, errDesktopImageChanged
	}
	return f, nil
}

// The helper runs from the verified new executable. Copy it and the current
// executable before shutdown, so insufficient space never forces an exit.
func snapshotDesktopImage(path, pattern string) (updateImage, error) {
	source, err := lockUpdateImage(path)
	if err != nil {
		return updateImage{}, err
	}
	defer source.Close()
	out, err := os.CreateTemp(filepath.Dir(path), pattern)
	if err != nil {
		return updateImage{}, err
	}
	sum, err := copyAndHashDesktop(out, source)
	if err == nil {
		err = out.Sync()
	}
	if closeErr := out.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		_ = os.Remove(out.Name())
		return updateImage{}, err
	}
	return updateImage{path: out.Name(), sum: sum}, nil
}

// MoveFileEx with no COPY_ALLOWED keeps the switch on the same volume. At
// no point do we rename or remove the parent directory, data or uninstaller.
func replaceDesktopImage(next, installed updateImage) error {
	if !strings.EqualFold(filepath.Dir(next.path), filepath.Dir(installed.path)) || !strings.EqualFold(filepath.Base(installed.path), "Wivre.exe") {
		return errors.New("unexpected update target")
	}
	for _, image := range []updateImage{next, installed} {
		f, err := image.verified()
		if err != nil {
			return err
		}
		_ = f.Close()
	}
	src, err := windows.UTF16PtrFromString(next.path)
	if err != nil {
		return err
	}
	dst, err := windows.UTF16PtrFromString(installed.path)
	if err != nil {
		return err
	}
	for attempt := 0; ; attempt++ {
		err = windows.MoveFileEx(src, dst, windows.MOVEFILE_REPLACE_EXISTING|windows.MOVEFILE_WRITE_THROUGH)
		if attempt == 20 || (!errors.Is(err, windows.ERROR_SHARING_VIOLATION) && !errors.Is(err, windows.ERROR_ACCESS_DENIED)) {
			return err
		}
		time.Sleep(100 * time.Millisecond)
	}
}

// A process handle remains bound to the actual parent even if its PID is
// later reused. The only permissible parent is the matching sibling image.
func updateParent() (windows.Handle, string, error) {
	h, err := windows.OpenProcess(windows.SYNCHRONIZE|windows.PROCESS_QUERY_LIMITED_INFORMATION, false, uint32(os.Getppid()))
	if err != nil {
		return 0, "", err
	}
	var buf [32768]uint16
	n := uint32(len(buf))
	if err := windows.QueryFullProcessImageName(h, 0, &buf[0], &n); err != nil {
		_ = windows.CloseHandle(h)
		return 0, "", err
	}
	return h, windows.UTF16ToString(buf[:n]), nil
}

// MyGo emits this Unicode table for the bundled English catalog. Its string
// version retains the beta suffix that the numeric PE version omits. Check it
// while the already hash-verified file is pinned against changes.
func matchesDesktopResource(path, tag string) bool {
	n, err := windows.GetFileVersionInfoSize(path, nil)
	if err != nil || n == 0 || n > 1<<20 {
		return false
	}
	buf := make([]byte, n)
	block := unsafe.Pointer(&buf[0])
	if err := windows.GetFileVersionInfo(path, 0, n, block); err != nil {
		return false
	}
	for key, expected := range map[string]string{
		"FileVersion":      strings.TrimPrefix(tag, "v"),
		"MyGoIdentifier":   "io.github.tinelese.wivre.desktop",
		"OriginalFilename": "Wivre.exe",
	} {
		var value *uint16
		var size uint32
		err := windows.VerQueryValue(block, "\\StringFileInfo\\040904b0\\"+key, unsafe.Pointer(&value), &size)
		if err != nil || value == nil || size == 0 || size > 256 || windows.UTF16ToString(unsafe.Slice(value, size)) != expected {
			return false
		}
	}
	return true
}

// Pass only private, inherited startup events. No shell, script, public
// IPC endpoint, remote command line or filesystem control file is used.
func launchDesktopImage(ctx context.Context, img updateImage, args ...string) (io.WriteCloser, error) {
	event, err := windows.CreateEvent(nil, 0, 0, nil)
	if err != nil {
		return nil, err
	}
	defer windows.CloseHandle(event)
	if err = windows.SetHandleInformation(event, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); err != nil {
		return nil, err
	}
	// A new desktop may migrate the database before it opens a workspace.
	// Record that boundary separately from a usable startup or offline UI.
	var opened, offline windows.Handle
	encoded := strconv.FormatUint(uint64(event), 10)
	inherited := []syscall.Handle{syscall.Handle(event)}
	if len(args) == 2 && args[0] == "--local" && args[1] == updateResumed {
		for _, handle := range []*windows.Handle{&opened, &offline} {
			*handle, err = windows.CreateEvent(nil, 1, 0, nil)
			if err != nil {
				return nil, err
			}
			defer windows.CloseHandle(*handle)
			if err = windows.SetHandleInformation(*handle, windows.HANDLE_FLAG_INHERIT, windows.HANDLE_FLAG_INHERIT); err != nil {
				return nil, err
			}
			inherited = append(inherited, syscall.Handle(*handle))
			encoded += "," + strconv.FormatUint(uint64(*handle), 10)
		}
	}
	cmd := exec.Command(img.path, append(args, encoded)...)
	cmd.Dir = filepath.Dir(img.path)
	cmd.SysProcAttr = &syscall.SysProcAttr{AdditionalInheritedHandles: inherited}
	pin, err := img.verified()
	if err != nil {
		return nil, err
	}
	defer pin.Close()
	if len(args) > 0 && args[0] == updateHelper && (len(args) != 3 || !matchesDesktopResource(img.path, args[1])) {
		return nil, errors.New("desktop package identity or version mismatch")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	input, err := cmd.StdinPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		_ = input.Close()
		return nil, err
	}
	defer cmd.Process.Release()
	process, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(cmd.Process.Pid))
	if err != nil {
		_ = input.Close()
		return nil, errUpdatePending
	}
	defer windows.CloseHandle(process)
	events := []windows.Handle{event, process}
	if offline != 0 {
		events = append(events, offline)
	}
	for ctx.Err() == nil {
		status, err := windows.WaitForMultipleObjects(events, false, 200)
		if err != nil {
			break
		}
		switch status {
		case windows.WAIT_OBJECT_0:
			return input, nil
		case windows.WAIT_OBJECT_0 + 1:
			_ = input.Close()
			if opened != 0 {
				state, waitErr := windows.WaitForSingleObject(opened, 0)
				if waitErr != nil || state != uint32(windows.WAIT_TIMEOUT) {
					// The database may now be newer than the previous program.
					return nil, errUpdatePending
				}
			}
			return nil, errors.New("desktop process exited before startup")
		case windows.WAIT_OBJECT_0 + 2:
			_ = input.Close()
			return nil, errUpdatePending
		}
	}
	_ = input.Close()
	return nil, errUpdatePending
}

func signalDesktopReady(raw string) error {
	n, err := strconv.ParseUint(raw, 10, 64)
	if err != nil || n == 0 {
		return errors.New("invalid update event")
	}
	h := windows.Handle(n)
	defer windows.CloseHandle(h)
	return windows.SetEvent(h)
}

// The helper is allowed to prepare before quit, but cannot replace anything
// unless the UI commits via its pipe AND this process actually exits.
func prepareDesktopUpdate(ctx context.Context, ready *release.WindowsDesktopUpdate) (func(bool) error, error) {
	target, err := desktopUpdateTarget()
	if err != nil || !updateSiblings(target, ready.Path) || !release.IsNewerVersion(build.Version, ready.Tag) {
		return nil, errors.New("unexpected staged desktop update")
	}
	caller := ctx
	ctx, cancel := context.WithTimeout(ctx, 2*time.Minute)
	defer cancel()
	input, err := launchDesktopImage(ctx, updateImage{ready.Path, ready.SHA256}, updateHelper, ready.Tag, hex.EncodeToString(ready.SHA256[:]))
	if err != nil {
		return nil, err
	}
	// Closing the desktop may stop its UI queue before the handoff callback.
	// Always close an uncommitted approval pipe when that happens.
	stop := context.AfterFunc(caller, func() { _ = input.Close() })
	return func(apply bool) error {
		stop()
		defer input.Close()
		if !apply {
			return nil
		}
		_, err := input.Write([]byte{1})
		return err
	}, nil
}

func runDesktopUpdateHelper() bool {
	if len(os.Args) < 2 || os.Args[1] != updateHelper {
		return false
	}
	if len(os.Args) == 5 {
		if err := applyDesktopUpdate(os.Args[2], os.Args[3], os.Args[4]); err != nil {
			log.Warn(context.Background(), "desktop update failed", log.Cause(err))
		}
	}
	return true
}

func applyDesktopUpdate(tag, digest, event string) error {
	self, err := os.Executable()
	if err != nil || tag != "v"+strings.TrimPrefix(build.Version, "v") {
		return errors.New("unexpected update helper version")
	}
	parent, target, err := updateParent()
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	if !updateSiblings(target, self) {
		return errors.New("unexpected desktop parent")
	}
	next, err := snapshotDesktopImage(self, ".wivre-next-*.tmp")
	if err != nil {
		return err
	}
	defer os.Remove(next.path)
	if hex.EncodeToString(next.sum[:]) != digest {
		return errors.New("unexpected update executable")
	}
	backup, err := snapshotDesktopImage(target, ".wivre-restore-*.tmp")
	if err != nil {
		return err
	}
	keepBackup := false
	defer func() {
		if !keepBackup {
			_ = os.Remove(backup.path)
		}
	}()
	// Do not shut down if this directory could not retain a usable recovery copy.
	if saved, err := backup.verified(); err != nil {
		return err
	} else {
		_ = saved.Close()
	}
	if err := signalDesktopReady(event); err != nil {
		return err
	}
	var commit [1]byte
	if _, err := io.ReadFull(os.Stdin, commit[:]); err != nil || commit[0] != 1 {
		return errors.New("desktop update canceled")
	}
	if wait, err := windows.WaitForSingleObject(parent, 90000); err != nil || wait != windows.WAIT_OBJECT_0 {
		return errors.New("desktop did not exit")
	}
	keepBackup, err = activateDesktopImage(target, backup, next, restartDesktopImage)
	return err
}

func restartDesktopImage(img updateImage, mode string) error {
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Minute)
	defer cancel()
	input, err := launchDesktopImage(ctx, img, "--local", mode)
	if input != nil {
		_ = input.Close()
	}
	return err
}

// Keep a recovery copy on ambiguous startup or failed rollback. Never kill
// a slow or already-running app to force a rollback.
func activateDesktopImage(path string, backup, next updateImage, start func(updateImage, string) error) (keepBackup bool, err error) {
	original, updated := updateImage{path, backup.sum}, updateImage{path, next.sum}
	if err = replaceDesktopImage(next, original); err != nil {
		relaunchErr := start(original, updateRestored)
		return relaunchErr != nil, errors.Join(err, relaunchErr)
	}
	if err = start(updated, updateResumed); err == nil {
		return false, nil
	}
	if errors.Is(err, errUpdatePending) {
		return true, err
	}
	if restoreErr := replaceDesktopImage(backup, updated); restoreErr != nil {
		return true, errors.Join(err, fmt.Errorf("restore desktop: %w", restoreErr))
	}
	return false, errors.Join(err, start(original, updateRestored))
}

// Acknowledge only after the local gateway has started. If it entered
// offline settings, tell the helper to retain the previous executable.
func (s *shell) desktopUpdateStarted() {
	if len(os.Args) != 4 || os.Args[1] != "--local" || (os.Args[2] != updateResumed && os.Args[2] != updateRestored) {
		return
	}
	mode, event := os.Args[2], os.Args[3]
	os.Args = os.Args[:2]
	parent, helper, err := updateParent()
	if err != nil {
		return
	}
	target, targetErr := desktopUpdateTarget()
	info, statErr := os.Lstat(helper)
	if targetErr != nil || statErr != nil || !updateSiblings(target, helper) {
		_ = windows.CloseHandle(parent)
		return
	}
	if err := s.acknowledgeDesktopStart(mode, event); err != nil {
		_ = windows.CloseHandle(parent)
		return
	}
	go func() {
		defer recoverLog("desktop update cleanup")
		defer windows.CloseHandle(parent)
		if wait, err := windows.WaitForSingleObject(parent, 30000); err == nil && wait == windows.WAIT_OBJECT_0 {
			if current, err := os.Lstat(helper); err == nil && os.SameFile(info, current) {
				_ = os.Remove(helper)
			}
		}
	}()
	if mode == updateRestored {
		s.updateCheck = desktopUpdate{downloadFailed: true, includeBeta: release.IsBeta(build.Version)}
		s.openSettings()
		s.show()
	}
}
