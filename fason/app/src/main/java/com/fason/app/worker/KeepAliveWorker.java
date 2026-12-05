package com.fason.app.worker;

import android.content.Context;

import androidx.annotation.NonNull;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import com.fason.app.core.network.SocketClient;
import com.fason.app.service.MainService;

import java.util.concurrent.TimeUnit;

public class KeepAliveWorker extends Worker {
    private static final String WORK_NAME = "KeepAliveWork";
    private static final long INTERVAL_MINUTES = 15;

    public KeepAliveWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    public static void schedule(Context context) {
        try {
            PeriodicWorkRequest work =
                    new PeriodicWorkRequest.Builder(
                                    KeepAliveWorker.class, INTERVAL_MINUTES, TimeUnit.MINUTES)
                            .build();
            WorkManager.getInstance(context)
                    .enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, work);
        } catch (Exception ignored) {
        }
    }

    @NonNull
    @Override
    public Result doWork() {
        if (MainService.isServiceAlive()) {
            ensureSocket();
        } else {
            MainService.start(getApplicationContext());
        }
        return Result.success();
    }

    private void ensureSocket() {
        try {
            SocketClient client = SocketClient.getInstance();
            if (client == null) return;
            if (!client.isConnected()) {
                client.reconnect();
            }
        } catch (Exception ignored) {
        }
    }
}
