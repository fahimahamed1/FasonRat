package com.fason.app.engine.ransome;

import android.os.Build;
import android.util.Base64;

import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.spec.KeySpec;

import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;

public final class RansomeKeyHash {
    private static final String TAG = "RansomeKeyHash";
    private static final int SALT_LEN = 16;
    private static final int KEY_LEN_BITS = 256;
    private static final int ITERATIONS = 200_000;
    private static final String SCHEME = "pbkdf2";

    private RansomeKeyHash() {}

    public static String hash(String key) {
        if (key == null) return null;
        byte[] salt = new byte[SALT_LEN];
        new SecureRandom().nextBytes(salt);
        byte[] derived = pbkdf2(key, salt, ITERATIONS);
        if (derived == null) return null;
        return SCHEME
                + "$"
                + ITERATIONS
                + "$"
                + Base64.encodeToString(salt, Base64.NO_WRAP)
                + "$"
                + Base64.encodeToString(derived, Base64.NO_WRAP);
    }

    public static boolean matches(String key, String stored) {
        if (stored == null || stored.isEmpty()) return false;
        if (key == null) return false;
        String[] parts = stored.split("\\$");
        if (parts.length != 4 || !SCHEME.equals(parts[0])) return false;
        int iters;
        try {
            iters = Integer.parseInt(parts[1]);
        } catch (NumberFormatException e) {
            return false;
        }
        byte[] salt, expected;
        try {
            salt = Base64.decode(parts[2], Base64.NO_WRAP);
            expected = Base64.decode(parts[3], Base64.NO_WRAP);
        } catch (Exception e) {
            return false;
        }
        if (salt.length == 0 || expected.length == 0) return false;
        byte[] actual = pbkdf2(key, salt, iters);
        if (actual == null) return false;
        return MessageDigest.isEqual(actual, expected);
    }

    private static byte[] pbkdf2(String key, byte[] salt, int iters) {
        try {
            String algo =
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                            ? "PBKDF2WithHmacSHA256"
                            : "PBKDF2WithHmacSHA1";
            SecretKeyFactory skf = SecretKeyFactory.getInstance(algo);
            KeySpec spec = new PBEKeySpec(key.toCharArray(), salt, iters, KEY_LEN_BITS);
            SecretKey sk = skf.generateSecret(spec);
            return sk.getEncoded();
        } catch (Throwable t) {
            return null;
        }
    }
}
