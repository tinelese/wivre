package biz

import (
	"bytes"
	"fmt"
	"testing"

	entsql "entgo.io/ent/dialect/sql"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/objects"
)

func TestWivreBodyOwnerIsExclusive(t *testing.T) {
	for _, copies := range []int{1, 4} {
		t.Run(fmt.Sprint(copies), func(t *testing.T) {
			db, ctx, project := newChunkTestClient(t)
			content := bytes.Repeat(chunkTestBody(), copies)
			owner := saveChunkTestRequest(t, db, ctx, project, content)
			read := func(request, execution int) ([]byte, error) {
				return LoadChunkedRequestBody(ctx, db, project, request, execution, owner.RequestBody)
			}
			original, err := read(owner.ID, 0)
			require.NoError(t, err)
			require.Equal(t, content, original)

			// Simulate a malformed imported row, even when every block
			// checksum and the overall manifest still match.
			sqlite := db.Driver().(*entsql.Driver).DB()
			_, err = sqlite.ExecContext(ctx, "UPDATE request_body_chunk_refs SET execution_id = 101 WHERE request_id = ?", owner.ID)
			require.NoError(t, err)
			got, err := read(owner.ID, 0)
			require.ErrorContains(t, err, "corrupt")
			require.Nil(t, got)
			got, err = read(0, 101)
			require.ErrorContains(t, err, "corrupt")
			require.Nil(t, got)
		})
	}
}

func TestWivreInlineOwnersWithoutStorageConfig(t *testing.T) {
	// No storage lookup is required for rows written with no storage ID.
	service := &RequestService{}
	input := objects.JSONRawMessage(`{"input":"retained"}`)
	reply := objects.JSONRawMessage(`{"output":"done"}`)
	chunks := []objects.JSONRawMessage{objects.JSONRawMessage(`{"type":"response.completed"}`)}
	parent := &ent.Request{Status: request.StatusCompleted, Stream: true, RequestBody: input, ResponseBody: reply, ResponseChunks: chunks}
	child := &ent.RequestExecution{Status: requestexecution.StatusCompleted, Stream: true, RequestBody: input, ResponseBody: reply, ResponseChunks: chunks}
	ctx := t.Context()
	body, err := service.LoadRequestBody(ctx, parent)
	require.NoError(t, err)
	require.Equal(t, input, body)
	body, err = service.LoadRequestExecutionRequestBody(ctx, child)
	require.NoError(t, err)
	require.Equal(t, input, body)
	body, err = service.LoadResponseBody(ctx, parent)
	require.NoError(t, err)
	require.Equal(t, reply, body)
	body, err = service.LoadRequestExecutionResponseBody(ctx, child)
	require.NoError(t, err)
	require.Equal(t, reply, body)
	events, err := service.LoadResponseChunks(ctx, parent)
	require.NoError(t, err)
	require.Equal(t, chunks, events)
	events, err = service.LoadRequestExecutionResponseChunks(ctx, child)
	require.NoError(t, err)
	require.Equal(t, chunks, events)
}
