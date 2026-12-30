package main

import (
	"fmt"
	"net"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The hosted storage job has already booted Wivre on each server and
// verified its retained history. Reopen the same temporary databases via
// the tray's parser, ping, generation check and atomic settings writer.
func TestWivreTrayStorageEngines(t *testing.T) {
	out := os.Getenv("WIVRE_ENGINE_REPORT")
	if out == "" {
		t.Skip("only the hosted disposable SQL job supplies these databases")
	}
	password := os.Getenv("WIVRE_FIXTURE_PASS")
	if os.Getenv("RUNNER_ENVIRONMENT") != "github-hosted" || !regexp.MustCompile(`^[a-f0-9]{32}$`).MatchString(password) {
		t.Fatal("expected hosted SQL fixtures")
	}

	s := settingsShell(t)
	s.openSettings()
	sqlite := s.formConfig()
	if sqlite.Dialect != "sqlite3" || !strings.HasPrefix(sqlite.DSN, "file:") {
		t.Fatal("expected private SQLite settings")
	}
	for _, driver := range []string{"mysql", "postgres", "sqlite3"} {
		s.changeDatabase(dbKindIndex(driver))
		want := sqlite
		if driver != "sqlite3" {
			addr := os.Getenv("WIVRE_TEST_" + strings.ToUpper(driver))
			host, port, err := net.SplitHostPort(addr)
			if err != nil || host != "127.0.0.1" || !regexp.MustCompile(`^[0-9]{1,5}$`).MatchString(port) {
				t.Fatal("expected a disposable local SQL port")
			}
			if s.form.dsn != "" || s.form.showDSN {
				t.Fatal("driver switch inherited a setting from the saved database")
			}
			want.Dialect = driver
			if driver == "mysql" {
				want.DSN = fmt.Sprintf("wivre_test:%s@tcp(%s)/wivre_fixture?parseTime=true&charset=utf8mb4", password, addr)
			} else {
				want.DSN = fmt.Sprintf("postgres://wivre_test:%s@%s/wivre_fixture?sslmode=disable", password, addr)
			}
			s.form.dsn = want.DSN
			s.formEdited()
		}
		cfg := s.formConfig()
		if cfg != want {
			t.Fatalf("%s has the wrong DSN", driver)
		}
		if err := pingDB(t.Context(), cfg); err != nil {
			t.Fatalf("tray could not open the %s fixture", driver)
		}
		s.form.seq++
		s.form.busy = true
		values := desktopSettings{Port: desktopPort, DB: cfg}
		if !s.finishDatabaseTest(s.form.seq, true, values, nil) {
			t.Fatalf("could not save %s", driver)
		}
		s.closeSettings()
		s.openSettings()
		if s.formConfig() != want || s.form.showDSN || s.form.busy || pingDB(t.Context(), s.formConfig()) != nil {
			t.Fatalf("%s did not survive a settings reload", driver)
		}
		t.Logf("PASS %s selected, tested, saved, reopened and tested again", driver)
	}
	report := []byte(`{"selected":["mysql","postgres","sqlite3"],"pings":6,"reloads":3,"settings":"temporary"}`)
	if err := os.WriteFile(filepath.Join(out, "tray-engines.json"), report, 0600); err != nil {
		t.Fatal("cannot save tray results")
	}
}
