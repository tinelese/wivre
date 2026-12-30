package gql

import (
	"context"
	"fmt"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
	"github.com/tinelese/wivre/internal/server/biz"
)

// Ent selects only requested GraphQL fields. A missing status is not evidence
// of an unfinished request. Read only missing storage context under the caller's
// permissions and leave the shared resolver object untouched.
func (r *requestResolver) responseMetadata(ctx context.Context, obj *ent.Request, chunks bool) (*ent.Request, error) {
	needBody := !chunks && biz.HasResponseFrame(obj.ResponseBody) && obj.ResponseFrame == nil
	needStream := chunks && biz.HasStreamFrame(obj.ResponseChunks) && obj.ResponseChunksFrame == nil
	if !needBody && !needStream && obj.Status != "" && obj.Format != "" && obj.ProjectID != 0 && obj.DataStorageID != 0 && (!chunks || obj.Stream) {
		return obj, nil
	}
	fields := []string{request.FieldProjectID, request.FieldDataStorageID, request.FieldStatus, request.FieldStream, request.FieldFormat}
	if needBody {
		fields = append(fields, request.FieldResponseFrame, request.FieldResponseBody)
	}
	if needStream {
		fields = append(fields, request.FieldResponseChunksFrame, request.FieldResponseChunks)
	}
	row, err := r.client.Request.Query().Where(request.IDEQ(obj.ID)).
		Select(fields...).Only(ctx)
	if err != nil {
		return nil, fmt.Errorf("load response storage context: %w", err)
	}
	if !needBody {
		row.ResponseBody, row.ResponseFrame = obj.ResponseBody, obj.ResponseFrame
	}
	if !needStream {
		row.ResponseChunks, row.ResponseChunksFrame = obj.ResponseChunks, obj.ResponseChunksFrame
	}
	return row, nil
}

func (r *requestExecutionResolver) responseMetadata(ctx context.Context, obj *ent.RequestExecution, chunks bool) (*ent.RequestExecution, error) {
	needBody := !chunks && biz.HasResponseFrame(obj.ResponseBody) && obj.ResponseFrame == nil
	needStream := chunks && biz.HasStreamFrame(obj.ResponseChunks) && obj.ResponseChunksFrame == nil
	if !needBody && !needStream && obj.Status != "" && obj.ProjectID != 0 && obj.RequestID != 0 && obj.DataStorageID != 0 && (!chunks || obj.Stream) {
		return obj, nil
	}
	fields := []string{requestexecution.FieldProjectID, requestexecution.FieldRequestID, requestexecution.FieldDataStorageID, requestexecution.FieldStatus, requestexecution.FieldStream}
	if needBody {
		fields = append(fields, requestexecution.FieldResponseFrame, requestexecution.FieldResponseBody)
	}
	if needStream {
		fields = append(fields, requestexecution.FieldResponseChunksFrame, requestexecution.FieldResponseChunks)
	}
	row, err := r.client.RequestExecution.Query().Where(requestexecution.IDEQ(obj.ID)).
		Select(fields...).Only(ctx)
	if err != nil {
		return nil, fmt.Errorf("load execution response storage context: %w", err)
	}
	if !needBody {
		row.ResponseBody, row.ResponseFrame = obj.ResponseBody, obj.ResponseFrame
	}
	if !needStream {
		row.ResponseChunks, row.ResponseChunksFrame = obj.ResponseChunks, obj.ResponseChunksFrame
	}
	return row, nil
}
