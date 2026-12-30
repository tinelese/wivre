// 职责: 验证分块请求正文的可移植备份、恢复与重复恢复。
// 关联文件:
//
//	internal/server/backup/backup_ops.go
//	internal/server/backup/restore.go
//	internal/server/biz/request_body_chunks.go
//
// 注意事项: 备份展开正文，不导出数据库内部清单或共享块引用。
package backup

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestbodychunk"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
)

func chunkedBackupRequest(t *testing.T) (*ent.Client, *BackupService, context.Context, *ent.Request, []byte) {
	t.Helper()
	client, service, ctx := setupBackupTest(t)
	t.Cleanup(func() { _ = client.Close() })
	project := createBackupTestProject(t, client, ctx, "Chunked Project", "backup")
	ch := createBackupTestChannel(t, client, ctx, "Chunked Channel", channel.TypeOpenai)
	user := client.User.Query().OnlyX(ctx)
	key := createBackupTestAPIKey(t, client, ctx, user, project, "chunked key", "sk-chunked-backup-test")
	body := []byte(" \n" + fmt.Sprintf(`{ "input":%q, "counter":1, "counter":9007199254740993, "unknown":"<>&\u4e00" }`, strings.Repeat("conversation history ", 6000)) + "\t\r\n")
	service.systemService = biz.NewSystemService(biz.SystemServiceParams{Ent: client, RequestBodyZstd: true})
	plan := service.systemService.PrepareChunkedRequestBody(body, service.systemService.StoragePolicyOrDefault(ctx))
	require.NotNil(t, plan)
	tx, err := client.Tx(ctx)
	require.NoError(t, err)
	defer tx.Rollback()
	req, err := tx.Client().Request.Create().SetProjectID(project.ID).SetAPIKeyID(key.ID).SetChannelID(ch.ID).
		SetModelID("gpt-4").SetRequestBody(plan.Manifest).SetRequestBodyChunked(true).SetStatus(request.StatusCompleted).Save(ctx)
	require.NoError(t, err)
	require.NoError(t, plan.Save(ctx, tx.Client(), project.ID, req.ID, 0))
	require.NoError(t, tx.Commit())
	req = client.Request.GetX(ctx, req.ID)
	_, err = client.UsageLog.Create().SetRequestID(req.ID).SetProjectID(project.ID).SetAPIKeyID(key.ID).SetChannelID(ch.ID).
		SetModelID("gpt-4").SetPromptTokens(100).SetCompletionTokens(20).SetTotalTokens(120).
		SetSource("api").SetFormat("openai/chat_completions").Save(ctx)
	require.NoError(t, err)
	return client, service, ctx, req, body
}

func TestBackupChunkedRequestBodiesRoundTrip(t *testing.T) {
	client, service, ctx, req, body := chunkedBackupRequest(t)
	response := objects.JSONRawMessage(`{"text":"` + strings.Repeat("answer ", 5000) + `"}`)
	events := []objects.JSONRawMessage{objects.JSONRawMessage(`{"text":"start"}`), response}
	update := client.Request.UpdateOneID(req.ID)
	biz.StoreDatabaseResponse(update, response, biz.StorageOptimizationBalanced)
	biz.StoreDatabaseStream(update, events, biz.StorageOptimizationBalanced)
	require.NoError(t, update.Exec(ctx))
	data, err := service.Backup(ctx, BackupOptions{IncludeAPIKeys: true, IncludeRequestLogs: true, IncludeUsageStats: true})
	require.NoError(t, err)
	require.NotContains(t, string(data), "request_body_chunked")
	var backup BackupData
	require.NoError(t, json.Unmarshal(data, &backup))
	require.Equal(t, BackupVersion, backup.Version)
	require.Len(t, backup.UsageRequests, 1)
	require.Equal(t, response, backup.UsageRequests[0].ResponseBody)
	require.Equal(t, events, backup.UsageRequests[0].ResponseChunks)
	require.NotContains(t, string(data), "response_frame")
	require.NotContains(t, string(data), "response_chunks_frame")
	require.Equal(t, bytes.TrimSpace(body), []byte(backup.UsageRequests[0].RequestBody))
	chunkCount := client.RequestBodyChunk.Query().CountX(ctx)
	referenceCount := client.RequestBodyChunkRef.Query().CountX(ctx)
	require.Positive(t, chunkCount)
	require.Positive(t, referenceCount)

	options := RestoreOptions{IncludeRequestLogs: true, IncludeUsageStats: true}
	require.NoError(t, service.Restore(ctx, bytes.NewReader(data), options))
	require.Equal(t, 1, client.Request.Query().CountX(ctx))
	require.Equal(t, referenceCount, client.RequestBodyChunkRef.Query().CountX(ctx))

	_, err = client.UsageLog.Delete().Exec(ctx)
	require.NoError(t, err)
	require.NoError(t, client.Request.DeleteOneID(req.ID).Exec(ctx))
	_, err = biz.DeleteUnreferencedRequestBodyChunks(ctx, client, 100)
	require.NoError(t, err)
	require.Zero(t, client.RequestBodyChunk.Query().CountX(ctx))
	require.NoError(t, service.Restore(ctx, bytes.NewReader(data), options))
	restored := client.Request.Query().OnlyX(ctx)
	require.True(t, restored.RequestBodyChunked)
	require.NotEmpty(t, restored.ResponseFrame)
	require.NotEmpty(t, restored.ResponseChunksFrame)
	reply, err := biz.DecodeDatabaseResponse(restored.ResponseBody, restored.ResponseFrame)
	require.NoError(t, err)
	require.Equal(t, response, reply)
	history, err := biz.DecodeDatabaseStream(restored.ResponseChunks, restored.ResponseChunksFrame)
	require.NoError(t, err)
	require.Equal(t, events, history)
	require.True(t, client.RequestBodyChunk.Query().Where(requestbodychunk.EncodingEQ(1)).ExistX(ctx))
	loaded, err := biz.LoadChunkedRequestBody(ctx, client, restored.ProjectID, restored.ID, 0, restored.RequestBody)
	require.NoError(t, err)
	require.Equal(t, body, []byte(loaded))
	require.Equal(t, chunkCount, client.RequestBodyChunk.Query().CountX(ctx))
	restoredReferences := client.RequestBodyChunkRef.Query().CountX(ctx)
	require.NoError(t, service.Restore(ctx, bytes.NewReader(data), options))
	require.Equal(t, 1, client.Request.Query().CountX(ctx))
	require.Equal(t, 1, client.UsageLog.Query().CountX(ctx))
	require.Equal(t, restoredReferences, client.RequestBodyChunkRef.Query().CountX(ctx))
}

func TestBackupChunkedRequestBodiesRejectsMissingChunk(t *testing.T) {
	client, service, ctx, req, _ := chunkedBackupRequest(t)
	ref := client.RequestBodyChunkRef.Query().FirstX(ctx)
	require.NoError(t, client.RequestBodyChunkRef.DeleteOneID(ref.ID).Exec(ctx))
	_, err := service.Backup(ctx, BackupOptions{IncludeRequestLogs: true})
	require.ErrorContains(t, err, fmt.Sprintf("hydrate request body %d", req.ID))
	_, err = service.Backup(ctx, BackupOptions{IncludeUsageStats: true})
	require.NoError(t, err, "statistics-only backups must not hydrate request bodies")
}

func TestWivrePortableLiteralAndExternalResponseMarkers(t *testing.T) {
	for _, literal := range []bool{true, false} {
		t.Run(fmt.Sprintf("literal=%t", literal), func(t *testing.T) {
			client, service, ctx, req, _ := chunkedBackupRequest(t)
			update := client.Request.UpdateOneID(req.ID)
			if literal {
				biz.StoreDatabaseResponse(update, biz.ExternalResponseBodyMarker, biz.StorageOptimizationBalanced)
			} else {
				update.SetResponseBody(biz.ExternalResponseBodyMarker)
			}
			require.NoError(t, update.Exec(ctx))
			data, err := service.Backup(ctx, BackupOptions{IncludeAPIKeys: true, IncludeRequestLogs: true, IncludeUsageStats: true})
			require.NoError(t, err)
			require.Equal(t, literal, bytes.Contains(data, []byte(`"literal_response_marker":true`)))
			_, err = client.UsageLog.Delete().Exec(ctx)
			require.NoError(t, err)
			require.NoError(t, client.Request.DeleteOneID(req.ID).Exec(ctx))
			require.NoError(t, service.Restore(ctx, bytes.NewReader(data), RestoreOptions{IncludeRequestLogs: true, IncludeUsageStats: true}))
			restored := client.Request.Query().OnlyX(ctx)
			require.Equal(t, literal, biz.HasResponseFrame(restored.ResponseBody))
			require.Equal(t, !literal, biz.IsExternalResponseBodyMarker(restored.ResponseBody))
			got, err := biz.DecodeDatabaseResponse(restored.ResponseBody, restored.ResponseFrame)
			require.NoError(t, err)
			require.Equal(t, []byte(biz.ExternalResponseBodyMarker), got)
		})
	}
}
