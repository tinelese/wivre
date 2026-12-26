package gql

import (
	"github.com/stretchr/testify/require"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/request"
	"github.com/tinelese/wivre/internal/objects"
	"testing"
)

func TestResponseMetadataForPartialSelections(t *testing.T) {
	_, ctx, client := setupTestSystemMutationResolver(t)
	defer client.Close()
	project, err := client.Project.Create().SetName("response metadata").Save(ctx)
	require.NoError(t, err)
	row, err := client.Request.Create().SetProjectID(project.ID).
		SetModelID("fixture").SetFormat("openai/chat_completions").SetSource(request.SourceAPI).
		SetRequestBody(objects.JSONRawMessage("{}")).SetStatus(request.StatusCompleted).SetStream(true).Save(ctx)
	require.NoError(t, err)
	partial := &ent.Request{ID: row.ID, ResponseBody: objects.JSONRawMessage("{\"answer\":3}"),
		ResponseChunks: []objects.JSONRawMessage{objects.JSONRawMessage("{\"delta\":1}")}}
	resolver := &requestResolver{&Resolver{client: client}}
	for _, chunks := range []bool{false, true} {
		hydrated, err := resolver.responseMetadata(ctx, partial, chunks)
		require.NoError(t, err)
		require.True(t, hydrated.Stream)
		require.Equal(t, request.StatusCompleted, hydrated.Status)
		require.Equal(t, project.ID, hydrated.ProjectID)
		require.Equal(t, row.Format, hydrated.Format)
		require.Equal(t, partial.ResponseBody, hydrated.ResponseBody)
		require.Equal(t, partial.ResponseChunks, hydrated.ResponseChunks)
		require.Empty(t, partial.Status)
	}
	_, err = resolver.responseMetadata(ctx, &ent.Request{ID: row.ID + 1000}, false)
	require.Error(t, err)
}
