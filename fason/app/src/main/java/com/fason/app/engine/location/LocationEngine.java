package com.fason.app.engine.location;

import android.Manifest;
import android.content.Context;
import android.location.Location;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;

import com.fason.app.engine.ServicePort;
import com.fason.app.permissions.PermissionManager;

import org.json.JSONObject;

import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Consumer;

public final class LocationEngine {
    private static final long STREAM_DEFAULT_INTERVAL_MS = 5000L;
    private static final long SINGLE_TIMEOUT_MS = 15_000L;

    public interface StreamListener {
        void onLocation(JSONObject data);
    }

    private final Context ctx;
    private final com.google.android.gms.location.FusedLocationProviderClient fused;
    private final LocationManager locMgr;
    private volatile Location lastLocation;
    private final AtomicLong requestIdGen = new AtomicLong(0);
    private volatile long activeRequestId = 0;
    private com.google.android.gms.location.LocationCallback callback;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final AtomicBoolean streaming = new AtomicBoolean(false);
    private volatile StreamListener streamListener;
    private volatile long streamIntervalMs = STREAM_DEFAULT_INTERVAL_MS;
    private final Runnable streamPump =
            new Runnable() {
                @Override
                public void run() {
                    if (!streaming.get()) return;
                    requestSingle(
                            data -> {
                                if (streaming.get() && streamListener != null) {
                                    streamListener.onLocation(data);
                                }
                            },
                            true);
                    handler.postDelayed(this, streamIntervalMs);
                }
            };

    public LocationEngine(Context context) {
        this.ctx = context.getApplicationContext();
        com.google.android.gms.location.FusedLocationProviderClient f = null;
        try {
            f =
                    com.google.android.gms.location.LocationServices.getFusedLocationProviderClient(
                            ctx);
        } catch (Exception ignored) {
        }
        this.fused = f;
        this.locMgr = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
    }

    public void requestSingle(Consumer<JSONObject> onResult) {
        requestSingle(onResult, false);
    }

    private void requestSingle(Consumer<JSONObject> onResult, boolean fromStream) {
        if (!hasPermission()) {
            if (onResult != null) onResult.accept(getData());
            return;
        }
        final long myId = fromStream ? -1 : requestIdGen.incrementAndGet();
        if (!fromStream) activeRequestId = myId;
        if (!streaming.get() && !fromStream) {
            lastLocation = null;
            ServicePort.fgsRequest(android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        }

        final AtomicBoolean delivered = new AtomicBoolean(false);
        final Consumer<JSONObject> safeOnResult =
                onResult != null
                        ? data -> {
                            if (delivered.compareAndSet(false, true)) onResult.accept(data);
                        }
                        : null;
        boolean fusedStarted = requestFusedSingle(myId, safeOnResult);
        if (!fusedStarted) {
            requestNativeSingle(myId, safeOnResult);
        }

        if (safeOnResult != null && !fromStream) {
            handler.postDelayed(
                    () -> {
                        if (activeRequestId == myId) {
                            safeOnResult.accept(getData());
                            activeRequestId = 0;
                            cleanupSingle();
                        }
                    },
                    SINGLE_TIMEOUT_MS);
        }
    }

    public JSONObject getData() {
        JSONObject data = new JSONObject();
        try {
            if (lastLocation != null && lastLocation.getTime() >= 0) {
                data.put("enabled", true);
                data.put("latitude", lastLocation.getLatitude());
                data.put("longitude", lastLocation.getLongitude());
                data.put("accuracy", lastLocation.getAccuracy());
                data.put("speed", lastLocation.getSpeed());
                data.put("provider", lastLocation.getProvider());
                data.put("timestamp", lastLocation.getTime());
                if (lastLocation.hasAltitude()) data.put("altitude", lastLocation.getAltitude());
                if (lastLocation.hasBearing()) data.put("bearing", lastLocation.getBearing());

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    try {
                        if (lastLocation.isMock()) data.put("isMock", true);
                    } catch (Exception ignored) {
                    }
                }
            } else {
                data.put("enabled", false);
                data.put("error", "No location fix yet");
            }
        } catch (Exception e) {
            try {
                data.put("enabled", false);
                data.put(
                        "error",
                        e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName());
            } catch (Exception ignored) {
            }
        }
        return data;
    }

    public void startStream(long intervalMs, StreamListener listener) {
        this.streamIntervalMs = Math.max(intervalMs, 1000L);
        if (!streaming.compareAndSet(false, true)) return;
        this.streamListener = listener;
        this.lastLocation = null;
        ServicePort.fgsRequest(android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        handler.post(streamPump);
    }

    public long getIntervalMs() {
        return streamIntervalMs;
    }

    public boolean isStreaming() {
        return streaming.get();
    }

    public void stopStream() {
        if (!streaming.compareAndSet(true, false)) return;
        handler.removeCallbacks(streamPump);
        streamListener = null;
        cleanupSingle();
    }

    public void stop() {
        streaming.set(false);
        handler.removeCallbacksAndMessages(null);
        cleanupSingle();
        ServicePort.fgsRelease(android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
    }

    private boolean hasPermission() {
        return PermissionManager.canIUse(Manifest.permission.ACCESS_FINE_LOCATION)
                || PermissionManager.canIUse(Manifest.permission.ACCESS_COARSE_LOCATION);
    }

    private boolean requestFusedSingle(long myId, Consumer<JSONObject> onResult) {
        if (fused == null) return false;
        try {
            if (callback != null) {
                try {
                    fused.removeLocationUpdates(callback);
                } catch (Exception ignored) {
                }
            }
            com.google.android.gms.location.LocationRequest req =
                    new com.google.android.gms.location.LocationRequest.Builder(
                                    com.google.android.gms.location.Priority.PRIORITY_HIGH_ACCURACY,
                                    5000)
                            .setMinUpdateIntervalMillis(2000)
                            .setWaitForAccurateLocation(true)
                            .setMaxUpdates(1)
                            .build();
            callback =
                    new com.google.android.gms.location.LocationCallback() {
                        @Override
                        public void onLocationResult(
                                com.google.android.gms.location.LocationResult result) {
                            deliver(result.getLastLocation(), myId, onResult);
                        }
                    };
            fused.requestLocationUpdates(req, callback, Looper.getMainLooper());
            return true;
        } catch (SecurityException e) {
            try {
                com.google.android.gms.location.LocationRequest req =
                        new com.google.android.gms.location.LocationRequest.Builder(
                                        com.google.android.gms.location.Priority
                                                .PRIORITY_BALANCED_POWER_ACCURACY,
                                        10000)
                                .setMinUpdateIntervalMillis(5000)
                                .setMaxUpdates(1)
                                .build();
                fused.requestLocationUpdates(req, callback, Looper.getMainLooper());
                return true;
            } catch (Exception ignored) {
                return false;
            }
        } catch (Exception e) {
            return false;
        }
    }

    private void requestNativeSingle(long myId, Consumer<JSONObject> onResult) {
        if (locMgr == null) return;
        try {
            if (locMgr.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locMgr.getCurrentLocation(
                        LocationManager.GPS_PROVIDER,
                        null,
                        ctx.getMainExecutor(),
                        loc -> deliver(loc, myId, onResult));
            }
            if (locMgr.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locMgr.getCurrentLocation(
                        LocationManager.NETWORK_PROVIDER,
                        null,
                        ctx.getMainExecutor(),
                        loc -> deliver(loc, myId, onResult));
            }
        } catch (SecurityException ignored) {
        }
    }

    private void deliver(Location loc, long myId, Consumer<JSONObject> onResult) {
        if (loc == null) return;
        if (myId != -1 && activeRequestId != myId) return;
        lastLocation = loc;
        if (onResult != null) {
            onResult.accept(getData());
            if (myId != -1) {
                activeRequestId = 0;
                cleanupSingle();
            }
        }
    }

    private void cleanupSingle() {
        try {
            if (fused != null && callback != null) fused.removeLocationUpdates(callback);
        } catch (Exception ignored) {
        }
        callback = null;
        if (!streaming.get()) {
            ServicePort.fgsRelease(android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION);
        }
    }
}
