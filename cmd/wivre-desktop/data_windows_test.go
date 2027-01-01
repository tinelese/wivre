package main

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/egoist/mygo"
)

func TestWindowsProfileExcludesRunningDatabaseAndSecondInstance(t *testing.T) {
	_, p := portableFixture(t)
	dbPath := filepath.Join(p.legacy, "wivre.db")
	writePortableFile(t, dbPath, "fixture")
	writePortableFile(t, filepath.Join(p.legacy, "config.yml"), configYAML(p.legacy))
	db, err := os.OpenFile(dbPath, os.O_RDWR, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if lock, err := openWindowsProfile(p); err == nil {
		lock.Close()
		t.Fatal("migrated a database that was still open")
	}
	if _, err := os.Stat(p.dir); !errors.Is(err, os.ErrNotExist) {
		t.Fatalf("published a partial workspace: %v", err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	first, err := openWindowsProfile(p)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	if err := checkPrivateProfile(p.dir); err != nil {
		t.Fatal(err)
	}
	if second, err := openWindowsProfile(p); err == nil {
		second.Close()
		t.Fatal("granted the same profile lock twice")
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := openWindowsProfile(p)
	if err != nil {
		t.Fatal(err)
	}
	defer reopened.Close()
	if readPortableFile(t, dbPath) != "fixture" || readPortableFile(t, filepath.Join(p.dir, "wivre.db")) != "fixture" {
		t.Fatal("lost database content")
	}
}

func TestWindowsProfileRejectsDevicePathsAndHardLinks(t *testing.T) {
	for _, path := range []string{`\\server\share\Wivre`, `\\?\C:\workspace`, `C:\`, `C:\aux`, `C:\data:stream`, `C:\workspace. `, `relative`} {
		if localProfilePath(path) {
			t.Fatalf("accepted unsafe path %q", path)
		}
	}
	_, p := portableFixture(t)
	file := filepath.Join(p.legacy, "wivre.db")
	writePortableFile(t, file, "fixture")
	if err := os.Link(file, filepath.Join(filepath.Dir(p.dir), "linked.db")); err != nil {
		t.Fatal(err)
	}
	if lock, err := openWindowsProfile(p); !errors.Is(err, errUnsafeProfile) {
		if lock != nil {
			lock.Close()
		}
		t.Fatalf("hard-link rejection: %v", err)
	}
}

func TestWindowsBrowserUsesPortablePathsAndHonorsExplicitOverride(t *testing.T) {
	dir := t.TempDir()
	paths := map[mygo.PathName]string{
		mygo.PathUserData: dir, mygo.PathLogs: filepath.Join(dir, "logs"), mygo.PathCache: filepath.Join(dir, "cache"),
	}
	t.Cleanup(func() {
		for name := range paths {
			mygo.App.SetPath(name, "")
		}
	})
	for _, override := range []string{"", filepath.Join(dir, "custom")} {
		t.Setenv("WEBVIEW2_USER_DATA_FOLDER", override)
		if err := configureWindowsBrowser(dir, override); err != nil {
			t.Fatal(err)
		}
		want := override
		if want == "" {
			want = filepath.Join(dir, "cache", "WebView2")
		}
		if got := os.Getenv("WEBVIEW2_USER_DATA_FOLDER"); got != want {
			t.Fatalf("browser profile = %q, want %q", got, want)
		}
		for key, path := range paths {
			if got, err := mygo.App.Path(key); err != nil || got != path {
				t.Fatalf("MyGo %s = %q, want %q: %v", key, got, path, err)
			}
		}
	}
}

func TestWindowsPublishNeverRemovesNewFiles(t *testing.T) {
	for _, replacement := range []string{"file", "nonempty-directory"} {
		t.Run(replacement, func(t *testing.T) {
			_, p := portableFixture(t)
			stage := filepath.Join(filepath.Dir(p.dir), "staging")
			if err := os.Mkdir(stage, 0o700); err != nil {
				t.Fatal(err)
			}
			path := p.dir
			if replacement == "nonempty-directory" {
				path = filepath.Join(path, "keep.txt")
			}
			writePortableFile(t, path, "keep")
			if err := publishProfile(stage, p.dir, true); err == nil {
				t.Fatal("published over a replacement destination")
			}
			if readPortableFile(t, path) != "keep" {
				t.Fatal("changed a file created during migration")
			}
		})
	}
}
