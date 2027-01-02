package io.github.tinelese.wivre;

import android.app.Activity;
import android.content.ClipData;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.widget.Toast;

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
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

// Separate write-only ports share one picker. The backup and channels pages
// can select one input document. No script gets a native URI or a file system API.
final class BackupDocuments {
    private final ComponentActivity activity;
    private final Executor metadata;
    private final ActivityResultLauncher<Intent> picker;
    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView view;
    private String base;
    private boolean picking;
    private Selection selection;
    private Transfer active;

    BackupDocuments(ComponentActivity owner, Executor metadata) {
        activity = owner;
        this.metadata = metadata;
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

    boolean busy() {
        return picking || active != null || selection != null;
    }

    boolean open(WebView target, ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        if (target != view || busy()
                || params.getMode() != WebChromeClient.FileChooserParams.MODE_OPEN) return false;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("application/json");
        if (onPage(JsonDocument.BACKUP)) {
            selection = new Selection(callback, null);
        } else if (onPage(JsonDocument.CHANNEL_TRANSFER) && !params.isCaptureEnabled()) {
            if (Build.VERSION.SDK_INT >= 37 &&
                    params.getPermissionMode() != WebChromeClient.FileChooserParams.PERMISSION_MODE_READ) return false;
            String[] types = ChannelDocument.types(params.getAcceptTypes());
            if (types.length == 0) return false;
            if (types.length > 1) intent.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, types);
            else intent.setType(types[0]);
            selection = new Selection(callback, types);
        } else return false;
        launch(intent);
        return true;
    }

    private final class Selection {
        final ValueCallback<Uri[]> callback;
        final String[] channelTypes;
        final String sourcePage;

        Selection(ValueCallback<Uri[]> callback, String[] channelTypes) {
            this.callback = callback;
            this.channelTypes = channelTypes;
            this.sourcePage = view.getUrl();
        }

        boolean onSourcePage() {
            if (channelTypes == null) return onPage(JsonDocument.BACKUP);
            return onPage(JsonDocument.CHANNEL_TRANSFER) && sourcePage.equals(view.getUrl());
        }

        void finish(Uri uri) {
            if (selection != this) return;
            selection = null;
            callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
        }

        void fail() {
            if (selection == this && channelTypes != null && onSourcePage()) {
                Toast.makeText(activity, R.string.channel_document_error, Toast.LENGTH_LONG).show();
            }
            finish(null);
        }

        void validateChannel(Uri uri) {
            metadata.execute(() -> {
                boolean allowed = false;
                ContentResolver resolver = activity.getContentResolver();
                try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
                    if (cursor != null && cursor.moveToFirst()) {
                        allowed = ChannelDocument.accepts(channelTypes, resolver.getType(uri), cursor.getString(0));
                    }
                } catch (RuntimeException unavailable) {
                    // A provider may revoke access before the user returns.
                }
                Uri selected = allowed ? uri : null;
                main.post(() -> {
                    if (selection != this) return;
                    if (selected == null) fail();
                    else finish(onSourcePage() ? selected : null);
                });
            });
        }
    }

    private void launch(Intent intent) {
        picking = true;
        try {
            picker.launch(intent.addCategory(Intent.CATEGORY_OPENABLE));
        } catch (RuntimeException unavailable) {
            picking = false;
            finishPending("failed");
        }
    }

    private void picked(ActivityResult result) {
        picking = false;
        if (active == null && selection == null) return;
        boolean onSourcePage = active == null ? selection.onSourcePage() : active.onSourcePage();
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
            ClipData clip = data.getClipData();
            if (selection.channelTypes == null) selection.finish(uri);
            else if (clip != null && (clip.getItemCount() != 1 || !uri.equals(clip.getItemAt(0).getUri()))) selection.fail();
            else selection.validateChannel(uri);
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
            if (busy() || payload.length() > 33 || !onPage(kind)) {
                respond(reply, id + "failed");
                return;
            }
            int chars = kind.length(payload.substring(23));
            if (chars <= 0) {
                respond(reply, id + "failed");
                return;
            }
            active = new Transfer(kind, id, chars, reply);
            launch(new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json")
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
            if ("failed".equals(status)) selection.fail();
            else selection.finish(null);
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
