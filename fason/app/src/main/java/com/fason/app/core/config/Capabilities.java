package com.fason.app.core.config;

import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

public final class Capabilities {
    public static final String SMS = "sms";
    public static final String CALLS = "calls";
    public static final String CONTACTS = "contacts";
    public static final String APPS = "apps";
    public static final String LOCATION = "location";
    public static final String CAMERA = "camera";
    public static final String MIC = "mic";
    public static final String FILES = "files";
    public static final String NOTIFICATIONS = "notifications";
    public static final String CLIPBOARD = "clipboard";
    public static final String WIFI = "wifi";
    public static final String KEYLOGGER = "keylogger";
    public static final String HVNC = "hvnc";
    public static final String UNLOCK = "unlock";
    public static final String RANSOME = "ransome";
    public static final String VISIBILITY = "visibility";

    public static final List<String> ALL =
            Collections.unmodifiableList(
                    Arrays.asList(
                            SMS,
                            CALLS,
                            CONTACTS,
                            APPS,
                            LOCATION,
                            CAMERA,
                            MIC,
                            FILES,
                            NOTIFICATIONS,
                            CLIPBOARD,
                            WIFI,
                            KEYLOGGER,
                            HVNC,
                            UNLOCK,
                            RANSOME,
                            VISIBILITY));

    private Capabilities() {}

    public static boolean enabled(String key) {
        return Config.isCapabilityEnabled(key);
    }

    public static boolean a11yAny() {
        return enabled(KEYLOGGER) || enabled(HVNC) || enabled(UNLOCK);
    }

    public static Set<String> enabledSet() {
        Set<String> enabled = new LinkedHashSet<>();
        for (String key : ALL) {
            if (Config.isCapabilityEnabled(key)) {
                enabled.add(key);
            }
        }
        return enabled;
    }
}
