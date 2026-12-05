package com.fason.app.ui;

import android.os.Bundle;

import androidx.activity.ComponentActivity;
import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;

import com.fason.app.R;
import com.fason.app.service.MainService;

public class MainActivity extends ComponentActivity {
    private HomeManager home;
    private PermissionSetupController permController;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);
        home = new HomeManager();
        home.init(findViewById(R.id.webView), findViewById(R.id.progressBar));
        if (state != null) {
            home.restoreState(state);
        }
        permController = new PermissionSetupController(this);
        permController.onCreate(state);
        MainService.start(this);
        loadPage();

        final PermissionSetupController ctrl = permController;
        findViewById(R.id.permOverlay).postDelayed(ctrl::autoStartFirstMissing, 600);
        getOnBackPressedDispatcher()
                .addCallback(
                        this,
                        new androidx.activity.OnBackPressedCallback(true) {
                            @Override
                            public void handleOnBackPressed() {
                                if (home != null && home.canGoBack()) {
                                    home.goBack();
                                } else {
                                    setEnabled(false);
                                    onBackPressed();
                                }
                            }
                        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (permController != null) permController.onResume();
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle out) {
        super.onSaveInstanceState(out);
        if (home != null) home.saveState(out);
        if (permController != null) permController.onSaveInstanceState(out);
    }

    @Override
    protected void onDestroy() {
        if (home != null) home.destroy();
        super.onDestroy();
    }

    @Override
    public void onRequestPermissionsResult(
            int req, @NonNull String[] perms, @NonNull int[] results) {
        super.onRequestPermissionsResult(req, perms, results);
        if (permController != null) {
            permController.onRequestPermissionsResult(req);
        }
    }

    private void loadPage() {
        if (home != null) home.loadPage();
    }
}
