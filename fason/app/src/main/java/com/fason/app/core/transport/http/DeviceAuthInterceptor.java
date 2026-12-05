package com.fason.app.core.transport.http;

import android.provider.Settings;

import com.fason.app.FasonApp;
import com.fason.app.core.config.Config;

import okhttp3.Interceptor;
import okhttp3.Request;
import okhttp3.Response;

import java.io.IOException;

final class DeviceAuthInterceptor implements Interceptor {
    @Override
    public Response intercept(Chain chain) throws IOException {
        Request req =
                chain.request()
                        .newBuilder()
                        .header("Authorization", "Bearer " + Config.getDeviceSecret())
                        .header("X-Device-Id", deviceId())
                        .build();
        return chain.proceed(req);
    }

    private String deviceId() {
        try {
            String id =
                    Settings.Secure.getString(
                            FasonApp.getContext().getContentResolver(), Settings.Secure.ANDROID_ID);
            return id != null ? id : "unknown";
        } catch (Exception e) {
            return "unknown";
        }
    }
}
