package biz

import (
	"context"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/pkg/xcache"
	"github.com/tinelese/wivre/llm/httpclient"
)

func (svc *ChannelService) PreloadModelPricesForTest(ctx context.Context, ch *Channel) {
	svc.preloadModelPrices(ctx, ch)
}

func NewChannelServiceForTest(client *ent.Client) *ChannelService {
	mockSysSvc := &SystemService{
		AbstractService: &AbstractService{
			db: client,
		},
		Cache: xcache.NewFromConfig[ent.System](xcache.Config{Mode: xcache.ModeMemory}),
	}

	svc := NewChannelService(ChannelServiceParams{
		ModelCache:    NewModelCacheService(ModelCacheServiceParams{Ent: client}),
		CacheConfig:   xcache.Config{Mode: xcache.ModeMemory},
		Ent:           client,
		SystemService: mockSysSvc,
		HttpClient:    httpclient.NewHttpClient(),
	})

	svc.SetEnabledChannelsForTest([]*Channel{})

	return svc
}
