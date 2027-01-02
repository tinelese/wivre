package io.github.tinelese.wivre;

import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.os.IBinder;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;
import androidx.core.content.ContextCompat;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.LocaleList;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.view.Gravity;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.HttpAuthHandler;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.SafeBrowsingResponse;
import android.webkit.SslErrorHandler;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebStorage;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.webkit.Profile;
import androidx.webkit.ProfileStore;
import androidx.webkit.WebSettingsCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends ComponentActivity {
    private static final String PREFS = "wivre.instances";
    private static final String INSTANCES_KEY = "items_v1";
    private static final int MAX_INSTANCES = 8;
    private static final long PROFILE_CACHE_QUOTA = 16L * 1024L * 1024L;

    private final ArrayList<GatewayInstance> instances = new ArrayList<>();
    private final Map<String, Boolean> verified = new HashMap<>();
    private final ExecutorService probes = Executors.newFixedThreadPool(2);
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private WebView webView;
    private FrameLayout launchCover;
    private final Runnable revealWorkspace = () -> endLaunch(true);
    private final BackupDocuments backups = new BackupDocuments(this, probes);
    private AlertDialog importPrompt;
    private String channelPreview;
    private int previewGeneration = -1;
    private int previewRequest;
    private final Runnable tryPreview = this::deliverChannelPreview;
    private final Runnable expirePreview = () -> {
        clearChannelPreview();
        Toast.makeText(this, R.string.channel_link_retry, Toast.LENGTH_LONG).show();
    };
    private int gatewayState = GatewayService.OFF;
    private boolean watching;
    private Button gatewayButton;
    private Button stopCardButton;
    private Button notifyButton;
    private SharingPanel sharingCard;
    private SharingPanel sharingPanel;
    private String sharedURL;
    private LanStatus lan = LanStatus.OFF;
    private boolean permissionPending;
    private boolean sharingDisconnected;
    private final Runnable sharingDeadline = this::sharingTimedOut;
    private AlertDialog sharingDialog;
    private final androidx.activity.result.ActivityResultLauncher<String> localPermission =
            registerForActivityResult(new androidx.activity.result.contract.ActivityResultContracts.RequestPermission(), granted -> {
                if (!permissionPending) return;
                permissionPending = false;
                if (gatewayState != GatewayService.RUNNING) return;
                if (granted) setSharing(true);
                else showSharingError(LanStatus.PERMISSION);
            });
    private TextView gatewayInfo;
    private final Messenger replies = new Messenger(new Handler(Looper.getMainLooper(), this::onGatewayMessage));
    private final ServiceConnection connection = new ServiceConnection() {
        @Override public void onServiceConnected(ComponentName name, IBinder binder) {
            Message watch = Message.obtain(null, GatewayService.WATCH);
            watch.replyTo = replies;
            try {
                new Messenger(binder).send(watch);
            } catch (RemoteException ignored) {
                gatewayDisconnected();
            }
        }

        @Override public void onServiceDisconnected(ComponentName name) {
            gatewayDisconnected();
        }
    };

    private void gatewayDisconnected() {
        sharingDisconnected = lan.mayBeShared();
        updateGateway(GatewayService.OFF);
    }

    private boolean onGatewayMessage(Message message) {
        if (isFinishing() || isDestroyed()) return true;
        if (message.what == GatewayService.STATE) {
            LanStatus reported = LanStatus.values()[message.arg2];
            if (!permissionPending || message.arg1 != GatewayService.RUNNING || reported.mayBeShared()) {
                permissionPending = false;
                if (lan.stopping() && reported == LanStatus.OFF) dismissSharing();
                setLanStatus(reported, message.getData().getString("result"));
            }
            updateGateway(message.arg1);
        } else if (message.what == GatewayService.ENTRY && message.arg1 == generation) {
            String entry = message.getData().getString("result");
            if (GatewayUrl.isDeviceEntry(entry)) {
                if (channelPreview != null && "/sign-in".equals(entry)) expirePreview.run();
                updateGateway(GatewayService.RUNNING);
                GatewayInstance local = new GatewayInstance("device", getString(R.string.device_label), GatewayUrl.DEVICE_URL);
                openWebView(local, GatewayUrl.DEVICE_URL + entry.substring(1));
            } else {
                updateGateway(GatewayService.OFF);
                int reason = "busy".equals(entry) ? R.string.device_busy :
                        "runtime".equals(entry) ? R.string.device_unsupported :
                        "storage".equals(entry) ? R.string.device_storage : R.string.device_failed;
                showGlassDialog(new AlertDialog.Builder(this).setTitle(R.string.device_label)
                        .setMessage(reason).setPositiveButton(android.R.string.ok, null).create());
            }
        }
        return true;
    }

    private void startGateway() {
        if (launchCover != null) return;
        beginLaunch();
        updateGateway(GatewayService.STARTING);
        Intent open = new Intent(this, GatewayService.class).setAction(GatewayService.OPEN)
                .putExtra("reply", replies)
                .putExtra("request", ++generation)
                .putExtra("language", getResources().getConfiguration().getLocales().get(0).getLanguage());
        try {
            ContextCompat.startForegroundService(this, open);
        } catch (IllegalStateException | SecurityException error) {
            updateGateway(GatewayService.OFF);
            Toast.makeText(this, R.string.device_failed, Toast.LENGTH_LONG).show();
        }
    }

    private void stopGateway() {
        generation++;
        updateGateway(GatewayService.STOPPING);
        try {
            startService(new Intent(this, GatewayService.class).setAction(GatewayService.STOP).putExtra("reply", replies));
        } catch (IllegalStateException | SecurityException error) {
            updateGateway(GatewayService.RUNNING);
            Toast.makeText(this, R.string.device_stop_failed, Toast.LENGTH_LONG).show();
        }
    }

    private boolean usingDevice() {
        return activeInstance != null && GatewayUrl.DEVICE_URL.equals(activeInstance.url);
    }

    private static boolean animateLaunch() {
        return Build.VERSION.SDK_INT >= 26 && android.animation.ValueAnimator.areAnimatorsEnabled();
    }

    // Keep the same native surface through service startup and the single-use
    // login redirect. The first visible workspace frame fades in underneath.
    private void beginLaunch() {
        FrameLayout cover = new FrameLayout(this);
        cover.setBackgroundColor(colorBackground);
        cover.setClickable(true);
        cover.setFocusableInTouchMode(true);
        cover.addView(new GatewayLayout.Ridge(this));
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        content.setPadding(dp(24), dp(12), dp(24), dp(12));
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.wivre_foreground);
        content.addView(mark, new LinearLayout.LayoutParams(dp(68), dp(68)));
        TextView status = label(getString(R.string.device_starting), 17, colorForeground, true);
        status.setGravity(Gravity.CENTER);
        status.setPadding(0, dp(18), 0, dp(14));
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        content.addView(status, matchWrap());
        cover.addView(content);
        launchCover = cover;
        workspaceBack.setEnabled(true);
        addContentView(cover, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        cover.requestFocus();
        if (animateLaunch()) {
            ProgressBar bar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
            bar.setIndeterminate(true);
            bar.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(colorAccent));
            content.addView(bar, new LinearLayout.LayoutParams(dp(180), dp(6)));
            cover.setAlpha(0f);
            cover.animate().alpha(1f).setDuration(180).start();
            content.setTranslationY(dp(10));
            content.animate().translationY(0).setDuration(230)
                    .setInterpolator(new android.view.animation.DecelerateInterpolator()).start();
        }
    }

    private void endLaunch(boolean fade) {
        mainHandler.removeCallbacks(revealWorkspace);
        FrameLayout cover = launchCover;
        if (cover == null) return;
        launchCover = null;
        workspaceBack.setEnabled(webView != null);
        cover.animate().cancel();
        WebView revealed = fade ? webView : null;
        int current = generation;
        Runnable remove = () -> {
            if (cover.getParent() instanceof ViewGroup) ((ViewGroup) cover.getParent()).removeView(cover);
            if (revealed == null || revealed != webView) return;
            // The page can finish while the native launch surface still owns focus.
            // Reconnect to the actual workspace after the cover is gone, including
            // the reduced-motion path. Never move an existing accessibility focus.
            revealed.postOnAnimation(() -> {
                if (revealed != webView || generation != current || launchCover != null
                        || isFinishing() || isDestroyed() || !revealed.isAttachedToWindow() || !revealed.isShown()) return;
                if (revealed.hasWindowFocus() && getCurrentFocus() == null) revealed.requestFocus();
                revealed.invalidate();
                revealed.sendAccessibilityEvent(AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED);
            });
        };
        if (fade && animateLaunch()) {
            cover.animate().alpha(0f).setDuration(200).withEndAction(remove).start();
        } else remove.run();
    }

    private void updateGateway(int state) {
        gatewayState = state;
        if (importPrompt != null && importPrompt.isShowing()) {
            importPrompt.getButton(AlertDialog.BUTTON_POSITIVE).setText(
                    state == GatewayService.RUNNING ? R.string.channel_link_preview : R.string.device_start);
        }
        if (previewGeneration >= 0 && (state == GatewayService.OFF || state == GatewayService.STOPPING)) {
            clearChannelPreview();
        }
        if (state == GatewayService.OFF || state == GatewayService.STOPPING) endLaunch(false);
        if (state == GatewayService.OFF) {
            permissionPending = false;
            setLanStatus(LanStatus.OFF, null);
        } else sharingDisconnected = false;
        if (state == GatewayService.OFF && usingDevice()) {
            showInstances(false);
            return;
        }
        if (state != GatewayService.RUNNING) dismissSharing();
        else if (sharingDialog != null && sharingDialog.isShowing()) sharingPanel.refresh();
        publishSharing();
        if (gatewayButton == null) return;
        boolean running = state == GatewayService.RUNNING;
        gatewayInfo.setText(running ? R.string.device_running :
                sharingDisconnected ? R.string.lan_disconnected : R.string.device_help);
        sharingCard.setVisibility(running ? View.VISIBLE : View.GONE);
        if (running) sharingCard.refresh();
        gatewayButton.setText(running ? R.string.device_open : state == GatewayService.STARTING ?
                R.string.device_starting : state == GatewayService.STOPPING ? R.string.device_stopping : R.string.device_start);
        gatewayButton.setEnabled((running && !lan.busy()) || state == GatewayService.OFF);
        stopCardButton.setVisibility(running ? View.VISIBLE : View.GONE);
        notifyButton.setVisibility(running && Build.VERSION.SDK_INT >= 33 &&
                checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED ?
                View.VISIBLE : View.GONE);
    }

    private void setLanStatus(LanStatus status, String address) {
        mainHandler.removeCallbacks(sharingDeadline);
        lan = status;
        sharedURL = lan == LanStatus.ON ? address : null;
        if (lan.busy() && !permissionPending) mainHandler.postDelayed(sharingDeadline, 20_000);
    }

    private void sharingTimedOut() {
        if (lan.busy() && gatewayState == GatewayService.RUNNING) showSharingError(LanStatus.UNCONFIRMED);
    }

    private void showSharingError(LanStatus failure) {
        setLanStatus(failure, null);
        updateGateway(gatewayState);
    }

    private void setSharing(boolean enable) {
        if (gatewayState != GatewayService.RUNNING) return;
        if (!usingDevice()) dismissSharing();
        setLanStatus(lan.pending(enable), null);
        updateGateway(gatewayState);
        try {
            if (startService(new Intent(this, GatewayService.class).setAction(GatewayService.SHARE)
                    .putExtra("enabled", enable).putExtra("reply", replies)) != null) return;
        } catch (RuntimeException unavailable) {
            // The service did not acknowledge the change. Keep a recovery action visible.
        }
        showSharingError(enable ? LanStatus.SERVICE : LanStatus.UNCONFIRMED);
    }

    private boolean needsLocalPermission() {
        return Build.VERSION.SDK_INT >= 37 && checkSelfPermission(android.Manifest.permission.ACCESS_LOCAL_NETWORK)
                != PackageManager.PERMISSION_GRANTED;
    }

    private void requestSharing(boolean confirmed) {
        if (gatewayState != GatewayService.RUNNING || lan.busy()) return;
        if (lan.needsStop()) setSharing(false);
        else if (!confirmed) showSharing();
        else if (!needsLocalPermission()) setSharing(true);
        else {
            permissionPending = true;
            setLanStatus(LanStatus.STARTING, null);
            updateGateway(gatewayState);
            try {
                localPermission.launch(android.Manifest.permission.ACCESS_LOCAL_NETWORK);
            } catch (RuntimeException unavailable) {
                permissionPending = false;
                showSharingError(LanStatus.PERMISSION);
            }
        }
    }

    private void openPermissionSettings() {
        try {
            startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getPackageName(), null)));
        } catch (RuntimeException unavailable) {
            Toast.makeText(this, R.string.lan_permission, Toast.LENGTH_LONG).show();
        }
    }

    // Status only. The page gets no device address, method binding or API
    // for changing the listener. A tap opens a native confirmation dialog.
    private void publishSharing() {
        if (!usingDevice() || webView == null || !GatewayUrl.isDeviceWorkspace(webView.getUrl())) return;
        webView.evaluateJavascript("if (window.top === window && location.origin === 'http://127.0.0.1:18090') {"
                + "window.__WIVRE_LAN__ = " + lan.reportedOn() + ";"
                + "window.__WIVRE_LAN_STATE__ = '" + lan.phase + "';"
                + "window.dispatchEvent(new Event('wivre:lan'));}", null);
    }

    private void copyLANAddress() {
        if (sharedURL == null || lan != LanStatus.ON || gatewayState != GatewayService.RUNNING) return;
        ClipboardManager clipboard = getSystemService(ClipboardManager.class);
        if (clipboard == null) return;
        clipboard.setPrimaryClip(ClipData.newPlainText("Wivre API", sharedURL));
        // Android 13 and later show their own clipboard confirmation.
        if (Build.VERSION.SDK_INT < 33) {
            Toast.makeText(this, R.string.lan_copied, Toast.LENGTH_SHORT).show();
        }
    }

    private void dismissSharing() {
        if (sharingDialog != null) sharingDialog.dismiss();
        sharingDialog = null;
        sharingPanel = null;
    }

    private void showSharing() {
        if (gatewayState != GatewayService.RUNNING) return;
        dismissSharing();
        ScrollView scroll = new ScrollView(this);
        sharingPanel = new SharingPanel(true);
        sharingPanel.refresh();
        scroll.addView(sharingPanel, matchWrap());
        sharingDialog = new AlertDialog.Builder(this).setView(scroll).create();
        sharingDialog.setOnCancelListener(cancelled -> {
            if (cancelled == sharingDialog) dismissSharing();
        });
        showGlassDialog(sharingDialog);
    }

    // Keep one control layout for the instance card and the workspace dialog.
    // Each action owns a full row so an address or a large font can wrap.
    private final class SharingPanel extends LinearLayout {
        private final boolean dialog;
        private final TextView title = label(getString(R.string.lan_title), 19, colorForeground, true);
        private final TextView status = label("", 13, Color.WHITE, true);
        private final TextView detail = label("", 14, colorForeground, false);
        private final TextView notice = label(getString(R.string.lan_note), 14, colorSecondary, false);
        private final Button copy = actionButton("", false);
        private final Button settings = actionButton(getString(R.string.lan_settings), false);
        private final Button toggle = actionButton("", false);
        private final Button close = actionButton("", false);

        SharingPanel(boolean dialog) {
            super(MainActivity.this);
            this.dialog = dialog;
            setOrientation(VERTICAL);
            int inset = dp(dialog ? 22 : 12);
            setPadding(inset, inset, inset, inset);
            if (dialog) {
                ViewCompat.setAccessibilityHeading(title, true);
                addView(title, cardParams());
            }
            status.setPadding(dp(12), dp(6), dp(12), dp(6));
            status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            addView(status, new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
            detail.setLineSpacing(dp(3), 1f);
            detail.setPadding(0, dp(9), 0, 0);
            detail.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
            addView(detail, matchWrap());
            copy.setTextSize(13);
            copy.setTextColor(colorAccent);
            copy.setOnClickListener(ignored -> copyLANAddress());
            addRow(copy);
            if (dialog) {
                notice.setLineSpacing(dp(3), 1f);
                addRow(notice);
            }
            settings.setOnClickListener(ignored -> openPermissionSettings());
            addRow(settings);
            toggle.setOnClickListener(ignored -> requestSharing(dialog));
            addRow(toggle);
            if (dialog) {
                close.setOnClickListener(ignored -> dismissSharing());
                addRow(close);
            }
        }

        private void addRow(View child) {
            LinearLayout.LayoutParams params = matchWrap();
            params.topMargin = dp(10);
            addView(child, params);
        }

        void refresh() {
            boolean enabled = lan.reportedOn();
            boolean confirm = !lan.busy() && !lan.needsStop();
            int tone = enabled ? colorPrimaryButton : lan == LanStatus.OFF ? Color.BLACK
                    : lan.busy() ? Color.rgb(81, 80, 85) : Color.rgb(137, 77, 8);
            if (!dialog) {
                int tint = enabled ? colorAccent : colorForeground;
                setBackground(rounded(withAlpha(tint, dark ? 16 : 9), withAlpha(tint, dark ? 37 : 23), 17));
            }
            title.setVisibility(confirm ? VISIBLE : GONE);
            status.setBackground(rounded(tone, dark ? 0x66ffffff : Color.TRANSPARENT, 16));
            boolean settled = lan == LanStatus.ON || lan == LanStatus.OFF;
            status.setText(settled ? R.string.lan_label : lan.label);
            status.setContentDescription(settled ? getString(lan.label) : null);
            detail.setVisibility(lan.detail == 0 ? GONE : VISIBLE);
            detail.setText(lan.detail == 0 ? "" : getString(lan.detail));
            copy.setVisibility(lan == LanStatus.ON && sharedURL != null ? VISIBLE : GONE);
            copy.setText(sharedURL == null ? "" : getString(R.string.lan_copy, sharedURL));
            notice.setVisibility(confirm ? VISIBLE : GONE);
            settings.setVisibility(lan == LanStatus.PERMISSION && needsLocalPermission() ? VISIBLE : GONE);
            toggle.setEnabled(!lan.busy());
            toggle.setAlpha(lan.busy() ? 0.6f : 1f);
            toggle.setTextColor(enabled ? colorAccent : dark ? Color.WHITE : Color.BLACK);
            toggle.setText(lan.needsStop() || lan.stopping() ? R.string.lan_disable
                    : lan == LanStatus.OFF || lan == LanStatus.STARTING ? R.string.lan_enable : R.string.lan_retry);
            close.setText(confirm ? android.R.string.cancel : android.R.string.ok);
        }
    }

    private LinearLayout deviceCard() {
        LinearLayout card = glassCard();
        card.addView(choiceTitle(R.drawable.gateway_device, R.string.device_label), matchWrap());
        gatewayInfo = label("", 14, colorSecondary, false);
        gatewayInfo.setLineSpacing(dp(3), 1f);
        gatewayInfo.setPadding(0, dp(8), 0, dp(14));
        card.addView(gatewayInfo, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        gatewayButton = actionButton("", true);
        gatewayButton.setOnClickListener(view -> startGateway());
        card.addView(gatewayButton, matchWrap());
        gatewayInfo.setTextIsSelectable(true);
        sharingCard = new SharingPanel(false);
        LinearLayout.LayoutParams sharingLayout = cardParams();
        sharingLayout.topMargin = dp(12);
        card.addView(sharingCard, sharingLayout);
        stopCardButton = actionButton(getString(R.string.device_stop), false);
        stopCardButton.setOnClickListener(view -> stopGateway());
        card.addView(stopCardButton, cardParams());
        notifyButton = actionButton(getString(R.string.device_notify), false);
        notifyButton.setOnClickListener(view -> {
            if (Build.VERSION.SDK_INT >= 33) requestPermissions(new String[] {android.Manifest.permission.POST_NOTIFICATIONS}, 42);
        });
        card.addView(notifyButton, cardParams());
        updateGateway(gatewayState);
        return card;
    }

    private final OnBackPressedCallback workspaceBack = new OnBackPressedCallback(false) {
        @Override public void handleOnBackPressed() {
            navigateBack();
        }
    };
    private GatewayInstance activeInstance;
    private String lastLegacyProfileID;
    private int generation;
    private boolean dark;
    private int colorBackground;
    private int colorSurface;
    private int colorForeground;
    private int colorSecondary;
    private int colorAccent;
    private int colorPrimaryButton;
    private int colorBorder;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getOnBackPressedDispatcher().addCallback(this, workspaceBack);
        dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        updatePalette();
        lastLegacyProfileID = getSharedPreferences(PREFS, MODE_PRIVATE).getString("profile", null);
        loadInstances();
        // Observe an existing service without launching one on app/notification open.
        watching = bindService(new Intent(this, GatewayService.class), connection, 0);
        String document = ChannelImportActivity.take(getIntent());
        showInstances(document == null);
        if (document != null) requestChannelPreview(document);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String document = ChannelImportActivity.take(intent);
        if (document != null) requestChannelPreview(document);
    }

    private boolean previewBusy() {
        return launchCover != null || gatewayState == GatewayService.STARTING || gatewayState == GatewayService.STOPPING
                || permissionPending || backups.busy() || (sharingDialog != null && sharingDialog.isShowing());
    }

    private void requestChannelPreview(String document) {
        if (channelPreview != null || previewBusy()) {
            Toast.makeText(this, R.string.channel_link_retry, Toast.LENGTH_LONG).show();
            return;
        }
        // A web link must not bootstrap a new owner. The normal launch flow
        // still authenticates the existing device before the handoff.
        File database = new File(getNoBackupFilesDir(), "wivre.db");
        if (gatewayState != GatewayService.RUNNING && (!database.isFile() || database.length() == 0)) {
            showGlassDialog(new AlertDialog.Builder(this).setTitle(R.string.channel_link_title)
                    .setMessage(R.string.channel_link_setup).setPositiveButton(android.R.string.ok, null).create());
            return;
        }
        channelPreview = document;
        mainHandler.postDelayed(expirePreview, 120_000);
        importPrompt = new AlertDialog.Builder(this)
                .setTitle(R.string.channel_link_title)
                .setMessage(R.string.channel_link_note)
                .setNegativeButton(android.R.string.cancel, (ignored, which) -> clearChannelPreview())
                .setOnCancelListener(ignored -> clearChannelPreview())
                .setPositiveButton(gatewayState == GatewayService.RUNNING ? R.string.channel_link_preview : R.string.device_start,
                        (dialog, which) -> {
                            if (dialog != importPrompt || channelPreview == null) return;
                            importPrompt = null;
                            if (previewBusy()) {
                                expirePreview.run();
                                return;
                            }
                            boolean inDevice = usingDevice() && gatewayState == GatewayService.RUNNING;
                            if (!inDevice) {
                                // Leave the instance list under the launch cover so
                                // a failed launch or cancelled profile switch is safe.
                                if (webView != null) {
                                    String pending = channelPreview;
                                    showInstances(false);
                                    channelPreview = pending;
                                    mainHandler.postDelayed(expirePreview, 120_000);
                                }
                                startGateway();
                            }
                            if (gatewayState == GatewayService.OFF) {
                                clearChannelPreview();
                                showInstances(false);
                                return;
                            }
                            previewGeneration = generation;
                            if (inDevice) mainHandler.post(tryPreview);
                        }).create();
        showGlassDialog(importPrompt);
    }

    private void clearChannelPreview() {
        mainHandler.removeCallbacks(tryPreview);
        mainHandler.removeCallbacks(expirePreview);
        channelPreview = null;
        previewGeneration = -1;
        previewRequest++;
        if (importPrompt != null) importPrompt.dismiss();
        importPrompt = null;
    }

    // The device login redirects before React has mounted. Wait for the
    // authenticated workspace and the first-run identity choice. This probe
    // never contains the document and returns only a readiness flag.
    private void deliverChannelPreview() {
        mainHandler.removeCallbacks(tryPreview);
        WebView target = webView;
        int attempt = previewGeneration;
        int request = previewRequest;
        if (attempt < 0 || channelPreview == null || isFinishing() || isDestroyed()) return;
        if (attempt != generation || !usingDevice() || gatewayState != GatewayService.RUNNING
                || target == null || backups.busy()) {
            expirePreview.run();
            return;
        }
        if (!getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) return;
        String page = target.getUrl();
        if (!GatewayUrl.isDeviceWorkspace(page)) return;
        if (page.startsWith(GatewayUrl.DEVICE_URL + "sign-in")) {
            expirePreview.run();
            return;
        }
        target.evaluateJavascript("(function(){try{return window===window.top && location.origin==='http://127.0.0.1:18090'"
                + " && sessionStorage.getItem('wivre::device_session')==='1'"
                + " && !!document.querySelector('.wivre-shell[data-mode=personal],.wivre-shell[data-mode=team]');"
                + "}catch(e){return false;}})()", ready -> {
            if (request != previewRequest || target != webView || attempt != generation || attempt != previewGeneration
                    || channelPreview == null || !usingDevice() || gatewayState != GatewayService.RUNNING
                    || isFinishing() || isDestroyed()) return;
            if (!getLifecycle().getCurrentState().isAtLeast(androidx.lifecycle.Lifecycle.State.RESUMED)) return;
            if (!"true".equals(ready) || !page.equals(target.getUrl()) || !target.hasWindowFocus() || backups.busy()) {
                mainHandler.postDelayed(tryPreview, 500);
                return;
            }
            String destination = ChannelImportLink.destination(activeInstance.url, page, channelPreview);
            clearChannelPreview();
            if (destination != null) target.loadUrl(destination);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (lan == LanStatus.PERMISSION && !needsLocalPermission()) setLanStatus(LanStatus.OFF, null);
        updateGateway(gatewayState);
        if (webView != null) {
            webView.onResume();
            if (previewGeneration >= 0) mainHandler.post(tryPreview);
        }
    }

    @Override
    protected void onPause() {
        mainHandler.removeCallbacks(tryPreview);
        if (webView != null) {
            webView.onPause();
        }
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        clearChannelPreview();
        generation++;
        endLaunch(false);
        if (watching) unbindService(connection);
        probes.shutdownNow();
        mainHandler.removeCallbacksAndMessages(null);
        destroyWebView();
        super.onDestroy();
    }

    private void navigateBack() {
        if (launchCover != null) showInstances(false);
        else if (webView != null && webView.canGoBack()) webView.goBack();
        else showInstances();
    }

    private void updatePalette() {
        colorBackground = dark ? Color.rgb(14, 13, 16) : Color.rgb(247, 245, 243);
        colorSurface = dark ? Color.rgb(25, 24, 27) : Color.WHITE;
        colorForeground = dark ? Color.rgb(248, 244, 242) : Color.rgb(33, 25, 26);
        colorSecondary = dark ? Color.rgb(185, 174, 176) : Color.rgb(104, 88, 89);
        colorAccent = dark ? Color.rgb(255, 128, 107) : Color.rgb(181, 42, 29);
        colorPrimaryButton = dark ? Color.rgb(201, 49, 34) : colorAccent;
        colorBorder = dark ? Color.rgb(68, 59, 64) : Color.rgb(221, 213, 210);

        Window window = getWindow();
        window.setStatusBarColor(colorBackground);
        // Dark navigation icons are available from Android 8 onward.
        window.setNavigationBarColor(Build.VERSION.SDK_INT < 26 ? Color.BLACK : colorBackground);
        WindowCompat.setDecorFitsSystemWindows(window, false);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(window, window.getDecorView());
        controller.setAppearanceLightStatusBars(!dark);
        controller.setAppearanceLightNavigationBars(!dark);
        if (Build.VERSION.SDK_INT >= 29) {
            window.setNavigationBarContrastEnforced(false);
            window.setStatusBarContrastEnforced(false);
        }
    }

    private int dp(float value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private TextView label(String value, float size, int color, boolean bold) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextSize(size);
        view.setTextColor(color);
        view.setGravity(Gravity.CENTER_VERTICAL);
        view.setIncludeFontPadding(false);
        if (bold) {
            view.setTypeface(view.getTypeface(), android.graphics.Typeface.BOLD);
        }
        return view;
    }

    private GradientDrawable rounded(int fill, int stroke, float radius) {
        GradientDrawable drawable = new GradientDrawable();
        drawable.setColor(fill);
        drawable.setCornerRadius(dp(radius));
        if (stroke != Color.TRANSPARENT) {
            drawable.setStroke(dp(1), stroke);
        }
        return drawable;
    }

    private Button actionButton(String text, boolean primary) {
        Button button = new Button(this);
        button.setText(text);
        button.setAllCaps(false);
        button.setTextSize(14);
        button.setTypeface(button.getTypeface(), android.graphics.Typeface.BOLD);
        button.setMinHeight(dp(48));
        button.setMinWidth(dp(48));
        button.setPadding(dp(18), dp(10), dp(18), dp(10));
        button.setTextColor(primary ? Color.WHITE : colorForeground);
        GradientDrawable material = rounded(colorSurface, colorBorder, 14);
        if (primary) {
            material.setOrientation(GradientDrawable.Orientation.TL_BR);
            material.setColors(new int[] {colorPrimaryButton, Color.rgb(162, 32, 25)});
            material.setStroke(dp(1), 0x30ffffff);
        }
        int ripple = primary || dark ? 0x33ffffff : 0x1f000000;
        button.setBackground(new android.graphics.drawable.RippleDrawable(
                android.content.res.ColorStateList.valueOf(ripple), material,
                rounded(Color.WHITE, Color.TRANSPARENT, 14)));
        button.setElevation(dp(primary ? 3 : 0));
        return button;
    }

    private Button iconButton(String symbol, int size, String description, boolean primary) {
        Button button = actionButton(symbol, primary);
        // The glyph is an icon. The accessible name follows the user's language.
        button.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP, size);
        button.setGravity(Gravity.CENTER);
        button.setPadding(0, 0, 0, 0);
        button.setSingleLine(true);
        button.setContentDescription(description);
        return button;
    }

    private LinearLayout glassCard() {
        LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable surface = rounded(colorSurface, withAlpha(colorBorder, 210), 22);
        if (!MaterialPolicy.prefersOpaqueText(getResources().getConfiguration().fontScale)) {
            surface.setOrientation(GradientDrawable.Orientation.TL_BR);
            surface.setColors(new int[] {dark ? 0xed2c272c : 0xfaffffff, withAlpha(colorSurface, 209)});
            surface.setStroke(dp(1), dark ? 0x35ffffff : 0xeaffffff);
        }
        card.setBackground(surface);
        card.setElevation(dp(2));
        card.setPadding(dp(18), dp(17), dp(18), dp(17));
        return card;
    }

    private int withAlpha(int color, int alpha) {
        return Color.argb(alpha, Color.red(color), Color.green(color), Color.blue(color));
    }

    private void applyInsets(View root) {
        final int left = dp(18);
        final int right = dp(18);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, windowInsets) -> {
            Insets insets = windowInsets.getInsets(
                    WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(left + insets.left, insets.top + dp(10), right + insets.right, insets.bottom + dp(10));
            return windowInsets;
        });
        ViewCompat.requestApplyInsets(root);
    }

    private LinearLayout choiceTitle(int symbol, int title) {
        LinearLayout row = new LinearLayout(this);
        row.setGravity(Gravity.CENTER_VERTICAL);
        ImageView icon = new ImageView(this);
        icon.setImageResource(symbol);
        icon.setColorFilter(colorAccent);
        icon.setBackground(rounded(withAlpha(colorAccent, 24), withAlpha(colorAccent, 42), 13));
        icon.setPadding(dp(9), dp(9), dp(9), dp(9));
        row.addView(icon, new LinearLayout.LayoutParams(dp(40), dp(40)));
        TextView heading = label(getString(title), 18, colorForeground, true);
        heading.setPaddingRelative(dp(12), 0, 0, 0);
        ViewCompat.setAccessibilityHeading(heading, true);
        row.addView(heading, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        return row;
    }

    private LinearLayout addCard() {
        LinearLayout card = glassCard();
        card.addView(choiceTitle(R.drawable.gateway_remote, R.string.remote_label), matchWrap());
        TextView hint = label(getString(R.string.remote_help), 14, colorSecondary, false);
        hint.setLineSpacing(dp(3), 1f);
        hint.setPadding(0, dp(8), 0, dp(14));
        card.addView(hint, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        Button add = actionButton(getString(R.string.add_address), true);
        add.setOnClickListener(view -> editInstance(null));
        card.addView(add, matchWrap());
        return card;
    }

    private void showInstances() {
        showInstances(true);
    }

    private void showInstances(boolean checkGateways) {
        clearChannelPreview();
        endLaunch(false);
        destroyWebView();
        generation++;
        activeInstance = null;

        FrameLayout page = new FrameLayout(this);
        page.setBackgroundColor(colorBackground);
        page.addView(new GatewayLayout.Ridge(this), new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        ScrollView scroll = new ScrollView(this);
        applyInsets(scroll);
        scroll.setFillViewport(true);
        scroll.setClipToPadding(false);
        scroll.setVerticalScrollBarEnabled(false);
        GatewayLayout.Column list = new GatewayLayout.Column(this);
        list.setGravity(instances.isEmpty() ? Gravity.CENTER_VERTICAL : Gravity.TOP);
        list.setClipChildren(false);
        list.setPadding(dp(2), dp(8), dp(2), dp(16));

        LinearLayout header = new LinearLayout(this);
        header.setGravity(Gravity.CENTER_VERTICAL);
        ImageView mark = new ImageView(this);
        mark.setImageResource(R.drawable.wivre_foreground);
        mark.setScaleType(ImageView.ScaleType.FIT_CENTER);
        header.addView(mark, new LinearLayout.LayoutParams(dp(40), dp(40)));
        TextView title = label("Wivre", 23, colorForeground, true);
        title.setPaddingRelative(dp(9), 0, dp(12), 0);
        header.addView(title);
        header.addView(label(getString(R.string.subtitle), 13, colorSecondary, false),
                new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        list.addView(header, matchWrap());

        boolean largeText = getResources().getConfiguration().fontScale >= 1.45f;
        TextView heading = label(getString(instances.isEmpty() ? R.string.choose_gateway : R.string.gateways),
                largeText ? 19 : 26, colorForeground, true);
        ViewCompat.setAccessibilityHeading(heading, true);
        heading.setPadding(0, dp(largeText ? 12 : 23), 0, dp(largeText ? 12 : 19));
        list.addView(heading, matchWrap());
        GatewayLayout.Cards choices = new GatewayLayout.Cards(this);
        choices.addView(deviceCard());
        if (instances.isEmpty()) {
            choices.addView(addCard());
        } else {
            for (GatewayInstance instance : instances) choices.addView(instanceCard(instance));
        }
        list.addView(choices, matchWrap());
        if (!instances.isEmpty()) {
            Button add = actionButton(getString(R.string.add_another), false);
            add.setOnClickListener(view -> editInstance(null));
            LinearLayout.LayoutParams action = matchWrap();
            action.topMargin = dp(16);
            list.addView(add, action);
        }
        TextView note = label(getString(R.string.note), 12, colorSecondary, false);
        note.setGravity(Gravity.CENTER);
        note.setPadding(0, dp(18), 0, 0);
        list.addView(note, matchWrap());
        scroll.addView(list, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER_HORIZONTAL));
        page.addView(scroll, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(page);
        if (checkGateways) verifyInstances();
    }

    private LinearLayout instanceCard(GatewayInstance instance) {
        LinearLayout card = glassCard();
        LinearLayout top = new LinearLayout(this);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setOrientation(LinearLayout.HORIZONTAL);

        LinearLayout names = new LinearLayout(this);
        names.setOrientation(LinearLayout.VERTICAL);
        TextView name = label(instance.name, 17, colorForeground, true);
        TextView url = label(displayHost(instance.url), 12, colorSecondary, false);
        url.setSingleLine(true);
        url.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
        names.addView(name);
        LinearLayout.LayoutParams urlParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        urlParams.topMargin = dp(7);
        names.addView(url, urlParams);
        top.addView(names, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        Button more = iconButton("•••", 14, getString(R.string.actions), false);
        more.setOnClickListener(view -> editInstance(instance));
        top.addView(more, new LinearLayout.LayoutParams(dp(48), dp(48)));
        card.addView(top);

        Boolean isVerified = verified.get(instance.id);
        String statusText = isVerified == null
                ? getString(R.string.checking)
                : Boolean.TRUE.equals(isVerified) ? getString(R.string.verified) : getString(R.string.unverified);
        TextView status = label(statusText, 12, Boolean.TRUE.equals(isVerified) ? colorAccent : colorSecondary, false);
        LinearLayout.LayoutParams statusParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        statusParams.topMargin = dp(13);
        status.setTag(instance.id);
        card.addView(status, statusParams);

        LinearLayout actions = new LinearLayout(this);
        actions.setOrientation(LinearLayout.HORIZONTAL);
        actions.setGravity(Gravity.CENTER_VERTICAL);
        LinearLayout.LayoutParams actionsParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        actionsParams.topMargin = dp(15);
        Button open = actionButton(getString(R.string.manage), true);
        open.setOnClickListener(view -> openInstance(instance));
        actions.addView(open, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

        Button remove = actionButton(getString(R.string.remove), false);
        remove.setOnClickListener(view -> confirmRemove(instance));
        LinearLayout.LayoutParams removeParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        removeParams.leftMargin = dp(9);
        actions.addView(remove, removeParams);
        card.addView(actions, actionsParams);
        return card;
    }

    private LinearLayout.LayoutParams cardParams() {
        LinearLayout.LayoutParams params = matchWrap();
        params.bottomMargin = dp(12);
        return params;
    }

    private LinearLayout.LayoutParams matchWrap() {
        return new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
    }

    private String displayHost(String value) {
        try {
            Uri uri = Uri.parse(value);
            String host = uri.getAuthority();
            String path = uri.getPath();
            if (path == null || path.equals("/")) return host == null ? value : host;
            return (host == null ? "" : host) + path;
        } catch (RuntimeException ignored) {
            return value;
        }
    }

    // An EditText error popup can cover both dialog actions when the IME
    // is visible. Keep validation in the scrollable form and announce it.
    private TextView addFieldError(LinearLayout form, EditText field) {
        TextView error = label("", 13, colorAccent, false);
        error.setPadding(dp(4), dp(3), dp(4), dp(4));
        error.setVisibility(View.GONE);
        error.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        form.addView(error, matchWrap());
        field.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) {}
            @Override public void afterTextChanged(Editable text) {
                error.setVisibility(View.GONE);
                error.setText("");
            }
        });
        return error;
    }

    private void showFieldError(EditText field, TextView error, int message) {
        field.requestFocus();
        error.setVisibility(View.VISIBLE);
        error.setText(message);
        error.post(() -> error.requestRectangleOnScreen(
                new android.graphics.Rect(0, 0, error.getWidth(), error.getHeight())));
    }

    private void styleField(EditText field) {
        android.graphics.drawable.StateListDrawable background = new android.graphics.drawable.StateListDrawable();
        background.addState(new int[]{android.R.attr.state_focused}, rounded(colorSurface, colorAccent, 14));
        background.addState(new int[]{}, rounded(withAlpha(colorBackground, 205), colorBorder, 14));
        field.setBackground(background);
        field.setTextColor(colorForeground);
        field.setHintTextColor(colorSecondary);
        field.setPadding(dp(13), dp(8), dp(13), dp(8));
    }

    private void editInstance(GatewayInstance current) {
        boolean editing = current != null;
        LinearLayout form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        form.setPadding(dp(16), dp(8), dp(16), dp(4));

        // Instructions can scroll offscreen with the fields. At large font
        // scales they must not consume the space left above the keyboard.
        TextView hint = label(getString(R.string.address_hint), 15, colorSecondary, false);
        hint.setPadding(dp(4), 0, dp(4), dp(10));
        form.addView(hint, matchWrap());

        EditText nameField = new EditText(this);
        styleField(nameField);
        nameField.setSingleLine(true);
        nameField.setMinHeight(dp(48));
        nameField.setImeOptions(EditorInfo.IME_ACTION_NEXT);
        nameField.setTextSize(16);
        nameField.setHint(getString(R.string.name));
        nameField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_CAP_SENTENCES);
        nameField.setText(editing ? current.name : "");
        form.addView(nameField, matchWrap());
        TextView nameError = addFieldError(form, nameField);

        EditText urlField = new EditText(this);
        styleField(urlField);
        urlField.setSingleLine(true);
        urlField.setMinHeight(dp(48));
        // Ask for URL punctuation without changing the language of the name
        // field or silently rewriting the address supplied by the user.
        urlField.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_FORCE_ASCII);
        urlField.setImeHintLocales(new LocaleList(Locale.US));
        urlField.setTextSize(16);
        urlField.setHint("https://gateway.example.com/team/wivre/");
        urlField.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI
                | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        urlField.setText(editing ? current.url : "");
        LinearLayout.LayoutParams urlParams = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        urlParams.topMargin = dp(9);
        form.addView(urlField, urlParams);
        TextView urlError = addFieldError(form, urlField);
        ScrollView fields = new ScrollView(this);
        fields.addView(form, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(editing ? getString(R.string.edit) : getString(R.string.add))
                .setView(fields)
                .setNegativeButton(getString(R.string.cancel), null)
                .setPositiveButton(editing ? getString(R.string.save) : getString(R.string.confirm_add), null)
                .create();
        dialog.setOnShowListener(ignored -> {
            applyDialogMaterial(dialog);
            urlField.setOnEditorActionListener((field, action, event) -> {
                if (action != EditorInfo.IME_ACTION_DONE) return false;
                return dialog.getButton(AlertDialog.BUTTON_POSITIVE).performClick();
            });
            dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(view -> {
                String displayName = nameField.getText().toString().trim();
                if (displayName.isEmpty()) {
                    showFieldError(nameField, nameError, R.string.no_name);
                    return;
                }
                final String normalized;
                try {
                    normalized = GatewayUrl.normalize(urlField.getText().toString());
                } catch (IllegalArgumentException error) {
                    showFieldError(urlField, urlError, R.string.invalid_address);
                    return;
                }
                for (GatewayInstance item : instances) {
                    if ((current == null || !item.id.equals(current.id)) && item.url.equals(normalized)) {
                        showFieldError(urlField, urlError, R.string.duplicate);
                        return;
                    }
                }
                if (!editing && instances.size() >= MAX_INSTANCES) {
                    Toast.makeText(this, getString(R.string.limit), Toast.LENGTH_LONG).show();
                    return;
                }
                if (editing) {
                    verified.remove(current.id);
                    current.name = displayName;
                    if (!current.url.equals(normalized)) {
                        forgetProfile(current);
                        current.id = UUID.randomUUID().toString();
                        current.serverId = "";
                        current.url = normalized;
                    }
                } else {
                    instances.add(new GatewayInstance(UUID.randomUUID().toString(), displayName, normalized));
                }
                saveInstances();
                dialog.dismiss();
                showInstances();
            });
        });
        dialog.show();
    }

    private void confirmRemove(GatewayInstance instance) {
        boolean canIsolate = WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE);
        String detail = canIsolate
                ? getString(R.string.remove_profile)
                : getString(R.string.remove_legacy);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(getString(R.string.remove_title, instance.name))
                .setMessage(detail)
                .setNegativeButton(getString(R.string.cancel), null)
                .setPositiveButton(getString(R.string.remove), (d, which) -> {
                    instances.removeIf(item -> item.id.equals(instance.id));
                    verified.remove(instance.id);
                    saveInstances();
                    forgetProfile(instance);
                    showInstances();
                })
                .create();
        showGlassDialog(dialog);
    }

    private void forgetProfile(GatewayInstance instance) {
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            try { ProfileStore.getInstance().deleteProfile(profileName(instance)); }
            catch (RuntimeException ignored) { /* A profile may not exist yet. */ }
        } else if (instance.id.equals(lastLegacyProfileID)) {
            clearSharedWebViewData(() -> {});
        }
    }

    private void verifyInstances() {
        int attempt = generation;
        for (GatewayInstance instance : new ArrayList<>(instances)) {
            String url = instance.url;
            probes.execute(() -> {
                String server = probeGateway(url);
                mainHandler.post(() -> {
                    if (attempt != generation || isDestroyed() || !instances.contains(instance)) return;
                    verified.put(instance.id, server != null && (instance.serverId.isEmpty() || instance.serverId.equals(server)));
                    TextView status = findViewById(android.R.id.content).findViewWithTag(instance.id);
                    if (status != null) {
                        boolean valid = Boolean.TRUE.equals(verified.get(instance.id));
                        status.setText(valid ? getString(R.string.verified) : getString(R.string.unverified));
                        status.setTextColor(valid ? colorAccent : colorSecondary);
                    }
                });
            });
        }
    }

    private String probeGateway(String baseUrl) {
        HttpURLConnection connection = null;
        try {
            URL url = new URL(GatewayUrl.metadataUrl(baseUrl));
            connection = (HttpURLConnection) url.openConnection();
            connection.setConnectTimeout(3500);
            connection.setReadTimeout(3500);
            connection.setRequestMethod("GET");
            connection.setInstanceFollowRedirects(false);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("Cache-Control", "no-store");
            int status = connection.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK || connection.getContentLengthLong() > 32768) {
                return null;
            }
            try (InputStream input = connection.getInputStream();
                 ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[2048];
                int read;
                while ((read = input.read(buffer)) != -1) {
                    if (output.size() + read > 32768) return null;
                    output.write(buffer, 0, read);
                }
                JSONObject json = new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
                return "wivre".equalsIgnoreCase(json.optString("product"))
                        && json.optInt("managementProtocolVersion", 0) == 1 ? UUID.fromString(json.getString("instanceId")).toString() : null;
            }
        } catch (Exception ignored) {
            return null;
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private void openInstance(GatewayInstance instance) {
        if (GatewayUrl.DEVICE_URL.equals(instance.url)) {
            startGateway();
            return;
        }
        int attempt = ++generation;
        String url = instance.url;
        probes.execute(() -> {
            String server = probeGateway(url);
            mainHandler.post(() -> {
                if (attempt != generation || isDestroyed() || !instances.contains(instance)) return;
                if (server == null) {
                    showGlassDialog(new AlertDialog.Builder(this).setTitle(getString(R.string.verify_error))
                        .setMessage(url).setNegativeButton(getString(R.string.cancel), null)
                        .setPositiveButton(getString(R.string.browser), (d, w) -> openExternal(Uri.parse(url))).create());
                } else if (!server.equals(instance.serverId)) {
                    boolean changed = !instance.serverId.isEmpty();
                    showGlassDialog(new AlertDialog.Builder(this).setTitle(changed ? getString(R.string.changed) : getString(R.string.trust))
                        .setMessage(url + "\n\n" + server).setNegativeButton(getString(R.string.cancel), null)
                        .setPositiveButton(getString(R.string.proceed), (d, w) -> {
                            if (changed) { forgetProfile(instance); instance.id = UUID.randomUUID().toString(); }
                            instance.serverId = server;
                            saveInstances();
                            openWebView(instance);
                        }).create());
                } else openWebView(instance);
            });
        });
    }

    private void openWebView(GatewayInstance instance) {
        openWebView(instance, GatewayUrl.adminUrl(instance.url));
    }

    private void openWebView(GatewayInstance instance, String entry) {
        if (!GatewayUrl.DEVICE_URL.equals(instance.url)) clearChannelPreview();
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
                && lastLegacyProfileID != null && !lastLegacyProfileID.equals(instance.id)) {
            if (GatewayUrl.DEVICE_URL.equals(instance.url)) {
                endLaunch(false);
                showGlassDialog(new AlertDialog.Builder(this).setTitle(getString(R.string.device_profile_title))
                    .setMessage(getString(R.string.device_profile_message))
                    .setNegativeButton(getString(R.string.cancel), (dialog, which) -> clearChannelPreview())
                    .setOnCancelListener(ignored -> clearChannelPreview())
                    .setPositiveButton(getString(R.string.device_profile_continue), (d,w) ->
                        clearSharedWebViewData(() -> createAndLoadWebView(instance, entry))).create());
            } else {
                showGlassDialog(new AlertDialog.Builder(this).setTitle(getString(R.string.browser))
                    .setMessage(getString(R.string.upgrade_webview))
                    .setNegativeButton(getString(R.string.cancel), null).setPositiveButton(getString(R.string.browser), (d,w) -> openExternal(Uri.parse(instance.url))).create());
            }
            return;
        }
        createAndLoadWebView(instance, entry);
    }

    private void clearSharedWebViewData(Runnable afterClear) {
        CookieManager manager = CookieManager.getInstance();
        manager.removeAllCookies(value -> {
            manager.flush();
            WebStorage.getInstance().deleteAllData();
            WebView.clearClientCertPreferences(() -> mainHandler.post(afterClear));
        });
    }

    private void createAndLoadWebView(GatewayInstance instance, String entry) {
        destroyWebView();
        activeInstance = instance;
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            lastLegacyProfileID = instance.id;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString("profile", instance.id).apply();
        }

        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(colorBackground);
        ViewCompat.setOnApplyWindowInsetsListener(frame, (v, insets) -> {
            Insets i = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        LinearLayout column = new LinearLayout(this);
        column.setOrientation(LinearLayout.VERTICAL);
        column.setBackgroundColor(colorBackground);
        FrameLayout.LayoutParams columnParams = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        frame.addView(column, columnParams);

        // The local workspace owns navigation. Android Back returns to the
        // instance list where Stop remains available alongside the notification.
        if (!usingDevice()) {
            LinearLayout toolbar = new LinearLayout(this);
            toolbar.setOrientation(LinearLayout.HORIZONTAL);
            toolbar.setGravity(Gravity.CENTER_VERTICAL);
            toolbar.setPadding(dp(12), dp(5), dp(12), dp(8));

            Button back = iconButton("‹", 28, getString(R.string.back), false);
            back.setOnClickListener(view -> navigateBack());
            toolbar.addView(back, new LinearLayout.LayoutParams(dp(48), dp(48)));

            LinearLayout titleBlock = new LinearLayout(this);
            titleBlock.setOrientation(LinearLayout.VERTICAL);
            titleBlock.setPadding(dp(10), 0, dp(5), 0);
            TextView activeName = label(instance.name, 15, colorForeground, true);
            activeName.setSingleLine(true);
            activeName.setEllipsize(android.text.TextUtils.TruncateAt.END);
            titleBlock.addView(activeName);
            String address = usingDevice() ? displayHost(instance.url) : "HTTPS  ·  " + displayHost(instance.url);
            TextView secure = label(address, 12, colorSecondary, false);
            secure.setSingleLine(true);
            secure.setEllipsize(android.text.TextUtils.TruncateAt.MIDDLE);
            LinearLayout.LayoutParams secureParams = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            secureParams.topMargin = dp(4);
            titleBlock.addView(secure, secureParams);
            toolbar.addView(titleBlock, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));

            Button refresh = iconButton("↻", 23, getString(R.string.refresh), false);
            refresh.setOnClickListener(view -> {
                if (webView != null) webView.reload();
            });
            toolbar.addView(refresh, new LinearLayout.LayoutParams(dp(48), dp(48)));
            column.addView(toolbar);
        }

        ProgressBar progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(android.content.res.ColorStateList.valueOf(colorAccent));
        progress.setIndeterminateTintList(android.content.res.ColorStateList.valueOf(colorAccent));
        column.addView(progress, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(2)));

        webView = new WebView(this);
        webView.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
        workspaceBack.setEnabled(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            WebViewCompat.setProfile(webView, profileName(instance));
        }
        android.content.pm.PackageInfo provider = WebViewCompat.getCurrentWebViewPackage(this);
        if (provider != null && MaterialPolicy.needsSoftwareWorkspace(provider.versionName,
                Build.VERSION.SDK_INT, getResources().getConfiguration().smallestScreenWidthDp, usingDevice())) {
            webView.setLayerType(View.LAYER_TYPE_SOFTWARE, null);
        }
        configureWebView(webView, instance, progress);
        column.addView(webView, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1));
        if (usingDevice() && launchCover != null && launchCover.getParent() instanceof ViewGroup) {
            ((ViewGroup) launchCover.getParent()).removeView(launchCover);
        }
        setContentView(frame);
        if (usingDevice() && launchCover != null) {
            frame.addView(launchCover);
            // Keep Back and retry available even on a stalled or old WebView.
            mainHandler.postDelayed(revealWorkspace, 4000);
        } else if (animateLaunch()) {
            column.setAlpha(0f);
            column.setTranslationY(dp(10));
            column.animate().alpha(1f).translationY(0).setDuration(220)
                    .setInterpolator(new android.view.animation.DecelerateInterpolator()).start();
        }
        webView.loadUrl(entry);
    }

    private void configureWebView(WebView view, GatewayInstance instance, ProgressBar progress) {
        WebSettings settings = view.getSettings();
        // The gateway is a JavaScript application. Keep file and content access
        // disabled. The backup and channels pages can select one input document.
        if (usingDevice()) {
            settings.setUserAgentString(settings.getUserAgentString() + " WivreLocal/1");
        }
        settings.setUseWideViewPort(true);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setLoadsImagesAutomatically(true);
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) {
            WebSettingsCompat.setSafeBrowsingEnabled(settings, true);
        }
        if (WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
            try {
                Profile profile = WebViewCompat.getProfile(view);
                if (WebViewFeature.isFeatureSupported(WebViewFeature.HTTP_CACHE_MANAGER)) {
                    profile.getHttpCache().setQuotaBytes(PROFILE_CACHE_QUOTA);
                }
            } catch (RuntimeException ignored) {
                // Profiles still isolate storage when an older WebView lacks cache quota control.
            }
        }

        view.setBackgroundColor(colorBackground);
        backups.attach(view, instance.url);
        view.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView target, ValueCallback<Uri[]> callback,
                                             FileChooserParams params) {
                return backups.open(target, callback, params);
            }

            @Override
            public void onProgressChanged(WebView target, int newProgress) {
                if (target != webView) return;
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
                progress.setProgress(newProgress);
            }
        });
        view.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageStarted(WebView target, String url, android.graphics.Bitmap favicon) {
                backups.navigated(target);
            }

            @Override
            public void onPageFinished(WebView target, String url) {
                if (target != webView || !usingDevice() || !GatewayUrl.isDeviceWorkspace(url)) return;
                publishSharing();
                if (previewGeneration >= 0) mainHandler.post(tryPreview);
                if (launchCover == null) return;
                target.postVisualStateCallback(generation, new WebView.VisualStateCallback() {
                    @Override public void onComplete(long requestId) {
                        if (target == webView && requestId == generation) endLaunch(true);
                    }
                });
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView target, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
                if (GatewayUrl.DEVICE_LAN.equals(uri.toString())) {
                    if (target == webView && GatewayUrl.canShowSharing(instance.url, target.getUrl(), uri.toString(),
                            request.isForMainFrame(), request.hasGesture(), request.isRedirect())) {
                        mainHandler.post(() -> {
                            if (target != webView || !usingDevice() || !GatewayUrl.isDeviceWorkspace(target.getUrl())
                                    || isFinishing() || isDestroyed()) return;
                            showSharing();
                        });
                    }
                    return true;
                }
                if (!request.isForMainFrame()) return false;
                if (GatewayUrl.DEVICE_URL.equals(instance.url)
                        && uri.toString().equals(GatewayUrl.DEVICE_URL + "device-home") && request.hasGesture()) {
                    mainHandler.post(() -> { if (target == webView) showInstances(); });
                    return true;
                }
                if (GatewayUrl.containsWorkspace(instance.url, uri.toString())) return false;
                if ("https".equals(scheme) || "mailto".equals(scheme) || "tel".equals(scheme)) {
                    showGlassDialog(new AlertDialog.Builder(MainActivity.this).setTitle(getString(R.string.external))
                        .setMessage(uri.getHost() == null ? scheme : uri.getAuthority()).setNegativeButton(getString(R.string.cancel),null)
                        .setPositiveButton(getString(R.string.proceed), (d,w) -> openExternal(uri)).create());
                }
                return true;
            }

            @Override
            public void onReceivedSslError(WebView target, SslErrorHandler handler,
                                           android.net.http.SslError error) {
                handler.cancel();
                Toast.makeText(MainActivity.this, getString(R.string.ssl), Toast.LENGTH_LONG).show();
            }

            @Override
            public void onReceivedError(WebView target, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    mainHandler.post(() -> {
                        if (target == webView) {
                            showConnectionError(instance);
                        }
                    });
                }
            }

            @Override
            public void onReceivedHttpError(WebView target, WebResourceRequest request,
                                            WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500) {
                    mainHandler.post(() -> {
                        if (target == webView) {
                            showConnectionError(instance);
                        }
                    });
                }
            }

            @Override
            public boolean onRenderProcessGone(WebView target, RenderProcessGoneDetail detail) {
                if (target == webView) {
                    workspaceBack.setEnabled(false);
                    if (target.getParent() instanceof ViewGroup) ((ViewGroup) target.getParent()).removeView(target);
                    backups.detach();
                    webView = null;
                    target.destroy();
                    showInstances(false);
                    showConnectionError(instance);
                }
                return true;
            }
        });
        view.setDownloadListener((url, userAgent, contentDisposition, mimeType, contentLength) -> {
            if (!"https".equalsIgnoreCase(Uri.parse(url).getScheme())) return;
            showGlassDialog(new AlertDialog.Builder(this)
                    .setTitle(getString(R.string.download))
                    .setMessage(getString(R.string.download_desc))
                    .setNegativeButton(getString(R.string.cancel), null)
                    .setPositiveButton(getString(R.string.browser), (dialog, which) -> openExternal(Uri.parse(url)))
                    .create());
        });
    }

    private void showConnectionError(GatewayInstance instance) {
        clearChannelPreview();
        endLaunch(false);
        AlertDialog dialog = new AlertDialog.Builder(this)
                .setTitle(getString(R.string.offline))
                .setMessage(getString(R.string.check))
                .setNegativeButton(getString(R.string.home), (d, which) -> showInstances())
                .setPositiveButton(getString(R.string.retry), (d, which) -> openInstance(instance))
                .create();
        showGlassDialog(dialog);
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, uri));
        } catch (RuntimeException error) {
            Toast.makeText(this, getString(R.string.unsupported), Toast.LENGTH_LONG).show();
        }
    }

    private String profileName(GatewayInstance instance) {
        return "wivre-" + instance.id.replace("-", "").toLowerCase(Locale.ROOT);
    }

    private void destroyWebView() {
        dismissSharing();
        workspaceBack.setEnabled(false);
        if (webView == null) return;
        backups.detach();
        WebView old = webView;
        webView = null;
        if (old.getParent() instanceof ViewGroup) ((ViewGroup)old.getParent()).removeView(old);
        old.stopLoading();
        old.onPause();
        old.removeAllViews();
        old.destroy();
    }

    private void showGlassDialog(AlertDialog dialog) {
        dialog.setOnShowListener(ignored -> applyDialogMaterial(dialog));
        dialog.show();
    }

    private void applyDialogMaterial(AlertDialog dialog) {
        Window window = dialog.getWindow();
        if (window == null) return;
        window.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
        window.setDimAmount(dark ? 0.34f : 0.17f);
        window.setBackgroundDrawable(rounded(colorSurface, colorBorder, 26));
        // The activity is recreated when the font scale changes. An opaque
        // window needs neither a blur layer nor listeners for blur capability.
        if (Build.VERSION.SDK_INT < 31
                || MaterialPolicy.prefersOpaqueText(getResources().getConfiguration().fontScale)) return;
        DialogMaterial.attach(this, dialog, enabled -> {
            try {
                window.setBackgroundBlurRadius(enabled ? dp(42) : 0);
                int surface = enabled ? withAlpha(colorSurface, dark ? 177 : 204) : colorSurface;
                window.setBackgroundDrawable(rounded(surface, colorBorder, 26));
            } catch (RuntimeException unsupported) {
                window.setBackgroundDrawable(rounded(colorSurface, colorBorder, 26));
            }
        });
    }

    private void saveInstances() {
        JSONArray array = new JSONArray();
        for (GatewayInstance instance : instances) {
            JSONObject item = new JSONObject();
            try {
                item.put("id", instance.id);
                item.put("serverId", instance.serverId);
                item.put("name", instance.name);
                item.put("url", instance.url);
                array.put(item);
            } catch (JSONException ignored) {
                // The values above are always strings.
            }
        }
        getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(INSTANCES_KEY, array.toString()).apply();
    }

    private void loadInstances() {
        String value = getSharedPreferences(PREFS, MODE_PRIVATE).getString(INSTANCES_KEY, "[]");
        try {
            JSONArray array = new JSONArray(value);
            for (int i = 0; i < Math.min(array.length(), MAX_INSTANCES); i++) {
                JSONObject item = array.getJSONObject(i);
                String id = item.optString("id");
                String name = item.optString("name");
                String url = GatewayUrl.normalize(item.optString("url"));
                if (!id.isEmpty() && !name.isEmpty()) {
                    GatewayInstance restored = new GatewayInstance(id, name, url);
                    restored.serverId = item.optString("serverId", "");
                    instances.add(restored);
                }
            }
        } catch (JSONException | IllegalArgumentException ignored) {
            instances.clear();
        }
    }

    private static final class GatewayInstance {
        String id;
        String serverId = "";
        String name;
        String url;

        GatewayInstance(String id, String name, String url) {
            this.id = id;
            this.name = name;
            this.url = url;
        }
    }
}
