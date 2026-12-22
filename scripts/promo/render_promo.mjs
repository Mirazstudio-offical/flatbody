/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createCanvas, loadImage } from 'canvas';

const FPS = 30;
const DURATION = 56.0;
const TOTAL_FRAMES = Math.round(FPS * DURATION); // 1680 frames
const RAW_ROOT = '/tmp/promo_raw';
const AUDIO_PATH = '/tmp/promo_audio.wav';

const fmtArg = process.argv.find((a) => a.startsWith('--format='));
const FORMAT = fmtArg ? fmtArg.split('=')[1] : '16x9';
if (FORMAT !== '16x9' && FORMAT !== '9x16') {
  console.error('Usage: node render_promo.mjs --format=16x9|9x16');
  process.exit(1);
}

const W = FORMAT === '16x9' ? 1920 : 1080;
const H = FORMAT === '16x9' ? 1080 : 1920;
const OUT_MP4 = FORMAT === '16x9' ? 'promo/flatbody-promo-16x9.mp4' : 'promo/flatbody-promo-9x16.mp4';

fs.mkdirSync('promo', { recursive: true });

// Brand Palette matching src/components/mainMenu.css & public/favicon.svg
const C = {
  bg: '#0d0e10',
  panel: 'rgba(16, 17, 20, 0.90)',
  panelSolid: '#121316',
  border: 'rgba(224, 171, 69, 0.38)',
  borderSoft: 'rgba(255, 255, 255, 0.12)',
  amber: '#e0ab45',
  amberBright: '#f4c76b',
  amberDeep: '#c9922b',
  text: '#f1eee8',
  muted: '#a7a296',
  red: '#e85d4a',
  green: '#5bc47c',
};

const FONT_HEAD = '"Noto Sans Display", "Noto Sans", "Liberation Sans"';
const FONT_BODY = '"Noto Sans", "Liberation Sans"';
const FONT_MONO = '"JetBrains Mono", "Liberation Mono"';

// Easing helpers
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const easeOutCubic = (x) => 1 - Math.pow(1 - clamp01(x), 3);
const easeInOutCubic = (x) => {
  const t = clamp01(x);
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
};

// Chapters definition (total = 56.0s)
const CHAPTERS = [
  {
    id: 1, start: 0.0, end: 4.5,
    kicker: '01 // ОБЗОР ИГРЫ',
    title: 'FLATBODY',
    sub: 'Браузерный 2D симулятор вождения и жизни в открытом мире',
    chips: ['2D SOFTBODY', 'БЕЗ УСТАНОВКИ', 'ПК И ТЕЛЕФОН'],
  },
  {
    id: 2, start: 4.5, end: 10.5,
    kicker: '02 // МИР И АВТОПАРК',
    title: 'ОТКРЫТЫЙ МИР И 30+ МАШИН',
    sub: 'Степной Край 52×30 км, Краш-полигон и реальные города OSM + Overture',
    chips: ['52 × 30 КМ', 'OSM + OVERTURE', 'ТЮНИНГ ДВС И КПП'],
  },
  {
    id: 3, start: 10.5, end: 16.5,
    kicker: '03 // ГОРОД И ФИЗИКА',
    title: 'ЖИВОЙ ГОРОД И ДИНАМИКА',
    sub: 'Реалистичное сцепление шин, работа подвески, городской трафик и пешеходы',
    chips: ['ФИЗИКА ШИН', 'РАБОТА ПОДВЕСКИ', 'АКПП И МКПП'],
  },
  {
    id: 4, start: 16.5, end: 23.0,
    kicker: '04 // NODE-BEAM СИМУЛЯЦИЯ',
    title: 'SOFTBODY ФИЗИКА УДАРОВ',
    sub: 'Пластичная деформация кузова, разрыв узлов и 0.25x Slow-Motion разбор',
    chips: ['NODE-BEAM СЕТКА', '0.25X SLOW-MO', 'ДЕФОРМАЦИЯ РАМЫ'],
  },
  {
    id: 5, start: 23.0, end: 28.5,
    kicker: '05 // БОРТОВАЯ МЕХАНИКА',
    title: 'ПОЛНЫЙ КОНТРОЛЬ АВТО',
    sub: 'Приборная панель, свет, поворотники, дворники, зажигание и климат',
    chips: ['БОРТОВАЯ ПАНЕЛЬ', 'СТАРТЕР И ДВС', 'АВТОСЕРВИС'],
  },
  {
    id: 6, start: 28.5, end: 35.0,
    kicker: '06 // ТЯЖЁЛАЯ ТЕХНИКА',
    title: 'ГРУЗОВИКИ И СПЕЦТЕХНИКА',
    sub: 'КАМАЗ 4x2–8x4 с прицепами, трактор МТЗ-82, экскаватор, кран и отвал',
    chips: ['КАМАЗ И ПРИЦЕПЫ', 'МТЗ И ЭКСКАВАТОР', 'ПОЛНЫЙ ПРИВОД'],
  },
  {
    id: 7, start: 35.0, end: 41.5,
    kicker: '07 // ПОГОДА, НОЧЬ И GPS',
    title: 'НОЧНОЙ СВЕТ, ПОГОДА И КАРТА',
    sub: 'Динамические фары, дождь и гололёд, поезда на Ж/Д и карта мира',
    chips: ['ФАРЫ В ТЕМНОТЕ', 'ДОЖДЬ И ГОЛОЛЁД', 'GPS НАВИГАЦИЯ'],
  },
  {
    id: 8, start: 41.5, end: 49.0,
    kicker: '08 // РЕЖИМ КАРЬЕРЫ',
    title: 'ЖИЗНЬ И ЗДОРОВЬЕ ГЕРОЯ',
    sub: 'Выход из авто, карманы и рюкзак, питание, температура и осмотр травм',
    chips: ['КАРМАНЫ И РЮКЗАК', 'АНАТОМИЯ И ТРАВМЫ', 'ПОКУПКА ЖИЛЬЯ'],
  },
  {
    id: 9, start: 49.0, end: 56.0,
    kicker: '09 // МУЛЬТИПЛЕЕР И МОДЫ',
    title: 'ОНЛАЙН, МОДЫ И СТАРТ',
    sub: 'P2P-серверы с друзьями, моды .fbmod и редактор карт прямо в браузере',
    chips: ['P2P СЕРВЕРЫ', 'МОДЫ .FBMOD', 'ИГРАЙ БЕСПЛАТНО'],
  },
];

// Shot sequence covering 0..56s with exact frame ranges from /tmp/promo_raw
const SHOTS = [
  // Ch 1 (0.0 - 4.5): Animated Logo Intro (0-1.9s) -> Main Menu (1.9-4.5s)
  { start: 0.0, end: 1.9, type: 'intro', dir: 'menu_main', from: 1, to: 1, zoomA: 1.0, zoomB: 1.04, focus: [0.5, 0.5] },
  { start: 1.9, end: 4.5, type: 'ui', dir: 'menu_main', from: 1, to: 4, zoomA: 1.0, zoomB: 1.06, focus: [0.22, 0.45], loupeTitle: 'ГЛАВНОЕ МЕНЮ · ВЫБОР РЕЖИМА' },

  // Ch 2 (4.5 - 10.5): Maps -> OSM -> Sport -> SUV
  { start: 4.5, end: 6.1, type: 'ui', dir: 'menu_maps', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.76, 0.48], loupeTitle: 'СТЕПНОЙ КРАЙ · 52 × 30 КМ' },
  { start: 6.1, end: 7.7, type: 'ui', dir: 'menu_osm', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.76, 0.48], loupeTitle: 'РЕАЛЬНЫЕ ГОРОДА OSM + OVERTURE' },
  { start: 7.7, end: 9.1, type: 'ui', dir: 'gar_sport', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.80, 0.50], loupeTitle: 'ТЮНИНГ ДВС, КПП, ТУРБО И ШИН' },
  { start: 9.1, end: 10.5, type: 'ui', dir: 'gar_suv', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.80, 0.50], loupeTitle: 'ВНЕДОРОЖНИКИ 4X4 И ПИКАПЫ' },

  // Ch 3 (10.5 - 16.5): City Drive + Clean F8 Boulevard
  { start: 10.5, end: 14.3, type: 'action', dir: 'city_drive', from: 3, to: 23, zoomA: 1.04, zoomB: 1.12, focus: [0.47, 0.48] },
  { start: 14.3, end: 16.5, type: 'action', dir: 'career_city', from: 1, to: 15, zoomA: 1.02, zoomB: 1.10, focus: [0.47, 0.45] },

  // Ch 4 (16.5 - 23.0): Softbody Crash Impact + Slow-Mo Mesh
  { start: 16.5, end: 19.6, type: 'action', dir: 'crash_impact', from: 0, to: 17, zoomA: 1.06, zoomB: 1.24, focus: [0.48, 0.46], softbodyOverlay: true },
  { start: 19.6, end: 23.0, type: 'action', dir: 'crash_live', from: 9, to: 21, zoomA: 1.08, zoomB: 1.22, focus: [0.54, 0.42], softbodyOverlay: true },

  // Ch 5 (23.0 - 28.5): Vehicle Board Menu & Mechanics
  { start: 23.0, end: 28.5, type: 'ui', dir: 'engine_bay', from: 0, to: 5, zoomA: 1.0, zoomB: 1.06, focus: [0.49, 0.46], loupeTitle: 'БОРТОВАЯ ПАНЕЛЬ · СВЕТ, СТАРТЕР, КЛИМАТ' },

  // Ch 6 (28.5 - 35.0): Trucks & Special Machinery
  { start: 28.5, end: 30.8, type: 'ui', dir: 'gar_trucks', from: 0, to: 3, zoomA: 1.0, zoomB: 1.06, focus: [0.52, 0.56], loupeTitle: 'КАМАЗ 4X2–8X4 · ТЯЖЁЛОЕ ШАССИ' },
  { start: 30.8, end: 33.1, type: 'ui', dir: 'gar_special', from: 0, to: 3, zoomA: 1.0, zoomB: 1.06, focus: [0.52, 0.56], loupeTitle: 'МТЗ-82, ЭКСКАВАТОР, КРАН, ОТВАЛ' },
  { start: 33.1, end: 35.0, type: 'action', dir: 'kamaz', from: 2, to: 15, zoomA: 1.08, zoomB: 1.18, focus: [0.47, 0.52] },

  // Ch 7 (35.0 - 41.5): Night Rain Headlights + GPS Full Map
  { start: 35.0, end: 38.8, type: 'action', dir: 'night_real', from: 3, to: 19, zoomA: 1.04, zoomB: 1.14, focus: [0.50, 0.46] },
  { start: 38.8, end: 41.5, type: 'ui', dir: 'full_map', from: 0, to: 5, zoomA: 1.0, zoomB: 1.06, focus: [0.44, 0.50], loupeTitle: 'GPS КАРТА · ВОКЗАЛ, РЕКА, РАЙОНЫ' },

  // Ch 8 (41.5 - 49.0): Walking + Inventory + Self-Inspection
  { start: 41.5, end: 44.0, type: 'action', dir: 'walk', from: 0, to: 11, zoomA: 1.06, zoomB: 1.16, focus: [0.47, 0.50] },
  { start: 44.0, end: 46.5, type: 'ui', dir: 'inventory', from: 0, to: 4, zoomA: 1.0, zoomB: 1.05, focus: [0.52, 0.48], loupeTitle: 'ИНВЕНТАРЬ · КАРМАНЫ И РЮКЗАК' },
  { start: 46.5, end: 49.0, type: 'ui', dir: 'inspection', from: 0, to: 4, zoomA: 1.0, zoomB: 1.05, focus: [0.28, 0.54], loupeTitle: 'ОСМОТР ТЕЛА · ПУЛЬС, ТРАВМЫ, ЖАЖДА' },

  // Ch 9 (49.0 - 56.0): Online -> Mods -> Outro CTA
  { start: 49.0, end: 50.8, type: 'ui', dir: 'online', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.35, 0.52], loupeTitle: 'ОНЛАЙН · P2P КОМНАТЫ И СЕРВЕРЫ' },
  { start: 50.8, end: 52.5, type: 'ui', dir: 'mods', from: 0, to: 3, zoomA: 1.0, zoomB: 1.05, focus: [0.50, 0.50], loupeTitle: 'МОДЫ .FBMOD И РЕДАКТОР КАРТ' },
  { start: 52.5, end: 56.0, type: 'outro', dir: 'menu_main', from: 2, to: 4, zoomA: 1.04, zoomB: 1.0, focus: [0.5, 0.5] },
];

async function loadAllImages() {
  const dirs = new Set(SHOTS.map((s) => s.dir));
  const cache = new Map();
  let total = 0;
  for (const d of dirs) {
    const p = path.join(RAW_ROOT, d);
    const files = fs.readdirSync(p).filter((f) => f.endsWith('.jpg')).sort();
    const imgs = await Promise.all(files.map((f) => loadImage(path.join(p, f))));
    cache.set(d, imgs);
    total += imgs.length;
  }
  console.log(`Loaded ${total} source frames across ${cache.size} scenes.`);
  return cache;
}

function getShotAt(t) {
  for (let i = 0; i < SHOTS.length; i++) {
    if (t >= SHOTS[i].start && t < SHOTS[i].end) return { shot: SHOTS[i], idx: i };
  }
  return { shot: SHOTS[SHOTS.length - 1], idx: SHOTS.length - 1 };
}

function getChapterAt(t) {
  for (const ch of CHAPTERS) {
    if (t >= ch.start && t < ch.end) return ch;
  }
  return CHAPTERS[CHAPTERS.length - 1];
}

function getShotFrame(cache, shot, t) {
  const imgs = cache.get(shot.dir);
  const progress = clamp01((t - shot.start) / Math.max(0.01, shot.end - shot.start));
  const idxFloat = shot.from + (shot.to - shot.from) * progress;
  const idx = Math.min(imgs.length - 1, Math.max(0, Math.round(idxFloat)));
  return { img: imgs[idx], progress };
}

// Draw rounded rectangle path
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

// Draw animated Flatbody Node-Beam logo (exact geometry from public/favicon.svg!)
function drawNodeBeamLogo(ctx, cx, cy, size, flexAmt = 0, glow = 0.6) {
  ctx.save();
  ctx.translate(cx, cy);
  const half = size * 0.5;

  // Background slate rounded square (#4a463f / obsidian rim)
  roundRect(ctx, -half, -half, size, size, size * 0.22);
  ctx.fillStyle = '#2a2824';
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.035);
  ctx.strokeStyle = C.amber;
  ctx.stroke();

  // Outer softbody box corners with subtle dynamic flex
  const pad = size * 0.31;
  const f = flexAmt * size * 0.07;
  const pts = [
    { x: -pad + f * 0.4, y: -pad + f * 0.6 },
    { x: pad - f * 0.9, y: -pad + f * 0.8 },
    { x: pad - f * 0.5, y: pad - f * 0.2 },
    { x: -pad + f * 0.2, y: pad - f * 0.3 },
  ];

  // Beams
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = C.amberBright;
  ctx.shadowBlur = size * 0.12 * glow;

  // Cross diagonal beams
  ctx.strokeStyle = C.amberDeep;
  ctx.lineWidth = size * 0.048;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[2].x, pts[2].y);
  ctx.moveTo(pts[1].x, pts[1].y);
  ctx.lineTo(pts[3].x, pts[3].y);
  ctx.stroke();

  // Outer chassis beams
  ctx.strokeStyle = C.amberBright;
  ctx.lineWidth = size * 0.068;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < 4; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  ctx.stroke();

  // 4 Nodes (amber outer ring + dark core)
  ctx.shadowBlur = 0;
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, size * 0.088, 0, Math.PI * 2);
    ctx.fillStyle = C.amberBright;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(p.x, p.y, size * 0.044, 0, Math.PI * 2);
    ctx.fillStyle = C.bg;
    ctx.fill();
  }
  ctx.restore();
}

// Draw image cover-fitted into rect (dx, dy, dw, dh) with zoom & focus
function drawImageCover(ctx, img, dx, dy, dw, dh, zoom = 1.0, focusX = 0.5, focusY = 0.5) {
  const sw = img.width;
  const sh = img.height;
  const srcRatio = sw / sh;
  const dstRatio = dw / dh;

  let baseW, baseH;
  if (srcRatio > dstRatio) {
    baseH = sh;
    baseW = sh * dstRatio;
  } else {
    baseW = sw;
    baseH = sw / dstRatio;
  }
  const cropW = baseW / zoom;
  const cropH = baseH / zoom;
  const sx = Math.max(0, Math.min(sw - cropW, sw * focusX - cropW * 0.5));
  const sy = Math.max(0, Math.min(sh - cropH, sh * focusY - cropH * 0.5));
  ctx.drawImage(img, sx, sy, cropW, cropH, dx, dy, dw, dh);
}

// Draw Softbody Crash Telemetry Overlay (for Ch 4)
function drawSoftbodyTelemetry(ctx, x, y, w, h, t) {
  const localT = clamp01((t - 16.5) / 6.5);
  const pulse = Math.sin(t * 9) * 0.5 + 0.5;
  const flex = localT < 0.25 ? Math.sin(localT * 25) * 0.9 : 0.65 * Math.exp(-(localT - 0.25) * 2.2) * Math.cos((localT - 0.25) * 18);

  ctx.save();
  roundRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = 'rgba(13, 14, 16, 0.88)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(224, 171, 69, 0.55)';
  ctx.stroke();

  // Header
  ctx.fillStyle = C.amber;
  ctx.font = `700 16px ${FONT_MONO}`;
  ctx.fillText('SOFTBODY NODE-BEAM // 0.25X', x + 18, y + 30);

  // Deforming wireframe car chassis diagram
  const cx = x + w * 0.5;
  const cy = y + h * 0.52;
  const cw = w * 0.66;
  const ch = h * 0.30;
  const crush = 0.26 * clamp01(localT * 2.2) + Math.abs(flex) * 0.12;

  const nodes = [
    [-cw * 0.5, -ch * 0.5],
    [0, -ch * 0.52],
    [cw * (0.5 - crush), -ch * (0.48 - crush * 0.35)],
    [cw * (0.5 - crush), ch * (0.48 - crush * 0.35)],
    [0, ch * 0.52],
    [-cw * 0.5, ch * 0.5],
  ];

  const beams = [
    [0, 1, 0.1], [1, 2, 0.85], [2, 3, 0.95], [3, 4, 0.85], [4, 5, 0.1], [5, 0, 0.1],
    [1, 4, 0.35], [0, 4, 0.2], [1, 5, 0.2], [1, 3, 0.9], [2, 4, 0.9],
  ];

  ctx.lineWidth = 2.6;
  for (const [a, b, stress] of beams) {
    const s = stress * clamp01(localT * 2.5);
    ctx.strokeStyle = s > 0.65 ? C.red : s > 0.3 ? C.amberBright : C.green;
    ctx.beginPath();
    ctx.moveTo(cx + nodes[a][0], cy + nodes[a][1]);
    ctx.lineTo(cx + nodes[b][0], cy + nodes[b][1]);
    ctx.stroke();
  }

  for (let i = 0; i < nodes.length; i++) {
    const [nx, ny] = nodes[i];
    const isFront = i === 2 || i === 3;
    ctx.beginPath();
    ctx.arc(cx + nx, cy + ny, isFront ? 5.5 + pulse * 1.5 : 4.5, 0, Math.PI * 2);
    ctx.fillStyle = isFront && localT > 0.15 ? C.red : C.amberBright;
    ctx.fill();
  }

  // Stress bar
  const gForce = (localT < 0.2 ? 1.2 + localT * 42 : 9.6 * Math.exp(-(localT - 0.2) * 2.0)).toFixed(1);
  ctx.fillStyle = C.text;
  ctx.font = `700 15px ${FONT_MONO}`;
  ctx.fillText(`ПЕРЕГРУЗКА: ${gForce} G`, x + 18, y + h - 18);
  ctx.fillStyle = C.amber;
  ctx.fillText(`УЗЛЫ: 184  |  СВЯЗИ: 412`, x + w - 210, y + h - 18);
  ctx.restore();
}

// Wrap text into up to maxLines lines fitting maxWidth
function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width <= maxWidth) {
      cur = test;
    } else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Draw full-screen Intro (t < 1.9s) or Outro (t >= 52.5s)
function drawHeroSlate(ctx, t, isOutro, cache) {
  const imgs = cache.get('menu_main');
  const bgImg = imgs[isOutro ? imgs.length - 1 : 1];
  ctx.save();
  ctx.globalAlpha = 0.26;
  drawImageCover(ctx, bgImg, 0, 0, W, H, isOutro ? 1.05 : 1.08, 0.5, 0.5);
  ctx.restore();

  // Ambient radial obsidian vignette
  const grad = ctx.createRadialGradient(W * 0.5, H * 0.45, 40, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
  grad.addColorStop(0, 'rgba(224, 171, 69, 0.14)');
  grad.addColorStop(0.45, 'rgba(13, 14, 16, 0.84)');
  grad.addColorStop(1, 'rgba(10, 11, 13, 0.98)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  const p = isOutro ? easeOutCubic((t - 52.5) / 1.1) : easeOutCubic(t / 0.85);
  const cy = FORMAT === '16x9' ? H * 0.42 : H * 0.40;
  const logoSize = FORMAT === '16x9' ? 148 : 164;
  const flex = isOutro ? Math.sin(t * 2.5) * 0.12 : Math.sin(t * 4.5) * (1 - p) * 0.9;

  ctx.save();
  ctx.globalAlpha = p;
  drawNodeBeamLogo(ctx, W * 0.5, cy - (FORMAT === '16x9' ? 115 : 135) + (1 - p) * 28, logoSize, flex, 0.9);

  // Title
  ctx.textAlign = 'center';
  ctx.fillStyle = C.text;
  ctx.font = `800 ${FORMAT === '16x9' ? 104 : 88}px ${FONT_HEAD}`;
  ctx.fillText('FLATBODY', W * 0.5, cy + (FORMAT === '16x9' ? 36 : 22) + (1 - p) * 20);

  // Amber sweep divider
  const lineW = (FORMAT === '16x9' ? 480 : 380) * p;
  ctx.fillStyle = C.amber;
  ctx.fillRect(W * 0.5 - lineW * 0.5, cy + (FORMAT === '16x9' ? 62 : 48), lineW, 4);

  // Subtitle
  ctx.fillStyle = C.amberBright;
  ctx.font = `700 ${FORMAT === '16x9' ? 28 : 26}px ${FONT_BODY}`;
  const sub = isOutro
    ? 'ИГРАЙ БЕСПЛАТНО В БРАУЗЕРЕ · ПК И ТЕЛЕФОН'
    : 'ДЕТАЛЬНЫЙ ОБЗОР · 2D SOFTBODY СИМУЛЯТОР';
  ctx.fillText(sub, W * 0.5, cy + (FORMAT === '16x9' ? 110 : 96));

  if (isOutro) {
    // CTA Box
    const bw = FORMAT === '16x9' ? 760 : 860;
    const bh = FORMAT === '16x9' ? 88 : 108;
    const bx = W * 0.5 - bw * 0.5;
    const by = cy + (FORMAT === '16x9' ? 152 : 148);
    roundRect(ctx, bx, by, bw, bh, 14);
    ctx.fillStyle = 'rgba(20, 21, 25, 0.92)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.amber;
    ctx.stroke();

    ctx.fillStyle = C.text;
    ctx.font = `700 ${FORMAT === '16x9' ? 26 : 25}px ${FONT_MONO}`;
    ctx.fillText('mirazstudio-offical.github.io/flatbody', W * 0.5, by + (FORMAT === '16x9' ? 52 : 46));
    if (FORMAT === '9x16') {
      ctx.fillStyle = C.muted;
      ctx.font = `600 20px ${FONT_BODY}`;
      ctx.fillText('Карьера · Краш-тесты · Моды · Онлайн', W * 0.5, by + 82);
    }
  } else {
    // Feature badges row in intro
    const tags = ['ОТКРЫТЫЙ МИР 52×30 КМ', 'SOFTBODY ФИЗИКА', 'АВТОПАРК 30+'];
    ctx.font = `700 ${FORMAT === '16x9' ? 18 : 19}px ${FONT_MONO}`;
    if (FORMAT === '16x9') {
      const gap = 22;
      const widths = tags.map((tg) => ctx.measureText(tg).width + 38);
      const totalW = widths.reduce((a, b) => a + b, 0) + gap * (tags.length - 1);
      let cxTag = W * 0.5 - totalW * 0.5;
      const ty = cy + 150;
      tags.forEach((tg, i) => {
        roundRect(ctx, cxTag, ty, widths[i], 42, 8);
        ctx.fillStyle = 'rgba(20, 21, 25, 0.85)';
        ctx.fill();
        ctx.lineWidth = 1.2;
        ctx.strokeStyle = C.border;
        ctx.stroke();
        ctx.fillStyle = C.text;
        ctx.fillText(tg, cxTag + widths[i] * 0.5, ty + 27);
        cxTag += widths[i] + gap;
      });
    }
  }
  ctx.restore();
}

// Render 16:9 YouTube Widescreen Composition
function render16x9(ctx, t, cache) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const { shot, idx } = getShotAt(t);
  const ch = getChapterAt(t);

  if (shot.type === 'intro') {
    drawHeroSlate(ctx, t, false, cache);
  } else if (shot.type === 'outro') {
    drawHeroSlate(ctx, t, true, cache);
  } else {
    const { img, progress } = getShotFrame(cache, shot, t);
    const zoom = shot.zoomA + (shot.zoomB - shot.zoomA) * easeInOutCubic(progress);
    drawImageCover(ctx, img, 0, 0, W, H, zoom, shot.focus[0], shot.focus[1]);

    // Cross-dissolve from previous shot over first 0.28s
    const sinceShot = t - shot.start;
    if (sinceShot < 0.28 && idx > 0 && SHOTS[idx - 1].type !== 'intro') {
      const prev = SHOTS[idx - 1];
      const prevImgs = cache.get(prev.dir);
      const prevImg = prevImgs[Math.min(prevImgs.length - 1, prev.to)];
      ctx.save();
      ctx.globalAlpha = 1 - sinceShot / 0.28;
      drawImageCover(ctx, prevImg, 0, 0, W, H, prev.zoomB, prev.focus[0], prev.focus[1]);
      ctx.restore();
    }

    // Impact amber shock-flash at t = 16.5..16.95
    if (t >= 16.5 && t < 16.95) {
      const fp = 1 - (t - 16.5) / 0.45;
      ctx.fillStyle = `rgba(244, 199, 107, ${(fp * 0.35).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // Subtle dark editorial gradient at bottom & top-left for ultra-clean contrast
    const bGrad = ctx.createLinearGradient(0, H * 0.56, 0, H);
    bGrad.addColorStop(0, 'rgba(10, 11, 13, 0)');
    bGrad.addColorStop(0.55, 'rgba(10, 11, 13, 0.48)');
    bGrad.addColorStop(1, 'rgba(10, 11, 13, 0.88)');
    ctx.fillStyle = bGrad;
    ctx.fillRect(0, H * 0.56, W, H * 0.44);

    // Top-left compact brand badge (shown on gameplay/action shots so UI headers stay 100% unobstructed)
    if (shot.type !== 'ui') {
      ctx.save();
      roundRect(ctx, 48, 34, 304, 46, 10);
      ctx.fillStyle = 'rgba(13, 14, 16, 0.82)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = C.border;
      ctx.stroke();
      drawNodeBeamLogo(ctx, 74, 57, 28, 0, 0.6);
      ctx.fillStyle = C.text;
      ctx.font = `800 18px ${FONT_HEAD}`;
      ctx.fillText('FLATBODY', 98, 63);
      ctx.fillStyle = C.amber;
      ctx.font = `700 14px ${FONT_MONO}`;
      ctx.fillText(`// ${String(ch.id).padStart(2, '0')} / 09`, 210, 62);
      ctx.restore();
    }

    // Softbody animated Node-Beam schematic card in Ch 4
    if (shot.softbodyOverlay) {
      drawSoftbodyTelemetry(ctx, W - 468, 40, 420, 210, t);
    } else if (shot.loupeTitle) {
      // Crisp top-right live section callout tag
      ctx.save();
      ctx.font = `700 16px ${FONT_MONO}`;
      const tw = ctx.measureText(shot.loupeTitle).width + 44;
      const tx = W - tw - 48;
      roundRect(ctx, tx, 34, tw, 44, 10);
      ctx.fillStyle = 'rgba(13, 14, 16, 0.84)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = C.border;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(tx + 20, 56, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = C.amberBright;
      ctx.fill();
      ctx.fillStyle = C.text;
      ctx.fillText(shot.loupeTitle, tx + 34, 62);
      ctx.restore();
    }

    // Bottom-left Kinetic Chapter Lower-Third
    const chEnter = easeOutCubic((t - ch.start) / 0.45);
    const chSlide = (1 - chEnter) * 28;
    ctx.save();
    ctx.globalAlpha = chEnter;

    const cardX = 48;
    const cardY = 776 + chSlide;
    const cardW = 860;
    const cardH = 236;
    roundRect(ctx, cardX, cardY, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(13, 14, 16, 0.86)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = C.border;
    ctx.stroke();

    // Left vertical amber accent bar
    ctx.fillStyle = C.amber;
    roundRect(ctx, cardX + 20, cardY + 24, 5, cardH - 48, 3);
    ctx.fill();

    // Kicker
    ctx.fillStyle = C.amberBright;
    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillText(ch.kicker, cardX + 44, cardY + 46);

    // Chapter Title
    ctx.fillStyle = C.text;
    ctx.font = `800 42px ${FONT_HEAD}`;
    ctx.fillText(ch.title, cardX + 44, cardY + 98);

    // Subtitle (up to 2 lines cleanly wrapped)
    ctx.fillStyle = C.muted;
    ctx.font = `500 22px ${FONT_BODY}`;
    const lines = wrapText(ctx, ch.sub, cardW - 76);
    lines.slice(0, 2).forEach((ln, li) => {
      ctx.fillText(ln, cardX + 44, cardY + 138 + li * 28);
    });

    // Spec Chips row
    let chipX = cardX + 44;
    const chipY = cardY + 186;
    ctx.font = `700 14px ${FONT_MONO}`;
    ch.chips.forEach((cp, ci) => {
      const cpEnter = easeOutCubic((t - ch.start - 0.12 - ci * 0.08) / 0.3);
      const cw = ctx.measureText(cp).width + 26;
      ctx.save();
      ctx.globalAlpha = chEnter * cpEnter;
      roundRect(ctx, chipX, chipY, cw, 30, 6);
      ctx.fillStyle = 'rgba(224, 171, 69, 0.14)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(224, 171, 69, 0.45)';
      ctx.stroke();
      ctx.fillStyle = C.amberBright;
      ctx.fillText(cp, chipX + 13, chipY + 20);
      ctx.restore();
      chipX += cw + 12;
    });
    ctx.restore();
  }

  // Bottom 9-segment chapter timeline bar across full 1920px width
  const barY = H - 16;
  const barX = 48;
  const barTotalW = W - 96;
  const gap = 8;
  const segW = (barTotalW - gap * (CHAPTERS.length - 1)) / CHAPTERS.length;
  CHAPTERS.forEach((cItem, i) => {
    const sx = barX + i * (segW + gap);
    roundRect(ctx, sx, barY, segW, 5, 2.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    const fillFrac = t >= cItem.end ? 1 : t <= cItem.start ? 0 : (t - cItem.start) / (cItem.end - cItem.start);
    if (fillFrac > 0) {
      roundRect(ctx, sx, barY, Math.max(5, segW * fillFrac), 5, 2.5);
      ctx.fillStyle = cItem.id === ch.id ? C.amberBright : C.amberDeep;
      ctx.fill();
    }
  });

  // Amber Wipe flash on chapter start (first 0.35s)
  const sinceCh = t - ch.start;
  if (sinceCh >= 0 && sinceCh < 0.35 && ch.id > 1) {
    const wp = easeOutCubic(sinceCh / 0.35);
    const wx = wp * (W + 240) - 120;
    const wg = ctx.createLinearGradient(wx - 90, 0, wx + 90, 0);
    wg.addColorStop(0, 'rgba(224,171,69,0)');
    wg.addColorStop(0.5, 'rgba(244,199,107,0.35)');
    wg.addColorStop(1, 'rgba(224,171,69,0)');
    ctx.fillStyle = wg;
    ctx.fillRect(wx - 90, 0, 180, H);
  }
}

// Render 9:16 Native Vertical Shorts / Reels Composition
function render9x16(ctx, t, cache) {
  ctx.fillStyle = C.bg;
  ctx.fillRect(0, 0, W, H);

  const { shot, idx } = getShotAt(t);
  const ch = getChapterAt(t);

  if (shot.type === 'intro') {
    drawHeroSlate(ctx, t, false, cache);
    return;
  }
  if (shot.type === 'outro') {
    drawHeroSlate(ctx, t, true, cache);
    return;
  }

  const { img, progress } = getShotFrame(cache, shot, t);

  // 1. Atmospheric dimmed vertical background fill (no dead black bars)
  ctx.save();
  ctx.globalAlpha = 0.24;
  drawImageCover(ctx, img, 0, 0, W, H, 1.35, shot.focus[0], shot.focus[1]);
  ctx.restore();

  const bgWash = ctx.createLinearGradient(0, 0, 0, H);
  bgWash.addColorStop(0, 'rgba(13, 14, 16, 0.92)');
  bgWash.addColorStop(0.25, 'rgba(13, 14, 16, 0.65)');
  bgWash.addColorStop(0.75, 'rgba(13, 14, 16, 0.72)');
  bgWash.addColorStop(1, 'rgba(13, 14, 16, 0.96)');
  ctx.fillStyle = bgWash;
  ctx.fillRect(0, 0, W, H);

  // 2. Top Kinetic Chapter Header (y = 128..368, clear of top phone bar)
  const chEnter = easeOutCubic((t - ch.start) / 0.4);
  ctx.save();
  ctx.globalAlpha = chEnter;

  // Brand + chapter pill
  drawNodeBeamLogo(ctx, 58, 152, 34, 0, 0.7);
  ctx.fillStyle = C.text;
  ctx.font = `800 22px ${FONT_HEAD}`;
  ctx.fillText('FLATBODY', 88, 160);
  ctx.fillStyle = C.amberBright;
  ctx.font = `700 19px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  ctx.fillText(`${ch.kicker}`, W - 40, 159);
  ctx.textAlign = 'left';

  // 9-segment chapter bar
  const segGap = 6;
  const segW = (W - 80 - segGap * 8) / 9;
  CHAPTERS.forEach((cItem, i) => {
    const sx = 40 + i * (segW + segGap);
    roundRect(ctx, sx, 184, segW, 5, 2.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.fill();
    const fillFrac = t >= cItem.end ? 1 : t <= cItem.start ? 0 : (t - cItem.start) / (cItem.end - cItem.start);
    if (fillFrac > 0) {
      roundRect(ctx, sx, 184, Math.max(5, segW * fillFrac), 5, 2.5);
      ctx.fillStyle = cItem.id === ch.id ? C.amberBright : C.amberDeep;
      ctx.fill();
    }
  });

  // Big bold Cyrillic Title (auto-wrapped safely within W - 80 = 1000px)
  const slideY = (1 - chEnter) * 18;
  ctx.fillStyle = C.text;
  ctx.font = `800 50px ${FONT_HEAD}`;
  const tLines = wrapText(ctx, ch.title, W - 84);
  tLines.slice(0, 2).forEach((ln, li) => {
    ctx.fillText(ln, 40, 252 + li * 56 + slideY);
  });
  ctx.restore();

  // 3. Center Framed Viewport Card (x=38, w=1004, y=385..1245)
  const vx = 38;
  const vw = W - 76; // 1004
  const zoom = shot.zoomA + (shot.zoomB - shot.zoomA) * easeInOutCubic(progress);

  if (shot.type === 'ui') {
    // Full 16:9 UI Frame (1004 x 565) + Macro Zoom Detail Loupe (1004 x 270) right below!
    const uh = 565;
    const uy = 385;
    ctx.save();
    roundRect(ctx, vx, uy, vw, uh, 16);
    ctx.clip();
    drawImageCover(ctx, img, vx, uy, vw, uh, zoom, shot.focus[0], shot.focus[1]);
    ctx.restore();
    roundRect(ctx, vx, uy, vw, uh, 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = C.border;
    ctx.stroke();

    // Macro Detail Loupe underneath (y = 972..1248)
    const ly = 972;
    const lh = 274;
    ctx.save();
    roundRect(ctx, vx, ly, vw, lh, 16);
    ctx.clip();
    // Pan gently across focus area at 1.95x magnification
    const panX = clamp01(shot.focus[0] + (progress - 0.5) * 0.14);
    drawImageCover(ctx, img, vx, ly, vw, lh, 1.85, panX, shot.focus[1]);
    // Dark tint strip at top of loupe for crisp callout label
    ctx.fillStyle = 'rgba(13, 14, 16, 0.80)';
    ctx.fillRect(vx, ly, vw, 42);
    ctx.fillStyle = C.amberBright;
    ctx.font = `700 17px ${FONT_MONO}`;
    ctx.fillText(`ФОКУС // ${shot.loupeTitle || 'ДЕТАЛИ ИНТЕРФЕЙСА'}`, vx + 18, ly + 27);
    ctx.restore();
    roundRect(ctx, vx, ly, vw, lh, 16);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(224, 171, 69, 0.55)';
    ctx.stroke();
  } else {
    // Live Driving / Walking / Softbody Action Frame (1004 x 860)
    const ah = 860;
    const ay = 385;
    ctx.save();
    roundRect(ctx, vx, ay, vw, ah, 18);
    ctx.clip();
    drawImageCover(ctx, img, vx, ay, vw, ah, zoom * 1.15, shot.focus[0], shot.focus[1]);

    // Soft cross-fade on cut
    const sinceShot = t - shot.start;
    if (sinceShot < 0.25 && idx > 0 && SHOTS[idx - 1].type === 'action') {
      const prev = SHOTS[idx - 1];
      const prevImgs = cache.get(prev.dir);
      const prevImg = prevImgs[Math.min(prevImgs.length - 1, prev.to)];
      ctx.globalAlpha = 1 - sinceShot / 0.25;
      drawImageCover(ctx, prevImg, vx, ay, vw, ah, prev.zoomB * 1.15, prev.focus[0], prev.focus[1]);
      ctx.globalAlpha = 1;
    }

    // Impact flash
    if (t >= 16.5 && t < 16.95) {
      const fp = 1 - (t - 16.5) / 0.45;
      ctx.fillStyle = `rgba(244, 199, 107, ${(fp * 0.35).toFixed(3)})`;
      ctx.fillRect(vx, ay, vw, ah);
    }
    ctx.restore();

    roundRect(ctx, vx, ay, vw, ah, 18);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = C.border;
    ctx.stroke();

    if (shot.softbodyOverlay) {
      drawSoftbodyTelemetry(ctx, vx + vw - 442, ay + 18, 424, 196, t);
    }
  }

  // 4. Bottom Description & Spec Deck (y = 1278..1542, safely above Shorts/Reels UI!)
  ctx.save();
  ctx.globalAlpha = chEnter;
  const dy = 1278;
  const dh = 262;
  roundRect(ctx, vx, dy, vw, dh, 18);
  ctx.fillStyle = 'rgba(15, 16, 19, 0.92)';
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = C.border;
  ctx.stroke();

  ctx.fillStyle = C.amber;
  roundRect(ctx, vx + 22, dy + 24, 5, dh - 48, 3);
  ctx.fill();

  ctx.fillStyle = C.text;
  ctx.font = `500 28px ${FONT_BODY}`;
  const sLines = wrapText(ctx, ch.sub, vw - 76);
  sLines.slice(0, 3).forEach((ln, li) => {
    ctx.fillText(ln, vx + 46, dy + 56 + li * 38);
  });

  // Chips row inside bottom deck
  let chipX = vx + 46;
  const chipY = dy + 188;
  ctx.font = `700 18px ${FONT_MONO}`;
  ch.chips.forEach((cp, ci) => {
    const cpEnter = easeOutCubic((t - ch.start - 0.12 - ci * 0.08) / 0.3);
    const cw = ctx.measureText(cp).width + 32;
    if (chipX + cw <= vx + vw - 20) {
      ctx.save();
      ctx.globalAlpha = chEnter * cpEnter;
      roundRect(ctx, chipX, chipY, cw, 40, 8);
      ctx.fillStyle = 'rgba(224, 171, 69, 0.15)';
      ctx.fill();
      ctx.lineWidth = 1.2;
      ctx.strokeStyle = 'rgba(224, 171, 69, 0.45)';
      ctx.stroke();
      ctx.fillStyle = C.amberBright;
      ctx.fillText(cp, chipX + 16, chipY + 26);
      ctx.restore();
      chipX += cw + 14;
    }
  });
  ctx.restore();

  // Subtle footer URL in safe top of bottom zone
  ctx.fillStyle = 'rgba(167, 162, 150, 0.65)';
  ctx.font = `600 19px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.fillText('mirazstudio-offical.github.io/flatbody', W * 0.5, 1588);
  ctx.textAlign = 'left';
}

async function main() {
  if (!fs.existsSync(AUDIO_PATH)) {
    throw new Error(`Missing audio track at ${AUDIO_PATH}. Run build_audio.mjs first.`);
  }
  const cache = await loadAllImages();
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');

  // NOTE: node-canvas canvas.toBuffer('raw') produces BGRA32 on little-endian x86_64!
  const ffArgs = [
    '-y',
    '-f', 'rawvideo',
    '-pix_fmt', 'bgra',
    '-s', `${W}x${H}`,
    '-r', String(FPS),
    '-i', 'pipe:0',
    '-i', AUDIO_PATH,
    '-c:v', 'libx264',
    '-pix_fmt', 'yuv420p',
    '-preset', 'medium',
    '-crf', '19',
    '-movflags', '+faststart',
    '-c:a', 'aac',
    '-b:a', '192k',
    '-shortest',
    OUT_MP4,
  ];

  console.log(`Rendering ${FORMAT} (${W}x${H}, ${TOTAL_FRAMES} frames) -> ${OUT_MP4}`);
  const ff = spawn('ffmpeg', ffArgs, { stdio: ['pipe', 'inherit', 'inherit'] });

  let exitCode = null;
  const donePromise = new Promise((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => {
      exitCode = code;
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited with code ${code}`));
    });
  });

  const tStart = Date.now();
  for (let f = 0; f < TOTAL_FRAMES; f++) {
    const t = f / FPS;
    if (FORMAT === '16x9') render16x9(ctx, t, cache);
    else render9x16(ctx, t, cache);

    const raw = canvas.toBuffer('raw');
    if (!ff.stdin.write(raw)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
    if ((f + 1) % 300 === 0 || f === TOTAL_FRAMES - 1) {
      const pct = (((f + 1) / TOTAL_FRAMES) * 100).toFixed(0);
      const elap = ((Date.now() - tStart) / 1000).toFixed(1);
      console.log(`  [${FORMAT}] ${f + 1}/${TOTAL_FRAMES} (${pct}%) elapsed ${elap}s`);
    }
  }

  ff.stdin.end();
  await donePromise;
  console.log(`[DONE] ${OUT_MP4} (exit ${exitCode})`);
}

main().catch((err) => {
  console.error('[RENDER FAIL]', err);
  process.exit(1);
});
