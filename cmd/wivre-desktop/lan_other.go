//go:build !windows

package main

import "errors"

func updateFirewall(bool, int) error { return errors.New("Windows only") }
