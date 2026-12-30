package orchestrator

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
)

const (
	historyManifestLimit = 4 << 20
	historyIndexItems    = 32
)

// The snapshot ID always names the canonical v1 JSON, including all input
// positions. Only the physical representation of long indexes changes.
// Each complete page is itself an immutable, owner-scoped history block.
// Keep a partial suffix in the root so appending one item does not create a
// new page. There are no links to a previous turn and no recursive lookups.
func indexHistorySnapshot(snapshot unifiedHistorySnapshot, logical []byte, blocks, width int) ([]byte, map[string][]byte, error) {
	if width <= 0 {
		return nil, nil, errors.New("invalid history page width")
	}
	count := len(snapshot.Input) / width
	if count == 0 || blocks+count+2 > 65536 {
		return logical, nil, nil
	}
	pages := make(map[string][]byte, count)
	snapshot.Pages = make([]string, 0, count)
	for len(snapshot.Input) >= width {
		data, err := json.Marshal(snapshot.Input[:width])
		if err != nil {
			return nil, nil, err
		}
		if len(data) > historyBlockBytes {
			// One input can own many large media blocks. Never split the
			// ordered references of an individual item across index pages.
			return logical, nil, nil
		}
		key := "block:" + historyDigest(data)
		pages[key] = data
		snapshot.Pages = append(snapshot.Pages, key)
		snapshot.Input = snapshot.Input[width:]
	}
	snapshot.Version = 2
	encoded, err := json.Marshal(snapshot)
	if err != nil {
		return nil, nil, err
	}
	if len(encoded) >= len(logical) {
		return logical, nil, nil
	}
	return encoded, pages, nil
}

// The immutable root might have been written by an earlier Wivre release.
// Read the winning representation in the publishing transaction. If it was
// already stored inline, do not leave any unreferenced index pages behind.
func (a *remoteCompactionAdapter) publishHistoryPages(ctx context.Context, root, sealed string, logical, encoded []byte, pages map[string][]byte) error {
	actual, err := a.openHistoryRecord(ctx, root, sealed, historyManifestLimit)
	if err != nil {
		return err
	}
	if bytes.Equal(actual, logical) {
		return nil
	}
	if !bytes.Equal(actual, encoded) {
		return errors.New("stored history index does not match its immutable root")
	}
	keys := make([]string, 0, len(pages))
	for key := range pages {
		keys = append(keys, key)
	}
	// The enclosing transaction already owns the checked root. Let the
	// same missing-key and soft-delete rules apply to the referenced pages.
	return a.systemService.PublishUnifiedSnapshot(ctx, keys, func(key string) (string, error) {
		return a.sealHistoryRecord(ctx, key, pages[key])
	}, func(context.Context) error { return nil })
}

func (a *remoteCompactionAdapter) readHistoryIndex(ctx context.Context, root string, manifest []byte) (unifiedHistorySnapshot, error) {
	var snapshot unifiedHistorySnapshot
	if err := json.Unmarshal(manifest, &snapshot); err != nil {
		return snapshot, fmt.Errorf("read history manifest: %w", err)
	}
	switch snapshot.Version {
	case 1:
		if snapshot.Pages != nil {
			return snapshot, errors.New("unexpected history index pages")
		}
	case 2:
		if err := a.expandHistoryPages(ctx, &snapshot); err != nil {
			return snapshot, err
		}
		var err error
		manifest, err = json.Marshal(snapshot)
		if err != nil {
			return snapshot, err
		}
	default:
		return snapshot, errors.New("unsupported history manifest")
	}
	if len(manifest) > historyManifestLimit || root != "snapshot:"+historyDigest(manifest) {
		return snapshot, errors.New("history manifest digest mismatch")
	}
	return snapshot, nil
}

func (a *remoteCompactionAdapter) expandHistoryPages(ctx context.Context, snapshot *unifiedHistorySnapshot) error {
	if len(snapshot.Pages) == 0 || len(snapshot.Pages) > 65536/historyIndexItems || len(snapshot.Input) >= historyIndexItems {
		return errors.New("invalid history index dimensions")
	}
	keys := slices.Clone(snapshot.Pages)
	slices.Sort(keys)
	keys = slices.Compact(keys)
	for _, key := range keys {
		if !strings.HasPrefix(key, "block:") {
			return errors.New("invalid history index reference")
		}
	}
	entries, err := a.systemService.LoadUnifiedHistory(ctx, keys)
	if err != nil {
		return err
	}
	input := make([][]string, 0, len(snapshot.Pages)*historyIndexItems+len(snapshot.Input))
	// Count repeated pages on every occurrence, not just once per hash.
	remaining := historyManifestLimit - len(snapshot.Envelope) - len(snapshot.Response)
	for _, key := range snapshot.Pages {
		if entries[key] == "" {
			return errors.New("history index page is missing or expired")
		}
		data, err := a.openHistoryRecord(ctx, key, entries[key], historyBlockBytes)
		if err != nil {
			return err
		}
		if len(data) < 2 || len(data)-1 > remaining || key != "block:"+historyDigest(data) {
			return errors.New("invalid or oversized history index page")
		}
		remaining -= len(data) - 1
		var page [][]string
		if err := json.Unmarshal(data, &page); err != nil || len(page) != historyIndexItems {
			return errors.New("invalid history index page length")
		}
		input = append(input, page...)
	}
	snapshot.Version = 1
	snapshot.Input = append(input, snapshot.Input...)
	snapshot.Pages = nil
	return nil
}
