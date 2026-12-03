import assert from 'node:assert/strict';
import { achievementIds, leaderboardScores, createPlayGames } from '../src/playgames.js';
import config from '../playgames.json' with { type: 'json' };
import { AWARDS } from '../src/unlockables.js';

// Every award has a slot in playgames.json and nothing else does.
assert.deepEqual(Object.keys(config.achievements).sort(), AWARDS.map((a) => a.id).sort());
assert.match(config.projectId, /^\d+$/, 'projectId is the numeric Play Games project id');

const cfg = { achievements: { ace: 'CgkI_ace', 'first-sink': '' }, leaderboards: { stars: 'CgkI_stars', bestStreak: '' } };
assert.deepEqual(achievementIds(['ace', 'first-sink', 'ace', 'nope'], cfg), ['CgkI_ace']);
assert.deepEqual(leaderboardScores({ stars: 12.0, bestStreak: 4 }, cfg), [{ id: 'CgkI_stars', score: 12 }]);
assert.deepEqual(leaderboardScores({ stars: 0 }, cfg), []);

// Plugin calls happen only when signed in, and each achievement only once.
const calls = [];
const plugin = {
  isAuthenticated: async () => ({ authenticated: true, playerId: 'p1', displayName: 'Golfer' }),
  signIn: async () => ({ authenticated: true }),
  unlockAchievement: async (a) => calls.push(['unlock', a.id]),
  submitScore: async (a) => calls.push(['score', a.id, a.score]),
  showAchievements: async () => {},
};
const pg = createPlayGames({ isNative: true, plugin, cfg });
pg.unlock(['ace']);
assert.equal(calls.length, 0, 'nothing sent before sign-in');
assert.equal(await pg.connect(), true);
assert.equal(pg.player.displayName, 'Golfer');
pg.unlock(['ace', 'first-sink']);
pg.unlock(['ace']);
pg.submit({ stars: 30, bestStreak: 2 });
await new Promise((r) => setTimeout(r, 0));
assert.deepEqual(calls, [['unlock', 'CgkI_ace'], ['score', 'CgkI_stars', 30]]);

// A failing plugin never throws into the game.
const broken = createPlayGames({ isNative: true, plugin: { isAuthenticated: async () => { throw new Error('x'); } }, cfg });
assert.equal(await broken.connect(), false);

// On the web it stays off.
const web = createPlayGames({ isNative: false, plugin, cfg });
assert.equal(await web.connect(), false);

console.log('playgames: ok');
