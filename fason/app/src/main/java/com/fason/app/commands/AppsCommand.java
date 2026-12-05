package com.fason.app.commands;

import android.Manifest;
import android.util.Log;

import com.fason.app.core.network.Command;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.transport.http.HttpUploader;
import com.fason.app.engine.Engines;

import org.json.JSONObject;

public final class AppsCommand implements Command {
    @Override
    public String type() {
        return "apps";
    }

    @Override
    public void handle(Envelope req, Link link) throws Exception {
        switch (req.action) {
            case "list" -> list(req, link);
            case "uninstall" -> uninstall(req, link);
            case "open" -> open(req, link);
            case "details" -> details(req, link);
            case "icon" -> icon(req, link);
            case "permissions" -> permissions(req, link);
            case "force_stop" -> forceStop(req, link);
            case "clear_cache" -> clearCache(req, link);
            case "clear_data" -> clearData(req, link);
            default -> Replies.bad(link, req, "Unknown action: " + req.action);
        }
    }

    private void list(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        boolean includeSystem = req.data.optBoolean("system", false);

        Engines.get()
                .apps()
                .listAsync(
                        includeSystem,
                        apps -> {
                            if (!link.isConnected()) return;
                            JSONObject data = new JSONObject();
                            try {
                                data.put("apps", apps);
                                data.put("total", apps.length());
                                Replies.ok(link, req, data);
                            } catch (Exception ignored) {
                            }
                        });
    }

    private void uninstall(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().uninstall(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("uninstalled", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to start uninstall");
        }
    }

    private void open(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().open(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("opened", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to open app");
        }
    }

    private void details(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().openDetails(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("opened", ok);
        if (ok) {
            Replies.ok(link, req, data);
        } else {
            Replies.bad(link, req, "Failed to open app details");
        }
    }

    private void icon(Envelope req, Link link) {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        byte[] png = Engines.get().apps().getIcon(packageName);
        if (png == null || png.length == 0) {
            Replies.fail(link, req, "ICON_FAILED", "Failed to get app icon");
            return;
        }
        JSONObject extra = new JSONObject();
        try {
            extra.put("packageName", packageName);
        } catch (Exception ignored) {
        }
        String name = packageName + "_icon.png";

        Replies.ok(link, req, new JSONObject());
        HttpUploader.uploadBytes(
                "app_icon",
                name,
                "image/png",
                extra,
                png,
                req,
                link,
                (ok, fileId, error) -> {
                    if (!ok) Log.w("AppsCommand", "icon upload failed: " + error);
                });
    }

    private void permissions(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        JSONObject perms = Engines.get().apps().getPermissions(packageName);
        Replies.ok(link, req, perms);
    }

    private void forceStop(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().forceStop(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("stopped", ok);
        if (ok) Replies.ok(link, req, data);
        else Replies.bad(link, req, "Force stop failed (needs privileged access)");
    }

    private void clearCache(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().clearCache(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("cleared", ok);
        if (ok) Replies.ok(link, req, data);
        else Replies.bad(link, req, "Clear cache failed");
    }

    private void clearData(Envelope req, Link link) throws Exception {
        if (Replies.denied(link, req, Manifest.permission.QUERY_ALL_PACKAGES)) return;
        String packageName = req.data.optString("packageName", "");
        if (packageName.isEmpty()) {
            Replies.bad(link, req, "packageName is required");
            return;
        }
        boolean ok = Engines.get().apps().clearData(packageName);
        JSONObject data = new JSONObject();
        data.put("packageName", packageName);
        data.put("cleared", ok);
        if (ok) Replies.ok(link, req, data);
        else Replies.bad(link, req, "Clear data failed (needs privileged access)");
    }
}
