package main

import (
	"bufio"
	"bytes"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/tinelese/wivre/internal/server"
)

func TestServePortPromptPolicy(t *testing.T) {
	t.Chdir(t.TempDir())
	t.Setenv("WIVRE_SERVER_PORT", "")
	t.Setenv("WIVRE_SERVER_PID_FILE", "")
	callCLI(t, 0, "", "init")
	cfg, _, err := inspectConfig("")
	if err != nil {
		t.Fatal(err)
	}
	if !allowPortChoice(cfg.APIServer, false) || allowPortChoice(cfg.APIServer, true) {
		t.Fatal("automatic starter file and --config should have different port policies")
	}
	if allowPortChoice(server.Config{Port: 8091}, false) || allowPortChoice(server.Config{Port: 8090, PidFile: "server.pid"}, false) {
		t.Fatal("custom or managed listener allowed an alternate port")
	}
	c := commandLine{stdin: strings.NewReader("9090\n"), stdout: io.Discard, stderr: io.Discard}
	if c.serverPortPrompt(cfg.APIServer, false) != nil {
		t.Fatal("redirected streams allowed a prompt")
	}
	null, err := os.Open(os.DevNull)
	if err != nil {
		t.Fatal(err)
	}
	defer null.Close()
	if terminalStream(null) {
		t.Fatal("null device treated as a terminal")
	}
	t.Setenv("WIVRE_SERVER_PORT", "8090")
	if allowPortChoice(cfg.APIServer, false) {
		t.Fatal("an environment override must take priority, even for 8090")
	}
	callCLI(t, 2, "9090\n", "serve", "--json")
}

func busyPortError(port int) error {
	return fmt.Errorf("listen HTTP: %w", &net.OpError{
		Op: "listen", Net: "tcp", Addr: &net.TCPAddr{Port: port},
		Err: os.NewSyscallError("bind", addressInUse),
	})
}

func TestServePortRetriesAndShowsEffectiveURL(t *testing.T) {
	cfg := server.Config{Host: "::", Port: 8090, BasePath: "/studio",
		HTTPS: server.HTTPSConfig{Enabled: true, Port: 8443}}
	var diag bytes.Buffer
	p := &portPrompt{
		input:  bufio.NewScanner(strings.NewReader("\n-1\n+2\n1.2\nabc\n0\n65536\n8443\n1\r\n 65535 \r\n")),
		output: &diag,
	}
	var attempts []int
	err := p.listen(t.Context(), &cfg, func() error {
		attempts = append(attempts, cfg.Port)
		if cfg.Port == 65535 {
			return nil
		}
		return busyPortError(cfg.Port)
	})
	if err != nil || !slices.Equal(attempts, []int{8090, 1, 65535}) {
		t.Fatalf("attempted %v: %v", attempts, err)
	}
	for _, text := range []string{"8090 is already in use", "1 is already in use", "reserved for HTTPS", "q to cancel"} {
		if !strings.Contains(diag.String(), text) {
			t.Errorf("missing %q in %q", text, diag.String())
		}
	}
	diag.Reset()
	c := commandLine{stderr: &diag}
	c.showServerAddress(cfg, true)
	if !strings.Contains(diag.String(), "http://[::1]:65535/studio/") ||
		!strings.Contains(diag.String(), `wivre status --url "http://[::1]:65535/studio"`) ||
		strings.Contains(diag.String(), ":8090/") {
		t.Fatal(diag.String())
	}
}

func TestServePortCancelAndUnrelatedFailures(t *testing.T) {
	cfg := server.Config{Port: 8090}
	for _, input := range []string{"", "q\n", "QUIT\n", " cancel \r\n", "0\n"} {
		p := &portPrompt{input: bufio.NewScanner(strings.NewReader(input)), output: io.Discard}
		err := p.listen(t.Context(), &cfg, func() error { return busyPortError(8090) })
		if err == nil || !strings.Contains(err.Error(), "canceled") || cfg.Port != 8090 {
			t.Errorf("input %q yielded port %d, error %v", input, cfg.Port, err)
		}
	}
	var diag bytes.Buffer
	p := &portPrompt{input: bufio.NewScanner(strings.NewReader("9090\n")), output: &diag}
	for _, failure := range []error{nil, os.ErrPermission, busyPortError(8443), errors.New("address already in use")} {
		if err := p.listen(t.Context(), &cfg, func() error { return failure }); err != failure {
			t.Errorf("unexpected result for %v: %v", failure, err)
		}
	}
	if diag.Len() != 0 {
		t.Fatal("prompted on success, HTTPS collision or non-bind error")
	}
	var disabled *portPrompt
	err := disabled.listen(t.Context(), &cfg, func() error { return busyPortError(8090) })
	if !errors.Is(err, addressInUse) {
		t.Fatal("non-interactive startup must preserve the listen error")
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if !errors.Is(p.listen(ctx, &cfg, func() error { return nil }), context.Canceled) {
		t.Fatal("canceled startup attempted to bind")
	}
}

func TestServePortRetriesRealBindAfterProbe(t *testing.T) {
	// Use only ephemeral loopback ports. Simulate a second process claiming
	// the first choice between the probe and the real Server.Start call.
	listen := func() (net.Listener, int) {
		ln, err := net.Listen("tcp", "127.0.0.1:0")
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = ln.Close() })
		return ln, ln.Addr().(*net.TCPAddr).Port
	}
	_, busy := listen()
	first, firstPort := listen()
	last, lastPort := listen()
	p := &portPrompt{input: bufio.NewScanner(strings.NewReader(fmt.Sprintf("%d\n%d\n", firstPort, lastPort))), output: io.Discard}
	cfg := server.Config{Host: "127.0.0.1", Port: busy, BasePath: "/studio"}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}
	if err := p.probe(t.Context(), &cfg); err != nil || cfg.Port != firstPort {
		t.Fatalf("probe chose %d: %v", cfg.Port, err)
	}
	claimed, err := net.Listen("tcp", first.Addr().String())
	if err != nil {
		t.Fatal(err)
	}
	defer claimed.Close()
	srv := server.New(cfg)
	srv.GET("/ready", func(c *gin.Context) { c.Status(http.StatusNoContent) })
	if err := last.Close(); err != nil {
		t.Fatal(err)
	}
	if err := p.listen(t.Context(), &srv.Config, func() error {
		return srv.Start(t.Context(), func(err error) { t.Errorf("server failed: %v", err) })
	}); err != nil {
		t.Fatal(err)
	}
	defer func() {
		if err := srv.Shutdown(t.Context()); err != nil {
			t.Error(err)
		}
	}()
	if srv.Config.Port != lastPort {
		t.Fatalf("server used %d, want %d", srv.Config.Port, lastPort)
	}
	root, err := localGatewayURL(srv.Config)
	if err != nil {
		t.Fatal(err)
	}
	client := http.Client{Timeout: 3 * time.Second}
	resp, err := client.Get(root + "/ready")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusNoContent {
		t.Fatal(resp.Status)
	}
}
