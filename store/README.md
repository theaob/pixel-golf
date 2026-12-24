# Google Play listing

Everything Play Console asks for when you set up **Pixel Golf** (`com.onurbaykal.pixelgolf`), in the order the Console asks for it. Copy the text from the files below, and upload the images as they are.

## Assets

| Play Console field | File | Spec |
| --- | --- | --- |
| App name (30 chars) | [`listing/en-US/title.txt`](listing/en-US/title.txt) | 20 chars |
| Short description (80) | [`listing/en-US/short-description.txt`](listing/en-US/short-description.txt) | 77 chars |
| Full description (4000) | [`listing/en-US/full-description.txt`](listing/en-US/full-description.txt) | about 1,860 chars |
| App icon | [`play-icon-512.png`](play-icon-512.png) | 512×512, 32-bit PNG, full bleed (Play rounds the corners) |
| Feature graphic | [`feature-graphic-1024x500.png`](feature-graphic-1024x500.png) | 1024×500, 24-bit PNG, no alpha |
| Phone screenshots | [`screenshots/phone/01…08`](screenshots/phone) | 8 × 1080×1920 PNG (9:16), upload in file order |

The icon comes from `python3 scripts/android-icons.py`. The screenshots and feature graphic come from `node scripts/store-art/capture.mjs` (see the comment at the top of that file), so they can be regenerated after UI changes. The same script also refreshes the landing page shots in `site/shots/`. The logo comes from `python3 -I scripts/logo/draw.py`. Tablet screenshots are optional and skipped, because the game is locked to portrait phone layout.

## Store settings

| Setting | Answer |
| --- | --- |
| App or game | Game |
| Free or paid | Free |
| Category | **Sports** (Casual also fits; Play lists most mini golf games under Sports) |
| Tags | Mini golf, Golf, Casual, Pixel art, Single player (pick from Play's list) |
| Contact email | your developer email (required, shown publicly) |
| Website | https://theaob.github.io/pixel-golf/ |
| Privacy policy | https://theaob.github.io/pixel-golf/privacy.html |

The privacy and terms URLs only work once this branch is merged into `main`, because Pages deploys from `main`.

## App content (Policy → App content)

**Ads:** Yes, the app contains ads (AdMob rewarded and interstitial).

**Target audience and content:** choose **13–15, 16–17 and 18+** only. If under-13s are included, the Families policy applies: only Families-certified ad SDKs, child-directed ad requests and a teacher-approved review. The privacy policy already says the game isn't directed at children under 13. If Play asks whether the store listing could unintentionally appeal to children, answer honestly. The pixel art may lead Play to review it; the answer doesn't block release.

**Content rating (IARC questionnaire):** category *Game*.

| Question | Answer |
| --- | --- |
| Violence, blood, fear | No |
| Sexuality or nudity | No |
| Crude humour or bad language | No |
| Controlled substances (drugs, alcohol, tobacco) | No |
| Gambling, simulated gambling, or loot boxes | No (coins only buy items with fixed prices) |
| Users can interact or exchange content | No (sharing a score goes through Android's share sheet, not in-app chat) |
| Shares the user's location with other users | No |
| Digital purchases | No (no in-app purchases yet) |
| Unrestricted internet access | No |

Expected result: **Everyone / PEGI 3 / USK 0**.

**Advertising ID:** Yes, the app uses the advertising ID (the Google Mobile Ads SDK adds the `AD_ID` permission). Purposes: *Advertising or marketing*, *Analytics*, *Fraud prevention, security and compliance*.

**Government app / financial features / health / news:** No to all.

**Data safety:** the game has no servers of its own. The base declarations come from the Google Mobile Ads SDK, per [Google's AdMob data disclosure](https://developers.google.com/admob/android/privacy/play-data-disclosure), which says the SDK "collects and shares" these types for advertising, analytics and fraud prevention.

| Question | Answer |
| --- | --- |
| Does the app collect or share any of the required user data types? | Yes |
| Is all collected data encrypted in transit? | Yes (TLS) |
| Do you provide a way for users to request that their data is deleted? | No. There are no accounts. Game data is deleted by uninstalling, and the ad ID can be reset in Android settings, as the privacy policy says. |

Data types (mark each **Collected** and **Shared**, processing not ephemeral, collection **required**, purposes **Advertising or marketing**, **Analytics** and **Fraud prevention, security and compliance**):

| Category | Data type | From |
| --- | --- | --- |
| Location | Approximate location | IP address |
| App activity | App interactions | app launches, taps, ad views |
| App info and performance | Crash logs, Diagnostics | SDK performance data |
| Device or other IDs | Device or other IDs | advertising ID, app set ID |

**Play Games Services** (added with Play Games sign-in, achievements and leaderboards). Per [Google's PGS data collection page](https://developer.android.com/games/pgs/data-collection), the SDK collects the player's game identity (Play Games player ID, gamer name, avatar), unlocked achievements and scores, plus SDK diagnostics, encrypted in transit, and players can delete it from their Play Games profile. Google leaves the mapping to you; the suggested answers are below. Diagnostics are already declared above, so add the **App functionality** purpose to them.

| Category | Data type | Collected / shared | Purpose |
| --- | --- | --- | --- |
| Personal info | User IDs | Collected | App functionality |
| App activity | Other actions (achievements, scores) | Collected | App functionality |

With Play Games added, answer the deletion question with: players can delete their Play Games profile and game data in the Play Games app or their Google Account.

**Firebase Analytics and Crashlytics** (game statistics and crash reports, Android only). Analytics collects the app-instance ID, the game events listed in [docs/analytics.md](../docs/analytics.md), and device and session data (model, OS, country from IP, session length). Per [Firebase's data disclosure page](https://firebase.google.com/docs/android/play-data-disclosure), Crashlytics collects stack traces, app state and device metadata at a crash, and a Crashlytics installation UUID; the game also sends JavaScript errors as non-fatal reports. Google processes it for us as a service provider, so it is **collected, not shared**. Collection is optional for the player: the game's own Share stats question (asked with equal YES/NO in the EEA/UK/CH, where nothing is sent before YES; on by default elsewhere) and Pause menu → Share stats. It does not depend on the AdMob consent form. Add these to the types already declared:

| Category | Data type | Change |
| --- | --- | --- |
| App activity | App interactions | Add purpose **Analytics** (and **App functionality** if not ticked yet) |
| App activity | Other actions | Add purpose **Analytics** |
| App info and performance | Crash logs | Make sure it's declared; add purpose **Analytics** and **App functionality** |
| App info and performance | Diagnostics | Add purpose **Analytics** |
| Device or other IDs | Device or other IDs | Add purpose **Analytics** (the app-instance ID) |

Then update the deletion answer: game statistics aren't linked to an account and are deleted after 14 months (Firebase data retention). Remember to set retention to **14 months** and turn **off** Google signals in Firebase → Analytics → Data settings.

Do **not** declare financial info, contacts, photos, files, messages or precise location. The app has none of them.

## Requirements the release build already meets

| Requirement | Status |
| --- | --- |
| Target API level (35+ for new apps) | `targetSdkVersion 36` in `android/variables.gradle` |
| Android App Bundle, signed with the upload key | CI artifact `pixel-golf-release-aab-1.0.N` |
| Increasing `versionCode` | the workflow run number, so every build can be uploaded |
| Real AdMob ids in release, test ids in debug | checked by CI before `bundleRelease` |
| No restricted permissions | `SCHEDULE_EXACT_ALARM` (added by the notifications plugin) is removed in `AndroidManifest.xml`. Play only allows it for alarm and calendar apps. Reminders still fire as inexact alarms, which Android may deliver a little later. |
| `POST_NOTIFICATIONS` (Android 13+) | asked at runtime only when the player turns reminders on |

## app-ads.txt

AdMob checks an `app-ads.txt` file at the **root of the domain** of the website on the Play listing. For `theaob.github.io/pixel-golf/` that root is `https://theaob.github.io/app-ads.txt`, which needs a `theaob/theaob.github.io` repository with this one-line file at its root:

```
google.com, pub-3615836489279250, DIRECT, f08c47fec0942fa0
```

Without it, ads still serve, but AdMob warns about the missing file and some buyers bid less.

## Steps in Play Console

1. **Create app:** name *The AoB's Pixel Golf*, default language English (United States), Game, Free. Accept the declarations.
2. **Set up your app** (Dashboard): work through *App access* (all functionality available without special access), *Ads*, *Content rating*, *Target audience*, *Data safety*, *Advertising ID*, *Government apps*, *Financial features*, *Health* with the answers above.
3. **Store settings:** category Sports, tags, contact email, website.
4. **Main store listing:** paste the three texts, upload the icon, the feature graphic and the 8 phone screenshots.
5. **Testing → Internal testing:** create a release, keep Play App Signing on, upload the latest `pixel-golf-release-aab-1.0.N.aab` from the GitHub Actions run, add yourself as a tester and install it from the opt-in link.
6. **Closed testing (new personal accounts):** Google requires at least 12 testers opted in for 14 days in a row before you can apply for production access. Organisation accounts skip this.
7. **Production:** once access is granted, promote the tested release and send it for review (usually a few days for a new app).

After the first upload, copy the **app signing key certificate** SHA-256 from *Test and release → App integrity* if you ever need it (for example for Google sign-in or Firebase later).
