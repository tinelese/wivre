// Package wivplug implements the Wivre plugin container. It checks framing,
// paths, sizes and compression without parsing manifests or running JavaScript.
// A plain package checksum detects corruption. Publisher identity comes from
// the separately signed registry and its digest of the complete package.
package wivplug

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"maps"
	"slices"
	"strings"
)

const (
	Extension = ".wivplug"

	MaxPackageBytes      = 5 << 20
	MaxUncompressedBytes = 20 << 20
	MaxPackageFiles      = 200
	MaxPackageFileBytes  = 5 << 20
	MaxPluginJSBytes     = 1 << 20
	maxPathBytes         = 4096

	magic        = "WIVPLUG"
	plainHeader  = magic + "\x01\x00"
	sealedHeader = magic + "\x01\x01"
	recordBytes  = 2 + 2 + 1 + 4 + 4

	stored = 0
	lz     = 1
)

// ErrSealed is returned without attempting key derivation on the server.
var ErrSealed = errors.New("private Wivre package: use wivre-plugin unseal before installation or publishing")

// HasMagic recognizes the format family even if the version is unsupported.
// A recognized header must never be retried as a legacy ZIP.
func HasMagic(data []byte) bool {
	return bytes.HasPrefix(data, []byte(magic))
}

// File refers to an immutable range of the original package.
type File struct {
	Name string
	body []byte
	size int
}

// Bytes returns the read-only file content, expanding at most one file.
func (f File) Bytes() ([]byte, error) {
	if len(f.body) == f.size {
		return f.body, nil
	}
	out := make([]byte, f.size)
	if err := decode(f.body, out, f.size); err != nil {
		return nil, fmt.Errorf("file %q: %w", f.Name, err)
	}
	return out, nil
}

func (f File) Open() (io.ReadCloser, error) {
	data, err := f.Bytes()
	if err != nil {
		return nil, err
	}
	return io.NopCloser(bytes.NewReader(data)), nil
}

// v1 is big-endian. After the header and uint16 file count, each record has
// two uint16 path lengths (shared bytes with previous name, suffix), a byte
// codec, two uint32 byte counts (original, stored), the suffix and file body.
// The last 32 bytes are SHA-256 of everything before them.
func Encode(files map[string][]byte) ([]byte, error) {
	if err := checkCount(len(files)); err != nil {
		return nil, err
	}
	out := binary.BigEndian.AppendUint16([]byte(plainHeader), uint16(len(files)))
	last := make([]int32, 1<<16)
	var limits bounds
	previous := ""
	for _, name := range slices.Sorted(maps.Keys(files)) {
		raw := files[name]
		if err := limits.add(name, len(raw)); err != nil {
			return nil, err
		}
		prefix := commonPrefix(previous, name)
		suffix := name[prefix:]
		body := compress(raw, last)
		var codec byte = stored
		if len(body) < len(raw) {
			codec = lz
		}
		if len(out)+recordBytes+len(suffix)+len(body)+sha256.Size > MaxPackageBytes {
			return nil, errors.New("plugin package exceeds 5 MiB")
		}
		out = binary.BigEndian.AppendUint16(out, uint16(prefix))
		out = binary.BigEndian.AppendUint16(out, uint16(len(suffix)))
		out = append(out, codec)
		out = binary.BigEndian.AppendUint32(out, uint32(len(raw)))
		out = binary.BigEndian.AppendUint32(out, uint32(len(body)))
		out = append(out, suffix...)
		out = append(out, body...)
		previous = name
	}
	sum := sha256.Sum256(out)
	return append(out, sum[:]...), nil
}

// Open checks every record, including unreferenced UI assets. Callers must
// keep data unchanged while the returned files are in use.
func Open(data []byte) ([]File, error) {
	if bytes.HasPrefix(data, []byte(sealedHeader)) {
		return nil, ErrSealed
	}
	if len(data) > MaxPackageBytes {
		return nil, errors.New("plugin package exceeds 5 MiB")
	}
	if !bytes.HasPrefix(data, []byte(plainHeader)) {
		return nil, errors.New("invalid or unsupported Wivre plugin header")
	}
	if len(data) < len(plainHeader)+2+sha256.Size {
		return nil, errors.New("truncated Wivre plugin header")
	}
	end := len(data) - sha256.Size
	sum := sha256.Sum256(data[:end])
	if !bytes.Equal(sum[:], data[end:]) {
		return nil, errors.New("Wivre package checksum mismatch")
	}
	body := data[len(plainHeader):end]
	count := int(binary.BigEndian.Uint16(body))
	if err := checkCount(count); err != nil {
		return nil, err
	}
	body = body[2:]
	files := make([]File, 0, count)
	var limits bounds
	previous := ""
	for range count {
		if len(body) < recordBytes {
			return nil, errors.New("truncated Wivre file record")
		}
		prefix := int(binary.BigEndian.Uint16(body))
		suffix := int(binary.BigEndian.Uint16(body[2:]))
		codec := body[4]
		raw := binary.BigEndian.Uint32(body[5:])
		length := binary.BigEndian.Uint32(body[9:])
		body = body[recordBytes:]
		if prefix > len(previous) || prefix+suffix > maxPathBytes || suffix == 0 || suffix > len(body) {
			return nil, errors.New("invalid Wivre path length")
		}
		name := previous[:prefix] + string(body[:suffix])
		body = body[suffix:]
		if name <= previous || prefix != commonPrefix(previous, name) {
			return nil, errors.New("duplicate, out-of-order or noncanonical Wivre path")
		}
		// Bound uint32 sizes before converting to int on 32-bit hosts.
		if raw > MaxPackageFileBytes || length > MaxPackageFileBytes {
			return nil, fmt.Errorf("file %q exceeds 5 MiB", name)
		}
		if err := limits.add(name, int(raw)); err != nil {
			return nil, err
		}
		if int(length) > len(body) {
			return nil, errors.New("truncated Wivre file body")
		}
		payload := body[:length:length]
		body = body[length:]
		switch {
		case codec == stored && length == raw:
		case codec == lz && length < raw:
			if err := decode(payload, nil, int(raw)); err != nil {
				return nil, fmt.Errorf("file %q: %w", name, err)
			}
		default:
			return nil, fmt.Errorf("invalid Wivre encoding or length for %q", name)
		}
		files = append(files, File{Name: name, body: payload, size: int(raw)})
		previous = name
	}
	if len(body) != 0 {
		return nil, errors.New("trailing bytes in Wivre package")
	}
	return files, nil
}

func commonPrefix(a, b string) int {
	n := 0
	for n < len(a) && n < len(b) && a[n] == b[n] {
		n++
	}
	return n
}

func checkCount(n int) error {
	if n == 0 {
		return errors.New("plugin package has no files")
	}
	if n > MaxPackageFiles {
		return fmt.Errorf("plugin package exceeds %d files", MaxPackageFiles)
	}
	return nil
}

type bounds struct {
	seen  map[string]bool
	total int
}

func (b *bounds) add(name string, size int) error {
	if len(name) > maxPathBytes || name == "." || !fs.ValidPath(name) || strings.ContainsAny(name, "\\:\x00") {
		return fmt.Errorf("file path %q is not allowed", name)
	}
	if b.seen == nil {
		b.seen = make(map[string]bool)
	}
	// Parents sort before children. No record may also act as a directory.
	for i, r := range name {
		if r == '/' && b.seen[name[:i]] {
			return fmt.Errorf("file path %q conflicts with a parent file", name)
		}
	}
	b.seen[name] = true
	if size > MaxPackageFileBytes {
		return fmt.Errorf("file %q exceeds 5 MiB", name)
	}
	if name == "plugin.js" && size > MaxPluginJSBytes {
		return errors.New("plugin.js exceeds 1 MiB")
	}
	if size > MaxUncompressedBytes-b.total {
		return errors.New("plugin package uncompressed size exceeds 20 MiB")
	}
	b.total += size
	return nil
}
