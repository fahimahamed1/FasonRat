package com.fason.app.ui;

import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import androidx.activity.ComponentActivity;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;

import com.fason.app.engine.Engines;
import com.fason.app.engine.hvnc.HvncEngine;

public class ScreenCaptureProxyActivity extends ComponentActivity {
    private static final String TAG = "ScreenCaptureProxy";
    private ActivityResultLauncher<Intent> captureLauncher;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        captureLauncher =
                registerForActivityResult(
                        new ActivityResultContracts.StartActivityForResult(),
                        result -> {
                            HvncEngine engine = Engines.get() != null ? Engines.get().hvnc() : null;
                            if (engine == null) {
                                finish();
                                return;
                            }
                            if (result.getResultCode() == RESULT_OK && result.getData() != null) {
                                engine.setProjectionResult(
                                        result.getResultCode(), result.getData());
                            } else {
                                engine.clearPendingStart();
                                engine.onAutoAcceptResult(false, "projection_denied");
                            }
                            finish();
                        });
        try {
            HvncEngine engine = Engines.get() != null ? Engines.get().hvnc() : null;
            Intent intent = engine != null ? engine.createScreenCaptureIntent() : null;
            if (intent == null) {
                Log.w(TAG, "No MediaProjectionManager");
                finish();
                return;
            }
            captureLauncher.launch(intent);
        } catch (Exception e) {
            Log.e(TAG, "Screen capture request failed", e);
            finish();
        }
    }
}
