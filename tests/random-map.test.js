// Random maps: a code always gives the same map, every theme turns up, and an
// independent, finer-grained bot can finish each map.
//   node tests/random-map.test.js [maps] [seed]
import assert from 'node:assert/strict';
import { createMapBuilder, randomLevel, randomCode, RANDOM_THEMES } from '../src/random-map.js';
import { rng } from '../src/daily.js';
import { parseLevel } from '../src/course.js';
import { THEMES } from '../src/themes.js';
import { solve } from './bot.js';

const maps = Number(process.argv[2] || 20);
const rand = rng(Number(process.argv[3] || 2026));

for (const t of RANDOM_THEMES) assert.ok(THEMES[t], `unknown theme ${t}`);
assert.match(randomCode(rand), /^[2-9A-HJKMNP-Z]{5}$/);

// Building in tiny slices gives the same map as building in one go.
{
  const b = createMapBuilder('GR33N');
  let slices = 0;
  while (!b.step(0)) slices++;
  assert.ok(slices > 10, 'the work is sliced');
  assert.deepEqual(b.level, randomLevel('GR33N'));
}

let failed = 0;
const themes = {};
const pars = {};
const seen = new Set();
for (let i = 0; i < maps; i++) {
  const code = randomCode(rand);
  const level = randomLevel(code);
  const course = parseLevel(level);
  const r = solve(course, 10);
  themes[level.theme] = (themes[level.theme] || 0) + 1;
  pars[level.par] = (pars[level.par] || 0) + 1;
  seen.add(level.map.join('\n'));
  const width = Math.max(...level.map.map((row) => row.length));
  if (!r.sunk || r.strokes > level.par + 1 || r.escaped || level.random.fallback || width > 15 || level.map.length > 27) {
    failed++;
    console.log(`FAIL ${code} ${level.theme} par ${level.par} bot ${r.sunk ? r.strokes : 'DNF'}${r.escaped ? ' escaped' : ''}`);
    console.log(level.map.map((row, k) => `${row}   ${level.heights[k]}`).join('\n'));
  }
}
assert.equal(seen.size, maps, 'maps repeat');
console.log(`random maps: ${maps - failed}/${maps} ok · themes ${JSON.stringify(themes)} · pars ${JSON.stringify(pars)}`);
process.exit(failed ? 1 : 0);
