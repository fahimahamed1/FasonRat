package com.fason.app.core.transport.http;

import com.fason.app.core.config.Config;

import okhttp3.ConnectionPool;
import okhttp3.ConnectionSpec;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.TlsVersion;

import java.util.Arrays;
import java.util.concurrent.TimeUnit;

public final class HttpChannel {
    private static volatile HttpChannel instance;

    private final OkHttpClient client;

    private HttpChannel() {

        ConnectionSpec modern =
                new ConnectionSpec.Builder(ConnectionSpec.MODERN_TLS)
                        .tlsVersions(TlsVersion.TLS_1_3, TlsVersion.TLS_1_2)
                        .build();

        this.client =
                new OkHttpClient.Builder()
                        .connectTimeout(15, TimeUnit.SECONDS)
                        .readTimeout(60, TimeUnit.SECONDS)
                        .writeTimeout(60, TimeUnit.SECONDS)
                        .connectionPool(new ConnectionPool(5, 5, TimeUnit.MINUTES))
                        .retryOnConnectionFailure(true)
                        .followRedirects(true)
                        .followSslRedirects(true)
                        .connectionSpecs(Arrays.asList(modern, ConnectionSpec.CLEARTEXT))
                        .addInterceptor(new DeviceAuthInterceptor())
                        .build();
    }

    public static HttpChannel get() {
        if (instance == null) {
            synchronized (HttpChannel.class) {
                if (instance == null) instance = new HttpChannel();
            }
        }
        return instance;
    }

    public OkHttpClient client() {
        return client;
    }

    public Request.Builder requestFor(String absoluteUrl) {
        return new Request.Builder().url(absoluteUrl);
    }

    public Request.Builder request(String path) {
        return new Request.Builder().url(Config.getApiBaseUrl() + path);
    }
}
