package com.fason.app.stealth;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.os.Build;
import android.widget.RemoteViews;

import androidx.core.app.NotificationCompat;

import com.fason.app.R;

public final class StealthNotification {
    public static final String CHANNEL_ID = "sys_sync";
    public static final int SERVICE_NOTIF_ID = 1;
    private static final String CHANNEL_NAME = "Sync";
    private static final String CHANNEL_DESC = "Device synchronization";

    private StealthNotification() {}

    public static void ensureChannel(Context ctx) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = ctx.getSystemService(NotificationManager.class);
        if (nm == null) return;
        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null) {
            existing.setName(CHANNEL_NAME);
            existing.setDescription(CHANNEL_DESC);
            nm.createNotificationChannel(existing);
            return;
        }
        NotificationChannel ch =
                new NotificationChannel(CHANNEL_ID, CHANNEL_NAME, NotificationManager.IMPORTANCE_MIN);
        ch.setDescription(CHANNEL_DESC);
        ch.setShowBadge(false);
        ch.setSound(null, null);
        ch.enableLights(false);
        ch.enableVibration(false);
        ch.setBypassDnd(false);
        ch.setLockscreenVisibility(Notification.VISIBILITY_SECRET);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ch.setAllowBubbles(false);
        }
        nm.createNotificationChannel(ch);
    }

    public static Notification build(Context ctx) {
        RemoteViews stealthView = new RemoteViews(ctx.getPackageName(), R.layout.notif_stealth);
        return new NotificationCompat.Builder(ctx, CHANNEL_ID)
                .setSmallIcon(R.drawable.ic_notif_stealth)
                .setCustomContentView(stealthView)
                .setCustomBigContentView(stealthView)
                .setOngoing(true)
                .setSilent(true)
                .setOnlyAlertOnce(true)
                .setLocalOnly(true)
                .setPriority(NotificationCompat.PRIORITY_MIN)
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setShowWhen(false)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .build();
    }
}
