import * as THREE from 'three';
import '@fontsource/jersey-10/400.css';
import './style.css';
import { COURSES, holeKey } from './levels.js';
import { parseLevel, heightAt, BALL_R, T, tileAt } from './course.js';
import { createBall, shoot, stepBall, pushResting, aimRay, rollDistance, DT, MAX_SPEED } from './physics.js';
import { createSlowmo, slowmoGoal, updateSlowmo, holdSlowmo, resetSlowmo, timeScale, zoomScale } from './slowmo.js';
import { PixelRenderer } from './renderer.js';
import { CourseView, createBallMesh, setBallSkin, createClubMesh, setClubColors, PALETTE } from './world.js';
import { Sfx } from './audio.js';
import { native } from './native.js';
import { dailyLevel, dateKey } from './daily.js';
import { createMapBuilder } from './random-map.js';
import { createFeedback, PROBLEMS } from './feedback.js';
import { cupCourse, cupNumber, cupPoints, cupTimeLeft } from './cup.js';
import { createGhosts, createRecorder, createPlayer } from './ghost.js';
import { createProgress, SKINS, CLUBS, CATALOG, FREE_COINS_AD, SAVE_KEY } from './progress.js';
import { AWARDS, awardById, trailColors } from './unlockables.js';
import { createAds } from './ads.js';
import { createAnalytics, starsBucket } from './analytics.js';
import { createPlayGames, isIncremental } from './playgames.js';
import { ICONS, stars as starIcons } from './icons.js';
import { themeFor } from './themes.js';
import { createMultiSlider } from './multiplier.js';
import { createPlanner, distanceField } from './demo.js';
import { createShareClip } from './share-clip.js';
import { createToasts } from './toasts.js';

const DIFFICULTY = ['', 'EASY', 'MEDIUM', 'HARD', 'EXPERT'];
const DAILY_THEMES = ['meadow', 'frost', 'desert', 'volcano', 'space', 'candy', 'sky', 'haunted', 'clockwork'];
const totalStars = () => COURSES.reduce((a, c) => a + progress.courseStars(c.id, c.holes), 0);
const isUnlocked = (c) => totalStars() >= (c.unlock || 0);

const SHARE_URL = 'https://theaob.github.io/pixel-golf/';

const MAX_STROKES = 10;
let course = COURSES[0]; // the course being played
let LEVELS = course.holes;
const holeNo = (i) => course.firstHole + i;
const holeId = (i) => (course.cup ? `cup:${course.cup.number}:${i}` : holeKey(course, i));
const $ = (id) => document.getElementById(id);
for (const el of document.querySelectorAll('[data-icon]')) el.innerHTML = ICONS[el.dataset.icon] ?? '';

const storage = {
  getItem(k) {
    try {
      return localStorage.getItem(k);
    } catch {
      return null;
    }
  },
  setItem(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {}
  },
};
const progress = createProgress(storage);
const ghosts = createGhosts(storage);
ghosts.pruneCups(`cup:${cupNumber()}:`);
progress.onChange((d) => native.backup(JSON.stringify(d)));

// Game statistics (Android only; see src/analytics.js). Started before ads so
// the consent check can be applied to it.
const analytics = createAnalytics({
  isNative: native.isNative,
  release: import.meta.env?.VITE_RELEASE === '1',
  choice: () => progress.data.statsChoice,
});
analytics.start();
analytics.onChange(() => maybeAskStats());
progress.onCoins(({ delta, source, item }) => {
  if (delta > 0) analytics.track('earn_virtual_currency', { virtual_currency_name: 'coins', value: delta, source });
  else analytics.track('spend_virtual_currency', { virtual_currency_name: 'coins', value: -delta, item_name: item });
});
window.addEventListener('error', (e) => analytics.recordError(e.error ?? e.message));
window.addEventListener('unhandledrejection', (e) => analytics.recordError(e.reason));

const ads = createAds({
  isNative: native.isNative,
  progress,
  mock: import.meta.env.DEV || new URLSearchParams(location.search).get('ads') === 'mock',
  onConsent: (c) => analytics.applyConsent(c),
});
ads.init().then(() => refreshAdButtons());

// Random map ratings and reports. `?feedback=mock` shows them in a browser and
// logs what would be sent.
const mockFeedback = import.meta.env.DEV || new URLSearchParams(location.search).get('feedback') === 'mock';
const feedback = createFeedback({
  isAvailable: () => mockFeedback || analytics.canSend,
  track: mockFeedback ? (name, params) => console.log('feedback', name, JSON.stringify(params)) : analytics.track,
});

// ---------------------------------------------------------------------------
// Renderer, scene, camera

const stage = $('stage');
const pixel = new PixelRenderer(stage);
const scene = new THREE.Scene();
const sfx = new Sfx();

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x3a5a2a, 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.02;
scene.add(sun, sun.target);

const PITCH = THREE.MathUtils.degToRad(52);
const YAW = THREE.MathUtils.degToRad(-20);
const CAM_DIST = 40;
const camBack = new THREE.Vector3(
  Math.sin(YAW) * Math.cos(PITCH),
  Math.sin(PITCH),
  Math.cos(YAW) * Math.cos(PITCH),
);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
camera.position.copy(camBack).multiplyScalar(CAM_DIST);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const camRight = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
const camUp = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);

// Normal play zoom, in world units per game pixel.
const PLAY_WPP = 0.027;
const cam = {
  target: new THREE.Vector3(),
  wpp: PLAY_WPP, // world units per game pixel (zoom)
  playWpp: PLAY_WPP,
  overview: false,
};
const MIN_WPP = 0.018;
const slowmo = createSlowmo();
const slowmoFx = document.getElementById('slowmo-fx');
let slowmoFxShown = -1;
const MAX_WPP = 0.09;

function applyCamera() {
  const w = pixel.width;
  const h = pixel.height;
  camera.left = (-w / 2) * cam.wpp;
  camera.right = (w / 2) * cam.wpp;
  camera.top = (h / 2) * cam.wpp;
  camera.bottom = (-h / 2) * cam.wpp;
  camera.updateProjectionMatrix();
  // Snap the camera to the pixel grid to stop shimmering while it pans.
  const t = cam.target;
  const r = t.dot(camRight);
  const u = t.dot(camUp);
  const snapped = t
    .clone()
    .addScaledVector(camRight, Math.round(r / cam.wpp) * cam.wpp - r)
    .addScaledVector(camUp, Math.round(u / cam.wpp) * cam.wpp - u);
  camera.position.copy(snapped).addScaledVector(camBack, CAM_DIST);
  camera.updateMatrixWorld();
}

function overviewFor(course) {
  // Fit the course bounding box on screen.
  const pts = [];
  for (const x of [0, course.w])
    for (const z of [0, course.h]) for (const y of [-0.6, 1]) pts.push(new THREE.Vector3(x, y, z));
  let minR = Infinity, maxR = -Infinity, minU = Infinity, maxU = -Infinity;
  for (const p of pts) {
    const r = p.dot(camRight), u = p.dot(camUp);
    minR = Math.min(minR, r); maxR = Math.max(maxR, r);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
  }
  const wpp = Math.max((maxR - minR) / (pixel.width * 0.92), (maxU - minU) / (pixel.height * 0.72));
  return {
    wpp: THREE.MathUtils.clamp(wpp, MIN_WPP, MAX_WPP),
    target: new THREE.Vector3(course.w / 2, 0, course.h / 2),
  };
}

// ---------------------------------------------------------------------------
// Ball, aim indicator, particles

const ballMesh = createBallMesh(progress.equipped());
scene.add(ballMesh);

const shadowBlob = new THREE.Mesh(
  new THREE.CircleGeometry(BALL_R * 1.1, 8),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false }),
);
shadowBlob.rotation.x = -Math.PI / 2;
scene.add(shadowBlob);

// The ghost of your best run: a plain faded ball without a shadow.
const ghostMesh = new THREE.Mesh(
  new THREE.IcosahedronGeometry(BALL_R, 1),
  new THREE.MeshBasicMaterial({ color: 0xd9ecff, transparent: true, opacity: 0.55, depthWrite: false }),
);
ghostMesh.visible = false;
scene.add(ghostMesh);

const AIM_DOTS = 48;
const aimGroup = new THREE.Group();
const dotGeo = new THREE.PlaneGeometry(0.09, 0.09);
dotGeo.rotateX(-Math.PI / 2);
const aimDots = [];
for (let i = 0; i < AIM_DOTS; i++) {
  const d = new THREE.Mesh(dotGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
  aimGroup.add(d);
  aimDots.push(d);
}
const ringGeo = new THREE.RingGeometry(BALL_R * 1.6, BALL_R * 2.1, 12);
ringGeo.rotateX(-Math.PI / 2);
const aimRing = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }));
aimGroup.add(aimRing);
aimGroup.visible = false;
scene.add(aimGroup);

const clubMesh = createClubMesh(progress.club());
clubMesh.visible = false;
scene.add(clubMesh);
const swing = { t: 0, from: 0 }; // swing animation after a shot

const particles = [];
const partGeo = new THREE.BoxGeometry(0.06, 0.06, 0.06);
function burst(x, y, z, colors, n, { speed = 2.5, up = 3, life = 1.2, gravity = 9 } = {}) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(partGeo, new THREE.MeshBasicMaterial({ color: colors[i % colors.length] }));
    m.position.set(x, y, z);
    const a = Math.random() * Math.PI * 2;
    const s = speed * (0.4 + Math.random() * 0.6);
    scene.add(m);
    particles.push({
      m,
      vx: Math.cos(a) * s,
      vy: up * (0.5 + Math.random() * 0.7),
      vz: Math.sin(a) * s,
      life: life * (0.6 + Math.random() * 0.4),
      gravity,
    });
  }
}
function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.life -= dt;
    p.vy -= p.gravity * dt;
    p.m.position.x += p.vx * dt;
    p.m.position.y += p.vy * dt;
    p.m.position.z += p.vz * dt;
    p.m.rotation.x += dt * 8;
    p.m.rotation.y += dt * 6;
    if (p.life <= 0) {
      scene.remove(p.m);
      p.m.material.dispose();
      particles.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Game state

const game = {
  state: 'title', // title | aim | roll | water | sunk | done
  holeIndex: 0,
  scores: [],
  strokes: 0,
  course: null,
  view: null,
  ball: null,
  time: 0,
  acc: 0,
  sinkAnim: 0,
  stateTimer: 0,
  paused: false,
};

// What the ball, club, trail, flag and cup effect look like right now: the
// player's own picks, or the demo golfer's set while it plays behind the menus.
const gear = {
  ball: () => game.demo?.gear.ball ?? progress.equipped(),
  club: () => game.demo?.gear.club ?? progress.club(),
  item: (cat) => game.demo?.gear[cat] ?? progress.equippedItem(cat),
};

// A random set for the next demo hole, each piece different from the last.
function demoGear(prev) {
  const pick = (list, last) => {
    const opts = list.filter((x) => x.id !== last?.id);
    return opts[Math.floor(Math.random() * opts.length)] ?? list[0];
  };
  return {
    ball: pick(SKINS, prev?.ball),
    club: pick(CLUBS, prev?.club),
    trails: pick(CATALOG.trails.filter((t) => t.id !== 'none'), prev?.trails),
    flags: pick(CATALOG.flags, prev?.flags),
    fx: pick(CATALOG.fx, prev?.fx),
  };
}

function wearGear() {
  setBallSkin(ballMesh, gear.ball());
  setClubColors(clubMesh, gear.club());
  game.view?.setFlag(gear.item('flags'));
}

function loadHole(i) {
  if (game.view) {
    scene.remove(game.view.group);
    game.view.dispose();
  }
  game.holeIndex = i;
  resetSlowmo(slowmo);
  game.course = parseLevel(LEVELS[i]);
  const theme = themeFor(course.theme);
  game.theme = theme;
  game.view = new CourseView(game.course, theme);
  scene.add(game.view.group);
  game.view.setFlag(gear.item('flags'));
  hemi.color.set(theme.hemi[0]);
  hemi.groundColor.set(theme.hemi[1]);
  hemi.intensity = theme.hemi[2];
  sun.color.set(theme.sun[0]);
  sun.intensity = theme.sun[1];
  pixel.clearColor.set(theme.sky);
  game.ball = createBall(game.course.tee.x, game.course.tee.z);
  game.strokes = 0;
  ballMesh.visible = true;
  ballMesh.quaternion.identity();

  // Shadow camera covers the course.
  const co = game.course;
  const cx = co.w / 2, cz = co.h / 2;
  const ext = Math.max(co.w, co.h) / 2 + 3;
  sun.position.set(cx - 6, 14, cz + 4);
  sun.target.position.set(cx, 0, cz);
  const sc = sun.shadow.camera;
  sc.left = -ext; sc.right = ext; sc.top = ext; sc.bottom = -ext;
  sc.near = 1; sc.far = 40;
  sc.updateProjectionMatrix();
  updateHud();
}

function startHole(i) {
  randomMaps.wanted = false;
  if (game.demo) {
    game.demo = null;
    wearGear();
  }
  game.sinkAnim = 0;
  hideMapRating();
  loadHole(i);
  game.preShot = null;
  game.mulliganUsed = false;
  game.recorder = createRecorder();
  const best = ghosts.enabled && !course.daily && !course.random ? ghosts.best(holeId(i)) : null;
  game.ghost = best && createPlayer(best.shots);
  game.penalties = 0;
  game.holeStartedAt = Date.now();
  analytics.track('level_start', holeParams(i));
  aim.dir.set(game.course.hole.x - game.course.tee.x, game.course.hole.z - game.course.tee.z).normalize();
  game.state = 'aim';
  cam.overview = false;
  // Start in overview, then glide to the ball.
  const ov = overviewFor(game.course);
  cam.wpp = ov.wpp;
  cam.target.copy(ov.target);
  game.introTimer = 1.6;
  const title = course.daily ? `DAILY #${course.daily.number}` : course.random ? 'RANDOM MAP' : course.cup ? `HOLE ${i + 1}/${LEVELS.length}` : `HOLE ${holeNo(i)}`;
  const race = best ? `<br><span class="banner-race">RACE YOUR BEST: ${best.strokes}</span>` : '';
  showBanner(title, `${LEVELS[i].name.toUpperCase()}<br>PAR ${LEVELS[i].par}${race}`, 2200);
  setHint(true);
}

// What every hole event says about the hole being played.
function holeParams(i = game.holeIndex) {
  return {
    level_name: course.daily ? 'daily' : course.random ? 'random' : holeId(i),
    map_code: course.random?.code,
    course: course.id,
    hole: holeNo(i),
    mode: course.daily ? 'daily' : course.cup ? 'cup' : course.random ? 'random' : game.single != null ? 'single' : 'round',
    par: LEVELS[i].par,
    club: progress.club().id,
    ball: gear.ball().id,
  };
}
const holeSeconds = () => Math.round((Date.now() - (game.holeStartedAt ?? Date.now())) / 1000);
// Quitting or restarting before the ball drops.
function trackQuit(how) {
  if (!['aim', 'roll', 'water'].includes(game.state)) return;
  analytics.track('hole_quit', { ...holeParams(), how, strokes: game.strokes, seconds: holeSeconds() });
}

function dailyCourse(key) {
  const level = dailyLevel(key);
  return {
    id: 'daily',
    name: `Daily #${level.daily.number}`,
    firstHole: 1,
    holes: [level],
    daily: level.daily,
    theme: DAILY_THEMES[level.daily.number % DAILY_THEMES.length],
  };
}

function startDaily() {
  game.dailyKey = dateKey();
  newGame(dailyCourse(game.dailyKey));
}

function startCup() {
  newGame(cupCourse(cupNumber()));
}

// Random maps (experimental): practice only, so no coins, stars or ghost.
// The next map is built in the background, so it's usually ready when asked for.
const randomMaps = { builder: null, wanted: false };
function prepareRandom() {
  randomMaps.builder ??= createMapBuilder();
}
function startRandom() {
  prepareRandom();
  const level = randomMaps.builder.level;
  randomMaps.wanted = !level;
  if (!level) {
    if (game.state === 'title') $('random-sub').textContent = 'BUILDING MAP...';
    else {
      game.state = 'done'; // hold the old map still
      showBanner('BUILDING MAP', '', 0);
    }
    return;
  }
  randomMaps.builder = null;
  newGame({ id: 'random', name: 'Random Map', firstHole: 1, holes: [level], random: level.random, theme: level.theme });
}
// Called every frame; leaves the ball's roll and the player's aim alone.
function buildRandom() {
  const { builder, wanted } = randomMaps;
  if (wanted) {
    if (builder.step(12) && !game.paused) startRandom();
  } else if (builder && !builder.level && !aim.active && game.state !== 'roll') builder.step(3);
  // Get a head start on the next map once this one is under way.
  if (!builder && course.random && game.state === 'aim' && game.introTimer <= 0) prepareRandom();
}

// What a rating or report says about the map besides its code.
const mapInfo = () => ({
  theme: course.theme,
  par: game.course.par,
  strokes: game.strokes,
  outcome: game.state !== 'sunk' ? 'playing' : game.pickedUp ? 'picked_up' : 'holed',
});
function showMapRating() {
  if (!feedback.available || !course.random) return;
  const { code } = course.random;
  const given = feedback.ratingFor(code);
  $('map-rate-label').textContent = given ? 'THANKS!' : 'RATE THIS MAP';
  $('map-stars').innerHTML = [1, 2, 3, 4, 5]
    .map((n) => `<button data-stars="${n}" aria-label="${n} star${n > 1 ? 's' : ''}" aria-pressed="${n === given}">${n <= given ? ICONS.star : ICONS.starEmpty}</button>`)
    .join('');
  $('map-rate').classList.remove('hidden');
}
function hideMapRating() {
  $('map-rate').classList.add('hidden');
}
function showReport() {
  $('report-code').textContent = `MAP CODE ${course.random.code}`;
  $('report-list').innerHTML = PROBLEMS.map((p) => `<button class="btn" data-problem="${p.id}">${p.label}</button>`).join('');
  hideScreens();
  $('screen-report').classList.remove('hidden');
}
// Back to where the report was opened: the pause menu or the finished map.
function closeReport() {
  $('screen-report').classList.add('hidden');
  if (game.paused) $('screen-menu').classList.remove('hidden');
}

// `which` is an index into COURSES or a course object (the daily or the cup).
// `single` plays just that hole (practice from the hole list).
function newGame(which = 0, single = null) {
  course = typeof which === 'number' ? COURSES[which] : which;
  LEVELS = course.holes;
  game.scores = [];
  game.single = single;
  game.courseIndex = typeof which === 'number' ? which : null;
  hideScreens();
  $('hud').classList.remove('hidden');
  startHole(single ?? 0);
}

// A hole opens once the one before it has been finished (in any mode). A hole
// already finished stays open, even if holes added later now come before it.
const holeOpen = (c, i) => i === 0 || progress.bestFor(holeKey(c, i - 1)) != null || progress.bestFor(holeKey(c, i)) != null;

function resultName(strokes, par) {
  if (strokes === 1) return 'HOLE IN ONE!';
  const d = strokes - par;
  return (
    { [-3]: 'ALBATROSS!', [-2]: 'EAGLE!', [-1]: 'BIRDIE!', 0: 'PAR', 1: 'BOGEY', 2: 'DOUBLE BOGEY', 3: 'TRIPLE BOGEY' }[d] ??
    (d < 0 ? 'AMAZING!' : `+${d}`)
  );
}

function holeFinished(pickedUp = false) {
  const par = game.course.par;
  const strokes = pickedUp ? MAX_STROKES : game.strokes;
  game.scores[game.holeIndex] = strokes;
  game.pickedUp = pickedUp;
  game.state = 'sunk';
  game.stateTimer = 0;
  const good = strokes <= par;
  const lockedBefore = COURSES.filter((c) => !isUnlocked(c));
  if (!pickedUp && !course.daily && !course.random) ghosts.save(holeId(game.holeIndex), strokes, game.recorder.shots);
  const reward = course.daily || course.cup || course.random ? null : progress.recordHole(holeId(game.holeIndex), strokes, par, pickedUp);
  ads.holeFinished();
  game.lastReward = reward;
  analytics.track('level_end', {
    ...holeParams(),
    success: !pickedUp,
    strokes,
    to_par: strokes - par,
    stars: reward?.stars ?? null,
    new_stars: reward ? Math.max(0, reward.stars - reward.prevStars) : null,
    seconds: holeSeconds(),
    penalties: game.penalties,
    mulligan: game.mulliganUsed,
  });
  setTimeout(checkAwards, 1200);
  const newlyOpen = lockedBefore.filter(isUnlocked);
  for (const c of newlyOpen) analytics.track('course_unlocked', { course: c.id, stars: totalStars() });
  if (newlyOpen.length) setTimeout(() => toast(`NEW COURSE UNLOCKED!<br>${newlyOpen[0].name.toUpperCase()}`, 3200), 1500);
  setTimeout(() => {
    sfx.fanfare(good);
    let sub = `${strokes} STROKE${strokes === 1 ? '' : 'S'}`;
    if (reward) {
      sub = `<div class="banner-stars">${starIcons(reward.stars)}</div>${sub}`;
      if (reward.coins) sub += `<br><span class="banner-coins">${ICONS.coin}+${reward.coins}</span>`;
    }
    if (course.cup && game.holeIndex > 0) sub += `<br>TOTAL ${game.scores.reduce((a, b) => a + b, 0)}`;
    showBanner(pickedUp ? 'PICKED UP' : resultName(strokes, par), sub, 0);
    $('btn-next').classList.remove('hidden');
    if (ads.available && reward && reward.coins > 0) holeMulti.show(reward.coins);
    else holeMulti.hide();
    $('btn-next').textContent = course.daily
      ? 'RESULTS'
      : course.random
        ? 'NEW MAP'
      : game.single != null
        ? 'HOLE LIST'
        : game.holeIndex === LEVELS.length - 1
          ? 'SCORECARD'
          : 'NEXT HOLE';
    $('btn-retry').classList.toggle('hidden', game.single == null && !course.random);
    showMapRating();
  }, pickedUp ? 100 : 700);
  setHint(false);
}

async function nextHole() {
  sfx.click();
  $('btn-next').classList.add('hidden');
  holeMulti.hide();
  $('btn-retry').classList.add('hidden');
  hideMapRating();
  hideBanner();
  if (course.random) {
    endTrial();
    await ads.maybeInterstitial('hole');
    startRandom();
    return;
  }
  if (game.single != null) {
    endTrial();
    await ads.maybeInterstitial('hole');
    showHoles(game.courseIndex, game.single);
    return;
  }
  if (game.holeIndex >= LEVELS.length - 1) {
    finishRound();
  } else {
    // A natural break: an interstitial may show here, within the pacing rules.
    await ads.maybeInterstitial('hole');
    startHole(game.holeIndex + 1);
  }
}

function finishRound() {
  game.state = 'done';
  if (course.daily) {
    showDailyResult();
    return;
  }
  const total = game.scores.reduce((a, b) => a + b, 0);
  const par = LEVELS.reduce((a, l) => a + l.par, 0);
  if (course.cup) {
    const res = progress.recordCup(course.cup.number, total, par);
    checkAwards();
    endTrial();
    showScorecard(true, res.isBest && !res.first, res);
    return;
  }
  const { isBest } = progress.recordRound(course.id, total, par);
  analytics.track('round_complete', { course: course.id, strokes: total, to_par: total - par, new_best: isBest });
  checkAwards();
  endTrial();
  showScorecard(true, isBest);
}

function untilMidnight() {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const mins = Math.max(1, Math.ceil((next - now) / 60000));
  return `${Math.floor(mins / 60)}H ${String(mins % 60).padStart(2, '0')}M`;
}

function endTrial() {
  if (progress.trialClub) {
    progress.trialClub = null;
    setClubColors(clubMesh, progress.club());
  }
}

function showDailyResult() {
  endTrial();
  const key = game.dailyKey;
  const level = course.holes[0];
  const strokes = game.scores[0];
  const res = progress.recordDaily(key, strokes, level.par);
  if (res.first) {
    analytics.track('daily_hole_complete', { daily: level.daily.number, strokes, par: level.par, to_par: strokes - level.par, streak: res.streak });
  }
  checkAwards();
  const official = progress.dailyResult(key);
  const streak = progress.streak(key);
  const n = level.daily.number;
  $('daily-title').textContent = `DAILY #${n}`;
  $('daily-name').textContent = `${level.name.toUpperCase()} · PAR ${level.par}`;
  $('daily-score').innerHTML =
    `${official} STROKE${official === 1 ? '' : 'S'}<small>${resultName(official, level.par)}</small>` +
    (res.first ? '' : `<small>REPLAY: ${strokes} (NOT COUNTED)</small>`);
  $('daily-streak').innerHTML = `${ICONS.flame}${streak}`;
  $('daily-coins').innerHTML = res.first ? `${ICONS.coin}+${res.coins}` : '-';
  game.dailyReward = res.first ? res.coins : 0;
  if (ads.available && game.dailyReward > 0) dailyMulti.show(game.dailyReward);
  else dailyMulti.hide();
  $('daily-next').textContent = `NEXT DAILY HOLE IN ${untilMidnight()}`;
  game.shareText =
    `The AoB's Pixel Golf Daily #${n} ⛳\n${level.name} · Par ${level.par}\n` +
    `${official} stroke${official === 1 ? '' : 's'} (${resultName(official, level.par).replace('!', '')})` +
    (streak > 1 ? `\n🔥 ${streak}-day streak` : '') +
    `\n${SHARE_URL}`;
  prepareShare(`daily-${n}-${official}`, {
    title: `DAILY #${n}`,
    tag: streak > 1 ? `${streak} DAY STREAK` : '',
    result: resultName(official, level.par),
    strokes: `${official} STROKE${official === 1 ? '' : 'S'}`,
    detail: `PAR ${level.par}`,
  });
  const r = progress.data.reminders;
  $('btn-remind').classList.toggle('hidden', !native.canRemind || r.enabled);
  if (res.first && r.enabled) native.scheduleReminder(streak);
  hideScreens();
  $('hud').classList.add('hidden');
  $('screen-daily').classList.remove('hidden');
  if (res.first && streak > 1) toast(`${ICONS.flame} ${streak} DAY STREAK!`);
}

const toast = createToasts({
  show(html, isUpdate) {
    const el = $('toast');
    el.innerHTML = html;
    el.classList.remove('hidden');
    if (isUpdate) return; // already on screen: change the words, don't pop in again
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
  },
  hide() {
    $('toast').classList.add('hidden');
  },
});
// Why a locked course, hole or shop item can't be opened yet. All of them share
// one message, so repeated taps update it instead of queueing more.
const lockedToast = (html, ms) => toast(html, ms, 'locked');

// ---------------------------------------------------------------------------
// Awards

function awardCtx() {
  return {
    stars: totalStars(),
    allStars: COURSES.reduce((a, c) => a + c.holes.length * 3, 0),
    allCourses: COURSES.length,
  };
}

function rewardLabel(a) {
  const parts = [];
  if (a.reward) parts.push(progress.item(a.reward.cat, a.reward.id).name + ' ' + CAT_LABEL[a.reward.cat]);
  if (a.coins) parts.push(`${ICONS.coin}${a.coins}`);
  return parts.join(' + ');
}

function checkAwards() {
  for (const a of progress.checkAwards(awardCtx())) {
    analytics.track('unlock_achievement', { achievement_id: a.id });
    sfx.fanfare(true);
    toast(`${ICONS.trophy} AWARD: ${a.name}<br><small>${rewardLabel(a)}</small>`, 3000);
  }
  syncPlayGames();
}

// ---------------------------------------------------------------------------
// Google Play Games (Android): mirror awards to achievements, post scores.

const playGames = createPlayGames({ isNative: native.isNative, onSignIn: () => syncPlayGames() });

function syncPlayGames() {
  if (!playGames.signedIn) return;
  const ctx = awardCtx();
  playGames.syncAchievements(
    AWARDS.map((a) => {
      const [v, goal] = progress.awardProgress(a, ctx);
      return { award: a.id, done: progress.hasAward(a.id), steps: isIncremental(a) ? Math.min(v, goal) : null };
    }),
  );
  // Only this week's cup counts: cupBest is null once the week has turned.
  const cup = cupCourse(cupNumber());
  const cupTotal = progress.cupBest(cup.cup.number);
  return playGames.submit({
    stars: totalStars(),
    bestStreak: progress.bestStreak(),
    cup: cupTotal == null ? null : cupPoints(cupTotal, cup.par),
  });
}

function renderAwards() {
  const ctx = awardCtx();
  const done = AWARDS.filter((a) => progress.hasAward(a.id)).length;
  $('awards-count').innerHTML = `${ICONS.trophy}${done}/${AWARDS.length}`;
  $('award-list').innerHTML = AWARDS.map((a) => {
    const has = progress.hasAward(a.id);
    const [v, goal] = progress.awardProgress(a, ctx);
    return `<div class="award${has ? ' done' : ''}">
      <span class="award-icon">${has ? ICONS.trophy : ICONS.trophyEmpty}</span>
      <span class="award-body">
        <span class="award-name">${a.name}</span>
        <span class="award-desc">${a.desc}</span>
        <span class="award-bar"><i style="width:${Math.round((v / goal) * 100)}%"></i></span>
        <span class="award-meta"><span>${has ? 'DONE' : `${v}/${goal}`}</span><span>${rewardLabel(a)}</span></span>
      </span>
    </div>`;
  }).join('');
}

async function enableReminders() {
  const ok = await native.enableReminders();
  progress.setReminders(ok);
  if (ok) {
    native.scheduleReminder(progress.streak(dateKey()));
    toast('REMINDER SET FOR TOMORROW');
  } else {
    toast('NOTIFICATIONS ARE BLOCKED<br>ENABLE THEM IN SETTINGS', 3000);
  }
  return ok;
}

// ---------------------------------------------------------------------------
// Physics events -> feedback

function vibrate(ms) {
  native.vibrate(ms);
}

function handleEvents(events) {
  for (const e of events) {
    const b = game.ball;
    switch (e.type) {
      case 'wall':
        sfx.wall(e.speed);
        if (e.speed > 2) vibrate(8);
        break;
      case 'bumper':
        progress.bump('bumpers');
        sfx.bumper();
        vibrate(15);
        game.view.bumperHit(e.x, e.z);
        burst(b.x, heightAt(game.course, b.x, b.z) + 0.2, b.z, [PALETTE.bumper, PALETTE.bumperTop], 8, {
          speed: 1.5, up: 1.5, life: 0.4,
        });
        break;
      case 'spinner':
        progress.bump('spinners');
        sfx.spinner();
        vibrate(10);
        break;
      case 'sink': {
        game.recorder.end(game.course.hole.x, game.course.hole.z);
        sfx.sink();
        vibrate([20, 40, 30]);
        game.sinkAnim = 0.001;
        holdSlowmo(slowmo);
        celebrate(progress.equippedItem('fx'));
        game.strokes = Math.min(game.strokes, MAX_STROKES);
        holeFinished();
        break;
      }
      case 'boost':
        sfx.boost();
        vibrate(8);
        break;
      case 'portal':
        progress.bump('portals');
        sfx.portal();
        vibrate(15);
        burst(e.x, heightAt(game.course, e.x, e.z) + 0.1, e.z, [game.view.P.portalIn, 0xffffff], 10, { speed: 1, up: 1.5, life: 0.5 });
        burst(e.tx, heightAt(game.course, e.tx, e.tz) + 0.1, e.tz, [game.view.P.portalOut, 0xffffff], 10, { speed: 1, up: 1.5, life: 0.5 });
        break;
      case 'block':
        sfx.wall(e.speed);
        if (e.speed > 2) vibrate(8);
        break;
      case 'water': {
        const oob = !!e.oob;
        game.recorder.end(e.x, e.z);
        if (!oob) progress.bump('splashes');
        const lava = game.theme.lava && !oob;
        if (oob) sfx.tone(600, 0.5, { type: 'triangle', vol: 0.2, slide: -500 });
        else if (lava) sfx.sizzle();
        else sfx.splash();
        vibrate(30);
        const y = heightAt(game.course, e.x, e.z) - 0.12;
        const cols = oob ? [0xffffff, 0xe8f4ff] : lava ? [0xffd166, 0xff6a1f, 0x3a2a33] : [0xffffff, game.view.P.water, 0xbfe9ff];
        burst(e.x, y, e.z, cols, 24, { speed: 1.2, up: 3, life: 0.8 });
        ballMesh.visible = false;
        game.state = 'water';
        game.stateTimer = 1.1;
        game.strokes += 1;
        game.penalties = (game.penalties ?? 0) + 1;
        showBanner(oob ? 'OUT OF BOUNDS!' : lava ? 'TOO HOT!' : 'SPLASH!', '+1 PENALTY', 1100);
        updateHud();
        break;
      }
      case 'stop':
        game.recorder.end(b.x, b.z);
        afterStop();
        break;
    }
  }
}

// Cup celebration: the equipped style from the shop.
function celebrate(fx) {
  const { x, z } = game.course.hole;
  const y = heightAt(game.course, x, z) + 0.1;
  const c = fx.colors;
  if (fx.float) burst(x, y, z, c, 30, { speed: 0.7, up: 1.6, life: 1.8, gravity: -0.6 });
  else if (fx.fountain && !fx.fireworks) burst(x, y, z, c, 45, { speed: 1.1, up: 6, life: 1.8, gravity: 9 });
  else burst(x, y, z, c, 40, { speed: 2.2, up: 4.5, life: 1.6, gravity: 7 });
  if (fx.fireworks) {
    [0.25, 0.55, 0.85].forEach((delay, i) =>
      setTimeout(() => {
        const ox = (i - 1) * 0.9;
        burst(x + ox, y + 1.6 + i * 0.3, z - 0.4, [c[i % c.length], 0xffffff], 28, { speed: 2.6, up: 0.8, life: 0.9, gravity: 2 });
        sfx.tone(300 + i * 120, 0.15, { type: 'square', vol: 0.06, slide: 400 });
      }, delay * 1000),
    );
    if (fx.fountain) burst(x, y, z, c, 50, { speed: 1.2, up: 6.5, life: 2, gravity: 9 });
  }
}

function spawnTrail(b, co) {
  const trail = gear.item('trails');
  const colors = trailColors(trail, gear.ball(), game.time);
  if (!colors.length) return;
  burst(b.x, heightAt(co, b.x, b.z) + BALL_R * 0.6, b.z, colors, 1, {
    speed: trail.speed ?? 0.15, up: trail.up ?? 0.4, life: trail.life ?? 0.45, gravity: trail.gravity ?? 0,
  });
}

function afterStop() {
  if (game.strokes >= MAX_STROKES) {
    holeFinished(true);
    return;
  }
  game.state = 'aim';
}

// ---------------------------------------------------------------------------
// Input: drag back to aim (slingshot), pinch to zoom

const pointers = new Map();
const aim = { active: false, id: null, sx: 0, sy: 0, power: 0, dir: new THREE.Vector2() };
let pinchStart = null;
const raycaster = new THREE.Raycaster();
const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const tmpV = new THREE.Vector3();

function screenToGround(clientX, clientY, y) {
  const rect = pixel.canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1,
  );
  raycaster.setFromCamera(ndc, camera);
  plane.constant = -y;
  const hit = raycaster.ray.intersectPlane(plane, new THREE.Vector3());
  return hit;
}

function canAim() {
  return game.state === 'aim' && !game.paused && !game.ball.moving;
}

stage.addEventListener('pointerdown', (e) => {
  sfx.unlock();
  stage.setPointerCapture?.(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 2) {
    // Second finger: switch to pinch zoom.
    cancelAim();
    const [a, b] = [...pointers.values()];
    pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), wpp: cam.wpp };
    return;
  }
  if (pointers.size === 1 && canAim()) {
    aim.active = true;
    aim.id = e.pointerId;
    aim.sx = e.clientX;
    aim.sy = e.clientY;
    aim.power = 0;
    if (cam.overview) cam.overview = false;
    game.introTimer = 0;
    $('hint').classList.add('hidden');
  }
});

stage.addEventListener('pointermove', (e) => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinchStart && pointers.size >= 2) {
    const [a, b] = [...pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    cam.wpp = THREE.MathUtils.clamp((pinchStart.wpp * pinchStart.d) / Math.max(d, 1), MIN_WPP, MAX_WPP);
    cam.playWpp = Math.min(cam.wpp / zoomScale(slowmo.k), MAX_WPP);
    return;
  }
  if (aim.active && e.pointerId === aim.id) updateAim(e.clientX, e.clientY);
});

function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinchStart = null;
  if (aim.active && e.pointerId === aim.id) {
    if (e.type === 'pointerup' && aim.power > 0.04 && canAim()) {
      takeShot();
    }
    cancelAim();
  }
}
stage.addEventListener('pointerup', endPointer);
stage.addEventListener('pointercancel', endPointer);

stage.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    cam.wpp = THREE.MathUtils.clamp(cam.wpp * Math.exp(e.deltaY * 0.001), MIN_WPP, MAX_WPP);
    cam.playWpp = Math.min(cam.wpp / zoomScale(slowmo.k), MAX_WPP);
  },
  { passive: false },
);

function updateAim(x, y) {
  const b = game.ball;
  const by = heightAt(game.course, b.x, b.z);
  const p0 = screenToGround(aim.sx, aim.sy, by);
  const p1 = screenToGround(x, y, by);
  const dragPx = Math.hypot(x - aim.sx, y - aim.sy);
  const full = Math.min(window.innerWidth, window.innerHeight) * 0.38;
  aim.power = Math.min(1, Math.max(0, (dragPx - 6) / full));
  if (p0 && p1) {
    const dx = p0.x - p1.x;
    const dz = p0.z - p1.z;
    const l = Math.hypot(dx, dz);
    if (l > 1e-4) aim.dir.set(dx / l, dz / l);
  }
}

// Dots along the shot. Basic clubs draw a straight line whose length follows
// power; preview clubs simulate the real shot through a few bounces.
const DOT_STEP = 0.17;
function aimPath() {
  const b = game.ball;
  const club = gear.club();
  const pts = [];
  if (!club.preview) {
    // Ideal bank-shot line: about as far as the ball rolls on flat grass
    // (capped by the club), reflecting once off walls, bumpers and blocks.
    const roll = rollDistance(aim.power * MAX_SPEED * club.power);
    const len = Math.max(0.3, Math.min(roll, 5 * club.guide));
    return aimRay(game.course, b.x, b.z, aim.dir.x, aim.dir.y, len, 1, game.time, 0.26, DOT_STEP);
  }
  const sim = createBall(b.x, b.z);
  shoot(sim, aim.dir.x, aim.dir.y, aim.power, club.power);
  const maxLen = 2.7 * club.guide * (1 + club.preview * 0.6);
  let travelled = 0;
  let sinceDot = DOT_STEP - 0.26;
  let bounces = 0;
  const events = [];
  for (let step = 0; step < 240 * 4 && sim.moving; step++) {
    const px = sim.x, pz = sim.z;
    events.length = 0;
    stepBall(sim, game.course, game.time + step * DT, events);
    if (events.some((e) => e.type === 'portal' || e.type === 'water' || e.type === 'sink')) break;
    bounces += events.filter((e) => e.type === 'wall' || e.type === 'bumper' || e.type === 'spinner').length;
    if (bounces > club.preview) break;
    const d = Math.hypot(sim.x - px, sim.z - pz);
    travelled += d;
    sinceDot += d;
    if (sinceDot >= DOT_STEP) {
      sinceDot = 0;
      pts.push([sim.x, sim.z, bounces > 0]);
      if (pts.length >= AIM_DOTS) break;
    }
    if (travelled > maxLen) break;
  }
  return pts;
}

function cancelAim() {
  aim.active = false;
  aim.id = null;
  aim.power = 0;
}

function takeShot() {
  game.preShot = { x: game.ball.x, z: game.ball.z, strokes: game.strokes };
  game.strokes += 1;
  game.recorder.begin(game.ball.x, game.ball.z);
  game.ghost?.shot(game.recorder.shots.length - 1);
  shoot(game.ball, aim.dir.x, aim.dir.y, aim.power, progress.club().power);
  swing.t = 0.45;
  swing.from = -(0.12 + 0.55 * aim.power);
  sfx.putt(aim.power);
  vibrate(12);
  game.state = 'roll';
  // Zooming out is for planning: once the shot is away, glide back in to the
  // normal play zoom so you can follow the ball. Zooming in is kept.
  if (cam.playWpp > PLAY_WPP) cam.playWpp = PLAY_WPP;
  setHint(false);
  updateHud();
}

function updateAimVisual(dt = 1 / 60) {
  const demo = demoAiming();
  const show = (aim.active && aim.power > 0 && canAim()) || (demo && aim.power > 0);
  aimGroup.visible = canAim() || demo;
  const b = game.ball;
  const by = heightAt(game.course, b.x, b.z);
  aimRing.position.set(b.x, by + 0.012, b.z);
  aimRing.material.color.set(show ? powerColor(aim.power) : 0xffffff);
  const col = powerColor(aim.power);
  const pts = show ? aimPath() : [];
  for (let i = 0; i < AIM_DOTS; i++) {
    const d = aimDots[i];
    d.visible = i < pts.length;
    if (!d.visible) continue;
    const [x, z, bounced] = pts[i];
    const t = tileAt(game.course, x, z);
    const y = t && t.type !== T.VOID ? heightAt(game.course, x, z) : by;
    d.position.set(x, y + 0.015, z);
    // Dots after a bounce are paler so the rebound reads as a second leg.
    if (i === pts.length - 1) d.material.color.set(0xffffff);
    else if (bounced) d.material.color.copy(col).lerp(_white, 0.55);
    else d.material.color.copy(col);
  }

  // The putter sits behind the ball while aiming, pulls back with power,
  // then swings through after the shot.
  const club = clubMesh.userData;
  if (swing.t > 0) {
    swing.t = Math.max(0, swing.t - dt);
    const k = Math.min(1, (0.45 - swing.t) / 0.1);
    club.swing.rotation.z = swing.from + (0.7 - swing.from) * k;
    clubMesh.visible = swing.t > 0.05;
  } else {
    clubMesh.visible = canAim() || demo;
    const pull = (aim.active || demo) && aim.power > 0 ? -(0.12 + 0.55 * aim.power) : 0;
    club.swing.rotation.z += (pull - club.swing.rotation.z) * 0.35;
    if (clubMesh.visible) {
      clubMesh.position.set(b.x, by, b.z);
      clubMesh.rotation.y = Math.atan2(-aim.dir.y, aim.dir.x);
    }
  }
  $('btn-undo').classList.toggle('hidden', !(ads.available && !course.cup && canAim() && game.preShot && !game.mulliganUsed));
  const bar = $('power');
  bar.classList.toggle('hidden', !show || demo);
  $('power-fill').style.width = `${Math.round(aim.power * 100)}%`;
  $('power-fill').style.background = `#${powerColor(aim.power).getHexString()}`;
}

const _pc = new THREE.Color();
const _white = new THREE.Color(0xffffff);
function powerColor(p) {
  // green -> yellow -> red
  if (p < 0.5) return _pc.setRGB(0.4 + p * 1.2, 1, 0.35, THREE.SRGBColorSpace);
  return _pc.setRGB(1, 1 - (p - 0.5) * 1.6, 0.3, THREE.SRGBColorSpace);
}

// ---------------------------------------------------------------------------
// HUD + screens

function updateHud() {
  $('hud-hole-label').textContent = course.daily ? 'DAILY' : course.random ? 'MAP' : 'HOLE';
  $('hud-hole').textContent = course.daily
    ? `#${course.daily.number}`
    : course.random ? course.random.code
    : course.cup ? `${game.holeIndex + 1}/${LEVELS.length}` : holeNo(game.holeIndex);
  $('hud-par').textContent = LEVELS[game.holeIndex].par;
  $('hud-strokes').textContent = game.strokes;
}

let bannerTimeout = null;
function showBanner(title, sub, ms) {
  const el = $('banner');
  el.innerHTML = `<div class="banner-title">${title}</div>${sub ? `<div class="banner-sub">${sub}</div>` : ''}`;
  el.classList.remove('hidden');
  el.classList.remove('pop');
  void el.offsetWidth;
  el.classList.add('pop');
  clearTimeout(bannerTimeout);
  if (ms) bannerTimeout = setTimeout(hideBanner, ms);
}
function hideBanner() {
  $('banner').classList.add('hidden');
}
function setHint(on) {
  $('hint').classList.toggle('hidden', !on || course.id !== 'front' || game.holeIndex > 1);
}

function hideScreens() {
  for (const el of document.querySelectorAll('.screen')) el.classList.add('hidden');
}

// `cup` is the result from progress.recordCup when a cup round just ended.
function showScorecard(final, isBest, cup = null) {
  const rows = LEVELS.map((l, i) => {
    const s = game.scores[i];
    const cls = s == null ? 'none' : s < l.par ? 'under' : s === l.par ? 'even' : 'over';
    return `<tr><td>${holeNo(i)}</td><td>${l.par}</td><td class="${cls}"><span class="mark">${s ?? '-'}</span></td></tr>`;
  }).join('');
  const played = LEVELS.map((l, i) => (game.scores[i] != null ? l.par : 0)).reduce((a, b) => a + b, 0);
  const total = game.scores.reduce((a, b) => a + (b || 0), 0);
  const diff = total - played;
  $('card-table').innerHTML = `<tr><th>HOLE</th><th>PAR</th><th>SHOTS</th></tr>${rows}
    <tr class="total"><td>TOTAL</td><td>${LEVELS.reduce((a, l) => a + l.par, 0)}</td><td>${total}</td></tr>`;
  $('card-summary').textContent = final
    ? `${diff === 0 ? 'EVEN PAR' : diff > 0 ? `+${diff}` : diff} ${isBest ? '· NEW BEST!' : ''}`
    : `${diff === 0 ? 'EVEN' : diff > 0 ? `+${diff}` : diff} SO FAR`;
  $('card-title').textContent = final ? `${course.name.toUpperCase()} DONE` : 'SCORECARD';
  $('btn-card-close').textContent = final ? (cup ? 'DONE' : 'PLAY AGAIN') : 'BACK';
  $('screen-card').querySelector('.panel-head').classList.toggle('cup', !!course.cup);
  $('card-note').classList.toggle('hidden', !cup);
  $('cup-actions').classList.toggle('hidden', !cup);
  if (cup) {
    const n = course.cup.number;
    $('card-title').textContent = `WEEKLY CUP #${n}`;
    $('card-note').innerHTML = `${cup.coins ? `${ICONS.coin} +${cup.coins} · ` : `BEST THIS WEEK ${cup.best} · `}ENDS IN ${cupTimeLeft(n)}`;
    $('btn-cup-board').classList.toggle('hidden', !playGames.canShowLeaderboard('cup'));
    const vsPar = diff === 0 ? 'even par' : diff > 0 ? `+${diff}` : String(diff);
    game.shareText = `The AoB's Pixel Golf Weekly Cup #${n} ⛳\n${total} strokes over ${LEVELS.length} holes (${vsPar})\n${SHARE_URL}`;
    prepareShare(`cup-${n}-${total}`, {
      title: `WEEKLY CUP #${n}`,
      tag: `${LEVELS.length} HOLES`,
      result: diff === 0 ? 'EVEN PAR' : `${Math.abs(diff)} ${diff > 0 ? 'OVER' : 'UNDER'} PAR`,
      strokes: `${total} STROKES`,
      detail: game.scores.join(' · '),
    });
  }
  $('btn-card-close').dataset.final = final ? '1' : '';
  hideScreens();
  $('screen-card').classList.remove('hidden');
  if (final) $('hud').classList.add('hidden');
}

function showTitle() {
  ads.recheckConsent().then(refreshAdButtons);
  randomMaps.wanted = false;
  const keepDemo = game.state === 'title' && game.demo;
  game.state = 'title';
  hideScreens();
  hideBanner();
  $('btn-next').classList.add('hidden');
  $('btn-retry').classList.add('hidden');
  hideMapRating();
  holeMulti.hide();
  dailyMulti.hide();
  $('hud').classList.add('hidden');
  $('screen-title').classList.remove('hidden');
  refreshTitle();
  const gift = progress.claimGift(dateKey());
  trackStreakLost();
  syncUserProps();
  if (gift) {
    analytics.track('daily_gift_claimed', { days_in_row: progress.data.gift.streak, coins: gift });
    setTimeout(() => {
      toast(`DAILY GIFT ${ICONS.coin}+${gift}`, 2600);
      sfx.fanfare(true);
      refreshTitle();
    }, 600);
  }
  if (!keepDemo) showTitleScene();
  maybeAskStats();
}

// Behind the menus a demo golfer plays random holes from every course.
function showTitleScene() {
  game.state = 'title';
  game.single = null;
  demoHole();
  const ov = overviewFor(game.course);
  cam.wpp = ov.wpp;
  cam.target.copy(ov.target);
}

const DEMO_MAX_SHOTS = 7;
function demoHole() {
  // A random hole from any course, never the same one twice in a row.
  const last = game.lastDemo || {};
  let ci, hi;
  do {
    ci = Math.floor(Math.random() * COURSES.length);
    hi = Math.floor(Math.random() * COURSES[ci].holes.length);
  } while (ci === last.ci && hi === last.hi);
  game.lastDemo = { ci, hi, gear: last.gear };
  course = COURSES[ci];
  LEVELS = course.holes;
  const look = demoGear(game.lastDemo.gear);
  game.lastDemo.gear = look;
  game.demo = { gear: look };
  loadHole(hi);
  wearGear();
  game.sinkAnim = 0;
  game.acc = 0;
  aim.dir.set(game.course.hole.x - game.course.tee.x, game.course.hole.z - game.course.tee.z).normalize();
  aim.power = 0;
  game.demo = { ci, hi, gear: look, df: distanceField(game.course), phase: 'plan', planner: null, shots: 0, timer: 1.2 };
}

// One tick of the demo golfer: think, wind up, putt, watch it roll.
function updateDemo(dt) {
  const d = game.demo;
  const co = game.course;
  const b = game.ball;
  if (d.phase === 'plan') {
    d.timer -= dt;
    if (!d.planner) {
      d.fireAt = game.time + Math.max(d.timer, 0.4) + 0.7;
      d.planner = createPlanner(co, d.df, b.x, b.z, d.fireAt, { clubPower: gear.club().power });
    }
    // Out of time on a slow phone: go with the best shot found so far.
    const shot = d.planner.step(6) || (game.time > d.fireAt - 0.5 ? d.planner.finish() : null);
    if (shot) {
      d.shot = shot;
      d.planner = null;
      d.phase = 'aim';
      d.turnFrom = Math.atan2(aim.dir.y, aim.dir.x);
    }
  } else if (d.phase === 'aim') {
    // Turn to the line, then draw the putter back.
    const left = d.fireAt - game.time;
    const k = THREE.MathUtils.clamp(1 - (left - 0.45) / 0.35, 0, 1);
    let da = d.shot.dir - d.turnFrom;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const a = d.turnFrom + da * k;
    aim.dir.set(Math.cos(a), Math.sin(a));
    aim.power = d.shot.power * THREE.MathUtils.clamp(1 - left / 0.45, 0, 1);
    if (left <= 0) {
      aim.dir.set(Math.cos(d.shot.dir), Math.sin(d.shot.dir));
      shoot(b, aim.dir.x, aim.dir.y, d.shot.power, gear.club().power);
      swing.t = 0.45;
      swing.from = -(0.12 + 0.55 * d.shot.power);
      aim.power = 0;
      d.shots++;
      d.phase = 'roll';
      game.acc = game.time - d.fireAt;
    }
  } else if (d.phase === 'roll') {
    game.acc += dt;
    const events = [];
    let steps = 0;
    while (game.acc >= DT && steps < 40 && b.moving) {
      const px = b.x, pz = b.z;
      stepBall(b, co, game.time - game.acc, events);
      game.acc -= DT;
      steps++;
      const mx = b.x - px, mz = b.z - pz;
      const dist = Math.hypot(mx, mz);
      if (dist > 0) {
        tmpAxis.set(mz, 0, -mx).normalize();
        tmpQ.setFromAxisAngle(tmpAxis, dist / BALL_R);
        ballMesh.quaternion.premultiply(tmpQ);
      }
      if (events.some((e) => e.type === 'sink' || e.type === 'water')) break;
    }
    if (b.moving && Math.hypot(b.vx, b.vz) > 0.6) {
      game.trailT = (game.trailT || 0) - dt;
      if (game.trailT <= 0) {
        game.trailT = 0.035;
        spawnTrail(b, co);
      }
    }
    for (const e of events) {
      if (e.type === 'bumper') {
        game.view.bumperHit(e.x, e.z);
        burst(b.x, heightAt(co, b.x, b.z) + 0.2, b.z, [PALETTE.bumper, PALETTE.bumperTop], 8, { speed: 1.5, up: 1.5, life: 0.4 });
      } else if (e.type === 'portal') {
        burst(e.x, heightAt(co, e.x, e.z) + 0.1, e.z, [game.view.P.portalIn, 0xffffff], 10, { speed: 1, up: 1.5, life: 0.5 });
        burst(e.tx, heightAt(co, e.tx, e.tz) + 0.1, e.tz, [game.view.P.portalOut, 0xffffff], 10, { speed: 1, up: 1.5, life: 0.5 });
      } else if (e.type === 'sink') {
        game.sinkAnim = 0.001;
        celebrate(gear.item('fx'));
        d.phase = 'sunk';
        d.timer = 2.4;
        return;
      } else if (e.type === 'water') {
        const lava = game.theme.lava && !e.oob;
        const cols = e.oob ? [0xffffff, 0xe8f4ff] : lava ? [0xffd166, 0xff6a1f, 0x3a2a33] : [0xffffff, game.view.P.water, 0xbfe9ff];
        burst(e.x, heightAt(co, e.x, e.z) - 0.12, e.z, cols, 24, { speed: 1.2, up: 3, life: 0.8 });
        ballMesh.visible = false;
        d.phase = 'water';
        d.timer = 1.1;
        return;
      }
    }
    if (!b.moving) {
      game.acc = 0;
      d.phase = 'plan';
      d.timer = 0.8;
      if (d.shots >= DEMO_MAX_SHOTS) {
        d.phase = 'next';
        d.timer = 0.8;
      }
    }
  } else if (d.phase === 'water') {
    d.timer -= dt;
    if (d.timer <= 0) {
      b.x = b.lastSafe.x;
      b.z = b.lastSafe.z;
      b.moving = false;
      ballMesh.visible = true;
      d.phase = d.shots >= DEMO_MAX_SHOTS ? 'next' : 'plan';
      d.timer = 0.5;
    }
  } else {
    // 'sunk' or 'next': linger, then move on.
    d.timer -= dt;
    if (d.timer <= 0) demoHole();
  }
}

const demoAiming = () => game.state === 'title' && !game.paused && game.demo && (game.demo.phase === 'plan' || game.demo.phase === 'aim');

// Properties attached to every event, so reports can be split by them.
function syncUserProps() {
  analytics.setUser({
    total_stars: starsBucket(totalStars()),
    courses_open: COURSES.filter(isUnlocked).length,
    club: progress.club().id,
    ball: progress.equipped().id,
    reminders: progress.data.reminders.enabled ? 'on' : 'off',
    play_games: playGames.signedIn ? 'yes' : 'no',
  });
}

// A daily streak of 2+ that can no longer be kept or saved. Reported once.
const STREAK_LOST_KEY = 'pg-streak-lost';
function trackStreakLost() {
  const today = dateKey();
  const { lastKey, streak } = progress.data.daily;
  if (streak < 2 || progress.streak(today) > 0 || progress.streakSavable(today)) return;
  if (storage.getItem(STREAK_LOST_KEY) === lastKey) return;
  storage.setItem(STREAK_LOST_KEY, lastKey);
  analytics.track('streak_lost', { streak });
}

function refreshTitle() {
  const today = dateKey();
  const streak = progress.streak(today);
  $('title-streak').innerHTML = `${ICONS.flame}${streak}`;
  $('title-coins').innerHTML = `${ICONS.coin}${progress.data.coins}`;
  const daily = dailyLevel(today);
  const done = progress.dailyResult(today);
  const n = daily.daily.number;
  $('daily-sub').innerHTML =
    done != null
      ? `DONE IN ${done}<br>NEXT ${untilMidnight()}`
      : `#${n} · PAR ${daily.par}<br>${untilMidnight()} LEFT`;
  const cup = cupCourse(cupNumber());
  const cupBest = progress.cupBest(cup.cup.number);
  $('cup-sub').innerHTML =
    `${cupBest != null ? `BEST ${cupBest}` : `#${cup.cup.number}`} · PAR ${cup.par}<br>${cupTimeLeft(cup.cup.number)} LEFT`;
  $('btn-cup').querySelector('.badge')?.remove();
  if (cupBest == null) $('btn-cup').insertAdjacentHTML('beforeend', '<span class="badge">NEW</span>');
  $('btn-daily').querySelector('.badge')?.remove();
  if (done == null) $('btn-daily').insertAdjacentHTML('beforeend', '<span class="badge">NEW</span>');
  refreshAdButtons();
  const awardsDone = AWARDS.filter((a) => progress.hasAward(a.id)).length;
  $('btn-awards').innerHTML = `<span class="btn-icon">${ICONS.trophy}</span>Awards <small>${awardsDone}/${AWARDS.length}</small>`;
  const all = COURSES.reduce((a, c) => a + c.holes.length * 3, 0);
  const open = COURSES.filter(isUnlocked).length;
  $('courses-sub').innerHTML = `${ICONS.star}${totalStars()}/${all} · ${open}/${COURSES.length} OPEN`;
}

// Plays a rewarded ad; says so when none could be shown, instead of the
// button silently doing nothing. Resolves true if the reward was earned.
async function watchAd(placement) {
  if (await ads.rewarded()) {
    analytics.track('ad_reward', { placement, result: 'earned' });
    return true;
  }
  const code = ads.lastError;
  analytics.track('ad_reward', { placement, result: code ? 'no_ad' : 'closed', error: code });
  if (code) toast(`NO AD RIGHT NOW<br><small>TRY AGAIN SOON (${code === 'consent' ? 'PRIVACY' : `CODE ${code}`})</small>`, 2600);
  return false;
}

// Ad-dependent buttons appear only once an ad provider is ready.
function refreshAdButtons() {
  const today = dateKey();
  const save = ads.available && progress.streakSavable(today);
  $('btn-save-streak').classList.toggle('hidden', !save);
  if (save) $('btn-save-streak').innerHTML = `${ICONS.play} SAVE YOUR ${ICONS.flame}${progress.data.daily.streak} STREAK`;
  $('btn-privacy').classList.toggle('hidden', !ads.privacyRequired);
}

function renderCourses() {
  $('random-sub').textContent = 'A NEW MAP EVERY TIME';
  const stars = totalStars();
  $('courses-stars').innerHTML = `${ICONS.star}${stars}`;
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  $('course-list').innerHTML = COURSES.map((c, ci) => {
    const theme = themeFor(c.theme);
    const pal = { grassA: 0x6cc24a, wallSide: 0xd98b4e, ...theme.palette };
    const par = c.holes.reduce((a, l) => a + l.par, 0);
    const got = progress.courseStars(c.id, c.holes);
    const best = progress.data.rounds[c.id];
    const open = stars >= (c.unlock || 0);
    const pips = [1, 2, 3, 4].map((i) => `<i class="${i <= c.difficulty ? 'on' : ''}"></i>`).join('');
    return `<button class="course-card${open ? '' : ' locked'}" data-ci="${ci}"
      style="--c1:${hex(pal.grassA)};--c2:${hex(pal.wallSide)};--c3:${hex(theme.sky)}">
      <span class="cc-map"><img src="${holeThumb(c, showcaseHole(c))}" alt=""></span>
      <span class="cc-body">
        <span class="cc-head"><span class="cc-name">${c.name.toUpperCase()}</span>
          <span class="cc-diff d${c.difficulty}" role="img" aria-label="${DIFFICULTY[c.difficulty]}">${pips}</span></span>
        <span class="cc-concept">${c.concept}</span>
        <span class="cc-meta">${
          open
            ? `${ICONS.star}${got}/${c.holes.length * 3} · PAR ${par}${best ? ` · BEST ${best}` : ''}`
            : `${ICONS.lock} COLLECT ${ICONS.star}${c.unlock} TO UNLOCK (${c.unlock - stars} MORE)`
        }</span>
      </span>
    </button>`;
  }).join('');
}

$('course-list').addEventListener('click', (e) => {
  const card = e.target.closest('.course-card');
  if (!card) return;
  sfx.unlock();
  const c = COURSES[Number(card.dataset.ci)];
  if (!isUnlocked(c)) {
    sfx.wall(1);
    lockedToast(`NEED ${c.unlock - totalStars()} MORE ${ICONS.star}<br>3 STARS = UNDER PAR`);
    return;
  }
  sfx.click();
  showHoles(Number(card.dataset.ci));
});

// ---------------------------------------------------------------------------
// Hole list: every hole of a course with a mini-map, par, best and stars.

const thumbs = new Map();
// The hole that shows off a course best: the one with the most kinds of tiles.
function showcaseHole(c) {
  const kinds = c.holes.map((h) => new Set(h.map.join('')).size);
  return kinds.indexOf(Math.max(...kinds));
}
function holeThumb(c, i) {
  const key = `${c.id}:${i}`;
  if (thumbs.has(key)) return thumbs.get(key);
  const level = c.holes[i];
  const pal = { ...PALETTE, ...themeFor(c.theme).palette };
  const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
  const colorOf = (ch, x, y) => {
    const g = (x + y) % 2 ? pal.grassA : pal.grassB;
    return {
      '~': pal.water, i: pal.iceA, s: pal.sand, ':': pal.plankA, '#': pal.block, G: pal.ghost,
      '=': pal.slider, '|': pal.slider, o: pal.bumper, '+': pal.spinner, '@': pal.portalIn, '&': pal.portalOut,
      '>': pal.slopeA, '<': pal.slopeA, '^': pal.slopeA, v: pal.slopeA,
      '→': pal.boost, '←': pal.boost, '↑': pal.boost, '↓': pal.boost,
    }[ch] ?? g;
  };
  const rows = level.map;
  const w = Math.max(...rows.map((r) => r.length));
  const P = 4; // pixels per tile
  const cv = document.createElement('canvas');
  cv.width = w * P;
  cv.height = rows.length * P;
  const ctx = cv.getContext('2d');
  rows.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch === ' ') return;
      ctx.fillStyle = hex(colorOf(ch, x, y));
      ctx.fillRect(x * P, y * P, P, P);
      if (ch === 'O' || ch === 'S') {
        ctx.fillStyle = ch === 'O' ? '#1a1426' : '#ffffff';
        ctx.fillRect(x * P + 1, y * P + 1, P - 2, P - 2);
      }
    }),
  );
  const url = cv.toDataURL();
  thumbs.set(key, url);
  return url;
}

function showHoles(ci, focus = null) {
  randomMaps.wanted = false;
  const c = COURSES[ci];
  game.courseIndex = ci;
  game.state = 'title';
  $('hud').classList.add('hidden');
  $('holes-title').textContent = c.name.toUpperCase();
  const wall = themeFor(c.theme).palette.wallSide ?? PALETTE.wallSide;
  $('screen-holes').querySelector('.panel-head').style.setProperty('--head', `#${wall.toString(16).padStart(6, '0')}`);
  const par = c.holes.reduce((a, l) => a + l.par, 0);
  const got = progress.courseStars(c.id, c.holes);
  const best = progress.data.rounds[c.id];
  $('holes-stars').innerHTML = `${ICONS.star}${got}/${c.holes.length * 3}`;
  $('holes-meta').textContent =
    `${DIFFICULTY[c.difficulty]} · PAR ${par}${best ? ` · BEST ${best}` : ''}`;
  $('hole-grid').innerHTML = c.holes.map((h, i) => {
    const open = holeOpen(c, i);
    const b = progress.bestFor(holeKey(c, i));
    const st = progress.starsForHole(holeKey(c, i), h.par);
    return `<button class="hole-card${open ? '' : ' locked'}${i === focus ? ' focus' : ''}" data-hole="${i}">
      <img class="hole-map" src="${holeThumb(c, i)}" alt="">
      <span class="hole-no">${c.firstHole + i}</span>
      <span class="hole-name">${h.name.toUpperCase()}</span>
      <span class="hole-par">PAR ${h.par}${b != null ? ` · BEST ${b}` : ''}</span>
      <span class="hole-stars">${open ? starIcons(st) : `${ICONS.lock} FINISH #${c.firstHole + i - 1}`}</span>
    </button>`;
  }).join('');
  hideScreens();
  $('screen-holes').classList.remove('hidden');
  // Show the course behind the list.
  course = c;
  LEVELS = c.holes;
  loadHole(focus ?? 0);
  const ov = overviewFor(game.course);
  cam.wpp = ov.wpp;
  cam.target.copy(ov.target);
  $('hole-grid').querySelector('.focus')?.scrollIntoView({ block: 'nearest' });
}

$('hole-grid').addEventListener('click', (e) => {
  const card = e.target.closest('.hole-card');
  if (!card) return;
  sfx.unlock();
  const i = Number(card.dataset.hole);
  const c = COURSES[game.courseIndex];
  if (!holeOpen(c, i)) {
    sfx.wall(1);
    lockedToast(`FINISH HOLE ${c.firstHole + i - 1} FIRST`);
    return;
  }
  sfx.click();
  newGame(game.courseIndex, i);
});

// Keep the countdown / date fresh while the title is showing.
let titleDay = dateKey();
setInterval(() => {
  if (game.state !== 'title') return;
  if (dateKey() !== titleDay) {
    titleDay = dateKey();
    showTitle(); // new day: new daily hole and gift
  } else refreshTitle();
}, 15000);

let shopTab = 'balls';
function renderShop() {
  $('shop-coins').innerHTML = `${ICONS.coin}${progress.data.coins}`;
  for (const b of document.querySelectorAll('.shop-tab')) b.classList.toggle('active', b.dataset.tab === shopTab);
  const left = progress.freeCoinsLeft(dateKey());
  $('btn-free-coins').classList.toggle('hidden', !ads.available);
  $('btn-free-coins').disabled = left <= 0;
  $('btn-free-coins').innerHTML = left > 0
    ? `${ICONS.play} FREE +${FREE_COINS_AD.amount} ${ICONS.coin} <small>(${left} LEFT TODAY)</small>`
    : 'FREE COINS: BACK TOMORROW';
  const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
  if (shopTab === 'clubs') {
    const eq = progress.data.clubs.equipped;
    $('shop-grid').innerHTML = CLUBS.map((c) => {
      const owned = progress.ownsClub(c.id);
      const label = owned ? (c.id === eq ? 'EQUIPPED' : 'TAP TO USE') : `${ICONS.coin}${c.price}`;
      const trying = progress.trialClub === c.id;
      return `<button class="skin club${c.id === eq ? ' equipped' : ''}${owned ? '' : ' locked'}" data-club="${c.id}">
        <span class="club-icon" style="--head:${hex(c.head)};--grip:${hex(c.grip)}"></span>
        ${c.name}<br><span class="perk">${c.perk}</span><br><span class="price">${label}</span>
        ${!owned && ads.available ? `<span class="try" data-try="${c.id}">${trying ? 'TRYING NEXT ROUND' : `${ICONS.play} TRY 1 ROUND`}</span>` : ''}
      </button>`;
    }).join('');
    return;
  }
  const cat = shopTab;
  const eq = progress.equippedItem(cat).id;
  $('shop-grid').innerHTML = CATALOG[cat].map((it) => {
    const owned = progress.ownsItem(cat, it.id);
    const label = owned
      ? it.id === eq ? 'EQUIPPED' : 'TAP TO USE'
      : it.award ? `${ICONS.trophy}${awardById(it.award).name}` : `${ICONS.coin}${it.price}`;
    return `<button class="skin${it.id === eq ? ' equipped' : ''}${owned ? '' : ' locked'}${it.award && !owned ? ' award-item' : ''}" data-cat="${cat}" data-id="${it.id}">
      ${preview(cat, it, hex)}
      ${it.name}<br><span class="price">${label}</span></button>`;
  }).join('');
}

const CAT_LABEL = { balls: 'BALL', trails: 'TRAIL', flags: 'FLAG', fx: 'CELEBRATION' };
const PATTERN_CSS = {
  stripes: (a, b) => `repeating-linear-gradient(${a} 0 6px, ${b} 6px 12px)`,
  checker: (a, b) => `conic-gradient(${a} 25%, ${b} 0 50%, ${a} 0 75%, ${b} 0) 0 0 / 12px 12px`,
  split: (a, b) => `linear-gradient(${b} 50%, ${a} 50%)`,
  rainbow: () => 'linear-gradient(90deg, #ff4f5e, #ffd166, #6cc24a, #5ec8ff, #8f5bff)',
  disco: () => 'conic-gradient(#ff4fd8, #2affd5, #ffd166, #8f5bff, #ff4fd8)',
};
const flagThumbs = new Map();
function preview(cat, it, hex) {
  if (cat === 'balls') {
    const a = hex(it.a), b = hex(it.b);
    const bg = (PATTERN_CSS[it.pattern] ?? ((x, y) => `linear-gradient(${x} 0 38%, ${y} 38% 62%, ${x} 62%)`))(a, b);
    return `<span class="ball-wrap"><span class="ball" style="background:${bg}"></span></span>`;
  }
  if (cat === 'flags') {
    if (!it.grid) return `<span class="flag-thumb" style="background:${hex(PALETTE.flag)}"></span>`;
    if (!flagThumbs.has(it.id)) {
      const c = document.createElement('canvas');
      c.width = 12;
      c.height = 8;
      const g = c.getContext('2d');
      it.grid.forEach((row, y) => [...row].forEach((ch, x) => {
        g.fillStyle = hex(it.colors[ch]);
        g.fillRect(x, y, 1, 1);
      }));
      flagThumbs.set(it.id, c.toDataURL());
    }
    return `<img class="flag-thumb" src="${flagThumbs.get(it.id)}" alt="">`;
  }
  // Trails and celebrations: a row of their particle colours.
  let colors = it.colors ?? [];
  if (it.rainbow) colors = RAINBOW;
  if (it.id === 'match') colors = [progress.equipped().trail ?? 0xffffff];
  const dots = colors.length
    ? colors.map((c) => `<i style="background:${hex(c)}"></i>`).join('')
    : '<i class="none"></i>';
  return `<span class="swatch ${cat}">${dots}</span>`;
}

$('shop-grid').addEventListener('click', async (e) => {
  const btn = e.target.closest('.skin');
  if (!btn) return;
  sfx.unlock();
  const tryId = e.target.closest('[data-try]')?.dataset.try;
  if (tryId) {
    if (progress.trialClub === tryId) return;
    if (await watchAd('try_club')) {
      progress.trialClub = tryId;
      setClubColors(clubMesh, progress.club());
      sfx.fanfare(true);
      toast(`${CLUBS.find((c) => c.id === tryId).name} IS YOURS<br>FOR THE NEXT ROUND`);
    }
    renderShop();
    return;
  }
  if (btn.dataset.club) {
    const c = CLUBS.find((x) => x.id === btn.dataset.club);
    if (progress.ownsClub(c.id)) {
      progress.equipClub(c.id);
      sfx.click();
    } else if (progress.buyClub(c.id)) {
      sfx.fanfare(true);
      toast(`UNLOCKED ${c.name}!`);
    } else {
      sfx.wall(1);
      lockedToast(`NEED ${c.price - progress.data.coins} MORE ${ICONS.coin}`);
    }
    setClubColors(clubMesh, progress.club());
    renderShop();
    refreshTitle();
    return;
  }
  const { cat, id } = btn.dataset;
  const it = progress.item(cat, id);
  if (progress.ownsItem(cat, id)) {
    progress.equipItem(cat, id);
    sfx.click();
  } else if (it.award) {
    sfx.wall(1);
    lockedToast(`${ICONS.trophy} EARN IT: ${awardById(it.award).desc}`, 2600);
  } else if (progress.buyItem(cat, id)) {
    sfx.fanfare(true);
    toast(`UNLOCKED ${it.name}!`);
  } else {
    sfx.wall(1);
    lockedToast(`NEED ${it.price - progress.data.coins} MORE ${ICONS.coin}`);
  }
  setBallSkin(ballMesh, progress.equipped());
  game.view?.setFlag(progress.equippedItem('flags'));
  renderShop();
  refreshTitle();
});

function setPaused(p) {
  game.paused = p;
  $('screen-menu').classList.toggle('hidden', !p);
  $('btn-sound').textContent = `SOUND: ${sfx.enabled ? 'ON' : 'OFF'}`;
  $('btn-ghost').textContent = `GHOST: ${ghosts.enabled ? 'ON' : 'OFF'}`;
  $('btn-scorecard').classList.toggle('hidden', !!course.random);
  $('btn-new-map').classList.toggle('hidden', !course.random);
  // Random maps have no ghost, so the report button takes its place.
  const canReport = !!course.random && feedback.available;
  $('btn-report').classList.toggle('hidden', !canReport);
  $('btn-ghost').classList.toggle('hidden', canReport);
  $('map-code').classList.toggle('hidden', !course.random);
  if (course.random) $('map-code').textContent = `MAP CODE ${course.random.code}`;
  $('btn-reminders').classList.toggle('hidden', !native.canRemind);
  $('btn-reminders').textContent = `REMINDERS: ${progress.data.reminders.enabled ? 'ON' : 'OFF'}`;
  $('btn-stats').classList.toggle('hidden', !analytics.available);
  $('btn-stats').textContent = `SHARE STATS: ${analytics.canSend ? 'ON' : 'OFF'}`;
  if (p) cancelAim();
}

function bind(id, fn) {
  $(id).addEventListener('click', (e) => {
    e.stopPropagation();
    sfx.unlock();
    sfx.click();
    fn();
  });
}
bind('btn-daily', startDaily);
bind('btn-cup', startCup);
bind('btn-cup-again', startCup);
bind('btn-save-streak', async () => {
  if ((await watchAd('save_streak')) && progress.saveStreak(dateKey())) {
    analytics.track('streak_saved', { streak: progress.data.daily.streak });
    sfx.fanfare(true);
    toast(`${ICONS.flame} STREAK SAVED!<br>PLAY TODAY'S HOLE TO KEEP IT`, 3000);
  }
  refreshTitle();
});
// Coin multiplier sliders (X2 / X3) on the hole banner and the daily result.
const multiLabel = (m, bonus) => `${ICONS.play} WATCH AD: X${m} +${bonus} ${ICONS.coin}`;
async function claimMulti(m, bonus, placement) {
  sfx.unlock();
  sfx.tone(m === 3 ? 988 : 660, 0.12, { vol: 0.18 });
  if (!(await watchAd(placement))) return false;
  progress.addCoins(bonus, `ad_x${m}`);
  if (m === 3) sfx.fanfare(true);
  toast(`X${m}! +${bonus} ${ICONS.coin} BONUS!`);
  return true;
}
const holeMulti = createMultiSlider($('hole-multi'), $('btn-double'), {
  label: multiLabel,
  async claim(m, bonus) {
    if (!game.lastReward?.coins) return false;
    const ok = await claimMulti(m, bonus, 'hole_multiplier');
    if (ok) game.lastReward = null;
    return ok;
  },
});
const dailyMulti = createMultiSlider($('daily-multi'), $('btn-daily-double'), {
  label: multiLabel,
  async claim(m, bonus) {
    const base = game.dailyReward;
    if (!base) return false;
    const ok = await claimMulti(m, bonus, 'daily_multiplier');
    if (ok) {
      $('daily-coins').innerHTML = `${ICONS.coin}+${base * m}`;
      game.dailyReward = 0;
    }
    return ok;
  },
});
bind('btn-undo', async () => {
  if (!game.preShot || game.mulliganUsed || !canAim()) return;
  if (await watchAd('mulligan')) {
    const p = game.preShot;
    game.ball.x = p.x;
    game.ball.z = p.z;
    game.strokes = p.strokes;
    game.recorder.undo();
    game.ghost?.rewind(game.recorder.shots.length);
    game.mulliganUsed = true;
    game.preShot = null;
    updateHud();
    toast('MULLIGAN! TAKE IT AGAIN');
  }
});
bind('btn-free-coins', async () => {
  if (progress.freeCoinsLeft(dateKey()) <= 0) return;
  if (await watchAd('free_coins')) {
    const n = progress.claimFreeCoins(dateKey());
    if (n) {
      sfx.fanfare(true);
      toast(`+${n} ${ICONS.coin}`);
    }
  }
  renderShop();
  refreshTitle();
});
bind('btn-privacy', () => ads.showPrivacyOptions());
for (const tab of document.querySelectorAll('.shop-tab')) {
  tab.addEventListener('click', () => {
    shopTab = tab.dataset.tab;
    sfx.click();
    renderShop();
  });
}
bind('btn-awards', () => {
  checkAwards();
  renderAwards();
  // Opens the Play Games achievements list (Android, once ids are set).
  $('btn-play-games').classList.toggle('hidden', !(playGames.available && playGames.hasAchievements));
  hideScreens();
  $('screen-awards').classList.remove('hidden');
});
bind('btn-awards-close', showTitle);
bind('btn-play-games', async () => {
  if (!(await playGames.showAchievements())) toast(playGames.lastError ? `PLAY GAMES: ${playGames.lastError.toUpperCase()}` : 'PLAY GAMES UNAVAILABLE');
  else syncPlayGames();
});
bind('btn-shop', () => {
  renderShop();
  hideScreens();
  $('screen-shop').classList.remove('hidden');
});
bind('btn-shop-close', showTitle);
// The animated card for the result on screen, made while the player reads it.
const share = { clip: null, name: '', busy: false };
function prepareShare(name, card) {
  share.clip?.cancel();
  share.name = `pixel-golf-${name}.gif`;
  share.clip = createShareClip({
    pixel,
    theme: themeFor(course.theme),
    gear: {
      ball: progress.equipped(),
      club: progress.club(),
      trail: progress.equippedItem('trails'),
      flag: progress.equippedItem('flags'),
      fx: progress.equippedItem('fx'),
    },
    card: { ...card, link: SHARE_URL.replace(/^https:\/\/|\/$/g, '') },
    camAxes: { quaternion: camera.quaternion, back: camBack, up: camUp },
  });
}
async function shareResult() {
  if (share.busy) return;
  share.busy = true;
  const { clip, name } = share;
  const { shareText } = game;
  if (!clip.done) toast('MAKING YOUR CLIP...', 1200);
  // Browsers only allow sharing shortly after a tap, so don't wait forever.
  const bytes = await Promise.race([clip.ready, new Promise((r) => setTimeout(r, native.isNative ? 8000 : 3500, null))]);
  const r = await native.share(shareText, bytes && { name, bytes });
  share.busy = false;
  analytics.track('share', { content_type: course.cup ? 'cup_result' : 'daily_result', method: r || 'share' });
  if (r === 'copied') toast('COPIED TO CLIPBOARD');
}
bind('btn-share', shareResult);
bind('btn-cup-share', shareResult);
bind('btn-cup-board', async () => {
  if (!(await playGames.showLeaderboard('cup'))) toast(playGames.lastError ? `PLAY GAMES: ${playGames.lastError.toUpperCase()}` : 'PLAY GAMES UNAVAILABLE');
  else syncPlayGames();
});
bind('btn-remind', async () => {
  if (await enableReminders()) $('btn-remind').classList.add('hidden');
});
bind('btn-daily-done', async () => {
  await ads.maybeInterstitial('round');
  showTitle();
});
bind('btn-reminders', async () => {
  if (progress.data.reminders.enabled) {
    progress.setReminders(false);
    native.cancelReminder();
  } else {
    await enableReminders();
  }
  analytics.track('settings_change', { setting: 'reminders', value: progress.data.reminders.enabled ? 'on' : 'off' });
  $('btn-reminders').textContent = `REMINDERS: ${progress.data.reminders.enabled ? 'ON' : 'OFF'}`;
});
bind('btn-random', startRandom);
bind('btn-new-map', () => {
  trackQuit('new_map');
  setPaused(false);
  endTrial();
  startRandom();
});
bind('btn-report', showReport);
bind('btn-report-end', showReport);
bind('btn-report-close', closeReport);
$('map-stars').addEventListener('click', (e) => {
  const n = Number(e.target.closest('[data-stars]')?.dataset.stars);
  if (!n || !feedback.rate(course.random.code, n, mapInfo())) return;
  sfx.click();
  showMapRating();
});
$('report-list').addEventListener('click', (e) => {
  const id = e.target.closest('[data-problem]')?.dataset.problem;
  if (!id) return;
  sfx.click();
  feedback.report(course.random.code, id, mapInfo());
  closeReport();
  toast('THANKS FOR THE REPORT!');
});
bind('btn-courses', () => {
  renderCourses();
  prepareRandom();
  hideScreens();
  $('screen-courses').classList.remove('hidden');
});
bind('btn-courses-close', showTitle);
bind('btn-round', () => newGame(game.courseIndex));
bind('btn-holes-close', () => {
  renderCourses();
  hideScreens();
  showTitleScene();
  $('screen-courses').classList.remove('hidden');
});
bind('btn-retry', () => {
  $('btn-next').classList.add('hidden');
  holeMulti.hide();
  $('btn-retry').classList.add('hidden');
  hideBanner();
  startHole(game.single ?? 0);
});
bind('btn-next', nextHole);
bind('btn-menu', () => setPaused(!game.paused));
bind('btn-resume', () => setPaused(false));
bind('btn-restart', () => {
  trackQuit('restart');
  setPaused(false);
  // A cup is one three-hole score, so restarting means the whole cup.
  if (course.cup) newGame(course);
  else startHole(game.holeIndex);
});
bind('btn-scorecard', () => {
  setPaused(false);
  game.paused = true;
  showScorecard(false);
});
bind('btn-sound', () => {
  sfx.setEnabled(!sfx.enabled);
  $('btn-sound').textContent = `SOUND: ${sfx.enabled ? 'ON' : 'OFF'}`;
  analytics.track('settings_change', { setting: 'sound', value: sfx.enabled ? 'on' : 'off' });
});
// The player's Share stats answer, from the pause menu or the question.
async function setStatsChoice(on) {
  if (!on) analytics.track('settings_change', { setting: 'share_stats', value: 'off' });
  progress.setStatsChoice(on);
  await analytics.refresh();
  if (on) analytics.track('settings_change', { setting: 'share_stats', value: 'on' });
  $('btn-stats').textContent = `SHARE STATS: ${analytics.canSend ? 'ON' : 'OFF'}`;
}
bind('btn-stats', () => setStatsChoice(!analytics.canSend));

// Asked once, on the title screen, where an answer is needed (see
// src/analytics.js). Closing it with Back leaves stats off and asks again next
// time the game starts.
let statsDismissed = false;
function maybeAskStats() {
  if (statsDismissed || game.state !== 'title' || !analytics.needsChoice) return;
  $('screen-stats').classList.remove('hidden');
}
function closeStatsQuestion() {
  $('screen-stats').classList.add('hidden');
}
bind('btn-stats-yes', () => {
  closeStatsQuestion();
  setStatsChoice(true);
});
bind('btn-stats-no', () => {
  closeStatsQuestion();
  setStatsChoice(false);
});
bind('btn-ghost', () => {
  ghosts.setEnabled(!ghosts.enabled);
  $('btn-ghost').textContent = `GHOST: ${ghosts.enabled ? 'ON' : 'OFF'}`;
});
bind('btn-quit', () => {
  trackQuit('quit');
  setPaused(false);
  endTrial();
  if (game.single != null) showHoles(game.courseIndex, game.single);
  else showTitle();
});
bind('btn-view', () => {
  cam.overview = !cam.overview;
  game.introTimer = 0;
});
bind('btn-card-close', async () => {
  if ($('btn-card-close').dataset.final) {
    await ads.maybeInterstitial('round');
    showTitle();
  } else {
    hideScreens();
    game.paused = false;
  }
});

// ---------------------------------------------------------------------------
// Main loop

let lastFrame = performance.now();
const tmpQ = new THREE.Quaternion();
const tmpAxis = new THREE.Vector3();

function update(realDt) {
  const co = game.course;
  const b = game.ball;
  const running = !game.paused;

  // Slow motion as the ball closes in on the cup: game time runs slower,
  // while the camera keeps easing in real time.
  if (running) {
    const goal = game.state === 'roll' && !cam.overview ? slowmoGoal(b, co.hole) : 0;
    updateSlowmo(slowmo, goal, realDt);
  }
  const dt = realDt * timeScale(slowmo.k);
  const fx = Math.round(slowmo.k * 50) / 50;
  if (slowmoFx && fx !== slowmoFxShown) {
    slowmoFxShown = fx;
    slowmoFx.style.opacity = String(fx);
  }

  if (running) {
    game.time += dt;
    // Fixed-step physics.
    if (game.state === 'roll') {
      game.acc += dt;
      const events = [];
      let steps = 0;
      while (game.acc >= DT && steps < 40) {
        const px = b.x, pz = b.z;
        stepBall(b, co, game.time - game.acc, events);
        game.acc -= DT;
        steps++;
        // Rolling rotation.
        const mx = b.x - px, mz = b.z - pz;
        const dist = Math.hypot(mx, mz);
        if (dist > 0) {
          tmpAxis.set(mz, 0, -mx).normalize();
          tmpQ.setFromAxisAngle(tmpAxis, dist / BALL_R);
          ballMesh.quaternion.premultiply(tmpQ);
        }
        if (!b.moving) break;
      }
      if (!b.moving) game.acc = 0;
      if (b.moving && Math.hypot(b.vx, b.vz) > 0.6) {
        game.trailT = (game.trailT || 0) - dt;
        if (game.trailT <= 0) {
          game.trailT = 0.035;
          spawnTrail(b, co);
        }
      }
      if (b.moving) game.recorder.sample(dt, b.x, b.z);
      handleEvents(events);
    }
    game.ghost?.advance(dt);

    // Pistons can shove a ball that's sitting still (no stroke counted).
    if (game.state === 'aim' && co.blocks.length && pushResting(b, co, game.time)) {
      cancelAim();
      game.state = 'roll';
      game.acc = 0;
      sfx.wall(3);
      vibrate(15);
    }

    if (game.state === 'water') {
      game.stateTimer -= dt;
      if (game.stateTimer <= 0) {
        b.x = b.lastSafe.x;
        b.z = b.lastSafe.z;
        ballMesh.visible = true;
        if (game.strokes >= MAX_STROKES) holeFinished(true);
        else game.state = 'aim';
      }
    }
  }

  if (running && game.state === 'title' && game.demo) updateDemo(dt);

  game.view.update(game.time, dt, game.ball);
  updateParticles(dt);

  // Ball visual.
  let by = heightAt(co, b.x, b.z) + BALL_R;
  let bx = b.x, bz = b.z;
  const sinking = game.state === 'sunk' || (game.state === 'title' && game.demo?.phase === 'sunk');
  if (sinking && game.sinkAnim > 0) {
    game.sinkAnim = Math.min(1, game.sinkAnim + dt * 3);
    const k = game.sinkAnim;
    bx = THREE.MathUtils.lerp(b.x, co.hole.x, k);
    bz = THREE.MathUtils.lerp(b.z, co.hole.z, k);
    by -= k * 0.22;
    if (k >= 1) {
      b.x = co.hole.x;
      b.z = co.hole.z;
    }
  }
  ballMesh.position.set(bx, by, bz);
  shadowBlob.visible = ballMesh.visible && !sinking;
  shadowBlob.position.set(bx + 0.03, heightAt(co, bx, bz) + 0.004, bz + 0.02);

  // Ghost of your best run, hidden while it sits on top of your own ball.
  const gp = game.state === 'title' || !ghosts.enabled ? null : game.ghost?.position();
  ghostMesh.visible = !!gp && Math.hypot(gp[0] - bx, gp[1] - bz) > BALL_R * 1.5;
  if (ghostMesh.visible) ghostMesh.position.set(gp[0], heightAt(co, gp[0], gp[1]) + BALL_R, gp[1]);

  // Flag hops when you sink it.
  if (game.view.flag) {
    const f = game.view.flag;
    const target = sinking ? 0.35 + Math.abs(Math.sin(game.time * 6)) * 0.12 : 0;
    f.position.y += (game.view.cupY + target - f.position.y) * Math.min(1, dt * 10);
  }

  updateAimVisual(dt);

  // Camera.
  let goalTarget, goalWpp;
  if (game.state === 'title') {
    const ov = overviewFor(co);
    // Frame the demo ball and the cup together, closer in than the overview.
    const span = Math.hypot(co.hole.x - bx, co.hole.z - bz) + 3;
    goalTarget = new THREE.Vector3(bx, 0, bz).lerp(new THREE.Vector3(co.hole.x, 0, co.hole.z), 0.4);
    goalTarget.x += Math.sin(game.time * 0.3) * 0.4;
    goalWpp = THREE.MathUtils.clamp(span / (pixel.width * 0.75), PLAY_WPP * 1.15, ov.wpp);
  } else if (cam.overview || game.introTimer > 0) {
    const ov = overviewFor(co);
    goalTarget = ov.target;
    goalWpp = ov.wpp;
    game.introTimer -= dt;
  } else {
    // Follow the ball, peeking a little toward the cup.
    const toHole = new THREE.Vector3(co.hole.x - b.x, 0, co.hole.z - b.z);
    const len = toHole.length();
    if (len > 0) toHole.multiplyScalar(Math.min(len * 0.3, 1.5) / len);
    goalTarget = new THREE.Vector3(bx, by - BALL_R, bz).add(toHole);
    goalWpp = cam.playWpp;
    if (slowmo.k > 0) {
      // Push in on the ball and the cup together.
      const mid = new THREE.Vector3((bx + co.hole.x) / 2, by - BALL_R, (bz + co.hole.z) / 2);
      goalTarget.lerp(mid, slowmo.k);
      goalWpp *= zoomScale(slowmo.k);
    }
  }
  const k = 1 - Math.exp(-realDt * (4 + 4 * slowmo.k));
  cam.target.lerp(goalTarget, k);
  if (!pinchStart) cam.wpp += (goalWpp - cam.wpp) * k;
  applyCamera();
}

function frame() {
  requestAnimationFrame(frame);
  const now = performance.now();
  const dt = Math.min((now - lastFrame) / 1000, 1 / 20);
  lastFrame = now;
  update(dt);
  buildRandom();
  pixel.render(scene, camera);
  // Hurry when the player is already waiting to share.
  share.clip?.step(share.busy ? 40 : 6);
}

// Whole screen pixels per logo pixel, near 2.5 CSS pixels (less on narrow phones).
function sizeLogo() {
  const img = document.querySelector('.logo img');
  const dpr = window.devicePixelRatio || 1;
  const target = Math.min(2.5, window.innerWidth / 156);
  const scale = Math.max(1, Math.round(target * dpr - 0.01)) / dpr;
  img.style.width = `${img.getAttribute('width') * scale}px`;
}
sizeLogo();

window.addEventListener('resize', () => {
  pixel.resize();
  sizeLogo();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.state !== 'title' && game.state !== 'done') setPaused(true);
});
// Prevent iOS double-tap zoom / scroll bounce.
// (Menu panels are the exception: they scroll their own lists.)
document.addEventListener(
  'touchmove',
  (e) => {
    if (!e.target.closest?.('.panel')) e.preventDefault();
  },
  { passive: false },
);
document.addEventListener('gesturestart', (e) => e.preventDefault());

// Debug hook for automated tests.
window.__pixelGolf = { cam, aim, game, progress, ghosts, randomMaps, startRandom, createMapBuilder, startDaily, startCup, showTitle, COURSES, shootAt: (dx, dz, p) => { aim.dir.set(dx, dz).normalize(); aim.power = p; takeShot(); }, startHole, newGame };

showTitle();
frame();

// Android: hardware back button and app backgrounding.
native.onBack(() => {
  if (!$('screen-stats').classList.contains('hidden')) {
    statsDismissed = true;
    closeStatsQuestion();
  } else if (!$('screen-holes').classList.contains('hidden')) {
    $('btn-holes-close').click();
  } else if (['screen-shop', 'screen-daily', 'screen-courses', 'screen-awards'].some((id) => !$(id).classList.contains('hidden'))) {
    showTitle();
  } else if (!$('screen-report').classList.contains('hidden')) {
    closeReport();
  } else if (!$('screen-card').classList.contains('hidden')) {
    $('btn-card-close').click();
  } else if (game.state === 'title') {
    native.exit();
  } else {
    setPaused(!game.paused);
  }
});
if (native.isNative && !storage.getItem(SAVE_KEY)) {
  native.restore().then((raw) => {
    if (!raw) return;
    try {
      progress.replace(JSON.parse(raw));
      setBallSkin(ballMesh, gear.ball());
      if (game.state === 'title') refreshTitle();
    } catch {}
  });
}

// Automatic sign-in runs at app start; pick up its result (after any native
// save restore above has had a moment to land) and sync what's already earned.
if (playGames.available) {
  setTimeout(
    () =>
      // connect() syncs earned awards and scores on sign-in (onSignIn).
      playGames.connect().then(syncUserProps),
    1500,
  );
}

native.appVersion().then((v) => {
  if (v) document.getElementById('app-version').textContent = ` · v${v}`;
});

native.onBackground(() => {
  feedback.flush();
  if (game.state !== 'title' && game.state !== 'done') setPaused(true);
});

if ('serviceWorker' in navigator && import.meta.env.PROD && !native.isNative) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
