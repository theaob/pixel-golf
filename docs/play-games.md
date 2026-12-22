# Play Games achievements and leaderboards

Every in-game award (`src/unlockables.js`) maps to one Play Games achievement. The definitions are generated from the awards by `scripts/play-games/achievements.js`, so names, descriptions and step counts always match the game.

## Achievements

All are **Revealed**. Points total 970 of the 1,000 Play allows, leaving room for later awards.

| # | Award id | Name | Description | Type | Points |
| --- | --- | --- | --- | --- | --- |
| 1 | `first-sink` | Off the Tee | Finish your first hole. | Standard | 5 |
| 2 | `ace` | Ace! | Get a hole-in-one. | Standard | 20 |
| 3 | `birdies-25` | Birdwatcher | Finish 25 holes under par. | Incremental, 25 steps | 40 |
| 4 | `under-par-round` | Sub Par | Finish a round under par. | Standard | 40 |
| 5 | `holes-100` | Veteran | Finish 100 holes. | Incremental, 100 steps | 60 |
| 6 | `aces-10` | Ace Machine | Get 10 holes-in-one. | Incremental, 10 steps | 80 |
| 7 | `stars-50` | Stargazer | Collect 50 stars. | Incremental, 50 steps | 60 |
| 8 | `stars-all` | All the Stars | Collect every star. | Standard | 200 |
| 9 | `streak-7` | On Fire | Reach a 7-day streak. | Incremental, 7 steps | 50 |
| 10 | `streak-30` | Unstoppable | Reach a 30-day streak. | Incremental, 30 steps | 120 |
| 11 | `dailies-10` | Regular | Play 10 daily holes. | Incremental, 10 steps | 50 |
| 12 | `bumpers-100` | Pinball Wizard | Hit bumpers 100 times. | Incremental, 100 steps | 30 |
| 13 | `spinners-25` | Dizzy | Get hit by spinners 25 times. | Incremental, 25 steps | 30 |
| 14 | `splash-20` | Swimmer | Fall in water or lava 20 times. | Incremental, 20 steps | 15 |
| 15 | `portals-25` | Warp Speed | Travel by portal 25 times. | Incremental, 25 steps | 30 |
| 16 | `all-courses` | Grand Tour | Finish a round on every course. | Standard | 140 |

Counted awards are **incremental**, so Play Games shows progress (for example 37/100 holes). The game reports the player's current count, which also back-fills progress made before signing in. *All the Stars* and *Grand Tour* depend on how many holes and courses exist, so they are standard achievements that unlock once.

Type and step count can't be changed after an achievement is published. If one is created as standard by mistake, the game still unlocks it when the award is earned.

### Import them in one go

`bash scripts/play-games/build.sh` writes `scripts/play-games/out/play-games-achievements.zip`: `AchievementsMetadata.csv`, `AchievementsIconMappings.csv` and the 16 icons (512×512 pixel-art badges from `scripts/play-games/icons.py`). In Play Console: **Play Games Services → Setup and management → Achievements → Import achievements**, upload the zip, review, then publish.

## Leaderboards

Create these by hand (Leaderboards → Add leaderboard). Icons are `lb-stars.png`, `lb-streak.png` and `lb-cup.png` in `scripts/play-games/out/icons/`.

| Key in playgames.json | Name | Format | Ordering | Score limits |
| --- | --- | --- | --- | --- |
| `stars` | Total Stars | Numeric, no decimals | Larger is better | min 0. Leave max empty so adding holes doesn't block scores. |
| `bestStreak` | Best Daily Streak | Numeric, no decimals | Larger is better | min 0 |
| `cup` | Weekly Cup | Numeric, no decimals | Larger is better | min 1, max 200 |

The cup score is 100 at par and 10 points per stroke either way, so weeks with different pars stay comparable. A new cup starts every Sunday at 07:00 UTC, the moment Play Games resets its weekly leaderboards, so the **This week** tab only ever holds the current cup.

Keep tamper protection on (the default).

## Wiring the ids into the game

After publishing, **Achievements → Get resources** (or the same link under Leaderboards) shows an Android XML of every id. Paste each `CgkI…` id into [`playgames.json`](../playgames.json) next to its award id or leaderboard key. Empty slots are skipped, so it's fine to fill them in gradually.
