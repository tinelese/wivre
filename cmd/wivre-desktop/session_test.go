package main

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"
	"github.com/gin-gonic/gin/binding"
	"github.com/tinelese/wivre/internal/server"

	"github.com/tinelese/wivre/internal/server/api"
)

func TestOwnerProfilePassesInitializeBinding(t *testing.T) {
	req := api.InitializeSystemRequest{
		OwnerEmail:     ownerEmail,
		OwnerPassword:  "0123456789abcdef",
		OwnerFirstName: ownerFirstName,
		OwnerLastName:  ownerLastName,
		BrandName:      brandName,
	}
	if err := binding.Validator.ValidateStruct(req); err != nil {
		t.Fatal(err)
	}
}

func TestOpenDesktopSessionInitializesOnce(t *testing.T) {
	secretPath := filepath.Join(t.TempDir(), ownerSecretName)
	projectID := "gid://wivre/Project/7"
	var initialized bool
	var savedPassword string

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		switch r.URL.Path {
		case "/admin/system/status":
			_ = json.NewEncoder(w).Encode(api.SystemStatusResponse{IsInitialized: initialized})
		case "/admin/system/initialize":
			var req api.InitializeSystemRequest
			if err := json.Unmarshal(body, &req); err != nil {
				t.Errorf("decode initialize: %v", err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if req.OwnerEmail != ownerEmail || req.OwnerFirstName != ownerFirstName || req.OwnerLastName != ownerLastName || req.BrandName != brandName {
				t.Errorf("unexpected initialize profile: %#v", req)
			}
			if len(req.OwnerPassword) < 6 {
				t.Error("initialize password is shorter than the API requires")
			}
			savedPassword = req.OwnerPassword
			initialized = true
			_ = json.NewEncoder(w).Encode(api.InitializeSystemResponse{Success: true, Message: "System initialized successfully"})
		case "/admin/auth/signin":
			var req api.SignInRequest
			if err := json.Unmarshal(body, &req); err != nil {
				t.Errorf("decode sign-in: %v", err)
				w.WriteHeader(http.StatusBadRequest)
				return
			}
			if req.Email != ownerEmail || req.Password != savedPassword {
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"error":{"message":"Invalid email or password"}}`))
				return
			}
			_ = json.NewEncoder(w).Encode(api.SignInResponse{Token: "desktop-token"})
		case "/admin/graphql":
			if r.Header.Get("Authorization") != "Bearer desktop-token" {
				t.Errorf("authorization = %q", r.Header.Get("Authorization"))
				w.WriteHeader(http.StatusUnauthorized)
				return
			}
			_, _ = w.Write([]byte(`{"data":{"myProjects":[{"id":"` + projectID + `","name":"Wivre Desktop"},{"id":"gid://wivre/Project/8","name":"Default"}]}}`))
		default:
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(server.Close)

	var ensured []bool
	ensure := func(_ context.Context, secret string, fresh bool) error {
		if secret != savedPassword {
			t.Error("ensure got another secret than the one initialize used")
		}
		ensured = append(ensured, fresh)
		return nil
	}

	ctx := t.Context()
	if _, err := openDesktopSession(ctx, server.URL, secretPath, server.Client(), ensure, true); !errors.Is(err, errImportSetup) {
		t.Fatalf("import could initialize a new workspace: %v", err)
	}
	if _, err := os.Stat(secretPath); !errors.Is(err, os.ErrNotExist) || initialized || len(ensured) != 0 {
		t.Fatal("import touched a workspace without an owner")
	}
	first, err := openDesktopSession(ctx, server.URL, secretPath, server.Client(), ensure, false)
	if err != nil {
		t.Fatal(err)
	}
	if first.Token != "desktop-token" || first.ProjectID != projectID {
		t.Fatalf("session = %+v", first)
	}

	second, err := openDesktopSession(ctx, server.URL, secretPath, server.Client(), ensure, true)
	if err != nil {
		t.Fatal(err)
	}
	if second.ProjectID != projectID || second.Token != "desktop-token" {
		t.Fatalf("reused session = %+v", second)
	}
	stored, err := os.ReadFile(secretPath)
	if err != nil {
		t.Fatal(err)
	}
	if strings.TrimSpace(string(stored)) != savedPassword {
		t.Fatal("stored owner secret does not match the password used to initialize")
	}
	if len(ensured) != 2 || !ensured[0] || ensured[1] {
		t.Fatalf("ensure fresh flags = %v, want [true false]", ensured)
	}
}

func TestOpenDesktopSessionRequiresOriginalSecret(t *testing.T) {
	path := filepath.Join(t.TempDir(), ownerSecretName)
	remote := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/admin/system/status" {
			t.Errorf("unexpected request to %q", r.URL.Path)
		}
		_ = json.NewEncoder(w).Encode(api.SystemStatusResponse{IsInitialized: true})
	}))
	defer remote.Close()
	_, err := openDesktopSession(t.Context(), remote.URL, path, remote.Client(), func(context.Context, string, bool) error {
		t.Error("cannot change a profile without its credential")
		return nil
	}, true)
	if !errors.Is(err, errInteractiveSignIn) {
		t.Fatalf("expected interactive login: %v", err)
	}
	if _, err = os.Stat(path); !errors.Is(err, os.ErrNotExist) {
		t.Fatal("secret created for an existing database")
	}
}

func TestDefaultProjectIDUsesGraphQLString(t *testing.T) {
	id, err := defaultProjectID([]projectRef{
		{ID: "gid://wivre/Project/2", Name: "Other"},
		{ID: "gid://wivre/Project/4", Name: desktopProjectName},
	})
	if err != nil {
		t.Fatal(err)
	}
	if id != "gid://wivre/Project/4" {
		t.Fatalf("project id = %q", id)
	}
	if _, err := defaultProjectID([]projectRef{{ID: "4", Name: desktopProjectName}}); err == nil {
		t.Fatal("numeric project id was accepted")
	}
	if _, err := defaultProjectID(nil); err == nil {
		t.Fatal("missing default project was accepted")
	}
}

func TestSessionPreloadScriptSetsUIStorageKeys(t *testing.T) {
	script, err := sessionPreloadScript(desktopSession{
		Token:     `tok"en`,
		ProjectID: "gid://wivre/Project/4",
	})
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(script, `sessionStorage.setItem("wivre::access_token", "tok\"en")`) {
		t.Fatalf("token was not stored as a JavaScript string: %s", script)
	}
	if !strings.Contains(script, `sessionStorage.setItem("wivre::selected_project_id", "gid://wivre/Project/4")`) {
		t.Fatalf("project id was not stored: %s", script)
	}
}

func TestLoopbackHost(t *testing.T) {
	if !loopbackHost("127.0.0.1") || !loopbackHost("::1") || !loopbackHost("localhost") {
		t.Fatal("loopback addresses were rejected")
	}
	if loopbackHost("0.0.0.0") || loopbackHost("192.168.1.1") || loopbackHost("") {
		t.Fatal("non-loopback host was accepted")
	}
}

func testJWT(exp time.Time) string {
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"none"}`))
	payload := base64.RawURLEncoding.EncodeToString([]byte(fmt.Sprintf(`{"exp":%d}`, exp.Unix())))
	return header + "." + payload + ".sig"
}

func TestRenewDesktopSession(t *testing.T) {
	now := time.Date(2026, 11, 10, 0, 0, 0, 0, time.UTC)
	projectID := "gid://wivre/Project/4"
	secretPath := filepath.Join(t.TempDir(), ownerSecretName)
	if err := os.WriteFile(secretPath, []byte("desktop-secret\n"), 0o600); err != nil {
		t.Fatal(err)
	}

	tests := []struct {
		name       string
		token      string
		refresh    int
		refreshed  string
		want       string
		wantSignIn bool
	}{
		{name: "fresh", token: testJWT(now.Add(20 * 24 * time.Hour)), want: testJWT(now.Add(20 * 24 * time.Hour))},
		{name: "refresh", token: testJWT(now.Add(24 * time.Hour)), refresh: http.StatusOK, refreshed: "renewed-token", want: "renewed-token"},
		{name: "not yet", token: testJWT(now.Add(24 * time.Hour)), refresh: http.StatusNoContent, want: testJWT(now.Add(24 * time.Hour))},
		{name: "refresh down", token: testJWT(now.Add(24 * time.Hour)), refresh: http.StatusInternalServerError, want: testJWT(now.Add(24 * time.Hour))},
		{name: "expired", token: testJWT(now.Add(-time.Hour)), refresh: http.StatusUnauthorized, want: "signed-in-token", wantSignIn: true},
		{name: "unreadable", token: "not-a-jwt", refresh: http.StatusUnauthorized, want: "signed-in-token", wantSignIn: true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			var signedIn bool
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				switch r.URL.Path {
				case "/admin/auth/refresh":
					if tt.refresh == 0 {
						t.Error("refresh was called")
					}
					if tt.refresh == http.StatusOK {
						_ = json.NewEncoder(w).Encode(api.RefreshResponse{Token: tt.refreshed})
						return
					}
					w.WriteHeader(tt.refresh)
				case "/admin/auth/signin":
					signedIn = true
					var req api.SignInRequest
					if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
						t.Errorf("decode sign-in: %v", err)
					}
					if req.Email != ownerEmail || req.Password != "desktop-secret" {
						w.WriteHeader(http.StatusUnauthorized)
						return
					}
					_ = json.NewEncoder(w).Encode(api.SignInResponse{Token: "signed-in-token"})
				default:
					t.Errorf("unexpected path %s", r.URL.Path)
				}
			}))
			t.Cleanup(server.Close)

			got, err := renewDesktopSession(t.Context(), server.Client(), server.URL, secretPath, desktopSession{Token: tt.token, ProjectID: projectID}, now)
			if err != nil {
				t.Fatal(err)
			}
			if got.Token != tt.want || got.ProjectID != projectID {
				t.Fatalf("session = %+v, want token %q", got, tt.want)
			}
			if signedIn != tt.wantSignIn {
				t.Fatalf("signed in = %v, want %v", signedIn, tt.wantSignIn)
			}
		})
	}
}

func TestDesktopOwnsConfiguredListener(t *testing.T) {
	reserved, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer reserved.Close()
	cfg := server.Config{Host: desktopHost, Port: reserved.Addr().(*net.TCPAddr).Port, BasePath: "/studio"}
	// A listening process on this port cannot impersonate our own ready server.
	unexpected := make(chan error, 1)
	fail := func(err error) { unexpected <- err }
	occupied := server.New(cfg)
	if _, _, err := bindDesktopServer(t.Context(), occupied, t.TempDir(), fail); err == nil {
		t.Fatal("an occupied port must fail")
	}
	want := reserved.Addr().String()
	if err := reserved.Close(); err != nil {
		t.Fatal(err)
	}
	cfg.Host = desktopLANHost // simulate a pre-upgrade file
	srv := server.New(cfg)
	srv.GET("/ready", func(c *gin.Context) { c.String(http.StatusOK, "Wivre") })
	addr, httpsPort, err := bindDesktopServer(t.Context(), srv, t.TempDir(), fail)
	if err != nil {
		t.Fatal(err)
	}
	defer srv.Shutdown(context.Background())
	if httpsPort == 0 || srv.Config.HTTPS.Enabled || httpsPort == cfg.Port {
		t.Fatalf("missing or conflicting desktop HTTPS listener on port %d", httpsPort)
	}
	if addr != want || srv.Config.Host != desktopHost {
		t.Fatalf("address %q, host %q, want %q", addr, srv.Config.Host, want)
	}
	httpClient := &http.Client{Timeout: 5 * time.Second}
	resp, err := httpClient.Get("http://" + addr + "/studio/ready")
	if err != nil {
		t.Fatal(err)
	}
	defer resp.Body.Close()
	payload, err := io.ReadAll(resp.Body)
	if err != nil || resp.StatusCode != http.StatusOK || string(payload) != "Wivre" {
		t.Fatalf("unexpected response %d %q %v", resp.StatusCode, payload, err)
	}
	select {
	case err := <-unexpected:
		t.Fatal(err)
	default:
	}
}

func TestRedactRemovesSecret(t *testing.T) {
	if got := redact("failed password secret-value", "secret-value"); got != "failed password [redacted]" {
		t.Fatalf("redact = %q", got)
	}
}

func TestDesktopPreferredLanguage(t *testing.T) {
	for _, key := range []string{"LC_ALL", "LC_MESSAGES", "LANG"} {
		t.Setenv(key, "")
	}
	tests := []struct {
		configured string
		system     string
		want       string
	}{
		{system: "zh-CN", want: "zh"},
		{system: "zh-Hans-CN", want: "zh"},
		{system: "en-US", want: "en"},
		{system: "ja-JP", want: "ja"}, {system: "ru_RU.UTF-8", want: "ru"}, {configured: "ko", system: "es", want: "ko"},
		{configured: "en", system: "zh-CN", want: "en"},
		{configured: "zh-Hans", system: "en-US", want: "zh"},
		{want: "en"},
	}
	for _, test := range tests {
		if got := desktopPreferredLanguage(test.configured, test.system); got != test.want {
			t.Errorf("desktopPreferredLanguage(%q, %q) = %q, want %q", test.configured, test.system, got, test.want)
		}
	}
}
