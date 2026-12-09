package com.fason.app.engine.files;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Log;

import com.fason.app.core.config.Config;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.network.Replies;
import com.fason.app.core.network.SocketClient;
import com.fason.app.core.transport.http.HttpChannel;
import com.fason.app.core.transport.http.HttpUploader;

import okhttp3.Request;
import okhttp3.Response;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class FileTransfer {
    private static final String TAG = "FileTransfer";
    private static final int THUMBNAIL_MAX_SIZE = 256;
    private static final int THUMBNAIL_QUALITY = 70;
    private static final int DOWNLOAD_CHUNK_SIZE = 64 * 1024;
    private static final long MAX_DOWNLOAD_BYTES = 2L * 1024 * 1024 * 1024;
    private static final long SIZE_SLACK_BYTES = 1024L * 1024;

    private static final ExecutorService DOWNLOAD_EXEC =
            Executors.newSingleThreadExecutor(
                    r -> {
                        Thread t = new Thread(r, "file-pull-downloader");
                        t.setDaemon(true);
                        t.setPriority(Thread.NORM_PRIORITY - 1);
                        return t;
                    });

    private FileTransfer() {}

    public static void download(String path, Envelope req, Link link) {
        File file = FilesEngine.safeFile(path);
        if (file == null || !file.exists() || !file.canRead()) {
            link.emit(
                    "order",
                    Envelope.failure(
                                    req.id,
                                    req.type,
                                    "download",
                                    "INVALID_FILE",
                                    "Invalid or unreadable file: " + path,
                                    null)
                            .toJson());
            return;
        }
        if (file.isDirectory()) {
            downloadFolder(file, req, link);
            return;
        }
        sendFile(file, req, link);
    }

    public static void thumbnail(String path, Envelope req, Link link) {
        File file = FilesEngine.safeFile(path);
        if (file == null || !file.exists() || !file.isFile() || !file.canRead()) {
            link.emit(
                    "order",
                    Envelope.failure(
                                    req.id,
                                    req.type,
                                    "thumbnail",
                                    "INVALID_FILE",
                                    "Invalid or unreadable file: " + path,
                                    null)
                            .toJson());
            return;
        }
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getAbsolutePath(), opts);
            if (opts.outWidth <= 0 || opts.outHeight <= 0) {
                link.emit(
                        "order",
                        Envelope.failure(
                                        req.id,
                                        req.type,
                                        "thumbnail",
                                        "NOT_IMAGE",
                                        "File is not a valid image: " + path,
                                        null)
                                .toJson());
                return;
            }
            int sampleSize = 1;
            int maxDim = Math.max(opts.outWidth, opts.outHeight);
            while (maxDim / sampleSize > THUMBNAIL_MAX_SIZE) {
                sampleSize *= 2;
            }
            BitmapFactory.Options decodeOpts = new BitmapFactory.Options();
            decodeOpts.inSampleSize = sampleSize;
            Bitmap bmp = BitmapFactory.decodeFile(file.getAbsolutePath(), decodeOpts);
            if (bmp == null) {
                link.emit(
                        "order",
                        Envelope.failure(
                                        req.id,
                                        req.type,
                                        "thumbnail",
                                        "DECODE_FAILED",
                                        "Failed to decode image: " + path,
                                        null)
                                .toJson());
                return;
            }
            float scale =
                    Math.min(
                            (float) THUMBNAIL_MAX_SIZE / bmp.getWidth(),
                            (float) THUMBNAIL_MAX_SIZE / bmp.getHeight());
            if (scale < 1) {
                int newW = (int) (bmp.getWidth() * scale);
                int newH = (int) (bmp.getHeight() * scale);
                Bitmap scaled = Bitmap.createScaledBitmap(bmp, newW, newH, true);
                bmp.recycle();
                bmp = scaled;
            }
            ByteArrayOutputStream bos = new ByteArrayOutputStream();
            bmp.compress(Bitmap.CompressFormat.JPEG, THUMBNAIL_QUALITY, bos);
            byte[] jpeg = bos.toByteArray();
            int thumbW = bmp.getWidth();
            int thumbH = bmp.getHeight();
            bmp.recycle();
            JSONObject extra = new JSONObject();
            extra.put("path", file.getAbsolutePath());
            extra.put("originalWidth", opts.outWidth);
            extra.put("originalHeight", opts.outHeight);
            extra.put("thumbnailWidth", thumbW);
            extra.put("thumbnailHeight", thumbH);
            String name = "thumb_" + file.getName() + ".jpg";

            Replies.ok(link, req, new JSONObject());
            HttpUploader.uploadBytes(
                    "file_thumbnail",
                    name,
                    "image/jpeg",
                    extra,
                    jpeg,
                    req,
                    link,
                    (ok, fileId, error) -> {
                        if (!ok) Log.w(TAG, "thumbnail upload failed: " + error);
                    });
        } catch (Exception e) {
            link.emit(
                    "order",
                    Envelope.failure(
                                    req.id,
                                    req.type,
                                    "thumbnail",
                                    "THUMBNAIL_FAILED",
                                    e.getMessage(),
                                    null)
                            .toJson());
        }
    }

    public static JSONObject upload(String path, String name, long size, String fileUrl)
            throws Exception {
        File target = FilesEngine.safeFile(path);
        if (target == null)
            throw new IllegalArgumentException("Invalid or forbidden path: " + path);
        if (target.isDirectory()) {
            if (name == null || name.isEmpty())
                throw new IllegalArgumentException("Target is a directory and no file name given");
            File named = FilesEngine.safeFile(new File(target, name).getAbsolutePath());
            if (named == null || named.isDirectory())
                throw new IllegalArgumentException("Invalid or forbidden file name: " + name);
            target = named;
        }
        final File finalTarget = target;
        final long finalSize = size;
        final String finalName = target.getName();
        final String finalFileUrl = fileUrl;
        JSONObject data = new JSONObject();
        data.put("ok", true);
        DOWNLOAD_EXEC.submit(
                () -> {
                    String err = pullFile(finalTarget, finalSize, finalFileUrl);
                    notifyPushResult(finalTarget, finalName, finalSize, err);
                });
        return data;
    }

    private static void notifyPushResult(File target, String name, long size, String err) {
        JSONObject data = new JSONObject();
        try {
            data.put("path", target.getAbsolutePath());
            data.put("name", name);
            data.put("size", size);
            data.put("success", err == null);
            if (err != null) data.put("error", err);
        } catch (Exception ignored) {
        }
        try {
            SocketClient client = SocketClient.getInstance();
            Link sink = client != null ? client.link() : null;
            if (sink != null) sink.emit("event", Envelope.event("files", "upload_end", data).toJson());
        } catch (Exception e) {
            Log.w(TAG, "upload_end emit failed: " + e.getMessage());
        }
    }

    private static String pullFile(File target, long expectedSize, String fileUrl) {
        File parent = target.getParentFile();
        if (parent != null && !parent.exists()) parent.mkdirs();

        String absoluteUrl =
                fileUrl.startsWith("http://") || fileUrl.startsWith("https://")
                        ? fileUrl
                        : Config.getServerUrl().replaceAll("/+$", "") + fileUrl;

        okhttp3.OkHttpClient client = HttpChannel.get().client();
        Request request = HttpChannel.get().requestFor(absoluteUrl).get().build();
        try (Response resp = client.newCall(request).execute()) {
            int code = resp.code();
            if (code != 200 && code != 206) {
                target.delete();
                return "HTTP " + code;
            }
            long received = 0;
            try (InputStream in = resp.body().byteStream();
                    RandomAccessFile raf = new RandomAccessFile(target, "rw")) {
                raf.setLength(0);
                byte[] buf = new byte[DOWNLOAD_CHUNK_SIZE];
                int read;
                while ((read = in.read(buf)) > 0) {
                    raf.write(buf, 0, read);
                    received += read;
                    if (expectedSize > 0 && received > expectedSize + SIZE_SLACK_BYTES) {
                        raf.close();
                        target.delete();
                        return "Download exceeds declared size (" + expectedSize + ")";
                    }
                    if (expectedSize <= 0 && received > MAX_DOWNLOAD_BYTES) {
                        raf.close();
                        target.delete();
                        return "Download exceeds hard cap";
                    }
                }
                if (expectedSize > 0 && received != expectedSize) {
                    raf.close();
                    target.delete();
                    return "Size mismatch: received " + received + " of " + expectedSize;
                }
                raf.getFD().sync();
                return null;
            }
        } catch (IOException e) {
            target.delete();
            return e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
        }
    }

    private static void downloadFolder(File dir, Envelope req, Link link) {
        List<File> queue = FileTree.collectReadableFiles(dir, FileTree.MAX_FILES);
        if (queue.size() >= FileTree.MAX_FILES) {
            link.emit(
                    "order",
                    Envelope.failure(
                                    req.id,
                                    req.type,
                                    "download",
                                    "TOO_MANY_FILES",
                                    "Folder capped at " + FileTree.MAX_FILES + " files",
                                    null)
                            .toJson());
            return;
        }
        Replies.ok(link, req, new JSONObject());
        for (File child : queue) {
            sendFile(child, req, link, true);
        }
    }

    private static void sendFile(File file, Envelope req, Link link) {
        sendFile(file, req, link, false);
    }

    private static void sendFile(File file, Envelope req, Link link, boolean silent) {
        JSONObject extra = new JSONObject();
        try {
            extra.put("path", file.getAbsolutePath());
            extra.put("size", file.length());
        } catch (Exception ignored) {
        }
        String name = file.getName();
        String mime = inferMime(name);

        if (!silent) Replies.ok(link, req, new JSONObject());
        HttpUploader.uploadFile(
                "file_download",
                name,
                mime,
                extra,
                file,
                req,
                link,
                (ok, fileId, error) -> {
                    if (!ok) Log.w(TAG, "download upload failed: " + error);
                });
    }

    private static String inferMime(String name) {
        String lower = name != null ? name.toLowerCase() : "";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".m4a") || lower.endsWith(".aac")) return "audio/mp4";
        if (lower.endsWith(".txt")) return "text/plain";
        if (lower.endsWith(".pdf")) return "application/pdf";
        if (lower.endsWith(".zip")) return "application/zip";
        return "application/octet-stream";
    }
}
