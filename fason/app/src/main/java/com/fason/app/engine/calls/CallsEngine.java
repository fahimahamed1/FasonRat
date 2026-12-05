package com.fason.app.engine.calls;

import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;
import android.util.Log;

import com.fason.app.core.utils.Threads;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.ExecutorService;
import java.util.function.Consumer;

public final class CallsEngine {
    private static final String TAG = "CallsEngine";
    public static final int DEFAULT_LIMIT = 1000;
    private final ContentResolver resolver;
    private final Context ctx;
    private final ExecutorService exec = Threads.singleDaemon("calls");

    public CallsEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
        this.resolver = this.ctx.getContentResolver();
    }

    public void listAsync(int limit, Consumer<JSONArray> onResult) {
        exec.execute(
                () -> {
                    try {
                        onResult.accept(list(limit));
                    } catch (Exception e) {
                        Log.w(TAG, "listAsync failed", e);
                        onResult.accept(new JSONArray());
                    }
                });
    }

    public JSONArray list(int limit) throws Exception {
        int max = limit <= 0 ? DEFAULT_LIMIT : Math.min(limit, 5000);
        JSONArray calls = new JSONArray();

        try (Cursor cur =
                resolver.query(
                        CallLog.Calls.CONTENT_URI,
                        new String[] {
                            CallLog.Calls._ID,
                            CallLog.Calls.NUMBER,
                            CallLog.Calls.CACHED_NAME,
                            CallLog.Calls.DURATION,
                            CallLog.Calls.DATE,
                            CallLog.Calls.TYPE,
                            CallLog.Calls.COUNTRY_ISO,
                            CallLog.Calls.PHONE_ACCOUNT_ID
                        },
                        null,
                        null,
                        CallLog.Calls.DATE + " DESC")) {
            if (cur == null) return calls;
            int idIdx = cur.getColumnIndex(CallLog.Calls._ID);
            int numIdx = cur.getColumnIndex(CallLog.Calls.NUMBER);
            int nameIdx = cur.getColumnIndex(CallLog.Calls.CACHED_NAME);
            int durIdx = cur.getColumnIndex(CallLog.Calls.DURATION);
            int dateIdx = cur.getColumnIndex(CallLog.Calls.DATE);
            int typeIdx = cur.getColumnIndex(CallLog.Calls.TYPE);
            int isoIdx = cur.getColumnIndex(CallLog.Calls.COUNTRY_ISO);
            int acctIdx = cur.getColumnIndex(CallLog.Calls.PHONE_ACCOUNT_ID);
            int count = 0;
            while (cur.moveToNext() && count < max) {
                JSONObject call = new JSONObject();
                if (idIdx >= 0 && !cur.isNull(idIdx)) call.put("id", cur.getLong(idIdx));

                call.put("number", numIdx >= 0 && !cur.isNull(numIdx) ? cur.getString(numIdx) : "");
                call.put(
                        "name", nameIdx >= 0 && !cur.isNull(nameIdx) ? cur.getString(nameIdx) : "");
                call.put(
                        "duration",
                        durIdx >= 0 && !cur.isNull(durIdx) ? cur.getString(durIdx) : "0");
                call.put(
                        "date", dateIdx >= 0 && !cur.isNull(dateIdx) ? cur.getString(dateIdx) : "");
                call.put("type", typeIdx >= 0 && !cur.isNull(typeIdx) ? cur.getInt(typeIdx) : -1);
                if (isoIdx >= 0 && !cur.isNull(isoIdx)) {
                    String iso = cur.getString(isoIdx);
                    if (iso != null) call.put("countryIso", iso);
                }
                if (acctIdx >= 0 && !cur.isNull(acctIdx)) {
                    String acct = cur.getString(acctIdx);
                    if (acct != null && !acct.isEmpty()) call.put("phoneAccountId", acct);
                }
                calls.put(call);
                count++;
            }
        }
        return calls;
    }

    public boolean delete(long id) {
        try {
            int rows =
                    resolver.delete(
                            CallLog.Calls.CONTENT_URI,
                            CallLog.Calls._ID + "=?",
                            new String[] {String.valueOf(id)});
            return rows > 0;
        } catch (Exception e) {
            Log.w(TAG, "Delete failed for " + id, e);
            return false;
        }
    }

    public int clearAll() {
        try {
            return resolver.delete(CallLog.Calls.CONTENT_URI, null, null);
        } catch (Exception e) {
            Log.w(TAG, "Clear all failed", e);
            return -1;
        }
    }

    public boolean dial(String number) {
        try {

            String encoded = android.net.Uri.encode(number);
            Intent intent = new Intent(Intent.ACTION_CALL);
            intent.setData(Uri.parse("tel:" + encoded));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (SecurityException e) {

            Log.w(TAG, "Dial denied (SecurityException) for " + number, e);
            return false;
        } catch (Exception e) {
            Log.w(TAG, "Dial failed for " + number, e);
            return false;
        }
    }
}
