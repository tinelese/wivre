package biz

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"strings"
	"testing"

	"entgo.io/ent/dialect"
	entsql "entgo.io/ent/dialect/sql"
	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
)

type wivreQueryPlanner struct {
	dialect.Driver
	db    *sql.DB
	plans [][]string
}

func (d *wivreQueryPlanner) explain(ctx context.Context, statement string, args []any) ([]string, error) {
	rows, err := d.db.QueryContext(ctx, "EXPLAIN QUERY PLAN "+statement, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var plans []string
	for rows.Next() {
		var id, parent, unused int
		var text string
		if err := rows.Scan(&id, &parent, &unused, &text); err != nil {
			return nil, err
		}
		plans = append(plans, text)
	}
	return plans, rows.Err()
}

func (d *wivreQueryPlanner) Query(ctx context.Context, stmt string, args, target any) error {
	plan, err := d.explain(ctx, stmt, args.([]any))
	if err != nil {
		return err
	}
	d.plans = append(d.plans, plan)
	return d.Driver.Query(ctx, stmt, args, target)
}

// Use Wivre's SQLite driver, schema and production Ent queries. A timer on
// six small requests cannot detect a scan of all blocks in a large project.
func TestWivreSQLiteReadPlan(t *testing.T) {
	db, ctx, project := newChunkTestClient(t)
	recorder := &wivreQueryPlanner{Driver: db.Driver(), db: db.Driver().(*entsql.Driver).DB()}
	reader := ent.NewClient(ent.Driver(recorder))
	report := make(map[string]any)
	for _, n := range []int{1, 9, 16, 32, 33, 40, 64, 128, 512} {
		args := make([]any, n+1)
		for i := range args {
			args[i] = i + 1
		}
		key := fmt.Sprint(n)
		statement := "SELECT * FROM request_body_chunks WHERE project_id = ? AND id IN (?" + strings.Repeat(",?", n-1) + ")"
		plan, err := recorder.explain(ctx, statement, args)
		require.NoError(t, err)
		report["baseline"+key] = plan
	}
	for _, owner := range []string{"request", "execution"} {
		plan, err := recorder.explain(ctx, "SELECT chunk_id FROM request_body_chunk_refs WHERE "+owner+"_id = ? ORDER BY position", []any{100})
		require.NoError(t, err)
		report[owner+"Positions"] = plan
		require.Contains(t, strings.Join(plan, " "), "request_body_chunk_refs_by_"+owner+"_position")
	}
	for _, copies := range []int{1, 4} {
		content := bytes.Repeat(chunkTestBody(), copies)
		owner := saveChunkTestRequest(t, db, ctx, project, content)
		recorder.plans = nil
		got, err := LoadChunkedRequestBody(ctx, reader, project, owner.ID, 0, owner.RequestBody)
		require.NoError(t, err)
		require.Equal(t, content, []byte(got))
		plans := slices.Clone(recorder.plans)
		report[fmt.Sprintf("actual%d", copies)] = plans
		require.NotEmpty(t, plans)
		joined := strings.Join(slices.Concat(plans...), "\n")
		require.Contains(t, joined, "request_body_chunk_refs_by_request_position", joined)
		require.Contains(t, joined, "INTEGER PRIMARY KEY", joined)
		require.NotContains(t, joined, "by_project_hash (project_id=?)", joined)
		if copies == 4 {
			require.Len(t, plans, 2, "exercise the long-history eager loader")
		}
		foreign, err := LoadChunkedRequestBody(ctx, reader, project+1, owner.ID, 0, owner.RequestBody)
		require.Error(t, err)
		require.Nil(t, foreign)
	}
	encoded, err := json.Marshal(report)
	require.NoError(t, err)
	t.Log(string(encoded))
	if target := os.Getenv("WIVRE_STORAGE_EXPLAIN"); target != "" {
		require.NoError(t, os.WriteFile(target, encoded, 0o600))
	}
}
