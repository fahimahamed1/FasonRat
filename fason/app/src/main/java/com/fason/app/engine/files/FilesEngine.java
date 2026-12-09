package com.fason.app.engine.files;

import android.content.Context;
import android.os.Environment;
import android.os.StatFs;

import com.fason.app.FasonApp;
import com.fason.app.core.utils.Threads;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;

public final class FilesEngine {
    private static final int MAX_SEARCH_RESULTS = 500;
    private static final long SEARCH_TIMEOUT_MS = 60_000L;
    private static volatile File extRoot;
    private static volatile File cacheRoot;
    private static final ExecutorService searchExec =
            Threads.singleDaemonLowPriority("files-search");

    private final Context ctx;

    public FilesEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    private static File extRoot() {
        File f = extRoot;
        if (f == null) {
            synchronized (FilesEngine.class) {
                f = extRoot;
                if (f == null) {
                    try {
                        f = Environment.getExternalStorageDirectory().getCanonicalFile();
                    } catch (Exception e) {
                        f = Environment.getExternalStorageDirectory();
                    }
                    extRoot = f;
                }
            }
        }
        return f;
    }

    private static File cacheRoot() {
        File f = cacheRoot;
        if (f == null) {
            synchronized (FilesEngine.class) {
                f = cacheRoot;
                if (f == null) {
                    Context c = FasonApp.getContext();
                    try {
                        f = c.getCacheDir().getCanonicalFile();
                    } catch (Exception e) {
                        f = c.getCacheDir();
                    }
                    cacheRoot = f;
                }
            }
        }
        return f;
    }

    public static File safeFile(String path) {
        if (path == null || path.isEmpty()) return null;
        try {
            File f = new File(path).getCanonicalFile();
            File ext = extRoot();
            File cache = cacheRoot();
            String fp = f.getAbsolutePath();
            if (fp.startsWith(ext.getAbsolutePath() + "/")
                    || fp.equals(ext.getAbsolutePath())
                    || fp.startsWith(cache.getAbsolutePath() + "/")
                    || fp.equals(cache.getAbsolutePath())) {
                return f;
            }
            return null;
        } catch (Exception e) {
            return null;
        }
    }

    public static String defaultPath() {
        return extRoot().getAbsolutePath();
    }

    public JSONObject list(String path, boolean showHidden) throws Exception {
        if (path == null || path.isEmpty()) {
            path = defaultPath();
        }
        File dir = safeFile(path);
        JSONArray entries = new JSONArray();
        if (dir == null || !dir.exists() || !dir.canRead()) {
            return dataWith(path, entries);
        }
        File parent = dir.getParentFile();
        if (parent != null && safeFile(parent.getAbsolutePath()) != null) {
            JSONObject p = new JSONObject();
            p.put("name", "../");
            p.put("isDir", true);
            p.put("path", parent.getAbsolutePath());
            entries.put(p);
        }
        File[] files = dir.listFiles();
        if (files != null) {
            Arrays.sort(
                    files,
                    (a, b) -> {
                        if (a.isDirectory() && !b.isDirectory()) return -1;
                        if (!a.isDirectory() && b.isDirectory()) return 1;
                        return a.getName().compareToIgnoreCase(b.getName());
                    });
            for (File f : files) {
                if (!showHidden && f.getName().startsWith(".")) continue;
                JSONObject obj = new JSONObject();
                obj.put("name", f.getName());
                obj.put("isDir", f.isDirectory());
                obj.put("path", f.getAbsolutePath());
                obj.put("size", f.length());
                obj.put("lastModified", f.lastModified());
                obj.put("hidden", f.isHidden() || f.getName().startsWith("."));
                if (f.isFile() && f.length() >= 2 && f.canRead()) {
                    obj.put("encrypted", FileCrypto.isEncrypted(f.getAbsolutePath()));
                } else {
                    obj.put("encrypted", false);
                }
                entries.put(obj);
            }
        }
        return dataWith(path, entries);
    }

    public JSONObject write(String path, String name, String text) throws Exception {
        byte[] data = text.getBytes(StandardCharsets.UTF_8);
        File target = safeFile(path);
        if (target == null)
            throw new IllegalArgumentException("Invalid or forbidden path: " + path);
        if (target.isDirectory()) {
            target = safeFile(path + "/" + name);
            if (target == null) throw new IllegalArgumentException("Invalid name");
        }
        File parent = target.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        try (FileOutputStream fos = new FileOutputStream(target)) {
            fos.write(data);
            fos.getFD().sync();
        }
        JSONObject reply = new JSONObject();
        reply.put("path", target.getAbsolutePath());
        reply.put("size", data.length);
        return reply;
    }

    public JSONObject read(String path, int maxBytes) throws Exception {
        File f = safeFile(path);
        if (f == null) throw new IllegalArgumentException("Invalid or forbidden path: " + path);
        if (!f.exists() || !f.isFile()) throw new IllegalArgumentException("Not a file: " + path);
        if (!f.canRead()) throw new IllegalArgumentException("Cannot read file: " + path);
        int limit = maxBytes > 0 && maxBytes <= 1024 * 1024 ? maxBytes : 256 * 1024;
        long fileLen = f.length();
        int readLen = (int) Math.min(fileLen, limit);
        byte[] buf = new byte[readLen];
        try (FileInputStream in = new FileInputStream(f)) {
            int off = 0;
            while (off < readLen) {
                int n = in.read(buf, off, readLen - off);
                if (n < 0) break;
                off += n;
            }
        }
        String content = new String(buf, 0, readLen, StandardCharsets.UTF_8);
        JSONObject data = new JSONObject();
        data.put("path", f.getAbsolutePath());
        data.put("name", f.getName());
        data.put("size", fileLen);
        data.put("read", readLen);
        data.put("truncated", fileLen > readLen);
        data.put("content", content);
        return data;
    }

    public void delete(String path) throws Exception {
        File f = safeFile(path);
        if (f == null) throw new IllegalArgumentException("Invalid or forbidden path");
        if (!f.exists()) throw new IllegalArgumentException("Not found");
        if (!deleteRecursive(f)) throw new RuntimeException("Delete failed");
    }

    public void rename(String path, String newName) throws Exception {
        if (newName == null || newName.isEmpty()) throw new IllegalArgumentException("No new name");
        if (newName.contains("/"))
            throw new IllegalArgumentException("New name must not contain path separators");
        File src = safeFile(path);
        if (src == null) throw new IllegalArgumentException("Invalid or forbidden path");
        if (!src.exists()) throw new IllegalArgumentException("Not found");
        File parent = src.getParentFile();
        if (parent == null) throw new IllegalArgumentException("Cannot rename root");
        File dst = new File(parent, newName);
        if (!src.renameTo(dst)) throw new RuntimeException("Rename failed");
    }

    public JSONObject mkdir(String path) throws Exception {
        File dir = safeFile(path);
        if (dir == null) throw new IllegalArgumentException("Invalid or forbidden path: " + path);
        if (dir.exists()) throw new IllegalArgumentException("Already exists: " + path);
        if (!dir.mkdirs()) throw new RuntimeException("Failed to create directory: " + path);
        JSONObject data = new JSONObject();
        data.put("path", dir.getAbsolutePath());
        data.put("created", true);
        return data;
    }

    public JSONObject info(String path) throws Exception {
        File f = safeFile(path);
        if (f == null) throw new IllegalArgumentException("Invalid or forbidden path: " + path);
        if (!f.exists()) throw new IllegalArgumentException("Not found: " + path);
        JSONObject data = new JSONObject();
        data.put("path", f.getAbsolutePath());
        data.put("name", f.getName());
        data.put("isDir", f.isDirectory());
        data.put("isFile", f.isFile());
        data.put("size", f.length());
        data.put("lastModified", f.lastModified());
        data.put("readable", f.canRead());
        data.put("writable", f.canWrite());
        data.put("executable", f.canExecute());
        data.put("hidden", f.isHidden());
        if (f.isFile() && f.length() >= 2 && f.canRead()) {
            data.put("encrypted", FileCrypto.isEncrypted(f.getAbsolutePath()));
        } else {
            data.put("encrypted", false);
        }
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            data.put("childCount", children != null ? children.length : 0);
            StatFs statFs = new StatFs(f.getAbsolutePath());
            data.put("totalSpace", statFs.getTotalBytes());
            data.put("freeSpace", statFs.getAvailableBytes());
            DirSizeResult dirSize = computeDirSize(f);
            data.put("dirSize", dirSize.size);
            data.put("dirSizeTruncated", dirSize.truncated);
        }
        return data;
    }

    private static DirSizeResult computeDirSize(File dir) {
        long size = 0;
        boolean truncated = false;
        ArrayDeque<File> pending = new ArrayDeque<>();
        pending.add(dir);
        long deadline = System.currentTimeMillis() + 5000;
        while (!pending.isEmpty() && System.currentTimeMillis() < deadline) {
            File current = pending.pollFirst();
            File[] children = current.listFiles();
            if (children == null) continue;
            for (File child : children) {
                if (child.isDirectory()) {
                    pending.addLast(child);
                } else {
                    size += child.length();
                }
            }
        }
        if (!pending.isEmpty()) truncated = true;
        return new DirSizeResult(size, truncated);
    }

    private static final class DirSizeResult {
        final long size;
        final boolean truncated;

        DirSizeResult(long size, boolean truncated) {
            this.size = size;
            this.truncated = truncated;
        }
    }

    public JSONObject copy(String srcPath, String dstPath) throws Exception {
        File src = safeFile(srcPath);
        if (src == null) throw new IllegalArgumentException("Invalid source path: " + srcPath);
        if (!src.exists()) throw new IllegalArgumentException("Source not found: " + srcPath);
        File dst = safeFile(dstPath);
        if (dst == null) throw new IllegalArgumentException("Invalid destination path: " + dstPath);
        if (dst.isDirectory()) {
            dst = safeFile(dstPath + "/" + src.getName());
            if (dst == null) throw new IllegalArgumentException("Invalid destination name");
        }
        if (dst.exists())
            throw new IllegalArgumentException(
                    "Destination already exists: " + dst.getAbsolutePath());
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        if (src.isDirectory()) {
            copyDirectory(src, dst);
        } else {
            copyFile(src, dst);
        }
        JSONObject data = new JSONObject();
        data.put("src", src.getAbsolutePath());
        data.put("dst", dst.getAbsolutePath());
        data.put("size", dst.length());
        return data;
    }

    public JSONObject move(String srcPath, String dstPath) throws Exception {
        File src = safeFile(srcPath);
        if (src == null) throw new IllegalArgumentException("Invalid source path: " + srcPath);
        if (!src.exists()) throw new IllegalArgumentException("Source not found: " + srcPath);
        File dst = safeFile(dstPath);
        if (dst == null) throw new IllegalArgumentException("Invalid destination path: " + dstPath);
        if (dst.isDirectory()) {
            dst = safeFile(dstPath + "/" + src.getName());
            if (dst == null) throw new IllegalArgumentException("Invalid destination name");
        }
        if (dst.exists())
            throw new IllegalArgumentException(
                    "Destination already exists: " + dst.getAbsolutePath());
        File parent = dst.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();
        if (!src.renameTo(dst)) {
            if (src.isDirectory()) copyDirectory(src, dst);
            else copyFile(src, dst);
            deleteRecursive(src);
        }
        JSONObject data = new JSONObject();
        data.put("src", src.getAbsolutePath());
        data.put("dst", dst.getAbsolutePath());
        data.put("size", dst.length());
        return data;
    }

    public void search(String path, String query, boolean showHidden, SearchCallback cb) {
        if (query == null || query.trim().isEmpty()) {
            cb.onError("query is required");
            return;
        }
        final String effectivePath = (path == null || path.isEmpty()) ? defaultPath() : path;
        File root = safeFile(effectivePath);
        if (root == null || !root.exists() || !root.canRead()) {
            cb.onError("Invalid or unreadable path: " + effectivePath);
            return;
        }
        searchExec.execute(
                () -> {
                    try {
                        cb.onResult(doSearch(root, effectivePath, query, showHidden));
                    } catch (Exception e) {
                        cb.onError(
                                e.getMessage() != null
                                        ? e.getMessage()
                                        : e.getClass().getSimpleName());
                    }
                });
    }

    public interface SearchCallback {
        void onResult(JSONObject data);

        void onError(String message);
    }

    private static JSONObject doSearch(File root, String path, String query, boolean showHidden)
            throws Exception {
        String queryLower = query.toLowerCase();
        JSONArray results = new JSONArray();
        ArrayDeque<File> pending = new ArrayDeque<>();
        pending.add(root);
        long deadline = System.currentTimeMillis() + SEARCH_TIMEOUT_MS;
        while (!pending.isEmpty()
                && results.length() < MAX_SEARCH_RESULTS
                && System.currentTimeMillis() < deadline) {
            File current = pending.pollFirst();
            File[] children = current.listFiles();
            if (children == null) continue;
            for (File child : children) {
                if (results.length() >= MAX_SEARCH_RESULTS) break;
                if (System.currentTimeMillis() >= deadline) break;
                if (!showHidden && child.getName().startsWith(".")) continue;
                if (child.getName().toLowerCase().contains(queryLower)) {
                    JSONObject match = new JSONObject();
                    match.put("name", child.getName());
                    match.put("path", child.getAbsolutePath());
                    match.put("isDir", child.isDirectory());
                    match.put("size", child.length());
                    match.put("lastModified", child.lastModified());
                    match.put("hidden", child.isHidden() || child.getName().startsWith("."));
                    results.put(match);
                }
                if (child.isDirectory()) {
                    pending.addLast(child);
                }
            }
        }
        JSONObject data = new JSONObject();
        data.put("query", query);
        data.put("path", path);
        data.put("results", results);
        data.put("total", results.length());
        data.put("capped", results.length() >= MAX_SEARCH_RESULTS);
        data.put(
                "timedOut",
                System.currentTimeMillis() >= deadline && results.length() < MAX_SEARCH_RESULTS);
        return data;
    }

    private static void copyFile(File src, File dst) throws IOException {
        try (FileInputStream in = new FileInputStream(src);
                FileOutputStream out = new FileOutputStream(dst)) {
            byte[] buf = new byte[64 * 1024];
            int read;
            while ((read = in.read(buf)) > 0) {
                out.write(buf, 0, read);
            }
            out.getFD().sync();
        }
    }

    private static void copyDirectory(File src, File dst) throws IOException {
        if (!dst.mkdirs()) throw new IOException("Failed to create directory: " + dst);
        File[] children = src.listFiles();
        if (children == null) return;
        for (File child : children) {
            File childDst = new File(dst, child.getName());
            if (child.isDirectory()) {
                copyDirectory(child, childDst);
            } else {
                copyFile(child, childDst);
            }
        }
    }

    private static JSONObject dataWith(String path, JSONArray entries) throws Exception {
        JSONObject data = new JSONObject();
        data.put("path", path);
        data.put("root", defaultPath());
        data.put("entries", entries);
        data.put("total", entries.length());
        return data;
    }

    private static boolean deleteRecursive(File f) {
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) {
                    if (!deleteRecursive(c)) return false;
                }
            }
        }
        return f.delete();
    }
}
