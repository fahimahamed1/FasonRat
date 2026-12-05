package com.fason.app;

import android.app.Application;
import android.content.Context;
import android.content.res.Configuration;
import android.util.Log;

import com.fason.app.core.config.Config;
import com.fason.app.engine.Engines;
import com.fason.app.service.MainService;

public class FasonApp extends Application {
    private static final String TAG = "FasonApp";
    private static volatile FasonApp instance;

    @Override
    public void onCreate() {
        super.onCreate();
        try {
            Config.init(this);
        } catch (Throwable t) {
            Log.e(TAG, "Config init failed, aborting startup", t);
            return;
        }
        instance = this;
        Engines.init(this);
        MainService.start(this);
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);

        try {
            Engines engines = Engines.get();
            if (engines != null && engines.ransome() != null) {
                engines.ransome().onConfigurationChanged(newConfig);
            }
        } catch (Throwable t) {
            Log.w(TAG, "Ransome onConfigurationChanged failed", t);
        }
    }

    public static boolean isReady() {
        return instance != null;
    }

    public static Context getContext() {
        FasonApp app = instance;
        if (app == null) {
            throw new IllegalStateException("FasonApp not initialized");
        }
        return app.getApplicationContext();
    }
}
