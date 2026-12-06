// Slow motion near the cup: when a rolling ball is closing in on the hole on
// a line that could drop, time slows down and the camera pushes in, then both
// ease back once it drops, misses or stops.
import { HOLE_R } from './course.js';

export const SLOWMO = {
  radius: 1.5, // world units from the cup where it can start
  lane: HOLE_R * 2.6, // how close the ball's line must pass the cup
  minScale: 0.28, // game-time speed at full effect
  zoom: 0.55, // camera wpp multiplier at full effect (smaller = closer)
  attack: 9, // ease-in rate (1/s, real time)
  release: 2.5, // ease-out rate
  hold: 0.45, // real seconds to linger after the ball drops
};

const smooth = (t) => t * t * (3 - 2 * t);

// How strongly the moment should be slowed right now, 0..1.
export function slowmoGoal(ball, hole) {
  if (!ball || !ball.moving) return 0;
  const hx = hole.x - ball.x;
  const hz = hole.z - ball.z;
  const d = Math.hypot(hx, hz);
  if (d >= SLOWMO.radius) return 0;
  if (d < HOLE_R) return 1; // rolling over the cup
  const speed = Math.hypot(ball.vx, ball.vz);
  if (speed < 1e-3) return 0;
  // Is the cup ahead, and does the current line pass near it?
  const ahead = (hx * ball.vx + hz * ball.vz) / speed;
  if (ahead <= 0) return 0;
  const miss = Math.abs(hx * ball.vz - hz * ball.vx) / speed;
  if (miss >= SLOWMO.lane) return 0;
  const near = smooth(1 - (d - HOLE_R) / (SLOWMO.radius - HOLE_R));
  const onLine = Math.min(1, 1.6 * (1 - miss / SLOWMO.lane));
  return near * onLine;
}

export function createSlowmo() {
  return { k: 0, holdT: 0 };
}

// Advance the effect by one real-time frame; returns the eased intensity.
export function updateSlowmo(s, goal, realDt) {
  if (s.holdT > 0) {
    s.holdT -= realDt;
    goal = Math.max(goal, s.k);
  }
  const rate = goal > s.k ? SLOWMO.attack : SLOWMO.release;
  s.k += (goal - s.k) * (1 - Math.exp(-realDt * rate));
  if (s.k < 0.002 && goal === 0) s.k = 0;
  return s.k;
}

// Keep the effect at its current strength for a beat (the ball just dropped).
export function holdSlowmo(s) {
  if (s.k > 0.05) s.holdT = SLOWMO.hold;
}

export function resetSlowmo(s) {
  s.k = 0;
  s.holdT = 0;
}

export const timeScale = (k) => 1 - (1 - SLOWMO.minScale) * k;
export const zoomScale = (k) => 1 - (1 - SLOWMO.zoom) * k;
