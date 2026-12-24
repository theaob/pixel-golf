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
6. Publish the GDPR message in **AdMob → Privacy & messaging**. Until it is published, the consent check fails with "Publisher misconfiguration", and the app keeps statistics in denied mode for everyone (anonymous counts only, no per-player retention, no crash reports).
7. Update the Play data safety form as described in [`store/README.md`](../store/README.md).

## Consent

The Android manifest starts Firebase with every consent type denied and Crashlytics off. After Google's consent check (UMP) in `src/ads.js`, `analytics.applyConsent` sets:

| Situation | Analytics storage | Ad storage / user data / personalisation | Crash reports |
| --- | --- | --- | --- |
| Consent not required (outside EEA, UK, CH) | granted | granted | on |
| EEA/UK/CH, from the TCF answer (Google vendor 755 plus purposes) | purpose 1 and 8 or 9 | 1 / 1+7 / 1+3+4 | follows analytics |
| Consent check failed, or no answer within 15 s | denied | denied | off |

A failed check is repeated each time the player returns to the title screen. The privacy options form (pause menu) re-applies consent. **Pause menu → Share stats** turns all collection off (`setAnalyticsCollectionEnabled(false)`, Crashlytics off). Events before consent is known are queued (up to 100) and then sent.

## Events

| Event | When | Parameters |
| --- | --- | --- |
| `level_start` | A hole starts | `level_name` (`front:8`, or `daily`), `course`, `hole`, `mode` (round / single / daily / cup / random), `map_code` (random maps), `par`, `club`, `ball` |
| `level_end` | Ball drops or is picked up | the above, plus `success`, `strokes`, `to_par`, `stars`, `new_stars`, `seconds`, `penalties`, `mulligan` |
| `hole_quit` | Quit or restart before the ball drops | hole params, `how` (quit / restart / new_map), `strokes`, `seconds` |
| `round_complete` | Full course finished | `course`, `strokes`, `to_par`, `new_best` |
| `course_unlocked` | A course opens | `course`, `stars` |
| `daily_hole_complete` | First daily finish of the day | `daily`, `strokes`, `par`, `to_par`, `streak` |
| `streak_lost` / `streak_saved` | A 2+ day streak can no longer be kept / is saved by an ad | `streak` |
| `daily_gift_claimed` | Gift on opening the game | `days_in_row`, `coins` |
| `earn_virtual_currency` | Coins earned | `value`, `source` (hole, daily, cup, gift, award, ad_x2, ad_x3, free_coins_ad) |
| `spend_virtual_currency` | Item bought | `value`, `item_name` (`clubs:pro`, `balls:lava`...) |
| `unlock_achievement` | Award earned | `achievement_id` |
| `ad_reward` | Rewarded ad tapped | `placement` (hole_multiplier, daily_multiplier, mulligan, try_club, save_streak, free_coins), `result` (earned / closed / no_ad), `error` |
| `map_rated` | Random map given stars | `map_code`, `rating` (1–5), `theme`, `par`, `strokes`, `outcome` (holed / picked_up) |
| `map_reported` | Problem picked on a random map | `map_code`, `problem` (impossible / stuck / par / looks / other), `theme`, `par`, `strokes`, `outcome` (also `playing`) |
| `share` | Daily or cup result shared | `content_type`, `method` |
| `settings_change` | Sound, reminders or Share stats toggled | `setting`, `value` |

User properties: `build` (debug / release, so test devices can be filtered out), `total_stars` (range), `courses_open`, `club`, `ball`, `reminders`, `play_games` (yes / no only).

In Firebase, register the parameters you want in reports as **custom dimensions/metrics** (Analytics → Custom definitions), e.g. `course`, `level_name`, `mode`, `placement`, `source` as dimensions and `strokes`, `seconds`, `to_par` as metrics.

## Random map feedback

After a random map, players can give it 1–5 stars or report a problem; the pause menu has the report too, for maps that can't be finished. The game only asks when the answer would really be recorded: on Android, with Firebase set up, consent given where it's needed, and Share stats on.

If the stars don't show after a random map on Android:

1. **Pause menu has no SHARE STATS button:** the build has no Firebase (`GOOGLE_SERVICES_JSON` secret).
2. **SHARE STATS is OFF:** turn it on.
3. **It's ON:** the consent check failed or was declined. Publish the message in AdMob → Privacy & messaging for this app (needed even for players outside the EEA, because without one the check itself fails), then reopen the game. If it was declined, change it under Pause menu → Privacy options.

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
