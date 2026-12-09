package com.fason.app.core.transport.http;

import android.util.Log;

import com.fason.app.core.config.Config;
import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;

import okhttp3.MediaType;
import okhttp3.MultipartBody;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;

import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicInteger;

public final class HttpUploader {
    private static final String TAG = "HttpUploader";
    private static final String DEVICE_UPLOAD_PATH = "/files/device-upload";
    private static final int MAX_ATTEMPTS = 3;
    private static final long INITIAL_BACKOFF_MS = 500L;
    private static final long MAX_BACKOFF_MS = 4000L;

    private static final AtomicInteger UPLOADER_ID = new AtomicInteger(0);
    private static final ExecutorService EXEC =
            Executors.newFixedThreadPool(
                    3,
                    r -> {
                        Thread t = new Thread(r, "http-uploader-" + UPLOADER_ID.incrementAndGet());
                        t.setDaemon(true);
                        t.setPriority(Thread.NORM_PRIORITY - 1);
                        return t;
                    });

    public interface Callback {

        void onDone(boolean ok, long fileId, String error);
    }

    private HttpUploader() {}

    public static Future<?> uploadBytes(
            String kind,
            String name,
            String mimeType,
            JSONObject extra,
            byte[] data,
            Envelope request,
            Link link,
            Callback callback) {
        return EXEC.submit(
                () -> doUpload(kind, name, mimeType, extra, data, null, request, link, callback));
    }

    public static Future<?> uploadFile(
            String kind,
            String name,
            String mimeType,
            JSONObject extra,
            File file,
            Envelope request,
            Link link,
            Callback callback) {
        return EXEC.submit(
                () -> doUpload(kind, name, mimeType, extra, null, file, request, link, callback));
    }

    private static void doUpload(
            String kind,
            String name,
            String mimeType,
            JSONObject extra,
            byte[] data,
            File file,
            Envelope request,
            Link link,
            Callback callback) {
        if (kind == null || kind.isEmpty()) {
            fail(request, link, callback, "INVALID_KIND", "kind is required");
            return;
        }
        if (name == null || name.isEmpty()) name = "file";
        if (mimeType == null || mimeType.isEmpty()) mimeType = "application/octet-stream";

        long backoff = INITIAL_BACKOFF_MS;
        int attemptsMade = 0;
        for (int attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
            attemptsMade = attempt + 1;
            if (attempt > 0) {
                try {
                    Thread.sleep(backoff);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
                backoff = Math.min(backoff * 2, MAX_BACKOFF_MS);
            }

            RequestBody fileBody;
            if (data != null) {
                fileBody = RequestBody.create(data, MediaType.parse(mimeType));
            } else if (file != null && file.exists() && file.canRead()) {
                fileBody = RequestBody.create(file, MediaType.parse(mimeType));
            } else {
                fail(request, link, callback, "NO_FILE", "Missing or unreadable file");
                return;
            }

            MultipartBody.Builder multipart =
                    new MultipartBody.Builder()
                            .setType(MultipartBody.FORM)
                            .addFormDataPart("kind", kind)
                            .addFormDataPart("name", name)
                            .addFormDataPart("mimeType", mimeType);
            if (extra != null) {
                for (java.util.Iterator<String> it = extra.keys(); it.hasNext(); ) {
                    String key = it.next();
                    if ("kind".equals(key) || "name".equals(key) || "mimeType".equals(key))
                        continue;
                    String value = extra.optString(key, "");
                    if (!value.isEmpty()) multipart.addFormDataPart(key, value);
                }
            }
            multipart.addFormDataPart("file", name, fileBody);

            Request httpRequest =
                    new Request.Builder()
                            .url(Config.getApiBaseUrl() + DEVICE_UPLOAD_PATH)
                            .post(multipart.build())
                            .build();

            try (Response response = HttpChannel.get().client().newCall(httpRequest).execute()) {
                int code = response.code();
                if (code >= 200 && code < 300) {
                    String responseBody = response.body() != null ? response.body().string() : "";
                    long fileId = parseFileId(responseBody);
                    if (callback != null) callback.onDone(true, fileId, null);
                    return;
                }
                String error = "HTTP " + code;
                Log.w(TAG, "Upload attempt " + (attempt + 1) + " failed: " + error);
                if (code >= 400 && code < 500 && code != 408 && code != 429) {
                    fail(request, link, callback, "HTTP_" + code, error);
                    return;
                }
            } catch (IOException e) {
                String error =
                        e.getMessage() != null ? e.getMessage() : e.getClass().getSimpleName();
                Log.w(TAG, "Upload attempt " + (attempt + 1) + " IO error: " + error);
            }
        }
        fail(
                request,
                link,
                callback,
                "UPLOAD_FAILED",
                "Upload failed after " + attemptsMade + " attempts");
    }

    private static long parseFileId(String responseBody) {
        if (responseBody == null || responseBody.isEmpty()) return -1;
        try {
            JSONObject obj = new JSONObject(responseBody);
            return obj.optLong("fileId", -1);
        } catch (Exception ignored) {
            return -1;
        }
    }

    private static void fail(
            Envelope request, Link link, Callback callback, String code, String message) {
        if (callback != null) callback.onDone(false, -1, message);
        if (request != null && link != null) {
            try {
                link.emit(
                        "order",
                        Envelope.failure(
                                        request.id,
                                        request.type,
                                        request.action != null ? request.action : "upload",
                                        code,
                                        message,
                                        null)
                                .toJson());
            } catch (Exception ignored) {
            }
        }
    }
}
