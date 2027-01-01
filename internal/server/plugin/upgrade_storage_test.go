package plugin

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/stretchr/testify/require"
)

// Exercise a stored installation through the database and generation cache.
// An incompatible package must neither run nor break the rest of the catalog.
func TestObsoleteInstallationCanBeReplacedInPlace(t *testing.T) {
	db := newPluginDB(t)
	ctx := pluginCtx()
	manager := newTestManager(t, db)
	initial := uiArchive(t, nil, map[string]string{"ui/page.html": "<html>old</html>"})
	installed := installUI(t, manager, initial)
	require.NoError(t, manager.UpdateSettings(ctx, installed.ID, 70, map[string]any{"target": "https://example.test/notify"}))
	granted := []string{"read_channels", "webhook"}
	require.NoError(t, manager.Enable(ctx, installed.ID, granted, nil))
	original := onlyPlugin(t, db)
	encoded, err := json.Marshal(original.Manifest)
	require.NoError(t, err)
	obsolete := strings.Replace(string(encoded), "wivreVersion", "retiredRuntime", 1)
	require.NotEqual(t, string(encoded), obsolete)
	require.NoError(t, db.Driver().Exec(ctx, "UPDATE plugins SET manifest = ? WHERE id = ?", []any{obsolete, installed.ID}, nil))
	require.NoError(t, manager.ForceRefresh(ctx))
	item := manager.Current().ByID(installed.ID)
	require.NotNil(t, item)
	require.Equal(t, RuntimeStatusError, item.Status)
	require.Contains(t, item.Reason, "compatible Wivre package")
	require.Equal(t, "https://example.test/notify", item.Config["target"])
	require.Equal(t, granted, item.GrantedPermissions)
	require.NoError(t, manager.Disable(ctx, installed.ID))
	require.ErrorContains(t, manager.Enable(ctx, installed.ID, granted, nil), "compatible Wivre package")
	update := marketArchive(t, "2.0.0", nil)
	result, err := manager.Install(ctx, update, nil, nil)
	require.NoError(t, err)
	require.Equal(t, installed.ID, result.Plugin.ID)
	require.NoError(t, manager.Enable(ctx, installed.ID, granted, nil))
	restored := manager.Current().ByID(installed.ID)
	require.Equal(t, RuntimeStatusActive, restored.Status)
	require.Equal(t, "2.0.0", restored.Version)
	require.Equal(t, "https://example.test/notify", restored.Config["target"])
	require.Equal(t, granted, restored.GrantedPermissions)
}
