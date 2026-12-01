// Regression: a slow ball on the rim of the cup must drop in or stop quickly,
// never hang in "rolling" state (it used to stall until the 25 s timeout).
import assert from 'node:assert/strict';
import { parseLevel, HOLE_R, BALL_R } from '../src/course.js';
import { createBall, stepBall, DT } from '../src/physics.js';
import { COURSES } from '../src/levels.js';

const course = parseLevel(COURSES[0].holes[0]);
const { x: hx, z: hz } = course.hole;
let worst = 0;
for (let d = HOLE_R - 0.04; d < HOLE_R + 0.005; d += 0.002) {
  for (const ang of [0, 1.3, 2.6, 4]) {
    for (const v of [0, 0.05, 0.2]) {
      const b = createBall(hx + Math.cos(ang) * d, hz + Math.sin(ang) * d);
      b.moving = true;
      b.vx = -Math.sin(ang) * v; // sideways, along the rim
      b.vz = Math.cos(ang) * v;
      let t = 0;
      const events = [];
      while (b.moving && t < 30) {
        stepBall(b, course, t, events);
        t += DT;
      }
      worst = Math.max(worst, t);
      assert.ok(t < 2, `ball at ${(d / HOLE_R).toFixed(3)}R, v=${v} took ${t.toFixed(1)} s to settle`);
      // If it ended inside the cup's radius it must have dropped in.
      const inside = Math.hypot(b.x - hx, b.z - hz) < HOLE_R;
      if (inside) assert.ok(events.some((e) => e.type === 'sink'), 'ball resting over the cup must sink');
    }
  }
}
console.log(`cup rim: ok (slowest settle ${worst.toFixed(2)} s)`);

// Regression: a ball leaning against a wall on a slope settles quickly.
{
  const level = { name: 'slope-wall', par: 2, map: ['     ', ' .O. ', ' ... ', ' >>> ', ' ... ', ' .S. ', '     '] };
  const c = parseLevel(level);
  // '>' slopes downhill to the east: rest the ball against the east wall.
  const b = createBall(3.85, 3.5);
  b.moving = true;
  let t = 0;
  while (b.moving && t < 30) {
    stepBall(b, c, t, []);
    t += DT;
  }
  assert.ok(t < 2, `ball against a wall on a slope took ${t.toFixed(1)} s to settle`);
  console.log(`slope wall: ok (${t.toFixed(2)} s)`);
}
