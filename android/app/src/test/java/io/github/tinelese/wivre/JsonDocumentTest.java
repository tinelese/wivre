package io.github.tinelese.wivre;

import static org.junit.Assert.*;

import org.junit.Test;

public final class JsonDocumentTest {
    @Test public void onlyTheGatewayDashboardRequestListAndDetailsCanExportLogs() {
        for (String base : new String[]{GatewayUrl.DEVICE_URL, "https://example.org:9443/team/studio/"}) {
            for (String route : new String[]{"", "?recent=1", "project/requests", "project/requests/?page=4",
                    "project/requests/gid%3A%2F%2Fwivre%2FRequest%2F15?tab=body",
                    "requests/gid%3a%2f%2faxonhub%2fRequest%2f7/", "requests/12"}) {
                assertTrue(route, JsonDocument.REQUEST_LOG.allows(base, base + route));
                assertTrue(route, GatewayUrl.containsWorkspace(base, base + route));
                assertFalse(route, JsonDocument.BACKUP.allows(base, base + route));
            }
            for (String route : new String[]{"system/operations?tab=backup", "plugins/demo", "project/requests/1/export",
                    "project/requests%2F9", "project/requests/../requests", "requests/gid%3A%2F%2Fwivre%2FUser%2F1",
                    "requests/gid%3A%2F%2Fwivre%2FRequest%2F7%2F..", "requests/gid://wivre/Request/3",
                    "project/requests/%252F", "requests/x", "device-lan", "admin/desktop-login?code=abc"}) {
                assertFalse(route, JsonDocument.REQUEST_LOG.allows(base, base + route));
            }
        }
    }

    @Test public void onlyExactRequestIdsCanNavigateWithEncodedSlashes() {
        for (String base : new String[]{GatewayUrl.DEVICE_URL, "https://example.org:9443/team/studio/"}) {
            for (String route : new String[]{"plugins/%2Fentry", "requests/%2F",
                    "project/requests/gid%3A%2F%2Fwivre%2FRequest%2F7%2Fextra",
                    "project/requests/gid%3A%2F%2Fwivre%2FUser%2F7", "requests/%252F",
                    "system/operations%2F?tab=backup"}) {
                assertFalse(route, GatewayUrl.containsWorkspace(base, base + route));
            }
        }
    }

    @Test public void logExportRequiresTheExactOriginAndDeploymentPrefix() {
        String base = "https://example.org:9443/team/";
        for (String url : new String[]{null, "https://example.org/team/", "https://example.org:9443/",
                "https://example.org:9443/team2/", "https://example.org:9443@other.example/team/",
                "https://name@example.org:9443/team/", "http://example.org:9443/team/", "about:blank",
                "https://example.org:9443/team/%2e%2e/team/project/requests", GatewayUrl.DEVICE_URL}) {
            assertFalse(url, JsonDocument.REQUEST_LOG.allows(base, url));
        }
        assertFalse(JsonDocument.REQUEST_LOG.allows(GatewayUrl.DEVICE_URL, "http://127.0.0.1:18091/"));
        assertFalse(JsonDocument.REQUEST_LOG.allows(GatewayUrl.DEVICE_URL, "http://localhost:18090/"));
        assertTrue(JsonDocument.REQUEST_LOG.allows("https://example.org:443/", "https://example.org/"));
    }

    @Test public void nativeNamesAndBoundedMessageLengthsAreSeparateFromBackup() {
        JsonDocument log = JsonDocument.REQUEST_LOG;
        assertEquals("WivreRequestLog", log.port);
        assertEquals("wivre-request-123.json", log.title(123));
        assertEquals(64 * 1024 * 1024, log.length("67108864"));
        for (String size : new String[]{"", "0", "-1", "+4", "67108865", "999999999999", "../file.json"}) {
            assertEquals(size, 0, log.length(size));
        }
        assertEquals("WivreBackup", JsonDocument.BACKUP.port);
        assertEquals("wivre-backup-123.json", JsonDocument.BACKUP.title(123));
        assertEquals(Integer.MAX_VALUE, JsonDocument.BACKUP.length("2147483647"));
        assertEquals(0, JsonDocument.BACKUP.length("2147483648"));
    }
}
