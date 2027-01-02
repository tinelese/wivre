package io.github.tinelese.wivre;

import java.util.Arrays;
import java.util.Locale;

// The HTML accept list can only narrow the formats available on the channels
// page. Recheck the document provider's metadata after the system picker.
final class ChannelDocument {
    private ChannelDocument() {}

    static String[] types(String[] accept) {
        boolean json = false, csv = false;
        if (accept == null) return new String[0];
        for (String entry : accept) {
            if (entry == null) continue;
            for (String token : entry.split(",")) {
                switch (token.trim().toLowerCase(Locale.ROOT)) {
                    case ".json", "application/json", ".wivchannels" -> json = true;
                    case ".csv", "text/csv", "application/csv" -> csv = true;
                }
            }
        }
        if (json && csv) return new String[]{"application/json", "text/csv", "application/csv"};
        if (json) return new String[]{"application/json"};
        if (csv) return new String[]{"text/csv", "application/csv"};
        return new String[0];
    }

    static boolean accepts(String[] types, String mime, String name) {
        if (mime == null || name == null || name.contains("/") || name.contains("\\")) return false;
        String type = mime.toLowerCase(Locale.ROOT);
        if (!Arrays.asList(types).contains(type)) return false;
        String file = name.toLowerCase(Locale.ROOT);
        return switch (type) {
            case "application/json" -> file.endsWith(".json") || file.endsWith(".wivchannels");
            case "text/csv", "application/csv" -> file.endsWith(".csv");
            default -> false;
        };
    }
}
