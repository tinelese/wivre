package release

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"time"
)

// Keep details safe for both the status dialog and logs. In particular never
// wrap a CDN request error, since its URL contains a temporary signature.
type downloadProblem struct {
	kind            string
	status          int
	received, total int64
}

func (e *downloadProblem) Error() string {
	if e.status != 0 {
		return fmt.Sprintf("release HTTP %d", e.status)
	}
	if e.total > 0 {
		return fmt.Sprintf("release %s error (%d/%d bytes)", e.kind, e.received, e.total)
	}
	return "release " + e.kind + " error"
}

func DesktopErrorKind(err error) string {
	var p *downloadProblem
	var path *os.PathError
	var ne net.Error
	switch {
	case errors.As(err, &p):
		return p.kind
	case errors.Is(err, context.DeadlineExceeded):
		return "timeout"
	case errors.As(err, &path), errors.Is(err, os.ErrPermission), errors.Is(err, io.ErrShortWrite):
		return "storage"
	case errors.As(err, &ne):
		if ne.Timeout() {
			return "timeout"
		}
		return "network"
	}
	return ""
}

func DesktopErrorDetails(err error) (status int, received, total int64) {
	var p *downloadProblem
	if errors.As(err, &p) {
		return p.status, p.received, p.total
	}
	return 0, 0, 0
}

func requestFailure(ctx context.Context, err error, n, total int64) error {
	if ctx.Err() != nil {
		return ctx.Err()
	}
	kind := "network"
	var ne net.Error
	if errors.Is(err, context.DeadlineExceeded) || errors.As(err, &ne) && ne.Timeout() {
		kind = "timeout"
	}
	return &downloadProblem{kind: kind, received: n, total: total}
}

func retryDownload(ctx context.Context, err error, attempt int) bool {
	if err == nil || attempt >= 3 || ctx.Err() != nil {
		return false
	}
	var p *downloadProblem
	if !errors.As(err, &p) {
		return false
	}
	if !(p.kind == "network" || p.kind == "timeout" || p.kind == "http" && (p.status == 408 || p.status == 502 || p.status == 503 || p.status == 504)) {
		return false
	}
	timer := time.NewTimer((250 * time.Millisecond) << attempt)
	defer timer.Stop()
	select {
	case <-ctx.Done():
		return false
	case <-timer.C:
		return true
	}
}

func openRelease(ctx context.Context, client *http.Client, url string, metadata bool, offset, total int64) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, &downloadProblem{kind: "unavailable"}
	}
	req.Header.Set("User-Agent", "Wivre-Desktop-Updater")
	req.Header.Set("Accept-Encoding", "identity")
	if metadata {
		req.Header.Set("Accept", "application/vnd.github+json")
	} else {
		req.Header.Set("Accept", "application/octet-stream")
	}
	if offset > 0 {
		req.Header.Set("Range", fmt.Sprintf("bytes=%d-", offset))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, requestFailure(ctx, err, offset, total)
	}
	if resp.StatusCode != http.StatusOK && (offset == 0 || resp.StatusCode != http.StatusPartialContent) {
		resp.Body.Close()
		return nil, &downloadProblem{kind: "http", status: resp.StatusCode, received: offset, total: total}
	}
	return resp, nil
}

// Metadata and the checksum manifest are small. A partial retry cannot
// append to either, and manifest byte count and hash must both agree.
func getDesktopFile(ctx context.Context, client *http.Client, url string, limit int64, digest string, dest *bytes.Buffer) error {
	for attempt := 0; ; attempt++ {
		reqCtx, cancel := context.WithTimeout(ctx, 30*time.Second)
		resp, err := openRelease(reqCtx, client, url, digest == "", 0, 0)
		if err == nil {
			if resp.ContentLength > limit || digest != "" && resp.ContentLength >= 0 && resp.ContentLength != limit {
				resp.Body.Close()
				cancel()
				return &downloadProblem{kind: "size"}
			}
			data, readErr := io.ReadAll(io.LimitReader(resp.Body, limit+1))
			resp.Body.Close()
			if readErr != nil {
				err = requestFailure(ctx, readErr, 0, 0)
			} else if len(data) == 0 || int64(len(data)) > limit || digest != "" && int64(len(data)) != limit {
				err = &downloadProblem{kind: "size"}
			} else {
				sum := sha256.Sum256(data)
				if digest != "" && "sha256:"+hex.EncodeToString(sum[:]) != digest {
					err = &downloadProblem{kind: "integrity"}
				} else {
					dest.Write(data)
				}
			}
		}
		cancel()
		if !retryDownload(ctx, err, attempt) {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			return err
		}
	}
}

// A short network read, a disk write failure, and a bad digest call for
// different actions. Resume interrupted ZIPs through the original release
// URL so the CDN signature can be renewed. Never accept gaps, overlaps or
// a changed total. Some proxies ignore Range and return the entire asset.
func downloadArchive(ctx context.Context, client *http.Client, asset desktopAsset, dst *os.File, progress func(int64, int64)) error {
	var received int64
	buf := make([]byte, 128*1024)
	hash := sha256.New()
	report := func() {
		if progress != nil {
			progress(received, asset.Size)
		}
	}
	report()
	problem := func(kind string) error { return &downloadProblem{kind: kind, received: received, total: asset.Size} }
	next := func() error {
		resp, err := openRelease(ctx, client, asset.URL, false, received, asset.Size)
		if err != nil {
			return err
		}
		defer resp.Body.Close()
		if resp.StatusCode == http.StatusPartialContent {
			expected := fmt.Sprintf("bytes %d-%d/%d", received, asset.Size-1, asset.Size)
			if resp.Header.Get("Content-Range") != expected {
				return problem("size")
			}
		} else if received > 0 {
			if err := dst.Truncate(0); err != nil {
				return problem("storage")
			}
			if _, err := dst.Seek(0, io.SeekStart); err != nil {
				return problem("storage")
			}
			received = 0
			hash.Reset()
			report()
		}
		if resp.ContentLength >= 0 && resp.ContentLength != asset.Size-received {
			return problem("size")
		}
		for {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			n, readErr := resp.Body.Read(buf)
			if n > 0 {
				if int64(n) > asset.Size-received {
					return problem("size")
				}
				wrote, writeErr := dst.Write(buf[:n])
				received += int64(wrote)
				if writeErr != nil || wrote != n {
					return problem("storage")
				}
				hash.Write(buf[:n])
				report()
			}
			if readErr != nil {
				// A proxy can close a chunked response without a final chunk.
				// Accept the final bytes only with the exact signed-off length
				// and both previously checked SHA-256 values.
				if ctx.Err() != nil {
					return ctx.Err()
				}
				if received == asset.Size {
					break
				}
				return requestFailure(ctx, readErr, received, asset.Size)
			}
			if n == 0 {
				return problem("network")
			}
		}
		if "sha256:"+hex.EncodeToString(hash.Sum(nil)) != asset.Digest {
			return problem("integrity")
		}
		return nil
	}
	for attempt := 0; ; attempt++ {
		err := next()
		if !retryDownload(ctx, err, attempt) {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			return err
		}
	}
}
