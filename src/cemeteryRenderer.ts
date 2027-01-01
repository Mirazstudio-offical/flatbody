import type { StreetProp } from './types';

/**
 * Городское кладбище. Могилы рисуются блоками по четыре участка: картинка блока
 * строится один раз на offscreen-canvas и дальше только копируется, поэтому
 * тысячи могил не грузят кадр.
 * variant = стиль * 8 + раскладка.
 */
export const GRAVE_BLOCK_W = 128;
export const GRAVE_BLOCK_H = 56;
const SCALE = 4;
const cache = new Map<number, HTMLCanvasElement>();

type Ctx = CanvasRenderingContext2D;
type Rnd = () => number;

const pick = <T>(rnd: Rnd, list: T[]): T => list[Math.floor(rnd() * list.length)];

function box(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

function dot(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

function speckle(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number, colors: string[]) {
  for (let i = 0; i < n; i++) dot(ctx, x + rnd() * w, y + rnd() * h, 0.25 + rnd() * 0.45, pick(rnd, colors));
}

function grass(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number) {
  ctx.lineWidth = 0.5;
  for (let i = 0; i < n; i++) {
    ctx.strokeStyle = pick(rnd, ['#65833a', '#7c8f45', '#9a8f4e']);
    const gx = x + rnd() * 5;
    const gy = y + rnd() * 4;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + rnd() * 4 - 2, gy - 2 - rnd() * 3);
    ctx.stroke();
  }
}

function flowers(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    const fx = x + rnd() * 8 - 4;
    const fy = y + rnd() * 4 - 2;
    dot(ctx, fx + 0.8, fy + 0.8, 1, '#3f6212');
    dot(ctx, fx, fy, 1.1, pick(rnd, ['#dc2626', '#f8fafc', '#facc15', '#db2777', '#7c3aed']));
    dot(ctx, fx, fy, 0.35, '#fef3c7');
  }
}

function wreath(ctx: Ctx, rnd: Rnd, x: number, y: number, r: number) {
  ctx.strokeStyle = '#166534';
  ctx.lineWidth = r * 0.5;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 1.3, 0, 0, Math.PI * 2);
  ctx.stroke();
  const bloom = pick(rnd, ['#dc2626', '#f8fafc', '#facc15', '#2563eb']);
  for (let a = 0; a < 6.2; a += 0.8) dot(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 1.3, r * 0.22, bloom);
  box(ctx, x - 0.6, y + r * 0.6, 1.2, r * 1.4, '#111827');
}

/** Оградка: прутья со стойками, спереди проем с калиткой. */
function fence(ctx: Ctx, x: number, y: number, w: number, h: number, color: string) {
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(x + 1.2, y + 1.4, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.65, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w * 0.3, y + h);
  ctx.lineTo(x + w * 0.45, y + h + 2.5);
  ctx.stroke();
  for (let px = x; px <= x + w + 0.1; px += w / 6) {
    dot(ctx, px, y, 0.75, color);
    if (px < x + w * 0.3 || px > x + w * 0.65) dot(ctx, px, y + h, 0.75, color);
  }
  for (let py = y + h / 8; py < y + h; py += h / 8) {
    dot(ctx, x, py, 0.75, color);
    dot(ctx, x + w, py, 0.75, color);
  }
}

function table(ctx: Ctx, x: number, y: number) {
  box(ctx, x + 1, y + 1, 7, 6, 'rgba(0,0,0,0.25)');
  box(ctx, x, y, 7, 6, '#a8a29e');
  box(ctx, x, y + 2.7, 7, 0.5, '#57534e');
  box(ctx, x, y + 7.5, 7, 2, '#78350f');
}

/** Гранитная плита с портретом и строками надписи, вид сверху с небольшим наклоном. */
function stele(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, color: string, portrait: boolean) {
  box(ctx, x - w / 2 - 1.5, y + h - 1.5, w + 3, 3, '#57534e');
  box(ctx, x - w / 2 + 1.5, y + 1.8, w, h, 'rgba(0,0,0,0.3)');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + h);
  ctx.lineTo(x - w / 2, y + 2);
  ctx.quadraticCurveTo(x + (rnd() - 0.5) * 3, y - 3, x + w / 2, y + 2);
  ctx.lineTo(x + w / 2, y + h);
  ctx.closePath();
  ctx.fill();
  box(ctx, x - w / 2, y + 2, 0.7, h - 2, 'rgba(255,255,255,0.3)');
  if (portrait) oval(ctx, x, y + h * 0.35, w * 0.18, h * 0.22, '#d6d3d1');
  box(ctx, x - w * 0.32, y + h * 0.66, w * 0.64, 0.5, '#e7e5e4');
  box(ctx, x - w * 0.22, y + h * 0.82, w * 0.44, 0.4, '#a8a29e');
}

function cross(ctx: Ctx, x: number, y: number, s: number, color: string, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  box(ctx, -0.2, -s * 0.4, 2, s * 1.6, 'rgba(0,0,0,0.3)');
  box(ctx, -1, -s * 0.6, 2, s * 1.6, color);
  box(ctx, -s * 0.5, -s * 0.2, s, 1.8, color);
  box(ctx, -s * 0.25, -s * 0.48, s * 0.5, 1.2, color);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(-s * 0.35, s * 0.35);
  ctx.lineTo(s * 0.35, s * 0.55);
  ctx.stroke();
  ctx.restore();
}

function crescent(ctx: Ctx, x: number, y: number, r: number, color: string) {
  ctx.strokeStyle = color;
  ctx.lineWidth = r * 0.45;
  ctx.beginPath();
  ctx.arc(x, y, r, Math.PI * 0.25, Math.PI * 1.75);
  ctx.stroke();
}

function star(ctx: Ctx, x: number, y: number, r: number) {
  ctx.fillStyle = '#dc2626';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const d = i % 2 ? r * 0.42 : r;
    ctx.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
  }
  ctx.closePath();
  ctx.fill();
}

/** Один участок 28 x 50 с изголовьем вверху. */
function grave(ctx: Ctx, rnd: Rnd, style: number) {
  if (style === 0) {
    const kind = rnd();
    box(ctx, -12, -22, 24, 46, pick(rnd, ['#8a7a5c', '#9a8b6c', '#7c6f57']));
    speckle(ctx, rnd, -12, -22, 24, 46, 60, ['#b8a888', '#5c5140', '#c9bfa6']);
    if (kind < 0.22) {
      // кирпичная ограда-тортколь с открытым входом
      const brick = pick(rnd, ['#a8573a', '#c2a27a', '#8f4a32']);
      box(ctx, -13, -24, 26, 4, brick);
      box(ctx, -13, -24, 4, 49, brick);
      box(ctx, 9, -24, 4, 49, brick);
      box(ctx, -13, 21, 8, 4, brick);
      box(ctx, 5, 21, 8, 4, brick);
      for (let y = -21; y < 24; y += 3.5) {
        box(ctx, -13, y, 4, 0.5, '#57301f');
        box(ctx, 9, y, 4, 0.5, '#57301f');
      }
      for (const cx of [-11, 11]) for (const cy of [-22, 23]) dot(ctx, cx, cy, 2.6, '#d6c3a1');
    } else if (kind < 0.75) {
      fence(ctx, -13, -23, 26, 47, pick(rnd, ['#166534', '#1d4ed8', '#1f2937', '#94a3b8']));
    } else {
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-10, -18, 20, 40);
    }
    oval(ctx, 1, 5, 6, 14, 'rgba(0,0,0,0.2)');
    oval(ctx, 0, 4, 6, 14, pick(rnd, ['#a8916b', '#93805f', '#b5a17c']));
    grass(ctx, rnd, -8, 6, rnd() < 0.4 ? 9 : 2);
    if (rnd() < 0.25) {
      // кулпытас: каменный столб с навершием
      box(ctx, -2.5, -19, 7, 9, 'rgba(0,0,0,0.25)');
      box(ctx, -3.5, -21, 7, 9, '#d6d3d1');
      dot(ctx, 0, -21, 3.8, '#e7e5e4');
      crescent(ctx, 0, -21, 2, '#57534e');
    } else {
      const color = pick(rnd, ['#1c1917', '#44403c', '#a8a29e', '#e7e5e4']);
      stele(ctx, rnd, 0, -21, 13, 9, color, false);
      crescent(ctx, 0, -18, 2, color === '#e7e5e4' ? '#166534' : '#f5f5f4');
    }
    return;
  }
  if (style === 1) {
    const tiled = rnd() < 0.4;
    box(ctx, -12, -22, 24, 46, tiled ? '#8f8b85' : pick(rnd, ['#766a50', '#6b6247']));
    if (tiled) {
      for (let y = -22; y < 24; y += 6) box(ctx, -12, y, 24, 0.4, '#5f5b55');
      for (let x = -12; x < 12; x += 6) box(ctx, x, -22, 0.4, 46, '#5f5b55');
    } else speckle(ctx, rnd, -12, -22, 24, 46, 50, ['#8d8064', '#4d4532', '#65833a']);
    if (rnd() < 0.5) {
      oval(ctx, 1, 4, 6, 14, 'rgba(0,0,0,0.25)');
      oval(ctx, 0, 3, 6, 14, '#6f5b3e');
      grass(ctx, rnd, -6, 0, 4);
    } else {
      box(ctx, -8, -10, 16, 27, '#a8a29e');
      box(ctx, -6, -8, 12, 23, pick(rnd, ['#292524', '#57534e', '#7f1d1d']));
      speckle(ctx, rnd, -6, -8, 12, 23, 20, ['#a8a29e', '#57534e']);
    }
    const head = rnd();
    if (head < 0.55) stele(ctx, rnd, 0, -21, 14, 10, pick(rnd, ['#0c0a09', '#1c1917', '#44403c']), true);
    else if (head < 0.75) stele(ctx, rnd, 0, -20, 12, 9, '#b8b5ae', true);
    else cross(ctx, 0, -16, 11, pick(rnd, ['#78350f', '#1f2937', '#cbd5e1']));
    if (rnd() < 0.75) flowers(ctx, rnd, 0, -8, 3 + Math.floor(rnd() * 4));
    if (rnd() < 0.14) wreath(ctx, rnd, -6, -12, 3.5);
    if (rnd() < 0.24) table(ctx, 3, 13);
    if (rnd() < 0.8) fence(ctx, -13, -23, 26, 47, pick(rnd, ['#1d4ed8', '#166534', '#111827', '#cbd5e1', '#7f1d1d']));
    return;
  }
  if (style === 2) {
    box(ctx, -12, -22, 24, 46, pick(rnd, ['#74684a', '#7d7048', '#67603f']));
    speckle(ctx, rnd, -12, -22, 24, 46, 45, ['#9a8f4e', '#4d4532', '#65833a']);
    oval(ctx, 0, 3, 7, 14, '#6b5c3c');
    const paint = pick(rnd, ['#cbd5e1', '#60a5fa', '#9ca3af', '#9a3412']);
    if (rnd() < 0.62) {
      box(ctx, -3, -17, 10, 10, 'rgba(0,0,0,0.28)');
      box(ctx, -5, -19, 10, 10, paint);
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.beginPath();
      ctx.moveTo(-5, -19);
      ctx.lineTo(0, -14);
      ctx.lineTo(-5, -9);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.3)';
      ctx.beginPath();
      ctx.moveTo(-5, -19);
      ctx.lineTo(0, -14);
      ctx.lineTo(5, -19);
      ctx.fill();
      star(ctx, 0, -14, 3);
    } else {
      stele(ctx, rnd, 0, -20, 11, 9, '#8f8b85', rnd() < 0.5);
      star(ctx, 0, -18, 1.8);
    }
    grass(ctx, rnd, -10, -2, 12);
    grass(ctx, rnd, 2, 14, 10);
    if (rnd() < 0.3) flowers(ctx, rnd, 0, -5, 2);
    if (rnd() < 0.7) fence(ctx, -13, -23, 26, 47, pick(rnd, ['#9a3412', '#64748b', '#365314', '#475569']));
    return;
  }
  if (style === 3) {
    oval(ctx, 0, 4, 9, 17, pick(rnd, ['#4a5232', '#555a36', '#5b523d']));
    speckle(ctx, rnd, -8, -10, 16, 28, 35, ['#65833a', '#7c8f45', '#3f4a32']);
    const head = rnd();
    if (head < 0.45) cross(ctx, rnd() * 4 - 2, -14, 11, pick(rnd, ['#57534e', '#5c4033', '#44403c']), rnd() * 0.7 - 0.35);
    else if (head < 0.7) {
      stele(ctx, rnd, 0, -19, 11, 9, '#78716c', false);
      speckle(ctx, rnd, -5, -19, 10, 9, 14, ['#65833a', '#a3a380']);
    } else if (head < 0.88) {
      // расколотая и упавшая плита
      box(ctx, -8, -16, 9, 7, '#8f8b85');
      box(ctx, 2, -12, 7, 6, '#78716c');
    }
    if (rnd() < 0.3) {
      ctx.strokeStyle = '#7c4a2d';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-13, -20);
      ctx.lineTo(-13, 22);
      ctx.lineTo(-3, 24);
      ctx.moveTo(13, -14);
      ctx.lineTo(11, 12);
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) grass(ctx, rnd, rnd() * 22 - 13, rnd() * 40 - 18, 7);
    return;
  }
  if (style === 4) {
    box(ctx, -10, -15, 20, 33, pick(rnd, ['#8f8b85', '#7c8f45', '#a8916b']));
    speckle(ctx, rnd, -10, -15, 20, 33, 30, ['#f5f5f4', '#65833a', '#a8a29e']);
    oval(ctx, 0, 4, 4, 9, '#9a805a');
    const color = pick(rnd, ['#f5f5f4', '#93c5fd', '#f9a8d4', '#d6d3d1']);
    if (rnd() < 0.6) stele(ctx, rnd, 0, -14, 10, 8, color, true);
    else cross(ctx, 0, -10, 8, color);
    flowers(ctx, rnd, 0, -3, 3);
    // игрушки и свечи
    for (let i = 0; i < 2; i++) {
      const tx = rnd() * 12 - 6;
      const ty = 8 + rnd() * 7;
      dot(ctx, tx, ty, 2, pick(rnd, ['#f59e0b', '#ef4444', '#3b82f6', '#b45309']));
      dot(ctx, tx, ty - 2.2, 1.2, '#fcd34d');
    }
    fence(ctx, -11, -17, 22, 37, color);
    return;
  }
  if (style === 5) {
    box(ctx, -12, -22, 24, 46, '#8a6f4d');
    speckle(ctx, rnd, -13, -23, 26, 48, 90, ['#a68a64', '#5f4a30', '#6b543a']);
    oval(ctx, 1.5, 5, 8, 18, 'rgba(0,0,0,0.3)');
    oval(ctx, 0, 3, 8, 18, '#6b4f32');
    speckle(ctx, rnd, -6, -11, 12, 28, 35, ['#8a6f4d', '#4a3520']);
    if (rnd() < 0.5) cross(ctx, 0, -18, 10, '#b7894f');
    else {
      box(ctx, -0.8, -20, 1.6, 10, '#a16207');
      box(ctx, -6, -23, 12, 7, '#f5f5f4');
      crescent(ctx, 0, -20.5, 1.8, '#166534');
    }
    const count = 2 + Math.floor(rnd() * 4);
    for (let i = 0; i < count; i++) wreath(ctx, rnd, (i % 2 ? 4.5 : -4.5) + rnd() * 2, -6 + Math.floor(i / 2) * 11, 3.6);
    flowers(ctx, rnd, 0, 16, 5);
    return;
  }
  if (style === 6) {
    // размеченный свободный участок, изредка вырытая могила
    ctx.strokeStyle = 'rgba(231,229,228,0.55)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-12, -22, 24, 46);
    for (const x of [-12, 12]) for (const y of [-22, 24]) dot(ctx, x, y, 1.3, '#d6a85c');
    box(ctx, -3, -25, 6, 3.5, '#f5f5f4');
    if (rnd() < 0.07) {
      oval(ctx, 9, 3, 5, 18, '#9a7b52');
      speckle(ctx, rnd, 5, -12, 8, 30, 30, ['#b8996b', '#6b543a']);
      box(ctx, -7, -17, 11, 38, '#6b4f32');
      box(ctx, -5.5, -15, 9.5, 35, '#1c140c');
    } else speckle(ctx, rnd, -11, -21, 22, 44, 12, ['#8d8064', '#7c8f45']);
    return;
  }
  // 7: воинское захоронение
  box(ctx, -12, -22, 24, 46, '#55703a');
  speckle(ctx, rnd, -12, -22, 24, 46, 40, ['#65833a', '#46602f']);
  ctx.strokeStyle = '#d6d3d1';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-9, -11, 18, 31);
  box(ctx, -7.5, -9.5, 15, 28, '#6b5c3c');
  stele(ctx, rnd, 0, -21, 13, 9, '#e7e5e4', false);
  star(ctx, 0, -17.5, 2.6);
  flowers(ctx, rnd, 0, -6, 4);
}

function buildBlock(variant: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GRAVE_BLOCK_W * SCALE;
  canvas.height = (GRAVE_BLOCK_H + 4) * SCALE;
  const ctx = canvas.getContext('2d')!;
  let seed = (variant + 1) * 7919;
  const rnd: Rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  ctx.scale(SCALE, SCALE);
  ctx.translate(GRAVE_BLOCK_W / 2, GRAVE_BLOCK_H / 2 + 2);
  const style = Math.floor(variant / 8);
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(-48 + i * 32 + (rnd() - 0.5) * 2, style === 3 ? rnd() * 4 - 2 : 0);
    if (style === 3) ctx.rotate(rnd() * 0.16 - 0.08);
    grave(ctx, rnd, style);
    ctx.restore();
  }
  return canvas;
}

export function renderPropGraveBlock(ctx: Ctx, prop: StreetProp) {
  const variant = prop.variant ?? 0;
  let sprite = cache.get(variant);
  if (!sprite) {
    sprite = buildBlock(variant);
    cache.set(variant, sprite);
  }
  ctx.drawImage(sprite, -GRAVE_BLOCK_W / 2, -GRAVE_BLOCK_H / 2 - 2, GRAVE_BLOCK_W, GRAVE_BLOCK_H + 4);
}

/** Мазар: квадратная кирпичная усыпальница с куполом, вход с южной стороны. */
export function renderPropCemeteryMazar(ctx: Ctx, prop: StreetProp) {
  const v = (prop.variant ?? 0) % 3;
  const wall = ['#b06a45', '#d2b48c', '#e7e5e4'][v];
  const dome = ['#0f766e', '#1d4ed8', '#a16207'][v];
  box(ctx, -31, -31, 66, 66, 'rgba(0,0,0,0.18)');
  box(ctx, -30, -30, 60, 60, wall);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 0.6;
  for (let y = -26; y < 30; y += 4) {
    ctx.beginPath();
    ctx.moveTo(-30, y);
    ctx.lineTo(30, y);
    ctx.stroke();
  }
  box(ctx, -24, -24, 48, 48, 'rgba(0,0,0,0.22)');
  for (const x of [-27, 27]) for (const y of [-27, 27]) {
    dot(ctx, x, y, 5, wall);
    dot(ctx, x, y, 3, dome);
  }
  dot(ctx, 0, 0, 21, wall);
  const grad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 19);
  grad.addColorStop(0, '#e2e8f0');
  grad.addColorStop(0.35, dome);
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(15,23,42,0.45)';
  for (let a = 0; a < Math.PI; a += Math.PI / 6) {
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * 18, Math.sin(a) * 18);
    ctx.lineTo(-Math.cos(a) * 18, -Math.sin(a) * 18);
    ctx.stroke();
  }
  dot(ctx, 0, 0, 2.4, '#fbbf24');
  crescent(ctx, 0, -6, 3, '#fbbf24');
  box(ctx, -8, 26, 16, 5, '#3f2a1d');
}

/** Входная арка над главной аллеей, пролет 150. */
export function renderPropCemeteryArch(ctx: Ctx) {
  for (const x of [-82, 82]) {
    box(ctx, x - 12, -12, 28, 28, 'rgba(0,0,0,0.3)');
    box(ctx, x - 14, -14, 28, 28, '#d6c3a1');
    box(ctx, x - 9, -9, 18, 18, '#b59f78');
    dot(ctx, x, 0, 6, '#0f766e');
  }
  box(ctx, -68, -3, 136, 12, 'rgba(0,0,0,0.25)');
  box(ctx, -68, -7, 136, 12, '#d6c3a1');
  box(ctx, -68, -2, 136, 2, '#8f7b55');
  ctx.fillStyle = '#3f2a1d';
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ГОРОДСКОЕ КЛАДБИЩЕ', 0, -2.5);
}

/** Табличка сектора с номером. */
export function renderPropCemeterySign(ctx: Ctx, prop: StreetProp) {
  box(ctx, -0.8, 0, 1.6, 8, '#475569');
  box(ctx, -8, -8, 18, 12, 'rgba(0,0,0,0.25)');
  box(ctx, -9, -9, 18, 12, '#f8fafc');
  ctx.fillStyle = '#14532d';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(prop.variant ?? 1), 0, -2.6);
}
