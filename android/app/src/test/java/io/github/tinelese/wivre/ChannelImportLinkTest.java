package io.github.tinelese.wivre;

import static org.junit.Assert.*;

import org.junit.Test;

public final class ChannelImportLinkTest {
    @Test public void onlyTheExactImportUriAndAnUnpaddedFragmentAreAccepted() {
        assertEquals("e30", ChannelImportLink.fragment("wivre://import#e30"));
        assertEquals("e30", ChannelImportLink.fragment("wivre://import/#e30"));
        for (String bad : new String[]{null, "", "https://import#e30", "wivre://import", "wivre://import#",
                "wivre://import#e30=", "wivre://import#e31", "wivre://import#e30%3D", "wivre://import#e30\n",
                "wivre://import?x#e30", "wivre://import/#e30?key=X", "wivre://import#e30#more",
                "wivre://import:80#e30", "wivre://import@host#e30", "wivre://user@import#e30",
                "wivre://other#e30", "wivre://import/channels#e30", "wivre://import//#e30",
                "wivre://import/%2F#e30", "file:///import#e30", "intent://import#e30"}) {
            assertNull(bad, ChannelImportLink.fragment(bad));
        }
        String prefix = "wivre://import/#";
        String edge = "A".repeat(24 * 1024 - prefix.length());
        assertEquals(edge, ChannelImportLink.fragment(prefix + edge));
        assertNull(ChannelImportLink.fragment(prefix + edge + "AA"));
    }

    @Test public void onlyTheNewEncryptedEnvelopeFieldsAreAllowed() {
        assertTrue(ChannelImportLink.field("format", "wivre.channels"));
        assertTrue(ChannelImportLink.field("nonce", "A".repeat(16)));
        assertTrue(ChannelImportLink.field("sealed", "A".repeat(22)));
        assertTrue(ChannelImportLink.field("wrappedKey", "_".repeat(512)));
        assertFalse(ChannelImportLink.field("format", "wivre.backup"));
        assertFalse(ChannelImportLink.field("nonce", "A".repeat(15)));
        assertFalse(ChannelImportLink.field("sealed", "A".repeat(20)));
        assertFalse(ChannelImportLink.field("sealed", "B".repeat(22)));
        assertFalse(ChannelImportLink.field("wrappedKey", "A".repeat(510)));
        for (String extra : new String[]{"code", "key", "version", "url", "path", "action", "file"}) {
            assertFalse(extra, ChannelImportLink.field(extra, "A".repeat(16)));
        }
    }

    @Test public void aPreviewCannotBeDirectedToAnotherOriginOrTheLoginPage() {
        String local = GatewayUrl.DEVICE_URL;
        assertEquals(local + "channels#wivre-import=e30", ChannelImportLink.destination(local, local, "e30"));
        for (String page : new String[]{null, "https://other.example/", "http://localhost:18090/",
                local + "sign-in", local + "admin/desktop-login?code=x", "http://127.0.0.1:19090/"}) {
            assertNull(page, ChannelImportLink.destination(local, page, "e30"));
        }
        assertNull(ChannelImportLink.destination("https://other.example/", local, "e30"));
        assertNull(ChannelImportLink.destination(local, local, "e30&action=apply"));
    }
}
