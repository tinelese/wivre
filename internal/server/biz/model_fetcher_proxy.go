package biz

import (
	"context"
	"errors"
	"fmt"
	"net/url"
	"strings"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
	"github.com/tinelese/wivre/llm/httpclient"
)

// A draft replaces the entire saved proxy, including its authentication.
// Do not pass unrecognised types to the transport, which defaults to environment.
func modelCatalogProxy(draft *httpclient.ProxyConfig, saved *ent.Channel) (*httpclient.ProxyConfig, error) {
	if draft == nil && saved != nil && saved.Settings != nil {
		draft = saved.Settings.Proxy
	}
	return httpclient.DraftProxy(draft)
}

func catalogProxyExposesSavedHeaders(input FetchModelsInput, proxy *httpclient.ProxyConfig, ch *ent.Channel) bool {
	if input.Proxy == nil || proxy == nil || proxy.Type != httpclient.ProxyTypeURL {
		return false
	}
	if ch.Settings != nil && ch.Settings.Proxy != nil {
		saved := ch.Settings.Proxy
		if strings.EqualFold(string(saved.Type), string(proxy.Type)) && saved.URL == proxy.URL {
			return false
		}
	}
	target, err := url.Parse(httpModelsBaseURL(input.BaseURL))
	return err != nil || target.Scheme == "http"
}

// Keep public catalog responses and stale fallbacks local to this route.
// Proxy passwords and URLs must never become global cache keys.
func (f *ModelFetcher) withCatalogProxy(proxy *httpclient.ProxyConfig) *ModelFetcher {
	scoped := *f
	scoped.httpClient = f.httpClient.WithProxy(proxy)
	scoped.copilotFetcher = &providerConfFetcher{providerURL: f.copilotFetcher.providerURL, cacheDuration: providerConfCacheDuration}
	scoped.geminiVertexFetcher = &providerConfFetcher{providerURL: f.geminiVertexFetcher.providerURL, cacheDuration: providerConfCacheDuration}
	return &scoped
}

// HTTP errors may contain a proxy URL, a query string, or an arbitrary
// upstream status message. Only expose known failure classes to the UI/log.
func catalogRequestError(err error) string {
	if upstream, ok := xerrors.As[*httpclient.Error](err); ok {
		return fmt.Sprintf("HTTP %d", upstream.StatusCode)
	}
	if request, ok := xerrors.As[*url.Error](err); ok {
		const rejected = "refusing redirect for credential-bearing request"
		if request.Err != nil && request.Err.Error() == rejected {
			return rejected
		}
		if request.Timeout() {
			return "request timed out"
		}
	}
	if errors.Is(err, context.Canceled) {
		return "request canceled"
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "request timed out"
	}
	return "request failed or returned an invalid model catalog"
}
