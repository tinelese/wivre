package mobile

import (
	"encoding/json"
	"errors"
	"io"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestDeviceGateway(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	t.Setenv("HOME", dir)
	listen, err := net.Listen("tcp4", Loopback+":0")
	if err != nil {
		t.Fatal(err)
	}
	defer listen.Close()
	port := listen.Addr().(*net.TCPAddr).Port
	base := "http://" + Loopback + ":" + strconv.Itoa(port)
	if g, err := New(dir, port, "zh"); g != nil || !errors.Is(err, syscall.EADDRINUSE) {
		t.Fatalf("busy port must not open another service: %v", err)
	}
	if err = listen.Close(); err != nil {
		t.Fatal(err)
	}
	client := &http.Client{Timeout: 10 * time.Second, Transport: &http.Transport{DisableKeepAlives: true}}
	read := func(path string, status int) string {
		t.Helper()
		res, err := client.Get(base + path)
		if err != nil {
			t.Fatal("local request failed")
		}
		defer res.Body.Close()
		if res.StatusCode != status {
			t.Fatalf("status %d want %d", res.StatusCode, status)
		}
		data, err := io.ReadAll(res.Body)
		if err != nil {
			t.Fatal("body")
		}
		return string(data)
	}
	databasePath := filepath.Join(dir, "wivre.db")
	if info, err := os.Stat(databasePath); err != nil || !info.Mode().IsRegular() {
		t.Fatal("device database not created in the private directory")
	}
	secretPath := filepath.Join(dir, "owner.secret")
	info, err := os.Stat(secretPath)
	if err != nil || info.Mode().Perm()&0077 != 0 {
		t.Fatal("device secret not private")
	}
	var id string
	for i := 0; i < 2; i++ {
		g, err := New(dir, port, "zh")
		if err != nil {
			t.Fatal(err)
		}
		func() {
			defer func() {
				if err := g.Close(); err != nil {
					t.Error(err)
				}
			}()
			if !strings.Contains(read("/admin/system/status", 200), "\"isInitialized\":true") {
				t.Fatal("uninitialized gateway")
			}
			var meta struct{ InstanceID string }
			if err := json.Unmarshal([]byte(read("/meta/wivre.json", 200)), &meta); err != nil || meta.InstanceID == "" {
				t.Fatal("no identity")
			}
			if i > 0 && id != meta.InstanceID {
				t.Fatal("identity changed on restart")
			}
			id = meta.InstanceID
			path, err := g.Open()
			if err != nil || !strings.HasPrefix(path, "/admin/desktop-login?code=") {
				t.Fatalf("login: %v", err)
			}
			if !strings.Contains(read(path, 200), "device_session") {
				t.Error("missing session marker")
			}
			read(path, 404)
			read("/v1/models", 401)
			if i == 1 {
				if err := os.Remove(secretPath); err != nil {
					t.Fatal(err)
				}
				entry, err := g.Open()
				if err != nil || entry != "/sign-in" {
					t.Error("missing credential must require interactive sign-in")
				}
				if _, err := os.Stat(secretPath); !errors.Is(err, os.ErrNotExist) {
					t.Error("credential replaced")
				}
			}
		}()
		if res, err := client.Get(base + "/meta/wivre.json"); err == nil {
			res.Body.Close()
			t.Fatal("listener still active")
		}
	}
}
