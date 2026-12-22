// Play Games achievement definitions, derived from the in-game awards so the
// two never drift. Used by export.mjs (Play Console import files) and by
// src/playgames.js (which awards report steps).
import { AWARDS } from '../../src/unlockables.js';
import { isIncremental } from '../../src/playgames.js';

// Play Console points: multiples of 5, 5..200 each. Total 970 of 1000.
export const POINTS = {
  'first-sink': 5,
  ace: 20,
  'birdies-25': 40,
  'under-par-round': 40,
  'holes-100': 60,
  'aces-10': 80,
  'stars-50': 60,
  'stars-all': 200,
  'streak-7': 50,
  'streak-30': 120,
  'dailies-10': 50,
  'bumpers-100': 30,
  'spinners-25': 30,
  'splash-20': 15,
  'portals-25': 30,
  'all-courses': 140,
};

const SMALL = new Set(['the', 'of', 'a', 'on', 'by', 'in']);
const titleCase = (s) =>
  s
    .toLowerCase()
    .split(' ')
    .map((w, i) => (i > 0 && SMALL.has(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
const sentence = (s) => s.charAt(0) + s.slice(1).toLowerCase() + '.';

export const ACHIEVEMENTS = AWARDS.map((a, i) => ({
  award: a.id,
  name: titleCase(a.name),
  description: sentence(a.desc),
  incremental: isIncremental(a),
  steps: isIncremental(a) ? a.goal : null,
  points: POINTS[a.id],
  order: i + 1,
  icon: `${a.id}.png`,
}));

export const LEADERBOARDS = [
  { key: 'stars', name: 'Total Stars', icon: 'lb-stars.png', desc: 'Stars collected across every course.' },
  { key: 'bestStreak', name: 'Best Daily Streak', icon: 'lb-streak.png', desc: 'Longest run of daily holes on consecutive days.' },
  { key: 'cup', name: 'Weekly Cup', icon: 'lb-cup.png', desc: 'Best three-hole total of the week: 100 points at par and 10 per stroke.' },
];
