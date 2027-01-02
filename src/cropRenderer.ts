/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// --- ULTRA-DETAILED PURE TOP-DOWN AGRICULTURAL CROP & SOIL ENGINE ---
// Renders realistic row-aligned field textures, tractor tramlines, headland borders,
// pylon work pads, and physically reactive top-down botanical crop models:
// - Sunflowers (heart-shaped veined leaves, leaning stem, dual-ring golden ray petals, seed disc)
// - Winter wheat & rye (dense drilled rows, wind waves, segmented ears with delicate awns)
// - Clover & alfalfa (swath bands, layered trefoils with V-chevrons, multi-floret blooms)
// - Plowed chernozem (sculpted furrow ridges, crumb clods, wet porosity sheen, turning headlands)
// Also spawns lightweight transient chaff/leaf/petal bursts when vehicles drive through standing crops.

import type { AgriculturalField, FieldRect } from './terrainElevation';
import { getFieldTramlineFactor } from './terrainElevation';
import type { GameWorld, Vehicle, Player } from './types';

export interface CropTrampleSample {
  crush: number;
  dirX: number;
  dirY: number;
  isWheel: boolean;
}

interface CropDebrisParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  size: number;
  age: number;
  maxAge: number;
  kind: 'chaff' | 'petal' | 'leaf' | 'clod';
}

interface CachedPylonPad {
  x: number;
  y: number;
  halfW: number;
  halfH: number;
}

export class CropRenderer {
  private static fieldPatterns = new Map<string, CanvasPattern>();
  private static debris: CropDebrisParticle[] = [];
  private static lastDebrisTimeSec = 0;
  private static readonly MAX_DEBRIS = 220;

  // Spatial cache for HV pylon pads inside fields (avoid scanning all 15k props every frame)
  private static pylonCacheKey = '';
  private static pylonPads: CachedPylonPad[] = [];

  private static prng(x: number, y: number, seed: number): number {
    const h = Math.imul(x ^ seed, 374761393) + Math.imul(y ^ (seed >> 1), 668265263);
    const h2 = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h2 ^ (h2 >>> 16)) >>> 0) / 4294967296;
  }

  public static getPylonPads(world: GameWorld): CachedPylonPad[] {
    const props = world.props;
    const key = `${props ? props.length : 0}`;
    if (this.pylonCacheKey === key) return this.pylonPads;
    this.pylonCacheKey = key;
    const pads: CachedPylonPad[] = [];
    if (props) {
      for (let i = 0; i < props.length; i++) {
        const p = props[i];
        if (p.type === 'power_pylon_hv') {
          pads.push({ x: p.x, y: p.y, halfW: 26, halfH: 26 });
        }
      }
    }
    this.pylonPads = pads;
    return pads;
  }

  public static isPointInsidePylonPad(world: GameWorld, px: number, py: number): boolean {
    const pads = this.getPylonPads(world);
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (Math.abs(px - p.x) <= p.halfW && Math.abs(py - p.y) <= p.halfH) {
        return true;
      }
    }
    return false;
  }

  /** Traces outer field rect minus any exclusion cutouts using evenodd fill rule. */
  public static traceFieldPath(ctx: CanvasRenderingContext2D, field: AgriculturalField): void {
    const b = field.bounds;
    ctx.beginPath();
    ctx.rect(b.x, b.y, b.width, b.height);
    if (field.exclusions) {
      for (let i = 0; i < field.exclusions.length; i++) {
        const ex = field.exclusions[i];
        ctx.rect(ex.x, ex.y, ex.width, ex.height);
      }
    }
  }

  private static fillRoundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.rect(x, y, w, h);
    }
    ctx.fill();
  }

  /** Adds a crisp pure top-down star crown of pointed ray petals as ONE closed subpath (no cubic Beziers). */
  private static addPetalCrown(
    path: Path2D,
    hx: number,
    hy: number,
    count: number,
    rotBase: number,
    rInner: number,
    rShoulder: number,
    rTip: number,
    shoulderHalfAng: number
  ): void {
    const step = (Math.PI * 2) / count;
    const valleyAng0 = rotBase - step * 0.5;
    path.moveTo(hx + Math.cos(valleyAng0) * rInner, hy + Math.sin(valleyAng0) * rInner);
    for (let i = 0; i < count; i++) {
      const a = rotBase + i * step;
      path.lineTo(hx + Math.cos(a - shoulderHalfAng) * rShoulder, hy + Math.sin(a - shoulderHalfAng) * rShoulder);
      path.lineTo(hx + Math.cos(a) * rTip, hy + Math.sin(a) * rTip);
      path.lineTo(hx + Math.cos(a + shoulderHalfAng) * rShoulder, hy + Math.sin(a + shoulderHalfAng) * rShoulder);
      const nextValley = a + step * 0.5;
      path.lineTo(hx + Math.cos(nextValley) * rInner, hy + Math.sin(nextValley) * rInner);
    }
    path.closePath();
  }

  /** Adds a pointed ovate botanical leaf polygon (1 closed subpath, zero cubic Beziers). */
  private static addLeafPoly(
    path: Path2D,
    cx: number,
    cy: number,
    len: number,
    wid: number,
    angle: number
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const nx = -sin * wid;
    const ny = cos * wid;
    const bx = cx - cos * len * 0.85;
    const by = cy - sin * len * 0.85;
    const tx = cx + cos * len;
    const ty = cy + sin * len;
    path.moveTo(bx, by);
    path.lineTo(cx - cos * len * 0.15 + nx, cy - sin * len * 0.15 + ny);
    path.lineTo(tx, ty);
    path.lineTo(cx - cos * len * 0.15 - nx, cy - sin * len * 0.15 - ny);
    path.closePath();
  }

  /** Adds a tapered diamond wheat ear / spikelet (1 closed subpath, zero cubic Beziers). */
  private static addWheatEarPoly(
    path: Path2D,
    cx: number,
    cy: number,
    halfLen: number,
    halfWid: number,
    angle: number
  ): void {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const nx = -sin * halfWid;
    const ny = cos * halfWid;
    path.moveTo(cx - cos * halfLen, cy - sin * halfLen);
    path.lineTo(cx + nx, cy + ny);
    path.lineTo(cx + cos * halfLen, cy + sin * halfLen);
    path.lineTo(cx - nx, cy - ny);
    path.closePath();
  }

  private static projectLocalBounds(
    ix: number,
    iy: number,
    iw: number,
    ih: number,
    cx: number,
    cy: number,
    angle: number
  ): { lx0: number; lx1: number; ly0: number; ly1: number } {
    const cosNeg = Math.cos(angle);
    const sinNeg = -Math.sin(angle);
    const xs = [ix - cx, ix + iw - cx];
    const ys = [iy - cy, iy + ih - cy];
    let lx0 = Infinity;
    let lx1 = -Infinity;
    let ly0 = Infinity;
    let ly1 = -Infinity;
    for (let xi = 0; xi < 2; xi++) {
      for (let yi = 0; yi < 2; yi++) {
        const dx = xs[xi];
        const dy = ys[yi];
        const lx = dx * cosNeg - dy * sinNeg;
        const ly = dx * sinNeg + dy * cosNeg;
        if (lx < lx0) lx0 = lx;
        if (lx > lx1) lx1 = lx;
        if (ly < ly0) ly0 = ly;
        if (ly > ly1) ly1 = ly;
      }
    }
    return { lx0, lx1, ly0, ly1 };
  }

  private static getOrCreatePattern(
    ctx: CanvasRenderingContext2D,
    key: string,
    drawFn: (pctx: CanvasRenderingContext2D, size: number) => void,
    size = 256
  ): CanvasPattern | null {
    if (typeof document === 'undefined') return null;
    const cached = this.fieldPatterns.get(key);
    if (cached) return cached;

    const scale = typeof DOMMatrix !== 'undefined' ? 2 : 1;
    const canvas = document.createElement('canvas');
    canvas.width = size * scale;
    canvas.height = size * scale;
    const pctx = canvas.getContext('2d');
    if (!pctx) return null;
    if (scale !== 1) pctx.scale(scale, scale);

    drawFn(pctx, size);

    const pat = ctx.createPattern(canvas, 'repeat');
    if (pat) {
      if (scale !== 1 && typeof pat.setTransform === 'function') {
        try {
          pat.setTransform(new DOMMatrix().scale(1 / scale, 1 / scale));
        } catch {
          // Ignore setTransform errors on legacy Canvas2D implementations
        }
      }
      this.fieldPatterns.set(key, pat);
    }
    return pat;
  }

  private static getPlowedPattern(
    ctx: CanvasRenderingContext2D,
    isWet: boolean,
    spacing: number
  ): CanvasPattern | null {
    const sp = Math.max(8, Math.min(16, Math.round(spacing)));
    const key = `plowed_v2_${isWet ? 'wet' : 'dry'}_${sp}`;
    return this.getOrCreatePattern(ctx, key, (pctx, size) => {
      // Base rich chernozem soil
      pctx.fillStyle = isWet ? '#1b120b' : '#302218';
      pctx.fillRect(0, 0, size, size);

      // Sculpted horizontal furrow ridges (rotated to field.furrowAngle when drawn)
      const count = Math.max(1, Math.round(size / sp));
      const actualSp = size / count;
      for (let i = 0; i < count; i++) {
        const y = i * actualSp;
        const grad = pctx.createLinearGradient(0, y, 0, y + actualSp);
        if (isWet) {
          grad.addColorStop(0.0, 'rgba(8, 5, 3, 0.72)');
          grad.addColorStop(0.28, 'rgba(20, 14, 9, 0.25)');
          grad.addColorStop(0.55, 'rgba(66, 48, 34, 0.42)');
          grad.addColorStop(0.75, 'rgba(78, 58, 42, 0.30)');
          grad.addColorStop(1.0, 'rgba(8, 5, 3, 0.72)');
        } else {
          grad.addColorStop(0.0, 'rgba(14, 9, 6, 0.62)');
          grad.addColorStop(0.28, 'rgba(32, 22, 14, 0.20)');
          grad.addColorStop(0.56, 'rgba(92, 68, 48, 0.44)');
          grad.addColorStop(0.76, 'rgba(104, 78, 56, 0.28)');
          grad.addColorStop(1.0, 'rgba(14, 9, 6, 0.62)');
        }
        pctx.fillStyle = grad;
        pctx.fillRect(0, y, size, actualSp + 0.5);

        // Subtle organic ridge wobble line
        pctx.strokeStyle = isWet ? 'rgba(96, 72, 52, 0.22)' : 'rgba(128, 98, 72, 0.28)';
        pctx.lineWidth = 0.9;
        pctx.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const wy = y + actualSp * 0.58 + (this.prng(x, i, 9011) - 0.5) * 1.4;
          if (x === 0) pctx.moveTo(x, wy);
          else pctx.lineTo(x, wy);
        }
        pctx.stroke();
      }

      // Scattered crumbled earth clods, stones & humus specks
      const darkClods = new Path2D();
      const lightClods = new Path2D();
      for (let i = 0; i < 650; i++) {
        const cx = this.prng(i, 11, 9101) * size;
        const cy = this.prng(i, 23, 9102) * size;
        const rx = 0.8 + this.prng(i, 37, 9103) * 1.9;
        const ry = 0.6 + this.prng(i, 53, 9104) * 1.3;
        const rot = this.prng(i, 71, 9105) * Math.PI;
        const target = i % 3 === 0 ? lightClods : darkClods;
        target.moveTo(cx + rx, cy);
        target.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
      }
      pctx.fillStyle = isWet ? 'rgba(6, 4, 2, 0.52)' : 'rgba(18, 12, 8, 0.44)';
      pctx.fill(darkClods);
      pctx.fillStyle = isWet ? 'rgba(84, 64, 46, 0.34)' : 'rgba(122, 92, 66, 0.38)';
      pctx.fill(lightClods);
    });
  }

  private static getWheatPattern(
    ctx: CanvasRenderingContext2D,
    isAutumn: boolean,
    isWet: boolean
  ): CanvasPattern | null {
    const key = `wheat_v2_${isAutumn ? 'aut' : 'sum'}_${isWet ? 'wet' : 'dry'}`;
    return this.getOrCreatePattern(ctx, key, (pctx, size) => {
      // Rich ripe golden-straw understory base
      pctx.fillStyle = isAutumn
        ? (isWet ? '#664a1c' : '#7a5923')
        : (isWet ? '#7d6124' : '#96752d');
      pctx.fillRect(0, 0, size, size);

      // Soft soil-shadow grain drill rows (spaced 12px vertically, rotated when drawn)
      const rows = 20;
      const sp = size / rows;
      for (let i = 0; i < rows; i++) {
        const y = i * sp;
        const grad = pctx.createLinearGradient(0, y, 0, y + sp);
        grad.addColorStop(0.0, isWet ? 'rgba(42, 30, 12, 0.46)' : 'rgba(62, 46, 18, 0.36)');
        grad.addColorStop(0.32, 'rgba(130, 102, 36, 0.08)');
        grad.addColorStop(0.58, isAutumn ? 'rgba(202, 152, 54, 0.34)' : 'rgba(228, 186, 78, 0.38)');
        grad.addColorStop(0.84, 'rgba(168, 132, 44, 0.16)');
        grad.addColorStop(1.0, isWet ? 'rgba(42, 30, 12, 0.46)' : 'rgba(62, 46, 18, 0.36)');
        pctx.fillStyle = grad;
        pctx.fillRect(0, y, size, sp + 0.5);
      }

      // Micro golden ear & straw texture carpet (seamless top-down stipple)
      const strawShadow = new Path2D();
      const strawGold = new Path2D();
      const strawBright = new Path2D();
      for (let i = 0; i < 1100; i++) {
        const bx = this.prng(i, 13, 9201) * size;
        const by = this.prng(i, 29, 9202) * size;
        const ang = (this.prng(i, 43, 9203) - 0.5) * 0.7;
        const len = 3.2 + this.prng(i, 59, 9204) * 3.8;
        const ex = bx + Math.cos(ang) * len;
        const ey = by + Math.sin(ang) * len;
        const target = i % 4 === 0 ? strawBright : i % 3 === 0 ? strawShadow : strawGold;
        target.moveTo(bx, by);
        target.lineTo(ex, ey);
      }
      pctx.lineCap = 'round';
      pctx.lineWidth = 1.6;
      pctx.strokeStyle = isWet ? 'rgba(72, 52, 18, 0.38)' : 'rgba(92, 68, 22, 0.32)';
      pctx.stroke(strawShadow);
      pctx.lineWidth = 1.35;
      pctx.strokeStyle = isAutumn ? 'rgba(196, 148, 52, 0.42)' : 'rgba(218, 176, 68, 0.46)';
      pctx.stroke(strawGold);
      pctx.lineWidth = 0.95;
      pctx.strokeStyle = isAutumn ? 'rgba(228, 188, 92, 0.36)' : 'rgba(252, 224, 122, 0.42)';
      pctx.stroke(strawBright);
    });
  }

  private static getSunflowerSoilPattern(
    ctx: CanvasRenderingContext2D,
    isWet: boolean
  ): CanvasPattern | null {
    const key = `sunflower_soil_v2_${isWet ? 'wet' : 'dry'}`;
    return this.getOrCreatePattern(ctx, key, (pctx, size) => {
      // Dark rich chernozem soil visible cleanly between cultivated sunflower rows
      pctx.fillStyle = isWet ? '#1d180e' : '#2d2518';
      pctx.fillRect(0, 0, size, size);

      // Cultivated rows every 21.3px (matches sunflower plant row grid spacing ~21-22px!)
      const rows = 12;
      const sp = size / rows;
      for (let i = 0; i < rows; i++) {
        const y = i * sp;
        const grad = pctx.createLinearGradient(0, y, 0, y + sp);
        // Dark inter-row bare soil -> mossy canopy shadow band -> sunlit green undergrowth along row center
        grad.addColorStop(0.0, isWet ? 'rgba(18, 13, 8, 0.72)' : 'rgba(38, 28, 18, 0.56)');
        grad.addColorStop(0.24, 'rgba(22, 46, 20, 0.45)');
        grad.addColorStop(0.50, isWet ? 'rgba(24, 62, 24, 0.78)' : 'rgba(34, 82, 32, 0.76)');
        grad.addColorStop(0.76, 'rgba(22, 46, 20, 0.45)');
        grad.addColorStop(1.0, isWet ? 'rgba(18, 13, 8, 0.72)' : 'rgba(38, 28, 18, 0.56)');
        pctx.fillStyle = grad;
        pctx.fillRect(0, y, size, sp + 0.5);
      }

      // Soil clods in the inter-row furrows
      const clodPath = new Path2D();
      for (let i = 0; i < 420; i++) {
        const cx = this.prng(i, 17, 9301) * size;
        const cy = this.prng(i, 31, 9302) * size;
        const r = 0.8 + this.prng(i, 47, 9303) * 1.4;
        clodPath.moveTo(cx + r, cy);
        clodPath.arc(cx, cy, r, 0, Math.PI * 2);
      }
      pctx.fillStyle = 'rgba(16, 11, 7, 0.35)';
      pctx.fill(clodPath);
    });
  }

  private static getCloverSwathPattern(
    ctx: CanvasRenderingContext2D,
    isWet: boolean,
    isAutumn: boolean
  ): CanvasPattern | null {
    const key = `clover_swath_v2_${isAutumn ? 'aut' : 'sum'}_${isWet ? 'wet' : 'dry'}`;
    return this.getOrCreatePattern(ctx, key, (pctx, size) => {
      pctx.fillStyle = isAutumn
        ? (isWet ? '#3b4a1e' : '#4a5c26')
        : (isWet ? '#1d4f2a' : '#256134');
      pctx.fillRect(0, 0, size, size);

      // Subtle alternating mower swath passes (64px wide bands)
      const bandW = 64;
      for (let i = 0; i < size / bandW; i++) {
        const y = i * bandW;
        if (i % 2 === 0) {
          pctx.fillStyle = isAutumn ? 'rgba(160, 146, 72, 0.14)' : 'rgba(92, 182, 92, 0.14)';
        } else {
          pctx.fillStyle = 'rgba(10, 32, 14, 0.14)';
        }
        pctx.fillRect(0, y, size, bandW);

        // Soft mower windrow rim
        pctx.fillStyle = 'rgba(18, 44, 20, 0.16)';
        pctx.fillRect(0, y, size, 3);
      }

      // Dense clover shamrock micro-texture
      const darkLeaf = new Path2D();
      const brightLeaf = new Path2D();
      for (let i = 0; i < 650; i++) {
        const cx = this.prng(i, 19, 9401) * size;
        const cy = this.prng(i, 41, 9402) * size;
        const r = 1.4 + this.prng(i, 61, 9403) * 1.4;
        const target = i % 2 === 0 ? brightLeaf : darkLeaf;
        target.moveTo(cx + r, cy);
        target.arc(cx, cy, r, 0, Math.PI * 2);
      }
      pctx.fillStyle = isAutumn ? 'rgba(54, 62, 22, 0.28)' : 'rgba(14, 48, 22, 0.28)';
      pctx.fill(darkLeaf);
      pctx.fillStyle = isAutumn ? 'rgba(132, 128, 52, 0.26)' : 'rgba(62, 148, 68, 0.26)';
      pctx.fill(brightLeaf);
    });
  }

  /**
   * Renders ultra-detailed rotated soil/crop base, tractor tramlines, headland border,
   * exclusion cutouts, and unplowed HV pylon pads inside the static ground chunk.
   */
  public static renderFieldStaticBase(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    field: AgriculturalField,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    isWet: boolean,
    season?: string,
    reliefPat?: CanvasPattern | null
  ): void {
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY)
    ) {
      return;
    }
    const b = field.bounds;
    const isWinter = season === 'winter';
    const isAutumn = season === 'autumn';
    const cx = b.x + b.width * 0.5;
    const cy = b.y + b.height * 0.5;
    const angle = field.furrowAngle || 0;
    const ix = Math.max(b.x, minX);
    const iy = Math.max(b.y, minY);
    const iw = Math.min(b.x + b.width, maxX) - ix;
    const ih = Math.min(b.y + b.height, maxY) - iy;
    if (iw <= 0 || ih <= 0) return;

    // 1. Clip to field minus any substation/infrastructure exclusion cutouts
    ctx.save();
    try {
      this.traceFieldPath(ctx, field);
      ctx.clip('evenodd');

      // Compute rotated bounding extent covering viewport slice cleanly
      const diag = Math.hypot(iw, ih) * 0.5 + 80;
      const sliceCx = ix + iw * 0.5;
      const sliceCy = iy + ih * 0.5;

      ctx.save();
      try {
        ctx.translate(cx, cy);
        ctx.rotate(angle);
        // Offset slice center into field-local rotated space
        const dx = sliceCx - cx;
        const dy = sliceCy - cy;
        const cosA = Math.cos(-angle);
        const sinA = Math.sin(-angle);
        const lcx = dx * cosA - dy * sinA;
        const lcy = dx * sinA + dy * cosA;

        if (field.type === 'plowed') {
          const pat = this.getPlowedPattern(ctx, isWet && !isWinter, field.furrowSpacing || 10);
          ctx.fillStyle = pat || (isWet ? '#1b120b' : '#302218');
          ctx.fillRect(lcx - diag, lcy - diag, diag * 2, diag * 2);
        } else if (field.type === 'wheat') {
          const pat = this.getWheatPattern(ctx, isAutumn, isWet && !isWinter);
          ctx.fillStyle = pat || '#8f702b';
          ctx.fillRect(lcx - diag, lcy - diag, diag * 2, diag * 2);
        } else if (field.type === 'sunflower') {
          const pat = this.getSunflowerSoilPattern(ctx, isWet && !isWinter);
          ctx.fillStyle = pat || '#2a381f';
          ctx.fillRect(lcx - diag, lcy - diag, diag * 2, diag * 2);
        } else if (field.type === 'clover') {
          const pat = this.getCloverSwathPattern(ctx, isWet && !isWinter, isAutumn);
          ctx.fillStyle = pat || '#245d32';
          ctx.fillRect(lcx - diag, lcy - diag, diag * 2, diag * 2);
        } else {
          // Pasture base
          ctx.fillStyle = isAutumn ? '#5b5628' : isWet ? '#204f2a' : '#2a6134';
          ctx.fillRect(lcx - diag, lcy - diag, diag * 2, diag * 2);
        }
      } finally {
        ctx.restore();
      }

      if (field.type === 'pasture' && reliefPat) {
        ctx.fillStyle = reliefPat;
        ctx.fillRect(ix, iy, iw, ih);
      }

      // 2. Large-scale organic moisture/ripening mottling (breaks up any tile repetition!)
      if (!isWinter) {
        const patchSeed = field.id.length * 131 + Math.floor(b.x * 0.01);
        const numPatches = Math.min(24, Math.max(6, Math.floor((b.width * b.height) / 280000)));
        for (let i = 0; i < numPatches; i++) {
          const px = b.x + this.prng(patchSeed + i, 17, 9501) * b.width;
          const py = b.y + this.prng(patchSeed + i, 37, 9502) * b.height;
          const rad = 110 + this.prng(patchSeed + i, 53, 9503) * 190;
          if (px + rad < ix || px - rad > ix + iw || py + rad < iy || py - rad > iy + ih) continue;

          const g = ctx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
          if (field.type === 'wheat') {
            if (i % 2 === 0) {
              g.addColorStop(0, isAutumn ? 'rgba(214, 162, 58, 0.24)' : 'rgba(242, 202, 84, 0.22)');
            } else {
              g.addColorStop(0, 'rgba(92, 68, 24, 0.20)');
            }
          } else if (field.type === 'plowed') {
            g.addColorStop(0, i % 2 === 0 ? 'rgba(10, 6, 3, 0.28)' : 'rgba(110, 82, 56, 0.18)');
          } else if (field.type === 'sunflower') {
            g.addColorStop(0, i % 2 === 0 ? 'rgba(234, 179, 8, 0.14)' : 'rgba(10, 28, 12, 0.24)');
          } else {
            g.addColorStop(0, i % 2 === 0 ? 'rgba(84, 172, 74, 0.18)' : 'rgba(12, 38, 18, 0.20)');
          }
          g.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(px, py, rad, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 3. Distant macro canopy baked into the static chunk for sunflowers (crisp rows at any zoom, zero per-frame cost!)
      if (field.type === 'sunflower' && !isWinter) {
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        const { lx0, lx1, ly0, ly1 } = this.projectLocalBounds(ix, iy, iw, ih, cx, cy, angle);
        const baseRowSp = 22;
        const baseColSp = 20;
        const estCols = Math.ceil((lx1 - lx0 + 40) / baseColSp);
        const estRows = Math.ceil((ly1 - ly0 + 40) / baseRowSp);
        const stride = estCols * estRows > 6500 ? Math.ceil(Math.sqrt((estCols * estRows) / 6500)) : 1;
        const rowSp = baseRowSp * stride;
        const colSp = baseColSp * stride;

        const foliageDots = new Path2D();
        const petalDots = new Path2D();
        const discDots = new Path2D();
        const headland = Math.max(22, (field.borderBermWidth || 14) + 14);
        const sRow0 = Math.floor((ly0 - 20) / rowSp);
        const sRow1 = Math.ceil((ly1 + 20) / rowSp);
        const sCol0 = Math.floor((lx0 - 20) / colSp);
        const sCol1 = Math.ceil((lx1 + 20) / colSp);
        let hasDots = false;

        for (let r = sRow0; r <= sRow1; r++) {
          const ly = r * rowSp;
          for (let c = sCol0; c <= sCol1; c++) {
            const jx = (this.prng(c, r, 9601) - 0.5) * 4.2 * stride;
            const jy = (this.prng(c, r, 9602) - 0.5) * 3.2 * stride;
            const lx = c * colSp + jx;
            const lyJ = ly + jy;
            const wx = cx + lx * cosA - lyJ * sinA;
            const wy = cy + lx * sinA + lyJ * cosA;
            if (wx < ix - 16 || wx > ix + iw + 16 || wy < iy - 16 || wy > iy + ih + 16) continue;
            if (Math.min(wx - b.x, b.x + b.width - wx, wy - b.y, b.y + b.height - wy) < headland) continue;
            if (getFieldTramlineFactor(field, wx, wy) > 0.35) continue;

            hasDots = true;
            const hr = (4.8 + this.prng(c, r, 9603) * 1.4) * Math.min(1.8, 0.9 + 0.1 * stride);
            const fr = hr * 1.6;
            const rot = this.prng(c, r, 9604) * Math.PI * 2;
            foliageDots.moveTo(wx + fr, wy);
            foliageDots.arc(wx, wy, fr, 0, Math.PI * 2);
            this.addPetalCrown(petalDots, wx, wy, 8, rot, hr * 0.62, hr * 0.95, hr * 1.24, 0.24);
            const dr = hr * 0.48;
            discDots.moveTo(wx + dr, wy);
            discDots.arc(wx, wy, dr, 0, Math.PI * 2);
          }
        }
        if (hasDots) {
          ctx.fillStyle = isAutumn ? '#364d24' : '#1b4b22';
          ctx.fill(foliageDots);
          ctx.fillStyle = isAutumn ? '#c49622' : '#f2be1a';
          ctx.fill(petalDots);
          ctx.fillStyle = '#3b2410';
          ctx.fill(discDots);
        }
      }

      // 4. Dual Tractor/Sprayer Tramlines (технологическая колея) matching getFieldTramlineFactor
      if (field.hasTramlines && field.tramlineSpacing && field.tramlineSpacing >= 40) {
        const headland = Math.max(22, (field.borderBermWidth || 14) + 18);
        ctx.save();
        try {
          ctx.beginPath();
          ctx.rect(b.x + headland, b.y + headland, Math.max(0, b.width - headland * 2), Math.max(0, b.height - headland * 2));
          ctx.clip();

          ctx.translate(cx, cy);
          ctx.rotate(angle);
          const spacing = field.tramlineSpacing;
          const halfSpan = Math.hypot(b.width, b.height) * 0.55;
          const kMin = Math.floor(-halfSpan / spacing) - 1;
          const kMax = Math.ceil(halfSpan / spacing) + 1;

          const trackColor = isWinter
            ? 'rgba(148, 163, 184, 0.35)'
            : field.type === 'wheat'
              ? (isWet ? 'rgba(54, 38, 22, 0.72)' : 'rgba(84, 62, 34, 0.62)')
              : (isWet ? 'rgba(26, 18, 10, 0.74)' : 'rgba(52, 38, 24, 0.62)');

          const treadColor = isWinter
            ? 'rgba(100, 116, 139, 0.25)'
            : 'rgba(26, 16, 8, 0.42)';

          for (let k = kMin; k <= kMax; k++) {
            const yCenter = (k + 0.5) * spacing;
            const ruts = [yCenter - 13, yCenter + 13];
            for (let rIdx = 0; rIdx < 2; rIdx++) {
              const ry = ruts[rIdx];
              ctx.fillStyle = trackColor;
              ctx.fillRect(-halfSpan, ry - 4.8, halfSpan * 2, 9.6);
              ctx.fillStyle = treadColor;
              ctx.fillRect(-halfSpan, ry - 2.0, halfSpan * 2, 4.0);
            }
          }
        } finally {
          ctx.restore();
        }
      }

      // 5. Inner Headland Strip (поворотная полоса / обкоска по краю поля)
      const headlandW = Math.max(20, (field.borderBermWidth || 14) + 12);
      const innerW = b.width - headlandW * 0.64;
      const innerH = b.height - headlandW * 0.64;
      if (innerW > 0 && innerH > 0) {
        ctx.strokeStyle =
          field.type === 'plowed'
            ? (isWet ? 'rgba(20, 13, 8, 0.55)' : 'rgba(46, 33, 22, 0.42)')
            : field.type === 'wheat'
              ? 'rgba(116, 92, 42, 0.42)'
              : 'rgba(34, 58, 28, 0.36)';
        ctx.lineWidth = headlandW;
        ctx.strokeRect(b.x + headlandW * 0.32, b.y + headlandW * 0.32, innerW, innerH);
      }

      // 6. Unplowed Grass/Gravel Work Pads Around Any HV Power Pylons Inside This Field
      const pads = this.getPylonPads(world);
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p.x + p.halfW < ix || p.x - p.halfW > ix + iw || p.y + p.halfH < iy || p.y - p.halfH > iy + ih) continue;
        ctx.fillStyle = isWinter ? '#cbd5e1' : isWet ? '#3b4a2c' : '#4f5f3a';
        this.fillRoundRect(ctx, p.x - p.halfW, p.y - p.halfH, p.halfW * 2, p.halfH * 2, 10);
        ctx.fillStyle = isWinter ? '#94a3b8' : isWet ? '#475569' : '#64748b';
        this.fillRoundRect(ctx, p.x - 14, p.y - 14, 28, 28, 4);
      }

      if (isWinter) {
        ctx.fillStyle = 'rgba(241, 245, 249, 0.62)';
        ctx.fillRect(ix, iy, iw, ih);
      }
    } finally {
      ctx.restore();
    }

    // 7. Soft Natural Perimeter Berm & Ditch (outer border + exclusion cutouts)
    this.renderPerimeterBerm(ctx, field, minX, minY, maxX, maxY, isWinter);
  }

  private static renderPerimeterBerm(
    ctx: CanvasRenderingContext2D,
    field: AgriculturalField,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    isWinter: boolean
  ): void {
    const b = field.bounds;
    const bermW = field.borderBermWidth || 14;
    if (
      b.x + b.width + bermW < minX ||
      b.x - bermW > maxX ||
      b.y + b.height + bermW < minY ||
      b.y - bermW > maxY
    ) {
      return;
    }

    const strokeRectBerm = (r: FieldRect, isCutout: boolean) => {
      if (r.width <= 0 || r.height <= 0) return;
      ctx.save();
      try {
        ctx.lineJoin = 'round';
        // Outer grassy/steppe blend fringe
        ctx.strokeStyle = isWinter ? 'rgba(186, 200, 214, 0.50)' : 'rgba(54, 78, 36, 0.44)';
        ctx.lineWidth = bermW + (isCutout ? 10 : 8);
        ctx.strokeRect(r.x, r.y, r.width, r.height);
        // Mid earthy ditch rim
        ctx.strokeStyle = isWinter ? 'rgba(148, 163, 184, 0.40)' : 'rgba(42, 34, 22, 0.46)';
        ctx.lineWidth = Math.max(4, bermW * 0.55);
        ctx.strokeRect(r.x, r.y, r.width, r.height);
        // Crisp sunlit edge bevel
        const bw = r.width + (isCutout ? 4 : -4);
        const bh = r.height + (isCutout ? 4 : -4);
        if (bw > 0 && bh > 0) {
          ctx.strokeStyle = isWinter ? 'rgba(241, 245, 249, 0.55)' : 'rgba(104, 128, 66, 0.30)';
          ctx.lineWidth = 2.5;
          ctx.strokeRect(r.x + (isCutout ? -2 : 2), r.y + (isCutout ? -2 : 2), bw, bh);
        }
      } finally {
        ctx.restore();
      }
    };

    strokeRectBerm(b, false);
    if (field.exclusions) {
      for (let i = 0; i < field.exclusions.length; i++) {
        strokeRectBerm(field.exclusions[i], true);
      }
    }
  }

  /** Renders volumetric cylindrical top-down round hay bales with coiled spiral end caps & twine. */
  public static renderVolumetricHayBale(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    isWinter: boolean
  ): void {
    ctx.save();
    try {
      ctx.translate(x, y);
      ctx.rotate(angle);

      const baleL = 24;
      const baleW = 16;
      const hw = baleW * 0.5;
      const hl = baleL * 0.5;

      // Grounded NW->SE directional drop shadow
      ctx.fillStyle = 'rgba(14, 18, 10, 0.42)';
      ctx.beginPath();
      ctx.ellipse(3.5, 4.5, hl + 2, hw + 1.5, 0.08, 0, Math.PI * 2);
      ctx.fill();

      // Scattered loose straw wisps underneath the bale
      ctx.strokeStyle = 'rgba(217, 174, 62, 0.55)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const sa = i * 1.05 + 0.3;
        const sx = Math.cos(sa) * hl * 0.85;
        const sy = Math.sin(sa) * hw * 0.95;
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + Math.cos(sa + 0.2) * 4.5, sy + Math.sin(sa + 0.2) * 4.5);
      }
      ctx.stroke();

      // Cylindrical curved straw roll body gradient
      const bodyGrad = ctx.createLinearGradient(0, -hw, 0, hw);
      bodyGrad.addColorStop(0.0, '#fef08a');
      bodyGrad.addColorStop(0.28, '#eab308');
      bodyGrad.addColorStop(0.68, '#b45309');
      bodyGrad.addColorStop(1.0, '#713f12');
      ctx.fillStyle = bodyGrad;
      this.fillRoundRect(ctx, -hl, -hw, baleL, baleW, 2.5);

      // Longitudinal wrapped straw texture lines
      ctx.strokeStyle = 'rgba(120, 53, 15, 0.36)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let i = -2; i <= 2; i++) {
        const ly = i * 2.7;
        ctx.moveTo(-hl + 2, ly);
        ctx.lineTo(hl - 2, ly);
      }
      ctx.stroke();

      // Tight spiral coiled end face
      ctx.fillStyle = '#a16207';
      ctx.beginPath();
      ctx.ellipse(hl, 0, 3.6, hw, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let t = 0.3; t < 11.5; t += 0.45) {
        const rx = (t / 12) * 2.9;
        const ry = (t / 12) * (hw - 1.0);
        const px = hl + Math.cos(t) * rx;
        const py = Math.sin(t) * ry;
        if (t === 0.3) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      // Baler twine / netting straps
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.78)';
      ctx.lineWidth = 1.05;
      ctx.beginPath();
      ctx.moveTo(-hl * 0.55, -hw);
      ctx.lineTo(-hl * 0.55, hw);
      ctx.moveTo(0, -hw);
      ctx.lineTo(0, hw);
      ctx.moveTo(hl * 0.52, -hw);
      ctx.lineTo(hl * 0.52, hw);
      ctx.stroke();

      if (isWinter) {
        ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
        this.fillRoundRect(ctx, -hl - 0.5, -hw - 1.5, baleL + 1, 5.5, 2.5);
      }
    } finally {
      ctx.restore();
    }
  }

  /**
   * Renders ultra-detailed pure top-down dynamic crop plants (row-aligned sunflowers with
   * veined leaves & seed discs, wheat sheaves with segmented ears & awns, layered clover
   * canopies with V-chevrons & floret blooms, and plowed soil clods) with real-time wind waves,
   * mechanical vehicle parting, persistent tire crushing, and transient debris bursts.
   */
  public static renderDynamicFieldCrops(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    field: AgriculturalField,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    cameraZoom: number,
    nowSec: number,
    wCos: number,
    wSin: number,
    baseWindPower: number,
    waveSpeed: number,
    season: string,
    isWet: boolean,
    player: Player | undefined,
    activeVehicles: { x: number; y: number; maxR: number; maxRSq: number; speed: number; vx: number; vy: number }[],
    getTrample: (wx: number, wy: number) => CropTrampleSample | undefined,
    isBlockedAt: (wx: number, wy: number) => boolean
  ): void {
    if (
      !Number.isFinite(minX) ||
      !Number.isFinite(minY) ||
      !Number.isFinite(maxX) ||
      !Number.isFinite(maxY) ||
      !Number.isFinite(cameraZoom) ||
      cameraZoom <= 0
    ) {
      return;
    }
    const b = field.bounds;
    if (b.x + b.width < minX || b.x > maxX || b.y + b.height < minY || b.y > maxY) return;
    if (season === 'winter') return;

    const ix = Math.max(b.x, minX);
    const iy = Math.max(b.y, minY);
    const iw = Math.min(b.x + b.width, maxX) - ix;
    const ih = Math.min(b.y + b.height, maxY) - iy;
    if (iw <= 0 || ih <= 0) return;

    const isAutumn = season === 'autumn';
    const isClose = cameraZoom >= 1.35;
    const isMid = cameraZoom >= 0.85;
    const cx = b.x + b.width * 0.5;
    const cy = b.y + b.height * 0.5;
    const angle = field.furrowAngle || 0;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const headland = Math.max(20, (field.borderBermWidth || 14) + 12);

    const { lx0, lx1, ly0, ly1 } = this.projectLocalBounds(ix, iy, iw, ih, cx, cy, angle);

    const excl = field.exclusions;
    const pads = this.getPylonPads(world);
    const isInsideCutout = (wx: number, wy: number): boolean => {
      if (excl) {
        for (let i = 0; i < excl.length; i++) {
          const ex = excl[i];
          if (wx >= ex.x - 4 && wx <= ex.x + ex.width + 4 && wy >= ex.y - 4 && wy <= ex.y + ex.height + 4) {
            return true;
          }
        }
      }
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (Math.abs(wx - p.x) <= p.halfW + 3 && Math.abs(wy - p.y) <= p.halfH + 3) {
          return true;
        }
      }
      return false;
    };

    const spawnVehicleDebris = (wx: number, wy: number, vx: number, vy: number, kind: CropDebrisParticle['kind']) => {
      if (this.debris.length >= this.MAX_DEBRIS) return;
      const ang = Math.atan2(vy, vx) + (Math.random() - 0.5) * 1.9;
      const spd = 22 + Math.random() * 58;
      this.debris.push({
        x: wx + (Math.random() - 0.5) * 10,
        y: wy + (Math.random() - 0.5) * 10,
        vx: Math.cos(ang) * spd + wCos * 14,
        vy: Math.sin(ang) * spd + wSin * 14,
        angle: Math.random() * Math.PI * 2,
        vAngle: (Math.random() - 0.5) * 9,
        size: kind === 'petal' ? 2.6 + Math.random() * 1.6 : kind === 'leaf' ? 3.2 + Math.random() * 1.8 : 2.2 + Math.random() * 1.8,
        age: 0,
        maxAge: 0.55 + Math.random() * 0.65,
        kind,
      });
    };

    // Helper: keeps dynamic loops strictly bounded regardless of viewport size or monitor DPI
    const computeStridedGrid = (baseRowSp: number, baseColSp: number, margin: number, maxCells: number) => {
      const estRows = Math.max(1, Math.ceil((ly1 - ly0 + margin * 2) / baseRowSp));
      const estCols = Math.max(1, Math.ceil((lx1 - lx0 + margin * 2) / baseColSp));
      const total = estRows * estCols;
      const stride = total > maxCells ? Math.ceil(Math.sqrt(total / maxCells)) : 1;
      const rowSp = baseRowSp * stride;
      const colSp = baseColSp * stride;
      return {
        stride,
        rowSp,
        colSp,
        r0: Math.floor((ly0 - margin) / rowSp),
        r1: Math.ceil((ly1 + margin) / rowSp),
        c0: Math.floor((lx0 - margin) / colSp),
        c1: Math.ceil((lx1 + margin) / colSp),
      };
    };

    // --- A. ULTRA-DETAILED PURE TOP-DOWN SUNFLOWERS (Подсолнухи в рядах) ---
    if (field.type === 'sunflower') {
      // Below 0.85x zoom the static chunk already draws the crisp row-aligned sunflower canopy,
      // so skip thousands of sub-pixel dynamic crowns to protect GPU/Skia frame stability.
      if (!isMid) {
        // Still allow moving vehicles to kick up petals/leaves and part the static canopy lightly.
        for (let vIdx = 0; vIdx < activeVehicles.length; vIdx++) {
          const v = activeVehicles[vIdx];
          if (v.speed <= 16) continue;
          if (v.x < ix || v.x > ix + iw || v.y < iy || v.y > iy + ih) continue;
          if (isInsideCutout(v.x, v.y) || isBlockedAt(v.x, v.y)) continue;
          if (Math.random() < 0.4) {
            spawnVehicleDebris(v.x, v.y, v.vx, v.vy, Math.random() < 0.55 ? 'petal' : 'leaf');
          }
        }
        return;
      }

      const grid = computeStridedGrid(22, 20, 20, isClose ? 1600 : 1800);
      const { rowSp, colSp, r0, r1, c0, c1, stride } = grid;
      // Scale up slightly only when stride > 1 so oversized viewports never expose gaps
      const cellScaleBoost = stride > 1 ? 1.15 : 1.0;

      const shadowPath = new Path2D();
      const darkLeafPath = new Path2D();
      const midLeafPath = new Path2D();
      const veinPath = new Path2D();
      const stemPath = new Path2D();
      const outerPetalPath = new Path2D();
      const innerPetalPath = new Path2D();
      const rimDiscPath = new Path2D();
      const seedDiscPath = new Path2D();
      const coreDiscPath = new Path2D();
      const brokenBackingPath = new Path2D();
      let hasAny = false;
      let hasStem = false;
      let hasBroken = false;
      let hasVeins = false;

      for (let r = r0; r <= r1; r++) {
        const rowLy = r * rowSp;
        for (let c = c0; c <= c1; c++) {
          const jx = (this.prng(c, r, 9601) - 0.5) * 4.2;
          const jy = (this.prng(c, r, 9602) - 0.5) * 3.2;
          const lx = c * colSp + jx;
          const ly = rowLy + jy;
          const wx = cx + lx * cosA - ly * sinA;
          const wy = cy + lx * sinA + ly * cosA;

          if (wx < ix - 16 || wx > ix + iw + 16 || wy < iy - 16 || wy > iy + ih + 16) continue;
          if (Math.min(wx - b.x, b.x + b.width - wx, wy - b.y, b.y + b.height - wy) < headland) continue;
          if (isInsideCutout(wx, wy)) continue;
          if (getFieldTramlineFactor(field, wx, wy) > 0.35) continue;
          if (isBlockedAt(wx, wy)) continue;

          hasAny = true;
          const trample = getTrample(wx, wy);
          const crush = trample ? trample.crush : 0;

          // Real-time vehicle & player parting + debris kick-up
          let pushX = 0;
          let pushY = 0;
          for (let vIdx = 0; vIdx < activeVehicles.length; vIdx++) {
            const v = activeVehicles[vIdx];
            const dx = wx - v.x;
            const dy = wy - v.y;
            const dSq = dx * dx + dy * dy;
            if (dSq > v.maxRSq) continue;
            const d = Math.sqrt(dSq) || 1;
            const factor = Math.max(0, 1 - d / v.maxR);
            pushX += (dx / d) * factor * 9.5;
            pushY += (dy / d) * factor * 9.5;
            if (v.speed > 14 && factor > 0.45 && crush < 0.72 && Math.random() < 0.14) {
              spawnVehicleDebris(wx, wy, v.vx, v.vy, Math.random() < 0.55 ? 'petal' : 'leaf');
            }
          }
          if (player && !player.isInVehicle && !player.isInsideBuilding) {
            const dx = wx - player.x;
            const dy = wy - player.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < 256 && dSq > 0.1) {
              const d = Math.sqrt(dSq);
              const pf = (1 - d / 16) * 5.2;
              pushX += (dx / d) * pf;
              pushY += (dy / d) * pf;
            }
          }

          // Wind wave
          const uWind = wx * wCos + wy * wSin;
          const vWind = -wx * wSin + wy * wCos;
          const wave = 0.5 + 0.5 * Math.sin(uWind * 0.009 - nowSec * waveSpeed * 0.8 + Math.sin(vWind * 0.007) * 1.4);
          const swayMag = baseWindPower * (0.45 + wave * 0.65) * (1 - crush * 0.85);

          let headDx = wCos * swayMag * 3.8 + pushX;
          let headDy = wSin * swayMag * 3.8 + pushY;
          if (trample && crush > 0.22) {
            headDx = headDx * (1 - crush) + trample.dirX * crush * 8.5;
            headDy = headDy * (1 - crush) + trample.dirY * crush * 8.5;
          }

          const sc = (0.88 + this.prng(c, r, 9603) * 0.28) * cellScaleBoost;
          const rotBase = this.prng(c, r, 9604) * Math.PI * 2;
          const hx = wx + headDx;
          const hy = wy + headDy;

          // 1. Directional ground shadow
          const shR = (crush > 0.45 ? 6.4 : 8.0) * sc;
          shadowPath.moveTo(wx + 3.6 + shR, wy + 4.2);
          shadowPath.arc(wx + 3.6, wy + 4.2, shR, 0, Math.PI * 2);

          // 2. Heart-shaped broad leaf rosette (pointed leaf polygons, 1 subpath each, zero Beziers)
          const leafCount = isClose ? 5 : 4;
          for (let l = 0; l < leafCount; l++) {
            const lang = rotBase + (l * Math.PI * 2) / leafCount + (l % 2) * 0.22;
            const lDist = (4.9 + (l % 2) * 1.5) * sc;
            const lLen = (5.4 + (l % 2) * 1.0) * sc;
            const lWid = (3.1 + (l % 2) * 0.5) * sc;
            const lcx = wx + headDx * 0.28 + Math.cos(lang) * lDist;
            const lcy = wy + headDy * 0.28 + Math.sin(lang) * lDist;
            this.addLeafPoly(l % 2 === 0 ? midLeafPath : darkLeafPath, lcx, lcy, lLen, lWid, lang);

            if (isClose && l % 2 === 0) {
              hasVeins = true;
              veinPath.moveTo(wx + headDx * 0.2 + Math.cos(lang) * 1.8, wy + headDy * 0.2 + Math.sin(lang) * 1.8);
              veinPath.lineTo(lcx + Math.cos(lang) * lLen * 0.65, lcy + Math.sin(lang) * lLen * 0.65);
            }
          }

          // 3. Stalk connecting base to bent head
          if (Math.hypot(headDx, headDy) > 1.6) {
            hasStem = true;
            stemPath.moveTo(wx, wy);
            stemPath.lineTo(hx, hy);
          }

          if (crush > 0.68) {
            // Broken/bent sunflower head lying askew showing green calyx backing + bent yellow rim
            hasBroken = true;
            const bAng = Math.atan2(headDy, headDx);
            this.addLeafPoly(brokenBackingPath, hx, hy, 5.2 * sc, 3.8 * sc, bAng);
            this.addLeafPoly(
              outerPetalPath,
              hx + Math.cos(bAng) * 3.8 * sc,
              hy + Math.sin(bAng) * 3.8 * sc,
              3.0 * sc,
              2.2 * sc,
              bAng
            );
            continue;
          }

          // 4. Dual-ring golden ray petal crowns (ONE subpath per crown instead of 12-20 ellipses!)
          const outerCount = isClose ? 12 : 9;
          this.addPetalCrown(
            outerPetalPath,
            hx,
            hy,
            outerCount,
            rotBase,
            3.1 * sc,
            5.4 * sc,
            7.45 * sc,
            0.14
          );

          if (isClose) {
            this.addPetalCrown(
              innerPetalPath,
              hx,
              hy,
              8,
              rotBase + 0.39,
              2.8 * sc,
              4.4 * sc,
              5.9 * sc,
              0.16
            );
          }

          // 5. Layered sunflower seed head disc (outer amber ring -> dark seed bed -> immature core)
          const rimR = 3.5 * sc;
          rimDiscPath.moveTo(hx + rimR, hy);
          rimDiscPath.arc(hx, hy, rimR, 0, Math.PI * 2);
          const seedR = 2.8 * sc;
          seedDiscPath.moveTo(hx + seedR, hy);
          seedDiscPath.arc(hx, hy, seedR, 0, Math.PI * 2);
          if (isClose) {
            const coreR = 1.25 * sc;
            coreDiscPath.moveTo(hx + coreR, hy);
            coreDiscPath.arc(hx, hy, coreR, 0, Math.PI * 2);
          }
        }
      }

      if (!hasAny) return;

      // Batched GPU fills for all sunflowers on screen
      ctx.fillStyle = isWet ? 'rgba(8, 18, 6, 0.42)' : 'rgba(12, 24, 10, 0.34)';
      ctx.fill(shadowPath);
      ctx.fillStyle = isAutumn ? '#263a18' : isWet ? '#113819' : '#16451e';
      ctx.fill(darkLeafPath);
      ctx.fillStyle = isAutumn ? '#3d5824' : isWet ? '#1e5826' : '#266b2e';
      ctx.fill(midLeafPath);
      if (hasVeins) {
        ctx.strokeStyle = 'rgba(134, 198, 108, 0.42)';
        ctx.lineWidth = 0.7;
        ctx.stroke(veinPath);
      }
      if (hasStem) {
        ctx.strokeStyle = '#2d5a27';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.stroke(stemPath);
      }
      if (hasBroken) {
        ctx.fillStyle = '#2d5a27';
        ctx.fill(brokenBackingPath);
      }
      ctx.fillStyle = isAutumn ? '#d9910e' : '#eab308';
      ctx.fill(outerPetalPath);
      if (isClose) {
        ctx.fillStyle = isAutumn ? '#f5b82e' : '#fef08a';
        ctx.fill(innerPetalPath);
      }
      ctx.fillStyle = '#92400e';
      ctx.fill(rimDiscPath);
      ctx.fillStyle = '#1f140d';
      ctx.fill(seedDiscPath);
      if (isClose) {
        ctx.fillStyle = '#4d4120';
        ctx.fill(coreDiscPath);
      }
      return;
    }

    // --- B. ULTRA-DETAILED ROW-ALIGNED WHEAT / RYE SHEAVES (Пшеница и рожь) ---
    if (field.type === 'wheat') {
      // Far view (< 0.85x): static 2x DPR wheat drill-row texture + lightweight shimmering wind-wave crests
      if (!isMid) {
        const waveGrid = computeStridedGrid(44, 52, 24, 900);
        const crestPath = new Path2D();
        let hasCrest = false;
        for (let r = waveGrid.r0; r <= waveGrid.r1; r++) {
          const ly = r * waveGrid.rowSp;
          for (let c = waveGrid.c0; c <= waveGrid.c1; c++) {
            const lx = c * waveGrid.colSp + (this.prng(c, r, 9701) - 0.5) * 18;
            const wx = cx + lx * cosA - ly * sinA;
            const wy = cy + lx * sinA + ly * cosA;
            if (wx < ix || wx > ix + iw || wy < iy || wy > iy + ih) continue;
            if (Math.min(wx - b.x, b.x + b.width - wx, wy - b.y, b.y + b.height - wy) < headland) continue;
            if (isInsideCutout(wx, wy)) continue;
            const uWind = wx * wCos + wy * wSin;
            const vWind = -wx * wSin + wy * wCos;
            const waveSin = Math.sin(uWind * 0.01 - nowSec * waveSpeed + Math.sin(vWind * 0.008) * 1.45);
            if (waveSin > 0.25) {
              hasCrest = true;
              const len = 14 + waveSin * 12;
              crestPath.moveTo(wx - wCos * len * 0.4, wy - wSin * len * 0.4);
              crestPath.lineTo(wx + wCos * len * 0.6, wy + wSin * len * 0.6);
            }
          }
        }
        if (hasCrest) {
          ctx.strokeStyle = isAutumn ? 'rgba(232, 188, 86, 0.28)' : 'rgba(252, 224, 122, 0.30)';
          ctx.lineWidth = 2.6;
          ctx.lineCap = 'round';
          ctx.stroke(crestPath);
        }
        // Moving vehicles still kick up chaff
        for (let vIdx = 0; vIdx < activeVehicles.length; vIdx++) {
          const v = activeVehicles[vIdx];
          if (v.speed <= 14) continue;
          if (v.x < ix || v.x > ix + iw || v.y < iy || v.y > iy + ih) continue;
          if (isInsideCutout(v.x, v.y) || isBlockedAt(v.x, v.y)) continue;
          if (Math.random() < 0.45) spawnVehicleDebris(v.x, v.y, v.vx, v.vy, 'chaff');
        }
        return;
      }

      const grid = computeStridedGrid(isClose ? 18 : 24, isClose ? 20 : 26, 16, isClose ? 1800 : 2000);
      const { rowSp, colSp, r0, r1, c0, c1 } = grid;

      const shadePath = new Path2D();
      const culmPath = new Path2D();
      const earBasePath = new Path2D();
      const earHighlightPath = new Path2D();
      const awnPath = new Path2D();
      const crushedPath = new Path2D();
      const cornflowerPath = new Path2D();
      const poppyPath = new Path2D();
      const eyePath = new Path2D();
      let hasAny = false;
      let hasCrushed = false;
      let hasWeeds = false;
      let hasAwns = false;

      for (let r = r0; r <= r1; r++) {
        const rowLy = r * rowSp;
        for (let c = c0; c <= c1; c++) {
          const jx = (this.prng(c, r, 9701) - 0.5) * 6.5;
          const jy = (this.prng(c, r, 9702) - 0.5) * 3.0;
          const lx = c * colSp + jx;
          const ly = rowLy + jy;
          const wx = cx + lx * cosA - ly * sinA;
          const wy = cy + lx * sinA + ly * cosA;

          if (wx < ix - 14 || wx > ix + iw + 14 || wy < iy - 14 || wy > iy + ih + 14) continue;
          if (Math.min(wx - b.x, b.x + b.width - wx, wy - b.y, b.y + b.height - wy) < headland * 0.8) continue;
          if (isInsideCutout(wx, wy)) continue;
          if (getFieldTramlineFactor(field, wx, wy) > 0.35) continue;
          if (isBlockedAt(wx, wy)) continue;

          hasAny = true;
          const trample = getTrample(wx, wy);
          const crush = trample ? trample.crush : 0;

          let pushX = 0;
          let pushY = 0;
          for (let vIdx = 0; vIdx < activeVehicles.length; vIdx++) {
            const v = activeVehicles[vIdx];
            const dx = wx - v.x;
            const dy = wy - v.y;
            const dSq = dx * dx + dy * dy;
            if (dSq > v.maxRSq) continue;
            const d = Math.sqrt(dSq) || 1;
            const factor = Math.max(0, 1 - d / v.maxR);
            pushX += (dx / d) * factor * 7.8;
            pushY += (dy / d) * factor * 7.8;
            if (v.speed > 12 && factor > 0.45 && crush < 0.72 && Math.random() < 0.16) {
              spawnVehicleDebris(wx, wy, v.vx, v.vy, 'chaff');
            }
          }
          if (player && !player.isInVehicle && !player.isInsideBuilding) {
            const dx = wx - player.x;
            const dy = wy - player.y;
            const dSq = dx * dx + dy * dy;
            if (dSq < 225 && dSq > 0.1) {
              const d = Math.sqrt(dSq);
              const pf = (1 - d / 15) * 4.5;
              pushX += (dx / d) * pf;
              pushY += (dy / d) * pf;
            }
          }

          // Traveling golden wind waves across the wheat field
          const uWind = wx * wCos + wy * wSin;
          const vWind = -wx * wSin + wy * wCos;
          const waveSin = Math.sin(uWind * 0.011 - nowSec * waveSpeed + Math.sin(vWind * 0.008) * 1.45);
          const gust = 0.45 + 0.55 * waveSin;
          const swayMag = baseWindPower * gust * (1 - crush * 0.85);

          let dxS = wCos * swayMag * 5.8 + pushX;
          let dyS = wSin * swayMag * 5.8 + pushY;

          if (trample && crush > 0.25) {
            hasCrushed = true;
            // Crushed golden stalks laid flat along wheel travel direction
            const ex = wx + trample.dirX * (8.5 + crush * 4);
            const ey = wy + trample.dirY * (8.5 + crush * 4);
            crushedPath.moveTo(wx - trample.dirX * 1.5, wy - trample.dirY * 1.5);
            crushedPath.lineTo(ex, ey);
            dxS = dxS * (1 - crush) + trample.dirX * crush * 6.5;
            dyS = dyS * (1 - crush) + trample.dirY * crush * 6.5;
            if (crush > 0.72) continue;
          }

          const stalks = isClose ? 3 : 2;
          for (let s = 0; s < stalks; s++) {
            const ox = (this.prng(c * 5 + s, r, 9703) - 0.5) * 8.5;
            const oy = (this.prng(c, r * 5 + s, 9704) - 0.5) * 6.0;
            const sx = wx + ox;
            const sy = wy + oy;
            const tipX = sx + dxS + wCos * 2.8 + (this.prng(c + s, r - s, 9705) - 0.5) * 2.2;
            const tipY = sy + dyS + wSin * 2.8 + (this.prng(c - s, r + s, 9706) - 0.5) * 2.2;
            const earAng = Math.atan2(tipY - sy, tipX - sx);

            if (isClose && s === 0) {
              shadePath.moveTo(sx + 2.8, sy + 1.8);
              shadePath.arc(sx + 1.0, sy + 1.8, 1.8, 0, Math.PI * 2);
            }

            // Straw culm
            culmPath.moveTo(sx, sy);
            culmPath.lineTo(tipX, tipY);

            // Crisp tapered golden wheat ear (diamond spikelet, zero cubic Beziers)
            this.addWheatEarPoly(
              waveSin > 0.15 ? earHighlightPath : earBasePath,
              tipX,
              tipY,
              isClose ? 3.8 : 4.2,
              isClose ? 1.45 : 1.65,
              earAng
            );

            if (isClose) {
              const bx = tipX - Math.cos(earAng) * 2.0;
              const by = tipY - Math.sin(earAng) * 2.0;
              this.addWheatEarPoly(earBasePath, bx, by, 2.1, 1.15, earAng);
              // Delicate sunlit wheat awns (ости)
              hasAwns = true;
              const cosE = Math.cos(earAng);
              const sinE = Math.sin(earAng);
              awnPath.moveTo(tipX + cosE * 2.2, tipY + sinE * 2.2);
              awnPath.lineTo(tipX + Math.cos(earAng - 0.18) * 6.0, tipY + Math.sin(earAng - 0.18) * 6.0);
              awnPath.moveTo(tipX + cosE * 2.2, tipY + sinE * 2.2);
              awnPath.lineTo(tipX + Math.cos(earAng + 0.18) * 6.0, tipY + Math.sin(earAng + 0.18) * 6.0);
            }
          }

          // Sparse cornflowers & poppies nestled among the golden wheat
          if (!isAutumn && isClose && crush < 0.3) {
            const weedRng = this.prng(c, r, 9721);
            if (weedRng < 0.045) {
              hasWeeds = true;
              const fx = wx + dxS * 0.85;
              const fy = wy + dyS * 0.85;
              if (weedRng < 0.028) {
                this.addPetalCrown(cornflowerPath, fx, fy, 5, weedRng * 40, 0.7, 1.6, 2.35, 0.25);
                eyePath.moveTo(fx + 0.7, fy);
                eyePath.arc(fx, fy, 0.7, 0, Math.PI * 2);
              } else {
                this.addPetalCrown(poppyPath, fx, fy, 4, weedRng * 40, 0.65, 1.8, 2.45, 0.34);
                eyePath.moveTo(fx + 0.85, fy);
                eyePath.arc(fx, fy, 0.85, 0, Math.PI * 2);
              }
            }
          }
        }
      }

      if (!hasAny) return;

      if (isClose) {
        ctx.fillStyle = 'rgba(66, 46, 16, 0.24)';
        ctx.fill(shadePath);
      }
      if (hasCrushed) {
        ctx.strokeStyle = isAutumn ? 'rgba(148, 108, 36, 0.72)' : 'rgba(182, 146, 52, 0.78)';
        ctx.lineWidth = 2.0;
        ctx.lineCap = 'round';
        ctx.stroke(crushedPath);
      }
      ctx.strokeStyle = isAutumn ? 'rgba(156, 112, 34, 0.65)' : 'rgba(176, 138, 46, 0.68)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.stroke(culmPath);
      ctx.fillStyle = isAutumn ? '#be8624' : '#d4a635';
      ctx.fill(earBasePath);
      ctx.fillStyle = isAutumn ? '#e2aa3b' : '#f6d465';
      ctx.fill(earHighlightPath);
      if (hasAwns) {
        ctx.strokeStyle = isAutumn ? 'rgba(228, 186, 84, 0.55)' : 'rgba(254, 240, 138, 0.62)';
        ctx.lineWidth = 0.65;
        ctx.stroke(awnPath);
      }
      if (hasWeeds) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.90)';
        ctx.fill(cornflowerPath);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.92)';
        ctx.fill(poppyPath);
        ctx.fillStyle = 'rgba(24, 16, 12, 0.92)';
        ctx.fill(eyePath);
      }
      return;
    }

    // --- C. PLOWED CHERNOZEM SOIL CLODS & STUBBLE MICRO-RELIEF (Пашня) ---
    if (field.type === 'plowed' && cameraZoom >= 0.90) {
      const grid = computeStridedGrid(28, 28, 14, 1200);
      const { rowSp, colSp, r0, r1, c0, c1 } = grid;
      const clodShadow = new Path2D();
      const clodLit = new Path2D();
      const stubblePath = new Path2D();
      let hasAny = false;
      let hasStubble = false;

      for (let r = r0; r <= r1; r++) {
        for (let c = c0; c <= c1; c++) {
          const lx = c * colSp + (this.prng(c, r, 9801) - 0.5) * 16;
          const ly = r * rowSp + (this.prng(c, r, 9802) - 0.5) * 16;
          const wx = cx + lx * cosA - ly * sinA;
          const wy = cy + lx * sinA + ly * cosA;
          if (wx < ix || wx > ix + iw || wy < iy || wy > iy + ih) continue;
          if (isInsideCutout(wx, wy) || isBlockedAt(wx, wy)) continue;

          hasAny = true;
          // Vehicle dust/clod kick-up on plowed soil
          for (let vIdx = 0; vIdx < activeVehicles.length; vIdx++) {
            const v = activeVehicles[vIdx];
            if (v.speed > 18 && Math.hypot(wx - v.x, wy - v.y) < v.maxR * 0.8 && Math.random() < 0.08) {
              spawnVehicleDebris(wx, wy, v.vx, v.vy, 'clod');
            }
          }

          const rx = 1.8 + this.prng(c, r, 9803) * 2.2;
          const ry = 1.2 + this.prng(c, r, 9804) * 1.4;
          const ang = this.prng(c, r, 9805) * Math.PI;
          this.addLeafPoly(clodShadow, wx + 1.1, wy + 1.2, rx, ry, ang);
          this.addLeafPoly(clodLit, wx, wy, rx * 0.85, ry * 0.85, ang);

          if (this.prng(c, r, 9806) < 0.25) {
            hasStubble = true;
            const sa = this.prng(c, r, 9807) * Math.PI;
            stubblePath.moveTo(wx, wy);
            stubblePath.lineTo(wx + Math.cos(sa) * 4.2, wy + Math.sin(sa) * 4.2);
          }
        }
      }

      if (!hasAny) return;
      ctx.fillStyle = isWet ? 'rgba(8, 5, 3, 0.55)' : 'rgba(18, 12, 7, 0.45)';
      ctx.fill(clodShadow);
      ctx.fillStyle = isWet ? 'rgba(84, 62, 44, 0.48)' : 'rgba(116, 86, 60, 0.52)';
      ctx.fill(clodLit);
      if (hasStubble) {
        ctx.strokeStyle = 'rgba(176, 144, 78, 0.34)';
        ctx.lineWidth = 0.85;
        ctx.stroke(stubblePath);
      }
    }
  }

  /** Updates and renders transient chaff/petal/leaf/clod particles kicked up by vehicles. */
  public static renderAndUpdateCropDebris(
    ctx: CanvasRenderingContext2D,
    nowSec: number,
    wCos: number,
    wSin: number
  ): void {
    const dt = this.lastDebrisTimeSec > 0
      ? Math.min(0.05, Math.max(0.004, nowSec - this.lastDebrisTimeSec))
      : 0.016;
    this.lastDebrisTimeSec = nowSec;

    if (this.debris.length === 0) return;

    const chaffPath = new Path2D();
    const petalPath = new Path2D();
    const leafPath = new Path2D();
    const clodPath = new Path2D();
    let write = 0;

    for (let i = 0; i < this.debris.length; i++) {
      const p = this.debris[i];
      p.age += dt;
      if (p.age >= p.maxAge) continue;

      p.vx = p.vx * (1 - dt * 2.8) + wCos * dt * 16;
      p.vy = p.vy * (1 - dt * 2.8) + wSin * dt * 16;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.vAngle * dt;

      const fade = 1 - p.age / p.maxAge;
      const sz = p.size * (0.5 + 0.5 * fade);
      if (p.kind === 'chaff') {
        chaffPath.moveTo(p.x - Math.cos(p.angle) * sz, p.y - Math.sin(p.angle) * sz);
        chaffPath.lineTo(p.x + Math.cos(p.angle) * sz, p.y + Math.sin(p.angle) * sz);
      } else if (p.kind === 'petal') {
        petalPath.moveTo(p.x + sz, p.y);
        petalPath.ellipse(p.x, p.y, sz, sz * 0.45, p.angle, 0, Math.PI * 2);
      } else if (p.kind === 'leaf') {
        leafPath.moveTo(p.x + sz, p.y);
        leafPath.ellipse(p.x, p.y, sz, sz * 0.62, p.angle, 0, Math.PI * 2);
      } else {
        clodPath.moveTo(p.x + sz * 0.7, p.y);
        clodPath.arc(p.x, p.y, sz * 0.7, 0, Math.PI * 2);
      }

      this.debris[write++] = p;
    }
    this.debris.length = write;

    ctx.strokeStyle = 'rgba(246, 212, 101, 0.85)';
    ctx.lineWidth = 1.4;
    ctx.lineCap = 'round';
    ctx.stroke(chaffPath);
    ctx.fillStyle = 'rgba(250, 204, 21, 0.90)';
    ctx.fill(petalPath);
    ctx.fillStyle = 'rgba(38, 107, 46, 0.86)';
    ctx.fill(leafPath);
    ctx.fillStyle = 'rgba(62, 42, 26, 0.82)';
    ctx.fill(clodPath);
  }
}
