# Pixel Golf

A 120-hole mobile mini golf game across 10 themed courses with a low-res pixel-art look and cel shading, built with Three.js and Vite.

## Play

```bash
npm install
npm run dev      # serves on your LAN; open the printed URL on your phone
npm run build    # static build in dist/ (relative paths, host anywhere)
npm test         # headless check: every hole parses and a bot can sink each one
```

**Controls:** drag back from anywhere on the screen and release to putt (slingshot style). Pinch or scroll to zoom. The eye button shows the whole course.

## Courses

| Course | Difficulty | Concept | Unlock |
| --- | --- | --- | --- |
| Meadow Greens | Easy | The basics | open |
| Meadow Hills | Medium | Ramps, islands, pinball | open |
| Candy Land | Easy | Bouncy walls (`wallE`): bank shots | 6 ★ |
| Frost Peak | Medium | Ice (`i`) is nearly frictionless | 12 ★ |
| Desert Canyon | Medium | Boost pads (`→←↑↓`) launch the ball | 24 ★ |
| Sky Islands | Medium | Unrailed bridges (`:`): roll off = out of bounds | 32 ★ |
| Volcano Isle | Hard | Water becomes lava; narrow paths | 40 ★ |
| Haunted Manor | Hard | Ghost gates (`G`) rise and sink; solid blocks (`#`) | 48 ★ |
| Neon Space | Expert | Portals (`@` in, `&` out) | 56 ★ |
| Clockwork Works | Expert | Pistons (`=` row, `\|` column) slide across the fairway | 72 ★ |

Tapping a course opens its **hole list**: a pixel mini-map of every hole with par, your best score and stars. Play the full round from there, or practise any single hole (each hole opens once the previous one is finished). Single holes count toward stars, coins and awards, but not toward best rounds.

Each course has its own theme (`src/themes.js`): palette, lighting, scenery and sky. The Daily Hole rotates through the themes. Stars unlock later courses, which rewards replaying holes for 3 stars.

`node tests/calibrate.js [courseId] [trials]` runs a bot with human-like aim error (±3°, ±8% power) to estimate strokes per hole. It's how the pars and difficulty labels were set; results are noisy, so use 12+ trials.

## Clubs and ads

Clubs (Pro Shop → Clubs) change how shots play: a longer aim line, more power, or an aim line that previews the real shot path through 1–3 bounces. The game earns money from ads, mostly opt-in rewarded videos (double coins, mulligan, try a club, save a streak, free coins) plus rare, strictly paced interstitials. See [docs/monetization.md](docs/monetization.md) for the full design and the go-live checklist. Ads use Google's test IDs until you replace them. On the web, add `?ads=mock` to try every ad flow with placeholder ads.

## Unlockables and awards

The Pro Shop sells five kinds of items: **balls** (including patterned ones), **clubs**, **trails**, **flags** (12×8 pixel-art designs) and **party** celebrations for when the ball drops. Most cost coins. Some can only be earned through **awards**: 16 achievements, such as an ace, a 7-day streak, 100 bumper hits or finishing every course. The Awards screen shows progress bars and rewards. Items and awards are defined in `src/unlockables.js` (balls and clubs in `src/progress.js`). `tests/progress.test.js` checks that every award reward exists and that award-only items can't be bought.

## Keep-coming-back features

- **Daily Hole:** a new procedurally generated hole every day (`src/daily.js`), the same for everyone on that date. Your first finish of the day counts; replays are for fun. `npm test` plays 45 days of generated holes with the bot, and `node tests/daily.test.js 365` checks a full year.
- **Weekly Cup:** three generated holes shared by everyone for a week (`src/cup.js`). The best three-hole total of the week counts; the first finish pays 20–40 coins and retries pay none. It turns over on Sunday 07:00 UTC, together with Play Games' weekly leaderboards.
- **Random Map (experimental):** Courses → Random Map builds a new hole each time (`src/random-map.js`): rooms linked by bridges, gates, portals, boost pads and so on, in any of the nine themes, sometimes with two ways round. A bot has to hole out with the real physics before a map is shown, and par is its strokes plus one. The code in the HUD always rebuilds the same map. It pays no coins or stars. `node tests/random-map.test.js 100 7` checks 100 maps from seed 7, and `tests/calibrate-random.js` compares par with a shaky-handed bot.
- **Map ratings and reports:** after a random map players can give it 1–5 stars, and report a problem there or from the pause menu (`src/feedback.js`). Answers are sent as game statistics (Android only), so the game only asks when the player shares stats; [docs/analytics.md](docs/analytics.md#random-map-feedback) says how to read them. Add `?feedback=mock` on the web to try it; answers go to the browser console.
- **Race your best:** replaying a hole shows your best run as a faded ball that plays its shots alongside yours (`src/ghost.js`). Runs are stored on the device only. Toggle it in the pause menu.
- **Streak:** finishing the daily hole on consecutive days grows a 🔥 streak that boosts the coin reward.
- **Daily gift:** coins for opening the game each day, growing for consecutive days.
- **Stars:** every hole awards 1–3 stars (finish / par / under par). Each course has 12 holes and 36 stars to collect, and new stars pay a bonus.
- **Ball shop:** spend coins on ball skins with coloured trails.
- **Share:** a daily hole or Weekly Cup result goes out as a short looping GIF plus text (system share sheet on phones; desktop browsers without one copy the text). The GIF (`src/share-clip.js`) is rendered by the game itself while the result is on screen: the logo, a putt off the tee in that day's theme with the player's own ball, club, trail and flag, and the score. The putt is played on a made-up hole, so it spoils nothing.
- **Reminders (Android):** opt-in local notification the next day, at about the time you played, mentioning your streak. Toggle it in the pause menu.

**Game statistics (Android):** anonymous events and crash reports through Firebase Analytics and Crashlytics, following the consent form, with a Share stats switch in the pause menu. See [docs/analytics.md](docs/analytics.md) for the events and setup. The web version sends nothing.

Progress lives in `src/progress.js` (unit tested in `tests/progress.test.js`). It is saved in local storage and, on Android, backed up to native storage.

## Android app

The game is wrapped as a native Android app with [Capacitor](https://capacitorjs.com/). The `android/` folder is a normal Android Studio project.

```bash
npm run build && npx cap sync android   # copy the latest web build into the app
npx cap open android                    # open in Android Studio, then Run
```

Every push runs `.github/workflows/android.yml`, which builds a debug APK. Download `pixel-golf-debug-apk` from the run's **Artifacts**, copy it to a phone and install it (allow installs from unknown sources).

Native touches: haptic feedback, the hardware back button opens/closes the pause menu (and exits from the title screen), the game pauses when the app goes to the background, portrait lock, fullscreen, and pixel-art launcher icon ("On the lip": adaptive layers, Android 13 themed-icon silhouette), splash screen, notification icon, Play Store icon (`store/play-icon-512.png`) and web icons, all generated by `python3 scripts/android-icons.py`.

### Privacy policy and terms

`public/privacy.html` and `public/terms.html` are published with the web build: https://theaob.github.io/pixel-golf/privacy.html and https://theaob.github.io/pixel-golf/terms.html once `main` is deployed. Both are linked from the title screen and the pause menu. Use the privacy URL in Play Console (App content → Privacy policy). Update them if the game starts collecting new data, for example by adding analytics, accounts or purchases.

### Google Play release (signed AAB)

Every push builds a **signed release bundle** (`pixel-golf-release-aab-1.0.N` under the run's Artifacts) once the signing secrets and AdMob IDs below are in place. Debug APKs keep Google's test ads, and only the release bundle uses your real ad units.

**1. Create the upload key on your own computer** (needs a JDK; keep the file and passwords somewhere safe, such as a password manager):

```bash
keytool -genkeypair -v -keystore pixelgolf-upload.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
```

**2. Base64-encode it:**

| OS | Command |
| --- | --- |
| macOS | `base64 -i pixelgolf-upload.jks \| pbcopy` (copies to clipboard) |
| Linux | `base64 -w0 pixelgolf-upload.jks` |
| Windows (PowerShell) | `[Convert]::ToBase64String([IO.File]::ReadAllBytes("pixelgolf-upload.jks")) \| Set-Clipboard` |

**3. Add repository secrets** (GitHub → Settings → Secrets and variables → Actions → *Secrets*):

| Secret | Value |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | the base64 text from step 2 |
| `ANDROID_KEYSTORE_PASSWORD` | the keystore password |
| `ANDROID_KEY_ALIAS` | `upload` |
| `ANDROID_KEY_PASSWORD` | the key password (same as the keystore password unless you set a different one) |

**4. Fill in `admob.json`** at the repo root with your AdMob app ID and the rewarded and interstitial ad unit IDs. These aren't secret; they ship inside the app. Every build uses the app ID (the consent message belongs to it), but only signed release builds use the ad units. Repository variables `ADMOB_APP_ID`, `ADMOB_REWARDED` and `ADMOB_INTERSTITIAL` override the file if set. The release build stops with a clear error if an ID is missing, malformed or still Google's test ID.

**5. Push (or re-run the workflow)**, then download the `.aab` from the run's Artifacts and upload it in Play Console (start with *Testing → Internal testing*). Keep **Play App Signing** on (the default): Google holds the final app-signing key, and your upload key can be reset through Play support if it's ever lost.

The same upload key also signs the **debug APK**, so every test build installs over the previous one and keeps your progress. CI checks that both artifacts carry the same certificate. A copy installed from Google Play is signed by Google's app-signing key, so test APKs can't update it; uninstall one to install the other.

`versionCode` is the workflow run number, so every build can be uploaded without editing version numbers.

### Google Play Games Services

The app uses [Play Games Services v2](https://developer.android.com/games/pgs/android/android-signin): players with a Play Games profile are signed in automatically at launch, earned awards unlock matching Play Games achievements, and total stars and best daily streak go to leaderboards. The Awards screen gets a **PLAY GAMES** button that opens the achievements list. Native code: `PixelGolfApp.java` (initializes the SDK) and `PlayGamesPlugin.java` (Capacitor bridge). Game side: `src/playgames.js`, tested in `tests/playgames.test.js`.

All ids live in [`playgames.json`](playgames.json) and aren't secret:

- `projectId`: the Play Games project id, which is the numeric prefix of the OAuth client id (`918031495705`). It goes into the manifest's `com.google.android.gms.games.APP_ID`.
- `achievements`: one slot per award id in `src/unlockables.js`. Paste the Play Console achievement id (`CgkI…`) next to each award. Empty slots are skipped.
- `leaderboards`: `stars` (total stars, higher is better), `bestStreak` (longest daily streak) and `cup` (Weekly Cup points). Empty slots are skipped.

Play Console setup (Grow users → Play Games Services → Setup and management → Configuration):

1. **Credentials:** add an Android credential for package `com.onurbaykal.pixelgolf` with the **upload key** SHA-1 (CI's debug APKs and the AAB are signed with it), and a second one with the **app signing key** SHA-1 from *Test and release → App integrity* (copies installed from Google Play). Without a credential matching the installed copy's signature, sign-in fails silently.
2. **Achievements / Leaderboards:** [`docs/play-games.md`](docs/play-games.md) lists all 16 achievements and the three leaderboards. `bash scripts/play-games/build.sh` builds a zip that Play Console's *Import achievements* takes as is (CSV plus icons). Then copy the ids into `playgames.json`.
3. **Testers:** until the configuration is published, only accounts listed under *Testers* can sign in.

(store/README.md) has the listing text, icon, feature graphic, screenshots and the answers for Play Console's content rating, data safety and ads forms, plus the console steps.

## How the look works

- **Cel shading:** every surface uses `MeshToonMaterial` with a 3-step gradient map, plus crisp `BasicShadowMap` shadows.
- **Pixel art:** the scene renders to a small target, about 200 px on the short side. The canvas is then scaled up by an exact integer factor with `image-rendering: pixelated`. The camera snaps to the pixel grid so nothing shimmers while it pans.
- **Outlines:** a composite shader reads the depth and view-space normal buffers. A depth Laplacian draws 1-px dark silhouette lines. Convex normal creases get a light rim highlight.

## Code map

| File | Purpose |
| --- | --- |
| `src/levels.js` | The original holes as ASCII tile maps (legend at top of file), assembled into 12-hole courses with stable save slots |
| `src/holes-extra.js` | Holes added when every course grew to 12 |
| `src/native.js` | Android hooks via Capacitor (haptics, back button, app pause, reminders, share, save backup); web fallbacks |
| `src/daily.js` | Daily hole generator (seeded by date) and connectivity check |
| `src/share-clip.js` | The animated card for shared results; `share-hole.js` is its little hole and `share-gif.js` writes the GIF |
| `src/random-map.js` | Experimental random map generator, proven playable by a bot |
| `src/feedback.js` | Random map ratings and problem reports, sent as game statistics |
| `src/progress.js` | Coins, stars, streaks, gift, cosmetics, clubs, awards, settings |
| `src/unlockables.js` | Trails, flags, celebrations, awards |
| `src/ads.js` | AdMob wrapper, consent, interstitial pacing rules, web mock |
| `src/themes.js` | Course themes: palette, lighting, scenery |
| `src/course.js` | Parses levels and works out heights, slopes and walls (no rendering) |
| `src/physics.js` | Fixed-step ball physics: slopes, friction, sand, walls, bumpers, spinners, cup |
| `src/renderer.js` | Low-res render targets + outline/composite shader |
| `src/world.js` | Builds the cel-shaded meshes, water, flag and scenery |
| `src/main.js` | Game loop, camera, touch input, HUD and flow |
| `src/audio.js` | Synthesized chiptune sound effects (WebAudio, no assets) |

Every course has 12 holes. Holes added after release live in `src/holes-extra.js` and are played before each course's finale, but every hole keeps its own save slot (`slot`, the number in progress ids like `front:3`), so players' stars and bests never move to another hole. Never reorder, remove or insert into the hole lists once they have shipped; only append. `tests/levels.test.js` pins every hole's slot. Run `npm test` after any change.

## Deploying to GitHub Pages

`.github/workflows/deploy.yml` runs the tests, builds the game and publishes the site to GitHub Pages on every push to `main`. You can also start it by hand from the Actions tab.

`scripts/build-site.sh` assembles the site in `_site/`: the landing page from `site/` at the root, the game build at `play/`, and the privacy and terms pages (if present) at the root. To preview it locally: `npm run build && scripts/build-site.sh && npx serve _site`.

One-time setup: in the repo go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**. The game page will then be at `https://<owner>.github.io/pixel-golf/` and the game itself at `https://<owner>.github.io/pixel-golf/play/`. The landing page does not link to the browser version.
