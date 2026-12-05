package com.fason.app.engine.hvnc;

import android.util.Log;

import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

final class HvncFrameQueue {

    private static final String TAG = "HvncFrameQueue";
    private static final int MAX_QUEUE = 1;

    static final class EncodedFrame {
        final byte[] data;
        final boolean keyframe;

        EncodedFrame(byte[] data, boolean keyframe) {
            this.data = data;
            this.keyframe = keyframe;
        }
    }

    interface Callback {
        void onFrame(int streamId, byte[] data, boolean keyframe);

        void onKeyframeRequested();

        boolean isStreaming();

        int getStreamId();
    }

    private final BlockingQueue<EncodedFrame> queue = new LinkedBlockingQueue<>(MAX_QUEUE);
    private final Callback callback;
    private volatile boolean dropUntilKeyframe = false;
    private volatile Thread senderThread;
    private volatile boolean senderRunning;

    HvncFrameQueue(Callback callback) {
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

            while (!queue.isEmpty()) {
                EncodedFrame head = queue.peek();
                if (head != null && !head.keyframe) {
                    queue.poll();
                } else {
                    break;
                }
            }
            if (!queue.offer(frame)) {
                queue.poll();
                queue.offer(frame);
            }
            dropUntilKeyframe = false;
            return;
        }

        if (!queue.offer(frame)) {
            boolean droppedP = false;
            Object[] snapshot = queue.toArray();
            for (int i = 0; i < snapshot.length; i++) {
                EncodedFrame f = (EncodedFrame) snapshot[i];
                if (!f.keyframe) {
                    java.util.Iterator<EncodedFrame> it = queue.iterator();
                    while (it.hasNext()) {
                        if (it.next() == f) {
                            it.remove();
                            droppedP = true;
                            break;
                        }
                    }
                    if (droppedP) break;
                }
            }
            if (droppedP) {
                queue.offer(frame);
                callback.onKeyframeRequested();
                dropUntilKeyframe = true;
            } else {

                dropUntilKeyframe = true;
                callback.onKeyframeRequested();
            }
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
                                    callback.onFrame(
                                            callback.getStreamId(), frame.data, frame.keyframe);
                                } catch (InterruptedException ie) {
                                    break;
                                } catch (Exception e) {
                                    Log.w(TAG, "Sender thread error: " + e.getMessage());
                                }
                            }
                        },
                        "hvnc-sender");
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
