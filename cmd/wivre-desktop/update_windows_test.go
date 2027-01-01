//go:build windows && amd64

package main

import (
	"context"
	"crypto/sha256"
	"errors"
	"io"
	"os"
	"path/filepath"
	"slices"
	"testing"
	"time"
)

func writeTestImage(t *testing.T, dir, name, content string) updateImage {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
		t.Fatal(err)
	}
	return updateImage{path, sha256.Sum256([]byte(content))}
}

func TestWindowsDesktopUpdatePaths(t *testing.T) {
	dir := filepath.Join(t.TempDir(), "更新 & Wivre (local)")
	if err := os.MkdirAll(dir, 0o700); err != nil {
		t.Fatal(err)
	}
	target := writeTestImage(t, dir, "Wivre.exe", "installed")
	stage := writeTestImage(t, dir, ".wivre-update-123.exe", "staged")
	if !updateSiblings(target.path, stage.path) {
		t.Fatalf("portable installation rejected: valid target %v, valid helper %v, helper name %v", validUpdatePath(target.path), validUpdatePath(stage.path), updateHelperName.MatchString(filepath.Base(stage.path)))
	}
	for _, image := range []updateImage{
		writeTestImage(t, dir, "helper.exe", "other"),
		writeTestImage(t, dir, ".wivre-update-1.exe.bak", "other"),
		writeTestImage(t, t.TempDir(), ".wivre-update-1.exe", "other"),
	} {
		if updateSiblings(target.path, image.path) {
			t.Fatalf("untrusted helper: %s", image.path)
		}
	}
	if updateSiblings(stage.path, target.path) || updateSiblings(target.path, stage.path+":stream") || validUpdatePath("Wivre.exe") {
		t.Fatal("accepted invalid update targets")
	}
	pin, err := stage.verified()
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(stage.path, []byte("changed"), 0o600); err == nil {
		t.Fatal("write permitted during verified launch")
	}
	if err := pin.Close(); err != nil {
		t.Fatal(err)
	}
	writeTestImage(t, dir, filepath.Base(stage.path), "changed")
	if f, err := stage.verified(); err == nil {
		f.Close()
		t.Fatal("accepted changes to staged bytes")
	}
	if _, err := launchDesktopImage(t.Context(), stage, updateHelper); err == nil || !errors.Is(err, errDesktopImageChanged) {
		t.Fatalf("tamper was not rejected before launch: %v", err)
	}
}

func TestWindowsDesktopReplaceAndRollback(t *testing.T) {
	for _, tc := range []struct {
		name       string
		expected   string
		launches   []string
		keepBackup bool
	}{
		{"installed", "new", []string{updateResumed}, false},
		{"failed start", "old", []string{updateResumed, updateRestored}, false},
		{"unconfirmed", "new", []string{updateResumed}, true},
		{"tampered", "old", []string{updateRestored}, false},
		{"failed restore", "new", []string{updateResumed}, true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			dir := t.TempDir()
			data := filepath.Join(dir, "data")
			if err := os.Mkdir(data, 0o700); err != nil {
				t.Fatal(err)
			}
			profile := writeTestImage(t, data, "wivre.db", "user-data")
			uninstaller := writeTestImage(t, dir, "Uninstall.exe", "installed")
			original := writeTestImage(t, dir, "Wivre.exe", "old")
			backup, err := snapshotDesktopImage(original.path, ".wivre-restore-*.tmp")
			if err != nil {
				t.Fatal(err)
			}
			next := writeTestImage(t, dir, ".wivre-next-123.tmp", "new")
			if tc.name == "tampered" {
				writeTestImage(t, dir, filepath.Base(next.path), "other")
			}
			var launches []string
			// Use test data and a fake launcher. No downloaded file is executed.
			start := func(image updateImage, mode string) error {
				launches = append(launches, mode)
				if image.path != original.path {
					t.Fatalf("relaunch outside original path %s", image.path)
				}
				f, err := image.verified()
				if err != nil {
					t.Fatal(err)
				}
				_ = f.Close()
				if mode == updateResumed {
					switch tc.name {
					case "failed restore":
						writeTestImage(t, dir, filepath.Base(backup.path), "changed")
						return errors.New("failed")
					case "failed start":
						return errors.New("failed")
					case "unconfirmed":
						return errUpdatePending
					}
				}
				return nil
			}
			keep, err := activateDesktopImage(original.path, backup, next, start)
			if (err == nil) != (tc.name == "installed") || keep != tc.keepBackup || !slices.Equal(launches, tc.launches) {
				t.Fatalf("keep=%v launches=%v err=%v", keep, launches, err)
			}
			for path, want := range map[string]string{original.path: tc.expected, profile.path: "user-data", uninstaller.path: "installed"} {
				got, err := os.ReadFile(path)
				if err != nil || string(got) != want {
					t.Fatalf("%s got %q want %q: %v", path, got, want, err)
				}
			}
		})
	}
}

// A private inherited event reports preparation and an anonymous pipe
// carries explicit approval. Exercise both with the existing Go test image.
func TestWindowsDesktopHandoff(t *testing.T) {
	if len(os.Args) >= 3 && os.Args[len(os.Args)-2] == "--update-test-child" {
		if err := signalDesktopReady(os.Args[len(os.Args)-1]); err != nil {
			t.Fatal(err)
		}
		var b [1]byte
		if _, err := io.ReadFull(os.Stdin, b[:]); err != nil || b[0] != 1 {
			t.Fatal("invalid commit")
		}
		if err := os.WriteFile(os.Getenv("WIVRE_TEST_HANDOFF"), b[:], 0o600); err != nil {
			t.Fatal(err)
		}
		return
	}
	marker := filepath.Join(t.TempDir(), "approved")
	t.Setenv("WIVRE_TEST_HANDOFF", marker)
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	source, err := os.Open(exe)
	if err != nil {
		t.Fatal(err)
	}
	sum, err := copyAndHashDesktop(io.Discard, source)
	_ = source.Close()
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 45*time.Second)
	defer cancel()
	pipe, err := launchDesktopImage(ctx, updateImage{exe, sum}, "-test.run=^TestWindowsDesktopHandoff$", "--", "--update-test-child")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(marker); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("committed before approval")
	}
	if _, err := pipe.Write([]byte{1}); err != nil {
		t.Fatal(err)
	}
	_ = pipe.Close()
	for {
		if data, err := os.ReadFile(marker); err == nil && slices.Equal(data, []byte{1}) {
			return
		}
		select {
		case <-ctx.Done():
			t.Fatal("approval did not reach helper")
		case <-time.After(20 * time.Millisecond):
		}
	}
}
