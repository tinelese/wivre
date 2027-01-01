package io.github.tinelese.wivre;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

import org.junit.Test;

public final class GatewayUrlTest {
    @Test
    public void addsHttpsAndTrailingSlash() {
        assertEquals("https://gateway.example/team/wivre/", GatewayUrl.normalize("gateway.example/team/wivre"));
    }

    @Test
    public void preservesPortAndPath() {
        assertEquals("https://gateway.example:9443/team/wivre/", GatewayUrl.normalize("https://gateway.example:9443/team/wivre/"));
    }

    @Test
    public void doesNotGuessAnAddressFromInputMethodPunctuation() {
        assertRejected("https：／／gateway.example");
        assertRejected("https://gateway。example/team/");
        assertRejected("HTTP：／／127。0。0。1");
    }

    @Test
    public void rejectsHttp() {
        assertRejected("http://gateway.example");
    }

    @Test
    public void rejectsUrlCredentials() {
        assertRejected("https://user:pass@gateway.example");
    }

    @Test
    public void rejectsQueryAndFragment() {
        assertRejected("https://gateway.example/team?next=/admin");
        assertRejected("https://gateway.example/team#admin");
    }

    @Test
    public void metadataStaysRelativeToConfiguredBase() {
        assertEquals("https://gateway.example/team/wivre/meta/wivre.json",
                GatewayUrl.metadataUrl("https://gateway.example/team/wivre/"));
    }

    @Test public void scopeRequiresSameHostPortAndPath() {
        String base = GatewayUrl.normalize("example.org/team/");
        assertEquals(true, GatewayUrl.contains(base, "https://example.org:443/team/channels?test=1"));
        for (String link : new String[]{"https://example.org:8443/team/", "https://example.org/teams/", "https://other.org/team/", "https://example.org/team/%2E%2E/admin", "http://example.org/team/"}) {
            assertEquals(false, GatewayUrl.contains(base, link));
        }
        assertRejected("https://example.org:0");
        assertRejected("https://example.org/team/../root");
        assertRejected("https://example.org/team/%2froot");
    }

    @Test public void loopbackOnlyForBuiltInGateway() {
        assertRejected(GatewayUrl.DEVICE_URL);
        assertEquals(true, GatewayUrl.containsDevice(GatewayUrl.DEVICE_URL + "channels?all=1"));
        assertEquals(true, GatewayUrl.isDeviceEntry("/admin/desktop-login?code=" + "b".repeat(64)));
        assertEquals(true, GatewayUrl.isDeviceEntry("/sign-in"));
        for (String link : new String[]{"http://127.0.0.1:18091/", "http://127.0.0.1:18090@evil.example/",
                "http://localhost:18090/", "http://127.0.0.1:18090/%2f", "//elsewhere/",
                "/admin/desktop-login?code=bad", "/sign-in?next=evil"}) {
            assertEquals(false, GatewayUrl.containsDevice(link));
            assertEquals(false, GatewayUrl.isDeviceEntry(link));
        }
    }

    @Test public void sharingRequiresLocalWorkspaceAndMainFrameGesture() {
        String base = GatewayUrl.DEVICE_URL;
        String target = GatewayUrl.DEVICE_LAN;
        assertEquals(true, GatewayUrl.canShowSharing(base, base, target, true, true, false));
        assertEquals(false, GatewayUrl.canShowSharing(base, base, target, false, true, false));
        assertEquals(false, GatewayUrl.canShowSharing(base, base, target, true, false, false));
        assertEquals(false, GatewayUrl.canShowSharing(base, base, target, true, true, true));
        assertEquals(false, GatewayUrl.canShowSharing("https://example.org/", base, target, true, true, false));
        for (String current : new String[]{null, "about:blank", "https://example.org/", base + "admin/desktop-login?code=abc",
                base + "%2F", "http://127.0.0.1:18091/"}) {
            assertEquals(false, GatewayUrl.canShowSharing(base, current, target, true, true, false));
        }
        for (String link : new String[]{null, target + "?enabled=true", target + "#stop",
                "https://example.org/device-lan", base + "device-home"}) {
            assertEquals(false, GatewayUrl.canShowSharing(base, base, link, true, true, false));
        }
    }

    private static void assertRejected(String value) {
        try {
            GatewayUrl.normalize(value);
            fail("Expected rejection for " + value);
        } catch (IllegalArgumentException expected) {
            // expected
        }
    }
}
