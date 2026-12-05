package com.fason.app.engine.hvnc;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.projection.MediaProjection;
import android.media.projection.MediaProjectionManager;
import android.os.Build;

import com.fason.app.core.utils.Threads;
import com.fason.app.engine.Engines;
import com.fason.app.engine.ServicePort;

import java.util.concurrent.atomic.AtomicBoolean;

public final class HvncEngine
        implements HvncEncoder.Listener, HvncFrameQueue.Callback, HvncRotationWatcher.Callback {
    private static final java.util.concurrent.ExecutorService STOP_EXEC =
            Threads.singleDaemon("hvnc-stop");
    private static volatile java.util.function.Consumer<Boolean> fgsTypeCallback;

    public interface FrameCallback {
        void onFrame(int streamId, byte[] data, boolean keyframe);

        void onStatus(String status, boolean streaming);

        void onError(String message);

        void onStreamInfo(int width, int height, boolean keyframe);
    }

    private final Context ctx;
    private volatile MediaProjection projection;
    private volatile int cachedResultCode = 0;
    private volatile Intent cachedResultData = null;

    private volatile int streamId;
    private volatile int encodedWidth;
    private volatile int encodedHeight;
    private volatile float inputScaleX = 1f;
    private volatile float inputScaleY = 1f;
    private volatile int lastScreenW = 0;
    private volatile int lastScreenH = 0;
    private volatile StreamProfile profile = StreamProfile.of(StreamProfile.Preset.STANDARD);
    private volatile boolean streamInfoSent = false;
    private final AtomicBoolean streaming = new AtomicBoolean(false);
    private volatile boolean restartInProgress = false;
    private volatile boolean stopRequested = false;
    private volatile int generation = 0;

    private volatile StreamProfile pendingProfile;
    private volatile int pendingStreamId;

    private final HvncEncoder encoderComp;
    private final HvncFrameQueue frameQueue;
    private final HvncRotationWatcher rotationWatcher;
    private volatile FrameCallback callback;

    public HvncEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.frameQueue = new HvncFrameQueue(this);
        this.rotationWatcher = new HvncRotationWatcher(ctx, this);
        this.encoderComp = new HvncEncoder(this);
    }

    public boolean isStreaming() {
        return streaming.get();
    }

    public boolean hasProjectionPermission() {
        return projection != null || (cachedResultCode != 0 && cachedResultData != null);
    }

    public float getInputScaleX() {
        return inputScaleX;
    }

    public float getInputScaleY() {
        return inputScaleY;
    }

    public int getEncodedWidth() {
        return encodedWidth;
    }

    public int getEncodedHeight() {
        return encodedHeight;
    }

    public StreamProfile getProfile() {
        return profile;
    }

    public String getPreset() {
        return profile.presetName();
    }

    public int getStreamId() {
        return streamId;
    }

    public int getGeneration() {
        return generation;
    }

    public void setCallback(FrameCallback cb) {
        this.callback = cb;
    }

    public static void setFgsTypeCallback(java.util.function.Consumer<Boolean> cb) {
        fgsTypeCallback = cb;
    }

    public static boolean needsPermissionRequest() {
        HvncEngine engine = Engines.get() != null ? Engines.get().hvnc() : null;
        return engine == null || engine.projection == null;
    }

    public Intent createScreenCaptureIntent() {
        MediaProjectionManager mpm =
                (MediaProjectionManager) ctx.getSystemService(Context.MEDIA_PROJECTION_SERVICE);
        if (mpm == null) return null;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            try {
                android.media.projection.MediaProjectionConfig config =
                        android.media.projection.MediaProjectionConfig
                                .createConfigForDefaultDisplay();
                return mpm.createScreenCaptureIntent(config);
            } catch (Exception ignored) {
            }
        }
        return mpm.createScreenCaptureIntent();
    }

    public void setProjectionResult(int resultCode, Intent data) {
        STOP_EXEC.execute(
                () -> {
                    try {
                        MediaProjectionManager mpm =
                                (MediaProjectionManager)
                                        ctx.getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                        if (mpm == null
                                || resultCode != android.app.Activity.RESULT_OK
                                || data == null) {
                            onAutoAcceptResult(false, "projection_result_invalid");
                            return;
                        }
                        cachedResultCode = resultCode;
                        cachedResultData = data;
                        ServicePort.fgsRequest(
                                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
                        if (fgsTypeCallback != null) {
                            try {
                                fgsTypeCallback.accept(true);
                            } catch (Exception ignored) {
                            }
                        }
                        projection = mpm.getMediaProjection(resultCode, data);
                        if (projection == null) {
                            ServicePort.fgsRelease(
                                    ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
                            onAutoAcceptResult(false, "getMediaProjection returned null");
                            return;
                        }
                        HvncA11y.notifyProjectionSuccess();
                        if (pendingStreamId > 0 && pendingProfile != null) {
                            start(pendingProfile, pendingStreamId);
                            pendingStreamId = 0;
                            pendingProfile = null;
                        }
                    } catch (SecurityException e) {
                        clearCachedProjection();
                        ServicePort.fgsRelease(
                                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
                        onAutoAcceptResult(false, "security_exception: " + e.getMessage());
                    } catch (Exception e) {
                        clearCachedProjection();
                        ServicePort.fgsRelease(
                                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
                        onAutoAcceptResult(false, "projection_error: " + e.getMessage());
                    }
                });
    }

    public void setPendingStart(StreamProfile profile, int streamId) {
        this.pendingProfile = profile;
        this.pendingStreamId = streamId;
    }

    public void clearPendingStart() {
        pendingStreamId = 0;
    }

    public void enableAutoAccept() {
        HvncA11y.attach(this);
        HvncA11y.enableAutoAccept();
    }

    public void onAutoAcceptResult(boolean ok, String reason) {
        boolean wasActive = HvncA11y.isActive();
        HvncA11y.disableAutoAccept();
        if (!ok && wasActive && callback != null) {
            callback.onError("Auto-accept failed: " + reason);
        }
    }

    public void start(StreamProfile profile, int streamId) {
        if (restartInProgress) return;
        if (!streaming.compareAndSet(false, true)) return;
        this.profile = profile;
        if (!ensureProjection()) {
            streaming.set(false);
            if (callback != null) callback.onError("No projection permission");
            return;
        }
        this.streamId = streamId;
        this.streamInfoSent = false;
        this.generation++;
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
        if (!encoderComp.start()) {
            streaming.set(false);
            stopInternal();
        }
    }

    public void stop() {
        if (restartInProgress) {
            stopRequested = true;
            return;
        }
        HvncA11y.disableAutoAccept();
        clearPendingStart();
        if (!streaming.compareAndSet(true, false)) return;
        FrameCallback cb = callback;
        stopInternal();
        if (cb != null) cb.onStatus("stopped", false);
    }

    public void restart(StreamProfile profile, int streamId) {
        restart(profile, streamId, false);
    }

    public void restart(StreamProfile profile, int streamId, boolean signalPanel) {
        if (restartInProgress) return;
        restartInProgress = true;
        stopRequested = false;
        try {
            if (!streaming.get()) {
                restartInProgress = false;
                if (stopRequested) {
                    stop();
                    return;
                }
                start(profile, streamId);
                return;
            }
            this.profile = profile;
            this.streamId = streamId;
            this.streamInfoSent = false;
            this.generation++;
            streaming.set(false);
            frameQueue.stopSender();
            frameQueue.clear();
            encoderComp.stop();
            if (stopRequested) {
                stopInternal();
                return;
            }
            boolean ok = encoderComp.start();
            if (!ok || stopRequested) {
                stopInternal();
                return;
            }
            streaming.set(true);
            if (callback != null) callback.onStatus(signalPanel ? "restarted" : "streaming", true);
        } catch (Exception e) {
            if (callback != null) callback.onError("Restart failed: " + e.getMessage());
            stopInternal();
        } finally {
            restartInProgress = false;
        }
    }

    public void onAccessibilityEvent(android.view.accessibility.AccessibilityEvent event) {
        HvncA11y.onAccessibilityEvent(event, this);
    }

    public void onBackpressure(boolean active) {
        encoderComp.onBackpressure(active);
    }

    public void requestSyncFrame() {
        encoderComp.requestSyncFrame();
    }

    private boolean ensureProjection() {
        if (projection != null) return true;
        if (cachedResultCode != 0 && cachedResultData != null) {
            ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            try {
                MediaProjectionManager mpm =
                        (MediaProjectionManager)
                                ctx.getSystemService(Context.MEDIA_PROJECTION_SERVICE);
                if (mpm != null)
                    projection = mpm.getMediaProjection(cachedResultCode, cachedResultData);
            } catch (Exception e) {
                projection = null;
            }
            if (projection == null) {
                clearCachedProjection();
                ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
            }
        }
        return projection != null;
    }

    private void clearCachedProjection() {
        cachedResultCode = 0;
        cachedResultData = null;
    }

    private void stopInternal() {
        frameQueue.stopSender();
        frameQueue.clear();
        streamInfoSent = false;
        encoderComp.stop();
        rotationWatcher.unregister();
        if (encoderComp.getVirtualDisplay() != null) {
            try {
                encoderComp.getVirtualDisplay().release();
            } catch (Exception ignored) {
            }
            encoderComp.setVirtualDisplay(null);
        }
        if (projection != null) {
            try {
                projection.stop();
            } catch (Exception ignored) {
            }
            projection = null;
        }
        clearCachedProjection();
        stopRequested = false;
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION);
    }

    @Override
    public Context getContext() {
        return ctx;
    }

    @Override
    public MediaProjection getProjection() {
        return projection;
    }

    @Override
    public boolean isRestartInProgress() {
        return restartInProgress;
    }

    @Override
    public void setEncodedDimensions(int w, int h) {
        encodedWidth = w;
        encodedHeight = h;
    }

    @Override
    public void setInputScale(float x, float y) {
        inputScaleX = x;
        inputScaleY = y;
    }

    @Override
    public int getLastScreenW() {
        return lastScreenW;
    }

    @Override
    public int getLastScreenH() {
        return lastScreenH;
    }

    @Override
    public void setLastScreen(int w, int h) {
        lastScreenW = w;
        lastScreenH = h;
    }

    @Override
    public void setStreamInfoSent(boolean v) {
        streamInfoSent = v;
    }

    @Override
    public boolean isStreamInfoSent() {
        return streamInfoSent;
    }

    @Override
    public boolean isDropUntilKeyframe() {
        return frameQueue.isDropUntilKeyframe();
    }

    @Override
    public HvncFrameQueue getFrameQueue() {
        return frameQueue;
    }

    @Override
    public HvncRotationWatcher getRotationWatcher() {
        return rotationWatcher;
    }

    @Override
    public void onStreamInfo(int w, int h, boolean keyframe) {
        FrameCallback cb = callback;
        if (cb != null) cb.onStreamInfo(w, h, keyframe);
    }

    @Override
    public void onStatus(String status, boolean streaming) {
        FrameCallback cb = callback;
        if (cb != null) cb.onStatus(status, streaming);
    }

    @Override
    public void onError(String message) {
        FrameCallback cb = callback;
        if (cb != null) cb.onError(message);
    }

    @Override
    public void requestStop() {
        STOP_EXEC.execute(this::stop);
    }

    @Override
    public void onFrame(int streamId, byte[] data, boolean keyframe) {
        FrameCallback cb = callback;
        if (cb != null) cb.onFrame(streamId, data, keyframe);
    }

    @Override
    public void onKeyframeRequested() {
        encoderComp.requestSyncFrame();
    }

    @Override
    public void onRotationDetected(int futureEncW, int futureEncH) {
        FrameCallback cb = callback;
        if (cb != null) cb.onStreamInfo(futureEncW, futureEncH, true);
        STOP_EXEC.execute(() -> restart(profile, streamId, true));
    }
}
