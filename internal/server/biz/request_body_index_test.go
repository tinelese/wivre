package biz

import (
	"bytes"
	"context"
	"sync/atomic"
	"testing"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/requestbodychunkref"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/llm"
	"github.com/tinelese/wivre/llm/httpclient"
)

func TestRequestIndexIsOneUseAndRequiresExactOwnership(t *testing.T) {
	body := chunkTestBody()
	service := &SystemService{}
	for _, scenario := range []string{"reuse", "changed", "owner", "project", "storage", "media", "codec", "manifest", "missing"} {
		t.Run(scenario, func(t *testing.T) {
			ctx := WithRequestBodyIndex(t.Context(), &httpclient.Request{JSONBody: body})
			policy := &StoragePolicy{StoreRequestBody: true, OptimizationMode: StorageOptimizationBalanced}
			original := service.planRequestWrite(ctx, body, policy, nil)
			owner := &ent.Request{ID: 1, ProjectID: 2, DataStorageID: 3, RequestBodyChunked: true, RequestBody: original.Manifest}
			retainRequestIndex(ctx, owner, original, len(body), policy)
			slot := ctx.Value(requestIndexKey{}).(*atomic.Pointer[committedRequestIndex])
			require.Nil(t, slot.Load().layout.chunks, "request bytes must not be retained")
			next := bytes.Clone(body)
			switch scenario {
			case "changed":
				for pos, c := range next {
					if c == 'a' {
						next[pos] = 'z'
						break
					}
				}
				require.False(t, bytes.Equal(next, body))
			case "owner":
				owner.ID++
			case "project":
				owner.ProjectID++
			case "storage":
				owner.DataStorageID++
			case "media":
				policy.DiscardBase64Media = true
			case "codec":
				policy.OptimizationMode = StorageOptimizationSpace
			case "manifest":
				owner.RequestBody = []byte("{}")
			case "missing":
				owner.RequestBodyChunked = false
			}
			plan := service.planRequestWrite(ctx, next, policy, owner)
			require.NotNil(t, plan)
			require.Equal(t, scenario == "reuse", original.index == plan.index)
			require.Equal(t, next, bytes.Join(plan.chunks, nil))
			require.Empty(t, slot.Load())
			require.NotSame(t, original.index, service.planRequestWrite(ctx, body, policy, owner).index)
		})
	}
}

func TestRequestIndexResolvesFreshBlocksAfterCollection(t *testing.T) {
	client, ctx, projectID := newChunkTestClient(t)
	svc := &SystemService{}
	body := chunkTestBody()
	ctx = WithRequestBodyIndex(ctx, &httpclient.Request{JSONBody: body})
	policy := &StoragePolicy{StoreRequestBody: true, OptimizationMode: StorageOptimizationBalanced}
	parent := svc.planRequestWrite(ctx, body, policy, nil)
	row := saveChunkPlan(t, client, ctx, projectID, parent)
	retainRequestIndex(ctx, row, parent, len(body), policy)
	_, err := client.RequestBodyChunkRef.Delete().Where(requestbodychunkref.RequestIDEQ(row.ID)).Exec(ctx)
	require.NoError(t, err)
	_, err = DeleteUnreferencedRequestBodyChunks(ctx, client, 1024)
	require.NoError(t, err)
	require.Zero(t, client.RequestBodyChunk.Query().CountX(ctx))
	child := svc.planRequestWrite(ctx, bytes.Clone(body), policy, row)
	require.Same(t, parent.index, child.index)
	var execID int
	manager := &AbstractService{db: client}
	err = manager.RunInTransaction(ctx, func(txCtx context.Context) error {
		tx := ent.FromContext(txCtx)
		execution, err := tx.RequestExecution.Create().SetRequestID(row.ID).SetProjectID(projectID).SetModelID("test").
			SetRequestBody(child.Manifest).SetRequestBodyChunked(true).SetStatus(requestexecution.StatusProcessing).Save(txCtx)
		if err != nil {
			return err
		}
		execID = execution.ID
		return child.Save(txCtx, tx, projectID, 0, execID)
	})
	require.NoError(t, err)
	restored, err := LoadChunkedRequestBody(ctx, client, projectID, 0, execID, child.Manifest)
	require.NoError(t, err)
	require.Equal(t, body, []byte(restored))
}

func TestEscapedEffortUpdateStillOverridesRoot(t *testing.T) {
	raw := []byte(`{"reasoning":{"effort":"low"},"input":[{"type":"conf\u0069guration_update","reasoning":{"effort":"high"}}]}`)
	effort := extractOutboundReasoningEffort(httpclient.Request{Body: raw}, llm.APIFormatOpenAIResponseWebSocket)
	require.NotNil(t, effort)
	require.Equal(t, "high", *effort)
}
