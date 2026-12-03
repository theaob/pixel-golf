// Save-slot safety: every course has 12 holes, and every hole that has
// shipped keeps the save slot (progress id) it was saved under.
import assert from 'node:assert/strict';
import { COURSES, HOLES_PER_COURSE, holeKey } from '../src/levels.js';

// Original holes by save slot. Never edit these: saved stars depend on them.
const ORIGINAL = {
  front: ['First Putt', 'Dogleg', 'The Hill', 'Sand Trap', 'Bumper Alley', 'Lagoon', 'Spinner', 'The Valley', 'Grand Finale'],
  back: ['Zigzag', 'Island Green', 'Ramp Up', 'Pinball', 'Twin Spinners', 'Sand Dunes', 'The Gauntlet', 'Mountain Pass', 'Grand Tour'],
  candy: ['Sugar Rush', 'Ricochet', 'Gumdrop Garden', 'Taffy Twist', 'Jelly Bean', 'Candy Castle'],
  frost: ['First Frost', 'Glacier Bend', 'Ice Rink', 'Slippery Slope', 'Frozen Pond', 'Avalanche'],
  desert: ['Launchpad', 'Canyon Turn', 'Dune Hopper', 'Mesa', 'Sidewinder', 'Grand Canyon'],
  sky: ['Cloud Hop', 'Twin Bridges', 'Rainbow Road', 'Sky Pinball', 'Long Way Round', 'Stratosphere'],
  volcano: ['Hot Steps', 'Magma Moat', 'Eruption', 'Lava Spinner', 'Caldera', 'Summit'],
  haunted: ['Graveyard Gate', 'Pumpkin Patch', 'Crypt', 'Haunted Hall', 'Spooky Slope', 'Manor Finale'],
  space: ['Warp Zone', 'Orbit', 'Wormhole', 'Gravity Well', 'Asteroid Field', 'Final Frontier'],
  clockwork: ['Assembly Line', 'Piston Alley', 'Gearbox', 'Conveyor', 'Crusher', 'Grand Machine'],
};

// Holes added in the 12-hole expansion take the next slots. Also never edit.
const ADDED = {
  front: ['Twin Ponds', 'Spin Cycle', 'Bunker Bend'],
  back: ['Terraces', 'Bumper Bridge', 'S-Bend'],
  candy: ['Lollipop', 'Bank Shot', 'Gobstopper', 'Peppermint', 'Licorice Loop', 'Sour Drop'],
  frost: ['Black Ice', 'Snowdrift', 'Frosty Hill', 'Icicle Alley', 'Blizzard', 'Polar Pinball'],
  desert: ['Tumbleweed', 'Mirage', 'Oasis', 'Quicksand', 'Sandstorm', 'Switchback'],
  sky: ['Cloud Steps', 'Sky Spinner', 'Plank Walk', 'Kite String', 'Crosswind', 'Floating Isles'],
  volcano: ['Lava Falls', 'Ember Path', 'Magma Bridge', 'Crater', 'Obsidian', 'Fire Walk'],
  haunted: ['Phantom Hall', 'Moat', 'Cellar Stairs', 'Tombstones', 'Seance', 'Bell Tower'],
  space: ['Teleporter', 'Black Hole', 'Hyperspace', 'Moon Base', 'Nebula', 'Comet Tail'],
  clockwork: ['Spring Loaded', 'Cog Lane', 'Double Press', 'Pendulum', 'Escapement', 'Gear Train'],
};

assert.deepEqual(COURSES.map((c) => c.id).sort(), Object.keys(ORIGINAL).sort());
const names = new Set();
for (const c of COURSES) {
  assert.equal(c.holes.length, HOLES_PER_COURSE, `${c.id} hole count`);
  const slots = c.holes.map((h) => h.slot);
  assert.deepEqual([...slots].sort((a, b) => a - b), [...Array(HOLES_PER_COURSE).keys()], `${c.id} slots`);
  const bySlot = Object.fromEntries(c.holes.map((h) => [h.slot, h.name]));
  [...ORIGINAL[c.id], ...ADDED[c.id]].forEach((name, i) => assert.equal(bySlot[i], name, `${c.id}:${i}`));
  // The finale still closes the course.
  assert.equal(c.holes.at(-1).name, ORIGINAL[c.id].at(-1), `${c.id} finale`);
  assert.equal(holeKey(c, c.holes.length - 1), `${c.id}:${ORIGINAL[c.id].length - 1}`);
  for (const h of c.holes) {
    assert.ok(!names.has(h.name), `duplicate hole name ${h.name}`);
    names.add(h.name);
  }
}
// Back numbering continues from Front.
assert.equal(COURSES.find((c) => c.id === 'back').firstHole, COURSES.find((c) => c.id === 'front').holes.length + 1);
console.log('levels: ok');
