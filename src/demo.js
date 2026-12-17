// The "attract mode" golfer that plays holes behind the menus.
// It tries a spread of shots in a background search (a few per frame), then
// picks a good one with a little human wobble so it doesn't ace everything.
import { tileAt, T } from './course.js';
import { createBall, shoot, stepBall, DT } from './physics.js';

// Steps from each tile to the cup, walking around walls, water and solid blocks.
export function distanceField(course) {
  const key = (c, r) => r * course.w + c;
  const blocked = new Set();
  for (const w of course.walls) blocked.add(w.ax === w.bx ? `v${w.ax},${w.az}` : `h${w.ax},${w.az}`);
  const solid = new Set(course.blocks.filter((b) => b.kind === 'solid').map((b) => key(Math.floor(b.x), Math.floor(b.z))));
  const dist = new Map();
  const hc = Math.floor(course.hole.x), hr = Math.floor(course.hole.z);
  const q = [[hc, hr]];
  dist.set(key(hc, hr), 0);
  while (q.length) {
    const [c, r] = q.shift();
    const d = dist.get(key(c, r));
    for (const p of course.portals) {
      if (Math.floor(p.to.x) === c && Math.floor(p.to.z) === r) {
        const ek = key(Math.floor(p.from.x), Math.floor(p.from.z));
        if (!dist.has(ek)) {
          dist.set(ek, d);
          q.push([Math.floor(p.from.x), Math.floor(p.from.z)]);
        }
      }
    }
    const nbs = [
      [c + 1, r, `v${c + 1},${r}`], [c - 1, r, `v${c},${r}`],
      [c, r + 1, `h${c},${r + 1}`], [c, r - 1, `h${c},${r}`],
    ];
    for (const [nc, nr, wk] of nbs) {
      const t = tileAt(course, nc + 0.5, nr + 0.5);
      if (!t || t.type === T.VOID || t.type === T.WATER || blocked.has(wk)) continue;
      if (solid.has(key(nc, nr)) || dist.has(key(nc, nr))) continue;
      dist.set(key(nc, nr), d + 1);
      q.push([nc, nr]);
    }
  }
  return (x, z) => {
    const d = dist.get(key(Math.floor(x), Math.floor(z)));
    return d === undefined ? 999 : d + Math.hypot(x - course.hole.x, z - course.hole.z) * 0.1;
  };
}

// Play one candidate shot to the end. `t0` is the game time it would be hit
// at, so pistons and spinners line up with the real shot.
export function trial(course, x, z, dir, power, clubPower, t0) {
  const b = createBall(x, z);
  shoot(b, Math.cos(dir), Math.sin(dir), power, clubPower);
  let t = t0;
  let result = 'stop';
  let action = 0;
  const events = [];
  for (let steps = 0; b.moving && steps < 240 * 20; steps++) {
    events.length = 0;
    stepBall(b, course, t, events);
    t += DT;
    for (const e of events) {
      if (e.type === 'sink' || e.type === 'water') result = e.type;
      else if (e.type === 'bumper' || e.type === 'portal' || e.type === 'boost' || e.type === 'spinner') action++;
    }
    if (result !== 'stop') break;
  }
  if (b.moving && result === 'stop') result = 'stuck';
  return { x: b.x, z: b.z, result, action, time: t - t0 };
}

const now = () => (typeof performance !== 'undefined' ? performance : Date).now();
const POWERS = [0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1];

// Incremental shot search. Call step() each frame until it returns a shot.
export function createPlanner(course, df, x, z, t0, { clubPower = 1, angles = 40, rand = Math.random } = {}) {
  const cands = [];
  const offset = rand() * Math.PI * 2;
  for (let a = 0; a < angles; a++) for (const p of POWERS) cands.push([offset + (a / angles) * Math.PI * 2, p]);
  // Shuffled, so a search cut short has still looked all around.
  for (let k = cands.length - 1; k > 0; k--) {
    const j = Math.floor(rand() * (k + 1));
    [cands[k], cands[j]] = [cands[j], cands[k]];
  }
  const scored = [];
  let i = 0;
  const here = df(x, z);
  return {
    done: false,
    // Spend up to `ms` milliseconds; returns the chosen shot once finished.
    step(ms = 4) {
      const end = now() + ms;
      while (i < cands.length) {
        const [dir, power] = cands[i++];
        const r = trial(course, x, z, dir, power, clubPower, t0);
        let score;
        if (r.result === 'sink') score = -100 - r.action * 2;
        else if (r.result === 'water' || r.result === 'stuck') score = 1e6;
        else {
          const tile = tileAt(course, r.x, r.z);
          score = !tile || tile.type === T.VOID ? 1e6 : df(r.x, r.z);
          // Fun detours are worth a little, as long as they make progress.
          if (score < here) score -= r.action * 0.4;
        }
        scored.push({ dir, power, score, result: r.result });
        if (now() > end) return null;
      }
      return this.finish();
    },
    // Choose from what has been tried so far (null if nothing yet).
    finish() {
      if (!scored.length) return null;
      this.done = true;
      scored.sort((a, b) => a.score - b.score);
      // Pick among the few best so repeat visits play out differently.
      const best = scored[0];
      const pool = scored.filter((s) => s.score <= best.score + (best.result === 'sink' ? 30 : 0.6)).slice(0, 4);
      const pick = pool[Math.floor(rand() * pool.length)] || best;
      return { dir: pick.dir, power: pick.power, expect: pick.result };
    },
  };
}
