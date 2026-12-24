// Shared result clip: the staged putt drops, and the GIF writer's output.
import assert from 'node:assert/strict';
import { parseLevel } from '../src/course.js';
import { trial } from '../src/demo.js';
import { DEMO_HOLE, DEMO_SHOT } from '../src/share-hole.js';
import { createGif } from '../src/share-gif.js';
import { trailColors, TRAILS } from '../src/unlockables.js';

const hole = parseLevel(DEMO_HOLE);
const putt = trial(hole, hole.tee.x, hole.tee.z, DEMO_SHOT.angle, DEMO_SHOT.power, 1, 0);
assert.equal(putt.result, 'sink', 'the clip shows a putt that goes in');
assert.ok(putt.time < 2, `drops in time for the confetti (${putt.time.toFixed(2)}s)`);

// Two 4x2 frames at 3x; one pixel changes.
const a = new Uint8Array(4 * 2 * 4).fill(255);
for (let i = 0; i < 4; i++) a.set([200, 30, 40, 255], i * 4);
const b = a.slice();
b.set([255, 255, 255, 255], 0);
const gif = createGif(4, 2, 3, [a, b]);
gif.add(a, 60);
gif.add(b, 60);
const bytes = gif.finish();
assert.equal(Buffer.from(bytes.subarray(0, 6)).toString(), 'GIF89a');
assert.deepEqual([bytes[6], bytes[8]], [12, 6], 'scaled up 3x');
assert.ok(Buffer.from(bytes).includes('NETSCAPE2.0'), 'loops');
assert.equal(bytes.at(-1), 0x3b, 'complete file');

for (const t of TRAILS) assert.ok(Array.isArray(trailColors(t, { trail: 0xffffff }, 1.5)), t.id);
assert.deepEqual(trailColors({ id: 'match', colors: [] }, {}, 0), [], 'a plain ball leaves no matching trail');

console.log('share: ok');
