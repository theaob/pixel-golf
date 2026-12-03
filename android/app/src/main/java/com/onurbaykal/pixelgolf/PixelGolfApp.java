package com.onurbaykal.pixelgolf;

import android.app.Application;

import com.google.android.gms.games.PlayGamesSdk;

public class PixelGolfApp extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        // Play Games Services v2: starts automatic sign-in for returning players.
        PlayGamesSdk.initialize(this);
    }
}
