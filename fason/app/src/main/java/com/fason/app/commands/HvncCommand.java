package com.fason.app.commands;

import com.fason.app.accessibility.FasonAccessibilityService;
import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.network.SocketClient;
import com.fason.app.core.transport.stream.LiveStream;
import com.fason.app.core.transport.stream.StreamIdGenerator;
import com.fason.app.engine.Engines;
import com.fason.app.engine.ServicePort;
import com.fason.app.engine.hvnc.HvncEngine;
import com.fason.app.engine.hvnc.InputInjector;
import com.fason.app.engine.hvnc.StreamProfile;

import org.json.JSONObject;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;

public final class HvncCommand implements Command {

    private final AtomicReference<LiveStream> activeStream = new AtomicReference<>();

    @Override
    public String type() {
        return "hvnc";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "start" -> start(req, link);
            case "stop" -> stop(req, link);
            case "restart" -> restart(req, link);
            case "status" -> status(req, link);
            case "input" -> input(req, link);
            case "request_keyframe" -> requestKeyframe(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void start(Envelope req, Link link) throws Exception {
        HvncEngine engine = Replies.a11yEngine(link, req, Engines.get().hvnc());
        if (engine == null) return;
        StreamProfile profile = StreamProfile.fromJson(req.data);
        boolean autoAccept = req.data.optBoolean("autoAccept", true);
        int streamId = StreamIdGenerator.get().nextStreamId();
        AtomicBoolean replied = new AtomicBoolean(false);
        LiveStream previous = activeStream.getAndSet(null);
        if (previous != null) previous.cancel();
        LiveStream stream =
                new LiveStream(
                        link,
                        streamId,
                        () -> engine.stop(),
                        bp -> engine.onBackpressure(bp),
                        engine::requestSyncFrame);
        stream.setGeneration(engine.getGeneration());
        activeStream.set(stream);
        engine.setCallback(buildCallback(req, link, stream, replied));
        if (prepareStart(engine, req, link, profile, streamId, autoAccept, replied)) return;
        if (engine.isStreaming()) {
            engine.restart(profile, streamId);
        } else {
            engine.start(profile, streamId);
        }
        stream.setGeneration(engine.getGeneration());
        JSONObject data = new JSONObject();
        data.put("started", engine.isStreaming());
        data.put("transferId", streamId);
        data.put("codec", "h264");
        data.put("preset", engine.getPreset());
        if (replied.compareAndSet(false, true)) Replies.ok(link, req, data);
    }

    private void stop(Envelope req, Link link) throws Exception {
        HvncEngine engine = Replies.a11yEngine(link, req, Engines.get().hvnc());
        if (engine == null) return;
        engine.stop();
        LiveStream stream = activeStream.getAndSet(null);
        if (stream != null) stream.stop();
        JSONObject data = new JSONObject();
        data.put("streaming", false);
        Replies.ok(link, req, data);
    }

    private void restart(Envelope req, Link link) throws Exception {
        HvncEngine engine = Replies.a11yEngine(link, req, Engines.get().hvnc());
        if (engine == null) return;
        StreamProfile profile = StreamProfile.fromJson(req.data);
        boolean autoAccept = req.data.optBoolean("autoAccept", true);
        int streamId = StreamIdGenerator.get().nextStreamId();
        AtomicBoolean replied = new AtomicBoolean(false);
        LiveStream previous = activeStream.getAndSet(null);
        if (previous != null) previous.cancel();
        LiveStream stream =
                new LiveStream(
                        link,
                        streamId,
                        () -> engine.stop(),
                        bp -> engine.onBackpressure(bp),
                        engine::requestSyncFrame);
        stream.setGeneration(engine.getGeneration());
        activeStream.set(stream);
        engine.setCallback(buildCallback(req, link, stream, replied));
        if (prepareStart(engine, req, link, profile, streamId, autoAccept, replied)) return;
        engine.restart(profile, streamId);
        stream.setGeneration(engine.getGeneration());
        JSONObject data = new JSONObject();
        data.put("restarted", true);
        data.put("streaming", engine.isStreaming());
        data.put("transferId", streamId);
        data.put("codec", "h264");
        data.put("preset", engine.getPreset());
        if (replied.compareAndSet(false, true)) Replies.ok(link, req, data);
    }

    private HvncEngine.FrameCallback buildCallback(
            Envelope req, Link link, LiveStream stream, AtomicBoolean replied) {
        return new HvncEngine.FrameCallback() {
            @Override
            public void onFrame(int tid, byte[] data, boolean keyframe) {

                stream.send(data, keyframe);
            }

            @Override
            public void onStatus(String status, boolean streaming) {

                HvncEngine engine = Engines.get() != null ? Engines.get().hvnc() : null;
                if (engine != null) {
                    stream.setGeneration(engine.getGeneration());
                }
                JSONObject data = new JSONObject();
                try {
                    data.put("status", status);
                    data.put("streaming", streaming);
                    data.put("transferId", stream.streamId());

                    if ("restarted".equals(status)) {
                        data.put("restarted", true);
                    }
                } catch (Exception ignored) {
                }
                SocketClient.emit("hvnc", "status", data);
            }

            @Override
            public void onError(String message) {
                activeStream.getAndSet(null);
                stream.cancel();
                if (replied.compareAndSet(false, true)) {
                    Replies.fail(link, req, "HVNC_FAILED", message);
                    return;
                }
                JSONObject data = new JSONObject();
                try {
                    data.put("error", message);
                    data.put("status", "error");
                    data.put("streaming", false);
                    data.put("transferId", stream.streamId());
                } catch (Exception ignored) {
                }
                SocketClient.emit("hvnc", "error", data);
            }

            @Override
            public void onStreamInfo(int width, int height, boolean keyframe) {
                JSONObject data = new JSONObject();
                try {
                    data.put("width", width);
                    data.put("height", height);
                    data.put("keyframe", keyframe);
                    data.put("transferId", stream.streamId());
                    data.put("generation", stream.generation());
                } catch (Exception ignored) {
                }
                SocketClient.emit("hvnc", "stream_info", data);
            }
        };
    }

    private boolean prepareStart(
            HvncEngine engine,
            Envelope req,
            Link link,
            StreamProfile profile,
            int streamId,
            boolean autoAccept,
            AtomicBoolean replied)
            throws Exception {
        if (!HvncEngine.needsPermissionRequest()) return false;
        if (autoAccept && !FasonAccessibilityService.isEnabled()) {
            engine.onAutoAcceptResult(false, "accessibility_not_enabled");
            FasonAccessibilityService.openSettings();
            replied.set(true);
            Replies.bad(link, req, "Accessibility is off. Enable it in Settings first");
            return true;
        }
        engine.setPendingStart(profile, streamId);
        if (autoAccept) {
            engine.enableAutoAccept();
        }
        ServicePort port = Engines.get().service();
        if (port == null) {
            engine.onAutoAcceptResult(false, "service_not_running");
            replied.set(true);
            Replies.notReady(link, req, "Foreground service");
            return true;
        }
        port.requestScreenCapture();
        JSONObject data = new JSONObject();
        data.put("needsPermission", true);
        data.put("transferId", streamId);
        data.put("codec", "h264");
        replied.set(true);
        Replies.ok(link, req, data);
        return true;
    }

    private void status(Envelope req, Link link) throws Exception {
        HvncEngine engine = Engines.get().hvnc();
        JSONObject data = new JSONObject();
        boolean streaming = engine != null && engine.isStreaming();
        data.put("status", streaming ? "streaming" : "stopped");
        data.put("streaming", streaming);
        data.put("transferId", streaming && engine != null ? engine.getStreamId() : 0);
        data.put("accessibilityEnabled", FasonAccessibilityService.isEnabled());
        data.put("accessibilityConnected", engine != null);
        data.put("projectionReady", engine != null && engine.hasProjectionPermission());
        data.put("codec", "h264");
        if (engine != null) {
            data.put("width", engine.getEncodedWidth());
            data.put("height", engine.getEncodedHeight());
            data.put("preset", engine.getPreset());
            data.put("generation", engine.getGeneration());
        }
        Replies.ok(link, req, data);
    }

    private void requestKeyframe(Envelope req, Link link) throws Exception {
        HvncEngine engine = Engines.get().hvnc();
        if (engine == null || !engine.isStreaming()) {

            JSONObject data = new JSONObject();
            data.put("requested", false);
            Replies.ok(link, req, data);
            return;
        }
        engine.requestSyncFrame();
        JSONObject data = new JSONObject();
        data.put("requested", true);
        Replies.ok(link, req, data);
    }

    private void input(Envelope req, Link link) throws Exception {
        HvncEngine engine = Replies.a11yEngine(link, req, Engines.get().hvnc());
        if (engine == null) return;
        InputInjector.handleInput(
                req.data,
                completed -> {
                    JSONObject data = new JSONObject();
                    try {
                        data.put("completed", completed);
                        data.put("timestamp", System.currentTimeMillis());
                    } catch (Exception ignored) {
                    }
                    SocketClient.emit("hvnc", "input_ack", data);
                });
        JSONObject data = new JSONObject();
        data.put("dispatched", true);
        Replies.ok(link, req, data);
    }
}
