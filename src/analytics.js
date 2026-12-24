// Game statistics (Google Analytics for Firebase) and crash reports
// (Crashlytics), Android only. The web version sends nothing: the site and the
// privacy policy promise no analytics there.
//
// The player's own choice decides whether statistics, crash reports and map
// ratings are sent: the "Share stats" answer (asked once, YES / NO) in the
// EEA, UK and Switzerland, or wherever the region isn't known; elsewhere it
// is on until the player turns it off in the pause menu. Google's consent form
// (UMP, for ads) only sets the advertising consent types. Events never carry
// names or account ids.
import { registerPlugin } from '@capacitor/core';

const Plugin = registerPlugin('Analytics');

// Google's IAB TCF vendor id.
export const GOOGLE_VENDOR = 755;
// How long to wait for the consent check to say where the player is. After
// that the region counts as unknown, and the player is asked like in the EEA.
export const CONSENT_WAIT_MS = 15_000;
const MAX_QUEUE = 100;

// Firebase limits: event names 40 chars, 25 params, param names 40 chars,
// string values 100 chars; user property names 24 chars, values 36 chars.
const NAME = /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/;
const RESERVED = /^(firebase_|google_|ga_)/;
export const validName = (n) => NAME.test(n) && !RESERVED.test(n);

export function cleanParams(params = {}) {
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (Object.keys(out).length >= 25) break;
    if (!validName(k) || v == null) continue;
    if (typeof v === 'boolean') out[k] = v ? 1 : 0;
    else if (typeof v === 'number') {
      if (Number.isFinite(v)) out[k] = v;
    } else out[k] = String(v).slice(0, 100);
  }
  return out;
}

// TCF bit strings are '0'/'1' characters, position 1 first.
const bit = (s, n) => typeof s === 'string' && s[n - 1] === '1';

// Reads Google's consent check (UMP) into the player's region and the
// advertising consent types. `failed`: the check errored (e.g. no GDPR
// message published in AdMob), so the region is unknown.
// region: 'gdpr' (EEA, UK, CH), 'other', or 'unknown'.
export function consentFrom({ failed = false, tcf = null } = {}) {
  const none = { adStorage: false, adUserData: false, adPersonalization: false };
  if (failed) return { region: 'unknown', ...none };
  if (!tcf || tcf.gdprApplies !== 1) return { region: 'other', adStorage: true, adUserData: true, adPersonalization: true };
  const p = tcf.purposeConsents;
  if (!bit(tcf.vendorConsents, GOOGLE_VENDOR) || !bit(p, 1)) return { region: 'gdpr', ...none };
  return {
    region: 'gdpr',
    adStorage: true,
    adUserData: bit(p, 7),
    adPersonalization: bit(p, 3) && bit(p, 4),
  };
}

// Whether the game's own statistics may be sent. `choice` is the player's
// Share stats answer: true, false, or null (not asked yet).
export function statsAllowed(choice, region) {
  if (choice === true || choice === false) return choice;
  return region === 'other';
}

export function createAnalytics({
  isNative,
  release = false,
  choice = () => null, // the player's Share stats answer
  plugin = Plugin,
  setTimer = (fn, ms) => setTimeout(fn, ms),
}) {
  let available = false;
  let ads = null; // from the consent check; null until it has answered
  let region = 'unknown';
  let regionKnown = false; // the consent check answered, or we stopped waiting
  const queue = [];
  const listeners = new Set();
  let errorsLeft = 10; // JS errors reported per session
  let ready = Promise.resolve();

  async function call(method, args) {
    try {
      return await plugin[method](args);
    } catch {
      return null;
    }
  }

  const allowed = () => statsAllowed(choice(), region);
  // Until this is true, events wait: the answer may still turn out to be yes.
  const decided = () => choice() != null || regionKnown;

  function send(name, params) {
    call('logEvent', { name, params });
  }

  // Tells Firebase the current answer, then sends or drops what waited.
  async function apply() {
    if (!available) return;
    const on = allowed();
    // Until the answer is known, collection stays off (the manifest default).
    if (on || decided()) await call('setEnabled', { enabled: on });
    await call('applyConsent', {
      analytics: on,
      adStorage: !!ads?.adStorage,
      adUserData: !!ads?.adUserData,
      adPersonalization: !!ads?.adPersonalization,
      crashReports: on,
    });
    if (decided()) {
      const waiting = queue.splice(0);
      if (on) for (const e of waiting) send(...e);
    }
    for (const fn of listeners) fn();
  }

  const api = {
    get available() {
      return available;
    },
    get region() {
      return region;
    },
    // True when an event sent now is recorded: Firebase is there and the
    // player's answer (or, outside the EEA, the default) allows it.
    get canSend() {
      return available && allowed();
    },
    // The player should be asked YES / NO: no answer yet, and the region is
    // the EEA/UK/CH or couldn't be found.
    get needsChoice() {
      return available && choice() == null && regionKnown && region !== 'other';
    },
    onChange(fn) {
      listeners.add(fn);
    },

    async start() {
      if (!isNative) return;
      ready = (async () => {
        const s = await call('status');
        available = !!s?.available;
        if (!available) return;
        api.setUser({ build: release ? 'release' : 'debug' });
        await apply();
      })();
      await ready;
      setTimer(() => {
        if (regionKnown) return;
        regionKnown = true;
        apply();
      }, CONSENT_WAIT_MS);
    },

    // Call after every consent check, and after the privacy options form.
    async applyConsent({ failed = false } = {}) {
      await ready;
      if (!available) return;
      const s = failed ? null : await call('status');
      const c = consentFrom({ failed, tcf: s?.tcf });
      // A failed re-check doesn't forget a region found earlier.
      if (!(failed && regionKnown && region !== 'unknown')) {
        region = c.region;
        ads = c;
      }
      regionKnown = true;
      await apply();
    },

    // Call after the player's Share stats answer changes.
    async refresh() {
      await ready;
      await apply();
    },

    track(name, params) {
      if (!available || !validName(name)) return;
      const p = cleanParams(params);
      if (allowed()) send(name, p);
      else if (!decided() && queue.length < MAX_QUEUE) queue.push([name, p]);
    },

    setUser(props) {
      if (!available) return;
      for (const [k, v] of Object.entries(props)) {
        if (!validName(k) || k.length > 24) continue;
        call('setUserProperty', { name: k, value: v == null ? null : String(v).slice(0, 36) });
      }
    },

    recordError(err) {
      if (!available || !allowed() || errorsLeft <= 0) return;
      errorsLeft -= 1;
      const message = String(err?.message ?? err ?? 'Unknown error').slice(0, 300);
      call('recordError', { message, stack: String(err?.stack ?? '') });
    },
  };
  return api;
}

// Total stars as a coarse bucket, so the user property stays readable in reports.
export function starsBucket(n) {
  if (n <= 0) return '0';
  if (n < 10) return '1-9';
  const lo = Math.floor(n / 25) * 25;
  return n < 25 ? '10-24' : `${lo}-${lo + 24}`;
}
