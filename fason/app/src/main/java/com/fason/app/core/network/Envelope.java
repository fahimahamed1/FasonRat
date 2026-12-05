package com.fason.app.core.network;

import org.json.JSONException;
import org.json.JSONObject;

public final class Envelope {
    public static final int VERSION = 1;
    public final String id;
    public final String type;
    public final String action;
    public final boolean ok;
    public final String errorCode;
    public final String errorMessage;
    public final JSONObject data;

    private Envelope(
            String id,
            String type,
            String action,
            boolean ok,
            String errorCode,
            String errorMessage,
            JSONObject data) {
        this.id = id;
        this.type = type;
        this.action = action;
        this.ok = ok;
        this.errorCode = errorCode;
        this.errorMessage = errorMessage;
        this.data = data != null ? data : new JSONObject();
    }

    public static Envelope withId(String id, String type, String action, JSONObject data) {
        return new Envelope(id, type, action, true, null, null, data);
    }

    public static Envelope event(String type, String action, JSONObject data) {
        return new Envelope(null, type, action, true, null, null, data);
    }

    public static Envelope reply(Envelope request, JSONObject data) {
        return new Envelope(request.id, request.type, request.action, true, null, null, data);
    }

    public static Envelope error(Envelope request, String code, String message) {
        return new Envelope(request.id, request.type, request.action, false, code, message, null);
    }

    public static Envelope failure(
            String id, String type, String action, String code, String message, JSONObject data) {
        return new Envelope(id, type, action, false, code, message, data);
    }

    public boolean isEvent() {
        return id == null || id.isEmpty();
    }

    public static Envelope parse(String json) throws JSONException {
        JSONObject obj = new JSONObject(json);
        int version = obj.optInt("v", 1);
        if (version > VERSION) {
            throw new JSONException(
                    "Unsupported envelope version: " + version + " (expected <= " + VERSION + ")");
        }
        String id = obj.optString("id", null);
        String type = obj.optString("type", "");
        if (type.isEmpty()) {
            throw new JSONException("Envelope missing 'type'");
        }
        String action = obj.has("action") ? obj.optString("action") : null;
        boolean ok = obj.optBoolean("ok", true);
        String code = null;
        String message = null;
        JSONObject err = obj.optJSONObject("error");
        if (err != null) {
            ok = false;
            code = err.optString("code", "ERROR");
            message = err.optString("message", "");
        } else if (!ok) {
            code = "ERROR";
            message = obj.optString("message", "");
        }
        JSONObject data = obj.optJSONObject("data");
        return new Envelope(id, type, action, ok, code, message, data);
    }

    public String toJson() {
        JSONObject obj = new JSONObject();
        try {
            obj.put("v", VERSION);
            if (id != null && !id.isEmpty()) {
                obj.put("id", id);
            }
            obj.put("type", type);
            if (action != null && !action.isEmpty()) {
                obj.put("action", action);
            }
            if (!ok) {
                obj.put("ok", false);
                JSONObject err = new JSONObject();
                err.put("code", errorCode != null ? errorCode : "ERROR");
                err.put("message", errorMessage != null ? errorMessage : "");
                obj.put("error", err);
            }
            if (data.length() > 0) {
                obj.put("data", data);
            }
        } catch (JSONException ignored) {
        }
        return obj.toString();
    }

    @Override
    public String toString() {
        return "Envelope{type=" + type + ", action=" + action + ", id=" + id + ", ok=" + ok + "}";
    }
}
