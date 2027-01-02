package backup

import (
	"bytes"
	"encoding/json"
	"fmt"
	"testing"
	"time"

	"github.com/stretchr/testify/require"

	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/objects"
)

func TestChannelBackupWholeSelection(t *testing.T) {
	db, svc, ctx := setupBackupTest(t)
	defer db.Close()
	stamp := time.Date(2026, 1, 31, 14, 0, 0, 0, time.UTC)
	expiry := stamp.Add(time.Hour)
	note := "synthetic note"
	data := BackupData{Version: "1.4", Timestamp: stamp}
	for i := range 85 {
		c := &BackupChannel{Channel: ent.Channel{
			Name: fmt.Sprintf("Source %03d", i), Type: channel.TypeOpenai, BaseURL: "https://example.invalid/v1",
			Status: []channel.Status{channel.StatusEnabled, channel.StatusDisabled, channel.StatusArchived}[i%3],
			Tags:   []string{"sample"}, OrderingWeight: i, SupportedModels: []string{"small", "large"}, ManualModels: []string{"large"}, AutoSyncSupportedModels: true, AutoSyncModelPattern: "^small", DefaultTestModel: "small", Remark: &note,
			Policies:  objects.ChannelPolicies{Stream: objects.CapabilityPolicyForbid},
			Settings:  &objects.ChannelSettings{ExtraModelPrefix: "local-"},
			Endpoints: []objects.ChannelEndpoint{{APIFormat: "openai/chat_completions", Path: "/deployment/chat"}},
		}, Credentials: objects.ChannelCredentials{APIKeys: []string{"synthetic-a", "synthetic-b"}}}
		if i%3 == 1 {
			c.Type = channel.TypeCodex
			c.Credentials = objects.ChannelCredentials{OAuth: &objects.OAuthCredentials{AccessToken: "synthetic-access", RefreshToken: "synthetic-refresh", ExpiresAt: expiry}}
			c.Endpoints = []objects.ChannelEndpoint{{APIFormat: "openai/responses", Path: "/custom/responses"}}
			c.AutoDisabledAt = &stamp
			c.AutoDisableExpiresAt = &expiry
			c.ErrorMessage = &note
		}
		if i == 2 {
			c.Credentials = objects.ChannelCredentials{}
		}
		if i == 3 {
			c.DisabledAPIKeys = []objects.DisabledAPIKey{{Key: "synthetic-b", DisabledAt: stamp}}
		}
		data.Channels = append(data.Channels, c)
	}
	raw, err := json.Marshal(data)
	require.NoError(t, err)
	opts := RestoreOptions{IncludeChannels: true, IncludeModelPrices: true, ChannelConflictStrategy: ConflictStrategyError, ModelPriceConflictStrategy: ConflictStrategyError}
	require.NoError(t, svc.Restore(ctx, bytes.NewReader(raw), opts))
	require.Equal(t, 85, db.Channel.Query().CountX(ctx))
	for _, c := range data.Channels {
		saved := db.Channel.Query().Where(channel.NameEQ(c.Name)).OnlyX(ctx)
		require.Equal(t, c.Status, saved.Status)
		require.Equal(t, c.Type, saved.Type)
		require.Equal(t, c.Credentials, saved.Credentials)
		require.Equal(t, c.Settings, saved.Settings)
		require.Equal(t, c.Endpoints, saved.Endpoints)
		require.Equal(t, c.ManualModels, saved.ManualModels)
		require.Equal(t, c.AutoSyncModelPattern, saved.AutoSyncModelPattern)
		require.Equal(t, c.Policies, saved.Policies)
		require.Equal(t, c.OrderingWeight, saved.OrderingWeight)
		require.Equal(t, c.Remark, saved.Remark)
		require.Equal(t, c.ErrorMessage, saved.ErrorMessage)
		if c.AutoDisabledAt != nil {
			require.True(t, c.AutoDisabledAt.Equal(*saved.AutoDisabledAt))
			require.True(t, c.AutoDisableExpiresAt.Equal(*saved.AutoDisableExpiresAt))
		}
	}
	require.Error(t, svc.Restore(ctx, bytes.NewReader(raw), opts))
	original := db.Channel.Query().Where(channel.NameEQ("Source 003")).OnlyX(ctx)
	createBackupTestChannelModelPrice(t, db, ctx, original.ID, "large")
	backup, err := svc.Backup(ctx, BackupOptions{IncludeChannels: true, IncludeModelPrices: true})
	require.NoError(t, err)
	var reread BackupData
	require.NoError(t, json.Unmarshal(backup, &reread))
	require.Len(t, reread.Channels, 85)
	require.Len(t, reread.ChannelModelPrices, 1)
	require.Empty(t, reread.APIKeys)
	require.Empty(t, reread.UsageLogs)
	require.Empty(t, reread.UsageRequests)
	db.Channel.UpdateOneID(original.ID).SetEndpoints([]objects.ChannelEndpoint{}).SetPolicies(objects.ChannelPolicies{}).SetDisabledAPIKeys([]objects.DisabledAPIKey{}).SaveX(ctx)
	opts.ChannelConflictStrategy = ConflictStrategyOverwrite
	opts.ModelPriceConflictStrategy = ConflictStrategyOverwrite
	require.NoError(t, svc.Restore(ctx, bytes.NewReader(backup), opts))
	again := db.Channel.GetX(ctx, original.ID)
	require.Equal(t, original.Policies, again.Policies)
	require.Equal(t, original.Endpoints, again.Endpoints)
	require.Equal(t, data.Channels[3].DisabledAPIKeys, again.DisabledAPIKeys)
}

func TestRestoreWholeBackupRejectsBadEndpointsAtomically(t *testing.T) {
	db, svc, ctx := setupBackupTest(t)
	defer db.Close()
	data := BackupData{Version: BackupVersion}
	for _, p := range []string{"/chat", "https://other.invalid/chat"} {
		data.Channels = append(data.Channels, &BackupChannel{Channel: ent.Channel{Name: p, Type: channel.TypeOpenai, Status: channel.StatusDisabled, BaseURL: "https://example.invalid/v1", Endpoints: []objects.ChannelEndpoint{{APIFormat: "openai/chat_completions", Path: p}}}, Credentials: objects.ChannelCredentials{APIKey: "fixture"}})
	}
	b, err := json.Marshal(data)
	require.NoError(t, err)
	require.Error(t, svc.Restore(ctx, bytes.NewReader(b), RestoreOptions{IncludeChannels: true}))
	require.Zero(t, db.Channel.Query().CountX(ctx))
}
