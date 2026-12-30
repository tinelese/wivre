// Wivre stores large replies and event histories as independent binary frames.
// The JSON columns only identify which frame to read. No binary column is exposed
// through Ent JSON serialization, GraphQL selections or portable archives.
package biz

import (
	"bytes"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"fmt"
	"runtime"
	"sync"

	"github.com/klauspost/compress/zstd"
	"github.com/tidwall/gjson"

	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
)

const (
	responseFrameMagic = "WVB2"
	streamFrameMagic   = "WVS2"
	frameHeaderSize    = 8 + sha256.Size
	frameLimit         = 256 << 20
	bodyMarker         = `{"_wivre":"b2"}`
	streamMarker       = `{"_wivre":"s2"}`
)

var wivreEncoder = sync.OnceValue(func() *zstd.Encoder {
	return xerrors.NoErr2(zstd.NewWriter(nil, zstd.WithEncoderLevel(zstd.SpeedFastest),
		zstd.WithWindowSize(1<<20), zstd.WithEncoderCRC(true),
		zstd.WithEncoderConcurrency(min(runtime.GOMAXPROCS(0), 4))))
})

var wivreDecoder = sync.OnceValue(func() *zstd.Decoder {
	return xerrors.NoErr2(zstd.NewReader(nil, zstd.WithDecoderLowmem(true),
		zstd.WithDecoderConcurrency(min(runtime.GOMAXPROCS(0), 4)),
		zstd.WithDecoderMaxWindow(8<<20), zstd.WithDecoderMaxMemory(frameLimit),
		zstd.WithDecodeAllCapLimit(true)))
})

// The decoder has both an absolute limit and a per-frame limit. Reject claims
// inconsistent with the Zstd header before reserving the advertised space.
func decodeWivreData(data []byte, size int) ([]byte, error) {
	if size < 1 || size > frameLimit || len(data) == 0 || len(data) > frameLimit+1<<20 {
		return nil, errors.New("invalid Wivre payload size")
	}
	var header zstd.Header
	if err := header.Decode(data); err != nil {
		return nil, fmt.Errorf("decode Wivre frame header: %w", err)
	}
	if header.Skippable || header.HasFCS && header.FrameContentSize != uint64(size) {
		return nil, errors.New("inconsistent Wivre frame length")
	}
	raw, err := wivreDecoder().DecodeAll(data, make([]byte, 0, size))
	if err != nil {
		return nil, fmt.Errorf("decode Wivre frame: %w", err)
	}
	if len(raw) != size {
		return nil, errors.New("Wivre payload length mismatch")
	}
	return raw, nil
}

func encodeFrame(magic string, raw []byte, required bool) []byte {
	frame := wivreEncoder().EncodeAll(raw, make([]byte, frameHeaderSize, min(32<<10, len(raw)/3+frameHeaderSize)))
	if !required && len(frame)+len(bodyMarker) > len(raw)-len(raw)/32 {
		return nil
	}
	copy(frame, magic)
	binary.LittleEndian.PutUint32(frame[4:], uint32(len(raw)))
	digest := sha256.Sum256(raw)
	copy(frame[8:], digest[:])
	return frame
}

func decodeFrame(magic string, frame []byte) ([]byte, error) {
	if len(frame) <= frameHeaderSize || string(frame[:4]) != magic {
		return nil, errors.New("missing or invalid Wivre frame")
	}
	raw, err := decodeWivreData(frame[frameHeaderSize:], int(binary.LittleEndian.Uint32(frame[4:])))
	if err != nil {
		return nil, err
	}
	digest := sha256.Sum256(raw)
	if !bytes.Equal(frame[8:frameHeaderSize], digest[:]) {
		return nil, errors.New("Wivre frame checksum mismatch")
	}
	return raw, nil
}

func responseFrameThreshold(mode string) int {
	switch mode {
	case StorageOptimizationSpeed:
		return 16 << 10
	case StorageOptimizationSpace:
		return 1 << 10
	default:
		return 4 << 10
	}
}

func isFrameMarker(raw []byte, name string) bool {
	return len(raw) < 100 && bytes.Contains(raw, []byte(`"_wivre"`)) && gjson.GetBytes(raw, "_wivre").String() == name
}

// HasResponseFrame works on PostgreSQL jsonb as well as the original marker.
func HasResponseFrame(body []byte) bool {
	return isFrameMarker(body, "b2")
}

func HasStreamFrame(chunks []objects.JSONRawMessage) bool {
	return len(chunks) == 1 && isFrameMarker(chunks[0], "s2")
}

func packResponse(body objects.JSONRawMessage, mode string) (objects.JSONRawMessage, []byte) {
	if len(body) == 0 || len(body) > frameLimit {
		return body, nil
	}
	// A provider's literal marker is data. Preserve it without recursively
	// interpreting a second marker after decoding.
	required := HasResponseFrame(body) || IsExternalResponseBodyMarker(body) || isCompressedStoredPayload(body) ||
		hasJSONNulEscape(body) || containsJSONSurrogateEscape(body)
	if !required && len(body) < responseFrameThreshold(mode) {
		return body, nil
	}
	if frame := encodeFrame(responseFrameMagic, body, required); frame != nil {
		return objects.JSONRawMessage(bodyMarker), frame
	}
	return body, nil
}

// DecodeDatabaseResponse decodes only the companion frame selected by the
// persisted JSON marker, including for consumers outside RequestService.
func DecodeDatabaseResponse(body objects.JSONRawMessage, frame []byte) (objects.JSONRawMessage, error) {
	if !HasResponseFrame(body) {
		return DecodeStoredPayload(body)
	}
	return decodeFrame(responseFrameMagic, frame)
}

type responseWriter[T any] interface {
	SetResponseBody(objects.JSONRawMessage) T
	SetResponseFrame([]byte) T
}

// StoreDatabaseResponse writes both halves in the same owner statement.
func StoreDatabaseResponse[T responseWriter[T]](update T, body objects.JSONRawMessage, mode string) T {
	marker, frame := packResponse(body, mode)
	return update.SetResponseBody(marker).SetResponseFrame(frame)
}

// Keep the already-marshaled events. A length prefix costs one to four bytes,
// avoids an additional JSON pass and preserves original stream event boundaries.
func packStream(chunks []objects.JSONRawMessage, mode string) ([]objects.JSONRawMessage, []byte) {
	required := HasStreamFrame(chunks)
	size := 0
	for _, chunk := range chunks {
		if len(chunk) == 0 || len(chunk) > frameLimit-size-binary.MaxVarintLen32 {
			return chunks, nil
		}
		size += len(chunk) + binary.MaxVarintLen32
		// Short streams can also contain escapes rejected or normalized by
		// jsonb. Preserve their bytes even below the compression threshold.
		if !required && bytes.IndexByte(chunk, '\\') >= 0 &&
			(hasJSONNulEscape(chunk) || containsJSONSurrogateEscape(chunk)) {
			required = true
		}
	}
	if !required && size < responseFrameThreshold(mode) {
		return chunks, nil
	}
	data := make([]byte, 0, size)
	for _, chunk := range chunks {
		data = binary.AppendUvarint(data, uint64(len(chunk)))
		data = append(data, chunk...)
	}
	frame := encodeFrame(streamFrameMagic, data, required)
	if len(frame) == 0 {
		return chunks, nil
	}
	return []objects.JSONRawMessage{objects.JSONRawMessage(streamMarker)}, frame
}

type streamWriter[T any] interface {
	SetResponseChunks([]objects.JSONRawMessage) T
	SetResponseChunksFrame([]byte) T
}

func StoreDatabaseStream[T streamWriter[T]](update T, chunks []objects.JSONRawMessage, mode string) T {
	marker, frame := packStream(chunks, mode)
	return update.SetResponseChunks(marker).SetResponseChunksFrame(frame)
}

func DecodeDatabaseStream(chunks []objects.JSONRawMessage, frame []byte) ([]objects.JSONRawMessage, error) {
	if !HasStreamFrame(chunks) {
		return chunks, nil
	}
	raw, err := decodeFrame(streamFrameMagic, frame)
	if err != nil {
		return nil, err
	}
	var events []objects.JSONRawMessage
	for len(raw) > 0 {
		size, n := binary.Uvarint(raw)
		if n <= 0 || size == 0 || size > uint64(len(raw)-n) {
			return nil, errors.New("invalid Wivre event boundary")
		}
		end := n + int(size)
		event := raw[n:end:end]
		if !gjson.ValidBytes(event) {
			return nil, errors.New("invalid Wivre event data")
		}
		events = append(events, objects.JSONRawMessage(event))
		raw = raw[end:]
	}
	return events, nil
}
