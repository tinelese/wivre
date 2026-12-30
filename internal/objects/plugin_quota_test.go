package objects

import (
	"encoding/json"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestWivreProviderQuotaDescriptor(t *testing.T) {
	provider := PluginProviderSpec{
		ID: "demo", Name: "Demo", Protocol: "openai", BaseURL: "https://provider.example:9443/v1", Models: []string{"model"},
		Quota: &PluginQuotaSpec{Path: "/account/credits", Auth: "oauth", Unit: "credits", Used: "data.0.used", Limit: "data.0.total"},
	}
	require.NoError(t, validateProviders([]PluginProviderSpec{provider}))
	endpoint, err := provider.QuotaEndpoint()
	require.NoError(t, err)
	require.Equal(t, "https://provider.example:9443/account/credits", endpoint)
	for _, path := range []string{"", "//other.example", "https://other.example/x", "/a/../other", "/a//other", "/q?x", "/q#x", "/%2f", "/a\\b", "/{key}"} {
		bad := *provider.Quota
		bad.Path = path
		copy := provider
		copy.Quota = &bad
		require.Error(t, validateProviders([]PluginProviderSpec{copy}), path)
	}
	for _, change := range []func(*PluginQuotaSpec){
		func(q *PluginQuotaSpec) { q.Used = "" },
		func(q *PluginQuotaSpec) { q.Limit = "data.#" },
		func(q *PluginQuotaSpec) { q.Limit = q.Used },
		func(q *PluginQuotaSpec) { q.Limit = "foo..bar" },
		func(q *PluginQuotaSpec) { q.Auth = "cookie" },
		func(q *PluginQuotaSpec) { q.Unit = "script" },
		func(q *PluginQuotaSpec) { q.Remaining = "data.`code`" },
	} {
		copy := provider
		bad := *provider.Quota
		change(&bad)
		copy.Quota = &bad
		require.Error(t, validateProviders([]PluginProviderSpec{copy}))
	}
	for _, raw := range []string{
		`{"quota":{"limit":1000,"period":"week"}}`,
		`{"quota":{"path":"/balance","unit":"tokens","remaining":"left","headers":{"foo":"bar"}}}`,
	} {
		var preset PluginProviderSpec
		require.Error(t, json.Unmarshal([]byte(raw), &preset))
	}
}
