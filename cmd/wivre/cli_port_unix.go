//go:build aix || darwin || dragonfly || freebsd || linux || netbsd || openbsd || solaris

package main

import "golang.org/x/sys/unix"

const addressInUse = unix.EADDRINUSE

func foregroundTerminal(fd uintptr) bool {
	// A background job can inherit all three terminal descriptors. Reading
	// stdin in that case would stop the process with SIGTTIN.
	group, err := unix.IoctlGetInt(int(fd), unix.TIOCGPGRP)
	if err == nil {
		own, err := unix.Getpgid(0)
		return err == nil && group == own
	}
	// A terminal emulator can attach a PTY without a controlling session.
	_, err = unix.IoctlGetWinsize(int(fd), unix.TIOCGWINSZ)
	return err == nil
}
