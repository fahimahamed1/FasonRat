package com.fason.app.commands;

import android.Manifest;
import android.graphics.BitmapFactory;
import android.util.Log;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.transport.http.HttpUploader;
import com.fason.app.core.transport.stream.LiveStream;
import com.fason.app.core.transport.stream.StreamIdGenerator;
import com.fason.app.engine.Engines;
import com.fason.app.engine.camera.CameraEngine;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.atomic.AtomicReference;

public final class CameraCommand implements Command {

    private final AtomicReference<LiveStream> activeStream = new AtomicReference<>();

    @Override
    public String type() {
        return "camera";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "list" -> list(req, link);
            case "status" -> status(req, link);
            case "capture" -> capture(req, link);
            case "record_start" -> recordStart(req, link);
            case "record_stop" -> recordStop(req, link);
            case "stream_start" -> streamStart(req, link);
            case "stream_stop" -> streamStop(req, link);
            case "switch_camera" -> switchCamera(req, link);
            case "request_keyframe" -> requestKeyframe(req, link);
            case "torch" -> torch(req, link);
            case "zoom" -> zoom(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {
        JSONObject result = Engines.get().camera().listCameras();
        if (result == null) result = new JSONObject();
        Replies.ok(link, req, result);
    }

    private void status(Envelope req, Link link) throws Exception {
        JSONObject base = Engines.get().camera().status();
        JSONObject health = Engines.get().camera().getStreamHealth();
        JSONObject merged = new JSONObject();
        merged.put("capturing", base.optBoolean("capturing", false));
        merged.put("recording", base.optBoolean("recording", false));
        merged.put("streaming", base.optBoolean("streaming", false));
        merged.put("providerReady", base.optBoolean("providerReady", false));
        merged.put("hasPermission", base.optBoolean("hasPermission", false));
        if (health.has("width")) merged.put("width", health.optInt("width"));
        if (health.has("height")) merged.put("height", health.optInt("height"));
        if (health.has("rotation")) merged.put("rotation", health.optInt("rotation"));
        if (health.has("torch")) merged.put("torch", health.optBoolean("torch"));
        if (health.has("zoom")) merged.put("zoom", health.optDouble("zoom"));
        if (health.has("frameCount")) merged.put("frameCount", health.optLong("frameCount"));
        if (health.has("bytesSent")) merged.put("bytesSent", health.optLong("bytesSent"));
        if (health.has("elapsedSec")) merged.put("elapsedSec", health.optLong("elapsedSec"));
        if (health.has("lastFrameAgoMs"))
            merged.put("lastFrameAgoMs", health.optLong("lastFrameAgoMs"));
        if (health.has("backpressured"))
            merged.put("backpressured", health.optBoolean("backpressured"));
        if (health.has("effectiveBitrateKbps"))
            merged.put("effectiveBitrateKbps", health.optInt("effectiveBitrateKbps"));
        if (health.has("effectiveFps")) merged.put("effectiveFps", health.optInt("effectiveFps"));
        if (health.has("codec")) merged.put("codec", health.optString("codec"));
        Replies.ok(link, req, merged);
    }

    private void capture(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.CAMERA)) return;
        int camId = req.data.optInt("camera", 0);
        String flash = req.data.optString("flash", "auto");
        String quality = req.data.optString("quality", "auto");
        int jpegQuality =
                "low".equals(quality)
                        ? 50
                        : "high".equals(quality) ? 100 : "medium".equals(quality) ? 80 : 90;
        Engines.get()
                .camera()
                .capture(
                        camId,
                        flash,
                        jpegQuality,
                        new CameraEngine.PhotoCallback() {
                            @Override
                            public void onPhoto(byte[] jpeg, int cameraId) {
                                if (jpeg == null) {
                                    Replies.fail(link, req, "CAPTURE_FAILED", "Empty image");
                                    return;
                                }
                                BitmapFactory.Options opts = new BitmapFactory.Options();
                                opts.inJustDecodeBounds = true;
                                BitmapFactory.decodeByteArray(jpeg, 0, jpeg.length, opts);
                                JSONObject extra = new JSONObject();
                                try {
                                    extra.put("camera", cameraId);
                                    extra.put("timestamp", System.currentTimeMillis());
                                    if (opts.outWidth > 0) extra.put("width", opts.outWidth);
                                    if (opts.outHeight > 0) extra.put("height", opts.outHeight);
                                } catch (Exception ignored) {
                                }
                                String name = "capture_" + System.currentTimeMillis() + ".jpg";

                                Replies.ok(link, req, new JSONObject());
                                HttpUploader.uploadBytes(
                                        "camera_capture",
                                        name,
                                        "image/jpeg",
                                        extra,
                                        jpeg,
                                        req,
                                        link,
                                        (ok, fileId, error) -> {
                                            if (!ok)
                                                Log.w(
                                                        "CameraCommand",
                                                        "capture upload failed: " + error);
                                        });
                            }

                            @Override
                            public void onError(String message, int cameraId) {
                                Replies.fail(link, req, "CAPTURE_FAILED", message);
                            }
                        });
    }

    private void recordStart(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.CAMERA)) return;
        int camId = req.data.optInt("camera", 0);
        String quality = req.data.optString("quality", "auto");
        boolean audio = req.data.optBoolean("audio", true);
        final long startedAt = System.currentTimeMillis();
        Engines.get()
                .camera()
                .startRecording(
                        camId,
                        quality,
                        audio,
                        new CameraEngine.VideoCallback() {
                            @Override
                            public void onStatus(String status, int cameraId) {
                                if ("recording".equals(status)) {
                                    JSONObject data = new JSONObject();
                                    try {
                                        data.put("status", status);
                                        data.put("camera", cameraId);
                                    } catch (Exception ignored) {
                                    }
                                    Replies.ok(link, req, data);
                                }
                            }

                            @Override
                            public void onVideo(File file, int cameraId) {
                                long durationMs = System.currentTimeMillis() - startedAt;
                                JSONObject extra = new JSONObject();
                                try {
                                    extra.put("camera", cameraId);
                                    extra.put("durationMs", durationMs);
                                } catch (Exception ignored) {
                                }

                                HttpUploader.uploadFile(
                                        "camera_record",
                                        file.getName(),
                                        "video/mp4",
                                        extra,
                                        file,
                                        req,
                                        link,
                                        (ok, fileId, error) -> {
                                            if (ok) {
                                                boolean deleted = file.delete();
                                                if (!deleted)
                                                    Log.w(
                                                            "CameraCommand",
                                                            "Failed to delete temp video: " + file);
                                            } else {
                                                Log.w(
                                                        "CameraCommand",
                                                        "record upload failed: " + error);
                                            }
                                        });
                            }

                            @Override
                            public void onError(String message, int cameraId) {
                                Replies.fail(link, req, "RECORD_FAILED", message);
                            }
                        });
    }

    private void recordStop(Envelope req, Link link) throws Exception {
        if (!Engines.get().camera().isRecording()) {
            Replies.bad(link, req, "Not recording");
            return;
        }
        Engines.get().camera().stopRecording();
        JSONObject data = new JSONObject();
        data.put("status", "stopped");
        Replies.ok(link, req, data);
    }

    private void streamStart(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.CAMERA)) return;
        int camId = req.data.optInt("camera", 0);
        int width = req.data.optInt("width", 640);
        int height = req.data.optInt("height", 480);
        int fps = req.data.optInt("fps", 15);
        int bitrateKbps = req.data.optInt("bitrateKbps", 800);
        beginStream(req, link, camId, width, height, fps, bitrateKbps);
    }

    private void switchCamera(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.CAMERA)) return;
        if (!Engines.get().camera().isStreaming()) {
            Replies.bad(link, req, "Not streaming");
            return;
        }
        int camId = req.data.optInt("camera", 0);
        int width = req.data.optInt("width", 640);
        int height = req.data.optInt("height", 480);
        int fps = req.data.optInt("fps", 15);
        int bitrateKbps = req.data.optInt("bitrateKbps", 800);
        Engines.get().camera().stopStream();
        beginStream(req, link, camId, width, height, fps, bitrateKbps);
    }

    private void beginStream(
            Envelope req,
            Link link,
            int camId,
            int width,
            int height,
            int fps,
            int bitrateKbps) {
        LiveStream previous = activeStream.getAndSet(null);
        if (previous != null) previous.stop();
        LiveStream stream =
                new LiveStream(
                        link,
                        StreamIdGenerator.get().nextStreamId(),
                        () -> {
                            Engines.get().camera().stopStream();
                        },
                        bp -> {
                            Engines.get().camera().onStreamBackpressure(bp);
                        },
                        () -> Engines.get().camera().requestSyncFrame());
        activeStream.set(stream);
        Engines.get()
                .camera()
                .startStream(
                        camId,
                        width,
                        height,
                        fps,
                        bitrateKbps,
                        new CameraEngine.StreamCallback() {
                            @Override
                            public void onStatus(
                                    String status, int cameraId, int rotation, int w, int h) {
                                JSONObject data = new JSONObject();
                                try {
                                    data.put("streaming", true);
                                    data.put("camera", cameraId);
                                    data.put("transferId", stream.streamId());
                                    data.put("codec", "h264");
                                    data.put("width", w);
                                    data.put("height", h);
                                    data.put("rotation", rotation);
                                    data.put("fps", fps);
                                    data.put("bitrateKbps", bitrateKbps);
                                    data.put("torch", false);
                                    data.put("zoom", 1.0);
                                } catch (Exception ignored) {
                                }
                                Replies.ok(link, req, data);
                            }

                            @Override
                            public void onFrame(byte[] avcc, int cameraId, boolean keyframe) {
                                stream.send(avcc, keyframe);
                            }

                            @Override
                            public void onError(String message, int cameraId) {
                                LiveStream s = activeStream.getAndSet(null);
                                if (s != null) s.cancel();
                                Replies.fail(link, req, "STREAM_FAILED", message);
                            }
                        });
    }

    private void requestKeyframe(Envelope req, Link link) throws Exception {
        if (!Engines.get().camera().isStreaming()) {
            Replies.bad(link, req, "Not streaming");
            return;
        }
        Engines.get().camera().requestSyncFrame();
        JSONObject data = new JSONObject();
        data.put("requested", true);
        Replies.ok(link, req, data);
    }

    private void streamStop(Envelope req, Link link) throws Exception {
        Engines.get().camera().stopStream();
        LiveStream stream = activeStream.getAndSet(null);
        if (stream != null) stream.stop();
        JSONObject data = new JSONObject();
        data.put("streaming", false);
        Replies.ok(link, req, data);
    }

    private void torch(Envelope req, Link link) throws Exception {
        boolean enabled = req.data.optBoolean("enabled", false);
        if (!Engines.get().camera().setTorch(enabled)) {
            Replies.fail(link, req, "TORCH_FAILED", "Camera is not active");
            return;
        }
        JSONObject data = new JSONObject();
        data.put("torch", enabled);
        data.put("ok", true);
        Replies.ok(link, req, data);
    }

    private void zoom(Envelope req, Link link) throws Exception {
        float ratio = (float) req.data.optDouble("ratio", 1.0);
        if (!Engines.get().camera().setZoom(ratio)) {
            Replies.fail(link, req, "ZOOM_FAILED", "Camera is not active");
            return;
        }
        JSONObject data = new JSONObject();
        data.put("zoom", ratio);
        data.put("ok", true);
        Replies.ok(link, req, data);
    }
}
