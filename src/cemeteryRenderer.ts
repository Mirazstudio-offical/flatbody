import type { StreetProp } from './types';

/**
 * Городское кладбище. Могилы рисуются блоками по четыре участка: картинка блока
 * строится один раз на offscreen-canvas и дальше только копируется, поэтому
 * тысячи могил не грузят кадр.
 * variant = стиль * 8 + раскладка (раскладка дополняется хэшем id до 24 вариантов на стиль).
 */
export const GRAVE_BLOCK_W = 128;
export const GRAVE_BLOCK_H = 56;
const SCALE = 4;
const VARIANTS_PER_STYLE = 24;
const cache = new Map<number, HTMLCanvasElement>();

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

function oval(ctx: Ctx, x: number, y: number, rx: number, ry: number, color: string, rot = 0) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fill();
}

function speckle(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number, colors: string[]) {
  for (let i = 0; i < n; i++) dot(ctx, x + rnd() * w, y + rnd() * h, 0.25 + rnd() * 0.5, pick(rnd, colors));
}

function fallenLeaves(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) {
    const lx = x + rnd() * w;
    const ly = y + rnd() * h;
    oval(
      ctx,
      lx,
      ly,
      1.1 + rnd() * 0.7,
      0.55 + rnd() * 0.35,
      pick(rnd, ['rgba(128,84,36,0.68)', 'rgba(104,76,38,0.62)', 'rgba(142,114,48,0.55)']),
      rnd() * Math.PI
    );
  }
}

function mossSpots(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, n: number) {
  for (let i = 0; i < n; i++) {
    oval(
      ctx,
      x + rnd() * w,
      y + rnd() * h,
      1.5 + rnd() * 2.8,
      1.1 + rnd() * 2.1,
      pick(rnd, ['rgba(48,68,30,0.55)', 'rgba(64,84,36,0.48)', 'rgba(40,56,26,0.52)']),
      rnd() * Math.PI
    );
  }
}

function grass(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number) {
  ctx.lineWidth = 0.55;
  for (let i = 0; i < n; i++) {
    ctx.strokeStyle = pick(rnd, ['#4d662e', '#627238', '#7d7442', '#3d5426']);
    const gx = x + rnd() * 6;
    const gy = y + rnd() * 5;
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.lineTo(gx + rnd() * 4 - 2, gy - 2 - rnd() * 3.2);
    ctx.stroke();
  }
}

function flowers(ctx: Ctx, rnd: Rnd, x: number, y: number, n: number) {
  for (let i = 0; i < n; i++) {
    const fx = x + rnd() * 8 - 4;
    const fy = y + rnd() * 4.5 - 2.2;
    dot(ctx, fx + 0.7, fy + 0.7, 1.0, '#2e4a18');
    dot(ctx, fx, fy, 1.0, pick(rnd, ['#9b2c2c', '#b45309', '#d6d3c8', '#8e3b56', '#6d4c7d']));
    dot(ctx, fx, fy, 0.3, '#e7dec5');
  }
}

function wreath(ctx: Ctx, rnd: Rnd, x: number, y: number, r: number) {
  ctx.strokeStyle = '#1e3e20';
  ctx.lineWidth = r * 0.5;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 1.3, (rnd() - 0.5) * 0.3, 0, Math.PI * 2);
  ctx.stroke();
  const bloom = pick(rnd, ['#991b1b', '#d6d3c8', '#b45309', '#3b5878']);
  for (let a = 0; a < 6.2; a += 0.85) dot(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r * 1.3, r * 0.22, bloom);
  box(ctx, x - 0.55, y + r * 0.6, 1.1, r * 1.3, '#1a1c20');
}

/** Оградка: прутья со стойками, спереди проем с калиткой (иногда закрытой или покосившейся). */
function fence(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, color: string) {
  // Ground moss shadow hugging the fence line
  ctx.strokeStyle = 'rgba(30,38,20,0.34)';
  ctx.lineWidth = 2.6;
  ctx.strokeRect(x, y, w, h);

  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(x + 1.3, y + 1.5, w, h);
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.moveTo(x + w * 0.66, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w * 0.30, y + h);
  const gateState = rnd();
  if (gateState < 0.35) ctx.lineTo(x + w * 0.64, y + h - 0.4);
  else if (gateState < 0.7) ctx.lineTo(x + w * 0.46, y + h + 2.8);
  else ctx.lineTo(x + w * 0.44, y + h - 3.6);
  ctx.stroke();
  for (let px = x; px <= x + w + 0.1; px += w / 6) {
    dot(ctx, px, y, 0.75, color);
    if (px < x + w * 0.30 || px > x + w * 0.66) dot(ctx, px, y + h, 0.75, color);
  }
  for (let py = y + h / 8; py < y + h; py += h / 8) {
    dot(ctx, x, py, 0.75, color);
    dot(ctx, x + w, py, 0.75, color);
  }
}

function table(ctx: Ctx, x: number, y: number) {
  box(ctx, x + 1, y + 1, 7, 6, 'rgba(0,0,0,0.28)');
  box(ctx, x, y, 7, 6, '#8b857c');
  box(ctx, x, y + 2.7, 7, 0.5, '#4c4842');
  box(ctx, x, y + 7.5, 7, 2, '#5c3c22');
}

/** Гранитная плита с портретом и строками надписи, вид сверху с небольшим наклоном. */
function stele(ctx: Ctx, rnd: Rnd, x: number, y: number, w: number, h: number, color: string, portrait: boolean) {
  box(ctx, x - w / 2 - 1.5, y + h - 1.5, w + 3, 3, '#4c4842');
  box(ctx, x - w / 2 + 1.8, y + 2.0, w, h, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y + h);
  ctx.lineTo(x - w / 2, y + 2);
  ctx.quadraticCurveTo(x + (rnd() - 0.5) * 3, y - 3, x + w / 2, y + 2);
  ctx.lineTo(x + w / 2, y + h);
  ctx.closePath();
  ctx.fill();
  box(ctx, x - w / 2, y + 2, 0.7, h - 2, 'rgba(255,255,255,0.22)');
  if (portrait) oval(ctx, x, y + h * 0.35, w * 0.17, h * 0.21, '#c8c5be');
  box(ctx, x - w * 0.32, y + h * 0.66, w * 0.64, 0.5, '#c9c6be');
  box(ctx, x - w * 0.22, y + h * 0.82, w * 0.44, 0.4, '#8b8780');
}

function cross(ctx: Ctx, x: number, y: number, s: number, color: string, tilt = 0) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  // Longer directional shadow so vertical monuments read from top-down view
  box(ctx, 0.5, -s * 0.3, 2.2, s * 1.9, 'rgba(0,0,0,0.32)');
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
  ctx.fillStyle = '#9b2c2c';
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
  // Soft organic turf/shadow halo so plots merge naturally into the cemetery soil instead of looking stamped
  oval(ctx, 0.8, 1.5, 13.5, 24.5, 'rgba(22, 28, 16, 0.34)', (rnd() - 0.5) * 0.08);

  if (style === 0) {
    // Мусульманский участок: более сдержанная охра, выветрившийся кирпич, мох, сухая трава
    const kind = rnd();
    const neglect = rnd();
    box(ctx, -11.5, -21.5, 23, 45, pick(rnd, ['#6f634c', '#7a6d54', '#635946']));
    speckle(ctx, rnd, -11.5, -21.5, 23, 45, 55, ['#9b8d72', '#4c4334', '#82775f']);
    mossSpots(ctx, rnd, -12, -22, 24, 46, neglect > 0.55 ? 4 : 2);
    if (kind < 0.24) {
      // кирпичная ограда-тортколь с открытым входом
      const brick = pick(rnd, ['#8f4d35', '#a38968', '#78422f']);
      box(ctx, -13, -24, 26, 4, brick);
      box(ctx, -13, -24, 4, 49, brick);
      box(ctx, 9, -24, 4, 49, brick);
      box(ctx, -13, 21, 8, 4, brick);
      box(ctx, 5, 21, 8, 4, brick);
      for (let y = -21; y < 24; y += 3.5) {
        box(ctx, -13, y, 4, 0.5, '#4a291a');
        box(ctx, 9, y, 4, 0.5, '#4a291a');
      }
      for (const cx of [-11, 11]) for (const cy of [-22, 23]) dot(ctx, cx, cy, 2.5, '#bda98a');
    } else if (kind < 0.76) {
      fence(ctx, rnd, -13, -23, 26, 47, pick(rnd, ['#2b4a35', '#344c63', '#23282e', '#727980']));
    } else {
      ctx.strokeStyle = '#9ca1a6';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-10, -18, 20, 40);
    }
    oval(ctx, 1.1, 5.2, 6, 14, 'rgba(0,0,0,0.24)');
    oval(ctx, 0, 4, 6, 14, pick(rnd, ['#8a7859', '#77674d', '#948364']));
    grass(ctx, rnd, -9, 4, neglect > 0.45 ? 10 : 3);
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, neglect > 0.4 ? 4 : 2);
    if (rnd() < 0.25) {
      box(ctx, -2.5, -19, 7, 9, 'rgba(0,0,0,0.28)');
      box(ctx, -3.5, -21, 7, 9, '#b8b4aa');
      dot(ctx, 0, -21, 3.6, '#c8c4b8');
      crescent(ctx, 0, -21, 2, '#4c4842');
    } else {
      const color = pick(rnd, ['#1c1917', '#3f3a36', '#8d8880', '#c8c5bc']);
      stele(ctx, rnd, 0, -21, 13, 9, color, false);
      crescent(ctx, 0, -18, 2, color === '#c8c5bc' ? '#1f4428' : '#d6d3c8');
    }
    return;
  }

  if (style === 1) {
    // Позднесоветский / современный участок: приглушённые плиты, потёртая плитка, мох, сдержанные букеты
    const tiled = rnd() < 0.36;
    const neglect = rnd();
    box(ctx, -11.5, -21.5, 23, 45, tiled ? '#706d67' : pick(rnd, ['#5c5440', '#514b38', '#464a35']));
    if (tiled) {
      for (let y = -21; y < 23; y += 6) box(ctx, -11.5, y, 23, 0.45, '#4c4943');
      for (let x = -11.5; x < 11.5; x += 6) box(ctx, x, -21.5, 0.45, 45, '#4c4943');
    } else {
      speckle(ctx, rnd, -11.5, -21.5, 23, 45, 50, ['#73684f', '#3d3627', '#536830']);
    }
    mossSpots(ctx, rnd, -12, -22, 24, 46, neglect > 0.5 ? 4 : 2);
    if (rnd() < 0.52) {
      oval(ctx, 1.2, 4.3, 6, 14, 'rgba(0,0,0,0.28)');
      oval(ctx, 0, 3, 6, 14, pick(rnd, ['#584832', '#4c402d', '#494732']));
      grass(ctx, rnd, -7, 0, neglect > 0.5 ? 7 : 3);
    } else {
      box(ctx, -8, -10, 16, 27, '#87827a');
      box(ctx, -6, -8, 12, 23, pick(rnd, ['#23201e', '#44403c', '#5e2323', '#2e343b']));
      speckle(ctx, rnd, -6, -8, 12, 23, 20, ['#87827a', '#44403c']);
    }
    const head = rnd();
    if (head < 0.55) stele(ctx, rnd, 0, -21, 14, 10, pick(rnd, ['#111010', '#1f1d1b', '#3a3633']), true);
    else if (head < 0.75) stele(ctx, rnd, 0, -20, 12, 9, '#97948c', true);
    else cross(ctx, 0, -16, 11, pick(rnd, ['#5d351d', '#24292f', '#a1a7ae']), (rnd() - 0.5) * 0.08);
    if (rnd() < 0.65) flowers(ctx, rnd, 0, -8, 2 + Math.floor(rnd() * 3));
    if (rnd() < 0.14) wreath(ctx, rnd, -6, -12, 3.4);
    if (rnd() < 0.22) table(ctx, 3, 13);
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, neglect > 0.4 ? 4 : 2);
    if (rnd() < 0.78) fence(ctx, rnd, -13, -23, 26, 47, pick(rnd, ['#2c4a66', '#284534', '#1a1e24', '#858b91', '#5c2a26']));
    return;
  }

  if (style === 2) {
    // Советский участок середины века (1940-1960): ржавые пирамидки, выцветшая эмаль, заросшие бортики
    const neglect = rnd();
    const overgrown = neglect > 0.58;
    // Soft mossy earth base instead of bright tan rectangle
    box(ctx, -11.5, -21.5, 23, 45, overgrown ? '#474f33' : pick(rnd, ['#57503a', '#5f553b', '#4e4835']));
    speckle(ctx, rnd, -11.5, -21.5, 23, 45, 55, ['#726b44', '#3b3526', '#4f632f']);
    mossSpots(ctx, rnd, -12, -22, 24, 46, overgrown ? 6 : 3);

    // Mounded earth contour with soft shadow
    oval(ctx, 1.1, 4.2, 6.8, 14.5, 'rgba(0,0,0,0.28)');
    oval(ctx, 0, 3, 6.6, 13.8, overgrown ? '#484830' : '#564932');
    oval(ctx, -0.8, 2.2, 3.8, 9.5, overgrown ? '#545836' : '#66563b');

    // Faded, weathered enamel palette (no loud sky-blue/white UI squares!)
    const paint = pick(rnd, ['#8a8f94', '#4a697d', '#5d6b5e', '#6d402c']);
    if (rnd() < 0.60) {
      ctx.save();
      ctx.translate(0, -14.5);
      ctx.rotate((rnd() - 0.5) * 0.14);
      // Elongated cast shadow from pyramid obelisk
      ctx.fillStyle = 'rgba(0,0,0,0.34)';
      ctx.beginPath();
      ctx.moveTo(2, -4);
      ctx.lineTo(9.5, -1);
      ctx.lineTo(8, 6);
      ctx.lineTo(0, 5.5);
      ctx.closePath();
      ctx.fill();
      // Rusted plinth base
      box(ctx, -5.2, -5.2, 10.4, 10.4, '#33363b');
      box(ctx, -4.4, -4.4, 8.8, 8.8, paint);
      // Faceted pyramid shading
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath();
      ctx.moveTo(-4.4, -4.4);
      ctx.lineTo(0, 0);
      ctx.lineTo(-4.4, 4.4);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.20)';
      ctx.beginPath();
      ctx.moveTo(-4.4, -4.4);
      ctx.lineTo(0, 0);
      ctx.lineTo(4.4, -4.4);
      ctx.closePath();
      ctx.fill();
      // Rust spots on peeling paint
      dot(ctx, -2.2, 1.8, 0.9, 'rgba(92,48,26,0.62)');
      dot(ctx, 2.0, -2.1, 0.8, 'rgba(92,48,26,0.55)');
      star(ctx, 0, 0, 2.6);
      ctx.restore();
    } else {
      stele(ctx, rnd, 0, -20, 11, 9, '#6e6a64', rnd() < 0.45);
      star(ctx, 0, -18, 1.7);
    }
    grass(ctx, rnd, -10.5, -4, overgrown ? 14 : 7);
    grass(ctx, rnd, 2, 13, overgrown ? 13 : 6);
    fallenLeaves(ctx, rnd, -11, -21, 22, 43, overgrown ? 6 : 3);
    if (!overgrown && rnd() < 0.28) flowers(ctx, rnd, 0, -5, 2);
    if (rnd() < 0.72) fence(ctx, rnd, -13, -23, 26, 47, pick(rnd, ['#6c3824', '#505a63', '#2e4520', '#3d4854']));
    return;
  }

  if (style === 3) {
    // Старый заброшенный участок: сильно заросший, покосившиеся кресты, расколотые плиты
    oval(ctx, 1, 5, 9.5, 17.5, 'rgba(18,24,12,0.32)');
    oval(ctx, 0, 4, 9, 17, pick(rnd, ['#3d4428', '#474c2c', '#4b4432']));
    speckle(ctx, rnd, -8, -10, 16, 28, 35, ['#52692e', '#657338', '#343d28']);
    mossSpots(ctx, rnd, -12, -20, 24, 42, 4);
    const head = rnd();
    if (head < 0.45) cross(ctx, rnd() * 4 - 2, -14, 11, pick(rnd, ['#4a4641', '#4d3529', '#383430']), rnd() * 0.9 - 0.45);
    else if (head < 0.72) {
      stele(ctx, rnd, 0, -19, 11, 9, '#66605a', false);
      speckle(ctx, rnd, -5, -19, 10, 9, 14, ['#53692e', '#86876a']);
    } else if (head < 0.9) {
      box(ctx, -8, -16, 9, 7, '#75716b');
      box(ctx, 2, -12, 7, 6, '#615c56');
    }
    if (rnd() < 0.34) {
      ctx.strokeStyle = '#5e3b25';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(-13, -20);
      ctx.lineTo(-13, 22);
      ctx.lineTo(-3, 24);
      ctx.moveTo(13, -14);
      ctx.lineTo(11, 12);
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) grass(ctx, rnd, rnd() * 22 - 13, rnd() * 40 - 18, 8);
    fallenLeaves(ctx, rnd, -12, -20, 24, 42, 5);
    return;
  }

  if (style === 4) {
    // Детский участок: спокойнее и мягче, без кислотных цветов
    box(ctx, -10, -15, 20, 33, pick(rnd, ['#706c66', '#616d3b', '#807054']));
    speckle(ctx, rnd, -10, -15, 20, 33, 30, ['#d6d3c8', '#536830', '#8d877d']);
    mossSpots(ctx, rnd, -10, -15, 20, 33, 2);
    oval(ctx, 0, 4, 4, 9, '#7a6648');
    const color = pick(rnd, ['#d6d3c8', '#7a9ebe', '#b88a9e', '#b5b2a8']);
    if (rnd() < 0.6) stele(ctx, rnd, 0, -14, 10, 8, color, true);
    else cross(ctx, 0, -10, 8, color);
    flowers(ctx, rnd, 0, -3, 2);
    for (let i = 0; i < 2; i++) {
      const tx = rnd() * 12 - 6;
      const ty = 8 + rnd() * 7;
      dot(ctx, tx, ty, 1.8, pick(rnd, ['#b45309', '#9b2c2c', '#3b5878', '#8c4b18']));
      dot(ctx, tx, ty - 2.0, 1.0, '#d6b45c');
    }
    fallenLeaves(ctx, rnd, -9, -14, 18, 30, 2);
    fence(ctx, rnd, -11, -17, 22, 37, color);
    return;
  }

  if (style === 5) {
    // Свежие захоронения: влажная рыхлая земля, венки
    box(ctx, -12, -22, 24, 46, '#6f583c');
    speckle(ctx, rnd, -13, -23, 26, 48, 85, ['#8a704e', '#4c3a25', '#57432d']);
    oval(ctx, 1.5, 5, 8, 18, 'rgba(0,0,0,0.34)');
    oval(ctx, 0, 3, 8, 18, '#543d26');
    speckle(ctx, rnd, -6, -11, 12, 28, 35, ['#705739', '#3b2918']);
    if (rnd() < 0.5) cross(ctx, 0, -18, 10, '#9a7140');
    else {
      box(ctx, -0.8, -20, 1.6, 10, '#854d0e');
      box(ctx, -6, -23, 12, 7, '#d6d3c8');
      crescent(ctx, 0, -20.5, 1.8, '#1f4428');
    }
    const count = 2 + Math.floor(rnd() * 3);
    for (let i = 0; i < count; i++) wreath(ctx, rnd, (i % 2 ? 4.5 : -4.5) + rnd() * 2, -6 + Math.floor(i / 2) * 11, 3.5);
    flowers(ctx, rnd, 0, 16, 4);
    fallenLeaves(ctx, rnd, -11, -20, 22, 42, 2);
    return;
  }

  if (style === 6) {
    // Размеченный свободный участок, изредка вырытая могила
    ctx.strokeStyle = 'rgba(214,211,200,0.38)';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(-12, -22, 24, 46);
    for (const x of [-12, 12]) for (const y of [-22, 24]) dot(ctx, x, y, 1.2, '#b08b4c');
    box(ctx, -3, -25, 6, 3.5, '#d6d3c8');
    if (rnd() < 0.08) {
      oval(ctx, 9, 3, 5, 18, '#7a6040');
      speckle(ctx, rnd, 5, -12, 8, 30, 30, ['#967852', '#523f2a']);
      box(ctx, -7, -17, 11, 38, '#543c24');
      box(ctx, -5.5, -15, 9.5, 35, '#18110a');
    } else {
      speckle(ctx, rnd, -11, -21, 22, 44, 16, ['#72684d', '#586832']);
      grass(ctx, rnd, -8, -6, 5);
      fallenLeaves(ctx, rnd, -10, -18, 20, 38, 2);
    }
    return;
  }

  // 7: воинское захоронение (сдержанное, но живое — с травой, мхом и листьями)
  box(ctx, -12, -22, 24, 46, '#45592f');
  speckle(ctx, rnd, -12, -22, 24, 46, 40, ['#536830', '#384a25']);
  mossSpots(ctx, rnd, -12, -22, 24, 46, 2);
  ctx.strokeStyle = '#b4b0a6';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(-9, -11, 18, 31);
  box(ctx, -7.5, -9.5, 15, 28, '#564932');
  stele(ctx, rnd, 0, -21, 13, 9, '#c8c5bc', false);
  star(ctx, 0, -17.5, 2.5);
  flowers(ctx, rnd, 0, -6, 3);
  fallenLeaves(ctx, rnd, -11, -20, 22, 42, 2);
}

function buildBlock(key: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = GRAVE_BLOCK_W * SCALE;
  canvas.height = (GRAVE_BLOCK_H + 4) * SCALE;
  const ctx = canvas.getContext('2d')!;
  let seed = (key + 1) * 7919;
  const rnd: Rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  ctx.scale(SCALE, SCALE);
  ctx.translate(GRAVE_BLOCK_W / 2, GRAVE_BLOCK_H / 2 + 2);
  const style = Math.floor(key / VARIANTS_PER_STYLE);
  const variantIdx = key % VARIANTS_PER_STYLE;

  const dxAmp = style === 3 ? 5.2 : (style === 2 || style === 0 ? 3.8 : (style === 1 ? 2.6 : 1.8));
  const dyAmp = style === 3 ? 6.0 : (style === 2 || style === 0 ? 4.4 : (style === 1 ? 3.0 : 2.0));
  const rotAmp = style === 3 ? 0.21 : (style === 2 || style === 0 ? 0.11 : (style === 1 ? 0.055 : 0.03));
  const gapChance = style === 3 ? 0.26 : (style === 2 ? 0.16 : (style === 0 ? 0.12 : (style === 1 ? 0.09 : (style === 4 || style === 5 ? 0.06 : 0))));
  const hasFamilyPair = (style === 1 || style === 2 || style === 0) && (variantIdx % 5 === 2);
  const pairStart = (variantIdx % 3); // 0, 1, or 2

  // Subtle organic turf/moss wash under active block so individual plots blend smoothly
  const washN = 2 + (variantIdx % 2);
  for (let w = 0; w < washN; w++) {
    oval(
      ctx,
      (rnd() - 0.5) * 84,
      (rnd() - 0.5) * 20,
      20 + rnd() * 14,
      14 + rnd() * 9,
      'rgba(28, 36, 18, 0.22)',
      (rnd() - 0.5) * 0.6
    );
  }

  let plotsDrawn = 0;
  for (let i = 0; i < 4; i++) {
    const slotX = -47 + i * 31.5;
    const waveY = style === 7 || style === 6 ? 0 : ((i % 2 === 0 ? -1.8 : 1.8) + (rnd() - 0.5) * 1.4);

    if (hasFamilyPair && i === pairStart) {
      // Paired family double enclosure uniting two adjacent plots
      const pairCx = slotX + 15.5 + (rnd() - 0.5) * 2.5;
      const pairCy = (rnd() - 0.5) * dyAmp * 0.6;
      ctx.save();
      ctx.translate(pairCx, pairCy);
      ctx.rotate((rnd() - 0.5) * rotAmp);
      for (const subX of [-12.5, 12.5]) {
        ctx.save();
        ctx.translate(subX, (rnd() - 0.5) * 2.4);
        ctx.scale(0.94, 0.96);
        grave(ctx, rnd, style);
        ctx.restore();
      }
      fence(ctx, rnd, -25.5, -24, 51, 49, pick(rnd, ['#2b4a35', '#2c4a66', '#23282e', '#6e523a']));
      if (rnd() < 0.55) table(ctx, -3.5, 15);
      ctx.restore();
      plotsDrawn += 2;
      i++; // consume both slots of the family enclosure
      continue;
    }

    const canGap = gapChance > 0 && (plotsDrawn > 0 || i < 2);
    if (canGap && rnd() < gapChance) {
      // Natural empty / overgrown grassy nook instead of an unbroken wall of graves
      const gx = slotX + (rnd() - 0.5) * 4;
      oval(ctx, gx, waveY + 2, 11 + rnd() * 3, 18 + rnd() * 4, 'rgba(38, 48, 24, 0.34)', (rnd() - 0.5) * 0.45);
      grass(ctx, rnd, gx - 7, waveY + 2, 10);
      grass(ctx, rnd, gx + 1, waveY - 8, 7);
      fallenLeaves(ctx, rnd, gx - 11, waveY - 14, 22, 32, 5);
      continue;
    }

    ctx.save();
    ctx.translate(slotX + (rnd() - 0.5) * 2 * dxAmp, waveY + (rnd() - 0.5) * 2 * dyAmp);
    if (style !== 6) ctx.rotate((rnd() - 0.5) * 2 * rotAmp);
    if (style !== 6 && style !== 7) {
      const sc = 0.91 + rnd() * 0.13;
      ctx.scale(sc, 0.93 + rnd() * 0.11);
    }
    grave(ctx, rnd, style);
    ctx.restore();
    plotsDrawn++;
  }
  return canvas;
}

export function renderPropGraveBlock(ctx: Ctx, prop: StreetProp) {
  const rawVariant = prop.variant ?? 0;
  const style = Math.floor(rawVariant / 8);
  const subLayout = ((rawVariant % 8) + idHash(prop.id || '')) % VARIANTS_PER_STYLE;
  const key = style * VARIANTS_PER_STYLE + subLayout;
  let sprite = cache.get(key);
  if (!sprite) {
    sprite = buildBlock(key);
    cache.set(key, sprite);
  }
  ctx.drawImage(sprite, -GRAVE_BLOCK_W / 2, -GRAVE_BLOCK_H / 2 - 2, GRAVE_BLOCK_W, GRAVE_BLOCK_H + 4);
}

/** Мазар: квадратная кирпичная усыпальница с куполом, вход с южной стороны. */
export function renderPropCemeteryMazar(ctx: Ctx, prop: StreetProp) {
  const v = (prop.variant ?? 0) % 3;
  const wall = ['#9c5e3f', '#b89b76', '#c8c4b8'][v];
  const dome = ['#165e58', '#2c4a66', '#8a5916'][v];
  box(ctx, -31, -31, 66, 66, 'rgba(0,0,0,0.22)');
  box(ctx, -30, -30, 60, 60, wall);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 0.6;
  for (let y = -26; y < 30; y += 4) {
    ctx.beginPath();
    ctx.moveTo(-30, y);
    ctx.lineTo(30, y);
    ctx.stroke();
  }
  // Subtle moss weathering around base corners
  oval(ctx, -24, 24, 7, 5, 'rgba(56,78,30,0.45)');
  oval(ctx, 22, -23, 6, 4.5, 'rgba(56,78,30,0.38)');
  box(ctx, -24, -24, 48, 48, 'rgba(0,0,0,0.24)');
  for (const x of [-27, 27]) for (const y of [-27, 27]) {
    dot(ctx, x, y, 5, wall);
    dot(ctx, x, y, 3, dome);
  }
  dot(ctx, 0, 0, 21, wall);
  const grad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 19);
  grad.addColorStop(0, '#cfd4d8');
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
  dot(ctx, 0, 0, 2.3, '#c89e2e');
  crescent(ctx, 0, -6, 3, '#c89e2e');
  box(ctx, -8, 26, 16, 5, '#332218');
}

/** Входная арка над главной аллеей, пролет 150. */
export function renderPropCemeteryArch(ctx: Ctx) {
  for (const x of [-82, 82]) {
    box(ctx, x - 12, -12, 28, 28, 'rgba(0,0,0,0.34)');
    box(ctx, x - 14, -14, 28, 28, '#b8a688');
    box(ctx, x - 9, -9, 18, 18, '#968262');
    dot(ctx, x, 0, 6, '#165e58');
  }
  box(ctx, -68, -3, 136, 12, 'rgba(0,0,0,0.28)');
  box(ctx, -68, -7, 136, 12, '#b8a688');
  box(ctx, -68, -2, 136, 2, '#786646');
  ctx.fillStyle = '#332218';
  ctx.font = 'bold 6px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('ГОРОДСКОЕ КЛАДБИЩЕ', 0, -2.5);
}

/** Табличка сектора с номером (выцветшая эмаль, без яркого белого пятна). */
export function renderPropCemeterySign(ctx: Ctx, prop: StreetProp) {
  box(ctx, -0.8, 0, 1.6, 8, '#3f4752');
  box(ctx, -8, -8, 18, 12, 'rgba(0,0,0,0.28)');
  box(ctx, -9, -9, 18, 12, '#c8c5b8');
  ctx.strokeStyle = '#3b4a36';
  ctx.lineWidth = 0.8;
  ctx.strokeRect(-8.6, -8.6, 17.2, 11.2);
  ctx.fillStyle = '#1e3f28';
  ctx.font = 'bold 9px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(prop.variant ?? 1), 0, -2.6);
}
