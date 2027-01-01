package wivplug

import (
	"bytes"
	"crypto/aes"
	"crypto/cipher"
	"crypto/pbkdf2"
	"crypto/rand"
	"crypto/sha256"
	"errors"
)

const (
	saltBytes = 16
	// These parameters belong to v1. An input file cannot choose KDF work.
	iterations = 600_000
	// A private transfer contains a complete, byte-identical plain package.
	// Only the offline CLI accepts the extra header, salt, nonce and tag.
	MaxSealedBytes = MaxPackageBytes + len(sealedHeader) + saltBytes + 12 + 16
)

// Seal wraps a validated v1 container without inspecting or executing plugin
// code. The fixed header and random salt are authenticated as associated data.
func Seal(plain, passphrase []byte) ([]byte, error) {
	if _, err := Open(plain); err != nil {
		return nil, err
	}
	header := make([]byte, len(sealedHeader)+saltBytes)
	copy(header, sealedHeader)
	salt := header[len(sealedHeader):]
	if _, err := rand.Read(salt); err != nil {
		return nil, err
	}
	aead, err := packageCipher(passphrase, salt)
	if err != nil {
		return nil, err
	}
	// AEAD requires non-overlapping destination and associated data.
	out := make([]byte, len(header), len(header)+len(plain)+aead.Overhead())
	copy(out, header)
	return aead.Seal(out, nil, plain, header), nil
}

// Unseal authenticates the complete envelope before parsing any inner bytes.
// Nested envelopes and legacy ZIP payloads are rejected.
func Unseal(data, passphrase []byte) ([]byte, error) {
	const offset = len(sealedHeader) + saltBytes
	if !bytes.HasPrefix(data, []byte(sealedHeader)) || len(data) < offset+12+16 || len(data) > MaxSealedBytes {
		return nil, errors.New("invalid private Wivre package")
	}
	aead, err := packageCipher(passphrase, data[len(sealedHeader):offset])
	if err != nil {
		return nil, err
	}
	plain, err := aead.Open(nil, nil, data[offset:], data[:offset])
	if err != nil {
		return nil, errors.New("private Wivre package authentication failed")
	}
	if _, err := Open(plain); err != nil {
		clear(plain)
		return nil, err
	}
	return plain, nil
}

func packageCipher(passphrase, salt []byte) (cipher.AEAD, error) {
	if len(passphrase) < 12 || len(passphrase) > 4096 || len(bytes.TrimSpace(passphrase)) == 0 || bytes.ContainsAny(passphrase, "\r\n\x00") {
		return nil, errors.New("expected a nonblank single-line passphrase of 12 to 4096 bytes")
	}
	key, err := pbkdf2.Key(sha256.New, string(passphrase), salt, iterations, 32)
	if err != nil {
		return nil, err
	}
	defer clear(key)
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	return cipher.NewGCMWithRandomNonce(block)
}
