package io.github.tinelese.wivre;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.LinkAddress;
import android.net.LinkProperties;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.os.Build;
import java.net.Inet4Address;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Message;
import android.os.Messenger;
import android.os.RemoteException;

import androidx.core.app.NotificationCompat;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * A private, explicitly started foreground service. Only the app can bind to it.
 * The WebView and native runtime never share a working directory or UI thread.
 */
public final class GatewayService extends Service {
    static final String SHARE = "wivre.share";
    static final String OPEN = "wivre.open";
    static final String STOP = "wivre.stop";
    static final int WATCH = 1;
    static final int STATE = 2;
    static final int ENTRY = 3;
    static final int OFF = 0;
    static final int STARTING = 1;
    static final int RUNNING = 2;
    static final int STOPPING = 3;
    private static final String CHANNEL = "device-gateway";
    private static final int NOTIFICATION = 18090;

    private static native String nativeOpen(String home, int port, String language);
    private static native String nativeShare(String cidr);
    private static native void nativeStop();

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler ui = new Handler(Looper.getMainLooper());
    private Messenger watcher;
    private int state = OFF;
    private boolean loaded;
    private String sharing;
    private LanStatus lan = LanStatus.OFF;
    private Network sharedNetwork;
    private String sharedLink;
    private ConnectivityManager.NetworkCallback observer;
    private int sharingVersion;
    private final Messenger binder = new Messenger(new Handler(Looper.getMainLooper(), message -> {
        if (message.what != WATCH) return false;
        watcher = message.replyTo;
        report(watcher, STATE, state, sharing);
        return true;
    }));

    @Override public IBinder onBind(Intent intent) {
        return binder.getBinder();
    }

    private void report(Messenger target, int type, int value, String result) {
        if (target == null) return;
        Message response = Message.obtain(null, type, value, lan.ordinal());
        if (result != null) response.getData().putString("result", result);
        try {
            target.send(response);
        } catch (RemoteException ignored) {
            // Closing a window does not stop an explicitly started gateway.
        }
    }

    private void update(int next) {
        state = next;
        report(watcher, STATE, state, sharing);
    }

    @Override public int onStartCommand(Intent intent, int flags, int startId) {
        // Android 7 may not deliver onBind for a connection established
        // before startService. Retain the explicit caller for stop events too.
        final Messenger reply = intent == null ? null : intent.getParcelableExtra("reply");
        if (reply != null) watcher = reply;
        if (intent != null && SHARE.equals(intent.getAction())) {
            boolean enable = intent.getBooleanExtra("enabled", false);
            if (state == RUNNING && !(enable && lan.mayBeShared())) {
                changeSharing(enable ? LanStatus.ON : LanStatus.OFF);
            } else {
                report(watcher, STATE, state, sharing);
                if (state == OFF) stopSelfResult(startId);
                if (state == STOPPING) worker.execute(() -> ui.post(() -> finish(startId)));
            }
            return START_NOT_STICKY;
        }
        if (intent == null || !OPEN.equals(intent.getAction())) {
            if (intent != null && STOP.equals(intent.getAction())) {
                forgetSharing();
                update(STOPPING);
                worker.execute(() -> {
                    closeGateway();
                    ui.post(() -> finish(startId));
                });
            } else if (state == OFF) {
                stopSelfResult(startId);
            }
            return START_NOT_STICKY;
        }

        final int request = intent.getIntExtra("request", 0);
        final String language = intent.getStringExtra("language");
        final String home = getNoBackupFilesDir().getAbsolutePath();
        update(STARTING);
        startForeground(NOTIFICATION, notification(R.string.device_starting));
        worker.execute(() -> {
            String entry;
            try {
                if (!loaded) {
                    System.loadLibrary("wivre");
                    loaded = true;
                }
                entry = nativeOpen(home, GatewayUrl.DEVICE_PORT, language == null ? "en" : language);
            } catch (LinkageError e) {
                entry = "runtime";
            } catch (RuntimeException e) {
                entry = "storage";
            }
            final String result = entry;
            final boolean valid = GatewayUrl.isDeviceEntry(result);
            if (!valid) closeGateway();
            ui.post(() -> {
                if (state == STOPPING) return;
                if (valid) {
                    update(RUNNING);
                    updateNotification();
                } else {
                    finish(startId);
                }
                report(reply, ENTRY, request, result);
            });
        });
        return START_NOT_STICKY;
    }

    private static LanStatus networkStatus(NetworkCapabilities caps) {
        if (caps == null) return LanStatus.NETWORK;
        if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return LanStatus.VPN;
        return caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
                || caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) ? LanStatus.ON : LanStatus.NETWORK;
    }

    private static String localAddress(LinkProperties links) {
        if (links == null) return null;
        for (LinkAddress link : links.getLinkAddresses()) {
            if (link.getAddress() instanceof Inet4Address && link.getAddress().isSiteLocalAddress()
                    && link.getPrefixLength() >= 8 && link.getPrefixLength() <= 30) {
                return link.getAddress().getHostAddress() + "/" + link.getPrefixLength();
            }
        }
        return null;
    }

    private void forgetSharing() {
        sharingVersion++;
        if (observer != null) {
            try {
                getSystemService(ConnectivityManager.class).unregisterNetworkCallback(observer);
            } catch (RuntimeException ignored) { }
            observer = null;
        }
        sharing = null;
        lan = LanStatus.OFF;
        sharedLink = null;
        sharedNetwork = null;
    }

    private void checkNetwork() {
        if (observer == null) return;
        try {
            ConnectivityManager cm = getSystemService(ConnectivityManager.class);
            Network current = cm.getActiveNetwork();
            if (sharedNetwork.equals(current) && networkStatus(cm.getNetworkCapabilities(current)) == LanStatus.ON
                    && sharedLink.equals(localAddress(cm.getLinkProperties(current)))) return;
        } catch (RuntimeException ignored) { }
        changeSharing(LanStatus.INTERRUPTED);
    }

    private LanStatus watchNetwork() {
        try {
            if (Build.VERSION.SDK_INT >= 37 && checkSelfPermission(android.Manifest.permission.ACCESS_LOCAL_NETWORK)
                    != android.content.pm.PackageManager.PERMISSION_GRANTED) return LanStatus.PERMISSION;
            ConnectivityManager cm = getSystemService(ConnectivityManager.class);
            sharedNetwork = cm.getActiveNetwork();
            if (sharedNetwork == null) return LanStatus.NETWORK;
            LanStatus status = networkStatus(cm.getNetworkCapabilities(sharedNetwork));
            if (status != LanStatus.ON) return status;
            sharedLink = localAddress(cm.getLinkProperties(sharedNetwork));
            if (sharedLink == null) return LanStatus.ADDRESS;
            observer = new ConnectivityManager.NetworkCallback() {
                @Override public void onLost(Network network) {
                    ui.post(() -> {
                        if (observer == this && network.equals(sharedNetwork)) changeSharing(LanStatus.INTERRUPTED);
                    });
                }
                @Override public void onAvailable(Network network) { ui.post(GatewayService.this::checkNetwork); }
                @Override public void onCapabilitiesChanged(Network network, NetworkCapabilities caps) {
                    if (networkStatus(caps) != LanStatus.ON) ui.post(GatewayService.this::checkNetwork);
                }
                @Override public void onLinkPropertiesChanged(Network network, LinkProperties link) {
                    ui.post(GatewayService.this::checkNetwork);
                }
            };
            cm.registerDefaultNetworkCallback(observer);
            return LanStatus.ON;
        } catch (RuntimeException unavailable) {
            return LanStatus.SERVICE;
        }
    }

    private void changeSharing(LanStatus target) {
        LanStatus pending = lan.pending(target == LanStatus.ON);
        forgetSharing();
        if (target == LanStatus.ON) {
            LanStatus ready = watchNetwork();
            if (ready != LanStatus.ON) {
                forgetSharing();
                lan = ready;
                update(state);
                updateNotification();
                return;
            }
        }
        lan = pending;
        update(state);
        int version = sharingVersion;
        String cidr = sharedLink == null ? "" : sharedLink;
        worker.execute(() -> {
            String response;
            try {
                response = nativeShare(cidr);
            } catch (LinkageError | RuntimeException unavailable) {
                response = null;
            }
            final String result = response;
            ui.post(() -> {
                if (version != sharingVersion || state == STOPPING) return;
                LanStatus completed = LanStatus.completed(target, cidr, result);
                if (completed == LanStatus.ON) sharing = result;
                else forgetSharing();
                lan = completed;
                if (state == RUNNING) {
                    update(RUNNING);
                    updateNotification();
                }
            });
        });
    }

    private void updateNotification() {
        int text = lan == LanStatus.ON || lan == LanStatus.INTERRUPTED || lan == LanStatus.UNCONFIRMED
                ? lan.label : R.string.device_running;
        startForeground(NOTIFICATION, notification(text));
    }

    private void closeGateway() {
        if (loaded) nativeStop();
    }

    private void finish(int startId) {
        forgetSharing();
        if (stopSelfResult(startId)) {
            update(OFF);
            stopForeground(STOP_FOREGROUND_REMOVE);
        }
    }

    @Override public void onDestroy() {
        forgetSharing();
        worker.execute(this::closeGateway);
        worker.shutdown();
        super.onDestroy();
    }

    private Notification notification(int text) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            getSystemService(NotificationManager.class).createNotificationChannel(
                    new NotificationChannel(CHANNEL, getString(R.string.device_label), NotificationManager.IMPORTANCE_LOW));
        }
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        PendingIntent home = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), flags);
        PendingIntent stop = PendingIntent.getService(this, 1, new Intent(this, GatewayService.class).setAction(STOP), flags);
        return new NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.wivre_foreground)
                .setContentTitle(getString(R.string.device_label))
                .setContentText(getString(text))
                .setContentIntent(home)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .addAction(0, getString(R.string.device_stop), stop)
                .build();
    }
}
