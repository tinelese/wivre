package main

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"path/filepath"
	"strings"
	"testing"

	"github.com/tinelese/wivre/internal/server/api"
)

func TestBrowserLoginUsesNativeOwnerAndSubpath(t *testing.T) {
	path := filepath.Join(t.TempDir(), ownerSecretName)
	secret, err := ownerSecret(path, true)
	if err != nil {
		t.Fatal(err)
	}
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/work/admin/auth/signin":
			var login api.SignInRequest
			if json.NewDecoder(r.Body).Decode(&login) != nil || login.Email != ownerEmail || login.Password != secret {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_ = json.NewEncoder(w).Encode(api.SignInResponse{Token: "fixture-browser-session"})
		case "/work/admin/graphql":
			if r.Header.Get("Authorization") != "Bearer fixture-browser-session" {
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = io.WriteString(w, `{"data":{"myProjects":[{"id":"gid://axonhub/Project/7","name":"Wivre Desktop"}]}}`)
		default:
			t.Error("unexpected action on an existing desktop")
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	defer gateway.Close()
	for range 2 {
		target, err := browserLoginURL(context.Background(), gateway.URL+"/work", path)
		if err != nil {
			t.Fatal(err)
		}
		u, err := url.Parse(target)
		if err != nil || u.Path != "/work/admin/desktop-login" || len(u.Query().Get("code")) != 64 || len(u.Query()) != 1 ||
			strings.Contains(target, secret) || strings.Contains(target, "fixture-browser-session") {
			t.Fatal("expected only a one-time handoff to the scoped local gateway")
		}
	}
}

func TestBrowserLoginRequiresMatchingDevice(t *testing.T) {
	path := filepath.Join(t.TempDir(), ownerSecretName)
	for _, origin := range []string{"http://127.0.0.1:18090", "https://example.org", "http://192.0.2.42:18090", "http://localhost:18090/?next=other"} {
		if target, err := browserLoginURL(context.Background(), origin, path); err == nil || target != "" {
			t.Error("unexpected browser login")
		}
	}
	if _, err := ownerSecret(path, false); err == nil {
		t.Error("browser login created a new identity")
	}
}
