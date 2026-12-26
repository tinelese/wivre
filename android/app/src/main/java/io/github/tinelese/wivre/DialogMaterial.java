package io.github.tinelese.wivre;

import android.app.AlertDialog;
import android.app.UiModeManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.PowerManager;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityManager;

import androidx.activity.ComponentActivity;
import androidx.annotation.RequiresApi;
import androidx.core.content.ContextCompat;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

import java.util.ArrayList;
import java.util.function.Consumer;

/** Observe the public material controls only while a native dialog is visible. */
@RequiresApi(31)
final class DialogMaterial implements DefaultLifecycleObserver {
    private final ComponentActivity activity;
    private final AlertDialog dialog;
    private final Consumer<Boolean> apply;
    private final ArrayList<Runnable> cleanup = new ArrayList<>();
    private boolean active;
    private boolean blurred;

    private DialogMaterial(ComponentActivity activity, AlertDialog dialog, Consumer<Boolean> apply) {
        this.activity = activity;
        this.dialog = dialog;
        this.apply = apply;
    }

    static void attach(ComponentActivity activity, AlertDialog dialog, Consumer<Boolean> apply) {
        DialogMaterial observer = new DialogMaterial(activity, dialog, apply);
        dialog.setOnDismissListener(ignored -> observer.detach());
        activity.getLifecycle().addObserver(observer);
    }

    @Override public void onStart(LifecycleOwner owner) {
        if (active || !dialog.isShowing()) return;
        active = true;
        try {
            WindowManager windows = activity.getWindowManager();
            Consumer<Boolean> onBlur = ignored -> refresh();
            windows.addCrossWindowBlurEnabledListener(activity.getMainExecutor(), onBlur);
            cleanup.add(() -> windows.removeCrossWindowBlurEnabledListener(onBlur));

            BroadcastReceiver onPower = new BroadcastReceiver() {
                @Override public void onReceive(Context context, Intent intent) {
                    refresh();
                }
            };
            ContextCompat.registerReceiver(activity, onPower,
                    new IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED),
                    ContextCompat.RECEIVER_NOT_EXPORTED);
            cleanup.add(() -> activity.unregisterReceiver(onPower));
            if (Build.VERSION.SDK_INT >= 34) observeContrast();
            if (Build.VERSION.SDK_INT >= 36) observeHighContrastText();
            refresh();
        } catch (RuntimeException unavailable) {
            // A partially implemented ROM must still offer an opaque, usable dialog.
            stopObserving();
        }
    }

    @RequiresApi(34)
    private void observeContrast() {
        UiModeManager ui = activity.getSystemService(UiModeManager.class);
        UiModeManager.ContrastChangeListener listener = ignored -> refresh();
        ui.addContrastChangeListener(activity.getMainExecutor(), listener);
        cleanup.add(() -> ui.removeContrastChangeListener(listener));
    }

    @RequiresApi(36)
    private void observeHighContrastText() {
        AccessibilityManager manager = activity.getSystemService(AccessibilityManager.class);
        AccessibilityManager.HighContrastTextStateChangeListener listener = ignored -> refresh();
        manager.addHighContrastTextStateChangeListener(activity.getMainExecutor(), listener);
        cleanup.add(() -> manager.removeHighContrastTextStateChangeListener(listener));
    }

    private void refresh() {
        if (!active || !dialog.isShowing()) return;
        try {
            boolean enabled = MaterialPolicy.allowsBlur(
                    Build.VERSION.SDK_INT,
                    activity.getWindowManager().isCrossWindowBlurEnabled(),
                    activity.getSystemService(PowerManager.class).isPowerSaveMode(),
                    activity.getSystemService(android.app.ActivityManager.class).isLowRamDevice(),
                    Build.VERSION.SDK_INT >= 34 ? activity.getSystemService(UiModeManager.class).getContrast() : 0f,
                    Build.VERSION.SDK_INT >= 36 && activity.getSystemService(AccessibilityManager.class).isHighContrastTextEnabled());
            if (enabled != blurred) {
                blurred = enabled;
                apply.accept(enabled);
            }
        } catch (RuntimeException unavailable) {
            stopObserving();
        }
    }

    @Override public void onStop(LifecycleOwner owner) {
        stopObserving();
    }

    @Override public void onDestroy(LifecycleOwner owner) {
        detach();
    }

    private void stopObserving() {
        active = false;
        for (Runnable release : cleanup) {
            try {
                release.run();
            } catch (RuntimeException alreadyDetached) {
                // Release the remaining observers even when a system service is unavailable.
            }
        }
        cleanup.clear();
        if (blurred) {
            blurred = false;
            if (dialog.isShowing()) apply.accept(false);
        }
    }

    private void detach() {
        stopObserving();
        activity.getLifecycle().removeObserver(this);
    }
}
