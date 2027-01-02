//go:build !windows

package main

import (
	"errors"
	"syscall"
)

const (
	lanPortInUse   = syscall.EADDRINUSE
	lanPortDenied  = syscall.EACCES
	lanAddressGone = syscall.EADDRNOTAVAIL
)

func updateFirewall(bool, int) error { return errors.New("Windows only") }
