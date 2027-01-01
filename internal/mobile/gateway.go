// Package mobile embeds a complete Wivre server in a dedicated app process.
// There is no JavaScript bridge. A device session is handed to the WebView
// through the same one-use, loopback-only exchange used by the desktop app.
package mobile

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"sync/atomic"
	"time"
	_ "time/tzdata"

	"go.uber.org/fx"

	"github.com/tinelese/wivre/conf"
	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/project"
	"github.com/tinelese/wivre/internal/ent/user"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/metrics"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server"
	"github.com/tinelese/wivre/internal/server/biz"
)

const (
	owner    = "mobile@wivre.local"
	Loopback = "127.0.0.1"
)

type Gateway struct {
	app       *fx.App
	http      *server.Server
	db        *ent.Client
	system    *biz.SystemService
	auth      *biz.AuthService
	requests  *biz.RequestService
	failed    atomic.Bool
	directory string
}

// New must run once in the private service process, before loading any
// configuration. Only a platform-owned directory and a numeric port enter.
func New(dir string, port int, language string) (*Gateway, error) {
	if !filepath.IsAbs(dir) || port < 1024 || port > 65535 {
		return nil, errors.New("invalid gateway location")
	}
	if err := os.MkdirAll(dir, 0700); err != nil {
		return nil, err
	}
	path := filepath.Join(dir, "config.yml")
	// The Android gateway process changes into this app-private directory
	// before New. Keep SQLite's file path relative so modernc's linux/amd64
	// VFS uses fstatat rather than the legacy lstat syscall denied by Android.
	data := fmt.Sprintf("server:\n  host: %s\n  port: %d\n  debug: false\n  pprof:\n    enabled: false\ndb:\n  dialect: sqlite3\n  dsn: %s\nlog:\n  level: warn\n  file:\n    enabled: false\n",
		Loopback, port, strconv.Quote("file:wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)"))
	if err := os.WriteFile(path, []byte(data), 0600); err != nil {
		return nil, err
	}
	conf.SetConfigFile(path)
	g := &Gateway{directory: dir}
	g.app = server.NewApplication(conf.Module, fx.Provide(metrics.NewProvider),
		fx.Populate(&g.http, &g.db, &g.system, &g.auth, &g.requests))
	if err := g.app.Err(); err != nil {
		return nil, fmt.Errorf("dependencies: %w", err)
	}
	cfg := g.http.Config
	if cfg.Host != Loopback || cfg.Port != port || cfg.HTTPS.Enabled || cfg.Pprof.Enabled || cfg.Debug || cfg.BasePath != "" || g.auth.AllowNoAuth {
		_ = g.db.Close()
		return nil, errors.New("unsafe mobile configuration")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 90*time.Second)
	defer cancel()
	if err := g.app.Start(ctx); err != nil {
		_ = g.db.Close()
		return nil, fmt.Errorf("start: %w", err)
	}
	// Initialize before opening a socket. Other apps on this phone can also
	// reach loopback, but must never be able to claim a fresh installation.
	if err := g.initialize(ctx, language); err != nil {
		_ = g.Close()
		return nil, fmt.Errorf("initialize: %w", err)
	}
	if err := g.http.Start(ctx, func(err error) {
		g.failed.Store(true)
		log.Error(context.Background(), "device listener stopped", log.Cause(err))
	}); err != nil {
		_ = g.Close()
		return nil, fmt.Errorf("listen: %w", err)
	}
	return g, nil
}

func (g *Gateway) initialize(ctx context.Context, language string) error {
	ctx = authz.WithSystemBypass(ent.NewContext(ctx, g.db), "mobile-bootstrap")
	ready, err := g.system.IsInitialized(ctx)
	if err != nil {
		return err
	}
	if !ready {
		secret := rand.Text()
		if err := os.WriteFile(filepath.Join(g.directory, "owner.secret"), []byte(secret), 0600); err != nil {
			return err
		}
		switch language {
		case "en", "zh", "ko", "ja", "es", "ru", "fr":
		default:
			language = "en"
		}
		if err := g.system.Initialize(ctx, &biz.InitializeSystemParams{
			OwnerEmail: owner, OwnerPassword: secret, OwnerFirstName: "Wivre", OwnerLastName: "Mobile",
			BrandName: "Wivre", PreferLanguage: language,
		}); err != nil {
			return err
		}
	}
	if err := g.requests.ClearStaleProcessingOnStartup(ctx); err != nil {
		log.Warn(ctx, "previous device requests could not be marked interrupted", log.Cause(err))
	}
	return nil
}

// Open issues a fresh handoff. Imported accounts, disabled accounts and a
// missing secret must go through normal sign-in. Never reset a stored password.
func (g *Gateway) Open() (string, error) {
	if g.failed.Load() {
		return "", net.ErrClosed
	}
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	ctx = ent.NewContext(ctx, g.db)
	secret, err := os.ReadFile(filepath.Join(g.directory, "owner.secret"))
	if errors.Is(err, os.ErrNotExist) {
		return "/sign-in", nil
	}
	if err != nil {
		return "", err
	}
	account, err := g.auth.AuthenticateUser(ctx, owner, string(secret))
	if errors.Is(err, biz.ErrInvalidPassword) || errors.Is(err, biz.ErrOIDCLoginRequired) {
		return "/sign-in", nil
	}
	if err != nil {
		return "", err
	}
	token, err := g.auth.GenerateJWTToken(ctx, account)
	if err != nil {
		return "", err
	}
	p, err := g.db.Project.Query().Where(project.HasUsersWith(user.IDEQ(account.ID)), project.StatusEQ(project.StatusActive)).
		Order(ent.Asc(project.FieldID)).First(authz.WithSystemBypass(ctx, "mobile-current-project"))
	if ent.IsNotFound(err) {
		return "/sign-in", nil
	}
	if err != nil {
		return "", err
	}
	var id strings.Builder
	objects.GUID{Type: ent.TypeProject, ID: p.ID}.MarshalGQL(&id)
	projectID, err := strconv.Unquote(id.String())
	if err != nil {
		return "", err
	}
	return server.MintDesktopLogin(token, projectID, "/")
}

func (g *Gateway) Close() error {
	g.failed.Store(true)
	stop, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	drain, release := context.WithTimeout(stop, 7*time.Second)
	defer release()
	return errors.Join(g.http.Shutdown(drain), g.app.Stop(stop), g.db.Close())
}

// SetLAN runs only in the app-private foreground service. The OS supplies the
// active Wi-Fi/Ethernet link address. An empty address always stops sharing.
func (g *Gateway) SetLAN(cidr string) string {
	g.http.DeviceLAN.Stop()
	if cidr == "" {
		return ""
	}
	if g.failed.Load() || g.auth.AllowNoAuth || g.http.StartLAN(cidr) != nil {
		return "failed"
	}
	return "http://" + g.http.DeviceLAN.Address() + "/v1"
}
