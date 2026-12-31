package main

import (
	"context"
	"fmt"
	"os"

	"go.uber.org/fx"
	"golang.org/x/sys/windows"

	"github.com/tinelese/wivre/internal/log"
)

// The optional background launcher has no console for Ctrl+C. Give it a
// session-local event for graceful shutdown, only when it owns a PID file.
func registerManagedShutdown(lc fx.Lifecycle, shutdown fx.Shutdowner, enabled bool) {
	if !enabled {
		return
	}
	var stop, cancel windows.Handle
	done := make(chan struct{})
	lc.Append(fx.Hook{
		OnStart: func(ctx context.Context) error {
			name, err := windows.UTF16PtrFromString(fmt.Sprintf(`Local\Wivre.Gateway.Stop.%d`, os.Getpid()))
			if err != nil {
				return err
			}
			stop, err = windows.CreateEvent(nil, 0, 0, name)
			if err != nil {
				if stop != 0 {
					_ = windows.CloseHandle(stop)
				}
				return fmt.Errorf("create local stop event: %w", err)
			}
			cancel, err = windows.CreateEvent(nil, 1, 0, nil)
			if err != nil {
				_ = windows.CloseHandle(stop)
				return err
			}
			go func() {
				defer recoverBackground("Windows shutdown event")
				defer close(done)
				event, err := windows.WaitForMultipleObjects([]windows.Handle{cancel, stop}, false, windows.INFINITE)
				if err != nil {
					log.Warn(context.Background(), "gateway shutdown listener stopped", log.Cause(err))
					return
				}
				if event == windows.WAIT_OBJECT_0+1 {
					if err := shutdown.Shutdown(); err != nil {
						log.Warn(context.Background(), "gateway shutdown failed", log.Cause(err))
					}
				}
			}()
			return nil
		},
		OnStop: func(ctx context.Context) error {
			if err := windows.SetEvent(cancel); err != nil {
				return err
			}
			select {
			case <-done:
				_ = windows.CloseHandle(cancel)
				return windows.CloseHandle(stop)
			case <-ctx.Done():
				return ctx.Err()
			}
		},
	})
}
