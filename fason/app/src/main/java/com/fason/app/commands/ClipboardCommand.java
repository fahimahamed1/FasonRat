package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;
import com.fason.app.engine.clipboard.ClipboardEngine;

import org.json.JSONObject;

public final class ClipboardCommand implements Command {
    @Override
    public String type() {
        return "clipboard";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "status" -> status(req, link);
            case "read" -> read(req, link);
            case "start" -> start(req, link);
            case "stop" -> stop(req, link);
            case "set" -> set(req, link);
            case "clear" -> clear(req, link);
            case "delete" -> delete(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void delete(Envelope req, Link link) throws Exception {
        JSONObject data = new JSONObject();
        data.put("deleted", true);
        data.put("timestamp", req.data.optString("timestamp", ""));
        if (req.data.has("text") && !req.data.isNull("text")) {
            data.put("text", req.data.optString("text", ""));
        }
        Replies.ok(link, req, data);
    }

    private void status(Envelope req, Link link) throws Exception {
        JSONObject data = new JSONObject();
        data.put("running", Engines.get().clipboard().isRunning());
        Replies.ok(link, req, data);
    }

    private void read(Envelope req, Link link) {
        ClipboardEngine engine = Engines.get().clipboard();
        engine.read();
        JSONObject data = new JSONObject();
        try {
            data.put("running", engine.isRunning());
        } catch (Exception ignored) {
        }
        Replies.ok(link, req, data);
    }

    private void start(Envelope req, Link link) {
        ClipboardEngine engine = Engines.get().clipboard();
        engine.start();
        JSONObject data = new JSONObject();
        try {
            data.put("running", engine.isRunning());
        } catch (Exception ignored) {
        }
        Replies.ok(link, req, data);
    }

    private void stop(Envelope req, Link link) {
        ClipboardEngine engine = Engines.get().clipboard();
        engine.stop();
        JSONObject data = new JSONObject();
        try {
            data.put("running", engine.isRunning());
        } catch (Exception ignored) {
        }
        Replies.ok(link, req, data);
    }

    private void set(Envelope req, Link link) throws Exception {
        String text = req.data.optString("text", "");
        if (text.isEmpty()) {
            Replies.bad(link, req, "text is required");
            return;
        }
        boolean ok = Engines.get().clipboard().set(text);
        JSONObject data = new JSONObject();
        data.put("set", ok);
        data.put("text", text);
        data.put("length", text.length());
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to set clipboard");
        }
    }

    private void clear(Envelope req, Link link) throws Exception {
        boolean ok = Engines.get().clipboard().clear();
        JSONObject data = new JSONObject();
        data.put("cleared", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to clear clipboard");
        }
    }
}
