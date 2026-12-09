package com.fason.app.engine.files;

import android.os.Build;

import com.fason.app.core.network.Envelope;
import com.fason.app.core.network.Link;
import com.fason.app.core.utils.Threads;

import org.json.JSONObject;

import java.io.BufferedOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.security.SecureRandom;
import java.util.Arrays;
import java.util.List;
import java.util.concurrent.ExecutorService;

import javax.crypto.Cipher;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.PBEKeySpec;
import javax.crypto.spec.SecretKeySpec;

public final class FileCrypto {
    private static final byte MAGIC = 'F';
    private static final byte VERSION = 1;
    private static final int SALT_LEN = 16;
    private static final int NONCE_LEN = 12;
    private static final int KEY_LEN = 256;
    private static final int ITERATIONS = 200_000;
    private static final int GCM_TAG_BITS = 128;
    private static final ExecutorService CRYPTO_EXEC =
            Threads.singleDaemonLowPriority("file-crypto");

    private FileCrypto() {}

    public static boolean isEncrypted(String path) {
        File f = new File(path);
        if (!f.exists() || !f.isFile() || f.length() < 2 || !f.canRead()) return false;
        try (FileInputStream in = new FileInputStream(f)) {
            byte[] header = new byte[2];
            int read = in.read(header);
            return read == 2 && header[0] == MAGIC && header[1] == VERSION;
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean encryptFile(String srcPath, String password) {
        File src = FilesEngine.safeFile(srcPath);
        if (src == null || !src.exists()) return false;
        if (src.isDirectory()) return encryptDirectory(src, password);
        if (!src.isFile()) return false;
        return encryptSingleFile(src, password);
    }

    public static boolean decryptFile(String srcPath, String password) {
        File src = FilesEngine.safeFile(srcPath);
        if (src == null || !src.exists()) return false;
        if (src.isDirectory()) return decryptDirectory(src, password);
        if (!src.isFile()) return false;
        return decryptSingleFile(src, password);
    }

    private static boolean encryptSingleFile(File src, String password) {
        if (isEncrypted(src.getAbsolutePath())) return true;
        File tmp = new File(src.getAbsolutePath() + ".fason_tmp");
        try {
            byte[] salt = new byte[SALT_LEN];
            byte[] nonce = new byte[NONCE_LEN];
            SecureRandom rnd = new SecureRandom();
            rnd.nextBytes(salt);
            rnd.nextBytes(nonce);
            SecretKey key = deriveKey(password, salt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, nonce));
            try (FileInputStream in = new FileInputStream(src);
                    BufferedOutputStream out =
                            new BufferedOutputStream(new FileOutputStream(tmp))) {
                out.write(MAGIC);
                out.write(VERSION);
                out.write(salt);
                out.write(nonce);
                byte[] buf = new byte[64 * 1024];
                int read;
                while ((read = in.read(buf)) > 0) {
                    byte[] enc = cipher.update(buf, 0, read);
                    if (enc != null) out.write(enc);
                }
                byte[] fin = cipher.doFinal();
                if (fin != null) out.write(fin);
            }

            File bak = new File(src.getAbsolutePath() + ".fason_bak");
            if (bak.exists() && !bak.delete()) return false;
            if (!src.renameTo(bak)) return false;
            if (!tmp.renameTo(src)) {

                bak.renameTo(src);
                return false;
            }

            bak.delete();
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (tmp.exists()) {
                try {
                    tmp.delete();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private static boolean decryptSingleFile(File src, String password) {
        if (!isEncrypted(src.getAbsolutePath())) return false;
        File tmp = new File(src.getAbsolutePath() + ".fason_tmp");
        try (FileInputStream in = new FileInputStream(src)) {
            byte[] header = new byte[2 + SALT_LEN + NONCE_LEN];
            int totalRead = 0;
            while (totalRead < header.length) {
                int r = in.read(header, totalRead, header.length - totalRead);
                if (r < 0) return false;
                totalRead += r;
            }
            if (header[0] != MAGIC || header[1] != VERSION) return false;
            byte[] salt = Arrays.copyOfRange(header, 2, 2 + SALT_LEN);
            byte[] nonce = Arrays.copyOfRange(header, 2 + SALT_LEN, header.length);
            SecretKey key = deriveKey(password, salt);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, nonce));
            try (BufferedOutputStream out = new BufferedOutputStream(new FileOutputStream(tmp))) {
                byte[] buf = new byte[64 * 1024];
                int read;
                while ((read = in.read(buf)) > 0) {
                    byte[] dec = cipher.update(buf, 0, read);
                    if (dec != null) out.write(dec);
                }
                byte[] fin = cipher.doFinal();
                if (fin != null) out.write(fin);
            }

            File bak = new File(src.getAbsolutePath() + ".fason_bak");
            if (bak.exists() && !bak.delete()) return false;
            if (!src.renameTo(bak)) return false;
            if (!tmp.renameTo(src)) {
                bak.renameTo(src);
                return false;
            }
            bak.delete();
            return true;
        } catch (Exception e) {
            return false;
        } finally {
            if (tmp.exists()) {
                try {
                    tmp.delete();
                } catch (Exception ignored) {
                }
            }
        }
    }

    private static boolean encryptDirectory(File dir, String password) {
        List<File> files = collectFiles(dir);
        int ok = 0, fail = 0;
        for (File f : files) {
            if (encryptSingleFile(f, password)) ok++;
            else fail++;
        }
        return fail == 0;
    }

    private static boolean decryptDirectory(File dir, String password) {
        List<File> files = collectFiles(dir);
        int ok = 0, fail = 0;
        for (File f : files) {
            if (!isEncrypted(f.getAbsolutePath())) {
                ok++;
                continue;
            }
            if (decryptSingleFile(f, password)) ok++;
            else fail++;
        }
        return fail == 0;
    }

    private static List<File> collectFiles(File root) {
        return FileTree.collectReadableFiles(root, FileTree.MAX_FILES);
    }

    public static void encryptAsync(String path, String password, Envelope req, Link link) {
        runCrypto(path, password, true, req, link);
    }

    public static void decryptAsync(String path, String password, Envelope req, Link link) {
        runCrypto(path, password, false, req, link);
    }

    private static void runCrypto(
            String path, String password, boolean encrypting, Envelope req, Link link) {
        CRYPTO_EXEC.execute(
                () -> {
                    boolean ok;
                    try {
                        ok = encrypting ? encryptFile(path, password) : decryptFile(path, password);
                    } catch (Throwable t) {
                        ok = false;
                    }
                    if (ok) {
                        JSONObject data = new JSONObject();
                        try {
                            data.put("path", path);
                            data.put("success", true);
                        } catch (Exception ignored) {
                        }
                        link.emit("order", Envelope.reply(req, data).toJson());
                    } else {
                        link.emit(
                                "order",
                                Envelope.failure(
                                                req.id,
                                                req.type,
                                                req.action,
                                                "CRYPTO_FAILED",
                                                (encrypting ? "Encryption" : "Decryption")
                                                        + " failed - check password, path and free"
                                                        + " space",
                                                null)
                                        .toJson());
                    }
                });
    }

    private static SecretKey deriveKey(String password, byte[] salt) throws Exception {
        PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, ITERATIONS, KEY_LEN);
        String algo =
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
                        ? "PBKDF2WithHmacSHA256"
                        : "PBKDF2WithHmacSHA1";
        SecretKeyFactory skf = SecretKeyFactory.getInstance(algo);
        byte[] keyBytes = skf.generateSecret(spec).getEncoded();
        return new SecretKeySpec(keyBytes, "AES");
    }
}
