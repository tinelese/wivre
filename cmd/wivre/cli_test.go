package main

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"runtime"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/server"
)

func callCLI(t *testing.T, want int, input string, args ...string) (string, string) {
	t.Helper()
	var out, diag bytes.Buffer
	cli := commandLine{stdin: strings.NewReader(input), stdout: &out, stderr: &diag}
	if rc := cli.run(t.Context(), args); rc != want {
		t.Fatalf("command %q returned %d, expected %d. diagnostics %s", args[0], rc, want, diag.String())
	}
	if want != 0 && out.Len() != 0 {
		t.Fatal("unexpected data on stdout on failure")
	}
	if slices.Contains(args, "--json") {
		stream := out.Bytes()
		if want != 0 {
			stream = diag.Bytes()
		}
		if !json.Valid(stream) {
			t.Errorf("%s did not emit one JSON value", args[0])
		}
	}
	return out.String(), diag.String()
}

func TestCommandDispatchDoesNotBootServer(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("WIVRE_SERVER_PORT", "bad-port")
	for _, cmd := range []string{"-v", "version", "--version"} {
		out, diag := callCLI(t, 0, "", cmd)
		if out != build.Version+"\n" || diag != "" {
			t.Fatalf("unexpected %s output %q, %q", cmd, out, diag)
		}
	}
	for _, cmd := range []string{"help", "--help", "serve", "init", "version", "reload", "config", "status", "doctor", "ask", "usage", "models", "agent-recovery", "build-info"} {
		if help, _ := callCLI(t, 0, "", "help", cmd); !strings.Contains(help, "wivre ") {
			t.Errorf("no help for %s", cmd)
		}
	}
	callCLI(t, 0, "", "version", "--json")
	callCLI(t, 0, "", "build-info", "--json")
	for _, args := range [][]string{
		{"versoin", "--json"}, {"--unknown"}, {"help", "one", "two"},
		{"serve", "extra"}, {"version", "--beta"}, {"version", "--check", "--beta", "--stable"},
		{"ask", "--json"}, {"config", "get", "--config="}, {"init", "--config", "x.toml"}, {"config", "wrong"},
		{"models", "--timeout", "0s"}, {"status", "--timeout", "2h"}, {"doctor", "--timeout", "z", "--json"},
		{"ask", "--api-key", "sensitive", "--json"}, {"usage", "--url", "http://localhost", "--config", "foo.json"},
	} {
		_, diag := callCLI(t, 2, "", args...)
		if strings.Contains(diag, "sensitive") {
			t.Error("unknown flags leaked to stderr")
		}
	}
	if entries, err := os.ReadDir("."); err != nil || len(entries) > 0 {
		t.Fatal("CLI unexpectedly created files")
	}
}

func TestConfigurationAndEnvironment(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("WIVRE_SERVER_PORT", "")
	t.Setenv("AXONHUB_SERVER_PORT", "")
	if err := os.Unsetenv("AXONHUB_SERVER_PORT"); err != nil {
		t.Fatal(err)
	}
	t.Setenv("WIVRE_URL", "https://gateway.invalid/proxy/")
	callCLI(t, 0, "", "init", "--json")
	st, err := os.Stat("config.yml")
	if err != nil {
		t.Fatal(err)
	}
	if runtime.GOOS != "windows" && st.Mode().Perm()&0077 != 0 {
		t.Fatalf("starter file permissions %o", st.Mode().Perm())
	}
	callCLI(t, 1, "", "init")
	callCLI(t, 1, "", "init", "--config", "config.yml")
	callCLI(t, 0, "", "config", "validate", "--json")
	if out, _ := callCLI(t, 0, "", "config", "get", "server.port"); out != "8090\n" {
		t.Fatalf("port %q", out)
	}
	for opt, want := range map[cliOptions]string{
		{}:                               "https://gateway.invalid/proxy",
		{root: "http://localhost:8000/"}: "http://localhost:8000",
		{config: "config.yml"}:           "http://127.0.0.1:8090",
	} {
		if s, err := destination(opt); err != nil || s != want {
			t.Errorf("destination %q expected %q, %v", s, want, err)
		}
	}
	t.Setenv("AXONHUB_SERVER_PORT", "8007")
	if out, _ := callCLI(t, 0, "", "config", "get", "server.port"); out != "8007\n" {
		t.Fatalf("legacy env %q", out)
	}
	t.Setenv("WIVRE_SERVER_PORT", "8988")
	if out, _ := callCLI(t, 0, "", "config", "get", "--config", "config.yml", "server.port"); out != "8988\n" {
		t.Fatalf("WIVRE env %q", out)
	}
	callCLI(t, 0, "", "config", "get", "server.port", "--json")
	callCLI(t, 2, "", "config", "get", "credentials")
	callCLI(t, 1, "", "config", "validate", "--config", "absent.yml")
	callCLI(t, 2, "", "config", "preview", "-f", "pickle")
	if _, err := os.Stat("wivre.db"); !os.IsNotExist(err) {
		t.Fatal("config opened a database")
	}
	if err := os.Rename("config.yml", "config.yaml"); err != nil {
		t.Fatal(err)
	}
	callCLI(t, 1, "", "init")
	callCLI(t, 0, "", "init", "--config", "custom file.yml")
	t.Setenv("WIVRE_SERVER_PORT", "65536")
	callCLI(t, 1, "", "config", "validate", "--json")
	t.Setenv("WIVRE_SERVER_PORT", "8999")
	t.Setenv("WIVRE_DB_DIALECT", "unrecognized")
	callCLI(t, 1, "", "config", "validate")
}

func TestPreviewDoesNotRevealConnectionData(t *testing.T) {
	t.Chdir(t.TempDir())
	cfg := `server:
  public_url: https://private.invalid/
  ip_access_control:
    redirect_url: https://private.invalid/blocked
db:
  dsn: "file:private.invalid"
  read_replica:
    read_dsn: "file:private.invalid"
cache:
  redis:
    addrs: ["private.invalid:6379"]
    url: "redis://private.invalid"
    password: "private.invalid"
    sentinel_password: "private.invalid"
oidc:
  providers:
    - id: example
      issuer_url: "https://private.invalid"
      client_secret: "private.invalid"
`
	if err := os.WriteFile("config.yml", []byte(cfg), 0600); err != nil {
		t.Fatal(err)
	}
	for _, cmd := range [][]string{{"config", "preview"}, {"config", "preview", "--json"}, {"config", "preview", "-f", "json"}, {"config", "get", "db.dsn"}} {
		out, diag := callCLI(t, 0, "", cmd...)
		if !strings.Contains(out, "[redacted]") || strings.Contains(out+diag, "private.invalid") {
			t.Error("unmasked preview")
		}
	}
	src, _, err := inspectConfig("")
	if err != nil {
		t.Fatal(err)
	}
	_ = previewConfig(src)
	if src.OIDC.Providers[0].ClientSecret != "private.invalid" || src.Cache.Redis.Addrs[0] != "private.invalid:6379" {
		t.Fatal("masked the original configuration")
	}
	t.Setenv("WIVRE_SERVER_PORT", "private.invalid")
	_, diag := callCLI(t, 1, "", "config", "preview", "--json")
	if strings.Contains(diag, "private.invalid") {
		t.Error("decoder error leaked input")
	}
}

func TestClientRootsAndListeners(t *testing.T) {
	for _, s := range []string{"http://example.org", "https://e?", "https://e?secret=yes", "https://user@e", "https://x:0", "https://x:65536", "https://x:", "https://x/%2e/", "https://x/../", "https://x/#f", "https://x//y", "https://x\\y/", "file:///tmp/file", ""} {
		if _, err := gatewayRoot(s); err == nil {
			t.Errorf("accepted malformed gateway %s", s)
		}
	}
	for host, want := range map[string]string{"0.0.0.0": "127.0.0.1", "localhost": "127.0.0.1", "::": "[::1]", "::1": "[::1]", "127.0.0.9": "127.0.0.9"} {
		got, err := localGatewayURL(server.Config{Host: host, Port: 9123, BasePath: "/one/two"})
		if err != nil || got != "http://"+want+":9123/one/two" {
			t.Errorf("local gateway %q, %v", got, err)
		}
	}
	if _, err := localGatewayURL(server.Config{Host: "192.0.2.5", Port: 80}); err == nil {
		t.Fatal("external address was automatically selected")
	}
}

func TestCLIQueries(t *testing.T) {
	t.Setenv("WIVRE_API_KEY", "synthetic-project-key")
	var answers atomic.Int32
	const prompt = "你好\nWorld\n"
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		key := ""
		if strings.HasPrefix(r.URL.Path, "/studio/v1/") {
			key = "Bearer synthetic-project-key"
		}
		if r.Header.Get("Authorization") != key {
			t.Error("unexpected authorization")
		}
		if (r.Method == http.MethodPost) != (r.URL.Path == "/studio/v1/chat/completions") {
			t.Error("unexpected method")
		}
		switch r.URL.Path {
		case "/studio/health":
			fmt.Fprint(w, `{"status":"healthy","version":"v1.0.0-beta27","uptime":"2s"}`)
		case "/studio/admin/system/status":
			fmt.Fprint(w, `{"isInitialized":false}`)
		case "/studio/v1/models":
			fmt.Fprint(w, `{"object":"list","data":[{"id":"test-A"},{"id":"test-B"}]}`)
		case "/studio/v1/usage":
			fmt.Fprint(w, `{"request_count":7,"total_tokens":1100,"total_cost":0.123456789123456789}`)
		case "/studio/v1/chat/completions":
			answers.Add(1)
			var body struct {
				Model    string
				Stream   *bool
				Messages []struct{ Role, Content string }
			}
			if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.Stream == nil || *body.Stream || body.Model != "test-A" || len(body.Messages) != 1 || body.Messages[0].Role != "user" || body.Messages[0].Content != prompt {
				t.Error("request changed")
			}
			fmt.Fprint(w, `{"choices":[{"message":{"content":"ready\u001b!\n"},"finish_reason":"length"}],"usage":{"total_tokens":12}}`)
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()
	t.Setenv("WIVRE_URL", srv.URL+"/studio/")
	for _, tc := range []struct{ cmd, want string }{
		{"doctor", `"isInitialized":false`}, {"status", `"status":"healthy"`}, {"models", "test-B"}, {"usage", "0.123456789123456789"},
	} {
		out, _ := callCLI(t, 0, "", tc.cmd, "--json")
		if !strings.Contains(out, tc.want) {
			t.Errorf("wrong %s response", tc.cmd)
		}
	}
	out, diag := callCLI(t, 0, prompt, "ask", "--model", "test-A")
	if out != "ready!\n" || !strings.Contains(diag, "length") {
		t.Error("terminal output or finish reason")
	}
	callCLI(t, 0, prompt, "ask", "--model", "test-A", "--json")
	if out, _ := callCLI(t, 0, "", "models"); out != "test-A\ntest-B\n" {
		t.Fatal("models cannot be piped")
	}
	for _, input := range []string{"", "  \t\n", "\xff", strings.Repeat("x", maxPromptBytes+1)} {
		callCLI(t, 2, input, "ask", "--model", "test-A")
	}
	for _, arg := range []string{"--json", "--help", "-h"} {
		callCLI(t, 2, prompt, "ask", "--model", arg)
	}
	if answers.Load() != 2 {
		t.Error("unexpected chat call count")
	}
	t.Setenv("WIVRE_API_KEY", "")
	callCLI(t, 1, "", "models", "--json")
}

func TestCLIRejectsRedirectsAndInvalidReplies(t *testing.T) {
	t.Setenv("WIVRE_API_KEY", "private-key-value")
	var followed atomic.Bool
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/redirect/v1/models":
			http.Redirect(w, r, "/other", http.StatusFound)
		case "/other":
			followed.Store(true)
		case "/missing/v1/models":
			http.NotFound(w, r)
		case "/denied/v1/models":
			http.Error(w, "private-key-value", 403)
		case "/broken/v1/models":
			fmt.Fprint(w, "<html>private-key-value</html>")
		case "/empty/v1/models":
			fmt.Fprint(w, `{"object":"list","data":[]}`)
		case "/timeout/v1/models":
			<-r.Context().Done()
		case "/oversize/v1/models":
			_, _ = io.WriteString(w, strings.Repeat("x", maxResultBytes+1))
		default:
			fmt.Fprint(w, "{}")
		}
	}))
	defer srv.Close()
	for _, part := range []string{"redirect", "denied", "missing", "broken", "incomplete", "oversize", "timeout"} {
		args := []string{"models", "--url", srv.URL + "/" + part, "--json"}
		if part == "timeout" {
			args = append(args, "--timeout", "50ms")
		}
		_, diag := callCLI(t, 1, "", args...)
		if strings.Contains(diag, "private-key-value") {
			t.Fatal("error contained project key")
		}
	}
	if followed.Load() {
		t.Error("followed redirect")
	}
	callCLI(t, 0, "", "models", "--url", srv.URL+"/empty", "--json")
	cancelled, cancel := context.WithCancel(t.Context())
	cancel()
	c := gatewayClient{client: srv.Client(), root: srv.URL}
	if err := c.request(cancelled, "/never", "", nil, &struct{}{}); err != context.Canceled {
		t.Error("did not preserve cancellation")
	}
}

func TestConfigurationValidatesIPRulesBeforeSignalling(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.WriteFile("config.yaml", []byte("server:\n  trusted_proxies: [not-an-address]\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if out, _ := callCLI(t, 0, "", "init", "--config", "config.yml"); !strings.Contains(out, "wivre serve --config config.yml") {
		t.Fatal("explicit config path was lost")
	}
	if _, diag := callCLI(t, 1, "", "config", "validate", "--config", "config.yaml"); !strings.Contains(diag, "trusted_proxies") {
		t.Error("invalid proxy accepted")
	}
	callCLI(t, 0, "", "config", "validate", "--config", "config.yml")
	if err := os.WriteFile("config.yaml", []byte("server:\n  pid_file: test.pid\n  ip_access_control:\n    enabled: true\n    allowed_ips: [invalid-rule]\n"), 0600); err != nil {
		t.Fatal(err)
	}
	for _, args := range [][]string{{"config", "validate"}, {"reload"}} {
		_, diag := callCLI(t, 1, "", append(args, "--config", "config.yaml")...)
		if !strings.Contains(diag, "ip_access_control") || strings.Contains(diag, "invalid-rule") {
			t.Fatal("invalid rule handling")
		}
	}
}
