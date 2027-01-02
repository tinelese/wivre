package main

import (
	"context"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"go.uber.org/fx"
	"go.uber.org/fx/fxevent"

	_ "time/tzdata"

	sdk "go.opentelemetry.io/otel/sdk/metric"

	"github.com/tinelese/wivre/conf"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/metrics"
	"github.com/tinelese/wivre/internal/server"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/middleware"
	"github.com/tinelese/wivre/llm/transformer/antigravity"
)

func main() {
	app := commandLine{stdin: os.Stdin, stdout: os.Stdout, stderr: os.Stderr}
	os.Exit(app.run(context.Background(), os.Args[1:]))
}

type logger struct {
	stderr io.Writer
}

func (l *logger) LogEvent(event fxevent.Event) {
	log.Debug(context.Background(), "fx event", log.Any("event", event))

	// fx only reports a startup failure through this event and then exits with
	// code 1. The log config may not be applied yet, so also write to stderr.
	if e, ok := event.(*fxevent.Started); ok && e.Err != nil {
		log.Error(context.Background(), "failed to start server", log.Cause(e.Err))
		fmt.Fprintf(l.stderr, "failed to start server: %v\n", e.Err)
	}
}

func recoverBackground(name string) {
	if value := recover(); value != nil {
		log.Error(context.Background(), "background task panicked", log.String("name", name), log.Any("panic", value))
	}
}

func (c commandLine) startServer(ctx context.Context, explicitConfig bool) error {
	cfg, loader, err := conf.NewLoader()
	if err != nil {
		return fmt.Errorf("failed to start server: %w", err)
	}
	prompt := c.serverPortPrompt(cfg.APIServer, explicitConfig)
	if prompt != nil {
		if err := prompt.probe(ctx, &cfg.APIServer); err != nil {
			return err
		}
	}

	var gateway *fx.App
	gateway = server.NewApplication(
		fx.StartTimeout(60*time.Second),
		fx.StopTimeout(30*time.Second),
		fx.WithLogger(func() fxevent.Logger {
			return &logger{stderr: c.stderr}
		}),
		// Supply this exact snapshot and loader so all consumers see the
		// selected port without changing the config file or the environment.
		fx.Provide(func() (conf.Config, *conf.Loader) { return cfg, loader }),
		fx.Provide(metrics.NewProvider),
		fx.Invoke(func(lc fx.Lifecycle, cfg server.Config) {
			lc.Append(fx.Hook{
				OnStart: func(ctx context.Context) error {
					if cfg.PidFile == "" {
						return nil
					}
					pidFile := expandHome(cfg.PidFile)
					if err := writePidFile(pidFile); err != nil {
						return fmt.Errorf("write PID file %s: %w", pidFile, err)
					}
					return nil
				},
				OnStop: func(ctx context.Context) error {
					if cfg.PidFile == "" {
						return nil
					}
					pidFile := expandHome(cfg.PidFile)
					if err := os.Remove(pidFile); err != nil && !os.IsNotExist(err) {
						return fmt.Errorf("remove PID file %s: %w", pidFile, err)
					}
					return nil
				},
			})
		}),
		fx.Invoke(func(lc fx.Lifecycle, server *server.Server, provider *sdk.MeterProvider, ent *ent.Client, requestSvc *biz.RequestService) {
			lc.Append(fx.Hook{
				OnStart: func(ctx context.Context) error {
					if provider != nil {
						return metrics.SetupMetrics(provider, server.Config.Name)
					}

					return nil
				},
				OnStop: func(ctx context.Context) error {
					if provider != nil {
						return provider.Shutdown(ctx)
					}

					return nil
				},
			})
			lc.Append(fx.Hook{
				OnStart: func(ctx context.Context) error {
					if err := prompt.listen(ctx, &server.Config, func() error {
						return server.Start(ctx, func(err error) {
							log.Error(context.Background(), "server run error", log.Cause(err))
							os.Exit(1)
						})
					}); err != nil {
						return err
					}
					// Fx normally activates its signal receiver only after all start
					// hooks finish. A user can stop the process as soon as the URL
					// appears. Arm the receiver now, after any terminal prompts, so
					// Run also receives a signal sent during the remaining hooks.
					_ = gateway.Wait()
					c.showServerAddress(server.Config, prompt != nil && server.Config.Port != defaultHTTPPort)

					// Run cleanup asynchronously with timeout to avoid blocking startup
					go func() {
						defer recoverBackground("startup cleanup")
						cleanupCtx, cancel := context.WithTimeout(context.Background(), 30*time.Second) //nolint:gosec // intentional detached context
						defer cancel()

						if err := requestSvc.ClearStaleProcessingOnStartup(cleanupCtx); err != nil {
							log.Warn(context.Background(), "failed to cancel stale processing records on startup", log.Cause(err))
						}
					}()

					go func() {
						defer recoverBackground("provider version")
						antigravity.InitVersion(context.Background()) //nolint:gosec // intentional detached context
					}()

					return nil
				},
				OnStop: func(ctx context.Context) error {
					err := server.Shutdown(ctx)
					if err != nil {
						log.Error(context.Background(), "server shutdown error:", log.Cause(err))
					}

					err = ent.Close()
					if err != nil {
						log.Error(context.Background(), "ent close error:", log.Cause(err))
					}

					return nil
				},
			})
		}),
		// Register this hook after the server hook so Fx stops the signal loop
		// before closing the HTTP server and database connections.
		fx.Invoke(func(lc fx.Lifecycle, loader *conf.Loader, ipAccessControl *middleware.IPAccessControlConfig, cfg server.Config, shutdown fx.Shutdowner) {
			registerConfigReload(lc, loader, ipAccessControl)
			registerManagedShutdown(lc, shutdown, cfg.PidFile != "")
		}),
	)
	gateway.Run()
	return nil
}

func writePidFile(path string) error {
	return os.WriteFile(path, []byte(strconv.Itoa(os.Getpid())+"\n"), 0o600)
}

func expandHome(path string) string {
	if strings.HasPrefix(path, "~/") {
		home, err := os.UserHomeDir()
		if err == nil {
			return filepath.Join(home, path[2:])
		}
	}
	return path
}
