package plugin

import (
	"context"
	"encoding/json"
	"errors"
	"slices"
	"strings"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/system"
)

const marketSettingsKey = "wivre.plugin_markets.v1"

var (
	ErrMarketConflict = errors.New("market settings changed")
	ErrMarketInvalid  = errors.New("invalid market settings")
	ErrMarketVerify   = errors.New("could not verify the signed index")
)

// Only the deployer can override a registry list pinned in the environment.
type MarketSettings struct {
	Bundled  bool           `json:"bundled"`
	Sources  []MarketSource `json:"sources"`
	Managed  bool           `json:"managed,omitempty"`
	Revision string         `json:"revision,omitempty"`
}

func (m *Manager) readSources(ctx context.Context) (MarketSettings, string, error) {
	cfg := MarketSettings{Sources: []MarketSource{}, Bundled: true}
	if m.marketManaged {
		cfg.Managed = true
		cfg.Bundled = false
		cfg.Sources = append(cfg.Sources, m.marketSources...)
		return cfg, "", nil
	}
	raw, err := authz.RunAsHost(ctx, m.db, "read-plugin-markets", func(host context.Context) (string, error) {
		row, err := m.db.System.Query().Where(system.KeyEQ(marketSettingsKey)).Only(host)
		if ent.IsNotFound(err) {
			return "", nil
		}
		if err != nil {
			return "", err
		}
		return row.Value, nil
	})
	if err != nil {
		return cfg, "", err
	}
	if raw != "" {
		if err := json.Unmarshal([]byte(raw), &cfg); err != nil {
			return cfg, "", err
		}
	}
	cfg.Revision = sha256Hex([]byte(raw))
	return cfg, raw, nil
}

func (m *Manager) MarketSettings(ctx context.Context) (MarketSettings, error) {
	cfg, _, err := m.readSources(ctx)
	return cfg, err
}

func (m *Manager) activeSources(ctx context.Context) ([]MarketSource, error) {
	cfg, _, err := m.readSources(ctx)
	if err != nil {
		return nil, err
	}
	return m.resolveSources(cfg)
}

func (m *Manager) resolveSources(cfg MarketSettings) ([]MarketSource, error) {
	sources := cfg.Sources
	if cfg.Bundled {
		sources = append(slices.Clone(m.marketSources), sources...)
	}
	return validateSources(sources)
}

// SaveMarketSettings verifies new publishers before changing any stored settings.
// Re-check the previous value in the write so slow requests cannot overwrite a newer edit.
func (m *Manager) SaveMarketSettings(ctx context.Context, next MarketSettings) error {
	current, raw, err := m.readSources(ctx)
	if err != nil {
		return err
	}
	if current.Managed || next.Revision != current.Revision {
		return ErrMarketConflict
	}
	if next.Sources == nil {
		return ErrMarketInvalid
	}
	next.Managed = false
	next.Revision = ""
	for i, src := range next.Sources {
		if src.ID == "wivre-community" || src.Bundled || len(src.Name) > 192 || len(src.IndexURL) > 2048 || strings.ContainsAny(src.IndexURL, " \n\r\t#?") || strings.ContainsAny(src.VerificationKey, " \t\r\n") {
			return ErrMarketInvalid
		}
		next.Sources[i].Name = strings.TrimSpace(src.Name)
	}
	if _, err := m.resolveSources(next); err != nil {
		return ErrMarketInvalid
	}
	for _, src := range next.Sources {
		if slices.Contains(current.Sources, src) {
			continue
		}
		if _, err := m.readMarketIndex(ctx, src); err != nil {
			return ErrMarketVerify
		}
	}
	data, err := json.Marshal(next)
	if err != nil {
		return err
	}
	if raw == string(data) {
		return nil
	}
	_, err = authz.RunAsHost(ctx, m.db, "save-plugin-markets", func(host context.Context) (int, error) {
		if raw == "" {
			err := m.db.System.Create().SetKey(marketSettingsKey).SetValue(string(data)).Exec(host)
			if ent.IsConstraintError(err) {
				return 0, ErrMarketConflict
			}
			return 1, err
		}
		n, err := m.db.System.Update().Where(system.KeyEQ(marketSettingsKey), system.ValueEQ(raw)).SetValue(string(data)).Save(host)
		if err == nil && n != 1 {
			return 0, ErrMarketConflict
		}
		return n, err
	})
	return err
}
