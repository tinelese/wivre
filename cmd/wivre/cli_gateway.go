package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/url"
	"os"
	"strconv"
	"strings"
	"unicode"
	"unicode/utf8"

	"github.com/tinelese/wivre/internal/server"
)

const (
	maxPromptBytes = 1 << 20
	maxResultBytes = 8 << 20
)

// Keep authority explicit. A config or proxy public_url must never decide
// which remote host receives a Wivre project key.
func gatewayRoot(raw string) (string, error) {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Hostname() == "" || u.User != nil || u.Opaque != "" || u.ForceQuery || u.RawQuery != "" ||
		strings.ContainsAny(raw, "#\\") || strings.HasSuffix(u.Host, ":") || u.EscapedPath() != u.Path {
		return "", usageError("use a gateway root without credentials, query or fragment")
	}
	if port := u.Port(); port != "" {
		n, err := strconv.Atoi(port)
		if err != nil || n < 1 || n > 65535 {
			return "", usageError("invalid gateway port")
		}
	}
	if u.Scheme != "https" {
		host := u.Hostname()
		if u.Scheme != "http" || (!strings.EqualFold(host, "localhost") && !net.ParseIP(host).IsLoopback()) {
			return "", usageError("use HTTPS for remote gateways or HTTP on loopback")
		}
	}
	prefix, err := server.NormalizeBasePath(u.Path)
	if err != nil {
		return "", usageError("invalid gateway base path")
	}
	u.Path = prefix
	return u.String(), nil
}

func destination(opt cliOptions) (string, error) {
	if opt.root != "" {
		return gatewayRoot(opt.root)
	}
	if opt.config == "" {
		if raw := os.Getenv("WIVRE_URL"); raw != "" {
			return gatewayRoot(raw)
		}
	}
	cfg, _, err := inspectConfig(opt.config)
	if err != nil {
		return "", err
	}
	if err := validateConfig(cfg); err != nil {
		return "", err
	}
	return localGatewayURL(cfg.APIServer)
}

func localGatewayURL(cfg server.Config) (string, error) {
	host := cfg.Host
	ip := net.ParseIP(host)
	switch {
	case host == "" || host == "0.0.0.0" || strings.EqualFold(host, "localhost"):
		host = "127.0.0.1"
	case host == "::":
		host = "::1"
	case !ip.IsLoopback():
		// A listener bound only to an external interface needs an explicit HTTPS endpoint.
		return "", errors.New("the configured listener is not on loopback. Set --url to the gateway HTTPS address")
	}
	return gatewayRoot("http://" + net.JoinHostPort(host, strconv.Itoa(cfg.Port)) + cfg.BasePath)
}

type gatewayClient struct {
	client *http.Client
	root   string
}

func (g gatewayClient) request(ctx context.Context, path, key string, payload, reply any) error {
	var body io.Reader
	method := http.MethodGet
	if payload != nil {
		raw, err := json.Marshal(payload)
		if err != nil {
			return fmt.Errorf("encode request: %w", err)
		}
		body = bytes.NewReader(raw)
		method = http.MethodPost
	}
	req, err := http.NewRequestWithContext(ctx, method, g.root+path, body)
	if err != nil {
		return errors.New("cannot construct gateway request")
	}
	req.Header.Set("Accept", "application/json")
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if key != "" {
		req.Header.Set("Authorization", "Bearer "+key)
	}
	resp, err := g.client.Do(req)
	if err != nil {
		if errors.Is(err, context.DeadlineExceeded) {
			return errors.New("the gateway did not respond before the timeout")
		}
		if errors.Is(err, context.Canceled) {
			return context.Canceled
		}
		return errors.New("could not connect to the gateway. Check the URL, certificate and listener")
	}
	defer resp.Body.Close()
	switch {
	case resp.StatusCode == 401 || resp.StatusCode == 403:
		if key != "" {
			return fmt.Errorf("HTTP %d. Check the Wivre project key and permissions", resp.StatusCode)
		}
		return fmt.Errorf("HTTP %d. The gateway did not allow the status check", resp.StatusCode)
	case resp.StatusCode >= 300 && resp.StatusCode < 400:
		return errors.New("the gateway redirected the request. Supply the final URL including its base path")
	case resp.StatusCode == 404:
		return errors.New("HTTP 404. Check the gateway base path and model")
	case resp.StatusCode != http.StatusOK:
		return fmt.Errorf("gateway returned HTTP %d", resp.StatusCode)
	}
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxResultBytes+1))
	if err != nil {
		return errors.New("gateway response was interrupted")
	}
	if len(data) > maxResultBytes {
		return errors.New("gateway response exceeds 8 MiB")
	}
	if json.Unmarshal(data, reply) != nil {
		return errors.New("invalid JSON from the gateway. Use the gateway root, including any base path")
	}
	return nil
}

func terminalText(value string) string {
	// Output from the gateway is data, even on an interactive terminal.
	return strings.Map(func(r rune) rune {
		if r != '\n' && r != '\t' && unicode.IsControl(r) {
			return -1
		}
		return r
	}, value)
}

func (c commandLine) readPrompt() ([]byte, error) {
	input := io.LimitReader(c.stdin, maxPromptBytes+1)
	if f, ok := c.stdin.(*os.File); ok {
		if stat, err := f.Stat(); err == nil && stat.Mode()&os.ModeCharDevice != 0 && f.Name() != os.DevNull {
			if !c.json {
				fmt.Fprint(c.stderr, "Prompt  ›  ")
			}
			line, err := bufio.NewReader(input).ReadBytes('\n')
			if err != nil && !errors.Is(err, io.EOF) {
				return nil, err
			}
			return bytes.TrimSuffix(bytes.TrimSuffix(line, []byte("\n")), []byte("\r")), nil
		}
	}
	return io.ReadAll(input)
}

func (c commandLine) query(ctx context.Context, cmd string, opt cliOptions) error {
	root, err := destination(opt)
	if err != nil {
		return err
	}
	g := gatewayClient{root: root, client: &http.Client{
		Timeout:       opt.timeout,
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	}}
	if cmd == "status" || cmd == "doctor" {
		var result struct {
			URL         string `json:"url"`
			Status      string `json:"status"`
			Version     string `json:"version"`
			Uptime      string `json:"uptime"`
			Initialized *bool  `json:"isInitialized,omitempty"`
		}
		if err := g.request(ctx, "/health", "", nil, &result); err != nil {
			return err
		}
		if result.Status != "healthy" || result.Version == "" {
			return errors.New("invalid or unhealthy gateway response")
		}
		result.URL = root
		result.Initialized = nil
		summary := fmt.Sprintf("Wivre  %s   ·   healthy\n\n  Console   %s/\n  Uptime    %s", terminalText(result.Version), root, terminalText(result.Uptime))
		if cmd == "doctor" {
			var state struct {
				Initialized *bool `json:"isInitialized"`
			}
			if err := g.request(ctx, "/admin/system/status", "", nil, &state); err != nil {
				return err
			}
			if state.Initialized == nil {
				return errors.New("gateway did not report owner setup")
			}
			result.Initialized = state.Initialized
			summary += "\n  Owner     "
			if *state.Initialized {
				summary += "configured"
			} else {
				summary += "open the console to complete setup"
			}
		}
		return c.output(result, summary)
	}
	key := strings.TrimSpace(os.Getenv("WIVRE_API_KEY"))
	if key == "" || strings.ContainsFunc(key, func(r rune) bool { return unicode.IsSpace(r) || unicode.IsControl(r) }) {
		return errors.New("set WIVRE_API_KEY to a Wivre project key")
	}
	switch cmd {
	case "models":
		var models struct {
			Object string `json:"object"`
			Data   []struct {
				ID      string `json:"id"`
				OwnedBy string `json:"owned_by,omitempty"`
			} `json:"data"`
		}
		if err := g.request(ctx, "/v1/models", key, nil, &models); err != nil {
			return err
		}
		if models.Data == nil || models.Object != "list" {
			return errors.New("gateway did not return a model list")
		}
		lines := make([]string, 0, len(models.Data))
		for _, m := range models.Data {
			if m.ID == "" || strings.ContainsFunc(m.ID, unicode.IsControl) {
				return errors.New("invalid model ID returned by gateway")
			}
			lines = append(lines, m.ID)
		}
		if len(lines) == 0 && !c.json {
			_, err := fmt.Fprintln(c.stderr, "No models available to this key.")
			return err
		}
		return c.output(models, strings.Join(lines, "\n"))
	case "usage":
		var usage struct {
			Requests *int64      `json:"request_count"`
			Tokens   *int64      `json:"total_tokens"`
			Cost     json.Number `json:"total_cost"`
		}
		if err := g.request(ctx, "/v1/usage", key, nil, &usage); err != nil {
			return err
		}
		if usage.Requests == nil || usage.Tokens == nil || usage.Cost == "" {
			return errors.New("incomplete usage response")
		}
		return c.output(usage, fmt.Sprintf("Wivre  ·  Current project key\n\n  Usage records   %d\n  Tokens          %d\n  Known cost      %s", *usage.Requests, *usage.Tokens, usage.Cost))
	case "ask":
		raw, err := c.readPrompt()
		if err != nil {
			return errors.New("cannot read the prompt from stdin")
		}
		if len(raw) > maxPromptBytes || !utf8.Valid(raw) || len(bytes.TrimSpace(raw)) == 0 {
			return usageError("send a nonempty UTF-8 prompt of at most 1 MiB on stdin")
		}
		payload := map[string]any{"model": opt.model, "messages": []map[string]string{{"role": "user", "content": string(raw)}}, "stream": false}
		var answer struct {
			Model   string `json:"model"`
			Choices []struct {
				Message struct {
					Content *string `json:"content"`
				} `json:"message"`
				Finish string `json:"finish_reason"`
			} `json:"choices"`
			Usage json.RawMessage `json:"usage,omitempty"`
		}
		if err := g.request(ctx, "/v1/chat/completions", key, payload, &answer); err != nil {
			return err
		}
		if len(answer.Choices) == 0 || answer.Choices[0].Message.Content == nil {
			return errors.New("no text returned. Choose a Chat Completions text model")
		}
		first := answer.Choices[0]
		if !c.json && first.Finish != "" && first.Finish != "stop" {
			fmt.Fprintln(c.stderr, "Check the response. Finish reason:", terminalText(first.Finish))
		}
		return c.output(answer, terminalText(*first.Message.Content))
	default:
		return usageError("unknown client command")
	}
}
