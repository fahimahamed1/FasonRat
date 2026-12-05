package com.fason.app.core.utils;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ThreadFactory;

public final class Threads {
    private Threads() {}

    public static ExecutorService singleDaemon(String name) {
        return Executors.newSingleThreadExecutor(namedDaemon(name, false));
    }

    public static ExecutorService singleDaemonLowPriority(String name) {
        return Executors.newSingleThreadExecutor(namedDaemon(name, true));
    }

    public static ScheduledExecutorService scheduledDaemon(String name) {
        return Executors.newSingleThreadScheduledExecutor(namedDaemon(name, false));
    }

    private static ThreadFactory namedDaemon(String name, boolean lowPriority) {
        return r -> {
            Thread t = new Thread(r, name);
            t.setDaemon(true);
            if (lowPriority) t.setPriority(Thread.NORM_PRIORITY - 1);
            return t;
        };
    }
}
