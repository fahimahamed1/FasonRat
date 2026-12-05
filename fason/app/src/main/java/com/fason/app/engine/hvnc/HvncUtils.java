package com.fason.app.engine.hvnc;

import android.content.Context;
import android.media.MediaCodec;
import android.os.Build;
import android.util.DisplayMetrics;
import android.view.WindowManager;

import java.io.ByteArrayOutputStream;

final class HvncUtils {

    private HvncUtils() {}

    static DisplayMetrics fetchScreenMetrics(Context ctx) {
        try {
            DisplayMetrics metrics = new DisplayMetrics();
            WindowManager wm = (WindowManager) ctx.getSystemService(Context.WINDOW_SERVICE);
            if (wm == null) return null;
            metrics.densityDpi = ctx.getResources().getDisplayMetrics().densityDpi;
            if (metrics.densityDpi <= 0) metrics.densityDpi = DisplayMetrics.DENSITY_DEFAULT;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                android.graphics.Rect bounds = wm.getCurrentWindowMetrics().getBounds();
                metrics.widthPixels = bounds.width();
                metrics.heightPixels = bounds.height();
            } else {
                wm.getDefaultDisplay().getRealMetrics(metrics);
            }
            return metrics;
        } catch (Exception e) {
            return null;
        }
    }

    static void releaseOutputQuietly(MediaCodec codec, int index) {
        try {
            codec.releaseOutputBuffer(index, false);
        } catch (Exception ignored) {
        }
    }

    static byte[] annexBToLengthPrefixed(byte[] annexB) {
        if (annexB == null || annexB.length == 0) return null;
        ByteArrayOutputStream out = new ByteArrayOutputStream(annexB.length + 16);
        int i = 0;
        while (i < annexB.length) {
            int prefixLen = 0;
            if (i + 4 <= annexB.length
                    && annexB[i] == 0
                    && annexB[i + 1] == 0
                    && annexB[i + 2] == 0
                    && annexB[i + 3] == 1) {
                prefixLen = 4;
            } else if (i + 3 <= annexB.length
                    && annexB[i] == 0
                    && annexB[i + 1] == 0
                    && annexB[i + 2] == 1) {
                prefixLen = 3;
            }
            if (prefixLen == 0) {
                i++;
                continue;
            }
            int nalStart = i + prefixLen;
            int nalEnd = annexB.length;
            for (int j = nalStart; j + 3 <= annexB.length; j++) {
                if (annexB[j] == 0 && annexB[j + 1] == 0) {
                    if (annexB[j + 2] == 1) {
                        nalEnd = j;
                        break;
                    }
                    if (j + 3 < annexB.length && annexB[j + 2] == 0 && annexB[j + 3] == 1) {
                        nalEnd = j;
                        break;
                    }
                }
            }
            int nalLen = nalEnd - nalStart;
            if (nalLen > 0) {
                out.write((nalLen >> 24) & 0xFF);
                out.write((nalLen >> 16) & 0xFF);
                out.write((nalLen >> 8) & 0xFF);
                out.write(nalLen & 0xFF);
                out.write(annexB, nalStart, nalLen);
            }
            i = nalEnd;
        }
        return out.size() > 0 ? out.toByteArray() : null;
    }
}
