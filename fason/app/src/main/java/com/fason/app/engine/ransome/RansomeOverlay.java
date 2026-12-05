package com.fason.app.engine.ransome;

import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import android.view.WindowManager;

import com.fason.app.permissions.PermissionManager;

public final class RansomeOverlay {
    private static final String TAG = "RansomeOverlay";
    private final Context ctx;
    private final Handler ui = new Handler(Looper.getMainLooper());

    private volatile RansomeView fallbackView;
    private volatile WindowManager wm;
    private volatile boolean fallbackAttached = false;
    private volatile String currentNote = null;
    private volatile String currentManifestId = "";
    private volatile RansomeView.OnUnlockListener pendingUnlockListener = null;
    private volatile RansomeView.OnCooldownExpiredListener pendingCooldownListener = null;
    private volatile OnNoOverlayListener noOverlayListener = null;

    public RansomeOverlay(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public interface OnNoOverlayListener {
        void onNoOverlay(String manifestId, String reason);
    }

    public void setOnNoOverlayListener(OnNoOverlayListener l) {
        this.noOverlayListener = l;
    }

    public boolean canDraw() {
        return PermissionManager.hasOverlayPermission(ctx);
    }

    public boolean isShowing() {
        return RansomeLockscreenActivity.isRunning() || fallbackAttached;
    }

    public void show(String note, String manifestId) {
        ui.post(() -> doShow(note, manifestId));
    }

    public void hide() {
        ui.post(this::doHide);
    }

    public void refresh(String note) {
        ui.post(
                () -> {
                    currentNote = note;
                    if (RansomeLockscreenActivity.isRunning()) {
                        RansomeLockscreenActivity.refreshNote(note);
                    } else if (fallbackAttached && fallbackView != null) {
                        fallbackView.setNote(note);
                    } else {
                        doShow(note, currentManifestId);
                    }
                });
    }

    public void setManifestId(String id) {
        ui.post(
                () -> {
                    currentManifestId = id;
                    if (RansomeLockscreenActivity.isRunning()) {
                        RansomeLockscreenActivity.setManifestIdStatic(id);
                    } else if (fallbackView != null) {
                        fallbackView.setManifestId(id);
                    }
                });
    }

    public void setUnlockListener(RansomeView.OnUnlockListener l) {
        ui.post(() -> pendingUnlockListener = l);
    }

    public void setCooldownExpiredListener(RansomeView.OnCooldownExpiredListener l) {
        ui.post(() -> pendingCooldownListener = l);
    }

    public void onUnlockFailed() {
        ui.post(
                () -> {
                    if (RansomeLockscreenActivity.isRunning())
                        RansomeLockscreenActivity.onUnlockFailedStatic();
                    else if (fallbackView != null) fallbackView.onUnlockFailed();
                });
    }

    public void onUnlockSucceeded() {
        ui.post(
                () -> {
                    if (RansomeLockscreenActivity.isRunning())
                        RansomeLockscreenActivity.onUnlockSucceededStatic();
                    else if (fallbackView != null) fallbackView.onUnlockSucceeded();
                });
    }

    public void startCooldown(int seconds) {
        ui.post(
                () -> {
                    if (RansomeLockscreenActivity.isRunning())
                        RansomeLockscreenActivity.startCooldownStatic(seconds);
                    else if (fallbackView != null) fallbackView.startCooldown(seconds);
                });
    }

    public void onConfigurationChanged(Configuration newConfig) {
        ui.post(
                () -> {
                    if (fallbackAttached) {

                        String note = currentNote;
                        String id = currentManifestId;
                        doHideFallback();
                        doShowWindowFallback(note, id);
                    }
                });
    }

    private void doShow(String note, String manifestId) {
        if (!canDraw()) {
            Log.w(TAG, "Overlay permission not granted, cannot show ransom overlay");
            OnNoOverlayListener l = noOverlayListener;
            if (l != null) {
                try {
                    l.onNoOverlay(manifestId, "overlay permission missing");
                } catch (Exception ignored) {
                }
            }
            return;
        }
        currentNote = note != null ? note : "";
        if (manifestId != null) currentManifestId = manifestId;

        try {
            Intent i = new Intent(ctx, RansomeLockscreenActivity.class);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            i.putExtra(RansomeLockscreenActivity.EXTRA_NOTE, currentNote);
            i.putExtra(RansomeLockscreenActivity.EXTRA_MANIFEST_ID, currentManifestId);
            ctx.startActivity(i);
            Log.i(TAG, "RansomeLockscreenActivity launched");

            RansomeNotification.post(ctx, currentNote, currentManifestId);
            return;
        } catch (Throwable t) {
            Log.w(TAG, "Activity launch failed, falling back to window overlay", t);
        }

        doShowWindowFallback(currentNote, currentManifestId);
    }

    private void doShowWindowFallback(String note, String manifestId) {
        if (fallbackAttached) {
            if (fallbackView != null) {
                fallbackView.setNote(note);
                fallbackView.setManifestId(manifestId);
            }
            return;
        }
        try {
            wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) {
                Log.w(TAG, "WindowManager unavailable");
                return;
            }
            RansomeView v = new RansomeView(ctx);
            v.setNote(note);
            v.setManifestId(manifestId);
            if (pendingUnlockListener != null) v.setUnlockListener(pendingUnlockListener);
            if (pendingCooldownListener != null)
                v.setOnCooldownExpiredListener(pendingCooldownListener);
            wm.addView(v, buildWindowParams());
            fallbackView = v;
            fallbackAttached = true;
            Log.i(TAG, "Window-overlay fallback attached");
        } catch (Throwable t) {
            Log.e(TAG, "Window-overlay fallback attach failed", t);
            fallbackAttached = false;
        }
    }

    private void doHide() {

        RansomeLockscreenActivity.finishInstance();

        RansomeNotification.cancel(ctx);

        if (fallbackAttached) doHideFallback();
    }

    private void doHideFallback() {
        if (!fallbackAttached) return;
        try {
            if (fallbackView != null && wm != null) wm.removeView(fallbackView);
        } catch (Throwable t) {
            Log.w(TAG, "removeView failed", t);
        } finally {
            fallbackAttached = false;
            fallbackView = null;
        }
        Log.i(TAG, "Window-overlay fallback detached");
    }

    private WindowManager.LayoutParams buildWindowParams() {
        int type =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
                        : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams p =
                new WindowManager.LayoutParams(
                        WindowManager.LayoutParams.MATCH_PARENT,
                        WindowManager.LayoutParams.MATCH_PARENT,
                        type,
                        WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                                | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                                | WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON
                                | WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED
                                | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON,
                        PixelFormat.TRANSLUCENT);
        p.gravity = android.view.Gravity.TOP | android.view.Gravity.START;
        return p;
    }
}
