package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"syscall"
	"time"
	"unsafe"

	"github.com/egoist/mygo"
	"golang.org/x/sys/windows"
)

// Set MyGo's paths before App.Run reads the locale or opens a crash log.
// The chooser and local startup share the same locked workspace.
func prepareDesktopData() error {
	_, err := ensureDataDir()
	if err != nil {
		// App.Run would create a crash log in the old profile before the
		// first window. Report this error without initializing the runtime.
		message, _ := windows.UTF16PtrFromString(desktopText("shell_check_the_data_directory_and_retry") + "\n\n" + err.Error())
		title, _ := windows.UTF16PtrFromString("Wivre")
		_, _ = windows.MessageBox(0, message, title, windows.MB_OK|windows.MB_ICONERROR)
	}
	return err
}

var ensureDataDir = sync.OnceValues(func() (string, error) {
	exe, err := os.Executable()
	if err != nil {
		return "", fmt.Errorf("resolve Wivre.exe: %w", err)
	}
	browser := os.Getenv("WEBVIEW2_USER_DATA_FOLDER")
	p, err := windowsProfile(exe, os.Getenv(desktopDataDirEnv), os.Getenv("APPDATA"), os.Getenv("LOCALAPPDATA"), browser)
	if err != nil {
		return "", err
	}
	lock, err := openWindowsProfile(p)
	if err != nil {
		return "", fmt.Errorf("Cannot use %s. Close other Wivre windows and choose a writable, private folder with %s if needed. %w", p.dir, desktopDataDirEnv, err)
	}
	if err := configureWindowsBrowser(p.dir, browser); err != nil {
		lock.Close()
		return "", err
	}
	desktopProfileLock = lock
	return p.dir, nil
})

func configureWindowsBrowser(dir, browser string) error {
	cache := filepath.Join(dir, "cache")
	// MyGo v0.11.1 uses this variable for its shared WebView2 environment.
	// Its named sessions still use separate browser profiles within it.
	if browser == "" {
		if err := os.Setenv("WEBVIEW2_USER_DATA_FOLDER", filepath.Join(cache, "WebView2")); err != nil {
			return err
		}
	}
	mygo.App.SetPath(mygo.PathUserData, dir)
	mygo.App.SetPath(mygo.PathCache, cache)
	mygo.App.SetPath(mygo.PathLogs, filepath.Join(dir, "logs"))
	return nil
}

// Retain the handle until process exit, including the server shutdown hooks.
// Windows removes the temporary lock even if the process is terminated.
var desktopProfileLock *os.File

func windowsReparse(info os.FileInfo) bool {
	attr, ok := info.Sys().(*syscall.Win32FileAttributeData)
	return !ok || attr.FileAttributes&windows.FILE_ATTRIBUTE_REPARSE_POINT != 0
}

func openWindowsProfile(p desktopProfile) (*os.File, error) {
	fs := profileFiles{
		mkdir: createPrivateProfile, private: checkPrivateProfile,
		openStopped: openStoppedFile, publish: publishProfile,
		reparse: windowsReparse,
	}
	for _, path := range []string{p.dir, p.legacy, p.legacyBrowser} {
		if path != "" && !localProfilePath(path) {
			return nil, errUnsafeProfile
		}
	}
	if err := fs.checkPath(p.dir); err != nil {
		return nil, err
	}
	parent := filepath.Dir(p.dir)
	if err := os.MkdirAll(parent, 0o700); err != nil {
		return nil, err
	}
	// A sibling protects the empty destination as well as a published one.
	// CREATE_NEW never opens or deletes a pre-existing file.
	path := filepath.Join(parent, "."+filepath.Base(p.dir)+".wivre.lock")
	name, err := windowsPath(path)
	if err != nil {
		return nil, err
	}
	// MyGo Relaunch starts the replacement just before the old process
	// exits. Give Windows time to close its delete-on-close handle.
	var h windows.Handle
	for attempt := 0; ; attempt++ {
		h, err = windows.CreateFile(name, windows.GENERIC_WRITE|windows.DELETE, 0, nil, windows.CREATE_NEW,
			windows.FILE_FLAG_DELETE_ON_CLOSE|windows.FILE_ATTRIBUTE_TEMPORARY, 0)
		if err == nil {
			break
		}
		if attempt >= 20 || !(errors.Is(err, os.ErrExist) || errors.Is(err, windows.ERROR_SHARING_VIOLATION) || errors.Is(err, windows.ERROR_ACCESS_DENIED)) {
			return nil, &os.PathError{Op: "lock desktop workspace", Path: path, Err: err}
		}
		time.Sleep(50 * time.Millisecond)
	}
	lock := os.NewFile(uintptr(h), path)
	if err := fs.prepare(p); err != nil {
		lock.Close()
		return nil, err
	}
	return lock, nil
}

func localProfilePath(path string) bool {
	volume := filepath.VolumeName(path)
	if len(volume) != 2 || !filepath.IsAbs(path) || filepath.Dir(path) == path {
		return false
	}
	for _, name := range strings.Split(path[3:], `\`) {
		if !filepath.IsLocal(name) || strings.TrimRight(name, " .") != name {
			return false
		}
	}
	root, err := windows.UTF16PtrFromString(volume + `\`)
	if err != nil {
		return false
	}
	switch windows.GetDriveType(root) {
	case windows.DRIVE_FIXED, windows.DRIVE_REMOVABLE:
		var flags uint32
		return windows.GetVolumeInformation(root, nil, 0, nil, nil, &flags, nil, 0) == nil &&
			flags&windows.FILE_PERSISTENT_ACLS != 0
	}
	return false
}

func windowsPath(path string) (*uint16, error) {
	// A WebView cache subtree can exceed MAX_PATH.
	if len(filepath.VolumeName(path)) != 2 || !filepath.IsAbs(path) {
		return nil, errUnsafeProfile
	}
	return windows.UTF16PtrFromString(`\\?\` + filepath.Clean(path))
}

func openStoppedFile(path string) (*os.File, error) {
	name, err := windowsPath(path)
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(name, windows.GENERIC_READ, 0, nil, windows.OPEN_EXISTING,
		windows.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		if errors.Is(err, windows.ERROR_SHARING_VIOLATION) {
			return nil, errors.New("Wivre or WebView2 still has the workspace open. Exit it from the tray and retry.")
		}
		return nil, &os.PathError{Op: "open stopped desktop file", Path: path, Err: err}
	}
	var info windows.ByHandleFileInformation
	err = windows.GetFileInformationByHandle(h, &info)
	if err != nil || info.NumberOfLinks != 1 || info.FileAttributes&(windows.FILE_ATTRIBUTE_REPARSE_POINT|windows.FILE_ATTRIBUTE_DIRECTORY) != 0 {
		windows.CloseHandle(h)
		return nil, errUnsafeProfile
	}
	return os.NewFile(uintptr(h), path), nil
}

func publishProfile(stage, dir string, empty bool) error {
	from, err := windowsPath(stage)
	if err != nil {
		return err
	}
	to, err := windowsPath(dir)
	if err != nil {
		return err
	}
	// RemoveDirectory cannot delete a file or a populated folder that
	// appeared during the copy. MoveFile never replaces a destination.
	if empty {
		if err := windows.RemoveDirectory(to); err != nil {
			return err
		}
	}
	return windows.MoveFile(from, to)
}

func createPrivateProfile(path string) error {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err
	}
	sid := user.User.Sid.String()
	// Windows ignores Unix permission bits. Install a protected, inheritable
	// ACL at creation, before any credentials or database pages are copied.
	sd, err := windows.SecurityDescriptorFromString("O:" + sid + "D:P(A;OICI;FA;;;" + sid + ")(A;OICI;FA;;;SY)(A;OICI;FA;;;BA)")
	if err != nil {
		return err
	}
	attrs := windows.SecurityAttributes{SecurityDescriptor: sd}
	attrs.Length = uint32(unsafe.Sizeof(attrs))
	name, err := windowsPath(path)
	if err != nil {
		return err
	}
	return windows.CreateDirectory(name, &attrs)
}

func checkPrivateProfile(path string) error {
	user, err := windows.GetCurrentProcessToken().GetTokenUser()
	if err != nil {
		return err
	}
	sd, err := windows.GetNamedSecurityInfo(path, windows.SE_FILE_OBJECT, windows.OWNER_SECURITY_INFORMATION|windows.DACL_SECURITY_INFORMATION)
	if err != nil {
		return err
	}
	trusted := func(sid *windows.SID) bool {
		return sid != nil && (sid.Equals(user.User.Sid) || sid.IsWellKnown(windows.WinLocalSystemSid) ||
			sid.IsWellKnown(windows.WinBuiltinAdministratorsSid))
	}
	owner, _, err := sd.Owner()
	if err != nil || !trusted(owner) {
		return errUnsafeProfile
	}
	acl, _, err := sd.DACL()
	if err != nil || acl == nil {
		return errUnsafeProfile
	}
	for i := uint32(0); i < uint32(acl.AceCount); i++ {
		var ace *windows.ACCESS_ALLOWED_ACE
		if err := windows.GetAce(acl, i, &ace); err != nil {
			return err
		}
		if ace.Header.AceType == windows.ACCESS_DENIED_ACE_TYPE {
			continue
		}
		if ace.Header.AceType != windows.ACCESS_ALLOWED_ACE_TYPE {
			return errUnsafeProfile
		}
		sid := (*windows.SID)(unsafe.Pointer(&ace.SidStart))
		if !trusted(sid) && !sid.IsWellKnown(windows.WinCreatorOwnerSid) {
			return errUnsafeProfile
		}
	}
	return nil
}
