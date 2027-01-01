package main

import (
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

const profileLocation = ".wivre-location"

var (
	errUnsafeProfile   = errors.New("Use a private local data directory without links, junctions or nested workspace paths.")
	errProfileConflict = errors.New("The data directory contains unrecognized files. Select a separate directory or restore a complete Wivre workspace.")
)

type desktopProfile struct {
	dir, legacy, legacyBrowser string
}

func windowsProfile(exe, override, roaming, local, browserOverride string) (desktopProfile, error) {
	if override != "" {
		// A user-selected workspace (including a restore) never imports an
		// unrelated default profile or its browser sessions.
		if !filepath.IsAbs(override) {
			return desktopProfile{}, fmt.Errorf("%s must be an absolute path", desktopDataDirEnv)
		}
		return desktopProfile{dir: filepath.Clean(override)}, nil
	}
	dir, err := desktopDataDir("windows", "", exe)
	if err != nil {
		return desktopProfile{}, err
	}
	p := desktopProfile{dir: dir}
	if roaming != "" {
		p.legacy = filepath.Join(roaming, "Wivre")
	}
	if local != "" && browserOverride == "" {
		p.legacyBrowser = filepath.Join(local, "Wivre", "WebView2")
	}
	for _, src := range []string{p.legacy, p.legacyBrowser} {
		if src == "" {
			continue
		}
		_, inside := relativeProfilePath(src, dir)
		_, outside := relativeProfilePath(dir, src)
		if !filepath.IsAbs(src) || inside || outside {
			return desktopProfile{}, errUnsafeProfile
		}
	}
	return p, nil
}

// Separate the Windows file-sharing and ACL operations from the migration
// so every platform can exercise the same copy, conflict and recovery cases.
type profileFiles struct {
	mkdir       func(string) error
	private     func(string) error
	reparse     func(os.FileInfo) bool
	openStopped func(string) (*os.File, error)
	publish     func(stage, dir string, empty bool) error
}

func (fs profileFiles) checkPath(path string) error {
	if !filepath.IsAbs(path) {
		return errUnsafeProfile
	}
	for part := path; ; part = filepath.Dir(part) {
		info, err := os.Lstat(part)
		switch {
		case errors.Is(err, os.ErrNotExist):
		case err != nil:
			return err
		case fs.unsafe(info) || (part != path && !info.IsDir()):
			return errUnsafeProfile
		}
		if part == filepath.Dir(part) {
			return nil
		}
	}
}

func (fs profileFiles) unsafe(info os.FileInfo) bool {
	return (!info.IsDir() && !info.Mode().IsRegular()) || info.Mode()&os.ModeSymlink != 0 || fs.reparse(info)
}

func (fs profileFiles) contents(dir string) ([]os.DirEntry, error) {
	if dir == "" {
		return nil, nil
	}
	if err := fs.checkPath(dir); err != nil {
		return nil, err
	}
	entries, err := os.ReadDir(dir)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	return entries, err
}

// The caller owns the destination lock until process exit. Never overlay
// an existing workspace, even if the old installation is still present.
func (fs profileFiles) prepare(p desktopProfile) error {
	entries, err := fs.contents(p.dir)
	if err != nil {
		return err
	}
	if len(entries) != 0 {
		if err := fs.private(p.dir); err != nil {
			return err
		}
		for _, entry := range entries {
			info, err := entry.Info()
			if err != nil || fs.unsafe(info) {
				return errUnsafeProfile
			}
		}
		b, err := os.ReadFile(filepath.Join(p.dir, profileLocation))
		previous := string(b)
		requireExisting := false
		switch {
		case errors.Is(err, os.ErrNotExist):
			// A stopped backup may contain just the database and owner.
			if !hasProfileFile(entries, "wivre.db") && !hasProfileFile(entries, "config.yml") {
				return errProfileConflict
			}
			previous = p.legacy
			if previous != "" && !hasProfileFile(entries, "wivre.db") {
				legacy, err := fs.contents(previous)
				if err != nil {
					return err
				}
				requireExisting = len(legacy) != 0
			}
		case err != nil:
			return err
		case !filepath.IsAbs(previous) || filepath.Dir(previous) == previous:
			return errUnsafeProfile
		}
		return fs.finish(p.dir, previous, p, requireExisting)
	}

	legacy, err := fs.contents(p.legacy)
	if err != nil {
		return err
	}
	if len(legacy) != 0 && !recognizedLegacyProfile(legacy) {
		return errProfileConflict
	}
	browser, err := fs.contents(p.legacyBrowser)
	if err != nil {
		return err
	}
	// A private sibling keeps incomplete snapshots out of the live path.
	// Only the final rename makes a fully configured workspace visible.
	stage := filepath.Join(filepath.Dir(p.dir), ".wivre-import-"+rand.Text())
	if err := fs.mkdir(stage); err != nil {
		return err
	}
	defer os.RemoveAll(stage)
	if err := fs.private(stage); err != nil {
		return err
	}
	if len(legacy) != 0 {
		// Keep the main file exclusively open until publication. Even a
		// stopped database may have committed pages in its WAL.
		db, err := fs.openLegacyDatabase(p.legacy)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return err
		}
		if db != nil {
			defer db.Close()
		}
		if err := fs.copyTree(p.legacy, stage, db, p.legacyBrowser); err != nil {
			return err
		}
	}
	if len(browser) != 0 {
		cache := filepath.Join(stage, "cache")
		if err := os.MkdirAll(cache, 0o700); err != nil {
			return err
		}
		view := filepath.Join(cache, "WebView2")
		if err := os.Mkdir(view, 0o700); err != nil {
			return err
		}
		if err := fs.copyTree(p.legacyBrowser, view, nil, ""); err != nil {
			return err
		}
	}
	if err := fs.finish(stage, p.legacy, p, len(legacy) != 0); err != nil {
		return err
	}
	return fs.publish(stage, p.dir, entries != nil)
}

// The old chooser could create only a log directory, a language preference
// or remote bookmarks, without ever starting the local gateway.
func recognizedLegacyProfile(entries []os.DirEntry) bool {
	for _, entry := range entries {
		switch strings.ToLower(entry.Name()) {
		case "wivre.db", "wivre.db-wal", "wivre.db-journal", "config.yml", ownerSecretName,
			"gateways.json", "gateway.json", "panel-settings.json", "locale", "logs":
			return true
		}
	}
	return false
}

func hasProfileFile(entries []os.DirEntry, name string) bool {
	for _, entry := range entries {
		if !entry.IsDir() && strings.EqualFold(entry.Name(), name) {
			return true
		}
	}
	return false
}

func (fs profileFiles) finish(work, previous string, p desktopProfile, importing bool) error {
	dest, from := p.dir, previous
	if strings.EqualFold(previous, dest) {
		// A user may have restored an old config.yml over an initialized
		// chooser. Never open the original database through a stale DSN.
		from = p.legacy
	}
	view := filepath.Join(work, "cache", "WebView2")
	if err := fs.checkPath(view); err != nil {
		return err
	}
	if err := fs.checkPath(filepath.Join(work, "logs", "wivre.log")); err != nil {
		return err
	}
	if err := fs.prepareConfig(work, from, dest, importing); err != nil {
		return err
	}
	for _, dir := range []string{work, filepath.Join(work, "logs"), view} {
		if err := os.MkdirAll(dir, 0o700); err != nil {
			return err
		}
		if err := writableProfileDir(dir); err != nil {
			return err
		}
	}
	if previous == dest && work == dest {
		return nil
	}
	// Record the last root so copying the executable together with data
	// also relocates the absolute paths in a generated config.yml.
	f, err := os.CreateTemp(work, ".location-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	if _, err = f.WriteString(dest); err == nil {
		err = f.Sync()
	}
	closeErr := f.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(f.Name(), filepath.Join(work, profileLocation))
}

func writableProfileDir(dir string) error {
	f, err := os.CreateTemp(dir, ".wivre-write-*")
	if err != nil {
		return err
	}
	err = f.Close()
	return errors.Join(err, os.Remove(f.Name()))
}

func (fs profileFiles) copyTree(src, dest string, db *os.File, skip string) error {
	staging, err := os.Stat(dest)
	if err != nil {
		return err
	}
	return filepath.WalkDir(src, func(path string, entry os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		info, err := entry.Info()
		if err != nil || fs.unsafe(info) {
			return errUnsafeProfile
		}
		if entry.IsDir() {
			// The source may name the same directory via a Windows 8.3 alias.
			if os.SameFile(info, staging) {
				return errUnsafeProfile
			}
			// APPDATA and LOCALAPPDATA can coincide. Copy WebView2 once.
			if strings.EqualFold(path, skip) {
				return filepath.SkipDir
			}
		}
		rel, ok := relativeProfilePath(src, path)
		if !ok {
			return errUnsafeProfile
		}
		if rel == "." {
			return nil
		}
		target := filepath.Join(dest, rel)
		if entry.IsDir() {
			return os.Mkdir(target, 0o700)
		}
		in := db
		if in == nil || !strings.EqualFold(path, in.Name()) {
			in, err = fs.openStopped(path)
			if err != nil {
				return err
			}
			defer in.Close()
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
		if err != nil {
			return err
		}
		n, err := io.Copy(out, in)
		if err == nil && n != info.Size() {
			err = errors.New("a desktop file changed during migration")
		}
		if err == nil {
			err = out.Sync()
		}
		closeErr := out.Close()
		return errors.Join(err, closeErr)
	})
}
