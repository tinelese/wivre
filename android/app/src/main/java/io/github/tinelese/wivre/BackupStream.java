package io.github.tinelese.wivre;

import java.io.Closeable;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

// The exporter sends one bounded UTF-16 slice at a time. Keep a single encoder
// and check the provider's actual bytes after closing the output descriptor.
final class BackupStream implements Closeable {
    static final int MAX_CHARS = 32 * 1024;
    private final MessageDigest checksum = sha256();
    private final Writer writer;
    private int remaining;
    private boolean closed;
    private boolean complete;

    BackupStream(OutputStream output, int chars) throws IOException {
        if (output == null || chars <= 0) throw new IOException("No backup output");
        writer = new OutputStreamWriter(new DigestOutputStream(output, checksum),
                StandardCharsets.UTF_8.newEncoder());
        remaining = chars;
    }

    void append(String chunk) throws IOException {
        if (closed || chunk.isEmpty() || chunk.length() > MAX_CHARS || chunk.length() > remaining) {
            throw new IOException("Unexpected backup chunk");
        }
        writer.write(chunk);
        remaining -= chunk.length();
    }

    @Override public void close() throws IOException {
        if (!closed) {
            closed = true;
            writer.close();
            complete = remaining == 0;
        }
    }

    void verify(InputStream source) throws IOException {
        if (!complete || source == null) throw new IOException("Incomplete backup");
        MessageDigest readback = sha256();
        byte[] buf = new byte[32 * 1024];
        for (int size; (size = source.read(buf)) != -1;) {
            readback.update(buf, 0, size);
        }
        if (!MessageDigest.isEqual(checksum.digest(), readback.digest())) {
            throw new IOException("Backup verification failed");
        }
    }

    private static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException impossible) {
            throw new AssertionError(impossible);
        }
    }
}
