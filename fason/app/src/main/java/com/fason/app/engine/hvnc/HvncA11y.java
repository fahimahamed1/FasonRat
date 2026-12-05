package com.fason.app.engine.hvnc;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.GestureDescription;
import android.graphics.Path;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import com.fason.app.accessibility.FasonAccessibilityService;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;

public final class HvncA11y {
    private static final String TAG = "HvncA11y";
    private static final int MAX_TREE_DEPTH = 40;
    private static final long AUTO_ACCEPT_TIMEOUT_MS = 45_000;
    private static final int STABILIZE_DELAY_MS = 300;
    private static final int STABILIZE_DELAY_LIST_MS = 350;
    private static final int WAIT_GESTURE_DELAY_MS = 500;
    private static final int MAX_RETRIES_PER_STATE = 100;

    private static final Object stateLock = new Object();
    private static volatile boolean autoAcceptActive = false;
    private static volatile long autoAcceptTimestamp = 0;
    private static volatile int retryCount = 0;

    private enum State {
        IDLE,
        SELECT_SCOPE,
        CLICK_POSITIVE,
        PENDING_GESTURE,
        DONE
    }

    private static volatile State state = State.IDLE;

    private enum OemType {
        AOSP,
        MIUI,
        ONE_UI,
        EMUI,
        COLOR_OS,
        FUNTOUCH,
        FLYME
    }

    private static volatile OemType cachedOem = null;
    private static volatile String cachedPositiveId = null;

    private static volatile HvncEngine engine;
    private static volatile HvncA11y instance;
    private final HandlerThread workerThread;
    private final Handler workerHandler;
    private final Runnable processRunnable = this::processStateMachine;

    private static volatile HandlerThread gestureCbThread;
    private static volatile Handler gestureCbHandler;

    private static synchronized Handler ensureGestureCbHandler() {
        if (gestureCbHandler == null) {
            gestureCbThread = new HandlerThread("HvncA11y-Gesture");
            gestureCbThread.start();
            gestureCbHandler = new Handler(gestureCbThread.getLooper());
        }
        return gestureCbHandler;
    }

    private static void shutdownGestureCbThread() {
        if (gestureCbThread != null) {
            gestureCbThread.quitSafely();
            gestureCbThread = null;
            gestureCbHandler = null;
        }
    }

    private static volatile boolean connected = false;
    private static volatile FasonAccessibilityService host;

    private static final Set<String> CONSENT_PACKAGES;

    static {
        Set<String> s = new HashSet<>();
        s.add("com.android.systemui");
        s.add("com.google.android.permissioncontroller");
        s.add("android");
        s.add("com.android.permissioncontroller");
        s.add("com.samsung.android.permissioncontroller");
        s.add("com.samsung.android.permission");
        s.add("com.miui.securitycenter");
        s.add("com.lbe.security.miui");
        s.add("com.miui.permission");
        s.add("com.xiaomi.permission");
        s.add("com.huawei.systemmanager");
        s.add("com.huawei.permissionmanager");
        s.add("com.hihonor.systemmanager");
        s.add("com.hihonor.permissionmanager");
        s.add("com.coloros.safecenter");
        s.add("com.coloros.permissionmanager");
        s.add("com.oppo.permissionmanager");
        s.add("com.vivo.permissionmanager");
        s.add("com.iqoo.permissionmanager");
        s.add("com.meizu.flyme.permission");
        s.add("com.meizu.security");
        s.add("com.zui.permission");
        s.add("com.transsion.permissionmanager");
        s.add("com.asus.permissionmanager");
        s.add("com.oneplus.security");
        s.add("com.lenovo.security");
        CONSENT_PACKAGES = Collections.unmodifiableSet(s);
    }

    private static final Set<String> POSITIVE_VIEW_IDS =
            new HashSet<>(
                    Arrays.asList(
                            "android:id/button1",
                            "android:id/positiveButton",
                            "com.android.permissioncontroller:id/permission_allow_button",
                            "com.android.permissioncontroller:id/permission_allow_foreground_only_button",
                            "com.android.permissioncontroller:id/permission_allow_one_time_button",
                            "com.android.permissioncontroller:id/btn_start_now"));

    private static final Set<String> NEGATIVE_VIEW_IDS =
            new HashSet<>(
                    Arrays.asList(
                            "android:id/button2",
                            "android:id/button3",
                            "android:id/negativeButton",
                            "com.android.permissioncontroller:id/permission_deny_button",
                            "com.android.permissioncontroller:id/permission_deny_and_dont_ask_again_button",
                            "com.android.permissioncontroller:id/btn_deny",
                            "com.android.permissioncontroller:id/btn_cancel"));

    private static final Set<String> POSITIVE_KEYWORDS = new HashSet<>();

    static {
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "start now",
                "start sharing",
                "start",
                "allow",
                "allow once",
                "allow only while using",
                "accept",
                "ok",
                "continue",
                "grant",
                "agree",
                "yes",
                "confirm",
                "proceed",
                "begin");
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "开始",
                "允许",
                "立即开始",
                "继续",
                "同意",
                "确认",
                "授予权限",
                "開始",
                "允許",
                "繼續",
                "同意");
        Collections.addAll(POSITIVE_KEYWORDS, "시작", "허용", "계속", "동의", "확인");
        Collections.addAll(POSITIVE_KEYWORDS, "開始", "許可", "続行", "同意", "OK");
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "iniciar",
                "permitir",
                "aceptar",
                "continuar",
                "conceder",
                "empezar");
        Collections.addAll(
                POSITIVE_KEYWORDS, "iniciar", "permitir", "aceitar", "continuar", "conceder");
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "starten",
                "zulassen",
                "akzeptieren",
                "fortfahren",
                "erlauben",
                "zustimmen");
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "démarrer",
                "autoriser",
                "accepter",
                "continuer",
                "accorder",
                "commencer");
        Collections.addAll(
                POSITIVE_KEYWORDS, "начать", "разрешить", "принять", "продолжить", "подтвердить");
        Collections.addAll(POSITIVE_KEYWORDS, "بدء", "سماح", "قبول", "متابعة", "موافقة", "السماح");
        Collections.addAll(
                POSITIVE_KEYWORDS, "başlat", "izin ver", "kabul et", "devam", "onayla", "başla");
        Collections.addAll(
                POSITIVE_KEYWORDS,
                "शुरू करें",
                "अनुमति दें",
                "स्वीकार करें",
                "जारी रखें",
                "स्वीकृत");
        Collections.addAll(
                POSITIVE_KEYWORDS, "avvia", "consenti", "accetta", "continua", "concedi", "inizia");
        Collections.addAll(
                POSITIVE_KEYWORDS, "starten", "toestaan", "accepteren", "doorgaan", "verlenen");
        Collections.addAll(
                POSITIVE_KEYWORDS, "rozpocznij", "zezwalaj", "akceptuj", "kontynuuj", "zezwól");
        Collections.addAll(
                POSITIVE_KEYWORDS, "starta", "tillåt", "acceptera", "fortsätt", "godkänn");
        Collections.addAll(
                POSITIVE_KEYWORDS, "bắt đầu", "cho phép", "chấp nhận", "tiếp tục", "đồng ý");
        Collections.addAll(POSITIVE_KEYWORDS, "เริ่ม", "อนุญาต", "ยอมรับ", "ดำเนินการต่อ", "ตกลง");
        Collections.addAll(POSITIVE_KEYWORDS, "mulai", "izinkan", "terima", "lanjutkan", "setuju");
        Collections.addAll(POSITIVE_KEYWORDS, "mula", "benarkan", "terima", "teruskan", "setuju");
        Collections.addAll(POSITIVE_KEYWORDS, "شروع", "اجازه دادن", "قبول", "ادامه", "تایید");
        Collections.addAll(POSITIVE_KEYWORDS, "התחל", "אפשר", "קבל", "המשך", "אישור");
        Collections.addAll(
                POSITIVE_KEYWORDS, "έναρξη", "να επιτραπεί", "αποδοχή", "συνέχεια", "επιβεβαίωση");
        Collections.addAll(
                POSITIVE_KEYWORDS, "spustit", "povolit", "přijmout", "pokračovat", "souhlasit");
        Collections.addAll(POSITIVE_KEYWORDS, "porni", "permite", "accepta", "continua", "acorda");
        Collections.addAll(
                POSITIVE_KEYWORDS, "indítás", "engedélyezés", "elfogad", "folytatás", "kezdés");
        Collections.addAll(POSITIVE_KEYWORDS, "aloita", "salli", "hyväksy", "jatka", "myönnä");
        Collections.addAll(POSITIVE_KEYWORDS, "start", "tillad", "accepter", "fortsæt", "giv");
        Collections.addAll(POSITIVE_KEYWORDS, "start", "tillat", "godta", "fortsett", "gi");
        Collections.addAll(
                POSITIVE_KEYWORDS, "почати", "дозволити", "прийняти", "продовжити", "підтвердити");
        Collections.addAll(POSITIVE_KEYWORDS, "শুরু", "অনুমতি দিন", "গ্রহণ করুন", "চালিয়ে যান");
    }

    private static final Set<String> NEGATIVE_KEYWORDS = new HashSet<>();

    static {
        Collections.addAll(
                NEGATIVE_KEYWORDS,
                "cancel",
                "deny",
                "don't allow",
                "do not allow",
                "reject",
                "dismiss",
                "deny anyway",
                "don't ask again",
                "never",
                "stop",
                "close",
                "hide",
                "don't start",
                "do not start",
                "never start",
                "stop sharing",
                "stop casting",
                "stop recording");
        Collections.addAll(NEGATIVE_KEYWORDS, "取消", "拒绝", "不允许", "停止", "关闭", "隱藏", "拒絕", "不允許");
        Collections.addAll(NEGATIVE_KEYWORDS, "취소", "거부", "허용 안 함", "아니오");
        Collections.addAll(NEGATIVE_KEYWORDS, "キャンセル", "拒否", "許可しない", "いいえ");
        Collections.addAll(NEGATIVE_KEYWORDS, "cancelar", "denegar", "rechazar", "no permitir");
        Collections.addAll(NEGATIVE_KEYWORDS, "no");
        Collections.addAll(NEGATIVE_KEYWORDS, "cancelar", "negar", "recusar", "não permitir");
        Collections.addAll(NEGATIVE_KEYWORDS, "abbrechen", "ablehnen", "verweigern", "nein");
        Collections.addAll(NEGATIVE_KEYWORDS, "annuler", "refuser", "rejeter", "non");
        Collections.addAll(NEGATIVE_KEYWORDS, "отмена", "отклонить", "запретить", "нет");
        Collections.addAll(NEGATIVE_KEYWORDS, "إلغاء", "رفض", "غير مسموح", "لا");
    }

    private static final Pattern[] NEGATIVE_SHORT_PATTERNS;

    static {
        List<Pattern> pats = new ArrayList<>();
        for (String neg : NEGATIVE_KEYWORDS) {
            String n = neg.toLowerCase(Locale.ROOT);
            if (n.length() <= 4) {
                try {
                    pats.add(
                            Pattern.compile(
                                    "\\b" + Pattern.quote(n) + "\\b",
                                    Pattern.UNICODE_CHARACTER_CLASS));
                } catch (Exception ignored) {
                }
            }
        }
        NEGATIVE_SHORT_PATTERNS = pats.toArray(new Pattern[0]);
    }

    private static final String[] NEGATIVE_LONG_KEYWORDS;

    static {
        List<String> lng = new ArrayList<>();
        for (String neg : NEGATIVE_KEYWORDS) {
            if (neg.toLowerCase(Locale.ROOT).length() > 4) lng.add(neg.toLowerCase(Locale.ROOT));
        }
        NEGATIVE_LONG_KEYWORDS = lng.toArray(new String[0]);
    }

    private HvncA11y() {
        workerThread = new HandlerThread("hvnc-a11y");
        workerThread.start();
        workerHandler = new Handler(workerThread.getLooper());
    }

    public static void attach(HvncEngine eng) {
        if (instance != null) instance.shutdown();
        engine = eng;
        instance = new HvncA11y();
        detectOem();
        if (host == null) {
            FasonAccessibilityService h = FasonAccessibilityService.getInstance();
            if (h != null) {
                host = h;
                connected = true;
            }
        }
    }

    public static void detach() {
        if (instance != null) {
            instance.reset("host destroyed");
            instance.shutdown();
        }
        instance = null;
        shutdownGestureCbThread();
    }

    public static void onHostConnected(FasonAccessibilityService h) {
        host = h;
        connected = true;
        Log.i(TAG, "HVNC helper attached (SDK=" + Build.VERSION.SDK_INT + ")");
    }

    public static void onHostDisconnected() {
        if (connected) resetStatic("host destroyed");
        connected = false;
        host = null;
        shutdownGestureCbThread();
    }

    private void shutdown() {
        workerHandler.removeCallbacksAndMessages(null);
        workerThread.quitSafely();
    }

    public static void onAccessibilityEvent(AccessibilityEvent event, HvncEngine eng) {
        engine = eng;
        HvncA11y inst = instance;
        if (inst == null || event == null || !autoAcceptActive) return;
        if (host == null) {
            FasonAccessibilityService h = FasonAccessibilityService.getInstance();
            if (h != null) {
                host = h;
                connected = true;
            }
        }
        if (!connected || host == null) return;
        if (System.currentTimeMillis() - autoAcceptTimestamp > getAdaptiveTimeout()) {
            inst.reset("timed out");
            notifyFailure("timeout");
            return;
        }
        int type = event.getEventType();
        if (type != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                && type != AccessibilityEvent.TYPE_WINDOW_CONTENT_CHANGED) return;
        inst.workerHandler.removeCallbacks(inst.processRunnable);
        inst.workerHandler.postDelayed(inst.processRunnable, STABILIZE_DELAY_MS);
    }

    private static long getAdaptiveTimeout() {
        OemType oem = detectOem();
        switch (oem) {
            case MIUI:
                return 60_000;
            case EMUI:
                return 50_000;
            default:
                return AUTO_ACCEPT_TIMEOUT_MS;
        }
    }

    private static OemType detectOem() {
        if (cachedOem != null) return cachedOem;
        String manufacturer =
                Build.MANUFACTURER != null ? Build.MANUFACTURER.toLowerCase(Locale.ROOT) : "";
        OemType oem;
        if (manufacturer.contains("xiaomi") || manufacturer.contains("redmi")) {
            oem = OemType.MIUI;
        } else if (manufacturer.contains("samsung")) {
            oem = OemType.ONE_UI;
        } else if (manufacturer.contains("huawei") || manufacturer.contains("honor")) {
            oem = OemType.EMUI;
        } else if (manufacturer.contains("oppo") || manufacturer.contains("realme")) {
            oem = OemType.COLOR_OS;
        } else if (manufacturer.contains("vivo") || manufacturer.contains("iqoo")) {
            oem = OemType.FUNTOUCH;
        } else if (manufacturer.contains("meizu")) {
            oem = OemType.FLYME;
        } else {
            oem = OemType.AOSP;
        }
        cachedOem = oem;
        return oem;
    }

    private boolean isTwoStepDialog() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.UPSIDE_DOWN_CAKE) return false;
        OemType oem = detectOem();
        return oem == OemType.AOSP || oem == OemType.ONE_UI;
    }

    private void processStateMachine() {
        if (!autoAcceptActive) return;
        State currentState;
        synchronized (stateLock) {
            if (state == State.DONE) return;
            currentState = state;
            if (retryCount >= MAX_RETRIES_PER_STATE) {
                Log.w(TAG, "Max retries (" + MAX_RETRIES_PER_STATE + ") in state " + currentState);
                resetStatic("max_retries_in_" + currentState);
                notifyFailure("max_retries");
                return;
            }
            retryCount++;
        }

        AccessibilityNodeInfo root = findConsentDialogRoot();
        if (!autoAcceptActive) {
            recycleQuietly(root);
            return;
        }
        if (root == null) {
            if (currentState == State.PENDING_GESTURE) {
                Log.i(TAG, "Dialog dismissed after gesture, reporting success");
                synchronized (stateLock) {
                    state = State.DONE;
                    autoAcceptActive = false;
                }
                notifySuccess();
                return;
            }
            scheduleRetry();
            return;
        }

        try {
            switch (currentState) {
                case IDLE:
                case SELECT_SCOPE:
                    handleSelectScopeOrClick(root);
                    break;
                case CLICK_POSITIVE:
                    handleClickPositive(root);
                    break;
                case PENDING_GESTURE:
                    Log.w(
                            TAG,
                            "Dialog still present after gesture, gesture likely failed, retrying");
                    synchronized (stateLock) {
                        state = State.CLICK_POSITIVE;
                        retryCount = 0;
                    }
                    handleClickPositive(root);
                    break;
                default:
                    break;
            }
        } finally {
            recycleQuietly(root);
        }
    }

    private void handleSelectScopeOrClick(AccessibilityNodeInfo root) {
        AccessibilityNodeInfo scopeList = findScopeList(root, 0);
        if (scopeList != null) {
            Log.i(TAG, "Scope selector found, picking most permissive");
            List<AccessibilityNodeInfo> items = new ArrayList<>();
            collectSelectableItems(scopeList, items, 0);
            recycleQuietly(scopeList);
            if (items.size() >= 2) {
                AccessibilityNodeInfo best = findBestScopeOption(items);
                if (best != null) {
                    int scopeResult = clickNode(best);
                    Log.i(
                            TAG,
                            "Scope option clicked: "
                                    + getNodeText(best)
                                    + " (result="
                                    + scopeResult
                                    + ")");
                    recycleQuietly(best);
                }
                for (AccessibilityNodeInfo item : items) recycleQuietly(item);
                synchronized (stateLock) {
                    state = State.CLICK_POSITIVE;
                    retryCount = 0;
                }
                scheduleRetry();
                return;
            }
            for (AccessibilityNodeInfo item : items) recycleQuietly(item);
        }
        synchronized (stateLock) {
            state = State.CLICK_POSITIVE;
            retryCount = 0;
        }
        handleClickPositive(root);
    }

    private void handleClickPositive(AccessibilityNodeInfo root) {
        AccessibilityNodeInfo button = findPositiveButton(root);
        if (button == null) {
            Log.w(TAG, "No positive button found, retrying");
            scheduleRetry();
            return;
        }
        String desc = describeNode(button);
        Log.i(TAG, "Clicking positive button: " + desc);
        int result = clickNode(button);
        if (result == CLICK_SUCCEEDED && state == State.CLICK_POSITIVE) {
            cacheButtonIds(button);
        }
        recycleQuietly(button);
        if (result == CLICK_SUCCEEDED) {
            synchronized (stateLock) {
                state = State.DONE;
                autoAcceptActive = false;
            }
            notifySuccess();
        } else if (result == CLICK_PENDING) {
            Log.i(TAG, "Gesture dispatched, waiting to verify");
            synchronized (stateLock) {
                state = State.PENDING_GESTURE;
                retryCount = 0;
            }
            scheduleRetry(WAIT_GESTURE_DELAY_MS);
        } else {
            Log.w(TAG, "Click failed (ACTION_CLICK + gesture both failed), retrying");
            scheduleRetry();
        }
    }

    private void cacheButtonIds(AccessibilityNodeInfo clicked) {
        String id = getViewIdResourceName(clicked);
        if (id != null) {
            cachedPositiveId = id;
        }
    }

    private String getViewIdResourceName(AccessibilityNodeInfo node) {
        if (node == null) return null;
        try {
            return node.getViewIdResourceName();
        } catch (Exception ignored) {
            return null;
        }
    }

    private AccessibilityNodeInfo findPositiveButton(AccessibilityNodeInfo root) {
        List<AccessibilityNodeInfo> candidates = new ArrayList<>();
        collectClickableCandidates(root, candidates, 0);
        if (candidates.isEmpty()) return null;

        if (cachedPositiveId != null) {
            for (AccessibilityNodeInfo c : candidates) {
                if (cachedPositiveId.equals(getViewIdResourceName(c))) {
                    Log.i(TAG, "Strategy 0 (cached ID) matched: " + describeNode(c));
                    cleanupCandidates(candidates, c);
                    return c;
                }
            }
        }

        AccessibilityNodeInfo byId = findByViewId(candidates, POSITIVE_VIEW_IDS, NEGATIVE_VIEW_IDS);
        if (byId != null) {
            Log.i(TAG, "Strategy 1 (view ID) matched: " + describeNode(byId));
            cleanupCandidates(candidates, byId);
            return byId;
        }

        AccessibilityNodeInfo byText = findByLocalizedText(candidates);
        if (byText != null) {
            Log.i(TAG, "Strategy 2 (text) matched: " + describeNode(byText));
            cleanupCandidates(candidates, byText);
            return byText;
        }

        AccessibilityNodeInfo byPosition = findByRomAwarePosition(candidates);
        if (byPosition != null) {
            Log.i(TAG, "Strategy 3 (position) matched: " + describeNode(byPosition));
            cleanupCandidates(candidates, byPosition);
            return byPosition;
        }

        for (AccessibilityNodeInfo c : candidates) recycleQuietly(c);
        return null;
    }

    private AccessibilityNodeInfo findByViewId(
            List<AccessibilityNodeInfo> candidates,
            Set<String> positiveIds,
            Set<String> negativeIds) {
        AccessibilityNodeInfo match = null;
        for (AccessibilityNodeInfo node : candidates) {
            String viewId = node.getViewIdResourceName();
            if (viewId == null) continue;
            if (negativeIds.contains(viewId)) continue;
            if (positiveIds.contains(viewId)) {
                if (match != null) recycleQuietly(match);
                match = AccessibilityNodeInfo.obtain(node);
            }
        }
        return match;
    }

    private AccessibilityNodeInfo findByLocalizedText(List<AccessibilityNodeInfo> candidates) {
        AccessibilityNodeInfo match = null;
        int bestScore = 0;
        for (AccessibilityNodeInfo node : candidates) {
            String text = getNodeText(node).toLowerCase(Locale.ROOT).trim();
            if (text.isEmpty()) continue;
            if (isNegativeMatch(text)) continue;
            int score = 0;
            for (String pos : POSITIVE_KEYWORDS) {
                String posLower = pos.toLowerCase(Locale.ROOT);
                if (text.equals(posLower)) {
                    score = 100;
                    break;
                } else if (text.startsWith(posLower)) {
                    score = Math.max(score, 80);
                } else if (text.contains(posLower)) {
                    score = Math.max(score, 60);
                }
            }
            if (score > bestScore) {
                bestScore = score;
                if (match != null) recycleQuietly(match);
                match = AccessibilityNodeInfo.obtain(node);
            }
        }
        return match;
    }

    private AccessibilityNodeInfo findByRomAwarePosition(List<AccessibilityNodeInfo> candidates) {
        if (candidates.isEmpty()) return null;
        Rect maxBounds = new Rect();
        maxBounds.left = Integer.MAX_VALUE;
        maxBounds.top = Integer.MAX_VALUE;
        maxBounds.right = Integer.MIN_VALUE;
        maxBounds.bottom = Integer.MIN_VALUE;
        Rect temp = new Rect();
        for (AccessibilityNodeInfo c : candidates) {
            c.getBoundsInScreen(temp);
            maxBounds.left = Math.min(maxBounds.left, temp.left);
            maxBounds.top = Math.min(maxBounds.top, temp.top);
            maxBounds.right = Math.max(maxBounds.right, temp.right);
            maxBounds.bottom = Math.max(maxBounds.bottom, temp.bottom);
        }
        int tolerance = getPositionTolerancePx();

        List<AccessibilityNodeInfo> filtered = new ArrayList<>();
        for (AccessibilityNodeInfo node : candidates) {
            String text = getNodeText(node).toLowerCase(Locale.ROOT).trim();
            if (!isNegativeMatch(text)) filtered.add(node);
        }
        if (filtered.isEmpty()) {
            return null;
        }

        AccessibilityNodeInfo best = null;
        int bestScore = Integer.MIN_VALUE;
        boolean isRtl = isRtlLayout();

        for (AccessibilityNodeInfo node : filtered) {
            int score = 0;
            CharSequence cls = node.getClassName();
            if (cls != null) {
                String clsStr = cls.toString();
                if (clsStr.contains("Button") || clsStr.contains("MaterialButton")) score += 10;
            }
            if (node.isClickable()) score += 5;
            if (node.isEnabled()) score += 5;
            if (node.isFocusable()) score += 2;
            node.getBoundsInScreen(temp);

            if (isRtl) {
                if (temp.left <= maxBounds.left + tolerance) score += 5;
            } else {
                if (temp.right >= maxBounds.right - tolerance) score += 5;
            }
            if (score > bestScore) {
                bestScore = score;
                if (best != null) recycleQuietly(best);
                best = AccessibilityNodeInfo.obtain(node);
            }
        }
        return best;
    }

    private AccessibilityNodeInfo findScopeList(AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return null;
        if (node.getCollectionInfo() != null) {
            int clickable = 0;
            for (int i = 0; i < node.getChildCount(); i++) {
                AccessibilityNodeInfo child = node.getChild(i);
                if (child != null) {
                    if (child.isClickable() && child.isEnabled()) clickable++;
                    recycleQuietly(child);
                    if (clickable >= 2) return AccessibilityNodeInfo.obtain(node);
                }
            }
        }
        CharSequence cls = node.getClassName();
        if (cls != null) {
            String s = cls.toString();
            if (s.contains("Spinner")
                    || s.contains("ListView")
                    || s.contains("RecyclerView")
                    || s.contains("RadioGroup")) {
                int clickable = 0;
                for (int i = 0; i < node.getChildCount(); i++) {
                    AccessibilityNodeInfo child = node.getChild(i);
                    if (child != null) {
                        if (child.isClickable() && child.isEnabled()) clickable++;
                        recycleQuietly(child);
                        if (clickable >= 2) return AccessibilityNodeInfo.obtain(node);
                    }
                }
            }
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                AccessibilityNodeInfo found = findScopeList(child, depth + 1);
                if (found != null) {
                    recycleQuietly(child);
                    return found;
                }
                recycleQuietly(child);
            }
        }
        return null;
    }

    private AccessibilityNodeInfo findBestScopeOption(List<AccessibilityNodeInfo> items) {
        AccessibilityNodeInfo match = null;
        int bestScore = 0;
        for (AccessibilityNodeInfo item : items) {
            String text = getNodeText(item).toLowerCase(Locale.ROOT).trim();
            if (text.isEmpty()) continue;
            if (isNegativeMatch(text)) continue;
            int score = 0;
            for (String pos : POSITIVE_KEYWORDS) {
                String posLower = pos.toLowerCase(Locale.ROOT);
                if (text.equals(posLower)) {
                    score = 100;
                    break;
                } else if (text.contains(posLower)) {
                    score = Math.max(score, 60);
                }
            }
            if (score > bestScore) {
                bestScore = score;
                if (match != null) recycleQuietly(match);
                match = AccessibilityNodeInfo.obtain(item);
            }
        }
        return match;
    }

    private static final int CLICK_FAILED = 0;
    private static final int CLICK_SUCCEEDED = 1;
    private static final int CLICK_PENDING = 2;

    private int clickNode(AccessibilityNodeInfo node) {
        if (node == null) return CLICK_FAILED;
        try {
            if (node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return CLICK_SUCCEEDED;
        } catch (Exception e) {
            Log.w(TAG, "ACTION_CLICK threw", e);
        }
        final FasonAccessibilityService h = host;
        if (h == null) return CLICK_FAILED;
        try {
            Rect bounds = new Rect();
            node.getBoundsInScreen(bounds);
            Path path = new Path();
            path.moveTo(bounds.centerX(), bounds.centerY());
            GestureDescription.StrokeDescription stroke =
                    new GestureDescription.StrokeDescription(path, 0, 50);
            GestureDescription gesture = new GestureDescription.Builder().addStroke(stroke).build();
            Handler cbHandler = ensureGestureCbHandler();
            if (cbHandler == null) return CLICK_FAILED;
            h.dispatchGesture(
                    gesture,
                    new AccessibilityService.GestureResultCallback() {
                        @Override
                        public void onCompleted(GestureDescription gesture) {
                            Log.i(TAG, "Gesture completed");
                        }

                        @Override
                        public void onCancelled(GestureDescription gesture) {
                            Log.w(TAG, "Gesture cancelled");
                        }
                    },
                    cbHandler);
            return CLICK_PENDING;
        } catch (Exception e) {
            Log.w(TAG, "Gesture fallback failed", e);
            return CLICK_FAILED;
        }
    }

    private AccessibilityNodeInfo findConsentDialogRoot() {
        FasonAccessibilityService h = host;
        if (h == null) return null;
        List<AccessibilityWindowInfo> windows = h.getWindows();
        if (windows == null || windows.isEmpty()) {
            AccessibilityNodeInfo root = h.getRootInActiveWindow();
            if (root != null && isConsentDialog(null, root)) return root;
            recycleQuietly(root);
            return null;
        }
        List<AccessibilityWindowInfo> sorted = new ArrayList<>(windows);
        Collections.sort(sorted, (a, b) -> Integer.compare(b.getLayer(), a.getLayer()));
        for (int wi = 0; wi < sorted.size(); wi++) {
            AccessibilityWindowInfo window = sorted.get(wi);
            AccessibilityNodeInfo root = window.getRoot();
            if (root == null) {
                try {
                    window.recycle();
                } catch (Exception ignored) {
                }
                continue;
            }
            if (isConsentDialog(window, root)) {
                for (int wj = wi + 1; wj < sorted.size(); wj++) {
                    try {
                        sorted.get(wj).recycle();
                    } catch (Exception ignored) {
                    }
                }
                try {
                    window.recycle();
                } catch (Exception ignored) {
                }
                return root;
            }
            recycleQuietly(root);
            try {
                window.recycle();
            } catch (Exception ignored) {
            }
        }
        return null;
    }

    private boolean isConsentDialog(AccessibilityWindowInfo window, AccessibilityNodeInfo root) {
        if (root == null) return false;
        if (window != null) {
            int type = window.getType();
            boolean allowed =
                    type == AccessibilityWindowInfo.TYPE_APPLICATION
                            || type == AccessibilityWindowInfo.TYPE_SYSTEM;
            if (!allowed) return false;
        }
        CharSequence pkgSeq = root.getPackageName();
        if (pkgSeq == null) return false;
        String pkg = pkgSeq.toString();
        if (!CONSENT_PACKAGES.contains(pkg)) return false;
        if (!hasClickableNode(root, 0)) return false;
        if (!hasTextNode(root, 0)) return false;
        if (!hasMediaProjectionKeyword(root, 0) && !hasConsentSignature(root)) return false;
        return true;
    }

    private boolean hasConsentSignature(AccessibilityNodeInfo root) {
        if (root == null) return false;
        int[] c = countNodeTypes(root);
        return (c[0] >= 2 && c[0] <= 4) && c[1] == 0 && c[2] <= 1 && c[3] == 0 && c[4] >= 2;
    }

    private int[] countNodeTypes(AccessibilityNodeInfo node) {
        int[] c = new int[5];
        countNodeTypesInternal(node, c);
        return c;
    }

    private void countNodeTypesInternal(AccessibilityNodeInfo node, int[] c) {
        if (node == null) return;
        CharSequence cls = node.getClassName();
        if (cls != null) {
            String s = cls.toString();
            if (s.contains("EditText")) c[1]++;
            else if (s.contains("CheckBox")) c[2]++;
            else if (s.contains("Switch")) c[3]++;
        }
        if (node.getText() != null && node.getText().length() > 0) c[4]++;
        boolean hasClickableChild = false;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                if (child.isClickable()) hasClickableChild = true;
                countNodeTypesInternal(child, c);
                recycleQuietly(child);
            }
        }
        if (node.isClickable() && node.isEnabled() && !hasClickableChild) c[0]++;
    }

    private boolean hasClickableNode(AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return false;
        if (node.isClickable() && node.isEnabled() && node.isVisibleToUser()) return true;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                if (hasClickableNode(child, depth + 1)) {
                    recycleQuietly(child);
                    return true;
                }
                recycleQuietly(child);
            }
        }
        return false;
    }

    private boolean hasTextNode(AccessibilityNodeInfo node, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return false;
        if (node.getText() != null && node.getText().length() > 0) return true;
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                if (hasTextNode(child, depth + 1)) {
                    recycleQuietly(child);
                    return true;
                }
                recycleQuietly(child);
            }
        }
        return false;
    }

    private boolean hasMediaProjectionKeyword(AccessibilityNodeInfo node, int depth) {
        StringBuilder allText = new StringBuilder();
        collectText(node, allText, depth);
        if (allText.length() == 0) return false;
        String text = allText.toString().toLowerCase(Locale.ROOT);
        int categories = 0;
        if (text.contains("screen")
                || text.contains("pantalla")
                || text.contains("écran")
                || text.contains("экран")
                || text.contains("شاشة")
                || text.contains("ekran")
                || text.contains("bildschirm")
                || text.contains("屏幕")
                || text.contains("螢幕")
                || text.contains("화면")
                || text.contains("画面")
                || text.contains("स्क्रीन")) categories++;
        if (text.contains("capture")
                || text.contains("captura")
                || text.contains("захват")
                || text.contains("التقاط")
                || text.contains("yakalama")
                || text.contains("aufzeichnen")
                || text.contains("record")
                || text.contains("录制")
                || text.contains("錄製")
                || text.contains("錄屏")
                || text.contains("录屏")
                || text.contains("截屏")
                || text.contains("캡처")
                || text.contains("녹화")
                || text.contains("キャプチャ")
                || text.contains("録画")) categories++;
        if (text.contains("project")
                || text.contains("cast")
                || text.contains("mirror")
                || text.contains("proyectar")
                || text.contains("projeter")
                || text.contains("проекция")
                || text.contains("عرض")
                || text.contains("yansıtma")
                || text.contains("projizieren")
                || text.contains("投射")
                || text.contains("投屏")
                || text.contains("投影")
                || text.contains("투영")
                || text.contains("미러링")) categories++;
        if (text.contains("share")
                || text.contains("compartir")
                || text.contains("partager")
                || text.contains("مشاركة")
                || text.contains("paylaş")
                || text.contains("teilen")
                || text.contains("共享")
                || text.contains("공유")
                || text.contains("共有")
                || text.contains("साझा")) categories++;
        return categories >= 2;
    }

    private void collectText(AccessibilityNodeInfo node, StringBuilder out, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return;
        CharSequence text = node.getText();
        if (text != null && text.length() > 0) {
            out.append(text).append(' ');
        }
        CharSequence cd = node.getContentDescription();
        if (cd != null && cd.length() > 0) {
            out.append(cd).append(' ');
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectText(child, out, depth + 1);
                recycleQuietly(child);
            }
        }
    }

    private boolean isNegativeMatch(String text) {
        if (text == null || text.isEmpty()) return false;
        for (String neg : NEGATIVE_LONG_KEYWORDS) {
            if (text.contains(neg)) return true;
        }
        for (Pattern p : NEGATIVE_SHORT_PATTERNS) {
            if (p.matcher(text).find()) return true;
        }
        return false;
    }

    private void collectClickableCandidates(
            AccessibilityNodeInfo node, List<AccessibilityNodeInfo> out, int depth) {
        if (node == null || depth > MAX_TREE_DEPTH) return;
        if (node.isClickable() && node.isEnabled()) {
            out.add(AccessibilityNodeInfo.obtain(node));
        }
        for (int i = 0; i < node.getChildCount(); i++) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child != null) {
                collectClickableCandidates(child, out, depth + 1);
                recycleQuietly(child);
            }
        }
    }

    private void collectSelectableItems(
            AccessibilityNodeInfo container, List<AccessibilityNodeInfo> out, int depth) {
        if (container == null || depth > MAX_TREE_DEPTH) return;
        for (int i = 0; i < container.getChildCount(); i++) {
            AccessibilityNodeInfo child = container.getChild(i);
            if (child == null) continue;
            if (child.isClickable() && child.isEnabled()) {
                out.add(AccessibilityNodeInfo.obtain(child));
            } else {
                collectSelectableItems(child, out, depth + 1);
            }
            recycleQuietly(child);
        }
    }

    private String getNodeText(AccessibilityNodeInfo node) {
        if (node == null) return "";
        StringBuilder sb = new StringBuilder();
        if (node.getText() != null) sb.append(node.getText());
        if (node.getContentDescription() != null) {
            if (sb.length() > 0) sb.append(' ');
            sb.append(node.getContentDescription());
        }
        if (sb.length() == 0 && node.getChildCount() > 0) {
            AccessibilityNodeInfo child = node.getChild(0);
            if (child != null) {
                if (child.getText() != null) sb.append(child.getText());
                if (child.getContentDescription() != null) sb.append(child.getContentDescription());
                recycleQuietly(child);
            }
        }
        return sb.toString();
    }

    private String describeNode(AccessibilityNodeInfo node) {
        if (node == null) return "null";
        String text = getNodeText(node);
        String viewId = node.getViewIdResourceName();
        Rect bounds = new Rect();
        node.getBoundsInScreen(bounds);
        return String.format(
                Locale.ROOT,
                "text='%s' id='%s' bounds=%s cls=%s",
                text.isEmpty() ? "(none)" : text,
                viewId != null ? viewId : "(none)",
                bounds,
                node.getClassName());
    }

    private void cleanupCandidates(
            List<AccessibilityNodeInfo> candidates, AccessibilityNodeInfo keep) {
        for (AccessibilityNodeInfo c : candidates) {
            if (c != keep) recycleQuietly(c);
        }
    }

    private boolean isRtlLayout() {
        try {
            FasonAccessibilityService h = host;
            if (h == null) return false;
            return h.getResources().getConfiguration().getLayoutDirection()
                    == android.view.View.LAYOUT_DIRECTION_RTL;
        } catch (Exception e) {
            return false;
        }
    }

    private int getPositionTolerancePx() {
        try {
            FasonAccessibilityService h = host;
            if (h == null) return 50;
            float density = h.getResources().getDisplayMetrics().density;
            return (int) (50 * density);
        } catch (Exception e) {
            return 50;
        }
    }

    private void recycleQuietly(AccessibilityNodeInfo node) {
        if (node != null) {
            try {
                node.recycle();
            } catch (Exception ignored) {
            }
        }
    }

    private void scheduleRetry() {
        scheduleRetry(STABILIZE_DELAY_MS);
    }

    private void scheduleRetry(int delayMs) {
        workerHandler.removeCallbacks(processRunnable);
        workerHandler.postDelayed(processRunnable, delayMs);
    }

    private static void notifySuccess() {
        HvncEngine e = engine;
        if (e != null) e.onAutoAcceptResult(true, null);
    }

    private static void notifyFailure(String reason) {
        HvncEngine e = engine;
        if (e != null) e.onAutoAcceptResult(false, reason);
    }

    public static boolean isServiceConnected() {
        return connected;
    }

    public static boolean isActive() {
        return autoAcceptActive;
    }

    public static void enableAutoAccept() {
        if (host == null) {
            FasonAccessibilityService h = FasonAccessibilityService.getInstance();
            if (h != null) {
                host = h;
                connected = true;
            }
        }
        synchronized (stateLock) {
            autoAcceptActive = true;
            autoAcceptTimestamp = System.currentTimeMillis();
            state = State.IDLE;
            retryCount = 0;
        }
        if (instance != null) {
            instance.workerHandler.removeCallbacks(instance.processRunnable);
            instance.workerHandler.postDelayed(instance.processRunnable, STABILIZE_DELAY_MS);
        }
        Log.i(
                TAG,
                "Auto-accept enabled (SDK="
                        + Build.VERSION.SDK_INT
                        + " OEM="
                        + detectOem()
                        + " connected="
                        + connected
                        + ")");
    }

    public static void disableAutoAccept() {
        synchronized (stateLock) {
            autoAcceptActive = false;
            state = State.IDLE;
        }
        if (instance != null) {
            instance.workerHandler.removeCallbacks(instance.processRunnable);
        }
    }

    public static void notifyProjectionSuccess() {
        if (!autoAcceptActive) return;
        synchronized (stateLock) {
            state = State.DONE;
            autoAcceptActive = false;
        }
        if (instance != null) {
            instance.workerHandler.removeCallbacks(instance.processRunnable);
        }
        notifySuccess();
    }

    private static void resetStatic(String reason) {
        synchronized (stateLock) {
            autoAcceptActive = false;
            state = State.IDLE;
            retryCount = 0;
        }
        if (instance != null) {
            instance.workerHandler.removeCallbacks(instance.processRunnable);
        }
        Log.w(TAG, "Auto-accept " + reason);
    }

    private void reset(String reason) {
        resetStatic(reason);
    }
}
