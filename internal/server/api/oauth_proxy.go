package api

import (
	"github.com/tinelese/wivre/llm/httpclient"
)

// Preserve the old default for callers that omitted proxy settings. Explicit
// direct, environment and custom choices get an isolated client per exchange.
func oauthRequestClient(base *httpclient.HttpClient, draft *httpclient.ProxyConfig) (*httpclient.HttpClient, error) {
	proxy, err := httpclient.DraftProxy(draft)
	if err != nil {
		return nil, err
	}
	if proxy == nil {
		return base, nil
	}
	return base.WithProxy(proxy), nil
}
