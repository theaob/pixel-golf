// Regenerates the Google Play screenshots and feature graphic in store/.
//
//   npm run build && npx vite preview --port 4173 &
//   npm i --no-save playwright && npx playwright install chromium   (once)
//   node scripts/store-art/capture.mjs
//   (set CHROMIUM_PATH=/path/to/chromium if Playwright can't find its own browser)
//
// It seeds a mid-game save (most courses played, a 6-day streak), opens each
// screen or hole in a 360x640 phone viewport at 3x (1080x1920), draws the aim
// line toward the cup, then frames each shot under a caption (frame.html) and
// builds the 1024x500 feature graphic (feature.html) around the game's own logo.
// It also writes the landing page shots in site/shots/ (390x780 WebP).
// Run it again after any UI change so the store and site match the game.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { COURSES } from '../../src/levels.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const outDir = path.join(here, 'out');
const URL_ = process.env.URL || 'http://localhost:4173/';
fs.mkdirSync(outDir, { recursive: true });

const pars = Object.fromEntries(COURSES.map((c) => [c.id, c.holes.map((h) => h.par)]));

function seed(pars) {
  const d = new Date(Date.now() - 864e5);
  const yesterday = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const holes = {};
  let k = 0;
  for (const id of Object.keys(pars).slice(0, 8)) {
    pars[id].forEach((par, i) => {
      const r = (k++ * 7) % 10;
      holes[`${id}:${i}`] = r < 2 ? par - 1 : r < 8 ? par : par + 1;
    });
  }
  localStorage.setItem('pg-save-v1', JSON.stringify({
    v: 1, coins: 1240, holes, rounds: { front: 22, back: 26 },
    daily: { lastKey: yesterday, streak: 6, best: 9, results: {} },
    gift: { lastKey: null, streak: 3 },
    reminders: { asked: true, enabled: false },
  }));
}

async function aimAt(page, [c, h, wpp, power, off]) {
  await page.evaluate(([c, h]) => window.__pixelGolf.newGame(c, h), [c, h]);
  await page.waitForTimeout(3500);
  await page.evaluate(([wpp, power, off]) => {
    const g = window.__pixelGolf;
    const co = g.game.course, b = g.game.ball;
    g.cam.playWpp = wpp; // zoom out a little
    const a = Math.atan2(co.hole.z - b.z, co.hole.x - b.x) + off;
    g.aim.dir.set(Math.cos(a), Math.sin(a));
    g.aim.power = power;
    g.aim.active = true;
    document.getElementById('hint')?.classList.add('hidden');
  }, [wpp, power, off]);
  await page.waitForTimeout(2500);
}

// The title screen plays a random hole behind the menu. Pin it to a bright
// Meadow Greens hole so every run gives the same picture, and hide the version
// number, which would date the shot, and stop the NEW badges blinking.
async function pinTitle(page, ci = 0, hi = 4) {
  await page.addStyleTag({ content: '#app-version{display:none}.badge{animation:none!important}' });
  await page.evaluate(([ci, hi]) => {
    const g = window.__pixelGolf;
    const random = Math.random;
    const picks = [(ci + 0.5) / g.COURSES.length, (hi + 0.5) / g.COURSES[ci].holes.length];
    Math.random = () => (picks.length ? picks.shift() : random());
    g.game.state = 'reset'; // otherwise showTitle keeps the hole already playing
    g.showTitle();
    Math.random = random;
    const { ci: c, hi: h } = g.game.lastDemo;
    if (c !== ci || h !== hi) throw new Error(`Title shows hole ${c}:${h}, wanted ${ci}:${hi}`);
  }, [ci, hi]);
  await page.waitForTimeout(2500);
}

// [course index, hole index, zoom, power, aim offset in radians]
const HOLES = {
  front: [0, 4, 0.04, 0.6, 0],
  candy: [2, 1, 0.04, 0.8, -0.6],
  volcano: [6, 1, 0.04, 0.8, 0.6],
  space: [8, 1, 0.045, 0.6, 0],
};

const SHOTS = [
  ['01-putt', 'play-front', '#2b6a4f', '<b>120 HOLES</b> OF<br>PIXEL MINI GOLF'],
  ['02-courses', 'courses', '#e0a030', '<b>10</b> THEMED<br>COURSES'],
  ['03-bank', 'play-candy', '#e86a9e', 'BANK SHOTS OFF<br><b>BOUNCY WALLS</b>'],
  ['04-daily', 'title', '#2b6a4f', '<b>DAILY HOLE</b><br>AND <b>WEEKLY CUP</b>'],
  ['05-lava', 'play-volcano', '#7a2a1a', "DON'T ROLL<br>INTO THE <b>LAVA</b>"],
  ['06-stars', 'holes', '#3a7bd5', 'EARN <b>3 STARS</b><br>ON EVERY HOLE'],
  ['07-space', 'play-space', '#2a1f5c', 'SPINNERS, PORTALS<br><b>AND MORE</b>'],
  ['08-shop', 'shop', '#b8583a', 'UNLOCK BALLS,<br><b>CLUBS</b> AND TRAILS'],
];

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });

// ---- raw phone captures
{
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(seed, pars);
  await page.goto(URL_);
  await page.waitForTimeout(5500);
  const shot = (n) => page.screenshot({ path: path.join(outDir, `${n}.png`) });
  await pinTitle(page);
  await shot('title');
  await page.click('#btn-courses'); await page.waitForTimeout(800);
  // Start the list at the courses, past the experimental Random Map card.
  await page.evaluate(() => {
    const list = document.getElementById('course-list');
    const body = list.closest('.panel-body');
    body.scrollTop += list.getBoundingClientRect().top - body.getBoundingClientRect().top - 12;
  });
  await page.waitForTimeout(300);
  await shot('courses');
  await page.getByText(/candy land/i).first().click(); await page.waitForTimeout(1000);
  await shot('holes');
  await page.evaluate(() => window.__pixelGolf.showTitle()); await page.waitForTimeout(500);
  await page.click('#btn-shop'); await page.waitForTimeout(800);
  await shot('shop');
  for (const [name, spec] of Object.entries(HOLES)) {
    await aimAt(page, spec);
    await shot(`play-${name}`);
  }
  await ctx.close();
}

// ---- landing page shots (site/shots/*.webp): title screen and five courses
{
  const ctx = await browser.newContext({ viewport: { width: 390, height: 780 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.addInitScript(seed, pars);
  await page.goto(URL_);
  await page.waitForTimeout(5500);
  const siteShots = path.join(root, 'site/shots');
  const webp = async (n) => {
    const png = path.join(outDir, `site-${n}.png`);
    await page.screenshot({ path: png });
    execFileSync('python3', ['-I', '-c', 'import sys; from PIL import Image; Image.open(sys.argv[1]).convert("RGB").save(sys.argv[2], "WEBP", quality=82, method=6)', png, path.join(siteShots, `${n}.webp`)]);
  };
  await pinTitle(page);
  await webp('title');
  const SITE_HOLES = { candy: [2, 1, 0.045, 0.8, -0.6], frost: [3, 1, 0.045, 0.6, 0], desert: [4, 1, 0.045, 0.6, 0], volcano: [6, 1, 0.045, 0.8, 0.6], neon: [8, 1, 0.05, 0.6, 0] };
  for (const [name, spec] of Object.entries(SITE_HOLES)) {
    await aimAt(page, spec);
    await webp(name);
  }
  await ctx.close();
}

// ---- feature graphic background: Sky Islands in a wide viewport, cropped
// so the hole sits on the right and the logo has room on the left.
{
  const ctx = await browser.newContext({ viewport: { width: 1024, height: 250 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.addInitScript(seed, pars);
  await page.goto(URL_);
  await page.waitForTimeout(2500);
  await page.addStyleTag({ content: '#hud,.screen,#toast,#hint,#power,#banner{display:none!important}' });
  await aimAt(page, [5, 2, 0.05, 0.6, 0]);
  await page.screenshot({ path: path.join(outDir, 'feature-bg.png'), clip: { x: 125, y: 0, width: 512, height: 250 } });
  await ctx.close();
}

// ---- compose
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const shotsDir = path.join(root, 'store/screenshots/phone');
fs.mkdirSync(shotsDir, { recursive: true });
for (const [name, raw, bg, caption] of SHOTS) {
  const u = new URL(`file://${path.join(here, 'frame.html')}`);
  u.searchParams.set('i', `out/${raw}.png`);
  u.searchParams.set('bg', bg);
  u.searchParams.set('t', caption);
  await page.goto(u.href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: path.join(shotsDir, `${name}.png`) });
}
await page.setViewportSize({ width: 1024, height: 500 });
await page.goto(`file://${path.join(here, 'feature.html')}`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: path.join(root, 'store/feature-graphic-1024x500.png') });
await browser.close();
console.log('Wrote store/screenshots/phone/*.png, store/feature-graphic-1024x500.png and site/shots/*.webp');
