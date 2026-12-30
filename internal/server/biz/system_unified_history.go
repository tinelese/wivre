package biz

import (
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"slices"
	"strings"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/contexts"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/schema/schematype"
	"github.com/tinelese/wivre/internal/ent/system"
)

const unifiedHistoryPrefix = "conversation_history_v1:"

func unifiedHistoryOwner(ctx context.Context) (string, error) {
	key, ok := contexts.GetAPIKey(ctx)
	project, found := contexts.GetProjectID(ctx)
	if !ok || !found || key == nil || key.ID <= 0 || project <= 0 || key.ProjectID != project {
		return "", errors.New("unified history requires an authenticated API key and project")
	}
	return fmt.Sprintf("%s%d:%d:", unifiedHistoryPrefix, project, key.ID), nil
}

func validHistoryKey(key string) bool {
	parts := strings.Split(key, ":")
	if len(parts) != 2 || !slices.Contains([]string{"block", "snapshot", "response", "checkpoint", "summary", "summaryref", "view", "wire", "coverage", "native", "origin"}, parts[0]) {
		return false
	}
	digest, err := hex.DecodeString(parts[1])
	return err == nil && len(digest) == 32
}

// LoadUnifiedHistory never enters the unbounded system-settings cache. Every
// query includes the authenticated owner prefix even for content hashes.
func (s *SystemService) LoadUnifiedHistory(ctx context.Context, keys []string) (map[string]string, error) {
	prefix, err := unifiedHistoryOwner(ctx)
	if err != nil {
		return nil, err
	}
	if len(keys) > 65536 {
		return nil, errors.New("too many history records")
	}
	ctx = authz.WithSystemBypass(ctx, "load-owned-unified-history")
	result := make(map[string]string, len(keys))
	for offset := 0; offset < len(keys); offset += 128 {
		batch := keys[offset:min(offset+128, len(keys))]
		full := make([]string, len(batch))
		for i, key := range batch {
			if !validHistoryKey(key) {
				return nil, errors.New("invalid history record identity")
			}
			full[i] = prefix + key
		}
		q := s.entFromContext(ctx).System.Query().Where(system.KeyIn(full...))
		rows, err := q.All(ctx)
		if err != nil {
			return nil, err
		}
		for _, row := range rows {
			result[strings.TrimPrefix(row.Key, prefix)] = row.Value
		}
	}
	return result, nil
}

// SaveUnifiedHistory atomically publishes a manifest with all its encrypted
// blocks. Existing immutable values are retained, not re-encrypted or rewritten.
// Batches avoid SQL parameter limits and content hashes deduplicate only inside
// the authenticated owner. Reusing immutable records performs no SQL update.
func (s *SystemService) SaveUnifiedHistory(ctx context.Context, entries map[string]string) error {
	prefix, err := unifiedHistoryOwner(ctx)
	if err != nil {
		return err
	}
	if len(entries) == 0 || len(entries) > 65536 {
		return errors.New("invalid history batch size")
	}
	keys := make([]string, 0, len(entries))
	for key, value := range entries {
		if !validHistoryKey(key) || value == "" || len(value) > 8<<20 {
			return errors.New("invalid history record")
		}
		keys = append(keys, key)
	}
	slices.Sort(keys)
	return s.saveUnifiedRecords(ctx, prefix, keys, func(key string) (string, error) { return entries[key], nil }, nil)
}

// PublishUnifiedSnapshot reads only the existing keys. An ordinary append
// prepares its few new encrypted records outside the write transaction.
// Recheck every key under the transaction and materialize any that vanished.
// Verify the final alias there too, so a competing writer cannot publish
// missing blocks or leave the losing manifest behind.
func (s *SystemService) PublishUnifiedSnapshot(ctx context.Context, keys []string, seal func(string) (string, error), verify func(context.Context) error) error {
	prefix, err := unifiedHistoryOwner(ctx)
	if err != nil {
		return err
	}
	if len(keys) == 0 || len(keys) > 65536 || seal == nil || verify == nil {
		return errors.New("invalid history snapshot")
	}
	keys = slices.Clone(keys)
	slices.Sort(keys)
	keys = slices.Compact(keys)
	for _, key := range keys {
		if !validHistoryKey(key) {
			return errors.New("invalid history record identity")
		}
	}
	readCtx := authz.WithSystemBypass(ctx, "check-owned-history-keys")
	prepared := make(map[string]string)
	for offset := 0; offset < len(keys); offset += 128 {
		batch := keys[offset:min(offset+128, len(keys))]
		found, err := s.existingHistoryRecords(readCtx, prefix, batch)
		if err != nil {
			return err
		}
		for _, key := range batch {
			if found[key] {
				continue
			}
			value, err := seal(key)
			if err != nil {
				return err
			}
			prepared[key] = value
		}
	}
	return s.saveUnifiedRecords(ctx, prefix, keys, func(key string) (string, error) {
		if value, ok := prepared[key]; ok {
			return value, nil
		}
		return seal(key)
	}, verify)
}

func (s *SystemService) existingHistoryRecords(ctx context.Context, prefix string, batch []string) (map[string]bool, error) {
	full := make([]string, len(batch))
	for i, key := range batch {
		full[i] = prefix + key
	}
	// A soft delete keeps the unique key. Treat it as unavailable instead
	// of silently skipping its INSERT and leaving a dangling manifest.
	var existing []struct {
		Key       string
		DeletedAt int `sql:"deleted_at"`
	}
	err := s.entFromContext(ctx).System.Query().Where(system.KeyIn(full...)).
		Select(system.FieldKey, system.FieldDeletedAt).Scan(schematype.SkipSoftDelete(ctx), &existing)
	if err != nil {
		return nil, err
	}
	found := make(map[string]bool, len(existing))
	for _, row := range existing {
		if row.DeletedAt != 0 {
			return nil, errors.New("a required history record was removed")
		}
		found[strings.TrimPrefix(row.Key, prefix)] = true
	}
	return found, nil
}

func (s *SystemService) saveUnifiedRecords(ctx context.Context, prefix string, keys []string, valueFor func(string) (string, error), verify func(context.Context) error) error {
	return s.RunInTransaction(ctx, func(txCtx context.Context) error {
		writeCtx := authz.WithSystemBypass(txCtx, "save-owned-unified-history")
		client := s.entFromContext(writeCtx)
		for offset := 0; offset < len(keys); offset += 128 {
			batch := keys[offset:min(offset+128, len(keys))]
			found, err := s.existingHistoryRecords(writeCtx, prefix, batch)
			if err != nil {
				return err
			}
			var creates []*ent.SystemCreate
			for _, key := range batch {
				if found[key] {
					continue
				}
				value, err := valueFor(key)
				if err != nil {
					return err
				}
				if value == "" || len(value) > 8<<20 {
					return errors.New("invalid history record")
				}
				creates = append(creates, client.System.Create().SetKey(prefix+key).SetValue(value))
			}
			for pos := 0; pos < len(creates); pos += 32 {
				if err := client.System.CreateBulk(creates[pos:min(pos+32, len(creates))]...).OnConflictColumns(system.FieldKey).DoNothing().Exec(writeCtx); err != nil {
					return err
				}
			}
		}
		if verify != nil {
			return verify(txCtx)
		}
		return nil
	})
}
