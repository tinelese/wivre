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
	"github.com/tinelese/wivre/internal/server/middleware"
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
	handler := lanAPI(local, uint16(srv.Config.Port), srv.Engine)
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

// Only a static connection guide and authenticated inference surfaces. In particular the owner setup,
// desktop handoff, admin UI, GraphQL and login stay on loopback.
func lanAPI(local netip.Prefix, port uint16, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		remote, err := netip.ParseAddrPort(r.RemoteAddr)
		peer := remote.Addr().Unmap()
		if err != nil || !peer.IsPrivate() || !local.Contains(peer) {
			w.WriteHeader(http.StatusForbidden)
			return
		}
		p := r.URL.Path
		if (r.Method == http.MethodGet || r.Method == http.MethodHead) &&
			(p == "/" || p == "/v1" || p == "/v1/") && r.URL.EscapedPath() == p {
			serveLANPage(w, r, netip.AddrPortFrom(local.Addr(), port))
			return
		}
		if path.Clean(p) != p || strings.ContainsAny(p, "\\%") || !sharedAPIPath(p) {
			http.NotFound(w, r)
			return
		}
		usesGeminiKey := (strings.HasPrefix(p, "/v1beta/") || strings.HasPrefix(p, "/gemini/")) && r.URL.Query().Get("key") != ""
		if _, err := middleware.ExtractAPIKeyFromRequest(r, nil); err != nil && !usesGeminiKey {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		for _, key := range []string{"Forwarded", "X-Forwarded-For", "X-Real-IP", "Cookie"} {
			r.Header.Del(key)
		}
		next.ServeHTTP(w, r.WithContext(middleware.RequireExplicitAPIKey(r.Context())))
	})
}

// Match inference endpoints deliberately. A new route under /v1 must not
// silently become available on the LAN.
func sharedAPIPath(p string) bool {
	switch p {
	case "/v1/chat/completions", "/v1/completions", "/v1/responses", "/v1/responses/compact",
		"/v1/alpha/search", "/v1/models", "/v1/embeddings", "/v1/moderations", "/v1/decisions",
		"/v1/images/generations", "/v1/images/edits", "/v1/videos", "/v1/audio/speech",
		"/v1/audio/transcriptions", "/v1/audio/translations", "/v1/messages", "/v1/rerank",
		"/v1/systemone", "/v1/realtime", "/v1/realtime/translations", "/qwen/v1/realtime",
		"/jina/v1/embeddings", "/jina/v1/rerank", "/typesafe/v1/systemone", "/anthropic/v1/messages",
		"/anthropic/v1/models", "/doubao/v3/contents/generations/tasks",
		"/codex/models", "/codex/alpha/search", "/codex/responses", "/codex/responses/compact",
		"/codex/images/generations", "/codex/images/edits":
		return true
	}
	if strings.HasPrefix(p, "/v1/models/") || strings.HasPrefix(p, "/v1/videos/") || strings.HasPrefix(p, "/doubao/v3/contents/generations/tasks/") {
		return true
	}
	for _, prefix := range []string{"/v1beta/", "/gemini/v1beta/", "/gemini/v1/", "/gemini/v1alpha/"} {
		if rpc, ok := strings.CutPrefix(p, prefix); ok {
			return rpc == "models" || strings.HasPrefix(rpc, "models/") ||
				rpc == "interactions" || strings.HasPrefix(rpc, "interactions/") ||
				rpc == "interactions:createPerUserQuota"
		}
	}
	return false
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
