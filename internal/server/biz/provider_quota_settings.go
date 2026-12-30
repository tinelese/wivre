package biz

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/ent"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/log"
	"github.com/tinelese/wivre/internal/scopes"
)

const SystemKeyProviderQuotaCollectionSettings = "provider_quota_collection_settings"

var supportedProviderQuotaTypes = []string{
	"claudecode", "codex", "antigravity", "github_copilot", "nanogpt", "cline",
	"xai_subscription",
	"synthetic", "neuralwatt", "apertis", "opencode_go",
	"kimi_code", "minimax", "zhipu", "zai", "charm_hyper", "zenmux", "commandcode",
	"deepseek", "ollama", "mistral",
}

var supportedProviderQuotaTypeSet = func() map[string]struct{} {
	result := make(map[string]struct{}, len(supportedProviderQuotaTypes))
	for _, providerType := range supportedProviderQuotaTypes {
		result[providerType] = struct{}{}
	}
	return result
}()

type ProviderQuotaCollectionSettings struct {
	Enabled   bool            `json:"enabled"`
	Providers map[string]bool `json:"providers"`
}

type ProviderQuotaCollectionProvider struct {
	Provider string `json:"provider"`
	Enabled  bool   `json:"enabled"`
}

func defaultProviderQuotaCollectionSettings() *ProviderQuotaCollectionSettings {
	providers := make(map[string]bool, len(supportedProviderQuotaTypes))
	for _, providerType := range supportedProviderQuotaTypes {
		providers[providerType] = true
	}

	return &ProviderQuotaCollectionSettings{Enabled: true, Providers: providers}
}

func normalizeProviderQuotaCollectionSettings(settings *ProviderQuotaCollectionSettings) *ProviderQuotaCollectionSettings {
	normalized := defaultProviderQuotaCollectionSettings()
	normalized.Enabled = settings.Enabled

	// 旧配置缺少后来新增的提供商时保持默认开启，避免升级后静默关闭新能力。
	for providerType, enabled := range settings.Providers {
		if _, ok := supportedProviderQuotaTypeSet[providerType]; ok {
			normalized.Providers[providerType] = enabled
		}
	}

	return normalized
}

func SupportedProviderQuotaTypes() []string {
	result := make([]string, len(supportedProviderQuotaTypes))
	copy(result, supportedProviderQuotaTypes)
	return result
}

// IsSupportedProviderQuotaType reports whether providerType is a quota
// collection type the server still supports. A false answer also covers
// retired types persisted in legacy rows (e.g. 'wafer'); callers that render
// stored rows (not user input) should treat those as "no status" rather than
// an error.
func IsSupportedProviderQuotaType(providerType string) bool {
	_, ok := supportedProviderQuotaTypeSet[providerType]
	return ok
}

func (s *SystemService) ProviderQuotaCollectionSettings(ctx context.Context) (*ProviderQuotaCollectionSettings, error) {
	value, err := s.getSystemValue(ctx, SystemKeyProviderQuotaCollectionSettings)
	if err != nil {
		if ent.IsNotFound(err) {
			settings := defaultProviderQuotaCollectionSettings()
			jsonBytes, marshalErr := json.Marshal(settings)
			if marshalErr != nil {
				return nil, fmt.Errorf("failed to marshal default provider quota collection settings: %w", marshalErr)
			}

			// 缓存规范化默认值，避免未保存设置时在渠道循环中重复查询数据库。
			_ = s.Cache.Set(ctx, "system:"+SystemKeyProviderQuotaCollectionSettings, ent.System{
				Key:   SystemKeyProviderQuotaCollectionSettings,
				Value: string(jsonBytes),
			})

			return settings, nil
		}
		return nil, fmt.Errorf("failed to get provider quota collection settings: %w", err)
	}

	var settings ProviderQuotaCollectionSettings
	if err := json.Unmarshal([]byte(value), &settings); err != nil {
		return nil, fmt.Errorf("failed to unmarshal provider quota collection settings: %w", err)
	}

	return normalizeProviderQuotaCollectionSettings(&settings), nil
}

func (s *SystemService) ProviderQuotaCollectionSettingsOrDefault(ctx context.Context) *ProviderQuotaCollectionSettings {
	settings, err := s.ProviderQuotaCollectionSettings(ctx)
	if err != nil {
		log.Warn(ctx, "failed to get provider quota collection settings", log.Cause(err))
		return defaultProviderQuotaCollectionSettings()
	}
	return settings
}

func (s *SystemService) UpdateProviderQuotaCollectionSettings(
	ctx context.Context,
	enabled *bool,
	providers []ProviderQuotaCollectionProvider,
) error {
	settings, err := s.ProviderQuotaCollectionSettings(ctx)
	if err != nil {
		return err
	}
	if enabled != nil {
		settings.Enabled = *enabled
	}

	seen := make(map[string]struct{}, len(providers))
	for _, provider := range providers {
		if _, ok := supportedProviderQuotaTypeSet[provider.Provider]; !ok {
			return fmt.Errorf("unsupported provider quota type: %q", provider.Provider)
		}
		if _, ok := seen[provider.Provider]; ok {
			return fmt.Errorf("duplicate provider quota type: %q", provider.Provider)
		}
		seen[provider.Provider] = struct{}{}
		settings.Providers[provider.Provider] = provider.Enabled
	}

	jsonBytes, err := json.Marshal(settings)
	if err != nil {
		return fmt.Errorf("failed to marshal provider quota collection settings: %w", err)
	}
	return s.setSystemValue(ctx, SystemKeyProviderQuotaCollectionSettings, string(jsonBytes))
}

func (s *SystemService) IsProviderQuotaCollectionEnabled(ctx context.Context, providerType string) (bool, error) {
	if _, ok := supportedProviderQuotaTypeSet[providerType]; !ok {
		return false, fmt.Errorf("unsupported provider quota type: %q", providerType)
	}
	settings, err := s.ProviderQuotaCollectionSettings(ctx)
	if err != nil {
		return false, err
	}
	return settings.Enabled && settings.Providers[providerType], nil
}

// CollectionProviderTypes lists actual upstream queries for usable accounts.
// A protocol choice by itself does not establish a quota endpoint.
func (svc *ProviderQuotaService) CollectionProviderTypes(ctx context.Context) ([]string, error) {
	visible := []string{}
	if svc == nil || svc.db == nil || !authz.HasScope(ctx, scopes.ScopeReadChannels) {
		return visible, nil
	}
	rows, err := svc.entFromContext(ctx).Channel.Query().Where(channel.StatusNEQ(channel.StatusArchived)).
		Select(channel.FieldType, channel.FieldBaseURL, channel.FieldCredentials, channel.FieldStatus,
			channel.FieldAutoDisabledAt, channel.FieldDisabledAPIKeys, channel.FieldErrorMessage).All(ctx)
	if err != nil {
		return nil, fmt.Errorf("read channels for quota collection: %w", err)
	}
	active := make(map[string]bool)
	for _, ch := range rows {
		if !isQuotaPollableChannel(ch) || !hasCredentialsForProvider(ch) {
			continue
		}
		if name := svc.getProviderType(ch); name != "" {
			if checker := svc.checkers[name]; checker != nil && checker.SupportsChannel(ch) {
				active[name] = true
			}
		}
	}
	for _, name := range supportedProviderQuotaTypes {
		if active[name] {
			visible = append(visible, name)
		}
	}
	return visible, nil
}
