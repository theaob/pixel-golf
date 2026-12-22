// Weekly Cup: three generated holes that everyone shares for a week. The
// total over the three holes is the score, and the best total of the week
// counts. The week turns over at the same moment for everyone, Sunday 07:00
// UTC, because that's when Play Games resets its weekly leaderboards
// (midnight UTC-7, developer.android.com/games/pgs/leaderboards).
import { generateHole } from './daily.js';

export const CUP_HOLES = 3;
const WEEK = 7 * 86400000;
const EPOCH = Date.UTC(2026, 11, 20, 7); // Cup #1

export const cupNumber = (ms = Date.now()) => Math.floor((ms - EPOCH) / WEEK) + 1;
export const cupEnds = (n) => EPOCH + n * WEEK;

const THEMES = ['candy', 'sky', 'desert', 'haunted', 'frost', 'clockwork', 'meadow', 'volcano', 'space'];
const cache = new Map();

export function cupCourse(n) {
  if (cache.has(n)) return cache.get(n);
  const holes = [];
  const names = new Set();
  for (let i = 0; holes.length < CUP_HOLES; i++) {
    const hole = generateHole(`pixel-golf-cup:${n}:${i}`);
    if (names.has(hole.name)) continue;
    names.add(hole.name);
    holes.push(hole);
  }
  holes.sort((a, b) => a.par - b.par); // warm up on the easiest
  const len = THEMES.length;
  const course = {
    id: 'cup',
    name: `Cup #${n}`,
    firstHole: 1,
    holes,
    par: holes.reduce((a, h) => a + h.par, 0),
    cup: { number: n },
    theme: THEMES[(((n - 1) % len) + len) % len],
  };
  cache.set(n, course);
  return course;
}

// Leaderboard score, larger is better: 100 at par, 10 per stroke either way.
// Measured against par so weeks with harder holes stay comparable.
export const cupPoints = (total, par) => Math.max(1, 100 + 10 * (par - total));

// "3D 04H", then "04H 12M" on the last day.
export function cupTimeLeft(n, ms = Date.now()) {
  const mins = Math.max(1, Math.ceil((cupEnds(n) - ms) / 60000));
  const d = Math.floor(mins / 1440), h = Math.floor(mins / 60) % 24, m = mins % 60;
  return d > 0 ? `${d}D ${h}H` : `${h}H ${String(m).padStart(2, '0')}M`;
}
