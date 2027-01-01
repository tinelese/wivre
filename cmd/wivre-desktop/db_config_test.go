package main

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/go-sql-driver/mysql"
)

func TestDBConfigRoundTripKeepsOtherKeys(t *testing.T) {
	dir := t.TempDir()
	path, err := ensureConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := readDBConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if cfg.Dialect != "sqlite3" || !strings.Contains(cfg.DSN, "wivre.db") {
		t.Fatalf("generated db config = %+v", cfg)
	}

	mysql := dbConfig{Dialect: "mysql", DSN: "root:p@ss#1@tcp(127.0.0.1:3306)/axonhub?parseTime=True"}
	if err := writeDBConfig(path, mysql); err != nil {
		t.Fatal(err)
	}
	got, err := readDBConfig(path)
	if err != nil {
		t.Fatal(err)
	}
	if got != mysql {
		t.Fatalf("read back %+v, want %+v", got, mysql)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, kept := range []string{"host: " + desktopHost, "port: 18090", "output: file"} {
		if !strings.Contains(string(data), kept) {
			t.Fatalf("config lost %q:\n%s", kept, data)
		}
	}
	info, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	if !info.Mode().IsRegular() {
		t.Fatalf("replacement config is not a regular file: %v", info.Mode())
	}
	if runtime.GOOS == "windows" {
		// Go reports the Windows read-only attribute as 0444 or 0666.
		// Exercise the owner's actual access to the replaced file.
		f, err := os.OpenFile(path, os.O_RDWR, 0)
		if err != nil {
			t.Fatal(err)
		}
		if err := f.Close(); err != nil {
			t.Fatal(err)
		}
	} else if info.Mode().Perm() != 0o600 {
		t.Fatalf("config mode = %o, want 600", info.Mode().Perm())
	}
}

func TestWriteDesktopSettingsUpdatesPort(t *testing.T) {
	dir := t.TempDir()
	path, err := ensureConfig(dir)
	if err != nil {
		t.Fatal(err)
	}
	want := desktopSettings{
		Port: 19090,
		DB:   dbConfig{Dialect: "postgres", DSN: "postgres://u:p@h/axonhub"},
	}
	if err := writeDesktopSettings(path, want); err != nil {
		t.Fatal(err)
	}
	got, err := readDesktopSettings(path)
	if err != nil {
		t.Fatal(err)
	}
	if got != want {
		t.Fatalf("settings = %+v, want %+v", got, want)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(data), "port: 19090") || strings.Contains(string(data), "port: \"19090\"") {
		t.Fatalf("port was not written as an integer:\n%s", data)
	}
	if !strings.Contains(string(data), "host: "+desktopHost) || !strings.Contains(string(data), "output: file") {
		t.Fatalf("other keys lost:\n%s", data)
	}
	if err := writeDesktopSettings(path, desktopSettings{Port: 0, DB: want.DB}); err == nil {
		t.Fatal("port 0 was written")
	}
}

func TestLegacyDesktopSettingsNeverPersistLAN(t *testing.T) {
	for _, onlyDB := range []bool{false, true} {
		path := filepath.Join(t.TempDir(), "config.yml")
		if err := os.WriteFile(path, []byte("server:\n  host: 0.0.0.0\n  port: 19090\n# keep my settings\n"), 0o600); err != nil {
			t.Fatal(err)
		}
		settings, err := readDesktopSettings(path)
		if err != nil || settings.Port != 19090 {
			t.Fatalf("legacy settings: %+v, %v", settings, err)
		}
		if onlyDB {
			err = writeDBConfig(path, settings.DB)
		} else {
			err = writeDesktopSettings(path, settings)
		}
		if err != nil {
			t.Fatal(err)
		}
		data, err := os.ReadFile(path)
		if err != nil || !strings.Contains(string(data), "host: "+desktopHost) || strings.Contains(string(data), desktopLANHost) ||
			!strings.Contains(string(data), "port: 19090") || !strings.Contains(string(data), "# keep my settings") {
			t.Fatalf("unexpected migrated settings: %s %v", data, err)
		}
	}
}

func TestPanelHostMigratesLegacyWildcardOnly(t *testing.T) {
	for _, host := range []string{"127.0.0.1", "::1", "localhost", desktopLANHost} {
		if !loopbackHost(panelHost(host)) {
			t.Errorf("%q refused", host)
		}
	}
	for _, host := range []string{"", "192.168.1.5", "::", "example.com"} {
		if loopbackHost(panelHost(host)) {
			t.Errorf("%q allowed", host)
		}
	}
}

func TestWriteDBConfigAddsMissingSection(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yml")
	if err := os.WriteFile(path, []byte("# mine\nserver:\n  port: 1\ndb: off\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	want := dbConfig{Dialect: "postgres", DSN: "postgres://u:p@h/axonhub"}
	if err := writeDBConfig(path, want); err != nil {
		t.Fatal(err)
	}
	if got, err := readDBConfig(path); err != nil || got != want {
		t.Fatalf("read back %+v, %v", got, err)
	}
	data, _ := os.ReadFile(path)
	if !strings.Contains(string(data), "# mine") || !strings.Contains(string(data), "port: 1") {
		t.Fatalf("other content lost:\n%s", data)
	}
}

func TestDBKindIndex(t *testing.T) {
	for dialect, want := range map[string]int{"sqlite3": 0, "sqlite": 0, "": 0, "MySQL": 1, "tidb": 1, "pgx": 2, "postgresql": 2} {
		if got := dbKindIndex(dialect); got != want {
			t.Fatalf("dbKindIndex(%q) = %d, want %d", dialect, got, want)
		}
	}
}

func TestPingDB(t *testing.T) {
	ok := dbConfig{Dialect: "sqlite3", DSN: sqliteDSN(filepath.Join(t.TempDir(), "x.db"))}
	if err := pingDB(t.Context(), ok); err != nil {
		t.Fatal(err)
	}
	if err := pingDB(t.Context(), dbConfig{Dialect: "mysql", DSN: "  "}); err == nil {
		t.Fatal("an empty DSN must fail")
	}
}

func TestReadDesktopSettingsLoosePort(t *testing.T) {
	dir := t.TempDir()
	for body, want := range map[string]int{
		"server:\n  port: \"19090\"\n": 19090,
		"server:\n  port: 19090\n":     19090,
		"server:\n  port: nope\n":      desktopPort,
		"db:\n  dialect: mysql\n":      desktopPort,
	} {
		path := filepath.Join(dir, "config.yml")
		if err := os.WriteFile(path, []byte(body), 0o600); err != nil {
			t.Fatal(err)
		}
		got, err := readDesktopSettings(path)
		if err != nil {
			t.Fatalf("%q: %v", body, err)
		}
		if got.Port != want {
			t.Fatalf("%q: port = %d, want %d", body, got.Port, want)
		}
	}
}

type trayStateError string

func (e trayStateError) Error() string    { return "private connection value" }
func (e trayStateError) SQLState() string { return string(e) }

func TestWivreTrayDatabaseErrorsOmitConnectionData(t *testing.T) {
	for _, sample := range []struct {
		driver string
		cause  error
		want   string
	}{
		{"mysql", &mysql.MySQLError{Number: 1045, Message: "private"}, formDBAccess},
		{"mysql", &mysql.MySQLError{Number: 1049, Message: "private"}, formDBName},
		{"postgres", trayStateError("28P01"), formDBAccess},
		{"postgres", trayStateError("3D000"), formDBName},
		{"postgres", &net.OpError{Err: errors.New("private")}, formDBNetwork},
		{"mysql", context.DeadlineExceeded, formDBTimeout},
		{"postgres", errors.New("private"), formDBConnect},
		{"sqlite3", errors.New("private"), formDBFile},
	} {
		result := databasePingError(sample.driver, fmt.Errorf("private DSN: %w", sample.cause))
		if result == nil || result.Error() != sample.want || errors.Unwrap(result) != nil {
			t.Errorf("unexpected %s failure classification", sample.driver)
		}
	}
}
