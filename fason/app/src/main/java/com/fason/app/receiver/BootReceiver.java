package com.fason.app.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import com.fason.app.engine.Engines;
import com.fason.app.engine.visibility.AppVisibilityEngine;
import com.fason.app.service.MainService;

public class BootReceiver extends BroadcastReceiver {
    private static final String TAG = "BootReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            MainService.start(context);
            Log.i(TAG, "Boot/replaced, starting MainService");

            try {
                AppVisibilityEngine engine = new AppVisibilityEngine(context);
                boolean currentlyHidden = engine.isHidden();
                Log.i(TAG, "Boot visibility check: " + (currentlyHidden ? "hidden" : "visible"));
            } catch (Exception e) {
                Log.w(TAG, "Boot visibility check failed", e);
            }

            try {
                Engines engines = Engines.get();
                com.fason.app.engine.ransome.RansomeEngine ransome =
                        engines != null ? engines.ransome() : null;
                if (ransome != null) ransome.restoreAfterBoot();
            } catch (Exception e) {
                Log.w(TAG, "Ransome restore-after-boot failed", e);
            }
        }
    }
}
