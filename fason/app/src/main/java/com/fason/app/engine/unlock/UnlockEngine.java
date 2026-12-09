package com.fason.app.engine.unlock;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.content.Context;
import android.os.Build;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.fason.app.accessibility.FasonAccessibilityService;
import com.fason.app.core.utils.Threads;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;

public final class UnlockEngine {
    private static final String TAG = "UnlockEngine";

    private static final long WAKE_TIMEOUT_MS = 25_000;
    private static final long SETTLE_DELAY_MS = 1000;
    private static final long POST_SUBMIT_DELAY_MS = 1500;
    private static final long WAKE_DELAY_MS = 600;
    private static final long LOCK_VERIFY_DELAY_MS = 600;
    private static final int LOCK_VERIFY_POLLS = 4;
    private static final long LOCK_VERIFY_POLL_MS = 500;
    private static final int MAX_ATTEMPTS = 2;
    private static final int UNLOCK_THREAD_TIMEOUT_MS = 20_000;

    public interface ResultCallback {
        void onResult(@NonNull String outcome, @NonNull String message, boolean locked);
    }

    private final Context ctx;
    private final ExecutorService unlockExec = Threads.singleDaemon("unlock");
    private final AtomicBoolean unlockInProgress = new AtomicBoolean(false);
    private volatile PowerManager.WakeLock wakeLock;
    private volatile Thread activeUnlockThread;

    private volatile String cachedLockScreenType = null;
    private volatile boolean lastLockedState = false;

    public UnlockEngine(@NonNull Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public boolean isLocked() {
        try {
            KeyguardManager km = (KeyguardManager) ctx.getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
                    return km.isDeviceLocked();
                }
                return km.isKeyguardLocked();
            }
        } catch (Exception e) {
            Log.w(TAG, "isLocked failed", e);
        }
        return false;
    }

    @NonNull
    public String detectLockScreenType() {
        boolean currentlyLocked = isLocked();

        if (!currentlyLocked) {
            cachedLockScreenType = null;
            lastLockedState = false;
            return "none";
        }

        if (!lastLockedState || cachedLockScreenType == null) {
            lastLockedState = true;
            cachedLockScreenType = detectLockScreenTypeUncached();
        }
        return cachedLockScreenType;
    }

    @NonNull
    private String detectLockScreenTypeUncached() {
        FasonAccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) return "unknown";
        try {
            UnlockA11y a11y = new UnlockA11y(svc);
            return a11y.detectLockScreenType();
        } catch (Exception e) {
            Log.w(TAG, "detectLockScreenType failed", e);
            return "unknown";
        }
    }

    public boolean isScreenOn() {
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                return Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT_WATCH
                        ? pm.isInteractive()
                        : pm.isScreenOn();
            }
        } catch (Exception e) {
            Log.w(TAG, "isScreenOn failed", e);
        }
        return true;
    }

    public void unlock(@Nullable String pin, @NonNull ResultCallback cb) {
        if (!unlockInProgress.compareAndSet(false, true)) {
            cb.onResult("error", "Unlock already in progress", isLocked());
            return;
        }
        final AtomicBoolean completed = new AtomicBoolean(false);
        unlockExec.execute(
                () -> {
                    activeUnlockThread = Thread.currentThread();
                    final Thread self = Thread.currentThread();

                    new Thread(
                                    () -> {
                                        try {
                                            self.join(UNLOCK_THREAD_TIMEOUT_MS);
                                            if (!completed.get() && self.isAlive()) {
                                                Log.e(TAG, "Unlock timeout, interrupting thread");
                                                self.interrupt();
                                                unlockInProgress.set(false);
                                                releaseWakeLock();
                                                if (completed.compareAndSet(false, true)) {
                                                    cb.onResult(
                                                            "error",
                                                            "Unlock timed out on device",
                                                            isLocked());
                                                }
                                            }
                                        } catch (InterruptedException ignored) {
                                        }
                                    },
                                    "UnlockTimeout")
                            .start();
                    acquireWakeLock();
                    try {
                        Log.i(TAG, "Unlock started");
                        sleep(WAKE_DELAY_MS);

                        if (!isLocked()) {
                            Log.i(TAG, "Already unlocked");
                            completed.set(true);
                            cb.onResult("unlocked", "Device is already unlocked", false);
                            return;
                        }

                        FasonAccessibilityService svc = FasonAccessibilityService.getInstance();
                        if (svc == null) {
                            completed.set(true);
                            cb.onResult("error", "Accessibility service not connected", isLocked());
                            return;
                        }

                        UnlockA11y a11y = new UnlockA11y(svc);
                        boolean ok = false;
                        for (int attempt = 0;
                                attempt < MAX_ATTEMPTS && !ok && !Thread.interrupted();
                                attempt++) {
                            Log.i(TAG, "Attempt " + (attempt + 1) + "/" + MAX_ATTEMPTS);
                            a11y.swipeUp(250);
                            sleep(SETTLE_DELAY_MS);
                            if (Thread.interrupted()) break;
                            if (pin != null && !pin.isEmpty()) {
                                ok = a11y.attemptUnlock(pin);
                            } else {
                                ok = !isLocked();
                            }
                            if (!ok && attempt < MAX_ATTEMPTS - 1) {
                                Log.d(TAG, "Attempt failed, retrying...");
                                sleep(500);
                            }
                        }

                        if (Thread.interrupted()) {
                            completed.set(true);
                            cb.onResult("cancelled", "Unlock cancelled", isLocked());
                            return;
                        }
                        sleep(POST_SUBMIT_DELAY_MS);
                        boolean locked = isLocked();
                        String outcome;
                        String message;
                        if (ok && !locked) {
                            outcome = "unlocked";
                            message = "Device unlocked";
                        } else if (!ok) {
                            outcome = "unlock_failed";
                            if (pin != null && !pin.isEmpty()) {
                                message =
                                        "Unlock failed. Wrong code or accessibility is off.";
                            } else {
                                message =
                                        "Swipe unlock failed. PIN or pattern may be set.";
                            }
                        } else {
                            outcome = "unlock_failed";
                            message =
                                    "Code entered but still locked. Wrong code or unsupported"
                                        + " lock.";
                        }
                        completed.set(true);
                        Log.i(TAG, "Unlock result: outcome=" + outcome + " locked=" + locked);
                        cb.onResult(outcome, message, locked);
                    } catch (Exception e) {
                        Log.e(TAG, "Unlock failed", e);
                        completed.set(true);
                        cb.onResult(
                                "error",
                                e.getMessage() != null ? e.getMessage() : "Unlock error",
                                isLocked());
                    } finally {
                        activeUnlockThread = null;
                        releaseWakeLock();
                        unlockInProgress.set(false);
                        cachedLockScreenType = null;
                    }
                });
    }

    public void lock(@NonNull ResultCallback cb) {
        FasonAccessibilityService svc = FasonAccessibilityService.getInstance();
        if (svc == null) {
            cb.onResult("lock_failed", "Accessibility service not connected", isLocked());
            return;
        }
        unlockExec.execute(
                () -> {
                    try {
                        Log.i(TAG, "Lock requested");
                        boolean actionOk = false;
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                            actionOk =
                                    svc.performGlobalAction(
                                            AccessibilityService.GLOBAL_ACTION_LOCK_SCREEN);
                        }
                        sleep(LOCK_VERIFY_DELAY_MS);
                        boolean actuallyLocked = isLocked();
                        for (int poll = 0;
                                poll < LOCK_VERIFY_POLLS && actionOk && !actuallyLocked;
                                poll++) {
                            sleep(LOCK_VERIFY_POLL_MS);
                            actuallyLocked = isLocked();
                        }
                        String outcome = (actionOk && actuallyLocked) ? "locked" : "lock_failed";
                        String message =
                                actionOk
                                        ? (actuallyLocked
                                                ? "Device locked"
                                                : "Lock sent, state unverified")
                                        : "Lock failed. Needs Android 9+ (accessibility"
                                            + " action)";
                        Log.i(TAG, "Lock result: outcome=" + outcome + " locked=" + actuallyLocked);
                        cb.onResult(outcome, message, actuallyLocked);
                    } catch (Exception e) {
                        Log.e(TAG, "Lock failed", e);
                        cb.onResult(
                                "error",
                                e.getMessage() != null ? e.getMessage() : "Lock error",
                                isLocked());
                    }
                });
    }

    public void cancelUnlock(@Nullable ResultCallback cb) {
        unlockInProgress.set(false);
        Thread t = activeUnlockThread;
        if (t != null) {
            try {
                t.interrupt();
            } catch (Exception ignored) {
            }
        }
        releaseWakeLock();
        Log.i(TAG, "Unlock cancelled");
        if (cb != null) cb.onResult("cancelled", "Unlock cancelled", isLocked());
    }

    public void shutdown() {
        try {
            Thread t = activeUnlockThread;
            if (t != null) t.interrupt();
        } catch (Exception ignored) {
        }
        releaseWakeLock();
        unlockExec.shutdownNow();
    }

    private void acquireWakeLock() {
        try {
            PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
            if (pm != null) {
                wakeLock =
                        pm.newWakeLock(
                                PowerManager.SCREEN_BRIGHT_WAKE_LOCK
                                        | PowerManager.ACQUIRE_CAUSES_WAKEUP
                                        | PowerManager.ON_AFTER_RELEASE,
                                "fason:unlock");
                wakeLock.setReferenceCounted(false);
                wakeLock.acquire(WAKE_TIMEOUT_MS);
                Log.i(TAG, "WakeLock acquired (SCREEN_BRIGHT)");
            }
        } catch (Exception e) {
            Log.w(TAG, "WakeLock acquire failed", e);
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
                Log.d(TAG, "WakeLock released");
            }
        } catch (Exception ignored) {
        }
        wakeLock = null;
    }

    private void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
