package main

import (
	"encoding/base64"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const importFixture = `{"format":"wivre.channels","nonce":"AAAAAAAAAAAAAAAA","sealed":"AAAAAAAAAAAAAAAAAAAAAA"}`

func encodeImportFixture(doc string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(doc))
}

func TestDesktopImportEnvelope(t *testing.T) {
	for _, doc := range []string{
		importFixture,
		strings.TrimSuffix(importFixture, "}") + `,"wrappedKey":"` + strings.Repeat("A", 512) + `"}`,
	} {
		payload := encodeImportFixture(doc)
		for _, prefix := range []string{importURLPrefix, "wivre://import/#"} {
			got, err := desktopImportArgument([]string{prefix + payload})
			if err != nil || got != payload {
				t.Fatalf("valid encrypted import rejected: %v", err)
			}
		}
	}
	const prefix = "wivre://import/#"
	length := base64.RawURLEncoding.DecodedLen(maxDesktopImportURL - len(prefix))
	boundary := prefix + encodeImportFixture(importFixture+strings.Repeat(" ", length-len(importFixture)))
	if _, err := parseDesktopImport(boundary); err != nil || len(boundary) != maxDesktopImportURL {
		t.Fatalf("expected exactly 24 KiB to be allowed: %v", err)
	}
	if _, err := parseDesktopImport(boundary + "A"); !errors.Is(err, errImportTooLarge) {
		t.Fatal("the size limit must include the whole URL")
	}
}

func TestDesktopImportRejectsOtherCommandsAndOrigins(t *testing.T) {
	payload := encodeImportFixture(importFixture)
	link := importURLPrefix + payload
	for i, raw := range []string{
		"", importURLPrefix, "wivre://import", "WIVRE://import#" + payload,
		"wivre://import?code=test#" + payload, "wivre://import/?#" + payload, "wivre://import#" + payload + "?key=1",
		"wivre://who@import#" + payload, "wivre://import:80#" + payload, "wivre://evil/import#" + payload,
		"wivre://import/extra#" + payload, "wivre://import//#" + payload, "wivre:import#" + payload,
		"wivre://login#" + payload, "https://example.org/#" + payload, "http://127.0.0.1/#" + payload,
		"wivre://import#sk-example", importURLPrefix + importFixture, link + "=", link + "#", link + "%00",
		link + "\n", link + "\r", " " + link, link + " ", link + "\x00", link + "\t",
	} {
		if got, err := parseDesktopImport(raw); !errors.Is(err, errImportLink) || got != "" {
			t.Errorf("accepted invalid link %d", i)
		}
	}
	for i, args := range [][]string{{link, "--local"}, {"--local", link}, {link, link}, {"--channel-envelope", payload}, {"https://example.org"}} {
		if got, err := desktopImportArgument(args); !errors.Is(err, errImportLink) || got != "" {
			t.Errorf("accepted mixed or invalid launch %d", i)
		}
	}
	for _, args := range [][]string{nil, {"--local"}, {"--local", "--wivre-updated", "handle"}} {
		if got, err := desktopImportArgument(args); err != nil || got != "" {
			t.Fatal("an ordinary launch was treated as an import")
		}
	}
}

func TestDesktopImportRejectsMalformedOrPlaintextEnvelopes(t *testing.T) {
	extra := func(field string) string { return strings.TrimSuffix(importFixture, "}") + "," + field + "}" }
	replace := func(old, next string) string { return strings.Replace(importFixture, old, next, 1) }
	for i, doc := range []string{
		"null", "[]", "{}", `{"apiKey":"example"}`, "\xef\xbb\xbf" + importFixture, importFixture + "{}", importFixture + "\xff",
		extra(`"key":"example"`), extra(`"code":"123456"`), extra(`"version":1`), extra(`"unknown":""`),
		extra(`"format":"wivre.channels"`), extra(`"\u0066ormat":"wivre.channels"`),
		extra(`"wrappedKey":null`), extra(`"wrappedKey":""`), extra(`"wrappedKey":"` + strings.Repeat("A", 511) + `"`),
		extra(`"wrappedKey":"` + strings.Repeat("A", 511) + `="`), extra(`"wrappedKey":"` + strings.Repeat("A", 512) + `","key":"x"`),
		replace("wivre.channels", "Wivre.Channels"), replace("format", "Format"), replace("nonce", "Nonce"),
		replace(`"AAAAAAAAAAAAAAAA"`, "null"), replace("AAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAA="),
		replace("AAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAA+"), replace("AAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAA"),
		replace("AAAAAAAAAAAAAAAA", `AAAAAAAAAAAAAAA\n`), replace("AAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAAAA"),
		replace(`"AAAAAAAAAAAAAAAAAAAAAA"`, "42"), replace("AAAAAAAAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAAAAAAA"),
		replace("AAAAAAAAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAAAAAAAAB"),
		replace("AAAAAAAAAAAAAAAAAAAAAA", "AAAAAAAAAAAAAAAAAAAAA/"),
		replace("AAAAAAAAAAAAAAAAAAAAAA", `AAAAAAAAAAAAAAAAAAAAAA\r`),
	} {
		if got, err := parseDesktopImport(importURLPrefix + encodeImportFixture(doc)); !errors.Is(err, errImportLink) || got != "" {
			t.Errorf("accepted malformed document %d", i)
		}
	}
}

func TestDesktopImportOnlyTargetsThisLocalWorkspace(t *testing.T) {
	const origin = "http://127.0.0.1:18090/base"
	s := newShell(origin, desktopSession{})
	if got := s.importDestination(origin + "/today"); got != origin+"/channels#wivre-import=" {
		t.Fatal("import did not preserve the configured base path")
	}
	for i, current := range []string{
		"", "about:blank", "https://other.example/base/", "http://localhost:18090/base/",
		"http://127.0.0.1:18090/other/", origin + "/admin/desktop-login?grant=example",
		origin + "/plugins-ui/channel/", origin + "/admin/system/status", origin + "/sign-in?redirect=dashboard",
	} {
		if s.importDestination(current) != "" {
			t.Errorf("unexpected document accepted %d", i)
		}
	}
	for _, remote := range []string{"https://example.org", "http://192.0.2.1", "http://user@127.0.0.1:18090"} {
		if newShell(remote, desktopSession{}).importDestination(remote+"/") != "" {
			t.Fatal("forwarded a protocol import to another origin")
		}
	}
	for _, field := range []*bool{&s.offline, &s.interactive, &s.quitting} {
		*field = true
		if s.importDestination(origin+"/") != "" {
			t.Error("import accepted without an active desktop session")
		}
		*field = false
	}
}

func TestDesktopImportDoesNotCreateProfilesOrMixInstallations(t *testing.T) {
	dir := t.TempDir()
	app := filepath.Join(dir, "Wivre")
	identity := desktopInstanceName(app, dir)
	if identity == desktopInstanceName(app, filepath.Join(dir, "other")) ||
		identity == desktopInstanceName(filepath.Join(dir, "portable", "Wivre"), dir) || strings.Contains(identity, dir) {
		t.Fatal("incorrect desktop instance identity")
	}
	if existingImportProfile(dir) {
		t.Fatal("accepted an uninitialized directory")
	}
	if entries, err := os.ReadDir(dir); err != nil || len(entries) != 0 {
		t.Fatal("profile check touched an uninitialized directory")
	}
	for _, path := range []string{filepath.Join(dir, "config.yml"), ownerSecretPath(dir)} {
		if err := os.WriteFile(path, nil, 0o600); err != nil {
			t.Fatal(err)
		}
		if existingImportProfile(dir) {
			t.Fatal("accepted an empty profile file")
		}
		if err := os.WriteFile(path, []byte("fixture"), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if !existingImportProfile(dir) {
		t.Fatal("failed to detect an existing workspace")
	}
}

func TestOnlyOneImportQueuedBeforeLauncher(t *testing.T) {
	links := &desktopImports{}
	fragment := encodeImportFixture(importFixture)
	links.receive(importURLPrefix + fragment)
	links.receive(importURLPrefix + encodeImportFixture(importFixture+" "))
	if links.first != fragment || links.err != nil {
		t.Fatal("repeated launch replaced the pending import")
	}
	s := &shell{importPayload: links.first}
	s.expireChannelImport()
	if s.importTimer == nil || s.takeChannelImport() != fragment || s.importTimer != nil || s.takeChannelImport() != "" {
		t.Fatal("a completed handoff retained a timer or could replay the envelope")
	}
}
