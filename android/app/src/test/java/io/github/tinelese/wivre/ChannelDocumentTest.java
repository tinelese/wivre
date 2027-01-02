package io.github.tinelese.wivre;

import static org.junit.Assert.*;

import org.junit.Test;

public final class ChannelDocumentTest {
    @Test public void onlyTheActiveChannelsRouteCanTransfer() {
        for (String base : new String[]{GatewayUrl.DEVICE_URL, "https://gw.example:9443/studio/"}) {
            for (String path : new String[]{"channels", "channels/", "channels?view=all", "channels#transfer=sample"}) {
                assertTrue(path, JsonDocument.CHANNEL_TRANSFER.allows(base, base + path));
                assertFalse(path, JsonDocument.BACKUP.allows(base, base + path));
                assertFalse(path, JsonDocument.REQUEST_LOG.allows(base, base + path));
            }
            for (String path : new String[]{"", "system/operations?tab=backup", "project/requests", "api-keys",
                    "plugins/demo/channels", "project/channels", "channels/1", "channels/settings",
                    "channels%2F", "channels%252F", "channels/../channels", "%63hannels", "channels-preview"}) {
                assertFalse(path, JsonDocument.CHANNEL_TRANSFER.allows(base, base + path));
            }
        }
        String base = "https://gw.example:9443/studio/";
        for (String url : new String[]{null, "https://gw.example/studio/channels", "https://gw.example:9443/channels",
                "https://gw.example:9443/studio2/channels", "https://user@gw.example:9443/studio/channels",
                "http://gw.example:9443/studio/channels", "https://other.example:9443/studio/channels",
                GatewayUrl.DEVICE_URL + "channels"}) {
            assertFalse(url, JsonDocument.CHANNEL_TRANSFER.allows(base, url));
        }
        assertFalse(GatewayUrl.isChannelsPage(GatewayUrl.DEVICE_URL, "http://localhost:18090/channels"));
    }

    @Test public void channelInputTypesAreRestrictedByThePageAndByNativeCode() {
        String[] json = ChannelDocument.types(new String[]{".json,application/json", "image/png", "*/*"});
        assertArrayEquals(new String[]{"application/json"}, json);
        assertTrue(ChannelDocument.accepts(json, "application/json", "export.JSON"));
        assertTrue(ChannelDocument.accepts(json, "application/json", "older.wivchannels"));
        assertFalse(ChannelDocument.accepts(json, "text/csv", "export.csv"));
        assertFalse(ChannelDocument.accepts(json, "application/json", "export.json.exe"));
        assertFalse(ChannelDocument.accepts(json, "application/octet-stream", "export.json"));
        assertFalse(ChannelDocument.accepts(json, "application/json", "../export.json"));
        assertFalse(ChannelDocument.accepts(json, null, "export.json"));
        assertFalse(ChannelDocument.accepts(json, "application/json", null));
        String[] csv = ChannelDocument.types(new String[]{"text/csv", ".CSV"});
        assertTrue(ChannelDocument.accepts(csv, "text/csv", "demo.csv"));
        assertTrue(ChannelDocument.accepts(csv, "application/csv", "demo.csv"));
        assertFalse(ChannelDocument.accepts(csv, "application/json", "demo.json"));
        String[] both = ChannelDocument.types(new String[]{".json, .csv"});
        assertTrue(ChannelDocument.accepts(both, "application/json", "a.json"));
        assertTrue(ChannelDocument.accepts(both, "text/csv", "b.csv"));
        assertFalse(ChannelDocument.accepts(both, "text/csv", "b.json"));
        assertEquals(0, ChannelDocument.types(new String[]{"*/*", "image/*", "text/plain"}).length);
        assertEquals(0, ChannelDocument.types(null).length);
    }

    @Test public void channelSavesAreBoundedAndIndependentOfBackups() {
        JsonDocument document = JsonDocument.CHANNEL_TRANSFER;
        assertEquals("WivreChannelTransfer", document.port);
        assertEquals("wivre-channels-123.json", document.title(123));
        assertEquals(64 * 1024 * 1024, document.length("67108864"));
        assertEquals(0, document.length("67108865"));
        assertEquals(0, document.length("../test.json"));
    }
}
