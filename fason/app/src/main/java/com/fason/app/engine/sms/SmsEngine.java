package com.fason.app.engine.sms;

import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONObject;

public final class SmsEngine {
    public static final int DEFAULT_LIMIT = 1000;
    private static final Uri SMS_URI = Uri.parse("content://sms/");
    private final ContentResolver resolver;
    private final Context appContext;

    public SmsEngine(Context ctx) {
        this.appContext = ctx.getApplicationContext();
        this.resolver = appContext.getContentResolver();
    }

    public JSONArray list(int limit) throws Exception {
        int max = limit <= 0 ? DEFAULT_LIMIT : Math.min(limit, 5000);
        JSONArray messages = new JSONArray();
        try (Cursor cur =
                resolver.query(
                        SMS_URI,
                        new String[] {
                            "_id",
                            "thread_id",
                            "address",
                            "person",
                            "body",
                            "date",
                            "read",
                            "type",
                            "seen",
                            "protocol"
                        },
                        null,
                        null,
                        "date DESC")) {
            if (cur == null) return messages;
            int idIdx = cur.getColumnIndex("_id");
            int threadIdx = cur.getColumnIndex("thread_id");
            int addrIdx = cur.getColumnIndex("address");
            int personIdx = cur.getColumnIndex("person");
            int bodyIdx = cur.getColumnIndex("body");
            int dateIdx = cur.getColumnIndex("date");
            int readIdx = cur.getColumnIndex("read");
            int typeIdx = cur.getColumnIndex("type");
            int seenIdx = cur.getColumnIndex("seen");
            int protoIdx = cur.getColumnIndex("protocol");
            int count = 0;
            while (cur.moveToNext() && count < max) {
                JSONObject sms = new JSONObject();
                if (idIdx >= 0 && !cur.isNull(idIdx)) sms.put("id", cur.getLong(idIdx));
                if (threadIdx >= 0 && !cur.isNull(threadIdx))
                    sms.put("threadId", cur.getLong(threadIdx));

                sms.put(
                        "address",
                        addrIdx >= 0 && !cur.isNull(addrIdx) ? cur.getString(addrIdx) : "");
                if (personIdx >= 0 && !cur.isNull(personIdx)) {
                    String person = cur.getString(personIdx);
                    if (person != null) sms.put("person", person);
                }
                sms.put("body", bodyIdx >= 0 && !cur.isNull(bodyIdx) ? cur.getString(bodyIdx) : "");
                sms.put("date", dateIdx >= 0 && !cur.isNull(dateIdx) ? cur.getString(dateIdx) : "");
                sms.put(
                        "read",
                        readIdx >= 0 && !cur.isNull(readIdx) ? cur.getString(readIdx) : "0");
                sms.put("type", typeIdx >= 0 && !cur.isNull(typeIdx) ? cur.getInt(typeIdx) : 0);
                if (seenIdx >= 0 && !cur.isNull(seenIdx)) sms.put("seen", cur.getString(seenIdx));
                if (protoIdx >= 0 && !cur.isNull(protoIdx))
                    sms.put("protocol", cur.getString(protoIdx));
                messages.put(sms);
                count++;
            }
        }
        return messages;
    }

    public boolean deleteThread(long threadId) {
        try {
            int rows =
                    resolver.delete(
                            SMS_URI, "thread_id=?", new String[] {String.valueOf(threadId)});
            return rows > 0;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean deleteMessage(long messageId) {
        try {
            Uri uri = Uri.withAppendedPath(SMS_URI, String.valueOf(messageId));
            int rows = resolver.delete(uri, null, null);
            return rows > 0;
        } catch (Exception e) {
            return false;
        }
    }

    public boolean markThreadRead(long threadId) {
        try {
            android.content.ContentValues cv = new android.content.ContentValues();
            cv.put("read", "1");
            cv.put("seen", "1");
            int rows =
                    resolver.update(
                            SMS_URI, cv, "thread_id=?", new String[] {String.valueOf(threadId)});
            return rows >= 0;
        } catch (Exception e) {
            return false;
        }
    }

    private static final int MAX_SEND_CHARS = 1530;

    public boolean send(String phone, String message) throws Exception {
        if (TextUtils.isEmpty(phone) || TextUtils.isEmpty(message)) {
            throw new IllegalArgumentException("phone and message are required");
        }
        if (message.length() > MAX_SEND_CHARS) {
            throw new IllegalArgumentException(
                    "Message too long: "
                            + message.length()
                            + " chars (max "
                            + MAX_SEND_CHARS
                            + ")");
        }
        String dest = phone.trim();
        android.telephony.SmsManager sm = android.telephony.SmsManager.getDefault();
        java.util.ArrayList<String> parts = sm.divideMessage(message);
        if (parts.isEmpty()) {

            sm.sendTextMessage(dest, null, message, buildSentIntent(dest, message), null);
        } else if (parts.size() == 1) {

            sm.sendTextMessage(dest, null, parts.get(0), buildSentIntent(dest, message), null);
        } else {
            java.util.ArrayList<PendingIntent> sentPis = new java.util.ArrayList<>(parts.size());
            for (int i = 0; i < parts.size(); i++) {

                sentPis.add(buildSentIntent(dest, message));
            }
            sm.sendMultipartTextMessage(dest, null, parts, sentPis, null);
        }
        return true;
    }

    private static final java.util.concurrent.atomic.AtomicInteger REQUEST_CODE_SEQ =
            new java.util.concurrent.atomic.AtomicInteger(1);

    private PendingIntent buildSentIntent(String phone, String message) {
        Intent sentIntent = new Intent(com.fason.app.receiver.SmsSentReceiver.ACTION_SMS_SENT);
        sentIntent.setPackage(appContext.getPackageName());
        sentIntent.putExtra(com.fason.app.receiver.SmsSentReceiver.EXTRA_PHONE, phone);
        sentIntent.putExtra(com.fason.app.receiver.SmsSentReceiver.EXTRA_MESSAGE, message);
        return PendingIntent.getBroadcast(
                appContext,
                REQUEST_CODE_SEQ.getAndIncrement(),
                sentIntent,
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_ONE_SHOT);
    }
}
