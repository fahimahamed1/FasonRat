package com.fason.app.engine.mic;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioFormat;
import android.media.AudioRecord;
import android.media.MediaRecorder;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

import com.fason.app.core.utils.Threads;
import com.fason.app.engine.ServicePort;

import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.atomic.AtomicBoolean;

public final class MicEngine {
    public interface FileCallback {
        void onStatus(String status, int seconds);

        void onFile(File file);

        void onError(String message);
    }

    public interface StreamCallback {
        void onChunk(byte[] pcm);

        void onStatus(String status);

        void onError(String message);
    }

    private final Context ctx;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final ExecutorService exec = Threads.singleDaemon("mic");
    private final AtomicBoolean recording = new AtomicBoolean(false);
    private final AtomicBoolean streaming = new AtomicBoolean(false);
    private final Object stopLock = new Object();
    private final Object stateLock = new Object();
    private volatile MediaRecorder recorder;
    private volatile File audioFile;
    private volatile Runnable stopTask;
    private volatile PowerManager.WakeLock recWakeLock;
    private volatile PowerManager.WakeLock streamWakeLock;
    private volatile Thread streamThread;
    private volatile AudioRecord audioRecord;

    public MicEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public boolean isRecording() {
        return recording.get();
    }

    public boolean isStreaming() {
        return streaming.get();
    }

    private boolean hasMicPermission() {
        return ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    public void start(int seconds, int bitrate, FileCallback cb) {
        if (!hasMicPermission()) {
            cb.onError("Microphone permission not granted");
            return;
        }
        if (seconds <= 0 || seconds > 3600) {
            cb.onError("Invalid duration: " + seconds);
            return;
        }
        synchronized (stateLock) {
            if (streaming.get()) {
                cb.onError("Cannot record while streaming");
                return;
            }
            if (recording.get()) {
                cb.onError("Already recording");
                return;
            }
            recording.set(true);
        }
        acquireRecWakeLock();
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        try {
            File cache = ctx.getCacheDir();
            if (cache == null) {
                failStart(cb, "No cache dir");
                return;
            }
            audioFile = File.createTempFile("rec_", ".mp4", cache);
            recorder = new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.MIC);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.MPEG_4);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioEncodingBitRate(Math.max(32000, Math.min(bitrate, 256000)));
            recorder.setAudioSamplingRate(44100);
            recorder.setOutputFile(audioFile.getAbsolutePath());
            recorder.prepare();
            recorder.start();
            stopTask = () -> stop(cb);
            handler.postDelayed(stopTask, seconds * 1000L);
            cb.onStatus("recording", seconds);
        } catch (Exception e) {
            failStart(cb, "Recording failed: " + e.getMessage());
        }
    }

    private void failStart(FileCallback cb, String message) {
        recording.set(false);
        cleanupRecorder();
        if (audioFile != null) {
            audioFile.delete();
            audioFile = null;
        }
        releaseRecWakeLock();
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        cb.onError(message);
    }

    public void stop(FileCallback cb) {
        synchronized (stopLock) {
            if (!recording.get()) {
                if (cb != null) cb.onStatus("stopped", 0);
                return;
            }
            if (stopTask != null) {
                handler.removeCallbacks(stopTask);
                stopTask = null;
            }
            final File fileToSend;
            try {
                if (recorder != null) {
                    try {
                        recorder.stop();
                    } catch (Exception ignored) {
                    }
                    try {
                        recorder.release();
                    } catch (Exception ignored) {
                    }
                    recorder = null;
                }
            } catch (Exception ignored) {
            } finally {
                fileToSend = audioFile;
                audioFile = null;
            }
            recording.set(false);
            ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            releaseRecWakeLock();
            if (fileToSend == null || !fileToSend.exists() || fileToSend.length() == 0) {
                if (fileToSend != null) fileToSend.delete();
                if (cb != null) cb.onError("Recording empty or failed");
                return;
            }
            if (cb != null) {
                cb.onStatus("stopped", 0);
                final File f = fileToSend;
                try {
                    exec.execute(() -> cb.onFile(f));
                } catch (RejectedExecutionException e) {
                    Thread t = new Thread(() -> cb.onFile(f), "mic-file-cb");
                    t.setDaemon(true);
                    t.start();
                }
            } else {
                fileToSend.delete();
            }
        }
    }

    public void startStream(int sampleRate, StreamCallback cb) {
        if (!hasMicPermission()) {
            cb.onError("Microphone permission not granted");
            return;
        }
        synchronized (stateLock) {
            if (recording.get()) {
                cb.onError("Cannot stream while recording");
                return;
            }
            if (streaming.get()) {
                cb.onError("Already streaming");
                return;
            }
            streaming.set(true);
        }
        int rate = sampleRate >= 8000 && sampleRate <= 48000 ? sampleRate : 8000;
        acquireStreamWakeLock();
        ServicePort.fgsRequest(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
        int minBuf =
                AudioRecord.getMinBufferSize(
                        rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT);
        int bufSize = Math.max(minBuf * 2, 4096);
        try {
            final AudioRecord ar =
                    new AudioRecord(
                            MediaRecorder.AudioSource.MIC,
                            rate,
                            AudioFormat.CHANNEL_IN_MONO,
                            AudioFormat.ENCODING_PCM_16BIT,
                            bufSize);
            if (ar.getState() != AudioRecord.STATE_INITIALIZED) {
                try {
                    ar.release();
                } catch (Exception ignored) {
                }
                streaming.set(false);
                releaseStreamWakeLock();
                ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
                cb.onError("AudioRecord init failed");
                return;
            }
            audioRecord = ar;
            ar.startRecording();
            cb.onStatus("streaming");
            streamThread =
                    new Thread(
                            () -> {
                                byte[] buf = new byte[bufSize];
                                try {
                                    while (streaming.get() && !Thread.interrupted()) {
                                        int read = ar.read(buf, 0, buf.length);
                                        if (read > 0) {
                                            byte[] chunk = new byte[read];
                                            System.arraycopy(buf, 0, chunk, 0, read);
                                            cb.onChunk(chunk);
                                        } else if (read < 0) {
                                            cb.onError("Mic read failed");
                                            break;
                                        }
                                    }
                                } catch (Exception ignored) {
                                } finally {
                                    try {
                                        ar.stop();
                                    } catch (Exception ignored) {
                                    }
                                    try {
                                        ar.release();
                                    } catch (Exception ignored) {
                                    }
                                    if (audioRecord == ar) audioRecord = null;
                                    if (streaming.compareAndSet(true, false)) {
                                        releaseStreamWakeLock();
                                        ServicePort.fgsRelease(
                                                ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
                                    }
                                }
                            },
                            "mic-stream");
            streamThread.start();
        } catch (Exception e) {
            if (audioRecord != null) {
                try {
                    audioRecord.release();
                } catch (Exception ignored) {
                }
                audioRecord = null;
            }
            streaming.set(false);
            releaseStreamWakeLock();
            ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
            cb.onError("Stream start failed: " + e.getMessage());
        }
    }

    public void stopStream() {
        if (!streaming.compareAndSet(true, false)) return;
        if (streamThread != null) {
            streamThread.interrupt();
            streamThread = null;
        }
        releaseStreamWakeLock();
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    }

    public void shutdown() {
        stopStream();
        if (recording.get()) stop(null);
        if (stopTask != null) {
            handler.removeCallbacks(stopTask);
            stopTask = null;
        }
        if (audioRecord != null) {
            try {
                audioRecord.stop();
            } catch (Exception ignored) {
            }
            try {
                audioRecord.release();
            } catch (Exception ignored) {
            }
            audioRecord = null;
        }
        cleanupRecorder();
        if (audioFile != null) {
            audioFile.delete();
            audioFile = null;
        }
        releaseRecWakeLock();
        releaseStreamWakeLock();
        ServicePort.fgsRelease(ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE);
    }

    private void cleanupRecorder() {
        if (recorder != null) {
            try {
                recorder.release();
            } catch (Exception ignored) {
            }
            recorder = null;
        }
    }

    private void acquireRecWakeLock() {
        try {
            if (recWakeLock == null) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    recWakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fason:mic_rec");
                    recWakeLock.setReferenceCounted(false);
                }
            }
            if (recWakeLock != null && !recWakeLock.isHeld()) {
                recWakeLock.acquire(65 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseRecWakeLock() {
        try {
            if (recWakeLock != null && recWakeLock.isHeld()) recWakeLock.release();
        } catch (Exception ignored) {
        }
    }

    private void acquireStreamWakeLock() {
        try {
            if (streamWakeLock == null) {
                PowerManager pm = (PowerManager) ctx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    streamWakeLock =
                            pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "fason:mic_stream");
                    streamWakeLock.setReferenceCounted(false);
                }
            }
            if (streamWakeLock != null && !streamWakeLock.isHeld()) {
                streamWakeLock.acquire(65 * 60 * 1000L);
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseStreamWakeLock() {
        try {
            if (streamWakeLock != null && streamWakeLock.isHeld()) streamWakeLock.release();
        } catch (Exception ignored) {
        }
    }
}
