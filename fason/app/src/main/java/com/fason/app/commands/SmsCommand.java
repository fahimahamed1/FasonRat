package com.fason.app.commands;

import android.Manifest;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

import org.json.JSONArray;
import org.json.JSONObject;

public final class SmsCommand implements Command {
    @Override
    public String type() {
        return "sms";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "list" -> list(req, link);
            case "send" -> send(req, link);
            case "delete" -> delete(req, link);
            case "mark_read" -> markRead(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {

        if (Replies.denied(link, req, Manifest.permission.READ_SMS)) return;
        int limit = req.data.optInt("limit", 0);
        JSONArray messages = Engines.get().sms().list(limit);
        JSONObject data = new JSONObject();
        data.put("messages", messages);
        data.put("total", messages.length());
        Replies.ok(link, req, data);
    }

    private void send(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.SEND_SMS)) return;
        String phone = req.data.optString("phone", "");
        String message = req.data.optString("message", "");
        if (phone.isEmpty() || message.isEmpty()) {
            Replies.bad(link, req, "phone and message are required");
            return;
        }
        boolean accepted = Engines.get().sms().send(phone, message);
        JSONObject data = new JSONObject();
        data.put("phone", phone);
        data.put("message", message);
        data.put("sent", accepted);

        data.put("queued", !accepted);
        if (accepted) {
            Replies.ok(link, req, data);
        } else {
            Replies.fail(link, req, "SEND_FAILED", "SmsManager rejected the message");
        }
    }

    private void delete(Envelope req, Link link) throws Exception {

        if (Replies.denied(link, req, Manifest.permission.READ_SMS)) return;
        long threadId = req.data.optLong("threadId", -1);
        long messageId = req.data.optLong("messageId", -1);
        boolean ok;
        if (threadId >= 0) {
            ok = Engines.get().sms().deleteThread(threadId);
        } else if (messageId >= 0) {
            ok = Engines.get().sms().deleteMessage(messageId);
        } else {
            Replies.bad(link, req, "threadId or messageId is required");
            return;
        }
        JSONObject data = new JSONObject();
        data.put("deleted", ok);
        if (threadId >= 0) data.put("threadId", threadId);
        if (messageId >= 0) data.put("messageId", messageId);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Delete failed (not default SMS app)");
        }
    }

    private void markRead(Envelope req, Link link) throws Exception {

        if (Replies.denied(link, req, Manifest.permission.READ_SMS)) return;
        long threadId = req.data.optLong("threadId", -1);
        if (threadId < 0) {
            Replies.bad(link, req, "threadId is required");
            return;
        }
        boolean ok = Engines.get().sms().markThreadRead(threadId);
        JSONObject data = new JSONObject();
        data.put("threadId", threadId);
        data.put("marked", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Mark read failed (not default SMS app)");
        }
    }
}
