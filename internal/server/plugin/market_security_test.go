package plugin

import (
	"testing"

	"github.com/stretchr/testify/require"
)

func TestValidateMarketPackageURL(t *testing.T) {
	index := "https://registry.example.test/plugins/registry.json"
	for _, raw := range []string{
		"https://registry.example.test/plugins/foo.wivplug",
		"https://github.com/tinelese/wivre-plugins/releases/download/v1/foo.wivplug",
		"https://release-assets.githubusercontent.com/assets/foo.wivplug",
	} {
		t.Run(raw, func(t *testing.T) {
			require.NoError(t, validateMarketPackageURL(raw, index))
		})
	}
	for _, raw := range []string{
		"http://registry.example.test/plugins/foo.wivplug",
		"https://downloads.example.test/foo.wivplug",
		"https://registry.example.test/plugins/foo.wivplug?redirect=https://example.test",
		"https://user@registry.example.test/plugins/foo.wivplug",
		"https://registry.example.test",
	} {
		t.Run(raw, func(t *testing.T) {
			require.Error(t, validateMarketPackageURL(raw, index))
		})
	}
}
