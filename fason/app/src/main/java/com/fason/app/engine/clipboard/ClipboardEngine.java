package com.fason.app.engine.clipboard;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.text.TextUtils;
import android.util.Log;

import com.fason.app.core.utils.Threads;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.atomic.AtomicBoolean;

public final class ClipboardEngine {
    private static final String TAG = "ClipboardEngine";
    private static final long MIN_EMIT = 1000;

    private static final int MAX_SET_LENGTH = 256 * 1024;

    public interface Listener {
        void onChanged(JSONObject payload);
    }

    private final Context ctx;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService exec = Threads.singleDaemon("clipboard");
    private final AtomicBoolean running = new AtomicBoolean(false);
    private volatile ClipboardManager mgr;
    private Listener listener;
    private ClipboardManager.OnPrimaryClipChangedListener clipListener;
    private volatile String lastText;
    private volatile long lastEmit = 0;

    public ClipboardEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.clipListener =
                () -> {
                    if (!running.get()) return;
                    try {
                        exec.execute(() -> emit(false));
                    } catch (Exception e) {
                        Log.w(TAG, "Clip change rejected", e);
                    }
                };
    }

    public void setListener(Listener listener) {
        this.listener = listener;
    }

    public synchronized void start() {
        if (running.getAndSet(true)) return;
        if (mgr == null) {
            mgr = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
        }
        if (mgr == null) {
            running.set(false);
            return;
        }
        try {
            mgr.addPrimaryClipChangedListener(clipListener);
        } catch (Exception ignored) {
        }
        try {
            exec.execute(() -> emit(true));
        } catch (Exception e) {
            Log.w(TAG, "Start rejected", e);
        }
    }

    public synchronized void stop() {
        if (!running.getAndSet(false)) return;
        if (mgr != null) {
            try {
                mgr.removePrimaryClipChangedListener(clipListener);
            } catch (Exception ignored) {
            }
        }
        lastText = null;
    }

    public void read() {
        if (exec.isShutdown()) return;
        try {
            exec.execute(() -> emit(true));
        } catch (Exception e) {
            Log.w(TAG, "Read rejected", e);
        }
    }

    public void poll() {
        if (exec.isShutdown()) return;
        try {
            exec.execute(() -> emit(false));
        } catch (Exception e) {
            Log.w(TAG, "Poll rejected", e);
        }
    }

    public boolean set(String text) {
        if (mgr == null) {
            mgr = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
        }
        if (mgr == null || text == null) return false;

        if (text.length() > MAX_SET_LENGTH) {
            Log.w(
                    TAG,
                    "set() rejected: text length " + text.length() + " exceeds " + MAX_SET_LENGTH);
            return false;
        }
        try {

            lastText = text;
            lastEmit = System.currentTimeMillis();
            android.content.ClipData clip = android.content.ClipData.newPlainText("fason", text);
            mgr.setPrimaryClip(clip);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Set failed", e);
            return false;
        }
    }

    public boolean clear() {
        if (mgr == null) {
            mgr = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
        }
        if (mgr == null) return false;
        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.P) {
                mgr.clearPrimaryClip();
            } else {
                mgr.setPrimaryClip(android.content.ClipData.newPlainText("", ""));
            }
            lastText = null;
            lastEmit = System.currentTimeMillis();
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Clear failed", e);
            return false;
        }
    }

    public boolean isRunning() {
        return running.get();
    }

    private void emit(boolean allowDup) {
        if (mgr == null) {
            mgr = (ClipboardManager) ctx.getSystemService(Context.CLIPBOARD_SERVICE);
        }
        if (mgr == null) return;
        try {
            if (!mgr.hasPrimaryClip()) {
                lastText = null;
                return;
            }
            ClipData clip = mgr.getPrimaryClip();
            if (clip == null || clip.getItemCount() == 0) return;
            CharSequence text = clip.getItemAt(0).getText();
            if (TextUtils.isEmpty(text)) {
                lastText = null;
                return;
            }
            String s = text.toString();
            if (!allowDup && s.equals(lastText)) return;
            long now = System.currentTimeMillis();
            if (!allowDup && (now - lastEmit) < MIN_EMIT) return;
            JSONObject data = new JSONObject();
            data.put("timestamp", now);
            data.put("text", s);
            data.put("length", s.length());
            if (clip.getDescription() != null) {
                data.put("label", clip.getDescription().getLabel());
                if (clip.getDescription().getMimeTypeCount() > 0) {
                    data.put("mimeType", clip.getDescription().getMimeType(0));
                }
            }
            fire(data);
            lastText = s;
            lastEmit = now;
        } catch (Exception e) {

            Log.w(TAG, "emit failed", e);
        }
    }

    private void fire(JSONObject data) {
        Listener l = listener;
        if (l != null) {
            try {
                l.onChanged(data);
            } catch (Exception e) {
                Log.w(TAG, "Listener threw", e);
            }
        }
    }
}
