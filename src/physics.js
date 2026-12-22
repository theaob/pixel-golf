// Ball physics on the tile course. Pure JS, fixed timestep, deterministic.
import {
  T,
  BALL_R,
  HOLE_R,
  WALL_T,
  SPINNER_T,
  PORTAL_R,
  tileAt,
  isPlayable,
  gradientOf,
  spinnerAngle,
  blockState,
} from './course.js';

export const DT = 1 / 240;
export const MAX_SPEED = 7.5; // full-power shot, world units / s
const GRAVITY = 9.8 * (5 / 7); // rolling sphere on an incline
const FRICTION = { [T.GRASS]: 1.25, [T.SLOPE]: 1.25, [T.SAND]: 6.0, [T.WATER]: 1.25, [T.ICE]: 0.18, [T.BOOST]: 1.25 };
const BOOST_ACCEL = 16; // world units / s^2 along the pad's arrow
const DAMPING = 0.25; // proportional drag, 1/s
const WALL_E = 0.72;
const BUMPER_E = 1.15;
const SPINNER_E = 0.8;
const STOP_SPEED = 0.07;
const SINK_SPEED = 3.2; // faster than this and the ball lips out
const MAX_ROLL_TIME = 25;
const SLOW_LIMIT = 0.75; // seconds below STOP_SPEED before we call it stopped

const BLOCK_E = 0.7;

// Circle vs axis-aligned square at `st` (from blockState). Ghost gates only
// push from the outside: a gate never rises "into" a ball already there.
function collideBox(ball, st, half, e, events, ghost) {
  const dx = ball.x - st.x;
  const dz = ball.z - st.z;
  const px = Math.max(-half, Math.min(half, dx));
  const pz = Math.max(-half, Math.min(half, dz));
  let nx = dx - px;
  let nz = dz - pz;
  const d = Math.hypot(nx, nz);
  if (d >= BALL_R) return false;
  if (d < 1e-6) {
    if (ghost) return false;
    // Centre inside (a slider ran into it): leave by the shallowest side.
    if (half - Math.abs(dx) < half - Math.abs(dz)) {
      nx = Math.sign(dx) || 1;
      nz = 0;
      ball.x = st.x + nx * (half + BALL_R);
    } else {
      nx = 0;
      nz = Math.sign(dz) || 1;
      ball.z = st.z + nz * (half + BALL_R);
    }
  } else {
    nx /= d;
    nz /= d;
    ball.x = st.x + px + nx * BALL_R;
    ball.z = st.z + pz + nz * BALL_R;
  }
  const vn = (ball.vx - st.vx) * nx + (ball.vz - st.vz) * nz;
  if (vn < 0) {
    ball.vx -= (1 + e) * vn * nx;
    ball.vz -= (1 + e) * vn * nz;
    events.push({ type: 'block', speed: -vn });
  }
  return true;
}

// True if a ball centred at (x, z) sits on the course without overlapping a wall.
function clearOfWalls(course, x, z) {
  if (!isPlayable(tileAt(course, x, z))) return false;
  const minD = BALL_R + WALL_T / 2 - 1e-3;
  for (const w of course.walls) {
    // Walls are one tile long, so anything further off can't touch the ball.
    if (Math.abs(x - (w.ax + w.bx) / 2) > 1 || Math.abs(z - (w.az + w.bz) / 2) > 1) continue;
    const ex = w.bx - w.ax, ez = w.bz - w.az;
    const k = Math.max(0, Math.min(1, ((x - w.ax) * ex + (z - w.az) * ez) / (ex * ex + ez * ez)));
    if (Math.hypot(x - (w.ax + ex * k), z - (w.az + ez * k)) < minD) return false;
  }
  return true;
}

function overlapsBox(ball, st, half) {
  const px = Math.max(-half, Math.min(half, ball.x - st.x));
  const pz = Math.max(-half, Math.min(half, ball.z - st.z));
  return Math.hypot(ball.x - st.x - px, ball.z - st.z - pz) < BALL_R - 0.005;
}

// Where a slider leaves a ball it overlaps: shoved ahead if there's room,
// otherwise the piston passes over it and the ball ends up behind.
function sliderEscape(course, ball, b, st) {
  const along = b.axis === 'x' ? 'x' : 'z';
  const v = along === 'x' ? st.vx : st.vz;
  const dir = Math.sign(v) || Math.sign(ball[along] - st[along]) || 1;
  const gap = b.half + BALL_R + 0.02;
  const ahead = { x: ball.x, z: ball.z };
  ahead[along] = st[along] + dir * gap;
  if (clearOfWalls(course, ahead.x, ahead.z)) return { ...ahead, pushed: true, v };
  const behind = { x: ball.x, z: ball.z };
  behind[along] = st[along] - dir * gap;
  return { ...behind, pushed: false, v: 0 };
}

// A slider can hit a ball that is sitting still. Returns true (and sets the
// ball rolling) when it shoves the ball; no stroke is counted.
export function pushResting(ball, course, t) {
  for (const b of course.blocks) {
    if (b.kind !== 'slider') continue;
    const st = blockState(b, t);
    if (!overlapsBox(ball, st, b.half)) continue;
    const esc = sliderEscape(course, ball, b, st);
    ball.x = esc.x;
    ball.z = esc.z;
    if (!esc.pushed) return false;
    const along = b.axis === 'x' ? 'vx' : 'vz';
    const across = b.axis === 'x' ? 'vz' : 'vx';
    const side = b.axis === 'x' ? course.hole.z - ball.z : course.hole.x - ball.x;
    ball.vx = 0;
    ball.vz = 0;
    ball[along] = esc.v * 1.3;
    // Nudge it out of the piston's lane (toward the cup) so it can't ping-pong.
    ball[across] = (Math.sign(side) || 1) * 1.2;
    ball.moving = true;
    ball.time = 0;
    return true;
  }
  return false;
}

// How far a shot rolls on flat grass before stopping (closed form for
// constant friction plus linear drag, matching stepBall).
export function rollDistance(speed) {
  const mu = FRICTION[T.GRASS];
  const k = DAMPING;
  return Math.max(0, (speed - (mu / k) * Math.log(1 + (k * speed) / mu)) / k);
}

// ---------------------------------------------------------------------------
// Aim line: an idealised ray that reflects off walls, bumpers and blocks like
// a perfect bank shot (no friction or slopes). Returns dots [x, z, bounced]
// spaced `step` apart, starting `first` from the ball.

function rayHit(course, x, z, t) {
  const reach = BALL_R + WALL_T / 2;
  for (const w of course.walls) {
    if (Math.abs(x - (w.ax + w.bx) / 2) > 1.2 || Math.abs(z - (w.az + w.bz) / 2) > 1.2) continue;
    const ex = w.bx - w.ax, ez = w.bz - w.az;
    const k = Math.max(0, Math.min(1, ((x - w.ax) * ex + (z - w.az) * ez) / (ex * ex + ez * ez)));
    const dx = x - (w.ax + ex * k), dz = z - (w.az + ez * k);
    const d = Math.hypot(dx, dz);
    if (d < reach && d > 1e-6) return { nx: dx / d, nz: dz / d };
  }
  for (const b of course.bumpers) {
    const dx = x - b.x, dz = z - b.z;
    const d = Math.hypot(dx, dz);
    if (d < b.r + BALL_R && d > 1e-6) return { nx: dx / d, nz: dz / d };
  }
  for (const b of course.blocks) {
    const st = blockState(b, t);
    if (!st.active) continue;
    const ox = x - st.x, oz = z - st.z;
    const px = Math.max(-b.half, Math.min(b.half, ox));
    const pz = Math.max(-b.half, Math.min(b.half, oz));
    const dx = ox - px, dz = oz - pz;
    const d = Math.hypot(dx, dz);
    if (d < BALL_R && d > 1e-6) return { nx: dx / d, nz: dz / d };
  }
  return null;
}

// After a bounce the line always runs at least `minAfter` further, so the
// rebound angle stays readable even on soft shots.
export function aimRay(course, x, z, dirX, dirZ, length, maxBounces = 1, t = 0, first = 0.26, step = 0.17, minAfter = 1.0) {
  const pts = [];
  const l = Math.hypot(dirX, dirZ) || 1;
  let dx = dirX / l, dz = dirZ / l;
  let px = x, pz = z;
  let travelled = 0, nextDot = first, bounces = 0;
  const ds = 0.02;
  while (travelled < length) {
    const nx = px + dx * ds, nz = pz + dz * ds;
    const hit = rayHit(course, nx, nz, t);
    if (hit && dx * hit.nx + dz * hit.nz < 0) {
      if (bounces >= maxBounces) break;
      bounces++;
      // Walls soak up energy, so the rebound runs shorter (but stays visible).
      length = travelled + Math.max(minAfter, (length - travelled) * 0.5);
      const dot = dx * hit.nx + dz * hit.nz;
      dx -= 2 * dot * hit.nx;
      dz -= 2 * dot * hit.nz;
      continue;
    }
    const tile = tileAt(course, nx, nz);
    if (!isPlayable(tile) || tile.type === T.WATER) break; // the ball wouldn't get further
    px = nx;
    pz = nz;
    travelled += ds;
    if (travelled >= nextDot) {
      pts.push([px, pz, bounces > 0]);
      nextDot += step;
    }
  }
  return pts;
}

export function createBall(x, z) {
  return { x, z, vx: 0, vz: 0, moving: false, time: 0, lastSafe: { x, z } };
}

// `clubPower` scales the top speed (clubs like the Bruiser hit harder).
export function shoot(ball, dirX, dirZ, power, clubPower = 1) {
  const len = Math.hypot(dirX, dirZ) || 1;
  const s = Math.max(0, Math.min(1, power)) * MAX_SPEED * clubPower;
  ball.vx = (dirX / len) * s;
  ball.vz = (dirZ / len) * s;
  ball.moving = true;
  ball.time = 0;
  ball.slowTime = 0;
  ball.lastSafe = { x: ball.x, z: ball.z };
}

function collideSegment(ball, ax, az, bx, bz, thick, e, events, kind, pvx = 0, pvz = 0) {
  const ex = bx - ax;
  const ez = bz - az;
  const len2 = ex * ex + ez * ez;
  let t = len2 > 0 ? ((ball.x - ax) * ex + (ball.z - az) * ez) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  const px = ax + ex * t;
  const pz = az + ez * t;
  let nx = ball.x - px;
  let nz = ball.z - pz;
  const d = Math.hypot(nx, nz);
  const minD = BALL_R + thick;
  if (d >= minD) return false;
  if (d < 1e-6) {
    nx = -ez;
    nz = ex;
    const l = Math.hypot(nx, nz) || 1;
    nx /= l;
    nz /= l;
  } else {
    nx /= d;
    nz /= d;
  }
  ball.x = px + nx * minD;
  ball.z = pz + nz * minD;
  const rvx = ball.vx - pvx;
  const rvz = ball.vz - pvz;
  const vn = rvx * nx + rvz * nz;
  if (vn < 0) {
    ball.vx -= (1 + e) * vn * nx;
    ball.vz -= (1 + e) * vn * nz;
    // a little tangential loss
    const tx = -nz;
    const tz = nx;
    const vt = (ball.vx - pvx) * tx + (ball.vz - pvz) * tz;
    ball.vx -= vt * tx * 0.04;
    ball.vz -= vt * tz * 0.04;
    events.push({ type: kind, speed: -vn });
  }
  return true;
}

// Advance the ball by one fixed step. `t` is course time (for moving obstacles).
// Returns nothing; pushes events like {type:'wall'|'bumper'|'spinner'|'sink'|'water'|'stop'}.
export function stepBall(ball, course, t, events) {
  if (!ball.moving) return;
  const dt = DT;
  ball.time += dt;
  const tile = tileAt(course, ball.x, ball.z);
  const type = tile ? tile.type : T.GRASS;

  // Slope gravity.
  const [gx, gz] = gradientOf(tile);
  ball.vx -= gx * GRAVITY * dt;
  ball.vz -= gz * GRAVITY * dt;

  // Boost pads.
  if (tile && tile.type === T.BOOST) {
    ball.vx += tile.dir[0] * BOOST_ACCEL * dt;
    ball.vz += tile.dir[1] * BOOST_ACCEL * dt;
    if (ball.onBoost !== tile) events.push({ type: 'boost' });
    ball.onBoost = tile;
  } else ball.onBoost = null;

  // Cup: gentle funnel + capture.
  const hx = course.hole.x - ball.x;
  const hz = course.hole.z - ball.z;
  const hd = Math.hypot(hx, hz);
  let speed = Math.hypot(ball.vx, ball.vz);
  if (hd < HOLE_R) {
    // Well inside at a sinkable speed, or barely moving anywhere over the
    // hole: it drops in. (A slow ball can't hang on the rim.)
    if ((speed < SINK_SPEED && hd < HOLE_R - BALL_R * 0.25) || speed < STOP_SPEED * 2) {
      ball.moving = false;
      ball.vx = ball.vz = 0;
      events.push({ type: 'sink' });
      return;
    }
    // Funnel toward the centre; always stronger than rolling friction so a
    // ball over the hole can never stall near the rim.
    const pull = 3 + 9 * (1 - hd / HOLE_R);
    ball.vx += (hx / (hd || 1)) * pull * dt;
    ball.vz += (hz / (hd || 1)) * pull * dt;
  }

  // Rolling friction + drag (much less of both on ice).
  speed = Math.hypot(ball.vx, ball.vz);
  if (speed > 0) {
    const mu = FRICTION[type] ?? 1.25;
    const damp = type === T.ICE ? DAMPING * 0.3 : DAMPING;
    const nv = Math.max(0, speed - mu * dt) * (1 - damp * dt);
    const k = nv / speed;
    ball.vx *= k;
    ball.vz *= k;
  }

  // Integrate.
  ball.x += ball.vx * dt;
  ball.z += ball.vz * dt;

  // Walls.
  for (const w of course.walls) {
    if (Math.abs(ball.x - (w.ax + w.bx) / 2) > 1.5 || Math.abs(ball.z - (w.az + w.bz) / 2) > 1.5)
      continue;
    collideSegment(ball, w.ax, w.az, w.bx, w.bz, WALL_T / 2, course.wallE ?? WALL_E, events, 'wall');
  }

  // Square blocks: solid pillars, ghost gates (only while up) and sliders.
  for (const b of course.blocks) {
    if (Math.abs(ball.x - b.x) > 6 && Math.abs(ball.z - b.z) > 6) continue;
    const st = blockState(b, t);
    if (!st.active) continue;
    collideBox(ball, st, b.half, BLOCK_E, events, b.kind === 'ghost');
    // Never crush the ball through a wall: let the piston pass over it.
    if (b.kind === 'slider' && !clearOfWalls(course, ball.x, ball.z)) {
      const esc = sliderEscape(course, ball, b, st);
      if (!esc.pushed) {
        ball.x = esc.x;
        ball.z = esc.z;
      }
    }
  }

  // Bumpers.
  for (const b of course.bumpers) {
    const dx = ball.x - b.x;
    const dz = ball.z - b.z;
    const d = Math.hypot(dx, dz);
    const minD = BALL_R + b.r;
    if (d < minD && d > 1e-6) {
      const nx = dx / d;
      const nz = dz / d;
      ball.x = b.x + nx * minD;
      ball.z = b.z + nz * minD;
      const vn = ball.vx * nx + ball.vz * nz;
      if (vn < 0) {
        ball.vx -= (1 + BUMPER_E) * vn * nx;
        ball.vz -= (1 + BUMPER_E) * vn * nz;
        // Bumpers always give a satisfying kick.
        const out = ball.vx * nx + ball.vz * nz;
        if (out < 1.6) {
          ball.vx += (1.6 - out) * nx;
          ball.vz += (1.6 - out) * nz;
        }
        events.push({ type: 'bumper', speed: -vn, x: b.x, z: b.z });
      }
    }
  }

  // Spinning bars.
  for (const sp of course.spinners) {
    const a = spinnerAngle(sp, t);
    const cx = Math.cos(a) * sp.len;
    const cz = Math.sin(a) * sp.len;
    // Velocity of the bar at the closest point is computed after we know it.
    const ex = 2 * cx;
    const ez = 2 * cz;
    const ax = sp.x - cx;
    const az = sp.z - cz;
    const len2 = ex * ex + ez * ez;
    let s = ((ball.x - ax) * ex + (ball.z - az) * ez) / len2;
    s = Math.max(0, Math.min(1, s));
    const rx = ax + ex * s - sp.x;
    const rz = az + ez * s - sp.z;
    const pvx = -sp.speed * rz;
    const pvz = sp.speed * rx;
    collideSegment(ball, ax, az, sp.x + cx, sp.z + cz, SPINNER_T, SPINNER_E, events, 'spinner', pvx, pvz);
  }

  // Clamp to sane speed after kicks.
  speed = Math.hypot(ball.vx, ball.vz);
  if (speed > MAX_SPEED * 1.4) {
    const k = (MAX_SPEED * 1.4) / speed;
    ball.vx *= k;
    ball.vz *= k;
  }

  // Portals: entering one pops the ball out of its partner, keeping velocity.
  for (const p of course.portals) {
    if (Math.hypot(ball.x - p.from.x, ball.z - p.from.z) < PORTAL_R) {
      let sp = Math.hypot(ball.vx, ball.vz);
      if (sp < 0.8) {
        // A ball creeping in still comes out with a little push.
        const k = 0.8 / (sp || 1);
        ball.vx = sp ? ball.vx * k : 0;
        ball.vz = sp ? ball.vz * k : -0.8;
        sp = 0.8;
      }
      events.push({ type: 'portal', x: p.from.x, z: p.from.z, tx: p.to.x, tz: p.to.z });
      ball.x = p.to.x + (ball.vx / sp) * (PORTAL_R + 0.05);
      ball.z = p.to.z + (ball.vz / sp) * (PORTAL_R + 0.05);
      break;
    }
  }

  // Hazards.
  const now = tileAt(course, ball.x, ball.z);
  if (!isPlayable(now)) {
    // Rolled off an unrailed bridge (or tunnelled out): out of bounds.
    ball.moving = false;
    ball.vx = ball.vz = 0;
    events.push({ type: 'water', oob: true, x: ball.x, z: ball.z });
    return;
  }
  if (now.type === T.WATER) {
    // Only splash once the ball's centre is properly over the water.
    const fx = ball.x - now.c;
    const fz = ball.z - now.r;
    const m = 0.12;
    if (fx > m && fx < 1 - m && fz > m && fz < 1 - m) {
      ball.moving = false;
      ball.vx = ball.vz = 0;
      events.push({ type: 'water', x: ball.x, z: ball.z });
      return;
    }
  }

  speed = Math.hypot(ball.vx, ball.vz);
  const onSlope = now.type === T.SLOPE || now.type === T.BOOST;
  // Watchdog: a ball that has barely moved for a while is at rest, even on a
  // slope (e.g. leaning against a wall) where it would otherwise jitter.
  ball.slowTime = speed < STOP_SPEED ? (ball.slowTime || 0) + dt : 0;
  if (
    (speed < STOP_SPEED && !onSlope && hd >= HOLE_R) ||
    (ball.slowTime > SLOW_LIMIT && hd >= HOLE_R) ||
    ball.time > MAX_ROLL_TIME
  ) {
    ball.moving = false;
    ball.vx = ball.vz = 0;
    events.push({ type: 'stop' });
  }
}
