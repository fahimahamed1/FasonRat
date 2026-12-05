package com.fason.app.engine.hvnc;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.Context;
import android.graphics.Path;
import android.os.Bundle;
import android.view.accessibility.AccessibilityNodeInfo;

import com.fason.app.accessibility.FasonAccessibilityService;
import com.fason.app.engine.Engines;

import org.json.JSONObject;

public final class InputInjector {
    private static final long MIN_DURATION_MS = 50;
    private static final long MAX_DURATION_MS = 60_000;

    public interface AckCallback {
        void onInputAck(boolean completed);
    }

    private InputInjector() {}

    public static void handleInput(JSONObject data, AckCallback cb) {
        String inputType = data.optString("inputType", "tap");
        switch (inputType) {
            case "tap":
                doTap(data, cb);
                break;
            case "swipe":
                doSwipe(data, cb);
                break;
            case "longpress":
                doLongPress(data, cb);
                break;
            case "text":
                doText(data, cb);
                break;
            case "global":
                doGlobal(data, cb);
                break;
            case "key":
                doKey(data, cb);
                break;
            default:
                if (cb != null) cb.onInputAck(false);
        }
    }

    private static void doTap(JSONObject data, AckCallback cb) {
        float x = scale(data.optDouble("x", 0), true);
        float y = scale(data.optDouble("y", 0), false);
        Path path = new Path();
        path.moveTo(x, y);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, clampDuration(50));
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        dispatch(gesture, cb);
    }

    private static void doSwipe(JSONObject data, AckCallback cb) {
        float x = scale(data.optDouble("x", 0), true);
        float y = scale(data.optDouble("y", 0), false);
        float dx = scale(data.optDouble("dx", 0), true);
        float dy = scale(data.optDouble("dy", 0), false);
        long duration = clampDuration(data.optLong("duration", 300));
        if (Math.abs(dx) < 1f && Math.abs(dy) < 1f) {
            doTap(data, cb);
            return;
        }
        Path path = new Path();
        path.moveTo(x, y);
        path.lineTo(x + dx, y + dy);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, duration);
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        dispatch(gesture, cb);
    }

    private static void doLongPress(JSONObject data, AckCallback cb) {
        float x = scale(data.optDouble("x", 0), true);
        float y = scale(data.optDouble("y", 0), false);
        long duration = clampDuration(data.optLong("duration", 1500));
        Path path = new Path();
        path.moveTo(x, y);
        GestureDescription.StrokeDescription stroke =
                new GestureDescription.StrokeDescription(path, 0, duration);
        GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
        dispatch(gesture, cb);
    }

    private static void doText(JSONObject data, AckCallback cb) {
        String text = data.optString("text", "");
        if (text.isEmpty()) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        AccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        AccessibilityNodeInfo focus = findFocusedEditable(svc);
        boolean ok = false;
        if (focus != null) {
            ok = pasteText(svc, focus, text);
            if (!ok) {
                Bundle args = new Bundle();
                args.putCharSequence(
                        AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text);
                ok = focus.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args);
            }
        }
        if (cb != null) cb.onInputAck(ok);
    }

    private static boolean pasteText(
            AccessibilityService svc, AccessibilityNodeInfo focus, String text) {
        try {
            android.content.ClipboardManager cm =
                    (android.content.ClipboardManager)
                            svc.getSystemService(Context.CLIPBOARD_SERVICE);
            if (cm == null) return false;
            cm.setPrimaryClip(android.content.ClipData.newPlainText("fason_hvnc", text));
            return focus.performAction(AccessibilityNodeInfo.ACTION_PASTE);
        } catch (Exception e) {
            return false;
        }
    }

    private static void doGlobal(JSONObject data, AckCallback cb) {
        AccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        String action = data.optString("action", "back");
        int id;
        switch (action) {
            case "home" -> id = AccessibilityService.GLOBAL_ACTION_HOME;
            case "recents" -> id = AccessibilityService.GLOBAL_ACTION_RECENTS;
            case "notifications" -> id = AccessibilityService.GLOBAL_ACTION_NOTIFICATIONS;
            case "quick_settings" -> id = AccessibilityService.GLOBAL_ACTION_QUICK_SETTINGS;
            case "power_dialog" -> id = AccessibilityService.GLOBAL_ACTION_POWER_DIALOG;
            case "back" -> id = AccessibilityService.GLOBAL_ACTION_BACK;
            default -> id = -1;
        }
        if (id < 0) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        boolean ok = svc.performGlobalAction(id);
        if (cb != null) cb.onInputAck(ok);
    }

    private static void doKey(JSONObject data, AckCallback cb) {
        String key = data.optString("key", "");
        AccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        switch (key) {
            case "Escape":
                if (cb != null)
                    cb.onInputAck(svc.performGlobalAction(AccessibilityService.GLOBAL_ACTION_BACK));
                return;
            case "Enter":
                {
                    AccessibilityNodeInfo focus = findFocusedClickable(svc);
                    if (focus != null) {
                        boolean ok = focus.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                        if (cb != null) cb.onInputAck(ok);
                    } else {
                        if (cb != null) cb.onInputAck(false);
                    }
                    return;
                }
            case "ArrowUp":
            case "ArrowDown":
            case "ArrowLeft":
            case "ArrowRight":
                {
                    android.util.DisplayMetrics m = svc.getResources().getDisplayMetrics();
                    float cx = m.widthPixels / 2f;
                    float cy = m.heightPixels / 2f;
                    float dist = Math.min(m.widthPixels, m.heightPixels) * 0.15f;
                    float dx = 0, dy = 0;
                    if (key.equals("ArrowUp")) dy = -dist;
                    else if (key.equals("ArrowDown")) dy = dist;
                    else if (key.equals("ArrowLeft")) dx = -dist;
                    else if (key.equals("ArrowRight")) dx = dist;
                    Path path = new Path();
                    path.moveTo(cx, cy);
                    path.lineTo(cx + dx, cy + dy);
                    GestureDescription.StrokeDescription stroke =
                            new GestureDescription.StrokeDescription(path, 0, clampDuration(200));
                    GestureDescription gesture =
                            new GestureDescription.Builder().addStroke(stroke).build();
                    dispatch(gesture, cb);
                    return;
                }
            default:
                if (cb != null) cb.onInputAck(false);
        }
    }

    private static AccessibilityNodeInfo findFocusedClickable(AccessibilityService svc) {
        AccessibilityNodeInfo root = svc.getRootInActiveWindow();
        if (root == null) return null;
        AccessibilityNodeInfo focus = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (focus != null && focus.isClickable()) return focus;
        if (focus != null && focus.isFocusable()) return focus;
        return findFocusedEditable(svc);
    }

    private static void dispatch(GestureDescription gesture, AckCallback cb) {
        AccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) {
            if (cb != null) cb.onInputAck(false);
            return;
        }
        svc.dispatchGesture(
                gesture,
                new AccessibilityService.GestureResultCallback() {
                    @Override
                    public void onCompleted(GestureDescription gestureDescription) {
                        if (cb != null) cb.onInputAck(true);
                    }

                    @Override
                    public void onCancelled(GestureDescription gestureDescription) {
                        if (cb != null) cb.onInputAck(false);
                    }
                },
                null);
    }

    private static AccessibilityNodeInfo findFocusedEditable(AccessibilityService svc) {
        AccessibilityNodeInfo root = svc.getRootInActiveWindow();
        if (root == null) return null;
        AccessibilityNodeInfo focus = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT);
        if (focus != null && focus.isEditable()) return focus;
        return findEditableRecursive(root);
    }

    private static AccessibilityNodeInfo findEditableRecursive(AccessibilityNodeInfo node) {
        return findEditableRecursive(node, 0);
    }

    private static AccessibilityNodeInfo findEditableRecursive(
            AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > 40) return null;
        if (node.isEditable() && (node.isFocusable() || node.isFocused())) return node;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                AccessibilityNodeInfo found = findEditableRecursive(child, depth + 1);
                if (found != null) return found;
            }
        }
        return null;
    }

    private static float scale(double v, boolean xAxis) {
        Engines engines = Engines.get();
        HvncEngine engine = engines != null ? engines.hvnc() : null;
        if (engine == null) return (float) v;
        float scale = xAxis ? engine.getInputScaleX() : engine.getInputScaleY();
        return (float) (v * scale);
    }

    private static long clampDuration(long ms) {
        if (ms < MIN_DURATION_MS) return MIN_DURATION_MS;
        if (ms > MAX_DURATION_MS) return MAX_DURATION_MS;
        return ms;
    }
}
