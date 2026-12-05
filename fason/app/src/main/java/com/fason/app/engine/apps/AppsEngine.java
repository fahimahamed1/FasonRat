package com.fason.app.engine.apps;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.BitmapDrawable;
import android.graphics.drawable.Drawable;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import com.fason.app.core.utils.Threads;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.function.Consumer;

public final class AppsEngine {
    private static final String TAG = "AppsEngine";
    private static final int ICON_CACHE_MAX = 128;
    private final Context ctx;
    private final ExecutorService exec = Threads.singleDaemon("apps");
    private final Map<String, byte[]> iconCache =
            Collections.synchronizedMap(
                    new LinkedHashMap<String, byte[]>(64, 0.75f, true) {
                        @Override
                        protected boolean removeEldestEntry(Map.Entry<String, byte[]> eldest) {
                            return size() > ICON_CACHE_MAX;
                        }
                    });

    public AppsEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public void listAsync(boolean includeSystem, Consumer<JSONArray> onResult) {
        exec.execute(
                () -> {
                    try {
                        onResult.accept(list(includeSystem));
                    } catch (Exception e) {
                        Log.w(TAG, "listAsync failed", e);
                        onResult.accept(new JSONArray());
                    }
                });
    }

    public JSONArray list(boolean includeSystem) throws Exception {
        JSONArray apps = new JSONArray();
        PackageManager pm = ctx.getPackageManager();
        List<PackageInfo> packages = pm.getInstalledPackages(PackageManager.GET_META_DATA);
        Collections.sort(
                packages,
                Comparator.comparing(
                        p -> {
                            try {
                                return p.applicationInfo.loadLabel(pm).toString().toLowerCase();
                            } catch (Exception e) {
                                return p.packageName;
                            }
                        }));
        for (PackageInfo pkg : packages) {
            try {
                ApplicationInfo info = pkg.applicationInfo;
                boolean isSystem = (info.flags & ApplicationInfo.FLAG_SYSTEM) != 0;
                if (!includeSystem && isSystem) continue;
                JSONObject app = new JSONObject();
                app.put("name", info.loadLabel(pm).toString());
                app.put("packageName", pkg.packageName);
                app.put("versionName", pkg.versionName != null ? pkg.versionName : "");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    app.put("versionCode", pkg.getLongVersionCode());
                } else {
                    app.put("versionCode", (long) pkg.versionCode);
                }
                app.put("isSystem", isSystem);
                app.put("enabled", info.enabled);
                app.put("targetSdkVersion", info.targetSdkVersion);
                app.put("firstInstallTime", pkg.firstInstallTime);
                app.put("lastUpdateTime", pkg.lastUpdateTime);
                try {
                    String src = info.sourceDir;
                    if (src != null) app.put("size", new File(src).length());
                } catch (Exception ignored) {
                }
                apps.put(app);
            } catch (Exception ignored) {
            }
        }
        return apps;
    }

    public boolean uninstall(String packageName) {
        try {

            Intent intent = new Intent(Intent.ACTION_DELETE);
            intent.setData(Uri.fromParts("package", packageName, null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Uninstall failed for " + packageName, e);
            return false;
        }
    }

    public boolean open(String packageName) {
        try {
            Intent intent = ctx.getPackageManager().getLaunchIntentForPackage(packageName);
            if (intent == null) return false;
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Open failed for " + packageName, e);
            return false;
        }
    }

    public boolean openDetails(String packageName) {
        try {
            Intent intent =
                    new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(android.net.Uri.fromParts("package", packageName, null));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(intent);
            return true;
        } catch (Exception e) {
            Log.w(TAG, "Open details failed for " + packageName, e);
            return false;
        }
    }

    public byte[] getIcon(String packageName) {
        byte[] cached = iconCache.get(packageName);
        if (cached != null) return cached;
        try {
            PackageManager pm = ctx.getPackageManager();
            Drawable icon = pm.getApplicationIcon(packageName);
            if (icon == null) return null;
            Bitmap bitmap;
            boolean ownsBitmap = false;
            if (icon instanceof BitmapDrawable) {
                bitmap = ((BitmapDrawable) icon).getBitmap();

            } else {
                bitmap = Bitmap.createBitmap(96, 96, Bitmap.Config.ARGB_8888);
                ownsBitmap = true;
                Canvas canvas = new Canvas(bitmap);
                icon.setBounds(0, 0, 96, 96);
                icon.draw(canvas);
            }

            Bitmap scaled = Bitmap.createScaledBitmap(bitmap, 48, 48, true);
            boolean ownsScaled = scaled != bitmap;
            ByteArrayOutputStream bos = new ByteArrayOutputStream();

            scaled.compress(Bitmap.CompressFormat.PNG, 100, bos);
            byte[] jpeg = bos.toByteArray();

            if (ownsScaled && scaled != bitmap) scaled.recycle();
            if (ownsBitmap) bitmap.recycle();
            iconCache.put(packageName, jpeg);
            return jpeg;
        } catch (android.content.pm.PackageManager.NameNotFoundException e) {
            Log.w(TAG, "Icon failed, package not found: " + packageName);
            return null;
        } catch (Exception e) {
            Log.w(TAG, "Icon failed for " + packageName, e);
            return null;
        }
    }

    public JSONObject getPermissions(String packageName) {
        JSONObject result = new JSONObject();
        try {
            PackageManager pm = ctx.getPackageManager();
            PackageInfo info = pm.getPackageInfo(packageName, PackageManager.GET_PERMISSIONS);
            JSONArray requested = new JSONArray();
            JSONArray granted = new JSONArray();
            if (info.requestedPermissions != null) {
                for (int i = 0; i < info.requestedPermissions.length; i++) {
                    String perm = info.requestedPermissions[i];
                    requested.put(perm);
                    int flags =
                            info.requestedPermissionsFlags != null
                                            && i < info.requestedPermissionsFlags.length
                                    ? info.requestedPermissionsFlags[i]
                                    : 0;
                    if ((flags & PackageInfo.REQUESTED_PERMISSION_GRANTED) != 0) {
                        granted.put(perm);
                    }
                }
            }
            result.put("packageName", packageName);
            result.put("requested", requested);
            result.put("granted", granted);
        } catch (Exception e) {
            Log.w(TAG, "getPermissions failed for " + packageName, e);
        }
        return result;
    }

    public boolean forceStop(String packageName) {
        try {
            Object am = ctx.getSystemService(Context.ACTIVITY_SERVICE);
            java.lang.reflect.Method m = am.getClass().getMethod("forceStopPackage", String.class);
            m.invoke(am, packageName);
            return true;
        } catch (Exception e) {
            Log.w(
                    TAG,
                    "forceStop failed for " + packageName + " (requires FORCE_STOP_PACKAGES)",
                    e);
            return false;
        }
    }

    public boolean clearCache(String packageName) {
        try {

            java.lang.reflect.Method m = Context.class.getMethod("getExternalCacheDirs");

            android.content.pm.ApplicationInfo ai =
                    ctx.getPackageManager().getApplicationInfo(packageName, 0);
            if (ai != null && ai.dataDir != null) {
                File cacheDir = new File(ai.dataDir, "cache");
                if (cacheDir.exists()) {
                    deleteRecursively(cacheDir);
                }
                File codeCacheDir = new File(ai.dataDir, "code_cache");
                if (codeCacheDir.exists()) {
                    deleteRecursively(codeCacheDir);
                }
            }
            return true;
        } catch (Exception e) {
            Log.w(TAG, "clearCache failed for " + packageName, e);
            return false;
        }
    }

    public boolean clearData(String packageName) {
        try {
            Object am = ctx.getSystemService(Context.ACTIVITY_SERVICE);

            java.lang.Class<?> observerClass =
                    Class.forName("android.content.pm.IPackageDataObserver");
            java.lang.reflect.Method m =
                    am.getClass()
                            .getMethod("clearApplicationUserData", String.class, observerClass);

            Object observer =
                    java.lang.reflect.Proxy.newProxyInstance(
                            observerClass.getClassLoader(),
                            new Class[] {observerClass},
                            (proxy, method, args) -> null);
            m.invoke(am, packageName, observer);
            return true;
        } catch (Exception e) {
            Log.w(
                    TAG,
                    "clearData failed for " + packageName + " (requires CLEAR_APP_USER_DATA)",
                    e);
            return false;
        }
    }

    private static void deleteRecursively(File file) {
        if (file.isDirectory()) {
            File[] children = file.listFiles();
            if (children != null) {
                for (File child : children) deleteRecursively(child);
            }
        }
        file.delete();
    }
}
