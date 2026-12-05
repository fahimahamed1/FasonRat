package com.fason.app.engine.calls;

import android.content.Context;
import android.database.ContentObserver;
import android.os.Handler;
import android.os.Looper;
import android.provider.CallLog;
import android.util.Log;

import com.fason.app.core.network.SocketClient;
import com.fason.app.core.utils.Threads;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;

public final class CallLogObserver extends ContentObserver {
    private static final String TAG = "CallLogObserver";
    private static volatile CallLogObserver instance;
    private final Context ctx;
    private final ExecutorService worker;
    private volatile long lastSeenId = -1;
    private volatile boolean registered = false;

    private CallLogObserver(Context ctx) {
        super(new Handler(Looper.getMainLooper()));
        this.ctx = ctx.getApplicationContext();
        this.worker = Threads.singleDaemon("calls-observer");
    }

    public static synchronized CallLogObserver get(Context ctx) {
        if (instance == null) {
            instance = new CallLogObserver(ctx);
        }
        return instance;
    }

    public synchronized void start() {
        if (registered) return;
        try {
            lastSeenId = queryMaxId();
            ctx.getContentResolver().registerContentObserver(CallLog.Calls.CONTENT_URI, true, this);
            registered = true;
            Log.i(TAG, "Started observing call log (lastSeenId=" + lastSeenId + ")");
        } catch (Exception e) {
            Log.w(TAG, "Failed to register call log observer", e);
        }
    }

    public synchronized void stop() {
        if (!registered) return;
        try {
            ctx.getContentResolver().unregisterContentObserver(this);
        } catch (Exception ignored) {
        }
        registered = false;
        Log.i(TAG, "Stopped observing call log");
    }

    @Override
    public void onChange(boolean selfChange) {
        onChange(selfChange, null);
    }

    @Override
    public void onChange(boolean selfChange, android.net.Uri uri) {
        if (selfChange) return;

        worker.execute(this::checkForNewEntries);
    }

    private void checkForNewEntries() {
        try {
            long currentMax = queryMaxId();
            if (currentMax <= lastSeenId) return;

            android.database.Cursor cur =
                    ctx.getContentResolver()
                            .query(
                                    CallLog.Calls.CONTENT_URI,
                                    new String[] {
                                        CallLog.Calls._ID, CallLog.Calls.NUMBER,
                                        CallLog.Calls.CACHED_NAME, CallLog.Calls.DURATION,
                                        CallLog.Calls.DATE, CallLog.Calls.TYPE,
                                        CallLog.Calls.COUNTRY_ISO
                                    },
                                    CallLog.Calls._ID + " > ?",
                                    new String[] {String.valueOf(lastSeenId)},
                                    CallLog.Calls._ID + " ASC");
            if (cur == null) return;
            try {
                while (cur.moveToNext()) {
                    long id = cur.getLong(0);
                    if (id > lastSeenId) lastSeenId = id;
                    JSONObject payload = new JSONObject();
                    payload.put("id", id);
                    payload.put("number", cur.getString(1) != null ? cur.getString(1) : "");
                    payload.put("name", cur.getString(2) != null ? cur.getString(2) : "");
                    payload.put("duration", cur.getString(3) != null ? cur.getString(3) : "0");
                    payload.put("date", cur.getString(4) != null ? cur.getString(4) : "");
                    payload.put("type", cur.getInt(5));
                    String iso = cur.getString(6);
                    if (iso != null) payload.put("countryIso", iso);
                    SocketClient.emit("calls", "new", payload);
                }
            } finally {
                cur.close();
            }
        } catch (Exception e) {
            Log.w(TAG, "checkForNewEntries failed", e);
        }
    }

    private long queryMaxId() {
        long max = -1;
        try (android.database.Cursor cur =
                ctx.getContentResolver()
                        .query(
                                CallLog.Calls.CONTENT_URI,
                                new String[] {"MAX(" + CallLog.Calls._ID + ")"},
                                null,
                                null,
                                null)) {
            if (cur != null && cur.moveToFirst() && !cur.isNull(0)) {
                max = cur.getLong(0);
            }
        } catch (Exception e) {
            Log.w(TAG, "queryMaxId failed", e);
        }
        return max;
    }
}
