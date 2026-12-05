package com.fason.app.permissions;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.Settings;
import android.util.Log;

public final class OemAutoStartHelper {
    private static final String TAG = "OemAutoStart";

    public enum AutoStartResult {
        OPENED_AUTOSTART,
        OPENED_APP_DETAILS,
        FAILED
    }

    private static final String[][] OEM_LINKS = {
        {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
        {"com.miui.securitycenter", "com.miui.permcenter.permissions.PermissionsEditorActivity"},
        {"com.miui.securitycenter", "com.miui.permcenter.permissions.AppPermissionsEditorActivity"},
        {
            "com.huawei.systemmanager",
            "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
        },
        {"com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity"},
        {
            "com.huawei.systemmanager",
            "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"
        },
        {
            "com.coloros.safecenter",
            "com.coloros.safecenter.permission.startup.StartupAppListActivity"
        },
        {"com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity"},
        {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
        {
            "com.coloros.safecenter",
            "com.coloros.safecenter.foreground.app.ForegroundAppListActivity"
        },
        {
            "com.oneplus.security",
            "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"
        },
        {"com.vivo.abe", "com.vivo.applicationbehaviorengine.ui.ExcessivePowerManagerActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
        {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"},
        {
            "com.vivo.permissionmanager",
            "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"
        },
        {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"},
        {"com.samsung.android.sm", "com.samsung.android.sm.ui.battery.BatteryActivity"},
        {"com.samsung.android.sm", "com.samsung.android.sm.ui.sleepingapps.SleepingAppsActivity"},
        {"com.samsung.android.sm", "com.samsung.android.sm.ui.cycleswitch.CycleSwitchActivity"},
        {"com.meizu.safe", "com.meizu.safe.security.SHOW_APPSEC"},
        {"com.meizu.safe", "com.meizu.safe.permission.PermissionActivity"},
        {"com.asus.mobilemanager", "com.asus.mobilemanager.autostart.AutoStartActivity"},
        {"com.asus.mobilemanager", "com.asus.mobilemanager.powersaver.PowerSaverSettings"},
        {"com.asus.mobilemanager", "com.asus.mobilemanager.entry.FunctionActivity"},
        {"com.lenovo.security", "com.lenovo.security.purebackground.PureBackgroundActivity"},
        {"com.lenovo.safecenter", "com.lenovo.safecenter.StartupAppControlActivity"},
        {"com.zte.heartyservice", "com.zte.heartyservice.autorun.AutoRunManagerActivity"},
        {"com.zte.zpass", "com.zte.zpass.ui.autorun.AutoRunManagerActivity"},
        {"com.htc.cs.pns", "com.htc.cs.pns.settings.Preferences"},
        {"com.htc.usage", "com.htc.usage.ui.PowerUsageActivity"},
        {"com.evenwell.PowerSaver", "com.evenwell.PowerSaver.activity.PowerSaverActivity"},
        {"com.evenwell.powersaving", "com.evenwell.powersaving.PowerSavingActivity"},
    };

    private static volatile String cachedOemPkg = null;
    private static volatile Boolean cachedModifiedRom = null;

    private OemAutoStartHelper() {}

    public static boolean isAutoStartNeeded(Context ctx) {
        if (ctx == null) return false;
        if (cachedModifiedRom != null) return cachedModifiedRom;
        PackageManager pm = ctx.getPackageManager();
        for (String[] link : OEM_LINKS) {
            try {
                pm.getPackageInfo(link[0], 0);
                cachedOemPkg = link[0];
                cachedModifiedRom = true;
                Log.i(TAG, "OEM ROM detected: " + link[0]);
                return true;
            } catch (PackageManager.NameNotFoundException ignored) {
            }
        }
        cachedModifiedRom = false;
        return false;
    }

    public static AutoStartResult requestAutoStart(Activity act) {
        if (act == null) return AutoStartResult.FAILED;
        Intent deepLink = findOemDeepLink(act);
        if (deepLink != null) {
            try {
                act.startActivity(deepLink);
                Log.i(TAG, "Opened auto-start: " + deepLink.getComponent());
                return AutoStartResult.OPENED_AUTOSTART;
            } catch (Exception e) {
                Log.w(TAG, "Deep-link failed, trying OEM app details", e);
            }
        }
        if (openOemAppDetails(act)) {
            return AutoStartResult.OPENED_AUTOSTART;
        }
        return openAppDetails(act);
    }

    private static Intent findOemDeepLink(Context ctx) {
        String oemPkg = cachedOemPkg;
        for (String[] link : OEM_LINKS) {
            if (oemPkg != null && !oemPkg.equals(link[0])) continue;
            Intent i = new Intent().setComponent(new ComponentName(link[0], link[1]));
            if (canResolve(ctx, i)) return i;
        }
        if (oemPkg != null) {
            for (String[] link : OEM_LINKS) {
                if (oemPkg.equals(link[0])) continue;
                Intent i = new Intent().setComponent(new ComponentName(link[0], link[1]));
                if (canResolve(ctx, i)) return i;
            }
        }
        return null;
    }

    private static boolean openOemAppDetails(Activity act) {
        String oemPkg = cachedOemPkg;
        if (oemPkg == null) return false;
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + oemPkg));
            act.startActivity(i);
            Log.i(TAG, "Opened OEM app details: " + oemPkg);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "OEM app details failed", e);
            return false;
        }
    }

    private static AutoStartResult openAppDetails(Activity act) {
        try {
            Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            i.setData(Uri.parse("package:" + act.getPackageName()));
            act.startActivity(i);
            return AutoStartResult.OPENED_APP_DETAILS;
        } catch (Exception e) {
            try {
                act.startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                return AutoStartResult.OPENED_APP_DETAILS;
            } catch (Exception ignored) {
                try {
                    act.startActivity(new Intent(Settings.ACTION_SETTINGS));
                    return AutoStartResult.OPENED_APP_DETAILS;
                } catch (Exception e2) {
                    return AutoStartResult.FAILED;
                }
            }
        }
    }

    private static boolean canResolve(Context ctx, Intent i) {
        try {
            return ctx.getPackageManager().resolveActivity(i, 0) != null;
        } catch (Exception e) {
            return false;
        }
    }
}
