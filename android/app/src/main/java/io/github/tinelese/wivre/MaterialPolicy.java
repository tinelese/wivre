package io.github.tinelese.wivre;

/** Use the window manager's public blur capability on every ROM. */
final class MaterialPolicy {
    private MaterialPolicy() {}

    static boolean allowsBlur(int api, boolean powerSave, boolean lowMemory, float contrast) {
        return api >= 31 && !powerSave && !lowMemory && contrast < 0.5f;
    }
}
