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

    private static void assertRejected(String value) {
        try {
            GatewayUrl.normalize(value);
            fail("Expected rejection for " + value);
        } catch (IllegalArgumentException expected) {
            // expected
        }
    }
}
