package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/tinelese/wivre/conf"
	"github.com/tinelese/wivre/internal/build"
	"github.com/tinelese/wivre/internal/release"
)

// The server and the client share a binary. Only the two explicit server
// entry points below may initialize Fx, open a database or start listeners.
type commandLine struct {
	stdin          io.Reader
	stdout, stderr io.Writer
	json           bool
}

type cliOptions struct {
	config, root, format, model string
	timeout                     time.Duration
	check, beta, stable         bool
}

type usageError string

func (e usageError) Error() string { return string(e) }

func (c commandLine) run(ctx context.Context, args []string) int {
	wantsJSON := slices.Contains(args, "--json")
	if err := c.execute(ctx, args); err != nil {
		code := 1
		var usage usageError
		if errors.As(err, &usage) {
			code = 2
		}
		if c.json || wantsJSON {
			_ = json.NewEncoder(c.stderr).Encode(map[string]any{"error": err.Error(), "code": code})
		} else {
			fmt.Fprintln(c.stderr, "wivre  · ", terminalText(err.Error()))
			if code == 2 {
				fmt.Fprintln(c.stderr, "Run 'wivre help' for a list of commands.")
			}
		}
		return code
	}
	return 0
}

func (c *commandLine) execute(ctx context.Context, args []string) error {
	cmd := "serve"
	if len(args) > 0 {
		cmd, args = args[0], args[1:]
	}
	switch cmd {
	case "-v", "--version":
		cmd = "version"
	case "-h", "--help", "help":
		if len(args) == 1 && slices.Contains([]string{"help", "-h", "--help"}, args[0]) {
			return c.help()
		}
		if len(args) == 1 {
			return c.execute(ctx, []string{args[0], "--help"})
		}
		if len(args) != 0 {
			return usageError("use wivre help [command]")
		}
		return c.help()
	case "agent-recovery":
		if len(args) == 1 && (args[0] == "--help" || args[0] == "-h") {
			return c.commandHelp(cmd)
		}
		return runAgentRecovery(args)
	}
	var opt cliOptions
	var key string
	flags := flag.NewFlagSet(cmd, flag.ContinueOnError)
	flags.SetOutput(io.Discard)
	if cmd == "config" {
		if len(args) == 0 || args[0] == "--help" || args[0] == "-h" {
			return c.commandHelp(cmd)
		}
		cmd, args = "config "+args[0], args[1:]
		if cmd == "config get" && len(args) > 0 && !strings.HasPrefix(args[0], "-") {
			key, args = args[0], args[1:]
		}
	}
	switch cmd {
	case "serve", "reload", "init", "config preview", "config get", "config validate", "doctor", "status", "models", "usage", "ask":
		flags.StringVar(&opt.config, "config", "", "configuration file")
	case "version", "build-info":
	default:
		return usageError("unknown command")
	}
	if cmd != "serve" {
		flags.BoolVar(&c.json, "json", false, "JSON output")
	}
	switch cmd {
	case "version":
		flags.BoolVar(&opt.check, "check", false, "look for releases on GitHub")
		flags.BoolVar(&opt.beta, "beta", false, "include beta releases")
		flags.BoolVar(&opt.stable, "stable", false, "stable releases only")
	case "config preview":
		flags.StringVar(&opt.format, "format", "yaml", "yaml or json")
		flags.StringVar(&opt.format, "f", "yaml", "yaml or json")
	case "status", "doctor", "models", "usage", "ask":
		timeout := 5 * time.Second
		if cmd == "ask" {
			timeout = 2 * time.Minute
			flags.StringVar(&opt.model, "model", "", "model ID")
		}
		flags.StringVar(&opt.root, "url", "", "gateway root (including any base path)")
		flags.DurationVar(&opt.timeout, "timeout", timeout, "request timeout")
	}
	// flag otherwise consumes a following switch as a string value. In
	// particular, "ask --model --help" must never send a billable prompt.
	for i, arg := range args {
		switch arg {
		case "--model", "-model", "--config", "-config":
			if i+1 == len(args) || strings.HasPrefix(args[i+1], "-") {
				return usageError("missing value for " + arg + " (use = for values beginning with a dash)")
			}
		}
	}
	if err := flags.Parse(args); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return c.commandHelp(cmd)
		}
		return usageError("invalid option for " + cmd + " (see wivre " + cmd + " --help)")
	}
	if cmd == "config get" && key == "" && flags.NArg() == 1 {
		key = flags.Arg(0)
	} else if flags.NArg() != 0 {
		return usageError("unexpected argument for " + cmd)
	}
	if hasFlag(flags, "config") && strings.TrimSpace(opt.config) == "" {
		return usageError("--config requires a path")
	}
	if hasFlag(flags, "url") && (strings.TrimSpace(opt.root) == "" || opt.config != "") {
		return usageError("supply either --url URL or --config FILE")
	}
	switch cmd {
	case "serve":
		if opt.config != "" {
			conf.SetConfigFile(opt.config)
		}
		return c.startServer(ctx, opt.config != "")
	case "init":
		return c.initConfig(opt.config)
	case "version":
		if (opt.beta && opt.stable) || ((opt.beta || opt.stable) && !opt.check) {
			return usageError("use wivre version --check [--stable | --beta]")
		}
		if !opt.check {
			return c.output(map[string]string{"version": build.Version}, build.Version)
		}
		info, err := release.Check(ctx, build.Version, opt.beta || (!opt.stable && release.IsBeta(build.Version)))
		if err != nil {
			return err
		}
		verdict := "No newer version"
		if info.HasUpdate {
			verdict = "Update available"
		} else if info.LatestVersion == "" {
			verdict = "No public release on this track"
		}
		return c.output(info, strings.TrimSpace(fmt.Sprintf("Wivre  %s\n%s  %s", info.CurrentVersion, verdict, info.LatestVersion))+"\n"+info.ReleaseURL)
	case "build-info":
		info := build.GetBuildInfo()
		return c.output(info, info.String())
	case "reload", "config preview", "config get", "config validate":
		return c.configuration(cmd, key, opt)
	default:
		if opt.timeout <= 0 || opt.timeout > time.Hour {
			return usageError("--timeout must be positive and at most 1h")
		}
		if cmd == "ask" && (strings.TrimSpace(opt.model) == "" || strings.TrimSpace(opt.model) != opt.model || strings.ContainsAny(opt.model, "\r\n\x00\t")) {
			return usageError("provide --model and send the prompt on standard input")
		}
		return c.query(ctx, cmd, opt)
	}
}

func hasFlag(flags *flag.FlagSet, name string) bool {
	provided := false
	flags.Visit(func(f *flag.Flag) { provided = provided || f.Name == name })
	return provided
}

func (c commandLine) output(value any, plain string) error {
	if c.json {
		return json.NewEncoder(c.stdout).Encode(value)
	}
	_, err := fmt.Fprintln(c.stdout, strings.TrimSuffix(plain, "\n"))
	return err
}

func (c commandLine) help() error {
	heading := "Wivre"
	if f, ok := c.stdout.(*os.File); ok && os.Getenv("NO_COLOR") == "" && os.Getenv("TERM") != "dumb" {
		if stat, err := f.Stat(); err == nil && stat.Mode()&os.ModeCharDevice != 0 && os.Getenv("TERM") != "" {
			heading = "\x1b[1;38;2;224;82;61mWivre\x1b[0m"
		}
	}
	_, err := fmt.Fprintf(c.stdout, `%s  %s    AI gateway

  wivre init              Create a loopback configuration
  wivre serve             Start the gateway and web console
  wivre status            Check the running gateway
  wivre doctor            Check connectivity and owner setup

  wivre models            List models available to the current key
  wivre usage             Read cumulative usage for the current key
  wivre ask --model ID    Send a prompt from stdin (may incur charges)

  wivre config            Preview, validate or inspect settings
  wivre reload            Reload IP access rules on Unix
  wivre version --check   Look for a release on GitHub
  wivre build-info        Show build metadata
  wivre agent-recovery    Validate or apply a recovery bundle

Running wivre without arguments starts the gateway.
Use wivre help COMMAND for options. Client commands accept --json.
`, heading, build.Version)
	return err
}

func (c commandLine) commandHelp(cmd string) error {
	hint := map[string]string{
		"serve":          "wivre serve [--config FILE]\nRun the gateway in the foreground. Stop with Ctrl+C.\nIf port 8090 is busy, an interactive terminal can choose a port for this run.\nSet --config or WIVRE_SERVER_PORT to require the configured port.",
		"init":           "wivre init [--config FILE] [--json]\nCreate config.yml for 127.0.0.1:8090 without overwriting a file.",
		"reload":         "wivre reload [--config FILE] [--json]\nSignal a running Unix gateway to reread IP access rules. Requires server.pid_file.",
		"version":        "wivre version [--check [--beta | --stable]] [--json]\nWithout --check, print the local version without network access.",
		"build-info":     "wivre build-info [--json]",
		"agent-recovery": "wivre agent-recovery --database FILE --file BUNDLE [--apply] [--remove]\nWithout --apply the database is opened read-only.",
	}[cmd]
	switch cmd {
	case "config", "config preview", "config get", "config validate":
		hint = "wivre config validate [--config FILE] [--json]\nwivre config preview [-f yaml|json] [--config FILE] [--json]\nwivre config get KEY [--config FILE] [--json]\n\nKeys  server.port, server.host, server.name, server.base_path, server.debug, db.dialect, db.dsn\nSecrets are masked. Database connections are not opened."
	case "status", "doctor", "models", "usage", "ask":
		hint = "wivre " + cmd
		if cmd == "ask" {
			hint += " --model ID"
		}
		hint += " [--url URL | --config FILE] [--timeout DURATION] [--json]\n\nUse --url or WIVRE_URL for a gateway root, including its base path.\nHTTP is accepted only on loopback. The default is the local gateway."
		if cmd == "ask" || cmd == "models" || cmd == "usage" {
			hint += "\nSet WIVRE_API_KEY to a Wivre project key. Do not pass a provider key."
		}
		if cmd == "ask" {
			hint += "\nEnter one line or pipe a UTF-8 prompt (up to 1 MiB). Uses Chat Completions, with no client retry.\nA real provider may charge for the request."
		}
	default:
		if hint == "" {
			return usageError("unknown command")
		}
	}
	_, err := fmt.Fprintln(c.stdout, hint)
	return err
}
