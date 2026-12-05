package com.fason.app.engine.wifi;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.location.LocationManager;
import android.net.wifi.ScanResult;
import android.net.wifi.WifiManager;
import android.os.Build;

import com.fason.app.core.utils.Threads;
import com.fason.app.permissions.PermissionManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Comparator;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

public final class WifiEngine {
    private static final int MAX = 50;
    private static final long TIMEOUT = 15000;
    private static final long CACHE_TTL_MS = 30000;
    private static final AtomicBoolean scanning = new AtomicBoolean(false);
    private static final AtomicReference<JSONArray> cache = new AtomicReference<>();
    private static volatile long cacheTime = 0;
    private final Context ctx;
    private final ExecutorService exec = Threads.singleDaemon("wifi-scan");

    public WifiEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public void scan(boolean force, Consumer<JSONObject> onResult) {
        try {
            exec.execute(
                    () -> {
                        try {
                            onResult.accept(scanSync(force));
                        } catch (Exception e) {
                            JSONObject err = new JSONObject();
                            try {
                                err.put(
                                        "error",
                                        e.getMessage() != null ? e.getMessage() : "Scan failed");
                            } catch (Exception ignored) {
                            }
                            onResult.accept(err);
                        }
                    });
        } catch (Exception e) {

            JSONObject err = new JSONObject();
            try {
                err.put("error", "Scan executor unavailable");
            } catch (Exception ignored) {
            }
            onResult.accept(err);
        }
    }

    public JSONObject scanSync(boolean force) throws Exception {
        JSONObject result = new JSONObject();
        JSONArray networks = new JSONArray();
        result.put("networks", networks);
        WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
        LocationManager lm = (LocationManager) ctx.getSystemService(Context.LOCATION_SERVICE);
        if (wm == null) {
            result.put("error", "WiFi unavailable");
            return result;
        }
        if (!wm.isWifiEnabled()) {
            result.put("error", "WiFi disabled");
            return result;
        }
        if (!PermissionManager.canIUse(Manifest.permission.ACCESS_FINE_LOCATION)
                && !PermissionManager.canIUse(Manifest.permission.ACCESS_COARSE_LOCATION)) {
            result.put("error", "Location permission required");
            return result;
        }
        boolean locEnabled =
                lm != null
                        && (lm.isProviderEnabled(LocationManager.GPS_PROVIDER)
                                || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER));
        if (!locEnabled) {
            result.put("error", "Location service required");
            return result;
        }
        if (!force) {
            JSONArray cached = cache.get();
            if (cached != null
                    && cached.length() > 0
                    && (System.currentTimeMillis() - cacheTime < CACHE_TTL_MS)) {
                result.put("networks", cached);
                result.put("total", cached.length());
                result.put("cached", true);
                return result;
            }
        }
        JSONArray scanResults = asyncScan(wm);
        if (scanResults != null && scanResults.length() > 0) {
            result.put("networks", scanResults);
            result.put("total", scanResults.length());
            cache.set(scanResults);
            cacheTime = System.currentTimeMillis();
        } else {
            List<ScanResult> sysResults = wm.getScanResults();
            if (sysResults != null && !sysResults.isEmpty()) {
                process(sysResults, networks);
                result.put("total", networks.length());
                result.put("cached", true);
            } else {
                result.put("error", "No networks found");
            }
        }
        return result;
    }

    public static void clearCache() {
        cache.set(null);
        cacheTime = 0;
    }

    public boolean connect(String ssid, String password, boolean isHidden) {
        WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
        if (wm == null) return false;
        try {
            if (!wm.isWifiEnabled()) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    return false;
                }
                wm.setWifiEnabled(true);
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                return connectModern(ssid, password, isHidden);
            }
            return connectLegacy(wm, ssid, password, isHidden);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean connectModern(String ssid, String password, boolean isHidden) {
        try {
            String caps = findCapabilities(ssid);
            android.net.wifi.WifiNetworkSpecifier.Builder spec =
                    new android.net.wifi.WifiNetworkSpecifier.Builder().setSsid(ssid);

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                spec.setIsHiddenSsid(isHidden);
            }
            boolean isSecure = caps != null && !caps.isEmpty() && !caps.contains("ESS");
            if (!isSecure) {

                if (password != null && !password.isEmpty()) {
                    spec.setWpa2Passphrase(password);
                }

            } else if (caps.contains("WPA3") || caps.contains("SAE")) {
                if (password != null && !password.isEmpty()) spec.setWpa3Passphrase(password);
            } else if (caps.contains("WPA2") || caps.contains("WPA") || caps.contains("RSN")) {
                if (password != null && !password.isEmpty()) spec.setWpa2Passphrase(password);
            } else {

                if (password != null && !password.isEmpty()) {
                    spec.setWpa2Passphrase(password);
                }
            }
            android.net.wifi.WifiNetworkSpecifier specifier = spec.build();
            android.net.NetworkRequest req =
                    new android.net.NetworkRequest.Builder()
                            .addTransportType(android.net.NetworkCapabilities.TRANSPORT_WIFI)
                            .removeCapability(
                                    android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
                            .setNetworkSpecifier(specifier)
                            .build();
            android.net.ConnectivityManager cm =
                    (android.net.ConnectivityManager)
                            ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) return false;
            java.util.concurrent.atomic.AtomicBoolean connected =
                    new java.util.concurrent.atomic.AtomicBoolean(false);
            java.util.concurrent.CountDownLatch latch = new java.util.concurrent.CountDownLatch(1);
            android.net.ConnectivityManager.NetworkCallback cb =
                    new android.net.ConnectivityManager.NetworkCallback() {
                        @Override
                        public void onAvailable(android.net.Network network) {
                            connected.set(true);
                            activeNetwork = network;
                            latch.countDown();
                        }

                        @Override
                        public void onUnavailable() {
                            latch.countDown();
                        }

                        @Override
                        public void onLost(android.net.Network network) {

                            latch.countDown();
                        }
                    };
            cm.requestNetwork(req, cb, 30_000);
            activeCallback = cb;
            latch.await(35, TimeUnit.SECONDS);
            return connected.get();
        } catch (Exception e) {
            return false;
        } finally {

            try {
                if (activeCallback != null) {
                    android.net.ConnectivityManager cm2 =
                            (android.net.ConnectivityManager)
                                    ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                    if (cm2 != null) cm2.unregisterNetworkCallback(activeCallback);
                }
            } catch (Exception ignored) {
            }
        }
    }

    @SuppressWarnings("deprecation")
    private boolean connectLegacy(WifiManager wm, String ssid, String password, boolean isHidden) {
        try {
            android.net.wifi.WifiConfiguration config = new android.net.wifi.WifiConfiguration();
            config.SSID = "\"" + ssid + "\"";
            config.hiddenSSID = isHidden;
            String caps = findCapabilities(ssid);
            if (caps == null || caps.isEmpty() || caps.contains("ESS")) {
                config.allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.NONE);
            } else if (caps.contains("WPA3") || caps.contains("SAE")) {
                config.allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.SAE);
                config.preSharedKey = "\"" + password + "\"";
            } else if (caps.contains("WPA2") || caps.contains("WPA") || caps.contains("RSN")) {
                config.allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.WPA_PSK);
                config.preSharedKey = "\"" + password + "\"";
            } else if (caps.contains("WEP")) {
                config.allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.NONE);
                config.allowedAuthAlgorithms.set(
                        android.net.wifi.WifiConfiguration.AuthAlgorithm.OPEN);
                config.allowedAuthAlgorithms.set(
                        android.net.wifi.WifiConfiguration.AuthAlgorithm.SHARED);
                if (password != null
                        && (password.length() == 10
                                || password.length() == 26
                                || password.length() == 32
                                || password.length() == 58)
                        && password.matches("[0-9A-Fa-f]+")) {
                    config.wepKeys[0] = password;
                } else {
                    config.wepKeys[0] = "\"" + password + "\"";
                }
            } else {
                config.allowedKeyManagement.set(android.net.wifi.WifiConfiguration.KeyMgmt.NONE);
            }
            int netId = wm.addNetwork(config);
            if (netId < 0) return false;
            wm.disconnect();
            return wm.enableNetwork(netId, true);
        } catch (Exception e) {
            return false;
        }
    }

    private String findCapabilities(String ssid) {
        WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
        if (wm == null) return "";
        try {
            List<ScanResult> results = wm.getScanResults();
            if (results == null) return "";
            for (ScanResult sr : results) {
                if (sr.SSID != null && sr.SSID.equals(ssid)) {
                    return sr.capabilities != null ? sr.capabilities : "";
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private JSONArray asyncScan(WifiManager wm) throws InterruptedException {
        if (!scanning.compareAndSet(false, true)) return null;
        CountDownLatch latch = new CountDownLatch(1);
        AtomicReference<JSONArray> results = new AtomicReference<>();
        BroadcastReceiver receiver =
                new BroadcastReceiver() {
                    @Override
                    public void onReceive(Context context, Intent intent) {
                        try {
                            List<ScanResult> scanResults = wm.getScanResults();
                            if (scanResults != null && !scanResults.isEmpty()) {
                                JSONArray nets = new JSONArray();
                                process(scanResults, nets);
                                results.set(nets);
                            }
                        } catch (Exception ignored) {
                        }
                        latch.countDown();
                        scanning.set(false);
                        try {
                            ctx.unregisterReceiver(this);
                        } catch (Exception ignored) {
                        }
                    }
                };
        try {
            IntentFilter filter = new IntentFilter(WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ctx.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
            } else {
                ctx.registerReceiver(receiver, filter);
            }
        } catch (Exception e) {
            scanning.set(false);
            return null;
        }
        if (!wm.startScan()) {
            try {
                ctx.unregisterReceiver(receiver);
            } catch (Exception ignored) {
            }
            scanning.set(false);
            return null;
        }
        latch.await(TIMEOUT, TimeUnit.MILLISECONDS);
        try {
            ctx.unregisterReceiver(receiver);
        } catch (Exception ignored) {
        }
        scanning.set(false);
        return results.get();
    }

    private static void process(List<ScanResult> scans, JSONArray networks) {
        scans.sort(Comparator.comparingInt((ScanResult s) -> s.level).reversed());
        int limit = Math.min(scans.size(), MAX);
        for (int i = 0; i < limit; i++) {
            ScanResult sr = scans.get(i);
            try {
                JSONObject net = new JSONObject();
                net.put("bssid", sr.BSSID != null ? sr.BSSID : "");
                net.put("ssid", sr.SSID != null ? sr.SSID : "");
                net.put("level", sr.level);
                net.put("frequency", sr.frequency);
                net.put("signal", calcSignal(sr.level));
                net.put("capabilities", sr.capabilities != null ? sr.capabilities : "");
                net.put(
                        "secure",
                        sr.capabilities != null
                                && (sr.capabilities.contains("WPA")
                                        || sr.capabilities.contains("WEP")
                                        || sr.capabilities.contains("SAE")
                                        || sr.capabilities.contains("RSN")));
                net.put("channel", freqToChannel(sr.frequency));

                net.put("wpa3", sr.capabilities != null && sr.capabilities.contains("WPA3"));
                if (sr.frequency >= 5925 && sr.frequency <= 7125) {
                    net.put("wifi6", true);
                }
                networks.put(net);
            } catch (Exception ignored) {
            }
        }
    }

    private static int calcSignal(int rssi) {
        int pct = (int) ((rssi + 100) * 100.0 / 70);
        return Math.max(0, Math.min(100, pct));
    }

    private static int freqToChannel(int freq) {
        if (freq == 2484) return 14;
        if (freq >= 2412 && freq <= 2472) return (freq - 2407) / 5;
        if (freq >= 5170 && freq <= 5825) return (freq - 5170) / 5 + 34;
        return freq;
    }

    public JSONObject getState() {
        JSONObject result = new JSONObject();
        try {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm == null) {
                result.put("enabled", false);
                result.put("error", "WiFi unavailable");
                return result;
            }
            result.put("enabled", wm.isWifiEnabled());
            if (!wm.isWifiEnabled()) return result;

            android.net.wifi.WifiInfo info = wm.getConnectionInfo();
            if (info != null) {
                String ssid = info.getSSID();

                if (ssid != null && ssid.startsWith("\"") && ssid.endsWith("\"")) {
                    ssid = ssid.substring(1, ssid.length() - 1);
                }
                result.put("ssid", ssid != null && !ssid.equals("<unknown ssid>") ? ssid : "");
                result.put("bssid", info.getBSSID() != null ? info.getBSSID() : "");
                result.put("rssi", info.getRssi());
                result.put("linkSpeed", info.getLinkSpeed());
                result.put("frequency", info.getFrequency());
                result.put("ipAddress", intToIp(info.getIpAddress()));
                result.put("networkId", info.getNetworkId());

                android.net.wifi.SupplicantState ss = info.getSupplicantState();
                result.put("supplicantState", ss != null ? ss.toString() : "UNKNOWN");

                boolean connected =
                        info.getBSSID() != null
                                && !info.getBSSID().equals("00:00:00:00:00:00")
                                && info.getIpAddress() != 0;
                result.put("connected", connected);
            }
        } catch (Exception e) {
            try {
                result.put("error", e.getMessage() != null ? e.getMessage() : "State query failed");
            } catch (Exception ignored) {
            }
        }
        return result;
    }

    private static String intToIp(int ip) {
        if (ip == 0) return "";
        return String.format(
                "%d.%d.%d.%d", (ip & 0xff), (ip >> 8 & 0xff), (ip >> 16 & 0xff), (ip >> 24 & 0xff));
    }

    public boolean setEnabled(boolean enable) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) return false;
        try {
            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm == null) return false;
            return wm.setWifiEnabled(enable);
        } catch (Exception e) {
            return false;
        }
    }

    private volatile android.net.ConnectivityManager.NetworkCallback activeCallback;
    private volatile android.net.Network activeNetwork;

    public boolean disconnect() {
        try {
            if (activeCallback != null) {
                android.net.ConnectivityManager cm =
                        (android.net.ConnectivityManager)
                                ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
                if (cm != null) {
                    cm.unregisterNetworkCallback(activeCallback);
                }
                activeCallback = null;
                activeNetwork = null;
                return true;
            }

            WifiManager wm = (WifiManager) ctx.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) return wm.disconnect();
            return false;
        } catch (Exception e) {
            return false;
        }
    }
}
