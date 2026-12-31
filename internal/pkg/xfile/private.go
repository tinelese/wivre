package xfile

import (
	"errors"
	"io"
	"os"
)

var errNotPrivate = errors.New("use an owner-only regular file on a filesystem that supports private permissions")

// WritePrivate creates an owner-only file exclusively. Verify the opened file
// before writing any data, including on filesystems that ignore ACLs or chmod.
func WritePrivate(path string, data []byte) error {
	f, err := newPrivate(path)
	if err != nil {
		return err
	}
	if err := checkPrivate(f); err != nil {
		_ = f.Close()
		return err
	}
	_, err = f.Write(data)
	return errors.Join(err, f.Close())
}

// ReadPrivate reads a small regular file from the same handle whose owner
// permissions were checked. Refuse symlinks and a changed file identity.
func ReadPrivate(path string, limit int64) ([]byte, error) {
	before, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !before.Mode().IsRegular() || before.Size() > limit || limit < 0 {
		return nil, errNotPrivate
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	after, err := f.Stat()
	if err != nil {
		return nil, err
	}
	if !os.SameFile(before, after) {
		return nil, errNotPrivate
	}
	if err = checkPrivate(f); err != nil {
		return nil, err
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, errNotPrivate
	}
	return data, nil
}
