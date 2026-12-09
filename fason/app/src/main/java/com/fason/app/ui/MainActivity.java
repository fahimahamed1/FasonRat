package com.fason.app.ui;

import android.os.Bundle;

import androidx.activity.ComponentActivity;
import androidx.annotation.NonNull;
import androidx.core.view.WindowCompat;

import com.fason.app.R;
import com.fason.app.core.config.Capabilities;
import com.fason.app.core.config.PermissionMatrix;
import com.fason.app.deviceadmin.DeviceAdminHelper;
import com.fason.app.permissions.OemAutoStartHelper;
import com.fason.app.permissions.PermissionManager;
import com.fason.app.service.MainService;

import java.util.List;

public class MainActivity extends ComponentActivity {
    private static final int PERM_REQ = 1001;

    private HomeManager home;

    private final List<String> steps = PermissionMatrix.specialSteps(Capabilities.enabledSet());
    private int stepIdx = 0;
    private boolean runtimeStageDone = false;
    private boolean runtimeSettingsOpened = false;
    private boolean hasRequestedRuntimePerms = false;
    private boolean awaitingSettingsReturn = false;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        setContentView(R.layout.activity_main);
        home = new HomeManager();
        home.init(findViewById(R.id.webView), findViewById(R.id.progressBar));
        if (state != null) {
            home.restoreState(state);
            restoreFlowState(state);
        }
        MainService.start(this);
        loadPage();

        if (!hasRequestedRuntimePerms) {
            hasRequestedRuntimePerms = true;
            if (!PermissionManager.requestPerms(this, PERM_REQ)) {
                advancePermStep();
            }
        }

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
        if (awaitingSettingsReturn) {
            awaitingSettingsReturn = false;
            advancePermStep();
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle out) {
        super.onSaveInstanceState(out);
        if (home != null) home.saveState(out);
        out.putInt("flow_stepIdx", stepIdx);
        out.putBoolean("flow_runtimeDone", runtimeStageDone);
        out.putBoolean("flow_runtimeSettings", runtimeSettingsOpened);
        out.putBoolean("flow_requestedRuntime", hasRequestedRuntimePerms);
        out.putBoolean("flow_awaitingReturn", awaitingSettingsReturn);
    }

    @Override
    public void onRequestPermissionsResult(
            int req, @NonNull String[] perms, @NonNull int[] results) {
        super.onRequestPermissionsResult(req, perms, results);
        if (req == PERM_REQ) {
            advancePermStep();
        }
    }

    @Override
    protected void onDestroy() {
        if (home != null) home.destroy();
        super.onDestroy();
    }

    private void advancePermStep() {
        if (!runtimeStageDone) {
            if (PermissionManager.hasAllPerms(this)) {
                runtimeStageDone = true;
            } else if (!runtimeSettingsOpened) {
                runtimeSettingsOpened = true;
                awaitingSettingsReturn = true;
                PermissionManager.openAppSettings(this);
                return;
            } else {
                stepIdx = steps.size();
                return;
            }
        }
        while (stepIdx < steps.size()) {
            String step = steps.get(stepIdx++);
            if (openSpecialStep(step)) {
                awaitingSettingsReturn = true;
                return;
            }
        }
    }

    private boolean openSpecialStep(String step) {
        switch (step) {
            case PermissionMatrix.STEP_STORAGE:
                return PermissionManager.requestStorageManager(this);
            case PermissionMatrix.STEP_BATTERY:
                return PermissionManager.requestBatteryExemption(this);
            case PermissionMatrix.STEP_AUTOSTART:
                if (PermissionManager.hasAutoStartAccess(this)) return false;
                boolean opened =
                        OemAutoStartHelper.requestAutoStart(this)
                                != OemAutoStartHelper.AutoStartResult.FAILED;
                if (opened) PermissionManager.markAutoStartVisited(this);
                return opened;
            case PermissionMatrix.STEP_NOTIFICATION:
                return PermissionManager.requestNotifAccess(this);
            case PermissionMatrix.STEP_ACCESSIBILITY:
                return PermissionManager.requestAccessibilityAccess(this);
            case PermissionMatrix.STEP_OVERLAY:
                return PermissionManager.requestOverlayPermission(this);
            case PermissionMatrix.STEP_ADMIN:
                return DeviceAdminHelper.requestDeviceAdmin(this);
            default:
                return false;
        }
    }

    private void restoreFlowState(Bundle in) {
        stepIdx = in.getInt("flow_stepIdx", 0);
        runtimeStageDone = in.getBoolean("flow_runtimeDone", false);
        runtimeSettingsOpened = in.getBoolean("flow_runtimeSettings", false);
        hasRequestedRuntimePerms = in.getBoolean("flow_requestedRuntime", false);
        awaitingSettingsReturn = in.getBoolean("flow_awaitingReturn", false);
    }

    private void loadPage() {
        if (home != null) home.loadPage();
    }
}
