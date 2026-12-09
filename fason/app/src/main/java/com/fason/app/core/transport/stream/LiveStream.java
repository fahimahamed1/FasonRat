package com.fason.app.core.transport.stream;

import com.fason.app.core.network.Link;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

public final class LiveStream {
    private static final int QUEUE_CAPACITY = 2;
    private static final int HIGH_WATER_MARK = 2;
    private static final int LOW_WATER_MARK = 1;
    private static final long POLL_TIMEOUT_MS = 100L;
    private static final long RECONNECT_GRACE_MS = 8_000L;
    private static final long QUEUE_BYTE_BUDGET = 4L * 1024 * 1024;

    private static final class FramePayload {
        final byte[] data;
        final boolean keyframe;

        FramePayload(byte[] data, boolean keyframe) {
            this.data = data;
            this.keyframe = keyframe;
        }
    }

    private final Link link;
    private final int streamId;
    private final Runnable onStop;
    private final Runnable syncFrameRequester;
    private final AtomicInteger seq = new AtomicInteger();
    private final BlockingQueue<FramePayload> queue = new ArrayBlockingQueue<>(QUEUE_CAPACITY);
    private final AtomicBoolean running = new AtomicBoolean(true);
    private final AtomicLong sent = new AtomicLong();
    private final AtomicLong dropped = new AtomicLong();
    private final AtomicBoolean backpressure = new AtomicBoolean();
    private final java.util.function.Consumer<Boolean> backpressureListener;
    private final ExecutorService pump;
    private volatile long disconnectedAt = 0L;
    private final AtomicLong queuedBytes = new AtomicLong();
    private volatile int generation = 0;
    private volatile long startNanoTime = 0L;
    private volatile boolean dropUntilKeyframe = false;
    private volatile long lastSyncRequestAt = 0L;

    public LiveStream(Link link, Runnable onStop) {
        this(link, StreamIdGenerator.get().nextStreamId(), onStop, null);
    }

    public LiveStream(Link link, int streamId, Runnable onStop) {
        this(link, streamId, onStop, null);
    }

    public LiveStream(Link link, int streamId, Runnable onStop, java.util.function.Consumer<Boolean> backpressureListener) {
        this(link, streamId, onStop, backpressureListener, null);
    }

    public LiveStream(
            Link link,
            int streamId,
            Runnable onStop,
            java.util.function.Consumer<Boolean> backpressureListener,
            Runnable syncFrameRequester) {
        this.link = link;
        this.streamId = streamId;
        this.onStop = onStop;
        this.backpressureListener = backpressureListener;
        this.syncFrameRequester = syncFrameRequester;
        this.pump =
                Executors.newSingleThreadExecutor(
                        r -> {
                            Thread t = new Thread(r, "live-pump-" + (streamId & 0xffff));
                            t.setDaemon(true);
                            t.setPriority(Thread.NORM_PRIORITY - 1);
                            return t;
                        });
        this.pump.execute(this::pumpLoop);
    }

    public int streamId() {
        return streamId;
    }

    public long sentCount() {
        return sent.get();
    }

    public long droppedCount() {
        return dropped.get();
    }

    public int queueDepth() {
        return queue.size();
    }

    public boolean isBackpressured() {
        return backpressure.get();
    }

    public boolean isRunning() {
        return running.get();
    }

    public void setGeneration(int gen) {
        this.generation = gen;
    }

    public int generation() {
        return generation;
    }

    public void send(byte[] payload) {
        send(payload, false);
    }

    public void send(byte[] payload, boolean keyframe) {
        if (payload == null || payload.length == 0) return;
        if (!running.get()) return;
        if (!link.isConnected()) {
            if (disconnectedAt == 0L) disconnectedAt = System.currentTimeMillis();
            return;
        }
        disconnectedAt = 0L;

        if (syncFrameRequester != null) {
            if (!keyframe && dropUntilKeyframe) {
                dropped.incrementAndGet();
                requestSyncFrame();
                return;
            }
        }

        FramePayload fp = new FramePayload(payload, keyframe);

        long currentBytes = queuedBytes.get();
        boolean evictedForBudget = false;
        if (currentBytes + payload.length > QUEUE_BYTE_BUDGET) {
            FramePayload evicted;
            while ((evicted = queue.poll()) != null) {
                queuedBytes.addAndGet(-evicted.data.length);
                dropped.incrementAndGet();
                evictedForBudget = true;
                if (queuedBytes.get() + payload.length <= QUEUE_BYTE_BUDGET) break;
            }
        }

        if (syncFrameRequester != null && evictedForBudget && !keyframe) {
            dropUntilKeyframe = true;
            dropped.incrementAndGet();
            requestSyncFrame();
            return;
        }

        if (!queue.offer(fp)) {
            if (keyframe && syncFrameRequester != null) {
                FramePayload oldest = queue.poll();
                FramePayload newest = queue.poll();
                if (newest != null) {
                    dropped.incrementAndGet();
                    queuedBytes.addAndGet(-newest.data.length);
                }
                if (oldest != null) queue.offer(oldest);
                if (queue.offer(fp)) {
                    queuedBytes.addAndGet(payload.length);
                } else {
                    dropped.incrementAndGet();
                    return;
                }
            } else if (syncFrameRequester == null) {
                FramePayload evicted = queue.poll();
                if (evicted != null) {
                    queuedBytes.addAndGet(-evicted.data.length);
                }
                if (queue.offer(fp)) {
                    queuedBytes.addAndGet(payload.length);
                } else {
                    dropped.incrementAndGet();
                    return;
                }
                dropped.incrementAndGet();
                if (backpressure.get() && backpressureListener != null) {
                    try {
                        backpressureListener.accept(true);
                    } catch (Exception ignored) {
                    }
                }
            } else {
                dropUntilKeyframe = true;
                dropped.incrementAndGet();
                requestSyncFrame();
            }
        } else {
            queuedBytes.addAndGet(payload.length);
        }
        if (keyframe) dropUntilKeyframe = false;
        if (queue.size() >= HIGH_WATER_MARK && !backpressure.get()) {
            backpressure.set(true);
            if (backpressureListener != null) {
                try {
                    backpressureListener.accept(true);
                } catch (Exception ignored) {
                }
            }
        }
    }

    private void requestSyncFrame() {
        Runnable r = syncFrameRequester;
        if (r == null) return;
        long now = System.currentTimeMillis();
        if (now - lastSyncRequestAt < 500) return;
        lastSyncRequestAt = now;
        try {
            r.run();
        } catch (Exception ignored) {
        }
    }

    public void stop() {
        if (!running.compareAndSet(true, false)) return;
        pump.shutdown();
        try {
            pump.awaitTermination(500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
        }
        if (onStop != null) {
            try {
                onStop.run();
            } catch (Exception ignored) {
            }
        }
    }

    public void cancel() {
        if (!running.compareAndSet(true, false)) return;
        pump.shutdown();
        try {
            pump.awaitTermination(500, TimeUnit.MILLISECONDS);
        } catch (InterruptedException ignored) {
        }
    }

    private void pumpLoop() {
        try {
            while (true) {
                FramePayload fp;
                try {
                    fp = queue.poll(POLL_TIMEOUT_MS, TimeUnit.MILLISECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                    return;
                }
                if (fp == null) {
                    if (!running.get() && queue.isEmpty()) break;
                    if (!link.isConnected()) {
                        if (disconnectedAt == 0L) {
                            disconnectedAt = System.currentTimeMillis();
                        } else if (System.currentTimeMillis() - disconnectedAt
                                > RECONNECT_GRACE_MS) {
                            terminate();
                            return;
                        }
                    } else {
                        disconnectedAt = 0L;
                    }
                    continue;
                }
                if (!link.isConnected()) {
                    if (disconnectedAt == 0L) {
                        disconnectedAt = System.currentTimeMillis();
                    } else if (System.currentTimeMillis() - disconnectedAt > RECONNECT_GRACE_MS) {
                        terminate();
                        return;
                    }
                    continue;
                }
                disconnectedAt = 0L;
                queuedBytes.addAndGet(-fp.data.length);
                int s = seq.getAndIncrement();
                long ptsUs = computePtsUs();
                int wireFlags = Frame.FLAG_DATA | (fp.keyframe ? Frame.FLAG_KEYFRAME : 0);
                byte[] frame = Frame.encodeV3(streamId, s, ptsUs, generation, wireFlags, fp.data);
                if (!link.send(frame, frame.length)) {
                    terminate();
                    return;
                }
                sent.incrementAndGet();
                if (queue.size() <= LOW_WATER_MARK && backpressure.get()) {
                    backpressure.set(false);
                    if (backpressureListener != null) {
                        try {
                            backpressureListener.accept(false);
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
            if (link.isConnected()) {
                byte[] end =
                        Frame.encodeV3(
                                streamId,
                                seq.getAndIncrement(),
                                computePtsUs(),
                                generation,
                                Frame.FLAG_END,
                                new byte[0]);
                try {
                    link.send(end, end.length);
                } catch (Exception ignored) {
                }
            }
        } catch (Exception t) {
            terminate();
        }
    }

    private long computePtsUs() {
        long now = System.nanoTime();
        if (startNanoTime == 0L) {
            startNanoTime = now;
            return 0L;
        }
        return (now - startNanoTime) / 1000L;
    }

    private void terminate() {
        if (!running.compareAndSet(true, false)) return;
        queue.clear();
        queuedBytes.set(0);
        try {
            pump.shutdownNow();
        } catch (Exception ignored) {
        }
        if (onStop != null) {
            try {
                onStop.run();
            } catch (Exception ignored) {
            }
        }
    }
}
