package io.github.tinelese.wivre;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;

public final class GatewayUrl {
    static final int DEVICE_PORT = 18090;
    static final String DEVICE_URL = "http://127.0.0.1:" + DEVICE_PORT + "/";
    static final String DEVICE_LAN = DEVICE_URL + "device-lan";

    static boolean isDeviceEntry(String entry) {
        return "/sign-in".equals(entry) ||
                (entry != null && entry.matches("/admin/desktop-login[?]code=[0-9a-f]{64}"));
    }

    static boolean containsDevice(String link) {
        if (link == null || !link.startsWith(DEVICE_URL)) return false;
        try {
            return safePath(URI.create(link));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    static boolean isDeviceWorkspace(String url) {
        return containsDevice(url) && !url.startsWith(DEVICE_URL + "admin/desktop-login?");
    }

    static boolean canShowSharing(String base, String current, String destination,
                                  boolean mainFrame, boolean gesture, boolean redirect) {
        return DEVICE_URL.equals(base) && isDeviceWorkspace(current) && DEVICE_LAN.equals(destination)
                && mainFrame && gesture && !redirect;
    }

    private GatewayUrl() {}

    public static String normalize(String input) {
        if (input == null || input.trim().isEmpty()) {
            throw new IllegalArgumentException("Enter a gateway URL.");
        }
        String value = input.trim();
        if (!value.contains("://")) {
            value = "https://" + value;
        }
        final URI uri;
        try {
            uri = new URI(value);
        } catch (URISyntaxException error) {
            throw new IllegalArgumentException("Enter a valid gateway URL.", error);
        }
        if (!"https".equalsIgnoreCase(uri.getScheme())) {
            throw new IllegalArgumentException("Gateway addresses must use HTTPS.");
        }
        if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null) {
            throw new IllegalArgumentException("Use an HTTPS address without credentials, query parameters, or a fragment.");
        }
        if (uri.getPort() == 0 || uri.getRawAuthority().endsWith(":") || uri.getPort() > 65535) {
            throw new IllegalArgumentException("The port is invalid.");
        }
        String path = uri.getRawPath();
        if (!safePath(uri)) throw new IllegalArgumentException("Use an unambiguous gateway path.");
        if (path == null || path.isEmpty()) {
            path = "/";
        } else if (!path.endsWith("/")) {
            path += "/";
        }
        String authority = uri.getRawAuthority();
        if (authority == null || authority.isEmpty()) {
            throw new IllegalArgumentException("Enter a valid gateway host.");
        }
        String normalized = "https://" + authority.toLowerCase(Locale.ROOT) + path;
        try {
            return new URI(normalized).normalize().toASCIIString();
        } catch (URISyntaxException error) {
            throw new IllegalArgumentException("Enter a valid gateway URL.", error);
        }
    }

    private static boolean safePath(URI uri) {
        String path = uri.getRawPath().toLowerCase(Locale.ROOT);
        if (path.contains("%2f") || path.contains("%5c") || path.contains("%25") || path.contains("//")) return false;
        for (String part : uri.getPath().split("/")) if (part.equals(".") || part.equals("..")) return false;
        return true;
    }

    private static int port(URI uri) { return uri.getPort() < 0 ? 443 : uri.getPort(); }

    public static boolean contains(String base, String link) {
        try {
            URI a = URI.create(base), b = URI.create(link);
            return "https".equalsIgnoreCase(b.getScheme()) && b.getRawUserInfo() == null &&
                    a.getHost().equalsIgnoreCase(b.getHost()) && port(a) == port(b) && safePath(b) &&
                    (b.getPath().isEmpty() ? "/" : b.getPath()).startsWith(a.getPath());
        } catch (IllegalArgumentException e) { return false; }
    }

    static boolean isBackupPage(String base, String link) {
        if (base == null || link == null) return false;
        if (!(DEVICE_URL.equals(base) ? containsDevice(link) : contains(base, link))) return false;
        URI current = URI.create(link);
        if (!(URI.create(base).getPath() + "system/operations").equals(current.getPath())) return false;
        String query = current.getRawQuery();
        if (query == null) return false;
        for (String field : query.split("&")) {
            if ("tab=backup".equals(field)) return true;
        }
        return false;
    }

    public static String metadataUrl(String normalizedBaseUrl) {
        return normalizedBaseUrl + "meta/wivre.json";
    }

    public static String adminUrl(String normalizedBaseUrl) {
        return normalizedBaseUrl;
    }
}
