package io.github.tinelese.wivre;

// The foreground service keeps the latest result for a reconnecting activity.
// Only the coarse phase is sent to the on-device WebView.
enum LanStatus {
    OFF("off", R.string.lan_off, 0),
    STARTING("starting", R.string.lan_starting, 0),
    ON("on", R.string.lan_running, R.string.lan_client),
    STOPPING("on", R.string.lan_stopping, 0),
    STOPPING_UNKNOWN("interrupted", R.string.lan_stopping, 0),
    PERMISSION("failed", R.string.lan_failed, R.string.lan_permission),
    NETWORK("failed", R.string.lan_failed, R.string.lan_network),
    VPN("failed", R.string.lan_failed, R.string.lan_vpn),
    ADDRESS("failed", R.string.lan_failed, R.string.lan_ipv4),
    LISTENER("failed", R.string.lan_failed, R.string.lan_listener),
    SERVICE("failed", R.string.lan_failed, R.string.lan_service),
    INTERRUPTED("interrupted", R.string.lan_interrupted, R.string.lan_network_changed),
    UNCONFIRMED("interrupted", R.string.lan_uncertain, R.string.lan_stop_hint);

    final String phase;
    final int label;
    final int detail;

    LanStatus(String phase, int label, int detail) {
        this.phase = phase;
        this.label = label;
        this.detail = detail;
    }

    boolean stopping() { return this == STOPPING || this == STOPPING_UNKNOWN; }

    boolean busy() { return this == STARTING || stopping(); }

    boolean reportedOn() { return this == ON || this == STOPPING; }

    boolean needsStop() { return this == ON || this == UNCONFIRMED; }

    boolean mayBeShared() { return busy() || needsStop(); }

    LanStatus pending(boolean enable) {
        // Losing Wi-Fi during startup must never produce a transient "on".
        if (enable) return STARTING;
        return reportedOn() ? STOPPING : STOPPING_UNKNOWN;
    }

    static LanStatus completed(LanStatus target, String cidr, String response) {
        if (target == ON) {
            if ("failed".equals(response)) return LISTENER;
            int slash = cidr.indexOf('/');
            if (slash > 0 && ("http://" + cidr.substring(0, slash) + ":" + GatewayUrl.DEVICE_PORT + "/v1")
                    .equals(response)) return ON;
        } else if ("".equals(response)) {
            return target;
        }
        // An unacknowledged stop must never appear as a confirmed switch-off.
        return UNCONFIRMED;
    }
}
