package release

import (
	"crypto/rand"
	"os"
	"path/filepath"

	"golang.org/x/sys/windows"
)

// The default Go Windows sharing mode permits concurrent writes. Keep the
// archive exclusive between hashing the network bytes and reading the ZIP.
func newDesktopArchive(dir string) (*os.File, error) {
	path := filepath.Join(dir, ".wivre-download-"+rand.Text()+".zip")
	name, err := windows.UTF16PtrFromString(path)
	if err != nil {
		return nil, err
	}
	h, err := windows.CreateFile(name, windows.GENERIC_READ|windows.GENERIC_WRITE, 0, nil,
		windows.CREATE_NEW, windows.FILE_ATTRIBUTE_NORMAL|windows.FILE_FLAG_DELETE_ON_CLOSE, 0)
	if err != nil {
		return nil, err
	}
	return os.NewFile(uintptr(h), path), nil
}
