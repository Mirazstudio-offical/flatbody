import type { StreetProp } from './types';

/**
 * Городское и старое кладбища.
 * Детальные объёмные 2.5D-модели могил строятся на offscreen-canvas с 4× суперсэмплингом
 * и кэшируются, поэтому тысячи сложных участков не нагружают кадр.
 *
 * grave_block: variant = стиль * 8 + раскладка (дополняется хэшем id до 24 вариантов на стиль).
 * grave_plot:  variant = эпоха * 4 + подтип (0..15) + isBroken + 6 вариаций хэша.
 */
export const GRAVE_BLOCK_W = 128;
export const GRAVE_BLOCK_H = 56;
const SCALE = 4;
const VARIANTS_PER_STYLE = 24;
const BLOCK_PAD_X = 6;
const BLOCK_PAD_Y = 8;

const PLOT_W = 42;
const PLOT_H = 54;
const PLOT_HASH_BUCKETS = 6;

export interface GraveBlockSubBoxSpec {
  lx: number;
  ly: number;
  halfWidth: number;
  halfHeight: number;
  angle: number;
}

export interface GraveBlockGateSpec {
  gateIndex: number;
  cx: number;
  cy: number;
  angle: number;
  width: number;
  halfHeight: number;
  slotX: number;
  slotY: number;
  slotRot: number;
  sx: number;
  sy: number;
  gateL: number;
  gateR: number;
  wallY: number;
  color: string;
  highlight: string;
  shadow: string;
}

interface SingleSlotPlan {
  isGap: boolean;
  isPair: boolean;
  slotX: number;
  slotY: number;
  rot: number;
  sx: number;
  sy: number;
  enclosureKind: 'tortkol' | 'fence' | 'curb' | 'none';
  hasTable: boolean;
  isDugPit: boolean;
  fenceColor: string;
  fenceHighlight: string;
  fenceShadow: string;
  fencePattern: 'pickets' | 'diamonds' | 'scrolls' | 'pipes';
  fenceRust: boolean;
  brickColor: string;
  pairSubY0: number;
  pairSubY1: number;
}

export interface GraveBlockBlueprint {
  style: number;
  subBoxes: GraveBlockSubBoxSpec[];
  gates: GraveBlockGateSpec[];
  slots: SingleSlotPlan[];
  subBoxesByMask?: Map<number, GraveBlockSubBoxSpec[]>;
}

const blockCache = new Map<number, HTMLCanvasElement>();
const blockBlueprintCache = new Map<number, GraveBlockBlueprint>();
const plotCache = new Map<number, HTMLCanvasElement>();

type Ctx = CanvasRenderingContext2D;
type Rnd = () => number;

const pick = <T>(rnd: Rnd, list: T[]): T => list[Math.floor(rnd() * list.length)];

function idHash(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

function makeRnd(seedInit: number): Rnd {
  let seed = (seedInit >>> 0) % 2147483647;
  if (seed <= 0) seed += 2147483646;
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}

function box(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function dot(ctx: Ctx, x: number, y: number, r: number, color: string) {
  if (r <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  if (rx <= 0 || ry <= 0) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

function organicPoly(
  ctx: Ctx,
  rnd: Rnd,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  verts: number,
  jitter: number,
  rot = 0
) {
  const pts: [number, number][] = [];
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  for (let i = 0; i < verts; i++) {
    const a = (i / verts) * Math.PI * 2;
    const radScale = 1 + (rnd() - 0.5) * 2 * jitter;
    const lx = Math.cos(a) * rx * radScale;
    const ly = Math.sin(a) * ry * radScale;
    pts.push([cx + lx * cosR - ly * sinR, cy + lx * sinR + ly * cosR]);
  }
  ctx.beginPath();
  for (let i = 0; i < verts; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % verts];
    const midX = (curr[0] + next[0]) * 0.5;
    const midY = (curr[1] + next[1]) * 0.5;
    if (i === 0) {
      const prev = pts[verts - 1];
      ctx.moveTo((prev[0] + curr[0]) * 0.5, (prev[1] + curr[1]) * 0.5);
    }
    ctx.quadraticCurveTo(curr[0], curr[1], midX, midY);
  }
  ctx.closePath();
}

function speckle(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  n: number,
  colors: string[],
  minR = 0.22,
  maxR = 0.55
) {
  for (let i = 0; i < n; i++) {
    dot(ctx, x + rnd() * w, y + rnd() * h, minR + rnd() * (maxR - minR), pick(rnd, colors));
  }
}

function stoneGrain(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number, colors: string[]) {
  for (let i = 0; i < n; i++) {
    const px = x + rnd() * w;
    const py = y + rnd() * h;
    const sz = 0.25 + rnd() * 0.45;
    ctx.fillStyle = pick(rnd, colors);
    ctx.fillRect(px, py, sz, sz * (0.7 + rnd() * 0.6));
  }
}

/** Опавшие листья с черешком и мягкой тенью. */
function fallenLeaves(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) {
    const lx = x + rnd() * w;
    const ly = y + rnd() * h;
    const rot = rnd() * Math.PI * 2;
    const len = 0.9 + rnd() * 0.8;
    const wid = 0.45 + rnd() * 0.35;
    const col = pick(rnd, [
      'rgba(128,82,34,0.75)',
      'rgba(102,70,34,0.72)',
      'rgba(148,112,44,0.68)',
      'rgba(88,58,28,0.68)',
    ]);
    ctx.save();
    ctx.translate(lx, ly);
    ctx.rotate(rot);
    oval(ctx, 0.25, 0.3, len, wid, 'rgba(0,0,0,0.20)');
    oval(ctx, 0, 0, len, wid, col);
    ctx.strokeStyle = 'rgba(64,42,18,0.45)';
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(-len * 0.85, 0);
    ctx.lineTo(len * 0.95, 0);
    ctx.stroke();
    ctx.restore();
  }
}

/** Объёмные подушки мха (с тёмным основанием и светлым верхним краем). */
function mossCluster(ctx: Ctx, rnd: Rnd, x: number, y: number, r: number) {
  const lobes = 3 + Math.floor(rnd() * 3);
  for (let i = 0; i < lobes; i++) {
    const ox = (rnd() - 0.5) * r * 1.1;
    const oy = (rnd() - 0.5) * r * 0.9;
    const lr = r * (0.45 + rnd() * 0.4);
    dot(ctx, x + ox + 0.35, y + oy + 0.4, lr, 'rgba(18,28,12,0.42)');
    dot(ctx, x + ox, y + oy, lr, pick(rnd, ['#3b5926', '#46682c', '#334d21']));
    dot(ctx, x + ox - lr * 0.22, y + oy - lr * 0.22, lr * 0.52, 'rgba(122,162,64,0.55)');
  }
}

function mossSpots(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) {
    mossCluster(ctx, rnd, x + rnd() * w, y + rnd() * h, 1.1 + rnd() * 1.5);
  }
}

/** Накипной лишайник на старом камне. */
function lichenPatch(ctx: Ctx, rnd: Rnd, x: number, y: number, r: number) {
  const col = pick(rnd, ['rgba(168,182,138,0.62)', 'rgba(194,186,126,0.55)', 'rgba(134,154,112,0.58)']);
  dot(ctx, x, y, r, col);
  dot(ctx, x + r * 0.55, y - r * 0.2, r * 0.65, col);
  dot(ctx, x - r * 0.4, y + r * 0.45, r * 0.55, 'rgba(218,224,188,0.45)');
}

/** Пучки травы с затенёнными корнями и изогнутыми травинками. */
function grassTuft(ctx: Ctx, rnd: Rnd, x: number, y: number, blades: number, scale = 1) {
  dot(ctx, x, y + 0.4, 1.1 * scale, 'rgba(18,26,10,0.28)');
  for (let i = 0; i < blades; i++) {
    const spread = (rnd() - 0.5) * 4.2 * scale;
    const h = (1.8 + rnd() * 2.8) * scale;
    ctx.strokeStyle = pick(rnd, ['#465f29', '#5a7032', '#756e3c', '#374c21', '#677d38']);
    ctx.lineWidth = (0.38 + rnd() * 0.22) * scale;
    ctx.beginPath();
    ctx.moveTo(x + (rnd() - 0.5) * 1.4 * scale, y + (rnd() - 0.5) * 0.8 * scale);
    ctx.quadraticCurveTo(x + spread * 0.45, y - h * 0.55, x + spread, y - h);
    ctx.stroke();
  }
}

function grass(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number) {
  const tufts = Math.max(1, Math.round(n / 3));
  for (let t = 0; t < tufts; t++) {
    grassTuft(ctx, rnd, x + rnd() * 6, y + rnd() * 5, 3 + Math.floor(rnd() * 3), 0.9);
  }
}

/** Многолепестковые цветы с зелёной розеткой листьев и тенью. */
function drawFlowers(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number, palette?: string[]) {
  const cols = palette ?? ['#9f1d24', '#c26012', '#dcd8cc', '#8b3556', '#724b8a'];
  for (let i = 0; i < Math.max(2, n); i++) {
    const ang = (i / Math.max(2, n)) * Math.PI * 2 + rnd() * 0.6;
    const lx = x + Math.cos(ang) * 1.8;
    const ly = y + Math.sin(ang) * 1.3;
    oval(ctx, lx + 0.3, ly + 0.35, 1.5, 0.75, 'rgba(0,0,0,0.22)', ang);
    oval(ctx, lx, ly, 1.5, 0.7, i % 2 === 0 ? '#274919' : '#356022', ang);
  }
  for (let i = 0; i < n; i++) {
    const fx = x + (rnd() - 0.5) * 5.6;
    const fy = y + (rnd() - 0.5) * 3.6;
    const c = pick(rnd, cols);
    const r = 0.85 + rnd() * 0.45;
    dot(ctx, fx + 0.45, fy + 0.55, r * 1.05, 'rgba(0,0,0,0.26)');
    for (let p = 0; p < 4; p++) {
      const pa = (p / 4) * Math.PI * 2 + rnd() * 0.5;
      dot(ctx, fx + Math.cos(pa) * r * 0.42, fy + Math.sin(pa) * r * 0.42, r * 0.62, c);
    }
    dot(ctx, fx - r * 0.15, fy - r * 0.18, r * 0.48, 'rgba(255,255,255,0.22)');
    dot(ctx, fx, fy, r * 0.34, '#e9d68b');
  }
}

/** Ваза или стеклянная банка со свежими цветами. */
function drawVase(ctx: Ctx, rnd: Rnd, x: number, y: number, bodyCol: string, flowerCols?: string[]) {
  oval(ctx, x + 0.9, y + 1.1, 1.9, 1.5, 'rgba(0,0,0,0.34)');
  dot(ctx, x, y, 1.75, bodyCol);
  dot(ctx, x - 0.4, y - 0.4, 0.9, 'rgba(255,255,255,0.22)');
  dot(ctx, x, y, 0.95, '#17191c');
  drawFlowers(ctx, rnd, x - 0.2, y - 0.5, 3, flowerCols);
}

/** Ритуальный еловый венок с цветами и траурными лентами. */
function drawWreath(ctx: Ctx, rnd: Rnd, x: number, y: number, r: number) {
  const rot = (rnd() - 0.5) * 0.35;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);

  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = r * 0.62;
  ctx.beginPath();
  ctx.ellipse(0.9, 1.2, r, r * 1.32, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#173018';
  ctx.lineWidth = r * 0.56;
  ctx.beginPath();
  ctx.ellipse(0, 0, r, r * 1.32, 0, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#265026';
  ctx.lineWidth = 0.45;
  for (let a = 0; a < Math.PI * 2; a += 0.32) {
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r * 1.32;
    ctx.beginPath();
    ctx.moveTo(px * 0.78, py * 0.78);
    ctx.lineTo(px * 1.24, py * 1.24);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(92,148,74,0.38)';
  ctx.lineWidth = r * 0.2;
  ctx.beginPath();
  ctx.ellipse(-0.2, -0.25, r * 0.96, r * 1.28, 0, Math.PI * 0.85, Math.PI * 1.95);
  ctx.stroke();

  const bloom = pick(rnd, ['#9f1d24', '#dcd7ca', '#c05e12', '#3a5c84']);
  const secBloom = pick(rnd, ['#e5dec9', '#b83232', '#d49a28']);
  for (let a = -0.3; a < 6.0; a += 0.75) {
    const fx = Math.cos(a) * r;
    const fy = Math.sin(a) * r * 1.32;
    dot(ctx, fx, fy, r * 0.26, a % 1.5 < 0.75 ? bloom : secBloom);
    dot(ctx, fx - 0.15, fy - 0.15, r * 0.1, '#f3e7b8');
  }

  ctx.fillStyle = '#14161a';
  ctx.beginPath();
  ctx.moveTo(-0.4, r * 0.65);
  ctx.lineTo(-2.1, r * 1.85);
  ctx.lineTo(-0.5, r * 1.72);
  ctx.lineTo(0, r * 0.85);
  ctx.lineTo(0.6, r * 1.75);
  ctx.lineTo(2.1, r * 1.82);
  ctx.lineTo(0.4, r * 0.65);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(212,175,55,0.58)';
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(-1.85, r * 1.78);
  ctx.lineTo(-0.35, r * 0.82);
  ctx.moveTo(1.85, r * 1.76);
  ctx.lineTo(0.35, r * 0.82);
  ctx.stroke();

  ctx.restore();
}

/** Стеклянная лампадка с латунной крышкой и свечением свечи. */
function drawLampadka(ctx: Ctx, x: number, y: number, lit: boolean) {
  oval(ctx, x + 0.7, y + 0.85, 1.55, 1.35, 'rgba(0,0,0,0.34)');
  if (lit) {
    const glow = ctx.createRadialGradient(x, y, 0.2, x, y, 3.6);
    glow.addColorStop(0, 'rgba(253, 186, 116, 0.50)');
    glow.addColorStop(0.55, 'rgba(234, 88, 12, 0.18)');
    glow.addColorStop(1, 'rgba(234, 88, 12, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }
  dot(ctx, x, y, 1.35, '#2b2826');
  dot(ctx, x, y, 1.1, lit ? '#b91c1c' : '#7f1d1d');
  dot(ctx, x, y - 0.15, 0.72, '#a16207');
  dot(ctx, x - 0.2, y - 0.3, 0.28, '#fde047');
  if (lit) {
    dot(ctx, x, y, 0.45, '#fef08a');
  }
}

/** Объёмный 3D-холмик земли с направленным освещением, гребнем и комьями. */
function drawMound3D(
  ctx: Ctx,
  rnd: Rnd,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  opts: {
    soilDark: string;
    soilMid: string;
    soilLight: string;
    ridgeLight: string;
    sunken?: boolean;
    fresh?: boolean;
    overgrown?: boolean;
    clods?: number;
  }
) {
  const rot = (rnd() - 0.5) * 0.08;
  ctx.save();
  organicPoly(ctx, rnd, cx + 1.1, cy + 1.4, rx * 1.08, ry * 1.05, 16, 0.08, rot);
  ctx.fillStyle = 'rgba(0,0,0,0.32)';
  ctx.fill();

  organicPoly(ctx, rnd, cx, cy, rx, ry, 18, 0.09, rot);
  if (opts.sunken) {
    const g = ctx.createLinearGradient(cx - rx, cy - ry * 0.5, cx + rx, cy + ry * 0.5);
    g.addColorStop(0, opts.soilDark);
    g.addColorStop(0.45, opts.soilMid);
    g.addColorStop(1, opts.soilLight);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20,26,14,0.45)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
  } else {
    const g = ctx.createLinearGradient(cx - rx, cy - ry * 0.45, cx + rx, cy + ry * 0.55);
    g.addColorStop(0, opts.soilLight);
    g.addColorStop(0.48, opts.soilMid);
    g.addColorStop(1, opts.soilDark);
    ctx.fillStyle = g;
    ctx.fill();

    const ridgeGrad = ctx.createRadialGradient(
      cx - rx * 0.16,
      cy - ry * 0.08,
      0.5,
      cx - rx * 0.08,
      cy,
      Math.max(rx, ry) * 0.85
    );
    ridgeGrad.addColorStop(0, opts.ridgeLight);
    ridgeGrad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.clip();
    ctx.fillStyle = ridgeGrad;
    ctx.fillRect(cx - rx * 1.2, cy - ry * 1.2, rx * 2.4, ry * 2.4);

    const clodN = opts.clods ?? (opts.fresh ? 26 : 12);
    for (let i = 0; i < clodN; i++) {
      const a = rnd() * Math.PI * 2;
      const dist = Math.sqrt(rnd());
      const px = cx + Math.cos(a) * rx * 0.78 * dist;
      const py = cy + Math.sin(a) * ry * 0.82 * dist;
      const cr = (opts.fresh ? 0.55 : 0.35) + rnd() * (opts.fresh ? 0.8 : 0.45);
      dot(ctx, px + 0.25, py + 0.3, cr, 'rgba(0,0,0,0.34)');
      dot(ctx, px, py, cr, rnd() < 0.5 ? opts.soilDark : opts.soilMid);
      dot(ctx, px - cr * 0.3, py - cr * 0.3, cr * 0.45, opts.soilLight);
    }

    if (!opts.fresh && rnd() < 0.65) {
      ctx.strokeStyle = 'rgba(20,14,8,0.28)';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(cx - 0.6, cy - ry * 0.62);
      ctx.quadraticCurveTo(cx + 0.9, cy, cx - 0.3, cy + ry * 0.62);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (opts.overgrown) {
    mossCluster(ctx, rnd, cx + rx * 0.45, cy + ry * 0.35, 1.8);
    mossCluster(ctx, rnd, cx - rx * 0.55, cy - ry * 0.3, 1.5);
  }
  const skirtGrass = opts.overgrown ? 5 : (opts.fresh ? 0 : 2);
  for (let i = 0; i < skirtGrass; i++) {
    const a = rnd() * Math.PI * 2;
    grassTuft(ctx, rnd, cx + Math.cos(a) * rx * 0.9, cy + Math.sin(a) * ry * 0.9, 3, 0.85);
  }
  ctx.restore();
}

/** 3D-цоколь / бордюрный цветник со скосами, швами и внутренней тенью. */
function drawBeveledCurb(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  bar: number,
  col: string,
  lightCol: string,
  darkCol: string,
  sideCol: string
) {
  const depth = 1.4;
  box(ctx, x + 1.2, y + 1.4, w, h, 'rgba(0,0,0,0.34)');
  box(ctx, x + depth * 0.5, y + h, w, depth, sideCol);
  box(ctx, x + w, y + depth * 0.5, depth, h + depth * 0.5, sideCol);

  box(ctx, x + bar, y + bar, w - bar * 2, 1.2, 'rgba(0,0,0,0.38)');
  box(ctx, x + bar, y + bar, 1.1, h - bar * 2, 'rgba(0,0,0,0.32)');

  box(ctx, x, y, w, bar, col);
  box(ctx, x, y + h - bar, w, bar, col);
  box(ctx, x, y, bar, h, col);
  box(ctx, x + w - bar, y, bar, h, col);

  box(ctx, x, y, w, 0.45, lightCol);
  box(ctx, x, y, 0.45, h, lightCol);
  box(ctx, x + bar, y + h - bar, w - bar * 2, 0.35, lightCol);
  box(ctx, x + w - bar, y + bar, 0.35, h - bar * 2, lightCol);

  box(ctx, x, y + h - 0.45, w, 0.45, darkCol);
  box(ctx, x + w - 0.45, y, 0.45, h, darkCol);

  ctx.strokeStyle = darkCol;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(x, y); ctx.lineTo(x + bar, y + bar);
  ctx.moveTo(x + w, y); ctx.lineTo(x + w - bar, y + bar);
  ctx.moveTo(x, y + h); ctx.lineTo(x + bar, y + h - bar);
  ctx.moveTo(x + w, y + h); ctx.lineTo(x + w - bar, y + h - bar);
  ctx.stroke();

  stoneGrain(ctx, rnd, x, y, w, bar, 8, [lightCol, darkCol]);
  stoneGrain(ctx, rnd, x, y + h - bar, w, bar, 8, [lightCol, darkCol]);
}

/** Засыпка из мелкого гранитного/мраморного щебня. */
function drawCrushedStoneBed(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, chips: string[]) {
  box(ctx, x, y, w, h, chips[0]);
  const n = Math.floor((w * h) / 3.4);
  for (let i = 0; i < n; i++) {
    const px = x + 0.4 + rnd() * (w - 1.2);
    const py = y + 0.4 + rnd() * (h - 1.2);
    const cw = 0.55 + rnd() * 0.9;
    const ch = 0.45 + rnd() * 0.75;
    box(ctx, px + 0.25, py + 0.25, cw, ch, 'rgba(0,0,0,0.30)');
    box(ctx, px, py, cw, ch, pick(rnd, chips));
    if (rnd() < 0.28) {
      box(ctx, px, py, cw * 0.45, ch * 0.4, 'rgba(255,255,255,0.28)');
    }
  }
}

/** Уложенная плитка со швами, сколами и мхом в щелях. */
function drawTiledGround(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  tileCols: string[],
  groutCol: string,
  tileSz: number,
  weathered: boolean
) {
  box(ctx, x, y, w, h, groutCol);
  const gap = 0.5;
  for (let ty = y + gap * 0.5; ty < y + h - 0.5; ty += tileSz) {
    const th = Math.min(tileSz - gap, y + h - ty - gap * 0.5);
    if (th <= 0.4) continue;
    for (let tx = x + gap * 0.5; tx < x + w - 0.5; tx += tileSz) {
      const tw = Math.min(tileSz - gap, x + w - tx - gap * 0.5);
      if (tw <= 0.4) continue;
      box(ctx, tx, ty, tw, th, pick(rnd, tileCols));
      box(ctx, tx, ty, tw, 0.35, 'rgba(255,255,255,0.16)');
      box(ctx, tx, ty, 0.35, th, 'rgba(255,255,255,0.12)');
      box(ctx, tx, ty + th - 0.35, tw, 0.35, 'rgba(0,0,0,0.22)');
      if (weathered && rnd() < 0.14) {
        ctx.strokeStyle = 'rgba(24,22,20,0.55)';
        ctx.lineWidth = 0.32;
        ctx.beginPath();
        ctx.moveTo(tx + rnd() * tw, ty);
        ctx.lineTo(tx + rnd() * tw, ty + th);
        ctx.stroke();
      }
      if (weathered && rnd() < 0.18) {
        dot(ctx, tx, ty, 0.55, 'rgba(72,102,38,0.68)');
      }
    }
  }
}

/** Полированная гранитная/мраморная надгробная плита (горизонтальная) с объёмом и цветником. */
function drawLedgerSlab(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  col: string,
  lightCol: string,
  darkCol: string,
  cutout: boolean,
  flowerPal?: string[]
) {
  box(ctx, x + 1.3, y + 1.6, w, h, 'rgba(0,0,0,0.40)');
  box(ctx, x + 0.6, y + h, w, 1.5, darkCol);
  box(ctx, x + w, y + 0.6, 1.4, h + 0.9, darkCol);

  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, lightCol);
  g.addColorStop(0.28, col);
  g.addColorStop(1, darkCol);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  box(ctx, x, y, w, 0.65, 'rgba(255,255,255,0.28)');
  box(ctx, x, y, 0.65, h, 'rgba(255,255,255,0.22)');
  box(ctx, x + 1.1, y + 1.1, w - 2.2, h - 2.2, col);
  stoneGrain(ctx, rnd, x + 1, y + 1, w - 2, h - 2, 26, ['rgba(255,255,255,0.10)', 'rgba(0,0,0,0.24)']);

  ctx.save();
  ctx.beginPath();
  ctx.rect(x + 1, y + 1, w - 2, h - 2);
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.09)';
  ctx.beginPath();
  ctx.moveTo(x - 2, y + h * 0.25);
  ctx.lineTo(x + w + 2, y + h * 0.05);
  ctx.lineTo(x + w + 2, y + h * 0.19);
  ctx.lineTo(x - 2, y + h * 0.39);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (cutout) {
    const cw = w * 0.66;
    const ch = h * 0.56;
    const cx = x + (w - cw) * 0.5;
    const cy = y + h * 0.26;
    drawBeveledCurb(ctx, rnd, cx - 0.8, cy - 0.8, cw + 1.6, ch + 1.6, 0.9, lightCol, '#cbd5e1', darkCol, '#09090b');
    box(ctx, cx, cy, cw, ch, '#2e2217');
    speckle(ctx, rnd, cx, cy, cw, ch, 14, ['#463322', '#1c140c']);
    drawFlowers(ctx, rnd, cx + cw * 0.5, cy + ch * 0.48, 3, flowerPal);
  }
}

/** 3D-стела (памятник): ступенчатая тумба, толщина верха и боковой грани, фотокерамика, эпитафия и длинная тень. */
function drawStele3D(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    shape: 'arch' | 'wave' | 'gable' | 'rect' | 'mihrab' | 'broken';
    bodyCol: string;
    topCol: string;
    sideCol: string;
    accentCol: string;
    portrait: boolean;
    emblem: 'none' | 'cross' | 'crescent' | 'star' | 'rose';
  }
) {
  const { shape, bodyCol, topCol, sideCol, accentCol, portrait, emblem } = opts;
  const hw = w * 0.5;

  const traceProfile = (ox: number, oy: number, scaleY = 1) => {
    const topY = y + h - h * scaleY + oy;
    const botY = y + h + oy;
    ctx.beginPath();
    ctx.moveTo(x - hw + ox, botY);
    if (shape === 'arch') {
      ctx.lineTo(x - hw + ox, topY + 2.6 * scaleY);
      ctx.quadraticCurveTo(x + ox, topY - 2.4 * scaleY, x + hw + ox, topY + 2.6 * scaleY);
    } else if (shape === 'wave') {
      ctx.lineTo(x - hw + ox, topY + 2.2 * scaleY);
      ctx.bezierCurveTo(
        x - hw * 0.3 + ox,
        topY - 2.0 * scaleY,
        x + hw * 0.3 + ox,
        topY + 3.0 * scaleY,
        x + hw + ox,
        topY + 1.0 * scaleY
      );
    } else if (shape === 'gable') {
      ctx.lineTo(x - hw + ox, topY + 2.4 * scaleY);
      ctx.lineTo(x + ox, topY - 1.2 * scaleY);
      ctx.lineTo(x + hw + ox, topY + 2.4 * scaleY);
    } else if (shape === 'mihrab') {
      ctx.lineTo(x - hw + ox, topY + 3.2 * scaleY);
      ctx.quadraticCurveTo(x - hw * 0.5 + ox, topY + 0.5 * scaleY, x + ox, topY - 2.2 * scaleY);
      ctx.quadraticCurveTo(x + hw * 0.5 + ox, topY + 0.5 * scaleY, x + hw + ox, topY + 3.2 * scaleY);
    } else if (shape === 'broken') {
      ctx.lineTo(x - hw + ox, topY + 2.8 * scaleY);
      ctx.lineTo(x - hw * 0.35 + ox, topY + 0.4 * scaleY);
      ctx.lineTo(x + hw * 0.1 + ox, topY + 2.6 * scaleY);
      ctx.lineTo(x + hw * 0.55 + ox, topY + 0.9 * scaleY);
      ctx.lineTo(x + hw + ox, topY + 3.4 * scaleY);
    } else {
      ctx.lineTo(x - hw + ox, topY + 0.4 * scaleY);
      ctx.lineTo(x + hw + ox, topY + 0.4 * scaleY);
    }
    ctx.lineTo(x + hw + ox, botY);
    ctx.closePath();
  };

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.moveTo(x - hw + 0.5, y + h);
  ctx.lineTo(x + hw + 1.5, y + h);
  ctx.lineTo(x + hw + 6.0, y + h + 5.5);
  ctx.lineTo(x - hw + 5.0, y + h + 5.0);
  ctx.closePath();
  ctx.fill();
  traceProfile(3.6, 3.8, 0.95);
  ctx.fill();
  ctx.restore();

  const baseW = w + 3.4;
  const baseY = y + h - 1.2;
  box(ctx, x - baseW * 0.5 + 1.2, baseY + 1.4, baseW, 4.0, 'rgba(0,0,0,0.36)');
  box(ctx, x - baseW * 0.5, baseY, baseW, 3.8, sideCol);
  box(ctx, x - baseW * 0.5, baseY, baseW, 2.5, bodyCol);
  box(ctx, x - baseW * 0.5, baseY, baseW, 0.55, topCol);
  box(ctx, x - baseW * 0.5, baseY, 0.5, 2.5, topCol);
  const plW = w + 1.6;
  box(ctx, x - plW * 0.5, baseY - 0.8, plW, 2.2, sideCol);
  box(ctx, x - plW * 0.5, baseY - 0.8, plW, 1.5, topCol);

  traceProfile(1.4, 1.3, 1);
  ctx.fillStyle = sideCol;
  ctx.fill();
  traceProfile(0.0, -1.6, 1);
  ctx.fillStyle = topCol;
  ctx.fill();

  traceProfile(0, 0, 1);
  const fg = ctx.createLinearGradient(x - hw, y, x + hw, y + h);
  fg.addColorStop(0, topCol);
  fg.addColorStop(0.24, bodyCol);
  fg.addColorStop(1, sideCol);
  ctx.fillStyle = fg;
  ctx.fill();

  ctx.save();
  traceProfile(0, 0, 1);
  ctx.clip();
  stoneGrain(ctx, rnd, x - hw, y - 2, w, h + 3, 22, ['rgba(255,255,255,0.12)', 'rgba(0,0,0,0.22)']);
  ctx.fillStyle = 'rgba(255,255,255,0.08)';
  ctx.beginPath();
  ctx.moveTo(x - hw, y + h * 0.55);
  ctx.lineTo(x + hw, y + h * 0.15);
  ctx.lineTo(x + hw, y + h * 0.34);
  ctx.lineTo(x - hw, y + h * 0.74);
  ctx.closePath();
  ctx.fill();

  if (shape === 'broken') {
    ctx.strokeStyle = 'rgba(20,18,16,0.75)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(x - hw * 0.35, y + 0.5);
    ctx.lineTo(x - hw * 0.1, y + h * 0.42);
    ctx.lineTo(x + hw * 0.25, y + h * 0.68);
    ctx.stroke();
    lichenPatch(ctx, rnd, x - hw * 0.45, y + h * 0.75, 1.1);
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.24)';
  ctx.lineWidth = 0.45;
  traceProfile(0, 0, 1);
  ctx.stroke();

  const emblemY = y + h * 0.19;
  if (emblem === 'cross') {
    ctx.strokeStyle = accentCol;
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.moveTo(x, emblemY - 1.1); ctx.lineTo(x, emblemY + 1.2);
    ctx.moveTo(x - 0.85, emblemY - 0.35); ctx.lineTo(x + 0.85, emblemY - 0.35);
    ctx.stroke();
  } else if (emblem === 'crescent') {
    crescent(ctx, x, emblemY, 1.25, accentCol);
  } else if (emblem === 'star') {
    star(ctx, x, emblemY, 1.45, '#b91c1c', '#facc15');
  } else if (emblem === 'rose') {
    dot(ctx, x, emblemY, 0.9, '#9ca3af');
  }

  if (portrait) {
    const py = y + h * 0.40;
    const prx = Math.min(2.2, w * 0.16);
    const pry = Math.min(2.0, h * 0.19);
    oval(ctx, x, py, prx + 0.45, pry + 0.45, accentCol);
    oval(ctx, x, py, prx, pry, '#2b2d30');
    dot(ctx, x, py - pry * 0.22, prx * 0.42, '#b8b2a6');
    oval(ctx, x, py + pry * 0.52, prx * 0.72, pry * 0.42, '#8b857b');
    dot(ctx, x - prx * 0.38, py - pry * 0.38, 0.35, 'rgba(255,255,255,0.62)');
  }

  const textY = portrait ? y + h * 0.70 : y + h * 0.46;
  box(ctx, x - w * 0.30, textY, w * 0.60, 0.45, accentCol);
  box(ctx, x - w * 0.20, textY + 1.0, w * 0.40, 0.35, accentCol);
  if (!portrait) {
    box(ctx, x - w * 0.25, textY + 2.0, w * 0.50, 0.32, 'rgba(200,196,184,0.55)');
  }
}

/** 3D-крест (дубовый с голубчиком, кованый, каменный или металлический) с направленной тенью. */
function drawCross3D(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  s: number,
  opts: {
    material: 'oak' | 'iron' | 'stone' | 'painted';
    col: string;
    lightCol: string;
    darkCol: string;
    tilt: number;
    orthodox: boolean;
    rooflet?: boolean;
  }
) {
  const { material, col, lightCol, darkCol, tilt, orthodox, rooflet } = opts;
  ctx.save();
  ctx.translate(x, y);

  oval(ctx, 0.7, 1.0, s * 0.36, s * 0.25, 'rgba(0,0,0,0.34)');
  box(ctx, -s * 0.28, -s * 0.14, s * 0.56, s * 0.34, '#4b4844');
  box(ctx, -s * 0.28, -s * 0.14, s * 0.56, s * 0.10, '#78736c');

  ctx.rotate(tilt);

  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.moveTo(0.8, 0);
  ctx.lineTo(s * 0.65, s * 0.52);
  ctx.lineTo(s * 0.85, s * 0.42);
  ctx.lineTo(s * 0.35, -0.5);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(s * 0.12, s * 0.10, s * 0.78, s * 0.18);
  ctx.restore();

  const postW = material === 'stone' ? s * 0.22 : s * 0.16;
  const armW = material === 'stone' ? s * 0.20 : s * 0.14;
  box(ctx, -postW * 0.5 + 0.65, -s * 0.52 + 0.65, postW, s * 1.15, darkCol);
  box(ctx, -postW * 0.5, -s * 0.52, postW, s * 1.15, col);
  box(ctx, -postW * 0.5, -s * 0.52, postW * 0.35, s * 1.15, lightCol);

  const barY = -s * 0.22;
  const barSpan = s * 0.88;
  box(ctx, -barSpan * 0.5 + 0.6, barY + 0.65, barSpan, armW, darkCol);
  box(ctx, -barSpan * 0.5, barY, barSpan, armW, col);
  box(ctx, -barSpan * 0.5, barY, barSpan, armW * 0.36, lightCol);

  if (orthodox) {
    const topW = s * 0.42;
    box(ctx, -topW * 0.5 + 0.4, -s * 0.42 + 0.4, topW, armW * 0.75, darkCol);
    box(ctx, -topW * 0.5, -s * 0.42, topW, armW * 0.75, col);
    box(ctx, -topW * 0.5, -s * 0.42, topW, armW * 0.28, lightCol);

    ctx.strokeStyle = darkCol;
    ctx.lineWidth = armW * 0.85;
    ctx.beginPath();
    ctx.moveTo(-s * 0.25 + 0.35, s * 0.26 + 0.35);
    ctx.lineTo(s * 0.25 + 0.35, s * 0.08 + 0.35);
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = armW * 0.75;
    ctx.beginPath();
    ctx.moveTo(-s * 0.25, s * 0.26);
    ctx.lineTo(s * 0.25, s * 0.08);
    ctx.stroke();
  }

  if (material === 'oak') {
    ctx.strokeStyle = 'rgba(28,18,10,0.45)';
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(-postW * 0.1, -s * 0.45);
    ctx.lineTo(postW * 0.12, s * 0.52);
    ctx.stroke();
    dot(ctx, 0, barY + armW * 0.5, 0.35, '#3b2416');
  } else if (material === 'iron') {
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.45;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.arc(sx * s * 0.14, barY + sy * s * 0.10, s * 0.09, 0, Math.PI * 1.4);
        ctx.stroke();
      }
    }
    dot(ctx, 0, barY + armW * 0.5, 0.45, lightCol);
  } else if (material === 'stone') {
    stoneGrain(ctx, rnd, -barSpan * 0.45, -s * 0.45, barSpan * 0.9, s * 0.9, 10, [lightCol, darkCol]);
  }

  box(ctx, -s * 0.15, barY + armW + 0.6, s * 0.30, s * 0.16, '#1f2328');
  box(ctx, -s * 0.12, barY + armW + 0.85, s * 0.24, 0.35, '#c8c4b8');

  if (rooflet) {
    const rw = s * 0.52;
    const rh = s * 0.28;
    box(ctx, -rw + 0.6, -s * 0.56 + 0.6, rw * 2, rh, 'rgba(0,0,0,0.34)');
    ctx.fillStyle = lightCol;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.62);
    ctx.lineTo(-rw, -s * 0.40);
    ctx.lineTo(0, -s * 0.36);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = darkCol;
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.62);
    ctx.lineTo(rw, -s * 0.40);
    ctx.lineTo(0, -s * 0.36);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

function crescent(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.44;
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI * 0.25, Math.PI * 1.75);
  ctx.stroke();
}

function star(ctx: Ctx, x: number, y: number, r: number, fillCol = '#a62626', rimCol?: string) {
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.42 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
  if (rimCol) {
    ctx.strokeStyle = rimCol;
    ctx.lineWidth = 0.28;
    ctx.stroke();
  }
  dot(ctx, x - r * 0.14, y - r * 0.14, r * 0.24, 'rgba(255,220,200,0.42)');
}

/** 3D-пирамидка со звездой: многоярусный постамент, 4 грани со швами, ржавчина и тень. */
function drawPyramid3D(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  s: number,
  opts: {
    bodyCol: string;
    lightCol: string;
    darkCol: string;
    rustLevel: number;
    tilt: number;
    hasPhoto: boolean;
  }
) {
  const { bodyCol, lightCol, darkCol, rustLevel, tilt, hasPhoto } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);

  ctx.fillStyle = 'rgba(0,0,0,0.34)';
  ctx.beginPath();
  ctx.moveTo(-s * 0.5, s * 0.5);
  ctx.lineTo(s * 0.5, -s * 0.5);
  ctx.lineTo(s * 1.15, s * 0.25);
  ctx.lineTo(s * 0.85, s * 0.85);
  ctx.lineTo(s * 0.1, s * 1.05);
  ctx.closePath();
  ctx.fill();

  box(ctx, -s * 0.58, -s * 0.56, s * 1.16, s * 1.12, '#3d4147');
  box(ctx, -s * 0.58, -s * 0.56, s * 1.16, 0.55, '#6b7280');
  box(ctx, -s * 0.58, s * 0.56, s * 1.16, 0.9, '#1f2328');
  for (const bx of [-s * 0.48, s * 0.48]) {
    for (const by of [-s * 0.46, s * 0.46]) {
      dot(ctx, bx, by, 0.35, '#111827');
    }
  }

  const hw = s * 0.46;
  const ax = -0.35;
  const ay = -0.75;

  ctx.fillStyle = lightCol;
  ctx.beginPath();
  ctx.moveTo(-hw, -hw); ctx.lineTo(hw, -hw); ctx.lineTo(ax, ay); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(-hw, -hw); ctx.lineTo(-hw, hw); ctx.lineTo(ax, ay); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = bodyCol;
  ctx.beginPath();
  ctx.moveTo(-hw, hw); ctx.lineTo(hw, hw); ctx.lineTo(ax, ay); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fill();
  ctx.fillStyle = darkCol;
  ctx.beginPath();
  ctx.moveTo(hw, -hw); ctx.lineTo(hw, hw); ctx.lineTo(ax, ay); ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = 'rgba(15,23,42,0.48)';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(-hw, -hw); ctx.lineTo(ax, ay);
  ctx.moveTo(hw, -hw); ctx.lineTo(ax, ay);
  ctx.moveTo(-hw, hw); ctx.lineTo(ax, ay);
  ctx.moveTo(hw, hw); ctx.lineTo(ax, ay);
  ctx.stroke();

  const rustN = Math.round(rustLevel * 10);
  for (let i = 0; i < rustN; i++) {
    const rx = (rnd() - 0.5) * hw * 1.6;
    const ry = (rnd() - 0.5) * hw * 1.6;
    dot(ctx, rx, ry, 0.35 + rnd() * 0.55, rnd() < 0.6 ? 'rgba(104,48,24,0.68)' : 'rgba(62,32,18,0.65)');
  }

  if (hasPhoto) {
    oval(ctx, ax, hw * 0.48, 1.35, 1.0, '#27272a');
    oval(ctx, ax, hw * 0.48, 1.05, 0.72, '#d4d0c5');
    dot(ctx, ax, hw * 0.44, 0.32, '#57534e');
  }

  dot(ctx, ax + 0.5, ay + 0.5, 1.1, 'rgba(0,0,0,0.34)');
  star(ctx, ax, ay, s * 0.27, '#b91c1c', '#7f1d1d');

  ctx.restore();
}

/** Половина ширины проёма калитки в оградке (гарантирует комфортный проход пешком даже для узких оградок). */
export function getFenceGateSpan(w: number): number {
  return Math.min(w * 0.31, Math.min(13.5, Math.max(6.6, w * 0.175)));
}

/** Половина ширины прохода кирпичного тортколя. */
export function getTortkolEntranceHalfSpan(w: number): number {
  return Math.min(w * 0.31, Math.max(6.4, w * 0.17));
}

/** Рисует створку калитки в локальной системе оградки (шарнир на gateL, wallY). */
export function drawFenceGateLeaf(
  ctx: Ctx,
  gateL: number,
  gateR: number,
  wallY: number,
  isOpen: boolean,
  color: string,
  highlight: string,
  shadow: string
) {
  const span = gateR - gateL;
  let gx2 = gateR;
  let gy2 = wallY;
  if (isOpen) {
    // Открывается наружу (+Y) на ~84° к левой стойке, освобождая проход и внутренний двор
    const openAngle = 1.46;
    gx2 = gateL + Math.cos(openAngle) * span;
    gy2 = wallY + Math.sin(openAngle) * span;
  }

  ctx.strokeStyle = 'rgba(0,0,0,0.34)';
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(gateL + 0.9, wallY + 1.1);
  ctx.lineTo(gx2 + 0.9, gy2 + 1.1);
  ctx.stroke();

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(gateL, wallY);
  ctx.lineTo(gx2, gy2);
  ctx.stroke();

  ctx.strokeStyle = highlight;
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(gateL, wallY - 0.28);
  ctx.lineTo(gx2, gy2 - 0.28);
  ctx.stroke();

  // Щеколда/петля на створке
  const mx = (gateL + gx2) * 0.5;
  const my = (wallY + gy2) * 0.5;
  dot(ctx, mx, my, 0.48, shadow);
  if (!isOpen) {
    dot(ctx, gateR - 0.8, wallY, 0.42, highlight);
  }
}

/** 3D-оградка: фундаментные стаканы, кованые прутья/ромбы, навершия-шары, калитка со щеколдой и тень. */
function drawFence3D(
  ctx: Ctx,
  rnd: Rnd,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: {
    color: string;
    highlight: string;
    shadow: string;
    pattern: 'pickets' | 'diamonds' | 'scrolls' | 'pipes';
    rust: boolean;
    gateMode?: number | 'closed' | 'open_out' | 'none';
  }
) {
  const { color, highlight, shadow, pattern } = opts;
  const halfGate = getFenceGateSpan(w);
  const midX = x + w * 0.5;
  const gateL = midX - halfGate;
  const gateR = midX + halfGate;

  ctx.strokeStyle = 'rgba(20,26,12,0.28)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(gateR, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(gateL, y + h);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(gateR + 1.2, y + h + 1.5);
  ctx.lineTo(x + w + 1.2, y + h + 1.5);
  ctx.lineTo(x + w + 1.2, y + 1.5);
  ctx.lineTo(x + 1.2, y + 1.5);
  ctx.lineTo(x + 1.2, y + h + 1.5);
  ctx.lineTo(gateL + 1.2, y + h + 1.5);
  ctx.stroke();

  ctx.strokeStyle = shadow;
  ctx.lineWidth = 0.45;
  if (pattern === 'pickets' || pattern === 'scrolls') {
    for (let px = x + 3; px < x + w - 2; px += 3.2) {
      dot(ctx, px, y + 0.5, 0.35, color);
      if (px < gateL - 1 || px > gateR + 1) dot(ctx, px, y + h - 0.5, 0.35, color);
    }
    for (let py = y + 3; py < y + h - 2; py += 3.2) {
      dot(ctx, x + 0.5, py, 0.35, color);
      dot(ctx, x + w - 0.5, py, 0.35, color);
    }
    if (pattern === 'scrolls') {
      for (let px = x + 4.5; px < x + w - 3; px += 6.4) {
        ctx.beginPath();
        ctx.arc(px, y + 0.3, 0.9, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  } else if (pattern === 'diamonds') {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.45;
    for (let px = x + 4; px < x + w - 3; px += 5.5) {
      ctx.beginPath();
      ctx.moveTo(px, y - 0.6); ctx.lineTo(px + 1.2, y + 0.6);
      ctx.lineTo(px - 1.2, y + 0.6); ctx.closePath();
      ctx.stroke();
    }
  }

  ctx.strokeStyle = color;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(gateR, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(gateL, y + h);
  ctx.stroke();

  ctx.strokeStyle = highlight;
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(x - 0.2, y + h - 0.3);
  ctx.lineTo(x - 0.2, y - 0.3);
  ctx.lineTo(x + w, y - 0.3);
  ctx.stroke();

  if (opts.gateMode !== 'none') {
    const isOpen =
      opts.gateMode === 'open_out' ||
      (typeof opts.gateMode === 'number' && opts.gateMode >= 0.35);
    drawFenceGateLeaf(ctx, gateL, gateR, y + h, isOpen, color, highlight, shadow);
  }

  const posts: [number, number][] = [
    [x, y],
    [x + w * 0.5, y],
    [x + w, y],
    [x, y + h * 0.35],
    [x + w, y + h * 0.35],
    [x, y + h * 0.7],
    [x + w, y + h * 0.7],
    [x, y + h],
    [gateL, y + h],
    [gateR, y + h],
    [x + w, y + h],
  ];
  for (const [px, py] of posts) {
    dot(ctx, px + 0.65, py + 0.75, 1.35, 'rgba(0,0,0,0.34)');
    dot(ctx, px, py, 1.25, '#57534e');
    dot(ctx, px, py, 1.0, shadow);
    dot(ctx, px, py, 0.85, color);
    dot(ctx, px - 0.28, py - 0.28, 0.34, highlight);
    if (opts.rust && rnd() < 0.38) {
      dot(ctx, px + 0.25, py + 0.25, 0.38, 'rgba(124,45,18,0.65)');
    }
  }
}

/** Мусульманская кирпичная ограда-тортколь со ступенчатыми башенками и полумесяцами. */
function drawTortkol3D(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, brickMain: string, brickDark: string, mortar: string) {
  const wallT = 3.4;
  const entHalf = getTortkolEntranceHalfSpan(w);
  const entL = x + w * 0.5 - entHalf;
  const entR = x + w * 0.5 + entHalf;

  box(ctx, x + 1.4, y + 1.6, w, h, 'rgba(0,0,0,0.34)');
  box(ctx, x + wallT, y + wallT, w - wallT * 2, 1.5, 'rgba(0,0,0,0.32)');
  box(ctx, x + wallT, y + wallT, 1.3, h - wallT * 2, 'rgba(0,0,0,0.28)');

  box(ctx, x, y, w, wallT, brickMain);
  box(ctx, x, y, wallT, h, brickMain);
  box(ctx, x + w - wallT, y, wallT, h, brickMain);
  box(ctx, x, y + h - wallT, entL - x, wallT, brickMain);
  box(ctx, entR, y + h - wallT, x + w - entR, wallT, brickMain);

  box(ctx, x, y + wallT - 0.7, w, 0.7, brickDark);
  box(ctx, x + w - 0.7, y, 0.7, h, brickDark);
  box(ctx, x, y, w, 0.5, 'rgba(255,245,225,0.24)');
  box(ctx, x, y, 0.5, h, 'rgba(255,245,225,0.20)');

  for (let by = y + 2; by < y + h - 1; by += 2.6) {
    box(ctx, x, by, wallT, 0.42, mortar);
    box(ctx, x + w - wallT, by, wallT, 0.42, mortar);
  }
  for (let bx = x + 2; bx < x + w - 1; bx += 3.2) {
    box(ctx, bx, y, 0.42, wallT, mortar);
    if (bx < entL || bx > entR) box(ctx, bx, y + h - wallT, 0.42, wallT, mortar);
  }

  const turrets: [number, number, number][] = [
    [x + 1.5, y + 1.5, 2.5],
    [x + w - 1.5, y + 1.5, 2.5],
    [x + 1.5, y + h - 1.5, 2.5],
    [x + w - 1.5, y + h - 1.5, 2.5],
    [entL, y + h - 1.6, 1.9],
    [entR, y + h - 1.6, 1.9],
  ];
  for (const [tx, ty, tr] of turrets) {
    dot(ctx, tx + 1.0, ty + 1.1, tr * 1.12, 'rgba(0,0,0,0.36)');
    box(ctx, tx - tr, ty - tr, tr * 2, tr * 2, brickDark);
    box(ctx, tx - tr * 0.88, ty - tr * 0.88, tr * 1.76, tr * 1.76, '#c5b496');
    dot(ctx, tx, ty, tr * 0.65, '#dfd3bc');
    dot(ctx, tx - 0.3, ty - 0.3, tr * 0.28, '#a16207');
  }
  if (rnd() < 0.6) mossCluster(ctx, rnd, x + 2.5, y + h - 4, 1.4);
}

/** Объёмный поминальный столик со скамеечкой, ножками, посудой и цветами. */
function drawMemorialTable3D(ctx: Ctx, rnd: Rnd, x: number, y: number, col: string, lightCol: string, darkCol: string, withBench = true) {
  box(ctx, x + 1.0, y + 1.2, 7.2, 5.6, 'rgba(0,0,0,0.32)');
  box(ctx, x + 0.5, y + 5.6, 7.2, 1.0, darkCol);
  box(ctx, x, y, 7.2, 5.6, col);
  box(ctx, x, y, 7.2, 0.5, lightCol);
  box(ctx, x, y, 0.5, 5.6, lightCol);
  ctx.strokeStyle = darkCol;
  ctx.lineWidth = 0.4;
  ctx.strokeRect(x, y, 7.2, 5.6);
  box(ctx, x + 0.3, y + 1.85, 6.6, 0.3, darkCol);
  box(ctx, x + 0.3, y + 3.7, 6.6, 0.3, darkCol);

  box(ctx, x + 1.2, y + 1.2, 2.5, 2.4, '#e7e2d4');
  dot(ctx, x + 2.4, y + 2.3, 0.55, '#a8b8c4');
  if (rnd() < 0.65) {
    dot(ctx, x + 5.2, y + 2.9, 0.5, '#b91c1c');
    dot(ctx, x + 5.8, y + 2.2, 0.45, '#d97706');
  }

  if (withBench) {
    box(ctx, x + 0.9, y + 7.9, 7.2, 2.3, 'rgba(0,0,0,0.30)');
    box(ctx, x, y + 9.2, 7.2, 0.7, darkCol);
    box(ctx, x, y + 7.2, 7.2, 2.1, col);
    box(ctx, x, y + 7.2, 7.2, 0.45, lightCol);
    box(ctx, x + 0.4, y + 8.15, 6.4, 0.25, darkCol);
  }
}

/** Вырытая свежая могильная яма со слоями грунта, деревянной опалубкой, отвалом и лопатой. */
function drawDugGravePit(ctx: Ctx, rnd: Rnd) {
  drawMound3D(ctx, rnd, 9.2, 3, 5.4, 17, {
    soilDark: '#47331f',
    soilMid: '#684c30',
    soilLight: '#856542',
    ridgeLight: 'rgba(170,136,92,0.45)',
    fresh: true,
    clods: 24,
  });

  box(ctx, -8.5, -18.5, 13, 40, '#4f3a25');
  box(ctx, -7.8, -17.8, 11.6, 38.6, '#7c5c3a');
  box(ctx, -7.8, -17.8, 11.6, 0.5, '#9e7850');

  box(ctx, -6.5, -16.2, 9.0, 35.4, '#5a3f26');
  box(ctx, -5.8, -15.4, 7.6, 33.8, '#3d2918');
  box(ctx, -5.1, -14.5, 6.2, 32.0, '#140d07');
  box(ctx, -5.1, 16.0, 6.2, 1.5, '#7c5834');
  box(ctx, -0.3, -14.5, 1.4, 32.0, '#6b4a2b');

  ctx.save();
  ctx.translate(8.5, -8.5);
  ctx.rotate(0.42);
  box(ctx, 0.5, 0.5, 1.0, 11, 'rgba(0,0,0,0.32)');
  box(ctx, -0.35, -4, 0.7, 10, '#8d6238');
  box(ctx, -1.3, 5.5, 2.6, 3.0, '#64748b');
  box(ctx, -1.3, 5.5, 2.6, 0.6, '#94a3b8');
  ctx.restore();
}

/** Один участок 28 x 50 с изголовьем вверху (для grave_block). */
function grave(ctx: Ctx, rnd: Rnd, style: number, plan?: SingleSlotPlan, suppressFence = false) {
  organicPoly(ctx, rnd, 0.5, 1.2, 13.8, 24.8, 16, 0.08, (rnd() - 0.5) * 0.08);
  ctx.fillStyle = 'rgba(20, 28, 14, 0.34)';
  ctx.fill();

  if (style === 0) {
    const neglect = rnd();
    const enc = suppressFence ? 'curb' : (plan?.enclosureKind ?? (rnd() < 0.26 ? 'tortkol' : (rnd() < 0.76 ? 'fence' : 'curb')));
    organicPoly(ctx, rnd, 0, 1, 12.2, 23.0, 14, 0.05);
    ctx.fillStyle = pick(rnd, ['#6c5f48', '#766950', '#605542']);
    ctx.fill();
    speckle(ctx, rnd, -11, -21, 22, 44, 65, ['#9b8d70', '#483f30', '#7e7259']);
    mossSpots(ctx, rnd, -11, -21, 22, 44, neglect > 0.55 ? 4 : 2);

    if (enc === 'tortkol') {
      const brick = plan?.brickColor ?? pick(rnd, ['#8f4d35', '#a38968', '#78422f']);
      drawTortkol3D(ctx, rnd, -13, -24, 26, 49, brick, '#542c1d', '#3e2216');
    } else if (enc === 'fence') {
      drawFence3D(ctx, rnd, -13, -23, 26, 47, {
        color: plan?.fenceColor ?? pick(rnd, ['#2b4a35', '#344c63', '#23282e', '#6f7780']),
        highlight: plan?.fenceHighlight ?? '#94a3b8',
        shadow: plan?.fenceShadow ?? '#161b20',
        pattern: plan?.fencePattern ?? (rnd() < 0.5 ? 'pickets' : 'diamonds'),
        rust: plan?.fenceRust ?? (neglect > 0.5),
        gateMode: plan ? 'none' : 'closed',
      });
    } else {
      drawBeveledCurb(ctx, rnd, -10.5, -18.5, 21, 41, 1.5, '#9ca1a6', '#cbd5e1', '#57534e', '#3f3b38');
    }

    drawMound3D(ctx, rnd, 0, 4.5, 6.2, 13.8, {
      soilDark: '#5b4c36',
      soilMid: '#7d6b4f',
      soilLight: '#978464',
      ridgeLight: 'rgba(182,162,128,0.42)',
      overgrown: neglect > 0.5,
      clods: 14,
    });
    grass(ctx, rnd, -9, 3, neglect > 0.45 ? 10 : 4);
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, neglect > 0.4 ? 5 : 2);

    if (rnd() < 0.26) {
      box(ctx, -2.2, -19.5, 6.5, 8.5, 'rgba(0,0,0,0.34)');
      box(ctx, -3.5, -21, 7, 8, '#b5b0a4');
      box(ctx, -3.5, -21, 7, 1.2, '#dcd8ce');
      dot(ctx, 0, -21, 3.6, '#c8c4b8');
      dot(ctx, -0.8, -21.8, 1.4, '#e7e4db');
      crescent(ctx, 0, -21, 1.9, '#3d3934');
    } else {
      const dark = rnd() < 0.55;
      drawStele3D(ctx, rnd, 0, -21, 12.5, 8.5, {
        shape: rnd() < 0.6 ? 'mihrab' : 'arch',
        bodyCol: dark ? '#262321' : '#a8a399',
        topCol: dark ? '#524d49' : '#d2cec4',
        sideCol: dark ? '#110f0e' : '#6c6860',
        accentCol: dark ? '#d6d3c8' : '#1f4428',
        portrait: false,
        emblem: 'crescent',
      });
    }
    return;
  }

  if (style === 1) {
    const surfaceKind = rnd();
    const neglect = rnd();
    const hasFence = !suppressFence && (plan ? plan.enclosureKind === 'fence' : rnd() < 0.78);
    const fx = -11.5;
    const fy = -21.5;
    const fw = 23;
    const fh = 45;

    if (surfaceKind < 0.36) {
      drawTiledGround(
        ctx,
        rnd,
        fx,
        fy,
        fw,
        fh,
        ['#6c6963', '#75726b', '#63605a'],
        '#3f3c37',
        5.75,
        neglect > 0.55
      );
    } else if (surfaceKind < 0.65) {
      drawCrushedStoneBed(ctx, rnd, fx, fy, fw, fh, ['#5c5953', '#7d7870', '#484540', '#969085']);
    } else {
      box(ctx, fx, fy, fw, fh, pick(rnd, ['#544d3b', '#4b4634', '#434832']));
      speckle(ctx, rnd, fx, fy, fw, fh, 55, ['#73684f', '#383224', '#536830']);
    }
    mossSpots(ctx, rnd, -12, -22, 24, 46, neglect > 0.5 ? 4 : 2);

    if (rnd() < 0.48) {
      drawBeveledCurb(ctx, rnd, -7.2, -9.5, 14.4, 26.5, 1.8, '#57534e', '#a8a29e', '#292524', '#1c1917');
      drawMound3D(ctx, rnd, 0, 3.8, 4.9, 11.2, {
        soilDark: '#362a1d',
        soilMid: '#4e3d2b',
        soilLight: '#66513a',
        ridgeLight: 'rgba(130,104,76,0.38)',
        overgrown: neglect > 0.55,
        clods: 10,
      });
      grass(ctx, rnd, -6, 1, neglect > 0.5 ? 6 : 2);
    } else {
      const slabDark = pick(rnd, ['#1c1917', '#2f2d2c', '#4a2121', '#272e36']);
      const slabLight = slabDark === '#4a2121' ? '#7a4545' : '#646669';
      drawLedgerSlab(ctx, rnd, -7.6, -9.8, 15.2, 26.8, slabDark, slabLight, '#09090b', rnd() < 0.68);
    }

    const head = rnd();
    if (head < 0.56) {
      const dark = rnd() < 0.72;
      drawStele3D(ctx, rnd, 0, -21, 13.5, 9.5, {
        shape: pick(rnd, ['arch', 'wave', 'gable']),
        bodyCol: dark ? '#18181b' : '#4a4743',
        topCol: dark ? '#52525b' : '#8d8982',
        sideCol: '#09090b',
        accentCol: '#d6d3c8',
        portrait: true,
        emblem: rnd() < 0.6 ? 'cross' : 'rose',
      });
    } else if (head < 0.78) {
      drawStele3D(ctx, rnd, 0, -20.5, 12.0, 9.0, {
        shape: 'rect',
        bodyCol: '#8a867e',
        topCol: '#cbc7be',
        sideCol: '#4a4742',
        accentCol: '#1f2937',
        portrait: true,
        emblem: 'cross',
      });
    } else {
      drawCross3D(ctx, rnd, 0, -16, 11.5, {
        material: rnd() < 0.5 ? 'iron' : 'oak',
        col: pick(rnd, ['#5c361e', '#24292f', '#8d939a']),
        lightCol: '#cbd5e1',
        darkCol: '#111827',
        tilt: (rnd() - 0.5) * 0.08,
        orthodox: true,
      });
    }

    if (rnd() < 0.68) drawFlowers(ctx, rnd, -0.5, -7.2, 3 + Math.floor(rnd() * 3));
    if (rnd() < 0.25) drawVase(ctx, rnd, -4.8, -11.5, '#18181b');
    if (rnd() < 0.42) drawLampadka(ctx, 5.0, -11.2, rnd() < 0.65);
    if (rnd() < 0.16) drawWreath(ctx, rnd, -6.2, -12, 3.3);
    if (!suppressFence && (plan ? plan.hasTable : rnd() < 0.24)) {
      drawMemorialTable3D(ctx, rnd, 4.6, 11.8, '#6f7378', '#a8aeb5', '#32363b', true);
    }
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, neglect > 0.4 ? 5 : 2);
    if (hasFence) {
      drawFence3D(ctx, rnd, -13, -23, 26, 47, {
        color: plan?.fenceColor ?? pick(rnd, ['#2c4a66', '#284534', '#1a1e24', '#858b91', '#5c2a26']),
        highlight: plan?.fenceHighlight ?? '#cbd5e1',
        shadow: plan?.fenceShadow ?? '#0f172a',
        pattern: plan?.fencePattern ?? pick(rnd, ['pickets', 'diamonds', 'scrolls']),
        rust: plan?.fenceRust ?? (neglect > 0.5),
        gateMode: plan ? 'none' : 'closed',
      });
    }
    return;
  }

  if (style === 2) {
    const neglect = rnd();
    const overgrown = neglect > 0.58;
    organicPoly(ctx, rnd, 0, 1, 12.2, 23.0, 14, 0.06);
    ctx.fillStyle = overgrown ? '#444d30' : pick(rnd, ['#544d38', '#5c5239', '#4b4533']);
    ctx.fill();
    speckle(ctx, rnd, -11, -21, 22, 44, 58, ['#726b44', '#393324', '#4f632f']);
    mossSpots(ctx, rnd, -12, -22, 24, 46, overgrown ? 5 : 3);

    drawMound3D(ctx, rnd, 0, 3.4, 6.5, 13.8, {
      soilDark: overgrown ? '#383d24' : '#403421',
      soilMid: overgrown ? '#4b5130' : '#584932',
      soilLight: overgrown ? '#60683c' : '#6e5c40',
      ridgeLight: 'rgba(138,124,88,0.36)',
      overgrown,
      clods: 12,
    });

    const pal = pick(rnd, [
      { body: '#4c728a', light: '#7ca2ba', dark: '#294254' },
      { body: '#7c838a', light: '#a8b0b8', dark: '#474c52' },
      { body: '#526856', light: '#79947d', dark: '#2f3f33' },
      { body: '#6b412e', light: '#8f5e46', dark: '#402418' },
    ]);

    if (rnd() < 0.62) {
      drawPyramid3D(ctx, rnd, 0, -14.2, 10.2, {
        bodyCol: pal.body,
        lightCol: pal.light,
        darkCol: pal.dark,
        rustLevel: 0.4 + neglect * 0.6,
        tilt: (rnd() - 0.5) * 0.14,
        hasPhoto: rnd() < 0.55,
      });
    } else {
      drawStele3D(ctx, rnd, 0, -20, 11.2, 8.8, {
        shape: 'gable',
        bodyCol: '#69655f',
        topCol: '#9b968e',
        sideCol: '#3f3c38',
        accentCol: '#d6d3c8',
        portrait: rnd() < 0.45,
        emblem: 'star',
      });
    }

    grass(ctx, rnd, -10.5, -4, overgrown ? 14 : 7);
    grass(ctx, rnd, 2, 13, overgrown ? 13 : 6);
    fallenLeaves(ctx, rnd, -11, -21, 22, 43, overgrown ? 6 : 3);
    if (!overgrown && rnd() < 0.34) drawFlowers(ctx, rnd, 0, -5, 2, ['#b91c1c', '#d97706']);
    const hasFence = !suppressFence && (plan ? plan.enclosureKind === 'fence' : rnd() < 0.72);
    if (hasFence) {
      drawFence3D(ctx, rnd, -13, -23, 26, 47, {
        color: plan?.fenceColor ?? pick(rnd, ['#6c3824', '#505a63', '#2e4520', '#3d4854']),
        highlight: plan?.fenceHighlight ?? '#94a3b8',
        shadow: plan?.fenceShadow ?? '#1e242b',
        pattern: 'pipes',
        rust: true,
        gateMode: plan ? 'none' : 'closed',
      });
    }
    return;
  }

  if (style === 3) {
    drawMound3D(ctx, rnd, 0, 4.2, 8.6, 16.5, {
      soilDark: '#2f3620',
      soilMid: '#3e4528',
      soilLight: '#505434',
      ridgeLight: 'rgba(108,120,72,0.34)',
      sunken: rnd() < 0.45,
      overgrown: true,
      clods: 10,
    });
    mossSpots(ctx, rnd, -11, -19, 22, 40, 5);
    const head = rnd();
    if (head < 0.48) {
      const iron = rnd() < 0.4;
      drawCross3D(ctx, rnd, rnd() * 3.5 - 1.75, -14, 11.5, {
        material: iron ? 'iron' : 'oak',
        col: iron ? '#3d3430' : '#573e2b',
        lightCol: iron ? '#6e5a50' : '#856247',
        darkCol: '#1f1813',
        tilt: (rnd() - 0.5) * 0.75,
        orthodox: true,
        rooflet: !iron && rnd() < 0.42,
      });
    } else if (head < 0.78) {
      drawStele3D(ctx, rnd, 0, -19, 11.2, 8.8, {
        shape: 'broken',
        bodyCol: '#69635c',
        topCol: '#958e84',
        sideCol: '#3d3935',
        accentCol: '#403d38',
        portrait: false,
        emblem: 'cross',
      });
    } else {
      ctx.save();
      ctx.rotate((rnd() - 0.5) * 0.25);
      drawLedgerSlab(ctx, rnd, -6.5, -15, 13, 21, '#78736a', '#a8a296', '#45413b', false);
      ctx.strokeStyle = '#1c1917';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(-6.2, -3);
      ctx.lineTo(0.8, -1.2);
      ctx.lineTo(6.3, -4.5);
      ctx.stroke();
      lichenPatch(ctx, rnd, -3.5, -10, 1.4);
      mossCluster(ctx, rnd, 3.2, 2, 1.6);
      ctx.restore();
    }
    if (rnd() < 0.36) {
      ctx.strokeStyle = 'rgba(0,0,0,0.30)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-12.2, -19); ctx.lineTo(-12.2, 22); ctx.lineTo(-3, 24);
      ctx.stroke();
      ctx.strokeStyle = '#5e3b25';
      ctx.lineWidth = 0.95;
      ctx.beginPath();
      ctx.moveTo(-13, -20); ctx.lineTo(-13, 21.5); ctx.lineTo(-3.5, 23.5);
      ctx.moveTo(13, -14); ctx.lineTo(11, 12);
      ctx.stroke();
      dot(ctx, -13, -20, 1.0, '#3b2416');
      dot(ctx, -13, 21.5, 1.0, '#3b2416');
    }
    for (let i = 0; i < 4; i++) grass(ctx, rnd, rnd() * 20 - 12, rnd() * 36 - 16, 7);
    fallenLeaves(ctx, rnd, -12, -20, 24, 42, 6);
    return;
  }

  if (style === 4) {
    drawTiledGround(ctx, rnd, -10, -15, 20, 33, ['#78746d', '#827e76', '#6d6962'], '#47443f', 5.0, false);
    mossSpots(ctx, rnd, -10, -15, 20, 33, 2);
    drawBeveledCurb(ctx, rnd, -5.5, -5.5, 11, 20, 1.3, '#c8c4b8', '#e7e4db', '#78736a', '#4b4742');
    drawMound3D(ctx, rnd, 0, 4.5, 3.8, 8.2, {
      soilDark: '#4a3d2a',
      soilMid: '#68573d',
      soilLight: '#826e4f',
      ridgeLight: 'rgba(158,136,102,0.42)',
      clods: 8,
    });
    const color = pick(rnd, ['#d6d3c8', '#7fa1be', '#b88a9e', '#b5b2a8']);
    if (rnd() < 0.62) {
      drawStele3D(ctx, rnd, 0, -14, 10, 7.8, {
        shape: 'arch',
        bodyCol: color,
        topCol: '#eceae2',
        sideCol: '#69655f',
        accentCol: '#3f3b38',
        portrait: true,
        emblem: 'rose',
      });
    } else {
      drawCross3D(ctx, rnd, 0, -10.5, 8.2, {
        material: 'stone',
        col: color,
        lightCol: '#f5f4ef',
        darkCol: '#64605a',
        tilt: 0,
        orthodox: false,
      });
    }
    drawFlowers(ctx, rnd, 0, -2.5, 3, ['#f4f4f5', '#f9a8d4', '#fde047']);
    for (let i = 0; i < 2; i++) {
      const tx = rnd() * 9 - 4.5;
      const ty = 7.5 + rnd() * 5.5;
      dot(ctx, tx + 0.5, ty + 0.6, 1.5, 'rgba(0,0,0,0.28)');
      dot(ctx, tx, ty, 1.45, pick(rnd, ['#b45309', '#9b2c2c', '#3b5878', '#8c4b18']));
      dot(ctx, tx, ty - 1.5, 0.85, '#d6b45c');
    }
    fallenLeaves(ctx, rnd, -9, -14, 18, 30, 2);
    if (!suppressFence) {
      drawFence3D(ctx, rnd, -11, -17, 22, 37, {
        color: plan?.fenceColor ?? color,
        highlight: plan?.fenceHighlight ?? '#f5f5f4',
        shadow: plan?.fenceShadow ?? '#57534e',
        pattern: 'pickets',
        rust: false,
        gateMode: plan ? 'none' : 'closed',
      });
    }
    return;
  }

  if (style === 5) {
    organicPoly(ctx, rnd, 0, 1, 12.6, 23.5, 16, 0.06);
    ctx.fillStyle = '#5c472f';
    ctx.fill();
    speckle(ctx, rnd, -12, -22, 24, 46, 90, ['#826745', '#3e2d1b', '#4d3a24']);

    drawMound3D(ctx, rnd, 0, 3.2, 8.0, 17.5, {
      soilDark: '#362515',
      soilMid: '#523b24',
      soilLight: '#6e5235',
      ridgeLight: 'rgba(138,104,68,0.45)',
      fresh: true,
      clods: 30,
    });

    if (rnd() < 0.56) {
      drawCross3D(ctx, rnd, 0, -18, 10.5, {
        material: 'oak',
        col: '#9a7140',
        lightCol: '#c4965c',
        darkCol: '#593b1a',
        tilt: (rnd() - 0.5) * 0.05,
        orthodox: true,
      });
    } else {
      box(ctx, -0.7, -20, 1.4, 10, '#784410');
      drawStele3D(ctx, rnd, 0, -23, 11.5, 6.5, {
        shape: 'mihrab',
        bodyCol: '#d6d3c8',
        topCol: '#f1efe8',
        sideCol: '#78736a',
        accentCol: '#1f4428',
        portrait: false,
        emblem: 'crescent',
      });
    }
    const count = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) {
      drawWreath(ctx, rnd, (i % 2 ? 4.4 : -4.4) + (rnd() - 0.5) * 1.8, -5.5 + Math.floor(i / 2) * 10.5, 3.5);
    }
    drawFlowers(ctx, rnd, 0, 15.5, 5, ['#b91c1c', '#dc2626', '#f5f5f4']);
    drawLampadka(ctx, 5.2, -14.5, true);
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, 2);
    return;
  }

  if (style === 6) {
    ctx.strokeStyle = 'rgba(214,211,200,0.45)';
    ctx.lineWidth = 0.45;
    ctx.setLineDash([2.2, 1.8]);
    ctx.strokeRect(-12, -22, 24, 46);
    ctx.setLineDash([]);
    for (const px of [-12, 12]) {
      for (const py of [-22, 24]) {
        dot(ctx, px + 0.4, py + 0.5, 1.1, 'rgba(0,0,0,0.32)');
        dot(ctx, px, py, 1.0, '#96723a');
        dot(ctx, px - 0.25, py - 0.25, 0.4, '#d6b478');
      }
    }
    box(ctx, -2.5, -24.5, 6.2, 3.8, 'rgba(0,0,0,0.28)');
    box(ctx, -3.2, -25.2, 6.4, 3.6, '#d6d3c8');
    box(ctx, -2.0, -23.7, 4.0, 0.55, '#4c4842');

    if (plan ? plan.isDugPit : rnd() < 0.08) {
      drawDugGravePit(ctx, rnd);
    } else {
      speckle(ctx, rnd, -11, -21, 22, 44, 24, ['#6c6348', '#54642e', '#7e7657']);
      grass(ctx, rnd, -8, -6, 6);
      grass(ctx, rnd, 2, 10, 5);
      fallenLeaves(ctx, rnd, -10, -18, 20, 38, 3);
    }
    return;
  }

  organicPoly(ctx, rnd, 0, 1, 12.2, 23.0, 14, 0.04);
  ctx.fillStyle = '#42562c';
  ctx.fill();
  speckle(ctx, rnd, -11.5, -21.5, 23, 45, 48, ['#536830', '#344622', '#64793c']);
  mossSpots(ctx, rnd, -12, -22, 24, 46, 2);

  drawBeveledCurb(ctx, rnd, -9.2, -11.2, 18.4, 31.2, 1.7, '#9ca3af', '#e2e8f0', '#475569', '#1e293b');
  drawMound3D(ctx, rnd, 0, 4.4, 5.4, 11.8, {
    soilDark: '#3f3524',
    soilMid: '#594b34',
    soilLight: '#6e5e42',
    ridgeLight: 'rgba(146,128,96,0.38)',
    clods: 8,
  });

  drawStele3D(ctx, rnd, 0, -21, 13, 9.2, {
    shape: 'gable',
    bodyCol: '#9e9a92',
    topCol: '#dbd7ce',
    sideCol: '#57534e',
    accentCol: '#292524',
    portrait: rnd() < 0.5,
    emblem: 'star',
  });
  drawFlowers(ctx, rnd, 0, -5.5, 4, ['#b91c1c', '#dc2626']);
  drawLampadka(ctx, 5.2, -12.5, rnd() < 0.5);
  fallenLeaves(ctx, rnd, -11, -20, 22, 42, 2);
}

function pushSlotSubBox(
  subBoxes: GraveBlockSubBoxSpec[],
  tx: number,
  ty: number,
  rot: number,
  sx: number,
  sy: number,
  bx: number,
  by: number,
  bhw: number,
  bhh: number,
  scaleHalfHeight = true
) {
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const sbx = bx * sx;
  const sby = by * sy;
  subBoxes.push({
    lx: tx + sbx * cos - sby * sin,
    ly: ty + sbx * sin + sby * cos,
    halfWidth: bhw * sx,
    halfHeight: scaleHalfHeight ? bhh * sy : bhh,
    angle: rot,
  });
}

function addFenceBlueprint(
  subBoxes: GraveBlockSubBoxSpec[],
  gates: GraveBlockGateSpec[],
  tx: number,
  ty: number,
  rot: number,
  sx: number,
  sy: number,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  color: string,
  highlight: string,
  shadow: string
) {
  const railHalf = 0.72;
  const gateHalf = getFenceGateSpan(fw);
  const midX = fx + fw * 0.5;
  const gateL = midX - gateHalf;
  const gateR = midX + gateHalf;
  const midY = fy + fh * 0.5;
  const leftArmW = gateL - fx;
  const rightArmW = fx + fw - gateR;

  // Задняя (верхняя) перекладина
  pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, midX, fy, fw * 0.5, railHalf, false);
  // Левая и правая боковые стенки
  pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, fx, midY, railHalf / sx, fh * 0.5, true);
  pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, fx + fw, midY, railHalf / sx, fh * 0.5, true);
  // Передние створки слева и справа от проёма калитки
  if (leftArmW > 0.5) {
    pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, fx + leftArmW * 0.5, fy + fh, leftArmW * 0.5, railHalf, false);
  }
  if (rightArmW > 0.5) {
    pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, gateR + rightArmW * 0.5, fy + fh, rightArmW * 0.5, railHalf, false);
  }

  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  const gbx = midX * sx;
  const gby = (fy + fh) * sy;
  gates.push({
    gateIndex: gates.length,
    cx: tx + gbx * cos - gby * sin,
    cy: ty + gbx * sin + gby * cos,
    angle: rot,
    width: gateHalf * 2 * sx,
    halfHeight: railHalf,
    slotX: tx,
    slotY: ty,
    slotRot: rot,
    sx,
    sy,
    gateL,
    gateR,
    wallY: fy + fh,
    color,
    highlight,
    shadow,
  });
}

function getBlockCacheKey(prop: StreetProp): number {
  const rawVariant = prop.variant ?? 0;
  const style = Math.floor(rawVariant / 8);
  const subLayout = ((rawVariant % 8) + idHash(prop.id || '')) % VARIANTS_PER_STYLE;
  return style * VARIANTS_PER_STYLE + subLayout;
}

function buildGraveBlockBlueprint(key: number): GraveBlockBlueprint {
  const rnd = makeRnd((key + 1) * 7919 + 31337);
  const style = Math.floor(key / VARIANTS_PER_STYLE);
  const variantIdx = key % VARIANTS_PER_STYLE;

  const dxAmp = style === 3 ? 5.0 : (style === 2 || style === 0 ? 3.6 : (style === 1 ? 2.5 : 1.7));
  const dyAmp = style === 3 ? 5.8 : (style === 2 || style === 0 ? 4.2 : (style === 1 ? 2.9 : 1.9));
  const rotAmp = style === 3 ? 0.21 : (style === 2 || style === 0 ? 0.11 : (style === 1 ? 0.055 : 0.03));
  const gapChance = style === 3 ? 0.26 : (style === 2 ? 0.16 : (style === 0 ? 0.12 : (style === 1 ? 0.09 : (style === 4 || style === 5 ? 0.06 : 0))));
  const hasFamilyPair = (style === 1 || style === 2 || style === 0) && (variantIdx % 5 === 2);
  const pairStart = variantIdx % 3;

  const subBoxes: GraveBlockSubBoxSpec[] = [];
  const gates: GraveBlockGateSpec[] = [];
  const slots: SingleSlotPlan[] = [];
  let plotsDrawn = 0;

  for (let i = 0; i < 4; i++) {
    const slotBaseX = -47 + i * 31.5;
    const waveY = style === 7 || style === 6 ? 0 : ((i % 2 === 0 ? -1.8 : 1.8) + (rnd() - 0.5) * 1.4);

    if (hasFamilyPair && i === pairStart) {
      const pairCx = slotBaseX + 15.5 + (rnd() - 0.5) * 2.5;
      const pairCy = (rnd() - 0.5) * dyAmp * 0.6;
      const pairRot = (rnd() - 0.5) * rotAmp;
      const pairSubY0 = (rnd() - 0.5) * 2.2;
      const pairSubY1 = (rnd() - 0.5) * 2.2;
      const fenceColor = pick(rnd, ['#2b4a35', '#2c4a66', '#23282e', '#6e523a']);
      const fenceHighlight = '#cbd5e1';
      const fenceShadow = '#0f172a';
      const hasTable = rnd() < 0.58;

      slots.push({
        isGap: false,
        isPair: true,
        slotX: pairCx,
        slotY: pairCy,
        rot: pairRot,
        sx: 1,
        sy: 1,
        enclosureKind: 'fence',
        hasTable,
        isDugPit: false,
        fenceColor,
        fenceHighlight,
        fenceShadow,
        fencePattern: 'scrolls',
        fenceRust: style === 2,
        brickColor: '#8f4d35',
        pairSubY0,
        pairSubY1,
      });

      // Наружная семейная оградка 51x49 с открываемой калиткой по центру (+Y)
      addFenceBlueprint(
        subBoxes,
        gates,
        pairCx,
        pairCy,
        pairRot,
        1,
        1,
        -25.5,
        -24,
        51,
        49,
        fenceColor,
        fenceHighlight,
        fenceShadow
      );
      // Две внутренние могилы (оставляют центральный проход 13px и площадку впереди перед калиткой)
      pushSlotSubBox(subBoxes, pairCx, pairCy, pairRot, 1, 1, -12.5, pairSubY0 - 6.2, 5.9, 13.8);
      pushSlotSubBox(subBoxes, pairCx, pairCy, pairRot, 1, 1, 12.5, pairSubY1 - 6.2, 5.9, 13.8);
      if (hasTable) {
        pushSlotSubBox(subBoxes, pairCx, pairCy, pairRot, 1, 1, 17.1, 18.0, 3.6, 4.5);
      }

      plotsDrawn += 2;
      i++;
      continue;
    }

    const canGap = gapChance > 0 && (plotsDrawn > 0 || i < 2);
    if (canGap && rnd() < gapChance) {
      const gx = slotBaseX + (rnd() - 0.5) * 4;
      slots.push({
        isGap: true,
        isPair: false,
        slotX: gx,
        slotY: waveY,
        rot: 0,
        sx: 1,
        sy: 1,
        enclosureKind: 'none',
        hasTable: false,
        isDugPit: false,
        fenceColor: '#23282e',
        fenceHighlight: '#cbd5e1',
        fenceShadow: '#0f172a',
        fencePattern: 'pickets',
        fenceRust: false,
        brickColor: '#8f4d35',
        pairSubY0: 0,
        pairSubY1: 0,
      });
      continue;
    }

    const tx = slotBaseX + (rnd() - 0.5) * 2 * dxAmp;
    const ty = waveY + (rnd() - 0.5) * 2 * dyAmp;
    const rot = style === 6 ? 0 : (rnd() - 0.5) * 2 * rotAmp;
    const sx = style === 6 || style === 7 ? 1 : 0.91 + rnd() * 0.13;
    const sy = style === 6 || style === 7 ? 1 : 0.93 + rnd() * 0.11;

    let enclosureKind: SingleSlotPlan['enclosureKind'] = 'none';
    let hasTable = false;
    let isDugPit = false;
    let fenceColor = '#23282e';
    let fenceHighlight = '#cbd5e1';
    let fenceShadow = '#0f172a';
    let fencePattern: SingleSlotPlan['fencePattern'] = 'pickets';
    let fenceRust = false;
    let brickColor = '#8f4d35';

    if (style === 0) {
      const k = rnd();
      const neg = rnd() > 0.5;
      if (k < 0.26) {
        enclosureKind = 'tortkol';
        brickColor = pick(rnd, ['#8f4d35', '#a38968', '#78422f']);
      } else if (k < 0.76) {
        enclosureKind = 'fence';
        fenceColor = pick(rnd, ['#2b4a35', '#344c63', '#23282e', '#6f7780']);
        fenceHighlight = '#94a3b8';
        fenceShadow = '#161b20';
        fencePattern = rnd() < 0.5 ? 'pickets' : 'diamonds';
        fenceRust = neg;
      } else {
        enclosureKind = 'curb';
      }
    } else if (style === 1) {
      enclosureKind = rnd() < 0.78 ? 'fence' : 'curb';
      hasTable = rnd() < 0.24;
      fenceColor = pick(rnd, ['#2c4a66', '#284534', '#1a1e24', '#858b91', '#5c2a26']);
      fencePattern = pick(rnd, ['pickets', 'diamonds', 'scrolls']);
      fenceRust = rnd() > 0.5;
    } else if (style === 2) {
      enclosureKind = rnd() < 0.72 ? 'fence' : 'none';
      fenceColor = pick(rnd, ['#6c3824', '#505a63', '#2e4520', '#3d4854']);
      fenceHighlight = '#94a3b8';
      fenceShadow = '#1e242b';
      fencePattern = 'pipes';
      fenceRust = true;
    } else if (style === 4) {
      enclosureKind = 'fence';
      fenceColor = pick(rnd, ['#d6d3c8', '#7fa1be', '#b88a9e', '#b5b2a8']);
      fenceHighlight = '#f5f5f4';
      fenceShadow = '#57534e';
      fencePattern = 'pickets';
    } else if (style === 6) {
      isDugPit = rnd() < 0.08;
    }

    slots.push({
      isGap: false,
      isPair: false,
      slotX: tx,
      slotY: ty,
      rot,
      sx,
      sy,
      enclosureKind,
      hasTable,
      isDugPit,
      fenceColor,
      fenceHighlight,
      fenceShadow,
      fencePattern,
      fenceRust,
      brickColor,
      pairSubY0: 0,
      pairSubY1: 0,
    });

    if (style === 6) {
      if (isDugPit) {
        pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 2.0, 1.5, 9.5, 18.5);
      }
    } else if (enclosureKind === 'fence') {
      if (style === 4) {
        addFenceBlueprint(subBoxes, gates, tx, ty, rot, sx, sy, -11, -17, 22, 37, fenceColor, fenceHighlight, fenceShadow);
        pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 0, -5.0, 5.4, 10.5);
      } else {
        addFenceBlueprint(subBoxes, gates, tx, ty, rot, sx, sy, -13, -23, 26, 47, fenceColor, fenceHighlight, fenceShadow);
        pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 0, -6.5, 6.2, 14.2);
        if (hasTable) {
          pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 8.2, 16.4, 3.6, 4.4);
        }
      }
    } else if (enclosureKind === 'tortkol') {
      const wallT = 3.4;
      const entHalf = getTortkolEntranceHalfSpan(26);
      const armW = 13 - entHalf;
      // Кирпичные стены тортколя с открытым проходом спереди
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 0, -24 + wallT * 0.5, 13, wallT * 0.5);
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, -13 + wallT * 0.5, 0.5, wallT * 0.5, 24.5);
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 13 - wallT * 0.5, 0.5, wallT * 0.5, 24.5);
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, -13 + armW * 0.5, 25 - wallT * 0.5, armW * 0.5, wallT * 0.5);
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 13 - armW * 0.5, 25 - wallT * 0.5, armW * 0.5, wallT * 0.5);
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 0, -6.5, 5.8, 13.5);
    } else {
      // Открытый участок без оградки (памятник/крест/холмик)
      pushSlotSubBox(subBoxes, tx, ty, rot, sx, sy, 0, -2.0, 6.6, 16.0);
    }

    plotsDrawn++;
  }

  return { style, subBoxes, gates, slots };
}

/** Возвращает детерминированный чертёж геометрии, коллизий и калиток блока могил (без DOM). */
export function getGraveBlockBlueprint(prop: StreetProp): GraveBlockBlueprint {
  const key = getBlockCacheKey(prop);
  let bp = blockBlueprintCache.get(key);
  if (!bp) {
    bp = buildGraveBlockBlueprint(key);
    blockBlueprintCache.set(key, bp);
  }
  return bp;
}

function buildBlock(key: number): HTMLCanvasElement {
  const w = GRAVE_BLOCK_W + BLOCK_PAD_X * 2;
  const h = GRAVE_BLOCK_H + BLOCK_PAD_Y * 2;
  const canvas = document.createElement('canvas');
  canvas.width = w * SCALE;
  canvas.height = h * SCALE;
  const ctx = canvas.getContext('2d')!;
  const rnd = makeRnd((key + 1) * 7919);

  ctx.scale(SCALE, SCALE);
  ctx.translate(w / 2, h / 2);

  let bp = blockBlueprintCache.get(key);
  if (!bp) {
    bp = buildGraveBlockBlueprint(key);
    blockBlueprintCache.set(key, bp);
  }
  const { style, slots } = bp;
  const variantIdx = key % VARIANTS_PER_STYLE;

  const washN = 2 + (variantIdx % 2);
  for (let wIdx = 0; wIdx < washN; wIdx++) {
    organicPoly(
      ctx,
      rnd,
      (rnd() - 0.5) * 84,
      (rnd() - 0.5) * 18,
      21 + rnd() * 14,
      14 + rnd() * 9,
      12,
      0.16,
      (rnd() - 0.5) * 0.6
    );
    ctx.fillStyle = 'rgba(26, 34, 16, 0.22)';
    ctx.fill();
  }

  for (const sl of slots) {
    if (sl.isPair) {
      ctx.save();
      ctx.translate(sl.slotX, sl.slotY);
      ctx.rotate(sl.rot);
      for (const [subX, subY] of [[-12.5, sl.pairSubY0], [12.5, sl.pairSubY1]] as [number, number][]) {
        ctx.save();
        ctx.translate(subX, subY);
        ctx.scale(0.94, 0.96);
        grave(ctx, rnd, style, undefined, true);
        ctx.restore();
      }
      drawFence3D(ctx, rnd, -25.5, -24, 51, 49, {
        color: sl.fenceColor,
        highlight: sl.fenceHighlight,
        shadow: sl.fenceShadow,
        pattern: 'scrolls',
        rust: sl.fenceRust,
        gateMode: 'none',
      });
      if (sl.hasTable) {
        drawMemorialTable3D(ctx, rnd, 13.5, 13.5, '#5c6670', '#9ca3af', '#272c33', true);
      }
      ctx.restore();
      continue;
    }

    if (sl.isGap) {
      organicPoly(ctx, rnd, sl.slotX, sl.slotY + 2, 11 + rnd() * 3, 18 + rnd() * 4, 12, 0.14, (rnd() - 0.5) * 0.45);
      ctx.fillStyle = 'rgba(38, 48, 24, 0.34)';
      ctx.fill();
      grass(ctx, rnd, sl.slotX - 7, sl.slotY + 2, 10);
      grass(ctx, rnd, sl.slotX + 1, sl.slotY - 8, 7);
      fallenLeaves(ctx, rnd, sl.slotX - 11, sl.slotY - 14, 22, 32, 5);
      continue;
    }

    ctx.save();
    ctx.translate(sl.slotX, sl.slotY);
    if (sl.rot !== 0) ctx.rotate(sl.rot);
    if (sl.sx !== 1 || sl.sy !== 1) ctx.scale(sl.sx, sl.sy);
    grave(ctx, rnd, style, sl);
    ctx.restore();
  }
  return canvas;
}

export function renderPropGraveBlock(ctx: Ctx, prop: StreetProp) {
  const key = getBlockCacheKey(prop);
  let sprite = blockCache.get(key);
  if (!sprite) {
    sprite = buildBlock(key);
    blockCache.set(key, sprite);
  }
  const w = GRAVE_BLOCK_W + BLOCK_PAD_X * 2;
  const h = GRAVE_BLOCK_H + BLOCK_PAD_Y * 2;
  ctx.drawImage(sprite, -w / 2, -h / 2, w, h);

  const bp = blockBlueprintCache.get(key) ?? getGraveBlockBlueprint(prop);
  if (bp.gates.length > 0) {
    const openMask = prop.openSubGates ?? 0;
    for (const g of bp.gates) {
      const isOpen = (openMask & (1 << g.gateIndex)) !== 0;
      ctx.save();
      ctx.translate(g.slotX, g.slotY);
      if (g.slotRot !== 0) ctx.rotate(g.slotRot);
      if (g.sx !== 1 || g.sy !== 1) ctx.scale(g.sx, g.sy);
      drawFenceGateLeaf(ctx, g.gateL, g.gateR, g.wallY, isOpen, g.color, g.highlight, g.shadow);
      ctx.restore();
    }
  }
}

/**
 * Построение 4×-спрайта для одиночного могильного участка Старого кладбища (grave_plot).
 * Эпохи 0..3 × подтипы 0..3 × isBroken × 6 хэш-вариаций.
 */
function buildPlotSprite(key: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = PLOT_W * SCALE;
  canvas.height = PLOT_H * SCALE;
  const ctx = canvas.getContext('2d')!;
  const rnd = makeRnd((key + 17) * 104729);

  ctx.scale(SCALE, SCALE);
  ctx.translate(PLOT_W / 2, PLOT_H / 2 + 1);

  const hashBucket = key % PLOT_HASH_BUCKETS;
  const brokenFlag = Math.floor(key / PLOT_HASH_BUCKETS) % 2;
  const v = Math.floor(key / (PLOT_HASH_BUCKETS * 2));
  const era = Math.floor(v / 4);
  const sub = v % 4;
  const isBroken = brokenFlag === 1;

  const mw = 18 + (hashBucket % 3);
  const mh = 28 + ((hashBucket + 1) % 4);

  organicPoly(ctx, rnd, 0.8, 1.5, mw * 0.56, mh * 0.54, 14, 0.08);
  ctx.fillStyle = 'rgba(18,24,12,0.28)';
  ctx.fill();

  if (era === 0) {
    drawMound3D(ctx, rnd, 0, 2.2, mw * 0.52, mh * 0.48, {
      soilDark: sub % 2 === 0 ? '#2f3a24' : '#3a3324',
      soilMid: sub % 2 === 0 ? '#414f32' : '#4d4432',
      soilLight: sub % 2 === 0 ? '#556540' : '#61563f',
      ridgeLight: 'rgba(130,142,92,0.38)',
      sunken: sub === 1,
      overgrown: true,
      clods: 11,
    });
    mossSpots(ctx, rnd, -mw * 0.42, -mh * 0.38, mw * 0.84, mh * 0.76, 4);
    grass(ctx, rnd, -mw * 0.35, 3, 7);
    fallenLeaves(ctx, rnd, -mw * 0.45, -mh * 0.45, mw * 0.9, mh * 0.9, 4);

    if (sub === 1) {
      ctx.save();
      ctx.rotate(isBroken ? 0.14 : (hashBucket - 2.5) * 0.025);
      drawLedgerSlab(ctx, rnd, -7.5, -9, 15, 22, '#8b8678', '#b7b2a4', '#524e46', false);
      ctx.strokeStyle = '#292524';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(-6.2, 1);
      ctx.lineTo(1.2, 3.2);
      ctx.lineTo(7.0, -1.2);
      ctx.stroke();
      lichenPatch(ctx, rnd, -4.5, -6, 1.5);
      mossCluster(ctx, rnd, 4.8, 9, 1.6);
      ctx.restore();
    } else if (sub === 2) {
      oval(ctx, 1.0, -9.2, 5.8, 4.5, 'rgba(0,0,0,0.36)', 0.12);
      organicPoly(ctx, rnd, 0, -10.5, 5.6, 4.3, 10, 0.12, 0.1);
      const bg = ctx.createLinearGradient(-5, -14, 5, -6);
      bg.addColorStop(0, '#9a9890');
      bg.addColorStop(0.5, '#6c6a62');
      bg.addColorStop(1, '#3f3d38');
      ctx.fillStyle = bg;
      ctx.fill();
      lichenPatch(ctx, rnd, 2.2, -9.8, 1.3);
      mossCluster(ctx, rnd, -3.2, -9.5, 1.4);
      ctx.strokeStyle = '#2b2926';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(-0.3, -12.2); ctx.lineTo(-0.3, -9.0);
      ctx.moveTo(-1.5, -10.9); ctx.lineTo(0.9, -10.9);
      ctx.stroke();
    } else {
      const iron = sub === 3;
      drawCross3D(ctx, rnd, 0, -10.5, 11.2, {
        material: iron ? 'iron' : 'oak',
        col: iron ? '#3b2f2a' : '#59422e',
        lightCol: iron ? '#6b4f3f' : '#8a694b',
        darkCol: '#1f1712',
        tilt: isBroken ? 0.58 : (hashBucket - 2.5) * 0.045,
        orthodox: true,
        rooflet: !iron && hashBucket % 2 === 0,
      });
    }
    return canvas;
  }

  if (era === 1) {
    const paintSets = [
      { body: '#4c7c9b', light: '#7aa9c7', dark: '#2a475c' },
      { body: '#6b7280', light: '#9ca3af', dark: '#374151' },
      { body: '#4b6b58', light: '#739481', dark: '#2c4235' },
      { body: '#6b4432', light: '#8c5d47', dark: '#42261a' },
    ];
    const pal = paintSets[sub];

    drawFence3D(ctx, rnd, -mw * 0.48, -mh * 0.44, mw * 0.96, mh * 0.88, {
      color: pal.body,
      highlight: pal.light,
      shadow: pal.dark,
      pattern: 'pipes',
      rust: true,
      gateMode: 0.2,
    });
    drawMound3D(ctx, rnd, 0, 3.0, mw * 0.36, mh * 0.30, {
      soilDark: '#3b3022',
      soilMid: '#534536',
      soilLight: '#6b5944',
      ridgeLight: 'rgba(138,118,88,0.38)',
      overgrown: hashBucket % 2 === 0,
      clods: 10,
    });
    grass(ctx, rnd, -6, 4, 5);
    fallenLeaves(ctx, rnd, -mw * 0.4, -mh * 0.4, mw * 0.8, mh * 0.8, 3);

    drawPyramid3D(ctx, rnd, 0, -10.5, 9.6, {
      bodyCol: pal.body,
      lightCol: pal.light,
      darkCol: pal.dark,
      rustLevel: isBroken ? 0.9 : 0.45,
      tilt: isBroken ? 0.36 : 0,
      hasPhoto: true,
    });
    if (hashBucket % 3 === 0) {
      drawFlowers(ctx, rnd, -0.5, 4.5, 3, ['#b91c1c', '#dc2626']);
    }
    return canvas;
  }

  if (era === 2) {
    const stoneSets = [
      { stele: '#4b5563', light: '#9ca3af', side: '#1f2937', chips: ['#475569', '#64748b', '#94a3b8', '#334155'] },
      { stele: '#27272a', light: '#71717a', side: '#09090b', chips: ['#3f3f46', '#57534e', '#78716c', '#27272a'] },
      { stele: '#524942', light: '#a89f91', side: '#292524', chips: ['#57534e', '#6b655c', '#a8a29e', '#44403c'] },
      { stele: '#334155', light: '#64748b', side: '#0f172a', chips: ['#3f3f46', '#52525b', '#71717a', '#27272a'] },
    ];
    const pal = stoneSets[sub];

    drawBeveledCurb(ctx, rnd, -mw * 0.5, -mh * 0.48, mw, mh * 0.96, 1.9, '#78716c', '#b4afa8', '#44403c', '#292524');
    drawCrushedStoneBed(ctx, rnd, -mw * 0.5 + 2.0, -mh * 0.48 + 2.0, mw - 4.0, mh * 0.96 - 4.0, pal.chips);
    drawBeveledCurb(ctx, rnd, -4.8, -2.5, 9.6, 13.0, 1.3, '#6b6660', '#a8a29e', '#3f3b37', '#1c1917');
    box(ctx, -3.5, -1.2, 7.0, 10.4, '#3b2d22');
    speckle(ctx, rnd, -3.5, -1.2, 7.0, 10.4, 14, ['#544030', '#241b14']);
    drawFlowers(ctx, rnd, 0, 4.0, 3, hashBucket % 2 === 0 ? ['#dc2626', '#991b1b'] : ['#eab308', '#d97706']);

    drawStele3D(ctx, rnd, 0, -14.5, 13.2, 8.2, {
      shape: isBroken ? 'broken' : (sub % 2 === 0 ? 'rect' : 'arch'),
      bodyCol: pal.stele,
      topCol: pal.light,
      sideCol: pal.side,
      accentCol: '#e2e8f0',
      portrait: true,
      emblem: 'none',
    });
    return canvas;
  }

  drawBeveledCurb(ctx, rnd, -mw * 0.52, -mh * 0.48, mw * 1.04, mh * 0.96, 1.8, '#334155', '#64748b', '#1e293b', '#0f172a');
  const slabMain = sub === 1 ? '#3f2c2b' : (sub === 2 ? '#1f2937' : '#18181b');
  const slabLight = sub === 1 ? '#6e4e4c' : '#475569';
  drawLedgerSlab(ctx, rnd, -mw * 0.52 + 2.0, -mh * 0.48 + 2.0, mw * 1.04 - 4.0, mh * 0.96 - 4.0, slabMain, slabLight, '#09090b', true, ['#ef4444', '#f59e0b', '#a855f7', '#ec4899']);

  drawStele3D(ctx, rnd, 0, -15.5, 14.5, 8.6, {
    shape: isBroken ? 'broken' : pick(rnd, ['wave', 'arch', 'gable']),
    bodyCol: sub === 1 ? '#382524' : '#141418',
    topCol: sub === 1 ? '#6e4e4c' : '#52525b',
    sideCol: '#09090b',
    accentCol: '#e2e8f0',
    portrait: true,
    emblem: 'cross',
  });
  drawVase(ctx, rnd, -5.2, -5.5, '#18181b', ['#dc2626', '#f59e0b']);
  drawLampadka(ctx, 5.4, -4.5, hashBucket % 2 === 0);
  return canvas;
}

export function renderPropGravePlot(ctx: Ctx, prop: StreetProp) {
  const h = idHash(prop.id || 'grave');
  const v = ((prop.variant ?? (h % 16)) % 16 + 16) % 16;
  const broken = prop.isBroken ? 1 : 0;
  const bucket = h % PLOT_HASH_BUCKETS;
  const key = (v * 2 + broken) * PLOT_HASH_BUCKETS + bucket;

  let sprite = plotCache.get(key);
  if (!sprite) {
    sprite = buildPlotSprite(key);
    plotCache.set(key, sprite);
  }
  ctx.drawImage(sprite, -PLOT_W / 2, -PLOT_H / 2 - 1, PLOT_W, PLOT_H);
}

/** Кованая/сварная семейная оградка на кладбище. */
export function renderPropGraveFamilyFence(ctx: Ctx, prop: StreetProp) {
  const w = prop.gateWidth ?? 56;
  const h = prop.armLength ?? 46;
  const v = ((prop.variant ?? 0) % 4 + 4) % 4;
  const palettes = [
    { color: '#1f2937', highlight: '#64748b', shadow: '#0f172a', rust: false },
    { color: '#2b547e', highlight: '#60a5fa', shadow: '#172e47', rust: true },
    { color: '#2d4c3b', highlight: '#6ee7b7', shadow: '#182b21', rust: false },
    { color: '#52382c', highlight: '#9a6b52', shadow: '#2b1b14', rust: true },
  ];
  const pal = palettes[v];
  const rnd = makeRnd(idHash(prop.id || 'fence') + 11);

  if (prop.isBroken) {
    // Погнутая / снесённая машиной оградка
    ctx.strokeStyle = 'rgba(0,0,0,0.30)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(-w / 2 + 2, -h / 2 + 3, w * 0.9, h * 0.78);
    ctx.strokeStyle = pal.color;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-w / 2, h / 2 - 4);
    ctx.lineTo(-w / 2 + 3, -h / 2 + 2);
    ctx.lineTo(w / 2 - 5, -h / 2 - 1);
    ctx.lineTo(w / 2 + 2, h / 2 - 6);
    ctx.stroke();
    return;
  }

  drawFence3D(ctx, rnd, -w / 2, -h / 2, w, h, {
    color: pal.color,
    highlight: pal.highlight,
    shadow: pal.shadow,
    pattern: v === 0 ? 'scrolls' : (v === 1 ? 'diamonds' : 'pickets'),
    rust: pal.rust,
    gateMode: prop.isOpen ? 'open_out' : 'closed',
  });
}

/** Поминальный столик со скамеечкой внутри или рядом с семейной оградкой. */
export function renderPropCemeteryTable(ctx: Ctx, prop: StreetProp) {
  const v = ((prop.variant ?? 0) % 3 + 3) % 3;
  const palettes = [
    { main: '#4c7c9b', light: '#8bb4cf', dark: '#29485c' },
    { main: '#6b4c30', light: '#9c724c', dark: '#3d2815' },
    { main: '#4b6b58', light: '#7fa38e', dark: '#283d31' },
  ];
  const pal = palettes[v];
  const rnd = makeRnd(idHash(prop.id || 'table') + 37);

  if (prop.isBroken) {
    ctx.save();
    ctx.rotate(0.28);
    box(ctx, -6, -2, 12, 5.5, pal.dark);
    box(ctx, -6.5, -3, 12, 5, pal.main);
    box(ctx, -4, 4.5, 11, 2.5, pal.dark);
    ctx.restore();
    return;
  }

  box(ctx, -6.0, -4.5, 14.5, 9.2, 'rgba(0,0,0,0.30)');
  box(ctx, -7, 1.5, 14, 1.3, pal.dark);
  box(ctx, -7, -5.5, 14, 7.5, pal.main);
  box(ctx, -7, -5.5, 14, 0.7, pal.light);
  box(ctx, -7, -5.5, 0.7, 7.5, pal.light);
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = 0.6;
  ctx.strokeRect(-7, -5.5, 14, 7.5);
  box(ctx, -6.5, -2.0, 13, 0.35, pal.dark);

  box(ctx, -5.2, -4.2, 4.2, 3.6, '#e7e2d4');
  dot(ctx, -3.1, -2.3, 0.95, '#cbd5e1');
  dot(ctx, -3.1, -2.3, 0.45, '#64748b');
  if (rnd() < 0.75) {
    drawFlowers(ctx, rnd, 3.2, -1.8, 3, ['#b91c1c', '#f59e0b']);
  }

  box(ctx, -6.0, 5.2, 14.5, 4.4, 'rgba(0,0,0,0.28)');
  box(ctx, -7, 7.2, 14, 1.0, pal.dark);
  box(ctx, -7, 4.2, 14, 3.4, pal.main);
  box(ctx, -7, 4.2, 14, 0.55, pal.light);
  box(ctx, -6.6, 5.75, 13.2, 0.35, pal.dark);
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = 0.55;
  ctx.strokeRect(-7, 4.2, 14, 3.4);
}

/**
 * Знаковые памятники и сооружения кладбища:
 * 0 — Братская могила / Воинский мемориал (1941-1945) с Вечным огнём
 * 1 — Старый каменный склеп с мхом и решёткой
 * 2 — Старая деревянная часовенка
 * 3 — Высокий резной каменный крест на ступенчатом постаменте (центр аллеи)
 */
export function renderPropCemeteryMonument(ctx: Ctx, prop: StreetProp) {
  const v = ((prop.variant ?? 0) % 4 + 4) % 4;
  const rnd = makeRnd(idHash(prop.id || 'monument') + 73);
  const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;

  if (v === 0) {
    box(ctx, -33, -21, 74, 50, 'rgba(0,0,0,0.38)');
    drawTiledGround(ctx, rnd, -36, -24, 72, 48, ['#64748b', '#5d6d82', '#6d7c91'], '#334155', 12, false);
    box(ctx, -36, -24, 72, 1.2, '#cbd5e1');
    box(ctx, -36, -24, 1.2, 48, '#cbd5e1');
    box(ctx, -36, 24, 72, 2.0, '#1e293b');
    box(ctx, -27, -17, 56, 36, 'rgba(0,0,0,0.32)');
    drawTiledGround(ctx, rnd, -28, -18, 56, 36, ['#475569', '#526073', '#3e4b5e'], '#1e293b', 9.3, false);

    box(ctx, -23, -18, 48, 11, 'rgba(0,0,0,0.38)');
    box(ctx, -24, -20, 48, 10, '#18181b');
    box(ctx, -24, -20, 48, 1.4, '#52525b');
    box(ctx, -20, -16.5, 40, 1.0, '#d4d4d8');
    box(ctx, -16, -14.2, 32, 0.7, '#a1a1aa');
    box(ctx, -12, -12.3, 24, 0.6, '#71717a');

    box(ctx, -7, -13, 18, 17, 'rgba(0,0,0,0.42)');
    box(ctx, -9, -15, 18, 16, '#475569');
    box(ctx, -8.5, -14.5, 17, 15, '#94a3b8');
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath(); ctx.moveTo(-6.5, -12.5); ctx.lineTo(6.5, -12.5); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath(); ctx.moveTo(-6.5, -12.5); ctx.lineTo(-6.5, -1.5); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.beginPath(); ctx.moveTo(6.5, -12.5); ctx.lineTo(6.5, -1.5); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#475569';
    ctx.beginPath(); ctx.moveTo(-6.5, -1.5); ctx.lineTo(6.5, -1.5); ctx.lineTo(0, -7); ctx.closePath(); ctx.fill();
    star(ctx, 0, -7, 3.0, '#dc2626', '#facc15');

    box(ctx, -6.5, 5.5, 14.5, 14.5, 'rgba(0,0,0,0.36)');
    box(ctx, -7.5, 4.5, 15, 15, '#1f2328');
    box(ctx, -7.5, 4.5, 15, 1.0, '#52525b');
    star(ctx, 0, 12, 5.6, '#b45309', '#f59e0b');
    dot(ctx, 0, 12, 2.1, '#18181b');

    const pulse = 0.88 + 0.12 * Math.sin(nowSec * 7.2);
    const glow = ctx.createRadialGradient(0, 12, 0.5, 0, 12, 13 * pulse);
    glow.addColorStop(0, 'rgba(254, 249, 195, 0.95)');
    glow.addColorStop(0.28, 'rgba(251, 146, 60, 0.72)');
    glow.addColorStop(0.65, 'rgba(234, 88, 12, 0.24)');
    glow.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 12, 13 * pulse, 0, Math.PI * 2);
    ctx.fill();
    dot(ctx, 0, 12, 1.5, '#fef08a');

    for (const fx of [-21, -15, 15, 21]) {
      drawFlowers(ctx, rnd, fx, 14.5, 4, ['#dc2626', '#991b1b']);
    }
    return;
  }

  if (v === 1) {
    box(ctx, -19, -17, 47, 44, 'rgba(0,0,0,0.42)');
    box(ctx, -13, 18, 26, 7.5, '#68625c');
    box(ctx, -13, 18, 26, 0.8, '#a8a29e');
    box(ctx, -11, 21.5, 22, 3.5, '#524e49');
    box(ctx, -11, 24.5, 22, 1.0, '#292524');

    box(ctx, -22, -20, 44, 38, '#44403c');
    box(ctx, -22, -20, 22, 38, '#78716c');
    box(ctx, 0, -20, 22, 38, '#4b4642');
    ctx.strokeStyle = 'rgba(24,22,20,0.40)';
    ctx.lineWidth = 0.6;
    for (let ry = -16; ry < 18; ry += 5) {
      ctx.beginPath();
      ctx.moveTo(-22, ry);
      ctx.lineTo(22, ry);
      ctx.stroke();
    }
    box(ctx, -1.8, -20, 3.6, 38, '#292524');
    box(ctx, -1.8, -20, 1.1, 38, '#57534e');
    drawCross3D(ctx, rnd, 0, 11, 7.5, {
      material: 'stone',
      col: '#94a3b8',
      lightCol: '#e2e8f0',
      darkCol: '#475569',
      tilt: 0,
      orthodox: false,
    });
    mossCluster(ctx, rnd, -14, -12, 4.2);
    mossCluster(ctx, rnd, -8, -16, 3.2);
    mossCluster(ctx, rnd, 14, 10, 3.8);
    lichenPatch(ctx, rnd, 11, -12, 2.0);
    box(ctx, -7.5, 14.5, 15, 4.5, '#171412');
    ctx.strokeStyle = '#78716c';
    ctx.lineWidth = 0.9;
    for (let gx = -5; gx <= 5; gx += 2.5) {
      ctx.beginPath();
      ctx.moveTo(gx, 14.5);
      ctx.lineTo(gx, 19);
      ctx.stroke();
    }
    return;
  }

  if (v === 2) {
    box(ctx, -19, -19, 49, 49, 'rgba(0,0,0,0.40)');
    box(ctx, -10, 18, 20, 10, '#54351d');
    for (let py = 19.5; py < 28; py += 2.5) {
      box(ctx, -10, py, 20, 0.45, '#2d1a0d');
    }
    const slopes: [number, number, number, number, string][] = [
      [-22, -22, 22, -22, '#73482a'],
      [-22, -22, -22, 18, '#58361e'],
      [22, -22, 22, 18, '#2d1a0d'],
      [-22, 18, 22, 18, '#422816'],
    ];
    for (const [x1, y1, x2, y2, col] of slopes) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(0, -2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(20,10,4,0.38)';
    ctx.lineWidth = 0.5;
    for (const r of [6, 12, 17]) {
      ctx.strokeRect(-r, -2 - r * 0.9, r * 2, r * 1.8);
    }
    dot(ctx, 1.8, -0.5, 8.8, 'rgba(0,0,0,0.35)');
    const cg = ctx.createRadialGradient(-2.5, -4.5, 1.0, 0, -2, 8.5);
    cg.addColorStop(0, '#5eead4');
    cg.addColorStop(0.35, '#2a6257');
    cg.addColorStop(1, '#0f2924');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(0, -2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7.5); ctx.lineTo(0, 3.5);
    ctx.moveTo(-3.5, -3); ctx.lineTo(3.5, -3);
    ctx.stroke();

    const lampPulse = 0.85 + 0.15 * Math.sin(nowSec * 5.0);
    const lamp = ctx.createRadialGradient(0, 22, 0.5, 0, 22, 11.5 * lampPulse);
    lamp.addColorStop(0, 'rgba(253, 224, 71, 0.72)');
    lamp.addColorStop(1, 'rgba(253, 224, 71, 0)');
    ctx.fillStyle = lamp;
    ctx.beginPath();
    ctx.arc(0, 22, 11.5 * lampPulse, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  dot(ctx, 2.2, 2.6, 16, 'rgba(0,0,0,0.38)');
  const pg = ctx.createRadialGradient(-4, -4, 2, 0, 0, 15.5);
  pg.addColorStop(0, '#a8a29e');
  pg.addColorStop(0.65, '#78716c');
  pg.addColorStop(1, '#44403c');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 0.8;
  ctx.stroke();

  box(ctx, -7, -7, 15.5, 15.5, 'rgba(0,0,0,0.32)');
  box(ctx, -7.8, -7.8, 15.6, 15.6, '#57534e');
  box(ctx, -7.8, -7.8, 15.6, 1.0, '#a8a29e');
  drawCross3D(ctx, rnd, 0, 0, 13.5, {
    material: 'stone',
    col: '#cbd5e1',
    lightCol: '#f1f5f9',
    darkCol: '#475569',
    tilt: 0,
    orthodox: false,
  });
  mossCluster(ctx, rnd, -8.5, 7, 2.4);
  lichenPatch(ctx, rnd, 9, -6, 1.9);
}

/** Мазар: квадратная кирпичная усыпальница с куполом, кирпичной кладкой, угловыми башенками и входом. */
export function renderPropCemeteryMazar(ctx: Ctx, prop: StreetProp) {
  const v = ((prop.variant ?? 0) % 3 + 3) % 3;
  const wall = ['#9c5e3f', '#b89b76', '#c8c4b8'][v];
  const wallDark = ['#613621', '#786144', '#858074'][v];
  const dome = ['#165e58', '#2c4a66', '#8a5916'][v];
  const rnd = makeRnd(idHash(prop.id || 'mazar') + 19);

  box(ctx, -30, -30, 67, 67, 'rgba(0,0,0,0.28)');
  box(ctx, -31.5, -31.5, 63, 63, wallDark);
  box(ctx, -30, -30, 60, 60, wall);
  box(ctx, -30, -30, 60, 1.4, 'rgba(255,248,230,0.25)');
  box(ctx, -30, -30, 1.4, 60, 'rgba(255,248,230,0.20)');

  ctx.strokeStyle = 'rgba(0,0,0,0.24)';
  ctx.lineWidth = 0.55;
  for (let y = -26; y < 30; y += 4) {
    ctx.beginPath();
    ctx.moveTo(-30, y);
    ctx.lineTo(30, y);
    ctx.stroke();
  }
  stoneGrain(ctx, rnd, -29, -29, 58, 58, 60, ['rgba(255,255,255,0.12)', 'rgba(0,0,0,0.18)']);

  mossCluster(ctx, rnd, -24, 24, 4.2);
  mossCluster(ctx, rnd, 22, -23, 3.6);

  box(ctx, -23.5, -23.5, 47, 47, 'rgba(0,0,0,0.28)');
  box(ctx, -22, -22, 44, 44, wallDark);
  for (const x of [-27, 27]) {
    for (const y of [-27, 27]) {
      dot(ctx, x + 1, y + 1, 5.2, 'rgba(0,0,0,0.30)');
      dot(ctx, x, y, 5, wall);
      dot(ctx, x, y, 3.2, dome);
      dot(ctx, x - 0.8, y - 0.8, 1.1, 'rgba(255,255,255,0.28)');
    }
  }

  dot(ctx, 1.5, 1.5, 21.5, 'rgba(0,0,0,0.32)');
  dot(ctx, 0, 0, 21, wall);
  const grad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 19);
  grad.addColorStop(0, '#d8e0e6');
  grad.addColorStop(0.32, dome);
  grad.addColorStop(1, '#0c1322');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 18.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  ctx.lineWidth = 0.65;
  for (let a = 0; a < Math.PI; a += Math.PI / 6) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 18.2, Math.sin(a) * 18.2);
    ctx.lineTo(-Math.cos(a) * 18.2, -Math.sin(a) * 18.2);
    ctx.stroke();
  }
  dot(ctx, 0, 0, 2.4, '#d4a632');
  crescent(ctx, 0, -6, 3, '#d4a632');

  box(ctx, -9, 25, 18, 6, '#261810');
  box(ctx, -7.5, 26, 15, 4, '#140c08');
}

/** Входная арка над главной аллеей, пролет 150. */
export function renderPropCemeteryArch(ctx: Ctx) {
  for (const x of [-82, 82]) {
    box(ctx, x - 12, -12, 29, 29, 'rgba(0,0,0,0.36)');
    box(ctx, x - 14, -14, 28, 28, '#b8a688');
    box(ctx, x - 14, -14, 28, 1.5, '#dfd3bc');
    box(ctx, x - 9, -9, 18, 18, '#968262');
    dot(ctx, x, 0, 6.2, '#165e58');
    dot(ctx, x - 1.5, -1.5, 2.5, '#3b8c82');
    dot(ctx, x, 0, 1.3, '#d4a632');
  }
  box(ctx, -68, -2.5, 136, 13, 'rgba(0,0,0,0.30)');
  box(ctx, -68, -7, 136, 12, '#b8a688');
  box(ctx, -68, -7, 136, 1.5, '#dfd3bc');
  box(ctx, -68, -1.5, 136, 2, '#786646');
  ctx.fillStyle = '#332218';
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ГОРОДСКОЕ КЛАДБИЩЕ', 0, -2.2);
}

/** Табличка сектора с номером (выцветшая эмаль, крепёж и объём). */
export function renderPropCemeterySign(ctx: Ctx, prop: StreetProp) {
  box(ctx, -0.5, 0.5, 2.0, 8.2, 'rgba(0,0,0,0.28)');
  box(ctx, -0.8, 0, 1.6, 8, '#3f4752');
  box(ctx, -8, -8, 18.5, 12.5, 'rgba(0,0,0,0.30)');
  box(ctx, -9, -9, 18, 12, '#c8c5b8');
  box(ctx, -9, -9, 18, 1.0, '#eae7dc');
  ctx.strokeStyle = '#3b4a36';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-8.6, -8.6, 17.2, 11.2);
  dot(ctx, -7.2, -7.2, 0.45, '#57534e');
  dot(ctx, 7.2, -7.2, 0.45, '#57534e');
  ctx.fillStyle = '#1e3f28';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(prop.variant ?? 1), 0, -2.6);
}
