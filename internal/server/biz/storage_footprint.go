package biz

import (
	"context"
	"database/sql"
	"os"
	"path/filepath"
	"time"

	entsql "entgo.io/ent/dialect/sql"
)

// dbstat visits every b-tree page. Keep the interactive path bounded and
// leave large-file analysis to an explicit scan of a backup.
const sqliteLiveBreakdownLimit int64 = 128 << 20

func skipLiveBreakdown(logical, onDisk int64) bool {
	return max(logical, onDisk) > sqliteLiveBreakdownLimit
}

type StorageFootprint struct {
	Available          bool
	BreakdownAvailable bool
	DatabaseType       string
	DatabaseBytes      int64
	MainFileBytes      int64
	WALBytes           int64
	SharedMemoryBytes  int64
	ReusableBytes      int64
	TableBytes         int64
	IndexBytes         int64
	Message            *string
}

func (s *SystemService) StorageFootprint(ctx context.Context) (*StorageFootprint, error) {
	result := &StorageFootprint{DatabaseType: s.db.Driver().Dialect()}
	driver, ok := s.db.Driver().(*entsql.Driver)
	if !ok {
		return result, nil
	}
	db := driver.DB()
	queryCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()

	switch driver.Dialect() {
	case "sqlite", "sqlite3":
		return sqliteStorageFootprint(queryCtx, db, result)
	case "postgres":
		return postgresStorageFootprint(queryCtx, db, result)
	case "mysql":
		return mysqlStorageFootprint(queryCtx, db, result)
	default:
		return result, nil
	}
}

func sqliteStorageFootprint(ctx context.Context, db *sql.DB, result *StorageFootprint) (*StorageFootprint, error) {
	var pageSize, pageCount, freePages int64
	if err := db.QueryRowContext(ctx, "PRAGMA page_size").Scan(&pageSize); err != nil {
		return result, err
	}
	if err := db.QueryRowContext(ctx, "PRAGMA page_count").Scan(&pageCount); err != nil {
		return result, err
	}
	if err := db.QueryRowContext(ctx, "PRAGMA freelist_count").Scan(&freePages); err != nil {
		return result, err
	}

	var databasePath string
	rows, err := db.QueryContext(ctx, "PRAGMA database_list")
	if err != nil {
		return result, err
	}
	for rows.Next() {
		var sequence int
		var name, filename string
		if err := rows.Scan(&sequence, &name, &filename); err != nil {
			_ = rows.Close()
			return result, err
		}
		if name == "main" {
			databasePath = filename
			break
		}
	}
	err = rows.Err()
	closeErr := rows.Close()
	if err != nil {
		return result, err
	}
	if closeErr != nil {
		return result, closeErr
	}

	mainBytes := pageCount * pageSize
	if databasePath != "" {
		mainBytes = fileSize(databasePath)
		result.WALBytes = fileSize(databasePath + "-wal")
		result.SharedMemoryBytes = fileSize(databasePath + "-shm")
	}
	result.Available = true
	result.MainFileBytes = mainBytes
	result.DatabaseBytes = mainBytes + result.WALBytes + result.SharedMemoryBytes
	result.ReusableBytes = freePages * pageSize
	if skipLiveBreakdown(pageSize*pageCount, result.DatabaseBytes) {
		result.Message = textPointer("Detailed SQLite scan skipped for a large database. Use storage-copy.py --inspect on a backup.")
		return result, nil
	}

	rows, err = db.QueryContext(ctx, `
		SELECT coalesce(m.type, 'table'), sum(d.pgsize)
		FROM dbstat d
		LEFT JOIN sqlite_master m ON m.name = d.name
		GROUP BY coalesce(m.type, 'table')
	`)
	if err != nil {
		result.Message = textPointer("SQLite table and index breakdown is unavailable; physical database and reusable-page totals are still reported.")
		return result, nil
	}
	defer rows.Close()
	for rows.Next() {
		var kind string
		var bytes int64
		if err := rows.Scan(&kind, &bytes); err != nil {
			return result, err
		}
		switch kind {
		case "index":
			result.IndexBytes += bytes
		default:
			result.TableBytes += bytes
		}
	}
	if err := rows.Err(); err != nil {
		return result, err
	}
	result.BreakdownAvailable = true
	return result, nil
}

func postgresStorageFootprint(ctx context.Context, db *sql.DB, result *StorageFootprint) (*StorageFootprint, error) {
	var total, tables, indexes int64
	if err := db.QueryRowContext(ctx, "SELECT pg_database_size(current_database())").Scan(&total); err != nil {
		return result, err
	}
	if err := db.QueryRowContext(ctx, `
		SELECT coalesce(sum(pg_table_size(c.oid)), 0), coalesce(sum(pg_indexes_size(c.oid)), 0)
		FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
		WHERE c.relkind IN ('r', 'm') AND n.nspname NOT IN ('pg_catalog', 'information_schema')
	`).Scan(&tables, &indexes); err != nil {
		return result, err
	}
	result.Available = true
	result.BreakdownAvailable = true
	result.DatabaseBytes = total
	result.MainFileBytes = total
	result.TableBytes = tables
	result.IndexBytes = indexes
	return result, nil
}

func mysqlStorageFootprint(ctx context.Context, db *sql.DB, result *StorageFootprint) (*StorageFootprint, error) {
	var tables, indexes int64
	if err := db.QueryRowContext(ctx, `
		SELECT coalesce(sum(data_length), 0), coalesce(sum(index_length), 0)
		FROM information_schema.tables WHERE table_schema = DATABASE()
	`).Scan(&tables, &indexes); err != nil {
		return result, err
	}
	result.Available = true
	result.BreakdownAvailable = true
	result.TableBytes = tables
	result.IndexBytes = indexes
	result.DatabaseBytes = tables + indexes
	result.MainFileBytes = result.DatabaseBytes
	return result, nil
}

func fileSize(path string) int64 {
	info, err := os.Stat(filepath.Clean(path))
	if err != nil {
		return 0
	}
	return info.Size()
}

func textPointer(value string) *string { return &value }
