//go:build !windows

package release

import "os"

func newDesktopArchive(dir string) (*os.File, error) {
	return os.CreateTemp(dir, ".wivre-download-*.zip")
}
