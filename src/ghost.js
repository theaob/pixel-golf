// "Race your best": records the ball's path while a hole is played, keeps the
// best run of each hole, and plays it back as a faded ball next to yours. Each
// of your shots sets off the ghost's shot with the same number.
//
// Positions are stored rather than the shots themselves, because moving
// obstacles depend on the clock and a replayed shot could end up elsewhere.
export const GHOST_KEY = 'pg-ghosts-v1';
export const SAMPLE = 0.1; // seconds between stored positions
const GRID = 32; // stored steps per world unit
const JUMP = 1.6; // further than this between samples is a portal, not a roll

// Two base-36 characters per coordinate: 0 to 40 world units.
const enc = (v) => Math.max(0, Math.min(1295, Math.round(v * GRID))).toString(36).padStart(2, '0');
const dec = (s) => parseInt(s, 36) / GRID;
export const encodePath = (pts) => pts.map(([x, z]) => enc(x) + enc(z)).join('');
export function decodePath(str) {
  const pts = [];
  for (let i = 0; i + 4 <= str.length; i += 4) pts.push([dec(str.slice(i, i + 2)), dec(str.slice(i + 2, i + 4))]);
  return pts;
}

export function createRecorder() {
  let shots = [];
  let cur = null;
  let t = 0;
  return {
    begin(x, z) {
      cur = [[x, z]];
      shots.push(cur);
      t = 0;
    },
    sample(dt, x, z) {
      if (!cur) return;
      t += dt;
      // Catch up on long frames so playback speed stays right.
      while (t >= SAMPLE) {
        t -= SAMPLE;
        cur.push([x, z]);
      }
    },
    end(x, z) {
      cur?.push([x, z]);
      cur = null;
    },
    // A mulligan takes the last shot back.
    undo() {
      shots.pop();
      cur = null;
    },
    get shots() {
      return shots;
    },
  };
}

export function createPlayer(shots) {
  let i = -1; // shot being shown; -1 = waiting on the tee
  let t = 0;
  return {
    shot(n) {
      i = n;
      t = 0;
    },
    // Back to where shot `n` starts.
    rewind(n) {
      i = n - 1;
      t = Infinity;
    },
    advance(dt) {
      t += dt;
    },
    // [x, z], or null once the ghost has holed out.
    position() {
      if (i < 0) return shots[0]?.[0] ?? null;
      const path = shots[i];
      if (!path) return null;
      const k = t / SAMPLE;
      const a = Math.floor(k);
      if (a >= path.length - 1) return shots[i + 1]?.[0] ?? null;
      const [x0, z0] = path[a];
      const [x1, z1] = path[a + 1];
      if (Math.hypot(x1 - x0, z1 - z0) > JUMP) return path[a];
      return [x0 + (x1 - x0) * (k - a), z0 + (z1 - z0) * (k - a)];
    },
  };
}

export function createGhosts(storage) {
  let data = { on: true, runs: {} };
  try {
    data = { ...data, ...JSON.parse(storage.getItem(GHOST_KEY) || '{}') };
  } catch {}
  const persist = () => storage.setItem(GHOST_KEY, JSON.stringify(data));
  return {
    get enabled() {
      return data.on;
    },
    setEnabled(on) {
      data.on = on;
      persist();
    },
    // { strokes, shots } or null.
    best(id) {
      const run = data.runs[id];
      return run ? { strokes: run.s, shots: run.p.map(decodePath) } : null;
    },
    // Keeps the run if it's the first, or takes no more strokes than the last best.
    save(id, strokes, shots) {
      const old = data.runs[id];
      if (!shots.length || (old && strokes > old.s)) return false;
      data.runs[id] = { s: strokes, p: shots.map(encodePath) };
      persist();
      return true;
    },
    // Drops runs from earlier cups.
    pruneCups(prefix) {
      const old = Object.keys(data.runs).filter((id) => id.startsWith('cup:') && !id.startsWith(prefix));
      if (!old.length) return;
      for (const id of old) delete data.runs[id];
      persist();
    },
  };
}
