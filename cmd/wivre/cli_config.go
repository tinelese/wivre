package main

import (
	"errors"
	"fmt"
	"net"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/spf13/viper"
	"gopkg.in/yaml.v3"

	"github.com/tinelese/wivre/conf"
	"github.com/tinelese/wivre/internal/pkg/xfile"
	"github.com/tinelese/wivre/internal/server"
	"github.com/tinelese/wivre/internal/server/db"
)

const starter = `# Wivre · local gateway
# Paths are relative to the working directory.
# Environment overrides apply in order of precedence: WIVRE_*, then legacy AXONHUB_*.
server:
  host: 127.0.0.1
  port: 8090
db:
  dialect: sqlite3
  dsn: 'file:wivre.db?cache=shared&_fk=1&_pragma=journal_mode(WAL)'
`

func (c commandLine) initConfig(name string) error {
	explicit := name != ""
	if !explicit {
		// Viper may choose config.json or config.toml before config.yml.
		for _, ext := range viper.SupportedExts {
			if _, err := os.Lstat("config." + ext); err == nil {
				return errors.New("a configuration file already exists in this directory")
			} else if !os.IsNotExist(err) {
				return err
			}
		}
		name = "config.yml"
	}
	switch strings.ToLower(filepath.Ext(name)) {
	case ".yaml", ".yml":
	default:
		return usageError("use a .yaml or .yml configuration file")
	}
	if err := xfile.WritePrivate(name, []byte(starter)); err != nil {
		return fmt.Errorf("create configuration: %w", err)
	}
	command := "wivre serve"
	if explicit {
		command += " --config "
		if strings.Trim(name, "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789._-/") == "" && !strings.HasPrefix(name, "-") {
			command += name
		} else {
			command += "FILE    (replace FILE with the path above)"
		}
	}
	return c.output(map[string]string{"file": name, "host": "127.0.0.1", "port": "8090"},
		fmt.Sprintf("Wivre  ·  Created %s\n\n  1  %s\n  2  Open http://127.0.0.1:8090/ to set up the owner.\n\nWIVRE_* and legacy AXONHUB_* variables can override this file.", terminalText(name), command))
}

func inspectConfig(path string) (conf.Config, string, error) {
	cfg, file, err := conf.Inspect(path)
	if err != nil {
		// Decoder diagnostics can include values from connection strings.
		if os.IsNotExist(err) || errors.Is(err, os.ErrNotExist) {
			return conf.Config{}, "", errors.New("configuration file not found")
		}
		return conf.Config{}, "", errors.New("cannot load configuration. Check the path, YAML syntax, types and environment overrides")
	}
	return cfg, file, nil
}

func validateConfig(cfg conf.Config) error {
	var issues []string
	if cfg.APIServer.Port < 1 || cfg.APIServer.Port > 65535 {
		issues = append(issues, "server.port must be between 1 and 65535")
	}
	if _, err := server.NewIPAccessControlRuntime(cfg.APIServer); err != nil {
		issues = append(issues, "invalid server.ip_access_control rules")
	}
	for _, host := range cfg.APIServer.TrustedProxies {
		if net.ParseIP(host) == nil {
			if _, _, err := net.ParseCIDR(host); err != nil {
				issues = append(issues, "invalid server.trusted_proxies address or CIDR")
				break
			}
		}
	}
	if !db.SupportedDialect(cfg.DB.Dialect) {
		issues = append(issues, "unsupported db.dialect")
	}
	if strings.TrimSpace(cfg.DB.DSN) == "" {
		issues = append(issues, "db.dsn cannot be empty")
	}
	if strings.TrimSpace(cfg.Log.Name) == "" {
		issues = append(issues, "log.name cannot be empty")
	}
	if cfg.APIServer.CORS.Enabled && len(cfg.APIServer.CORS.AllowedOrigins) == 0 {
		issues = append(issues, "server.cors.allowed_origins cannot be empty with CORS enabled")
	}
	if len(issues) > 0 {
		return errors.New(strings.Join(issues, ", "))
	}
	return nil
}

func masked(value string) string {
	if value == "" {
		return ""
	}
	return "[redacted]"
}

func previewConfig(cfg conf.Config) conf.Config {
	cfg.DB.DSN = masked(cfg.DB.DSN)
	cfg.DB.ReadReplica.DSN = masked(cfg.DB.ReadReplica.DSN)
	redis := &cfg.Cache.Redis
	redis.Password = masked(redis.Password)
	redis.SentinelPassword = masked(redis.SentinelPassword)
	redis.URL = masked(redis.URL)
	redis.Addr = masked(redis.Addr)
	redis.Addrs = slices.Clone(redis.Addrs)
	for i, x := range redis.Addrs {
		redis.Addrs[i] = masked(x)
	}
	cfg.Metrics.Exporter.Endpoint = masked(cfg.Metrics.Exporter.Endpoint)
	cfg.APIServer.IPAccessControl.RedirectURL = masked(cfg.APIServer.IPAccessControl.RedirectURL)
	cfg.APIServer.PublicURL = masked(cfg.APIServer.PublicURL)
	cfg.OIDC.Providers = slices.Clone(cfg.OIDC.Providers)
	for i := range cfg.OIDC.Providers {
		p := &cfg.OIDC.Providers[i]
		p.IconURL = masked(p.IconURL)
		p.ClientSecret = masked(p.ClientSecret)
		p.IssuerURL = masked(p.IssuerURL)
		p.AuthURL = masked(p.AuthURL)
		p.TokenURL = masked(p.TokenURL)
		p.UserInfoURL = masked(p.UserInfoURL)
		p.JWKSURL = masked(p.JWKSURL)
		p.RedirectURL = masked(p.RedirectURL)
	}
	return cfg
}

func (c commandLine) configuration(cmd, key string, opt cliOptions) error {
	cfg, file, err := inspectConfig(opt.config)
	if err != nil {
		return err
	}
	switch cmd {
	case "config preview":
		cfg = previewConfig(cfg)
		switch opt.format {
		case "json":
			c.json = true
		case "yml", "yaml":
		default:
			return usageError("choose yaml or json for --format")
		}
		if c.json {
			return c.output(cfg, "")
		}
		return yaml.NewEncoder(c.stdout).Encode(cfg)
	case "config get":
		values := map[string]any{
			"server.port": cfg.APIServer.Port, "server.host": cfg.APIServer.Host,
			"server.name": cfg.APIServer.Name, "server.base_path": cfg.APIServer.BasePath,
			"server.debug": cfg.APIServer.Debug, "db.dialect": cfg.DB.Dialect, "db.dsn": masked(cfg.DB.DSN),
		}
		v, ok := values[key]
		if !ok {
			return usageError("unknown or missing configuration key (see wivre help config)")
		}
		return c.output(map[string]any{"key": key, "value": v}, terminalText(fmt.Sprint(v)))
	case "reload":
		if file == "" || cfg.APIServer.PidFile == "" {
			return errors.New("reload requires a configuration file and server.pid_file")
		}
		if _, err := server.NewIPAccessControlRuntime(cfg.APIServer); err != nil {
			return errors.New("invalid server.ip_access_control rules")
		}
		if err := reloadRunningServer(expandHome(cfg.APIServer.PidFile)); err != nil {
			return err
		}
		return c.output(map[string]bool{"signal_sent": true}, "Reload signal sent for IP access rules.")
	default:
		if err := validateConfig(cfg); err != nil {
			return err
		}
		source := file
		if source == "" {
			source = "defaults and environment"
		}
		return c.output(map[string]any{"valid": true, "file": file}, "Configuration valid  ·  "+terminalText(source))
	}
}
