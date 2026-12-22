// Not part of `npm test`: how many strokes a slightly shaky player (aim ±3°,
// power ±8%) needs on random maps, against the par they are given.
//   node tests/calibrate-random.js [maps] [trials] [seed]
import { randomLevel, randomCode } from '../src/random-map.js';
import { rng } from '../src/daily.js';
import { parseLevel } from '../src/course.js';
import { solve } from './bot.js';

const [maps, trials, seed] = [process.argv[2] || 20, process.argv[3] || 5, process.argv[4] || 1].map(Number);
const rand = rng(seed);
let diff = 0;
for (let i = 0; i < maps; i++) {
  const code = randomCode(rand);
  const level = randomLevel(code);
  const course = parseLevel(level);
  let sum = 0;
  for (let k = 0; k < trials; k++) sum += solve(course, 10, 48, { aim: (3 * Math.PI) / 180, power: 0.08, rand }).strokes;
  const avg = sum / trials;
  diff += avg - level.par;
  console.log(
    `${code} ${level.theme.padEnd(9)} par ${level.par}  avg ${avg.toFixed(1)}  bot ${level.random.bot}  path ${Math.round(level.random.steps)}  ${level.features.join(',')}`,
  );
}
console.log(`average ${(diff / maps).toFixed(2)} strokes over par`);
