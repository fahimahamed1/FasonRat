package com.fason.app.receiver;

import android.util.Log;

import com.fason.app.core.network.SocketClient;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public final class SmsBuffer {
    private static final String TAG = "SmsBuffer";
    private final int maxBuffer;
    private final List<JSONObject> buffer = new ArrayList<>();

    public SmsBuffer(int maxBuffer) {
        this.maxBuffer = maxBuffer;
    }

    public synchronized void add(JSONObject payload) {
        if (buffer.size() >= maxBuffer) {
            buffer.remove(0);
        }
        buffer.add(payload);
    }

    public synchronized int size() {
        return buffer.size();
    }

    public void flushIfPending() {
        SocketClient client = SocketClient.getInstance();
        if (client == null || !client.isConnected()) return;
        List<JSONObject> snapshot;
        synchronized (this) {
            if (buffer.isEmpty()) return;
            snapshot = new ArrayList<>(buffer);
            buffer.clear();
        }
        int flushed = 0;
        for (int i = 0; i < snapshot.size(); i++) {
            JSONObject payload = snapshot.get(i);

            if (client == null || !client.isConnected()) {
                synchronized (this) {
                    for (int j = i; j < snapshot.size(); j++) {
                        if (buffer.size() >= maxBuffer) buffer.remove(0);
                        buffer.add(snapshot.get(j));
                    }
                }
                Log.w(TAG, "Link dropped mid-flush, re-queued " + (snapshot.size() - i) + " SMS");
                return;
            }
            SocketClient.emit("sms", "received", payload);
            flushed++;
        }
        if (flushed > 0) Log.i(TAG, "Flushed " + flushed + " buffered SMS");
    }
}
