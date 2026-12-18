import assert from 'node:assert/strict';
import { createAnalytics, consentFrom, cleanParams, validName, starsBucket, GOOGLE_VENDOR, CONSENT_WAIT_MS } from '../src/analytics.js';
import { createProgress } from '../src/progress.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const ALL = { analytics: true, adStorage: true, adUserData: true, adPersonalization: true };
const NONE = { analytics: false, adStorage: false, adUserData: false, adPersonalization: false };

// ---- consent mapping
const vendors = (on) => '0'.repeat(GOOGLE_VENDOR - 1) + (on ? '1' : '0');
const purposes = (...on) => Array.from({ length: 11 }, (_, i) => (on.includes(i + 1) ? '1' : '0')).join('');
assert.deepEqual(consentFrom({ failed: true }), NONE, 'a failed consent check denies everything');
assert.deepEqual(consentFrom({ tcf: {} }), ALL, 'outside GDPR regions consent is not required');
assert.deepEqual(consentFrom({ tcf: { gdprApplies: 0 } }), ALL);
const eea = (p, v = true) => consentFrom({ tcf: { gdprApplies: 1, purposeConsents: p, vendorConsents: vendors(v) } });
assert.deepEqual(eea(purposes(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)), ALL, 'accept all');
assert.deepEqual(eea(''), NONE, 'reject all');
assert.deepEqual(eea(purposes(1, 2, 3, 4, 7, 8, 9), false), NONE, 'Google vendor declined');
assert.deepEqual(eea(purposes(2, 7, 8, 9)), NONE, 'no device storage');
assert.deepEqual(eea(purposes(1, 8)), { analytics: true, adStorage: true, adUserData: false, adPersonalization: false });
assert.deepEqual(eea(purposes(1, 2, 7)), { analytics: false, adStorage: true, adUserData: true, adPersonalization: false });

// ---- Firebase limits
assert.ok(validName('level_end'));
assert.ok(!validName('firebase_x') && !validName('1abc') && !validName('a'.repeat(41)) && !validName('has-dash'));
const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`p${i}`, i]));
assert.equal(Object.keys(cleanParams(many)).length, 25);
assert.deepEqual(cleanParams({ ok: true, no: false, n: 2.5, bad: NaN, nul: null, s: 'x'.repeat(150), 'bad-name': 1 }), {
  ok: 1, no: 0, n: 2.5, s: 'x'.repeat(100),
});
assert.equal(starsBucket(0), '0');
assert.equal(starsBucket(5), '1-9');
assert.equal(starsBucket(12), '10-24');
assert.equal(starsBucket(60), '50-74');

// ---- wrapper behaviour with a fake native plugin
function fakePlugin({ available = true, tcf = {} } = {}) {
  const calls = [];
  const plugin = new Proxy({}, {
    get: (_, m) => async (args) => {
      calls.push([m, args]);
      if (m === 'status') return { available, tcf };
      return undefined;
    },
  });
  return { plugin, calls, sent: () => calls.filter(([m]) => m === 'logEvent').map(([, a]) => a.name) };
}

{
  // Web: nothing at all.
  const f = fakePlugin();
  const a = createAnalytics({ isNative: false, plugin: f.plugin });
  await a.start();
  a.track('level_start', {});
  a.recordError(new Error('x'));
  await tick();
  assert.equal(f.calls.length, 0, 'the web version never calls the plugin');
}

{
  // Native without google-services.json: no events.
  const f = fakePlugin({ available: false });
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {} });
  await a.start();
  a.track('level_start', {});
  await a.applyConsent({});
  assert.deepEqual(f.calls.map(([m]) => m), ['status']);
}

{
  // Events wait for consent, then flush; consent and crash reports follow UMP.
  const f = fakePlugin({ tcf: { gdprApplies: 1, purposeConsents: '', vendorConsents: '' } });
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {}, release: true });
  await a.start();
  assert.ok(f.calls.some(([m, x]) => m === 'setUserProperty' && x.name === 'build' && x.value === 'release'));
  a.track('level_start', { hole: 1 });
  a.track('bad name', {});
  await tick();
  assert.deepEqual(f.sent(), [], 'nothing is sent before the consent check');
  await a.applyConsent({ failed: false });
  const applied = f.calls.find(([m]) => m === 'applyConsent')[1];
  assert.deepEqual(applied, { ...NONE, crashReports: false }, 'EEA reject: all denied, no crash reports');
  await tick();
  assert.deepEqual(f.sent(), ['level_start'], 'queued events flush after consent (cookieless when denied)');
  a.recordError(new Error('boom'));
  await tick();
  assert.ok(!f.calls.some(([m]) => m === 'recordError'), 'no crash reports without consent');
}

{
  // Outside the EEA: granted, crash reports on; the switch turns it all off.
  const progress = createProgress({ getItem: () => null, setItem() {} });
  const f = fakePlugin();
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {}, enabled: () => progress.data.shareStats });
  await a.start();
  await a.applyConsent({ failed: false });
  assert.deepEqual(f.calls.find(([m]) => m === 'applyConsent')[1], { ...ALL, crashReports: true });
  for (let i = 0; i < 15; i++) a.recordError(new Error('e' + i));
  await tick();
  assert.equal(f.calls.filter(([m]) => m === 'recordError').length, 10, 'error reports are capped per session');
  progress.setShareStats(false);
  await a.setEnabled(false);
  assert.deepEqual(f.calls.at(-1), ['setEnabled', { enabled: false }]);
  a.track('level_end', {});
  await tick();
  assert.ok(!f.sent().includes('level_end'), 'switch off: no events');
}

{
  // Consent check failed (e.g. no GDPR message published): everything denied.
  const f = fakePlugin();
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {} });
  await a.start();
  await a.applyConsent({ failed: true });
  assert.deepEqual(f.calls.find(([m]) => m === 'applyConsent')[1], { ...NONE, crashReports: false });
}

{
  // No consent answer at all (offline at launch): events go out denied after a wait.
  const f = fakePlugin();
  let timer = null;
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: (fn, ms) => (timer = [fn, ms]) });
  await a.start();
  a.track('level_start', {});
  assert.equal(timer[1], CONSENT_WAIT_MS);
  timer[0]();
  await tick();
  assert.deepEqual(a.consent, NONE);
  assert.deepEqual(f.sent(), ['level_start']);
}

// ---- coin movements reach listeners with their source
{
  const progress = createProgress({ getItem: () => null, setItem() {} });
  const seen = [];
  progress.onCoins((e) => seen.push(e));
  progress.recordHole('front:0', 2, 3);
  progress.addCoins(5, 'ad_x2');
  progress.claimGift('2026-12-18');
  progress.data.coins = 1000;
  progress.buyClub('scout');
  assert.deepEqual(seen.map((e) => e.source), ['hole', 'ad_x2', 'gift', 'shop']);
  assert.equal(seen.at(-1).item, 'clubs:scout');
  assert.ok(seen.at(-1).delta < 0);
  assert.equal(progress.data.shareStats, true, 'stats sharing defaults on');
}

console.log('analytics: ok');
