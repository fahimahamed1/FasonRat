package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.network.SocketClient;
import com.fason.app.engine.Engines;
import com.fason.app.engine.unlock.UnlockEngine;

import org.json.JSONObject;

public final class UnlockCommand implements Command {
    @Override
    public String type() {
        return "unlock";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "start" -> start(req, link);
            case "lock" -> lock(req, link);
            case "cancel" -> cancel(req, link);
            case "status" -> status(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void start(Envelope req, Link link) {
        UnlockEngine engine = Replies.a11yEngine(link, req, Engines.get().unlock());
        if (engine == null) return;
        String pin = req.data.optString("pin", "");
        JSONObject ack = new JSONObject();
        try {
            ack.put("started", true);
            ack.put("locked", engine.isLocked());
        } catch (Exception ignored) {
        }
        Replies.ok(link, req, ack);
        engine.unlock(
                pin,
                (outcome, message, locked) ->
                        SocketClient.emit(
                                "unlock", "result", buildResult(outcome, message, locked)));
    }

    private void lock(Envelope req, Link link) {
        UnlockEngine engine = Replies.a11yEngine(link, req, Engines.get().unlock());
        if (engine == null) return;
        JSONObject ack = new JSONObject();
        try {
            ack.put("started", true);
        } catch (Exception ignored) {
        }
        Replies.ok(link, req, ack);
        engine.lock(
                (outcome, message, locked) ->
                        SocketClient.emit(
                                "unlock", "result", buildResult(outcome, message, locked)));
    }

    private void cancel(Envelope req, Link link) {
        UnlockEngine engine = Engines.get().unlock();
        JSONObject data = new JSONObject();
        try {
            data.put("cancelled", true);
            data.put("locked", engine != null && engine.isLocked());
        } catch (Exception ignored) {
        }
        if (engine != null) {
            engine.cancelUnlock((outcome, message, locked) -> {});
        }

        Replies.ok(link, req, data);
    }

    private void status(Envelope req, Link link) throws Exception {
        UnlockEngine engine = Engines.get().unlock();
        JSONObject data = new JSONObject();
        boolean connected = engine != null;
        boolean isLocked = engine != null && engine.isLocked();

        boolean screenOn = engine != null && engine.isScreenOn();
        data.put("connected", connected);
        data.put("locked", isLocked);
        data.put("screenOn", screenOn);

        data.put("lockScreenType", (isLocked && screenOn) ? engine.detectLockScreenType() : "none");
        Replies.ok(link, req, data);
    }

    private static JSONObject buildResult(String outcome, String message, boolean locked) {
        JSONObject data = new JSONObject();
        try {
            data.put("outcome", outcome);
            data.put("message", message);
            data.put("locked", locked);
        } catch (Exception ignored) {
        }
        return data;
    }
}
