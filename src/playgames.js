// Google Play Games Services (Android only). Sign-in happens automatically at
// launch; this mirrors earned awards to Play Games achievements and posts
// scores to leaderboards. Ids live in playgames.json and stay empty until the
// matching achievement or leaderboard is created in Play Console, so a missing
// id simply skips that call.
import { registerPlugin } from '@capacitor/core';
import config from '../playgames.json' with { type: 'json' };

const Plugin = registerPlugin('PlayGames');

// Awards with a fixed count above 1 are incremental achievements in Play
// Games, so players see progress there. Goals computed at runtime (every star,
// every course) stay standard so adding holes or courses can't break them.
export const isIncremental = (award) => typeof award.goal === 'number' && award.goal > 1;

export function leaderboardScores(stats, cfg = config) {
  return Object.entries(cfg.leaderboards || {})
    .filter(([key, id]) => id && Number.isFinite(stats[key]) && stats[key] > 0)
    .map(([key, id]) => ({ id, score: Math.floor(stats[key]) }));
}

// onSignIn runs (and is awaited) each time a player becomes signed in, so
// progress and scores made before sign-in reach Play Games before any
// Play Games screen opens.
export function createPlayGames({ isNative, plugin = Plugin, cfg = config, onSignIn = null }) {
  let player = null; // { playerId, displayName } once signed in
  let lastError = null; // why the last sign-in failed, e.g. 'code 10'

  const unlocked = new Set();
  const stepsSent = new Map();

  async function call(method, args) {
    try {
      return await plugin[method](args);
    } catch {
      return null;
    }
  }

  const api = {
    available: isNative,
    get signedIn() {
      return !!player;
    },
    get player() {
      return player;
    },
    get lastError() {
      return lastError;
    },
    hasAchievements: Object.values(cfg.achievements || {}).some(Boolean),
    hasLeaderboards: Object.values(cfg.leaderboards || {}).some(Boolean),

    // Reads the automatic sign-in result. Pass interactive=true from a button.
    async connect(interactive = false) {
      if (!isNative) return false;
      const res = await call(interactive ? 'signIn' : 'isAuthenticated');
      const was = player;
      player = res?.authenticated ? { playerId: res.playerId, displayName: res.displayName } : null;
      lastError = player ? null : res?.errorCode != null ? `code ${res.errorCode}` : res ? 'not signed in' : 'no response';
      if (player && !was && onSignIn) {
        try {
          await onSignIn();
        } catch {
          // A failed sync never blocks sign-in.
        }
      }
      return !!player;
    },

    // entries: [{ award, done, steps }], one per award. `steps` is current
    // progress for incremental awards and null for standard ones. Safe to call
    // often: unchanged progress and repeat unlocks aren't sent again.
    syncAchievements(entries) {
      if (!player) return;
      const unlock = (id) => {
        if (unlocked.has(id)) return;
        unlocked.add(id);
        call('unlockAchievement', { id });
      };
      for (const e of entries) {
        const id = cfg.achievements?.[e.award];
        if (!id) continue;
        if (e.steps == null) {
          if (e.done) unlock(id);
          continue;
        }
        const n = Math.floor(e.steps);
        if (n < 1 || (stepsSent.get(id) || 0) >= n) continue;
        stepsSent.set(id, n);
        // If the achievement was created as standard in Play Console, steps
        // are refused: unlock it instead once the award is earned.
        call('setSteps', { id, steps: n }).then((r) => {
          if (r === null && e.done) unlock(id);
        });
      }
    },

    // stats: { stars, bestStreak, cup }, keyed like playgames.json leaderboards.
    // Resolves once Play Games has the scores, so a leaderboard opened right
    // after shows them.
    async submit(stats) {
      if (!player) return;
      await Promise.all(leaderboardScores(stats, cfg).map((s) => call('submitScore', s)));
    },

    canShowLeaderboard: (key) => isNative && !!cfg.leaderboards?.[key],
    async showLeaderboard(key) {
      if (!player && !(await api.connect(true))) return false;
      return (await call('showLeaderboard', { id: cfg.leaderboards[key] })) !== null;
    },

    async showAchievements() {
      if (!player && !(await api.connect(true))) return false;
      return (await call('showAchievements')) !== null;
    },
  };
  return api;
}
