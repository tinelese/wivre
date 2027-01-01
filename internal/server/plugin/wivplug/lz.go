package wivplug

import (
	"encoding/binary"
	"errors"
)

// The v1 byte stream has two instructions. A low tag copies tag+1 literals.
// A high tag copies (tag&127)+4 bytes from a big-endian uint16 distance back,
// including overlaps. A file starts with an empty history. The file record
// gives both lengths, so there is no end marker or implicit padding.
const (
	minMatch = 4
	maxMatch = 127 + minMatch
	window   = 1<<16 - 1
)

// compress uses one candidate per hash slot. The table and the maximum match
// length bound the search cost even for highly repetitive or colliding inputs.
// Only instruction starts and individual literal positions enter the table.
func compress(src []byte, last []int32) []byte {
	if len(src) < minMatch+1 {
		return src
	}
	clear(last)
	out := make([]byte, 0, len(src))
	literals := func(b []byte) {
		for len(b) != 0 {
			n := min(len(b), 128)
			out = append(out, byte(n-1))
			out = append(out, b[:n]...)
			b = b[n:]
		}
	}
	start := 0
	for i := 0; i+minMatch <= len(src); {
		key := binary.LittleEndian.Uint32(src[i:]) * 2654435761 >> 16
		prev := int(last[key]) - 1
		last[key] = int32(i + 1)
		if prev < 0 || i-prev > window || binary.LittleEndian.Uint32(src[prev:]) != binary.LittleEndian.Uint32(src[i:]) {
			i++
			continue
		}
		n := minMatch
		for n < maxMatch && i+n < len(src) && src[prev+n] == src[i+n] {
			n++
		}
		literals(src[start:i])
		out = append(out, 0x80|byte(n-minMatch))
		out = binary.BigEndian.AppendUint16(out, uint16(i-prev))
		i += n
		start = i
	}
	literals(src[start:])
	if len(out) >= len(src) {
		return src
	}
	return out
}

var errInvalidLZ = errors.New("invalid Wivre compressed stream")

// decode validates the entire instruction stream without allocating when
// dst is nil. This lets installation check UI files it does not need to read.
func decode(src, dst []byte, size int) error {
	written := 0
	for len(src) != 0 {
		tag := src[0]
		src = src[1:]
		if tag < 128 {
			n := int(tag) + 1
			if n > len(src) || n > size-written {
				return errInvalidLZ
			}
			if dst != nil {
				copy(dst[written:], src[:n])
			}
			written += n
			src = src[n:]
			continue
		}
		n := int(tag&127) + minMatch
		if len(src) < 2 || n > size-written {
			return errInvalidLZ
		}
		distance := int(binary.BigEndian.Uint16(src))
		src = src[2:]
		if distance == 0 || distance > written {
			return errInvalidLZ
		}
		if dst != nil {
			for i := written; i < written+n; i++ {
				dst[i] = dst[i-distance]
			}
		}
		written += n
	}
	if written != size {
		return errInvalidLZ
	}
	return nil
}
