// Toast messages: different ones queue up, ones with the same key merge.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { createToasts } from '../src/toasts.js';

mock.timers.enable({ apis: ['setTimeout'] });
// In small steps, so a timer started by another timer runs on time too.
const tick = (ms) => {
  for (let t = 0; t < ms; t += 50) mock.timers.tick(50);
};

function setup() {
  const s = { log: [], pops: 0, visible: null };
  s.toast = createToasts({
    show(html, isUpdate) {
      if (!isUpdate) s.pops++;
      s.log.push(html);
      s.visible = html;
    },
    hide() {
      s.visible = null;
    },
  });
  return s;
}

// Tapping locked courses over and over: one message that follows the last tap
// and goes away once, with nothing left behind it.
{
  const s = setup();
  for (let i = 0; i < 10; i++) {
    s.toast(`NEED ${i} MORE`, 2200, 'locked');
    tick(100);
  }
  assert.equal(s.visible, 'NEED 9 MORE');
  assert.equal(s.pops, 1, 'pops in once');
  tick(2100);
  assert.equal(s.visible, null, 'a full read after the last tap, then gone');
  tick(60000);
  assert.equal(s.log.length, 10, 'nothing comes back later');
}

// Different messages each get their moment, in order, never overlapping.
{
  const s = setup();
  s.toast('AWARD A', 3000);
  s.toast('AWARD B', 3000);
  tick(3000);
  assert.equal(s.visible, null);
  s.toast('AWARD C', 3000); // arrives in the gap: waits behind B
  assert.equal(s.visible, null);
  tick(150);
  assert.equal(s.visible, 'AWARD B');
  tick(3150);
  assert.equal(s.visible, 'AWARD C');
  tick(3150);
  assert.deepEqual(s.log, ['AWARD A', 'AWARD B', 'AWARD C']);
}

// Behind another message, only the latest locked hint waits.
{
  const s = setup();
  s.toast('AWARD', 3000);
  s.toast('NEED 6 MORE', 2200, 'locked');
  s.toast('NEED 12 MORE', 2200, 'locked');
  assert.equal(s.visible, 'AWARD');
  tick(3150);
  assert.equal(s.visible, 'NEED 12 MORE');
  tick(60000);
  assert.deepEqual(s.log, ['AWARD', 'NEED 12 MORE']);
}

console.log('toasts ok');
