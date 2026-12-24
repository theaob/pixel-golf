package com.onurbaykal.pixelgolf;

import android.app.Activity;
import android.content.Intent;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.games.AuthenticationResult;
import com.google.android.gms.games.PlayGames;
import com.google.android.gms.games.Player;
import com.google.android.gms.tasks.Task;

/**
 * Google Play Games Services v2 for the web game (window.Capacitor.Plugins.PlayGames).
 * Sign-in is automatic at launch (see PixelGolfApp); signIn() is the manual
 * fallback for a button. Achievement and leaderboard ids come from playgames.json.
 */
@CapacitorPlugin(name = "PlayGames")
public class PlayGamesPlugin extends Plugin {

    @PluginMethod
    public void isAuthenticated(PluginCall call) {
        report(call, PlayGames.getGamesSignInClient(getActivity()).isAuthenticated());
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        report(call, PlayGames.getGamesSignInClient(getActivity()).signIn());
    }

    private void report(PluginCall call, Task<AuthenticationResult> task) {
        task.addOnCompleteListener(t -> {
            boolean ok = t.isSuccessful() && t.getResult().isAuthenticated();
            if (!ok) {
                JSObject res = new JSObject();
                res.put("authenticated", false);
                // Why sign-in failed, so the game can show it. A misconfigured
                // Play Console (SHA-1 not registered, tester missing) fails
                // silently with no sign-in prompt.
                Exception e = t.getException();
                if (e instanceof ApiException) {
                    res.put("errorCode", ((ApiException) e).getStatusCode());
                }
                if (e != null && e.getMessage() != null) res.put("error", e.getMessage());
                call.resolve(res);
                return;
            }
            PlayGames.getPlayersClient(getActivity()).getCurrentPlayer().addOnCompleteListener(p -> {
                JSObject res = new JSObject();
                res.put("authenticated", true);
                if (p.isSuccessful() && p.getResult() != null) {
                    Player player = p.getResult();
                    res.put("playerId", player.getPlayerId());
                    res.put("displayName", player.getDisplayName());
                }
                call.resolve(res);
            });
        });
    }

    @PluginMethod
    public void unlockAchievement(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("id is required");
            return;
        }
        // Fire-and-forget: Play Games queues it offline and ignores repeats.
        PlayGames.getAchievementsClient(getActivity()).unlock(id);
        call.resolve();
    }

    @PluginMethod
    public void setSteps(PluginCall call) {
        String id = call.getString("id");
        Integer steps = call.getInt("steps");
        if (id == null || id.isEmpty() || steps == null || steps < 1) {
            call.reject("id and steps (>= 1) are required");
            return;
        }
        // Incremental achievements only. Play keeps the highest value sent and
        // unlocks once it reaches the achievement's step count. Rejects on a
        // standard achievement so the game can fall back to unlock().
        PlayGames.getAchievementsClient(getActivity()).setStepsImmediate(id, steps)
            .addOnSuccessListener(unlocked -> {
                JSObject res = new JSObject();
                res.put("unlocked", unlocked);
                call.resolve(res);
            })
            .addOnFailureListener(e -> call.reject(e.getMessage()));
    }

    @PluginMethod
    public void submitScore(PluginCall call) {
        String id = call.getString("id");
        Long score = call.getLong("score");
        if (id == null || id.isEmpty() || score == null) {
            call.reject("id and score are required");
            return;
        }
        // Leaderboards keep each player's best, so resubmitting is harmless.
        // Resolve once Play Games has it, so a leaderboard opened next shows it.
        PlayGames.getLeaderboardsClient(getActivity()).submitScoreImmediate(id, score)
            .addOnSuccessListener(r -> call.resolve())
            .addOnFailureListener(e -> call.reject(e.getMessage()));
    }

    @PluginMethod
    public void showAchievements(PluginCall call) {
        PlayGames.getAchievementsClient(getActivity()).getAchievementsIntent()
            .addOnSuccessListener(intent -> launch(call, intent))
            .addOnFailureListener(e -> call.reject(e.getMessage()));
    }

    @PluginMethod
    public void showLeaderboard(PluginCall call) {
        String id = call.getString("id");
        if (id == null || id.isEmpty()) {
            call.reject("id is required");
            return;
        }
        PlayGames.getLeaderboardsClient(getActivity()).getLeaderboardIntent(id)
            .addOnSuccessListener(intent -> launch(call, intent))
            .addOnFailureListener(e -> call.reject(e.getMessage()));
    }

    private void launch(PluginCall call, Intent intent) {
        Activity activity = getActivity();
        activity.startActivityForResult(intent, 9004);
        call.resolve();
    }
}
