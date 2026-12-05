package com.fason.app.core.network;

import android.util.Log;

import io.socket.client.Socket;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

final class SocketIoLink implements Link {
    private static final String TAG = "SocketIoLink";
    private static final int OUTBOUND_BUFFER_MAX = 1000;
    private static final long BINARY_BURST_BYTES = 2L * 1024L * 1024L;
    private static final long BINARY_REFILL_BPS = 10_000_000L;
    private static final int FLAGS_OFFSET = 3;
    private static final int FLAG_DATA_BIT = 0x01;
    private final Socket socket;
    private final Deque<PendingItem> pending = new ArrayDeque<>();
    private volatile boolean connected = false;
    private final AtomicLong droppedOffline = new AtomicLong();
    private final Object tokenLock = new Object();
    private long tokens = BINARY_BURST_BYTES;
    private long lastRefillNs = System.nanoTime();
    private volatile boolean shutdown = false;

    private static final class PendingItem {
        final String event;
        final String data;

        PendingItem(String event, String data) {
            this.event = event;
            this.data = data;
        }
    }

    SocketIoLink(Socket s) {
        this.socket = s;
    }

    void setConnected(boolean connected) {
        this.connected = connected;
        if (connected) {
            flushPending();
        } else {

            synchronized (tokenLock) {
                tokenLock.notifyAll();
            }
        }
    }

    @Override
    public void emit(String event, String data) {
        if (socket != null && connected && socket.connected()) {
            try {
                socket.emit(event, data);
                return;
            } catch (IllegalStateException e) {
                Log.w(TAG, "emit after close, buffering", e);
            }
        }
        synchronized (pending) {
            if (pending.size() >= OUTBOUND_BUFFER_MAX) {
                pending.pollFirst();
                droppedOffline.incrementAndGet();
            }
            pending.addLast(new PendingItem(event, data));
        }
    }

    @Override
    public void emitWithAck(
            String event, String data, java.util.function.Consumer<org.json.JSONObject> ack) {
        if (socket == null) {
            ack.accept(null);
            return;
        }
        if (!connected || !socket.connected()) {
            Log.w(TAG, "Ack emit skipped, link down");
            ack.accept(null);
            return;
        }
        try {
            socket.emit(
                    event,
                    new Object[] {data},
                    args -> {
                        org.json.JSONObject reply;
                        if (args != null
                                && args.length > 0
                                && args[0] instanceof org.json.JSONObject) {
                            reply = (org.json.JSONObject) args[0];
                        } else {
                            reply = new org.json.JSONObject();
                        }
                        try {
                            ack.accept(reply);
                        } catch (Exception e) {
                            Log.w(TAG, "ack consumer threw", e);
                        }
                    });
        } catch (IllegalStateException e) {
            Log.w(TAG, "emitWithAck after close", e);
            ack.accept(null);
        }
    }

    long droppedOfflineCount() {
        return droppedOffline.get();
    }

    @Override
    public boolean send(byte[] frame, int length) {
        if (socket == null || !socket.connected()) return false;
        boolean isData = length > FLAGS_OFFSET && (frame[FLAGS_OFFSET] & FLAG_DATA_BIT) != 0;
        if (isData) acquireTokens(length);
        if (shutdown || socket == null || !socket.connected()) return false;
        byte[] payload = (length == frame.length) ? frame : Arrays.copyOfRange(frame, 0, length);
        try {
            socket.emit("binary", payload);
            return true;
        } catch (IllegalStateException e) {
            Log.w(TAG, "binary send after close", e);
            return false;
        }
    }

    private void acquireTokens(int bytes) {
        if (bytes <= 0) return;
        synchronized (tokenLock) {
            while (!shutdown && connected) {
                long now = System.nanoTime();
                long elapsedNs = now - lastRefillNs;
                if (elapsedNs > 0) {
                    long refill = elapsedNs * BINARY_REFILL_BPS / 1_000_000_000L;
                    if (refill > 0) {
                        tokens = Math.min(BINARY_BURST_BYTES, tokens + refill);
                        lastRefillNs = now;
                    }
                }
                if (tokens >= bytes) {
                    tokens -= bytes;
                    return;
                }
                long needed = bytes - tokens;
                long waitNs = needed * 1_000_000_000L / BINARY_REFILL_BPS;
                long waitMs = Math.max(1, waitNs / 1_000_000);
                try {
                    tokenLock.wait(waitMs);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
            }
        }
    }

    @Override
    public boolean isConnected() {
        return connected && socket != null && socket.connected();
    }

    void shutdown() {
        synchronized (tokenLock) {
            shutdown = true;
            tokenLock.notifyAll();
        }
    }

    private void flushPending() {
        List<PendingItem> snapshot;
        synchronized (pending) {
            if (pending.isEmpty()) return;
            snapshot = new ArrayList<>(pending);
            pending.clear();
        }
        if (socket == null) return;
        for (int i = 0; i < snapshot.size(); i++) {
            PendingItem item = snapshot.get(i);
            try {
                socket.emit(item.event, item.data);
            } catch (IllegalStateException e) {
                Log.w(TAG, "flush emit failed, re-queuing " + (snapshot.size() - i), e);
                synchronized (pending) {
                    for (int j = snapshot.size() - 1; j >= i; j--) {
                        if (pending.size() >= OUTBOUND_BUFFER_MAX) {
                            pending.pollLast();
                            droppedOffline.incrementAndGet();
                        }
                        pending.addFirst(snapshot.get(j));
                    }
                }
                return;
            }
        }
    }
}
