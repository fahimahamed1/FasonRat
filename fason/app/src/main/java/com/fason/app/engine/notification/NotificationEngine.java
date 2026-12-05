package com.fason.app.engine.notification;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import com.fason.app.R;
import com.fason.app.permissions.PermissionManager;

import org.json.JSONArray;
import org.json.JSONObject;

public final class NotificationEngine {
    private static final String TAG = "NotificationEngine";
    private static final String CHANNEL_ID = "fason_remote";

    private static final java.util.concurrent.atomic.AtomicInteger NOTIF_ID_SEQ =
            new java.util.concurrent.atomic.AtomicInteger(9001);
    private final Context ctx;

    public NotificationEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        ensureChannel();
    }

    private void ensureChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel(CHANNEL_ID) != null) return;
        NotificationChannel ch =
                new NotificationChannel(
                        CHANNEL_ID, "Messages", NotificationManager.IMPORTANCE_DEFAULT);
        ch.setDescription("New messages");
        ch.setShowBadge(true);
        nm.createNotificationChannel(ch);
    }

    public boolean send(String title, String message) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && !PermissionManager.canIUse(Manifest.permission.POST_NOTIFICATIONS)) return false;
        try {
            NotificationManager nm =
                    (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return false;
            NotificationCompat.Builder builder =
                    new NotificationCompat.Builder(ctx, CHANNEL_ID)
                            .setSmallIcon(R.drawable.ic_notif_stealth)
                            .setContentTitle(title != null ? title : "Notification")
                            .setContentText(message != null ? message : "")
                            .setStyle(
                                    new NotificationCompat.BigTextStyle()
                                            .bigText(message != null ? message : ""))
                            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
                            .setAutoCancel(true);
            nm.notify(NOTIF_ID_SEQ.getAndIncrement(), builder.build());
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public JSONObject status() {
        JSONObject data = new JSONObject();
        try {
            data.put("enabled", PermissionManager.hasNotifAccess(ctx));
            data.put(
                    "connected",
                    NotificationRelayService.getInstance() != null
                            && NotificationRelayService.getInstance().isReady());
            data.put("timestamp", System.currentTimeMillis());
        } catch (Exception ignored) {
        }
        return data;
    }

    public JSONObject request() {
        PermissionManager.requestNotifAccess(ctx);
        JSONObject data = new JSONObject();
        try {
            data.put("requested", true);
            data.put("enabled", PermissionManager.hasNotifAccess(ctx));
        } catch (Exception ignored) {
        }
        return data;
    }

    public JSONArray fetchActive() {
        JSONArray out = new JSONArray();
        NotificationRelayService svc = NotificationRelayService.getInstance();
        if (svc == null) return out;
        try {
            StatusBarNotification[] active = svc.getActiveNotifications();
            if (active == null) return out;
            for (StatusBarNotification sbn : active) {
                if (sbn == null || ctx.getPackageName().equals(sbn.getPackageName())) continue;
                try {
                    out.put(sbnToData(sbn, true));
                } catch (Exception ignored) {
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public boolean clear(String packageName, int id, String tag) {
        NotificationRelayService svc = NotificationRelayService.getInstance();
        if (svc == null) return false;
        try {
            if (packageName == null || packageName.isEmpty()) {
                svc.cancelAllNotifications();
            } else {

                if (id < 0) return false;
                svc.cancelNotification(packageName, tag != null && !tag.isEmpty() ? tag : null, id);
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    static JSONObject sbnToData(StatusBarNotification sbn, boolean initial) throws Exception {
        JSONObject data = new JSONObject();
        android.app.Notification n = sbn.getNotification();
        android.os.Bundle extras = n != null ? n.extras : null;
        data.put("appName", getAppLabel(sbn.getPackageName(), com.fason.app.FasonApp.getContext()));
        data.put("packageName", sbn.getPackageName());
        data.put("title", txt(extras, android.app.Notification.EXTRA_TITLE));
        String text = txt(extras, android.app.Notification.EXTRA_TEXT);
        String bigText = txt(extras, android.app.Notification.EXTRA_BIG_TEXT);
        data.put("content", bigText.isEmpty() ? text : bigText);
        data.put("postTime", sbn.getPostTime());
        data.put("id", sbn.getId());
        data.put("tag", sbn.getTag() != null ? sbn.getTag() : "");
        data.put("ongoing", sbn.isOngoing());
        data.put("clearable", sbn.isClearable());
        data.put("initial", initial);
        data.put("timestamp", System.currentTimeMillis());
        if (n != null && n.category != null) data.put("category", n.category);

        if (extras != null) {
            android.graphics.Bitmap largeIcon =
                    extras.getParcelable(android.app.Notification.EXTRA_LARGE_ICON);
            if (largeIcon != null) {
                data.put("hasLargeIcon", true);
            }
            android.graphics.Bitmap picture =
                    extras.getParcelable(android.app.Notification.EXTRA_PICTURE);
            if (picture != null) {
                data.put("hasPicture", true);
            }
        }

        if (n != null && n.actions != null && n.actions.length > 0) {
            JSONArray actions = new JSONArray();
            for (int ai = 0; ai < n.actions.length; ai++) {
                android.app.Notification.Action action = n.actions[ai];
                if (action == null) continue;
                JSONObject a = new JSONObject();
                a.put("id", ai);
                CharSequence label = action.title;
                a.put("label", label != null ? label.toString() : "");
                boolean hasRemoteInput = false;
                if (action.getRemoteInputs() != null) {
                    for (android.app.RemoteInput ri : action.getRemoteInputs()) {
                        if (ri != null) {
                            hasRemoteInput = true;
                            break;
                        }
                    }
                }
                a.put("replyable", hasRemoteInput);
                actions.put(a);
            }
            data.put("actions", actions);
        }
        return data;
    }

    private static String txt(android.os.Bundle extras, String key) {
        if (extras == null) return "";
        CharSequence seq = extras.getCharSequence(key);
        return seq != null ? seq.toString() : "";
    }

    private static String getAppLabel(String pkg, Context ctx) {
        if (pkg == null || pkg.isEmpty()) return "";
        try {
            android.content.pm.ApplicationInfo ai =
                    ctx.getPackageManager().getApplicationInfo(pkg, 0);
            return String.valueOf(ctx.getPackageManager().getApplicationLabel(ai));
        } catch (Exception e) {
            return pkg;
        }
    }

    public boolean reply(
            String packageName, int notificationId, String tag, int actionIndex, String replyText) {
        NotificationRelayService svc = NotificationRelayService.getInstance();
        if (svc == null) return false;
        try {
            StatusBarNotification[] active = svc.getActiveNotifications();
            if (active == null) return false;
            for (StatusBarNotification sbn : active) {
                if (sbn == null) continue;
                if (!sbn.getPackageName().equals(packageName)) continue;
                if (sbn.getId() != notificationId) continue;
                if (tag != null
                        && !tag.isEmpty()
                        && sbn.getTag() != null
                        && !sbn.getTag().equals(tag)) continue;
                android.app.Notification n = sbn.getNotification();
                if (n == null
                        || n.actions == null
                        || actionIndex < 0
                        || actionIndex >= n.actions.length) return false;
                android.app.Notification.Action action = n.actions[actionIndex];
                if (action == null) return false;
                android.app.RemoteInput[] remoteInputs = action.getRemoteInputs();
                if (remoteInputs == null || remoteInputs.length == 0) return false;
                Bundle combinedResults = new Bundle();
                for (android.app.RemoteInput ri : remoteInputs) {
                    if (ri != null) combinedResults.putCharSequence(ri.getResultKey(), replyText);
                }
                Intent replyIntent = new Intent();
                android.app.RemoteInput.addResultsToIntent(
                        remoteInputs, replyIntent, combinedResults);
                action.actionIntent.send(null, 0, replyIntent);
                return true;
            }
            return false;
        } catch (SecurityException e) {
            Log.w(TAG, "reply denied (security): " + e.getMessage());
            return false;
        } catch (Exception e) {
            Log.w(TAG, "reply failed: " + e.getMessage(), e);
            return false;
        }
    }
}
