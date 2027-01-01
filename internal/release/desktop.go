package release

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"debug/buildinfo"
	"debug/pe"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/Masterminds/semver/v3"
)

const (
	desktopTagURL        = "https://api.github.com/repos/tinelese/wivre/releases/tags/"
	desktopManifest      = "SHA256SUMS"
	maxDesktopMetadata   = 2 << 20
	maxDesktopManifest   = 128 << 10
	maxDesktopArchive    = 256 << 20
	MaxDesktopExecutable = 512 << 20
)

// WindowsDesktopUpdate is a staged, verified portable executable. The caller
// owns Path and must recheck SHA256 before starting it, even in the same run.
type WindowsDesktopUpdate struct {
	Path   string
	Tag    string
	SHA256 [sha256.Size]byte
}

type desktopRelease struct {
	GitHubRelease
	Assets []desktopAsset `json:"assets"`
}

type desktopAsset struct {
	Name   string `json:"name"`
	State  string `json:"state"`
	URL    string `json:"browser_download_url"`
	Digest string `json:"digest"`
	Size   int64  `json:"size"`
}

var (
	desktopDigest   = regexp.MustCompile(`^[0-9a-f]{64}$`)
	desktopFilename = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_.+-]*$`)
)

// DownloadWindowsDesktop checks the exact tag again before downloading. The
// portable ZIP carries the same single executable as the per-user installer.
// GitHub's asset digests and the publisher's manifest must both match. These
// are integrity checks under the official HTTPS origin, not code signatures.
func DownloadWindowsDesktop(ctx context.Context, current, tag string, includeBeta bool, dir string) (*WindowsDesktopUpdate, error) {
	client := &http.Client{Timeout: 15 * time.Minute, CheckRedirect: desktopRedirect}
	return downloadWindowsDesktop(ctx, client, current, tag, includeBeta, dir)
}

func downloadWindowsDesktop(ctx context.Context, client *http.Client, current, tag string, includeBeta bool, dir string) (*WindowsDesktopUpdate, error) {
	// A tag is used in a path only after strict parsing. Keep the same channel
	// rules and beta numbering as Check, including beta9 < beta10.
	v, err := semver.StrictNewVersion(strings.TrimPrefix(current, "v"))
	if err != nil || v.Metadata() != "" || !IsNewerVersion(current, tag) || !validDesktopTag(tag, includeBeta) {
		return nil, errors.New("invalid desktop update version")
	}
	var metadata bytes.Buffer
	if err := getDesktopFile(ctx, client, desktopTagURL+tag, maxDesktopMetadata, "", &metadata); err != nil {
		return nil, fmt.Errorf("fetch desktop release: %w", err)
	}
	var entry desktopRelease
	if err := json.Unmarshal(metadata.Bytes(), &entry); err != nil || selectLatestGitHubRelease([]GitHubRelease{entry.GitHubRelease}, includeBeta, time.Now().UTC()) != tag {
		return nil, errors.New("desktop release not published on this track")
	}
	name := "wivre-desktop-" + strings.TrimPrefix(tag, "v") + "-windows-amd64-portable.zip"
	archive, err := entry.asset(name, maxDesktopArchive)
	if err != nil {
		return nil, err
	}
	manifest, err := entry.asset(desktopManifest, maxDesktopManifest)
	if err != nil {
		return nil, err
	}

	var sums bytes.Buffer
	if err := getDesktopFile(ctx, client, manifest.URL, manifest.Size, manifest.Digest, &sums); err != nil {
		return nil, fmt.Errorf("fetch desktop checksums: %w", err)
	}
	if !desktopChecksumMatches(sums.String(), archive) {
		return nil, errors.New("desktop release checksum mismatch")
	}

	z, err := newDesktopArchive(dir)
	if err != nil {
		return nil, err
	}
	defer os.Remove(z.Name())
	defer z.Close()
	if err := getDesktopFile(ctx, client, archive.URL, archive.Size, archive.Digest, z); err != nil {
		return nil, fmt.Errorf("download desktop package: %w", err)
	}
	return unpackDesktop(ctx, z, archive.Size, tag, dir)
}

func validDesktopTag(tag string, includeBeta bool) bool {
	raw, ok := strings.CutPrefix(tag, "v")
	if !ok || len(tag) > 96 {
		return false
	}
	v, err := semver.StrictNewVersion(raw)
	return err == nil && v.Metadata() == "" && (v.Prerelease() == "" || includeBeta && IsBeta(tag))
}

func (r desktopRelease) asset(name string, limit int64) (desktopAsset, error) {
	var selected desktopAsset
	for _, a := range r.Assets {
		if a.Name != name {
			continue
		}
		digest, ok := strings.CutPrefix(a.Digest, "sha256:")
		if selected.Name != "" || a.State != "uploaded" || a.Size <= 0 || a.Size > limit ||
			!ok || !desktopDigest.MatchString(digest) || a.URL != ReleasesURL+"/download/"+r.TagName+"/"+name {
			return desktopAsset{}, errors.New("invalid desktop release asset")
		}
		selected = a
	}
	if selected.Name == "" {
		return desktopAsset{}, errors.New("missing desktop release asset")
	}
	return selected, nil
}

// The public delivery job emits exactly "<lowercase sha256>  <basename>".
// Reject duplicate and malformed entries instead of taking the first match.
func desktopChecksumMatches(data string, archive desktopAsset) bool {
	seen := map[string]string{}
	for line := range strings.SplitSeq(strings.TrimSuffix(data, "\n"), "\n") {
		sum, name, ok := strings.Cut(strings.TrimSuffix(line, "\r"), "  ")
		if !ok || !desktopDigest.MatchString(sum) || !desktopFilename.MatchString(name) || seen[name] != "" {
			return false
		}
		seen[name] = "sha256:" + sum
	}
	return seen[archive.Name] != "" && seen[archive.Name] == archive.Digest
}

func desktopRedirect(req *http.Request, via []*http.Request) error {
	u := req.URL
	// No API redirects, credentials, protocol changes, arbitrary GitHub
	// subdomains or unsigned redirect chains. Never log a CDN query string.
	if len(via) != 1 || via[0].URL.Host != "github.com" || u.Scheme != "https" || u.User != nil || u.Fragment != "" ||
		(u.Host != "release-assets.githubusercontent.com" && u.Host != "objects.githubusercontent.com") {
		return http.ErrUseLastResponse
	}
	return nil
}

func getDesktopFile(ctx context.Context, client *http.Client, url string, limit int64, digest string, dest io.Writer) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return errors.New("invalid release request")
	}
	req.Header.Set("User-Agent", "Wivre-Desktop-Updater")
	req.Header.Set("Accept-Encoding", "identity")
	if digest == "" {
		req.Header.Set("Accept", "application/vnd.github+json")
	} else {
		req.Header.Set("Accept", "application/octet-stream")
	}
	resp, err := client.Do(req)
	if err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errors.New("release request failed")
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK || resp.ContentLength > limit || (digest != "" && resp.ContentLength >= 0 && resp.ContentLength != limit) {
		return fmt.Errorf("unexpected release response (HTTP %d)", resp.StatusCode)
	}
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(dest, hash), io.LimitReader(resp.Body, limit+1))
	if err != nil || n == 0 || n > limit {
		return errors.New("invalid release response size")
	}
	if digest != "" && (n != limit || "sha256:"+hex.EncodeToString(hash.Sum(nil)) != digest) {
		return errors.New("release digest mismatch")
	}
	return nil
}

func unpackDesktop(ctx context.Context, archive io.ReaderAt, size int64, tag, dir string) (*WindowsDesktopUpdate, error) {
	z, err := zip.NewReader(archive, size)
	if err != nil || len(z.File) != 1 {
		return nil, errors.New("expected one desktop executable")
	}
	entry := z.File[0]
	if entry.Name != "Wivre.exe" || !entry.Mode().IsRegular() || entry.Flags&1 != 0 || entry.UncompressedSize64 == 0 || entry.UncompressedSize64 > MaxDesktopExecutable {
		return nil, errors.New("invalid desktop package member")
	}
	input, err := entry.Open()
	if err != nil {
		return nil, err
	}
	defer input.Close()
	out, err := os.CreateTemp(dir, ".wivre-unpack-*.tmp")
	if err != nil {
		return nil, err
	}
	defer os.Remove(out.Name())
	defer out.Close()
	hash := sha256.New()
	n, err := io.Copy(io.MultiWriter(out, hash), io.LimitReader(input, int64(entry.UncompressedSize64)+1))
	if err != nil || n != int64(entry.UncompressedSize64) {
		return nil, errors.New("invalid desktop executable contents")
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	if !isWindowsDesktop(out) {
		return nil, errors.New("package is not Wivre Desktop for Windows x64")
	}
	if err := out.Sync(); err != nil {
		return nil, err
	}
	if err := out.Close(); err != nil {
		return nil, err
	}
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	// A partial extraction must never appear as a runnable .exe. Reserve
	// a unique name only after the ZIP, PE and Go checks have all passed.
	staged, err := os.CreateTemp(dir, ".wivre-update-*.exe")
	if err != nil {
		return nil, err
	}
	if err = staged.Close(); err == nil {
		err = os.Rename(out.Name(), staged.Name())
	}
	if err != nil {
		_ = os.Remove(staged.Name())
		return nil, err
	}
	result := &WindowsDesktopUpdate{Path: staged.Name(), Tag: tag}
	copy(result.SHA256[:], hash.Sum(nil))
	return result, nil
}

// Mirror the release packaging checks before this file can be run.
func isWindowsDesktop(r io.ReaderAt) bool {
	f, err := pe.NewFile(r)
	if err != nil {
		return false
	}
	defer f.Close()
	header, ok := f.OptionalHeader.(*pe.OptionalHeader64)
	if !ok || f.Machine != pe.IMAGE_FILE_MACHINE_AMD64 || header.Subsystem != pe.IMAGE_SUBSYSTEM_WINDOWS_GUI ||
		f.Characteristics&pe.IMAGE_FILE_DLL != 0 || f.Characteristics&pe.IMAGE_FILE_EXECUTABLE_IMAGE == 0 {
		return false
	}
	info, err := buildinfo.Read(r)
	if err != nil || info.Path != "github.com/tinelese/wivre/cmd/wivre-desktop" {
		return false
	}
	var goos, arch string
	for _, setting := range info.Settings {
		switch setting.Key {
		case "GOOS":
			goos = setting.Value
		case "GOARCH":
			arch = setting.Value
		}
	}
	return goos == "windows" && arch == "amd64"
}
