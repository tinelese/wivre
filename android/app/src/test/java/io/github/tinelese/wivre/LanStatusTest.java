package io.github.tinelese.wivre;

import static org.junit.Assert.*;

import org.junit.Test;

public final class LanStatusTest {
    @Test public void onlyAConfirmedListenerPublishesAnActiveAddress() {
        String link = "192.168.1.10/24";
        assertEquals(LanStatus.ON, LanStatus.completed(LanStatus.ON, link, "http://192.168.1.10:18090/v1"));
        assertEquals(LanStatus.LISTENER, LanStatus.completed(LanStatus.ON, link, "failed"));
        for (String response : new String[]{null, "", "unexpected", "http:///v1", "http://192.168.1.99:18090/v1",
                "http://192.168.1.10:8090/v1", "http://192.168.1.10:18090/admin"}) {
            assertEquals(LanStatus.UNCONFIRMED, LanStatus.completed(LanStatus.ON, link, response));
        }
        assertEquals("off", LanStatus.OFF.phase);
        assertEquals("on", LanStatus.ON.phase);
        assertFalse(LanStatus.ON.busy());
        assertTrue(LanStatus.ON.needsStop());
    }

    @Test public void deniedPermissionAndNetworkErrorsOfferRetry() {
        for (LanStatus error : new LanStatus[]{LanStatus.PERMISSION, LanStatus.NETWORK, LanStatus.VPN,
                LanStatus.ADDRESS, LanStatus.LISTENER, LanStatus.SERVICE}) {
            assertEquals("failed", error.phase);
            assertFalse(error.busy());
            assertFalse(error.mayBeShared());
            assertFalse(error.needsStop());
        }
    }

    @Test public void networkLossRemainsDistinctFromAnExplicitStop() {
        assertEquals(LanStatus.OFF, LanStatus.completed(LanStatus.OFF, "", ""));
        assertEquals(LanStatus.INTERRUPTED, LanStatus.completed(LanStatus.INTERRUPTED, "", ""));
        assertEquals("interrupted", LanStatus.INTERRUPTED.phase);
        assertFalse(LanStatus.INTERRUPTED.needsStop());
        assertFalse(LanStatus.INTERRUPTED.busy());
        for (LanStatus target : new LanStatus[]{LanStatus.OFF, LanStatus.INTERRUPTED}) {
            for (String response : new String[]{null, "failed", "http://192.168.1.10:18090/v1"}) {
                LanStatus result = LanStatus.completed(target, "", response);
                assertEquals(LanStatus.UNCONFIRMED, result);
                assertTrue(result.needsStop());
                assertFalse(result.busy());
            }
        }
    }

    @Test public void pendingChangesBlockDoubleTapsAndDoNotReportOff() {
        assertEquals(LanStatus.STARTING, LanStatus.OFF.pending(true));
        assertEquals(LanStatus.STOPPING, LanStatus.ON.pending(false));
        for (LanStatus initial : new LanStatus[]{LanStatus.STARTING, LanStatus.UNCONFIRMED}) {
            LanStatus pending = initial.pending(false);
            assertTrue(pending.busy());
            assertFalse(pending.reportedOn());
            assertEquals("interrupted", pending.phase);
        }
        assertEquals("starting", LanStatus.STARTING.phase);
        assertEquals("on", LanStatus.STOPPING.phase);
        assertTrue(LanStatus.STARTING.busy());
        assertTrue(LanStatus.STOPPING.busy());
        assertTrue(LanStatus.STARTING.mayBeShared());
        assertTrue(LanStatus.STOPPING.mayBeShared());
    }
}
