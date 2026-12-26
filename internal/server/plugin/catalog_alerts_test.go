package plugin

import (
	"context"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"sync"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
	"github.com/tinelese/wivre/internal/ent/channel"
	"github.com/tinelese/wivre/internal/pkg/xcache"
	"github.com/tinelese/wivre/internal/server/biz"
	"github.com/tinelese/wivre/internal/server/events"
	"github.com/tinelese/wivre/llm/httpclient"
)

// Exercise the shipped code through the event host with a loopback-only target.
// Delivery must be coalesced by channel with no credential or request fields.
func TestWivreCatalogFailoverAlerts(t *testing.T) {
	client := newPluginDB(t)
	bus := events.NewBus()
	t.Cleanup(func() { require.NoError(t, bus.Close(context.Background())) })
	var mu sync.Mutex
	var bodies []string
	receiver := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		raw, err := io.ReadAll(r.Body)
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			return
		}
		mu.Lock()
		bodies = append(bodies, string(raw))
		mu.Unlock()
		w.WriteHeader(http.StatusOK)
	}))
	t.Cleanup(receiver.Close)
	channels := newEventChannels(t, client, bus)
	require.NoError(t, channels.SystemService.SetWebhookNotifierConfig(pluginCtx(), &biz.WebhookNotifierConfig{
		Targets: []biz.WebhookTarget{{Name: "local", Enabled: true, URL: receiver.URL, TimeoutMs: 3000, Body: "{{.Message}}"}},
	}))
	notifier := biz.NewWebhookNotifier(channels.SystemService, httpclient.NewHttpClient())
	channels.WebhookNotifier = notifier
	manager := newEventManager(t, client, xcache.Config{Mode: xcache.ModeMemory}, bus, channels, notifier)
	raw, err := bundledCatalog.ReadFile("catalog/wivre.alerts-1.0.0.axplugin")
	require.NoError(t, err)
	result, err := manager.Install(pluginCtx(), raw, nil, nil)
	require.NoError(t, err)
	require.NoError(t, manager.Enable(pluginCtx(), result.Plugin.ID, []string{"webhook"}, nil))
	require.NoError(t, manager.UpdateSettings(pluginCtx(), result.Plugin.ID, 0, map[string]any{"target": " local "}))
	var want []string
	for _, name := range []string{"fixture-a", "fixture-b"} {
		ch := createEventChannel(t, client, name, []string{"synthetic-provider-value"})
		for range 3 {
			publishFailover(bus, ch, "", 0)
		}
		want = append(want, fmt.Sprintf("Wivre · channel %d failed over", ch.ID))
		require.Eventually(t, func() bool {
			count, err := manager.counterGet(pluginCtx(), "wivre.alerts", fmt.Sprintf("notice.%d", ch.ID), 60)
			return err == nil && count == 3
		}, 8*time.Second, 20*time.Millisecond)
		stored, err := client.Channel.Get(pluginCtx(), ch.ID)
		require.NoError(t, err)
		require.Equal(t, channel.StatusEnabled, stored.Status)
	}
	require.Eventually(t, func() bool { mu.Lock(); defer mu.Unlock(); return len(bodies) >= len(want) }, 5*time.Second, 10*time.Millisecond)
	mu.Lock()
	defer mu.Unlock()
	require.ElementsMatch(t, want, bodies)
}
