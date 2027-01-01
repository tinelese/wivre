package release

import (
	"archive/zip"
	"bytes"
	"crypto/sha256"
	"debug/pe"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

const (
	fixtureTag  = "v1.0.0-beta10"
	fixtureName = "wivre-desktop-1.0.0-beta10-windows-amd64-portable.zip"
)

// A data-only PE fixture with the Go build metadata read by debug/buildinfo.
// There is no code section or entry point. Tests never start this file.
func desktopPE(t *testing.T) []byte {
	t.Helper()
	var out bytes.Buffer
	out.WriteString("MZ")
	out.Write(make([]byte, 58))
	write := func(v any) { require.NoError(t, binary.Write(&out, binary.LittleEndian, v)) }
	write(uint32(64))
	out.WriteString("PE\x00\x00")
	header := pe.OptionalHeader64{Magic: 0x20b, Subsystem: pe.IMAGE_SUBSYSTEM_WINDOWS_GUI, NumberOfRvaAndSizes: 16}
	write(pe.FileHeader{Machine: pe.IMAGE_FILE_MACHINE_AMD64, NumberOfSections: 1, SizeOfOptionalHeader: uint16(binary.Size(header)), Characteristics: pe.IMAGE_FILE_EXECUTABLE_IMAGE})
	write(header)
	var section pe.SectionHeader32
	copy(section.Name[:], ".data")
	section.VirtualAddress, section.VirtualSize = 4096, 512
	section.PointerToRawData, section.SizeOfRawData, section.Characteristics = 512, 512, 0xc0000040
	write(section)
	out.Write(make([]byte, 512-out.Len()))
	out.WriteString("\xff Go buildinf:\x08\x02")
	out.Write(make([]byte, 16))
	for _, value := range []string{"go1.27.5", strings.Repeat(" ", 16) + "path\tgithub.com/tinelese/wivre/cmd/wivre-desktop\nbuild\tGOOS=windows\nbuild\tGOARCH=amd64\n" + strings.Repeat(" ", 16)} {
		out.Write(binary.AppendUvarint(nil, uint64(len(value))))
		out.WriteString(value)
	}
	out.Write(make([]byte, 1024-out.Len()))
	return out.Bytes()
}

func desktopZIP(t *testing.T, body []byte, names ...string) []byte {
	t.Helper()
	var out bytes.Buffer
	z := zip.NewWriter(&out)
	for _, name := range names {
		header := zip.FileHeader{Name: name, Method: zip.Deflate}
		if strings.HasPrefix(name, "link:") {
			header.Name = strings.TrimPrefix(name, "link:")
			header.SetMode(os.ModeSymlink | 0o777)
		}
		w, err := z.CreateHeader(&header)
		require.NoError(t, err)
		_, err = w.Write(body)
		require.NoError(t, err)
	}
	require.NoError(t, z.Close())
	return out.Bytes()
}

func desktopTestAsset(name string, data []byte) desktopAsset {
	return desktopAsset{Name: name, State: "uploaded", Size: int64(len(data)), URL: ReleasesURL + "/download/" + fixtureTag + "/" + name, Digest: fmt.Sprintf("sha256:%x", sha256.Sum256(data))}
}

type desktopTransport func(*http.Request) (*http.Response, error)

func (f desktopTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestDesktopOfficialDownload(t *testing.T) {
	body := desktopPE(t)
	archive := desktopZIP(t, body, "Wivre.exe")
	sums := []byte(fmt.Sprintf("%x  %s\n", sha256.Sum256(archive), fixtureName))
	for _, scenario := range []string{"success", "wrong tag", "unpublished", "manifest changed", "wrong checksum", "archive changed", "oversized", "short body", "other repository", "duplicate", "unuploaded", "missing digest"} {
		t.Run(scenario, func(t *testing.T) {
			dir := t.TempDir()
			z := desktopTestAsset(fixtureName, archive)
			m := desktopTestAsset(desktopManifest, sums)
			zipBody, manifestBody := archive, sums
			metadata := desktopRelease{GitHubRelease: GitHubRelease{TagName: fixtureTag, Prerelease: true, PublishedAt: time.Unix(1, 0).UTC()}}
			switch scenario {
			case "wrong tag":
				metadata.TagName = "v1.0.0-beta11"
			case "unpublished":
				metadata.Draft = true
			case "manifest changed":
				manifestBody = bytes.Repeat([]byte("x"), len(sums))
			case "wrong checksum":
				manifestBody = []byte(strings.Repeat("0", 64) + "  " + fixtureName + "\n")
				m = desktopTestAsset(desktopManifest, manifestBody)
			case "archive changed":
				zipBody = bytes.Repeat([]byte("x"), len(archive))
			case "oversized":
				z.Size = maxDesktopArchive + 1
			case "short body":
				zipBody = archive[:len(archive)-1]
			case "other repository":
				z.URL = "https://github.com/someone/else/releases/download/" + fixtureTag + "/" + fixtureName
			case "duplicate":
				metadata.Assets = append(metadata.Assets, z)
			case "unuploaded":
				z.State = "starter"
			case "missing digest":
				m.Digest = ""
			}
			metadata.Assets = append(metadata.Assets, m, z)
			payload, err := json.Marshal(metadata)
			require.NoError(t, err)
			calls := []string{}
			client := &http.Client{CheckRedirect: desktopRedirect, Transport: desktopTransport(func(r *http.Request) (*http.Response, error) {
				require.Equal(t, http.MethodGet, r.Method)
				require.Empty(t, r.Header.Get("Authorization"))
				require.Empty(t, r.Header.Get("Cookie"))
				require.Equal(t, "https", r.URL.Scheme)
				calls = append(calls, r.URL.String())
				resp := &http.Response{StatusCode: 200, Header: http.Header{}, Request: r, ContentLength: -1}
				var data []byte
				switch r.URL.String() {
				case desktopTagURL + fixtureTag:
					data = payload
				case m.URL:
					data = manifestBody
				case ReleasesURL + "/download/" + fixtureTag + "/" + fixtureName:
					resp.StatusCode = http.StatusFound
					resp.Header.Set("Location", "https://release-assets.githubusercontent.com/fixture?token=ephemeral")
				case "https://release-assets.githubusercontent.com/fixture?token=ephemeral":
					data = zipBody
				default:
					t.Fatalf("unexpected request %s", r.URL)
				}
				resp.Body = io.NopCloser(bytes.NewReader(data))
				return resp, nil
			})}
			staged, err := downloadWindowsDesktop(t.Context(), client, "1.0.0-beta9", fixtureTag, true, dir)
			if scenario == "success" {
				require.NoError(t, err)
				require.Len(t, calls, 4)
				require.Equal(t, fixtureTag, staged.Tag)
				require.Equal(t, dir, filepath.Dir(staged.Path))
				require.Equal(t, sha256.Sum256(body), staged.SHA256)
				got, err := os.ReadFile(staged.Path)
				require.NoError(t, err)
				require.Equal(t, body, got)
				require.NoError(t, os.Remove(staged.Path))
			} else {
				require.Error(t, err)
				require.Nil(t, staged)
				require.NotContains(t, err.Error(), "ephemeral")
				if scenario != "archive changed" && scenario != "short body" {
					require.LessOrEqual(t, len(calls), 2)
				}
			}
			files, err := os.ReadDir(dir)
			require.NoError(t, err)
			require.Empty(t, files)
		})
	}
}

func TestDesktopVersionBoundaries(t *testing.T) {
	client := &http.Client{Transport: desktopTransport(func(*http.Request) (*http.Response, error) {
		t.Fatal("unexpected network access")
		return nil, nil
	})}
	for _, tag := range []string{fixtureTag, "v1.0.0-beta8", "v1.2", "v1.1.0-rc1", "v1.1.0+other", "v2.0.0/../file", "https://example.org", "v2.0.0?x=1", "3.0.0"} {
		_, err := downloadWindowsDesktop(t.Context(), client, "1.0.0-beta9", tag, false, t.TempDir())
		require.Error(t, err, tag)
	}
	for _, tag := range []string{"v1.0.0-beta8", "v1.0.0-beta9", "v1.0.0-alpha12"} {
		_, err := downloadWindowsDesktop(t.Context(), client, "1.0.0-beta9", tag, true, t.TempDir())
		require.Error(t, err, tag)
	}
	require.True(t, validDesktopTag("v1.0.0", false))
	require.True(t, validDesktopTag(fixtureTag, true))
}

func TestDesktopRedirectBoundaries(t *testing.T) {
	request := func(url string) *http.Request {
		req, err := http.NewRequest(http.MethodGet, url, nil)
		require.NoError(t, err)
		return req
	}
	source := request(ReleasesURL + "/download/" + fixtureTag + "/" + fixtureName)
	cdn := request("https://objects.githubusercontent.com/resource")
	require.NoError(t, desktopRedirect(cdn, []*http.Request{source}))
	require.Error(t, desktopRedirect(cdn, []*http.Request{request(desktopTagURL + fixtureTag)}))
	require.Error(t, desktopRedirect(cdn, []*http.Request{source, cdn}))
	for _, target := range []string{"http://objects.githubusercontent.com/file", "https://objects.githubusercontent.com.evil.test/", "https://objects.githubusercontent.com:443/", "https://user@objects.githubusercontent.com/", "https://github.com/other/repo", "https://localhost/"} {
		require.Error(t, desktopRedirect(request(target), []*http.Request{source}), target)
	}
}

func TestDesktopManifestBoundaries(t *testing.T) {
	item := desktopTestAsset(fixtureName, []byte("payload"))
	line := strings.TrimPrefix(item.Digest, "sha256:") + "  " + item.Name
	require.True(t, desktopChecksumMatches(line+"\r\n", item))
	for _, data := range []string{"", line + "\n" + line, line + "\ninvalid", line + " ", strings.ToUpper(line), strings.Replace(line, "  ", " *", 1), strings.Replace(line, item.Name, "../"+item.Name, 1)} {
		require.False(t, desktopChecksumMatches(data, item), data)
	}
}

func TestDesktopArchiveBoundaries(t *testing.T) {
	img := desktopPE(t)
	for _, names := range [][]string{nil, {"wivre.exe"}, {"../Wivre.exe"}, {"Wivre.exe:stream"}, {"Wivre.exe", "Wivre.exe"}, {"Wivre.exe", "data/user.db"}, {"link:Wivre.exe"}} {
		dir := t.TempDir()
		z := desktopZIP(t, img, names...)
		got, err := unpackDesktop(t.Context(), bytes.NewReader(z), int64(len(z)), fixtureTag, dir)
		require.Nil(t, got)
		require.Error(t, err)
		files, err := os.ReadDir(dir)
		require.NoError(t, err)
		require.Empty(t, files)
	}
	for _, body := range [][]byte{nil, []byte("not a PE file"), bytes.Replace(img, []byte("amd64"), []byte("arm64"), 1), bytes.Replace(img, []byte("wivre-desktop"), []byte("other-desktop"), 1)} {
		dir := t.TempDir()
		z := desktopZIP(t, body, "Wivre.exe")
		_, err := unpackDesktop(t.Context(), bytes.NewReader(z), int64(len(z)), fixtureTag, dir)
		require.Error(t, err)
		files, err := os.ReadDir(dir)
		require.NoError(t, err)
		require.Empty(t, files)
	}
}
