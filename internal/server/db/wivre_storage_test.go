package db

import (
	"database/sql"
	"os"
	"path/filepath"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWivreStorageOwnershipBeforeSchemaWrites(t *testing.T) {
	path := filepath.Join(t.TempDir(), "original.db")
	dsn := "file:" + path + "?_pragma=journal_mode(WAL)&_pragma=user_version(123)"
	require.NoError(t, preflightWivreStorage(t.Context(), "sqlite", dsn, true))
	db, err := sql.Open("sqlite", path)
	require.NoError(t, err)
	_, err = db.Exec(`create table systems(id integer, value text);
		create table plugins(id integer, name text);
		insert into systems values(10,'Wivre');
		create table provider_quota_status(provider_type text);
		insert into provider_quota_status values('wafer')`)
	require.NoError(t, err)
	require.NoError(t, db.Close())
	before, err := os.ReadFile(path)
	require.NoError(t, err)
	require.ErrorIs(t, preflightWivreStorage(t.Context(), "sqlite", dsn, true), ErrForeignStorage)
	require.ErrorIs(t, Ping(t.Context(), "sqlite3", dsn), ErrForeignStorage)
	require.Panics(t, func() { NewEntClient(Config{Dialect: "sqlite3", DSN: dsn}) })
	after, err := os.ReadFile(path)
	require.NoError(t, err)
	require.Equal(t, before, after)
	require.NoFileExists(t, path+"-wal")
	db, err = sql.Open("sqlite", path)
	require.NoError(t, err)
	defer db.Close()
	_, err = db.Exec("alter table plugins add column registry_identity text")
	require.NoError(t, err)
	require.NoError(t, preflightWivreStorage(t.Context(), "sqlite", dsn, true))
	require.Error(t, preflightWivreStorage(t.Context(), "sqlite", dsn, false))
}
