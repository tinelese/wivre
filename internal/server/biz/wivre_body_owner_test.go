package biz

import (
	"bytes"
	"fmt"
	"testing"

	entsql "entgo.io/ent/dialect/sql"
	"github.com/stretchr/testify/require"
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
