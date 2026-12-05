package com.fason.app.deviceadmin;

import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

public final class DeviceAdminHelper {
    private static final String TAG = "DeviceAdmin";

    private DeviceAdminHelper() {}

    public static ComponentName adminComponent(Context ctx) {
        return new ComponentName(ctx, DeviceAdminReceiver.class);
    }

    public static boolean hasDeviceAdmin(Context ctx) {
        if (ctx == null) return false;
        try {
            DevicePolicyManager dpm = dpm(ctx);
            return dpm != null && dpm.isAdminActive(adminComponent(ctx));
        } catch (Exception e) {
            Log.w(TAG, "hasDeviceAdmin failed", e);
            return false;
        }
    }

    public static boolean requestDeviceAdmin(Context ctx) {
        if (!(ctx instanceof android.app.Activity)) return false;
        android.app.Activity act = (android.app.Activity) ctx;
        if (hasDeviceAdmin(act)) return false;
        try {
            Intent intent = new Intent(DevicePolicyManager.ACTION_ADD_DEVICE_ADMIN);
            intent.putExtra(DevicePolicyManager.EXTRA_DEVICE_ADMIN, adminComponent(act));
            act.startActivity(intent);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "requestDeviceAdmin failed", e);
            return false;
        }
    }

    public static boolean lockNow(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            dpm.lockNow();
            return true;
        } catch (Exception e) {
            Log.w(TAG, "lockNow failed", e);
            return false;
        }
    }

    public static boolean disableCamera(Context ctx) {
        return setCameraDisabled(ctx, true);
    }

    public static boolean enableCamera(Context ctx) {
        return setCameraDisabled(ctx, false);
    }

    public static boolean allowLockTaskForSelf(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            String pkg = ctx.getPackageName();
            String[] allowed = dpm.getLockTaskPackages(adminComponent(ctx));
            if (allowed != null) {
                for (String p : allowed) {
                    if (pkg.equals(p)) return true;
                }
            }
            dpm.setLockTaskPackages(adminComponent(ctx), new String[] {pkg});
            return true;
        } catch (SecurityException e) {
            Log.w(TAG, "allowLockTaskForSelf denied", e);
            return false;
        } catch (Throwable t) {
            Log.w(TAG, "allowLockTaskForSelf failed", t);
            return false;
        }
    }

    public static boolean setStatusBarDisabled(Context ctx, boolean disabled) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                dpm.setStatusBarDisabled(adminComponent(ctx), disabled);
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "setStatusBarDisabled(" + disabled + ") failed", t);
            return false;
        }
    }

    public static boolean setLockTaskFeaturesNone(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                dpm.setLockTaskFeatures(
                        adminComponent(ctx), DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
            }
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "setLockTaskFeaturesNone failed", t);
            return false;
        }
    }

    public static boolean setScreenCaptureDisabled(Context ctx, boolean disabled) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            dpm.setScreenCaptureDisabled(adminComponent(ctx), disabled);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "setScreenCaptureDisabled(" + disabled + ") failed", t);
            return false;
        }
    }

    public static boolean isScreenCaptureDisabled(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            return dpm.getScreenCaptureDisabled(adminComponent(ctx));
        } catch (Throwable t) {
            return false;
        }
    }

    public static boolean wipeDevice(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            dpm.wipeData(DevicePolicyManager.WIPE_EXTERNAL_STORAGE);
            return true;
        } catch (SecurityException e) {
            Log.w(TAG, "wipeDevice denied (need <wipe-data /> policy?)", e);
            return false;
        } catch (Throwable t) {
            Log.w(TAG, "wipeDevice failed", t);
            return false;
        }
    }

    public static boolean isDeviceOwner(Context ctx) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null) return false;
            return dpm.isDeviceOwnerApp(ctx.getPackageName());
        } catch (Throwable t) {
            return false;
        }
    }

    private static boolean setCameraDisabled(Context ctx, boolean disabled) {
        try {
            DevicePolicyManager dpm = dpm(ctx);
            if (dpm == null || !dpm.isAdminActive(adminComponent(ctx))) return false;
            dpm.setCameraDisabled(adminComponent(ctx), disabled);
            return true;
        } catch (Throwable t) {
            Log.w(TAG, "setCameraDisabled(" + disabled + ") failed", t);
            return false;
        }
    }

    private static DevicePolicyManager dpm(Context ctx) {
        return (DevicePolicyManager) ctx.getSystemService(Context.DEVICE_POLICY_SERVICE);
    }
}
