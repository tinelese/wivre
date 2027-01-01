package server

import (
	"context"
	"errors"
	"net"
	"net/http"
	"net/netip"
	"path"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/tinelese/wivre/internal/log"
)

// DeviceLAN is controlled by the native shell only. It never changes the
// management listener or exposes a remote API for enabling sharing.
type DeviceLAN struct {
	mu      sync.Mutex
	current *lanListener
	stopped bool
}

func (d *DeviceLAN) Address() string {
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.current == nil {
		return ""
	}
	return d.current.Addr().String()
}

func (d *DeviceLAN) Stop() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.stopLocked()
}
func (d *DeviceLAN) stopLocked() {
	if d.current != nil {
		_ = d.current.Close()
		d.current = nil
	}
}
func (d *DeviceLAN) shutdown() {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.stopped = true
	d.stopLocked()
}

func validDeviceNetwork(local netip.Prefix) bool {
	return local.IsValid() && local.Addr().Is4() && local.Addr().IsPrivate() && local.Masked().Addr().IsPrivate() && local.Bits() >= 8 && local.Bits() <= 30
}

// StartLAN binds exactly one interface address, supplied by the native OS.
// Keep the same port on loopback and on the chosen private IPv4 interface.
func (srv *Server) StartLAN(cidr string) error {
	local, err := netip.ParsePrefix(cidr)
	if err != nil || !validDeviceNetwork(local) || srv.Config.Port < 1 || srv.Config.Port > 65535 || srv.Config.HTTPS.Enabled {
		return errors.New("no eligible local network")
	}
	d := &srv.DeviceLAN
	d.mu.Lock()
	defer d.mu.Unlock()
	if d.stopped || d.current != nil {
		return errors.New("local sharing unavailable")
	}
	ln, err := net.Listen("tcp4", net.JoinHostPort(local.Addr().String(), strconv.Itoa(srv.Config.Port)))
	if err != nil {
		return err
	}
	tracked := &lanListener{Listener: ln, connections: map[*lanConn]struct{}{}}
	handler := lanAPI(local, srv.Engine)
	httpd := &http.Server{Handler: mountBasePath(srv.Config.BasePath, handler), ReadHeaderTimeout: 8 * time.Second, ReadTimeout: srv.Config.ReadTimeout, WriteTimeout: srv.Config.writeTimeout(), IdleTimeout: 60 * time.Second}
	d.current = tracked
	go func() {
		defer func() {
			if recover() != nil {
				log.Error(context.Background(), "device LAN listener stopped unexpectedly")
			}
			d.mu.Lock()
			defer d.mu.Unlock()
			if d.current == tracked {
				d.stopLocked()
			}
		}()
		if err := httpd.Serve(tracked); err != nil && !errors.Is(err, net.ErrClosed) && !errors.Is(err, http.ErrServerClosed) {
			log.Warn(context.Background(), "device LAN listener failed", log.Cause(err))
		}
	}()
	return nil
}

// Only authenticated inference surfaces. In particular the owner setup,
// desktop handoff, admin UI, GraphQL and login stay on loopback.
func lanAPI(local netip.Prefix, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		remote, err := netip.ParseAddrPort(r.RemoteAddr)
		peer := remote.Addr().Unmap()
		if err != nil || !peer.IsPrivate() || !local.Contains(peer) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		p := r.URL.Path
		if path.Clean(p) != p || strings.ContainsAny(p, "\\%") || !(strings.HasPrefix(p, "/v1/") || strings.HasPrefix(p, "/v1beta/") || strings.HasPrefix(p, "/anthropic/v1/") || strings.HasPrefix(p, "/gemini/") || strings.HasPrefix(p, "/jina/v1/") || strings.HasPrefix(p, "/typesafe/v1/") || strings.HasPrefix(p, "/doubao/v3/")) {
			http.NotFound(w, r)
			return
		}
		if r.Header.Get("Authorization") == "" && r.Header.Get("X-API-Key") == "" && r.Header.Get("X-Goog-Api-Key") == "" && r.URL.Query().Get("key") == "" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		for _, key := range []string{"Forwarded", "X-Forwarded-For", "X-Real-IP", "Cookie"} {
			r.Header.Del(key)
		}
		next.ServeHTTP(w, r)
	})
}

// net/http stops tracking upgraded connections. Own the sockets themselves
// so switching off also disconnects streams and WebSockets immediately.
type lanListener struct {
	net.Listener
	mu          sync.Mutex
	closed      bool
	connections map[*lanConn]struct{}
}

type lanConn struct {
	net.Conn
	owner *lanListener
}

func (l *lanListener) Accept() (net.Conn, error) {
	c, err := l.Listener.Accept()
	if err != nil {
		return nil, err
	}
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		_ = c.Close()
		return nil, net.ErrClosed
	}
	wrapped := &lanConn{Conn: c, owner: l}
	l.connections[wrapped] = struct{}{}
	return wrapped, nil
}
func (c *lanConn) Close() error {
	c.owner.mu.Lock()
	delete(c.owner.connections, c)
	c.owner.mu.Unlock()
	return c.Conn.Close()
}
func (l *lanListener) Close() error {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.closed {
		return nil
	}
	l.closed = true
	err := l.Listener.Close()
	for c := range l.connections {
		_ = c.Conn.Close()
	}
	clear(l.connections)
	return err
}
