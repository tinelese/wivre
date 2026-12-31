package biz

import (
	"context"
	"fmt"
	"time"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/channelmodelprice"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/pkg/xerrors"
)

// DuplicateChannel creates a new channel from input, inherits the source custom
// endpoints when the input does not specify them, inherits only Realtime when
// settings are omitted, and copies current model prices in the same transaction.
func (svc *ChannelService) DuplicateChannel(ctx context.Context, sourceID int, input ent.CreateChannelInput) (*ent.Channel, error) {
	return svc.DuplicateChannelAtVersion(ctx, sourceID, input, nil)
}

// DuplicateChannelAtVersion checks the source in the same transaction that
// inherits endpoints and prices. A stale editor must not reintroduce keys
// removed or disabled since its initial read.
func (svc *ChannelService) DuplicateChannelAtVersion(ctx context.Context, sourceID int, input ent.CreateChannelInput, expectedSourceUpdatedAt *time.Time) (*ent.Channel, error) {
	var duplicated *ent.Channel

	err := svc.RunInTransaction(ctx, func(ctx context.Context) error {
		db := svc.entFromContext(ctx)

		source, err := db.Channel.Get(ctx, sourceID)
		if err != nil {
			return fmt.Errorf("failed to get source channel: %w", err)
		}
		if expectedSourceUpdatedAt != nil && !source.UpdatedAt.Equal(*expectedSourceUpdatedAt) {
			return ErrChannelUpdatedConcurrently
		}
		if input.Endpoints == nil {
			input.Endpoints = source.Endpoints
		}
		if input.Settings == nil && source.Settings != nil && source.Settings.Realtime != nil {
			// Realtime used to be inherited through Endpoints. Preserve only that
			// capability, leaving all other settings' no-inheritance behavior intact.
			realtime := *source.Settings.Realtime
			if realtime.HandshakeTimeoutMs != nil {
				timeout := *realtime.HandshakeTimeoutMs
				realtime.HandshakeTimeoutMs = &timeout
			}
			if realtime.ClientEventsPerSecond != nil {
				rate := *realtime.ClientEventsPerSecond
				realtime.ClientEventsPerSecond = &rate
			}
			input.Settings = &objects.ChannelSettings{Realtime: &realtime}
		}
		if isZenmuxChannelType(source.Type) && isZenmuxChannelType(input.Type) && input.Credentials.ManagementAPIKey == "" {
			input.Credentials.ManagementAPIKey = source.Credentials.ManagementAPIKey
		}

		existing, err := db.Channel.Query().
			Where(channel.Name(input.Name)).
			First(ctx)
		if err != nil && !ent.IsNotFound(err) {
			return fmt.Errorf("failed to check channel name: %w", err)
		}

		if existing != nil {
			return xerrors.DuplicateNameError("channel", input.Name)
		}

		ch, err := svc.createChannel(ctx, input)
		if err != nil {
			return err
		}

		prices, err := db.ChannelModelPrice.Query().
			Where(
				channelmodelprice.ChannelID(sourceID),
			).
			All(ctx)
		if err != nil {
			return fmt.Errorf("failed to query source channel model prices: %w", err)
		}

		now := time.Now()
		for _, price := range prices {
			if _, err := svc.createChannelModelPrice(ctx, ch.ID, price.ModelID, price.Price, now); err != nil {
				return fmt.Errorf("failed to copy channel model price: %w", err)
			}
		}

		if _, err := svc.ensureChannelModelPrices(ctx, ch.ID, ch.SupportedModels); err != nil {
			return err
		}

		duplicated = ch

		return nil
	})
	if err != nil {
		return nil, err
	}
	if ent.TxFromContext(ctx) == nil {
		duplicated.Unwrap()
	}

	svc.reloadChannelsAfterCommit(ctx)

	return duplicated, nil
}
