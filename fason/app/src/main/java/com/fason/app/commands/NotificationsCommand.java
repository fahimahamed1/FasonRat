package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

import org.json.JSONArray;
import org.json.JSONObject;

public final class NotificationsCommand implements Command {
    @Override
    public String type() {
        return "notifications";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "status" -> status(req, link);
            case "request" -> request(req, link);
            case "fetch" -> fetch(req, link);
            case "clear" -> clear(req, link);
            case "send" -> send(req, link);
            case "reply" -> reply(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void status(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().notifications().status());
    }

    private void request(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().notifications().request());
    }

    private void fetch(Envelope req, Link link) throws Exception {
        JSONArray active = Engines.get().notifications().fetchActive();
        JSONObject data = new JSONObject();
        data.put("notifications", active);
        data.put("total", active.length());
        Replies.ok(link, req, data);
    }

    private void clear(Envelope req, Link link) throws Exception {
        String packageName = req.data.optString("packageName", "");
        int id = req.data.optInt("id", -1);
        String tag = req.data.optString("tag", null);
        boolean ok = Engines.get().notifications().clear(packageName, id, tag);
        JSONObject data = new JSONObject();
        data.put("cleared", ok);
        if (!packageName.isEmpty()) data.put("packageName", packageName);
        if (id >= 0) data.put("id", id);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to clear notification");
        }
    }

    private void send(Envelope req, Link link) throws Exception {
        String title = req.data.optString("title", "");
        String message = req.data.optString("message", "");
        if (title.isEmpty() && message.isEmpty()) {
            Replies.bad(link, req, "title or message is required");
            return;
        }
        boolean ok = Engines.get().notifications().send(title, message);
        JSONObject data = new JSONObject();
        data.put("sent", ok);
        data.put("title", title);
        data.put("message", message);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to send notification");
        }
    }

    private void reply(Envelope req, Link link) throws Exception {
        String packageName = req.data.optString("packageName", "");
        int notificationId = req.data.optInt("id", -1);
        String tag = req.data.optString("tag", "");
        int actionIndex = req.data.optInt("actionIndex", -1);
        String replyText = req.data.optString("text", "");
        if (packageName.isEmpty() || notificationId < 0 || actionIndex < 0 || replyText.isEmpty()) {
            Replies.bad(link, req, "packageName, id, actionIndex, and text are required");
            return;
        }
        boolean ok =
                Engines.get()
                        .notifications()
                        .reply(packageName, notificationId, tag, actionIndex, replyText);
        JSONObject data = new JSONObject();
        data.put("replied", ok);
        data.put("packageName", packageName);
        data.put("id", notificationId);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to reply to notification");
        }
    }
}
