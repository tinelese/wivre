package datamigrate

import (
	"context"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/server/biz"
)

type wivreBeta24 struct{}

func (wivreBeta24) Version() string { return "v1.0.0-beta24" }

func (wivreBeta24) Migrate(ctx context.Context, client *ent.Client) error {
	return biz.UpgradeBeta23Storage(ctx, client)
}
