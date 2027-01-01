package gql

import (
	"bytes"
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/ent/enttest"
	"github.com/tinelese/wivre/internal/objects"
	"github.com/tinelese/wivre/internal/server/biz"
)

func TestChannelQuotaRoutingModeGraphQLRoundTrip(t *testing.T) {
	client := enttest.NewEntClient(t, "sqlite3", "file:ent?mode=memory&_fk=1")
	defer client.Close()

	ctx := authz.WithTestBypass(ent.NewContext(context.Background(), client))
	service := biz.NewChannelServiceForTest(client)
	resolver := &mutationResolver{&Resolver{channelService: service}}

	created, err := resolver.CreateChannel(ctx, ent.CreateChannelInput{
		Type:             channel.TypeOpenai,
		Name:             "Quota routing source",
		Credentials:      objects.ChannelCredentials{APIKey: "source-key"},
		SupportedModels:  []string{"test-model"},
		DefaultTestModel: "test-model",
		Settings: &objects.ChannelSettings{
			QuotaRoutingMode: objects.QuotaRoutingModeRemoveOnExhausted,
		},
	}, false)
	require.NoError(t, err)
	require.Equal(t, objects.QuotaRoutingModeRemoveOnExhausted, created.Settings.QuotaRoutingMode)

	read, err := client.Channel.Get(ctx, created.ID)
	require.NoError(t, err)
	require.Equal(t, objects.QuotaRoutingModeRemoveOnExhausted, read.Settings.QuotaRoutingMode)

	updated, err := resolver.UpdateChannel(ctx, objects.GUID{Type: "Channel", ID: created.ID}, ent.UpdateChannelInput{
		Settings: &objects.ChannelSettings{QuotaRoutingMode: objects.QuotaRoutingModeBackpressure},
	}, &read.UpdatedAt)
	require.NoError(t, err)
	require.Equal(t, objects.QuotaRoutingModeBackpressure, updated.Settings.QuotaRoutingMode)

	read, err = client.Channel.Get(ctx, created.ID)
	require.NoError(t, err)
	require.Equal(t, objects.QuotaRoutingModeBackpressure, read.Settings.QuotaRoutingMode)

	stale := read.UpdatedAt.Add(-time.Second)
	channelID := objects.GUID{Type: "Channel", ID: created.ID}
	_, err = resolver.UpdateChannel(ctx, channelID, ent.UpdateChannelInput{
		Credentials: &objects.ChannelCredentials{APIKeys: []string{"stale"}},
	}, &stale)
	require.ErrorIs(t, err, biz.ErrChannelUpdatedConcurrently)
	unchanged, err := client.Channel.Get(ctx, created.ID)
	require.NoError(t, err)
	require.Equal(t, read.Credentials, unchanged.Credentials)
	_, err = resolver.DuplicateChannel(ctx, channelID, ent.CreateChannelInput{
		Type: channel.TypeOpenai, Name: "Stale copy", Credentials: unchanged.Credentials,
	}, &stale)
	require.ErrorIs(t, err, biz.ErrChannelUpdatedConcurrently)
	count, err := client.Channel.Query().Count(ctx)
	require.NoError(t, err)
	require.Equal(t, 1, count)

	duplicated, err := resolver.DuplicateChannel(ctx, objects.GUID{Type: "Channel", ID: created.ID}, ent.CreateChannelInput{
		Type:             channel.TypeOpenai,
		Name:             "Quota routing duplicate",
		Credentials:      objects.ChannelCredentials{APIKey: "duplicate-key"},
		SupportedModels:  []string{"test-model"},
		DefaultTestModel: "test-model",
		Settings: &objects.ChannelSettings{
			QuotaRoutingMode: objects.QuotaRoutingModeBackpressure,
		},
	}, &read.UpdatedAt)
	require.NoError(t, err)
	require.Equal(t, objects.QuotaRoutingModeBackpressure, duplicated.Settings.QuotaRoutingMode)

	var encoded bytes.Buffer
	objects.QuotaRoutingMode("").MarshalGQL(&encoded)
	require.Equal(t, `"INHERIT"`, encoded.String())
	encoded.Reset()
	objects.QuotaRoutingMode("invalid").MarshalGQL(&encoded)
	require.Equal(t, `"REMOVE_ON_EXHAUSTED"`, encoded.String())

	stored, err := json.Marshal(&objects.ChannelSettings{QuotaRoutingMode: ""})
	require.NoError(t, err)
	var storedFields map[string]any
	require.NoError(t, json.Unmarshal(stored, &storedFields))
	_, present := storedFields["quotaRoutingMode"]
	require.False(t, present)
}

func TestChannelQuotaRoutingModeGraphQLRejectsBogusValue(t *testing.T) {
	input, err := (&executionContext{}).unmarshalInputChannelSettingsInput(t.Context(), map[string]any{
		"quotaRoutingMode": "BOGUS",
	})
	require.Error(t, err)
	require.Equal(t, objects.ChannelSettings{}, input)

	var mode objects.QuotaRoutingMode
	err = mode.UnmarshalGQL("BOGUS")
	require.Error(t, err)
	require.ErrorContains(t, err, "invalid QuotaRoutingMode")
}
