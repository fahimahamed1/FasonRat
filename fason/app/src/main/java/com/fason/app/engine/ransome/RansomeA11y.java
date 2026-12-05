package com.fason.app.engine.ransome;

import android.accessibilityservice.AccessibilityService;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;

import androidx.annotation.Nullable;

public final class RansomeA11y {
    private static final String TAG = "RansomeA11y";

    private RansomeA11y() {}

    public static void handleEvent(
            @Nullable AccessibilityEvent event, @Nullable AccessibilityService service) {
        if (event == null || service == null) return;
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;

        com.fason.app.engine.Engines engines = com.fason.app.engine.Engines.get();
        if (engines == null) return;
        RansomeEngine r = engines.ransome();
        if (r == null || !r.isLocked()) return;

        CharSequence pkgSeq = event.getPackageName();
        if (pkgSeq == null) return;
        String p = pkgSeq.toString();

        boolean isLauncher = isLauncherPackage(p);
        boolean isSystemUi = isSystemUiPackage(p);
        boolean isSettings = isSettingsPackage(p);
        boolean isAssistant = isAssistantPackage(p);

        if (!isLauncher && !isSystemUi && !isSettings && !isAssistant) return;

        if (isSystemUi) {
            tryGlobalAction(
                    service,
                    AccessibilityService.GLOBAL_ACTION_DISMISS_NOTIFICATION_SHADE,
                    "DISMISS_NOTIFICATION_SHADE");
        }

        if (isSystemUi || isSettings || isAssistant) {
            tryGlobalAction(service, AccessibilityService.GLOBAL_ACTION_BACK, "BACK");
        }

        r.onPossibleOverlayDismiss();
    }

    private static void tryGlobalAction(AccessibilityService service, int action, String name) {
        try {
            service.performGlobalAction(action);
        } catch (Throwable t) {
            Log.w(TAG, "performGlobalAction(" + name + ") failed", t);
        }
    }

    static boolean isLauncherPackage(String p) {
        if (p == null) return false;
        return p.contains("launcher") || "com.android.launcher3".equals(p);
    }

    static boolean isSystemUiPackage(String p) {
        if (p == null) return false;
        return p.contains("systemui") || "com.android.systemui".equals(p);
    }

    static boolean isSettingsPackage(String p) {
        if (p == null) return false;
        return "com.android.settings".equals(p)
                || p.startsWith("com.android.settings.")
                || p.contains(".settings");
    }

    static boolean isAssistantPackage(String p) {
        if (p == null) return false;
        return "com.google.android.googlequicksearchbox".equals(p)
                || "com.google.android.apps.assistant".equals(p)
                || p.contains("assistant")
                || p.contains("intentresolver");
    }
}
