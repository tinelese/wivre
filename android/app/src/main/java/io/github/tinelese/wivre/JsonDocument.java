package io.github.tinelese.wivre;

// Only native code chooses a name. Lengths count UTF-16 units, as in JS String.length.
enum JsonDocument {
    BACKUP("WivreBackup", "wivre-backup-", Integer.MAX_VALUE),
    CHANNEL_TRANSFER("WivreChannelTransfer", "wivre-channels-", 64 * 1024 * 1024),
    REQUEST_LOG("WivreRequestLog", "wivre-request-", 64 * 1024 * 1024);

    final String port;
    private final String prefix;
    private final int limit;

    JsonDocument(String port, String prefix, int limit) {
        this.port = port;
        this.prefix = prefix;
        this.limit = limit;
    }

    boolean allows(String base, String url) {
        return switch (this) {
            case BACKUP -> GatewayUrl.isBackupPage(base, url);
            case CHANNEL_TRANSFER -> GatewayUrl.isChannelsPage(base, url);
            case REQUEST_LOG -> GatewayUrl.isRequestPage(base, url);
        };
    }

    String title(long timestamp) {
        return prefix + timestamp + ".json";
    }

    int length(String decimal) {
        if (decimal.isEmpty() || decimal.length() > 10 || !decimal.matches("[1-9][0-9]*")) return 0;
        long chars = Long.parseLong(decimal);
        return chars <= limit ? (int) chars : 0;
    }
}
