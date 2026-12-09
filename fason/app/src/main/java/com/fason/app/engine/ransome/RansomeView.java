package com.fason.app.engine.ransome;

import android.animation.AnimatorSet;
import android.animation.ArgbEvaluator;
import android.animation.ObjectAnimator;
import android.animation.PropertyValuesHolder;
import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.ShapeDrawable;
import android.graphics.drawable.shapes.RectShape;
import android.text.InputType;
import android.util.Log;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.animation.AccelerateDecelerateInterpolator;
import android.view.animation.CycleInterpolator;
import android.view.inputmethod.EditorInfo;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.res.ResourcesCompat;

import com.fason.app.R;

public final class RansomeView extends FrameLayout {
    private static final String TAG = "RansomeView";

    private String note = "";
    private String manifestId = "";
    private int attemptCount = 0;
    private int cooldownSecondsLeft = 0;

    private View backgroundView;
    private ImageView logoView;
    private EditText keyInput;
    private Button unlockButton;
    private TextView noteView;
    private TextView footerView;
    private TextView countdownView;
    private ProgressBar progress;

    private ValueAnimator gradientAnimator;
    private AnimatorSet pulseAnimatorSet;

    private OnUnlockListener unlockListener;
    private OnCooldownExpiredListener cooldownExpiredListener;

    public interface OnUnlockListener {
        void onUnlockAttempt(String key);
    }

    public interface OnCooldownExpiredListener {
        void onCooldownExpired();
    }

    public void setOnCooldownExpiredListener(OnCooldownExpiredListener l) {
        this.cooldownExpiredListener = l;
    }

    public RansomeView(Context ctx) {
        super(ctx);
        build();
    }

    public void setNote(String text) {
        this.note = text == null ? "" : text;
        if (noteView != null) noteView.setText(note.isEmpty() ? defaultNote() : note);
    }

    public void setManifestId(String id) {
        this.manifestId = id == null ? "" : id;
        updateFooter();
    }

    public void startCooldown(int seconds) {
        this.cooldownSecondsLeft = seconds;
        if (countdownView != null) countdownView.setVisibility(VISIBLE);
        if (unlockButton != null) unlockButton.setEnabled(false);
        if (keyInput != null) keyInput.setEnabled(false);
        removeCallbacks(cooldownTick);
        post(cooldownTick);
    }

    private final Runnable cooldownTick =
            new Runnable() {
                @Override
                public void run() {
                    if (cooldownSecondsLeft <= 0) {
                        if (countdownView != null) countdownView.setVisibility(GONE);
                        if (unlockButton != null) unlockButton.setEnabled(true);
                        if (keyInput != null) keyInput.setEnabled(true);
                        if (keyInput != null) keyInput.requestFocus();

                        if (cooldownExpiredListener != null) {
                            try {
                                cooldownExpiredListener.onCooldownExpired();
                            } catch (Exception ignored) {
                            }
                        }
                        return;
                    }
                    if (countdownView != null) {
                        countdownView.setText("Cooldown: " + cooldownSecondsLeft + "s");
                    }
                    cooldownSecondsLeft--;
                    postDelayed(this, 1000L);
                }
            };

    public void shakeInput() {
        if (keyInput == null) return;
        ObjectAnimator shake =
                ObjectAnimator.ofFloat(keyInput, "translationX", 0, 30, -30, 20, -20, 10, -10, 0);
        shake.setDuration(500);
        shake.setInterpolator(new CycleInterpolator(0.5f));
        shake.start();
        if (keyInput != null) keyInput.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
        if (progress != null) {
            progress.setIndeterminate(false);
            progress.setProgress(0);
        }
    }

    public void setUnlockListener(OnUnlockListener l) {
        this.unlockListener = l;
    }

    private void build() {
        Context ctx = getContext();
        int dp = dp(1);

        backgroundView = new View(ctx);
        backgroundView.setLayoutParams(
                new LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT));
        backgroundView.setBackgroundColor(0xFF1A0606);
        addView(backgroundView);

        LinearLayout card = new LinearLayout(ctx);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setPadding(28 * dp, 48 * dp, 28 * dp, 32 * dp);
        LayoutParams cardLp =
                new LayoutParams(
                        FrameLayout.LayoutParams.MATCH_PARENT,
                        FrameLayout.LayoutParams.MATCH_PARENT);
        cardLp.gravity = Gravity.CENTER;
        card.setLayoutParams(cardLp);
        addView(card);

        logoView = new ImageView(ctx);
        Drawable logo = null;
        try {
            logo = ResourcesCompat.getDrawable(ctx.getResources(), R.drawable.ransome_logo, null);
        } catch (Throwable t) {
            Log.w(TAG, "logo drawable load failed", t);
        }
        if (logo != null) logoView.setImageDrawable(logo);
        int logoSize = 96 * dp;
        logoView.setLayoutParams(new LinearLayout.LayoutParams(logoSize, logoSize));
        logoView.setPadding(0, 0, 0, 12 * dp);
        card.addView(logoView);

        TextView title = new TextView(ctx);
        title.setText("DEVICE LOCKED");
        title.setTextColor(Color.WHITE);
        title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 28);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        title.setLetterSpacing(0.08f);
        LinearLayout.LayoutParams titleLp =
                new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT);
        titleLp.bottomMargin = 6 * dp;
        title.setLayoutParams(titleLp);
        card.addView(title);

        TextView sub = new TextView(ctx);
        sub.setText("Locked by owner");
        sub.setTextColor(0xFFB39A9A);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        sub.setGravity(Gravity.CENTER);
        sub.setPadding(0, 0, 0, 24 * dp);
        card.addView(sub);

        noteView = new TextView(ctx);
        noteView.setText(defaultNote());
        noteView.setTextColor(0xFFE5D5D5);
        noteView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        noteView.setGravity(Gravity.START);
        noteView.setLineSpacing(2 * dp, 1.3f);
        noteView.setPadding(0, 0, 0, 18 * dp);
        card.addView(noteView);

        countdownView = new TextView(ctx);
        countdownView.setVisibility(GONE);
        countdownView.setTextColor(0xFFFFC857);
        countdownView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        countdownView.setGravity(Gravity.CENTER);
        countdownView.setTypeface(Typeface.DEFAULT_BOLD);
        countdownView.setPadding(0, 0, 0, 8 * dp);
        card.addView(countdownView);

        keyInput = new EditText(ctx);
        keyInput.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        keyInput.setHint("Enter key");
        keyInput.setHintTextColor(0xFF996060);
        keyInput.setTextColor(Color.WHITE);
        keyInput.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        keyInput.setSingleLine(true);
        keyInput.setImeOptions(EditorInfo.IME_ACTION_DONE | EditorInfo.IME_FLAG_NO_EXTRACT_UI);
        keyInput.setBackground(makeInputBackground(dp));
        keyInput.setPadding(14 * dp, 12 * dp, 14 * dp, 12 * dp);
        LinearLayout.LayoutParams keyLp =
                new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT);
        keyLp.bottomMargin = 10 * dp;
        keyInput.setLayoutParams(keyLp);
        keyInput.setOnEditorActionListener(
                (v, actionId, e) -> {
                    if (actionId == EditorInfo.IME_ACTION_DONE) {
                        fireUnlock();
                        return true;
                    }
                    return false;
                });
        card.addView(keyInput);

        unlockButton = new Button(ctx);
        unlockButton.setText("UNLOCK DEVICE");
        unlockButton.setTextColor(Color.WHITE);
        unlockButton.setTypeface(Typeface.DEFAULT_BOLD);
        unlockButton.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        unlockButton.setAllCaps(false);
        unlockButton.setBackground(makeButtonBackground(dp));
        unlockButton.setPadding(0, 14 * dp, 0, 14 * dp);
        LinearLayout.LayoutParams btnLp =
                new LinearLayout.LayoutParams(
                        LinearLayout.LayoutParams.MATCH_PARENT,
                        LinearLayout.LayoutParams.WRAP_CONTENT);
        btnLp.bottomMargin = 14 * dp;
        unlockButton.setLayoutParams(btnLp);
        unlockButton.setOnClickListener(v -> fireUnlock());
        card.addView(unlockButton);

        progress = new ProgressBar(ctx, null, android.R.attr.progressBarStyleHorizontal);
        progress.setVisibility(GONE);
        progress.setMax(100);
        progress.setIndeterminate(false);
        LinearLayout.LayoutParams progLp =
                new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 4 * dp);
        progLp.bottomMargin = 16 * dp;
        progress.setLayoutParams(progLp);
        card.addView(progress);

        footerView = new TextView(ctx);
        footerView.setTextColor(0xFF806060);
        footerView.setTextSize(TypedValue.COMPLEX_UNIT_SP, 11);
        footerView.setTypeface(Typeface.MONOSPACE);
        footerView.setGravity(Gravity.CENTER);
        footerView.setPadding(0, 16 * dp, 0, 0);
        updateFooter();
        card.addView(footerView);

        startAnimations();
    }

    private void updateFooter() {
        if (footerView == null) return;
        String shortId =
                manifestId.isEmpty()
                        ? "-"
                        : manifestId.length() > 8 ? manifestId.substring(0, 8) : manifestId;
        footerView.setText("Lock ID: " + shortId + " | Attempts: " + attemptCount);
    }

    private void fireUnlock() {
        String key = keyInput != null ? keyInput.getText().toString() : "";
        if (key.isEmpty()) {
            Toast.makeText(getContext(), "Enter the key", Toast.LENGTH_SHORT).show();
            shakeInput();
            return;
        }
        if (unlockButton != null) unlockButton.setEnabled(false);
        if (progress != null) {
            progress.setVisibility(VISIBLE);
            progress.setIndeterminate(true);
        }
        if (unlockListener != null) unlockListener.onUnlockAttempt(key);
    }

    public void onUnlockFailed() {
        if (unlockButton != null) unlockButton.setEnabled(true);
        if (progress != null) {
            progress.setVisibility(GONE);
            progress.setIndeterminate(false);
        }
        shakeInput();
        attemptCount++;
        updateFooter();
    }

    public void onUnlockSucceeded() {
        if (progress != null) {
            progress.setVisibility(GONE);
            progress.setIndeterminate(false);
        }
        if (unlockButton != null) unlockButton.setEnabled(false);
        if (keyInput != null) keyInput.setEnabled(false);
        if (logoView != null) {
            ObjectAnimator scale =
                    ObjectAnimator.ofPropertyValuesHolder(
                            logoView,
                            PropertyValuesHolder.ofFloat("scaleX", 1f, 1.4f),
                            PropertyValuesHolder.ofFloat("scaleY", 1f, 1.4f));
            scale.setDuration(400);
            scale.start();
        }
    }

    private void startAnimations() {

        try {
            ArgbEvaluator eval = new ArgbEvaluator();
            int[] colors = {0xFF1A0606, 0xFF3D0F0F, 0xFF0A0303, 0xFF2A0808};
            gradientAnimator = ValueAnimator.ofFloat(0, 1);
            gradientAnimator.setDuration(8000);
            gradientAnimator.setRepeatCount(ValueAnimator.INFINITE);
            gradientAnimator.setRepeatMode(ValueAnimator.REVERSE);
            gradientAnimator.setInterpolator(new AccelerateDecelerateInterpolator());
            gradientAnimator.addUpdateListener(
                    a -> {
                        float frac = a.getAnimatedFraction();
                        int n = colors.length - 1;
                        float pos = frac * n;
                        int i = (int) pos;
                        int j = Math.min(i + 1, n);
                        float local = pos - i;
                        int color = (int) eval.evaluate(local, colors[i], colors[j]);
                        if (backgroundView != null) {
                            backgroundView.setBackgroundColor(color);
                            backgroundView.invalidate();
                        }
                    });
            gradientAnimator.start();
        } catch (Throwable t) {
            Log.w(TAG, "gradient anim failed", t);
        }

        if (logoView != null) {
            try {
                AnimatorSet set = new AnimatorSet();
                ObjectAnimator sx = ObjectAnimator.ofFloat(logoView, "scaleX", 1f, 1.1f, 1f);
                ObjectAnimator sy = ObjectAnimator.ofFloat(logoView, "scaleY", 1f, 1.1f, 1f);
                sx.setDuration(1200);
                sy.setDuration(1200);
                sx.setRepeatCount(ValueAnimator.INFINITE);
                sy.setRepeatCount(ValueAnimator.INFINITE);
                sx.setInterpolator(new AccelerateDecelerateInterpolator());
                sy.setInterpolator(new AccelerateDecelerateInterpolator());
                set.playTogether(sx, sy);
                set.start();
                pulseAnimatorSet = set;
            } catch (Throwable t) {
                Log.w(TAG, "pulse anim failed", t);
            }
        }
    }

    private android.graphics.drawable.Drawable makeInputBackground(int dp) {
        ShapeDrawable sd = new ShapeDrawable(new RectShape());
        sd.getPaint().setColor(0x33FFFFFF);
        sd.setPadding(14 * dp, 12 * dp, 14 * dp, 12 * dp);
        return sd;
    }

    private android.graphics.drawable.Drawable makeButtonBackground(int dp) {
        ShapeDrawable sd = new ShapeDrawable(new RectShape());
        sd.getPaint().setColor(0xFFB01818);
        sd.setPadding(0, 14 * dp, 0, 14 * dp);
        return sd;
    }

    private String defaultNote() {
        return "This device is locked.\n\nEnter the key to unlock.\n\n"
                + "Too many tries will pause input.";
    }

    private int dp(int v) {
        return (int)
                TypedValue.applyDimension(
                        TypedValue.COMPLEX_UNIT_DIP,
                        v,
                        getContext().getResources().getDisplayMetrics());
    }

    @Override
    protected void onDetachedFromWindow() {
        super.onDetachedFromWindow();
        if (gradientAnimator != null) gradientAnimator.cancel();
        if (pulseAnimatorSet != null) pulseAnimatorSet.cancel();
        removeCallbacks(cooldownTick);
    }
}
