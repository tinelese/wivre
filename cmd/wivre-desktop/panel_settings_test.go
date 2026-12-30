package main

import (
	"errors"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

func settingsShell(t *testing.T) *shell {
	t.Helper()
	path, err := ensureConfig(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	s := newShell("http://127.0.0.1:9", desktopSession{})
	s.configPath = path
	return s
}

func TestOpenSettingsReadsConfig(t *testing.T) {
	s := settingsShell(t)
	if err := writeDBConfig(s.configPath, dbConfig{Dialect: "tidb", DSN: "root@tcp(db:4000)/axonhub"}); err != nil {
		t.Fatal(err)
	}
	s.form.seq = 4
	s.openSettings()
	if s.page != pageSettings || s.form.kind != 1 || s.form.dsn != "root@tcp(db:4000)/axonhub" || s.form.port != strconv.Itoa(desktopPort) || s.form.status != "" || s.form.seq != 5 {
		t.Fatalf("form = %+v, page = %v", s.form, s.page)
	}
	s.closeSettings()
	if s.page != pageOverview || s.form.seq != 6 {
		t.Fatalf("leaving settings must invalidate a pending save, page = %v seq = %d", s.page, s.form.seq)
	}
	s.openSettings()
	if s.form.seq != 7 {
		t.Fatalf("reopening settings reset seq to %d", s.form.seq)
	}
}

func TestFormConfig(t *testing.T) {
	s := settingsShell(t)
	s.form = settingsForm{kind: 1, dsn: "  u:p@tcp(h:3306)/axonhub  "}
	if got := s.formConfig(); got != (dbConfig{Dialect: "mysql", DSN: "u:p@tcp(h:3306)/axonhub"}) {
		t.Fatalf("mysql = %+v", got)
	}
	s.form = settingsForm{kind: 0}
	want := sqliteDSN(filepath.Join(filepath.Dir(s.configPath), "wivre.db"))
	if got := s.formConfig(); got.Dialect != "sqlite3" || got.DSN != want {
		t.Fatalf("empty sqlite = %+v, want dsn %q", got, want)
	}
	s.form = settingsForm{kind: 2}
	if got := s.formConfig(); got.DSN != "" {
		t.Fatalf("empty postgres must stay empty for the ping to reject, got %+v", got)
	}
}

func TestStartOfflineStaysOnSettings(t *testing.T) {
	s := settingsShell(t)
	s.startOffline(errors.New("connect to the MySQL database: dial tcp 127.0.0.1:3306: connection refused"))
	if !s.offline || s.page != pageSettings || !strings.Contains(s.startErr, "connection refused") {
		t.Fatalf("offline shell = %+v", s)
	}
	s.closeSettings()
	if s.page != pageSettings {
		t.Fatal("an offline panel has no overview to go back to")
	}
	s.openNext("gid://axonhub/Project/1", adminNextPath)
	if s.loadErr != "" {
		t.Fatalf("an offline panel must not try to open admin, loadErr = %q", s.loadErr)
	}
}

func TestFormEditedDropsPendingResult(t *testing.T) {
	s := settingsShell(t)
	s.form = settingsForm{busy: true, status: "Connecting…", seq: 3}
	s.formEdited()
	if s.form.busy || s.form.status != "" || s.form.seq != 4 {
		t.Fatalf("form = %+v", s.form)
	}
}

func TestParseListenPort(t *testing.T) {
	if got, err := parseListenPort(" 19090 "); err != nil || got != 19090 {
		t.Fatalf("port = %d, %v", got, err)
	}
	if got, err := parseListenPort(""); err != nil || got != desktopPort {
		t.Fatalf("blank port = %d, %v", got, err)
	}
	if _, err := parseListenPort("0"); err == nil || err.Error() != formPortInvalid {
		t.Fatal(err)
	}
	if _, err := parseListenPort("nope"); err == nil {
		t.Fatal("a non-numeric port was accepted")
	}
}

func TestWivreDatabaseDraftIsolation(t *testing.T) {
	s := settingsShell(t)
	s.openSettings()
	initial := s.formConfig()
	if initial.Dialect != "sqlite3" || !strings.HasPrefix(initial.DSN, "file:") {
		t.Fatalf("expected desktop SQLite configuration")
	}
	s.form.showDSN, s.form.busy, s.form.status = true, true, formConnecting
	old := s.form.seq
	s.changeDatabase(1)
	if s.formConfig() != (dbConfig{Dialect: "mysql"}) || s.form.showDSN || s.form.busy || s.form.status != "" {
		t.Fatal("an SQLite draft or its connection state leaked into MySQL")
	}
	s.testDatabase(true)
	if s.form.busy || s.form.status != formDSNEmpty {
		t.Fatal("blank server connection should fail before pinging")
	}
	const my = "demo@tcp(localhost:3306)/fixture"
	const pg = "postgres://demo@localhost/fixture"
	s.form.dsn = my
	s.changeDatabase(2)
	if s.formConfig() != (dbConfig{Dialect: "postgres"}) {
		t.Fatal("MySQL draft was shown as a PostgreSQL URL")
	}
	s.form.dsn = pg
	s.changeDatabase(0)
	if s.formConfig() != initial {
		t.Fatal("SQLite path was lost")
	}
	s.form.busy = true
	if s.finishDatabaseTest(old, true, desktopSettings{DB: dbConfig{Dialect: "mysql", DSN: my}}, nil) || !s.form.busy {
		t.Fatal("a stale save affected a newer test")
	}
	s.changeDatabase(2)
	if s.form.dsn != pg {
		t.Fatal("lost PostgreSQL draft")
	}
	s.changeDatabase(1)
	if s.form.dsn != my {
		t.Fatal("lost MySQL draft")
	}
	s.closeSettings()
	s.openSettings()
	if s.formConfig() != initial {
		t.Fatal("unconfirmed changes were persisted")
	}
	s.changeDatabase(1)
	if s.form.dsn != "" {
		t.Fatal("a server connection survived discard")
	}
}

func TestWivreDesktopDriverBoundaries(t *testing.T) {
	fixtures := []dbConfig{
		{"sqlite3", `file:C:\Users\fixture\wivre.db?cache=shared`},
		{"mysql", "test:demo@tcp(127.0.0.1:3306)/wivre?parseTime=true"},
		{"postgres", "postgresql://test:demo@127.0.0.1/wivre"},
	}
	for _, driver := range fixtures {
		for _, sample := range fixtures {
			err := validateDesktopDSN(dbConfig{Dialect: driver.Dialect, DSN: sample.DSN})
			if (err == nil) != (driver.Dialect == sample.Dialect) {
				t.Fatalf("unexpected validation of %s data under %s", sample.Dialect, driver.Dialect)
			}
			if err != nil && strings.Contains(err.Error(), "demo") {
				t.Fatal("validation message exposed the supplied connection string")
			}
		}
	}
}
