package io.github.tinelese.wivre;

import static org.junit.Assert.*;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

public final class BackupStreamTest {
    @Test public void verifiedAfterCloseWithUnicodeAcrossChunkBoundary() throws Exception {
        String text = "{\"note\":\"山🦊\\né\"}";
        ByteArrayOutputStream file = new ByteArrayOutputStream();
        BackupStream writer = new BackupStream(file, text.length());
        int split = text.indexOf("🦊") + 1;
        writer.append(text.substring(0, split));
        writer.append(text.substring(split));
        assertThrows(IOException.class, () -> writer.verify(new ByteArrayInputStream(file.toByteArray())));
        writer.close();
        assertArrayEquals(text.getBytes(StandardCharsets.UTF_8), file.toByteArray());
        writer.verify(new ByteArrayInputStream(file.toByteArray()));
    }

    @Test public void aTruncatedOrModifiedFileIsNotReportedAsSaved() throws Exception {
        for (String result : new String[]{"{", "{ ", "{} "}) {
            BackupStream writer = new BackupStream(new ByteArrayOutputStream(), 2);
            writer.append("{}");
            writer.close();
            assertThrows(IOException.class, () ->
                    writer.verify(new ByteArrayInputStream(result.getBytes(StandardCharsets.UTF_8))));
        }
    }

    @Test public void shortTransferAndOversizedChunksFail() throws Exception {
        BackupStream writer = new BackupStream(new ByteArrayOutputStream(), 3);
        assertThrows(IOException.class, () -> writer.append("1234"));
        assertThrows(IOException.class, () -> writer.append(""));
        writer.append("{}");
        writer.close();
        assertThrows(IOException.class, () -> writer.append("!"));
        assertThrows(IOException.class, () -> writer.verify(new ByteArrayInputStream("{}".getBytes())));
        BackupStream large = new BackupStream(new ByteArrayOutputStream(), BackupStream.MAX_CHARS + 1);
        assertThrows(IOException.class, () -> large.append("a".repeat(BackupStream.MAX_CHARS + 1)));
        large.close();
    }

    @Test public void failureDuringCloseIsPropagated() throws Exception {
        BackupStream writer = new BackupStream(new OutputStream() {
            @Override public void write(int value) {}
            @Override public void close() throws IOException { throw new IOException("failed"); }
        }, 2);
        writer.append("{}");
        assertThrows(IOException.class, writer::close);
    }

    @Test public void onlyTheSelectedGatewaysBackupPageCanUseThePicker() {
        String local = GatewayUrl.DEVICE_URL;
        String base = "https://gateway.example:9443/studio/";
        assertTrue(GatewayUrl.isBackupPage(local, local + "system/operations?tab=backup"));
        assertTrue(GatewayUrl.isBackupPage(base, base + "system/operations?tab=backup&from=settings"));
        assertFalse(GatewayUrl.isBackupPage(base, "https://gateway.example/studio/system/operations?tab=backup"));
        assertFalse(GatewayUrl.isBackupPage(base, "https://gateway.example:9443/system/operations?tab=backup"));
        assertFalse(GatewayUrl.isBackupPage(local, local + "plugins/notes/pages/notes?tab=backup"));
        assertFalse(GatewayUrl.isBackupPage(local, local + "system/operations?tab=storage"));
        assertFalse(GatewayUrl.isBackupPage(local, null));
    }
}
