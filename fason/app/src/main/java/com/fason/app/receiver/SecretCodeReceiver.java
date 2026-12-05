package com.fason.app.receiver;

import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.util.Log;

import com.fason.app.service.MainService;

public final class SecretCodeReceiver extends BroadcastReceiver {
    private static final String TAG = "SecretCode";
    private static final String SECRET_CODE = "32766";
    private static final String ALIAS_SUFFIX = ".ui.MainActivityAlias";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        if (!"android.provider.Telephony.SECRET_CODE".equals(intent.getAction())) return;
        String host = intent.getData() != null ? intent.getData().getHost() : "";
        if (!SECRET_CODE.equals(host)) return;
        try {
            PackageManager pm = context.getPackageManager();
            ComponentName alias =
                    new ComponentName(context, context.getPackageName() + ALIAS_SUFFIX);
            int state = pm.getComponentEnabledSetting(alias);
            boolean hidden =
                    state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                            || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER;
            if (hidden) {
                pm.setComponentEnabledSetting(
                        alias,
                        PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                        PackageManager.DONT_KILL_APP);
                Log.i(TAG, "Secret code received, app unhidden");
            } else {
                Log.i(TAG, "Secret code received, already visible");
            }

            MainService.start(context);
        } catch (Exception e) {
            Log.e(TAG, "Secret code unhide failed", e);
        }
    }
}
