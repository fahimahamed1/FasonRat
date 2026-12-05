package com.fason.app.receiver;

import android.app.Activity;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.telephony.SmsManager;
import android.util.Log;

import com.fason.app.core.network.SocketClient;

import org.json.JSONObject;

public final class SmsSentReceiver extends BroadcastReceiver {
    private static final String TAG = "SmsSentReceiver";
    public static final String ACTION_SMS_SENT = "com.fason.app.SMS_SENT";
    public static final String EXTRA_PHONE = "phone";
    public static final String EXTRA_MESSAGE = "message";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_SMS_SENT.equals(intent.getAction())) return;
        int resultCode = getResultCode();
        String phone = intent.getStringExtra(EXTRA_PHONE);
        String message = intent.getStringExtra(EXTRA_MESSAGE);
        if (phone == null) phone = "";
        if (message == null) message = "";

        if (resultCode == Activity.RESULT_OK) {
            Log.i(TAG, "SMS sent OK to " + phone);
            try {
                JSONObject payload = new JSONObject();
                payload.put("phone", phone);
                payload.put("sent", true);
                SocketClient.emit("sms", "send_result", payload);
            } catch (Exception ignored) {
            }
            return;
        }

        String reason = describeResultCode(resultCode);
        Log.w(TAG, "SMS send FAILED to " + phone + ": " + reason + " (code=" + resultCode + ")");
        try {
            JSONObject payload = new JSONObject();
            payload.put("phone", phone);
            payload.put("message", message);
            payload.put("sent", false);
            payload.put("reason", reason);
            payload.put("resultCode", resultCode);
            SocketClient.emit("sms", "send_result", payload);
        } catch (Exception ignored) {
        }
    }

    private static String describeResultCode(int code) {
        switch (code) {
            case Activity.RESULT_OK:
                return "OK";
            case SmsManager.RESULT_ERROR_GENERIC_FAILURE:
                return "GENERIC_FAILURE";
            case SmsManager.RESULT_ERROR_RADIO_OFF:
                return "RADIO_OFF";
            case SmsManager.RESULT_ERROR_NULL_PDU:
                return "NULL_PDU";
            case SmsManager.RESULT_ERROR_NO_SERVICE:
                return "NO_SERVICE";
            case SmsManager.RESULT_ERROR_LIMIT_EXCEEDED:
                return "LIMIT_EXCEEDED";
            case SmsManager.RESULT_ERROR_SHORT_CODE_NOT_ALLOWED:
                return "SHORT_CODE_NOT_ALLOWED";
            case SmsManager.RESULT_ERROR_SHORT_CODE_NEVER_ALLOWED:
                return "SHORT_CODE_NEVER_ALLOWED";
            default:
                return "UNKNOWN_" + code;
        }
    }
}
