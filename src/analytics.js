// Game statistics (Google Analytics for Firebase) and crash reports
// (Crashlytics), Android only. The web version sends nothing: the site and the
// privacy policy promise no analytics there.
//
// Nothing is collected until consent is known. In the EEA, UK and Switzerland
// that's the player's answer on Google's consent form (UMP), read from the IAB
// TCF values it stores; elsewhere consent isn't required. If the consent check
// itself fails, everything stays denied, and the player's "Share anonymous
// stats" switch turns it all off. Events never carry names or account ids.
import { registerPlugin } from '@capacitor/core';

const Plugin = registerPlugin('Analytics');

// Google's IAB TCF vendor id.
export const GOOGLE_VENDOR = 755;
// Events wait this long for the consent check before they're sent anyway
// (consent then stays denied: Firebase only sends cookieless pings).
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

// Maps the consent check to Firebase consent types.
// `failed`: the UMP check errored (e.g. no GDPR message published in AdMob).
export function consentFrom({ failed = false, tcf = null } = {}) {
  const none = { analytics: false, adStorage: false, adUserData: false, adPersonalization: false };
  if (failed) return none;
  if (!tcf || tcf.gdprApplies !== 1) return { analytics: true, adStorage: true, adUserData: true, adPersonalization: true };
  const p = tcf.purposeConsents;
  if (!bit(tcf.vendorConsents, GOOGLE_VENDOR) || !bit(p, 1)) return none;
  return {
    // Store info on the device (1) + measure content or understand audiences (8, 9).
    analytics: bit(p, 8) || bit(p, 9),
    adStorage: true,
    adUserData: bit(p, 7),
    adPersonalization: bit(p, 3) && bit(p, 4),
  };
}

export function createAnalytics({
  isNative,
  release = false,
  enabled = () => true, // the player's switch
  plugin = Plugin,
  setTimer = (fn, ms) => setTimeout(fn, ms),
}) {
  let available = false;
  let consent = null; // null until the consent check has been applied
  const queue = [];
  let errorsLeft = 10; // JS errors reported per session
  let ready = Promise.resolve();

  async function call(method, args) {
    try {
      return await plugin[method](args);
    } catch {
      return null;
    }
  }

  function send(name, params) {
    call('logEvent', { name, params });
  }

  function flush() {
    while (queue.length) send(...queue.shift());
  }

  const api = {
    get available() {
      return available;
    },
    get consent() {
      return consent;
    },

    // True when an event sent now is recorded with its details: Firebase is
    // there, the player agreed (where asked), and the switch is on.
    get canSend() {
      return available && enabled() && !!consent?.analytics;
    },

    async start() {
      if (!isNative) return;
      ready = (async () => {
        const s = await call('status');
        available = !!s?.available;
        if (!available) return;
        await call('setEnabled', { enabled: enabled() });
        api.setUser({ build: release ? 'release' : 'debug' });
      })();
      await ready;
      setTimer(() => {
        if (consent) return;
        consent = consentFrom({ failed: true });
        flush();
      }, CONSENT_WAIT_MS);
    },

    // Call after every consent check, and after the privacy options form.
    async applyConsent({ failed = false } = {}) {
      await ready;
      if (!available) return;
      const s = failed ? null : await call('status');
      const c = consentFrom({ failed, tcf: s?.tcf });
      await call('applyConsent', { ...c, crashReports: c.analytics && enabled() });
      consent = c;
      flush();
    },

    // The "Share anonymous stats" switch.
    async setEnabled(on) {
      queue.length = 0;
      if (!available) return;
      await call('setEnabled', { enabled: on });
      if (on && consent) await call('applyConsent', { ...consent, crashReports: consent.analytics });
    },

    track(name, params) {
      if (!available || !enabled() || !validName(name)) return;
      const p = cleanParams(params);
      if (consent) send(name, p);
      else if (queue.length < MAX_QUEUE) queue.push([name, p]);
    },

    setUser(props) {
      if (!available) return;
      for (const [k, v] of Object.entries(props)) {
        if (!validName(k) || k.length > 24) continue;
        call('setUserProperty', { name: k, value: v == null ? null : String(v).slice(0, 36) });
      }
    },

    recordError(err) {
      if (!available || !enabled() || !consent?.analytics || errorsLeft <= 0) return;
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
