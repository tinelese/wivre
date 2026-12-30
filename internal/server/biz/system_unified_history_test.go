package biz

import (
	"context"
	"errors"
	"fmt"
	"os"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/ent/schema/schematype"
	"github.com/tinelese/wivre/internal/ent/system"
)

func TestUnifiedHistoryStorageTransactionAndRetention(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:history-storage?mode=memory&_fk=1")
	t.Cleanup(func() { require.NoError(t, client.Close()) })
	testUnifiedHistoryStorage(t, client)
}

func TestUnifiedHistoryStorage_Postgres(t *testing.T) {
	dsn := os.Getenv("AXONHUB_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("AXONHUB_TEST_PG_DSN not set")
	}
	testUnifiedHistoryStorage(t, newPostgresQuotaRoutingMigrationClient(t, dsn))
}

func testUnifiedHistoryStorage(t *testing.T, client *ent.Client) {
	t.Helper()
	service := NewSystemService(SystemServiceParams{Ent: client})
	ctx := contexts.WithAPIKey(authz.WithTestBypass(ent.NewContext(t.Context(), client)), &ent.APIKey{ID: 71, ProjectID: 19})
	ctx = contexts.WithProjectID(ctx, 19)
	entries := map[string]string{}
	for i := range 70 {
		entries[fmt.Sprintf("block:%064x", i)] = "ciphertext"
	}
	rollback := errors.New("publication rejected")
	err := service.RunInTransaction(ctx, func(txCtx context.Context) error {
		if err := service.SaveUnifiedHistory(txCtx, entries); err != nil {
			return err
		}
		return rollback
	})
	require.ErrorIs(t, err, rollback)
	count, err := client.System.Query().Count(ctx)
	require.NoError(t, err)
	require.Zero(t, count, "all SQL batches roll back together")
	require.NoError(t, service.SaveUnifiedHistory(ctx, entries))
	key := "block:" + strings.Repeat("0", 64)
	require.NoError(t, service.SaveUnifiedHistory(ctx, map[string]string{key: "conflicting ciphertext"}))
	loaded, err := service.LoadUnifiedHistory(ctx, []string{key})
	require.NoError(t, err)
	require.Equal(t, "ciphertext", loaded[key])
	foreign := contexts.WithAPIKey(contexts.CloneRequestContext(ctx), &ent.APIKey{ID: 72, ProjectID: 19})
	loaded, err = service.LoadUnifiedHistory(foreign, []string{key})
	require.NoError(t, err)
	require.Empty(t, loaded)
	_, err = service.LoadUnifiedHistory(ctx, []string{"block:../escape"})
	require.Error(t, err)
	_, err = service.LoadUnifiedHistory(t.Context(), []string{key})
	require.Error(t, err)
	old := time.Now().Add(-400 * 24 * time.Hour)
	require.NoError(t, client.System.Update().Where(system.KeyHasPrefix(unifiedHistoryPrefix)).SetUpdatedAt(old).Exec(ctx))
	before, err := client.System.Query().Where(system.KeyHasSuffix(key)).Only(ctx)
	require.NoError(t, err)
	loaded, err = service.LoadUnifiedHistory(ctx, []string{key})
	require.NoError(t, err)
	require.Equal(t, "ciphertext", loaded[key], "history does not expire with request logs or elapsed days")
	require.NoError(t, service.SaveUnifiedHistory(ctx, map[string]string{key: "new ciphertext"}))
	after, err := client.System.Query().Where(system.KeyHasSuffix(key)).Only(ctx)
	require.NoError(t, err)
	require.Equal(t, "ciphertext", after.Value, "reuse preserves immutable ciphertext")
	require.Equal(t, before.UpdatedAt, after.UpdatedAt, "reads and reuse must not write timestamp-only WAL entries")
	count, err = client.System.Query().Count(ctx)
	require.NoError(t, err)
	require.Equal(t, len(entries), count)
}

func TestUnifiedHistoryPublicationRace_Postgres(t *testing.T) {
	dsn := os.Getenv("AXONHUB_TEST_PG_DSN")
	if dsn == "" {
		t.Skip("AXONHUB_TEST_PG_DSN not set")
	}
	client := newPostgresQuotaRoutingMigrationClient(t, dsn)
	service := NewSystemService(SystemServiceParams{Ent: client})
	ctx := contexts.WithProjectID(contexts.WithAPIKey(authz.WithTestBypass(ent.NewContext(t.Context(), client)), &ent.APIKey{ID: 71, ProjectID: 19}), 19)
	alias := "response:" + strings.Repeat("a", 64)
	conflict := errors.New("immutable alias conflict")
	results := make(chan error, 8)
	start := make(chan struct{})
	var wg sync.WaitGroup
	for i := range 8 {
		wg.Go(func() {
			<-start
			value := fmt.Sprintf("writer-%d", i)
			results <- service.RunInTransaction(ctx, func(txCtx context.Context) error {
				if err := service.SaveUnifiedHistory(txCtx, map[string]string{alias: value, fmt.Sprintf("block:%064x", i): value}); err != nil {
					return err
				}
				stored, err := service.LoadUnifiedHistory(txCtx, []string{alias})
				if err != nil {
					return err
				}
				if stored[alias] != value {
					return conflict
				}
				return nil
			})
		})
	}
	close(start)
	wg.Wait()
	close(results)
	winners := 0
	for err := range results {
		if err == nil {
			winners++
		} else {
			require.ErrorIs(t, err, conflict)
		}
	}
	require.Equal(t, 1, winners)
	count, err := client.System.Query().Where(system.KeyHasPrefix(unifiedHistoryPrefix)).Count(ctx)
	require.NoError(t, err)
	require.Equal(t, 2, count, "losing writers must not leave unreachable blocks")
}

func TestUnifiedSnapshotRechecksMissingKeysAndVerifiesBeforeCommit(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:history-recheck?mode=memory&_fk=1")
	t.Cleanup(func() { require.NoError(t, client.Close()) })
	service := NewSystemService(SystemServiceParams{Ent: client})
	ctx := contexts.WithProjectID(contexts.WithAPIKey(authz.WithTestBypass(ent.NewContext(t.Context(), client)), &ent.APIKey{ID: 41, ProjectID: 8}), 8)
	block := "block:" + strings.Repeat("d", 64)
	alias := "response:" + strings.Repeat("e", 64)
	require.NoError(t, service.SaveUnifiedHistory(ctx, map[string]string{block: "original"}))
	keys := []string{block, alias, block}
	var calls []string
	seal := func(key string) (string, error) {
		calls = append(calls, key)
		if key == alias {
			// Simulate collection between the key projection and the writer.
			removed, err := client.System.Delete().Where(system.KeyHasSuffix(block)).Exec(schematype.SkipSoftDelete(ctx))
			require.NoError(t, err)
			require.Equal(t, 1, removed)
		}
		return "new", nil
	}
	verify := func(tx context.Context) error {
		records, err := service.LoadUnifiedHistory(tx, keys)
		require.NoError(t, err)
		require.Equal(t, map[string]string{block: "new", alias: "new"}, records)
		return nil
	}
	require.NoError(t, service.PublishUnifiedSnapshot(ctx, keys, seal, verify))
	require.Equal(t, []string{alias, block}, calls)
	calls = nil
	require.NoError(t, service.PublishUnifiedSnapshot(ctx, keys, seal, verify))
	require.Empty(t, calls, "immutable records should not be re-encrypted")
	rejected := errors.New("different immutable version")
	extra := "block:" + strings.Repeat("f", 64)
	require.ErrorIs(t, service.PublishUnifiedSnapshot(ctx, []string{extra, alias}, seal, func(context.Context) error {
		return rejected
	}), rejected)
	stored, err := service.LoadUnifiedHistory(ctx, []string{extra})
	require.NoError(t, err)
	require.Empty(t, stored)
	require.Error(t, service.PublishUnifiedSnapshot(ctx, []string{"block:bad"}, seal, verify))
	require.Error(t, service.PublishUnifiedSnapshot(t.Context(), keys, seal, verify))

	// A removed key that is still reserved must not be resurrected, nor
	// may the caller observe a successful commit missing this block.
	removed, err := client.System.Delete().Where(system.KeyHasSuffix(block)).Exec(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, removed)
	require.ErrorContains(t, service.PublishUnifiedSnapshot(ctx, []string{extra, block}, seal, verify), "record was removed")
	stored, err = service.LoadUnifiedHistory(ctx, []string{extra, block})
	require.NoError(t, err)
	require.Empty(t, stored)
}
