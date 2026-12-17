// The menu demo golfer should finish most holes, and quickly, so the
// background keeps showing putts going in.
import { COURSES } from '../src/levels.js';
import { parseLevel } from '../src/course.js';
import { createBall, shoot, stepBall, DT } from '../src/physics.js';
import { createPlanner, distanceField } from '../src/demo.js';

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
let holes = 0, sunk = 0, shots = 0, worstMs = 0;
for (const c of COURSES) {
  for (const lvl of c.holes) {
    const co = parseLevel(lvl);
    const df = distanceField(co);
    const b = createBall(co.tee.x, co.tee.z);
    let t = 1, done = false;
    for (let s = 0; s < 7 && !done; s++) {
      const p = createPlanner(co, df, b.x, b.z, t, { rand });
      const t0 = Date.now();
      let shot;
      while (!(shot = p.step(1000)));
      worstMs = Math.max(worstMs, Date.now() - t0);
      shoot(b, Math.cos(shot.dir), Math.sin(shot.dir), shot.power);
      shots++;
      const ev = [];
      while (b.moving) {
        stepBall(b, co, t, ev);
        t += DT;
        if (ev.some((e) => e.type === 'sink')) { done = true; break; }
        if (ev.some((e) => e.type === 'water')) { b.x = b.lastSafe.x; b.z = b.lastSafe.z; b.moving = false; }
      }
      t += 1.5;
    }
    holes++;
    if (done) sunk++;
  }
}
console.log(`demo: sunk ${sunk}/${holes} holes, ${(shots / holes).toFixed(2)} shots/hole, slowest plan ${worstMs}ms`);
if (sunk / holes < 0.9) throw new Error('demo golfer misses too many holes');
