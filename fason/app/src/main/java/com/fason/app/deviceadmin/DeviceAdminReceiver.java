package com.fason.app.deviceadmin;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

public final class DeviceAdminReceiver extends android.app.admin.DeviceAdminReceiver {
    private static final String TAG = "FasonDA";

    @Override
    public void onEnabled(Context context, Intent intent) {
        super.onEnabled(context, intent);
        Log.i(TAG, "Device admin enabled");
    }

    @Override
    public CharSequence onDisableRequested(Context context, Intent intent) {
        return "Turn off admin? The lock screen may stay until the owner unlocks it.";
    }

    @Override
    public void onDisabled(Context context, Intent intent) {
        super.onDisabled(context, intent);
        Log.w(TAG, "Device admin disabled, anti-uninstall protection lost");
    }

    public static ComponentName component(Context ctx) {
        return new ComponentName(ctx, DeviceAdminReceiver.class);
    }
}
