// Ghost of the best run: recording, storage and playback.
import assert from 'node:assert/strict';
import { createRecorder, createPlayer, createGhosts, encodePath, decodePath, SAMPLE } from '../src/ghost.js';

const near = (a, b, e = 0.02) => a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) <= e, `${a} != ${b}`));

near(decodePath(encodePath([[3.14, 17.5]]))[0], [3.14, 17.5]);

// A mulligan drops the shot it takes back.
const rec = createRecorder();
rec.begin(1, 1);
rec.sample(SAMPLE, 2, 1);
rec.end(3, 1);
rec.begin(3, 1);
rec.end(9, 9);
rec.undo();
rec.sample(SAMPLE, 5, 5); // ignored between shots
rec.begin(3, 1);
rec.sample(SAMPLE * 2, 3, 2); // one long frame stands for two samples
rec.end(3, 3);
assert.equal(rec.shots.length, 2);
assert.equal(rec.shots[1].length, 4);

// Playback: waits on the tee, follows shot by shot, gone after holing out.
const g = createPlayer(rec.shots);
near(g.position(), [1, 1]);
g.shot(0);
g.advance(SAMPLE / 2);
near(g.position(), [1.5, 1]);
g.advance(10);
near(g.position(), [3, 1]);
g.shot(1);
g.advance(10);
assert.equal(g.position(), null);
g.shot(5); // you took more shots than your best run
assert.equal(g.position(), null);
g.rewind(1);
near(g.position(), [3, 1]);
g.rewind(0);
near(g.position(), [1, 1]);

// Portals jump instead of gliding across the course.
const p = createPlayer([[[1, 1], [8, 8]]]);
p.shot(0);
p.advance(SAMPLE / 2);
near(p.position(), [1, 1]);

// Best run per hole: fewer or equal strokes replace it, more don't.
const m = new Map();
const s = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) };
const store = createGhosts(s);
assert.equal(store.best('front:0'), null);
assert.equal(store.save('front:0', 3, rec.shots), true);
assert.equal(store.save('front:0', 4, [[[0, 0]]]), false);
assert.equal(createGhosts(s).best('front:0').strokes, 3);
near(createGhosts(s).best('front:0').shots[0][2], [3, 1]);
store.save('cup:1:0', 2, rec.shots);
store.save('cup:12:0', 2, rec.shots);
store.pruneCups('cup:12:');
assert.equal(store.best('cup:1:0'), null);
assert.ok(store.best('cup:12:0') && store.best('front:0'));
store.setEnabled(false);
assert.equal(createGhosts(s).enabled, false);
assert.equal(createGhosts({ getItem: () => 'broken', setItem() {} }).enabled, true);
console.log('ghost: ok');
