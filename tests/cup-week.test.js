// Weekly cup: week boundaries, shared deterministic holes, scoring and coins,
// and a bot can sink every hole for the first cups.
import assert from 'node:assert/strict';
import { cupNumber, cupEnds, cupCourse, cupPoints, cupTimeLeft, CUP_HOLES } from '../src/cup.js';
import { createProgress } from '../src/progress.js';
import { parseLevel } from '../src/course.js';
import { solve } from './bot.js';

// Turns over on Sunday 07:00 UTC, with Play Games' weekly leaderboards.
const start = Date.UTC(2026, 11, 20, 7);
assert.equal(new Date(start).getUTCDay(), 0);
assert.equal(cupNumber(start - 1), 0);
assert.equal(cupNumber(start), 1);
assert.equal(cupNumber(cupEnds(1) - 1), 1);
assert.equal(cupNumber(cupEnds(1)), 2);
assert.equal(cupTimeLeft(1, start), '7D 0H');
assert.equal(cupTimeLeft(1, cupEnds(1) - 65 * 60000), '1H 05M');
assert.ok(cupCourse(-3).theme, 'a wrong clock still gives a playable cup');

assert.equal(cupPoints(9, 9), 100);
assert.equal(cupPoints(6, 9), 130);
assert.equal(cupPoints(30, 6), 1);

// Coins once per week, best total kept, a new week starts clean.
{
  const m = new Map();
  const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
  const p = createProgress(s);
  assert.deepEqual(p.recordCup(1, 8, 9), { first: true, isBest: true, coins: 25, best: 8 });
  assert.deepEqual(p.recordCup(1, 9, 9), { first: false, isBest: false, coins: 0, best: 8 });
  assert.deepEqual(p.recordCup(1, 7, 9), { first: false, isBest: true, coins: 0, best: 7 });
  assert.equal(createProgress(s).cupBest(1), 7);
  assert.equal(p.cupBest(2), null);
  assert.equal(p.recordCup(2, 12, 9).coins, 20);
  assert.equal(p.data.coins, 45);
}

const weeks = Number(process.argv[2] || 12);
let failed = 0;
for (let n = 1; n <= weeks; n++) {
  const c = cupCourse(n);
  assert.equal(c.holes.length, CUP_HOLES);
  assert.equal(new Set(c.holes.map((h) => h.name)).size, CUP_HOLES);
  assert.equal(c.par, c.holes.reduce((a, h) => a + h.par, 0));
  for (const h of c.holes) {
    const r = solve(parseLevel(h), 8);
    if (!r.sunk || r.strokes > h.par + 1 || r.escaped) {
      failed++;
      console.log(`FAIL cup ${n} ${h.name} par ${h.par} bot ${r.sunk ? r.strokes : 'DNF'}\n${h.map.join('\n')}`);
    }
  }
}
console.log(`cup: ${weeks * CUP_HOLES - failed}/${weeks * CUP_HOLES} holes ok`);
process.exit(failed ? 1 : 0);
