package gql

import (
	"context"
	"fmt"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/ent/requestexecution"
)

// Ent selects only requested GraphQL fields. A missing status is not evidence
// of an unfinished request. Read only missing storage context under the caller's
// permissions and leave the shared resolver object untouched.
func (r *requestResolver) responseMetadata(ctx context.Context, obj *ent.Request, chunks bool) (*ent.Request, error) {
	if obj.Status != "" && obj.Format != "" && obj.ProjectID != 0 && obj.DataStorageID != 0 && (!chunks || obj.Stream) {
		return obj, nil
	}
	row, err := r.client.Request.Query().Where(request.IDEQ(obj.ID)).
		Select(request.FieldProjectID, request.FieldDataStorageID, request.FieldStatus, request.FieldStream, request.FieldFormat).Only(ctx)
	if err != nil {
		return nil, fmt.Errorf("load response storage context: %w", err)
	}
	row.ResponseBody, row.ResponseChunks = obj.ResponseBody, obj.ResponseChunks
	return row, nil
}

func (r *requestExecutionResolver) responseMetadata(ctx context.Context, obj *ent.RequestExecution, chunks bool) (*ent.RequestExecution, error) {
	if obj.Status != "" && obj.ProjectID != 0 && obj.RequestID != 0 && obj.DataStorageID != 0 && (!chunks || obj.Stream) {
		return obj, nil
	}
	row, err := r.client.RequestExecution.Query().Where(requestexecution.IDEQ(obj.ID)).
		Select(requestexecution.FieldProjectID, requestexecution.FieldRequestID, requestexecution.FieldDataStorageID,
			requestexecution.FieldStatus, requestexecution.FieldStream).Only(ctx)
	if err != nil {
		return nil, fmt.Errorf("load execution response storage context: %w", err)
	}
	row.ResponseBody, row.ResponseChunks = obj.ResponseBody, obj.ResponseChunks
	return row, nil
}
