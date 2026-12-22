package com.onurbaykal.pixelgolf;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.firebase.FirebaseApp;
import com.google.firebase.analytics.FirebaseAnalytics;
import com.google.firebase.analytics.FirebaseAnalytics.ConsentStatus;
import com.google.firebase.analytics.FirebaseAnalytics.ConsentType;
import com.google.firebase.crashlytics.FirebaseCrashlytics;

import java.util.EnumMap;
import java.util.Iterator;
import java.util.Map;

/**
 * Game statistics (Google Analytics for Firebase) and crash reports
 * (Crashlytics) for the web game: window.Capacitor.Plugins.Analytics.
 *
 * Every method is a no-op when Firebase isn't configured (no
 * google-services.json in the build), so debug builds without the secret run
 * as before. The consent decision is made in src/analytics.js from the TCF
 * values that Google's UMP consent form stores; status() hands them over.
 */
@CapacitorPlugin(name = "Analytics")
public class AnalyticsPlugin extends Plugin {

    private boolean available() {
        return !FirebaseApp.getApps(getContext()).isEmpty();
    }

    private FirebaseAnalytics analytics() {
        return FirebaseAnalytics.getInstance(getContext());
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject res = new JSObject();
        res.put("available", available());
        // IAB TCF v2 values written by the UMP SDK (absent outside the EEA/UK/CH).
        // UMP writes them to the default shared preferences file.
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(ctx.getPackageName() + "_preferences", Context.MODE_PRIVATE);
        JSObject tcf = new JSObject();
        Object applies = prefs.getAll().get("IABTCF_gdprApplies");
        if (applies instanceof Integer) tcf.put("gdprApplies", (Integer) applies);
        tcf.put("purposeConsents", prefs.getString("IABTCF_PurposeConsents", ""));
        tcf.put("vendorConsents", prefs.getString("IABTCF_VendorConsents", ""));
        res.put("tcf", tcf);
        call.resolve(res);
    }

    @PluginMethod
    public void applyConsent(PluginCall call) {
        if (!available()) {
            call.resolve();
            return;
        }
        Map<ConsentType, ConsentStatus> map = new EnumMap<>(ConsentType.class);
        map.put(ConsentType.ANALYTICS_STORAGE, granted(call, "analytics"));
        map.put(ConsentType.AD_STORAGE, granted(call, "adStorage"));
        map.put(ConsentType.AD_USER_DATA, granted(call, "adUserData"));
        map.put(ConsentType.AD_PERSONALIZATION, granted(call, "adPersonalization"));
        analytics().setConsent(map);
        FirebaseCrashlytics.getInstance().setCrashlyticsCollectionEnabled(call.getBoolean("crashReports", false));
        call.resolve();
    }

    private static ConsentStatus granted(PluginCall call, String key) {
        return call.getBoolean(key, false) ? ConsentStatus.GRANTED : ConsentStatus.DENIED;
    }

    // The player's "Share anonymous stats" switch. Off stops all collection.
    @PluginMethod
    public void setEnabled(PluginCall call) {
        if (available()) {
            boolean on = call.getBoolean("enabled", true);
            analytics().setAnalyticsCollectionEnabled(on);
            if (!on) FirebaseCrashlytics.getInstance().setCrashlyticsCollectionEnabled(false);
        }
        call.resolve();
    }

    @PluginMethod
    public void logEvent(PluginCall call) {
        String name = call.getString("name");
        if (!available() || name == null) {
            call.resolve();
            return;
        }
        Bundle bundle = new Bundle();
        JSObject params = call.getObject("params", new JSObject());
        for (Iterator<String> it = params.keys(); it.hasNext(); ) {
            String key = it.next();
            Object v = params.opt(key);
            if (v instanceof Integer || v instanceof Long) bundle.putLong(key, ((Number) v).longValue());
            else if (v instanceof Number) bundle.putDouble(key, ((Number) v).doubleValue());
            else if (v != null) bundle.putString(key, v.toString());
        }
        analytics().logEvent(name, bundle);
        call.resolve();
    }

    @PluginMethod
    public void setUserProperty(PluginCall call) {
        String name = call.getString("name");
        if (available() && name != null) analytics().setUserProperty(name, call.getString("value"));
        call.resolve();
    }

    // A JavaScript error, reported to Crashlytics as a non-fatal issue.
    @PluginMethod
    public void recordError(PluginCall call) {
        if (available()) {
            FirebaseCrashlytics crashlytics = FirebaseCrashlytics.getInstance();
            String stack = call.getString("stack", "");
            crashlytics.setCustomKey("js_stack", stack.length() > 1000 ? stack.substring(0, 1000) : stack);
            crashlytics.recordException(new JsError(call.getString("message", "Unknown error")));
        }
        call.resolve();
    }

    static class JsError extends Exception {
        JsError(String message) {
            super(message);
        }
    }
}
