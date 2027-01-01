package main

import (
	"database/sql"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func portableFixture(t *testing.T) (profileFiles, desktopProfile) {
	t.Helper()
	// /var and /tmp may themselves be symlinks on macOS.
	root, err := filepath.EvalSymlinks(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	p, err := windowsProfile(filepath.Join(root, "新应用", "Wivre.exe"), "",
		filepath.Join(root, "Roaming"), filepath.Join(root, "Local"), "")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(filepath.Dir(p.dir), 0o700); err != nil {
		t.Fatal(err)
	}
	return profileFiles{
		mkdir:       func(path string) error { return os.Mkdir(path, 0o700) },
		private:     func(string) error { return nil },
		reparse:     func(os.FileInfo) bool { return false },
		openStopped: os.Open,
		publish: func(src, dst string, empty bool) error {
			if empty {
				if err := os.Remove(dst); err != nil {
					return err
				}
			}
			return os.Rename(src, dst)
		},
	}, p
}

func writePortableFile(t *testing.T, path, body string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
		t.Fatal(err)
	}
}

func readPortableFile(t *testing.T, path string) string {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestWindowsProfileOverrideAndOverlap(t *testing.T) {
	fs, p := portableFixture(t)
	if filepath.Base(p.dir) != "data" || filepath.Base(p.legacy) != "Wivre" || filepath.Base(p.legacyBrowser) != "WebView2" {
		t.Fatal("incorrect default paths")
	}
	if _, err := windowsProfile(filepath.Join(p.legacy, "Wivre.exe"), "", filepath.Dir(p.legacy), "", ""); err == nil {
		t.Fatal("recursive migration accepted")
	}
	if _, err := windowsProfile("", "relative", "", "", ""); err == nil {
		t.Fatal("relative override accepted")
	}
	writePortableFile(t, filepath.Join(p.legacy, "wivre.db"), "old")
	manual, err := windowsProfile("", p.dir, filepath.Dir(p.legacy), filepath.Dir(filepath.Dir(p.legacyBrowser)), "")
	if err != nil || manual.dir != p.dir || manual.legacy != "" || manual.legacyBrowser != "" {
		t.Fatalf("manual profile = %+v, %v", manual, err)
	}
	if err := fs.prepare(manual); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"wivre.db", "config.yml", "owner.secret"} {
		if _, err := os.Stat(filepath.Join(p.dir, name)); !errors.Is(err, os.ErrNotExist) {
			t.Fatalf("chooser created or imported %s", name)
		}
	}
	explicitBrowser, err := windowsProfile(filepath.Join(filepath.Dir(p.dir), "Wivre.exe"), "", "", filepath.Dir(p.legacyBrowser), "user-path")
	if err != nil || explicitBrowser.legacyBrowser != "" {
		t.Fatal("an explicit WebView2 location must win")
	}
}

func TestWindowsProfileMigratesStoppedSQLiteWALAndMovesWithExecutable(t *testing.T) {
	fs, p := portableFixture(t)
	// Reconstruct the on-disk state of a stopped, uncheckpointed database
	// from a disposable fixture. The test never touches an actual profile.
	live := filepath.Join(t.TempDir(), "fixture.db")
	db, err := sql.Open("sqlite3", sqliteDSN(live))
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	db.SetMaxOpenConns(1)
	for _, statement := range []string{
		"PRAGMA wal_autocheckpoint=0", "CREATE TABLE fixture (label TEXT)", "INSERT INTO fixture VALUES ('committed in WAL')",
	} {
		if _, err := db.Exec(statement); err != nil {
			t.Fatal(err)
		}
	}
	for _, suffix := range []string{"", "-wal"} {
		writePortableFile(t, filepath.Join(p.legacy, "wivre.db"+suffix), readPortableFile(t, live+suffix))
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	config := "# keep this comment\n" + strings.Replace(configYAML(p.legacy), "port: 18090", "port: 19123", 1)
	writePortableFile(t, filepath.Join(p.legacy, "config.yml"), config)
	for name, body := range map[string]string{
		ownerSecretName: "fixture-owner", "gateways.json": "[]", "panel-settings.json": `{"language":"fr"}`, "logs/wivre.log": "previous",
	} {
		writePortableFile(t, filepath.Join(p.legacy, name), body)
	}
	viewFile := filepath.Join("EBWebView", "session1", "Local Storage", "fixture")
	writePortableFile(t, filepath.Join(p.legacyBrowser, viewFile), "profile")
	if err := os.Mkdir(p.dir, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := fs.prepare(p); err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"wivre.db", "wivre.db-wal", ownerSecretName, "gateways.json", "panel-settings.json", "logs/wivre.log"} {
		if readPortableFile(t, filepath.Join(p.dir, name)) != readPortableFile(t, filepath.Join(p.legacy, name)) {
			t.Errorf("%s changed during migration", name)
		}
	}
	if readPortableFile(t, filepath.Join(p.legacy, "config.yml")) != config ||
		readPortableFile(t, filepath.Join(p.dir, "cache", "WebView2", viewFile)) != "profile" ||
		readPortableFile(t, filepath.Join(p.legacyBrowser, viewFile)) != "profile" {
		t.Fatal("lost browser data or modified source")
	}
	assertMoved := func(dir string) {
		t.Helper()
		body := readPortableFile(t, filepath.Join(dir, "config.yml"))
		var cfg struct {
			DB  dbConfig `yaml:"db"`
			Log struct {
				File struct {
					Path string `yaml:"path"`
				} `yaml:"file"`
			} `yaml:"log"`
		}
		if err := yaml.Unmarshal([]byte(body), &cfg); err != nil {
			t.Fatal(err)
		}
		if cfg.DB.DSN != sqliteFileURI(filepath.Join(dir, "wivre.db"))+sqliteDSNParams ||
			cfg.Log.File.Path != filepath.Join(dir, "logs", "wivre.log") ||
			!strings.Contains(body, "# keep this comment") || !strings.Contains(body, "port: 19123") {
			t.Fatal("profile paths or edited settings lost")
		}
		moved, err := sql.Open("sqlite3", cfg.DB.DSN)
		if err != nil {
			t.Fatal(err)
		}
		defer moved.Close()
		var label string
		if err := moved.QueryRow("SELECT label FROM fixture").Scan(&label); err != nil || label != "committed in WAL" {
			t.Fatalf("committed row missing: %v", err)
		}
	}
	assertMoved(p.dir)
	writePortableFile(t, filepath.Join(p.dir, ownerSecretName), "new-owner")
	moved := filepath.Join(filepath.Dir(p.dir), "Moved #100%")
	if err := os.Rename(p.dir, moved); err != nil {
		t.Fatal(err)
	}
	p.dir = moved
	for range 2 {
		if err := fs.prepare(p); err != nil {
			t.Fatal(err)
		}
		assertMoved(moved)
	}
	if readPortableFile(t, filepath.Join(moved, ownerSecretName)) != "new-owner" ||
		readPortableFile(t, filepath.Join(p.legacy, ownerSecretName)) != "fixture-owner" {
		t.Fatal("a later launch merged or modified the legacy profile")
	}
}

func TestPortableMigrationPreservesExternalConnections(t *testing.T) {
	for _, dialect := range []string{"mysql", "postgres", "sqlite3"} {
		t.Run(dialect, func(t *testing.T) {
			fs, p := portableFixture(t)
			dsn := "fixture-connection"
			if dialect == "sqlite3" {
				external := filepath.Join(p.legacy+"-other", "custom.db")
				writePortableFile(t, external, "external")
				dsn = sqliteDSN(external)
			}
			config := "db:\n  dialect: " + dialect + "\n  dsn: " + dsn + "\nlog:\n  file:\n    path: custom.log\n"
			writePortableFile(t, filepath.Join(p.legacy, "config.yml"), config)
			if err := fs.prepare(p); err != nil {
				t.Fatal(err)
			}
			if readPortableFile(t, filepath.Join(p.dir, "config.yml")) != config {
				t.Fatal("custom settings changed")
			}
		})
	}
}

func TestPortableMissingExternalDatabaseKeepsWorkspaceIdentity(t *testing.T) {
	fs, p := portableFixture(t)
	external := filepath.Join(p.legacy+"-other", "custom.db")
	config := "db:\n  dialect: sqlite3\n  dsn: " + sqliteDSN(external) + "\n"
	writePortableFile(t, external, "original database")
	writePortableFile(t, filepath.Join(p.dir, "config.yml"), config)
	writePortableFile(t, ownerSecretPath(p.dir), "workspace owner")
	if err := fs.prepare(p); err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(external); err != nil {
		t.Fatal(err)
	}
	if err := fs.prepare(p); !errors.Is(err, errMissingDatabase) {
		t.Fatalf("missing external database accepted: %v", err)
	}
	if readPortableFile(t, ownerSecretPath(p.dir)) != "workspace owner" || readPortableFile(t, filepath.Join(p.dir, "config.yml")) != config {
		t.Fatal("existing identity or settings changed")
	}
	if _, err := os.Stat(external); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("unexpected replacement database")
	}
}

func TestPortableMigrationFailureLeavesOriginalAndNoPartialWorkspace(t *testing.T) {
	for _, scenario := range []string{"busy-db", "busy-webview", "missing-db", "orphan-wal", "broken-config", "unwritable", "unsafe", "publish"} {
		t.Run(scenario, func(t *testing.T) {
			fs, p := portableFixture(t)
			writePortableFile(t, filepath.Join(p.legacy, ownerSecretName), "original")
			if scenario != "missing-db" && scenario != "orphan-wal" {
				writePortableFile(t, filepath.Join(p.legacy, "wivre.db"), "original-db")
			}
			switch scenario {
			case "busy-db", "busy-webview":
				block := filepath.Join(p.legacy, "wivre.db")
				if scenario == "busy-webview" {
					block = filepath.Join(p.legacyBrowser, "locked-file")
					writePortableFile(t, block, "browser")
				}
				fs.openStopped = func(path string) (*os.File, error) {
					if path == block {
						return nil, os.ErrPermission
					}
					return os.Open(path)
				}
			case "orphan-wal":
				writePortableFile(t, filepath.Join(p.legacy, "wivre.db-wal"), "orphan")
			case "broken-config":
				writePortableFile(t, filepath.Join(p.legacy, "config.yml"), "db: [private-value")
			case "unwritable":
				fs.mkdir = func(string) error { return os.ErrPermission }
			case "unsafe":
				fs.reparse = func(info os.FileInfo) bool { return info.Name() == ownerSecretName }
			case "publish":
				fs.publish = func(string, string, bool) error { return os.ErrPermission }
			}
			if err := fs.prepare(p); err == nil || strings.Contains(err.Error(), "private-value") {
				t.Fatalf("unexpected error: %v", err)
			}
			if readPortableFile(t, ownerSecretPath(p.legacy)) != "original" {
				t.Fatal("changed source")
			}
			if files, err := os.ReadDir(filepath.Dir(p.dir)); err != nil || len(files) != 0 {
				t.Fatalf("partial import remains: %v, %v", files, err)
			}
		})
	}
}

func TestPortableMigrationRefusesConflictsAndLinks(t *testing.T) {
	fs, p := portableFixture(t)
	writePortableFile(t, filepath.Join(p.legacy, "wivre.db"), "original")
	conflict := filepath.Join(p.dir, "unrelated.txt")
	writePortableFile(t, conflict, "untouched")
	if err := fs.prepare(p); !errors.Is(err, errProfileConflict) || readPortableFile(t, conflict) != "untouched" {
		t.Fatalf("destination conflict: %v", err)
	}
	if err := os.Remove(conflict); err != nil {
		t.Fatal(err)
	}
	if err := os.Symlink(filepath.Dir(p.dir), filepath.Join(p.legacy, "cycle")); err != nil {
		t.Skipf("cannot create a symlink on this host: %v", err)
	}
	if err := fs.prepare(p); !errors.Is(err, errUnsafeProfile) {
		t.Fatalf("recursive link accepted: %v", err)
	}
	if entries, err := os.ReadDir(p.dir); err != nil || len(entries) != 0 {
		t.Fatal("a rejected copy populated the target")
	}
}

func TestPortableMigrationRejectsDirectoryAliasesAndStaleRestores(t *testing.T) {
	fs, p := portableFixture(t)
	nested := filepath.Join(p.legacy, ".stage")
	if err := os.MkdirAll(nested, 0o700); err != nil {
		t.Fatal(err)
	}
	if err := fs.copyTree(p.legacy, nested, nil, ""); !errors.Is(err, errUnsafeProfile) {
		t.Fatalf("accepted a destination inside the source: %v", err)
	}
	if err := os.Remove(nested); err != nil {
		t.Fatal(err)
	}
	if err := fs.prepare(p); err != nil {
		t.Fatal(err)
	}
	writePortableFile(t, filepath.Join(p.legacy, "wivre.db"), "fixture-db")
	writePortableFile(t, filepath.Join(p.dir, "config.yml"), configYAML(p.legacy))
	if err := fs.prepare(p); !errors.Is(err, errMissingDatabase) {
		t.Fatalf("opened a stale reference to the original database: %v", err)
	}
	writePortableFile(t, filepath.Join(p.dir, "wivre.db"), "restored")
	if err := fs.prepare(p); err != nil {
		t.Fatal(err)
	}
	if cfg, err := readDBConfig(filepath.Join(p.dir, "config.yml")); err != nil || cfg.DSN != sqliteDSN(filepath.Join(p.dir, "wivre.db")) {
		t.Fatalf("restored database was not selected: %v", err)
	}
}

func TestPortableMigrationCustomLocalSQLiteAndSharedAppData(t *testing.T) {
	fs, p := portableFixture(t)
	p.legacyBrowser = filepath.Join(p.legacy, "WebView2")
	writePortableFile(t, filepath.Join(p.legacyBrowser, "test-browser-file"), "browser")
	custom := filepath.Join("custom", "tenant.db")
	writePortableFile(t, filepath.Join(p.legacy, custom), "fixture-db")
	const options = "?mode=rw&cache=private"
	dsn := sqliteFileURI(filepath.Join(p.legacy, custom)) + options
	writePortableFile(t, filepath.Join(p.legacy, "config.yml"), "db:\n  dialect: sqlite3\n  dsn: "+dsn+"\n")
	if err := fs.prepare(p); err != nil {
		t.Fatal(err)
	}
	cfg, err := readDBConfig(filepath.Join(p.dir, "config.yml"))
	if err != nil || cfg.DSN != sqliteFileURI(filepath.Join(p.dir, custom))+options {
		t.Fatalf("custom SQLite path or query options lost: %v", err)
	}
	if _, err := os.Stat(filepath.Join(p.dir, "WebView2")); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("copied the browser profile twice")
	}
	if readPortableFile(t, filepath.Join(p.dir, "cache", "WebView2", "test-browser-file")) != "browser" {
		t.Fatal("browser profile missing")
	}
}
