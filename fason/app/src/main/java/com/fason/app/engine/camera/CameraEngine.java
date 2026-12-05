package com.fason.app.engine.camera;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageFormat;
import android.graphics.Matrix;
import android.graphics.Rect;
import android.graphics.YuvImage;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageCapture;
import androidx.camera.core.ImageCaptureException;
import androidx.camera.core.ImageProxy;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.video.FileOutputOptions;
import androidx.camera.video.PendingRecording;
import androidx.camera.video.Quality;
import androidx.camera.video.QualitySelector;
import androidx.camera.video.Recorder;
import androidx.camera.video.Recording;
import androidx.camera.video.VideoCapture;
import androidx.camera.video.VideoRecordEvent;
import androidx.core.content.ContextCompat;

import com.fason.app.core.utils.Threads;
import com.fason.app.engine.ServicePort;
import com.google.common.util.concurrent.ListenableFuture;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.nio.ByteBuffer;
import java.util.concurrent.Executor;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public final class CameraEngine {
    private static final String TAG = "CameraEngine";
    private static final long PROVIDER_AWAIT_MS = 3000;
    private static final long MAX_RECORD_MS = 30 * 60 * 1000L;
    private static final int MAX_CAPTURE_BYTES = 10 * 1024 * 1024;

    public interface PhotoCallback {
        void onPhoto(byte[] jpeg, int cameraId);

        void onError(String message, int cameraId);
    }

    public interface VideoCallback {
        void onStatus(String status, int cameraId);

        void onVideo(File file, int cameraId);

        void onError(String message, int cameraId);
    }

    public interface StreamCallback {
        void onStatus(String status, int cameraId, int rotation);

        void onFrame(byte[] jpeg, int cameraId);

        void onError(String message, int cameraId);
    }

    private final Context ctx;
    private final Executor mainExec;
    private final ExecutorService camExec;
    private final ExecutorService sendExec;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Object providerLock = new Object();
    private volatile ProcessCameraProvider provider;
    private volatile ListenableFuture<ProcessCameraProvider> providerFuture;
    private volatile Camera camera;
    private volatile Recording recording;
    private volatile File videoFile;
    private volatile Runnable maxRecordTask;
    private final AtomicBoolean capturing = new AtomicBoolean(false);
    private final AtomicBoolean recordingActive = new AtomicBoolean(false);
    private final AtomicBoolean streaming = new AtomicBoolean(false);
    private volatile int streamQuality = 40;
    private volatile int streamIntervalMs = 100;
    private volatile int streamRotation = 0;
    private volatile int streamWidth = 0;
    private volatile int streamHeight = 0;
    private volatile long lastFrameTime = 0;
    private volatile long streamStartedAt = 0;
    private volatile long streamFrameCount = 0;
    private volatile long streamBytesSent = 0;
    private volatile boolean streamTorch = false;
    private volatile float streamZoom = 1.0f;
    private volatile boolean recordingStatusSent = false;

    public CameraEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.mainExec = ContextCompat.getMainExecutor(this.ctx);
        this.camExec = Threads.singleDaemon("camera");
        this.sendExec = Threads.singleDaemon("camera-send");
        init();
    }

    private void init() {
        camExec.execute(
                () -> {
                    try {
                        ListenableFuture<ProcessCameraProvider> future =
                                ProcessCameraProvider.getInstance(ctx);
                        synchronized (providerLock) {
                            providerFuture = future;
                        }
                        future.addListener(
                                () -> {
                                    try {
                                        synchronized (providerLock) {
                                            provider = future.get();
                                            providerFuture = null;
                                            providerLock.notifyAll();
                                        }
                                    } catch (Exception e) {
                                        Log.e(TAG, "ProcessCameraProvider get failed", e);
                                    }
                                },
                                mainExec);
                    } catch (Exception e) {
                        Log.e(TAG, "Camera init failed", e);
                    }
                });
    }

    private ProcessCameraProvider ensureProvider() throws Exception {
        ProcessCameraProvider p = provider;
        if (p != null) return p;
        synchronized (providerLock) {
            if (provider != null) return provider;
            if (providerFuture == null) {
                providerFuture = ProcessCameraProvider.getInstance(ctx);
            }
            try {
                provider = providerFuture.get(PROVIDER_AWAIT_MS, TimeUnit.MILLISECONDS);
                providerFuture = null;
            } catch (Exception e) {
                throw new IllegalStateException("Camera provider unavailable", e);
            }
            return provider;
        }
    }

    private boolean hasCameraPermission() {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.CAMERA)
                == PackageManager.PERMISSION_GRANTED;
    }

    public JSONObject listCameras() throws Exception {
        JSONObject result = new JSONObject();
        ProcessCameraProvider p;
        try {
            p = ensureProvider();
        } catch (Exception e) {
            result.put("error", "Camera not ready");
            return result;
        }
        JSONArray cams = new JSONArray();
        try {
            CameraSelector back =
                    new CameraSelector.Builder()
                            .requireLensFacing(CameraSelector.LENS_FACING_BACK)
                            .build();
            CameraSelector front =
                    new CameraSelector.Builder()
                            .requireLensFacing(CameraSelector.LENS_FACING_FRONT)
                            .build();
            if (p.hasCamera(back)) cams.put(cameraInfo(0));
            if (p.hasCamera(front)) cams.put(cameraInfo(1));
        } catch (Exception ignored) {
        }
        result.put("cameras", cams);
        result.put("hasPermission", hasCameraPermission());
        return result;
    }

    private JSONObject cameraInfo(int camId) {
        JSONObject c = new JSONObject();
        try {
            c.put("id", camId);
            c.put("name", camId == 1 ? "Front" : "Back");
            android.hardware.camera2.CameraManager cm =
                    (android.hardware.camera2.CameraManager)
                            ctx.getSystemService(Context.CAMERA_SERVICE);
            if (cm == null) {
                c.put("hasFlash", false);
                c.put("maxZoom", 1.0);
                return c;
            }
            int desiredFacing =
                    camId == 1
                            ? android.hardware.camera2.CameraCharacteristics.LENS_FACING_FRONT
                            : android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK;
            for (String id : cm.getCameraIdList()) {
                try {
                    android.hardware.camera2.CameraCharacteristics cc =
                            cm.getCameraCharacteristics(id);
                    Integer facing =
                            cc.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);
                    if (facing == null || facing != desiredFacing) continue;
                    Boolean flash =
                            cc.get(
                                    android.hardware.camera2.CameraCharacteristics
                                            .FLASH_INFO_AVAILABLE);
                    c.put("hasFlash", flash != null && flash);
                    Float maxZoom =
                            cc.get(
                                    android.hardware.camera2.CameraCharacteristics
                                            .SCALER_AVAILABLE_MAX_DIGITAL_ZOOM);
                    c.put("maxZoom", maxZoom != null ? Math.max(1.0f, maxZoom) : 8.0f);
                    break;
                } catch (Exception ignored) {
                }
            }
        } catch (Exception ignored) {
        }
        return c;
    }

    public JSONObject status() {
        JSONObject data = new JSONObject();
        try {
            data.put("capturing", capturing.get());
            data.put("recording", recordingActive.get());
            data.put("streaming", streaming.get());
            data.put("providerReady", provider != null);
            data.put("hasPermission", hasCameraPermission());
        } catch (Exception ignored) {
        }
        return data;
    }

    public void capture(int camId, String flashMode, int jpegQuality, PhotoCallback cb) {
        if (!hasCameraPermission()) {
            cb.onError("Camera permission not granted", camId);
            return;
        }
        if (capturing.get() || recordingActive.get() || streaming.get()) {
            cb.onError("Camera busy", camId);
            return;
        }
        if (!capturing.compareAndSet(false, true)) {
            cb.onError("Capture already in flight", camId);
            return;
        }
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        camExec.execute(
                () -> {
                    try {
                        ProcessCameraProvider p = ensureProvider();
                        ImageCapture ic =
                                new ImageCapture.Builder()
                                        .setFlashMode(flashMode(flashMode))
                                        .setCaptureMode(ImageCapture.CAPTURE_MODE_MAXIMIZE_QUALITY)
                                        .build();
                        CameraSelector selector = cameraSelector(camId);
                        bindOnMain(
                                p,
                                ic,
                                selector,
                                () ->
                                        ic.takePicture(
                                                mainExec,
                                                new ImageCapture.OnImageCapturedCallback() {
                                                    @Override
                                                    public void onCaptureSuccess(ImageProxy image) {
                                                        camExec.execute(
                                                                () -> {
                                                                    try {
                                                                        byte[] jpeg =
                                                                                imageProxyToJpeg(
                                                                                        image,
                                                                                        camId,
                                                                                        jpegQuality,
                                                                                        true,
                                                                                        true);
                                                                        if (jpeg == null) {
                                                                            cb.onError(
                                                                                    "JPEG encode"
                                                                                        + " returned"
                                                                                        + " null",
                                                                                    camId);
                                                                        } else {
                                                                            cb.onPhoto(jpeg, camId);
                                                                        }
                                                                    } catch (Exception e) {
                                                                        cb.onError(
                                                                                "JPEG encode"
                                                                                    + " failed: "
                                                                                        + e
                                                                                                .getMessage(),
                                                                                camId);
                                                                    } finally {
                                                                        image.close();
                                                                        capturing.set(false);
                                                                        unbindOnMain();
                                                                        ServicePort.fgsRelease(
                                                                                ServiceInfo
                                                                                        .FOREGROUND_SERVICE_TYPE_CAMERA);
                                                                    }
                                                                });
                                                    }

                                                    @Override
                                                    public void onError(ImageCaptureException exc) {
                                                        capturing.set(false);
                                                        unbindOnMain();
                                                        ServicePort.fgsRelease(
                                                                ServiceInfo
                                                                        .FOREGROUND_SERVICE_TYPE_CAMERA);
                                                        cb.onError(exc.getMessage(), camId);
                                                    }
                                                }),
                                () -> failCapture(cb, camId, "Bind failed"));
                    } catch (Exception e) {
                        failCapture(cb, camId, "Capture failed: " + e.getMessage());
                    }
                });
    }

    private void failCapture(PhotoCallback cb, int camId, String message) {
        capturing.set(false);
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        unbindOnMain();
        cb.onError(message, camId);
    }

    public void startRecording(int camId, String quality, boolean audio, VideoCallback cb) {
        if (!hasCameraPermission()) {
            cb.onError("Camera permission not granted", camId);
            return;
        }
        if (capturing.get() || streaming.get()) {
            cb.onError("Camera busy", camId);
            return;
        }
        if (!recordingActive.compareAndSet(false, true)) {
            cb.onError("Already recording", camId);
            return;
        }
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        final boolean useAudio = audio && hasAudioPermission();
        if (useAudio) ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        recordingStatusSent = false;
        camExec.execute(
                () -> {
                    try {
                        ProcessCameraProvider p = ensureProvider();
                        Recorder recorder =
                                new Recorder.Builder()
                                        .setQualitySelector(
                                                QualitySelector.from(qualityFromString(quality)))
                                        .build();
                        VideoCapture<Recorder> vc = new VideoCapture.Builder<>(recorder).build();
                        File cache = ctx.getCacheDir();
                        videoFile = File.createTempFile("vid_", ".mp4", cache);
                        FileOutputOptions opts = new FileOutputOptions.Builder(videoFile).build();
                        CameraSelector selector = cameraSelector(camId);
                        bindOnMain(
                                p,
                                vc,
                                selector,
                                () -> {
                                    PendingRecording pr =
                                            vc.getOutput().prepareRecording(ctx, opts);
                                    if (useAudio) {
                                        pr = pr.withAudioEnabled();
                                    }
                                    recording =
                                            pr.start(
                                                    ContextCompat.getMainExecutor(ctx),
                                                    event -> {
                                                        if (event
                                                                instanceof
                                                                VideoRecordEvent.Status) {
                                                            if (!recordingStatusSent) {
                                                                recordingStatusSent = true;
                                                                cb.onStatus("recording", camId);
                                                            }
                                                        } else if (event
                                                                instanceof
                                                                VideoRecordEvent.Finalize) {
                                                            VideoRecordEvent.Finalize fin =
                                                                    (VideoRecordEvent.Finalize)
                                                                            event;
                                                            if (maxRecordTask != null) {
                                                                handler.removeCallbacks(
                                                                        maxRecordTask);
                                                                maxRecordTask = null;
                                                            }
                                                            recordingActive.set(false);
                                                            recording = null;
                                                            unbindOnMain();
                                                            ServicePort.fgsRelease(
                                                                    ServiceInfo
                                                                            .FOREGROUND_SERVICE_TYPE_CAMERA);
                                                            if (useAudio)
                                                                ServicePort.fgsRelease(
                                                                        ServiceInfo
                                                                                .FOREGROUND_SERVICE_TYPE_MICROPHONE);
                                                            if (fin.hasError()) {
                                                                if (videoFile != null)
                                                                    videoFile.delete();
                                                                cb.onError(
                                                                        "Record failed: "
                                                                                + fin.getError(),
                                                                        camId);
                                                            } else {
                                                                cb.onVideo(videoFile, camId);
                                                            }
                                                        }
                                                    });
                                    maxRecordTask =
                                            () -> {
                                                if (recordingActive.get()) {
                                                    Log.i(
                                                            TAG,
                                                            "Max recording duration reached,"
                                                                + " stopping");
                                                    stopRecording();
                                                }
                                            };
                                    handler.postDelayed(maxRecordTask, MAX_RECORD_MS);
                                },
                                () -> failRecord(cb, camId, "Bind failed", useAudio));
                    } catch (Exception e) {
                        failRecord(cb, camId, "Record start failed: " + e.getMessage(), useAudio);
                    }
                });
    }

    private void failRecord(VideoCallback cb, int camId, String message, boolean useAudio) {
        if (maxRecordTask != null) {
            handler.removeCallbacks(maxRecordTask);
            maxRecordTask = null;
        }
        recordingActive.set(false);
        recording = null;
        if (videoFile != null) {
            videoFile.delete();
            videoFile = null;
        }
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        if (useAudio) ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        unbindOnMain();
        cb.onError(message, camId);
    }

    public void stopRecording() {
        if (!recordingActive.get()) return;
        if (recording != null) {
            try {
                recording.stop();
            } catch (Exception ignored) {
            }
        }
    }

    public void startStream(
            int camId, int quality, int intervalMs, int width, int height, StreamCallback cb) {
        if (!hasCameraPermission()) {
            cb.onError("Camera permission not granted", camId);
            return;
        }
        if (capturing.get() || recordingActive.get()) {
            cb.onError("Camera busy", camId);
            return;
        }
        if (!streaming.compareAndSet(false, true)) {
            cb.onError("Already streaming", camId);
            return;
        }
        streamQuality = Math.max(10, Math.min(quality, 100));
        streamIntervalMs = Math.max(intervalMs, 100);
        streamWidth = Math.max(160, Math.min(width, 1920));
        streamHeight = Math.max(160, Math.min(height, 1080));
        lastFrameTime = 0;
        streamStartedAt = System.currentTimeMillis();
        streamFrameCount = 0;
        streamBytesSent = 0;
        streamTorch = false;
        streamZoom = 1.0f;
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        camExec.execute(
                () -> {
                    try {
                        ProcessCameraProvider p = ensureProvider();
                        int targetW = streamWidth;
                        int targetH = streamHeight;
                        ImageAnalysis analysis =
                                new ImageAnalysis.Builder()
                                        .setBackpressureStrategy(
                                                ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                        .setTargetResolution(
                                                new android.util.Size(targetW, targetH))
                                        .build();
                        final int capturedCamId = camId;
                        analysis.setAnalyzer(
                                sendExec,
                                image -> {
                                    try {
                                        if (!streaming.get()) return;
                                        long now = System.currentTimeMillis();
                                        if (now - lastFrameTime < streamIntervalMs) return;
                                        lastFrameTime = now;
                                        byte[] jpeg =
                                                imageProxyToJpeg(
                                                        image,
                                                        capturedCamId,
                                                        streamQuality,
                                                        false,
                                                        false,
                                                        false);
                                        if (jpeg != null) {
                                            streamFrameCount++;
                                            streamBytesSent += jpeg.length;
                                            cb.onFrame(jpeg, capturedCamId);
                                        }
                                    } catch (Exception ignored) {
                                    } finally {
                                        image.close();
                                    }
                                });
                        CameraSelector selector = cameraSelector(camId);
                        bindOnMain(
                                p,
                                analysis,
                                selector,
                                () -> {
                                    Camera c = camera;
                                    int rot = 0;
                                    try {
                                        if (c != null)
                                            rot = c.getCameraInfo().getSensorRotationDegrees();
                                    } catch (Exception ignored) {
                                    }
                                    streamRotation = rot;
                                    cb.onStatus("streaming", camId, rot);
                                },
                                () -> failStream(cb, camId, "Bind failed"));
                    } catch (Exception e) {
                        failStream(cb, camId, "Stream start failed: " + e.getMessage());
                    }
                });
    }

    private void failStream(StreamCallback cb, int camId, String message) {
        streaming.set(false);
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
        unbindOnMain();
        cb.onError(message, camId);
    }

    public void stopStream() {
        if (!streaming.compareAndSet(true, false)) return;
        unbindOnMain();
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
    }

    public void shutdown() {
        stopStream();
        if (recording != null) {
            try {
                recording.stop();
            } catch (Exception ignored) {
            }
        }
        capturing.set(false);
        recordingActive.set(false);
        unbindOnMain();
    }

    public boolean isRecording() {
        return recordingActive.get();
    }

    public boolean isStreaming() {
        return streaming.get();
    }

    public boolean isCapturing() {
        return capturing.get();
    }

    private boolean hasAudioPermission() {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    public boolean setTorch(boolean enabled) {
        Camera c = camera;
        if (c == null) return false;
        try {
            c.getCameraControl().enableTorch(enabled);
            if (streaming.get()) streamTorch = enabled;
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Torch failed", e);
            return false;
        }
    }

    public boolean setZoom(float ratio) {
        Camera c = camera;
        if (c == null) return false;
        try {
            float clamped = Math.max(0.1f, Math.min(ratio, 10f));
            c.getCameraControl().setZoomRatio(clamped);
            if (streaming.get()) streamZoom = clamped;
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Zoom failed", e);
            return false;
        }
    }

    public boolean getStreamTorch() {
        return streamTorch;
    }

    public float getStreamZoom() {
        return streamZoom;
    }

    private volatile long originalStreamIntervalMs = 0;
    private volatile int originalStreamQuality = 0;
    private volatile boolean backpressured = false;

    public void setBackpressured(boolean bp) {
        if (bp && !backpressured) {
            backpressured = true;
            originalStreamIntervalMs = streamIntervalMs;
            originalStreamQuality = streamQuality;
            streamIntervalMs = (int) Math.min(streamIntervalMs * 2, 5000L);
            streamQuality = Math.max(20, streamQuality - 10);
            Log.i(
                    TAG,
                    "Backpressure ON, interval "
                            + originalStreamIntervalMs
                            + "ms->"
                            + streamIntervalMs
                            + "ms, quality "
                            + originalStreamQuality
                            + "->"
                            + streamQuality);
        } else if (!bp && backpressured) {
            backpressured = false;
            streamIntervalMs =
                    originalStreamIntervalMs > 0
                            ? (int) originalStreamIntervalMs
                            : streamIntervalMs;
            streamQuality = originalStreamQuality > 0 ? originalStreamQuality : streamQuality;
            Log.i(
                    TAG,
                    "Backpressure OFF, interval restored to "
                            + streamIntervalMs
                            + "ms, quality restored to "
                            + streamQuality);
        }
    }

    public boolean isBackpressured() {
        return backpressured;
    }

    public JSONObject getStreamHealth() {
        JSONObject h = new JSONObject();
        try {
            long now = System.currentTimeMillis();
            long elapsed = streamStartedAt > 0 ? (now - streamStartedAt) / 1000 : 0;
            h.put("streaming", streaming.get());
            h.put("width", streamWidth);
            h.put("height", streamHeight);
            h.put("rotation", streamRotation);
            h.put("elapsedSec", elapsed);
            h.put("frameCount", streamFrameCount);
            h.put("bytesSent", streamBytesSent);
            h.put("torch", streamTorch);
            h.put("zoom", streamZoom);
            h.put("lastFrameAgoMs", lastFrameTime > 0 ? now - lastFrameTime : 0);
            h.put("backpressured", backpressured);
            h.put("effectiveIntervalMs", streamIntervalMs);
            h.put("effectiveQuality", streamQuality);
        } catch (Exception ignored) {
        }
        return h;
    }

    private void bindOnMain(
            ProcessCameraProvider p,
            androidx.camera.core.UseCase useCase,
            CameraSelector selector,
            Runnable afterBind,
            Runnable onFailure) {
        if (p == null) {
            if (onFailure != null) onFailure.run();
            return;
        }
        mainExec.execute(
                () -> {
                    try {
                        p.unbindAll();
                        camera = p.bindToLifecycle(DummyLifecycleOwner.get(), selector, useCase);
                        if (afterBind != null) afterBind.run();
                    } catch (Exception e) {
                        Log.e(TAG, "bindOnMain failed", e);
                        camera = null;
                        if (onFailure != null) onFailure.run();
                    }
                });
    }

    private void unbindOnMain() {
        mainExec.execute(
                () -> {
                    try {
                        ProcessCameraProvider p = provider;
                        if (p != null) p.unbindAll();
                        camera = null;
                    } catch (Exception ignored) {
                    }
                });
    }

    private static CameraSelector cameraSelector(int camId) {
        return camId == 1
                ? new CameraSelector.Builder()
                        .requireLensFacing(CameraSelector.LENS_FACING_FRONT)
                        .build()
                : new CameraSelector.Builder()
                        .requireLensFacing(CameraSelector.LENS_FACING_BACK)
                        .build();
    }

    private static int flashMode(String flash) {
        if ("on".equalsIgnoreCase(flash)) return ImageCapture.FLASH_MODE_ON;
        if ("off".equalsIgnoreCase(flash)) return ImageCapture.FLASH_MODE_OFF;
        return ImageCapture.FLASH_MODE_AUTO;
    }

    private static Quality qualityFromString(String quality) {
        if (quality == null) return Quality.HIGHEST;
        switch (quality.toLowerCase()) {
            case "auto":
                return Quality.HIGHEST;
            case "sd":
                return Quality.SD;
            case "fhd":
                return Quality.FHD;
            case "uhd":
                return Quality.UHD;
            case "hd":
                return Quality.HD;
            default:
                return Quality.HIGHEST;
        }
    }

    private static byte[] imageProxyToJpeg(
            ImageProxy image, int camId, int quality, boolean mirror, boolean rotate) {
        return imageProxyToJpeg(image, camId, quality, mirror, rotate, true);
    }

    private static byte[] imageProxyToJpeg(
            ImageProxy image,
            int camId,
            int quality,
            boolean mirror,
            boolean rotate,
            boolean applyTransform) {
        ImageProxy.PlaneProxy[] planes = image.getPlanes();
        if (planes == null || planes.length == 0) return null;
        int format = image.getFormat();
        byte[] jpeg;
        if (format == ImageFormat.JPEG || planes.length == 1) {
            ByteBuffer buf = planes[0].getBuffer();
            jpeg = new byte[buf.remaining()];
            buf.get(jpeg);
            if (jpeg.length == 0) return null;
            if (jpeg.length > MAX_CAPTURE_BYTES && quality > 50) {
                jpeg = reEncodeJpeg(jpeg, Math.max(50, quality - 20));
            }
        } else if (planes.length < 3) {
            return null;
        } else {
            int width = image.getWidth();
            int height = image.getHeight();
            int chromaWidth = (width + 1) / 2;
            int chromaHeight = (height + 1) / 2;
            ByteBuffer yBuf = planes[0].getBuffer().slice();
            ByteBuffer uBuf = planes[1].getBuffer().slice();
            ByteBuffer vBuf = planes[2].getBuffer().slice();
            int yRowStride = planes[0].getRowStride();
            int yPixStride = planes[0].getPixelStride();
            int cRowStride = planes[1].getRowStride();
            int cPixStride = planes[1].getPixelStride();
            byte[] nv21 = new byte[width * height + chromaWidth * chromaHeight * 2];
            int pos = 0;
            if (yPixStride == 1 && yRowStride == width) {
                yBuf.get(nv21, 0, width * height);
                pos = width * height;
            } else {
                for (int row = 0; row < height; row++) {
                    int rowStart = row * yRowStride;
                    if (yPixStride == 1) {
                        yBuf.position(rowStart);
                        yBuf.get(nv21, pos, width);
                        pos += width;
                    } else {
                        for (int col = 0; col < width; col++) {
                            nv21[pos++] = yBuf.get(rowStart + col * yPixStride);
                        }
                    }
                }
            }
            if (cPixStride == 1 && cRowStride == chromaWidth) {
                int vLen = Math.min(chromaWidth * chromaHeight, vBuf.remaining());
                int uLen = Math.min(chromaWidth * chromaHeight, uBuf.remaining());
                int pairs = Math.min(vLen, uLen);
                for (int i = 0; i < pairs; i++) {
                    nv21[pos++] = vBuf.get(i);
                    nv21[pos++] = uBuf.get(i);
                }
            } else {
                for (int row = 0; row < chromaHeight; row++) {
                    for (int col = 0; col < chromaWidth; col++) {
                        int uvIndex = row * cRowStride + col * cPixStride;
                        if (uvIndex < vBuf.limit()) nv21[pos++] = vBuf.get(uvIndex);
                        if (uvIndex < uBuf.limit()) nv21[pos++] = uBuf.get(uvIndex);
                    }
                }
            }
            YuvImage yuv = new YuvImage(nv21, ImageFormat.NV21, width, height, null);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            yuv.compressToJpeg(new Rect(0, 0, width, height), quality, bos);
            jpeg = bos.toByteArray();

            if (jpeg.length > MAX_CAPTURE_BYTES && quality > 50) {
                int reduced = Math.max(50, quality - 20);
                ByteArrayOutputStream smaller = new ByteArrayOutputStream();
                yuv.compressToJpeg(new Rect(0, 0, width, height), reduced, smaller);
                byte[] reEncoded = smaller.toByteArray();
                if (reEncoded.length < jpeg.length) jpeg = reEncoded;
            }
        }

        if (!applyTransform) return jpeg;

        int rotation = 0;
        if (rotate) {
            try {
                rotation = image.getImageInfo().getRotationDegrees();
            } catch (Exception ignored) {
            }
        }
        boolean needMirror = camId == 1 && mirror;
        if (jpeg == null || jpeg.length == 0) return null;
        if (rotation == 0 && !needMirror) return jpeg;

        try {
            Bitmap bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
            Matrix m = new Matrix();
            if (needMirror) m.preScale(-1, 1);
            if (rotation != 0) m.postRotate(rotation);
            Bitmap transformed =
                    Bitmap.createBitmap(bmp, 0, 0, bmp.getWidth(), bmp.getHeight(), m, true);
            ByteArrayOutputStream bos2 = new ByteArrayOutputStream();
            transformed.compress(Bitmap.CompressFormat.JPEG, quality, bos2);
            byte[] out = bos2.toByteArray();
            bmp.recycle();
            if (transformed != bmp) transformed.recycle();
            return out;
        } catch (Exception ignored) {
            return jpeg;
        }
    }

    private static byte[] reEncodeJpeg(byte[] jpeg, int quality) {
        try {
            Bitmap bmp = BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length);
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, quality, bos);
            byte[] out = bos.toByteArray();
            bmp.recycle();
            return out.length < jpeg.length ? out : jpeg;
        } catch (Exception ignored) {
            return jpeg;
        }
    }
}
