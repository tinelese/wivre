package xfile

import (
	"errors"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestPrivateFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "文件.txt")
	if err := WritePrivate(path, []byte("test")); err != nil {
		t.Fatal(err)
	}
	if err := WritePrivate(path, []byte("new")); err == nil {
		t.Fatal("file was overwritten")
	}
	if _, err := ReadPrivate(path, 3); !errors.Is(err, errNotPrivate) {
		t.Fatalf("size guard %v", err)
	}
	if data, err := ReadPrivate(path, 4); err != nil || string(data) != "test" {
		t.Fatalf("private read %v", err)
	}
	if runtime.GOOS == "windows" {
		return
	}
	link := filepath.Join(dir, "link")
	if err := os.Symlink(path, link); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadPrivate(link, 4); !errors.Is(err, errNotPrivate) {
		t.Fatal("accepted a symlink")
	}
	if err := os.Chmod(path, 0644); err != nil {
		t.Fatal(err)
	}
	if _, err := ReadPrivate(path, 4); !errors.Is(err, errNotPrivate) {
		t.Fatal("accepted a shared file")
	}
}
