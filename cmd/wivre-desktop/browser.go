package main

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"

	"github.com/egoist/mygo"
	"github.com/tinelese/wivre/internal/server"
)

func browserActionLabel() string {
	return localized("登录浏览器", "Sign in to browser")
}

// Only an explicit click in the trusted native tray/panel can initiate this.
// A web page cannot ask the running gateway to issue a browser session.
func (s *shell) openBrowser() {
	if s.win == nil || s.offline || s.interactive || s.openingBrowser || s.quitting {
		return
	}
	s.openingBrowser = true
	origin, secretPath := s.origin, s.secretPath
	go func() {
		defer recoverLog("browser sign-in")
		ctx, cancel := context.WithTimeout(context.Background(), panelLoadTimeout)
		defer cancel()
		target, err := browserLoginURL(ctx, origin, secretPath)
		s.win.Update(func() {
			s.openingBrowser = false
			if s.quitting || s.offline || s.interactive || s.origin != origin {
				return
			}
			if err != nil || mygo.Shell.OpenExternal(target) != nil {
				s.loadErr = panelBrowserError
				s.show()
			} else if s.loadErr == panelBrowserError {
				s.loadErr = ""
			}
		})
	}()
}

// Get a separate login from the running gateway. Never initialize, repair,
// follow a redirect, or pass the password or bearer token to the OS.
func browserLoginURL(ctx context.Context, origin, secretPath string) (string, error) {
	u, err := url.Parse(origin)
	if err != nil || u.Scheme != "http" || !loopbackHost(u.Hostname()) || u.Port() == "" || u.User != nil ||
		u.RawQuery != "" || u.ForceQuery || strings.ContainsAny(origin, "#\\") || !cleanPath(u) {
		return "", errors.New("invalid local gateway")
	}
	secret, err := ownerSecret(secretPath, false)
	if err != nil {
		return "", errInteractiveSignIn
	}
	client := &http.Client{Timeout: panelLoadTimeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	origin = strings.TrimRight(origin, "/")
	token, err := signIn(ctx, client, origin+"/admin/auth/signin", secret)
	if err != nil {
		return "", errInteractiveSignIn
	}
	projectID, err := defaultProject(ctx, client, origin+"/admin/graphql", token)
	if err != nil {
		return "", errInteractiveSignIn
	}
	handoff, err := server.MintDesktopLogin(token, projectID, adminNextPath)
	if err != nil {
		return "", err
	}
	return origin + handoff, nil
}
