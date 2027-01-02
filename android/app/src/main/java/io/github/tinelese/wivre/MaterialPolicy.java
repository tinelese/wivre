package io.github.tinelese.wivre;

/** All surfaces start opaque. Defer to the device's current public window capabilities. */
final class MaterialPolicy {
    private MaterialPolicy() {}

    // This build duplicates tiles on tablets and when reopening a local Android 15 workspace.
    static boolean needsSoftwareWorkspace(String version, int api, int widthDp, boolean local) {
        return "124.0.6367.219".equals(version) && (widthDp >= 600 || (api == 35 && local));
    }

    static boolean prefersOpaqueText(float fontScale) {
        return fontScale >= 1.5f;
    }

    static boolean allowsBlur(int api, boolean systemBlur, boolean powerSave, boolean lowMemory,
                              float contrast, boolean highContrastText) {
        return api >= 31 && systemBlur && !powerSave && !lowMemory && contrast < 0.5f && !highContrastText;
    }
}
