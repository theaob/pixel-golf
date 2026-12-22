// Ratings and problem reports for random maps, sent as game statistics
// (src/analytics.js), so they follow the same consent and "Share stats" switch.
// Only taps are sent, never free text. When statistics can't be sent (the web,
// no consent, switched off), `available` is false and the game doesn't ask.

// A rating waits this long before it's sent, so a slip of the thumb can be fixed.
export const SETTLE_MS = 4000;

export const PROBLEMS = [
  { id: 'impossible', label: "CAN'T BE FINISHED" },
  { id: 'stuck', label: 'BALL GETS STUCK' },
  { id: 'par', label: 'PAR IS UNFAIR' },
  { id: 'looks', label: 'LOOKS WRONG' },
  { id: 'other', label: 'SOMETHING ELSE' },
];

export function createFeedback({
  isAvailable,
  track,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (t) => clearTimeout(t),
}) {
  const ratings = new Map(); // map code -> stars given since the game was opened
  const reported = new Set(); // `code:problem`
  let pending = null; // { map, params, timer }: a rating that can still change

  const api = {
    get available() {
      return isAvailable();
    },
    ratingFor: (map) => ratings.get(map) ?? 0,
    // False once the rating has gone out.
    canRate: (map) => !ratings.has(map) || pending?.map === map,

    // `info` says how the map went (theme, par, strokes...).
    rate(map, stars, info) {
      if (!api.available || !(stars >= 1 && stars <= 5) || !api.canRate(map)) return false;
      if (pending?.map === map) clearTimer(pending.timer);
      else api.flush();
      ratings.set(map, stars);
      pending = { map, params: { map_code: map, rating: stars, ...info }, timer: setTimer(api.flush, SETTLE_MS) };
      return true;
    },

    // The same problem on the same map is only reported once.
    report(map, problem, info) {
      if (!api.available || !PROBLEMS.some((p) => p.id === problem)) return false;
      if (!reported.has(`${map}:${problem}`)) {
        reported.add(`${map}:${problem}`);
        track('map_reported', { map_code: map, problem, ...info });
      }
      return true;
    },

    // Sends the rating that's still waiting. Firebase keeps it until there's a
    // connection.
    flush() {
      if (!pending) return;
      clearTimer(pending.timer);
      const { params } = pending;
      pending = null;
      track('map_rated', params);
    },
  };
  return api;
}
