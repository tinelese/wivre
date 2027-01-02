package io.github.tinelese.wivre;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResult;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Separate write-only ports share one picker. Only the backup page can also
// select an input document. No script gets a native URI or a file system API.
final class BackupDocuments {
    private final ComponentActivity activity;
    private final ActivityResultLauncher<Intent> picker;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView view;
    private String base;
    private boolean picking;
    private ValueCallback<Uri[]> selection;
    private Transfer active;

    BackupDocuments(ComponentActivity owner) {
        activity = owner;
        picker = owner.registerForActivityResult(
                new ActivityResultContracts.StartActivityForResult(), this::picked);
    }

    void attach(WebView target, String gateway) {
        detach();
        view = target;
        base = gateway;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        Uri uri = Uri.parse(base);
        String origin = uri.getScheme() + "://" + uri.getEncodedAuthority();
        for (JsonDocument kind : JsonDocument.values()) {
            try {
                WebViewCompat.addWebMessageListener(target, kind.port, Collections.singleton(origin),
                        (source, message, sourceOrigin, isMainFrame, reply) -> {
                            if (source != view || !isMainFrame || message.getType() != WebMessageCompat.TYPE_STRING) return;
                            receive(kind, message.getData(), reply);
                        });
            } catch (IllegalArgumentException | UnsupportedOperationException unsupported) {
                // Older providers may not support this origin. The page offers the browser instead.
            }
        }
    }

    private boolean onPage(JsonDocument kind) {
        return view != null && !activity.isFinishing() && !activity.isDestroyed()
                && kind.allows(base, view.getUrl());
    }

    boolean open(WebView target, ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (target != view || !onPage(JsonDocument.BACKUP) || picking || active != null
                || params.getMode() != WebChromeClient.FileChooserParams.MODE_OPEN) return false;
        selection = callback;
        launch(new Intent(Intent.ACTION_OPEN_DOCUMENT));
        return true;
    }

    private void launch(Intent intent) {
        picking = true;
        try {
            picker.launch(intent.setType("application/json").addCategory(Intent.CATEGORY_OPENABLE));
        } catch (RuntimeException unavailable) {
            picking = false;
            finishPending("failed");
        }
    }

    private void picked(ActivityResult result) {
        picking = false;
        if (active == null && selection == null) return;
        boolean onSourcePage = active == null ? onPage(JsonDocument.BACKUP) : active.onSourcePage();
        if (!onSourcePage || result.getResultCode() != Activity.RESULT_OK) {
            finishPending("cancelled");
            return;
        }
        Intent data = result.getData();
        Uri uri = data == null ? null : data.getData();
        if (uri == null || !ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())
                || !DocumentsContract.isDocumentUri(activity, uri)) {
            finishPending("failed");
            return;
        }
        if (selection != null) {
            ValueCallback<Uri[]> callback = selection;
            selection = null;
            callback.onReceiveValue(new Uri[]{uri});
        } else if (active != null) {
            Transfer task = active;
            task.destination = uri;
            task.perform(() -> task.stream = new BackupStream(
                    activity.getContentResolver().openOutputStream(uri, "wt"), task.chars), false);
        }
    }

    private void receive(JsonDocument kind, String payload, JavaScriptReplyProxy reply) {
        // A 21-character nanoid separates replies from previous saves in this document.
        if (payload == null || payload.length() < 23 || payload.charAt(21) != ':') return;
        String id = payload.substring(0, 22);
        char op = payload.charAt(22);
        if (op == 'B') {
            if (active != null || picking || payload.length() > 33 || !onPage(kind)) {
                respond(reply, id + "failed");
                return;
            }
            int chars = kind.length(payload.substring(23));
            if (chars <= 0) {
                respond(reply, id + "failed");
                return;
            }
            active = new Transfer(kind, id, chars, reply);
            launch(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .putExtra(Intent.EXTRA_TITLE, kind.title(System.currentTimeMillis())));
            return;
        }
        Transfer task = active;
        if (task == null || task.kind != kind || !task.id.equals(id)) return;
        if (!task.onSourcePage() || op == 'X') {
            finishPending("cancelled");
        } else if (task.busy || picking || task.destination == null) {
            finishPending("failed");
        } else if (op == 'D' && payload.length() <= 23 + BackupStream.MAX_CHARS) {
            task.perform(() -> task.stream.append(payload.substring(23)), false);
        } else if (op == 'E' && payload.length() == 23) {
            task.perform(() -> {
                task.stream.close();
                try (InputStream input = activity.getContentResolver().openInputStream(task.destination)) {
                    task.stream.verify(input);
                }
            }, true);
        } else {
            finishPending("failed");
        }
    }

    private interface FileOperation {
        void run() throws IOException;
    }

    private final class Transfer {
        final JsonDocument kind;
        final String sourcePage;
        final String id;
        final int chars;
        final JavaScriptReplyProxy reply;
        final ExecutorService io = Executors.newSingleThreadExecutor();
        Uri destination;
        BackupStream stream;
        boolean busy;
        final Runnable idle = () -> { if (active == this) finishPending("failed"); };

        Transfer(JsonDocument kind, String id, int chars, JavaScriptReplyProxy reply) {
            this.kind = kind;
            this.sourcePage = view.getUrl();
            this.id = id;
            this.chars = chars;
            this.reply = reply;
        }

        boolean onSourcePage() {
            return onPage(kind) && (kind == JsonDocument.BACKUP || sourcePage.equals(view.getUrl()));
        }

        void perform(FileOperation action, boolean last) {
            busy = true;
            main.removeCallbacks(idle);
            io.execute(() -> {
                try {
                    action.run();
                } catch (IOException | RuntimeException failed) {
                    main.post(() -> { if (active == this) finishPending("failed"); });
                    return;
                }
                main.post(() -> {
                    if (active != this) return;
                    busy = false;
                    if (!onSourcePage()) finishPending("cancelled");
                    else if (last) finishPending("saved");
                    else {
                        main.postDelayed(idle, 90_000);
                        respond(reply, id + "next");
                    }
                });
            });
        }

        void finish(String result) {
            main.removeCallbacks(idle);
            io.execute(() -> {
                if (stream != null) {
                    try { stream.close(); } catch (IOException ignored) {}
                }
            });
            io.shutdown();
            respond(reply, id + result);
        }
    }

    private static void respond(JavaScriptReplyProxy reply, String value) {
        try {
            reply.postMessage(value);
        } catch (RuntimeException disposed) {
            // A navigation can destroy the document while the picker is open.
        }
    }

    private void finishPending(String status) {
        if (selection != null) {
            ValueCallback<Uri[]> callback = selection;
            selection = null;
            callback.onReceiveValue(null);
        }
        if (active != null) {
            Transfer task = active;
            active = null;
            task.finish(status);
        }
    }

    void navigated(WebView target) {
        if (target == view) finishPending("cancelled");
    }

    void detach() {
        view = null;
        finishPending("cancelled");
        // Keep an outstanding picker reserved until its result is consumed.
    }
}
