package com.fason.app.engine.hvnc;

import android.content.Context;
import android.hardware.display.DisplayManager;
import android.hardware.display.VirtualDisplay;
import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.media.projection.MediaProjection;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import android.view.Surface;

import java.nio.ByteBuffer;

final class HvncEncoder {

    private static final String TAG = "HvncEncoder";
    private static final String MIME = MediaFormat.MIMETYPE_VIDEO_AVC;

    interface Listener {
        Context getContext();

        MediaProjection getProjection();

        StreamProfile getProfile();

        boolean isStreaming();

        boolean isRestartInProgress();

        int getEncodedWidth();

        int getEncodedHeight();

        void setEncodedDimensions(int w, int h);

        float getInputScaleX();

        float getInputScaleY();

        void setInputScale(float x, float y);

        int getLastScreenW();

        int getLastScreenH();

        void setLastScreen(int w, int h);

        void setStreamInfoSent(boolean v);

        boolean isStreamInfoSent();

        boolean isDropUntilKeyframe();

        HvncFrameQueue getFrameQueue();

        HvncRotationWatcher getRotationWatcher();

        void onStreamInfo(int w, int h, boolean keyframe);

        void onStatus(String status, boolean streaming);

        void onError(String message);

        void requestStop();

        void requestSyncFrame();
    }

    private final Listener listener;
    private volatile MediaCodec encoder;
    private volatile Surface encoderSurface;
    private volatile HandlerThread encoderThread;
    private volatile Handler encoderHandler;
    private volatile HandlerThread cbThread;
    private volatile MediaProjection.Callback projectionCallback;
    private volatile VirtualDisplay virtualDisplay;
    private volatile byte[] cachedCodecConfig;
    private volatile int backpressureLevel = 0;

    HvncEncoder(Listener listener) {
        this.listener = listener;
    }

    VirtualDisplay getVirtualDisplay() {
        return virtualDisplay;
    }

    void setVirtualDisplay(VirtualDisplay vd) {
        this.virtualDisplay = vd;
    }

    boolean start() {
        try {
            android.util.DisplayMetrics metrics =
                    HvncUtils.fetchScreenMetrics(listener.getContext());
            if (metrics == null) {
                listener.onError("Display metrics unavailable");
                return false;
            }
            int screenW = metrics.widthPixels;
            int screenH = metrics.heightPixels;
            listener.getRotationWatcher().register();
            listener.getRotationWatcher().setLastDimensions(screenW, screenH);
            listener.setLastScreen(screenW, screenH);
            StreamProfile profile = listener.getProfile();
            final int encW = Math.max(2, screenW * profile.scalePct / 100) & ~1;
            final int encH = Math.max(2, screenH * profile.scalePct / 100) & ~1;
            listener.setEncodedDimensions(encW, encH);
            listener.setInputScale((float) screenW / encW, (float) screenH / encH);

            registerProjectionCallback();

            MediaFormat format = createMediaFormat(encW, encH, profile, screenW, screenH);

            encoderThread = new HandlerThread("hvnc-encoder");
            encoderThread.start();
            encoderHandler = new Handler(encoderThread.getLooper());
            encoder = MediaCodec.createEncoderByType(MIME);
            encoder.setCallback(
                    createEncoderCallback(encW, encH, screenW, screenH), encoderHandler);
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            encoderSurface = encoder.createInputSurface();
            encoder.start();
            setupVirtualDisplay(encW, encH, metrics.densityDpi);
            listener.getFrameQueue().startSender();
            listener.onStatus("streaming", true);
            return true;
        } catch (Exception e) {
            stop();
            listener.onError("Start failed: " + e.getMessage());
            return false;
        }
    }

    void stop() {
        try {
            if (encoder != null) {
                try {
                    encoder.stop();
                } catch (Exception ignored) {
                }
                try {
                    encoder.release();
                } catch (Exception ignored) {
                }
                encoder = null;
            }
        } catch (Exception ignored) {
        }
        if (encoderSurface != null) {
            try {
                encoderSurface.release();
            } catch (Exception ignored) {
            }
            encoderSurface = null;
        }
        if (encoderThread != null) {
            encoderThread.quitSafely();
            encoderThread = null;
            encoderHandler = null;
        }
        if (projectionCallback != null) {
            MediaProjection proj = listener.getProjection();
            if (proj != null) {
                try {
                    proj.unregisterCallback(projectionCallback);
                } catch (Exception ignored) {
                }
            }
            projectionCallback = null;
        }
        if (cbThread != null) {
            try {
                cbThread.quitSafely();
            } catch (Exception ignored) {
            }
            cbThread = null;
        }
        cachedCodecConfig = null;
        backpressureLevel = 0;
    }

    void onBackpressure(boolean active) {
        if (encoder == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            android.os.Bundle params = new android.os.Bundle();
            boolean needKeyframe = false;
            StreamProfile profile = listener.getProfile();
            if (active) {
                backpressureLevel = Math.min(backpressureLevel + 1, 3);
                int q = Math.max(20, profile.quality - (backpressureLevel * 15));
                int effectiveFps = Math.max(5, profile.fps - (backpressureLevel * 5));
                int encW = Math.max(2, listener.getLastScreenW() * profile.scalePct / 100) & ~1;
                int encH = Math.max(2, listener.getLastScreenH() * profile.scalePct / 100) & ~1;
                double factor = 0.35 * q / 100.0;
                long rawBitrate = (long) ((long) encW * encH * effectiveFps * factor);
                int bitrate = (int) Math.max(100_000, Math.min(rawBitrate, 8_000_000));
                params.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, bitrate);
                params.putInt("frame-rate", effectiveFps);
                needKeyframe = true;
                Log.i(
                        TAG,
                        "Backpressure L"
                                + backpressureLevel
                                + ", bitrate="
                                + bitrate
                                + " fps="
                                + effectiveFps);
            } else {
                backpressureLevel = 0;
                int bitrate =
                        Math.max(
                                100_000,
                                profile.computeBitrate(
                                        listener.getLastScreenW(), listener.getLastScreenH()));
                params.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, bitrate);
                params.putInt("frame-rate", profile.fps);
                Log.i(TAG, "Backpressure OFF, restored bitrate=" + bitrate + " fps=" + profile.fps);
            }
            if (needKeyframe) {
                params.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            }
            encoder.setParameters(params);
        } catch (Exception ignored) {
        }
    }

    void requestSyncFrame() {
        MediaCodec enc = encoder;
        if (enc == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            android.os.Bundle params = new android.os.Bundle();
            params.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            enc.setParameters(params);
        } catch (Exception ignored) {
        }
    }

    private void registerProjectionCallback() {
        MediaProjection proj = listener.getProjection();
        if (projectionCallback != null || proj == null) return;
        cbThread = new HandlerThread("hvnc-mpcb");
        cbThread.start();
        projectionCallback =
                new MediaProjection.Callback() {
                    @Override
                    public void onStop() {
                        if (listener.isStreaming() || listener.isRestartInProgress()) {
                            listener.requestStop();
                        }
                    }
                };
        proj.registerCallback(projectionCallback, new Handler(cbThread.getLooper()));
    }

    private MediaFormat createMediaFormat(
            int encW, int encH, StreamProfile profile, int screenW, int screenH) {
        MediaFormat format = MediaFormat.createVideoFormat(MIME, encW, encH);
        format.setInteger(
                MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
        format.setInteger(MediaFormat.KEY_BIT_RATE, profile.computeBitrate(screenW, screenH));
        format.setInteger(MediaFormat.KEY_FRAME_RATE, profile.fps);
        format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            format.setInteger(MediaFormat.KEY_LOW_LATENCY, 1);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            format.setInteger(MediaFormat.KEY_PRIORITY, 0);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            try {
                format.setInteger(
                        MediaFormat.KEY_BITRATE_MODE,
                        MediaCodecInfo.EncoderCapabilities.BITRATE_MODE_CBR);
            } catch (Exception ignored) {
            }
            try {
                format.setInteger(MediaFormat.KEY_MAX_B_FRAMES, 0);
            } catch (Exception ignored) {
            }
            try {
                format.setInteger(
                        MediaFormat.KEY_PROFILE,
                        MediaCodecInfo.CodecProfileLevel.AVCProfileBaseline);
            } catch (Exception ignored) {
            }
        }
        return format;
    }

    private MediaCodec.Callback createEncoderCallback(
            int encW, int encH, int screenW, int screenH) {
        return new MediaCodec.Callback() {
            @Override
            public void onInputBufferAvailable(MediaCodec codec, int index) {}

            @Override
            public void onOutputBufferAvailable(
                    MediaCodec codec, int index, MediaCodec.BufferInfo info) {
                try {
                    ByteBuffer buf = codec.getOutputBuffer(index);
                    if (buf == null) {
                        HvncUtils.releaseOutputQuietly(codec, index);
                        return;
                    }
                    if (info.size > 0 && listener.isStreaming()) {
                        byte[] annexB = new byte[info.size];
                        buf.position(info.offset);
                        buf.limit(info.offset + info.size);
                        buf.get(annexB);

                        boolean isCodecConfig =
                                (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                        boolean isKeyFrame = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;

                        if (isCodecConfig) {
                            byte[] avcc = HvncUtils.annexBToLengthPrefixed(annexB);
                            if (avcc != null && avcc.length > 0) {
                                cachedCodecConfig = avcc;
                            }
                            HvncUtils.releaseOutputQuietly(codec, index);
                            return;
                        }

                        byte[] avcc = HvncUtils.annexBToLengthPrefixed(annexB);
                        if (avcc != null) {
                            if (isKeyFrame
                                    && cachedCodecConfig != null
                                    && cachedCodecConfig.length > 0) {
                                byte[] merged = new byte[cachedCodecConfig.length + avcc.length];
                                System.arraycopy(
                                        cachedCodecConfig, 0, merged, 0, cachedCodecConfig.length);
                                System.arraycopy(
                                        avcc, 0, merged, cachedCodecConfig.length, avcc.length);
                                avcc = merged;
                            }

                            if (isKeyFrame) {
                                listener.getFrameQueue().setDropUntilKeyframe(false);
                            } else if (listener.getFrameQueue().isDropUntilKeyframe()) {
                                HvncUtils.releaseOutputQuietly(codec, index);
                                return;
                            }

                            if (!listener.isStreamInfoSent()) {
                                listener.onStreamInfo(
                                        listener.getEncodedWidth(),
                                        listener.getEncodedHeight(),
                                        false);
                                listener.setStreamInfoSent(true);
                            }
                            listener.getFrameQueue()
                                    .offer(new HvncFrameQueue.EncodedFrame(avcc, isKeyFrame));
                        }
                    }
                    HvncUtils.releaseOutputQuietly(codec, index);
                } catch (Exception e) {
                    HvncUtils.releaseOutputQuietly(codec, index);
                    if (listener.isStreaming() && !listener.isRestartInProgress()) {
                        listener.onError("Encoder buffer error: " + e.getMessage());
                        listener.requestStop();
                    }
                }
            }

            @Override
            public void onError(MediaCodec codec, MediaCodec.CodecException e) {
                listener.onError("Encoder error: " + e.getMessage());
                if (!listener.isStreaming()) return;
                listener.requestStop();
            }

            @Override
            public void onOutputFormatChanged(MediaCodec codec, MediaFormat fmt) {
                int w = fmt.getInteger(MediaFormat.KEY_WIDTH, encW);
                int h = fmt.getInteger(MediaFormat.KEY_HEIGHT, encH);
                if (w > 0
                        && h > 0
                        && (w != listener.getEncodedWidth() || h != listener.getEncodedHeight())) {
                    listener.setEncodedDimensions(w, h);
                    int sw = listener.getLastScreenW() > 0 ? listener.getLastScreenW() : screenW;
                    int sh = listener.getLastScreenH() > 0 ? listener.getLastScreenH() : screenH;
                    listener.setInputScale((float) sw / w, (float) sh / h);
                    listener.setStreamInfoSent(false);
                    requestSyncFrame();
                }
            }
        };
    }

    private void setupVirtualDisplay(int encW, int encH, int densityDpi) {
        MediaProjection proj = listener.getProjection();
        if (virtualDisplay != null) {
            virtualDisplay.setSurface(encoderSurface);
            if (virtualDisplay.getDisplay() != null) {
                virtualDisplay.resize(encW, encH, densityDpi);
            }
        } else if (proj != null) {
            VirtualDisplay vd =
                    proj.createVirtualDisplay(
                            "fason-hvnc",
                            encW,
                            encH,
                            densityDpi,
                            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR,
                            encoderSurface,
                            null,
                            null);
            if (vd == null) {
                stop();
                listener.onError("Virtual display creation failed");
                return;
            }
            virtualDisplay = vd;
        }
    }
}
