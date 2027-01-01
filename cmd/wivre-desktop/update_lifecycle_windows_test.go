//go:build windows && amd64 && !wivre_native_test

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
	"strings"
	"testing"
	"time"

	"golang.org/x/sys/windows"

	"github.com/tinelese/wivre/internal/build"
)

const (
	lifecycleEnv    = "WIVRE_TEST_WINDOWS_UPDATE_LIFECYCLE"
	lifecycleDir    = "Wivre test & 更新"
	lifecycleHelper = ".wivre-update-123.exe"
)

// Only copies of this test binary run these roles. The separate tray test
// build owns its own TestMain. No production flag, server or UI is needed.
func TestMain(m *testing.M) {
	mode := os.Getenv(lifecycleEnv)
	if mode != "confirm" && mode != "exit" && mode != "cancel" && mode != "offline" && mode != "after-open" {
		os.Exit(m.Run())
	}
	dir, err := os.Getwd()
	exe, exeErr := os.Executable()
	if err != nil || exeErr != nil || len(os.Args) < 2 {
		os.Exit(2)
	}
	// The Windows runner can spell the same path using an 8.3 alias.
	here, dirErr := os.Stat(dir)
	imageDir, imageErr := os.Stat(filepath.Dir(exe))
	if dirErr != nil || imageErr != nil || !os.SameFile(here, imageDir) ||
		(filepath.Base(dir) != lifecycleDir && filepath.Base(filepath.Dir(exe)) != lifecycleDir) {
		os.Exit(2)
	}
	if err := runLifecycleChild(mode, exe); err != nil {
		_ = os.WriteFile("failure.txt", []byte(fmt.Sprintf("%s: %v", os.Args[1], err)), 0o600)
		os.Exit(1)
	}
	os.Exit(0)
}

// Record the bytes actually running, while the parent process is still alive.
// Exclusive creation also rejects a repeated attempt to launch the same role.
func lifecycleRecord(role, path string) error {
	source, err := os.Open(path)
	if err != nil {
		return err
	}
	defer source.Close()
	sum, err := copyAndHashDesktop(io.Discard, source)
	if err != nil {
		return err
	}
	proof, err := os.OpenFile(role+".txt", os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return err
	}
	defer proof.Close()
	_, err = fmt.Fprintf(proof, "%d %d %x\n", os.Getpid(), os.Getppid(), sum)
	return err
}

func runLifecycleChild(mode, exe string) error {
	switch os.Args[1] {
	case "--fixture-driver":
		if len(os.Args) != 3 || len(os.Args[2]) != 2*sha256.Size || filepath.Base(exe) != "Wivre.exe" {
			return errors.New("wrong driver")
		}
		var img updateImage
		img.path = filepath.Join(filepath.Dir(exe), lifecycleHelper)
		if n, err := hex.Decode(img.sum[:], []byte(os.Args[2])); err != nil || n != sha256.Size {
			return errors.New("bad fixture digest")
		}
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		// The Go test image lacks MyGo's packaged VERSIONINFO. Enter the
		// real process handoff using its pinned digest and a test-only role.
		tag := "v" + strings.TrimPrefix(build.Version, "v")
		pipe, err := launchDesktopImage(ctx, img, "--fixture-helper", tag, os.Args[2])
		if err != nil {
			return err
		}
		defer pipe.Close()
		for _, pattern := range []string{".wivre-next-*.tmp", ".wivre-restore-*.tmp"} {
			files, err := filepath.Glob(pattern)
			if err != nil || len(files) != 1 {
				return fmt.Errorf("helper signaled before preparing %s", pattern)
			}
		}
		if err := lifecycleRecord("driver", exe); err != nil {
			return err
		}
		if mode == "cancel" {
			_ = pipe.Close()
			removeStagedImage(img)
			if _, err := os.Stat(img.path); !errors.Is(err, os.ErrNotExist) {
				return errors.New("staged executable remained after cancellation")
			}
			return nil
		}
		_, err = pipe.Write([]byte{1})
		return err // Exiting here releases the live Wivre.exe image.
	case "--fixture-helper":
		if len(os.Args) != 5 || filepath.Base(exe) != lifecycleHelper {
			return errors.New("wrong helper")
		}
		if err := lifecycleRecord("helper", exe); err != nil {
			return err
		}
		err := applyDesktopUpdate(os.Args[2], os.Args[3], os.Args[4])
		if mode == "confirm" {
			return err
		}
		if err == nil {
			return fmt.Errorf("helper accepted an unconfirmed update in %s", mode)
		}
		if mode == "cancel" {
			return os.WriteFile("finished", []byte(mode), 0o600)
		}
		if mode == "offline" || mode == "after-open" {
			if !errors.Is(err, errUpdatePending) {
				return err
			}
			if mode == "offline" {
				return nil // The running desktop confirms the offline UI.
			}
			return os.WriteFile("finished", []byte(mode), 0o600)
		}
		// The production helper returns the failed start even after a
		// successful restoration. Require evidence from the recovery child.
		if _, statErr := os.Stat("restored.txt"); statErr != nil {
			return err
		}
		return nil
	case "--local":
		if len(os.Args) != 4 || filepath.Base(exe) != "Wivre.exe" {
			return errors.New("wrong restart path")
		}
		return lifecycleRestart(mode, exe)
	}
	return errors.New("unexpected lifecycle role")
}

func lifecycleRestart(mode, exe string) error {
	parent, helper, err := updateParent()
	if err != nil {
		return err
	}
	defer windows.CloseHandle(parent)
	if !updateSiblings(exe, helper) {
		return errors.New("unexpected restart parent")
	}
	switch os.Args[2] {
	case updateResumed:
		if err := lifecycleRecord("new", exe); err != nil {
			return err
		}
		if mode == "exit" {
			// Deliberately exit without signaling readiness.
			os.Exit(23)
		}
		if err := markDesktopDataUse(); err != nil {
			return err
		}
		if mode == "after-open" {
			os.Exit(24)
		}
		s := &shell{offline: mode == "offline"}
		s.desktopUpdateStarted()
		if s.updateCheck.recovery != s.offline {
			return errors.New("unexpected startup state")
		}
	case updateRestored:
		if mode != "exit" {
			return errors.New("unexpected rollback")
		}
		if err := lifecycleRecord("restored", exe); err != nil {
			return err
		}
		// A restored desktop also opens a settings window. Acknowledge
		// directly here to keep this test independent of an interactive UI.
		if err := signalDesktopReady(os.Args[3]); err != nil {
			return err
		}
	default:
		return errors.New("unexpected restart mode")
	}
	if status, err := windows.WaitForSingleObject(parent, 10000); err != nil || status != windows.WAIT_OBJECT_0 {
		return errors.New("helper did not finish after acknowledgement")
	}
	if mode == "confirm" || mode == "offline" {
		deadline := time.Now().Add(5 * time.Second)
		for {
			if _, err := os.Stat(helper); errors.Is(err, os.ErrNotExist) {
				break
			}
			if time.Now().After(deadline) {
				return errors.New("successful startup did not clean the helper")
			}
			time.Sleep(20 * time.Millisecond)
		}
	}
	return os.WriteFile("finished", []byte(mode), 0o600)
}

func lifecycleCopy(t *testing.T, dir, name string) updateImage {
	t.Helper()
	exe, err := os.Executable()
	if err != nil {
		t.Fatal(err)
	}
	in, err := os.Open(exe)
	if err != nil {
		t.Fatal(err)
	}
	defer in.Close()
	path := filepath.Join(dir, name)
	out, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o700)
	if err != nil {
		t.Fatal(err)
	}
	// Give the old copy a distinct digest without changing any code or
	// requiring a second build. The PE loader ignores the trailing label.
	var source io.Reader = in
	if name == "Wivre.exe" {
		source = io.MultiReader(in, strings.NewReader("\nWivre previous test image\n"))
	}
	sum, err := copyAndHashDesktop(out, source)
	if closeErr := out.Close(); closeErr != nil {
		t.Fatal(closeErr)
	}
	if err != nil {
		t.Fatal(err)
	}
	return updateImage{path, sum}
}

func TestWindowsDesktopUpdateLifecycle(t *testing.T) {
	for _, mode := range []string{"confirm", "exit", "cancel", "after-open", "offline"} {
		t.Run(mode, func(t *testing.T) {
			dir := filepath.Join(t.TempDir(), lifecycleDir)
			if err := os.MkdirAll(filepath.Join(dir, "data"), 0o700); err != nil {
				t.Fatal(err)
			}
			data := writeTestImage(t, dir, filepath.Join("data", "wivre.db"), "preserve this profile")
			original := lifecycleCopy(t, dir, "Wivre.exe")
			next := lifecycleCopy(t, dir, lifecycleHelper)
			if original.sum == next.sum {
				t.Fatal("fixture images must be distinct")
			}
			ctx, cancel := context.WithTimeout(t.Context(), 60*time.Second)
			defer cancel()
			cmd := exec.CommandContext(ctx, original.path, "--fixture-driver", hex.EncodeToString(next.sum[:]))
			cmd.Dir = dir
			cmd.Env = []string{lifecycleEnv + "=" + mode, "SYSTEMROOT=" + os.Getenv("SYSTEMROOT"),
				"TEMP=" + dir, "TMP=" + dir, "APPDATA=" + dir, "LOCALAPPDATA=" + dir, "USERPROFILE=" + dir, "HOME=" + dir}
			output, err := cmd.CombinedOutput()
			if err != nil {
				detail, _ := os.ReadFile(filepath.Join(dir, "failure.txt"))
				t.Fatalf("driver: %v %s %s", err, output, detail)
			}
			for {
				if data, err := os.ReadFile(filepath.Join(dir, "failure.txt")); err == nil {
					t.Fatalf("child: %s", data)
				}
				if data, err := os.ReadFile(filepath.Join(dir, "finished")); err == nil && string(data) == mode {
					break
				}
				select {
				case <-ctx.Done():
					t.Fatal("timed out waiting for the restarted desktop")
				case <-time.After(30 * time.Millisecond):
				}
			}
			check := func(role string, parent int, img updateImage) int {
				t.Helper()
				record, err := os.ReadFile(filepath.Join(dir, role+".txt"))
				if err != nil {
					t.Fatal(err)
				}
				var pid, ppid int
				var sum string
				if _, err := fmt.Sscanf(string(record), "%d %d %s", &pid, &ppid, &sum); err != nil || pid <= 0 || ppid != parent || sum != hex.EncodeToString(img.sum[:]) {
					t.Fatalf("wrong %s process or image: %q", role, record)
				}
				t.Logf("%s pid=%d parent=%d sha256=%s", role, pid, ppid, sum)
				return pid
			}
			driver := check("driver", os.Getpid(), original)
			if driver != cmd.Process.Pid {
				t.Fatal("driver was not the original process")
			}
			helper := check("helper", driver, next)
			finalPID, installed := helper, original
			if mode != "cancel" {
				finalPID = check("new", helper, next)
				installed = updateImage{original.path, next.sum}
			} else if _, err := os.Stat(filepath.Join(dir, "new.txt")); !errors.Is(err, os.ErrNotExist) {
				t.Fatal("a canceled update launched the new executable")
			}
			if mode == "exit" {
				finalPID = check("restored", helper, original)
				installed = original
			} else if _, err := os.Stat(filepath.Join(dir, "restored.txt")); !errors.Is(err, os.ErrNotExist) {
				t.Fatalf("unexpected recovery in %s", mode)
			}
			// The final marker precedes process exit by a few instructions.
			// Avoid racing TempDir cleanup against the executable's file lock.
			if h, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(finalPID)); err == nil {
				defer windows.CloseHandle(h)
				if status, err := windows.WaitForSingleObject(h, 5000); err != nil || status != windows.WAIT_OBJECT_0 {
					t.Fatal("test desktop did not exit")
				}
			} else if !errors.Is(err, windows.ERROR_INVALID_PARAMETER) {
				t.Fatal(err)
			}
			for _, img := range []updateImage{installed, data} {
				f, err := img.verified()
				if err != nil {
					t.Fatalf("unexpected final contents at %s: %v", img.path, err)
				}
				_ = f.Close()
			}
			if mode == "after-open" || mode == "offline" {
				backups, err := filepath.Glob(filepath.Join(dir, ".wivre-restore-*.tmp"))
				if err != nil || len(backups) != 1 {
					t.Fatalf("missing pre-update program: %v, %v", backups, err)
				}
				retained, err := (updateImage{backups[0], original.sum}).verified()
				if err != nil {
					t.Fatal(err)
				}
				_ = retained.Close()
				if err := os.Remove(backups[0]); err != nil {
					t.Fatal(err)
				}
			}
			if files, err := filepath.Glob(filepath.Join(dir, ".wivre-*.tmp")); err != nil || len(files) != 0 {
				t.Fatalf("unfinished update files: %v, %v", files, err)
			}
		})
	}
}
