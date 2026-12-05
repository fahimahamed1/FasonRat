package com.fason.app.engine.hvnc;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.os.Handler;
import android.util.DisplayMetrics;

final class HvncRotationWatcher {

    interface Callback {
        void onRotationDetected(int futureEncW, int futureEncH);

        boolean isStreaming();

        boolean isRestartInProgress();

        StreamProfile getProfile();
    }

    private final Context ctx;
    private final Callback callback;
    private DisplayManager.DisplayListener listener;
    private int lastW = 0, lastH = 0;

    HvncRotationWatcher(Context ctx, Callback callback) {
        this.ctx = ctx.getApplicationContext();
        this.callback = callback;
    }

    void setLastDimensions(int w, int h) {
        lastW = w;
        lastH = h;
    }

    void register() {
        if (listener != null) return;
        DisplayManager dm = (DisplayManager) ctx.getSystemService(Context.DISPLAY_SERVICE);
        if (dm == null) return;
        listener =
                new DisplayManager.DisplayListener() {
                    @Override
                    public void onDisplayAdded(int displayId) {}

                    @Override
                    public void onDisplayRemoved(int displayId) {}

                    @Override
                    public void onDisplayChanged(int displayId) {
                        DisplayMetrics m = HvncUtils.fetchScreenMetrics(ctx);
                        if (m == null || m.widthPixels <= 0 || m.heightPixels <= 0) return;
                        if (m.widthPixels == lastW && m.heightPixels == lastH) return;
                        lastW = m.widthPixels;
                        lastH = m.heightPixels;
                        if (!callback.isStreaming() || callback.isRestartInProgress()) return;
                        StreamProfile profile = callback.getProfile();
                        int futureEncW = Math.max(2, m.widthPixels * profile.scalePct / 100) & ~1;
                        int futureEncH = Math.max(2, m.heightPixels * profile.scalePct / 100) & ~1;
                        callback.onRotationDetected(futureEncW, futureEncH);
                    }
                };
        dm.registerDisplayListener(listener, new Handler(ctx.getMainLooper()));
    }

    void unregister() {
        if (listener == null) return;
        DisplayManager dm = (DisplayManager) ctx.getSystemService(Context.DISPLAY_SERVICE);
        if (dm != null) {
            try {
                dm.unregisterDisplayListener(listener);
            } catch (Exception ignored) {
            }
        }
        listener = null;
    }
}
