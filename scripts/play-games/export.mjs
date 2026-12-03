// Writes the Play Console bulk-import files for achievements.
//   node scripts/play-games/export.mjs OUT_DIR
// Then zip OUT_DIR's CSVs with the icons from icons.py (see build.sh).
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { ACHIEVEMENTS } from './achievements.js';

const out = process.argv[2] || 'scripts/play-games/out';
mkdirSync(out, { recursive: true });

for (const a of ACHIEVEMENTS) {
  for (const f of [a.name, a.description]) {
    if (f.includes(',')) throw new Error(`Play Console CSV fields can't contain commas: ${f}`);
  }
  if (a.points % 5 || a.points < 5 || a.points > 200) throw new Error(`bad points for ${a.award}`);
}
const total = ACHIEVEMENTS.reduce((s, a) => s + a.points, 0);
if (total > 1000) throw new Error(`points total ${total} > 1000`);

// No header rows: Name,Description,Incremental value,Steps Needed,Initial State,Points,List Order
const meta = ACHIEVEMENTS.map((a) =>
  [a.name, a.description, a.incremental ? 'True' : 'False', a.steps ?? '', 'Revealed', a.points, a.order].join(','),
);
writeFileSync(join(out, 'AchievementsMetadata.csv'), meta.join('\n') + '\n');
writeFileSync(join(out, 'AchievementsIconMappings.csv'), ACHIEVEMENTS.map((a) => `${a.name},${a.icon}`).join('\n') + '\n');
console.log(`${ACHIEVEMENTS.length} achievements, ${total} points -> ${out}`);
