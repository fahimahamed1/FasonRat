package com.fason.app.core.network;

import android.Manifest;

import com.fason.app.permissions.PermissionManager;

import org.json.JSONObject;

public final class Replies {
    public static final String ERR_NO_PERMISSION = "NO_PERMISSION";
    public static final String ERR_NOT_READY = "NOT_READY";
    public static final String ERR_BAD_REQUEST = "BAD_REQUEST";

    private Replies() {}

    public static void ok(Link link, Envelope request, JSONObject data) {
        link.emit("order", Envelope.reply(request, data).toJson());
    }

    public static boolean denied(Link link, Envelope request, String permission) {
        if (PermissionManager.canIUse(permission)) return false;
        JSONObject data = new JSONObject();
        try {
            data.put("permission", permission);
        } catch (Exception ignored) {
        }
        link.emit(
                "order",
                Envelope.failure(
                                request.id,
                                request.type,
                                request.action,
                                ERR_NO_PERMISSION,
                                "Permission not granted: " + permission,
                                data)
                        .toJson());
        return true;
    }

    public static boolean storageDenied(Link link, Envelope request) {
        if (PermissionManager.hasStorageManager()) return false;
        JSONObject data = new JSONObject();
        try {
            data.put("permission", "MANAGE_EXTERNAL_STORAGE");
        } catch (Exception ignored) {
        }
        link.emit(
                "order",
                Envelope.failure(
                                request.id,
                                request.type,
                                request.action,
                                ERR_NO_PERMISSION,
                                "Storage manager not granted",
                                data)
                        .toJson());
        return true;
    }

    public static void notReady(Link link, Envelope request, String what) {
        JSONObject data = new JSONObject();
        try {
            data.put("missing", what);
        } catch (Exception ignored) {
        }
        link.emit(
                "order",
                Envelope.failure(
                                request.id,
                                request.type,
                                request.action,
                                ERR_NOT_READY,
                                what + " is not available (enable it in Settings)",
                                data)
                        .toJson());
    }

    private static final String A11Y = "Accessibility service";

    public static <T> T a11yEngine(Link link, Envelope request, T engine) {
        if (engine == null) notReady(link, request, A11Y);
        return engine;
    }

    public static void fail(Link link, Envelope request, String code, String message) {
        link.emit("order", Envelope.error(request, code, message).toJson());
    }

    public static void bad(Link link, Envelope request, String message) {
        fail(link, request, ERR_BAD_REQUEST, message);
    }

    public static boolean locationDenied(Link link, Envelope request) {
        boolean granted =
                PermissionManager.canIUse(Manifest.permission.ACCESS_FINE_LOCATION)
                        || PermissionManager.canIUse(Manifest.permission.ACCESS_COARSE_LOCATION);
        if (granted) return false;
        return denied(link, request, Manifest.permission.ACCESS_FINE_LOCATION);
    }
}
