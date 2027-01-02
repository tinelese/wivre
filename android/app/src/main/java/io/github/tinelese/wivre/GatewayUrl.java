package io.github.tinelese.wivre;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Locale;
import java.util.regex.Pattern;

public final class GatewayUrl {
    static final int DEVICE_PORT = 18090;
    static final String DEVICE_URL = "http://127.0.0.1:" + DEVICE_PORT + "/";
    static final String DEVICE_LAN = DEVICE_URL + "device-lan";
    private static final Pattern REQUEST_DETAIL = Pattern.compile(
            "(?:project/)?requests/(?:gid(?:%3[aA]|:)(?:%2[fF]){2}(?:wivre|axonhub)%2[fF]Request%2[fF])?[0-9]{1,19}/?");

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
        return containsWorkspace(DEVICE_URL, url) && !url.startsWith(DEVICE_URL + "admin/desktop-login?");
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

    private static boolean sameHttpsOrigin(URI base, URI link) {
        return "https".equalsIgnoreCase(base.getScheme()) && "https".equalsIgnoreCase(link.getScheme()) &&
                link.getRawUserInfo() == null && base.getHost() != null &&
                base.getHost().equalsIgnoreCase(link.getHost()) && port(base) == port(link);
    }

    public static boolean contains(String base, String link) {
        try {
            URI a = URI.create(base), b = URI.create(link);
            return sameHttpsOrigin(a, b) && safePath(b) &&
                    (b.getPath().isEmpty() ? "/" : b.getPath()).startsWith(a.getPath());
        } catch (IllegalArgumentException e) { return false; }
    }

    static boolean containsWorkspace(String base, String link) {
        if (base == null || link == null) return false;
        return (DEVICE_URL.equals(base) ? containsDevice(link) : contains(base, link)) || isRequestPage(base, link);
    }

    // The dashboard and project list can both open a request drawer. A detail
    // route encodes the slashes in a GID. Accept only that exact segment here,
    // keeping the general path and backup restore checks unchanged.
    static boolean isRequestPage(String base, String link) {
        if (base == null || link == null) return false;
        try {
            URI origin = URI.create(base), current = URI.create(link);
            if (DEVICE_URL.equals(base) ? !link.startsWith(base) : !sameHttpsOrigin(origin, current)) return false;
            String path = current.getRawPath().isEmpty() ? "/" : current.getRawPath();
            String prefix = origin.getRawPath();
            if (!path.startsWith(prefix)) return false;
            String route = path.substring(prefix.length());
            return route.isEmpty() || route.equals("project/requests") || route.equals("project/requests/")
                    || REQUEST_DETAIL.matcher(route).matches();
        } catch (IllegalArgumentException e) { return false; }
    }

    static boolean isChannelsPage(String base, String link) {
        if (base == null || link == null) return false;
        if (!(DEVICE_URL.equals(base) ? containsDevice(link) : contains(base, link))) return false;
        String path = URI.create(link).getRawPath();
        String channels = URI.create(base).getRawPath() + "channels";
        return channels.equals(path) || (channels + "/").equals(path);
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
