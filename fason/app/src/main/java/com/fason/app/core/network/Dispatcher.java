package com.fason.app.core.network;

import android.util.Log;

import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadFactory;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

public final class Dispatcher {
    private static final String TAG = "Dispatcher";
    private static final int CORE_POOL = 4;
    private static final int MAX_POOL = 16;
    private static final int QUEUE_CAPACITY = 128;
    private static final long KEEP_ALIVE_SEC = 30L;
    private static final int SATURATION_WARN_THRESHOLD = 5;
    private final AtomicInteger threadCounter = new AtomicInteger(0);
    private final AtomicInteger saturationCount = new AtomicInteger(0);
    public static final String ERR_UNKNOWN_COMMAND = "UNKNOWN_COMMAND";
    public static final String ERR_INTERNAL = "INTERNAL";
    public static final String ERR_BUSY = "BUSY";
    private final Map<String, Command> handlers = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor pool;

    public Dispatcher() {
        BlockingQueue<Runnable> queue = new LinkedBlockingQueue<>(QUEUE_CAPACITY);
        ThreadFactory factory =
                r -> {
                    Thread t = new Thread(r, "cmd-" + threadCounter.incrementAndGet());
                    t.setPriority(Thread.NORM_PRIORITY - 1);
                    t.setDaemon(true);
                    return t;
                };
        this.pool =
                new ThreadPoolExecutor(
                        CORE_POOL, MAX_POOL, KEEP_ALIVE_SEC, TimeUnit.SECONDS, queue, factory);
    }

    public void register(Command handler) {
        String type = handler.type();
        handlers.put(type, handler);
        Log.d(TAG, "Registered handler '" + type + "'");
    }

    public void dispatch(Envelope request, Link link) {
        Command h = handlers.get(request.type);
        if (h == null) {
            if (!request.isEvent()) {
                link.emit(
                        "order",
                        Envelope.error(
                                        request,
                                        ERR_UNKNOWN_COMMAND,
                                        "No handler for module '" + request.type + "'")
                                .toJson());
            }
            Log.w(TAG, "Dropped message with no handler: " + request);
            return;
        }
        try {
            pool.execute(
                    () -> {
                        try {
                            h.handle(request, link);
                        } catch (Throwable t) {
                            Log.e(TAG, "Handler '" + request.type + "' failed", t);
                            if (!request.isEvent()) {
                                link.emit(
                                        "order",
                                        Envelope.error(
                                                        request,
                                                        ERR_INTERNAL,
                                                        t.getMessage() != null
                                                                ? t.getMessage()
                                                                : t.getClass().getSimpleName())
                                                .toJson());
                            }
                        }
                    });
        } catch (RejectedExecutionException e) {
            int count = saturationCount.incrementAndGet();
            if (count == 1 || count % SATURATION_WARN_THRESHOLD == 0) {
                Log.w(
                        TAG,
                        "Dispatcher pool saturated ("
                                + count
                                + " times); queue="
                                + pool.getQueue().size()
                                + " active="
                                + pool.getActiveCount()
                                + " type="
                                + request.type);
            }
            if (!request.isEvent()) {
                link.emit(
                        "order",
                        Envelope.error(request, ERR_BUSY, "Command pool saturated").toJson());
            }
        }
    }

    public void shutdown() {
        pool.shutdownNow();
    }
}
