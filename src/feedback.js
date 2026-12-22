// Ratings and problem reports for random maps.
//
// Each one becomes a row in a Google Form's response sheet (feedback.json).
// Only what the player taps is sent, with the map code and how the map was
// played: no names, ids or free text. Without a form set up, `available` is
// false and the game doesn't ask.
import config from '../feedback.json' with { type: 'json' };

export const FEEDBACK_KEY = 'pg-feedback';
// A rating waits this long before it's sent, so a slip of the thumb can be fixed.
export const SETTLE_MS = 4000;
const MAX_QUEUE = 50;

export const PROBLEMS = [
  { id: 'impossible', label: "CAN'T BE FINISHED" },
  { id: 'stuck', label: 'BALL GETS STUCK' },
  { id: 'par', label: 'PAR IS UNFAIR' },
  { id: 'looks', label: 'LOOKS WRONG' },
  { id: 'other', label: 'SOMETHING ELSE' },
];

export const FIELDS = ['map', 'rating', 'problem', 'details'];
export const isConfigured = ({ form, fields } = {}) =>
  /^https:\/\/docs\.google\.com\/forms\/d\/e\/[\w-]+\/formResponse$/.test(form ?? '') &&
  FIELDS.every((f) => /^entry\.\d+$/.test(fields?.[f] ?? ''));

// Google Forms doesn't allow reading the reply from another site, so a request
// that reaches Google counts as sent; only a network failure is retried.
export async function sendToForm(item, { form, fields } = config, fetchFn = fetch) {
  const body = new URLSearchParams();
  for (const f of FIELDS) if (item[f] != null) body.set(fields[f], String(item[f]));
  await fetchFn(form, { method: 'POST', mode: 'no-cors', credentials: 'omit', keepalive: true, body });
}

export function createFeedback({
  storage,
  available = isConfigured(config),
  send = sendToForm,
  now = Date.now,
  setTimer = (fn, ms) => setTimeout(fn, ms),
}) {
  let queue = [];
  try {
    const saved = JSON.parse(storage.getItem(FEEDBACK_KEY));
    if (Array.isArray(saved)) queue = saved;
  } catch {}
  const save = () => storage.setItem(FEEDBACK_KEY, JSON.stringify(queue));
  const ratings = new Map(); // map code -> stars given since the game was opened
  const reported = new Set(); // `code:problem`
  let sending = null; // the item on its way

  const waiting = (map) => queue.find((q) => q.rating != null && q.map === map && q !== sending);

  function add(item) {
    queue.push({ ...item, at: now() });
    queue = queue.slice(-MAX_QUEUE);
    save();
  }

  const api = {
    available,
    ratingFor: (map) => ratings.get(map) ?? 0,
    // False once the rating has gone out.
    canRate: (map) => !ratings.has(map) || !!waiting(map),

    rate(map, stars, details) {
      if (!available || !(stars >= 1 && stars <= 5) || !api.canRate(map)) return false;
      const old = waiting(map);
      if (old) {
        Object.assign(old, { rating: stars, details, at: now() });
        save();
      } else add({ map, rating: stars, details });
      ratings.set(map, stars);
      setTimer(() => api.flush(), SETTLE_MS + 100);
      return true;
    },

    // The same problem on the same map is only reported once.
    report(map, problem, details) {
      if (!available || !PROBLEMS.some((p) => p.id === problem)) return false;
      if (reported.has(`${map}:${problem}`)) return true;
      reported.add(`${map}:${problem}`);
      add({ map, problem, details });
      api.flush();
      return true;
    },

    // Sends what's waiting, oldest first. Stops at the first failure and keeps
    // the rest for next time. `all` also sends ratings that were just given.
    async flush({ all = false } = {}) {
      if (!available || sending) return;
      const ready = (q) => all || q.rating == null || now() - q.at >= SETTLE_MS;
      while ((sending = queue.find(ready) ?? null)) {
        const { at, ...item } = sending;
        try {
          await send(item);
        } catch {
          sending = null;
          return;
        }
        queue = queue.filter((q) => q !== sending);
        save();
      }
    },
  };
  return api;
}
