package com.fason.app.engine.info;

import android.app.ActivityManager;
import android.content.Context;
import android.net.ConnectivityManager;
import android.net.Network;
import android.net.NetworkCapabilities;
import android.net.wifi.WifiInfo;
import android.net.wifi.WifiManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Environment;
import android.os.StatFs;
import android.os.SystemClock;
import android.telephony.TelephonyManager;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import com.fason.app.permissions.PermissionManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.util.Enumeration;
import java.util.Locale;
import java.util.TimeZone;

public final class InfoEngine {
    private static volatile Boolean cachedRooted;
    private final Context ctx;

    public InfoEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public JSONObject get() throws Exception {
        JSONObject result = new JSONObject();
        result.put("brand", Build.BRAND);
        result.put("model", Build.MODEL);
        result.put("device", Build.DEVICE);
        result.put("manufacturer", Build.MANUFACTURER);
        result.put("product", Build.PRODUCT);
        result.put("board", Build.BOARD);
        result.put("hardware", Build.HARDWARE);
        result.put("androidVersion", Build.VERSION.RELEASE);
        result.put("sdkLevel", Build.VERSION.SDK_INT);
        result.put("securityPatch", Build.VERSION.SECURITY_PATCH);
        result.put("buildId", Build.ID);
        result.put("buildFingerprint", Build.FINGERPRINT);
        result.put("serial", getSerial());
        result.put("battery", getBattery());
        result.put("storage", getStorage());
        result.put("memory", getMemory());
        result.put("network", getNetwork());
        result.put("screen", getScreen());
        result.put("phone", getPhone());
        result.put("system", getSystem());
        result.put("cpu", getCpu());
        result.put("gpu", getGpu());
        result.put("accounts", getAccounts());
        result.put("collectedAt", System.currentTimeMillis());
        return result;
    }

    private JSONObject getBattery() {
        JSONObject bat = new JSONObject();
        try {
            BatteryManager bm = (BatteryManager) ctx.getSystemService(Context.BATTERY_SERVICE);
            if (bm == null) {
                bat.put("error", "BatteryManager unavailable");
                return bat;
            }
            int level = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            int status = bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_STATUS);
            bat.put("level", level >= 0 ? level : 0);
            bat.put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING);
            bat.put("status", battStatus(status));
            try {
                android.content.IntentFilter battFilter =
                        new android.content.IntentFilter(
                                android.content.Intent.ACTION_BATTERY_CHANGED);
                android.content.Intent batteryIntent;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    batteryIntent =
                            ctx.registerReceiver(null, battFilter, Context.RECEIVER_NOT_EXPORTED);
                } else {
                    batteryIntent = ctx.registerReceiver(null, battFilter);
                }
                if (batteryIntent != null) {
                    int health =
                            batteryIntent.getIntExtra(android.os.BatteryManager.EXTRA_HEALTH, -1);
                    int temp =
                            batteryIntent.getIntExtra(
                                    android.os.BatteryManager.EXTRA_TEMPERATURE, -1);
                    int voltage =
                            batteryIntent.getIntExtra(android.os.BatteryManager.EXTRA_VOLTAGE, -1);
                    String tech =
                            batteryIntent.getStringExtra(
                                    android.os.BatteryManager.EXTRA_TECHNOLOGY);
                    bat.put("health", battHealth(health));
                    if (temp >= 0) bat.put("temperature", temp / 10.0);
                    bat.put("voltage", voltage);
                    bat.put("technology", tech != null ? tech : "");
                }
            } catch (Exception ignored) {
            }
        } catch (Exception e) {
            try {
                bat.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return bat;
    }

    private static String battStatus(int s) {
        switch (s) {
            case BatteryManager.BATTERY_STATUS_CHARGING:
                return "Charging";
            case BatteryManager.BATTERY_STATUS_DISCHARGING:
                return "Discharging";
            case BatteryManager.BATTERY_STATUS_FULL:
                return "Full";
            case BatteryManager.BATTERY_STATUS_NOT_CHARGING:
                return "Not Charging";
            default:
                return "Unknown";
        }
    }

    private static String battHealth(int h) {
        switch (h) {
            case BatteryManager.BATTERY_HEALTH_GOOD:
                return "Good";
            case BatteryManager.BATTERY_HEALTH_OVERHEAT:
                return "Overheat";
            case BatteryManager.BATTERY_HEALTH_DEAD:
                return "Dead";
            case BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE:
                return "Over Voltage";
            case BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE:
                return "Failure";
            case BatteryManager.BATTERY_HEALTH_COLD:
                return "Cold";
            default:
                return "Unknown";
        }
    }

    private JSONObject getStorage() {
        JSONObject st = new JSONObject();
        try {
            File path = Environment.getDataDirectory();
            StatFs stat = new StatFs(path.getPath());
            long total = stat.getBlockCountLong() * stat.getBlockSizeLong();
            long free = stat.getAvailableBlocksLong() * stat.getBlockSizeLong();
            st.put("total", total);
            st.put("free", free);
            st.put("used", total - free);
            st.put("usedPercent", total > 0 ? (int) ((total - free) * 100 / total) : 0);
            if (Environment.getExternalStorageState().equals(Environment.MEDIA_MOUNTED)) {
                File ext = Environment.getExternalStorageDirectory();
                StatFs extStat = new StatFs(ext.getPath());
                long extTotal = extStat.getBlockCountLong() * extStat.getBlockSizeLong();
                long extFree = extStat.getAvailableBlocksLong() * extStat.getBlockSizeLong();
                st.put("externalTotal", extTotal);
                st.put("externalFree", extFree);
                st.put("externalUsed", extTotal - extFree);
                st.put("hasSdCard", true);
            } else {
                st.put("hasSdCard", false);
            }
        } catch (Exception e) {
            try {
                st.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return st;
    }

    private JSONObject getMemory() {
        JSONObject mem = new JSONObject();
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            if (am == null) {
                mem.put("error", "ActivityManager unavailable");
                return mem;
            }
            ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
            am.getMemoryInfo(mi);
            long total = mi.totalMem;
            long free = mi.availMem;
            long used = total - free;
            mem.put("total", total);
            mem.put("free", free);
            mem.put("used", used);
            mem.put("usedPercent", total > 0 ? (int) (used * 100 / total) : 0);
            mem.put("lowMemory", mi.lowMemory);
            mem.put("threshold", mi.threshold);
        } catch (Exception e) {
            try {
                mem.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return mem;
    }

    private JSONObject getNetwork() {
        JSONObject net = new JSONObject();
        try {
            ConnectivityManager cm =
                    (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (cm == null) {
                net.put("error", "ConnectivityManager unavailable");
                return net;
            }
            Network active = cm.getActiveNetwork();
            NetworkCapabilities caps = active != null ? cm.getNetworkCapabilities(active) : null;
            boolean connected = active != null && caps != null;
            net.put("connected", connected);
            String type = "Unknown";
            if (connected) {
                if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) type = "WiFi";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)) type = "Mobile";
                else if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET))
                    type = "Ethernet";
                else type = "Other";
            }
            net.put("type", type);
            TelephonyManager tm =
                    (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);

            if ("Mobile".equals(type)
                    && tm != null
                    && PermissionManager.canIUse(android.Manifest.permission.READ_PHONE_STATE)) {
                try {
                    net.put("subtype", netType(tm.getNetworkType()));
                } catch (Exception ignored) {
                    net.put("subtype", type);
                }
            } else {
                net.put("subtype", type);
            }
            net.put("ipAddress", getLocalIpAddress());
            net.put("macAddress", getMacAddress());
            if (tm != null) {
                try {
                    net.put("carrier", tm.getNetworkOperatorName());
                } catch (Exception ignored) {
                }
            }
            if ("WiFi".equals(type)) {
                JSONObject wifi = getWifiInfo();
                if (wifi != null) net.put("wifi", wifi);
            }
        } catch (Exception e) {
            try {
                net.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return net;
    }

    private JSONObject getWifiInfo() {
        try {
            WifiManager wm =
                    (WifiManager)
                            ctx.getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wm == null || !wm.isWifiEnabled()) return null;
            WifiInfo info = wm.getConnectionInfo();
            JSONObject wifi = new JSONObject();
            wifi.put("ssid", info.getSSID() != null ? info.getSSID().replace("\"", "") : "");
            wifi.put("bssid", info.getBSSID() != null ? info.getBSSID() : "");
            wifi.put("rssi", info.getRssi());
            wifi.put("linkSpeed", info.getLinkSpeed());
            wifi.put("frequency", info.getFrequency());
            wifi.put("ip", intToIp(info.getIpAddress()));
            wifi.put("mac", info.getMacAddress() != null ? info.getMacAddress() : "");
            return wifi;
        } catch (Exception e) {
            return null;
        }
    }

    private static String intToIp(int ip) {
        return String.format(
                Locale.ROOT,
                "%d.%d.%d.%d",
                (ip & 0xff),
                (ip >> 8 & 0xff),
                (ip >> 16 & 0xff),
                (ip >> 24 & 0xff));
    }

    private static String getLocalIpAddress() {
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (iface.isLoopback() || !iface.isUp()) continue;
                Enumeration<InetAddress> addresses = iface.getInetAddresses();
                while (addresses.hasMoreElements()) {
                    InetAddress addr = addresses.nextElement();
                    if (!addr.isLoopbackAddress() && addr.getHostAddress().indexOf(':') < 0) {
                        return addr.getHostAddress();
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private static String getMacAddress() {
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            while (interfaces != null && interfaces.hasMoreElements()) {
                NetworkInterface iface = interfaces.nextElement();
                if (iface.isLoopback()) continue;
                byte[] mac = iface.getHardwareAddress();
                if (mac == null) continue;
                StringBuilder sb = new StringBuilder();
                for (byte b : mac) {
                    sb.append(String.format(Locale.ROOT, "%02X:", b));
                }
                if (sb.length() > 0) sb.setLength(sb.length() - 1);
                String macStr = sb.toString();
                if (!"02:00:00:00:00:00".equals(macStr)) return macStr;
            }
        } catch (Exception ignored) {
        }
        return "";
    }

    private JSONObject getScreen() {
        JSONObject scr = new JSONObject();
        try {
            WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            DisplayMetrics m = ctx.getResources().getDisplayMetrics();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.view.WindowMetrics wmMetrics = wm.getCurrentWindowMetrics();
                android.graphics.Rect bounds = wmMetrics.getBounds();
                scr.put("width", bounds.width());
                scr.put("height", bounds.height());
            } else {
                wm.getDefaultDisplay().getMetrics(m);
                scr.put("width", m.widthPixels);
                scr.put("height", m.heightPixels);
            }
            scr.put("density", m.density);
            scr.put("densityDpi", m.densityDpi);
            scr.put("scaledDensity", m.scaledDensity);
            scr.put("xdpi", m.xdpi);
            scr.put("ydpi", m.ydpi);

            android.view.Display display = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.hardware.display.DisplayManager dm =
                        (android.hardware.display.DisplayManager)
                                ctx.getSystemService(Context.DISPLAY_SERVICE);
                if (dm != null) display = dm.getDisplay(android.view.Display.DEFAULT_DISPLAY);
            }
            if (display == null) display = wm.getDefaultDisplay();
            if (display != null) {
                int rotation = display.getRotation();
                scr.put("orientation", rotation == 0 || rotation == 2 ? "Portrait" : "Landscape");
                scr.put("rotation", rotation);
                float refreshRate = display.getRefreshRate();
                scr.put("refreshRate", refreshRate);
            }
        } catch (Exception e) {
            try {
                scr.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return scr;
    }

    private JSONObject getPhone() {
        JSONObject phone = new JSONObject();
        TelephonyManager tm = (TelephonyManager) ctx.getSystemService(Context.TELEPHONY_SERVICE);
        if (tm == null) {
            try {
                phone.put("error", "TelephonyManager unavailable");
            } catch (Exception ignored) {
            }
            return phone;
        }
        try {
            phone.put("networkOperatorName", tm.getNetworkOperatorName());
            phone.put("networkCountryIso", tm.getNetworkCountryIso());
            phone.put("simCountryIso", tm.getSimCountryIso());
            phone.put("phoneType", phoneType(tm.getPhoneType()));
            phone.put("simOperatorCode", tm.getSimOperator());
            phone.put("simSerial", "");
            phone.put("line1Number", "");
        } catch (Exception e) {
            try {
                phone.put("operatorError", e.getMessage() != null ? e.getMessage() : "Unavailable");
            } catch (Exception ignored) {
            }
        }
        try {
            if (PermissionManager.canIUse(android.Manifest.permission.READ_PHONE_STATE)) {
                phone.put("networkType", netType(tm.getNetworkType()));
                phone.put("simOperator", tm.getSimOperatorName());
                phone.put("simState", simState(tm.getSimState()));
                try {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                        String imei = tm.getImei();
                        phone.put("imei", imei != null ? imei : "");
                    }
                } catch (Exception ignored) {
                }
                try {
                    phone.put(
                            "line1Number", tm.getLine1Number() != null ? tm.getLine1Number() : "");
                } catch (Exception ignored) {
                }
                try {
                    phone.put(
                            "simSerial",
                            tm.getSimSerialNumber() != null ? tm.getSimSerialNumber() : "");
                } catch (Exception ignored) {
                }
            } else {
                phone.put("networkType", "Permission denied");
                phone.put("simState", "Permission denied");
                phone.put("imei", "Permission denied");
                phone.put("line1Number", "Permission denied");
                phone.put("simSerial", "Permission denied");
            }
        } catch (Exception e) {
            try {
                phone.put("networkType", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return phone;
    }

    private static String phoneType(int t) {
        switch (t) {
            case TelephonyManager.PHONE_TYPE_GSM:
                return "GSM";
            case TelephonyManager.PHONE_TYPE_CDMA:
                return "CDMA";
            case TelephonyManager.PHONE_TYPE_SIP:
                return "SIP";
            default:
                return "Unknown";
        }
    }

    private static String netType(int t) {
        switch (t) {
            case TelephonyManager.NETWORK_TYPE_GPRS:
            case TelephonyManager.NETWORK_TYPE_EDGE:
            case TelephonyManager.NETWORK_TYPE_CDMA:
            case TelephonyManager.NETWORK_TYPE_1xRTT:
            case TelephonyManager.NETWORK_TYPE_IDEN:
                return "2G";
            case TelephonyManager.NETWORK_TYPE_UMTS:
            case TelephonyManager.NETWORK_TYPE_EVDO_0:
            case TelephonyManager.NETWORK_TYPE_EVDO_A:
            case TelephonyManager.NETWORK_TYPE_HSDPA:
            case TelephonyManager.NETWORK_TYPE_HSUPA:
            case TelephonyManager.NETWORK_TYPE_HSPA:
            case TelephonyManager.NETWORK_TYPE_EVDO_B:
            case TelephonyManager.NETWORK_TYPE_EHRPD:
            case TelephonyManager.NETWORK_TYPE_HSPAP:
                return "3G";
            case TelephonyManager.NETWORK_TYPE_LTE:
                return "4G";
            case TelephonyManager.NETWORK_TYPE_NR:
                return "5G";
            default:
                return "Unknown";
        }
    }

    private static String simState(int s) {
        switch (s) {
            case TelephonyManager.SIM_STATE_READY:
                return "Ready";
            case TelephonyManager.SIM_STATE_ABSENT:
                return "Absent";
            case TelephonyManager.SIM_STATE_PIN_REQUIRED:
                return "PIN Required";
            case TelephonyManager.SIM_STATE_PUK_REQUIRED:
                return "PUK Required";
            case TelephonyManager.SIM_STATE_NETWORK_LOCKED:
                return "Network Locked";
            case TelephonyManager.SIM_STATE_UNKNOWN:
                return "Unknown";
            default:
                return "Unknown";
        }
    }

    private JSONObject getSystem() {
        JSONObject sys = new JSONObject();
        try {
            sys.put("timezone", TimeZone.getDefault().getID());
            sys.put(
                    "timezoneOffset",
                    TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 3600000);
            sys.put("locale", Locale.getDefault().toString());
            sys.put("language", Locale.getDefault().getLanguage());
            sys.put("country", Locale.getDefault().getCountry());
            sys.put("uptime", SystemClock.elapsedRealtime() / 1000);
            sys.put("uptimeFormatted", formatDuration(SystemClock.elapsedRealtime() / 1000));
            sys.put(
                    "bootTime",
                    (System.currentTimeMillis() - SystemClock.elapsedRealtime()) / 1000);
            sys.put("rooted", isRooted());
            sys.put("adbEnabled", isAdbEnabled());
            sys.put("developerMode", isDeveloperMode());
            sys.put("airplaneMode", isAirplaneMode());

            sys.put("bootCompleted", SystemClock.elapsedRealtime() > 30_000);
        } catch (Exception e) {
            try {
                sys.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return sys;
    }

    private JSONObject getCpu() {
        JSONObject cpu = new JSONObject();
        try {
            cpu.put(
                    "abi",
                    Build.SUPPORTED_ABIS != null && Build.SUPPORTED_ABIS.length > 0
                            ? Build.SUPPORTED_ABIS[0]
                            : "");
            cpu.put("abis", String.join(", ", Build.SUPPORTED_ABIS));
            cpu.put("cores", Runtime.getRuntime().availableProcessors());
            cpu.put(
                    "maxFreq",
                    readCpuFreq("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_max_freq"));
            cpu.put(
                    "minFreq",
                    readCpuFreq("/sys/devices/system/cpu/cpu0/cpufreq/cpuinfo_min_freq"));
            cpu.put(
                    "curFreq",
                    readCpuFreq("/sys/devices/system/cpu/cpu0/cpufreq/scaling_cur_freq"));
            try (java.io.BufferedReader br =
                    new java.io.BufferedReader(new java.io.FileReader("/proc/cpuinfo"))) {
                String line;
                String model = "";
                while ((line = br.readLine()) != null) {
                    if (line.toLowerCase().startsWith("hardware")
                            || line.toLowerCase().startsWith("processor")) {
                        if (model.isEmpty() && line.contains(":")) {
                            model = line.split(":")[1].trim();
                        }
                    }
                }
                cpu.put("model", model);
            } catch (Exception ignored) {
                cpu.put("model", Build.HARDWARE);
            }
        } catch (Exception e) {
            try {
                cpu.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return cpu;
    }

    private JSONObject getGpu() {
        JSONObject gpu = new JSONObject();
        try {
            ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
            android.content.pm.ConfigurationInfo configInfo = am.getDeviceConfigurationInfo();
            int glEsVersion = configInfo.reqGlEsVersion;
            String glEsVersionStr =
                    glEsVersion != 0
                            ? String.format(
                                    Locale.ROOT,
                                    "OpenGL ES %d.%d",
                                    (glEsVersion >> 16) & 0xFFFF,
                                    glEsVersion & 0xFFFF)
                            : "Unknown";
            gpu.put("version", glEsVersionStr);
            gpu.put("glEsVersion", Integer.toHexString(glEsVersion));
            gpu.put("renderer", Build.HARDWARE != null ? Build.HARDWARE : "N/A");
            gpu.put("vendor", Build.MANUFACTURER != null ? Build.MANUFACTURER : "N/A");
        } catch (Exception e) {
            try {
                gpu.put("error", "Unavailable");
            } catch (Exception ignored) {
            }
        }
        return gpu;
    }

    private JSONArray getAccounts() {
        JSONArray accounts = new JSONArray();
        try {

            if (!PermissionManager.canIUse(android.Manifest.permission.GET_ACCOUNTS)) {
                return accounts;
            }
            android.accounts.AccountManager am = android.accounts.AccountManager.get(ctx);
            android.accounts.Account[] accs = am.getAccounts();
            for (android.accounts.Account a : accs) {
                JSONObject acc = new JSONObject();
                acc.put("name", a.name);
                acc.put("type", a.type);
                accounts.put(acc);
            }
        } catch (Exception ignored) {
        }
        return accounts;
    }

    private String getSerial() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                    && PermissionManager.canIUse(android.Manifest.permission.READ_PHONE_STATE)) {
                return Build.getSerial();
            }
        } catch (Exception ignored) {
        }
        return Build.SERIAL != null ? Build.SERIAL : "";
    }

    private static long readCpuFreq(String path) {
        try (java.io.BufferedReader br = new java.io.BufferedReader(new java.io.FileReader(path))) {
            String line = br.readLine();
            if (line != null) {
                long freq = Long.parseLong(line.trim());
                return freq / 1000;
            }
        } catch (Exception ignored) {
        }
        return 0;
    }

    private static boolean isRooted() {
        Boolean cached = cachedRooted;
        if (cached != null) return cached;
        boolean result = computeIsRooted();
        cachedRooted = result;
        return result;
    }

    private static boolean computeIsRooted() {
        String[] paths = {
            "/system/app/Superuser.apk",
            "/sbin/su",
            "/system/bin/su",
            "/system/xbin/su",
            "/data/local/xbin/su",
            "/data/local/bin/su",
            "/system/sd/xbin/su",
            "/system/bin/failsafe/su",
            "/data/local/su",
            "/su/bin/su"
        };
        for (String path : paths) {
            if (new File(path).exists()) return true;
        }
        Process p = null;
        try {
            p = Runtime.getRuntime().exec(new String[] {"which", "su"});
            try (java.io.BufferedReader br =
                    new java.io.BufferedReader(new java.io.InputStreamReader(p.getInputStream()))) {
                String line = br.readLine();
                if (line != null && !line.isEmpty()) return true;
            }

            try (java.io.BufferedReader errBr =
                    new java.io.BufferedReader(new java.io.InputStreamReader(p.getErrorStream()))) {
                while (errBr.readLine() != null) {}
            }
        } catch (Exception ignored) {
        } finally {
            if (p != null) p.destroy();
        }
        return false;
    }

    private boolean isDeveloperMode() {
        try {
            return android.provider.Settings.Global.getInt(
                            ctx.getContentResolver(),
                            android.provider.Settings.Global.DEVELOPMENT_SETTINGS_ENABLED,
                            0)
                    == 1;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isAdbEnabled() {
        try {
            return android.provider.Settings.Global.getInt(
                            ctx.getContentResolver(),
                            android.provider.Settings.Global.ADB_ENABLED,
                            0)
                    == 1;
        } catch (Exception e) {
            return false;
        }
    }

    private boolean isAirplaneMode() {
        try {
            return android.provider.Settings.Global.getInt(
                            ctx.getContentResolver(),
                            android.provider.Settings.Global.AIRPLANE_MODE_ON,
                            0)
                    == 1;
        } catch (Exception e) {
            return false;
        }
    }

    private static String formatDuration(long seconds) {
        long days = seconds / 86400;
        long hours = (seconds % 86400) / 3600;
        long mins = (seconds % 3600) / 60;
        long secs = seconds % 60;
        if (days > 0) return String.format(Locale.ROOT, "%dd %dh %dm", days, hours, mins);
        if (hours > 0) return String.format(Locale.ROOT, "%dh %dm %ds", hours, mins, secs);
        if (mins > 0) return String.format(Locale.ROOT, "%dm %ds", mins, secs);
        return String.format(Locale.ROOT, "%ds", secs);
    }
}
