package com.fason.app.commands;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.engine.Engines;

import org.json.JSONObject;

public final class VisibilityCommand implements Command {
    @Override
    public String type() {
        return "visibility";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "hide" -> toggle(req, link, true);
            case "show" -> toggle(req, link, false);
            case "status" -> status(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void toggle(Envelope req, Link link, boolean hide) throws Exception {
        boolean hidden =
                hide ? Engines.get().visibility().hide() : Engines.get().visibility().show();
        JSONObject data = new JSONObject();
        data.put("hidden", hidden);
        data.put("status", hidden ? "hidden" : "visible");
        if (hidden == hide) {
            Replies.ok(link, req, data);
        } else {
            Replies.fail(
                    link,
                    req,
                    "VISIBILITY_FAILED",
                    hide ? "Hide failed (state unchanged)" : "Show failed (state unchanged)");
        }
    }

    private void status(Envelope req, Link link) throws Exception {
        Replies.ok(link, req, Engines.get().visibility().status());
    }
}
