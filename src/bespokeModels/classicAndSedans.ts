/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { DeformVertex, Vehicle } from '../types';
import type { VehicleRenderContext } from '../vehicleArchetypes';
import { getEngineBayLayout } from '../engineBlueprint';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
} from '../engineBayVisuals';
import {
  drawDeformedDot,
  fillPoly,
  Pt,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import {
  beginClearcoatShell,
  BespokeModelDef,
  BespokeOptics,
  chromeGrad,
  drawCowlAndNozzles,
  drawDoorHandles,
  drawDoorSeams,
  drawExhaustTip,
  drawLayeredGreenhouse,
  drawLicensePlate,
  drawMirrorPair,
  drawSeqStrip,
  drawWheelArchLines,
  endClearcoatShell,
  mirQuad,
  rrect,
} from './utils';

function makeHood(
  vCtx: VehicleRenderContext,
  basePaint: string,
  drawDetail: (ctx: CanvasRenderingContext2D, x1: number, x2: number, hw: number, paint: string, d: (x: number, y: number) => [number, number]) => void,
  cornerR = 0.7
): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bay.zone === 'none') return;
  const hingeX = bay.hingeSide === 'rear' ? bay.hoodX1 : bay.hoodX2;
  const leadX = bay.hingeSide === 'rear' ? bay.hoodX2 : bay.hoodX1;
  const hw = bay.hoodHalfW;
  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeX, hw);
    return;
  }
  const hd = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  drawNativeHoodUnderEffects(ctx, car, deform, hd, hingeX, leadX, hw, hw);
  const g = ctx.createLinearGradient(0, -hw, 0, hw);
  g.addColorStop(0.0, shadePaint(basePaint, -0.24));
  g.addColorStop(0.22, shadePaint(basePaint, 0.22));
  g.addColorStop(0.50, shadePaint(basePaint, 0.14));
  g.addColorStop(0.78, shadePaint(basePaint, 0.18));
  g.addColorStop(1.0, shadePaint(basePaint, -0.24));
  const x1 = bay.hoodX1;
  const x2 = bay.hoodX2;
  const fh = hw * 0.90;
  fillPoly(
    ctx,
    [
      [x1 + cornerR, -hw],
      [x2 - cornerR, -fh],
      [x2, -fh * 0.70],
      [x2, fh * 0.70],
      [x2 - cornerR, fh],
      [x1 + cornerR, hw],
      [x1, hw - cornerR],
      [x1, -hw + cornerR],
    ],
    g,
    hd,
    'rgba(2,6,23,0.58)',
    0.52
  );
  drawDetail(ctx, x1, x2, hw, basePaint, hd);
  drawNativeHoodOverEffects(ctx, car, hd, hingeX, leadX, hw, hw, basePaint);
}

function drawClassicPoly(
  halfL: number, halfW: number, fc: number, rc: number,
  ld: number, rd: number, fld: number, frd: number, rld: number, rrd: number,
  noseWFrac: number, tailWFrac: number, noseBevel: number, tailBevel: number, shoulderPinch = 0
): { x: number; y: number }[] {
  const nw = halfW * noseWFrac;
  const tw = halfW * tailWFrac;
  const mw = halfW * (1 - shoulderPinch);
  return [
    { x: halfL - fc, y: 0 },
    { x: halfL - fc - noseBevel * 0.35, y: nw },
    { x: halfL - frd - noseBevel, y: halfW - frd * 0.35 },
    { x: halfL * 0.44, y: mw - rd * 0.35 },
    { x: 0, y: mw - rd * 0.35 },
    { x: -halfL * 0.46, y: halfW - rd * 0.35 },
    { x: -halfL + rrd + tailBevel, y: halfW * 0.96 - rrd * 0.35 },
    { x: -halfL + rc + tailBevel * 0.3, y: tw },
    { x: -halfL + rc, y: 0 },
    { x: -halfL + rc + tailBevel * 0.3, y: -tw },
    { x: -halfL + rld + tailBevel, y: -halfW * 0.96 + rld * 0.35 },
    { x: -halfL * 0.46, y: -halfW + ld * 0.35 },
    { x: 0, y: -mw + ld * 0.35 },
    { x: halfL * 0.44, y: -mw + ld * 0.35 },
    { x: halfL - fld - noseBevel, y: -halfW + fld * 0.35 },
    { x: halfL - fc - noseBevel * 0.35, y: -nw },
  ];
}

function drawFuelFlap(ctx: CanvasRenderingContext2D, x: number, y: number, seam: string, d: (x: number, y: number) => [number, number]): void {
  rrect(ctx, x - 0.95, y - 0.65, 1.9, 1.3, 0.25, 'rgba(0,0,0,0.08)', d, seam, 0.42);
  drawDeformedDot(ctx, x + 0.5, y, 0.16, seam, d);
}

// ============================================================================
// 1. SEDAN_CLASSIC — Aegis Classic B100 (70s European Executive W114/W123)
// ============================================================================
export const MODEL_SEDAN_CLASSIC: BespokeModelDef = {
  type: 'sedan_classic',
  wheel: { frontXFrac: 0.64, rearXFrac: 0.63, len: 7.4, wid: 2.8, tread: 'classic', whitewall: true, rimColor: '#e2e8f0' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.87, 0.72, 1.7, 1.2, 0.015),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#64748b';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.8, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Classic chrome beltline side spear running nose to tail
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 2.2, halfW * 0.89 * side], [rx + 1.8, halfW * 0.89 * side]], '#e2e8f0', 0.62, deform);
      strokePoly(ctx, [[fx - 2.2, halfW * 0.89 * side + 0.32 * side], [rx + 1.8, halfW * 0.89 * side + 0.32 * side]], '#0f172a', 0.32, deform);
      // Lower chrome rocker sill molding
      strokePoly(ctx, [[halfL * 0.40, halfW * 0.96 * side], [-halfL * 0.42, halfW * 0.96 * side]], '#cbd5e1', 0.48, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.64, -halfL * 0.63, halfW, 4.4, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.34, -halfL * 0.02, -halfL * 0.36], halfW * 0.82, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.08, -halfL * 0.25], halfW * 0.85, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.68, halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.38, halfW * 0.74, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.42, -halfW * 0.66, fx - 2.6 - halfL * 0.42, halfW * 1.32, 0.4, '#0b0f17', deform);
    }

    // Prominent upright Mercedes-style ribbed chrome radiator crown
    const cg = chromeGrad(ctx, halfW * 0.42);
    rrect(ctx, fx - 2.5, -halfW * 0.38, 1.45, halfW * 0.76, 0.32, '#090d14', deform, '#e2e8f0', 0.62);
    strokePoly(ctx, [[fx - 1.78, -halfW * 0.36], [fx - 1.78, halfW * 0.36]], '#f8fafc', 0.5, deform);
    for (let gy = -halfW * 0.3; gy <= halfW * 0.3; gy += 1.0) {
      strokePoly(ctx, [[fx - 2.35, gy], [fx - 1.2, gy]], '#cbd5e1', 0.25, deform);
    }
    // Star-style radiator ornament base
    drawDeformedDot(ctx, fx - 2.0, 0, 0.42, '#f8fafc', deform, '#334155', 0.2);

    // Wide fluted chrome front bumper with rubber rub strip
    fillPoly(ctx, [[fx - 1.7, -halfW * 0.94], [fx + 0.1, -halfW * 0.84], [fx + 0.35, 0], [fx + 0.1, halfW * 0.84], [fx - 1.7, halfW * 0.94], [fx - 1.9, halfW * 0.88], [fx - 0.85, 0], [fx - 1.9, -halfW * 0.88]], cg, deform, '#475569', 0.42);
    strokePoly(ctx, [[fx - 0.65, -halfW * 0.82], [fx - 0.05, 0], [fx - 0.65, halfW * 0.82]], '#111827', 0.58, deform);
    drawLicensePlate(ctx, fx - 0.75, 0, 0.55, 3.2, deform);

    // Vertical stacked-look European chrome headlight blocks with amber corners
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      const outY = halfW * 0.82;
      const inY = halfW * 0.44;
      mirQuad(ctx, fx - 2.45, inY, fx - 1.0, inY, fx - 1.25, outY, fx - 2.65, outY, side, '#111827', deform, '#e2e8f0', 0.48);
      if (!broken) {
        drawDeformedDot(ctx, fx - 1.72, (inY + 1.0) * side, 0.78, opt.lights.headlightsOn ? '#fde68a' : '#cbd5e1', deform);
        drawDeformedDot(ctx, fx - 1.75, (inY + 2.35) * side, 0.62, opt.lights.highBeam ? '#ffffff' : opt.lights.headlightsOn ? '#fef3c7' : '#94a3b8', deform);
        rrect(ctx, fx - 2.38, (outY - 0.45) * side - 0.35, 1.0, 0.7, 0.16, sig > 0.08 ? '#f59e0b' : '#b45309', deform);
      }
    }

    // Distinct stepped long rear trunk deck with chrome handle & seam
    rrect(ctx, rx + 2.0, -halfW * 0.70, -halfL * 0.56 - (rx + 2.0), halfW * 1.4, 0.3, 'rgba(255,255,255,0.06)', deform, pal.seam, 0.5);
    rrect(ctx, rx + 2.25, -1.6, 0.45, 3.2, 0.15, '#e2e8f0', deform, '#334155', 0.25);

    // Classic horizontal ribbed European taillights
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, rx + 0.9, halfW * 0.46, rx + 2.05, halfW * 0.46, rx + 2.15, halfW * 0.86, rx + 0.95, halfW * 0.86, side, '#16090c', deform, '#cbd5e1', 0.35);
      if (!broken) {
        const rb = opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d';
        mirQuad(ctx, rx + 1.05, halfW * 0.48, rx + 1.9, halfW * 0.48, rx + 1.92, halfW * 0.68, rx + 1.05, halfW * 0.68, side, rb, deform);
        mirQuad(ctx, rx + 1.05, halfW * 0.68, rx + 1.92, halfW * 0.68, rx + 1.98, halfW * 0.84, rx + 1.1, halfW * 0.84, side, sig > 0.08 ? '#f59e0b' : '#92400e', deform);
        if (opt.lights.reversing) {
          rrect(ctx, rx + 1.25, halfW * 0.49 * side - 0.25, 0.45, 0.5, 0.1, '#ffffff', deform);
        }
      }
    }
    fillPoly(ctx, [[rx + 1.55, -halfW * 0.92], [rx + 0.1, -halfW * 0.82], [rx - 0.2, 0], [rx + 0.1, halfW * 0.82], [rx + 1.55, halfW * 0.92], [rx + 1.85, halfW * 0.86], [rx + 0.8, 0], [rx + 1.85, -halfW * 0.86]], cg, deform, '#475569', 0.42);
    strokePoly(ctx, [[rx + 0.65, -halfW * 0.78], [rx + 0.12, 0], [rx + 0.65, halfW * 0.78]], '#111827', 0.55, deform);
    drawLicensePlate(ctx, rx + 1.2, 0, 0.5, 3.3, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.65, halfW * 0.48, 1.4, 0.8, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#64748b';
    const wsF = halfL * 0.39 - fc * 0.2;
    const wsR = halfL * 0.22;
    const rr = -halfL * 0.35;
    const rg = -halfL * 0.56 + rc * 0.2;
    const bhw = halfW * 0.84;
    const rhw = halfW * 0.71;
    drawMirrorPair(ctx, wsF * 0.68 + wsR * 0.32, halfW, 'square_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, woodDash: true, seatColor: '#453528',
        chromeWindowSurround: true, pillarColor: '#e2e8f0', bPillarColor: '#1e293b', cPillarWidth: 1.35,
      },
      [[wsF, -bhw * 0.9], [wsF + 0.4, 0], [wsF, bhw * 0.9], [wsR, bhw], [rr, bhw * 0.98], [rg, bhw * 0.88], [rg - 0.2, 0], [rg, -bhw * 0.88], [rr, -bhw * 0.98], [wsR, -bhw]],
      [[wsR, -rhw * 0.96], [wsR + 0.3, 0], [wsR, rhw * 0.96], [rr, rhw * 0.96], [rr - 0.25, 0], [rr, -rhw * 0.96]],
      car.roofColor || base, deform
    );
    // Chrome roof rain-gutter drip rails
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[wsR + 0.2, rhw * 0.98 * side], [rr - 0.2, rhw * 0.98 * side]], '#e2e8f0', 0.45, deform);
    }
    // Telescoping chrome whip antenna
    drawDeformedDot(ctx, halfL * 0.50, halfW * 0.74, 0.35, '#cbd5e1', deform);
    strokePoly(ctx, [[halfL * 0.50, halfW * 0.74], [halfL * 0.36, halfW * 0.74]], 'rgba(203,213,225,0.65)', 0.25, deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#64748b', (ctx, x1, x2, hw, _p, d) => {
    // Classic central raised power spine + twin side flutes
    strokePoly(ctx, [[x1 + 0.8, 0], [x2 - 0.8, 0]], 'rgba(255,255,255,0.34)', 0.75, d);
    strokePoly(ctx, [[x1 + 0.8, 0.35], [x2 - 0.8, 0.35]], 'rgba(2,6,23,0.32)', 0.32, d);
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[x1 + 1.1, hw * 0.48 * s], [x2 - 1.4, hw * 0.44 * s]], 'rgba(255,255,255,0.22)', 0.45, d);
    }
  }, 0.5),
};

// ============================================================================
// 2. NV_SEDAN_CL_VOLZHMASH_2104 — Волжмаш-2104 «Гранд» (Soviet VAZ-2105/2107)
//    Completely distinct razor-square Soviet Zhiguli geometry!
// ============================================================================
export const MODEL_VOLZHMASH_2104: BespokeModelDef = {
  type: 'nv_sedan_cl_volzhmash_2104',
  wheel: { frontXFrac: 0.62, rearXFrac: 0.60, len: 6.9, wid: 2.45, tread: 'classic', rimColor: '#94a3b8' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // Razor-sharp square Soviet corners (very tight bevels!)
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.94, 0.90, 0.75, 0.65, 0),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#b91c1c';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Iconic flat-stamped side belt crease + black rubber mudguard strip
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 1.4, halfW * 0.92 * side], [rx + 1.2, halfW * 0.92 * side]], '#111827', 0.75, deform);
      strokePoly(ctx, [[fx - 1.4, halfW * 0.85 * side], [rx + 1.2, halfW * 0.85 * side]], 'rgba(255,255,255,0.22)', 0.45, deform);
      // Black rubber rear mudflap lip peeking behind rear axle
      rrect(ctx, -halfL * 0.74, halfW * 0.92 * side - (side < 0 ? 0.55 : 0.05), 0.7, 0.6, 0.08, '#0b0f17', deform);
    }
    drawWheelArchLines(ctx, halfL * 0.62, -halfL * 0.60, halfW, 4.0, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.36, halfL * 0.01, -halfL * 0.32], halfW * 0.84, halfW * 0.98, pal.seam, deform);
    // Flat recessed Soviet metal flap door handles (black/chrome)
    drawDoorHandles(ctx, [halfL * 0.11, -halfL * 0.22], halfW * 0.87, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.64, halfW * 0.80, pal.seam, deform);
    // Characteristic black intake grille slots directly ahead of windshield
    rrect(ctx, halfL * 0.42, -halfW * 0.68, 1.4, halfW * 1.36, 0.15, '#11161f', deform);
    for (let vy = -halfW * 0.60; vy <= halfW * 0.60; vy += 0.8) {
      strokePoly(ctx, [[halfL * 0.43, vy], [halfL * 0.48, vy]], '#334155', 0.32, deform);
    }
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.48, -halfW * 0.70, fx - 2.3 - halfL * 0.48, halfW * 1.40, 0.2, '#0b0f17', deform);
    }

    // Iconic square-box slatted VAZ radiator grille
    rrect(ctx, fx - 2.2, -halfW * 0.42, 1.25, halfW * 0.84, 0.12, '#090d14', deform, '#cbd5e1', 0.5);
    for (let gy = -halfW * 0.36; gy <= halfW * 0.36; gy += 0.72) {
      strokePoly(ctx, [[fx - 2.1, gy], [fx - 1.05, gy]], '#1f2937', 0.35, deform);
    }
    // Red-on-silver upright Soviet crest emblem
    rrect(ctx, fx - 2.1, -0.45, 0.95, 0.9, 0.1, '#991b1b', deform, '#e2e8f0', 0.25);

    // Squared aluminum bumper with trademark chunky BLACK rubber overriders (клыки)
    rrect(ctx, fx - 1.25, -halfW * 0.96, 1.35, halfW * 1.92, 0.12, chromeGrad(ctx, halfW), deform, '#334155', 0.4);
    for (const side of [-1, 1] as const) {
      rrect(ctx, fx - 1.1, halfW * 0.40 * side - 0.52, 1.5, 1.04, 0.18, '#0b0f17', deform, '#334155', 0.25);
      // Rubber bumper corner wrap
      rrect(ctx, fx - 1.7, halfW * 0.88 * side - 0.35, 1.4, 0.7, 0.12, '#0b0f17', deform);
    }
    drawLicensePlate(ctx, fx - 0.65, 0, 0.52, 3.0, deform, '#991b1b');

    // Classic Zhiguli rectangular chrome bezel housing twin round glass optics + corner amber
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, fx - 2.25, (side < 0 ? -halfW * 0.88 : halfW * 0.46), 1.3, halfW * 0.42, 0.12, '#0c1018', deform, '#cbd5e1', 0.45);
      if (!broken) {
        rrect(ctx, fx - 2.1, (side < 0 ? -halfW * 0.74 : halfW * 0.49), 1.0, halfW * 0.24, 0.12, opt.lights.headlightsOn ? '#fde68a' : '#cbd5e1', deform);
        rrect(ctx, fx - 2.1, (side < 0 ? -halfW * 0.86 : halfW * 0.75), 0.9, halfW * 0.11, 0.1, sig > 0.08 ? '#f59e0b' : '#b45309', deform);
      }
    }

    // Flat squared Soviet trunk lid with central round keyhole & rectangular segmented lamps
    rrect(ctx, rx + 1.5, -halfW * 0.78, -halfL * 0.58 - (rx + 1.5), halfW * 1.56, 0.1, 'rgba(255,255,255,0.05)', deform, pal.seam, 0.55);
    drawDeformedDot(ctx, rx + 2.0, 0, 0.38, '#e2e8f0', deform, '#0f172a', 0.2);

    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 0.9, (side < 0 ? -halfW * 0.88 : halfW * 0.42), 1.0, halfW * 0.46, 0.08, '#14090c', deform, '#1e293b', 0.3);
      if (!broken) {
        const rb = opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d';
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.58 : halfW * 0.44), 0.78, halfW * 0.14, 0.06, opt.lights.reversing ? '#ffffff' : rb, deform);
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.72 : halfW * 0.58), 0.78, halfW * 0.14, 0.06, rb, deform);
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.86 : halfW * 0.72), 0.78, halfW * 0.14, 0.06, sig > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
    }
    rrect(ctx, rx + 0.05, -halfW * 0.96, 1.15, halfW * 1.92, 0.12, chromeGrad(ctx, halfW), deform, '#334155', 0.4);
    for (const side of [-1, 1] as const) {
      rrect(ctx, rx - 0.1, halfW * 0.42 * side - 0.5, 1.25, 1.0, 0.16, '#0b0f17', deform);
    }
    drawLicensePlate(ctx, rx + 1.2, 0, 0.5, 3.0, deform, '#991b1b');
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.85, -halfW * 0.52, 1.5, 0.62, false, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#b91c1c';
    const wsF = halfL * 0.42 - fc * 0.15;
    const wsR = halfL * 0.27;
    const rr = -halfL * 0.37;
    const rg = -halfL * 0.55 + rc * 0.15;
    const bhw = halfW * 0.89;
    const rhw = halfW * 0.76;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'round_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasQuarterVents: true,
        seatColor: '#5c3a21', chromeWindowSurround: true,
        pillarColor: shadePaint(base, -0.08), bPillarColor: '#0f172a', cPillarWidth: 1.4, defroster: false,
      },
      [[wsF, -bhw], [wsR, bhw], [rr, bhw], [rg, bhw * 0.96], [rg, -bhw * 0.96], [rr, -bhw], [wsR, -bhw]],
      [[wsR, -rhw], [rr, -rhw], [rr, rhw], [wsR, rhw]],
      car.roofColor || base, deform
    );
    // Noticeably wide stamped Soviet roof edge gutter
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[wsR + 0.1, rhw * 1.01 * side], [rr - 0.1, rhw * 1.01 * side]], '#0f172a', 0.42, deform);
      strokePoly(ctx, [[wsR + 0.1, rhw * 0.96 * side], [rr - 0.1, rhw * 0.96 * side]], 'rgba(255,255,255,0.28)', 0.3, deform);
    }
    // Single diagonal rear-left quarter chrome air extractor vent
    for (const side of [-1, 1] as const) {
      rrect(ctx, rr - 1.1, bhw * 0.85 * side - 0.32, 0.9, 0.64, 0.08, '#0b0f17', deform, '#cbd5e1', 0.2);
    }
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#b91c1c', (ctx, x1, x2, hw, _p, d) => {
    // Classic VAZ flat hood with bold stamped side bevel ribs
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[x1 + 0.8, hw * 0.72 * s], [x2 - 0.8, hw * 0.72 * s]], 'rgba(255,255,255,0.28)', 0.55, d);
      strokePoly(ctx, [[x1 + 0.8, hw * 0.76 * s], [x2 - 0.8, hw * 0.76 * s]], 'rgba(2,6,23,0.42)', 0.3, d);
    }
    strokePoly(ctx, [[x1 + 0.6, 0], [x2 - 0.6, 0]], 'rgba(2,6,23,0.24)', 0.4, d);
  }, 0.25),
};

// ============================================================================
// 3. CLASSIC_COMPACT — Aegis Compact H210 (Rounded 70s Fiat / VAZ-2101)
// ============================================================================
export const MODEL_CLASSIC_COMPACT: BespokeModelDef = {
  type: 'classic_compact',
  wheel: { frontXFrac: 0.63, rearXFrac: 0.61, len: 6.7, wid: 2.35, tread: 'classic', whitewall: true, rimColor: '#cbd5e1' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // Noticeably rounder, narrower tapered vintage body
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.74, 0.64, 2.7, 2.1, 0.03),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#0284c7';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.5, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    const cg = chromeGrad(ctx, halfW);

    // Classic slim curved chrome rocker strip
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[halfL * 0.36, halfW * 0.92 * side], [-halfL * 0.38, halfW * 0.92 * side]], '#e2e8f0', 0.42, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.63, -halfL * 0.61, halfW, 3.8, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.32, 0, -halfL * 0.34], halfW * 0.80, halfW * 0.94, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.10, -halfL * 0.24], halfW * 0.84, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.66, -halfW * 0.75, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.40, halfW * 0.64, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.45, -halfW * 0.62, fx - 2.6 - halfL * 0.45, halfW * 1.24, 0.5, '#0b0f17', deform);
    }

    // Oval vintage mesh grille
    rrect(ctx, fx - 2.4, -halfW * 0.36, 1.2, halfW * 0.72, 0.55, '#090d14', deform, '#e2e8f0', 0.52);
    for (let gy = -halfW * 0.28; gy <= halfW * 0.28; gy += 0.78) {
      strokePoly(ctx, [[fx - 2.25, gy], [fx - 1.35, gy]], '#cbd5e1', 0.26, deform);
    }

    // Curved chrome blade bumper with bullet overriders
    fillPoly(ctx, [[fx - 1.85, -halfW * 0.86], [fx + 0.05, -halfW * 0.70], [fx + 0.32, 0], [fx + 0.05, halfW * 0.70], [fx - 1.85, halfW * 0.86], [fx - 2.0, halfW * 0.80], [fx - 0.85, 0], [fx - 2.0, -halfW * 0.80]], cg, deform, '#475569', 0.38);
    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, fx - 0.15, halfW * 0.36 * side, 0.58, '#e2e8f0', deform, '#334155', 0.24);
    }
    drawLicensePlate(ctx, fx - 0.75, 0, 0.48, 2.8, deform);

    // Big signature SINGLE round chrome-ringed headlamps
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      drawDeformedDot(ctx, fx - 1.65, halfW * 0.56 * side, 1.55, '#0c1018', deform, '#f8fafc', 0.46);
      if (!broken) {
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.56 * side, 1.18, opt.lights.headlightsOn ? '#fde68a' : '#cbd5e1', deform);
        if (opt.lights.headlightsOn) drawDeformedDot(ctx, fx - 1.5, halfW * 0.56 * side, 0.55, '#fffbeb', deform);
      }
      drawDeformedDot(ctx, fx - 2.65, halfW * 0.76 * side, 0.48, sig > 0.08 ? '#f59e0b' : '#b45309', deform, '#0f172a', 0.2);
    }

    // Rounded rear trunk deck + slim vintage jewel taillights
    rrect(ctx, rx + 2.0, -halfW * 0.62, -halfL * 0.56 - (rx + 2.0), halfW * 1.24, 0.6, 'rgba(255,255,255,0.06)', deform, pal.seam, 0.45);
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 1.1, halfW * 0.52 * side - 0.65, 1.1, 1.3, 0.45, '#16090c', deform, '#e2e8f0', 0.34);
      if (!broken) {
        drawDeformedDot(ctx, rx + 1.65, halfW * 0.52 * side, 0.42, opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        drawDeformedDot(ctx, rx + 1.35, halfW * 0.62 * side, 0.28, sig > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
    }
    fillPoly(ctx, [[rx + 1.7, -halfW * 0.84], [rx + 0.1, -halfW * 0.68], [rx - 0.2, 0], [rx + 0.1, halfW * 0.68], [rx + 1.7, halfW * 0.84], [rx + 1.9, halfW * 0.78], [rx + 0.85, 0], [rx + 1.9, -halfW * 0.78]], cg, deform, '#475569', 0.38);
    drawLicensePlate(ctx, rx + 1.25, 0, 0.48, 2.8, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.65, halfW * 0.44, 1.2, 0.55, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#0284c7';
    const wsF = halfL * 0.40 - fc * 0.2;
    const wsR = halfL * 0.20;
    const rr = -halfL * 0.35;
    const rg = -halfL * 0.55 + rc * 0.2;
    const bhw = halfW * 0.80;
    const rhw = halfW * 0.66;
    drawMirrorPair(ctx, wsF * 0.6 + wsR * 0.4, halfW, 'round_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasQuarterVents: true,
        seatColor: '#713f12', chromeWindowSurround: true, pillarColor: '#e2e8f0', bPillarColor: '#e2e8f0', cPillarWidth: 1.0, defroster: false,
      },
      [[wsF, -bhw * 0.85], [wsF + 0.55, 0], [wsF, bhw * 0.85], [wsR, bhw], [rr, bhw * 0.94], [rg, bhw * 0.80], [rg - 0.3, 0], [rg, -bhw * 0.80], [rr, -bhw * 0.94], [wsR, -bhw]],
      [[wsR, -rhw * 0.92], [wsR + 0.5, 0], [wsR, rhw * 0.92], [rr, rhw * 0.92], [rr - 0.4, 0], [rr, -rhw * 0.92]],
      car.roofColor || base, deform
    );
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#0284c7', (ctx, x1, x2, _hw, p, d) => {
    // Classic rounded vintage bonnet with narrow center chrome spear
    strokePoly(ctx, [[x1 + 0.8, 0], [x2 - 0.9, 0]], '#e2e8f0', 0.48, d);
    strokePoly(ctx, [[x1 + 0.8, 0.32], [x2 - 0.9, 0.32]], shadePaint(p, -0.3), 0.25, d);
  }, 1.0),
};

// ============================================================================
// 4–8. DISTINCT OLD COMPACT SEDANS (Prime, Horizon, Meridian, Envoy, Aero)
// ============================================================================

export const MODEL_SEDAN_COMPACT: BespokeModelDef = {
  type: 'sedan_compact',
  wheel: { frontXFrac: 0.66, rearXFrac: 0.65, len: 7.3, wid: 2.75, tread: 'road', rimColor: '#94a3b8' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.78, 0.65, 2.3, 1.5, 0.01),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#64748b';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    drawWheelArchLines(ctx, halfL * 0.66, -halfL * 0.65, halfW, 4.1, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.36, -halfL * 0.02, -halfL * 0.36], halfW * 0.82, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.08, -halfL * 0.26], halfW * 0.86, 'body', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.66, -halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.44, halfW * 0.70, deform);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.48, -halfW * 0.64, fx - 2.6 - halfL * 0.48, halfW * 1.28, 0.4, '#0b0f17', deform);
    // Compact Rio-style upper chrome smile bar + honeycomb lower intake
    rrect(ctx, fx - 2.0, -halfW * 0.36, 0.85, halfW * 0.72, 0.3, '#0b1018', deform, '#cbd5e1', 0.38);
    rrect(ctx, fx - 1.15, -halfW * 0.56, 0.8, halfW * 1.12, 0.28, '#090d14', deform);
    drawLicensePlate(ctx, fx - 0.85, 0, 0.5, 3.0, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sg = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, fx - 2.15, halfW * 0.40, fx - 0.9, halfW * 0.44, fx - 1.65, halfW * 0.86, fx - 2.95, halfW * 0.78, side, '#0f172a', deform, '#475569', 0.32);
      if (!br) {
        strokePoly(ctx, [[fx - 1.05, halfW * 0.46 * side], [fx - 1.7, halfW * 0.82 * side]], opt.lights.drlOn ? '#f8fafc' : '#94a3b8', 0.42, deform);
        drawDeformedDot(ctx, fx - 1.75, halfW * 0.60 * side, 0.48, opt.lights.headlightsOn ? '#fef08a' : '#cbd5e1', deform);
        if (sg > 0.08) drawDeformedDot(ctx, fx - 2.45, halfW * 0.76 * side, 0.32, '#f59e0b', deform);
      }
      rrect(ctx, fx - 0.85, halfW * 0.68 * side - 0.45, 0.6, 0.9, 0.25, opt.lights.frontFogOn ? '#fef9c3' : '#1e293b', deform);
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, rx + 0.85, halfW * 0.46, rx + 1.85, halfW * 0.48, rx + 2.25, halfW * 0.82, rx + 1.05, halfW * 0.84, side, '#16090c', deform);
      if (!tb) {
        mirQuad(ctx, rx + 0.95, halfW * 0.48, rx + 1.75, halfW * 0.50, rx + 1.95, halfW * 0.70, rx + 1.0, halfW * 0.70, side, opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        mirQuad(ctx, rx + 1.0, halfW * 0.70, rx + 1.95, halfW * 0.70, rx + 2.15, halfW * 0.82, rx + 1.08, halfW * 0.82, side, ts > 0.08 ? '#f59e0b' : '#78350f', deform);
      }
    }
    rrect(ctx, rx + 0.95, -halfW * 0.30, 0.9, halfW * 0.60, 0.2, '#0f172a', deform);
    drawLicensePlate(ctx, rx + 1.05, 0, 0.48, 3.0, deform);
    endClearcoatShell(ctx, poly, polyDvs);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#64748b';
    const wsF = halfL * 0.45 - fc * 0.2;
    const wsR = halfL * 0.21;
    const rr = -halfL * 0.34;
    const rg = -halfL * 0.64 + rc * 0.2;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'modern_body', base, opt, deform, true);
    drawLayeredGreenhouse(ctx, car, { wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg, baseHalfW: halfW * 0.84, roofHalfW: halfW * 0.65, pillarColor: '#0f172a', cPillarWidth: 1.25 }, [[wsF, -halfW * 0.76], [wsF + 0.5, 0], [wsF, halfW * 0.76], [wsR, halfW * 0.84], [rr, halfW * 0.82], [rg, halfW * 0.72], [rg - 0.3, 0], [rg, -halfW * 0.72], [rr, -halfW * 0.82], [wsR, -halfW * 0.84]], [[wsR, -halfW * 0.62], [wsR + 0.4, 0], [wsR, halfW * 0.62], [rr, halfW * 0.62], [rr - 0.3, 0], [rr, -halfW * 0.62]], car.roofColor || base, deform);
    // Short black rear deck lip spoiler
    rrect(ctx, -halfL + rc + 1.0, -halfW * 0.60, 0.9, halfW * 1.2, 0.25, '#111827', deform);
    fillPoly(ctx, [[rr + 2.2, 0], [rr + 0.8, -0.4], [rr + 0.8, 0.4]], '#111827', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#64748b', (ctx, x1, x2, hw, _p, d) => {
    for (const s of [-1, 1] as const) strokePoly(ctx, [[x1 + 0.7, hw * 0.56 * s], [x2 - 1.1, hw * 0.36 * s]], 'rgba(255,255,255,0.22)', 0.45, d);
  }, 0.85),
};

export const MODEL_SEDAN_ACCENT: BespokeModelDef = {
  type: 'sedan_accent',
  wheel: { frontXFrac: 0.65, rearXFrac: 0.64, len: 7.4, wid: 2.8, tread: 'road', rimColor: '#cbd5e1' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // Sculpted fluidic waist-pinch silhouette
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.74, 0.62, 2.8, 1.9, 0.035),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1d4ed8';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    // Dramatic diagonal Fluidic shoulder crease
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[halfL * 0.44, halfW * 0.82 * side], [-halfL * 0.10, halfW * 0.90 * side], [-halfL * 0.74, halfW * 0.78 * side]], 'rgba(255,255,255,0.28)', 0.65, deform);
      strokePoly(ctx, [[halfL * 0.44, halfW * 0.86 * side], [-halfL * 0.10, halfW * 0.94 * side], [-halfL * 0.74, halfW * 0.82 * side]], pal.seamSoft, 0.35, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.65, -halfL * 0.64, halfW, 4.2, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.35, -halfL * 0.03, -halfL * 0.38], halfW * 0.80, halfW * 0.95, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.09, -halfL * 0.27], halfW * 0.85, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.65, halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.43, halfW * 0.68, deform);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.47, -halfW * 0.62, fx - 2.6 - halfL * 0.47, halfW * 1.24, 0.4, '#0b0f17', deform);
    // Cascading wide hexagonal chrome-framed mouth
    fillPoly(ctx, [[fx - 2.2, -halfW * 0.44], [fx - 0.5, -halfW * 0.58], [fx - 0.5, halfW * 0.58], [fx - 2.2, halfW * 0.44]], '#090d14', deform, '#cbd5e1', 0.46);
    for (let gy = -halfW * 0.38; gy <= halfW * 0.38; gy += 0.9) strokePoly(ctx, [[fx - 1.9, gy], [fx - 0.8, gy]], '#334155', 0.28, deform);
    drawLicensePlate(ctx, fx - 0.9, 0, 0.48, 3.1, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      // Swept-back sharp boomerang headlights
      mirQuad(ctx, fx - 1.75, halfW * 0.42, fx - 0.7, halfW * 0.48, fx - 1.85, halfW * 0.88, fx - 3.6, halfW * 0.82, side, '#0f172a', deform, '#334155', 0.32);
      if (!br) {
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.60 * side, 0.5, opt.lights.headlightsOn ? '#fef9c3' : '#cbd5e1', deform);
        strokePoly(ctx, [[fx - 1.0, halfW * 0.50 * side], [fx - 2.9, halfW * 0.80 * side]], opt.lights.drlOn ? '#e0f2fe' : '#64748b', 0.42, deform);
      }
      // Boomerang wraparound LED taillights
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, rx + 0.85, halfW * 0.44, rx + 1.8, halfW * 0.50, rx + 2.7, halfW * 0.84, rx + 1.25, halfW * 0.88, side, '#16090c', deform);
      if (!tb) {
        strokePoly(ctx, [[rx + 1.15, halfW * 0.48 * side], [rx + 1.9, halfW * 0.78 * side], [rx + 2.45, halfW * 0.82 * side]], opt.lights.braking ? '#ff4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', 0.68, deform);
        if (ts > 0.08) strokePoly(ctx, [[rx + 1.4, halfW * 0.74 * side], [rx + 2.1, halfW * 0.80 * side]], '#f59e0b', 0.52, deform);
      }
    }
    drawLicensePlate(ctx, rx + 1.05, 0, 0.48, 3.0, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.7, halfW * 0.46, 1.3, 0.7, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1d4ed8';
    const wsF = halfL * 0.44 - fc * 0.2;
    const wsR = halfL * 0.22;
    const rr = -halfL * 0.35;
    const rg = -halfL * 0.62 + rc * 0.2;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'modern_body', base, opt, deform, false);
    drawLayeredGreenhouse(ctx, car, { wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg, baseHalfW: halfW * 0.84, roofHalfW: halfW * 0.66, chromeWindowSurround: true, pillarColor: shadePaint(base, -0.05), cPillarWidth: 1.15 }, [[wsF, -halfW * 0.74], [wsF + 0.6, 0], [wsF, halfW * 0.74], [wsR, halfW * 0.84], [rr, halfW * 0.80], [rg, halfW * 0.70], [rg - 0.3, 0], [rg, -halfW * 0.70], [rr, -halfW * 0.80], [wsR, -halfW * 0.84]], [[wsR, -halfW * 0.63], [wsR + 0.45, 0], [wsR, halfW * 0.63], [rr, halfW * 0.61], [rr - 0.35, 0], [rr, -halfW * 0.61]], car.roofColor || base, deform);
    // Classic rear whip antenna
    drawDeformedDot(ctx, rr + 1.0, 0, 0.35, '#0f172a', deform);
    strokePoly(ctx, [[rr + 1.0, 0], [rr - 2.0, 0]], 'rgba(15,23,42,0.65)', 0.32, deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#1d4ed8', (ctx, x1, x2, hw, p, d) => {
    fillPoly(ctx, [[x1 + 0.8, -hw * 0.46], [x2 - 1.2, -hw * 0.30], [x2 - 1.0, 0], [x2 - 1.2, hw * 0.30], [x1 + 0.8, hw * 0.46]], shadePaint(p, 0.14), d, 'rgba(2,6,23,0.22)', 0.35);
  }, 1.0),
};

export const MODEL_SEDAN_NEXIA: BespokeModelDef = {
  type: 'sedan_nexia',
  wheel: { frontXFrac: 0.63, rearXFrac: 0.62, len: 7.0, wid: 2.55, tread: 'classic', rimColor: '#94a3b8' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // 90s Opel Kadett / Daewoo Nexia long tapered boxy sedan
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.82, 0.78, 1.3, 1.1, 0),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#475569';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    // Trademark thick black 90s plastic side rub-strips along doors
    for (const side of [-1, 1] as const) {
      rrect(ctx, -halfL * 0.56, halfW * 0.90 * side - (side < 0 ? 0.45 : 0.05), halfL * 1.10, 0.5, 0.12, '#141923', deform);
    }
    drawWheelArchLines(ctx, halfL * 0.63, -halfL * 0.62, halfW, 4.0, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.35, 0, -halfL * 0.35], halfW * 0.82, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.09, -halfL * 0.25], halfW * 0.85, 'black', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.68, halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.42, halfW * 0.70, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.46, -halfW * 0.65, fx - 2.4 - halfL * 0.46, halfW * 1.3, 0.3, '#0b0f17', deform);
    // Flat wide body-colored/dark 90s bumper + narrow dark smile grille
    rrect(ctx, fx - 1.5, -halfW * 0.94, 1.55, halfW * 1.88, 0.32, '#181e28', deform, '#090d14', 0.35);
    rrect(ctx, fx - 2.25, -halfW * 0.34, 0.82, halfW * 0.68, 0.18, '#0b1018', deform, '#94a3b8', 0.3);
    drawLicensePlate(ctx, fx - 0.85, 0, 0.48, 3.0, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sg = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, fx - 2.45, (side < 0 ? -halfW * 0.88 : halfW * 0.38), 1.25, halfW * 0.50, 0.18, '#0f172a', deform, '#94a3b8', 0.3);
      if (!br) {
        rrect(ctx, fx - 2.3, (side < 0 ? -halfW * 0.72 : halfW * 0.40), 0.95, halfW * 0.32, 0.1, opt.lights.headlightsOn ? '#fef08a' : '#cbd5e1', deform);
        rrect(ctx, fx - 2.3, (side < 0 ? -halfW * 0.86 : halfW * 0.74), 0.85, halfW * 0.12, 0.08, sg > 0.08 ? '#f59e0b' : '#b45309', deform);
      }
    }
    // ICONIC Daewoo Nexia full-width dark burgundy tail reflector garnish panel!
    rrect(ctx, rx + 0.95, -halfW * 0.86, 1.15, halfW * 1.72, 0.12, '#450a0a', deform, '#111827', 0.35);
    rrect(ctx, rx + 0.95, -2.1, 1.15, 4.2, 0.1, '#111827', deform);
    drawLicensePlate(ctx, rx + 1.15, 0, 0.48, 3.1, deform);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      if (!tb) {
        rrect(ctx, rx + 1.05, (side < 0 ? -halfW * 0.68 : halfW * 0.46), 0.9, halfW * 0.22, 0.08, opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#991b1b', deform);
        rrect(ctx, rx + 1.05, (side < 0 ? -halfW * 0.84 : halfW * 0.70), 0.9, halfW * 0.14, 0.08, ts > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
    }
    rrect(ctx, rx + 0.05, -halfW * 0.94, 1.15, halfW * 1.88, 0.25, '#181e28', deform, '#090d14', 0.35);
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.75, halfW * 0.50, 1.35, 0.65, false, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#475569';
    const wsF = halfL * 0.42 - fc * 0.2;
    const wsR = halfL * 0.22;
    const rr = -halfL * 0.35;
    const rg = -halfL * 0.61 + rc * 0.2;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'square_black', base, opt, deform, false);
    drawLayeredGreenhouse(ctx, car, { wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg, baseHalfW: halfW * 0.85, roofHalfW: halfW * 0.69, seatColor: '#334155', pillarColor: '#0f172a', cPillarWidth: 1.3 }, [[wsF, -halfW * 0.82], [wsR, halfW * 0.85], [rr, halfW * 0.84], [rg, halfW * 0.76], [rg, -halfW * 0.76], [rr, -halfW * 0.84], [wsR, -halfW * 0.85]], [[wsR, -halfW * 0.67], [rr, -halfW * 0.67], [rr, halfW * 0.67], [wsR, halfW * 0.67]], car.roofColor || base, deform);
    // Classic rear right fender whip antenna
    drawDeformedDot(ctx, -halfL * 0.74, halfW * 0.76, 0.35, '#cbd5e1', deform);
    strokePoly(ctx, [[-halfL * 0.74, halfW * 0.76], [-halfL * 0.90, halfW * 0.76]], 'rgba(203,213,225,0.65)', 0.26, deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#475569', (ctx, x1, x2, hw, _p, d) => {
    for (const s of [-1, 1] as const) strokePoly(ctx, [[x1 + 0.8, hw * 0.66 * s], [x2 - 0.8, hw * 0.66 * s]], 'rgba(255,255,255,0.16)', 0.4, d);
  }, 0.35),
};

export const MODEL_SEDAN_SAMARA: BespokeModelDef = {
  type: 'sedan_samara',
  wheel: { frontXFrac: 0.64, rearXFrac: 0.62, len: 7.0, wid: 2.55, tread: 'classic', rimColor: '#64748b' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // Sharp Soviet wedge notchback (VAZ-21099 / 2115 Samara)
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.86, 0.84, 0.85, 0.7, 0),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#dc2626';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    // Wide unpainted charcoal lower rocker & thick door moldings
    for (const side of [-1, 1] as const) {
      rrect(ctx, -halfL * 0.56, halfW * 0.88 * side - (side < 0 ? 0.68 : 0.08), halfL * 1.12, 0.76, 0.1, '#1d242e', deform, '#090d14', 0.25);
    }
    drawWheelArchLines(ctx, halfL * 0.64, -halfL * 0.62, halfW, 4.1, 'cladding', deform);
    drawDoorSeams(ctx, [halfL * 0.34, 0.02, -halfL * 0.34], halfW * 0.82, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.10, -halfL * 0.24], halfW * 0.84, 'black', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.66, halfW * 0.78, pal.seam, deform);
    // Deep recessed black cowl louver strip
    drawCowlAndNozzles(ctx, halfL * 0.42, halfW * 0.74, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.46, -halfW * 0.66, fx - 2.3 - halfL * 0.46, halfW * 1.32, 0.25, '#0b0f17', deform);
    // Unpainted matte 90s protruding bumper + wide dark nose slot
    rrect(ctx, fx - 1.65, -halfW * 0.96, 1.75, halfW * 1.92, 0.16, '#1c222c', deform, '#090d14', 0.4);
    rrect(ctx, fx - 2.25, -halfW * 0.40, 0.7, halfW * 0.80, 0.1, '#090d14', deform);
    drawLicensePlate(ctx, fx - 0.85, 0, 0.5, 3.1, deform, '#1d4ed8');
    // Sharp rectangular Soviet Samara glass lamps
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sg = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, fx - 2.4, (side < 0 ? -halfW * 0.88 : halfW * 0.42), 1.1, halfW * 0.46, 0.1, '#0b1018', deform, '#475569', 0.3);
      if (!br) {
        rrect(ctx, fx - 2.25, (side < 0 ? -halfW * 0.73 : halfW * 0.44), 0.82, halfW * 0.29, 0.08, opt.lights.headlightsOn ? '#fde68a' : '#cbd5e1', deform);
        rrect(ctx, fx - 2.25, (side < 0 ? -halfW * 0.86 : halfW * 0.75), 0.82, halfW * 0.11, 0.06, sg > 0.08 ? '#f59e0b' : '#b45309', deform);
      }
      // Classic Samara vertical slatted rear lamp block
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 0.9, (side < 0 ? -halfW * 0.88 : halfW * 0.44), 1.1, halfW * 0.44, 0.08, '#14090c', deform, '#090d14', 0.3);
      if (!tb) {
        const rb = opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d';
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.62 : halfW * 0.46), 0.9, halfW * 0.16, 0.06, rb, deform);
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.76 : halfW * 0.62), 0.9, halfW * 0.12, 0.06, opt.lights.reversing ? '#ffffff' : rb, deform);
        rrect(ctx, rx + 1.0, (side < 0 ? -halfW * 0.86 : halfW * 0.74), 0.9, halfW * 0.12, 0.06, ts > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
    }
    rrect(ctx, rx + 0.05, -halfW * 0.96, 1.35, halfW * 1.92, 0.16, '#1c222c', deform, '#090d14', 0.4);
    drawLicensePlate(ctx, rx + 1.25, 0, 0.5, 3.1, deform, '#1d4ed8');
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.8, halfW * 0.48, 1.4, 0.66, false, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#dc2626';
    const wsF = halfL * 0.42 - fc * 0.15;
    const wsR = halfL * 0.23;
    const rr = -halfL * 0.36;
    const rg = -halfL * 0.60 + rc * 0.15;
    drawMirrorPair(ctx, wsF * 0.66 + wsR * 0.34, halfW, 'square_black', base, opt, deform, false);
    drawLayeredGreenhouse(ctx, car, { wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg, baseHalfW: halfW * 0.85, roofHalfW: halfW * 0.69, seatColor: '#27303d', pillarColor: '#0f172a', cPillarWidth: 1.3 }, [[wsF, -halfW * 0.84], [wsR, halfW * 0.85], [rr, halfW * 0.84], [rg, halfW * 0.78], [rg, -halfW * 0.78], [rr, -halfW * 0.84], [wsR, -halfW * 0.85]], [[wsR, -halfW * 0.68], [rr, -halfW * 0.68], [rr, halfW * 0.68], [wsR, halfW * 0.68]], car.roofColor || base, deform);
    // Trademark Samara-2115 matte black pedestal trunk spoiler with red center brake bar
    const sx = -halfL + rc + 1.85;
    rrect(ctx, sx, -halfW * 0.72, 1.65, halfW * 1.44, 0.22, '#141a24', deform, '#334155', 0.35);
    rrect(ctx, sx + 0.3, -1.9, 0.65, 3.8, 0.1, opt.lights.braking ? '#ff3b3b' : '#7f1d1d', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#dc2626', (ctx, x1, x2, hw, _p, d) => {
    for (const s of [-1, 1] as const) strokePoly(ctx, [[x1 + 0.6, hw * 0.72 * s], [x2 - 0.6, hw * 0.70 * s]], 'rgba(2,6,23,0.34)', 0.42, d);
  }, 0.2),
};

export const MODEL_SEDAN_POLO: BespokeModelDef = {
  type: 'sedan_polo',
  wheel: { frontXFrac: 0.66, rearXFrac: 0.65, len: 7.4, wid: 2.8, tread: 'road', rimColor: '#e2e8f0' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    // Crisp German rectangular-tapered modern silhouette
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.82, 0.74, 1.5, 1.3, 0),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#e2e8f0';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    // Razor-sharp VW Tornado line running straight across fenders & doors
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 2.6, halfW * 0.88 * side], [rx + 1.8, halfW * 0.88 * side]], 'rgba(255,255,255,0.34)', 0.55, deform);
      strokePoly(ctx, [[fx - 2.6, halfW * 0.91 * side], [rx + 1.8, halfW * 0.91 * side]], pal.seam, 0.35, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.66, -halfL * 0.65, halfW, 4.2, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.36, -halfL * 0.02, -halfL * 0.37], halfW * 0.83, halfW * 0.97, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.09, -halfL * 0.27], halfW * 0.86, 'body', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.67, halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.43, halfW * 0.72, deform);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.47, -halfW * 0.66, fx - 2.5 - halfL * 0.47, halfW * 1.32, 0.35, '#0b0f17', deform);
    // Horizontal precision twin-bar chrome grille linking sharp matrix headlamps
    rrect(ctx, fx - 2.1, -halfW * 0.42, 0.9, halfW * 0.84, 0.14, '#090d14', deform);
    strokePoly(ctx, [[fx - 1.75, -halfW * 0.40], [fx - 1.75, halfW * 0.40]], '#f8fafc', 0.42, deform);
    strokePoly(ctx, [[fx - 1.38, -halfW * 0.40], [fx - 1.38, halfW * 0.40]], '#cbd5e1', 0.34, deform);
    rrect(ctx, fx - 1.05, -halfW * 0.62, 0.65, halfW * 1.24, 0.14, '#0c111a', deform);
    drawLicensePlate(ctx, fx - 0.82, 0, 0.48, 3.2, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      rrect(ctx, fx - 2.25, (side < 0 ? -halfW * 0.88 : halfW * 0.42), 1.25, halfW * 0.46, 0.16, '#0b1018', deform, '#475569', 0.3);
      if (!br) {
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.56 * side, 0.42, opt.lights.headlightsOn ? '#e0f2fe' : '#cbd5e1', deform);
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.72 * side, 0.36, opt.lights.headlightsOn ? '#ffffff' : '#94a3b8', deform);
        if (opt.lights.drlOn) strokePoly(ctx, [[fx - 1.15, halfW * 0.44 * side], [fx - 1.15, halfW * 0.86 * side]], '#f8fafc', 0.4, deform);
      }
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 0.9, (side < 0 ? -halfW * 0.88 : halfW * 0.44), 1.15, halfW * 0.44, 0.16, '#14090c', deform, '#334155', 0.28);
      if (!tb) {
        const rb = opt.lights.braking ? '#ff3b3b' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d';
        strokePoly(ctx, [[rx + 1.2, halfW * 0.48 * side], [rx + 1.85, halfW * 0.48 * side], [rx + 1.85, halfW * 0.82 * side]], rb, 0.58, deform);
        if (ts > 0.08) drawSeqStrip(ctx, rx + 1.15, halfW * 0.50 * side, rx + 1.15, halfW * 0.82 * side, 3, opt.sweep, deform);
      }
    }
    drawLicensePlate(ctx, rx + 1.05, 0, 0.48, 3.2, deform);
    endClearcoatShell(ctx, poly, polyDvs);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#e2e8f0';
    const wsF = halfL * 0.44 - fc * 0.18;
    const wsR = halfL * 0.22;
    const rr = -halfL * 0.36;
    const rg = -halfL * 0.62 + rc * 0.18;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'modern_body', base, opt, deform, true);
    drawLayeredGreenhouse(ctx, car, { wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg, baseHalfW: halfW * 0.85, roofHalfW: halfW * 0.68, pillarColor: '#0f172a', cPillarWidth: 1.2 }, [[wsF, -halfW * 0.82], [wsR, halfW * 0.85], [rr, halfW * 0.84], [rg, halfW * 0.76], [rg, -halfW * 0.76], [rr, -halfW * 0.84], [wsR, -halfW * 0.85]], [[wsR, -halfW * 0.66], [rr, -halfW * 0.66], [rr, halfW * 0.66], [wsR, halfW * 0.66]], car.roofColor || base, deform);
    fillPoly(ctx, [[rr + 2.4, 0], [rr + 0.9, -0.42], [rr + 0.9, 0.42]], '#0f172a', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#e2e8f0', (ctx, x1, x2, hw, _p, d) => {
    for (const s of [-1, 1] as const) strokePoly(ctx, [[x1 + 0.7, hw * 0.46 * s], [x2 - 0.8, hw * 0.34 * s]], 'rgba(2,6,23,0.22)', 0.42, d);
  }, 0.38),
};

// ============================================================================
// 9. WAGON_CLASSIC — Aegis Estate W210 (European Luxury Classic Touring)
// ============================================================================
export const MODEL_WAGON_CLASSIC: BespokeModelDef = {
  type: 'wagon_classic',
  wheel: { frontXFrac: 0.64, rearXFrac: 0.64, len: 7.4, wid: 2.75, tread: 'classic', rimColor: '#cbd5e1' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawClassicPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, 0.84, 0.82, 1.8, 1.0, 0),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#334155';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 2.0, halfW * 0.90 * side], [rx + 1.5, halfW * 0.90 * side]], '#cbd5e1', 0.52, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.64, -halfL * 0.64, halfW, 4.3, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.35, 0, -halfL * 0.36], halfW * 0.82, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.08, -halfL * 0.25], halfW * 0.85, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.70, halfW * 0.78, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.40, halfW * 0.72, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) rrect(ctx, halfL * 0.44, -halfW * 0.66, fx - 2.5 - halfL * 0.44, halfW * 1.32, 0.4, '#0b0f17', deform);
    const cg = chromeGrad(ctx, halfW);
    rrect(ctx, fx - 2.4, -halfW * 0.38, 1.35, halfW * 0.76, 0.35, '#090d14', deform, '#e2e8f0', 0.58);
    strokePoly(ctx, [[fx - 1.72, -halfW * 0.36], [fx - 1.72, halfW * 0.36]], '#f8fafc', 0.45, deform);
    fillPoly(ctx, [[fx - 1.6, -halfW * 0.92], [fx + 0.1, -halfW * 0.80], [fx + 0.3, 0], [fx + 0.1, halfW * 0.80], [fx - 1.6, halfW * 0.92], [fx - 1.8, halfW * 0.86], [fx - 0.85, 0], [fx - 1.8, -halfW * 0.86]], cg, deform, '#475569', 0.4);
    drawLicensePlate(ctx, fx - 0.7, 0, 0.5, 3.2, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      rrect(ctx, fx - 2.35, (side < 0 ? -halfW * 0.84 : halfW * 0.42), 1.35, halfW * 0.42, 0.28, '#111827', deform, '#e2e8f0', 0.42);
      if (!br) {
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.54 * side, 0.62, opt.lights.headlightsOn ? '#fef3c7' : '#cbd5e1', deform);
        drawDeformedDot(ctx, fx - 1.65, halfW * 0.72 * side, 0.56, opt.lights.headlightsOn ? '#fef08a' : '#94a3b8', deform);
      }
      // Tall vertical estate corner tail lamps
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 0.85, (side < 0 ? -halfW * 0.92 : halfW * 0.64), 1.55, halfW * 0.28, 0.25, '#14090c', deform, '#cbd5e1', 0.32);
      if (!tb) {
        rrect(ctx, rx + 0.95, (side < 0 ? -halfW * 0.90 : halfW * 0.66), 0.72, halfW * 0.24, 0.14, opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        rrect(ctx, rx + 1.72, (side < 0 ? -halfW * 0.90 : halfW * 0.66), 0.58, halfW * 0.24, 0.12, ts > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
    }
    fillPoly(ctx, [[rx + 1.45, -halfW * 0.92], [rx + 0.1, -halfW * 0.84], [rx - 0.15, 0], [rx + 0.1, halfW * 0.84], [rx + 1.45, halfW * 0.92], [rx + 1.65, halfW * 0.88], [rx + 0.8, 0], [rx + 1.65, -halfW * 0.88]], cg, deform, '#475569', 0.4);
    drawLicensePlate(ctx, rx + 1.05, 0, 0.48, 3.2, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.7, halfW * 0.50, 1.4, 0.78, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#334155';
    const wsF = halfL * 0.42 - fc * 0.18;
    const wsR = halfL * 0.24;
    const rr = -halfL * 0.79;
    const rg = -halfL * 0.92 + rc * 0.15;
    const bhw = halfW * 0.86;
    const rhw = halfW * 0.73;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW, 'square_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, chromeWindowSurround: true,
        seatColor: '#3f3f46', rearWiper: true, dPillarX: -halfL * 0.38, cPillarWidth: 1.25,
        pillarColor: '#0f172a', bPillarColor: '#0f172a',
      },
      [[wsF, -bhw * 0.88], [wsF + 0.35, 0], [wsF, bhw * 0.88], [wsR, bhw], [rr, bhw * 0.96], [rg, bhw * 0.86], [rg, -bhw * 0.86], [rr, -bhw * 0.96], [wsR, -bhw]],
      [[wsR, -rhw * 0.95], [wsR + 0.3, 0], [wsR, rhw * 0.95], [rr, rhw * 0.95], [rr, -rhw * 0.95]],
      car.roofColor || base, deform
    );
    // Sleek twin chrome Mercedes touring rails + 2 crossbars
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[rr + 1.2, rhw * 0.84 * side], [wsR - 1.0, rhw * 0.84 * side]], '#e2e8f0', 0.82, deform);
      for (const sx of [rr + 1.5, -halfL * 0.25, wsR - 1.4]) drawDeformedDot(ctx, sx, rhw * 0.84 * side, 0.35, '#0f172a', deform);
    }
    for (const bx of [rr + 4.0, -halfL * 0.10]) {
      strokePoly(ctx, [[bx, -rhw * 0.84], [bx, rhw * 0.84]], '#cbd5e1', 0.56, deform);
    }
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#334155', (ctx, x1, x2, hw, _p, d) => {
    strokePoly(ctx, [[x1 + 0.8, 0], [x2 - 0.8, 0]], 'rgba(255,255,255,0.32)', 0.65, d);
    for (const s of [-1, 1] as const) strokePoly(ctx, [[x1 + 1.1, hw * 0.50 * s], [x2 - 1.3, hw * 0.44 * s]], 'rgba(255,255,255,0.2)', 0.4, d);
  }, 0.55),
};

export const CLASSIC_AND_SEDAN_MODELS: BespokeModelDef[] = [
  MODEL_SEDAN_CLASSIC,
  MODEL_VOLZHMASH_2104,
  MODEL_CLASSIC_COMPACT,
  MODEL_SEDAN_COMPACT,
  MODEL_SEDAN_ACCENT,
  MODEL_SEDAN_NEXIA,
  MODEL_SEDAN_SAMARA,
  MODEL_SEDAN_POLO,
  MODEL_WAGON_CLASSIC,
];
