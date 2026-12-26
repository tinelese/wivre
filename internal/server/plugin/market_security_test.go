package plugin

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidateMarketPackageURL(t *testing.T) {
	index := "https://registry.example.test/plugins/registry.json"
	for _, raw := range []string{
		"https://registry.example.test/plugins/foo.axplugin",
		"https://github.com/tinelese/wivre-plugins/releases/download/v1/foo.axplugin",
		"https://release-assets.githubusercontent.com/assets/foo.axplugin",
	} {
		t.Run(raw, func(t *testing.T) {
			require.NoError(t, validateMarketPackageURL(raw, index))
		})
	}
	for _, raw := range []string{
		"http://registry.example.test/plugins/foo.axplugin",
		"https://downloads.example.test/foo.axplugin",
		"https://registry.example.test/plugins/foo.axplugin?redirect=https://example.test",
		"https://user@registry.example.test/plugins/foo.axplugin",
		"https://registry.example.test",
	} {
		t.Run(raw, func(t *testing.T) {
			require.Error(t, validateMarketPackageURL(raw, index))
		})
	}
}
