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
	handler := mountBasePath("/studio", lanAPI(local, 18090, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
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
		{"192.168.1.33", "/v1/wivre/quota-windows", true, 404},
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

func TestDeviceLANBrowserGuide(t *testing.T) {
	local := netip.MustParsePrefix("192.168.1.20/24")
	handler := mountBasePath("/studio", lanAPI(local, 18090, http.HandlerFunc(func(http.ResponseWriter, *http.Request) {
		t.Fatal("the LAN landing page must not enter the workspace")
	})))
	for _, tc := range []struct {
		method, route string
		status        int
	}{
		{"GET", "/", 200}, {"GET", "/v1", 200}, {"GET", "/v1/", 200}, {"HEAD", "/", 200},
		{"POST", "/", 404}, {"POST", "/v1", 404}, {"GET", "/%761", 404}, {"GET", "//", 404},
	} {
		req := httptest.NewRequest(tc.method, "/studio"+tc.route+"?key=private-test-value", nil)
		req.RemoteAddr = "192.168.1.21:48021"
		req.Host = "injected.example"
		req.Header.Set("Accept-Language", "zh-CN, en;q=0.5")
		rec := httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		require.Equal(t, tc.status, rec.Code, tc.route)
		if tc.status == 200 {
			require.Equal(t, "no-store", rec.Header().Get("Cache-Control"))
			require.Equal(t, "zh", rec.Header().Get("Content-Language"))
			if tc.method == "HEAD" {
				require.Empty(t, rec.Body.String())
			} else {
				require.Contains(t, rec.Body.String(), "http://192.168.1.20:18090/studio/v1")
				require.Contains(t, rec.Body.String(), "项目密钥")
				require.NotContains(t, rec.Body.String(), "injected.example")
				require.NotContains(t, rec.Body.String(), "private-test-value")
			}
		}
		req.RemoteAddr = "192.168.2.21:48021"
		rec = httptest.NewRecorder()
		handler.ServeHTTP(rec, req)
		require.Equal(t, 403, rec.Code)
	}
}
