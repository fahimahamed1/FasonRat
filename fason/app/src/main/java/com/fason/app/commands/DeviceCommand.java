package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

public final class DeviceCommand implements Command {
    @Override
    public String type() {
        return "device";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "info" -> info(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void info(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().info().get());
    }
}
