package com.fason.app.engine.notification;

import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;

import com.fason.app.core.config.Capabilities;
import com.fason.app.core.network.SocketClient;
import com.fason.app.core.utils.Threads;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;

public final class NotificationRelayService extends NotificationListenerService {
    private final ExecutorService exec = Threads.singleDaemon("notif-relay");
    private final AtomicBoolean ready = new AtomicBoolean(false);
    private static volatile NotificationRelayService instance;

    private volatile boolean initialDumpDone = false;

    public static NotificationRelayService getInstance() {
        return instance;
    }

    public boolean isReady() {
        return ready.get();
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        ready.set(true);
    }

    private void post(Runnable task) {
        try {
            exec.execute(task);
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onListenerConnected() {
        super.onListenerConnected();
        ready.set(true);
        if (!Capabilities.enabled(Capabilities.NOTIFICATIONS)) return;
        post(
                () -> {
                    try {
                        JSONObject s = new JSONObject();
                        s.put("connected", true);
                        s.put("timestamp", System.currentTimeMillis());
                        SocketClient.emit("notifications", "status", s);
                    } catch (Exception ignored) {
                    }
                    try {
                        StatusBarNotification[] active = getActiveNotifications();
                        if (active != null) {
                            boolean isInitial = !initialDumpDone;
                            initialDumpDone = true;
                            for (StatusBarNotification sbn : active) {
                                process(sbn, isInitial);
                            }
                        }
                    } catch (Exception ignored) {
                    }
                });
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null || sbn.getNotification() == null) return;
        if (!Capabilities.enabled(Capabilities.NOTIFICATIONS)) return;
        if (sbn.getPackageName().equals(getPackageName())) return;
        post(() -> process(sbn, false));
    }

    @Override
    public void onNotificationRemoved(StatusBarNotification sbn) {
        if (sbn == null) return;
        if (!Capabilities.enabled(Capabilities.NOTIFICATIONS)) return;
        if (sbn.getPackageName().equals(getPackageName())) return;
        post(
                () -> {
                    try {
                        JSONObject data = new JSONObject();
                        data.put("removed", true);
                        data.put("packageName", sbn.getPackageName());
                        data.put("id", sbn.getId());
                        data.put("postTime", sbn.getPostTime());
                        data.put("timestamp", System.currentTimeMillis());
                        SocketClient.emit("notifications", "removed", data);
                    } catch (Exception ignored) {
                    }
                });
    }

    private void process(StatusBarNotification sbn, boolean initial) {
        try {
            SocketClient.emit(
                    "notifications", "posted", NotificationEngine.sbnToData(sbn, initial));
        } catch (Exception ignored) {
        }
    }

    @Override
    public void onListenerDisconnected() {
        ready.set(false);
        try {
            JSONObject s = new JSONObject();
            s.put("connected", false);
            s.put("timestamp", System.currentTimeMillis());
            s.put("error", "Listener disconnected");
            SocketClient.emit("notifications", "status", s);
        } catch (Exception ignored) {
        }
        requestRebind();
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        super.onTaskRemoved(rootIntent);
        requestRebind();
        com.fason.app.service.MainService.start(getApplicationContext());
    }

    private void requestRebind() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            try {
                requestRebind(new ComponentName(this, getClass()));
            } catch (Exception ignored) {
            }
        }
    }

    @Override
    public void onDestroy() {
        ready.set(false);
        instance = null;
        exec.shutdown();
        super.onDestroy();
    }
}
