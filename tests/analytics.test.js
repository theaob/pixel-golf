import assert from 'node:assert/strict';
import { createAnalytics, consentFrom, statsAllowed, cleanParams, validName, starsBucket, GOOGLE_VENDOR, CONSENT_WAIT_MS } from '../src/analytics.js';
import { createProgress, loadSave } from '../src/progress.js';

const tick = () => new Promise((r) => setTimeout(r, 0));
const ADS = { adStorage: true, adUserData: true, adPersonalization: true };
const NO_ADS = { adStorage: false, adUserData: false, adPersonalization: false };

// ---- Google's consent check: region and ad consent types only
const vendors = (on) => '0'.repeat(GOOGLE_VENDOR - 1) + (on ? '1' : '0');
const purposes = (...on) => Array.from({ length: 11 }, (_, i) => (on.includes(i + 1) ? '1' : '0')).join('');
assert.deepEqual(consentFrom({ failed: true }), { region: 'unknown', ...NO_ADS }, 'a failed check: region unknown');
assert.deepEqual(consentFrom({ tcf: {} }), { region: 'other', ...ADS }, 'outside GDPR regions');
assert.deepEqual(consentFrom({ tcf: { gdprApplies: 0 } }), { region: 'other', ...ADS });
const eea = (p, v = true) => consentFrom({ tcf: { gdprApplies: 1, purposeConsents: p, vendorConsents: vendors(v) } });
assert.deepEqual(eea(purposes(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)), { region: 'gdpr', ...ADS }, 'accept all');
assert.deepEqual(eea(''), { region: 'gdpr', ...NO_ADS }, 'reject all');
assert.deepEqual(eea(purposes(1, 2, 3, 4, 7), false), { region: 'gdpr', ...NO_ADS }, 'Google vendor declined');
assert.deepEqual(eea(purposes(1, 7)), { region: 'gdpr', adStorage: true, adUserData: true, adPersonalization: false });

// ---- the game's own statistics follow the player's Share stats answer
assert.equal(statsAllowed(true, 'gdpr'), true);
assert.equal(statsAllowed(false, 'other'), false);
assert.equal(statsAllowed(null, 'other'), true, 'outside the EEA: on until switched off');
assert.equal(statsAllowed(null, 'gdpr'), false, 'EEA: off until the player says yes');
assert.equal(statsAllowed(null, 'unknown'), false, 'unknown region: treated like the EEA');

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

const applied = (f) => f.calls.filter(([m]) => m === 'applyConsent').at(-1)?.[1];
const enabledCalls = (f) => f.calls.filter(([m]) => m === 'setEnabled').map(([, x]) => x.enabled);

{
  // EEA, no answer yet: nothing is collected, and the player is asked.
  const f = fakePlugin({ tcf: { gdprApplies: 1, purposeConsents: purposes(1, 7), vendorConsents: vendors(true) } });
  let choice = null;
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {}, release: true, choice: () => choice });
  await a.start();
  assert.ok(f.calls.some(([m, x]) => m === 'setUserProperty' && x.name === 'build' && x.value === 'release'));
  assert.deepEqual(enabledCalls(f), [], 'collection stays off (manifest default) until the answer is known');
  assert.ok(!a.needsChoice, 'not asked before the consent check says where the player is');
  a.track('level_start', { hole: 1 });
  a.track('bad name', {});
  await a.applyConsent({ failed: false });
  assert.deepEqual(applied(f), { analytics: false, adStorage: true, adUserData: true, adPersonalization: false, crashReports: false },
    'ad consent follows Google\'s form; statistics stay off');
  assert.deepEqual(enabledCalls(f), [false]);
  assert.ok(a.needsChoice, 'the player is asked');
  assert.ok(!a.canSend);
  await tick();
  assert.deepEqual(f.sent(), [], 'events from before the answer are dropped, not sent');
  a.recordError(new Error('boom'));
  await tick();
  assert.ok(!f.calls.some(([m]) => m === 'recordError'), 'no crash reports');

  // YES: statistics, crash reports and map ratings on, whatever the ad answer.
  choice = true;
  await a.refresh();
  assert.ok(!a.needsChoice && a.canSend);
  assert.equal(applied(f).analytics, true);
  assert.equal(applied(f).crashReports, true);
  assert.equal(applied(f).adPersonalization, false, 'the stats answer never changes ad consent');
  assert.equal(enabledCalls(f).at(-1), true);
  a.track('level_end', {});
  await tick();
  assert.deepEqual(f.sent(), ['level_end']);
}

{
  // EEA player who declined ads on Google's form but said YES to stats.
  const f = fakePlugin({ tcf: { gdprApplies: 1, purposeConsents: '', vendorConsents: '' } });
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {}, choice: () => true });
  await a.start();
  a.track('level_start', {});
  await tick();
  assert.deepEqual(f.sent(), ['level_start'], 'a YES is enough: no need to wait for the consent check');
  await a.applyConsent({ failed: false });
  assert.deepEqual(applied(f), { analytics: true, ...NO_ADS, crashReports: true });
}

{
  // Outside the EEA: on by default, queued events flush; Share stats OFF stops everything.
  const progress = createProgress({ getItem: () => null, setItem() {} });
  const f = fakePlugin();
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {}, choice: () => progress.data.statsChoice });
  await a.start();
  a.track('level_start', {});
  await a.applyConsent({ failed: false });
  assert.deepEqual(applied(f), { analytics: true, ...ADS, crashReports: true });
  assert.ok(!a.needsChoice, 'not asked outside the EEA');
  await tick();
  assert.deepEqual(f.sent(), ['level_start']);
  for (let i = 0; i < 15; i++) a.recordError(new Error('e' + i));
  await tick();
  assert.equal(f.calls.filter(([m]) => m === 'recordError').length, 10, 'error reports are capped per session');
  progress.setStatsChoice(false);
  await a.refresh();
  assert.equal(enabledCalls(f).at(-1), false);
  assert.equal(applied(f).crashReports, false);
  a.track('level_end', {});
  await tick();
  assert.ok(!f.sent().includes('level_end'), 'switch off: no events');
}

{
  // Consent check failed (e.g. no GDPR message published): region unknown, so ask.
  const f = fakePlugin();
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {} });
  await a.start();
  await a.applyConsent({ failed: true });
  assert.deepEqual(applied(f), { analytics: false, ...NO_ADS, crashReports: false });
  assert.ok(a.needsChoice);
}

{
  // A failed re-check doesn't forget a region found earlier.
  const f = fakePlugin();
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: () => {} });
  await a.start();
  await a.applyConsent({ failed: false });
  await a.applyConsent({ failed: true });
  assert.equal(a.region, 'other');
  assert.ok(a.canSend);
}

{
  // No answer from the consent check at all (offline at launch): ask after a wait.
  const f = fakePlugin();
  let timer = null;
  let changes = 0;
  const a = createAnalytics({ isNative: true, plugin: f.plugin, setTimer: (fn, ms) => (timer = [fn, ms]) });
  a.onChange(() => changes++);
  await a.start();
  a.track('level_start', {});
  assert.equal(timer[1], CONSENT_WAIT_MS);
  assert.ok(!a.needsChoice);
  timer[0]();
  await tick();
  assert.ok(a.needsChoice, 'asked like in the EEA');
  assert.ok(changes > 0, 'the game hears about it');
  assert.deepEqual(f.sent(), [], 'nothing sent without an answer');
}

{
  // Saves: the old switch was on by default, so only an explicit OFF carries over.
  assert.equal(loadSave({ shareStats: false }).statsChoice, false);
  assert.equal(loadSave({ shareStats: true }).statsChoice, null);
  assert.equal(loadSave({}).statsChoice, null);
  assert.equal(loadSave({ statsChoice: true, shareStats: false }).statsChoice, true);
  assert.ok(!('shareStats' in loadSave({ shareStats: true })));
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
  assert.equal(progress.data.statsChoice, null, 'not asked yet');
}

console.log('analytics: ok');
