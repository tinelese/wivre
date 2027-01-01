package main

import "golang.org/x/sys/windows"

const addressInUse = windows.WSAEADDRINUSE

func foregroundTerminal(fd uintptr) bool {
	var mode uint32
	return windows.GetConsoleMode(windows.Handle(fd), &mode) == nil
}
