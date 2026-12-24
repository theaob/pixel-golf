# Game statistics and crash reports

The Android app sends anonymous game statistics to **Google Analytics for Firebase** and crash reports to **Firebase Crashlytics**. The web version sends nothing.

- JavaScript side: [`src/analytics.js`](../src/analytics.js) (consent, queueing, Firebase limits), wired in `src/main.js`. Coin movements come from `progress.onCoins`.
- Native side: [`AnalyticsPlugin.java`](../android/app/src/main/java/com/onurbaykal/pixelgolf/AnalyticsPlugin.java), registered in `MainActivity`.
- Tests: `tests/analytics.test.js`.

Without `google-services.json` the app builds and runs exactly as before; every call is a no-op.

## Setup (once)

1. In the [Firebase console](https://console.firebase.google.com/), create a project, or add Firebase to the existing Google Cloud project behind Play Games. Turn on Google Analytics when asked.
2. Add an **Android app** with package name `com.onurbaykal.pixelgolf`. Download `google-services.json`.
3. In GitHub → repository **Settings → Secrets and variables → Actions**, add a secret named **`GOOGLE_SERVICES_JSON`** and paste the whole file as its value. CI writes it to `android/app/` before building the debug APK and release AAB (it is git-ignored, so it never lands in the repo).
4. Firebase → **Analytics → Data settings**: set event data retention to **14 months** and turn **off** Google signals (the privacy policy says so).
5. Optional: Project settings → Integrations → link **AdMob** (ad revenue per player) and **Google Play**.
6. Publish the GDPR message in **AdMob → Privacy & messaging**. It's for ads; statistics follow the player's own Share stats answer. Until it is published, the consent check fails with "Publisher misconfiguration", the game can't tell where the player is, and it asks **every** player the Share stats question (stats stay off until they say YES). You don't need "Add purposes for your own use" or any consent mode setting in AdMob.
7. Update the Play data safety form as described in [`store/README.md`](../store/README.md).

## Consent

Two separate answers:

- **Share stats** (the game's own question) decides statistics, crash reports and random map ratings: Firebase collection on/off, `analytics_storage` and Crashlytics. Saved as `statsChoice` (true, false, or null = not asked).
- **Google's consent form** (UMP, AdMob) decides only the advertising consent types (`ad_storage`, `ad_user_data`, `ad_personalization`), and tells the game whether the player is in the EEA, UK or Switzerland (`IABTCF_gdprApplies`).

The manifest starts Firebase with collection off, every consent type denied and Crashlytics off. Then:

| Situation | Statistics, crash reports, map ratings |
| --- | --- |
| Player said YES (question or pause menu) | on, at once (no need to wait for the consent check) |
| Player said NO, or turned SHARE STATS off | off |
| No answer, outside the EEA/UK/CH | on, until they turn it off in the pause menu |
| No answer, EEA/UK/CH, or region unknown (consent check failed, or no answer from it within 15 s) | off, and the title screen asks once: **SHARE STATS?** with equal YES and NO buttons |

Back closes the question without an answer; stats stay off and it's asked again next launch. Events are queued (up to 100) until the answer is known, then sent if the answer allows it, otherwise dropped. A failed consent check is repeated each time the player returns to the title screen, and the privacy options form re-applies the ad consent types.

Ad consent types, in the EEA/UK/CH: all denied unless Google (TCF vendor 755) and purpose 1 are consented; then `ad_storage` granted, `ad_user_data` = purpose 7, `ad_personalization` = purposes 3 and 4. Elsewhere all granted. Consent check failed: all denied.

Saves from before this change: the old switch was on by default, so only an explicit OFF carries over as NO; everyone else counts as not asked.

In Firebase, register the parameters you want in reports as **custom dimensions/metrics** (Analytics → Custom definitions), e.g. `course`, `level_name`, `mode`, `placement`, `source` as dimensions and `strokes`, `seconds`, `to_par` as metrics.

## Random map feedback

After a random map, players can give it 1–5 stars or report a problem; the pause menu has the report too, for maps that can't be finished. The game only asks when the answer would really be recorded: on Android, with Firebase set up, and Share stats on (see Consent above).

If the stars don't show after a random map on Android:

1. **Pause menu has no SHARE STATS button:** the build has no Firebase (`GOOGLE_SERVICES_JSON` secret).
2. **SHARE STATS is OFF:** turn it on.
3. **It's ON but no stars:** the build is older than the Share stats question, or the map wasn't a random one.

To read the answers, first register these in Google Analytics → **Admin → Custom definitions** (they only collect from then on, so do it before release):

- Custom dimensions, event scope: `map_code`, `problem`, `theme`, `outcome`
- Custom metric, event scope: `rating`

Then make a free-form report under **Explore**: rows `map_code`, `problem` and *App version*, value *Event count*, filtered to event name `map_reported`. For ratings, filter to `map_rated`, use rows `theme` or `map_code`, and divide `rating` by *Event count* for the average. Answers take up to a day or two to show up; DebugView shows them at once.

To look at a reported map, check out the version it was played on (a later change to the generator can turn the same code into another map) and rebuild it:

```bash
node -e "import('./src/random-map.js').then(({ randomLevel }) => { const l = randomLevel('GR33N'); console.log(l.theme, 'par', l.par); console.log(l.map.join('\n')); })"
```

JavaScript errors and unhandled promise rejections go to Crashlytics as non-fatal reports (at most 10 per session).

## Checking it works

Install a debug APK built with the secret, then on a computer with `adb`:

```bash
adb shell setprop debug.firebase.analytics.app com.onurbaykal.pixelgolf
```

Open the app and play a hole: events show up within seconds in Firebase → **Analytics → DebugView**. Turn it off with `adb shell setprop debug.firebase.analytics.app .none.`. Crash reports appear in Crashlytics after the app is restarted.
