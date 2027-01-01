package orchestrator

import (
	"crypto/cipher"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"strings"
)

// Stored native sources contain compressed binary data. A separate versioned
// envelope avoids base64-encoding the plaintext before encrypting it. Client
// compaction references and their existing text envelope are unchanged.
const nativeRecordSuffix = "-native-source-v1."
const nativeCompactionBinaryPrefix = "wivre" + nativeRecordSuffix

func nativeCompactionBinaryAAD(aad []byte) []byte {
	return binaryRecordAAD(aad, nativeCompactionBinaryPrefix)
}

func binaryRecordAAD(aad []byte, prefix string) []byte {
	bound := make([]byte, 0, len(aad)+len(prefix))
	bound = append(bound, aad...)
	return append(bound, prefix...)
}

func sealNativeCompactionSource(aead cipher.AEAD, aad, compressed []byte) (string, error) {
	if aead == nil || len(aad) == 0 || len(compressed) == 0 || len(compressed) > nativeCompactionMaxCheckpointBytes {
		return "", errors.New("invalid native compaction source encryption input")
	}
	nonce := make([]byte, aead.NonceSize())
	if _, err := rand.Read(nonce); err != nil {
		return "", err
	}
	sealed := aead.Seal(nonce, nonce, compressed, nativeCompactionBinaryAAD(aad))
	return nativeCompactionBinaryPrefix + base64.RawURLEncoding.EncodeToString(sealed), nil
}

func openNativeCompactionSource(aead cipher.AEAD, aad []byte, sealed string) ([]byte, error) {
	var scratch nativeSourceBuffer
	return scratch.open(aead, aad, sealed)
}

// One local reader owns this storage. Compressed bytes returned by open
// expire on the next call, including after a failed read. The decompressor
// must write into an independent destination. Never share between owners.
type nativeSourceBuffer struct{ payload []byte }

func (b *nativeSourceBuffer) open(aead cipher.AEAD, aad []byte, sealed string) ([]byte, error) {
	if !strings.HasPrefix(sealed, nativeCompactionBinaryPrefix) {
		// Existing databases retain the original text envelope and inner
		// base64. Read it without rewriting or dropping retained history.
		text, err := openCompactionText(aead, aad, sealed, nativeCompactionMaxSealedTextBytes())
		if err != nil {
			return nil, err
		}
		return base64.RawStdEncoding.DecodeString(text)
	}
	return b.openBinary(aead, aad, sealed, nativeCompactionBinaryPrefix)
}

func (b *nativeSourceBuffer) openBinary(aead cipher.AEAD, aad []byte, sealed, prefix string) ([]byte, error) {
	encoded, ok := strings.CutPrefix(sealed, prefix)
	if !ok || aead == nil || len(aad) == 0 || prefix == "" {
		return nil, invalidLocalCompactionReference()
	}
	limit := nativeCompactionMaxCheckpointBytes + aead.NonceSize() + aead.Overhead()
	if len(encoded) > base64.RawURLEncoding.EncodedLen(limit) {
		return nil, invalidLocalCompactionReference()
	}
	payload, err := base64.RawURLEncoding.AppendDecode(b.payload[:0], []byte(encoded))
	b.payload = payload
	if err != nil || len(payload) <= aead.NonceSize()+aead.Overhead() {
		return nil, invalidLocalCompactionReference()
	}
	nonce, ciphertext := payload[:aead.NonceSize()], payload[aead.NonceSize():]
	// AEAD.Open permits exact overlap with the ciphertext, excluding
	// the nonce and associated data. Never expose output on failure.
	compressed, err := aead.Open(ciphertext[:0], nonce, ciphertext, binaryRecordAAD(aad, prefix))
	if err != nil || len(compressed) == 0 || len(compressed) > nativeCompactionMaxCheckpointBytes {
		return nil, invalidLocalCompactionReference()
	}
	return compressed[:len(compressed):len(compressed)], nil
}
