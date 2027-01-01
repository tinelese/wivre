//go:build !windows || !amd64

package main

import (
	"context"
	"errors"

	"github.com/tinelese/wivre/internal/release"
)

const desktopInPlaceUpdate = false

func runDesktopUpdateHelper() bool         { return false }
func desktopUpdateTarget() (string, error) { return "", errors.New("in-place update unavailable") }
func prepareDesktopUpdate(context.Context, *release.WindowsDesktopUpdate) (func(bool) error, error) {
	return nil, errors.New("in-place update unavailable")
}

func (s *shell) desktopUpdateStarted() {}
