// Random Map (experimental): builds a new hole from a short map code.
//
// The same code always gives the same map. Unlike the daily generator, which
// carves one winding corridor, this one places rooms on a coarse grid, links
// them, and dresses the links and rooms with the theme's own mechanics.
//
// A map is only handed out after a bot has holed out on it with the real
// physics. That takes a while on a phone, so the work is cut into small steps
// (createMapBuilder) that the game spreads over many frames.
import { parseLevel, tileAt, blockState, T, SLIDER_PERIOD } from './course.js';
import { isConnected, generateHole, holeName, rng, hash } from './daily.js';
import { distanceField, trial } from './demo.js';

// No 0/O or 1/I/L, so a code can be read out loud or typed from a screenshot.
const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LEN = 5;
export function randomCode(rand = Math.random) {
  let s = '';
  for (let i = 0; i < CODE_LEN; i++) s += CODE_CHARS[Math.floor(rand() * CODE_CHARS.length)];
  return s;
}

const ROOM = 5; // largest room side
const PITCH = ROOM + 1; // coarse grid spacing, so links are at least 1 long
const MAX_BOT_STROKES = 5;
const MAX_ATTEMPTS = 60;
// Seconds of rolling the bot may watch on one layout. Most need under 1000; a
// few with endless bounces or boosts would keep a phone busy far too long.
const MAX_WATCH = 2500;

// What each theme may use. Repeats make a pick more likely.
// `links` dress the passages between rooms, `rooms` the rooms themselves.
// `needs`: at least one of these must turn up, so the theme shows its character.
const STYLES = {
  meadow: { links: ['plain', 'plain', 'shore'], rooms: ['bumpers', 'pond', 'sand', 'spinner', 'blocks'] },
  candy: { links: ['plain'], rooms: ['bumpers', 'bumpers', 'blocks', 'pond', 'spinner'], wallE: 0.97 },
  frost: { links: ['ice', 'ice', 'plain'], rooms: ['ice', 'ice', 'pond', 'bumpers', 'blocks'], needs: ['ice'] },
  desert: { links: ['boost', 'boost', 'plain'], rooms: ['sand', 'sand', 'bumpers', 'blocks'], needs: ['boost'] },
  sky: { links: ['bridge', 'bridge', 'bridge', 'plain'], rooms: ['bumpers', 'spinner', 'blocks', 'sand'], needs: ['bridge'] },
  volcano: { links: ['shore', 'shore', 'plain'], rooms: ['pond', 'pond', 'sand', 'blocks', 'bumpers'], needs: ['shore', 'pond'] },
  haunted: { links: ['gate', 'gate', 'plain'], rooms: ['blocks', 'blocks', 'bumpers', 'pond'], needs: ['gate'] },
  space: { links: ['portal', 'portal', 'plain', 'boost'], rooms: ['bumpers', 'spinner', 'pond', 'ice'], needs: ['portal', 'boost'] },
  clockwork: { links: ['boost', 'plain', 'gate'], rooms: ['piston', 'piston', 'spinner', 'blocks', 'bumpers'], needs: ['piston', 'gate', 'boost'] },
};
export const RANDOM_THEMES = Object.keys(STYLES);

// One candidate layout from a random stream, or null if it breaks a rule.
export function layoutMap(rand, theme) {
  const style = STYLES[theme];
  const ri = (a, b) => a + Math.floor(rand() * (b - a + 1));
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const key = (x, z) => `${x},${z}`;

  // --- 1. A path of rooms over the coarse grid, starting at the bottom.
  const COLS = 2, ROWS = 4; // tall and narrow, like a phone
  const count = pick([2, 3, 3, 3, 4, 4, 5]);
  const rooms = [];
  const at = new Map();
  let col = ri(0, COLS - 1), row = ROWS - 1;
  for (let i = 0; i < count; i++) {
    const w = ri(3, ROOM), h = ri(3, ROOM);
    const room = { col, row, w, h, x: col * PITCH + ri(0, ROOM - w), z: row * PITCH + ri(0, ROOM - h), lvl: 0 };
    rooms.push(room);
    at.set(key(col, row), room);
    const steps = [[0, -1], [0, -1], [1, 0], [-1, 0], [0, 1]].filter(([dc, dr]) => {
      const c = col + dc, r = row + dr;
      return c >= 0 && c < COLS && r >= 0 && r < ROWS && !at.has(key(c, r));
    });
    if (i === count - 1) break;
    if (!steps.length) return null;
    const [dc, dr] = pick(steps);
    col += dc;
    row += dr;
  }
  const last = rooms[count - 1];
  for (let i = 1; i < count; i++) rooms[i].lvl = rooms[i - 1].lvl + (rand() < 0.35 ? (rand() < 0.6 ? 1 : -1) : 0);

  // --- 2. Links between neighbours. Where the path turns a corner, sometimes
  // add a room on the other side of it, so there are two ways round.
  const pairs = rooms.slice(1).map((b, i) => [rooms[i], b]);
  const corners = [];
  for (let i = 0; i + 2 < count; i++) {
    const a = rooms[i], b = rooms[i + 1], c = rooms[i + 2];
    const [oc, or] = [a.col + c.col - b.col, a.row + c.row - b.row];
    if (a.col !== c.col && a.row !== c.row && !at.has(key(oc, or))) corners.push([a, c, oc, or]);
  }
  const loop = corners.length > 0 && rand() < 0.6;
  if (loop) {
    const [a, c, oc, or] = pick(corners);
    const w = ri(3, ROOM), h = ri(3, ROOM);
    const side = { col: oc, row: or, w, h, x: oc * PITCH + ri(0, ROOM - w), z: or * PITCH + ri(0, ROOM - h), lvl: Math.round((a.lvl + c.lvl) / 2) };
    rooms.push(side);
    pairs.push([a, side], [side, c]);
  }

  let portalUsed = false;
  const links = pairs.map(([a, b]) => {
    let kind = pick(style.links);
    // A portal replaces the only way through, so it can't share with a loop.
    if (kind === 'portal' && (portalUsed || loop)) kind = 'plain';
    if (kind === 'portal') portalUsed = true;
    const vertical = a.col === b.col;
    const [side, size] = vertical ? ['x', 'w'] : ['z', 'h'];
    const span = () => [Math.max(a[side], b[side]), Math.min(a[side] + a[size], b[side] + b[size])];
    if (span()[1] - span()[0] < 2) {
      // Rooms barely face each other: widen one so a passage fits.
      b[side] = (vertical ? b.col : b.row) * PITCH;
      b[size] = ROOM;
    }
    return { a, b, kind, vertical, span };
  });

  // --- 3. Carve the rooms.
  const W = COLS * PITCH + 1, H = ROWS * PITCH + 1;
  const map = Array.from({ length: H }, () => Array(W).fill(' '));
  const lvl = Array.from({ length: H }, () => Array(W).fill(0));
  const put = (x, z, ch, l) => {
    map[z][x] = ch;
    if (l !== undefined) lvl[z][x] = l;
  };
  for (const r of rooms) for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) put(x, z, '.', r.lvl);

  // `reserved` cells take nothing at all; `doors` take nothing that blocks.
  const reserved = new Set();
  const doors = new Set();
  const around = (x, z) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) reserved.add(key(x + dx, z + dz));
  };
  const inner = (r) => [ri(r.x + 1, r.x + r.w - 2), ri(r.z + 1, r.z + r.h - 2)];
  const tee = inner(rooms[0]);
  const cup = inner(last);
  if (Math.hypot(tee[0] - cup[0], tee[1] - cup[1]) < 5) return null;
  around(...tee);
  around(...cup);

  // --- 4. Build the links.
  const features = new Set();
  if (loop) features.add('loop');
  for (const { a, b, kind, vertical, span } of links) {
    if (kind === 'portal') {
      const spot = (r, avoid) => {
        const opts = [];
        for (let z = r.z; z < r.z + r.h; z++)
          for (let x = r.x; x < r.x + r.w; x++)
            if (!reserved.has(key(x, z)) && (!avoid || Math.hypot(x - avoid[0], z - avoid[1]) >= 2)) opts.push([x, z]);
        return opts.length ? pick(opts) : null;
      };
      const from = spot(a, a === rooms[0] ? tee : null);
      const to = spot(b, b === last ? cup : null);
      if (!from || !to) return null;
      put(...from, '@');
      put(...to, '&');
      around(...from);
      around(...to);
      features.add('portal');
      continue;
    }
    const [lo, hi] = span();
    const width = Math.min(hi - lo, pick([2, 2, 3]));
    const start = lo + ri(0, hi - lo - width);
    // Walk the gap from a to b; `u` runs along the link and `v` across it.
    const [pos, len] = vertical ? ['z', 'h'] : ['x', 'w'];
    const dir = b[pos] > a[pos] ? 1 : -1;
    const first = dir > 0 ? a[pos] + a[len] : a[pos] - 1;
    const end = dir > 0 ? b[pos] : b[pos] + b[len] - 1; // first cell inside b
    const n = Math.abs(end - first);
    const cell = (u, v) => (vertical ? [v, first + dir * u] : [first + dir * u, v]);
    for (let v = start; v < start + width; v++) {
      doors.add(key(...cell(-1, v)));
      doors.add(key(...cell(n, v)));
    }
    const rise = b.lvl - a.lvl;
    if (Math.abs(rise) > n) return null;
    const slopeAt = ri(0, n - Math.abs(rise));
    // Arrows: slopes point downhill, boost pads point toward the cup.
    const downhill = rise > 0 ? -dir : dir;
    const slopeCh = vertical ? (downhill > 0 ? 'v' : '^') : downhill > 0 ? '>' : '<';
    const boostCh = vertical ? (dir > 0 ? '↓' : '↑') : dir > 0 ? '→' : '←';
    let level = a.lvl;
    const flat = [];
    for (let u = 0; u < n; u++) {
      const slope = rise !== 0 && u >= slopeAt && u < slopeAt + Math.abs(rise);
      if (slope && rise < 0) level--;
      for (let v = start; v < start + width; v++) {
        const [x, z] = cell(u, v);
        if (map[z][x] !== ' ') return null;
        put(x, z, slope ? slopeCh : '.', level);
      }
      if (slope && rise > 0) level++;
      if (!slope) flat.push([u, level]);
    }
    if (rise) features.add('slope');
    if (!flat.length || kind === 'plain') continue;
    const across = (u, ch) => {
      for (let v = start; v < start + width; v++) put(...cell(u, v), ch);
    };
    if (kind === 'gate') across(pick(flat)[0], 'G');
    else if (kind === 'boost') across(pick(flat)[0], boostCh);
    else if (kind === 'bridge') for (const [u] of flat) across(u, ':');
    else if (kind === 'ice') for (const [u] of flat) across(u, 'i');
    else if (kind === 'shore') {
      // Water or lava instead of walls along both sides.
      for (const [u, l] of flat)
        for (const v of [start - 1, start + width]) {
          const [x, z] = cell(u, v);
          if (map[z]?.[x] === ' ') put(x, z, '~', l);
        }
    }
    features.add(kind);
  }

  // --- 5. Dress the rooms.
  const cells = (r) => {
    const out = [];
    for (let z = r.z; z < r.z + r.h; z++) for (let x = r.x; x < r.x + r.w; x++) out.push([x, z]);
    return out;
  };
  const open = (x, z) => map[z]?.[x] === '.' && !reserved.has(key(x, z));
  const clear = (x, z) => open(x, z) && !doors.has(key(x, z));
  const stamps = {
    pond(r) {
      // An island of water in the middle of a big room, or a wet corner.
      const spots = cells(r).filter(([x, z]) => clear(x, z));
      if (!spots.length) return false;
      const [px, pz] = pick(spots);
      const w = ri(1, 2), h = ri(1, 2);
      let done = false;
      for (let z = pz; z < pz + h; z++)
        for (let x = px; x < px + w; x++)
          if (x < r.x + r.w && z < r.z + r.h && clear(x, z)) {
            put(x, z, '~');
            done = true;
          }
      return done;
    },
    sand(r) {
      const spots = cells(r).filter(([x, z]) => open(x, z));
      if (!spots.length) return false;
      const [px, pz] = pick(spots);
      for (const [dx, dz] of [[0, 0], [1, 0], [0, 1], [1, 1]])
        if (open(px + dx, pz + dz) && (dx + dz === 0 || rand() < 0.8)) put(px + dx, pz + dz, 's');
      return true;
    },
    ice(r) {
      const spots = cells(r).filter(([x, z]) => open(x, z));
      for (const [x, z] of spots) put(x, z, 'i');
      return spots.length > 0;
    },
    bumpers(r) {
      let left = ri(1, 3);
      let done = false;
      while (left-- > 0) {
        const spots = cells(r).filter(
          ([x, z]) => clear(x, z) && ![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dz]) => map[z + dz]?.[x + dx] === 'o'),
        );
        if (!spots.length) break;
        put(...pick(spots), 'o');
        done = true;
      }
      return done;
    },
    blocks(r) {
      const spots = cells(r).filter(([x, z]) => clear(x, z));
      if (!spots.length) return false;
      const [x, z] = pick(spots);
      put(x, z, '#');
      const [dx, dz] = pick([[1, 0], [0, 1], [0, 0]]);
      if ((dx || dz) && clear(x + dx, z + dz)) put(x + dx, z + dz, '#');
      return true;
    },
    spinner(r) {
      const spots = cells(r).filter(([x, z]) => {
        for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) if (!open(x + dx, z + dz) || lvl[z + dz][x + dx] !== r.lvl) return false;
        return true;
      });
      if (!spots.length) return false;
      const [x, z] = pick(spots);
      put(x, z, '+');
      around(x, z);
      return true;
    },
    piston(r) {
      const spots = cells(r).filter(([x, z]) => open(x, z));
      if (!spots.length) return false;
      const [x, z] = pick(spots);
      const ch = rand() < 0.5 ? '=' : '|';
      put(x, z, ch);
      // Nothing else in its lane.
      for (const [cx, cz] of cells(r)) if (ch === '=' ? cz === z : cx === x) reserved.add(key(cx, cz));
      return true;
    },
  };
  for (const r of rooms) {
    // Clip a corner now and then, so rooms aren't all plain boxes.
    if (r.w > 3 && r.h > 3 && rand() < 0.5) {
      const [x, z] = pick([[r.x, r.z], [r.x + r.w - 1, r.z], [r.x, r.z + r.h - 1], [r.x + r.w - 1, r.z + r.h - 1]]);
      if (clear(x, z)) put(x, z, ' ');
    }
    const busy = r === rooms[0] || r === last ? 0.55 : 0.95;
    if (rand() < busy) {
      const s = pick(style.rooms);
      if (stamps[s](r)) features.add(s);
    }
    if (r.w * r.h >= 16 && rand() < 0.4) {
      const s = pick(style.rooms);
      if (stamps[s](r)) features.add(s);
    }
  }
  if (!features.size) return null; // nothing going on
  if (style.needs && !style.needs.some((f) => features.has(f))) return null;

  put(...tee, 'S');
  put(...cup, 'O');

  // --- 6. Crop to the used area with a one-tile margin; lowest level is 0.
  let x0 = W, x1 = 0, z0 = H, z1 = 0, min = Infinity;
  for (let z = 0; z < H; z++)
    for (let x = 0; x < W; x++)
      if (map[z][x] !== ' ') {
        x0 = Math.min(x0, x); x1 = Math.max(x1, x);
        z0 = Math.min(z0, z); z1 = Math.max(z1, z);
        min = Math.min(min, lvl[z][x]);
      }
  const crop = (cellAt) => {
    const out = [];
    for (let z = z0 - 1; z <= z1 + 1; z++) {
      let s = '';
      for (let x = x0 - 1; x <= x1 + 1; x++) s += (map[z]?.[x] ?? ' ') === ' ' ? ' ' : cellAt(x, z);
      out.push(s);
    }
    return out;
  };
  return {
    map: crop((x, z) => map[z][x]),
    heights: crop((x, z) => String(lvl[z][x] - min)),
    features: [...features],
    ...(style.wallE ? { wallE: style.wallE } : {}),
  };
}

// True if a piston's travel would run over the tee or the cup.
function pistonHitsTeeOrCup(course) {
  for (const b of course.blocks) {
    if (b.kind !== 'slider') continue;
    for (let i = 0; i < 24; i++) {
      const st = blockState(b, (i / 24) * SLIDER_PERIOD);
      for (const p of [course.tee, course.hole]) if (Math.max(Math.abs(st.x - p.x), Math.abs(st.z - p.z)) < 1) return true;
    }
  }
  return false;
}

// Directions and powers the bot tries for each shot.
const ANGLES = 48;
const POWERS = [0.25, 0.4, 0.55, 0.75, 1];

// Plays the map like a careful golfer: every shot is the one that ends nearest
// the cup. Yields after each tried shot; returns strokes, or null if it gave up.
function* playThrough(course, df) {
  let { x, z } = course.tee;
  let t = 0;
  let watched = 0;
  for (let stroke = 1; stroke <= MAX_BOT_STROKES; stroke++) {
    let best = null;
    for (let i = 0; i < ANGLES * POWERS.length && best?.result !== 'sink'; i++) {
      const power = POWERS[i % POWERS.length];
      // 17 is coprime with 48: this looks all around before filling in.
      const dir = (((Math.floor(i / POWERS.length) * 17) % ANGLES) / ANGLES) * Math.PI * 2;
      const r = trial(course, x, z, dir, power, 1, t);
      yield;
      watched += r.time;
      // A shot that never settles (say, trapped on a boost pad) is no fun either.
      if (r.result === 'stuck' || watched > MAX_WATCH) return null;
      const tile = tileAt(course, r.x, r.z);
      if (r.result !== 'sink' && (r.result !== 'stop' || !tile || tile.type === T.VOID)) continue;
      const score = r.result === 'sink' ? -1 : df(r.x, r.z);
      if (!best || score < best.score) best = { ...r, score };
    }
    if (!best) return null;
    if (best.result === 'sink') return stroke;
    if (best.score >= df(x, z)) return null; // no way forward
    ({ x, z } = best);
    t += best.time;
  }
  return null;
}

function* build(code) {
  const base = hash(`pixel-golf-random:${code}`);
  const theme = RANDOM_THEMES[base % RANDOM_THEMES.length];
  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const layout = layoutMap(rng(base + i * 7919), theme);
    yield;
    if (!layout) continue;
    const level = { name: holeName(base), par: 0, ...layout };
    const course = parseLevel(level);
    if (pistonHitsTeeOrCup(course) || !isConnected(level)) continue;
    const df = distanceField(course); // also knows about solid blocks
    const steps = df(course.tee.x, course.tee.z);
    if (steps >= 999) continue;
    // Par is one more than the bot needs, which is what a player with a
    // slightly shaky aim averages (tests/calibrate-random.js).
    const bot = yield* playThrough(course, df);
    if (bot == null) continue;
    return { ...level, par: bot + 1, theme, random: { code, bot, steps, attempt: i } };
  }
  // Very unlikely; the daily generator's corridors are always playable.
  return { ...generateHole(`pixel-golf-random:${code}`), theme, random: { code, fallback: true } };
}

const now = () => (typeof performance !== 'undefined' ? performance : Date).now();

// Builds the map for `code` a few milliseconds at a time.
export function createMapBuilder(code = randomCode()) {
  const work = build(code);
  let level = null;
  return {
    code,
    get level() {
      return level;
    },
    // Works for about `ms`; returns the finished level, or null if there's more to do.
    step(ms = 4) {
      const end = now() + ms;
      while (!level) {
        const r = work.next();
        if (r.done) level = r.value;
        else if (now() >= end) break;
      }
      return level;
    },
  };
}

export const randomLevel = (code) => createMapBuilder(code).step(Infinity);
