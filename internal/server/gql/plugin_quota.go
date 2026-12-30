package gql

import (
	"context"

	"github.com/tinelese/wivre/internal/authz"
	"github.com/tinelese/wivre/internal/scopes"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/plugin"
)

func (r *Resolver) pluginQuotaDefinitions(ctx context.Context) ([]biz.PluginQuotaDefinition, error) {
	if err := authz.RequireScope(ctx, scopes.ScopeReadSettings); err != nil {
		return nil, err
	}
	if err := authz.RequireScope(ctx, scopes.ScopeReadChannels); err != nil {
		return nil, err
	}
	if err := requirePluginRead(ctx); err != nil {
		return nil, err
	}
	manager, err := r.pluginManagerOrErr()
	if err != nil {
		return nil, err
	}
	plugins, err := manager.List(ctx)
	if err != nil {
		return nil, err
	}
	var definitions []biz.PluginQuotaDefinition
	for _, installed := range plugins {
		if !installed.Enabled || installed.RuntimeStatus != string(plugin.RuntimeStatusActive) {
			continue
		}
		for _, preset := range installed.Providers {
			if preset.Quota != nil {
				definitions = append(definitions, biz.PluginQuotaDefinition{
					Installation: installed.ID.ID, PluginID: installed.PluginID, Version: installed.Version,
					Name: installed.Name, Provider: preset,
				})
			}
		}
	}
	return definitions, nil
}
