package com.fason.app.engine.hvnc;

import org.json.JSONObject;

public final class StreamProfile {

    public enum Preset {
        LOW,
        STANDARD,
        HIGH
    }

    public final int fps;
    public final int scalePct;
    public final int quality;
    public final int iframeInterval;

    private StreamProfile(int fps, int scale, int quality) {
        this.fps = fps;
        this.scalePct = scale;
        this.quality = quality;
        this.iframeInterval = 1;
    }

    public static StreamProfile of(Preset preset) {
        switch (preset) {
            case LOW:
                return new StreamProfile(15, 40, 45);
            case HIGH:
                return new StreamProfile(30, 75, 80);
            case STANDARD:
            default:
                return new StreamProfile(20, 50, 60);
        }
    }

    public static StreamProfile fromJson(JSONObject data) {
        if (data == null) return of(Preset.STANDARD);
        String name = data.optString("preset", "standard");
        try {
            return of(Preset.valueOf(name.toUpperCase()));
        } catch (Exception e) {
            return of(Preset.STANDARD);
        }
    }

    public Preset preset() {

        if (fps == 15 && scalePct == 40 && quality == 45) return Preset.LOW;
        if (fps == 30 && scalePct == 75 && quality == 80) return Preset.HIGH;
        return Preset.STANDARD;
    }

    public String presetName() {
        return preset().name().toLowerCase();
    }

    public int computeBitrate(int screenW, int screenH) {
        int encW = Math.max(2, screenW * scalePct / 100) & ~1;
        int encH = Math.max(2, screenH * scalePct / 100) & ~1;
        double factor = 0.35 * quality / 100.0;
        long bitrate = (long) ((long) encW * encH * fps * factor);
        return (int) Math.max(100_000, Math.min(bitrate, 8_000_000));
    }

    public int[] encodedDimensions(int screenW, int screenH) {
        return new int[] {
            Math.max(2, screenW * scalePct / 100) & ~1, Math.max(2, screenH * scalePct / 100) & ~1
        };
    }
}
