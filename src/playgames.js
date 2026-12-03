// Google Play Games Services (Android only). Sign-in happens automatically at
// launch; this mirrors earned awards to Play Games achievements and posts
// scores to leaderboards. Ids live in playgames.json and stay empty until the
// matching achievement or leaderboard is created in Play Console, so a missing
// id simply skips that call.
import { registerPlugin } from '@capacitor/core';
import config from '../playgames.json' with { type: 'json' };

const Plugin = registerPlugin('PlayGames');

export function achievementIds(awardIds, cfg = config) {
  return [...new Set(awardIds)].map((a) => cfg.achievements?.[a]).filter(Boolean);
}

export function leaderboardScores(stats, cfg = config) {
  return Object.entries(cfg.leaderboards || {})
    .filter(([key, id]) => id && Number.isFinite(stats[key]) && stats[key] > 0)
    .map(([key, id]) => ({ id, score: Math.floor(stats[key]) }));
}

export function createPlayGames({ isNative, plugin = Plugin, cfg = config }) {
  let player = null; // { playerId, displayName } once signed in
  const sent = new Set();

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
    hasAchievements: Object.values(cfg.achievements || {}).some(Boolean),
    hasLeaderboards: Object.values(cfg.leaderboards || {}).some(Boolean),

    // Reads the automatic sign-in result. Pass interactive=true from a button.
    async connect(interactive = false) {
      if (!isNative) return false;
      const res = await call(interactive ? 'signIn' : 'isAuthenticated');
      player = res?.authenticated ? { playerId: res.playerId, displayName: res.displayName } : null;
      return !!player;
    },

    // Safe to call with every earned award: each id is sent once per session.
    unlock(awardIds) {
      if (!player) return;
      for (const id of achievementIds(awardIds, cfg)) {
        if (sent.has(id)) continue;
        sent.add(id);
        call('unlockAchievement', { id });
      }
    },

    // stats: { stars, bestStreak }, keyed like playgames.json leaderboards.
    submit(stats) {
      if (!player) return;
      for (const s of leaderboardScores(stats, cfg)) call('submitScore', s);
    },

    async showAchievements() {
      if (!player && !(await api.connect(true))) return false;
      return (await call('showAchievements')) !== null;
    },
  };
  return api;
}
