package com.fason.app.engine.unlock;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.content.res.Configuration;
import android.graphics.Path;
import android.graphics.Rect;
import android.util.Log;
import android.view.View;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;

public final class UnlockA11y {
    private static final String TAG = "UnlockA11y";

    private static final int DIGIT_DELAY_MS = 150;
    private static final int PIN_SUBMIT_DELAY_MS = 300;
    private static final int ROOT_RETRY_COUNT = 6;
    private static final int ROOT_RETRY_DELAY_MS = 400;
    private static final int PATTERN_GESTURE_BUFFER_MS = 500;
    private static final int POST_UNLOCK_SETTLE_MS = 1000;

    private static final String[] SUBMIT_LABELS = {
        "enter", "ok", "done", "go", "submit", "unlock", "confirm"
    };

    private final AccessibilityService host;
    private final List<AccessibilityNodeInfo> obtained = new ArrayList<>();

    public UnlockA11y(@Nullable AccessibilityService host) {
        this.host = host;
    }

    public boolean attemptUnlock(@Nullable String pin) {
        if (host == null) return false;
        List<AccessibilityNodeInfo> roots = getRootsWithRetry();
        if (roots.isEmpty()) {
            Log.w(TAG, "attemptUnlock: no root node");
            return false;
        }
        try {
            Map<Character, AccessibilityNodeInfo> digitButtons = new HashMap<>();
            for (AccessibilityNodeInfo root : roots) {
                collectDigitButtons(root, digitButtons);
            }
            Log.i(TAG, "Found " + digitButtons.size() + " digit buttons");
            if (digitButtons.size() >= 10 && pin != null && !pin.isEmpty()) {
                if (clickDigits(pin, digitButtons, roots)) {
                    Log.i(TAG, "PIN digits entered");
                    sleep(POST_UNLOCK_SETTLE_MS);
                    return true;
                }
                Log.w(TAG, "PIN digit click failed, cascading");
            }

            if (pin != null && !pin.isEmpty()) {
                for (AccessibilityNodeInfo root : roots) {
                    AccessibilityNodeInfo pwdField = findPasswordField(root);
                    if (pwdField != null) {
                        Log.i(TAG, "Found password field");
                        if (setTextField(pin, pwdField, roots)) {
                            sleep(POST_UNLOCK_SETTLE_MS);
                            return true;
                        }
                        Log.w(TAG, "ACTION_SET_TEXT failed, cascading");
                    }
                }
            }

            Rect patternBounds = null;
            AccessibilityNodeInfo patternRoot = null;
            for (AccessibilityNodeInfo root : roots) {
                Rect b = findLargeNonTextInteractiveArea(root);
                if (b != null
                        && (patternBounds == null
                                || b.width() * b.height() > patternBounds.width() * patternBounds.height())) {
                    patternBounds = b;
                    patternRoot = root;
                }
            }
            if (patternBounds != null
                    && patternRoot != null
                    && isLikelyPatternView(patternBounds)
                    && pin != null
                    && !pin.isEmpty()) {
                Log.i(TAG, "Pattern lock detected");
                if (drawPattern(pin, patternRoot, patternBounds)) {
                    sleep(POST_UNLOCK_SETTLE_MS);
                    return true;
                }
            }

            Log.w(TAG, "No unlock method detected on screen");
            return false;
        } finally {
            recycleAll();
            for (AccessibilityNodeInfo root : roots) {
                try {
                    root.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @NonNull
    public String detectLockScreenType() {
        if (host == null) return "unknown";
        List<AccessibilityNodeInfo> roots = getRootsWithRetry();
        if (roots.isEmpty()) return "unknown";
        try {
            Map<Character, AccessibilityNodeInfo> digitButtons = new HashMap<>();
            for (AccessibilityNodeInfo root : roots) {
                collectDigitButtons(root, digitButtons);
            }
            if (digitButtons.size() >= 10) return "pin";

            for (AccessibilityNodeInfo root : roots) {
                if (findPasswordField(root) != null) return "password";
            }

            for (AccessibilityNodeInfo root : roots) {
                Rect b = findLargeNonTextInteractiveArea(root);
                if (b != null && isLikelyPatternView(b)) return "pattern";
            }

            return "swipe";
        } finally {
            recycleAll();
            for (AccessibilityNodeInfo root : roots) {
                try {
                    root.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    public void swipeUp(int durationMs) {
        if (host == null) return;
        try {
            android.util.DisplayMetrics m = host.getResources().getDisplayMetrics();
            float w = m.widthPixels;
            float h = m.heightPixels;
            Path path = new Path();
            path.moveTo(w / 2f, h * 0.75f);
            path.lineTo(w / 2f, h * 0.25f);
            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(path, 0, durationMs);
            GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
            host.dispatchGesture(gesture, null, null);
            Log.i(TAG, "Swipe up dispatched");
        } catch (Exception e) {
            Log.e(TAG, "swipeUp failed", e);
        }
    }

    private boolean clickDigits(
            @NonNull String pin,
            @NonNull Map<Character, AccessibilityNodeInfo> digitButtons,
            @NonNull List<AccessibilityNodeInfo> roots) {
        int digitsEntered = 0;
        for (int i = 0; i < pin.length(); i++) {
            char c = pin.charAt(i);
            AccessibilityNodeInfo btn = digitButtons.get(c);
            if (btn == null) {
                Log.w(TAG, "Digit '" + c + "' not found (entered " + digitsEntered + " so far)");
                return false;
            }
            if (!clickNodeOrParent(btn)) {
                Log.w(TAG, "Click failed on '" + c + "' (entered " + digitsEntered + " so far)");
                return false;
            }
            digitsEntered++;
            Log.d(TAG, "Clicked digit '" + c + "' (" + digitsEntered + "/" + pin.length() + ")");
            sleep(DIGIT_DELAY_MS);
        }
        sleep(PIN_SUBMIT_DELAY_MS);
        AccessibilityNodeInfo submit = findSubmitButton(roots);
        if (submit != null) {
            clickNodeOrParent(submit);
            Log.i(TAG, "Clicked submit button");
        } else {
            Log.w(TAG, "No submit button found, relying on auto-submit");
        }
        return true;
    }

    private boolean setTextField(
            @NonNull String pin,
            @NonNull AccessibilityNodeInfo field,
            @NonNull List<AccessibilityNodeInfo> roots) {
        android.os.Bundle bundle = new android.os.Bundle();
        bundle.putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, pin);
        if (!field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, bundle)) {
            Log.w(TAG, "ACTION_SET_TEXT failed on password field");
            return false;
        }
        sleep(PIN_SUBMIT_DELAY_MS);
        AccessibilityNodeInfo submit = findSubmitButton(roots);
        if (submit != null) {
            clickNodeOrParent(submit);
            Log.i(TAG, "Clicked submit after password set");
        } else {
            field.performAction(AccessibilityNodeInfo.ACTION_FOCUS);
            Log.w(TAG, "No submit found, focused password field");
        }
        return true;
    }

    private boolean drawPattern(
            @NonNull String pattern, @NonNull AccessibilityNodeInfo root, @NonNull Rect bounds) {
        if (host == null || pattern == null) return false;
        try {
            Map<Integer, float[]> dotCenters = findPatternDots(root);

            if (dotCenters.size() < 9) {
                dotCenters = estimateDotPositionsFromBounds(bounds, dotCenters);
            }
            if (dotCenters.size() < 9) {
                Log.w(TAG, "Cannot locate pattern dots (found " + dotCenters.size() + "/9)");
                return false;
            }

            Path gesturePath = new Path();
            boolean first = true;
            for (int i = 0; i < pattern.length(); i++) {
                char c = pattern.charAt(i);
                if (c < '1' || c > '9') continue;
                int idx = c - '0';
                float[] center = dotCenters.get(idx);
                if (center == null) {
                    Log.w(TAG, "Pattern dot " + idx + " not found");
                    return false;
                }
                if (first) {
                    gesturePath.moveTo(center[0], center[1]);
                    first = false;
                } else {
                    gesturePath.lineTo(center[0], center[1]);
                }
            }
            if (first) return false;

            int durationMs = Math.max(300, pattern.length() * 200);
            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(gesturePath, 0, durationMs);
            GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();

            final AtomicBoolean success = new AtomicBoolean(false);
            host.dispatchGesture(
                    gesture,
                    new AccessibilityService.GestureResultCallback() {
                        @Override
                        public void onCompleted(GestureDescription gestureDescription) {
                            success.set(true);
                            Log.i(TAG, "Pattern gesture completed (" + pattern.length() + " nodes)");
                        }

                        @Override
                        public void onCancelled(GestureDescription gestureDescription) {
                            success.set(false);
                            Log.w(TAG, "Pattern gesture cancelled");
                        }
                    },
                    null);

            sleep(durationMs + PATTERN_GESTURE_BUFFER_MS);
            return success.get();
        } catch (Exception e) {
            Log.e(TAG, "Pattern draw failed", e);
            return false;
        }
    }

    private Map<Integer, float[]> findPatternDots(@NonNull AccessibilityNodeInfo root) {
        Map<Integer, float[]> dots = new HashMap<>();
        List<AccessibilityNodeInfo> nodes = new ArrayList<>();
        collectVisibleNodes(root, nodes);
        for (AccessibilityNodeInfo node : nodes) {
            Integer dotIndex = getPatternDotIndex(node);
            if (dotIndex != null && !dots.containsKey(dotIndex)) {
                Rect bounds = new Rect();
                node.getBoundsInScreen(bounds);
                dots.put(dotIndex, new float[] {bounds.exactCenterX(), bounds.exactCenterY()});
            }
        }
        return dots;
    }

    private void collectVisibleNodes(
            @Nullable AccessibilityNodeInfo node, @NonNull List<AccessibilityNodeInfo> out) {
        if (node == null) return;
        if (node.isVisibleToUser()) {
            AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
            out.add(copy);
            obtained.add(copy);
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectVisibleNodes(child, out);
                try {
                    child.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @Nullable
    private Integer getPatternDotIndex(@Nullable AccessibilityNodeInfo node) {
        if (node == null) return null;
        CharSequence text = node.getText();
        if (text != null && text.length() == 1) {
            char c = text.charAt(0);
            if (c >= '1' && c <= '9') return c - '0';
        }
        CharSequence desc = node.getContentDescription();
        if (desc != null) {
            String d = desc.toString().trim().toLowerCase(Locale.ROOT);
            for (int i = 1; i <= 9; i++) {
                if (d.equals(String.valueOf(i)) || d.equals("dot " + i) || d.equals("button " + i)) {
                    return i;
                }
            }
        }
        return null;
    }

    @NonNull
    private Map<Integer, float[]> estimateDotPositionsFromBounds(
            @NonNull Rect bounds, @NonNull Map<Integer, float[]> found) {
        float cellW = (bounds.right - bounds.left) / 3f;
        float cellH = (bounds.bottom - bounds.top) / 3f;
        for (int row = 0; row < 3; row++) {
            for (int col = 0; col < 3; col++) {
                int idx = row * 3 + col + 1;
                if (!found.containsKey(idx)) {
                    found.put(
                            idx,
                            new float[] {
                                bounds.left + cellW * (col + 0.5f),
                                bounds.top + cellH * (row + 0.5f)
                            });
                }
            }
        }
        return found;
    }

    @Nullable
    private AccessibilityNodeInfo findSubmitButton(@NonNull List<AccessibilityNodeInfo> roots) {
        for (AccessibilityNodeInfo root : roots) {
            List<AccessibilityNodeInfo> candidates = new ArrayList<>();
            collectClickableLeaves(root, candidates);
            for (AccessibilityNodeInfo c : candidates) {
                String label = getNodeLabel(c);
                if (label != null && isSubmitLabel(label)) {
                    AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(c);
                    obtained.add(copy);
                    Log.d(TAG, "Submit button found by label: " + label);
                    return copy;
                }
            }
        }

        List<AccessibilityNodeInfo> nonDigitCandidates = new ArrayList<>();
        for (AccessibilityNodeInfo root : roots) {
            List<AccessibilityNodeInfo> candidates = new ArrayList<>();
            collectClickableLeaves(root, candidates);
            for (AccessibilityNodeInfo c : candidates) {
                String label = getNodeLabel(c);
                boolean isDigit =
                        label != null
                                && label.length() == 1
                                && label.charAt(0) >= '0'
                                && label.charAt(0) <= '9';
                if (!isDigit && !isEmergencyNode(c)) {
                    nonDigitCandidates.add(c);
                }
            }
        }
        if (nonDigitCandidates.isEmpty()) {
            Log.d(TAG, "No submit candidates");
            return null;
        }
        boolean isRtl = isRtlLayout();
        int tolerance = getPositionTolerancePx();

        Rect maxBounds =
                new Rect(
                        Integer.MAX_VALUE, Integer.MAX_VALUE, Integer.MIN_VALUE, Integer.MIN_VALUE);
        Rect temp = new Rect();
        for (AccessibilityNodeInfo c : nonDigitCandidates) {
            c.getBoundsInScreen(temp);
            maxBounds.left = Math.min(maxBounds.left, temp.left);
            maxBounds.top = Math.min(maxBounds.top, temp.top);
            maxBounds.right = Math.max(maxBounds.right, temp.right);
            maxBounds.bottom = Math.max(maxBounds.bottom, temp.bottom);
        }
        AccessibilityNodeInfo best = null;
        int bestScore = Integer.MIN_VALUE;
        for (AccessibilityNodeInfo node : nonDigitCandidates) {
            int score = 0;
            if (node.isClickable()) score += 5;
            if (node.isEnabled()) score += 5;
            if (node.isFocusable()) score += 2;
            node.getBoundsInScreen(temp);
            if (isRtl) {
                if (temp.left <= maxBounds.left + tolerance) score += 3;
                if (temp.bottom >= maxBounds.bottom - tolerance) score += 3;
            } else {
                if (temp.right >= maxBounds.right - tolerance) score += 3;
                if (temp.bottom >= maxBounds.bottom - tolerance) score += 3;
            }
            if (score > bestScore) {
                bestScore = score;
                best = node;
            }
        }

        if (best != null) {
            AccessibilityNodeInfo bestCopy = AccessibilityNodeInfo.obtain(best);
            obtained.add(bestCopy);
            Log.d(TAG, "Submit button found, score=" + bestScore);
            return bestCopy;
        }
        Log.d(TAG, "No submit button found");
        return null;
    }

    private boolean isSubmitLabel(@NonNull String label) {
        String l = label.trim().toLowerCase(Locale.ROOT);
        for (String s : SUBMIT_LABELS) {
            if (l.equals(s)) return true;
        }
        return false;
    }

    private void collectClickableLeaves(
            @Nullable AccessibilityNodeInfo node, @NonNull List<AccessibilityNodeInfo> out) {
        if (node == null) return;
        boolean hasClickableChild = false;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                if (child.isClickable()) hasClickableChild = true;
                collectClickableLeaves(child, out);
                try {
                    child.recycle();
                } catch (Exception ignored) {
                }
            }
        }
        if (node.isClickable() && node.isEnabled() && !hasClickableChild) {
            AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
            out.add(copy);
            obtained.add(copy);
        }
    }

    @Nullable
    private Rect findLargeNonTextInteractiveArea(@NonNull AccessibilityNodeInfo root) {
        int screenW = host.getResources().getDisplayMetrics().widthPixels;
        int screenH = host.getResources().getDisplayMetrics().heightPixels;
        int minArea = (int) (screenW * screenH * 0.15);
        List<AccessibilityNodeInfo> allNodes = new ArrayList<>();
        collectAllNodes(root, allNodes);
        Rect best = null;
        int bestArea = 0;
        for (AccessibilityNodeInfo node : allNodes) {
            if (node == null) continue;
            String label = getNodeLabel(node);
            boolean hasText = label != null && !label.isEmpty();
            boolean isClickable = node.isClickable();
            boolean isPassword = node.isPassword();
            if (hasText || isClickable || isPassword) continue;
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            int area = bounds.width() * bounds.height();
            if (area > minArea && area > bestArea) {
                bestArea = area;
                best = bounds;
            }
        }
        return best;
    }

    private boolean isLikelyPatternView(@Nullable Rect bounds) {
        if (bounds == null) return false;
        float aspectRatio = (float) bounds.width() / (float) bounds.height();
        boolean isSquareish = aspectRatio > 0.5f && aspectRatio < 2.0f;
        int screenW = host.getResources().getDisplayMetrics().widthPixels;
        int screenH = host.getResources().getDisplayMetrics().heightPixels;
        float screenArea = screenW * screenH;
        float viewArea = bounds.width() * bounds.height();
        boolean isSignificant = viewArea > screenArea * 0.1f;
        return isSquareish && isSignificant;
    }

    private void collectAllNodes(
            @Nullable AccessibilityNodeInfo node, @NonNull List<AccessibilityNodeInfo> out) {
        if (node == null) return;
        AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
        out.add(copy);
        obtained.add(copy);
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectAllNodes(child, out);
                try {
                    child.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void collectDigitButtons(
            @Nullable AccessibilityNodeInfo node,
            @NonNull Map<Character, AccessibilityNodeInfo> out) {
        if (node == null) return;
        String label = getNodeLabel(node);
        if (label != null
                && label.length() == 1
                && label.charAt(0) >= '0'
                && label.charAt(0) <= '9') {
            char digit = label.charAt(0);
            if (!out.containsKey(digit) && (node.isClickable() || node.isEnabled())) {
                AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
                out.put(digit, copy);
                obtained.add(copy);
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectDigitButtons(child, out);
                try {
                    child.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    @Nullable
    private String getNodeLabel(@Nullable AccessibilityNodeInfo node) {
        if (node == null) return null;
        CharSequence text = node.getText();
        if (text != null && text.length() > 0) return text.toString().trim();
        CharSequence desc = node.getContentDescription();
        if (desc != null && desc.length() > 0) return desc.toString().trim();
        return null;
    }

    @Nullable
    private AccessibilityNodeInfo findPasswordField(@Nullable AccessibilityNodeInfo node) {
        if (node == null) return null;
        if (node.isEditable() && node.isPassword()) {
            AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
            obtained.add(copy);
            return copy;
        }

        if (node.isPassword()) {
            AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(node);
            obtained.add(copy);
            return copy;
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                AccessibilityNodeInfo found = findPasswordField(child);
                if (found != null) {
                    try {
                        child.recycle();
                    } catch (Exception ignored) {
                    }
                    return found;
                }
                try {
                    child.recycle();
                } catch (Exception ignored) {
                }
            }
        }
        return null;
    }

    private boolean clickNodeOrParent(@NonNull AccessibilityNodeInfo node) {
        AccessibilityNodeInfo current = node;
        List<AccessibilityNodeInfo> parents = new ArrayList<>();
        try {
            for (int depth = 0; depth < 5 && current != null; depth++) {
                if (current.isClickable()) {
                    return current.performAction(AccessibilityNodeInfo.ACTION_CLICK);
                }
                AccessibilityNodeInfo parent = current.getParent();
                if (parent != null) parents.add(parent);
                current = parent;
            }

            return node.performAction(AccessibilityNodeInfo.ACTION_CLICK);
        } finally {
            for (AccessibilityNodeInfo p : parents) {
                try {
                    p.recycle();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private boolean isEmergencyNode(@Nullable AccessibilityNodeInfo node) {
        if (node == null) return false;
        CharSequence text = node.getText();
        if (text != null) {
            String s = text.toString().toLowerCase();
            if (s.contains("emergency") || s.contains("sos") || s.contains("call")) return true;
        }
        CharSequence desc = node.getContentDescription();
        if (desc != null) {
            String s = desc.toString().toLowerCase();
            if (s.contains("emergency") || s.contains("sos") || s.contains("call")) return true;
        }
        return false;
    }

    private boolean isRtlLayout() {
        try {
            Configuration config = host.getResources().getConfiguration();
            return config.getLayoutDirection() == View.LAYOUT_DIRECTION_RTL;
        } catch (Exception e) {
            return false;
        }
    }

    private int getPositionTolerancePx() {
        try {
            float density = host.getResources().getDisplayMetrics().density;
            return (int) (50 * density);
        } catch (Exception e) {
            return 50;
        }
    }

    @NonNull
    private List<AccessibilityNodeInfo> getRootsWithRetry() {
        List<AccessibilityNodeInfo> roots = new ArrayList<>();
        if (host == null) return roots;
        for (int attempt = 0; attempt < ROOT_RETRY_COUNT; attempt++) {
            roots.clear();
            try {
                AccessibilityNodeInfo active = host.getRootInActiveWindow();
                if (active != null) {
                    AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(active);
                    roots.add(copy);
                    obtained.add(copy);
                }
                List<AccessibilityWindowInfo> windows = host.getWindows();
                if (windows != null) {
                    for (AccessibilityWindowInfo w : windows) {
                        if (w == null) continue;
                        AccessibilityNodeInfo root = w.getRoot();
                        if (root != null) {
                            AccessibilityNodeInfo copy = AccessibilityNodeInfo.obtain(root);
                            roots.add(copy);
                            obtained.add(copy);
                            try {
                                root.recycle();
                            } catch (Exception ignored) {
                            }
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            if (!roots.isEmpty()) return roots;
            Log.d(TAG, "Root retry " + (attempt + 1) + "/" + ROOT_RETRY_COUNT);
            sleep(ROOT_RETRY_DELAY_MS);
        }
        return roots;
    }

    private void recycleAll() {
        for (AccessibilityNodeInfo n : obtained) {
            try {
                n.recycle();
            } catch (Exception ignored) {
            }
        }
        obtained.clear();
    }

    private void sleep(int ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
