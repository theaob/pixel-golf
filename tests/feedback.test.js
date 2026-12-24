// Random map ratings and problem reports.
import assert from 'node:assert/strict';
import { createFeedback, PROBLEMS } from '../src/feedback.js';
import { createAnalytics, cleanParams, validName } from '../src/analytics.js';

function setup() {
  const t = { on: true, sent: [], timer: null };
  const fb = createFeedback({
    isAvailable: () => t.on,
    track: (name, params) => t.sent.push([name, params]),
    setTimer: (fn) => (t.timer = fn),
    clearTimer: () => (t.timer = null),
  });
  return { fb, t };
}
const info = { theme: 'sky', par: 3 };

// A rating can be changed until it's sent, and is sent once.
{
  const { fb, t } = setup();
  assert.ok(fb.rate('AAAAA', 2, info));
  assert.ok(fb.rate('AAAAA', 4, info));
  assert.equal(t.sent.length, 0, 'waits for second thoughts');
  t.timer();
  fb.flush();
  assert.deepEqual(t.sent, [['map_rated', { map_code: 'AAAAA', rating: 4, ...info }]]);
  assert.equal(fb.ratingFor('AAAAA'), 4);
  assert.ok(!fb.rate('AAAAA', 1, info));
  assert.ok(!fb.rate('BBBBB', 6, info));
}

// Rating the next map sends the one before it.
{
  const { fb, t } = setup();
  fb.rate('AAAAA', 5, info);
  fb.rate('BBBBB', 1, info);
  assert.deepEqual(t.sent.map(([, p]) => p.map_code), ['AAAAA']);
  fb.flush();
  assert.deepEqual(t.sent.map(([, p]) => p.map_code), ['AAAAA', 'BBBBB']);
}

// Reports go out right away; a repeat isn't sent twice; unknown ones are refused.
{
  const { fb, t } = setup();
  assert.ok(fb.report('AAAAA', 'stuck', info));
  assert.ok(fb.report('AAAAA', 'stuck', info));
  assert.ok(!fb.report('AAAAA', 'nope', info));
  assert.deepEqual(t.sent, [['map_reported', { map_code: 'AAAAA', problem: 'stuck', ...info }]]);
  for (const [name, params] of t.sent) {
    assert.ok(validName(name));
    assert.deepEqual(cleanParams(params), params);
  }
  assert.equal(new Set(PROBLEMS.map((p) => p.id)).size, PROBLEMS.length);
}

// Off: nothing is accepted or sent.
{
  const { fb, t } = setup();
  t.on = false;
  assert.ok(!fb.rate('AAAAA', 5, info));
  assert.ok(!fb.report('AAAAA', 'par', info));
  assert.equal(t.sent.length, 0);
}

// Players are only asked when the answer would really be sent.
{
  let on = null;
  const make = (isNative, available = true) =>
    createAnalytics({
      isNative,
      choice: () => on,
      plugin: { status: async () => ({ available }), setEnabled() {}, setUserProperty() {}, applyConsent() {}, logEvent() {} },
      setTimer: () => {},
    });
  const a = make(true);
  await a.start();
  assert.ok(!a.canSend, 'not before the consent check');
  await a.applyConsent({ failed: true });
  assert.ok(!a.canSend, 'not where the player must be asked first');
  on = true;
  assert.ok(a.canSend, 'after the player says YES');
  on = false;
  assert.ok(!a.canSend, 'not with Share stats off');
  on = null;
  await a.applyConsent();
  assert.ok(a.canSend, 'outside the EEA without an answer');
  for (const b of [make(false), make(true, false)]) {
    await b.start();
    await b.applyConsent();
    assert.ok(!b.canSend, 'not on the web or without Firebase');
  }
}
console.log('feedback tests passed');
