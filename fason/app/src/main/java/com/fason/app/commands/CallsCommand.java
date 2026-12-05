package com.fason.app.commands;

import android.Manifest;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;
import com.fason.app.permissions.PermissionManager;

import org.json.JSONObject;

public final class CallsCommand implements Command {
    @Override
    public String type() {
        return "calls";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "list" -> list(req, link);
            case "delete" -> delete(req, link);
            case "clear" -> clear(req, link);
            case "dial" -> dial(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.READ_CALL_LOG)) return;
        int limit = req.data.optInt("limit", 0);
        Engines.get()
                .calls()
                .listAsync(
                        limit,
                        calls -> {
                            if (!link.isConnected()) return;
                            JSONObject data = new JSONObject();
                            try {
                                data.put("calls", calls);
                                data.put("total", calls.length());
                                Replies.ok(link, req, data);
                            } catch (Exception ignored) {
                            }
                        });
    }

    private void delete(Envelope req, Link link) throws Exception {

        boolean hasRead = PermissionManager.canIUse(Manifest.permission.READ_CALL_LOG);
        boolean hasWrite = PermissionManager.canIUse(Manifest.permission.WRITE_CALL_LOG);
        if (!hasRead && !hasWrite) {

            Replies.denied(link, req, Manifest.permission.WRITE_CALL_LOG);
            return;
        }
        long id = req.data.optLong("id", -1);
        if (id < 0) {
            Replies.bad(link, req, "id is required");
            return;
        }
        boolean ok = Engines.get().calls().delete(id);
        JSONObject data = new JSONObject();
        data.put("id", id);
        data.put("deleted", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to delete call log entry");
        }
    }

    private void clear(Envelope req, Link link) throws Exception {

        boolean hasRead = PermissionManager.canIUse(Manifest.permission.READ_CALL_LOG);
        boolean hasWrite = PermissionManager.canIUse(Manifest.permission.WRITE_CALL_LOG);
        if (!hasRead && !hasWrite) {
            Replies.denied(link, req, Manifest.permission.WRITE_CALL_LOG);
            return;
        }
        int rows = Engines.get().calls().clearAll();
        JSONObject data = new JSONObject();
        data.put("cleared", rows >= 0);
        if (rows >= 0) data.put("deletedCount", rows);
        if (rows >= 0) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to clear call log");
        }
    }

    private void dial(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.CALL_PHONE)) return;
        String number = req.data.optString("number", "");
        if (number.isEmpty()) {
            Replies.bad(link, req, "number is required");
            return;
        }

        String trimmed = number.trim();
        if (!isValidPhoneNumber(trimmed)) {
            Replies.bad(link, req, "Invalid phone number format: " + trimmed);
            return;
        }
        boolean ok = Engines.get().calls().dial(trimmed);
        JSONObject data = new JSONObject();
        data.put("number", trimmed);
        data.put("dialed", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to initiate call");
        }
    }

    private static boolean isValidPhoneNumber(String phone) {
        if (phone == null || phone.isEmpty()) return false;

        int digitCount = 0;
        for (int i = 0; i < phone.length(); i++) {
            char c = phone.charAt(i);
            if (Character.isDigit(c)) {
                digitCount++;
            } else if (c != '+' && c != '*' && c != '#' && c != ' ' && c != '-' && c != '('
                    && c != ')' && c != '.') {
                return false;
            }
        }
        return digitCount >= 3;
    }
}
