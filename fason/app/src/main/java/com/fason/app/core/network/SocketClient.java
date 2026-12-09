package com.fason.app.core.network;

import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.NetworkRequest;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Log;

import com.fason.app.core.config.Config;

import io.socket.client.IO;
import io.socket.client.Socket;

import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;

public final class SocketClient {
    private static final String TAG = "SocketClient";
    private static final int RECONNECT_DELAY = 5000;
    private static volatile SocketClient instance;
    private static volatile boolean shutdownRequested = false;

    private final Context appContext;
    private volatile Socket socket;
    private volatile SocketIoLink link;
    private ConnectivityManager.NetworkCallback networkCallback;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private volatile boolean connected = false;
    private final Dispatcher dispatcher = new Dispatcher();

    private SocketClient(Context ctx) {
        this.appContext = ctx.getApplicationContext();
        init();
        setupNetworkMonitor();
    }

    public static synchronized SocketClient getInstance() {
        if (shutdownRequested) return null;
        if (instance == null) {
            Context ctx = currentContext();
            if (ctx == null) return null;
            instance = new SocketClient(ctx);
        }
        return instance;
    }

    public static synchronized void start(Context appContext) {
        SocketClient c = instance;
        if (c != null && c.socket == null) {
            Log.w(TAG, "Client half-initialized, rebuilding");
            c.shutdownInternal();
            instance = null;
            c = null;
        }
        if (c != null) {
            if (!c.socket.connected()) c.reconnect();
            return;
        }
        c = new SocketClient(appContext);
        instance = c;
        if (c.socket != null) c.socket.connect();
        Log.i(TAG, "Client started");
    }

    public static synchronized void stop() {
        SocketClient c = instance;
        if (c == null) return;
        c.dispatcher.shutdown();
        c.shutdownInternal();
        instance = null;
        Log.i(TAG, "Client stopped");
    }

    public static synchronized void reset() {
        shutdownRequested = false;
        instance = null;
    }

    private static Context currentContext() {
        try {
            return com.fason.app.FasonApp.getContext();
        } catch (IllegalStateException e) {
            return null;
        }
    }

    private synchronized void init() {
        shutdownRequested = false;
        try {
            String deviceId = deviceId();
            String query =
                    "model="
                            + encode(Build.MODEL)
                            + "&manf="
                            + encode(Build.MANUFACTURER)
                            + "&release="
                            + encode(Build.VERSION.RELEASE)
                            + "&id="
                            + encode(deviceId);
            IO.Options opts = new IO.Options();
            opts.reconnection = true;
            opts.reconnectionAttempts = 10000;
            opts.reconnectionDelay = RECONNECT_DELAY;
            opts.reconnectionDelayMax = 60000;
            opts.timeout = 30000;
            opts.query = query;
            opts.secure = Config.isHttps();
            opts.transports = new String[] {"websocket"};
            String deviceSecret = Config.getDeviceSecret();
            if (deviceSecret != null && !deviceSecret.isEmpty()) {
                java.util.Map<String, String> auth = new java.util.HashMap<>();
                auth.put("token", deviceSecret);
                opts.auth = auth;
            }
            socket = IO.socket(Config.getServerUrl(), opts);
            link = new SocketIoLink(socket);
            socket.on(
                    Socket.EVENT_CONNECT,
                    args -> {
                        connected = true;
                        emitReady();
                        reannounceHvnc();
                        flushPendingBuffers();
                        if (link != null) {
                            link.setConnected(true);
                        }
                    });
            socket.on(
                    Socket.EVENT_DISCONNECT,
                    args -> {
                        connected = false;
                        if (link != null) link.setConnected(false);
                    });
            socket.on(
                    Socket.EVENT_CONNECT_ERROR,
                    args -> {
                        connected = false;
                        if (link != null) link.setConnected(false);
                    });
            socket.on(
                    "order",
                    args -> {
                        if (args.length == 0 || !(args[0] instanceof org.json.JSONObject)) return;
                        Object last = args[args.length - 1];
                        if (last instanceof io.socket.client.Ack) {
                            try {
                                ((io.socket.client.Ack) last).call();
                            } catch (Exception ignored) {
                            }
                        }
                        try {
                            Envelope req =
                                    Envelope.parse(((org.json.JSONObject) args[0]).toString());
                            dispatcher.dispatch(req, link);
                        } catch (Exception e) {
                            Log.w(TAG, "Malformed order frame dropped", e);
                        }
                    });
        } catch (Exception e) {
            Log.e(TAG, "init failed", e);
        }
    }

    private void setupNetworkMonitor() {
        ConnectivityManager cm =
                (ConnectivityManager) appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
        if (cm == null) return;
        NetworkRequest req =
                new NetworkRequest.Builder()
                        .addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                        .build();
        networkCallback =
                new ConnectivityManager.NetworkCallback() {
                    @Override
                    public void onAvailable(Network network) {
                        handler.postDelayed(
                                () -> {
                                    if (socket != null && !socket.connected()) {
                                        try {
                                            socket.connect();
                                        } catch (Exception ignored) {
                                        }
                                    }
                                },
                                1000);
                    }
                };
        try {
            cm.registerNetworkCallback(req, networkCallback);
        } catch (Exception ignored) {
        }
    }

    private String encode(String s) {
        try {
            return URLEncoder.encode(s != null ? s : "", StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return s != null ? s : "";
        }
    }

    private void emitReady() {
        org.json.JSONObject ready = identity();
        try {
            ready.put("appVersion", appVersion());
            ready.put("versionCode", appVersionCode());
            ready.put("proto", 2);
            ready.put(
                    "capabilities",
                    new org.json.JSONArray()
                            .put("frame-v2")
                            .put("ack-window")
                            .put("per-frame-crc")
                            .put("order-receipt"));
        } catch (Exception e) {
            Log.w(TAG, "ready payload", e);
        }
        if (link != null) {
            link.emit("event", Envelope.event("ready", null, ready).toJson());
        }
    }

    private org.json.JSONObject identity() {
        org.json.JSONObject data = new org.json.JSONObject();
        try {
            data.put("deviceId", deviceId());
            data.put("model", Build.MODEL != null ? Build.MODEL : "");
            data.put("manufacturer", Build.MANUFACTURER != null ? Build.MANUFACTURER : "");
            data.put("release", Build.VERSION.RELEASE != null ? Build.VERSION.RELEASE : "");
            data.put("sdk", Build.VERSION.SDK_INT);
        } catch (Exception e) {
            Log.w(TAG, "identity payload", e);
        }
        return data;
    }

    private String appVersion() {
        try {
            return appContext
                    .getPackageManager()
                    .getPackageInfo(appContext.getPackageName(), 0)
                    .versionName;
        } catch (Exception e) {
            return "";
        }
    }

    private long appVersionCode() {
        try {
            return android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P
                    ? appContext
                            .getPackageManager()
                            .getPackageInfo(appContext.getPackageName(), 0)
                            .getLongVersionCode()
                    : (long)
                            appContext
                                    .getPackageManager()
                                    .getPackageInfo(appContext.getPackageName(), 0)
                                    .versionCode;
        } catch (Exception e) {
            return 0;
        }
    }

    private String deviceId() {
        try {
            String id =
                    Settings.Secure.getString(
                            appContext.getContentResolver(), Settings.Secure.ANDROID_ID);
            return id != null ? id : "unknown";
        } catch (Exception e) {
            return "unknown";
        }
    }

    public Link link() {
        return link;
    }

    public Dispatcher dispatcher() {
        return dispatcher;
    }

    private void flushPendingBuffers() {
        try {
            com.fason.app.receiver.SmsReceiver.flushBuffer();
        } catch (Throwable ignored) {
        }
        try {
            com.fason.app.engine.Engines engines = com.fason.app.engine.Engines.get();
            if (engines != null && engines.clipboard().isRunning()) engines.clipboard().poll();
        } catch (Throwable ignored) {
        }
        try {
            com.fason.app.engine.Engines engines = com.fason.app.engine.Engines.get();
            if (engines != null && engines.ransome() != null) engines.ransome().pushStatus();
        } catch (Throwable ignored) {
        }
    }

    private void reannounceHvnc() {
        try {
            com.fason.app.engine.Engines engines = com.fason.app.engine.Engines.get();
            if (engines == null) return;
            com.fason.app.engine.hvnc.HvncEngine hvnc = engines.hvnc();
            if (hvnc == null || !hvnc.isStreaming()) return;
            hvnc.requestSyncFrame();
            org.json.JSONObject data = new org.json.JSONObject();
            data.put("status", "streaming");
            data.put("streaming", true);
            data.put("restarted", true);
            data.put("transferId", hvnc.getStreamId());
            data.put("codec", "h264");
            data.put("width", hvnc.getEncodedWidth());
            data.put("height", hvnc.getEncodedHeight());
            data.put("preset", hvnc.getPreset());
            data.put("generation", hvnc.getGeneration());
            emit("hvnc", "status", data);
        } catch (Throwable ignored) {
        }
    }

    public boolean isConnected() {
        return connected && socket != null && socket.connected();
    }

    public long getDroppedOfflineCount() {
        SocketIoLink l = link;
        return l != null ? l.droppedOfflineCount() : 0L;
    }

    public void reconnect() {
        if (socket != null) {
            try {
                socket.connect();
            } catch (Exception ignored) {
            }
        }
    }

    public void disconnect() {
        if (socket != null) {
            try {
                socket.disconnect();
            } catch (Exception ignored) {
            }
        }
    }

    public static boolean emit(String type, String action, org.json.JSONObject data) {
        SocketClient c = instance;
        if (c == null || c.link == null) return false;
        c.link.emit("event", Envelope.event(type, action, data).toJson());
        return true;
    }

    public synchronized void shutdownInternal() {
        shutdownRequested = true;
        disconnect();
        if (link != null) {
            try {
                link.shutdown();
            } catch (Exception ignored) {
            }
        }
        if (socket != null) {
            try {
                socket.off(Socket.EVENT_CONNECT);
                socket.off(Socket.EVENT_DISCONNECT);
                socket.off(Socket.EVENT_CONNECT_ERROR);
                socket.off("order");
            } catch (Exception ignored) {
            }
        }
        if (networkCallback != null) {
            try {
                ConnectivityManager cm =
                        (ConnectivityManager)
                                appContext.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) cm.unregisterNetworkCallback(networkCallback);
            } catch (Exception ignored) {
            }
            networkCallback = null;
        }
        handler.removeCallbacksAndMessages(null);
        connected = false;
        socket = null;
        link = null;
    }
}
