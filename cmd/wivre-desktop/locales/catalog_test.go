package locales

import (
	"strings"
	"testing"
)

func TestCatalogSpeaksChinese(t *testing.T) {
	if got := Settings(); got != "Settings" {
		t.Fatalf("source language Settings() = %q", got)
	}
	zh := In("zh-Hans")
	if got := zh.Settings(); got != "设置" {
		t.Fatalf("zh-Hans Settings() = %q", got)
	}
	if got := zh.RefreshesEvery("5"); got != "每 5 秒" {
		t.Fatalf("zh-Hans RefreshesEvery() = %q", got)
	}
	if got := zh.Port(); got != "端口" {
		t.Fatalf("zh-Hans Port() = %q", got)
	}
	if got := zh.PortInvalid(); got != "端口必须在 1 到 65535 之间" {
		t.Fatalf("zh-Hans PortInvalid() = %q", got)
	}
	if got := zh.UpdateTo("1.2.3"); got != "更新到 1.2.3…" {
		t.Fatalf("zh-Hans UpdateTo() = %q", got)
	}
}

func TestDesktopLanguageControls(t *testing.T) {
	for code, expected := range map[string][3]string{
		"ja": {"設定", "キー", "LAN アクセスを許可"},
		"ko": {"설정", "키", "LAN 접근 허용"},
		"es": {"Ajustes", "Claves", "Permitir acceso por LAN"},
		"ru": {"Настройки", "Ключи", "Доступ по локальной сети"},
		"fr": {"Paramètres", "Clés", "Autoriser l’accès au réseau local"},
	} {
		catalog := In(code)
		if controls := [3]string{catalog.Settings(), catalog.TabKeys(), catalog.LanAccess()}; controls != expected {
			t.Errorf("%s: got %v, want %v", code, controls, expected)
		}
	}
}

func TestLANStatesAndRecoveryAreLocalized(t *testing.T) {
	for _, code := range []string{"en", "zh-Hans", "ja", "ko", "es", "fr", "ru"} {
		msgs := In(code)
		seen := map[string]bool{}
		for _, label := range []string{msgs.LanOn(), msgs.LanOff(), msgs.ShellStarting(), msgs.LanFailed(), msgs.LanInterrupted()} {
			if label == "" || seen[label] {
				t.Errorf("%s is missing a distinct sharing state for %q", code, label)
			}
			seen[label] = true
		}
		if !strings.Contains(msgs.LanClient(), "OpenAI") || !strings.Contains(msgs.LanPortBusy("18123"), "18123") ||
			!strings.Contains(msgs.LanDenied("18123"), "18123") || !strings.Contains(msgs.LanBindError("DETAIL"), "DETAIL") {
			t.Errorf("%s lost the LAN address purpose or error details", code)
		}
		if code != "en" && (msgs.LanFailed() == In("en").LanFailed() || msgs.LanInterrupted() == In("en").LanInterrupted()) {
			t.Errorf("%s fell back to English for sharing failures", code)
		}
	}
}

func TestDesktopUpdateDiagnosticsAreLocalized(t *testing.T) {
	for _, code := range []string{"en", "zh-Hans", "ja", "ko", "es", "fr", "ru"} {
		msgs := In(code)
		seen := map[string]bool{}
		for _, text := range []string{
			msgs.UpdateCheckFailed(), msgs.UpdateDownloadFailed(), msgs.UpdateInstallFailed(),
			msgs.UpdateNetwork(), msgs.UpdateTimeout(), msgs.UpdateHttp(), msgs.UpdateSize(), msgs.UpdateIntegrity(),
			msgs.UpdateStorage(), msgs.UpdatePackage(), msgs.UpdateUnavailable(), msgs.UpdateTarget(),
		} {
			if text == "" || seen[text] || strings.HasPrefix(text, "update_") {
				t.Errorf("%s lost an update diagnosis for %q", code, text)
			}
			seen[text] = true
		}
		if !strings.Contains(msgs.UpdateConfirm(), "Wivre") || !strings.Contains(msgs.UpdateNetwork(), "GitHub") ||
			!strings.Contains(msgs.UpdateTarget(), "Wivre.exe") || msgs.UpdateLater() == msgs.UpdateDiscard() {
			t.Errorf("%s lost installation details or distinct update choices", code)
		}
	}
}

func TestImportRecoveryIsLocalized(t *testing.T) {
	for _, code := range []string{"en", "zh-Hans", "ja", "ko", "es", "fr", "ru"} {
		msgs := In(code)
		if !strings.Contains(msgs.ImportLarge(), "24 KiB") || !strings.Contains(msgs.ImportInvalid(), "JSON") ||
			!strings.Contains(msgs.ImportUnavailable(), "Wivre") {
			t.Errorf("%s lost import limits or recovery instructions", code)
		}
		if code != "en" && (msgs.ImportSetup() == In("en").ImportSetup() || msgs.ImportLocal() == In("en").ImportLocal() ||
			msgs.ImportBusy() == In("en").ImportBusy() || msgs.ImportTitle() == In("en").ImportTitle()) {
			t.Errorf("%s fell back to English for the import dialog", code)
		}
	}
}
