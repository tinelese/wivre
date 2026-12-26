package io.github.tinelese.wivre;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import org.junit.Test;

public final class MaterialPolicyTest {
    @Test public void largeTextUsesAnOpaqueSurface() {
        assertFalse(MaterialPolicy.prefersOpaqueText(1f));
        assertFalse(MaterialPolicy.prefersOpaqueText(1.4f));
        assertTrue(MaterialPolicy.prefersOpaqueText(1.5f));
        assertTrue(MaterialPolicy.prefersOpaqueText(2f));
    }

    @Test public void platformGates() {
        assertFalse(MaterialPolicy.allowsBlur(30, true, false, false, 0f, false));
        assertTrue(MaterialPolicy.allowsBlur(31, true, false, false, 0f, false));
        assertTrue(MaterialPolicy.allowsBlur(37, true, false, false, -1f, false));
        assertFalse(MaterialPolicy.allowsBlur(37, false, false, false, 0f, false));
    }

    @Test public void preferSolidSurfaceUnderConstraints() {
        assertFalse(MaterialPolicy.allowsBlur(34, true, false, false, 0.5f, false));
        assertFalse(MaterialPolicy.allowsBlur(37, true, false, false, 1f, false));
        assertFalse(MaterialPolicy.allowsBlur(36, true, false, false, 0f, true));
        assertFalse(MaterialPolicy.allowsBlur(37, true, true, false, 0f, false));
        assertFalse(MaterialPolicy.allowsBlur(37, true, false, true, 0f, false));
    }

    @Test public void reenableOnlyAfterEveryConstraintClears() {
        assertTrue(MaterialPolicy.allowsBlur(37, true, false, false, 0f, false));
        assertFalse(MaterialPolicy.allowsBlur(37, true, true, false, 0f, true));
        assertFalse(MaterialPolicy.allowsBlur(37, true, false, false, 0f, true));
        assertTrue(MaterialPolicy.allowsBlur(37, true, false, false, 0f, false));
    }
}
