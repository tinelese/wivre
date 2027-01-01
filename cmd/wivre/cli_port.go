package main

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"os"
	"strconv"
	"strings"

	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/server"
)

const defaultHTTPPort = 8090

type portPrompt struct {
	input  *bufio.Scanner
	output io.Writer
}

func terminalStream(stream any) bool {
	file, ok := stream.(*os.File)
	return ok && file != nil && foregroundTerminal(file.Fd())
}

func allowPortChoice(cfg server.Config, explicitConfig bool) bool {
	// A discovered config.yml from "wivre init" includes the default 8090.
	// An explicit --config or environment override always pins the port.
	return !explicitConfig && cfg.Port == defaultHTTPPort && cfg.PidFile == "" && os.Getenv("WIVRE_SERVER_PORT") == ""
}

func (c commandLine) serverPortPrompt(cfg server.Config, explicitConfig bool) *portPrompt {
	if c.json || !allowPortChoice(cfg, explicitConfig) ||
		!terminalStream(c.stdin) || !terminalStream(c.stdout) || !terminalStream(c.stderr) {
		return nil
	}
	return &portPrompt{input: bufio.NewScanner(c.stdin), output: c.stderr}
}

// Check before opening the database or starting the Fx startup deadline.
// The probe cannot reserve the port for Server.Start, so the actual bind
// goes through the same retry loop, with the same buffered input.
func (p *portPrompt) probe(ctx context.Context, cfg *server.Config) error {
	var lc net.ListenConfig
	return p.listen(ctx, cfg, func() error {
		ln, err := lc.Listen(ctx, "tcp", net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port)))
		if err != nil {
			return fmt.Errorf("listen HTTP: %w", err)
		}
		return ln.Close()
	})
}

func (p *portPrompt) listen(ctx context.Context, cfg *server.Config, start func() error) error {
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		err := start()
		if err == nil || p == nil || !errors.Is(err, addressInUse) {
			return err
		}
		// Server.Start also opens an optional HTTPS listener. Changing
		// the HTTP port cannot resolve a conflict on that listener.
		var op *net.OpError
		if !errors.As(err, &op) || op.Op != "listen" {
			return err
		}
		addr, ok := op.Addr.(*net.TCPAddr)
		if !ok || addr == nil || addr.Port != cfg.Port {
			return err
		}
		port, err := p.choose(ctx, *cfg)
		if err != nil {
			return err
		}
		cfg.Port = port
	}
}

func (p *portPrompt) choose(ctx context.Context, cfg server.Config) (int, error) {
	fmt.Fprintf(p.output, "\nHTTP port %d is already in use. Cancel if another Wivre instance is using the same database.\n", cfg.Port)
	for {
		if err := ctx.Err(); err != nil {
			return 0, err
		}
		if _, err := fmt.Fprint(p.output, "Choose a port for this run only (1-65535, q to cancel): "); err != nil {
			return 0, err
		}
		if !p.input.Scan() {
			if err := p.input.Err(); err != nil {
				return 0, fmt.Errorf("read HTTP port: %w", err)
			}
			fmt.Fprintln(p.output)
			return 0, errors.New("startup canceled")
		}
		line := strings.TrimSpace(p.input.Text())
		switch strings.ToLower(line) {
		case "q", "quit", "cancel":
			return 0, errors.New("startup canceled")
		}
		port, err := strconv.ParseUint(line, 10, 16)
		if err != nil || port == 0 {
			fmt.Fprintln(p.output, "Enter a whole number from 1 to 65535.")
			continue
		}
		if cfg.HTTPS.Enabled && int(port) == cfg.HTTPS.Port {
			fmt.Fprintf(p.output, "Port %d is reserved for HTTPS.\n", port)
			continue
		}
		return int(port), nil
	}
}

func (c commandLine) showServerAddress(cfg server.Config, changed bool) {
	root, err := localGatewayURL(cfg)
	if err != nil {
		if changed {
			fmt.Fprintf(c.stderr, "\n  Wivre  %s   ·   HTTP listener   %s%s/\n  Use your gateway's HTTPS URL for client commands.\n\n",
				build.Version, terminalText(net.JoinHostPort(cfg.Host, strconv.Itoa(cfg.Port))), cfg.BasePath)
		}
		return
	}
	fmt.Fprintf(c.stderr, "\n  Wivre  %s   ·   Web console   %s/\n", build.Version, root)
	if changed {
		fmt.Fprintf(c.stderr, "  Configuration unchanged. Use --url for this instance.\n  wivre status --url %q\n", root)
	}
	fmt.Fprintln(c.stderr)
}
