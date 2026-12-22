// Random map ratings and problem reports: queueing, retries, the form request.
import assert from 'node:assert/strict';
import { createFeedback, isConfigured, sendToForm, FEEDBACK_KEY, SETTLE_MS } from '../src/feedback.js';
import config from '../feedback.json' with { type: 'json' };

const FORM = {
  form: 'https://docs.google.com/forms/d/e/abc_-1/formResponse',
  fields: { map: 'entry.1', rating: 'entry.2', problem: 'entry.3', details: 'entry.4' },
};
assert.ok(isConfigured(FORM));
assert.ok(!isConfigured({ ...FORM, form: '' }));
assert.ok(!isConfigured({ ...FORM, fields: { ...FORM.fields, details: '' } }));
// The checked-in config is either empty or complete, never half filled in.
assert.ok(isConfigured(config) || [config.form, ...Object.values(config.fields)].every((v) => v === ''), 'feedback.json is incomplete');

function setup(over = {}) {
  const mem = over.mem ?? new Map();
  const t = { now: 1000, sent: [], online: true, timers: [] };
  const fb = createFeedback({
    storage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) },
    available: true,
    send: async (item) => {
      if (!t.online) throw new Error('offline');
      t.sent.push(item);
    },
    now: () => t.now,
    setTimer: (fn) => t.timers.push(fn),
    ...over.options,
  });
  return { fb, t, mem };
}

// A rating can be changed until it's sent, and is sent once.
{
  const { fb, t } = setup();
  assert.ok(fb.rate('AAAAA', 2, 'x'));
  await fb.flush();
  assert.equal(t.sent.length, 0, 'waits for second thoughts');
  assert.ok(fb.rate('AAAAA', 4, 'x'));
  assert.equal(fb.ratingFor('AAAAA'), 4);
  t.now += SETTLE_MS;
  await fb.flush();
  assert.deepEqual(t.sent, [{ map: 'AAAAA', rating: 4, details: 'x' }]);
  assert.ok(!fb.canRate('AAAAA'));
  assert.ok(!fb.rate('AAAAA', 1, 'x'));
  assert.ok(!fb.rate('BBBBB', 6, 'x'));
}

// Reports go out right away; a repeat isn't sent twice; unknown ones are refused.
{
  const { fb, t } = setup();
  assert.ok(fb.report('AAAAA', 'stuck', 'x'));
  assert.ok(fb.report('AAAAA', 'stuck', 'x'));
  assert.ok(!fb.report('AAAAA', 'nope', 'x'));
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(t.sent, [{ map: 'AAAAA', problem: 'stuck', details: 'x' }]);
}

// Offline feedback survives a restart and goes out later.
{
  const { fb, t, mem } = setup();
  t.online = false;
  fb.rate('AAAAA', 5, 'x');
  fb.report('AAAAA', 'par', 'x');
  await fb.flush({ all: true });
  assert.equal(t.sent.length, 0);
  assert.equal(JSON.parse(mem.get(FEEDBACK_KEY)).length, 2);
  const again = setup({ mem });
  await again.fb.flush({ all: true });
  assert.equal(again.t.sent.length, 2);
  assert.equal(JSON.parse(mem.get(FEEDBACK_KEY)).length, 0);
}

// No form: nothing is stored or sent.
{
  const { fb, mem } = setup({ options: { available: false } });
  assert.ok(!fb.rate('AAAAA', 5, 'x'));
  assert.ok(!fb.report('AAAAA', 'par', 'x'));
  assert.equal(mem.size, 0);
}

// The request carries only the fields that were filled in.
{
  let req;
  await sendToForm({ map: 'AAAAA', rating: 3, details: 'a & b' }, FORM, async (url, init) => (req = { url, ...init }));
  assert.equal(req.url, FORM.form);
  assert.equal(req.method, 'POST');
  assert.equal(req.body.toString(), 'entry.1=AAAAA&entry.2=3&entry.4=a+%26+b');
}
console.log('feedback tests passed');
