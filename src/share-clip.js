// The animated card sent with a shared result: the game's logo, a putt off the
// tee into the cup with the player's own ball, club, trail and flag, and the
// score. The hole in the clip is a made-up one in the same theme, so sharing
// never gives away how the daily or cup holes are played.
//
// Making it takes a second or two, so it's done a slice at a time (`step`)
// while the result screen is up.
import * as THREE from 'three';
import { parseLevel, heightAt, BALL_R } from './course.js';
import { createBall, shoot, stepBall, DT } from './physics.js';
import { CourseView, createBallMesh, createClubMesh } from './world.js';
import { trailColors } from './unlockables.js';
import { createGif } from './share-gif.js';
import logoUrl from './logo.png';
import { DEMO_HOLE, DEMO_SHOT } from './share-hole.js';

export const CARD_W = 200;
export const CARD_H = 288;
const SCALE = 3;
const FRAME_MS = 60;
const PULL_AT = 0.4;
const HIT_AT = 1.0;
const LENGTH = 4.2;
const FRAMES = Math.round((LENGTH * 1000) / FRAME_MS);
const WPP = 0.0375; // world units per card pixel
const GEAR = 1.4; // ball and club are drawn a bit bigger than life, so they read on a phone

const INK = '#1a1426';
const PAPER = '#fff6e0';
const ACCENT = '#ffd166';
const MUTED = '#b9adcf';

// ---------------------------------------------------------------------------
// The still parts: logo and score panel

// Jersey 10 is drawn on a grid of 75 units in a 1400-unit em, so at this size one
// of its pixels is one card pixel.
const FONT = 1400 / 75;
function text(ctx, str, x, y, color, { size = 1, align = 'left' } = {}) {
  ctx.font = `${FONT * size}px "Jersey 10"`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = color;
  const w = Math.round(ctx.measureText(str).width);
  ctx.fillText(str, align === 'right' ? x - w : align === 'center' ? Math.round(x - w / 2) : x, y);
}

// `card`: { title, tag, result, strokes, detail, link }. blend() makes the
// smoothed edges of canvas text crisp.
async function drawOverlay(card) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const logo = new Image();
  logo.src = logoUrl;
  await Promise.all([logo.decode(), document.fonts.load(`${FONT}px "Jersey 10"`)]);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(logo, Math.round((CARD_W - logo.width) / 2), 7);

  const x = 8, w = CARD_W - 16, h = 82, y = CARD_H - h - 7;
  ctx.fillStyle = INK;
  ctx.fillRect(x + 1, y, w - 2, h);
  ctx.fillRect(x, y + 1, w, h - 2);
  ctx.fillStyle = ACCENT;
  ctx.fillRect(x + 2, y + 2, w - 4, 16);
  text(ctx, card.title, x + 7, y + 15, INK);
  if (card.tag) text(ctx, card.tag, x + w - 7, y + 15, INK, { align: 'right' });
  text(ctx, card.result, x + 7, y + 44, PAPER, { size: 2 });
  text(ctx, card.strokes, x + 7, y + 60, ACCENT);
  text(ctx, card.detail, x + w - 7, y + 60, PAPER, { align: 'right' });
  text(ctx, card.link, x + 7, y + 75, MUTED);

  return ctx.getImageData(0, 0, CARD_W, CARD_H).data;
}

// Lays the still parts over a rendered frame.
function blend(frame, overlay) {
  for (let i = 0; i < frame.length; i += 4) {
    if (overlay[i + 3] < 128) continue;
    frame[i] = overlay[i];
    frame[i + 1] = overlay[i + 1];
    frame[i + 2] = overlay[i + 2];
  }
}

// ---------------------------------------------------------------------------
// The putt

function createPutt(theme, gear, camAxes) {
  const course = parseLevel(DEMO_HOLE);
  const scene = new THREE.Scene();
  const view = new CourseView(course, theme);
  view.setFlag(gear.flag);
  scene.add(view.group);
  scene.add(new THREE.HemisphereLight(...theme.hemi));
  const sun = new THREE.DirectionalLight(...theme.sun);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.02;
  sun.position.set(course.w / 2 - 6, 14, course.h / 2 + 4);
  sun.target.position.set(course.w / 2, 0, course.h / 2);
  Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 40 });
  scene.add(sun, sun.target);

  const camera = new THREE.OrthographicCamera(
    (-CARD_W / 2) * WPP, (CARD_W / 2) * WPP, (CARD_H / 2) * WPP, (-CARD_H / 2) * WPP, 0.1, 100,
  );
  camera.quaternion.copy(camAxes.quaternion);
  camera.position
    .set(course.w / 2, 0, course.h / 2)
    .addScaledVector(camAxes.back, 40)
    .addScaledVector(camAxes.up, 4.3 * WPP); // centred between the logo and the panel
  camera.updateMatrixWorld();

  const ball = createBall(course.tee.x, course.tee.z);
  const ballMesh = createBallMesh(gear.ball);
  ballMesh.scale.setScalar(GEAR);
  scene.add(ballMesh);
  const club = createClubMesh(gear.club);
  const dirX = Math.cos(DEMO_SHOT.angle), dirZ = Math.sin(DEMO_SHOT.angle);
  club.position.set(ball.x, heightAt(course, ball.x, ball.z), ball.z);
  club.rotation.y = Math.atan2(-dirZ, dirX);
  club.scale.setScalar(GEAR);
  scene.add(club);

  const cubeGeo = new THREE.BoxGeometry(0.11, 0.11, 0.11);
  const mats = new Map();
  const matFor = (c) => mats.get(c) ?? mats.set(c, new THREE.MeshBasicMaterial({ color: c })).get(c);
  let bits = [];
  const burst = (x, y, z, colors, n, { speed, up, life, gravity }) => {
    for (let i = 0; i < n; i++) {
      const mesh = new THREE.Mesh(cubeGeo, matFor(colors[i % colors.length]));
      mesh.position.set(x, y, z);
      scene.add(mesh);
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.4 + Math.random() * 0.6);
      bits.push({ mesh, vx: Math.cos(a) * s, vy: up * (0.5 + Math.random() * 0.7), vz: Math.sin(a) * s, life: life * (0.6 + Math.random() * 0.4), gravity });
    }
  };

  const axis = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const back = -(0.12 + 0.55 * DEMO_SHOT.power);
  let t = 0, acc = 0, hit = false, sunkAt = null;
  const events = [];

  return {
    scene,
    camera,
    advance(dt) {
      t += dt;
      if (!hit && t >= HIT_AT) {
        hit = true;
        shoot(ball, dirX, dirZ, DEMO_SHOT.power);
      }
      if (ball.moving) {
        acc += dt;
        while (acc >= DT && ball.moving) {
          acc -= DT;
          const px = ball.x, pz = ball.z;
          events.length = 0;
          stepBall(ball, course, t, events);
          const mx = ball.x - px, mz = ball.z - pz;
          const d = Math.hypot(mx, mz);
          if (d > 0) ballMesh.quaternion.premultiply(quat.setFromAxisAngle(axis.set(mz, 0, -mx).normalize(), d / (BALL_R * GEAR)));
          if (events.some((e) => e.type === 'sink')) sunkAt = t;
        }
        const colors = trailColors(gear.trail, gear.ball, t);
        const { speed = 0.15, up = 0.4, life = 0.45, gravity = 0 } = gear.trail;
        if (colors.length && sunkAt == null) burst(ball.x, heightAt(course, ball.x, ball.z) + BALL_R * 0.6, ball.z, colors, 2, { speed, up, life, gravity });
        if (sunkAt != null) {
          const { x, z } = course.hole;
          const o = gear.fx.float
            ? { speed: 0.7, up: 1.6, life: 1.8, gravity: -0.6 }
            : gear.fx.fountain
              ? { speed: 1.1, up: 5, life: 1.6, gravity: 9 }
              : { speed: 1.8, up: 4, life: 1.5, gravity: 7 };
          burst(x, 0.1, z, gear.fx.colors, 40, o);
        }
      }

      for (const b of bits) {
        b.life -= dt;
        b.vy -= b.gravity * dt;
        b.mesh.position.x += b.vx * dt;
        b.mesh.position.y += b.vy * dt;
        b.mesh.position.z += b.vz * dt;
        b.mesh.rotation.x += dt * 8;
        b.mesh.rotation.y += dt * 6;
        if (b.life <= 0) scene.remove(b.mesh);
      }
      bits = bits.filter((b) => b.life > 0);

      const k = sunkAt == null ? 0 : Math.min(1, (t - sunkAt) * 4);
      ballMesh.position.set(
        THREE.MathUtils.lerp(ball.x, course.hole.x, k),
        heightAt(course, ball.x, ball.z) + BALL_R * GEAR - k * 0.27,
        THREE.MathUtils.lerp(ball.z, course.hole.z, k),
      );
      const swing = club.userData.swing;
      if (!hit) swing.rotation.z = back * THREE.MathUtils.smoothstep(t, PULL_AT, HIT_AT - 0.1);
      else swing.rotation.z = THREE.MathUtils.lerp(back, 0.7, Math.min(1, (t - HIT_AT + 0.05) / 0.12));
      club.visible = t < HIT_AT + 0.45;
      view.update(t, dt, ball);
      view.flag.position.y = view.cupY + k * (0.35 + Math.abs(Math.sin(t * 6)) * 0.12);
    },
    dispose() {
      view.dispose();
      ballMesh.geometry.dispose();
      club.traverse((o) => o.geometry?.dispose());
      cubeGeo.dispose();
      for (const m of mats.values()) m.dispose();
      sun.dispose();
    },
  };
}

// ---------------------------------------------------------------------------

// Call step() every frame until `done`; `result` then holds the GIF's bytes, or
// null if it couldn't be made (the share falls back to text alone).
export function createShareClip({ pixel, theme, gear, card, camAxes }) {
  let overlay = null;
  let putt = null;
  let target = null;
  let gif = null;
  let frames = [];
  let encoded = 0;
  let settle;
  const ready = new Promise((r) => (settle = r));

  const clip = {
    done: false,
    result: null,
    ready, // resolves with `result`
    // Works for about `ms` milliseconds.
    step(ms = 8) {
      if (clip.done || !overlay) return;
      const end = performance.now() + ms;
      try {
        do work();
        while (!clip.done && performance.now() < end);
      } catch (e) {
        console.warn('share clip failed', e);
        finish(null);
      }
    },
    cancel() {
      if (!clip.done) finish(null);
    },
  };

  function finish(bytes) {
    clip.done = true;
    clip.result = bytes;
    putt?.dispose();
    target?.dispose();
    putt = target = gif = null;
    frames = [];
    settle(bytes);
  }

  function work() {
    if (!putt && !gif) {
      putt = createPutt(theme, gear, camAxes);
      target = pixel.createCapture(CARD_W, CARD_H, theme.sky);
    } else if (frames.length < FRAMES) {
      putt.advance(frames.length ? FRAME_MS / 1000 : 0);
      const frame = target.read(putt.scene, putt.camera);
      blend(frame, overlay);
      frames.push(frame);
    } else if (!gif) {
      // Confetti is too small to win palette slots of its own, so ask for them.
      const samples = [0, 0.45, 0.65, 0.75].map((k) => frames[Math.floor(k * FRAMES)]);
      const trail = [0, 1, 2, 3, 4, 5].flatMap((i) => trailColors(gear.trail, gear.ball, (i + 0.5) / 12)); // a rainbow's six turns
      gif = createGif(CARD_W, CARD_H, SCALE, samples, [...gear.fx.colors, ...trail]);
    } else {
      gif.add(frames[encoded], FRAME_MS);
      if (++encoded === FRAMES) finish(gif.finish());
    }
  }

  drawOverlay(card).then(
    (o) => (overlay = o),
    () => clip.cancel(),
  );
  return clip;
}
