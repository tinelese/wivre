package server

import (
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/netip"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

func TestDeviceLANIsLimitedToLocalInference(t *testing.T) {
	local := netip.MustParsePrefix("192.168.1.20/24")
	require.True(t, validDeviceNetwork(local))
	for _, address := range []string{"::1/128", "127.0.0.1/8", "0.0.0.0/0", "192.168.1.2/8", "10.0.0.1/32", "203.0.113.2/24"} {
		require.False(t, validDeviceNetwork(netip.MustParsePrefix(address)))
	}
	handler := mountBasePath("/studio", lanAPI(local, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		require.Empty(t, r.Header.Get("X-Forwarded-For"))
		require.Empty(t, r.Header.Get("Cookie"))
		w.WriteHeader(http.StatusAccepted)
	})))
	for _, tt := range []struct {
		peer, route string
		key         bool
		status      int
	}{
		{"192.168.1.33", "/v1/models", true, 202},
		{"192.168.1.33", "/v1/messages", false, 401},
		{"192.168.1.33", "/v1/messages?key=example", false, 401},
		{"192.168.1.33", "/v1beta/models/demo:generateContent?key=example", false, 202},
		{"192.168.1.33", "/v1/usage", true, 404},
		{"192.168.1.33", "/v1/axonhub/quota-windows", true, 404},
		{"192.168.1.33", "/v1/unknown", true, 404},
		{"192.168.1.33", "/codex/v1/user-auth-credential/whoami", true, 404},
		{"192.168.1.33", "/codex/responses", true, 202},
		{"192.168.1.33", "/qwen/v1/realtime", true, 202},
		{"192.168.1.33", "/admin/graphql", true, 404},
		{"192.168.1.33", "/admin/auth/desktop", true, 404},
		{"192.168.1.33", "/v1/../admin/graphql", true, 404},
		{"192.168.1.33", "/sign-in", true, 404},
		{"192.168.1.33", "/v1beta/models", true, 202},
		{"192.168.2.33", "/v1/models", true, 403},
		{"203.0.113.23", "/v1/models", true, 403},
	} {
		req := httptest.NewRequest("GET", "/studio"+tt.route, nil)
		req.RemoteAddr = tt.peer + ":1000"
		req.Header.Set("Cookie", "session=ignored")
		req.Header.Set("X-Forwarded-For", "192.168.1.33")
		if tt.key {
			req.Header.Set("Authorization", "Bearer example")
		}
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		require.Equal(t, tt.status, rec.Code, tt.route)
	}
}

func TestDeviceLANStopClosesEstablishedConnections(t *testing.T) {
	var d DeviceLAN
	require.Empty(t, d.Address())
	ln, err := net.Listen("tcp4", "127.0.0.1:0")
	require.NoError(t, err)
	d.current = &lanListener{Listener: ln, connections: map[*lanConn]struct{}{}}
	addr := d.Address()
	peer, err := net.DialTimeout("tcp4", addr, time.Second)
	require.NoError(t, err)
	defer peer.Close()
	c, err := d.current.Accept()
	require.NoError(t, err)
	defer c.Close()
	d.Stop()
	d.Stop()
	require.Empty(t, d.Address())
	require.NoError(t, peer.SetReadDeadline(time.Now().Add(time.Second)))
	_, err = peer.Read(make([]byte, 1))
	require.ErrorIs(t, err, io.EOF)
	_, err = net.DialTimeout("tcp4", addr, time.Second)
	require.Error(t, err)
}
