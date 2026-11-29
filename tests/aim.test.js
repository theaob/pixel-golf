// The aim line reflects off walls like a bank shot.
import assert from 'node:assert/strict';
import { parseLevel } from '../src/course.js';
import { aimRay, rollDistance, createBall, shoot, stepBall, DT, MAX_SPEED } from '../src/physics.js';
import { COURSES } from '../src/levels.js';

const course = parseLevel(COURSES[0].holes[0]); // First Putt: 3 wide corridor
const { x, z } = course.tee;

// Straight up the corridor: no bounce.
const up = aimRay(course, x, z, 0, -1, 2, 1);
assert.ok(up.length > 5);
assert.ok(up.every((p) => !p[2]));

// Aim diagonally at the east wall: the line bends back west after it.
const bank = aimRay(course, x, z, 1, -1, 3, 1);
const firstBounced = bank.findIndex((p) => p[2]);
assert.ok(firstBounced > 0, 'expected a bounce');
const before = bank[firstBounced - 1], after = bank[bank.length - 1];
assert.ok(after[0] < before[0], 'x should decrease after bouncing off the east wall');
assert.ok(after[1] < before[1], 'and keep heading north');
for (const [px] of bank) assert.ok(px <= course.w - 1 - 0.11, 'stays inside the east wall (x = 4)');

// Only one reflection: a long ray stops at the second wall.
const long = aimRay(course, x, z, 1, -0.2, 20, 1);
const travel = long.length * 0.17;
assert.ok(travel < 6, `line should stop at the second wall, got ${travel}`);
// The distance estimate matches the real simulation on flat grass.
{
  const big = parseLevel({ name: 'flat', par: 2, map: [' '.repeat(40), ' S' + '.'.repeat(36) + 'O ', ' '.repeat(40)] });
  for (const p of [0.2, 0.5, 0.8]) {
    const ball = createBall(big.tee.x, big.tee.z);
    shoot(ball, 1, 0, p);
    let t = 0;
    while (ball.moving) stepBall(ball, big, (t += DT), []);
    const sim = ball.x - big.tee.x;
    const est = rollDistance(p * MAX_SPEED);
    assert.ok(Math.abs(sim - est) < 0.15 * sim + 0.1, `power ${p}: sim ${sim.toFixed(2)} est ${est.toFixed(2)}`);
  }
}
console.log('aim line: ok');
