package com.fason.app.engine.ransome;

import android.content.Context;
import android.util.Log;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;

public final class RansomeManifest {
    private static final String TAG = "RansomeManifest";
    private static final String FILE_NAME = "ransome_manifest.json";
    private static final int SCHEMA_VERSION = 2;

    private final File file;

    public RansomeManifest(Context ctx) {
        this.file = new File(ctx.getApplicationContext().getFilesDir(), FILE_NAME);
    }

    public static final class Snapshot {
        public String manifestId = "";
        public String state = "locking";
        public long startedAt;
        public long finishedAt;
        public String note = "";
        public String keyHash = "";
        public boolean disableCameraApplied;
    }

    public synchronized boolean exists() {
        return file.exists() && file.length() > 0;
    }

    public synchronized Snapshot load() {
        if (!exists()) return null;
        try (FileInputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) >= 0) {
                bos.write(buf, 0, n);
            }
            String json = bos.toString("UTF-8");
            JSONObject obj = new JSONObject(json);
            Snapshot s = new Snapshot();
            s.manifestId = obj.optString("manifestId", "");
            s.state = obj.optString("state", "locking");
            s.startedAt = obj.optLong("startedAt", 0);
            s.finishedAt = obj.optLong("finishedAt", 0);
            s.note = obj.optString("note", "");
            s.keyHash = obj.optString("keyHash", "");
            s.disableCameraApplied = obj.optBoolean("disableCameraApplied", false);
            return s;
        } catch (Exception e) {
            Log.w(TAG, "load failed", e);
            return null;
        }
    }

    public synchronized void save(Snapshot s) {
        JSONObject obj = new JSONObject();
        try {
            obj.put("v", SCHEMA_VERSION);
            obj.put("manifestId", s.manifestId == null ? "" : s.manifestId);
            obj.put("state", s.state == null ? "locking" : s.state);
            obj.put("startedAt", s.startedAt);
            obj.put("finishedAt", s.finishedAt);
            obj.put("note", s.note == null ? "" : s.note);
            obj.put("keyHash", s.keyHash == null ? "" : s.keyHash);
            obj.put("disableCameraApplied", s.disableCameraApplied);
        } catch (Exception e) {
            Log.w(TAG, "save serialize failed", e);
            return;
        }
        File tmp = new File(file.getAbsolutePath() + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(obj.toString().getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        } catch (IOException e) {
            Log.w(TAG, "save write failed", e);
            tmp.delete();
            return;
        }

        try {
            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                Files.move(
                        tmp.toPath(),
                        file.toPath(),
                        StandardCopyOption.REPLACE_EXISTING,
                        StandardCopyOption.ATOMIC_MOVE);
            } else {
                if (!tmp.renameTo(file)) {
                    Log.w(TAG, "rename failed (legacy)");
                    tmp.delete();
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "atomic move failed", t);
            tmp.delete();
        }
    }

    public synchronized boolean delete() {
        if (!file.exists()) return true;
        boolean ok = file.delete();
        if (!ok) {

            if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
                try {
                    Files.delete(file.toPath());
                    return true;
                } catch (Throwable t) {
                    Log.w(TAG, "delete failed", t);
                    return false;
                }
            }
            Log.w(TAG, "delete returned false (legacy)");
        }
        return ok;
    }

    public synchronized void setState(String newState) {
        Snapshot s = load();
        if (s == null) return;
        s.state = newState;
        if ("locked".equals(newState) || "unlocked".equals(newState) || "failed".equals(newState)) {
            s.finishedAt = System.currentTimeMillis();
        }
        save(s);
    }

    public synchronized void setNote(String note) {
        Snapshot s = load();
        if (s == null) return;
        s.note = note == null ? "" : note;
        save(s);
    }

    public synchronized void setDisableCameraApplied(boolean applied) {
        Snapshot s = load();
        if (s == null) return;
        s.disableCameraApplied = applied;
        save(s);
    }
}
