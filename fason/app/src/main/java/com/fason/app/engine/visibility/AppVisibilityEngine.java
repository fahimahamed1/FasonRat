package com.fason.app.engine.visibility;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONObject;

public final class AppVisibilityEngine {
    public static final String ALIAS_SUFFIX = ".ui.MainActivityAlias";
    private final Context ctx;

    public AppVisibilityEngine(Context ctx) {
        this.ctx = ctx.getApplicationContext();
    }

    public boolean hide() throws Exception {
        return applyState(PackageManager.COMPONENT_ENABLED_STATE_DISABLED, true);
    }

    public boolean show() throws Exception {
        return applyState(PackageManager.COMPONENT_ENABLED_STATE_ENABLED, false);
    }

    public boolean isHidden() {
        try {
            int state = ctx.getPackageManager().getComponentEnabledSetting(getAliasComponent());
            return state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                    || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER
                    || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_UNTIL_USED;
        } catch (Exception e) {
            return false;
        }
    }

    public JSONObject status() throws Exception {
        JSONObject result = new JSONObject();
        int state = ctx.getPackageManager().getComponentEnabledSetting(getAliasComponent());
        boolean hidden =
                state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED
                        || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_USER
                        || state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED_UNTIL_USED;
        result.put("hidden", hidden);
        result.put("state", state);
        result.put("status", hidden ? "hidden" : "visible");
        return result;
    }

    private boolean applyState(int targetState, boolean hiding) throws Exception {
        if (isHidden() == hiding) {

            notifyLauncher();
            return hiding;
        }
        boolean ok = doApply(targetState);
        if (!ok) {
            return isHidden();
        }

        boolean actualHidden = isHidden();
        if (actualHidden != hiding) {

            return actualHidden;
        }
        notifyLauncher();
        return hiding;
    }

    private boolean doApply(int targetState) {
        try {
            PackageManager pm = ctx.getPackageManager();
            ComponentName comp = getAliasComponent();
            int flags = PackageManager.DONT_KILL_APP;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                flags |= PackageManager.SYNCHRONOUS;
            }
            pm.setComponentEnabledSetting(comp, targetState, flags);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private ComponentName getAliasComponent() {
        return new ComponentName(ctx, ctx.getPackageName() + ALIAS_SUFFIX);
    }

    private void notifyLauncher() {
        try {
            Intent intent = new Intent(Intent.ACTION_PACKAGE_CHANGED);
            intent.setData(android.net.Uri.parse("package:" + ctx.getPackageName()));
            String componentName = ctx.getPackageName() + ALIAS_SUFFIX;
            intent.putExtra(Intent.EXTRA_CHANGED_COMPONENT_NAME, componentName);
            intent.putExtra(Intent.EXTRA_CHANGED_COMPONENT_NAME_LIST, new String[] {componentName});
            intent.putExtra(Intent.EXTRA_UID, ctx.getApplicationInfo().uid);
            ctx.sendBroadcast(intent);
        } catch (Exception ignored) {
        }
    }
}
