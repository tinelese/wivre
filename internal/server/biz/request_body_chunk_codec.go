// 职责: 按内容选择原文、二进制媒体和 Zstd 存储格式并无损还原请求正文分块。
// 关联文件:
//   internal/server/biz/request_body_chunks.go
//   internal/ent/schema/request_body_chunk.go
// 注意事项: encoding 由数据库字段决定，不从数据头推断。解码窗口和输出不得超过分块大小上限。

package biz

import (
	"encoding/base64"
	"fmt"
	"runtime"
	"sync"

	"github.com/klauspost/compress/zstd"

	"github.com/tinelese/wivre/internal/pkg/xerrors"
)

const (
	requestBodyChunkEncodingRaw  int16 = 0
	requestBodyChunkEncodingZstd int16 = 1
	requestBodyChunkEncodingMedia int16 = 2
)

// Bound the retained workspaces independently of the number of requests.
const requestBodyChunkCodecMaxConcurrency = 4

var requestBodyChunkEncoderFast = sync.OnceValue(func() *zstd.Encoder {
	return xerrors.NoErr2(zstd.NewWriter(nil,
		zstd.WithEncoderLevel(zstd.EncoderLevelFromZstd(1)),
		// High-entropy Base64 often has no matches but uses only 64 symbols.
		zstd.WithAllLitEntropyCompression(true),
		zstd.WithEncoderConcurrency(min(runtime.GOMAXPROCS(0), requestBodyChunkCodecMaxConcurrency)),
		zstd.WithWindowSize(requestBodyChunkMax),
		zstd.WithSingleSegment(true),
		zstd.WithEncoderCRC(true),
		zstd.WithLowerEncoderMem(true),
	))
})

var requestBodyChunkEncoderDense = sync.OnceValue(func() *zstd.Encoder {
	return xerrors.NoErr2(zstd.NewWriter(nil,
		zstd.WithEncoderLevel(zstd.EncoderLevelFromZstd(3)),
		zstd.WithAllLitEntropyCompression(true),
		zstd.WithEncoderConcurrency(min(runtime.GOMAXPROCS(0), requestBodyChunkCodecMaxConcurrency)),
		zstd.WithWindowSize(requestBodyChunkMax),
		zstd.WithSingleSegment(true),
		zstd.WithEncoderCRC(true),
		zstd.WithLowerEncoderMem(true),
	))
})

var requestBodyChunkDecoder = sync.OnceValue(func() *zstd.Decoder {
	return xerrors.NoErr2(zstd.NewReader(nil,
		zstd.WithDecoderConcurrency(min(runtime.GOMAXPROCS(0), requestBodyChunkCodecMaxConcurrency)),
		zstd.WithDecoderLowmem(true),
		zstd.WithDecoderMaxWindow(requestBodyChunkMax),
		zstd.WithDecoderMaxMemory(requestBodyChunkMax),
		zstd.WithDecodeAllCapLimit(true),
	))
})

// Embedded base64 media is often already compressed. Store complete groups
// of four characters as three bytes, preserving partial words, quotes, padding
// and JSON wrapper bytes verbatim. Only try this on high-entropy samples.
func packMedia(raw []byte) []byte {
	if len(raw) < 1024 {
		return nil
	}
	var seen [256]bool
	count := 0
	for _, c := range raw[len(raw)/2-128 : len(raw)/2+128] {
		if !base64Symbol(c) {
			return nil
		}
		if !seen[c] {
			seen[c] = true
			count++
		}
	}
	if count < 56 {
		return nil
	}
	start, end := 0, len(raw)
	for i := range 252 {
		if !base64Symbol(raw[i]) {
			start = i + 1
		}
		if !base64Symbol(raw[len(raw)-1-i]) {
			end = len(raw) - 1 - i
		}
	}
	end -= (end - start) % 4
	if end-start < len(raw)*3/4 {
		return nil
	}
	packed := make([]byte, 2, 2+len(raw)-(end-start)/4)
	packed[0], packed[1] = byte(start), byte(len(raw)-end)
	packed = append(packed, raw[:start]...)
	data, err := base64.RawStdEncoding.AppendDecode(packed, raw[start:end])
	// The source length is divisible by four. Ignoring even one
	// newline would shorten the result, forcing the lossless fallback.
	if err != nil || len(data)-len(packed) != (end-start)/4*3 {
		return nil
	}
	return append(data, raw[end:]...)
}

func base64Symbol(c byte) bool {
	return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' || c == '+' || c == '/'
}

func unpackMedia(data []byte) ([]byte, error) {
	if len(data) < 5 {
		return nil, fmt.Errorf("short Wivre media block")
	}
	start, end := 2+int(data[0]), len(data)-int(data[1])
	size := len(data) - 2 + (end-start)/3
	if start >= end || (end-start)%3 != 0 || size > requestBodyChunkMax || size < 1024 {
		return nil, fmt.Errorf("invalid Wivre media bounds")
	}
	raw := make([]byte, 0, size)
	raw = append(raw, data[2:start]...)
	raw = base64.RawStdEncoding.AppendEncode(raw, data[start:end])
	return append(raw, data[end:]...), nil
}

// encodeRequestBodyChunk receives a chunk already bounded by the CDC splitter.
func encodeRequestBodyChunk(raw []byte, level int) (data []byte, encoding int16) {
	// A nonempty checksummed frame needs at least 6 header, 4 block, and 4 checksum bytes.
	if len(raw) <= 14 {
		return raw, requestBodyChunkEncodingRaw
	}
	if packed := packMedia(raw); packed != nil {
		return packed, requestBodyChunkEncodingMedia
	}
	data = requestBodyChunkEncoderFast().EncodeAll(raw, make([]byte, 0, min(len(raw), 16384)))
	// Dense frames can be larger on structured records. Limit the second
	// pass to nontrivial compressible chunks and keep it only on a real win.
	// Very small results offer little absolute gain. Near-random strings
	// (including base64 media) have already benefited from entropy coding.
	if level >= 3 && len(raw) >= 2*requestBodyChunkMin && len(data) >= 1024 && len(data)*3 <= len(raw)*2 {
		if candidate := requestBodyChunkEncoderDense().EncodeAll(raw, nil); len(candidate)*100 <= len(data)*97 {
			data = candidate
		}
	}
	if len(data) >= len(raw) {
		return raw, requestBodyChunkEncodingRaw
	}
	return data, requestBodyChunkEncodingZstd
}

func decodeRequestBodyChunk(data []byte, encoding int16) ([]byte, error) {
	if len(data) == 0 || len(data) > requestBodyChunkMax {
		return nil, fmt.Errorf("invalid stored request body chunk size %d", len(data))
	}

	switch encoding {
	case requestBodyChunkEncodingRaw:
		return data, nil
	case requestBodyChunkEncodingMedia:
		return unpackMedia(data)
	case requestBodyChunkEncodingZstd:
		var header zstd.Header
		if err := header.Decode(data); err != nil {
			return nil, fmt.Errorf("read request body chunk zstd header: %w", err)
		}
		capacity := requestBodyChunkMax
		if header.HasFCS {
			if header.FrameContentSize == 0 || header.FrameContentSize > requestBodyChunkMax {
				return nil, fmt.Errorf("invalid decoded request body chunk size %d", header.FrameContentSize)
			}
			capacity = int(header.FrameContentSize)
		}
		raw, err := requestBodyChunkDecoder().DecodeAll(data, make([]byte, 0, capacity))
		if err != nil {
			return nil, fmt.Errorf("decode request body chunk zstd frame: %w", err)
		}
		if len(raw) == 0 {
			return nil, fmt.Errorf("empty decoded request body chunk")
		}
		return raw, nil
	default:
		return nil, fmt.Errorf("unknown request body chunk encoding %d", encoding)
	}
}
