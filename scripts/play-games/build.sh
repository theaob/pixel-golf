#!/usr/bin/env bash
# Builds play-games-achievements.zip for Play Console's achievement import:
# AchievementsMetadata.csv, AchievementsIconMappings.csv and 16 icons, plus the
# three leaderboard icons alongside the zip.
#   bash scripts/play-games/build.sh [OUT_DIR]
set -euo pipefail
out=${1:-scripts/play-games/out}
rm -rf "$out" && mkdir -p "$out/icons"
python3 scripts/play-games/icons.py "$out/icons"
node scripts/play-games/export.mjs "$out"
python3 - "$out" <<'PY'
import sys, zipfile, csv
from pathlib import Path
out = Path(sys.argv[1])
icons = [row[1] for row in csv.reader(open(out / 'AchievementsIconMappings.csv'))]
with zipfile.ZipFile(out / 'play-games-achievements.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    for f in ('AchievementsMetadata.csv', 'AchievementsIconMappings.csv'):
        z.write(out / f, f)
    for f in icons:
        z.write(out / 'icons' / f, f)
print(f'zip: {len(icons)} icons + 2 csv -> {out}/play-games-achievements.zip')
PY
