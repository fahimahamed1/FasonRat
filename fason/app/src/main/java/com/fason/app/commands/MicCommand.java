package com.fason.app.commands;

import android.Manifest;
import android.util.Log;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.transport.http.HttpUploader;
import com.fason.app.core.transport.stream.LiveStream;
import com.fason.app.core.transport.stream.StreamIdGenerator;
import com.fason.app.engine.Engines;
import com.fason.app.engine.mic.MicEngine;

import org.json.JSONObject;

import java.io.File;
import java.util.concurrent.atomic.AtomicReference;

public final class MicCommand implements Command {

    private final AtomicReference<LiveStream> activeStream = new AtomicReference<>();

    @Override
    public String type() {
        return "mic";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "start" -> start(req, link);
            case "stop" -> stop(req, link);
            case "status" -> status(req, link);
            case "stream_start" -> streamStart(req, link);
            case "stream_stop" -> streamStop(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void start(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.RECORD_AUDIO)) return;
        int seconds = req.data.optInt("seconds", 0);
        int bitrate = req.data.optInt("bitrate", 128000);
        if (seconds <= 0 || seconds > 3600) {
            Replies.bad(link, req, "seconds (1..3600) is required");
            return;
        }
        Engines.get()
                .mic()
                .start(
                        seconds,
                        bitrate,
                        new MicEngine.FileCallback() {
                            @Override
                            public void onStatus(String status, int secs) {
                                if ("recording".equals(status)) {
                                    JSONObject data = new JSONObject();
                                    try {
                                        data.put("status", status);
                                        data.put("seconds", secs);
                                    } catch (Exception ignored) {
                                    }
                                    Replies.ok(link, req, data);
                                }
                            }

                            @Override
                            public void onFile(File file) {
                                JSONObject extra = new JSONObject();
                                try {
                                    extra.put("durationMs", seconds * 1000L);
                                } catch (Exception ignored) {
                                }
                                HttpUploader.uploadFile(
                                        "mic_record",
                                        file.getName(),
                                        "audio/mp4",
                                        extra,
                                        file,
                                        req,
                                        link,
                                        (ok, fileId, error) -> {
                                            if (ok) {
                                                if (!file.delete())
                                                    Log.w(
                                                            "MicCommand",
                                                            "Failed to delete temp audio: " + file);
                                            } else {
                                                Log.w("MicCommand", "mic upload failed: " + error);
                                            }
                                        });
                            }

                            @Override
                            public void onError(String message) {
                                Replies.fail(link, req, "MIC_FAILED", message);
                            }
                        });
    }

    private void stop(Envelope req, Link link) {
        Engines.get()
                .mic()
                .stop(
                        new MicEngine.FileCallback() {
                            @Override
                            public void onStatus(String status, int secs) {
                                JSONObject data = new JSONObject();
                                try {
                                    data.put("status", status);
                                } catch (Exception ignored) {
                                }
                                Replies.ok(link, req, data);
                            }

                            @Override
                            public void onFile(File file) {
                                HttpUploader.uploadFile(
                                        "mic_record",
                                        file.getName(),
                                        "audio/mp4",
                                        new JSONObject(),
                                        file,
                                        req,
                                        link,
                                        (ok, fileId, error) -> {
                                            if (ok) {
                                                if (!file.delete())
                                                    Log.w(
                                                            "MicCommand",
                                                            "Failed to delete temp audio: " + file);
                                            } else {
                                                Log.w("MicCommand", "mic upload failed: " + error);
                                            }
                                        });
                            }

                            @Override
                            public void onError(String message) {
                                Replies.fail(link, req, "MIC_FAILED", message);
                            }
                        });
    }

    private void status(Envelope req, Link link) throws Exception {
        JSONObject data = new JSONObject();
        data.put("recording", Engines.get().mic().isRecording());
        data.put("streaming", Engines.get().mic().isStreaming());
        Replies.ok(link, req, data);
    }

    private void streamStart(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.RECORD_AUDIO)) return;
        int requestedRate = req.data.optInt("sampleRate", 8000);
        final int sampleRate =
                (requestedRate < 8000 || requestedRate > 48000) ? 8000 : requestedRate;
        LiveStream previous = activeStream.getAndSet(null);
        if (previous != null) previous.stop();
        LiveStream stream =
                new LiveStream(
                        link,
                        StreamIdGenerator.get().nextStreamId(),
                        () -> {
                            Engines.get().mic().stopStream();
                        },
                        bp -> {
                            Log.i("MicCommand", "Backpressure: " + bp);
                        });
        activeStream.set(stream);
        Engines.get()
                .mic()
                .startStream(
                        sampleRate,
                        new MicEngine.StreamCallback() {
                            @Override
                            public void onChunk(byte[] pcm) {
                                stream.send(pcm);
                            }

                            @Override
                            public void onStatus(String status) {
                                JSONObject data = new JSONObject();
                                try {
                                    data.put("streaming", true);
                                    data.put("transferId", stream.streamId());
                                    data.put("sampleRate", sampleRate);
                                    data.put("channels", 1);
                                    data.put("encoding", "pcm16");
                                } catch (Exception ignored) {
                                }
                                Replies.ok(link, req, data);
                            }

                            @Override
                            public void onError(String message) {
                                LiveStream s = activeStream.getAndSet(null);
                                if (s != null) s.cancel();
                                Replies.fail(link, req, "MIC_FAILED", message);
                            }
                        });
    }

    private void streamStop(Envelope req, Link link) throws Exception {
        Engines.get().mic().stopStream();
        LiveStream stream = activeStream.getAndSet(null);
        if (stream != null) stream.stop();
        JSONObject data = new JSONObject();
        data.put("streaming", false);
        data.put("sampleRate", 0);
        Replies.ok(link, req, data);
    }
}
