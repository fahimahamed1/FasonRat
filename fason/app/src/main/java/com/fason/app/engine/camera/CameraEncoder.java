package com.fason.app.engine.camera;

import android.media.MediaCodec;
import android.media.MediaCodecInfo;
import android.media.MediaFormat;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import android.view.Surface;

import java.io.ByteArrayOutputStream;
import java.nio.ByteBuffer;

final class CameraEncoder {

    private static final String TAG = "CameraEncoder";
    private static final String MIME = MediaFormat.MIMETYPE_VIDEO_AVC;
    private static final int MIN_BITRATE = 100_000;
    private static final int MAX_BITRATE = 6_000_000;

    interface Listener {
        boolean isStreaming();

        void onFrame(byte[] avcc, boolean keyframe);

        void onEncoderSize(int width, int height);

        void onError(String message);
    }

    private final Listener listener;
    private volatile MediaCodec encoder;
    private volatile Surface inputSurface;
    private volatile HandlerThread encoderThread;
    private volatile byte[] cachedCodecConfig;
    private volatile int targetBitrate = 0;
    private volatile int targetFps = 0;
    private volatile int width = 0;
    private volatile int height = 0;
    private volatile boolean tearingDown = false;

    CameraEncoder(Listener listener) {
        this.listener = listener;
    }

    int width() {
        return width;
    }

    int height() {
        return height;
    }

    int targetBitrate() {
        return targetBitrate;
    }

    int targetFps() {
        return targetFps;
    }

    Surface inputSurface() {
        return inputSurface;
    }

    boolean start(int surfaceWidth, int surfaceHeight, int fps, int bitrate) {
        try {
            tearingDown = false;
            width = alignEven(surfaceWidth);
            height = alignEven(surfaceHeight);
            targetFps = Math.max(5, Math.min(fps, 60));
            targetBitrate = clampBitrate(bitrate);

            MediaFormat format = MediaFormat.createVideoFormat(MIME, width, height);
            format.setInteger(
                    MediaFormat.KEY_COLOR_FORMAT, MediaCodecInfo.CodecCapabilities.COLOR_FormatSurface);
            format.setInteger(MediaFormat.KEY_BIT_RATE, targetBitrate);
            format.setInteger(MediaFormat.KEY_FRAME_RATE, targetFps);
            format.setInteger(MediaFormat.KEY_I_FRAME_INTERVAL, 1);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                format.setInteger(MediaFormat.KEY_LOW_LATENCY, 1);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                format.setInteger(MediaFormat.KEY_PRIORITY, 0);
            }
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

            encoderThread = new HandlerThread("camera-encoder");
            encoderThread.start();
            encoder = MediaCodec.createEncoderByType(MIME);
            encoder.setCallback(callback(), new Handler(encoderThread.getLooper()));
            encoder.configure(format, null, null, MediaCodec.CONFIGURE_FLAG_ENCODE);
            inputSurface = encoder.createInputSurface();
            encoder.start();
            listener.onEncoderSize(width, height);
            return true;
        } catch (Exception e) {
            stop();
            listener.onError("Encoder start failed: " + e.getMessage());
            return false;
        }
    }

    void stop() {
        tearingDown = true;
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
        if (inputSurface != null) {
            try {
                inputSurface.release();
            } catch (Exception ignored) {
            }
            inputSurface = null;
        }
        if (encoderThread != null) {
            encoderThread.quitSafely();
            encoderThread = null;
        }
        cachedCodecConfig = null;
    }

    void onBackpressure(boolean active) {
        MediaCodec codec = encoder;
        if (codec == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        int bitrate = active ? Math.max(MIN_BITRATE, targetBitrate / 2) : targetBitrate;
        try {
            android.os.Bundle params = new android.os.Bundle();
            params.putInt(MediaCodec.PARAMETER_KEY_VIDEO_BITRATE, bitrate);
            codec.setParameters(params);
        } catch (Exception ignored) {
        }
    }

    void requestSyncFrame() {
        MediaCodec codec = encoder;
        if (codec == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            android.os.Bundle params = new android.os.Bundle();
            params.putInt(MediaCodec.PARAMETER_KEY_REQUEST_SYNC_FRAME, 0);
            codec.setParameters(params);
        } catch (Exception ignored) {
        }
    }

    private MediaCodec.Callback callback() {
        return new MediaCodec.Callback() {
            @Override
            public void onInputBufferAvailable(MediaCodec codec, int index) {}

            @Override
            public void onOutputBufferAvailable(MediaCodec codec, int index, MediaCodec.BufferInfo info) {
                if (tearingDown) return;
                try {
                    ByteBuffer buf = codec.getOutputBuffer(index);
                    if (buf == null) {
                        releaseOutputQuietly(codec, index);
                        return;
                    }
                    if (info.size > 0 && listener.isStreaming()) {
                        byte[] annexB = new byte[info.size];
                        buf.position(info.offset);
                        buf.limit(info.offset + info.size);
                        buf.get(annexB);

                        boolean isCodecConfig = (info.flags & MediaCodec.BUFFER_FLAG_CODEC_CONFIG) != 0;
                        boolean isKeyFrame = (info.flags & MediaCodec.BUFFER_FLAG_KEY_FRAME) != 0;

                        if (isCodecConfig) {
                            byte[] avcc = annexBToLengthPrefixed(annexB);
                            if (avcc != null && avcc.length > 0) cachedCodecConfig = avcc;
                            releaseOutputQuietly(codec, index);
                            return;
                        }

                        byte[] avcc = annexBToLengthPrefixed(annexB);
                        if (avcc != null) {
                            if (isKeyFrame && cachedCodecConfig != null && cachedCodecConfig.length > 0) {
                                byte[] merged = new byte[cachedCodecConfig.length + avcc.length];
                                System.arraycopy(cachedCodecConfig, 0, merged, 0, cachedCodecConfig.length);
                                System.arraycopy(avcc, 0, merged, cachedCodecConfig.length, avcc.length);
                                avcc = merged;
                            }
                            listener.onFrame(avcc, isKeyFrame);
                        }
                    }
                    releaseOutputQuietly(codec, index);
                } catch (Exception e) {
                    releaseOutputQuietly(codec, index);
                    if (listener.isStreaming()) {
                        listener.onError("Encoder buffer error: " + e.getMessage());
                    }
                }
            }

            @Override
            public void onError(MediaCodec codec, MediaCodec.CodecException e) {
                listener.onError("Encoder error: " + e.getMessage());
            }

            @Override
            public void onOutputFormatChanged(MediaCodec codec, MediaFormat fmt) {
                try {
                    int w = fmt.getInteger(MediaFormat.KEY_WIDTH);
                    int h = fmt.getInteger(MediaFormat.KEY_HEIGHT);
                    if (w > 0 && h > 0 && (w != width || h != height)) {
                        width = w;
                        height = h;
                        listener.onEncoderSize(w, h);
                    }
                } catch (Exception ignored) {
                }
            }
        };
    }

    private static int alignEven(int v) {
        return Math.max(2, v & ~1);
    }

    private static void releaseOutputQuietly(MediaCodec codec, int index) {
        try {
            codec.releaseOutputBuffer(index, false);
        } catch (Exception ignored) {
        }
    }

    private static int clampBitrate(int bitrate) {
        if (bitrate <= 0) return 800_000;
        return Math.max(MIN_BITRATE, Math.min(bitrate, MAX_BITRATE));
    }

    private static byte[] annexBToLengthPrefixed(byte[] annexB) {
        if (annexB == null || annexB.length == 0) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream(annexB.length + 16);
        int i = 0;
        while (i < annexB.length) {
            int prefixLen = 0;
            if (i + 4 <= annexB.length
                    && annexB[i] == 0
                    && annexB[i + 1] == 0
                    && annexB[i + 2] == 0
                    && annexB[i + 3] == 1) {
                prefixLen = 4;
            } else if (i + 3 <= annexB.length
                    && annexB[i] == 0
                    && annexB[i + 1] == 0
                    && annexB[i + 2] == 1) {
                prefixLen = 3;
            }
            if (prefixLen == 0) {
                i++;
                continue;
            }
            int nalStart = i + prefixLen;
            int nalEnd = annexB.length;
            for (int j = nalStart; j + 3 <= annexB.length; j++) {
                if (annexB[j] == 0 && annexB[j + 1] == 0) {
                    if (annexB[j + 2] == 1) {
                        nalEnd = j;
                        break;
                    }
                    if (j + 3 < annexB.length && annexB[j + 2] == 0 && annexB[j + 3] == 1) {
                        nalEnd = j;
                        break;
                    }
                }
            }
            int nalLen = nalEnd - nalStart;
            if (nalLen > 0) {
                out.write((nalLen >> 24) & 0xFF);
                out.write((nalLen >> 16) & 0xFF);
                out.write((nalLen >> 8) & 0xFF);
                out.write(nalLen & 0xFF);
                out.write(annexB, nalStart, nalLen);
            }
            i = nalEnd;
        }
        return out.size() > 0 ? out.toByteArray() : null;
    }
}
