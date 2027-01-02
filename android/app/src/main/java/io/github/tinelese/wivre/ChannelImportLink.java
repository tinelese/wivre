package io.github.tinelese.wivre;

import android.util.Base64;
import android.util.JsonReader;
import android.util.JsonToken;

import java.io.IOException;
import java.io.StringReader;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Set;

// Import links carry an encrypted document only. No URL, destination, code
// or operation supplied by the caller is forwarded to the workspace.
final class ChannelImportLink {
    static final int MAX_LENGTH = 24 * 1024;
    private static final String ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

    private ChannelImportLink() {}

    static boolean canonical(String text) {
        if (text == null || text.isEmpty() || text.length() > MAX_LENGTH) return false;
        int last = -1;
        for (int i = 0; i < text.length(); i++) {
            last = ALPHABET.indexOf(text.charAt(i));
            if (last < 0) return false;
        }
        // Unused bits in the last character must be zero without padding.
        return switch (text.length() % 4) {
            case 0 -> true;
            case 2 -> (last & 15) == 0;
            case 3 -> (last & 3) == 0;
            default -> false;
        };
    }

    static String fragment(String url) {
        if (url == null || url.length() > MAX_LENGTH ||
                !(url.startsWith("wivre://import#") || url.startsWith("wivre://import/#"))) return null;
        String payload = url.substring(url.indexOf('#') + 1);
        return canonical(payload) ? payload : null;
    }

    static String destination(String base, String page, String payload) {
        if (!GatewayUrl.DEVICE_URL.equals(base) || !GatewayUrl.isDeviceWorkspace(page)
                || page.startsWith(GatewayUrl.DEVICE_URL + "sign-in") || !canonical(payload)) return null;
        return GatewayUrl.DEVICE_URL + "channels#wivre-import=" + payload;
    }

    static boolean field(String name, String value) {
        return switch (name) {
            case "format" -> "wivre.channels".equals(value);
            case "nonce" -> value.length() == 16 && canonical(value);
            case "sealed" -> value.length() >= 22 && canonical(value);
            case "wrappedKey" -> value.length() == 512 && canonical(value);
            default -> false;
        };
    }

    static String validate(String url) {
        String payload = fragment(url);
        if (payload == null) return null;
        try {
            byte[] bytes = Base64.decode(payload, Base64.NO_WRAP | Base64.NO_PADDING | Base64.URL_SAFE);
            String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            if (text.startsWith("\uFEFF")) return null;
            Set<String> names = new HashSet<>();
            try (JsonReader reader = new JsonReader(new StringReader(text))) {
                reader.setLenient(false);
                reader.beginObject();
                while (reader.hasNext()) {
                    String name = reader.nextName();
                    if (!names.add(name) || reader.peek() != JsonToken.STRING ||
                            !field(name, reader.nextString())) return null;
                }
                reader.endObject();
                if (reader.peek() != JsonToken.END_DOCUMENT || !names.contains("format") ||
                        !names.contains("nonce") || !names.contains("sealed")) return null;
            }
            return payload;
        } catch (IOException | RuntimeException malformed) {
            return null;
        }
    }
}
