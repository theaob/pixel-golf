// Ads: rewarded videos (opt-in, player chooses) and interstitials (only at
// natural breaks, with strict pacing). AdMob on Android; a visible mock in
// development or with ?ads=mock on the web; nothing otherwise.
import { AdMob, AdmobConsentStatus, RewardAdPluginEvents } from '@capacitor-community/admob';
import admobConfig from '../admob.json' with { type: 'json' };

// Real ad units come from admob.json and are used only in release builds
// (VITE_RELEASE=1, set by CI when building the Play bundle);
// VITE_ADMOB_REWARDED / VITE_ADMOB_INTERSTITIAL override them. Every other
// build uses Google's public TEST units, so testing never generates invalid
// clicks on the real account.
const RELEASE = import.meta.env?.VITE_RELEASE === '1';
const REAL_REWARDED = import.meta.env?.VITE_ADMOB_REWARDED || (RELEASE ? admobConfig.rewarded : '');
const REAL_INTERSTITIAL = import.meta.env?.VITE_ADMOB_INTERSTITIAL || (RELEASE ? admobConfig.interstitial : '');
const useReal = !!(REAL_REWARDED && REAL_INTERSTITIAL);
export const AD_CONFIG = {
  testing: !useReal,
  rewarded: useReal ? REAL_REWARDED : 'ca-app-pub-3940256099942544/5224354917',
  interstitial: useReal ? REAL_INTERSTITIAL : 'ca-app-pub-3940256099942544/1033173712',
};

export const PACING = {
  firstHolesFree: 5, // no interstitials until a player has finished this many holes ever
  minGapMs: 150_000, // between interstitials
  afterRewardedMs: 60_000, // never right after the player chose to watch one
  holesBetween: 3, // between-hole interstitials at most every N holes
};

// Pure decision so it can be unit tested. `reason` is 'hole' or 'round'.
export function shouldShowInterstitial(s, reason, now) {
  if (s.adsRemoved) return false;
  if (s.lifetimeHoles < PACING.firstHolesFree) return false;
  if (s.lastInterstitial != null && now - s.lastInterstitial < PACING.minGapMs) return false;
  if (s.lastRewarded != null && now - s.lastRewarded < PACING.afterRewardedMs) return false;
  if (reason === 'hole' && s.holesSinceInterstitial < PACING.holesBetween) return false;
  return true;
}

// Retry delays after a failed ad load (no fill, offline...), in ms. The last
// one repeats. Without retries one failed load at launch meant no ads at all
// until the app was restarted.
export const RETRY_MS = [30_000, 60_000, 120_000, 300_000];

// Short label for an ad error, for logs and the "no ad" toast.
export function adErrorCode(e) {
  if (e == null) return null;
  return String(e.code ?? e.errorCode ?? e.message ?? e).slice(0, 24);
}

export function createAds({
  isNative,
  progress,
  mock = false,
  now = () => Date.now(),
  admob = AdMob,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  log = (...a) => console.warn('[ads]', ...a),
  // Told after each consent check ({ failed }), so analytics follows the
  // same answer as ads.
  onConsent = () => {},
}) {
  const state = {
    ready: { rewarded: false, interstitial: false },
    loading: { rewarded: null, interstitial: null },
    retryTimer: { rewarded: null, interstitial: null },
    failures: { rewarded: 0, interstitial: 0 },
    initialized: false,
    initializing: null,
    canRequest: false,
    errors: { rewarded: null, interstitial: null }, // last load error per kind
    startError: null,
    showError: null,
    lastInterstitial: null,
    lastRewarded: null,
    holesSinceInterstitial: 0,
    privacyRequired: false,
    // True when the consent (UMP) check itself failed, e.g. "Publisher
    // misconfiguration" because no privacy message is published for this app
    // in AdMob. Ads are then still requested, but only non-personalized ones.
    npa: false,
  };
  const provider = isNative ? 'admob' : mock ? 'mock' : null;

  function scheduleRetry(kind) {
    if (state.retryTimer[kind]) return;
    const ms = RETRY_MS[Math.min(state.failures[kind] - 1, RETRY_MS.length - 1)];
    state.retryTimer[kind] = setTimer(() => {
      state.retryTimer[kind] = null;
      preload(kind);
    }, ms);
  }

  // Loads one ad of `kind`. Concurrent calls share one request; a failure is
  // logged and retried later with backoff.
  function preload(kind) {
    if (provider !== 'admob' || !state.canRequest) return Promise.resolve();
    if (state.ready[kind]) return Promise.resolve();
    if (state.loading[kind]) return state.loading[kind];
    state.loading[kind] = (async () => {
      try {
        const opts = { isTesting: AD_CONFIG.testing, ...(state.npa ? { npa: true } : {}) };
        if (kind === 'rewarded') await admob.prepareRewardVideoAd({ adId: AD_CONFIG.rewarded, ...opts });
        else await admob.prepareInterstitial({ adId: AD_CONFIG.interstitial, ...opts });
        state.ready[kind] = true;
        state.failures[kind] = 0;
        state.errors[kind] = null;
      } catch (e) {
        state.ready[kind] = false;
        state.failures[kind] += 1;
        state.errors[kind] = adErrorCode(e);
        log(`${kind} ad failed to load`, state.errors[kind], e?.message ?? '');
        scheduleRetry(kind);
      } finally {
        state.loading[kind] = null;
      }
    })();
    return state.loading[kind];
  }

  // The consent (UMP) check, with Google's form where an answer is needed.
  async function checkConsent() {
    let info = null;
    try {
      info = await admob.requestConsentInfo();
      if (info.isConsentFormAvailable && info.status === AdmobConsentStatus.REQUIRED) {
        info = await admob.showConsentForm();
      }
    } catch (e) {
      info = null;
      // The consent check failed, not the ads themselves. Before, this
      // blocked every ad with "CODE Publisher misconfiguration". Fall back
      // to non-personalized ads instead of none.
      log('consent check failed, using non-personalized ads', e?.message ?? e);
      state.canRequest = true;
    }
    state.npa = !info;
    onConsent({ failed: !info });
    if (info) {
      state.canRequest = info.canRequestAds ?? info.status !== AdmobConsentStatus.REQUIRED;
      state.privacyRequired = info.privacyOptionsRequirementStatus === 'REQUIRED';
      if (!state.canRequest) {
        state.startError = 'consent';
        log('consent does not allow ad requests', info.status);
      }
    }
  }

  // AdMob start-up and the consent (UMP) check. Retried on the next ad request
  // if it failed, e.g. because the phone was offline at launch.
  async function start() {
    state.startError = null;
    try {
      if (!state.initialized) {
        await admob.initialize({ initializeForTesting: AD_CONFIG.testing });
        admob.addListener(RewardAdPluginEvents.Dismissed, () => preload('rewarded'));
        state.initialized = true;
      }
      await checkConsent();
    } catch (e) {
      state.canRequest = false;
      state.startError = adErrorCode(e);
      log('AdMob start failed', state.startError, e?.message ?? '');
    }
    if (state.canRequest) await Promise.all([preload('rewarded'), preload('interstitial')]);
  }

  function ensureStarted() {
    if (provider !== 'admob' || state.canRequest) return Promise.resolve();
    if (!state.initializing) state.initializing = start().finally(() => (state.initializing = null));
    return state.initializing;
  }

  // A full-screen placeholder so ad flows can be tested without an ad network.
  function mockAd(kind) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.className = 'mock-ad';
      let left = kind === 'rewarded' ? 3 : 2;
      el.innerHTML = `<div class="mock-ad-box"><p>${kind === 'rewarded' ? 'REWARDED' : 'INTERSTITIAL'} AD</p><p class="mock-ad-t">${left}</p><small>TEST PLACEHOLDER</small></div>`;
      document.body.appendChild(el);
      const t = setInterval(() => {
        left -= 1;
        el.querySelector('.mock-ad-t').textContent = left > 0 ? left : 'CLOSE ✕';
        if (left <= 0) {
          clearInterval(t);
          el.addEventListener('click', () => {
            el.remove();
            resolve(true);
          });
        }
      }, 1000);
    });
  }

  const ads = {
    provider,
    get available() {
      return !!provider;
    },
    get privacyRequired() {
      return state.privacyRequired;
    },
    // Why the last ad could not load or show (an AdMob error code such as "3"
    // for no fill, or "consent"), or null.
    get lastError() {
      return state.startError ?? state.showError ?? state.errors.rewarded;
    },

    async init() {
      if (provider !== 'admob') {
        state.canRequest = provider === 'mock';
        return;
      }
      await ensureStarted();
    },

    // Repeats a consent check that failed, e.g. because the phone was offline
    // at launch. Otherwise statistics and map ratings would stay off until the
    // app is restarted. It may open the consent form, so call it from a menu.
    async recheckConsent() {
      if (provider !== 'admob' || !state.npa || state.initializing) return;
      state.initializing = checkConsent().finally(() => (state.initializing = null));
      await state.initializing;
    },

    async showPrivacyOptions() {
      if (provider === 'admob') {
        try {
          await admob.showPrivacyOptionsForm();
          onConsent({ failed: false });
        } catch {}
      }
    },

    // Resolves true only if the player earned the reward.
    // `ads.lastError` then says why not (null if the player closed it early).
    async rewarded() {
      if (!provider) return false;
      await ensureStarted();
      if (!state.canRequest) return false;
      let ok = false;
      state.showError = null;
      if (provider === 'mock') ok = await mockAd('rewarded');
      else {
        if (!state.ready.rewarded) await preload('rewarded');
        if (!state.ready.rewarded) return false;
        state.ready.rewarded = false;
        try {
          const item = await admob.showRewardVideoAd();
          ok = !!item;
        } catch (e) {
          ok = false;
          const code = adErrorCode(e);
          state.showError = code === 'REWARDED_AD_CANCELLED' ? null : code;
          if (state.showError) log('rewarded ad failed to show', code, e?.message ?? '');
        }
        preload('rewarded');
      }
      if (ok) state.lastRewarded = now();
      return ok;
    },

    holeFinished() {
      state.holesSinceInterstitial += 1;
    },

    async maybeInterstitial(reason) {
      if (!provider) return false;
      if (!state.canRequest) {
        ensureStarted(); // in the background: never block play on it
        return false;
      }
      const s = {
        adsRemoved: progress.data.adsRemoved,
        lifetimeHoles: progress.data.stats.holes,
        lastInterstitial: state.lastInterstitial,
        lastRewarded: state.lastRewarded,
        holesSinceInterstitial: state.holesSinceInterstitial,
      };
      if (!shouldShowInterstitial(s, reason, now())) return false;
      if (provider === 'mock') await mockAd('interstitial');
      else {
        if (!state.ready.interstitial) {
          preload('interstitial'); // never block play waiting for a load
          return false;
        }
        state.ready.interstitial = false;
        try {
          await admob.showInterstitial();
        } catch (e) {
          log('interstitial failed to show', adErrorCode(e), e?.message ?? '');
        }
        preload('interstitial');
      }
      state.lastInterstitial = now();
      state.holesSinceInterstitial = 0;
      return true;
    },
  };
  return ads;
}
