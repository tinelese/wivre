package objects

import (
	"math"
	"testing"

	"github.com/stretchr/testify/require"
)

func TestPluginProviderQuotaValidation(t *testing.T) {
	preset := PluginProviderSpec{ID: "chat", Name: "Demo", Protocol: "openai", BaseURL: "https://example.org/v1", Models: []string{"demo"}}
	require.NoError(t, validateProviders([]PluginProviderSpec{preset}))
	preset.Quota = &ChannelBudget{Period: "week", Metric: "tokens", Limit: 12000}
	require.NoError(t, validateProviders([]PluginProviderSpec{preset}))
	for _, rule := range []ChannelBudget{
		{Period: "week", Metric: "tokens", Limit: math.Inf(1)},
		{Period: "week", Metric: "tokens", Limit: 1.1},
		{Period: "week", Metric: "records", Limit: -2},
		{Period: "hour", Metric: "records", Limit: 1},
		{Period: "month", Metric: "cost", Limit: 3},
		{Period: "month", Metric: "cost", Currency: "usd", Limit: 3},
		{Period: "month", Metric: "arbitrary", Limit: 3},
	} {
		preset.Quota = &rule
		require.Error(t, validateProviders([]PluginProviderSpec{preset}))
	}
}
