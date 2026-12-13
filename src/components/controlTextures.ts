/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */

export interface ControlTextureSet {
  leatherPebble: string;
  perforatedAlcantara: string;
  carbonTwill: string;
  walnutBurl: string;
  brushedMetal: string;
  darkBrushedMetal: string;
  bakeliteGrain: string;
  rubberTread: string;
  ivoryBakelite: string;
}

let cachedTextures: ControlTextureSet | null = null;

function hash2(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

function tileableValueNoise(x: number, y: number, period: number, seed: number): number {
  const fx = x * period;
  const fy = y * period;
  const ix = Math.floor(fx);
  const iy = Math.floor(fy);
  const tx = smoothstep(fx - ix);
  const ty = smoothstep(fy - iy);

  const v00 = hash2(ix, iy, period, seed);
  const v10 = hash2(ix + 1, iy, period, seed);
  const v01 = hash2(ix, iy + 1, period, seed);
  const v11 = hash2(ix + 1, iy + 1, period, seed);

  const a = v00 + (v10 - v00) * tx;
  const b = v01 + (v11 - v01) * tx;
  return a + (b - a) * ty;
}

function tileableCellPebble(u: number, v: number, cells: number, seed: number): number {
  const gx = u * cells;
  const gy = v * cells;
  const ix = Math.floor(gx);
  const iy = Math.floor(gy);

  let d1 = 99;
  let d2 = 99;

  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const cy = iy + dy;
      const jx = 0.2 + 0.6 * hash2(cx, cy, cells, seed);
      const jy = 0.2 + 0.6 * hash2(cx, cy, cells, seed + 71);
      const px = cx + jx - gx;
      const py = cy + jy - gy;
      const dist = Math.sqrt(px * px + py * py);
      if (dist < d1) {
        d2 = d1;
        d1 = dist;
      } else if (dist < d2) {
        d2 = dist;
      }
    }
  }

  const edge = Math.min(1, Math.max(0, (d2 - d1) * 1.9));
  return Math.pow(edge, 0.55);
}

function makeCanvas(size: number, draw: (ctx: CanvasRenderingContext2D, img: ImageData, size: number) => void): string {
  if (typeof document === 'undefined') return '';
  try {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';
    const img = ctx.createImageData(size, size);
    draw(ctx, img, size);
    return canvas.toDataURL('image/png');
  } catch {
    return '';
  }
}

function clampByte(n: number): number {
  return n < 0 ? 0 : n > 255 ? 255 : n | 0;
}

export function getControlTextures(): ControlTextureSet {
  if (cachedTextures) return cachedTextures;

  const leatherPebble = makeCanvas(128, (ctx, img, S) => {
    const heights = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const pebble = tileableCellPebble(u, v, 14, 11);
        const fine = tileableValueNoise(u, v, 48, 29) * 0.14;
        heights[y * S + x] = pebble * 0.86 + fine;
      }
    }
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S;
        const xp = (x + 1) % S;
        const h = heights[y * S + x];
        const dx = (heights[y * S + xp] - heights[y * S + xm]) * 2.4;
        const dy = (heights[yp * S + x] - heights[ym * S + x]) * 2.4;
        const light = Math.max(-0.35, -dx * 0.65 - dy * 0.72 + 0.35);
        const spec = Math.pow(Math.max(0, light), 3.0) * 26;
        const base = 22 + h * 18 + light * 14 + spec;
        const i = (y * S + x) * 4;
        d[i] = clampByte(base);
        d[i + 1] = clampByte(base + 1);
        d[i + 2] = clampByte(base + 3);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const perforatedAlcantara = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    const cols = 8;
    const rows = 8;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const nap1 = tileableValueNoise(u, v, 36, 101);
        const nap2 = tileableValueNoise(u, v, 64, 103);
        let base = 27 + nap1 * 13 + nap2 * 9;

        const fy = v * rows;
        const ry = Math.floor(fy);
        const offset = ry & 1 ? 0.5 : 0;
        const fx = u * cols + offset;
        const dx = fx - Math.floor(fx) - 0.5;
        const dy = fy - ry - 0.5;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < 0.17) {
          const rimCatch = dx * 0.6 + dy * 0.7 > 0.08 ? 14 : 0;
          base = 7 + rimCatch;
        } else if (dist < 0.23) {
          const bevel = dx * 0.6 + dy * 0.7 < 0 ? -7 : 8;
          base += bevel;
        }

        const i = (y * S + x) * 4;
        d[i] = clampByte(base);
        d[i + 1] = clampByte(base + 1);
        d[i + 2] = clampByte(base + 4);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const carbonTwill = makeCanvas(64, (ctx, img, S) => {
    const d = img.data;
    const tow = 8;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const tx = Math.floor(x / tow);
        const ty = Math.floor(y / tow);
        const lx = (x % tow) / tow;
        const ly = (y % tow) / tow;
        const isWarp = (((tx + ty) % 4) + 4) % 4 < 2;
        const micro = hash2(x, y, S, 307) * 5;
        let lum: number;
        if (isWarp) {
          const arch = Math.sin(ly * Math.PI);
          const fiberStrand = Math.sin(lx * Math.PI * 3) * 3;
          lum = 18 + arch * 44 + fiberStrand + micro;
        } else {
          const arch = Math.sin(lx * Math.PI);
          const fiberStrand = Math.sin(ly * Math.PI * 3) * 2.5;
          lum = 12 + arch * 26 + fiberStrand + micro;
        }
        const i = (y * S + x) * 4;
        d[i] = clampByte(lum);
        d[i + 1] = clampByte(lum + 2);
        d[i + 2] = clampByte(lum + 6);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const walnutBurl = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const wx = tileableValueNoise(u, v, 4, 401) * 0.35 + tileableValueNoise(u, v, 10, 409) * 0.12;
        const wy = tileableValueNoise(u, v, 4, 419) * 0.35 + tileableValueNoise(u, v, 10, 421) * 0.12;
        const swirl = tileableValueNoise(u + wx, v + wy, 6, 433);
        const rings = 0.5 + 0.5 * Math.sin((swirl * 18.0 + u * 6.283) * 1.4);
        const pores = tileableValueNoise(u * 2, v, 32, 443) * 0.18;
        const t = Math.min(1, Math.max(0, rings * 0.78 + swirl * 0.22 - pores));

        const r = 34 + t * 98;
        const g = 14 + t * 44;
        const b = 5 + t * 14;
        const i = (y * S + x) * 4;
        d[i] = clampByte(r);
        d[i + 1] = clampByte(g);
        d[i + 2] = clampByte(b);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const brushedMetal = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const rowStreak = hash2(0, y, S, 503) * 26 - 13;
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const fine = tileableValueNoise(u, v, 16, 509) * 18;
        const scratch = hash2(Math.floor(x / 6), y, S, 521) * 10 - 5;
        const lum = 186 + rowStreak + fine + scratch;
        const i = (y * S + x) * 4;
        d[i] = clampByte(lum);
        d[i + 1] = clampByte(lum + 2);
        d[i + 2] = clampByte(lum + 5);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const darkBrushedMetal = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const rowStreak = hash2(0, y, S, 601) * 12 - 6;
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const fine = tileableValueNoise(u, v, 14, 607) * 10;
        const lum = 44 + rowStreak + fine;
        const i = (y * S + x) * 4;
        d[i] = clampByte(lum);
        d[i + 1] = clampByte(lum + 2);
        d[i + 2] = clampByte(lum + 5);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const bakeliteGrain = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const mottle = tileableValueNoise(u, v, 8, 701) * 10;
        const micro = tileableValueNoise(u, v, 40, 709) * 7;
        const lum = 24 + mottle + micro;
        const i = (y * S + x) * 4;
        d[i] = clampByte(lum + 3);
        d[i + 1] = clampByte(lum + 1);
        d[i + 2] = clampByte(lum - 1);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const rubberTread = makeCanvas(128, (ctx, img, S) => {
    const heights = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        heights[y * S + x] = tileableValueNoise(u, v, 32, 809) * 0.65 + tileableValueNoise(u, v, 64, 811) * 0.35;
      }
    }
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const ym = (y - 1 + S) % S;
      const yp = (y + 1) % S;
      for (let x = 0; x < S; x++) {
        const xm = (x - 1 + S) % S;
        const xp = (x + 1) % S;
        const dx = (heights[y * S + xp] - heights[y * S + xm]) * 1.8;
        const dy = (heights[yp * S + x] - heights[ym * S + x]) * 1.8;
        const light = (-dx * 0.7 - dy * 0.7) * 12;
        const base = 26 + heights[y * S + x] * 10 + light;
        const i = (y * S + x) * 4;
        d[i] = clampByte(base);
        d[i + 1] = clampByte(base + 1);
        d[i + 2] = clampByte(base + 3);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  const ivoryBakelite = makeCanvas(128, (ctx, img, S) => {
    const d = img.data;
    for (let y = 0; y < S; y++) {
      const v = y / S;
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const swirl = tileableValueNoise(u, v, 5, 907) * 10;
        const micro = tileableValueNoise(u, v, 24, 911) * 5;
        const i = (y * S + x) * 4;
        d[i] = clampByte(234 + swirl * 0.5 + micro * 0.4);
        d[i + 1] = clampByte(219 + swirl * 0.4 + micro * 0.3);
        d[i + 2] = clampByte(184 + swirl * 0.3 + micro * 0.2);
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });

  cachedTextures = {
    leatherPebble,
    perforatedAlcantara,
    carbonTwill,
    walnutBurl,
    brushedMetal,
    darkBrushedMetal,
    bakeliteGrain,
    rubberTread,
    ivoryBakelite,
  };
  return cachedTextures;
}
