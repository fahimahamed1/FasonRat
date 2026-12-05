package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.network.SocketClient;
import com.fason.app.engine.Engines;
import com.fason.app.engine.location.LocationEngine;

import org.json.JSONObject;

public final class LocationCommand implements Command {
    @Override
    public String type() {
        return "location";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "get" -> get(req, link);
            case "status" -> status(req, link);
            case "stream_start" -> streamStart(req, link);
            case "stream_stop" -> streamStop(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void get(Envelope req, Link link) {
        if (Replies.locationDenied(link, req)) return;
        Engines.get()
                .location()
                .requestSingle(
                        data -> {
                            if (link.isConnected()) {
                                Replies.ok(link, req, data);
                            }
                        });
    }

    private void status(Envelope req, Link link) throws Exception {
        LocationEngine engine = Engines.get().location();
        JSONObject data = new JSONObject();
        data.put("streaming", engine.isStreaming());
        data.put("intervalMs", engine.getIntervalMs());
        Replies.ok(link, req, data);
    }

    private void streamStart(Envelope req, Link link) throws Exception {
        if (Replies.locationDenied(link, req)) return;
        int intervalMs = req.data.optInt("intervalMs", 5000);
        LocationEngine engine = Engines.get().location();

        if (engine.isStreaming()) {
            engine.stopStream();
        }
        engine.startStream(intervalMs, data -> SocketClient.emit("location", "stream", data));
        JSONObject data = new JSONObject();
        data.put("streaming", true);
        data.put("intervalMs", Math.max(intervalMs, 1000));
        Replies.ok(link, req, data);
    }

    private void streamStop(Envelope req, Link link) throws Exception {
        LocationEngine engine = Engines.get().location();
        long prevInterval = engine.getIntervalMs();
        engine.stopStream();
        JSONObject data = new JSONObject();
        data.put("streaming", false);

        data.put("intervalMs", prevInterval);
        Replies.ok(link, req, data);
    }
}
