package biz

import (
	"bytes"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestWivreBinaryFrames(t *testing.T) {
	for _, mode := range []string{StorageOptimizationSpeed, StorageOptimizationBalanced, StorageOptimizationSpace} {
		for _, size := range []int{responseFrameThreshold(mode) - 1, responseFrameThreshold(mode), 196608} {
			raw := []byte(`{"text":"` + strings.Repeat("A", size-11) + `"}`)
			require.Len(t, raw, size)
			body, frame := packResponse(raw, mode)
			require.Equal(t, size >= responseFrameThreshold(mode), HasResponseFrame(body))
			recovered, err := DecodeDatabaseResponse(body, frame)
			require.NoError(t, err)
			require.Equal(t, raw, []byte(recovered))
		}
	}
	for _, raw := range []string{bodyMarker, `{"_ext":1}`, `{"_wivre": "b2"}`, `{"tool":"\u0000"}`, `{"tool":"\ud888"}`} {
		marker, frame := packResponse([]byte(raw), StorageOptimizationSpeed)
		require.True(t, HasResponseFrame(marker))
		recovered, err := DecodeDatabaseResponse(marker, frame)
		require.NoError(t, err)
		require.Equal(t, raw, string(recovered))
	}
	frame := encodeFrame(responseFrameMagic, bytes.Repeat([]byte("Z"), 1<<16), false)
	require.NotEmpty(t, frame)
	for _, i := range []int{0, 4, 12, 45, len(frame) - 1} {
		broken := bytes.Clone(frame)
		broken[i] ^= 1
		decoded, err := decodeFrame(responseFrameMagic, broken)
		require.Error(t, err)
		require.Nil(t, decoded)
	}
	binary.LittleEndian.PutUint32(frame[4:], frameLimit+1)
	_, err := decodeFrame(responseFrameMagic, frame)
	require.Error(t, err)
}

func TestWivreEventBoundaries(t *testing.T) {
	events := []objects.JSONRawMessage{objects.JSONRawMessage(streamMarker)}
	for range 128 {
		events = append(events, objects.JSONRawMessage(`{"data":{"text":"你好，Wivre!","index":91},"event":"message.delta"}`))
	}
	marker, frame := packStream(events, StorageOptimizationBalanced)
	require.True(t, HasStreamFrame(marker))
	require.Less(t, len(frame), 512)
	actual, err := DecodeDatabaseStream(marker, frame)
	require.NoError(t, err)
	require.Equal(t, events, actual)
	_, err = DecodeDatabaseResponse(objects.JSONRawMessage(bodyMarker), frame)
	require.Error(t, err)
	_, err = DecodeDatabaseStream(marker, encodeFrame(streamFrameMagic, []byte{200, 3, 5}, true))
	require.Error(t, err)
	_, err = DecodeDatabaseStream(marker, encodeFrame(streamFrameMagic, []byte{1, '{'}, true))
	require.Error(t, err)
	client, ctx, projectID := newChunkTestClient(t)
	row := saveChunkTestRequest(t, client, ctx, projectID, chunkTestBody())
	writer := client.Request.Update().Where(request.IDEQ(row.ID))
	body := objects.JSONRawMessage(`{"text":"` + strings.Repeat("Wivre", 1500) + `"}`)
	StoreDatabaseResponse(writer, body, StorageOptimizationBalanced)
	StoreDatabaseStream(writer, events, StorageOptimizationBalanced)
	require.NoError(t, writer.Exec(ctx))
	row = client.Request.GetX(ctx, row.ID)
	require.True(t, HasStreamFrame(row.ResponseChunks))
	require.True(t, HasResponseFrame(row.ResponseBody))
	decoded, err := DecodeDatabaseResponse(row.ResponseBody, row.ResponseFrame)
	require.NoError(t, err)
	require.Equal(t, body, decoded)
	actual, err = DecodeDatabaseStream(row.ResponseChunks, row.ResponseChunksFrame)
	require.NoError(t, err)
	require.Equal(t, events, actual)
	encoded, err := json.Marshal(row)
	require.NoError(t, err)
	require.NotContains(t, string(encoded), "response_frame")
	require.NotContains(t, string(encoded), "response_chunks_frame")
	writer = client.Request.Update().Where(request.IDEQ(row.ID))
	StoreDatabaseResponse(writer, objects.JSONRawMessage("{}"), StorageOptimizationBalanced)
	require.NoError(t, writer.Exec(ctx))
	row = client.Request.GetX(ctx, row.ID)
	require.Empty(t, row.ResponseFrame)
	require.NotEmpty(t, row.ResponseChunksFrame)
}

func TestWivreMessageBoundaries(t *testing.T) {
	client, ctx, projectID := newChunkTestClient(t)
	for _, key := range []string{"messages", "contents", "input", `\u0069nput`} {
		seed := `{"` + key + `":[{"role":"system","content":"` + strings.Repeat(`[\"test\"]`, 4720) + `"}`
		first := PrepareChunkedRequestBody([]byte(seed + `]}`))
		require.True(t, first.inlineFirst && first.inlineLast)
		require.Len(t, first.blocks(), 1)
		raw := []byte(seed + `,{"role":"user","content":"第二句话"}]}`)
		next := PrepareChunkedRequestBody(raw)
		require.Equal(t, first.blocks()[0], next.blocks()[0])
		row := saveChunkPlan(t, client, ctx, projectID, next)
		body, err := LoadChunkedRequestBody(ctx, client, projectID, row.ID, 0, row.RequestBody)
		require.NoError(t, err)
		require.Equal(t, raw, []byte(body))
	}
}

func TestWivreMediaBoundaries(t *testing.T) {
	content := base64.StdEncoding.EncodeToString(requestBodyChunkTestNoise(19001))
	for _, s := range []string{content, `{"image":"data:image/png;base64,` + content + `"}`, content[1:len(content)-7], content[:4800] + "\n" + content[4800:]} {
		data, format := encodeRequestBodyChunk([]byte(s), 1)
		if !strings.Contains(s, "\n") {
			require.Equal(t, requestBodyChunkEncodingMedia, format)
		}
		raw, err := decodeRequestBodyChunk(data, format)
		require.NoError(t, err)
		require.Equal(t, s, string(raw))
	}
}

func TestWivreShortEventsPreserveEscapes(t *testing.T) {
	for _, mode := range []string{StorageOptimizationSpeed, StorageOptimizationBalanced, StorageOptimizationSpace} {
		for _, payload := range []string{`{"delta":"\u0000"}`, `{"delta":"\ud812"}`, `{"delta":"\uD83D\uDE00"}`} {
			events := []objects.JSONRawMessage{[]byte(`{"event":"start"}`), []byte(payload)}
			marker, frame := packStream(events, mode)
			require.True(t, HasStreamFrame(marker))
			got, err := DecodeDatabaseStream(marker, frame)
			require.NoError(t, err)
			require.Equal(t, events, got)
		}
		plain := []objects.JSONRawMessage{[]byte(`{"delta":"\\u0000"}`)}
		got, frame := packStream(plain, mode)
		require.Nil(t, frame)
		require.Equal(t, plain, got)
	}
}

func TestWivreStreamBatchMatchesIndividualEvents(t *testing.T) {
	var batch wivreEventBatch
	events := []*httpclient.StreamEvent{
		{Type: "message.delta", Data: []byte(" \n{ \"token\": 1.0000e+10, \"other\": true } \t")},
		{Type: "message.delta", Data: []byte(`{"token":"内容🚋"}`)},
		{Type: "message.delta", Data: []byte(`{"token":`)},
		{Type: "message.delta", Data: []byte(`{"token":"\u0000\ud807"}`)},
		{Type: "a<>&\"\n", Data: []byte(`["plain",1]`)},
		{Type: "", Data: []byte(`{"label":"a&b<script>"}`)},
		{Type: "message", Data: []byte("\"\u2028\u2029\"")},
		{Type: "message", Data: nil},
		{Type: "message", Data: []byte{}},
		{Type: "audio/wav", Data: []byte{12, 34}},
		{Type: "application/octet-stream", Size: 345},
		{LastEventID: `a"`, Type: "message", Data: []byte(`{"x":2}`)},
		{Type: "message", Data: []byte(`"` + strings.Repeat("w", 65540) + `"`)},
		{Type: "message", Data: []byte(`{"last":true}`)},
	}
	var actual, expected []objects.JSONRawMessage
	for i := range 1600 {
		event := events[i%len(events)]
		if i > len(events) {
			event = events[i%4]
		}
		input := bytes.Clone(event.Data)
		want, err := marshalStreamEventForStorage(event)
		got, batchErr := batch.marshal(event, len(events))
		require.Equal(t, err == nil, batchErr == nil)
		require.Equal(t, input, event.Data)
		if err == nil {
			if batch.arena != nil && i > len(events) {
				require.LessOrEqual(t, cap(batch.arena), 32<<10)
				require.Equal(t, len(got), cap(got))
			}
			actual = append(actual, got)
			expected = append(expected, want)
		}
	}
	// Check after many page changes and reuse of the scratch buffer.
	require.Equal(t, expected, actual)
}
