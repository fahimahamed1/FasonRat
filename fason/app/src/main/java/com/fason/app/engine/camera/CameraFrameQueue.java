package com.fason.app.engine.camera;

import android.util.Log;

import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

final class CameraFrameQueue {

    private static final String TAG = "CameraFrameQueue";
    private static final int MAX_QUEUE = 2;

    static final class EncodedFrame {
        final byte[] data;
        final boolean keyframe;

        EncodedFrame(byte[] data, boolean keyframe) {
            this.data = data;
            this.keyframe = keyframe;
        }
    }

    interface Callback {
        void onFrame(byte[] data, boolean keyframe);

        void onKeyframeRequested();

        boolean isStreaming();
    }

    private final BlockingQueue<EncodedFrame> queue = new LinkedBlockingQueue<>(MAX_QUEUE);
    private final Callback callback;
    private volatile boolean dropUntilKeyframe = false;
    private volatile Thread senderThread;
    private volatile boolean senderRunning;

    CameraFrameQueue(Callback callback) {
        this.callback = callback;
    }

    boolean isDropUntilKeyframe() {
        return dropUntilKeyframe;
    }

    void setDropUntilKeyframe(boolean v) {
        this.dropUntilKeyframe = v;
    }

    void clear() {
        queue.clear();
        dropUntilKeyframe = false;
    }

    void offer(EncodedFrame frame) {
        if (frame.keyframe) {
            queue.clear();
            if (!queue.offer(frame)) {
                queue.poll();
                queue.offer(frame);
            }
            dropUntilKeyframe = false;
            return;
        }

        if (dropUntilKeyframe) return;

        if (!queue.offer(frame)) {
            queue.poll();
            if (!queue.offer(frame)) {
                dropUntilKeyframe = true;
                callback.onKeyframeRequested();
                return;
            }
            dropUntilKeyframe = true;
            callback.onKeyframeRequested();
        }
    }

    void startSender() {
        if (senderRunning) return;
        senderRunning = true;
        senderThread =
                new Thread(
                        () -> {
                            while (senderRunning) {
                                try {
                                    EncodedFrame frame = queue.poll(200, TimeUnit.MILLISECONDS);
                                    if (frame == null) continue;
                                    if (!callback.isStreaming()) continue;
                                    callback.onFrame(frame.data, frame.keyframe);
                                } catch (InterruptedException ie) {
                                    break;
                                } catch (Exception e) {
                                    Log.w(TAG, "Sender thread error: " + e.getMessage());
                                }
                            }
                        },
                        "camera-sender");
        senderThread.setDaemon(true);
        senderThread.start();
    }

    void stopSender() {
        senderRunning = false;
        Thread t = senderThread;
        if (t != null) {
            try {
                t.interrupt();
                t.join(2000);
                if (t.isAlive()) {
                    Log.w(TAG, "Sender thread did not terminate in 2s, proceeding anyway");
                }
            } catch (Exception ignored) {
            }
            senderThread = null;
        }
    }
}
