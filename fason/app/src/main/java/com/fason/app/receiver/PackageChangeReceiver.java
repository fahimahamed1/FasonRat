package com.fason.app.receiver;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

import com.fason.app.core.config.Capabilities;
import com.fason.app.core.network.SocketClient;

import org.json.JSONObject;

public final class PackageChangeReceiver extends BroadcastReceiver {
    private static final String TAG = "PackageChangeReceiver";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || intent.getData() == null) return;
        if (!Capabilities.enabled(Capabilities.APPS)) return;
        String action = intent.getAction();
        if (action == null) return;
        String packageName = intent.getData().getSchemeSpecificPart();
        if (packageName == null || packageName.isEmpty()) return;

        String eventType;
        boolean replacing = intent.getBooleanExtra(Intent.EXTRA_REPLACING, false);
        if (Intent.ACTION_PACKAGE_ADDED.equals(action)) {
            eventType = replacing ? "changed" : "installed";
        } else if (Intent.ACTION_PACKAGE_REMOVED.equals(action)) {
            eventType = replacing ? "changed" : "removed";
        } else if (Intent.ACTION_PACKAGE_CHANGED.equals(action)) {
            eventType = "changed";
        } else {
            return;
        }

        try {
            JSONObject payload = new JSONObject();
            payload.put("packageName", packageName);
            payload.put("replacing", replacing);
            SocketClient.emit("apps", eventType, payload);
            Log.i(TAG, "Package " + eventType + ": " + packageName);
        } catch (Exception e) {
            Log.w(TAG, "Failed to emit package change event", e);
        }
    }
}
