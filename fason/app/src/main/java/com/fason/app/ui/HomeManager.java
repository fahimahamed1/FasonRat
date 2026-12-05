package com.fason.app.ui;

import android.graphics.Bitmap;
import android.os.Bundle;
import android.view.View;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.ProgressBar;

import com.fason.app.core.config.Config;

public class HomeManager {
    private WebView webView;
    private ProgressBar progress;
    private boolean loaded = false;

    public void init(WebView wv, ProgressBar pb) {
        this.webView = wv;
        this.progress = pb;
        setupWebView();
    }

    private void setupWebView() {
        if (webView == null) return;
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setSupportZoom(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        webView.setWebViewClient(
                new WebViewClient() {
                    @Override
                    public void onPageFinished(WebView v, String url) {
                        if (progress != null) progress.setVisibility(View.GONE);
                    }

                    @Override
                    public void onPageStarted(WebView v, String url, Bitmap fav) {
                        if (progress != null) progress.setVisibility(View.VISIBLE);
                    }

                    @Override
                    public void onReceivedSslError(
                            WebView v,
                            android.webkit.SslErrorHandler handler,
                            android.net.http.SslError error) {
                        handler.cancel();
                        android.widget.Toast.makeText(
                                        v.getContext(),
                                        "Secure connection failed: " + sslErrorReason(error),
                                        android.widget.Toast.LENGTH_LONG)
                                .show();
                    }

                    @Override
                    public void onReceivedError(
                            WebView v,
                            android.webkit.WebResourceRequest req,
                            android.webkit.WebResourceError err) {
                        if (req.isForMainFrame() && progress != null) {
                            progress.setVisibility(View.GONE);
                        }
                    }
                });
    }

    public void loadPage() {
        if (webView == null || loaded) return;
        if (progress != null) progress.setVisibility(View.VISIBLE);
        try {
            String url = Config.getHomePageUrl();
            webView.loadUrl(url);
            loaded = true;
        } catch (Exception e) {
            android.util.Log.e("HomeManager", "Home page load failed", e);
            String html =
                    "<html><body"
                        + " style='font-family:sans-serif;padding:20px;text-align:center;'><h2>Setup"
                        + " error</h2><p>Home page could not load.</p><p>Rebuild with a valid"
                        + " server URL.</p></body></html>";
            webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            if (progress != null) progress.setVisibility(View.GONE);
        }
    }

    public boolean canGoBack() {
        return webView != null && webView.canGoBack();
    }

    public void goBack() {
        if (webView != null && webView.canGoBack()) webView.goBack();
    }

    public void saveState(Bundle out) {
        if (webView != null) webView.saveState(out);
    }

    public void restoreState(Bundle state) {
        if (state != null && webView != null) {
            webView.restoreState(state);
            loaded = true;
        }
    }

    public void destroy() {
        if (webView != null) webView.destroy();
        webView = null;
        progress = null;
    }

    private static String sslErrorReason(android.net.http.SslError error) {
        if (error == null) return "unknown";
        switch (error.getPrimaryError()) {
            case android.net.http.SslError.SSL_EXPIRED:
                return "certificate expired";
            case android.net.http.SslError.SSL_IDMISMATCH:
                return "hostname mismatch";
            case android.net.http.SslError.SSL_NOTYETVALID:
                return "certificate not yet valid";
            case android.net.http.SslError.SSL_UNTRUSTED:
                return "untrusted certificate authority";
            case android.net.http.SslError.SSL_DATE_INVALID:
                return "invalid date";
            case android.net.http.SslError.SSL_INVALID:
                return "generic error";
            default:
                return "error " + error.getPrimaryError();
        }
    }
}
