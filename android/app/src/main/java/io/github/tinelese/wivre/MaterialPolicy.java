package io.github.tinelese.wivre;

/** All surfaces start opaque. Defer to the device's current public window capabilities. */
final class MaterialPolicy {
    private MaterialPolicy() {}

    static boolean allowsBlur(int api, boolean systemBlur, boolean powerSave, boolean lowMemory,
                              float contrast, boolean highContrastText) {
        return api >= 31 && systemBlur && !powerSave && !lowMemory && contrast < 0.5f && !highContrastText;
    }
}
