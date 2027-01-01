package httpclient

import (
	"errors"
	"net/url"
	"strings"
)

type ProxyType string

const (
	ProxyTypeDisabled    ProxyType = "disabled"
	ProxyTypeEnvironment ProxyType = "environment"
	ProxyTypeURL         ProxyType = "url"
)

type ProxyConfig struct {
	Type                   ProxyType `json:"type"`
	URL                    string    `json:"url,omitempty"`
	Username               string    `json:"username,omitempty"`
	Password               string    `json:"password,omitempty"`
	DisableConnectionReuse bool      `json:"disableConnectionReuse,omitempty"`
}

// DraftProxy validates a channel editor choice before any network access.
// Never let an incomplete custom route fall back to the server environment.
func DraftProxy(draft *ProxyConfig) (*ProxyConfig, error) {
	if draft == nil {
		return nil, nil
	}
	proxy := *draft
	proxy.Type = ProxyType(strings.ToLower(string(proxy.Type)))
	switch proxy.Type {
	case ProxyTypeEnvironment, ProxyTypeDisabled:
		// Discard stale login fields when the proxy mode was changed.
		return &ProxyConfig{Type: proxy.Type}, nil
	case ProxyTypeURL:
		u, err := url.Parse(proxy.URL)
		if err != nil || u.Hostname() == "" {
			return nil, errors.New("invalid proxy URL")
		}
		switch u.Scheme {
		case "http", "https", "socks5", "socks5h":
			return &proxy, nil
		default:
			return nil, errors.New("unsupported proxy scheme")
		}
	default:
		return nil, errors.New("invalid proxy type")
	}
}
