package objects

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"strings"
)

// PluginProviderSpec is an opt-in HTTPS channel preset. It cannot execute code or supply credentials.
type PluginProviderSpec struct {
	ID       string           `json:"id"`
	Name     string           `json:"name"`
	Protocol string           `json:"protocol"`
	BaseURL  string           `json:"baseURL"`
	Models   []string         `json:"models"`
	Quota    *PluginQuotaSpec `json:"quota,omitempty"`
}

var providerID = regexp.MustCompile(`^[a-z][a-z0-9_-]{0,47}$`)

func validateProviders(items []PluginProviderSpec) error {
	if len(items) < 1 || len(items) > 32 {
		return errors.New("providers must contain 1 to 32 entries")
	}
	seen := map[string]bool{}
	for _, p := range items {
		if !providerID.MatchString(p.ID) || seen[p.ID] || len(p.Name) > 100 || strings.TrimSpace(p.Name) == "" {
			return errors.New("providers require unique IDs and nonempty names")
		}
		seen[p.ID] = true
		if p.Protocol != "openai" && p.Protocol != "anthropic" {
			return fmt.Errorf("unsupported provider protocol %q", p.Protocol)
		}
		u, err := url.Parse(p.BaseURL)
		if err != nil || u.Scheme != "https" || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.ForceQuery || u.Fragment != "" || len(p.BaseURL) > 1024 {
			return errors.New("provider requires a plain HTTPS base URL")
		}
		if p.Quota != nil {
			if _, err := p.QuotaEndpoint(); err != nil {
				return fmt.Errorf("quota for provider %q: %w", p.ID, err)
			}
		}
		if len(p.Models) == 0 || len(p.Models) > 128 {
			return errors.New("provider requires 1 to 128 model IDs")
		}
		models := map[string]bool{}
		for _, model := range p.Models {
			if len(model) > 256 || strings.TrimSpace(model) != model || model == "" || models[model] {
				return errors.New("invalid or duplicate provider model ID")
			}
			models[model] = true
		}
	}
	return nil
}
