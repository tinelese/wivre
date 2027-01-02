package io.github.tinelese.wivre;

import android.app.Activity;
import android.content.Intent;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.widget.Toast;

import java.util.UUID;

/** A transient browser entry. The main task receives a one-use ticket only. */
public final class ChannelImportActivity extends Activity {
    private static final String PREVIEW = "io.github.tinelese.wivre.PREVIEW_CHANNELS";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static String ticket;
    private static String document;
    private static final Runnable expire = () -> {
        ticket = null;
        document = null;
    };

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        Intent source = getIntent();
        setIntent(new Intent());
        try {
            if (state != null || !Intent.ACTION_VIEW.equals(source.getAction())
                    || source.getType() != null || source.getClipData() != null || source.getSelector() != null
                    || source.hasExtra(Intent.EXTRA_STREAM) || source.hasExtra(Intent.EXTRA_INTENT)
                    || source.hasExtra("file") || source.hasExtra("action") || source.hasExtra("code") || source.hasExtra("key")
                    || (source.getFlags() & (Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY |
                    Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION)) != 0) return;
            String payload = ChannelImportLink.validate(source.getDataString());
            if (payload == null) {
                Toast.makeText(this, R.string.channel_link_invalid, Toast.LENGTH_LONG).show();
                return;
            }
            if (document != null) {
                Toast.makeText(this, R.string.channel_link_retry, Toast.LENGTH_LONG).show();
                return;
            }
            MAIN.removeCallbacks(expire);
            ticket = UUID.randomUUID().toString();
            document = payload;
            MAIN.postDelayed(expire, 15_000);
            startActivity(new Intent(this, MainActivity.class).setAction(PREVIEW).putExtra("ticket", ticket)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP));
        } catch (RuntimeException invalid) {
            MAIN.removeCallbacks(expire);
            expire.run();
            Toast.makeText(this, R.string.channel_link_invalid, Toast.LENGTH_LONG).show();
        } finally {
            source.setData(null);
            finish();
        }
    }

    static String take(Intent intent) {
        if (ticket == null || intent == null || !PREVIEW.equals(intent.getAction())) return null;
        try {
            if (!ticket.equals(intent.getStringExtra("ticket"))) return null;
        } catch (RuntimeException invalid) {
            return null;
        }
        String payload = document;
        MAIN.removeCallbacks(expire);
        expire.run();
        return payload;
    }
}
