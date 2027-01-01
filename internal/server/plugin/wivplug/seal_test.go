package wivplug

import (
	"bytes"
	"errors"
	"testing"
)

func TestPrivateTransfer(t *testing.T) {
	passphrase := []byte("test-only private package passphrase")
	plain := checked([]byte(goldenV1))
	sealed, err := Seal(plain, passphrase)
	if err != nil {
		t.Fatal(err)
	}
	another, err := Seal(plain, passphrase)
	if err != nil {
		t.Fatal(err)
	}
	if bytes.Equal(sealed, another) || bytes.Contains(sealed, plain) ||
		len(sealed)-len(plain) != MaxSealedBytes-MaxPackageBytes {
		t.Fatal("unexpected private envelope")
	}
	if _, err := Open(sealed); !errors.Is(err, ErrSealed) {
		t.Fatalf("server accepted a private package: %v", err)
	}
	if _, err := Seal(sealed, passphrase); !errors.Is(err, ErrSealed) {
		t.Fatalf("accepted a nested envelope: %v", err)
	}
	got, err := Unseal(sealed, passphrase)
	if err != nil || !bytes.Equal(got, plain) {
		t.Fatalf("private package round trip: %v", err)
	}
	if plain, err := Unseal(sealed, []byte("test-only different passphrase")); err == nil || plain != nil {
		t.Fatal("wrong passphrase disclosed plaintext")
	}
	for _, pos := range []int{0, 7, 8, 9, 25, 37, len(sealed) - 1} {
		corrupt := bytes.Clone(sealed)
		corrupt[pos] ^= 1
		if data, err := Unseal(corrupt, passphrase); err == nil || data != nil {
			t.Fatalf("altered envelope accepted at byte %d", pos)
		}
	}
	for _, bad := range [][]byte{plain, sealed[:20], make([]byte, MaxSealedBytes+1)} {
		if _, err := Unseal(bad, passphrase); err == nil {
			t.Fatal("malformed envelope accepted")
		}
	}
}

func TestPrivateTransferInput(t *testing.T) {
	plain := checked([]byte(goldenV1))
	for _, invalid := range [][]byte{
		nil, []byte("short"), bytes.Repeat([]byte{' '}, 16), bytes.Repeat([]byte{'x'}, 4097),
		[]byte("test-only\npassphrase"), []byte("test-only\rpassphrase"), []byte("test-only\x00passphrase"),
	} {
		if _, err := Seal(plain, invalid); err == nil {
			t.Fatal("invalid passphrase accepted")
		}
	}
	plain[len(plain)-1] ^= 1
	if _, err := Seal(plain, []byte("test-only passphrase")); err == nil {
		t.Fatal("accepted corrupt input")
	}
}
