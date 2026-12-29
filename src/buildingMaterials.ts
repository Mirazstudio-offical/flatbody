/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Procedural PBR-like micro-textures for 3D building walls and roofs.
 * Each material renders lazily into a small seamless offscreen tile once,
 * and caches CanvasPattern per CanvasRenderingContext2D via WeakMap so patterns
 * never leak or break across main canvas + fade offscreen canvases.
 */

export type WallMaterialId =
  | 'brick_relief'
  | 'concrete_panel'
  | 'cassette_cladding'
  | 'stucco_plaster'
  | 'corrugated_metal'
  | 'timber_log'
  | 'curtain_glass';

export type RoofMaterialId =
  | 'roof_bitumen'
  | 'roof_gravel'
  | 'roof_pvc'
  | 'roof_shifer'
  | 'roof_metal_seam'
  | 'roof_metal_corrugated'
  | 'roof_wood_shingle'
  | 'roof_clay_tile';

export type BuildingMaterialId = WallMaterialId | RoofMaterialId;

const tileCanvasCache = new Map<BuildingMaterialId, HTMLCanvasElement>();
const patternPerCtxCache = new WeakMap<
  CanvasRenderingContext2D,
  Map<BuildingMaterialId, CanvasPattern | null>
>();

function matHash(x: number, y: number, seed: number): number {
  let h = (Math.imul(x ^ 0x27d4eb2d, 0x165667b1) ^ Math.imul(y ^ 0x85ebca6b, 0x9e3779b9) ^ seed) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 13), 0x846ca68b);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function createTileCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tctx = c.getContext('2d');
  if (!tctx) return null;
  return [c, tctx];
}

function generateWallTile(id: WallMaterialId): HTMLCanvasElement | null {
  switch (id) {
    case 'brick_relief': {
      // 96x64 seamless weathered running-bond brickwork with mortar & tonal brick variation
      const res = createTileCanvas(96, 64);
      if (!res) return null;
      const [c, g] = res;
      const rows = 8;
      const cols = 4;
      const bh = 64 / rows; // 8px
      const bw = 96 / cols; // 24px

      g.clearRect(0, 0, 96, 64);
      g.fillStyle = 'rgba(20, 18, 16, 0.24)';
      g.fillRect(0, 0, 96, 64);

      for (let r = 0; r < rows; r++) {
        const y = r * bh;
        const offset = (r & 1) * (bw * 0.5);
        for (let col = -1; col <= cols; col++) {
          const x = col * bw + offset;
          const n = matHash(col & 3, r, 101);
          const shade =
            n > 0.65
              ? `rgba(255, 255, 255, ${(0.06 + (n - 0.65) * 0.16).toFixed(3)})`
              : n < 0.3
                ? `rgba(10, 8, 6, ${(0.12 + (0.3 - n) * 0.22).toFixed(3)})`
                : 'rgba(120, 80, 60, 0.05)';
          g.fillStyle = shade;
          g.fillRect(x + 1, y + 1, bw - 2, bh - 2);

          g.fillStyle = 'rgba(255, 255, 255, 0.10)';
          g.fillRect(x + 1, y + 1, bw - 2, 1.1);
          g.fillStyle = 'rgba(10, 8, 6, 0.16)';
          g.fillRect(x + 1, y + bh - 2, bw - 2, 1.0);
        }
      }
      return c;
    }

    case 'concrete_panel': {
      // 96x64 Soviet precast panel grid with beveled concrete joints, aggregate speckle & rain streaks
      const res = createTileCanvas(96, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 96, 64);

      const cols = 3;
      const rows = 2;
      const pw = 96 / cols; // 32
      const ph = 64 / rows; // 32

      for (let r = 0; r < rows; r++) {
        for (let col = 0; col < cols; col++) {
          const px = col * pw;
          const py = r * ph;
          const n = matHash(col, r, 211);
          g.fillStyle = n > 0.5 ? 'rgba(255, 255, 255, 0.04)' : 'rgba(15, 23, 42, 0.07)';
          g.fillRect(px + 1, py + 1, pw - 2, ph - 2);

          // Chamfer bevel highlight + joint groove
          g.strokeStyle = 'rgba(10, 15, 26, 0.34)';
          g.lineWidth = 1.4;
          g.strokeRect(px + 0.7, py + 0.7, pw - 1.4, ph - 1.4);

          g.strokeStyle = 'rgba(255, 255, 255, 0.12)';
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(px + 1.5, py + ph - 1.8);
          g.lineTo(px + 1.5, py + 1.5);
          g.lineTo(px + pw - 1.8, py + 1.5);
          g.stroke();

          // Subtle rain streak under top seam
          if (n > 0.35) {
            const sg = g.createLinearGradient(0, py + 1, 0, py + 15);
            sg.addColorStop(0, 'rgba(15, 23, 42, 0.18)');
            sg.addColorStop(1, 'rgba(15, 23, 42, 0)');
            g.fillStyle = sg;
            g.fillRect(px + 4 + (n * 14) % 16, py + 1.5, 4, 13);
          }
        }
      }

      // Fine exposed aggregate grain
      for (let i = 0; i < 65; i++) {
        const gx = matHash(i, 1, 223) * 95;
        const gy = matHash(i, 2, 223) * 63;
        g.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)';
        g.fillRect(gx, gy, 1.1, 1.1);
      }
      return c;
    }

    case 'cassette_cladding': {
      // 96x64 modern ventilated metal facade cassettes with shadow reveal channels & rivets
      const res = createTileCanvas(96, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 96, 64);

      const cw = 24;
      const ch = 16;
      for (let y = 0; y < 64; y += ch) {
        for (let x = 0; x < 96; x += cw) {
          const n = matHash(x, y, 307);
          const grad = g.createLinearGradient(x, y, x, y + ch);
          grad.addColorStop(0, `rgba(255, 255, 255, ${(0.07 + n * 0.05).toFixed(3)})`);
          grad.addColorStop(1, 'rgba(15, 23, 42, 0.11)');
          g.fillStyle = grad;
          g.fillRect(x + 1, y + 1, cw - 2, ch - 2);

          g.strokeStyle = 'rgba(2, 6, 23, 0.42)';
          g.lineWidth = 1.1;
          g.strokeRect(x + 0.5, y + 0.5, cw - 1, ch - 1);
        }
      }
      return c;
    }

    case 'stucco_plaster': {
      // 64x64 mineral plaster & weathered masonry grain with damp baseboard drip patina
      const res = createTileCanvas(64, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 64, 64);

      for (let i = 0; i < 110; i++) {
        const px = matHash(i, 3, 409) * 63;
        const py = matHash(i, 7, 409) * 63;
        const r = 0.8 + matHash(i, 11, 409) * 1.4;
        g.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.10)';
        g.fillRect(px, py, r, r);
      }
      return c;
    }

    case 'corrugated_metal': {
      // 48x64 vertical trapezoidal industrial siding (профлист)
      const res = createTileCanvas(48, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 48, 64);

      const step = 6;
      for (let x = 0; x < 48; x += step) {
        const fg = g.createLinearGradient(x, 0, x + step, 0);
        fg.addColorStop(0, 'rgba(10, 15, 25, 0.34)');
        fg.addColorStop(0.35, 'rgba(255, 255, 255, 0.16)');
        fg.addColorStop(0.7, 'rgba(15, 23, 42, 0.08)');
        fg.addColorStop(1, 'rgba(10, 15, 25, 0.30)');
        g.fillStyle = fg;
        g.fillRect(x, 0, step, 64);
      }
      g.fillStyle = 'rgba(15, 23, 42, 0.28)';
      g.fillRect(0, 31, 48, 1.2);
      return c;
    }

    case 'timber_log': {
      // 96x64 seamless rounded pine/cedar log courses (оцилиндрованное бревно / сруб)
      const res = createTileCanvas(96, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 96, 64);

      const logH = 8;
      for (let y = 0; y < 64; y += logH) {
        const lg = g.createLinearGradient(0, y, 0, y + logH);
        lg.addColorStop(0, 'rgba(15, 8, 4, 0.36)');
        lg.addColorStop(0.28, 'rgba(255, 220, 175, 0.16)');
        lg.addColorStop(0.6, 'rgba(0, 0, 0, 0)');
        lg.addColorStop(1, 'rgba(12, 6, 3, 0.42)');
        g.fillStyle = lg;
        g.fillRect(0, y, 96, logH);

        g.fillStyle = 'rgba(25, 12, 4, 0.16)';
        const n = matHash(0, y, 505);
        g.fillRect((n * 60) % 70, y + 3, 22, 0.9);
        g.fillRect((n * 97 + 30) % 75, y + 5, 14, 0.8);
      }
      return c;
    }

    case 'curtain_glass': {
      // 64x64 anodized aluminum mullion curtain-wall grid with subtle diagonal sky gloss
      const res = createTileCanvas(64, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 64, 64);

      const diag = g.createLinearGradient(0, 0, 64, 64);
      diag.addColorStop(0, 'rgba(186, 230, 253, 0.16)');
      diag.addColorStop(0.45, 'rgba(186, 230, 253, 0.03)');
      diag.addColorStop(0.5, 'rgba(255, 255, 255, 0.14)');
      diag.addColorStop(1, 'rgba(15, 23, 42, 0.12)');
      g.fillStyle = diag;
      g.fillRect(0, 0, 64, 64);

      g.fillStyle = 'rgba(15, 23, 42, 0.42)';
      g.fillRect(0, 0, 64, 2);
      g.fillRect(0, 32, 64, 2);
      g.fillRect(0, 0, 2, 64);
      g.fillRect(32, 0, 2, 64);
      return c;
    }
  }
}

function generateRoofTile(id: RoofMaterialId): HTMLCanvasElement | null {
  switch (id) {
    case 'roof_bitumen': {
      // 112x56 bitumen ruberoid roll strips with mineral grit + melted tar lap seams
      const res = createTileCanvas(112, 56);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#181c23';
      g.fillRect(0, 0, 112, 56);

      const rollH = 14;
      for (let y = 0; y < 56; y += rollH) {
        const n = matHash(0, y, 601);
        const shade = Math.floor(n * 8);
        g.fillStyle = `rgb(${22 + shade}, ${24 + shade}, ${30 + shade})`;
        g.fillRect(0, y, 112, rollH - 1.5);

        // Melted tar black lap seam + edge specular glint
        g.fillStyle = '#090b0f';
        g.fillRect(0, y + rollH - 1.6, 112, 1.6);
        g.fillStyle = 'rgba(255, 255, 255, 0.07)';
        g.fillRect(0, y + rollH - 2.3, 112, 0.7);
      }

      // Crushed slate mineral granules
      for (let i = 0; i < 140; i++) {
        const gx = matHash(i, 5, 613) * 111;
        const gy = matHash(i, 9, 613) * 55;
        g.fillStyle = i % 3 === 0 ? 'rgba(203, 213, 225, 0.14)' : 'rgba(2, 6, 23, 0.35)';
        g.fillRect(gx, gy, 1.2, 1.2);
      }
      return c;
    }

    case 'roof_gravel': {
      // 64x64 ballasted flat roof pea-gravel scatter
      const res = createTileCanvas(64, 64);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#2d333d';
      g.fillRect(0, 0, 64, 64);

      for (let i = 0; i < 180; i++) {
        const px = matHash(i, 2, 701) * 62;
        const py = matHash(i, 7, 701) * 62;
        const tone = 55 + Math.floor(matHash(i, 13, 701) * 55);
        g.fillStyle = `rgba(${tone}, ${tone + 4}, ${tone + 8}, 0.55)`;
        g.fillRect(px, py, 1.8, 1.5);
      }
      return c;
    }

    case 'roof_pvc': {
      // 80x80 TPO/PVC polymeric commercial membrane with thermo-welded seams & matte relief
      const res = createTileCanvas(80, 80);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#2c3340';
      g.fillRect(0, 0, 80, 80);

      for (let x = 0; x < 80; x += 20) {
        const band = g.createLinearGradient(x, 0, x + 20, 0);
        band.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
        band.addColorStop(0.5, 'rgba(0, 0, 0, 0)');
        band.addColorStop(1, 'rgba(10, 14, 22, 0.12)');
        g.fillStyle = band;
        g.fillRect(x, 0, 20, 80);

        g.fillStyle = '#181c24';
        g.fillRect(x, 0, 1.4, 80);
        g.fillStyle = 'rgba(255, 255, 255, 0.12)';
        g.fillRect(x + 1.4, 0, 0.8, 80);
      }
      for (let i = 0; i < 45; i++) {
        const dx = matHash(i, 4, 733) * 79;
        const dy = matHash(i, 8, 733) * 79;
        g.fillStyle = 'rgba(15, 23, 42, 0.16)';
        g.fillRect(dx, dy, 1.5, 1.5);
      }
      return c;
    }

    case 'roof_shifer': {
      // 64x64 sinusoidal asbestos slate (волновой шифер) with wave crests, course laps & moss specks
      const res = createTileCanvas(64, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 64, 64);

      const wave = 8;
      for (let x = 0; x < 64; x += wave) {
        const wg = g.createLinearGradient(x, 0, x + wave, 0);
        wg.addColorStop(0, 'rgba(10, 14, 22, 0.42)');
        wg.addColorStop(0.45, 'rgba(255, 255, 255, 0.22)');
        wg.addColorStop(1, 'rgba(10, 14, 22, 0.36)');
        g.fillStyle = wg;
        g.fillRect(x, 0, wave, 64);
      }
      // Sheet lap horizontal seams + slate nail caps
      for (let y = 16; y <= 64; y += 16) {
        g.fillStyle = 'rgba(10, 14, 22, 0.48)';
        g.fillRect(0, y - 1.4, 64, 1.4);
        g.fillStyle = '#0f172a';
        for (let x = 4; x < 64; x += 16) {
          g.fillRect(x - 0.8, y - 2.6, 1.6, 1.4);
        }
      }
      // Lichen / moss dots
      for (let i = 0; i < 24; i++) {
        const lx = matHash(i, 1, 901) * 62;
        const ly = matHash(i, 2, 901) * 62;
        g.fillStyle = i % 3 === 0 ? 'rgba(77, 124, 15, 0.28)' : 'rgba(15, 23, 42, 0.18)';
        g.fillRect(lx, ly, 2, 2);
      }
      return c;
    }

    case 'roof_metal_seam': {
      // 44x64 standing-seam painted steel / zinc roofing with crisp rib highlights
      const res = createTileCanvas(44, 64);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#334155';
      g.fillRect(0, 0, 44, 64);

      const step = 11;
      for (let x = 0; x < 44; x += step) {
        const pan = g.createLinearGradient(x, 0, x + step, 0);
        pan.addColorStop(0, 'rgba(255, 255, 255, 0.10)');
        pan.addColorStop(0.5, 'rgba(0, 0, 0, 0.04)');
        pan.addColorStop(1, 'rgba(15, 23, 42, 0.15)');
        g.fillStyle = pan;
        g.fillRect(x, 0, step, 64);

        g.fillStyle = 'rgba(10, 15, 25, 0.55)';
        g.fillRect(x, 0, 1.5, 64);
        g.fillStyle = 'rgba(255, 255, 255, 0.22)';
        g.fillRect(x + 1.5, 0, 0.9, 64);
      }
      return c;
    }

    case 'roof_metal_corrugated': {
      // 42x64 heavy industrial trapezoidal profiled steel N-75 with crisp crest/trough ribs & bolts
      const res = createTileCanvas(42, 64);
      if (!res) return null;
      const [c, g] = res;
      g.clearRect(0, 0, 42, 64);

      const flute = 7;
      for (let x = 0; x < 42; x += flute) {
        const tg = g.createLinearGradient(x, 0, x + flute, 0);
        tg.addColorStop(0, 'rgba(15, 23, 42, 0.42)');
        tg.addColorStop(0.32, 'rgba(15, 23, 42, 0.14)');
        tg.addColorStop(0.42, 'rgba(255, 255, 255, 0.20)');
        tg.addColorStop(0.75, 'rgba(255, 255, 255, 0.10)');
        tg.addColorStop(1, 'rgba(15, 23, 42, 0.36)');
        g.fillStyle = tg;
        g.fillRect(x, 0, flute, 64);
      }
      g.fillStyle = 'rgba(10, 14, 22, 0.45)';
      g.fillRect(0, 31, 42, 1.1);
      for (let x = 3; x < 42; x += 14) {
        g.fillRect(x, 30.5, 1.5, 1.5);
        g.fillRect(x, 62.5, 1.5, 1.5);
      }
      return c;
    }

    case 'roof_wood_shingle': {
      // 84x48 rustic cedar / aspen wood shake courses
      const res = createTileCanvas(84, 48);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#312217';
      g.fillRect(0, 0, 84, 48);

      const rowH = 6;
      const colW = 14;
      for (let r = 0; r < 8; r++) {
        const y = r * rowH;
        const off = (r & 1) * 7;
        for (let col = -1; col <= 6; col++) {
          const x = col * colW + off;
          const n = matHash(col & 7, r, 1001);
          g.fillStyle = n > 0.55 ? 'rgba(255, 215, 170, 0.08)' : 'rgba(10, 5, 2, 0.18)';
          g.fillRect(x, y, colW - 1, rowH - 1);
          g.fillStyle = 'rgba(8, 4, 2, 0.52)';
          g.fillRect(x + colW - 1, y, 1, rowH);
        }
        g.fillStyle = 'rgba(8, 4, 2, 0.56)';
        g.fillRect(0, y + rowH - 1.2, 84, 1.2);
      }
      return c;
    }

    case 'roof_clay_tile': {
      // 64x48 Mediterranean/classic barrel clay terracotta roof tiles (черепица)
      const res = createTileCanvas(64, 48);
      if (!res) return null;
      const [c, g] = res;
      g.fillStyle = '#7c2d12';
      g.fillRect(0, 0, 64, 48);

      const rowH = 8;
      const tileW = 8;
      for (let r = 0; r < 6; r++) {
        const y = r * rowH;
        const off = (r & 1) * 4;
        for (let col = -1; col <= 8; col++) {
          const x = col * tileW + off;
          const n = matHash(col & 7, r, 1101);
          const tg = g.createLinearGradient(x, y, x + tileW, y);
          tg.addColorStop(0, 'rgba(15, 5, 2, 0.35)');
          tg.addColorStop(0.38, `rgba(255, 200, 160, ${(0.12 + n * 0.1).toFixed(3)})`);
          tg.addColorStop(1, 'rgba(20, 6, 2, 0.40)');
          g.fillStyle = tg;
          g.fillRect(x, y, tileW, rowH - 1);
        }
        g.fillStyle = 'rgba(25, 8, 3, 0.62)';
        g.fillRect(0, y + rowH - 1.5, 64, 1.5);
      }
      return c;
    }
  }
}

function getTileCanvas(id: BuildingMaterialId): HTMLCanvasElement | null {
  let tile = tileCanvasCache.get(id);
  if (tile) return tile;
  if (id.startsWith('roof_')) {
    tile = generateRoofTile(id as RoofMaterialId) ?? undefined;
  } else {
    tile = generateWallTile(id as WallMaterialId) ?? undefined;
  }
  if (tile) {
    tileCanvasCache.set(id, tile);
    return tile;
  }
  return null;
}

export function getBuildingMaterialPattern(
  ctx: CanvasRenderingContext2D,
  id: BuildingMaterialId
): CanvasPattern | null {
  let perCtx = patternPerCtxCache.get(ctx);
  if (!perCtx) {
    perCtx = new Map();
    patternPerCtxCache.set(ctx, perCtx);
  }
  if (perCtx.has(id)) {
    return perCtx.get(id) ?? null;
  }
  const tile = getTileCanvas(id);
  const pat = tile ? ctx.createPattern(tile, 'repeat') : null;
  perCtx.set(id, pat);
  return pat;
}

/**
 * Projects a seamless material pattern accurately onto a perspective 2.5D vertical wall quad
 * defined by ground base (b0->b1) and roof cornice (r0->r1), so bricks, concrete slabs,
 * and corrugated ribs align seamlessly with the facade direction and height.
 */
export function fillTexturedWallQuad(
  ctx: CanvasRenderingContext2D,
  materialId: BuildingMaterialId,
  b0x: number,
  b0y: number,
  b1x: number,
  b1y: number,
  r1x: number,
  r1y: number,
  r0x: number,
  r0y: number,
  wallLen: number,
  texScaleU: number = 0.52,
  texScaleV: number = 0.72
): boolean {
  const pat = getBuildingMaterialPattern(ctx, materialId);
  if (!pat) return false;

  const dx = b1x - b0x;
  const dy = b1y - b0y;
  const len = Math.max(1, wallLen);
  const ux = dx / len;
  const uy = dy / len;

  const mbx = (b0x + b1x) * 0.5;
  const mby = (b0y + b1y) * 0.5;
  const mrx = (r0x + r1x) * 0.5;
  const mry = (r0y + r1y) * 0.5;
  const vx = mrx - mbx;
  const vy = mry - mby;
  const vLen = Math.hypot(vx, vy);
  if (vLen < 0.4) return false;

  const nvx = -vx / vLen;
  const nvy = -vy / vLen;

  if (typeof DOMMatrix !== 'undefined' && typeof pat.setTransform === 'function') {
    const m = new DOMMatrix([
      ux * texScaleU,
      uy * texScaleU,
      nvx * texScaleV,
      nvy * texScaleV,
      r0x,
      r0y,
    ]);
    pat.setTransform(m);
  }

  ctx.fillStyle = pat;
  ctx.beginPath();
  ctx.moveTo(b0x, b0y);
  ctx.lineTo(b1x, b1y);
  ctx.lineTo(r1x, r1y);
  ctx.lineTo(r0x, r0y);
  ctx.closePath();
  ctx.fill();
  return true;
}

/**
 * Configures a roof CanvasPattern with world offset & rotation angle (for pitched or polygon roofs).
 */
export function applyRoofMaterialPattern(
  ctx: CanvasRenderingContext2D,
  materialId: BuildingMaterialId,
  originX: number,
  originY: number,
  angleRad: number = 0,
  scaleX: number = 0.65,
  scaleY: number = 0.65
): CanvasPattern | null {
  const pat = getBuildingMaterialPattern(ctx, materialId);
  if (!pat) return null;

  if (typeof DOMMatrix !== 'undefined' && typeof pat.setTransform === 'function') {
    const cos = Math.cos(angleRad);
    const sin = Math.sin(angleRad);
    pat.setTransform(
      new DOMMatrix([
        cos * scaleX,
        sin * scaleX,
        -sin * scaleY,
        cos * scaleY,
        originX,
        originY,
      ])
    );
  }
  return pat;
}

/**
 * Convenience helper: fills a roof rectangle (x, y, w, h) with the chosen seamless material pattern.
 */
export function fillRoofMaterialRect(
  ctx: CanvasRenderingContext2D,
  materialId: RoofMaterialId,
  x: number,
  y: number,
  w: number,
  h: number,
  alpha: number = 0.78,
  angleRad: number = 0,
  scale: number = 0.68
): void {
  const pat = applyRoofMaterialPattern(ctx, materialId, x, y, angleRad, scale, scale);
  if (!pat) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
