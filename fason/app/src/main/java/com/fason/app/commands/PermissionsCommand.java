package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

public final class PermissionsCommand implements Command {
    @Override
    public String type() {
        return "permissions";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "report" -> report(req, link);
            case "check" -> check(req, link);
            case "request" -> request(req, link);
            case "request_storage" -> requestStorage(req, link);
            case "request_battery" -> requestBattery(req, link);
            case "request_notif" -> requestNotif(req, link);
            case "request_a11y" -> requestA11y(req, link);
            case "request_overlay" -> requestOverlay(req, link);
            case "request_device_admin" -> requestDeviceAdmin(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void report(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().report());
    }

    private void check(Envelope req, Link link) throws Exception {
        String perm = req.data.optString("permission", "");
        if (perm.isEmpty()) {
            Replies.bad(link, req, "permission is required");
            return;
        }
        Replies.ok(link, req, Engines.get().permissions().check(perm));
    }

    private void request(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().request());
    }

    private void requestStorage(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestStorage());
    }

    private void requestBattery(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestBattery());
    }

    private void requestNotif(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestNotification());
    }

    private void requestA11y(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestAccessibility());
    }

    private void requestOverlay(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestOverlay());
    }

    private void requestDeviceAdmin(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().permissions().requestDeviceAdmin());
    }
}
