package db

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"net/url"
	"strings"
	"time"
)

// ErrForeignStorage is returned before the gateway changes another application's database.
var ErrForeignStorage = errors.New("Wivre needs an empty database or a Wivre profile. This database belongs to another application. Choose a new Wivre data directory")

// Before opening SQLite with WAL or any application pragmas, look for the
// Wivre registry ownership field present in Beta23, including custom-branded,
// offline installations which have never called /meta/wivre.json.
func preflightWivreStorage(parent context.Context, dialectName, dsn string, autoMigrate bool) error {
	family := dialectFamily(dialectName)
	if family == "sqlite" {
		file, query, _ := strings.Cut(dsn, "?")
		params, err := url.ParseQuery(query)
		if err != nil {
			return fmt.Errorf("parse SQLite options for Wivre storage: %w", err)
		}
		if file == ":memory:" || file == "file::memory:" || params.Get("mode") == "memory" {
			return nil
		}
		params.Del("_pragma")
		dsn = file
		if len(params) > 0 {
			dsn += "?" + params.Encode()
		}
	}
	name, err := driverName(dialectName)
	if err != nil {
		return err
	}
	db, err := sql.Open(name, dsn)
	if err != nil {
		return fmt.Errorf("open Wivre storage inventory: %w", err)
	}
	defer db.Close()
	ctx, cancel := context.WithTimeout(parent, 15*time.Second)
	defer cancel()
	return verifyWivreStorage(ctx, db, family, autoMigrate)
}

func verifyWivreStorage(ctx context.Context, db *sql.DB, family string, autoMigrate bool) error {
	found, err := tableExists(ctx, db, family, "plugins")
	if err != nil {
		return fmt.Errorf("inspect Wivre ownership: %w", err)
	}
	if !found {
		for _, table := range []string{"systems", "projects", "requests", "request_body_chunks", "provider_quota_status"} {
			exists, err := tableExists(ctx, db, family, table)
			if err != nil {
				return fmt.Errorf("inspect Wivre %s: %w", table, err)
			}
			if exists {
				return ErrForeignStorage
			}
		}
		return nil
	}
	rows, err := db.QueryContext(ctx, "SELECT registry_identity FROM plugins WHERE 1=0")
	if err != nil {
		return fmt.Errorf("%w: %w", ErrForeignStorage, err)
	}
	if err := rows.Close(); err != nil {
		return fmt.Errorf("close Wivre ownership query: %w", err)
	}
	if !autoMigrate {
		rows, err = db.QueryContext(ctx, "SELECT response_frame, response_chunks_frame FROM requests WHERE 1=0")
		if err != nil {
			return fmt.Errorf("upgrade this Wivre database before disabling automatic migration: %w", err)
		}
		return rows.Close()
	}
	return nil
}
