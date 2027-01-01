package wivplug

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math/rand/v2"
	"strings"
	"testing"
)

func checked(data []byte) []byte {
	digest := sha256.Sum256(data)
	return append(bytes.Clone(data), digest[:]...)
}

// This byte fixture is independent of the writer. The second name shares
// "ui/" with its predecessor. The first body is one 'a' and an 8-byte copy.
const goldenV1 = "WIVPLUG\x01\x00\x00\x02" +
	"\x00\x00\x00\x04\x01\x00\x00\x00\x09\x00\x00\x00\x05ui/a\x00a\x84\x00\x01" +
	"\x00\x03\x00\x01\x00\x00\x00\x00\x02\x00\x00\x00\x02bxy"

func TestGoldenV1(t *testing.T) {
	want := checked([]byte(goldenV1))
	source := map[string][]byte{"ui/b": []byte("xy"), "ui/a": []byte("aaaaaaaaa")}
	for range 3 {
		data, err := Encode(source)
		if err != nil || !bytes.Equal(data, want) {
			t.Fatalf("unexpected v1 bytes %x, err %v", data, err)
		}
	}
	files, err := Open(want)
	if err != nil || len(files) != 2 {
		t.Fatalf("open fixture: %v", err)
	}
	for _, file := range files {
		reader, err := file.Open()
		if err != nil {
			t.Fatal(err)
		}
		raw, err := io.ReadAll(reader)
		if closeErr := reader.Close(); err != nil || closeErr != nil || !bytes.Equal(raw, source[file.Name]) {
			t.Fatalf("reading %q: %x, %v, %v", file.Name, raw, err, closeErr)
		}
	}
}

func TestLosslessFiles(t *testing.T) {
	random := rand.NewChaCha8([32]byte{})
	binaryData := make([]byte, 70000)
	_, _ = random.Read(binaryData)
	source := map[string][]byte{
		"ui/一": nil, "ui/丁": binaryData,
		"manifest.json": []byte("{}"),
		"ui/page.js":    bytes.Repeat([]byte("export const value = '重复';\n"), 8000),
	}
	data, err := Encode(source)
	if err != nil {
		t.Fatal(err)
	}
	if len(data) >= len(source["ui/page.js"]) {
		t.Fatal("repetitive script did not compress")
	}
	files, err := Open(data)
	if err != nil || len(files) != len(source) {
		t.Fatalf("open package: %v", err)
	}
	for _, file := range files {
		got, err := file.Bytes()
		want, ok := source[file.Name]
		if !ok || err != nil || !bytes.Equal(got, want) {
			t.Fatalf("file %q failed to round-trip: %v", file.Name, err)
		}
	}
}

func TestMalformedRecords(t *testing.T) {
	// Recalculate the public checksum so these exercise the actual decoder.
	for name, edit := range map[string]func([]byte){
		"version":                func(b []byte) { b[7]++ },
		"flags":                  func(b []byte) { b[8] = 4 },
		"zero files":             func(b []byte) { b[10] = 0 },
		"too many files":         func(b []byte) { b[10] = 201 },
		"missing record":         func(b []byte) { b[10] = 3 },
		"trailing record":        func(b []byte) { b[10] = 1 },
		"prefix past previous":   func(b []byte) { b[12] = 1 },
		"empty path":             func(b []byte) { b[14] = 0 },
		"oversized suffix":       func(b []byte) { b[13] = 255 },
		"unsupported codec":      func(b []byte) { b[15] = 2 },
		"raw size overflow":      func(b []byte) { b[16] = 255 },
		"stored size overflow":   func(b []byte) { b[20] = 255 },
		"wrong plain length":     func(b []byte) { b[19] = 8 },
		"truncated payload":      func(b []byte) { b[22] = 1 },
		"relative traversal":     func(b []byte) { copy(b[24:], "../a") },
		"absolute path":          func(b []byte) { b[24] = '/' },
		"invalid UTF-8":          func(b []byte) { b[27] = 255 },
		"zero copy distance":     func(b []byte) { b[32] = 0 },
		"copy before beginning":  func(b []byte) { b[32] = 2 },
		"duplicate path":         func(b []byte) { b[46] = 'a' },
		"unsorted path":          func(b []byte) { b[46] = '0' },
		"stored length mismatch": func(b []byte) { b[41] = 3 },
	} {
		t.Run(name, func(t *testing.T) {
			b := []byte(goldenV1)
			edit(b)
			if _, err := Open(checked(b)); err == nil {
				t.Fatal("invalid package accepted")
			}
		})
	}
	full := checked([]byte(goldenV1))
	for i := range full {
		if _, err := Open(full[:i]); err == nil {
			t.Fatalf("accepted truncated archive at %d", i)
		}
	}
	full[len(full)-1] ^= 1
	if _, err := Open(full); err == nil || !strings.Contains(err.Error(), "checksum") {
		t.Fatalf("altered checksum: %v", err)
	}
}

func TestInvalidPaths(t *testing.T) {
	for _, name := range []string{"", ".", "../a", "ui/..", "ui/./b", "/ui", "ui//a", "ui/", "ui/\\a", "C:/a", "ui/a:b", "ui/\x00", "ui/\xff", strings.Repeat("x", 4097)} {
		if _, err := Encode(map[string][]byte{name: nil}); err == nil {
			t.Errorf("accepted invalid path %q", name)
		}
	}
	if _, err := Encode(map[string][]byte{"ui/a": nil, "ui/a/b": nil}); err == nil {
		t.Fatal("accepted a file as a directory")
	}
}

func TestLimits(t *testing.T) {
	for name, data := range map[string][]byte{
		"plugin.js":    make([]byte, PluginJSBytesLimit+1),
		"ui/plugin.js": make([]byte, MaxPackageFileBytes+1),
	} {
		if _, err := Encode(map[string][]byte{name: data}); err == nil {
			t.Fatalf("accepted oversize file %q", name)
		}
	}
	if _, err := Open(make([]byte, MaxPackageBytes+1)); err == nil {
		t.Fatal("accepted oversized package")
	}
	files := map[string][]byte{}
	for i := range MaxPackageFiles + 1 {
		files[fmt.Sprintf("ui/%03d", i)] = nil
	}
	if _, err := Encode(files); err == nil {
		t.Fatal("accepted too many files")
	}

	part := make([]byte, MaxPackageFileBytes)
	files = map[string][]byte{"a": part, "b": part, "c": part, "d": part}
	data, err := Encode(files)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := Open(data); err != nil {
		t.Fatal(err)
	}
	files["e"] = []byte{1}
	if _, err := Encode(files); err == nil || !strings.Contains(err.Error(), "20 MiB") {
		t.Fatalf("writer total size check: %v", err)
	}
	// Append a fifth 1-byte file to a valid package at the exact limit.
	body := data[:len(data)-sha256.Size]
	binary.BigEndian.PutUint16(body[9:], 5)
	body = append(body, "\x00\x00\x00\x01\x00\x00\x00\x00\x01\x00\x00\x00\x01eX"...)
	if _, err := Open(checked(body)); err == nil || !strings.Contains(err.Error(), "20 MiB") {
		t.Fatalf("reader total size check: %v", err)
	}
}

func TestInvalidInstructions(t *testing.T) {
	for _, stream := range [][]byte{
		{}, {2, 'x'}, {0x80, 0}, {0x80, 0, 1}, {0, 'a', 0x80, 0, 0},
		{0, 'a', 0x80, 0, 2}, {0, 'a', 0xff, 0, 1}, {0, 'a', 0x80, 0, 1, 0, 'x'},
	} {
		for _, dst := range [][]byte{nil, make([]byte, 5)} {
			if err := decode(stream, dst, 5); !errors.Is(err, errInvalidLZ) {
				t.Fatalf("accepted invalid stream %x: %v", stream, err)
			}
		}
	}
}

func FuzzWivreRoundTrip(f *testing.F) {
	f.Add([]byte{})
	f.Add(bytes.Repeat([]byte("abc"), 129))
	f.Add(bytes.Repeat([]byte{0xff}, 1<<16+5))
	f.Fuzz(func(t *testing.T, raw []byte) {
		if len(raw) > PluginJSBytesLimit {
			t.Skip()
		}
		data, err := Encode(map[string][]byte{"ui/file": raw})
		if err != nil {
			t.Fatal(err)
		}
		files, err := Open(data)
		if err != nil || len(files) != 1 {
			t.Fatalf("open: %v", err)
		}
		got, err := files[0].Bytes()
		if err != nil || !bytes.Equal(got, raw) {
			t.Fatalf("round trip failed: %v", err)
		}
	})
}

func FuzzWivreBody(f *testing.F) {
	f.Add([]byte(goldenV1[len(plainHeader):]))
	f.Fuzz(func(t *testing.T, body []byte) {
		if len(body) > MaxPackageBytes {
			t.Skip()
		}
		files, err := Open(checked(append([]byte(plainHeader), body...)))
		if err != nil {
			return
		}
		for _, file := range files {
			data, err := file.Bytes()
			if err != nil || len(data) != file.size {
				t.Fatalf("validated record failed to decode: %v", err)
			}
		}
	})
}
