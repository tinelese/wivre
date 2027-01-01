package main

import (
	"bytes"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"path/filepath"

	"github.com/tinelese/wivre/internal/pkg/xfile"
	"github.com/tinelese/wivre/internal/server/plugin/wivplug"
)

// createPassphrase also applies a protected owner-only ACL on Windows.
// Neither the random bytes nor their printable form go to the terminal.
func createPassphrase(path string) error {
	raw := make([]byte, 32)
	defer clear(raw)
	if _, err := rand.Read(raw); err != nil {
		return err
	}
	line := make([]byte, base64.RawURLEncoding.EncodedLen(len(raw))+1)
	defer clear(line)
	base64.RawURLEncoding.Encode(line, raw)
	line[len(line)-1] = '\n'
	return xfile.WritePrivate(path, line)
}

func withPassphrase(data []byte, path string, transform func([]byte, []byte) ([]byte, error)) ([]byte, error) {
	raw, err := xfile.ReadPrivate(path, 4096+2)
	if err != nil {
		return nil, fmt.Errorf("read owner-only passphrase file: %w", err)
	}
	defer clear(raw)
	// Accept a single text-file line ending. Other whitespace is significant.
	passphrase := bytes.TrimSuffix(raw, []byte("\n"))
	if len(passphrase) < len(raw) {
		passphrase = bytes.TrimSuffix(passphrase, []byte("\r"))
	}
	return transform(data, passphrase)
}

func transfer(command, input, output, passphraseFile string) error {
	if filepath.Ext(output) != wivplug.Extension {
		return errors.New("expected a .wivplug output path")
	}
	data, err := readPackage(input)
	if err != nil {
		return err
	}
	defer clear(data)
	transform := wivplug.Seal
	if command == "unseal" {
		transform = wivplug.Unseal
	}
	result, err := withPassphrase(data, passphraseFile, transform)
	if err != nil {
		return err
	}
	defer clear(result)
	if err := xfile.WritePrivate(output, result); err != nil {
		return err
	}
	fmt.Printf("%x  %s\n", sha256.Sum256(result), output)
	return nil
}
