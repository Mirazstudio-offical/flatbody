/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { DeformVertex, Vehicle } from '../types';
import type { VehicleRenderContext } from '../vehicleArchetypes';
import { traceSoftbodyPath } from '../softbodyVisuals';
import { getVehicleTurnSignalDynamicState } from '../vehicleHelpers';
import {
  colorLuminance,
  createCylindricalGradient,
  DeformFn,
  drawDeformedDot,
  fillPoly,
  getLiveOpticsState,
  LiveOpticsState,
  Pt,
  shadePaint,
  strokePoly,
  tracePoly,
} from '../vehicleModelPrimitives';

export interface BespokeOptics {
  lights: LiveOpticsState;
  sweep: number;
  nightAlpha: number;
}

export interface BespokeWheelSpec {
  frontXFrac: number;
  rearXFrac: number;
  len: number;
  wid: number;
  rearLen?: number;
  rearWid?: number;
  tread: 'classic' | 'road' | 'sport' | 'offroad' | 'heavy';
  rimColor?: string;
  caliperColor?: string;
  whitewall?: boolean;
  duallyRear?: boolean;
  duallyOffset?: number;
  trackInset?: number;
}

export interface BespokeModelDef {
  type: string;
  wheel: BespokeWheelSpec;
  buildPolygon: (
    halfL: number,
    halfW: number,
    fc: number,
    rc: number,
    ld: number,
    rd: number,
    fld: number,
    frd: number,
    rld: number,
    rrd: number
  ) => { x: number; y: number }[];
  renderChassis: (vCtx: VehicleRenderContext, poly: { x: number; y: number }[], polyDvs: DeformVertex[] | undefined, opt: BespokeOptics) => void;
  renderUpper: (vCtx: VehicleRenderContext, opt: BespokeOptics) => void;
  renderHood: (vCtx: VehicleRenderContext, opt: BespokeOptics) => void;
}

export function getBespokeOptics(car: Vehicle, nightAlpha: number): BespokeOptics {
  const lights = getLiveOpticsState(car);
  const dyn = getVehicleTurnSignalDynamicState(car);
  return { lights, sweep: dyn.sweepProgress, nightAlpha };
}

export function getPaintPalette(base: string) {
  const lum = colorLuminance(base);
  return {
    base,
    dark: shadePaint(base, -0.38),
    midDark: shadePaint(base, -0.16),
    mid: shadePaint(base, 0.08),
    bright: shadePaint(base, 0.28),
    spec: shadePaint(base, 0.44),
    seam: lum > 0.48 ? 'rgba(15, 23, 42, 0.40)' : 'rgba(2, 6, 23, 0.64)',
    seamSoft: lum > 0.48 ? 'rgba(15, 23, 42, 0.22)' : 'rgba(2, 6, 23, 0.36)',
    highlight: 'rgba(255, 255, 255, 0.26)',
    highlightSoft: 'rgba(255, 255, 255, 0.13)',
    lum,
  };
}

export function rrect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient | null,
  deform: DeformFn,
  stroke?: string,
  lw = 0.42
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return;
  }
  const cr = Math.min(Math.max(0, r), w * 0.46, h * 0.46);
  const pts: Pt[] = cr < 0.12
    ? [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ]
    : [
        [x + cr, y],
        [x + w - cr, y],
        [x + w - cr * 0.25, y + cr * 0.25],
        [x + w, y + cr],
        [x + w, y + h - cr],
        [x + w - cr * 0.25, y + h - cr * 0.25],
        [x + w - cr, y + h],
        [x + cr, y + h],
        [x + cr * 0.25, y + h - cr * 0.25],
        [x, y + h - cr],
        [x, y + cr],
        [x + cr * 0.25, y + cr * 0.25],
      ];
  if (fill) {
    fillPoly(ctx, pts, fill, deform, stroke, lw);
  } else if (stroke) {
    strokePoly(ctx, pts, stroke, lw, deform, true);
  }
}

export function mirQuad(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number,
  x2: number, y2: number,
  x3: number, y3: number,
  x4: number, y4: number,
  side: -1 | 1,
  fill: string | CanvasGradient,
  deform: DeformFn,
  stroke?: string,
  lw = 0.36
): void {
  fillPoly(
    ctx,
    [
      [x1, y1 * side],
      [x2, y2 * side],
      [x3, y3 * side],
      [x4, y4 * side],
    ],
    fill,
    deform,
    stroke,
    lw
  );
}

/** Draw one sculpted micro-detailed wheel/tire unit */
export function drawDetailedTire(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  wid: number,
  steer: number,
  spec: BespokeWheelSpec,
  isRear = false
): void {
  ctx.save();
  ctx.translate(x, y);
  if (steer !== 0) ctx.rotate(steer);
  const hl = len * 0.5;
  const hw = wid * 0.5;
  const r = Math.min(1.05, hw * 0.42);
  const isOff = spec.tread === 'offroad' || spec.tread === 'heavy';
  const isSport = spec.tread === 'sport';

  // Ground contact drop shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-hl - 0.35, -hw - 0.3, len + 0.7, wid + 0.6, r + 0.2);
  } else {
    ctx.rect(-hl - 0.35, -hw - 0.3, len + 0.7, wid + 0.6);
  }
  ctx.fill();

  // Tire rubber carcass
  ctx.fillStyle = '#090d14';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-hl, -hw, len, wid, r);
  } else {
    ctx.rect(-hl, -hw, len, wid);
  }
  ctx.fill();

  // Tread crown
  ctx.fillStyle = isOff ? '#262f3b' : isSport ? '#141a24' : '#1b2330';
  ctx.fillRect(-hl + 0.55, -hw + 0.26, len - 1.1, wid - 0.52);

  // Subtle tread blocks / sipes
  ctx.strokeStyle = isOff ? 'rgba(2,6,23,0.78)' : 'rgba(2,6,23,0.58)';
  ctx.lineWidth = isOff ? 0.58 : isSport ? 0.28 : 0.38;
  const step = isOff ? 1.25 : spec.tread === 'classic' ? 1.55 : isSport ? 2.15 : 1.75;
  ctx.beginPath();
  for (let tx = -hl + 0.9; tx <= hl - 0.9; tx += step) {
    ctx.moveTo(tx, -hw + 0.2);
    ctx.lineTo(tx + (isSport ? 0.35 : 0), hw - 0.2);
  }
  ctx.stroke();

  // Circumferential rain grooves
  ctx.strokeStyle = 'rgba(10,14,22,0.72)';
  ctx.lineWidth = isSport ? 0.36 : 0.26;
  ctx.beginPath();
  ctx.moveTo(-hl + 0.8, -hw * 0.32);
  ctx.lineTo(hl - 0.8, -hw * 0.32);
  ctx.moveTo(-hl + 0.8, hw * 0.32);
  ctx.lineTo(hl - 0.8, hw * 0.32);
  ctx.stroke();

  // Whitewall or classic thin sidewall ring hint
  if (spec.whitewall) {
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.58)';
    ctx.lineWidth = 0.42;
    ctx.strokeRect(-hl + 0.32, -hw + 0.24, len - 0.64, wid - 0.48);
  } else {
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
    ctx.lineWidth = 0.3;
    ctx.strokeRect(-hl + 0.28, -hw + 0.26, len - 0.56, wid - 0.52);
  }

  // Subtle rim lip edge & caliper peek (visible on wider sport/offroad stances)
  if (spec.rimColor && !isRear) {
    ctx.fillStyle = spec.rimColor;
    ctx.fillRect(-hl * 0.56, hw - 0.22, hl * 1.12, 0.24);
  }
  if (spec.caliperColor) {
    ctx.fillStyle = spec.caliperColor;
    ctx.fillRect(-0.85, -hw + 0.12, 1.7, 0.35);
  }
  ctx.restore();
}

export function renderBespokeWheels(vCtx: VehicleRenderContext, spec: BespokeWheelSpec): void {
  const { ctx, car, halfL, halfW, deform } = vCtx;
  const fL = spec.len;
  const fW = spec.wid;
  const rL = spec.rearLen ?? spec.len;
  const rW = spec.rearWid ?? spec.wid;
  const fAx = halfL * spec.frontXFrac;
  const rAx = -halfL * spec.rearXFrac;
  const inset = spec.trackInset ?? 0.55;
  const fTrack = halfW - fW * inset;
  const rTrack = halfW - rW * inset;
  const steer = car.steerAngle || 0;

  const [rlx, rly] = deform(rAx, -rTrack);
  const [rrx, rry] = deform(rAx, rTrack);
  drawDetailedTire(ctx, rlx, rly, rL, rW, 0, spec, true);
  drawDetailedTire(ctx, rrx, rry, rL, rW, 0, spec, true);

  if (spec.duallyRear) {
    const off = spec.duallyOffset ?? 1.45;
    const outerY = halfW + off - rW * 0.44;
    const [dlx, dly] = deform(rAx, -outerY);
    const [drx, dry] = deform(rAx, outerY);
    drawDetailedTire(ctx, dlx, dly, rL, rW * 0.92, 0, spec, true);
    drawDetailedTire(ctx, drx, dry, rL, rW * 0.92, 0, spec, true);
  }

  const [flx, fly] = deform(fAx, -fTrack);
  const [frx, fry] = deform(fAx, fTrack);
  drawDetailedTire(ctx, flx, fly, fL, fW, steer, spec, false);
  drawDetailedTire(ctx, frx, fry, fL, fW, steer, spec, false);
}

/** Clip and shade multi-layer clearcoat metallic body shell */
export function beginClearcoatShell(
  ctx: CanvasRenderingContext2D,
  poly: { x: number; y: number }[],
  polyDvs: DeformVertex[] | undefined,
  halfL: number,
  maxHalfW: number,
  basePaint: string
) {
  const pal = getPaintPalette(basePaint);
  ctx.save();
  ctx.beginPath();
  traceSoftbodyPath(ctx, poly, polyDvs);
  ctx.closePath();
  ctx.clip();

  // Cross-body metallic clearcoat curvature
  const lat = ctx.createLinearGradient(0, -maxHalfW, 0, maxHalfW);
  lat.addColorStop(0.0, pal.dark);
  lat.addColorStop(0.08, pal.midDark);
  lat.addColorStop(0.19, pal.bright);
  lat.addColorStop(0.28, pal.base);
  lat.addColorStop(0.49, pal.mid);
  lat.addColorStop(0.55, pal.base);
  lat.addColorStop(0.72, pal.base);
  lat.addColorStop(0.81, pal.bright);
  lat.addColorStop(0.92, pal.midDark);
  lat.addColorStop(1.0, pal.dark);
  ctx.fillStyle = lat;
  ctx.fillRect(-halfL - 5, -maxHalfW - 3, halfL * 2 + 10, maxHalfW * 2 + 6);

  // Nose-to-tail ambient falloff
  const lon = ctx.createLinearGradient(-halfL, 0, halfL, 0);
  lon.addColorStop(0.0, 'rgba(2,6,23,0.28)');
  lon.addColorStop(0.09, 'rgba(2,6,23,0.05)');
  lon.addColorStop(0.48, 'rgba(255,255,255,0.05)');
  lon.addColorStop(0.90, 'rgba(2,6,23,0.05)');
  lon.addColorStop(1.0, 'rgba(2,6,23,0.30)');
  ctx.fillStyle = lon;
  ctx.fillRect(-halfL - 5, -maxHalfW - 3, halfL * 2 + 10, maxHalfW * 2 + 6);

  return pal;
}

export function endClearcoatShell(
  ctx: CanvasRenderingContext2D,
  poly: { x: number; y: number }[],
  polyDvs: DeformVertex[] | undefined
): void {
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  traceSoftbodyPath(ctx, poly, polyDvs);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

/** Realistic carbon-fiber crosshatch texture patch */
export function drawCarbonPatch(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  deform: DeformFn,
  stroke = 'rgba(148,163,184,0.28)'
): void {
  rrect(ctx, x, y, w, h, r, '#0d121a', deform, stroke, 0.32);
  ctx.save();
  for (let gx = x + 0.6; gx < x + w - 0.2; gx += 1.0) {
    strokePoly(ctx, [[gx, y + 0.2], [Math.min(x + w - 0.2, gx + h * 0.55), Math.min(y + h - 0.2, y + h * 0.9)]], 'rgba(148,163,184,0.09)', 0.22, deform);
  }
  ctx.restore();
}

/** Realistic sequential dynamic amber strip */
export function drawSeqStrip(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number,
  x2: number, y2: number,
  segments: number,
  sweep: number,
  deform: DeformFn
): void {
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 0.74) / segments;
    const lit = sweep >= t0 * 0.9;
    strokePoly(
      ctx,
      [
        [x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0],
        [x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1],
      ],
      lit ? '#f59e0b' : 'rgba(120,53,15,0.4)',
      lit ? 0.68 : 0.36,
      deform
    );
    if (lit) {
      strokePoly(
        ctx,
        [
          [x1 + (x2 - x1) * (t0 + 0.04), y1 + (y2 - y1) * (t0 + 0.04)],
          [x1 + (x2 - x1) * (t1 - 0.04), y1 + (y2 - y1) * (t1 - 0.04)],
        ],
        '#fef08a',
        0.24,
        deform
      );
    }
  }
}

/** Draw realistic exhaust pipe tip with inner soot core & chrome bevel */
export function drawExhaustTip(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  wid: number,
  isChrome: boolean,
  deform: DeformFn,
  isTitanium = false
): void {
  const outer = isTitanium ? '#60a5fa' : isChrome ? '#cbd5e1' : '#334155';
  rrect(ctx, x, y - wid * 0.5, len, wid, wid * 0.42, outer, deform, '#0f172a', 0.25);
  rrect(ctx, x + 0.15, y - wid * 0.28, Math.max(0.5, len - 0.55), wid * 0.56, wid * 0.22, '#05070b', deform);
}

/** Draw crisp miniature license plate with frame & bolts */
export function drawLicensePlate(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  plateLen: number,
  plateWid: number,
  deform: DeformFn,
  regionTint = '#1d4ed8'
): void {
  rrect(ctx, x, y - plateWid * 0.5, plateLen, plateWid, 0.12, '#f8fafc', deform, '#0f172a', 0.22);
  rrect(ctx, x + 0.05, y - plateWid * 0.5 + 0.06, plateLen - 0.1, 0.58, 0.06, regionTint, deform);
  drawDeformedDot(ctx, x + plateLen * 0.5, y - plateWid * 0.34, 0.08, '#334155', deform);
  drawDeformedDot(ctx, x + plateLen * 0.5, y + plateWid * 0.34, 0.08, '#334155', deform);
}

/** Draw micro-detailed chrome or painted side door handles */
export function drawDoorHandles(
  ctx: CanvasRenderingContext2D,
  xs: number[],
  yAbs: number,
  style: 'chrome' | 'black' | 'body' | 'flush',
  basePaint: string,
  seam: string,
  deform: DeformFn
): void {
  const col =
    style === 'chrome'
      ? '#e2e8f0'
      : style === 'black'
      ? '#111827'
      : style === 'flush'
      ? shadePaint(basePaint, -0.22)
      : shadePaint(basePaint, 0.26);
  const len = style === 'flush' ? 1.8 : 1.45;
  const wid = style === 'flush' ? 0.42 : 0.58;
  for (const side of [-1, 1] as const) {
    for (const hx of xs) {
      if (style === 'flush') {
        rrect(ctx, hx - len * 0.5, yAbs * side - wid * 0.5, len, wid, 0.18, '#0b1018', deform);
        rrect(ctx, hx - len * 0.42, yAbs * side - wid * 0.3, len * 0.84, wid * 0.6, 0.12, col, deform);
      } else {
        rrect(ctx, hx - len * 0.5, yAbs * side - wid * 0.5, len, wid, 0.18, col, deform, seam, 0.24);
        strokePoly(ctx, [[hx - len * 0.35, (yAbs - 0.1) * side], [hx + len * 0.35, (yAbs - 0.1) * side]], 'rgba(255,255,255,0.28)', 0.18, deform);
      }
    }
  }
}

/** Draw micro-detailed door seam panel lines */
export function drawDoorSeams(
  ctx: CanvasRenderingContext2D,
  xs: number[],
  yInner: number,
  yOuter: number,
  seam: string,
  deform: DeformFn
): void {
  for (const side of [-1, 1] as const) {
    for (let i = 0; i < xs.length; i++) {
      const slant = i === 0 ? 0.35 : i === xs.length - 1 ? -0.35 : 0;
      strokePoly(ctx, [[xs[i], yInner * side], [xs[i] + slant, yOuter * side]], seam, 0.52, deform);
    }
  }
}

/** Draw detailed wheel arch lips / flared rivet fenders */
export function drawWheelArchLines(
  ctx: CanvasRenderingContext2D,
  frontX: number,
  rearX: number,
  halfW: number,
  archHalfL: number,
  mode: 'crease' | 'cladding' | 'riveted_flare',
  deform: DeformFn,
  rearExtraW = 0
): void {
  for (const side of [-1, 1] as const) {
    for (const ax of [frontX, rearX]) {
      const outer = halfW + (ax < 0 ? rearExtraW : 0) + (mode === 'riveted_flare' ? 0.75 : 0.45);
      const inner = halfW * 0.85;
      if (mode === 'crease') {
        strokePoly(
          ctx,
          [
            [ax - archHalfL * 0.86, (halfW - 0.45) * side],
            [ax - archHalfL * 0.42, (halfW - 1.45) * side],
            [ax + archHalfL * 0.42, (halfW - 1.45) * side],
            [ax + archHalfL * 0.86, (halfW - 0.45) * side],
          ],
          'rgba(255,255,255,0.22)',
          0.55,
          deform
        );
        strokePoly(
          ctx,
          [
            [ax - archHalfL * 0.82, (halfW - 0.28) * side],
            [ax - archHalfL * 0.38, (halfW - 1.2) * side],
            [ax + archHalfL * 0.38, (halfW - 1.2) * side],
            [ax + archHalfL * 0.82, (halfW - 0.28) * side],
          ],
          'rgba(2,6,23,0.34)',
          0.35,
          deform
        );
      } else {
        mirQuad(
          ctx,
          ax - archHalfL, inner,
          ax - archHalfL * 0.72, outer,
          ax + archHalfL * 0.72, outer,
          ax + archHalfL, inner,
          side,
          mode === 'riveted_flare' ? '#171c25' : '#1f252e',
          deform,
          'rgba(2,6,23,0.65)',
          0.35
        );
        if (mode === 'riveted_flare') {
          for (const t of [-0.62, -0.22, 0.22, 0.62]) {
            drawDeformedDot(ctx, ax + archHalfL * t, (outer - 0.45) * side, 0.16, '#94a3b8', deform);
          }
        }
      }
    }
  }
}

/** Realistic layered interior visible through tinted glass */
export interface InteriorConfig {
  wsFrontX: number;
  wsRearX: number;
  roofRearX: number;
  rearGlassX: number;
  baseHalfW: number;
  roofHalfW: number;
  hasRearBench?: boolean;
  sportSeats?: boolean;
  woodDash?: boolean;
  consoleTrim?: string;
  accentStitch?: string;
  hasRollcage?: boolean;
  hasRearLouvers?: boolean;
  hasQuarterVents?: boolean;
  defroster?: boolean;
  seatColor?: string;
  doubleBubbleRoof?: boolean;
  rearWiper?: boolean;
  chromeWindowSurround?: boolean;
  pillarColor?: string;
  bPillarColor?: string;
  cPillarWidth?: number;
  dPillarX?: number;
  wipersCount?: 1 | 2;
}

export function drawLayeredGreenhouse(
  ctx: CanvasRenderingContext2D,
  car: Vehicle,
  cfg: InteriorConfig,
  ghPoly: Pt[],
  roofPoly: Pt[],
  roofPaint: string,
  deform: DeformFn
): void {
  const {
    wsFrontX, wsRearX, roofRearX, rearGlassX, baseHalfW, roofHalfW,
  } = cfg;

  ctx.save();
  tracePoly(ctx, ghPoly, deform, true);
  ctx.strokeStyle = 'rgba(2,6,23,0.42)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const glassGrad = ctx.createLinearGradient(rearGlassX, -baseHalfW, wsFrontX, baseHalfW);
  glassGrad.addColorStop(0.0, '#070d18');
  glassGrad.addColorStop(0.32, '#102034');
  glassGrad.addColorStop(0.54, '#1b314b');
  glassGrad.addColorStop(0.84, '#0c1829');
  glassGrad.addColorStop(1.0, '#060c16');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.clip();

  // Dashboard cowl + gauge binnacle + center screen/radio
  const dashDepth = Math.max(1.8, (wsFrontX - wsRearX) * 0.42);
  const dashX = wsFrontX - dashDepth;
  fillPoly(
    ctx,
    [
      [wsFrontX + 1.0, -baseHalfW],
      [dashX, -baseHalfW * 0.92],
      [dashX, baseHalfW * 0.92],
      [wsFrontX + 1.0, baseHalfW],
    ],
    cfg.woodDash ? '#3d210f' : 'rgba(9, 13, 22, 0.85)',
    deform
  );
  if (cfg.woodDash) {
    strokePoly(ctx, [[dashX + 0.55, -baseHalfW * 0.72], [dashX + 0.55, baseHalfW * 0.72]], '#92400e', 0.55, deform);
  }
  // Instrument cluster dome
  rrect(ctx, dashX - 0.15, -roofHalfW * 0.62, 1.0, roofHalfW * 0.48, 0.35, '#0b1220', deform, 'rgba(148,163,184,0.2)', 0.25);

  // Steering wheel with spokes
  const [swx, swy] = deform(dashX - 0.75, -roofHalfW * 0.42);
  ctx.strokeStyle = cfg.sportSeats ? 'rgba(226,232,240,0.34)' : 'rgba(148,163,184,0.26)';
  ctx.lineWidth = 0.52;
  ctx.beginPath();
  ctx.arc(swx, swy, 1.02, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(swx, swy - 0.95);
  ctx.lineTo(swx, swy + 0.95);
  ctx.moveTo(swx, swy);
  ctx.lineTo(swx - 0.9, swy);
  ctx.stroke();

  // Center console & shifter
  const consoleLen = Math.max(3.0, Math.abs(wsRearX - roofRearX) * 0.55);
  rrect(ctx, dashX - consoleLen, -0.75, consoleLen + 0.2, 1.5, 0.3, cfg.consoleTrim || 'rgba(15,23,42,0.72)', deform, 'rgba(148,163,184,0.16)', 0.22);
  drawDeformedDot(ctx, dashX - 1.55, 0, 0.3, cfg.accentStitch || '#94a3b8', deform);

  // Front seats with side bolsters & headrests
  const seatCol = cfg.seatColor || 'rgba(30, 41, 59, 0.72)';
  const seatX = wsRearX - 1.2;
  for (const side of [-1, 1] as const) {
    const sy = roofHalfW * 0.48 * side;
    rrect(ctx, seatX - 1.55, sy - 1.25, 2.3, 2.5, 0.6, seatCol, deform, cfg.accentStitch || 'rgba(148,163,184,0.14)', 0.24);
    rrect(ctx, seatX - 0.7, sy - 0.72, 0.95, 1.44, 0.4, shadePaint('#1e293b', 0.14), deform);
    if (cfg.sportSeats) {
      strokePoly(ctx, [[seatX - 1.2, sy - 0.95], [seatX + 0.45, sy - 0.95]], cfg.accentStitch || '#dc2626', 0.28, deform);
      strokePoly(ctx, [[seatX - 1.2, sy + 0.95], [seatX + 0.45, sy + 0.95]], cfg.accentStitch || '#dc2626', 0.28, deform);
    }
  }

  // Rear bench with headrests & speakers on parcel shelf
  if (cfg.hasRearBench !== false) {
    const rSeatX = roofRearX + 1.05;
    rrect(ctx, rSeatX - 0.95, -roofHalfW * 0.72, 1.85, roofHalfW * 1.44, 0.55, seatCol, deform);
    for (const side of [-1, 1] as const) {
      rrect(ctx, rSeatX - 0.65, roofHalfW * 0.46 * side - 0.72, 0.85, 1.44, 0.35, 'rgba(51,65,85,0.65)', deform);
    }
  }

  // Optional rollcage visible inside glass
  if (cfg.hasRollcage) {
    strokePoly(ctx, [[roofRearX + 0.8, -roofHalfW * 0.74], [roofRearX + 0.8, roofHalfW * 0.74]], 'rgba(226,232,240,0.55)', 0.65, deform);
    strokePoly(ctx, [[roofRearX + 0.8, -roofHalfW * 0.74], [wsRearX - 0.5, roofHalfW * 0.74]], 'rgba(226,232,240,0.45)', 0.48, deform);
    strokePoly(ctx, [[roofRearX + 0.8, roofHalfW * 0.74], [wsRearX - 0.5, -roofHalfW * 0.74]], 'rgba(226,232,240,0.45)', 0.48, deform);
  }

  // Specular sky glare band across front windshield
  const glare = ctx.createLinearGradient(wsFrontX, -baseHalfW, wsRearX, baseHalfW);
  glare.addColorStop(0.0, 'rgba(224,242,254,0.0)');
  glare.addColorStop(0.30, 'rgba(224,242,254,0.16)');
  glare.addColorStop(0.45, 'rgba(255,255,255,0.28)');
  glare.addColorStop(0.58, 'rgba(186,230,253,0.06)');
  glare.addColorStop(1.0, 'rgba(224,242,254,0.0)');
  fillPoly(ctx, [[wsFrontX + 0.8, -baseHalfW], [wsFrontX + 0.8, baseHalfW], [wsRearX - 0.6, baseHalfW], [wsRearX - 0.6, -baseHalfW]], glare, deform);

  // Rear glass glare + defroster grid filaments + optional louvers
  if (Math.abs(roofRearX - rearGlassX) > 1.0) {
    fillPoly(
      ctx,
      [
        [roofRearX + 0.3, -baseHalfW * 0.86],
        [roofRearX + 0.3, baseHalfW * 0.16],
        [rearGlassX - 0.4, baseHalfW * 0.62],
        [rearGlassX - 0.4, -baseHalfW * 0.86],
      ],
      'rgba(186,230,253,0.10)',
      deform
    );
    if (cfg.defroster !== false) {
      const span = Math.abs(roofRearX - rearGlassX);
      const step = Math.max(0.8, span / 5);
      for (let dx = rearGlassX + 0.65; dx < roofRearX - 0.4; dx += step) {
        strokePoly(ctx, [[dx, -roofHalfW * 0.78], [dx, roofHalfW * 0.78]], 'rgba(249,115,22,0.16)', 0.24, deform);
      }
    }
    if (cfg.hasRearLouvers) {
      const step = Math.max(1.05, Math.abs(roofRearX - rearGlassX) / 6);
      for (let lx = rearGlassX + 0.55; lx < roofRearX - 0.35; lx += step) {
        strokePoly(ctx, [[lx, -roofHalfW * 0.88], [lx, roofHalfW * 0.88]], '#090d14', 0.82, deform);
        strokePoly(ctx, [[lx + 0.28, -roofHalfW * 0.86], [lx + 0.28, roofHalfW * 0.86]], 'rgba(148,163,184,0.18)', 0.22, deform);
      }
    }
  }
  ctx.restore();

  // Greenhouse rubber / chrome surround
  strokePoly(
    ctx,
    ghPoly,
    cfg.chromeWindowSurround ? 'rgba(226,232,240,0.82)' : 'rgba(15,23,42,0.88)',
    cfg.chromeWindowSurround ? 0.76 : 0.65,
    deform,
    true
  );

  // Structural A, B, C (and optional D) pillars + iconic quarter-vent triangle windows
  const pCol = cfg.pillarColor || '#0f172a';
  const bCol = cfg.bPillarColor || '#0b0f17';
  for (const side of [-1, 1] as const) {
    // A-pillar
    strokePoly(ctx, [[wsFrontX - 0.1, baseHalfW * 0.90 * side], [wsRearX, roofHalfW * side]], pCol, 0.96, deform);
    // Soviet classic triangular quarter-vent bar
    if (cfg.hasQuarterVents) {
      const qx = wsRearX - 0.85;
      strokePoly(ctx, [[qx, baseHalfW * 0.97 * side], [qx + 0.4, roofHalfW * side]], '#cbd5e1', 0.46, deform);
    }
    // B-pillar (or omitted for pillarless coupes)
    if (cfg.hasRearBench !== false) {
      const bX = wsRearX * 0.50 + roofRearX * 0.50;
      strokePoly(ctx, [[bX, baseHalfW * 0.98 * side], [bX, roofHalfW * side]], bCol, 1.05, deform);
    }
    // C / D pillar
    if (cfg.dPillarX !== undefined) {
      strokePoly(ctx, [[cfg.dPillarX, roofHalfW * side], [cfg.dPillarX - 0.55, baseHalfW * 0.98 * side]], pCol, 0.95, deform);
      strokePoly(ctx, [[roofRearX - 0.1, roofHalfW * side], [rearGlassX, baseHalfW * 0.88 * side]], pCol, cfg.cPillarWidth ?? 1.25, deform);
    } else {
      strokePoly(ctx, [[roofRearX, roofHalfW * side], [rearGlassX + 0.25, baseHalfW * 0.90 * side]], pCol, cfg.cPillarWidth ?? 1.2, deform);
    }
  }

  // Animated front windshield wipers
  const wsSpan = wsFrontX - wsRearX;
  const bladeLen = Math.min(4.5, roofHalfW * 0.84);
  const wAngle = car.wiperAngle !== undefined ? car.wiperAngle : 0;
  const pivotX = wsFrontX + 0.15;
  const pivots = cfg.wipersCount === 1 ? [0] : [-roofHalfW * 0.42, roofHalfW * 0.20];
  for (const pivotY of pivots) {
    const baseAngle = -Math.PI * 0.5 + 0.18 + wAngle * 0.85;
    const tipX = pivotX - Math.sin(Math.abs(wAngle) * 0.9 + 0.22) * wsSpan * 0.62;
    const tipY = pivotY + Math.cos(baseAngle) * bladeLen * 0.45 - bladeLen * 0.55;
    strokePoly(ctx, [[pivotX, pivotY], [tipX, tipY]], '#090d14', 0.52, deform);
  }
  if (cfg.rearWiper) {
    const rwX = rearGlassX + 0.35;
    strokePoly(ctx, [[rwX, 0], [rwX + 0.78, 2.55]], '#090d14', 0.48, deform);
  }

  // Sculpted metallic roof panel with curvature gradient
  const rGrad = ctx.createLinearGradient(0, -roofHalfW, 0, roofHalfW);
  rGrad.addColorStop(0.0, shadePaint(roofPaint, -0.22));
  rGrad.addColorStop(0.16, shadePaint(roofPaint, 0.12));
  rGrad.addColorStop(0.45, shadePaint(roofPaint, 0.28));
  rGrad.addColorStop(0.55, shadePaint(roofPaint, 0.22));
  rGrad.addColorStop(0.84, shadePaint(roofPaint, 0.08));
  rGrad.addColorStop(1.0, shadePaint(roofPaint, -0.22));
  fillPoly(ctx, roofPoly, rGrad, deform, 'rgba(2,6,23,0.44)', 0.58);

  // Double-bubble curved roof highlight ribs (e.g. Kuroda Katana RZ)
  if (cfg.doubleBubbleRoof) {
    for (const side of [-1, 1] as const) {
      const by = roofHalfW * 0.38 * side;
      rrect(ctx, roofRearX + 1.0, by - roofHalfW * 0.26, Math.max(2.0, wsRearX - roofRearX - 2.0), roofHalfW * 0.52, 0.9, shadePaint(roofPaint, 0.14), deform, 'rgba(2,6,23,0.16)', 0.25);
    }
  }
}

/** Realistic side wing mirrors with stalk arm & optional live LED repeater */
export function drawMirrorPair(
  ctx: CanvasRenderingContext2D,
  x: number,
  halfW: number,
  style: 'round_chrome' | 'square_chrome' | 'square_black' | 'modern_body' | 'aero_carbon' | 'aluminum' | 'tow_dual',
  basePaint: string,
  opt: BespokeOptics,
  deform: DeformFn,
  hasRepeater = false
): void {
  const reach = style === 'tow_dual' ? 2.95 : style === 'round_chrome' ? 1.65 : 1.82;
  const mLen = style === 'tow_dual' ? 2.0 : 1.45;
  const fill =
    style === 'round_chrome' || style === 'square_chrome'
      ? '#e2e8f0'
      : style === 'aluminum'
      ? '#cbd5e1'
      : style === 'aero_carbon'
      ? '#11161f'
      : style === 'square_black' || style === 'tow_dual'
      ? '#161b24'
      : shadePaint(basePaint, 0.12);

  for (const side of [-1, 1] as const) {
    const isLeft = side < 0;
    const sig = isLeft ? opt.lights.leftTurn : opt.lights.rightTurn;
    if (style === 'tow_dual') {
      strokePoly(ctx, [[x + 0.65, (halfW - 0.3) * side], [x + 0.3, (halfW + reach * 0.72) * side]], '#11161f', 0.65, deform);
      strokePoly(ctx, [[x - 0.65, (halfW - 0.3) * side], [x - 0.35, (halfW + reach * 0.72) * side]], '#11161f', 0.65, deform);
      rrect(ctx, x - mLen * 0.5, (halfW + reach * 0.58) * side - (side < 0 ? 1.1 : 0.1), mLen, 1.2, 0.25, fill, deform, '#475569', 0.32);
    } else if (style === 'round_chrome') {
      strokePoly(ctx, [[x + 0.2, (halfW - 0.3) * side], [x - 0.15, (halfW + reach * 0.52) * side]], '#94a3b8', 0.48, deform);
      drawDeformedDot(ctx, x, (halfW + reach * 0.68) * side, 0.85, fill, deform, '#334155', 0.34);
      drawDeformedDot(ctx, x + 0.15, (halfW + reach * 0.68) * side, 0.38, 'rgba(255,255,255,0.45)', deform);
    } else {
      strokePoly(ctx, [[x + 0.25, (halfW - 0.3) * side], [x - 0.2, (halfW + reach * 0.48) * side]], '#11161f', 0.68, deform);
      mirQuad(
        ctx,
        x + mLen * 0.46, halfW + 0.12,
        x + mLen * 0.24, halfW + reach,
        x - mLen * 0.62, halfW + reach * 0.90,
        x - mLen * 0.52, halfW + 0.18,
        side,
        fill,
        deform,
        'rgba(2,6,23,0.58)',
        0.34
      );
    }
    if (hasRepeater) {
      const col = sig > 0.08 ? `rgba(245,158,11,${(0.55 + 0.45 * sig).toFixed(2)})` : 'rgba(203,213,225,0.45)';
      strokePoly(ctx, [[x + mLen * 0.35, (halfW + 0.35) * side], [x + mLen * 0.15, (halfW + reach - 0.2) * side]], col, sig > 0.08 ? 0.62 : 0.3, deform);
    }
  }
}

/** Shared chrome gradient helper */
export function chromeGrad(ctx: CanvasRenderingContext2D, halfW: number): CanvasGradient {
  return createCylindricalGradient(ctx, -halfW, halfW, '#d4dce6', 0.48);
}

/** Draw hood seam + twin windshield washer nozzles */
export function drawCowlAndNozzles(
  ctx: CanvasRenderingContext2D,
  x: number,
  halfW: number,
  deform: DeformFn,
  louvered = false
): void {
  rrect(ctx, x - 0.25, -halfW, 1.35, halfW * 2, 0.25, '#111722', deform, 'rgba(2,6,23,0.5)', 0.3);
  if (louvered) {
    for (let ly = -halfW + 0.8; ly < halfW - 0.5; ly += 0.95) {
      strokePoly(ctx, [[x - 0.05, ly], [x + 0.9, ly]], '#283141', 0.35, deform);
    }
  }
  for (const side of [-1, 1] as const) {
    drawDeformedDot(ctx, x + 0.65, halfW * 0.44 * side, 0.26, '#05080d', deform);
  }
}
