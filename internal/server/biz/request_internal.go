package biz

import (
	"context"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
)

// getDataStorage is a host read used only by request-body loaders, after the caller has been
// authorized for the request itself.
func (s *RequestService) getDataStorage(ctx context.Context, dataStorageID int) (*ent.DataStorage, error) {
	// An unassigned owner writes directly to its own database row. A
	// missing primary configuration must not hide that row on readback.
	// Nonzero IDs still require their exact storage configuration.
	if dataStorageID == 0 {
		return nil, nil
	}
	return authz.RunAsHost(ctx, s.entFromContext(ctx), "request-get-datastorage", func(hostCtx context.Context) (*ent.DataStorage, error) {
		return s.DataStorageService.GetDataStorageByID(hostCtx, dataStorageID)
	})
}
