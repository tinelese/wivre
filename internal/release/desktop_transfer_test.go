package release

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"testing"

	"github.com/stretchr/testify/require"
)

type interruptedDesktopBody struct{ io.Reader }

func (r interruptedDesktopBody) Read(p []byte) (int, error) {
	n, err := r.Reader.Read(p)
	if err == io.EOF {
		err = io.ErrUnexpectedEOF
	}
	return n, err
}
func TestDesktopResumesVerifiedBytes(t *testing.T) {
	data := []byte("unchanged desktop package")
	a := desktopTestAsset(fixtureName, data)
	for _, test := range []string{"partial", "range-ignored", "wrong-range", "bad-digest", "late-eof", "bad-length", "disk", "canceled", "upstream"} {
		t.Run(test, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			f, err := newDesktopArchive(t.TempDir())
			require.NoError(t, err)
			defer f.Close()
			var recorded []int64
			calls := 0
			client := &http.Client{Transport: desktopTransport(func(req *http.Request) (*http.Response, error) {
				calls++
				resp := &http.Response{Header: make(http.Header), Request: req, StatusCode: 200, ContentLength: -1}
				input := data
				if test == "disk" {
					require.NoError(t, f.Close())
				}
				switch test {
				case "late-eof", "disk":
				case "bad-length":
					resp.ContentLength = int64(len(data)) + 1
				case "upstream":
					resp.StatusCode = 403
				case "bad-digest":
					input = bytes.Repeat([]byte{4}, len(data))
				default:
					if calls == 1 {
						require.Empty(t, req.Header.Get("Range"))
						input = data[:7]
					} else {
						require.Equal(t, "bytes=7-", req.Header.Get("Range"))
						if test != "range-ignored" {
							input = data[7:]
							resp.StatusCode = 206
							resp.Header.Set("Content-Range", fmt.Sprintf("bytes 7-%d/%d", len(data)-1, len(data)))
							if test == "wrong-range" {
								resp.Header.Set("Content-Range", "bytes 1-2/3")
							}
						}
					}
				}
				resp.Body = io.NopCloser(interruptedDesktopBody{bytes.NewReader(input)})
				return resp, nil
			})}
			err = downloadArchive(ctx, client, a, f, func(n, total int64) {
				require.Equal(t, a.Size, total)
				recorded = append(recorded, n)
				if test == "canceled" && n > 0 {
					cancel()
				}
			})
			switch test {
			case "partial", "range-ignored", "late-eof":
				require.NoError(t, err)
				require.Equal(t, a.Size, recorded[len(recorded)-1])
				actual := make([]byte, len(data))
				_, err = f.ReadAt(actual, 0)
				require.NoError(t, err)
				require.Equal(t, sha256.Sum256(data), sha256.Sum256(actual))
				if test == "late-eof" {
					require.Equal(t, 1, calls)
				} else {
					require.Equal(t, 2, calls)
				}
			case "canceled":
				require.True(t, errors.Is(err, context.Canceled))
				require.Equal(t, 1, calls)
			case "disk":
				require.Equal(t, "storage", DesktopErrorKind(err))
			case "bad-digest":
				require.Equal(t, "integrity", DesktopErrorKind(err))
			case "upstream":
				status, _, _ := DesktopErrorDetails(err)
				require.Equal(t, 403, status)
			default:
				require.Equal(t, "size", DesktopErrorKind(err))
			}
		})
	}
}

// This opt-in smoke test runs against a published ZIP in a disposable Windows
// runner. It exercises the real updater, including the exclusive file handle,
// CDN redirects and build identity. The downloaded application is never run.
func TestPublishedDesktopDownload(t *testing.T) {
	target := os.Getenv("WIVRE_VERIFY_DESKTOP_TAG")
	if target == "" || os.Getenv("RUNNER_ENVIRONMENT") != "github-hosted" {
		t.Skip("hosted Windows download only")
	}
	dir := t.TempDir()
	var read, total int64
	staged, err := DownloadWindowsDesktopWithProgress(t.Context(), "1.0.0-beta31", target, true, dir, func(n, b int64) { read, total = n, b })
	require.NoError(t, err)
	require.Positive(t, total)
	require.Equal(t, total, read)
	require.Equal(t, target, staged.Tag)
	require.NoError(t, os.Remove(staged.Path))
	files, err := os.ReadDir(dir)
	require.NoError(t, err)
	require.Empty(t, files)
	t.Logf("Downloaded and verified %d bytes for %s", total, target)
}
