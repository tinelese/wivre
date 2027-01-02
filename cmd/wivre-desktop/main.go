package main

//go:generate go tool mygo generate

import (
	"context"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"runtime/debug"
	"strconv"
	"strings"
	"sync"
	"time"

	_ "time/tzdata"

	"github.com/egoist/mygo"
	sdk "go.opentelemetry.io/otel/sdk/metric"
	"go.uber.org/fx"
	"go.uber.org/fx/fxevent"

	"github.com/tinelese/wivre/conf"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/metrics"
	"github.com/tinelese/wivre/internal/server"
	"github.com/tinelese/wivre/internal/server/api"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/llm/transformer/antigravity"
)

func main() {
	// The update helper must not initialize the WebView or open the data
	// directory that belongs to the still-running application.
	if runDesktopUpdateHelper() {
		return
	}
	// mygo build runs the binary with MYGO_GENERATE to write the TypeScript
	// client. App.Run returns immediately in that mode, so the server and
	// the desktop data directory stay untouched.
	if os.Getenv("MYGO_GENERATE") == "" {
		links, first := prepareDesktopImports()
		if !first {
			return
		}
		if links.err != nil {
			reportImportError(links.err)
			return
		}
		if err := prepareDesktopData(); err != nil {
			fatal(err)
		}
		mygo.App.WhenReady(func() { showLauncher(len(os.Args) > 1 && os.Args[1] == "--local", links) })
	}
	if err := mygo.App.Run(); err != nil {
		fatal(err)
	}
}

// startDesktop starts the server on the configured database and opens the
// desktop session. A database that does not answer, or a session that
// cannot open on it, does not end the process: the panel opens on its
// settings page with the error, so the DSN can be fixed there.
func startDesktop(launcher *mygo.Window, links *desktopImports, payload string) error {
	// Environment variables can override config.yml. Desktop settings edit
	// that file, so WIVRE_* overrides are removed first.
	clearWivreEnv()

	dir, err := ensureDataDir()
	if err != nil {
		return err
	}
	configPath := filepath.Join(dir, "config.yml")
	if payload != "" {
		if !existingImportProfile(dir) {
			return errImportSetup
		}
	} else {
		configPath, err = ensureConfig(dir)
		if err != nil {
			return err
		}
	}
	conf.SetConfigFile(configPath)

	shell := newShell("", desktopSession{})
	shell.launcher = launcher
	shell.importPayload = payload
	shell.configPath = configPath
	shell.secretPath = ownerSecretPath(dir)
	shell.prefsPath = panelPrefsPath(dir)
	shell.prefs = readPanelPrefs(shell.prefsPath)
	useAccessoryPolicy()
	// Hiding the panel must not end the process. Quit remains available
	// from the tray menu while the integrated workspace is in use.
	mygo.App.OnWindowAllClosed(func() {})
	mygo.App.OnBeforeQuit(func(*mygo.QuitEvent) {
		shell.quitting = true
		shell.takeChannelImport()
		shell.cancelDesktopUpdate()
	})

	if err := markDesktopDataUse(); err != nil {
		shell.startOffline(err)
	} else if err := openDesktop(shell, dir, configPath); err != nil {
		log.Warn(context.Background(), "desktop starts in settings", log.Cause(err))
		shell.startOffline(err)
	}
	mygo.App.WhenReady(func() {
		links.start, links.launcher, links.local = nil, nil, shell
		blocked := shell.importPayload != "" && (shell.offline || shell.interactive)
		if blocked {
			shell.importPayload = ""
		}
		shell.ready()
		shell.expireChannelImport()
		if blocked {
			importNotice(nil, desktopText("import_local"))
		}
	})
	return nil
}

func openDesktop(shell *shell, dir, configPath string) error {
	cfg, err := readDBConfig(configPath)
	if err != nil {
		return err
	}
	existingOnly := shell.importPayload != ""
	if existingOnly && dbKindIndex(cfg.Dialect) == 0 {
		path, _, err := sqliteFilePath(cfg.DSN)
		if err != nil || !existingImportFile(path) {
			return errImportSetup
		}
	}
	if err := pingDB(context.Background(), cfg); err != nil {
		return err
	}

	preferredLanguage := desktopPreferredLanguage(shell.prefs.Language, mygo.App.Locale())
	started, stop, err := startServer(preferredLanguage, shell.secretPath, existingOnly)
	shell.serverStop = stop
	if err != nil {
		return err
	}

	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	session, err := openDesktopSession(ctx, started.baseURL, ownerSecretPath(dir), nil, started.account.ensure, existingOnly)
	if errors.Is(err, errInteractiveSignIn) {
		shell.interactive = true
	} else if err != nil {
		return err
	}
	shell.origin = strings.TrimRight(started.baseURL, "/")
	shell.basePath = started.basePath
	shell.lanServer = started.lanServer
	shell.httpsPort = started.httpsPort
	shell.session = session
	if !shell.interactive {
		started.systemHandlers.EnableDesktopBrowser()
	}
	return nil
}

// desktopServer is the running server: where it listens, and the services
// that make the desktop account ready in its database.
type desktopServer struct {
	httpsPort      int
	lanServer      *server.Server
	systemHandlers *api.SystemHandlers
	baseURL        string
	basePath       string
	account        desktopAccount
}

type desktopStart struct {
	server desktopServer
	err    error
}

func startServer(preferredLanguage, secretPath string, existingOnly bool) (desktopServer, *serverStop, error) {
	stop := newServerStop()
	started := make(chan desktopStart, 1)
	go func() {
		defer recoverLog("desktop server")
		defer stop.finished()
		server.Run(
			fx.Invoke(stop.capture),
			fx.StartTimeout(60*time.Second),
			fx.StopTimeout(30*time.Second),
			fx.WithLogger(func() fxevent.Logger {
				return &fxevent.ConsoleLogger{W: os.Stderr}
			}),
			conf.Module,
			fx.Provide(metrics.NewProvider),
			fx.Invoke(func(lc fx.Lifecycle, srv *server.Server, provider *sdk.MeterProvider, client *ent.Client, requestSvc *biz.RequestService, projectSvc *biz.ProjectService, system *biz.SystemService, handlers *api.SystemHandlers, auth *biz.AuthService) {
				lc.Append(fx.Hook{
					OnStart: func(ctx context.Context) error {
						// Returning an error from OnStart makes fx exit the
						// process. Report it on started instead, so the panel
						// can open settings and the port can be changed.
						if !loopbackHost(panelHost(srv.Config.Host)) {
							started <- desktopStart{err: fmt.Errorf("desktop server needs a loopback address, got %q", srv.Config.Host)}
							return nil
						}
						if srv.Config.Port <= 0 || srv.Config.Port > 65535 {
							started <- desktopStart{err: fmt.Errorf("desktop server port %d is invalid", srv.Config.Port)}
							return nil
						}
						if provider != nil {
							if err := metrics.SetupMetrics(provider, srv.Config.Name); err != nil {
								return err
							}
						}
						account := desktopAccount{client: client, projects: projectSvc, preferredLanguage: preferredLanguage, existingOnly: existingOnly}
						if err := account.initialize(ctx, system, secretPath); err != nil {
							started <- desktopStart{err: err}
							return nil
						}
						go func() {
							defer recoverLog("cancel stale processing")
							cleanupCtx, cleanupCancel := context.WithTimeout(context.Background(), 30*time.Second)
							defer cleanupCancel()
							if err := requestSvc.ClearStaleProcessingOnStartup(cleanupCtx); err != nil {
								log.Warn(context.Background(), "failed to cancel stale processing records on startup", log.Cause(err))
							}
						}()
						var shareable *server.Server
						if !auth.AllowNoAuth && !srv.Config.HTTPS.Enabled {
							shareable = srv
						}
						addr, httpsPort, err := bindDesktopServer(ctx, srv, filepath.Dir(secretPath), func(err error) {
							log.Error(context.Background(), "desktop HTTP server stopped unexpectedly", log.Cause(err))
							go stop.stop()
						})
						if err != nil {
							started <- desktopStart{err: err}
							return nil
						}
						go func() {
							defer recoverLog("antigravity version")
							antigravity.InitVersion(context.Background())
						}()
						started <- desktopStart{
							server: desktopServer{
								lanServer:      shareable,
								httpsPort:      httpsPort,
								systemHandlers: handlers,
								baseURL:        "http://" + addr + srv.Config.BasePath,
								basePath:       srv.Config.BasePath,
								account:        account,
							},
						}
						return nil
					},
					OnStop: func(ctx context.Context) error {
						if provider != nil {
							if err := provider.Shutdown(ctx); err != nil {
								log.Error(context.Background(), "metrics shutdown error", log.Cause(err))
							}
						}
						if err := srv.Shutdown(ctx); err != nil {
							log.Error(context.Background(), "server shutdown error", log.Cause(err))
						}
						if err := client.Close(); err != nil {
							log.Error(context.Background(), "ent close error", log.Cause(err))
						}
						return nil
					},
				})
			}),
		)
	}()

	select {
	case result := <-started:
		return result.server, stop, result.err
	case <-time.After(60 * time.Second):
		return desktopServer{}, stop, fmt.Errorf("desktop server did not start")
	}
}

// serverStop shuts the embedded server down when the desktop app quits.
// server.Run blocks until fx is asked to stop; without that, process exit
// skips the server's OnStop hook and cuts off open requests.
type serverStop struct {
	mu       sync.Mutex
	shutdown fx.Shutdowner
	done     chan struct{}
	stopped  bool
}

func newServerStop() *serverStop {
	return &serverStop{done: make(chan struct{})}
}

func (s *serverStop) capture(shutdown fx.Shutdowner) {
	s.mu.Lock()
	s.shutdown = shutdown
	s.mu.Unlock()
}

func (s *serverStop) finished() {
	close(s.done)
}

// stop asks the embedded server to shut down and waits until it has, or
// until the server's own stop timeout has passed.
func (s *serverStop) stop() {
	if s == nil {
		return
	}
	s.mu.Lock()
	if s.stopped {
		s.mu.Unlock()
		return
	}
	shutdown := s.shutdown
	if shutdown == nil {
		s.mu.Unlock()
		return
	}
	s.stopped = true
	s.mu.Unlock()

	if err := shutdown.Shutdown(); err != nil {
		log.Error(context.Background(), "desktop server shutdown", log.Cause(err))
	}
	select {
	case <-s.done:
	case <-time.After(35 * time.Second):
		log.Error(context.Background(), "desktop server shutdown timed out")
	}
}

// clearWivreEnv removes WIVRE_* overrides. Viper treats
// those names as overrides of config.yml, which would ignore desktop settings.
func clearWivreEnv() {
	for _, entry := range os.Environ() {
		key, _, ok := strings.Cut(entry, "=")
		upper := strings.ToUpper(key)
		if !ok || upper == "WIVRE_PLUGIN_MARKETS" || upper == desktopDataDirEnv || !strings.HasPrefix(upper, "WIVRE_") {
			continue
		}
		_ = os.Unsetenv(key)
	}
}

// bindDesktopServer returns only after this gateway owns the configured
// listener. The embedded Gin engine also exposes Run, which uses an unrelated
// address and bypasses the configured HTTP server and its base path.
func bindDesktopServer(ctx context.Context, srv *server.Server, dir string, onFailure func(error)) (string, int, error) {
	srv.Config.Host = panelHost(srv.Config.Host)
	if !loopbackHost(srv.Config.Host) {
		return "", 0, fmt.Errorf("desktop server needs a loopback address, got %q", srv.Config.Host)
	}
	addr := net.JoinHostPort(srv.Config.Host, strconv.Itoa(srv.Config.Port))
	httpsPort, err := srv.StartDesktop(ctx, onFailure, dir)
	if err != nil {
		return "", 0, fmt.Errorf("start desktop gateway on %s: %w", addr, err)
	}
	return addr, httpsPort, nil
}

// Old versions used 0.0.0.0 to share the entire server. Accept that file
// during upgrades, but always bind the workspace to a loopback address.
func panelHost(host string) string {
	if host == desktopLANHost {
		return desktopHost
	}
	return host
}

func loopbackHost(host string) bool {
	if strings.EqualFold(host, "localhost") {
		return true
	}
	ip := net.ParseIP(host)
	return ip != nil && ip.IsLoopback()
}

func recoverLog(name string) {
	recovered := recover()
	if recovered == nil {
		return
	}
	log.Error(context.Background(), "goroutine panicked",
		log.String("name", name),
		log.Any("panic", recovered),
		log.ByteString("stack", debug.Stack()),
	)
}

func fatal(err error) {
	log.Error(context.Background(), "desktop startup failed", log.Cause(err))
	fmt.Fprintf(os.Stderr, "Wivre desktop: %v\n", err)
	os.Exit(1)
}
