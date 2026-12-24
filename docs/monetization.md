# Monetization design

Pixel Golf is free to play and earns money from ads. The design goal is
**ads that players choose**: most revenue comes from rewarded videos the player
opts into for something they want. Interstitials are rare and only appear at
natural breaks. Nothing blocks progress behind an ad, and everything you can get
from an ad can also be earned by playing.

## Why players watch ads

Coins are the core currency. Players earn them by playing and spend them on
**clubs**, which change how shots play, and **ball skins**, which are cosmetic
with trails. Clubs give ads real pull: a longer aim line, more power, or a
preview of the shot path through bounces are tangible advantages, especially on
the harder courses that unlock later.

| Club | Price | Perk |
| --- | --- | --- |
| Classic | free | standard aim line, shows the bank angle off one wall |
| Longshot | 120 | 60% longer aim line |
| Bruiser | 200 | +20% power |
| Scout | 300 | aim line shows the real path (friction, slopes, where it stops) through 1 bounce |
| Pro | 550 | previews 2 bounces, +10% power, longer line |
| Golden | 1000 | previews 3 bounces, +15% power, +25% coins |

Earning rates: a hole pays 2–6 coins, plus 5 for each star earned for the
first time and 10 for a hole-in-one. The daily hole pays 15–45 coins depending
on streak length, plus bonuses for beating par (+5) or a hole-in-one (+15),
and the daily gift pays 5–20. The first finish of each
Weekly Cup pays 20–40. Awards add 570 coins in total. Everything in the
shop costs about 6,500 coins, while a first full run through every course and
star pays roughly 2,000 (about 4,400–4,700 with coin multiplier ads). So the
cheaper clubs and skins still come quickly, but the Golden club and a full
collection take dailies and replays. Every rewarded coin multiplier view adds
the same amount again (X2) or twice again (X3), so players who choose ads
progress noticeably faster.
These numbers are starting points to tune with real data.

## Rewarded ads (opt-in)

| Placement | Where | Reward | Limit |
| --- | --- | --- | --- |
| **Coin multiplier** | after every hole and after the daily hole | coins earned again (X2) or twice again (X3) | once per hole |
| **Mulligan** | HUD undo button, after a shot | retake the last shot (stroke and any water penalty removed) | once per hole |
| **Try a club** | Pro Shop, clubs tab | use any club for the next round | unlimited |
| **Save streak** | title screen, only after missing exactly one day | daily streak restored | once per missed day |
| **Free coins** | Pro Shop | +15 coins | 3 per day |

### Coin multiplier slider

The multiplier offer is a small timing game (`src/multiplier.js`, tested in
`tests/multiplier.test.js`). A needle sweeps back and forth over an
**X2 | X3 | X2** bar at a steady speed (one pass in 0.8 s); the gold X3 zone
is the middle 16%. One tap on "WATCH AD" stops the needle, locks the
multiplier and plays the ad. If the ad is cancelled or doesn't load, the
needle starts again and nothing is paid. It's fair: the needle never avoids
X3, so a random tap lands there 16% of the time and good timing maybe 35–45%,
for an average of about X2.2–X2.35 against the old flat X2. The multiplier
applies to everything the hole paid, including the Golden club's +25%. The
Pro Shop's free-coins ad stays a flat +15.

These placements line up with the moments a player most wants something:
just after a great hole (double), just after a bad shot (mulligan), when
browsing gear (try a club), and when about to lose a streak (save it). The
"try a club" ad also works as a demo for coin purchases.

## Interstitial ads (pacing rules)

Interstitials show only between holes or after a finished round, never during
play. The pacing rules live in `shouldShowInterstitial` in `src/ads.js` and are
unit tested in `tests/ads.test.js`:

- none until the player has finished **5 holes** in total (first impressions matter)
- at least **150 s** between interstitials
- none within **60 s** of a rewarded ad the player chose to watch
- between holes, at most every **3 holes**; at the end of a round, whenever the above allow
- if an ad isn't loaded yet, skip it rather than make the player wait

Tune these with real retention data. Interstitials earn per impression but cost
retention, and retention drives rewarded views, which earn more per view.

## Technical setup

- `src/ads.js` wraps **AdMob** via `@capacitor-community/admob`, which covers
  rewarded and interstitial ads plus Google's UMP consent flow.
- On launch the app asks for consent where the law requires it (EU/UK). A
  **Privacy options** button in the pause menu appears when Google says it's
  required.
- The web build shows no ads. Add `?ads=mock` to the URL (or run `npm run dev`)
  to get placeholder ads that exercise every flow.
- Debug builds always use **Google's public test ad units**, so they're safe to
  click while developing. They do use the real app ID, because Google looks up
  the consent message by app ID. Signed release bundles use all the real IDs
  from `admob.json`, and refuse to build without them.

## Go-live checklist

1. Create an AdMob account and app, plus one **rewarded** and one **interstitial** ad unit.
2. Put the app ID and both ad unit IDs in `admob.json` (the app ID is already
   there). Only release bundles use the ad units, and debug builds keep test ads.
3. Set up a GDPR consent message in AdMob (Privacy & messaging) so the consent form appears in the EU/UK.
4. Publish the privacy policy (`public/privacy.html`, deployed with the site) and fill in Google Play's **Data safety** form: the AdMob SDK collects the advertising ID and device data.
5. Add `app-ads.txt` to the developer website listed on the Play Store page.
6. Set the Play Console target audience. Pixel art can appeal to children; if
   under-13s are in the target audience, Families policy rules apply (only
   certified ad SDKs, child-directed ad requests). The simplest route is a
   13+ target age.

## Next steps

- **Remove Ads** in-app purchase (Google Play Billing): turns off interstitials
  and keeps optional rewarded ads. The flag `progress.data.adsRemoved` is already
  checked by the pacing rules.
- **Coin packs** as in-app purchases for players who'd rather pay than watch.
- **Analytics** events for ad offers shown, accepted and completed, per placement, to tune the economy.
- **Mediation** (AdMob mediation with other networks) to raise fill rate and eCPM once traffic grows.
