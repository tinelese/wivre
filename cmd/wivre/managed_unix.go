//go:build !windows

package main

import "go.uber.org/fx"

// Fx already handles SIGTERM sent by start.sh/stop.sh.
func registerManagedShutdown(fx.Lifecycle, fx.Shutdowner, bool) {}
