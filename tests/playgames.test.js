import assert from 'node:assert/strict';
import { leaderboardScores, createPlayGames, isIncremental } from '../src/playgames.js';
import config from '../playgames.json' with { type: 'json' };
import { AWARDS } from '../src/unlockables.js';
import { ACHIEVEMENTS, POINTS } from '../scripts/play-games/achievements.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

// Every award has a slot in playgames.json and nothing else does.
assert.deepEqual(Object.keys(config.achievements).sort(), AWARDS.map((a) => a.id).sort());
assert.match(config.projectId, /^\d+$/, 'projectId is the numeric Play Games project id');

// Play Console definitions: valid points, no commas, steps match the award goal.
assert.deepEqual(Object.keys(POINTS).sort(), AWARDS.map((a) => a.id).sort());
assert.ok(ACHIEVEMENTS.reduce((s, a) => s + a.points, 0) <= 1000);
for (const a of ACHIEVEMENTS) {
  assert.ok(a.points % 5 === 0 && a.points >= 5 && a.points <= 200, a.award);
  assert.ok(!/,/.test(a.name + a.description), a.award);
  assert.ok(a.name.length <= 100 && a.description.length <= 500, a.award);
}
assert.equal(new Set(ACHIEVEMENTS.map((a) => a.name)).size, ACHIEVEMENTS.length, 'names are unique');
assert.equal(isIncremental({ goal: 25 }), true);
assert.equal(isIncremental({ goal: 1 }), false);
assert.equal(isIncremental({ goal: 'allStars' }), false);

const cfg = {
  achievements: { ace: 'CgkI_ace', 'first-sink': '', 'holes-100': 'CgkI_holes', 'birdies-25': 'CgkI_birdies' },
  leaderboards: { stars: 'CgkI_stars', bestStreak: '' },
};
assert.deepEqual(leaderboardScores({ stars: 12.0, bestStreak: 4 }, cfg), [{ id: 'CgkI_stars', score: 12 }]);
assert.deepEqual(leaderboardScores({ stars: 0 }, cfg), []);

const calls = [];
const plugin = {
  isAuthenticated: async () => ({ authenticated: true, playerId: 'p1', displayName: 'Golfer' }),
  signIn: async () => ({ authenticated: true }),
  unlockAchievement: async (a) => calls.push(['unlock', a.id]),
  setSteps: async (a) => {
    calls.push(['steps', a.id, a.steps]);
    // Pretend "birdies" was created as a standard achievement.
    if (a.id === 'CgkI_birdies') throw new Error('not incremental');
    return { unlocked: false };
  },
  submitScore: async (a) => calls.push(['score', a.id, a.score]),
  showAchievements: async () => {},
};
const pg = createPlayGames({ isNative: true, plugin, cfg });
pg.syncAchievements([{ award: 'ace', done: true, steps: null }]);
assert.equal(calls.length, 0, 'nothing sent before sign-in');
assert.equal(await pg.connect(), true);
assert.equal(pg.player.displayName, 'Golfer');

pg.syncAchievements([
  { award: 'ace', done: true, steps: null },
  { award: 'first-sink', done: true, steps: null }, // no id: skipped
  { award: 'holes-100', done: false, steps: 0 }, // no progress yet: skipped
  { award: 'birdies-25', done: true, steps: 25 },
]);
pg.syncAchievements([
  { award: 'ace', done: true, steps: null }, // already unlocked
  { award: 'holes-100', done: false, steps: 7 },
  { award: 'birdies-25', done: true, steps: 25 }, // unchanged
]);
pg.syncAchievements([{ award: 'holes-100', done: false, steps: 7 }]); // unchanged
pg.submit({ stars: 30, bestStreak: 2 });
await tick();
await tick();
assert.deepEqual(calls, [
  ['unlock', 'CgkI_ace'],
  ['steps', 'CgkI_birdies', 25],
  ['steps', 'CgkI_holes', 7],
  ['score', 'CgkI_stars', 30],
  ['unlock', 'CgkI_birdies'], // fell back after steps were refused
]);

// A failing plugin never throws into the game.
const broken = createPlayGames({ isNative: true, plugin: { isAuthenticated: async () => { throw new Error('x'); } }, cfg });
assert.equal(await broken.connect(), false);
assert.equal(broken.lastError, 'no response');

// A failed sign-in keeps its status code for the toast.
const refused = createPlayGames({ isNative: true, plugin: { signIn: async () => ({ authenticated: false, errorCode: 10 }) }, cfg });
assert.equal(await refused.connect(true), false);
assert.equal(refused.lastError, 'code 10');
assert.equal(pg.lastError, null);

// Signing in from a button sends scores before the leaderboard opens, once.
const order = [];
const late = createPlayGames({
  isNative: true,
  cfg,
  plugin: {
    signIn: async () => ({ authenticated: true }),
    submitScore: async (a) => {
      await new Promise((r) => setTimeout(r, 5));
      order.push(['score', a.id, a.score]);
    },
    showLeaderboard: async (a) => order.push(['show', a.id]),
  },
  onSignIn: () => late.submit({ stars: 9 }),
});
assert.equal(await late.showLeaderboard('stars'), true);
assert.equal(await late.showLeaderboard('stars'), true);
assert.deepEqual(order, [['score', 'CgkI_stars', 9], ['show', 'CgkI_stars'], ['show', 'CgkI_stars']]);

// On the web it stays off.
const web = createPlayGames({ isNative: false, plugin, cfg });
assert.equal(await web.connect(), false);

console.log('playgames: ok');
