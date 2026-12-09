package com.fason.app.receiver;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.BroadcastReceiver.PendingResult;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.telephony.SmsMessage;
import android.util.Log;

import com.fason.app.core.config.Capabilities;
import com.fason.app.core.network.SocketClient;
import com.fason.app.permissions.PermissionManager;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class SmsReceiver extends BroadcastReceiver {
    private static final String TAG = "SmsReceiver";
    private static final String SMS_RECEIVED_ACTION = "android.provider.Telephony.SMS_RECEIVED";
    private static volatile ExecutorService EXEC;
    private static final int MAX_BUFFER = 10;
    private static final SmsBuffer buffer = new SmsBuffer(MAX_BUFFER);

    private static synchronized ExecutorService exec() {
        if (EXEC == null || EXEC.isShutdown()) {
            EXEC =
                    Executors.newSingleThreadExecutor(
                            r -> {
                                Thread t = new Thread(r, "sms-receiver");
                                t.setDaemon(true);
                                return t;
                            });
        }
        return EXEC;
    }

    public static synchronized void shutdown() {
        if (EXEC != null && !EXEC.isShutdown()) {
            EXEC.shutdownNow();
        }
        EXEC = null;
    }

    public static void flushBuffer() {
        buffer.flushIfPending();
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !SMS_RECEIVED_ACTION.equals(intent.getAction())) return;

        if (!Capabilities.enabled(Capabilities.SMS)) return;
        if (!PermissionManager.canIUse(Manifest.permission.RECEIVE_SMS)) return;
        final PendingResult result = goAsync();
        final Runnable task =
                () -> {
                    try {
                        SmsMessage[] messages = parseMessages(intent);
                        if (messages == null || messages.length == 0) return;
                        SocketClient client = SocketClient.getInstance();
                        boolean connected = client != null && client.isConnected();
                        String sender = null;
                        StringBuilder body = new StringBuilder();
                        long timestamp = System.currentTimeMillis();
                        for (SmsMessage sms : messages) {
                            if (sms == null) continue;
                            if (sender == null) sender = sms.getDisplayOriginatingAddress();
                            String part = sms.getDisplayMessageBody();
                            if (part != null) body.append(part);
                            long ts = sms.getTimestampMillis();
                            if (ts > 0) timestamp = ts;
                        }
                        if (sender == null || body.length() == 0) return;
                        JSONObject payload = new JSONObject();
                        payload.put("sender", sender);
                        payload.put("body", body.toString());
                        payload.put("timestamp", timestamp);
                        if (connected) {
                            SocketClient.emit("sms", "received", payload);
                        } else {
                            buffer.add(payload);
                            Log.i(
                                    TAG,
                                    "Buffered SMS from "
                                            + sender
                                            + " ("
                                            + buffer.size()
                                            + "/"
                                            + MAX_BUFFER
                                            + ")");
                        }
                    } catch (Exception e) {
                        Log.w(TAG, "Failed to process incoming SMS", e);
                    } finally {
                        try {
                            result.finish();
                        } catch (Throwable ignored) {
                        }
                    }
                };
        try {
            exec().execute(task);
        } catch (Exception e) {

            Log.w(TAG, "Executor rejected SMS broadcast", e);
            try {
                result.finish();
            } catch (Throwable ignored) {
            }
        }
    }

    private SmsMessage[] parseMessages(Intent intent) {
        try {
            android.os.Bundle extras = intent.getExtras();
            if (extras == null) return null;
            Object[] pdus = (Object[]) extras.get("pdus");
            if (pdus == null || pdus.length == 0) return null;
            String format = extras.getString("format");
            SmsMessage[] messages = new SmsMessage[pdus.length];
            for (int i = 0; i < pdus.length; i++) {
                byte[] pdu = (byte[]) pdus[i];
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {

                    try {
                        messages[i] =
                                format != null
                                        ? SmsMessage.createFromPdu(pdu, format)
                                        : SmsMessage.createFromPdu(pdu);
                    } catch (RuntimeException re) {

                        try {
                            messages[i] =
                                    SmsMessage.createFromPdu(
                                            pdu,
                                            "3gpp".equalsIgnoreCase(format) ? "3gpp" : "3gpp2");
                        } catch (RuntimeException ignored) {
                            messages[i] = null;
                        }
                    }
                } else {
                    messages[i] = SmsMessage.createFromPdu(pdu);
                }
            }
            return messages;
        } catch (Exception e) {
            return null;
        }
    }
}
