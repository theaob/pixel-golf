// Slow motion near the cup: it kicks in for balls heading at the hole, stays
// off for balls rolling away or well wide, and always eases back to normal.
import assert from 'node:assert/strict';
import { HOLE_R } from '../src/course.js';
import { SLOWMO, slowmoGoal, createSlowmo, updateSlowmo, holdSlowmo, timeScale, zoomScale } from '../src/slowmo.js';

const hole = { x: 0, z: 0 };
const ball = (x, z, vx, vz, moving = true) => ({ x, z, vx, vz, moving });

// Heading straight at the cup from close by: strong effect.
assert.ok(slowmoGoal(ball(0.5, 0, -2, 0), hole) > 0.6);
// Over the cup: full effect.
assert.equal(slowmoGoal(ball(0.05, 0, -2, 0), hole), 1);
// Rolling away, too far, too wide, or stopped: none.
assert.equal(slowmoGoal(ball(0.5, 0, 2, 0), hole), 0);
assert.equal(slowmoGoal(ball(SLOWMO.radius + 0.1, 0, -2, 0), hole), 0);
assert.equal(slowmoGoal(ball(0.8, HOLE_R * 3, -2, 0), hole), 0);
assert.equal(slowmoGoal(ball(0.5, 0, -2, 0, false), hole), 0);
// Closer means stronger.
assert.ok(slowmoGoal(ball(0.4, 0, -2, 0), hole) > slowmoGoal(ball(1.2, 0, -2, 0), hole));

// Eases in, holds briefly after a sink, then returns fully to normal.
const s = createSlowmo();
for (let i = 0; i < 30; i++) updateSlowmo(s, 1, 1 / 60);
assert.ok(s.k > 0.95, `eases in (k=${s.k})`);
holdSlowmo(s);
updateSlowmo(s, 0, 0.2);
assert.ok(s.k > 0.9, 'holds after the drop');
for (let i = 0; i < 240; i++) updateSlowmo(s, 0, 1 / 60);
assert.equal(s.k, 0, 'back to normal');
assert.equal(timeScale(0), 1);
assert.equal(zoomScale(0), 1);
assert.ok(timeScale(1) < 0.5 && zoomScale(1) < 1);

console.log('slowmo ok');
