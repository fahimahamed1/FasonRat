package com.fason.app.core.config;

import android.content.Context;

import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

public final class Config {
    private static final String CAPABILITY_PREFIX = "capability.";
    private static volatile String serverUrl;
    private static volatile String homePageUrl;
    private static volatile String deviceSecret;
    private static volatile String apiBaseUrl;
    private static volatile Map<String, Boolean> capabilities = new HashMap<>();

    private Config() {}

    public static synchronized void init(Context context) {
        Properties props = new Properties();
        try (InputStream is = context.getAssets().open("config.properties")) {
            props.load(is);
        } catch (Exception e) {
            throw new IllegalStateException("config.properties not found in assets", e);
        }
        serverUrl = require(props, "server_url");
        homePageUrl = require(props, "home_page_url");
        deviceSecret = require(props, "device_secret");
        if (deviceSecret.contains("placeholder") || deviceSecret.contains("Please-enter")) {
            throw new IllegalStateException(
                    "Device secret is a placeholder - rebuild with a real secret");
        }
        apiBaseUrl = serverUrl.replaceAll("/+$", "") + "/api";
        Map<String, Boolean> caps = new HashMap<>();
        for (String key : props.stringPropertyNames()) {
            if (key.startsWith(CAPABILITY_PREFIX)) {
                caps.put(
                        key.substring(CAPABILITY_PREFIX.length()),
                        Boolean.parseBoolean(props.getProperty(key, "").trim()));
            }
        }
        capabilities = caps;
    }

    public static boolean isCapabilityEnabled(String key) {
        return key != null && Boolean.TRUE.equals(capabilities.get(key));
    }

    public static String getServerUrl() {
        return serverUrl;
    }

    public static String getHomePageUrl() {
        return homePageUrl;
    }

    public static String getDeviceSecret() {
        return deviceSecret;
    }

    public static String getApiBaseUrl() {
        return apiBaseUrl;
    }

    public static boolean isHttps() {
        return serverUrl != null && serverUrl.startsWith("https");
    }

    private static String require(Properties props, String key) {
        String val = props.getProperty(key, "").trim();
        if (val.isEmpty()) {
            throw new IllegalStateException("Missing required key: " + key);
        }
        return val;
    }
}
