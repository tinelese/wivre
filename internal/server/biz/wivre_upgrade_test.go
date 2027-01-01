package biz

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
)

func TestBeta23DoesNotClaimUnrelatedObjects(t *testing.T) {
	for _, raw := range []string{`{"_sample_payload":"other.payload","version":1}`, `{"_sample_payload":"sample.payload","version":2}`, `{"payload":"sample.payload","version":1}`, `{"data":"sample.request_body_ref","version":1}`} {
		converted, err := convertBeta23Value([]byte(raw), false)
		require.NoError(t, err)
		require.Nil(t, converted)
	}
}

func TestWivreBeta23StorageUpgrade(t *testing.T) {
	client, ctx, project := newChunkTestClient(t)
	raw := chunkTestBody()
	blocks := legacyRequestBodyCDC(raw)
	oldManifest := []byte(fmt.Sprintf(`{"version":1,"size":%d,"chunks":%d,"sha256":"%s"}`,
		len(raw), len(blocks), requestBodyHash(raw)))
	row := saveChunkPlan(t, client, ctx, project, &ChunkedRequestBody{Manifest: oldManifest, chunks: blocks})
	reply := append([]byte(`{"answer":"`), bytes.Repeat([]byte("A"), 120000)...)
	reply = append(reply, '"', '}')
	oldReply := []byte(fmt.Sprintf(`{"_v1_payload":"v1.payload","version":1,"codec":"zstd","raw_bytes":%d,"sha256":"%s","data":"%s"}`,
		len(reply), requestBodyHash(reply), base64.RawStdEncoding.EncodeToString(wivreEncoder().EncodeAll(reply, nil))))
	before := client.Request.UpdateOneID(row.ID).SetResponseBody(oldReply).SaveX(ctx)
	execution := client.RequestExecution.Create().SetProjectID(project).SetRequestID(row.ID).
		SetStatus(requestexecution.StatusCompleted).SetModelID("upgrade").
		SetRequestBody(oldReply).SetResponseBody(oldReply).SaveX(ctx)
	n := client.RequestBodyChunk.Query().CountX(ctx)
	_, err := LoadChunkedRequestBody(ctx, client, project, row.ID, 0, oldManifest)
	require.Error(t, err)
	for range 2 {
		require.NoError(t, UpgradeBeta23Storage(ctx, client))
		after := client.Request.GetX(ctx, row.ID)
		require.Equal(t, before.UpdatedAt, after.UpdatedAt)
		require.Equal(t, request.StatusProcessing, after.Status)
		require.Equal(t, n, client.RequestBodyChunk.Query().CountX(ctx))
		data, err := LoadChunkedRequestBody(ctx, client, project, row.ID, 0, after.RequestBody)
		require.NoError(t, err)
		require.Equal(t, raw, []byte(data))
		require.True(t, HasResponseFrame(after.ResponseBody))
		recovered, err := DecodeDatabaseResponse(after.ResponseBody, after.ResponseFrame)
		require.NoError(t, err)
		require.Equal(t, reply, []byte(recovered))
		saved := client.RequestExecution.GetX(ctx, execution.ID)
		require.True(t, HasResponseFrame(saved.ResponseBody))
		require.True(t, isCompressedStoredPayload(saved.RequestBody))
		recovered, err = DecodeDatabaseResponse(saved.ResponseBody, saved.ResponseFrame)
		require.NoError(t, err)
		require.Equal(t, reply, []byte(recovered))
	}
}

func TestWivreBeta23PageIsAtomicOnCorruption(t *testing.T) {
	client, ctx, project := newChunkTestClient(t)
	manifest := []byte(fmt.Sprintf(`{"version":1,"size":65536,"chunks":1,"sha256":"%s"}`, requestBodyHash([]byte("x"))))
	first := client.Request.Create().SetProjectID(project).SetStatus(request.StatusCompleted).
		SetModelID("one").SetRequestBody(manifest).SetRequestBodyChunked(true).SaveX(ctx)
	client.Request.Create().SetProjectID(project).SetStatus(request.StatusCompleted).
		SetModelID("two").SetRequestBody([]byte(`{"version":1,"size":1}`)).SetRequestBodyChunked(true).SaveX(ctx)
	require.Error(t, UpgradeBeta23Storage(ctx, client))
	unchanged := client.Request.GetX(ctx, first.ID)
	require.JSONEq(t, string(manifest), string(unchanged.RequestBody))
}

func TestWivreMarkerShapedRequest(t *testing.T) {
	for _, raw := range []string{`{"_wivre":"p2","text":"literal"}`, `{"_wivre":"r2","version":2}`} {
		stored := compressStoredPayloadForDatabase(t.Context(), []byte(raw))
		require.True(t, json.Valid(stored))
		decoded, err := DecodeStoredPayload(stored)
		require.NoError(t, err)
		require.Equal(t, raw, string(decoded))
	}
}
