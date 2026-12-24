import assert from 'node:assert/strict';
import { shouldShowInterstitial, PACING } from '../src/ads.js';

const base = { adsRemoved: false, lifetimeHoles: 20, lastInterstitial: null, lastRewarded: null, holesSinceInterstitial: 3 };
const now = 1_000_000;
assert.equal(shouldShowInterstitial(base, 'round', now), true);
assert.equal(shouldShowInterstitial({ ...base, adsRemoved: true }, 'round', now), false);
assert.equal(shouldShowInterstitial({ ...base, lifetimeHoles: PACING.firstHolesFree - 1 }, 'round', now), false);
assert.equal(shouldShowInterstitial({ ...base, lastInterstitial: now - 60_000 }, 'round', now), false);
assert.equal(shouldShowInterstitial({ ...base, lastInterstitial: now - PACING.minGapMs }, 'round', now), true);
assert.equal(shouldShowInterstitial({ ...base, lastRewarded: now - 10_000 }, 'round', now), false);
assert.equal(shouldShowInterstitial({ ...base, holesSinceInterstitial: 2 }, 'hole', now), false);
assert.equal(shouldShowInterstitial({ ...base, holesSinceInterstitial: 2 }, 'round', now), true);
console.log('ads pacing: ok');

// Native flow against a fake AdMob plugin: failed loads are retried, a failed
// start-up is retried on the next ad request, and errors are reported.
import { createAds, RETRY_MS } from '../src/ads.js';

function fakeAdmob({ startFails = 0, loadFails = 0, consentFails = 0 } = {}) {
  const calls = { init: 0, consent: 0, rewardLoads: 0, interLoads: 0, lastOpts: null };
  const err = (code) => Object.assign(new Error('No fill.'), { code: String(code) });
  return {
    calls,
    async initialize() {
      calls.init += 1;
      if (startFails-- > 0) throw err('NETWORK');
    },
    addListener() {},
    async requestConsentInfo() {
      calls.consent += 1;
      if (consentFails-- > 0) throw new Error("Publisher misconfiguration: Failed to read publisher's account configuration");
      return { status: 'OBTAINED', canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' };
    },
    async prepareRewardVideoAd(opts) {
      calls.rewardLoads += 1;
      calls.lastOpts = opts;
      if (loadFails-- > 0) throw err(3);
    },
    async prepareInterstitial() {
      calls.interLoads += 1;
    },
    async showRewardVideoAd() {
      return { type: 'coins', amount: 1 };
    },
    async showInterstitial() {},
  };
}
const progress = { data: { adsRemoved: false, stats: { holes: 50 } } };
const quiet = () => {};

{
  // First rewarded load fails with no fill: retry is scheduled with backoff.
  const timers = [];
  const admob = fakeAdmob({ loadFails: 1 });
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: (fn, ms) => timers.push({ fn, ms }) });
  await ads.init();
  assert.equal(ads.lastError, '3');
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, RETRY_MS[0]);
  await timers[0].fn();
  assert.equal(admob.calls.rewardLoads, 2);
  assert.equal(ads.lastError, null);
  assert.equal(await ads.rewarded(), true);
}
{
  // A failed start-up (offline at launch) is retried when the player asks for an ad.
  const admob = fakeAdmob({ startFails: 1 });
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: () => {} });
  await ads.init();
  assert.equal(ads.lastError, 'NETWORK');
  assert.equal(await ads.rewarded(), true);
  assert.equal(admob.calls.init, 2);
}
{
  // Persistent no fill: rewarded() says false and why.
  const admob = fakeAdmob({ loadFails: 99 });
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: () => {} });
  await ads.init();
  assert.equal(await ads.rewarded(), false);
  assert.equal(ads.lastError, '3');
}
{
  // The consent check fails (no privacy message published in AdMob): ads still
  // load, as non-personalized, instead of every ad failing.
  const admob = fakeAdmob({ consentFails: 99 });
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: () => {} });
  await ads.init();
  assert.equal(ads.lastError, null);
  assert.equal(admob.calls.lastOpts.npa, true);
  assert.equal(await ads.rewarded(), true);
}
{
  // Normal consent: personalized ads allowed, no npa flag.
  const admob = fakeAdmob();
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: () => {} });
  await ads.init();
  assert.equal(admob.calls.lastOpts.npa, undefined);
}
{
  // A consent check that failed at launch (offline) is repeated from the menu,
  // and analytics hears the new answer. One that worked isn't repeated.
  const admob = fakeAdmob({ consentFails: 1 });
  const heard = [];
  const ads = createAds({ isNative: true, progress, admob, log: quiet, setTimer: () => {}, onConsent: (c) => heard.push(c.failed) });
  await ads.init();
  await Promise.all([ads.recheckConsent(), ads.recheckConsent()]);
  await ads.recheckConsent();
  assert.deepEqual(heard, [true, false]);
  assert.equal(admob.calls.consent, 2);
  await ads.rewarded(); // the ad loaded before the answer
  await new Promise((r) => setImmediate(r));
  assert.equal(admob.calls.lastOpts.npa, undefined);
}
console.log('ads loading: ok');
