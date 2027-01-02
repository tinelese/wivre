package main

import (
	jsonv2 "encoding/json/v2"
	"testing"
)

func TestWorkspaceBoundary(t *testing.T) {
	base, err := remoteBase("Example.COM:9443/team")
	if err != nil || base != "https://example.com:9443/team/" || !insideWorkspace(base, base+"channels?x=1") {
		t.Fatal(base, err)
	}
	for _, raw := range []string{"http://example.org", "https://user@example.org", "https://a/?x", "https://a/#t", "https://a/../b", "https://a/%2e%2e/", "https://a:0"} {
		if _, e := remoteBase(raw); e == nil {
			t.Fatal(raw)
		}
	}
	for _, raw := range []string{"https://example.com/team/", base + "../b", base + "%2f", base + "%2E%2E/admin", "https://example.com:9443/team2/"} {
		if insideWorkspace(base, raw) {
			t.Fatal(raw)
		}
	}
}

func TestWorkspaceTitleBarMeasurement(t *testing.T) {
	var bounds dragBounds
	if err := jsonv2.Unmarshal([]byte(`{"left":92.5,"width":529,"height":56}`), &bounds); err != nil {
		t.Fatal(err)
	}
	if bounds != (dragBounds{Left: 92.5, Width: 529, Height: 56}) {
		t.Fatalf("lost web header coordinates: %+v", bounds)
	}
}

func TestLauncherSkipsTheLoginDocument(t *testing.T) {
	const origin = "http://127.0.0.1:18090/local"
	for _, raw := range []string{"about:blank", "https://remote.example/", origin + "/admin/desktop-login?code=fixture"} {
		if workspaceDocument(origin, raw) {
			t.Errorf("launcher revealed an intermediate document %s", raw)
		}
	}
	for _, raw := range []string{origin + "/", origin + "/sign-in"} {
		if !workspaceDocument(origin, raw) {
			t.Errorf("launcher covered a ready document %s", raw)
		}
	}
}

func TestTrayAndWorkspaceUseTheSameLanguageChoice(t *testing.T) {
	for choice, want := range map[string]string{"en": "en", "zh": "zh-Hans", "ko": "ko", "ja": "ja", "es": "es", "ru": "ru", "fr": "fr", "system": ""} {
		got, ok := panelChoice(choice)
		if !ok || got != want || workspaceChoice(got) != choice {
			t.Errorf("workspace %q mapped to %q (valid %t)", choice, got, ok)
		}
	}
	for _, value := range []string{"", "system-default", "EN", "zh-CN", "invalid"} {
		if _, ok := panelChoice(value); ok {
			t.Errorf("accepted %q", value)
		}
	}
}

func TestWorkspaceAccountLinks(t *testing.T) {
	for _, hostPath := range []string{"auth.openai.com/oauth/authorize", "claude.ai/oauth/authorize", "accounts.google.com/o/oauth2/v2/auth", "auth.x.ai/oauth2/authorize"} {
		if !accountConsentURL("https://" + hostPath + "?response_type=code") {
			t.Fatalf("blocked supported consent URL %s", hostPath)
		}
	}
	for _, dst := range []string{"http://auth.x.ai/oauth2/authorize?a", "https://example.com/oauth/authorize?a", "https://auth.x.ai/oauth2/callback?code=sample", "https://auth.x.ai/oauth2/authorize"} {
		if accountConsentURL(dst) {
			t.Fatalf("unexpected external link %s", dst)
		}
	}
}

func TestUpdatePanelUnderGatewayPrefix(t *testing.T) {
	const root = "http://127.0.0.1:18090"
	const prefix = root + "/team/studio"
	for _, suffix := range []string{"/device-update", "/device-update-beta"} {
		if !allowUpdatePanel(prefix, prefix+"/settings?tab=version", prefix+suffix, true) {
			t.Fatal("prefixed local control was rejected")
		}
		for _, source := range []string{root + "/", prefix + "2/", prefix + "/plugins-ui/notes", prefix + "/admin/desktop-login", prefix + "/admin/settings"} {
			if allowUpdatePanel(prefix, source, prefix+suffix, true) {
				t.Fatal(source)
			}
		}
		if allowUpdatePanel(prefix, prefix+"/", root+suffix, true) {
			t.Fatal("ignored deployment prefix")
		}
	}
}

func TestUpdatePanelRequiresLocalGesture(t *testing.T) {
	const origin = "http://127.0.0.1:8090"
	for _, suffix := range []string{"/device-update", "/device-update-beta"} {
		target := origin + suffix
		if !allowUpdatePanel(origin, origin+"/settings", target, true) {
			t.Fatal("user action in local settings was rejected")
		}
		for _, trial := range []struct {
			origin, source, dest string
			gesture              bool
		}{
			{origin, origin + "/", target, false},
			{origin, origin + "/admin/desktop-login?ticket=test", target, true},
			{origin, origin + "/plugins-ui/example", target, true},
			{origin, origin + ".example/", target, true},
			{origin, "https://remote.invalid/", target, true},
			{origin, origin + "/", target + "?url=anything", true},
			{origin, origin + "/", target + "#foo", true},
			{"http://10.0.0.1", "http://10.0.0.1/", "http://10.0.0.1" + suffix, true},
			{origin, "https://127.0.0.1:19443/", target, true},
			{origin, origin + "/", "https://127.0.0.1:19443" + suffix, true},
			{"https://127.0.0.1:19443", "https://127.0.0.1:19443/", "https://127.0.0.1:19443" + suffix, true},
		} {
			if allowUpdatePanel(trial.origin, trial.source, trial.dest, trial.gesture) {
				t.Errorf("unexpected acceptance of %+v", trial)
			}
		}
	}
}
