package io.github.tinelese.wivre;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import org.junit.Test;

public final class MaterialPolicyTest {
    @Test public void platformGates() {
        assertFalse(MaterialPolicy.allowsBlur(30, false, false, 0f));
        assertTrue(MaterialPolicy.allowsBlur(31, false, false, 0f));
        assertTrue(MaterialPolicy.allowsBlur(37, false, false, -1f));
    }

    @Test public void preferSolidSurfaceUnderConstraints() {
        assertFalse(MaterialPolicy.allowsBlur(37, false, false, 0.5f));
        assertFalse(MaterialPolicy.allowsBlur(37, false, false, 1f));
        assertFalse(MaterialPolicy.allowsBlur(37, true, false, 0f));
        assertFalse(MaterialPolicy.allowsBlur(37, false, true, 0f));
    }
}
