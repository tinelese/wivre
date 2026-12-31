//go:build windows

package main

import "errors"

func reloadRunningServer(pidFile string) error {
	return errors.New("restart the Windows gateway to reload the configuration")
}
