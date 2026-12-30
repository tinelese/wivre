package biz

import (
	"bytes"
	"encoding/json"

	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

// A single response often contains hundreds of small JSON deltas with the
// same event name. Keep one encoded event header and a request-local arena.
// Neither user content nor scratch storage is pooled across requests.
type wivreEventBatch struct {
	name    string
	header  []byte
	scratch bytes.Buffer
	arena   []byte
}

func (b *wivreEventBatch) marshal(chunk *httpclient.StreamEvent, count int) (objects.JSONRawMessage, error) {
	data := chunk.Data
	// Keep the ordinary serializer for binary summaries, IDs, nil data and
	// payloads needing encoding/json's HTML or Unicode separator escaping.
	if count < 4 || chunk.LastEventID != "" || data == nil || len(data) > 64<<10 ||
		isBinaryStreamChunk(chunk) || bytes.IndexByte(data, '<') >= 0 || bytes.IndexByte(data, '>') >= 0 ||
		bytes.IndexByte(data, '&') >= 0 || bytes.IndexByte(data, 0xe2) >= 0 {
		return marshalStreamEventForStorage(chunk)
	}
	if b.header == nil || b.name != chunk.Type {
		name, err := json.Marshal(chunk.Type)
		if err != nil {
			return nil, err
		}
		b.name = chunk.Type
		b.header = append(b.header[:0], `{"event":`...)
		b.header = append(b.header, name...)
		b.header = append(b.header, `,"data":`...)
	}
	b.scratch.Reset()
	// Validate and compact each event independently. One malformed delta
	// cannot consume its neighbour or leave a partial record in the arena.
	if err := json.Compact(&b.scratch, data); err != nil {
		return nil, err
	}
	// Completed event slices retain their backing arrays. Start a fresh page
	// instead of growing and copying the entire prefix of a long stream.
	needed := len(b.header) + b.scratch.Len() + 1
	if cap(b.arena)-len(b.arena) < needed {
		b.arena = make([]byte, 0, max(needed, min(count, 256)*128))
	}
	start := len(b.arena)
	b.arena = append(b.arena, b.header...)
	b.arena = append(b.arena, b.scratch.Bytes()...)
	b.arena = append(b.arena, '}')
	end := len(b.arena)
	return b.arena[start:end:end], nil
}
