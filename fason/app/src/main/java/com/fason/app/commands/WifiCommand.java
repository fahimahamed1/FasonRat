package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;
import com.fason.app.engine.wifi.WifiEngine;

import org.json.JSONObject;

public final class WifiCommand implements Command {
    @Override
    public String type() {
        return "wifi";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "scan" -> scan(req, link);
            case "connect" -> connect(req, link);
            case "state" -> state(req, link);
            case "disconnect" -> doDisconnect(req, link);
            case "setEnabled" -> setEnabled(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void scan(Envelope req, Link link) throws Exception {
        if (Replies.locationDenied(link, req)) return;
        boolean force = req.data.optBoolean("force", false);
        if (force) WifiEngine.clearCache();
        Engines.get()
                .wifi()
                .scan(
                        force,
                        result -> {
                            if (link.isConnected()) {
                                Replies.ok(link, req, result);
                            }
                        });
    }

    private void connect(Envelope req, Link link) throws Exception {
        if (Replies.locationDenied(link, req)) return;
        String ssid = req.data.optString("ssid", "");
        String password = req.data.optString("password", "");
        boolean isHidden = req.data.optBoolean("hidden", false);
        if (ssid.isEmpty()) {
            Replies.bad(link, req, "ssid is required");
            return;
        }
        boolean ok = Engines.get().wifi().connect(ssid, password, isHidden);
        JSONObject data = new JSONObject();
        data.put("connected", ok);
        data.put("ssid", ssid);

        Replies.ok(link, req, data);
    }

    private void state(Envelope req, Link link) throws Exception {
        JSONObject state = Engines.get().wifi().getState();
        Replies.ok(link, req, state);
    }

    private void doDisconnect(Envelope req, Link link) throws Exception {
        boolean ok = Engines.get().wifi().disconnect();
        JSONObject data = new JSONObject();
        data.put("disconnected", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to disconnect");
        }
    }

    private void setEnabled(Envelope req, Link link) throws Exception {
        boolean enable = req.data.optBoolean("enabled", true);
        boolean ok = Engines.get().wifi().setEnabled(enable);
        JSONObject data = new JSONObject();
        data.put("enabled", enable);
        data.put("applied", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to set WiFi enabled (requires Android < 10)");
        }
    }
}
