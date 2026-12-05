package com.fason.app.permissions;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.PermissionInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

import com.fason.app.FasonApp;
import com.fason.app.accessibility.FasonAccessibilityService;
import com.fason.app.engine.notification.NotificationRelayService;

import java.util.ArrayList;
import java.util.List;

public final class PermissionManager {
    private static final String PREFS_NAME = "fason_prefs";
    private static final String PREF_AUTOSTART_VISITED = "autostart_visited";

    private PermissionManager() {}

    public static String[] getRequiredPerms() {
        List<String> perms = new ArrayList<>();
        perms.add(Manifest.permission.CAMERA);
        perms.add(Manifest.permission.READ_SMS);
        perms.add(Manifest.permission.SEND_SMS);
        perms.add("android.permission.WRITE_SMS");
        perms.add(Manifest.permission.READ_PHONE_STATE);
        perms.add(Manifest.permission.READ_CALL_LOG);
        perms.add("android.permission.WRITE_CALL_LOG");
        perms.add(Manifest.permission.CALL_PHONE);
        perms.add(Manifest.permission.RECORD_AUDIO);
        perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        perms.add(Manifest.permission.READ_CONTACTS);
        perms.add(Manifest.permission.RECEIVE_SMS);
        perms.add(Manifest.permission.GET_ACCOUNTS);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            perms.add("android.permission.READ_PHONE_NUMBERS");
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            perms.add(Manifest.permission.POST_NOTIFICATIONS);
            perms.add(Manifest.permission.READ_MEDIA_IMAGES);
            perms.add(Manifest.permission.READ_MEDIA_VIDEO);
            perms.add(Manifest.permission.READ_MEDIA_AUDIO);
        } else {
            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        }
        return perms.toArray(new String[0]);
    }

    public static boolean isGranted(Context ctx, String perm) {
        if (perm == null || ctx == null) return false;
        return ContextCompat.checkSelfPermission(ctx, perm) == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean canIUse(String perm) {
        try {
            return isGranted(FasonApp.getContext(), perm);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean hasAllPerms(Context ctx) {
        for (String p : getRequiredPerms()) {
            if (!isGranted(ctx, p)) return false;
        }
        return true;
    }

    public static List<String> getDeniedPerms(Context ctx) {
        List<String> denied = new ArrayList<>();
        for (String p : getRequiredPerms()) {
            if (!isGranted(ctx, p)) denied.add(p);
        }
        return denied;
    }

    public static List<String> getRationalePerms(Activity act) {
        List<String> perms = new ArrayList<>();
        if (act == null) return perms;
        for (String p : getRequiredPerms()) {
            if (!isGranted(act, p) && ActivityCompat.shouldShowRequestPermissionRationale(act, p)) {
                perms.add(p);
            }
        }
        return perms;
    }

    public static void requestPerms(Activity act, int reqCode) {
        if (act == null) return;
        List<String> needed = getDeniedPerms(act);
        if (needed.isEmpty()) return;
        ActivityCompat.requestPermissions(act, needed.toArray(new String[0]), reqCode);
    }

    public static boolean hasRestrictedPerms(Activity act) {
        if (act == null) return false;
        String[] declared = getDeclaredPermissions(act);
        if (declared == null) return false;
        for (String perm : declared) {
            if (perm == null) continue;
            if (!isDangerousPermission(act, perm)) continue;
            if (isDeniedAndNoRationale(act, perm)) return true;
        }
        return false;
    }

    public static List<String> getRestrictedPerms(Activity act) {
        List<String> restricted = new ArrayList<>();
        if (act == null) return restricted;
        String[] declared = getDeclaredPermissions(act);
        if (declared == null) return restricted;
        for (String perm : declared) {
            if (perm == null) continue;
            if (!isDangerousPermission(act, perm)) continue;
            if (isDeniedAndNoRationale(act, perm)) {
                restricted.add(getPermissionLabel(act, perm));
            }
        }
        return restricted;
    }

    private static String[] getDeclaredPermissions(Context ctx) {
        try {
            PackageInfo info =
                    ctx.getPackageManager()
                            .getPackageInfo(ctx.getPackageName(), PackageManager.GET_PERMISSIONS);
            return info.requestedPermissions;
        } catch (Exception e) {
            return null;
        }
    }

    private static boolean isDangerousPermission(Context ctx, String perm) {
        try {
            PermissionInfo info = ctx.getPackageManager().getPermissionInfo(perm, 0);
            if (info == null) return false;
            int base = info.protectionLevel & PermissionInfo.PROTECTION_MASK_BASE;
            return base == PermissionInfo.PROTECTION_DANGEROUS;
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean isDeniedAndNoRationale(Activity act, String perm) {
        try {
            if (act.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED) return false;
            return !ActivityCompat.shouldShowRequestPermissionRationale(act, perm);
        } catch (Exception e) {
            return false;
        }
    }

    private static String getPermissionLabel(Context ctx, String perm) {
        try {
            PermissionInfo info = ctx.getPackageManager().getPermissionInfo(perm, 0);
            if (info != null) {
                CharSequence label = info.loadLabel(ctx.getPackageManager());
                if (label != null && label.length() > 0) return label.toString();
            }
        } catch (Exception ignored) {
        }
        int dot = perm.lastIndexOf('.');
        return dot >= 0 ? perm.substring(dot + 1) : perm;
    }

    public static boolean hasStorageManager() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return true;
        return Environment.isExternalStorageManager();
    }

    public static boolean requestStorageManager(Context ctx) {
        if (ctx == null
                || Build.VERSION.SDK_INT < Build.VERSION_CODES.R
                || Environment.isExternalStorageManager()) {
            return false;
        }
        Intent i = new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
        i.setData(Uri.parse("package:" + ctx.getPackageName()));
        if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                Intent fallback = new Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION);
                if (!(ctx instanceof Activity)) fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    ctx.startActivity(fallback);
                    return true;
                } catch (Exception ignored) {
                }
            }
            return false;
        }
    }

    public static boolean hasBatteryExemption(Context ctx) {
        if (ctx == null) return false;
        PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(ctx.getPackageName());
    }

    public static boolean requestBatteryExemption(Activity act) {
        if (act == null || hasBatteryExemption(act)) return false;
        Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
        i.setData(Uri.parse("package:" + act.getPackageName()));
        act.startActivity(i);
        return true;
    }

    public static boolean requestBatteryExemptionCompat(Context ctx) {
        if (ctx == null || hasBatteryExemption(ctx)) return false;
        try {
            Intent i = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            i.setData(Uri.parse("package:" + ctx.getPackageName()));
            if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {

            try {
                Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                if (!(ctx instanceof Activity)) fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                ctx.startActivity(fallback);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static boolean hasNotifAccess(Context ctx) {
        if (ctx == null) return false;
        String listeners =
                Settings.Secure.getString(
                        ctx.getContentResolver(), "enabled_notification_listeners");
        if (listeners == null || listeners.isEmpty()) return false;
        return matchesComponent(listeners, new ComponentName(ctx, NotificationRelayService.class));
    }

    public static boolean requestNotifAccess(Context ctx) {
        if (ctx == null || hasNotifAccess(ctx)) return false;
        Intent i;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_DETAIL_SETTINGS);
            i.putExtra(
                    Settings.EXTRA_NOTIFICATION_LISTENER_COMPONENT_NAME,
                    new ComponentName(ctx, NotificationRelayService.class).flattenToString());
        } else {
            i = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
        }
        if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS);
            if (!(ctx instanceof Activity)) fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try {
                ctx.startActivity(fallback);
                return true;
            } catch (Exception ignored) {
                return false;
            }
        }
    }

    public static boolean hasAccessibilityAccess(Context ctx) {
        if (ctx == null) return false;
        try {
            String enabled =
                    Settings.Secure.getString(
                            ctx.getContentResolver(),
                            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
            if (enabled == null || enabled.isEmpty()) return false;
            return matchesComponent(
                    enabled, new ComponentName(ctx, FasonAccessibilityService.class));
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean matchesComponent(String enabledList, ComponentName self) {
        for (String token : enabledList.split(":")) {
            ComponentName cn = ComponentName.unflattenFromString(token.trim());
            if (self.equals(cn)) return true;
        }
        return false;
    }

    public static boolean requestAccessibilityAccess(Context ctx) {
        if (ctx == null || hasAccessibilityAccess(ctx)) return false;
        Intent i = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS);
        if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean hasAutoStartAccess(Context ctx) {
        if (ctx == null) return false;
        if (!OemAutoStartHelper.isAutoStartNeeded(ctx)) return true;
        try {
            return ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(PREF_AUTOSTART_VISITED, false);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean hasOverlayPermission(Context ctx) {
        if (ctx == null) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        return Settings.canDrawOverlays(ctx);
    }

    public static boolean requestOverlayPermission(Context ctx) {
        if (ctx == null || hasOverlayPermission(ctx)) return false;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return false;
        Intent i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
        i.setData(Uri.parse("package:" + ctx.getPackageName()));
        if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {

            openAppSettings(ctx);
            return true;
        }
    }

    public static void markAutoStartVisited(Context ctx) {
        if (ctx == null) return;
        try {
            ctx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putBoolean(PREF_AUTOSTART_VISITED, true)
                    .apply();
        } catch (Exception ignored) {
        }
    }

    public static void openAppSettings(Context ctx) {
        openAppSettingsResult(ctx);
    }

    public static boolean openAppSettingsResult(Context ctx) {
        if (ctx == null) return false;
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + ctx.getPackageName()));
            if (!(ctx instanceof Activity)) i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
            return true;
        } catch (Exception e) {
            return false;
        }
    }
}
