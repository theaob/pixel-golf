// Coin multiplier slider: the needle ping-pongs at a steady speed and the
// middle X3 zone is exactly MULTI.x3Width of the bar.
import assert from 'node:assert/strict';
import { MULTI, needleAt, multiplierAt, bonusFor } from '../src/multiplier.js';

const S = MULTI.sweepMs;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);

// Ping-pong: 0 → 1 over one sweep, back to 0 over the next.
near(needleAt(0), 0);
near(needleAt(S / 2), 0.5);
near(needleAt(S), 1);
near(needleAt(S * 1.5), 0.5);
near(needleAt(S * 2), 0);
near(needleAt(S * 7.25), 0.75);
for (let t = 0; t < S * 6; t += 13) {
  const p = needleAt(t);
  assert.ok(p >= 0 && p <= 1);
}

// Zones: X3 in the middle, X2 at both ends.
assert.equal(multiplierAt(0), 2);
assert.equal(multiplierAt(1), 2);
assert.equal(multiplierAt(0.5), 3);
assert.equal(multiplierAt(0.5 - MULTI.x3Width / 2 + 1e-6), 3);
assert.equal(multiplierAt(0.5 + MULTI.x3Width / 2 - 1e-6), 3);
assert.equal(multiplierAt(0.5 - MULTI.x3Width / 2 - 1e-3), 2);
assert.equal(multiplierAt(0.5 + MULTI.x3Width / 2 + 1e-3), 2);

// Fair odds: a tap at a random moment lands on X3 about x3Width of the time.
let x3 = 0;
const N = 100_000;
for (let i = 0; i < N; i++) if (multiplierAt(needleAt(((i + 0.5) / N) * S * 2)) === 3) x3++;
assert.ok(Math.abs(x3 / N - MULTI.x3Width) < 0.002, `X3 share ${x3 / N}`);

// The ad adds the coins again (X2) or twice again (X3).
assert.equal(bonusFor(12, 2), 12);
assert.equal(bonusFor(12, 3), 24);
assert.equal(bonusFor(0, 3), 0);

console.log('multiplier tests passed');
