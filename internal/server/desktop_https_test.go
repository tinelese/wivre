package server

import (
	"bufio"
	"context"
	"crypto/tls"
	"crypto/x509"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/pkg/loopbacktls"
	"github.com/tinelese/wivre/internal/server/biz"
)

func TestDesktopHTTPSCodex(t *testing.T) {
	h := newCodexRouteHarness(t)
	require.NoError(t, h.system.SetCodexCompatibilitySettings(h.ctx, biz.CodexCompatibilitySettings{Enabled: true, ChannelID: &h.source.ID}))
	dir := t.TempDir()
	gateway := New(Config{Host: "127.0.0.1", BasePath: "/studio"})
	var whoami, checks atomic.Int32
	gateway.Any("/*path", gin.WrapH(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.TLS != nil && r.Header.Get("Authorization") == "Bearer "+h.key.Key {
			switch r.URL.Path {
			case "/codex/v1/user-auth-credential/whoami":
				whoami.Add(1)
			case "/codex/api/codex/accounts/check":
				checks.Add(1)
			}
		}
		h.router.ServeHTTP(w, r)
	})))
	port, err := gateway.StartDesktop(t.Context(), func(e error) { t.Errorf("gateway listener: %v", e) }, dir)
	require.NoError(t, err)
	defer gateway.Shutdown(context.Background())
	require.Positive(t, port)
	require.False(t, gateway.Config.HTTPS.Enabled, "LAN sharing must remain independent")
	caPath := filepath.Join(dir, "tls", loopbacktls.CAFile)
	ca, err := os.ReadFile(caPath)
	require.NoError(t, err)
	roots := x509.NewCertPool()
	require.True(t, roots.AppendCertsFromPEM(ca))
	client := &http.Client{Transport: &http.Transport{TLSClientConfig: &tls.Config{MinVersion: tls.VersionTLS12, RootCAs: roots}, ForceAttemptHTTP2: true}, Timeout: 5 * time.Second}
	defer client.CloseIdleConnections()
	addr := fmt.Sprintf("127.0.0.1:%d", port)
	secure := "https://" + addr
	plain := "http://" + gateway.server.Addr
	for origin, proto := range map[string]int{plain: 1, secure: 2} {
		for key, status := range map[string]int{"": 401, "wrong": 401, h.key.Key: 200} {
			req, err := http.NewRequestWithContext(t.Context(), http.MethodGet, origin+"/studio/codex/api/codex/accounts/check", nil)
			require.NoError(t, err)
			if key != "" {
				req.Header.Set("Authorization", "Bearer "+key)
			}
			resp, err := client.Do(req)
			require.NoError(t, err)
			_, err = io.Copy(io.Discard, resp.Body)
			require.NoError(t, err)
			require.NoError(t, resp.Body.Close())
			require.Equal(t, status, resp.StatusCode)
			require.Equal(t, proto, resp.ProtoMajor)
		}
	}
	require.EqualValues(t, 1, checks.Load())
	checks.Store(0)
	t.Run("app-server", func(t *testing.T) {
		binary := os.Getenv("PROBE_TEST_CODEX")
		if binary == "" {
			t.Skip("set PROBE_TEST_CODEX to the packaged Codex binary")
		}
		checkDesktopAccount(t, binary, secure+"/studio/codex", caPath, h.key.Key)
		require.Positive(t, whoami.Load())
		require.Positive(t, checks.Load())
		t.Logf("Authenticated desktop TLS requests: whoami=%d accounts/check=%d", whoami.Load(), checks.Load())
	})
	client.CloseIdleConnections()
	require.NoError(t, gateway.Shutdown(t.Context()))
	for _, endpoint := range []string{addr, gateway.server.Addr} {
		conn, err := net.DialTimeout("tcp4", endpoint, time.Second)
		if conn != nil {
			conn.Close()
		}
		require.Error(t, err)
	}
}

func TestDesktopHTTPSFailurePreservesWorkspace(t *testing.T) {
	dir := t.TempDir()
	require.NoError(t, os.WriteFile(filepath.Join(dir, "tls"), []byte("preserve"), 0o600))
	gateway := New(Config{Host: "127.0.0.1"})
	gateway.GET("/ready", func(c *gin.Context) { c.Status(http.StatusOK) })
	port, err := gateway.StartDesktop(t.Context(), func(e error) { t.Errorf("gateway listener: %v", e) }, dir)
	require.NoError(t, err)
	defer gateway.Shutdown(context.Background())
	require.Zero(t, port)
	client := http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get("http://" + gateway.server.Addr + "/ready")
	require.NoError(t, err)
	require.NoError(t, resp.Body.Close())
	require.Equal(t, http.StatusOK, resp.StatusCode)
	data, err := os.ReadFile(filepath.Join(dir, "tls"))
	require.NoError(t, err)
	require.Equal(t, "preserve", string(data))
}

func checkDesktopAccount(t *testing.T, binary, base, caPath, key string) {
	t.Helper()
	home := t.TempDir()
	auth, err := json.Marshal(map[string]string{"personal_access_token": key})
	require.NoError(t, err)
	require.NoError(t, os.WriteFile(filepath.Join(home, "auth.json"), auth, 0o600))
	cfg := fmt.Sprintf("model_provider=\"openai\"\nopenai_base_url=%q\nchatgpt_base_url=%q\ncli_auth_credentials_store=\"file\"\n[analytics]\nenabled=false\n[features]\nplugins=false\napps=false\n", base, base)
	require.NoError(t, os.WriteFile(filepath.Join(home, "config.toml"), []byte(cfg), 0o600))
	ctx, cancel := context.WithTimeout(t.Context(), 40*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, binary, "app-server")
	cmd.Dir = t.TempDir()
	cmd.Env = []string{"PATH=" + os.Getenv("PATH"), "HOME=" + home, "CODEX_HOME=" + home, "CODEX_AUTHAPI_BASE_URL=" + base, "CODEX_CA_CERTIFICATE=" + caPath, "NO_PROXY=127.0.0.1,localhost", "HTTPS_PROXY=http://127.0.0.1:1", "HTTP_PROXY=http://127.0.0.1:1"}
	in, err := cmd.StdinPipe()
	require.NoError(t, err)
	out, err := cmd.StdoutPipe()
	require.NoError(t, err)
	require.NoError(t, cmd.Start())
	defer func() { in.Close(); cancel(); _ = cmd.Wait() }()
	scanner := bufio.NewScanner(out)
	scanner.Buffer(nil, 2<<20)
	send := func(message string) { _, err := fmt.Fprintln(in, message); require.NoError(t, err) }
	receive := func(id int64) gjson.Result {
		t.Helper()
		for scanner.Scan() {
			message := gjson.ParseBytes(scanner.Bytes())
			if message.Get("id").Int() != id {
				continue
			}
			require.False(t, message.Get("error").Exists(), "app-server: %s", message.Get("error.message").String())
			return message.Get("result")
		}
		t.Fatalf("no app-server response %d: %v, %v", id, scanner.Err(), ctx.Err())
		return gjson.Result{}
	}
	send(`{"method":"initialize","id":1,"params":{"clientInfo":{"name":"wivre_test","version":"1.0.0"},"capabilities":{"experimentalApi":true}}}`)
	require.True(t, receive(1).Exists())
	send(`{"method":"initialized","params":{}}`)
	for i, refresh := range []bool{false, true} {
		id := int64(i) + 2
		send(fmt.Sprintf(`{"method":"account/read","id":%d,"params":{"refreshToken":%t}}`, id, refresh))
		result := receive(id)
		assert.NotEmpty(t, result.Get("account.type").String(), "account/read refresh=%t", refresh)
		assert.Equal(t, "display name", result.Get("account.email").String())
	}
}
