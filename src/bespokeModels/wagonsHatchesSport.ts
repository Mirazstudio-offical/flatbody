/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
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
  chromeGrad,
  drawCarbonPatch,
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
  cornerR = 0.7,
  transparent = false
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
  const x1 = bay.hoodX1;
  const x2 = bay.hoodX2;
  const fh = hw * 0.90;

  if (transparent) {
    const gg = ctx.createLinearGradient(x1, -hw, x2, hw);
    gg.addColorStop(0.0, 'rgba(9,16,28,0.48)');
    gg.addColorStop(0.35, 'rgba(20,38,60,0.34)');
    gg.addColorStop(0.55, 'rgba(186,230,253,0.20)');
    gg.addColorStop(1.0, 'rgba(9,16,28,0.48)');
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
      gg,
      hd,
      'rgba(148,163,184,0.42)',
      0.58
    );
  } else {
    const g = ctx.createLinearGradient(0, -hw, 0, hw);
    g.addColorStop(0.0, shadePaint(basePaint, -0.24));
    g.addColorStop(0.22, shadePaint(basePaint, 0.22));
    g.addColorStop(0.50, shadePaint(basePaint, 0.14));
    g.addColorStop(0.78, shadePaint(basePaint, 0.18));
    g.addColorStop(1.0, shadePaint(basePaint, -0.24));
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
  }
  drawDetail(ctx, x1, x2, hw, basePaint, hd);
  if (!transparent) {
    drawNativeHoodOverEffects(ctx, car, hd, hingeX, leadX, hw, hw, basePaint);
  }
}

function drawFuelFlap(ctx: CanvasRenderingContext2D, x: number, y: number, seam: string, d: (x: number, y: number) => [number, number]): void {
  rrect(ctx, x - 0.95, y - 0.65, 1.9, 1.3, 0.25, 'rgba(0,0,0,0.08)', d, seam, 0.42);
  drawDeformedDot(ctx, x + 0.5, y, 0.16, seam, d);
}

function drawCustomPoly(
  halfL: number, halfW: number, fc: number, rc: number,
  ld: number, rd: number, fld: number, frd: number, rld: number, rrd: number,
  opts: {
    noseW: number;
    tailW: number;
    frontFlare?: number;
    rearFlare?: number;
    waistPinch?: number;
    noseBevel: number;
    tailBevel: number;
    noseCurve?: number;
    tailCurve?: number;
  }
): { x: number; y: number }[] {
  const nw = halfW * opts.noseW;
  const tw = halfW * opts.tailW;
  const fw = halfW * (1 + (opts.frontFlare ?? 0));
  const rw = halfW * (1 + (opts.rearFlare ?? 0));
  const mw = halfW * (1 - (opts.waistPinch ?? 0));
  const nc = opts.noseCurve ?? 0;
  const tc = opts.tailCurve ?? 0;
  return [
    { x: halfL - fc + nc, y: 0 },
    { x: halfL - fc - opts.noseBevel * 0.28 + nc * 0.5, y: nw },
    { x: halfL - frd - opts.noseBevel, y: fw - frd * 0.35 },
    { x: halfL * 0.44, y: fw * 0.985 - rd * 0.35 },
    { x: 0, y: mw - rd * 0.35 },
    { x: -halfL * 0.44, y: rw * 0.99 - rd * 0.35 },
    { x: -halfL + rrd + opts.tailBevel, y: rw - rrd * 0.35 },
    { x: -halfL + rc + opts.tailBevel * 0.28 - tc * 0.5, y: tw },
    { x: -halfL + rc - tc, y: 0 },
    { x: -halfL + rc + opts.tailBevel * 0.28 - tc * 0.5, y: -tw },
    { x: -halfL + rld + opts.tailBevel, y: -rw + rld * 0.35 },
    { x: -halfL * 0.44, y: -rw * 0.99 + ld * 0.35 },
    { x: 0, y: -mw + ld * 0.35 },
    { x: halfL * 0.44, y: -fw * 0.985 + ld * 0.35 },
    { x: halfL - fld - opts.noseBevel, y: -fw + fld * 0.35 },
    { x: halfL - fc - opts.noseBevel * 0.28 + nc * 0.5, y: -nw },
  ];
}

// ============================================================================
// 1. NV_WAGON_CL_VOLZHMASH_2106 — Волжмаш-2106 «Турист»
//    Boxy Soviet VAZ-2102/2104/2106 wagon with twin round lamps & roof rack
// ============================================================================
export const MODEL_VOLZHMASH_2106: BespokeModelDef = {
  type: 'nv_wagon_cl_volzhmash_2106',
  wheel: { frontXFrac: 0.62, rearXFrac: 0.61, len: 6.95, wid: 2.5, tread: 'classic', whitewall: true, rimColor: '#cbd5e1' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.95, tailW: 0.96, noseBevel: 0.72, tailBevel: 0.55,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#9a3412';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 0.8, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Razor-straight Soviet Zhiguli chrome side molding with black rubber insert
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 1.8, halfW * 0.91 * side], [rx + 1.4, halfW * 0.91 * side]], '#e2e8f0', 0.62, deform);
      strokePoly(ctx, [[fx - 1.8, halfW * 0.91 * side], [rx + 1.4, halfW * 0.91 * side]], '#0f172a', 0.24, deform);
      // Lower rocker black anti-gravel strip
      strokePoly(ctx, [[halfL * 0.44, halfW * 0.97 * side], [-halfL * 0.44, halfW * 0.97 * side]], '#1e242e', 0.62, deform);
      // Vintage rubber rear mudflaps
      rrect(ctx, -halfL * 0.75, (halfW - 1.4) * side - (side < 0 ? 1.5 : 0), 0.75, 1.5, 0.12, '#0b0e14', deform);
    }
    drawWheelArchLines(ctx, halfL * 0.62, -halfL * 0.61, halfW, 4.1, 'crease', deform);
    drawDoorSeams(ctx, [halfL * 0.34, 0, -halfL * 0.36], halfW * 0.85, halfW * 0.97, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.08, -halfL * 0.27], halfW * 0.86, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.72, halfW * 0.80, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.39, halfW * 0.76, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.43, -halfW * 0.68, fx - 2.4 - halfL * 0.43, halfW * 1.36, 0.3, '#0b0f17', deform);
    }

    // Iconic VAZ-2106 black-framed rectangular chrome grille + twin red badge strip
    const cg = chromeGrad(ctx, halfW * 0.92);
    rrect(ctx, fx - 2.35, -halfW * 0.88, 1.35, halfW * 1.76, 0.2, '#0b1018', deform, '#e2e8f0', 0.56);
    for (let gy = -halfW * 0.34; gy <= halfW * 0.34; gy += 0.95) {
      strokePoly(ctx, [[fx - 2.2, gy], [fx - 1.15, gy]], '#64748b', 0.24, deform);
    }
    rrect(ctx, fx - 2.0, -0.42, 0.68, 0.84, 0.14, '#dc2626', deform, '#e2e8f0', 0.22);

    // Quad round Zhiguli 2106 headlights nestled inside chrome bezels
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      for (const yFrac of [0.51, 0.73]) {
        const hy = halfW * yFrac * side;
        drawDeformedDot(ctx, fx - 1.66, hy, 0.78, '#cbd5e1', deform, '#1e293b', 0.32);
        if (!broken) {
          drawDeformedDot(ctx, fx - 1.66, hy, 0.56, opt.lights.headlightsOn ? (yFrac < 0.6 && opt.lights.highBeam ? '#ffffff' : '#fde68a') : '#e2e8f0', deform);
        }
      }
      // Corner amber turn lamps above bumper
      rrect(ctx, fx - 1.9, (side < 0 ? -halfW * 0.90 : halfW * 0.82), 0.75, halfW * 0.08, 0.12, sig > 0.08 ? '#f59e0b' : '#b45309', deform);
    }

    // Flat chrome blade bumper with black rubber overrider guards
    rrect(ctx, fx - 0.95, -halfW * 0.96, 1.12, halfW * 1.92, 0.28, cg, deform, '#475569', 0.42);
    for (const s of [-1, 1] as const) {
      rrect(ctx, fx - 0.98, halfW * 0.38 * s - 0.52, 1.32, 1.04, 0.22, '#0f172a', deform, '#cbd5e1', 0.25);
    }
    drawLicensePlate(ctx, fx - 0.55, 0, 0.48, 3.0, deform, '#2563eb');

    // Vertical wagon tailgate chrome handle + flat rear chrome bumper w/ overriders
    rrect(ctx, rx + 0.85, -1.35, 0.42, 2.7, 0.12, '#e2e8f0', deform, '#334155', 0.2);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      rrect(ctx, rx + 0.65, (side < 0 ? -halfW * 0.93 : halfW * 0.69), 1.35, halfW * 0.24, 0.16, '#14090c', deform, '#e2e8f0', 0.32);
      if (!tb) {
        rrect(ctx, rx + 0.74, (side < 0 ? -halfW * 0.91 : halfW * 0.71), 0.58, halfW * 0.20, 0.1, opt.lights.braking ? '#ef4444' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        rrect(ctx, rx + 1.38, (side < 0 ? -halfW * 0.91 : halfW * 0.71), 0.52, halfW * 0.20, 0.1, ts > 0.08 ? '#f59e0b' : '#92400e', deform);
      }
      if (opt.lights.reversing && !tb) {
        rrect(ctx, rx + 1.35, (side < 0 ? -halfW * 0.64 : halfW * 0.56), 0.45, halfW * 0.08, 0.08, '#ffffff', deform);
      }
    }
    rrect(ctx, rx - 0.15, -halfW * 0.96, 1.05, halfW * 1.92, 0.25, cg, deform, '#475569', 0.42);
    for (const s of [-1, 1] as const) {
      rrect(ctx, rx - 0.24, halfW * 0.38 * s - 0.52, 1.24, 1.04, 0.2, '#0f172a', deform, '#cbd5e1', 0.22);
    }
    drawLicensePlate(ctx, rx + 0.65, 0, 0.45, 3.0, deform, '#dc2626');
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.85, -halfW * 0.46, 1.45, 0.72, false, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#9a3412';
    const wsF = halfL * 0.39 - fc * 0.18;
    const wsR = halfL * 0.23;
    const rr = -halfL * 0.85;
    const rg = -halfL * 0.95 + rc * 0.12;
    const bhw = halfW * 0.88;
    const rhw = halfW * 0.76;
    drawMirrorPair(ctx, wsF * 0.72 + wsR * 0.28, halfW, 'round_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasQuarterVents: true,
        chromeWindowSurround: true, seatColor: '#451a03', woodDash: true,
        rearWiper: true, dPillarX: -halfL * 0.36, cPillarWidth: 1.15,
        pillarColor: '#cbd5e1', bPillarColor: '#cbd5e1',
      },
      [[wsF, -bhw * 0.92], [wsF + 0.25, 0], [wsF, bhw * 0.92], [wsR, bhw], [rr, bhw * 0.98], [rg, bhw * 0.92], [rg, -bhw * 0.92], [rr, -bhw * 0.98], [wsR, -bhw]],
      [[wsR, -rhw * 0.96], [wsR + 0.2, 0], [wsR, rhw * 0.96], [rr, rhw * 0.96], [rr, -rhw * 0.96]],
      car.roofColor || base, deform
    );

    // Iconic full-length vintage tubular chrome luggage rack + wooden slats + strapped red jerrycan
    const rackX1 = rr + 1.5;
    const rackX2 = wsR - 2.4;
    const rackW = rhw * 0.82;
    rrect(ctx, rackX1, -rackW, rackX2 - rackX1, rackW * 2, 0.7, null, deform, '#e2e8f0', 0.65);
    for (let sx = rackX1 + 1.6; sx < rackX2 - 0.8; sx += 2.2) {
      strokePoly(ctx, [[sx, -rackW], [sx, rackW]], '#92400e', 0.75, deform);
      strokePoly(ctx, [[sx, -rackW], [sx, rackW]], 'rgba(255,255,255,0.16)', 0.18, deform);
    }
    // Strapped vintage red steel fuel jerrycan on rear-left of rack
    rrect(ctx, rackX1 + 1.4, -rackW + 0.9, 4.4, 3.2, 0.4, '#b91c1c', deform, '#450a0a', 0.35);
    strokePoly(ctx, [[rackX1 + 2.2, -rackW + 1.6], [rackX1 + 5.0, -rackW + 3.4]], '#7f1d1d', 0.42, deform);
    strokePoly(ctx, [[rackX1 + 5.0, -rackW + 1.6], [rackX1 + 2.2, -rackW + 3.4]], '#7f1d1d', 0.42, deform);
    rrect(ctx, rackX1 + 1.4, -rackW + 2.1, 4.4, 0.48, 0.1, '#111827', deform);
    // Rolled canvas tarp on right side of rack
    rrect(ctx, rackX1 + 2.2, 1.1, 6.2, 2.8, 0.85, '#78716c', deform, '#292524', 0.3);
    strokePoly(ctx, [[rackX1 + 3.4, 1.1], [rackX1 + 3.4, 3.9]], '#0f172a', 0.45, deform);
    strokePoly(ctx, [[rackX1 + 6.9, 1.1], [rackX1 + 6.9, 3.9]], '#0f172a', 0.45, deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#9a3412', (ctx, x1, x2, hw, _p, d) => {
    // Classic Soviet recessed hood gutter + center chrome bead
    strokePoly(ctx, [[x1 + 0.7, 0], [x2 - 0.7, 0]], 'rgba(255,255,255,0.3)', 0.58, d);
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[x1 + 1.0, hw * 0.56 * s], [x2 - 1.1, hw * 0.56 * s]], 'rgba(2,6,23,0.36)', 0.45, d);
      rrect(ctx, x1 + 1.4, hw * 0.25 * s - 0.65, 2.2, 1.3, 0.2, '#0f172a', d, 'rgba(148,163,184,0.2)', 0.2);
    }
  }, 0.32),
};

// ============================================================================
// 2. HATCH_HOT — Titan Vanguard GT (Compact Rally FWD Hot Hatch)
// ============================================================================
export const MODEL_HATCH_HOT: BespokeModelDef = {
  type: 'hatch_hot',
  wheel: { frontXFrac: 0.66, rearXFrac: 0.64, len: 7.4, wid: 2.95, tread: 'sport', rimColor: '#dc2626', caliperColor: '#ef4444' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.79, tailW: 0.87, frontFlare: 0.03, rearFlare: 0.02, noseBevel: 1.9, tailBevel: 1.3, noseCurve: 0.4,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#ef4444';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 1.0, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Rally black side skirts with sharp red pin stripe
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, halfL * 0.42, halfW * 0.94, halfL * 0.38, halfW * 1.03, -halfL * 0.44, halfW * 1.02, -halfL * 0.48, halfW * 0.94, side, '#0f172a', deform);
      strokePoly(ctx, [[halfL * 0.38, halfW * 0.99 * side], [-halfL * 0.44, halfW * 0.98 * side]], '#ef4444', 0.42, deform);
      // Aggressive shoulder crease
      strokePoly(ctx, [[halfL * 0.46, halfW * 0.84 * side], [-halfL * 0.72, halfW * 0.81 * side]], 'rgba(255,255,255,0.28)', 0.55, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.66, -halfL * 0.64, halfW, 4.3, 'cladding', deform);
    drawDoorSeams(ctx, [halfL * 0.30, -halfL * 0.14], halfW * 0.84, halfW * 0.97, pal.seam, deform);
    drawDoorHandles(ctx, [-halfL * 0.02], halfW * 0.87, 'body', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.60, halfW * 0.80, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.43, halfW * 0.74, deform, false);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.46, -halfW * 0.68, fx - 2.6 - halfL * 0.46, halfW * 1.36, 0.35, '#0b0f17', deform);
    }

    // Protruding matte carbon rally front splitter + red lip + honeycomb intake
    drawCarbonPatch(ctx, fx - 1.3, -halfW * 0.88, 1.9, halfW * 1.76, 0.45, deform);
    strokePoly(ctx, [[fx + 0.45, -halfW * 0.78], [fx + 0.68, 0], [fx + 0.45, halfW * 0.78]], '#ef4444', 0.65, deform);
    rrect(ctx, fx - 2.4, -halfW * 0.48, 1.25, halfW * 0.96, 0.3, '#0b0f17', deform, '#334155', 0.35);
    strokePoly(ctx, [[fx - 1.75, -halfW * 0.44], [fx - 1.75, halfW * 0.44]], '#ef4444', 0.45, deform);

    // Swept angular hot-hatch LED headlamps
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, fx - 2.9, halfW * 0.50, fx - 1.2, halfW * 0.56, fx - 1.65, halfW * 0.88, fx - 3.6, halfW * 0.84, side, '#0f172a', deform, '#475569', 0.32);
      if (!br) {
        strokePoly(ctx, [[fx - 2.75, halfW * 0.54 * side], [fx - 1.45, halfW * 0.62 * side], [fx - 1.75, halfW * 0.85 * side]], opt.lights.headlightsOn ? '#f0f9ff' : '#94a3b8', opt.lights.headlightsOn ? 0.85 : 0.45, deform);
        if (sig > 0.08) drawSeqStrip(ctx, fx - 2.55, halfW * 0.58 * side, fx - 1.7, halfW * 0.82 * side, 3, opt.sweep, deform);
      }
      // Corner brake duct triangles
      mirQuad(ctx, fx - 1.3, halfW * 0.62, fx - 0.35, halfW * 0.68, fx - 0.7, halfW * 0.86, fx - 1.5, halfW * 0.82, side, '#080b10', deform);
    }

    // Rear honeycomb diffuser + bold sculpted tail bars
    rrect(ctx, rx - 0.2, -halfW * 0.68, 1.8, halfW * 1.36, 0.35, '#0b0f17', deform, '#334155', 0.32);
    for (const fy of [-3.6, -1.8, 1.8, 3.6]) {
      strokePoly(ctx, [[rx - 0.1, fy], [rx + 1.45, fy]], '#334155', 0.36, deform);
    }
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, rx + 0.7, halfW * 0.52, rx + 2.2, halfW * 0.48, rx + 2.5, halfW * 0.88, rx + 0.9, halfW * 0.92, side, '#16080a', deform);
      if (!tb) {
        const col = opt.lights.braking ? '#ff3b30' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d';
        strokePoly(ctx, [[rx + 1.1, halfW * 0.54 * side], [rx + 1.3, halfW * 0.88 * side]], col, 0.95, deform);
        strokePoly(ctx, [[rx + 1.9, halfW * 0.54 * side], [rx + 2.0, halfW * 0.84 * side]], ts > 0.08 ? '#f59e0b' : 'rgba(120,53,15,0.35)', 0.55, deform);
      }
    }
    drawLicensePlate(ctx, rx + 1.0, 0, 0.5, 3.1, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    // Signature twin center-exit rally exhausts
    drawExhaustTip(ctx, rx - 0.9, -0.95, 1.65, 0.92, true, deform);
    drawExhaustTip(ctx, rx - 0.9, 0.95, 1.65, 0.92, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#ef4444';
    const wsF = halfL * 0.44 - fc * 0.16;
    const wsR = halfL * 0.18;
    const rr = -halfL * 0.62;
    const rg = -halfL * 0.84 + rc * 0.15;
    const bhw = halfW * 0.85;
    const rhw = halfW * 0.67;
    drawMirrorPair(ctx, wsF * 0.68 + wsR * 0.32, halfW, 'aero_carbon', base, opt, deform, true);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, sportSeats: true, accentStitch: '#ef4444',
        hasRollcage: true, rearWiper: true, seatColor: '#111827',
        pillarColor: '#090d14', bPillarColor: '#090d14', cPillarWidth: 1.5,
      },
      [[wsF, -bhw * 0.86], [wsF + 0.5, 0], [wsF, bhw * 0.86], [wsR, bhw], [rr, bhw * 0.96], [rg, bhw * 0.80], [rg - 0.25, 0], [rg, -bhw * 0.80], [rr, -bhw * 0.96], [wsR, -bhw]],
      [[wsR, -rhw * 0.94], [wsR + 0.35, 0], [wsR, rhw * 0.94], [rr, rhw * 0.92], [rr, -rhw * 0.92]],
      '#0e1218', deform
    );
    // Contrast panoramic sunroof glass panel
    rrect(ctx, wsR - 8.2, -rhw * 0.72, 6.4, rhw * 1.44, 0.9, '#0a1626', deform, 'rgba(148,163,184,0.28)', 0.32);
    strokePoly(ctx, [[wsR - 7.0, -rhw * 0.56], [wsR - 3.2, rhw * 0.28]], 'rgba(224,242,254,0.20)', 1.2, deform);
    // Huge WRC bi-plane rear roof wing with red endplates
    const wx = -halfL * 0.86;
    rrect(ctx, wx - 1.9, -rhw * 1.18, 2.55, rhw * 2.36, 0.35, '#0c1018', deform, '#334155', 0.36);
    strokePoly(ctx, [[wx - 0.25, -rhw * 1.12], [wx - 0.25, rhw * 1.12]], 'rgba(255,255,255,0.20)', 0.45, deform);
    for (const side of [-1, 1] as const) {
      rrect(ctx, wx - 2.35, (rhw * 1.18) * side - (side < 0 ? 0.55 : 0.1), 3.35, 0.65, 0.15, '#dc2626', deform, '#090d14', 0.25);
      rrect(ctx, wx + 0.35, rhw * 0.52 * side - 0.25, 1.8, 0.5, 0.1, '#0b0f17', deform);
    }
    // Center shark-fin antenna
    mirQuad(ctx, rr + 2.2, 0.45, rr + 4.4, 0.08, rr + 4.4, -0.08, rr + 2.2, -0.45, 1, '#0b0f17', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#ef4444', (ctx, x1, x2, hw, _p, d) => {
    // Twin deep matte-black rally hood heat extractors
    for (const s of [-1, 1] as const) {
      mirQuad(ctx, x1 + 1.8, hw * 0.22, x2 - 2.2, hw * 0.30, x2 - 2.8, hw * 0.64, x1 + 1.2, hw * 0.54, s, '#0c1118', d, '#334155', 0.3);
      for (let gx = x1 + 2.6; gx < x2 - 2.8; gx += 1.45) {
        strokePoly(ctx, [[gx, hw * 0.26 * s], [gx - 0.3, hw * 0.56 * s]], '#334155', 0.3, d);
      }
    }
    // Red racing center pinstripe
    strokePoly(ctx, [[x1 + 0.6, 0], [x2 - 0.6, 0]], 'rgba(255,255,255,0.22)', 0.42, d);
  }, 0.8),
};

// ============================================================================
// 3. NV_HOTHATCH_HALDEN_GTLINE — Halden GT-Line 2.0T
//    Wider German AWD hyper-hatch with matrix LEDs, blue calipers, quad ovals
// ============================================================================
export const MODEL_HALDEN_GTLINE: BespokeModelDef = {
  type: 'nv_hothatch_halden_gtline',
  wheel: { frontXFrac: 0.63, rearXFrac: 0.62, len: 7.7, wid: 3.15, tread: 'sport', rimColor: '#cbd5e1', caliperColor: '#2563eb' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.86, tailW: 0.90, frontFlare: 0.055, rearFlare: 0.06, waistPinch: 0.025, noseBevel: 1.4, tailBevel: 0.95, noseCurve: 0.2,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1d4ed8';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 1.4, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Boxed flared German fenders + lower glossy black aero blades
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[fx - 3.6, halfW * 0.91 * side], [rx + 3.0, halfW * 0.92 * side]], 'rgba(255,255,255,0.34)', 0.58, deform);
      strokePoly(ctx, [[fx - 3.6, (halfW * 0.91 + 0.34) * side], [rx + 3.0, (halfW * 0.92 + 0.34) * side]], pal.seamSoft, 0.35, deform);
      rrect(ctx, -halfL * 0.42, (halfW * 0.99) * side - (side < 0 ? 0.85 : 0), halfL * 0.82, 0.85, 0.16, '#0b1018', deform);
    }
    drawWheelArchLines(ctx, halfL * 0.63, -halfL * 0.62, halfW * 1.03, 4.6, 'crease', deform, 0.2);
    drawDoorSeams(ctx, [halfL * 0.34, -halfL * 0.06, -halfL * 0.42], halfW * 0.86, halfW * 1.01, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.07, -halfL * 0.29], halfW * 0.89, 'body', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.65, halfW * 0.84, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.42, halfW * 0.78, deform, false);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.46, -halfW * 0.70, fx - 2.4 - halfL * 0.46, halfW * 1.40, 0.35, '#0b0f17', deform);
    }

    // Wide hexagonal German single-frame grille + brushed alu trim + diamond side intakes
    rrect(ctx, fx - 2.25, -halfW * 0.54, 1.55, halfW * 1.08, 0.4, '#080c12', deform, '#cbd5e1', 0.48);
    for (let gy = -halfW * 0.44; gy <= halfW * 0.44; gy += 1.05) {
      strokePoly(ctx, [[fx - 2.15, gy], [fx - 0.85, gy]], '#1e293b', 0.26, deform);
    }
    strokePoly(ctx, [[fx - 1.5, -halfW * 0.52], [fx - 1.5, halfW * 0.52]], '#3b82f6', 0.46, deform);
    for (const side of [-1, 1] as const) {
      // Sculpted lower diamond intakes with aero strakes
      mirQuad(ctx, fx - 1.8, halfW * 0.58, fx - 0.45, halfW * 0.64, fx - 0.9, halfW * 0.92, fx - 2.15, halfW * 0.86, side, '#080b10', deform, '#64748b', 0.28);
      strokePoly(ctx, [[fx - 1.25, halfW * 0.62 * side], [fx - 1.35, halfW * 0.88 * side]], '#cbd5e1', 0.35, deform);
      // Crisp Matrix LED headlamps with twin cyan/white DRL signatures
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, fx - 2.8, halfW * 0.56, fx - 1.35, halfW * 0.56, fx - 1.65, halfW * 0.94, fx - 3.3, halfW * 0.92, side, '#0d1320', deform, '#cbd5e1', 0.34);
      if (!br) {
        for (const p of [0.64, 0.78]) {
          rrect(ctx, fx - 2.35, halfW * p * side - 0.38, 0.72, 0.76, 0.14, opt.lights.headlightsOn ? '#e0f2fe' : '#64748b', deform);
        }
        strokePoly(ctx, [[fx - 1.65, halfW * 0.58 * side], [fx - 1.88, halfW * 0.90 * side]], opt.lights.drlOn || opt.lights.headlightsOn ? '#ffffff' : '#94a3b8', 0.48, deform);
        if (sig > 0.08) drawSeqStrip(ctx, fx - 2.85, halfW * 0.62 * side, fx - 2.1, halfW * 0.90 * side, 4, opt.sweep, deform);
      }
    }
    drawLicensePlate(ctx, fx - 0.65, 0, 0.52, 3.4, deform, '#2563eb');

    // Full-width sculpted smoked LED rear lightbar + dynamic sequential strip + finned diffuser
    rrect(ctx, rx + 0.85, -halfW * 0.94, 1.35, halfW * 1.88, 0.28, '#100912', deform, '#334155', 0.32);
    const tbL = opt.lights.leftTailBroken;
    const tbR = opt.lights.rightTailBroken;
    if (!tbL && !tbR) {
      strokePoly(ctx, [[rx + 1.25, -halfW * 0.48], [rx + 1.25, halfW * 0.48]], opt.lights.positionOn || opt.lights.braking ? '#dc2626' : '#450a0a', 0.48, deform);
    }
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? tbL : tbR;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      if (!tb) {
        const col = opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#ef4444' : '#7f1d1d';
        rrect(ctx, rx + 0.95, (side < 0 ? -halfW * 0.90 : halfW * 0.50), 0.72, halfW * 0.40, 0.16, col, deform);
        if (ts > 0.08) drawSeqStrip(ctx, rx + 1.82, halfW * 0.52 * side, rx + 1.82, halfW * 0.88 * side, 4, opt.sweep, deform);
      }
    }
    rrect(ctx, rx - 0.25, -halfW * 0.76, 1.2, halfW * 1.52, 0.3, '#0a0e16', deform, '#334155', 0.32);
    for (const fy of [-4.4, -2.2, 0, 2.2, 4.4]) {
      strokePoly(ctx, [[rx - 0.2, fy], [rx + 0.85, fy]], '#475569', 0.36, deform);
    }
    drawLicensePlate(ctx, rx + 0.92, 0, 0.48, 3.2, deform, '#2563eb');
    endClearcoatShell(ctx, poly, polyDvs);
    // Signature German AWD twin wide oval exhausts
    drawExhaustTip(ctx, rx - 0.88, -halfW * 0.56, 1.55, 1.45, true, deform);
    drawExhaustTip(ctx, rx - 0.88, halfW * 0.56, 1.55, 1.45, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1d4ed8';
    const wsF = halfL * 0.41 - fc * 0.16;
    const wsR = halfL * 0.15;
    const rr = -halfL * 0.66;
    const rg = -halfL * 0.88 + rc * 0.12;
    const bhw = halfW * 0.88;
    const rhw = halfW * 0.70;
    // Signature brushed aluminum RS/GT-Line mirror caps
    drawMirrorPair(ctx, wsF * 0.66 + wsR * 0.34, halfW * 1.02, 'aluminum', base, opt, deform, true);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, sportSeats: true, accentStitch: '#3b82f6',
        rearWiper: true, seatColor: '#0f172a',
        pillarColor: '#090d14', bPillarColor: '#090d14', cPillarWidth: 1.65,
      },
      [[wsF, -bhw * 0.88], [wsF + 0.4, 0], [wsF, bhw * 0.88], [wsR, bhw], [rr, bhw * 0.96], [rg, bhw * 0.84], [rg - 0.2, 0], [rg, -bhw * 0.84], [rr, -bhw * 0.96], [wsR, -bhw]],
      [[wsR, -rhw * 0.95], [wsR + 0.3, 0], [wsR, rhw * 0.95], [rr, rhw * 0.94], [rr, -rhw * 0.94]],
      car.roofColor || base, deform
    );
    // Large flush black panoramic roof glass
    rrect(ctx, rr + 2.2, -rhw * 0.80, (wsR - rr) - 3.6, rhw * 1.60, 0.85, '#091423', deform, 'rgba(148,163,184,0.32)', 0.3);
    // Sleek split notched roof lip wing (NOT a giant WRC wing!)
    const wx = -halfL * 0.84;
    for (const s of [-1, 1] as const) {
      mirQuad(ctx, wx, rhw * 0.14, wx + 1.4, rhw * 0.18, wx + 1.5, rhw * 0.98, wx - 0.7, rhw * 1.04, s, '#0b1018', deform, '#334155', 0.32);
    }
    // Center high-mount LED brake strip
    rrect(ctx, wx + 0.55, -2.0, 0.48, 4.0, 0.12, opt.lights.braking ? '#ff2d20' : '#450a0a', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#1d4ed8', (ctx, x1, x2, hw, _p, d) => {
    // Crisp sculpted German triple power domes
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[x1 + 0.9, hw * 0.34 * s], [x2 - 1.0, hw * 0.24 * s]], 'rgba(255,255,255,0.34)', 0.62, d);
      strokePoly(ctx, [[x1 + 1.0, hw * 0.70 * s], [x2 - 1.3, hw * 0.56 * s]], 'rgba(2,6,23,0.28)', 0.4, d);
    }
  }, 0.65),
};

// ============================================================================
// 4. SPORTS — Apex GT-Coupe 3.0 (Front-engine RWD GT Track Coupe)
// ============================================================================
export const MODEL_SPORTS: BespokeModelDef = {
  type: 'sports',
  wheel: { frontXFrac: 0.68, rearXFrac: 0.64, len: 7.75, wid: 3.1, rearLen: 8.1, rearWid: 3.45, tread: 'sport', rimColor: '#f59e0b', caliperColor: '#f59e0b' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.72, tailW: 0.82, frontFlare: 0.035, rearFlare: 0.075, waistPinch: 0.055, noseBevel: 2.8, tailBevel: 1.5, noseCurve: 1.0,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#ea580c';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 1.8, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Fender side gills behind front wheels + carbon sideblades
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, halfL * 0.42, halfW * 0.90, halfL * 0.48, halfW * 0.98, halfL * 0.30, halfW * 1.02, halfL * 0.25, halfW * 0.92, side, '#0a0f18', deform);
      strokePoly(ctx, [[halfL * 0.38, halfW * 0.93 * side], [halfL * 0.28, halfW * 0.97 * side]], '#64748b', 0.3, deform);
      drawCarbonPatch(ctx, -halfL * 0.36, (halfW * 0.94) * side - (side < 0 ? 0.9 : 0), halfL * 0.62, 0.9, 0.2, deform);
      // Aggressive pinched-waist shoulder sweep
      strokePoly(ctx, [[halfL * 0.56, halfW * 0.78 * side], [0, halfW * 0.82 * side], [-halfL * 0.66, halfW * 0.92 * side]], 'rgba(255,255,255,0.3)', 0.56, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.68, -halfL * 0.64, halfW, 4.7, 'crease', deform, 1.3);
    drawDoorSeams(ctx, [halfL * 0.24, -halfL * 0.24], halfW * 0.80, halfW * 0.96, pal.seam, deform);
    drawDoorHandles(ctx, [-halfL * 0.14], halfW * 0.86, 'flush', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.56, halfW * 0.86, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.24, halfW * 0.72, deform, false);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.28, -halfW * 0.66, fx - 2.9 - halfL * 0.28, halfW * 1.32, 0.4, '#0b0f17', deform);
    }

    // Track carbon front splitter + twin dive-plane canards
    drawCarbonPatch(ctx, fx - 1.6, -halfW * 0.82, 2.5, halfW * 1.64, 0.6, deform);
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, fx - 2.4, halfW * 0.84, fx - 0.8, halfW * 0.92, fx - 1.4, halfW * 1.08, fx - 2.8, halfW * 0.98, side, '#0a0f18', deform, '#475569', 0.26);
    }
    // Deep recessed intercooler mouth
    rrect(ctx, fx - 2.8, -halfW * 0.46, 1.5, halfW * 0.92, 0.35, '#070a0f', deform, '#334155', 0.35);
    strokePoly(ctx, [[fx - 2.1, -halfW * 0.38], [fx - 2.1, halfW * 0.38]], '#94a3b8', 0.35, deform);

    // Razor-sharp swept projector headlamps
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, fx - 4.0, halfW * 0.48, fx - 1.7, halfW * 0.56, fx - 2.2, halfW * 0.86, fx - 4.6, halfW * 0.78, side, '#0b1018', deform, '#64748b', 0.32);
      if (!br) {
        drawDeformedDot(ctx, fx - 2.8, halfW * 0.68 * side, 0.62, opt.lights.headlightsOn ? '#fef3c7' : '#cbd5e1', deform);
        strokePoly(ctx, [[fx - 2.2, halfW * 0.54 * side], [fx - 3.8, halfW * 0.76 * side]], sig > 0.08 ? '#f59e0b' : opt.lights.drlOn ? '#ffffff' : '#64748b', 0.52, deform);
      }
    }

    // Track diffuser + sharp L-blade taillights
    rrect(ctx, rx - 0.15, -halfW * 0.72, 2.0, halfW * 1.44, 0.3, '#080c14', deform, '#334155', 0.32);
    for (const fy of [-4.2, -2.1, 0, 2.1, 4.2]) strokePoly(ctx, [[rx - 0.1, fy], [rx + 1.65, fy]], '#475569', 0.38, deform);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, rx + 0.8, halfW * 0.44, rx + 2.3, halfW * 0.44, rx + 2.5, halfW * 0.90, rx + 1.1, halfW * 0.92, side, '#16070a', deform);
      if (!tb) {
        const col = opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#ef4444' : '#7f1d1d';
        strokePoly(ctx, [[rx + 1.25, halfW * 0.48 * side], [rx + 1.4, halfW * 0.88 * side]], col, 0.92, deform);
        if (ts > 0.08) drawSeqStrip(ctx, rx + 2.0, halfW * 0.50 * side, rx + 2.0, halfW * 0.86 * side, 4, opt.sweep, deform);
      }
    }
    drawLicensePlate(ctx, rx + 0.95, 0, 0.48, 3.0, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    // Dual heat-tinted titanium cannon exhaust tips
    drawExhaustTip(ctx, rx - 1.1, -halfW * 0.50, 1.9, 1.15, false, deform, true);
    drawExhaustTip(ctx, rx - 1.1, halfW * 0.50, 1.9, 1.15, false, deform, true);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#ea580c';
    const wsF = halfL * 0.24 - fc * 0.14;
    const wsR = -halfL * 0.02;
    const rr = -halfL * 0.44;
    const rg = -halfL * 0.78 + rc * 0.15;
    const bhw = halfW * 0.82;
    const rhw = halfW * 0.65;
    drawMirrorPair(ctx, wsF * 0.70 + wsR * 0.30, halfW * 0.98, 'aero_carbon', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasRearBench: false, sportSeats: true,
        accentStitch: '#f59e0b', hasRollcage: true, seatColor: '#0f172a',
        pillarColor: '#090d14', cPillarWidth: 1.45,
      },
      [[wsF, -bhw * 0.84], [wsF + 0.6, 0], [wsF, bhw * 0.84], [wsR, bhw], [rr, bhw * 0.88], [rg, bhw * 0.68], [rg - 0.35, 0], [rg, -bhw * 0.68], [rr, -bhw * 0.88], [wsR, -bhw]],
      [[wsR, -rhw * 0.90], [wsR + 0.4, 0], [wsR, rhw * 0.90], [rr, rhw * 0.82], [rr, -rhw * 0.82]],
      car.roofColor || '#0f172a', deform
    );
    // Swan-neck carbon GT wing with aluminum uprights & endplates
    const wx = -halfL * 0.91;
    drawCarbonPatch(ctx, wx - 1.5, -halfW * 0.98, 2.8, halfW * 1.96, 0.4, deform, '#475569');
    for (const s of [-1, 1] as const) {
      rrect(ctx, wx + 0.6, halfW * 0.36 * s - 0.25, 2.6, 0.5, 0.1, '#94a3b8', deform);
      rrect(ctx, wx - 2.1, halfW * 0.98 * s - (s < 0 ? 0.55 : 0.08), 3.9, 0.62, 0.12, '#0b0f17', deform, '#f59e0b', 0.24);
    }
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#ea580c', (ctx, x1, x2, hw, _p, d) => {
    // Twin triangular NACA extraction ducts on long GT hood
    for (const s of [-1, 1] as const) {
      mirQuad(ctx, x1 + 2.4, hw * 0.18, x2 - 4.6, hw * 0.28, x2 - 5.2, hw * 0.56, x1 + 1.8, hw * 0.44, s, '#0a0f18', d, '#475569', 0.3);
      strokePoly(ctx, [[x1 + 2.6, hw * 0.32 * s], [x2 - 5.2, hw * 0.42 * s]], '#334155', 0.28, d);
    }
    strokePoly(ctx, [[x1 + 0.8, 0], [x2 - 1.2, 0]], 'rgba(255,255,255,0.34)', 0.62, d);
  }, 1.0),
};

// ============================================================================
// 5. NV_COUPE_KURODA_KATANA — Kuroda Katana RZ (Organic JDM Fastback Coupe)
//    Distinct double-bubble roof, quad round halo lamps, ducktail spoiler
// ============================================================================
export const MODEL_KURODA_KATANA: BespokeModelDef = {
  type: 'nv_coupe_kuroda_katana',
  wheel: { frontXFrac: 0.64, rearXFrac: 0.63, len: 7.55, wid: 2.95, rearLen: 7.85, rearWid: 3.3, tread: 'sport', rimColor: '#e2e8f0', caliperColor: '#dc2626' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.69, tailW: 0.86, frontFlare: 0.04, rearFlare: 0.06, waistPinch: 0.07, noseBevel: 3.1, tailBevel: 1.8, noseCurve: 1.2, tailCurve: 0.5,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#be123c';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 1.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Fluid organic JDM hip flares + low clean body-colored aero skirt
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[halfL * 0.52, halfW * 0.84 * side], [0, halfW * 0.78 * side], [-halfL * 0.52, halfW * 0.96 * side]], 'rgba(255,255,255,0.34)', 0.62, deform);
      rrect(ctx, halfL * 0.42, (halfW * 0.92) * side - (side < 0 ? 0.55 : 0), 2.4, 0.55, 0.14, '#0c1118', deform);
    }
    drawWheelArchLines(ctx, halfL * 0.64, -halfL * 0.63, halfW, 4.4, 'crease', deform, 1.0);
    drawDoorSeams(ctx, [halfL * 0.28, -halfL * 0.22], halfW * 0.78, halfW * 0.92, pal.seam, deform);
    drawDoorHandles(ctx, [-halfL * 0.12], halfW * 0.83, 'flush', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.52, halfW * 0.84, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.29, halfW * 0.74, deform, false);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.33, -halfW * 0.66, fx - 3.0 - halfL * 0.33, halfW * 1.32, 0.4, '#0b0f17', deform);
    }

    // Wide smiling JDM front intercooler aperture showing aluminum core & piping
    rrect(ctx, fx - 2.6, -halfW * 0.52, 1.65, halfW * 1.04, 0.55, '#070a0f', deform, '#334155', 0.34);
    rrect(ctx, fx - 2.3, -halfW * 0.36, 0.95, halfW * 0.72, 0.2, '#64748b', deform);
    for (let fy = -halfW * 0.32; fy <= halfW * 0.32; fy += 0.9) {
      strokePoly(ctx, [[fx - 2.2, fy], [fx - 1.45, fy]], '#0f172a', 0.25, deform);
    }

    // Smooth teardrop almond JDM headlights with twin internal projectors
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      const sig = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      mirQuad(ctx, fx - 4.4, halfW * 0.46, fx - 2.0, halfW * 0.44, fx - 2.5, halfW * 0.80, fx - 5.2, halfW * 0.72, side, '#0f172a', deform, '#e2e8f0', 0.32);
      if (!br) {
        drawDeformedDot(ctx, fx - 3.1, halfW * 0.58 * side, 0.62, opt.lights.headlightsOn ? '#e0f2fe' : '#cbd5e1', deform);
        drawDeformedDot(ctx, fx - 3.9, halfW * 0.67 * side, 0.48, opt.lights.highBeam ? '#ffffff' : opt.lights.headlightsOn ? '#fef3c7' : '#94a3b8', deform);
        if (sig > 0.08) drawDeformedDot(ctx, fx - 2.4, halfW * 0.50 * side, 0.38, '#f59e0b', deform);
      }
    }

    // Signature JDM black tail garnish panel with QUAD ROUND HALO taillights
    rrect(ctx, rx + 0.65, -halfW * 0.88, 1.8, halfW * 1.76, 0.5, '#090d14', deform, '#334155', 0.38);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      for (const frac of [0.46, 0.72]) {
        const ty = halfW * frac * side;
        drawDeformedDot(ctx, rx + 1.5, ty, 0.92, '#1f080d', deform, '#475569', 0.25);
        if (!tb) {
          drawDeformedDot(ctx, rx + 1.5, ty, 0.76, opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#ef4444' : '#7f1d1d', deform);
          drawDeformedDot(ctx, rx + 1.5, ty, 0.36, frac > 0.6 && ts > 0.08 ? '#f59e0b' : '#2a080e', deform);
        }
      }
    }
    drawLicensePlate(ctx, rx + 1.1, 0, 0.52, 2.8, deform, '#15803d');
    endClearcoatShell(ctx, poly, polyDvs);
    // Angled twin JDM cat-back polished cannon mufflers
    drawExhaustTip(ctx, rx - 0.95, -halfW * 0.38, 1.75, 1.05, true, deform, true);
    drawExhaustTip(ctx, rx - 0.95, halfW * 0.38, 1.75, 1.05, true, deform, true);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#be123c';
    const wsF = halfL * 0.29 - fc * 0.14;
    const wsR = halfL * 0.06;
    const rr = -halfL * 0.48;
    const rg = -halfL * 0.80 + rc * 0.15;
    const bhw = halfW * 0.82;
    const rhw = halfW * 0.64;
    drawMirrorPair(ctx, wsF * 0.72 + wsR * 0.28, halfW * 0.96, 'modern_body', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasRearBench: false, sportSeats: true,
        accentStitch: '#f43f5e', doubleBubbleRoof: true, rearWiper: true,
        seatColor: '#111827', pillarColor: '#0f172a', cPillarWidth: 1.5,
      },
      [[wsF, -bhw * 0.85], [wsF + 0.55, 0], [wsF, bhw * 0.85], [wsR, bhw], [rr, bhw * 0.88], [rg, bhw * 0.72], [rg - 0.45, 0], [rg, -bhw * 0.72], [rr, -bhw * 0.88], [wsR, -bhw]],
      [[wsR, -rhw * 0.92], [wsR + 0.4, 0], [wsR, rhw * 0.92], [rr, rhw * 0.84], [rr, -rhw * 0.84]],
      car.roofColor || base, deform
    );
    // Clean sculpted integrated ducktail lip spoiler (distinct from GT wing!)
    const dx = -halfL * 0.91;
    fillPoly(ctx, [[dx, -halfW * 0.78], [dx + 2.0, -halfW * 0.86], [dx + 2.6, 0], [dx + 2.0, halfW * 0.86], [dx, halfW * 0.78], [dx - 0.6, 0]], shadePaint(base, 0.22), deform, 'rgba(2,6,23,0.52)', 0.42);
    strokePoly(ctx, [[dx - 0.3, -halfW * 0.72], [dx - 0.5, 0], [dx - 0.3, halfW * 0.72]], 'rgba(255,255,255,0.28)', 0.4, deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#be123c', (ctx, x1, x2, hw, p, d) => {
    // Raised smooth JDM power bulge with recessed twin nose slots
    rrect(ctx, x1 + 1.2, -hw * 0.38, Math.max(4, x2 - x1 - 3.2), hw * 0.76, 1.3, shadePaint(p, 0.14), d, 'rgba(2,6,23,0.22)', 0.35);
    for (const s of [-1, 1] as const) {
      rrect(ctx, x2 - 4.4, hw * 0.18 * s - 0.55, 2.2, 1.1, 0.3, '#0b0f17', d);
    }
  }, 1.2),
};

// ============================================================================
// 6. SUPERCAR — Apex Venom GT 4.0 (Sharp LMP-Style Mid-Engine V8 Wedge)
// ============================================================================
export const MODEL_SUPERCAR: BespokeModelDef = {
  type: 'supercar',
  wheel: { frontXFrac: 0.66, rearXFrac: 0.62, len: 8.1, wid: 3.3, rearLen: 8.6, rearWid: 3.85, tread: 'sport', rimColor: '#f8fafc', caliperColor: '#facc15' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.56, tailW: 0.90, frontFlare: 0.04, rearFlare: 0.09, waistPinch: 0.06, noseBevel: 4.0, tailBevel: 1.0, noseCurve: 1.6,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#eab308';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 2.2, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Deep LMP front aero hood tunnels + sculpted carbon radiator intakes
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, fx - 6.8, halfW * 0.24, fx - 1.8, halfW * 0.36, fx - 2.4, halfW * 0.72, fx - 7.8, halfW * 0.56, side, '#0a0f18', deform, '#475569', 0.32);
      // Giant side radiator air-scoops feeding mid-engine V8
      mirQuad(ctx, halfL * 0.04, halfW * 0.80, halfL * 0.14, halfW * 0.98, -halfL * 0.28, halfW * 1.06, -halfL * 0.34, halfW * 0.84, side, '#080c14', deform, '#64748b', 0.36);
      drawCarbonPatch(ctx, -halfL * 0.30, (halfW * 0.92) * side - (side < 0 ? 1.1 : 0), halfL * 0.44, 1.1, 0.2, deform);
      // Sharp front fender crest highlight
      strokePoly(ctx, [[fx - 1.8, halfW * 0.80 * side], [halfL * 0.24, halfW * 0.96 * side]], 'rgba(255,255,255,0.42)', 0.62, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.66, -halfL * 0.62, halfW, 4.9, 'crease', deform, 1.9);
    drawDoorSeams(ctx, [halfL * 0.24, -halfL * 0.18], halfW * 0.74, halfW * 0.94, pal.seam, deform);

    // Carbon protruding aero nose splitter
    drawCarbonPatch(ctx, fx - 1.8, -halfW * 0.66, 2.8, halfW * 1.32, 0.9, deform, '#475569');
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      mirQuad(ctx, fx - 5.2, halfW * 0.46, fx - 2.4, halfW * 0.40, fx - 2.9, halfW * 0.74, fx - 6.0, halfW * 0.76, side, '#0a0f18', deform, '#94a3b8', 0.3);
      if (!br) {
        strokePoly(ctx, [[fx - 2.8, halfW * 0.48 * side], [fx - 5.4, halfW * 0.72 * side]], opt.lights.headlightsOn ? '#f0f9ff' : '#94a3b8', opt.lights.headlightsOn ? 0.95 : 0.48, deform);
        drawDeformedDot(ctx, fx - 3.6, halfW * 0.58 * side, 0.42, opt.lights.highBeam ? '#ffffff' : '#fde68a', deform);
      }
    }

    // Rear open-mesh heat extractor fascia + massive diffuser fins + thin LED blades
    rrect(ctx, rx + 0.3, -halfW * 0.90, 2.2, halfW * 1.80, 0.32, '#070a0f', deform, '#475569', 0.36);
    for (let fy = -halfW * 0.78; fy <= halfW * 0.78; fy += 1.65) {
      strokePoly(ctx, [[rx + 0.4, fy], [rx + 2.2, fy]], '#1f2937', 0.34, deform);
    }
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      if (!tb) {
        strokePoly(ctx, [[rx + 0.95, halfW * 0.34 * side], [rx + 1.05, halfW * 0.88 * side]], opt.lights.braking ? '#ff2d20' : '#ef4444', 0.9, deform);
        if (ts > 0.08) drawSeqStrip(ctx, rx + 1.6, halfW * 0.36 * side, rx + 1.6, halfW * 0.84 * side, 4, opt.sweep, deform);
      }
    }
    // Exposed mid-engine V8 plenum + heat-tinted titanium headers visible under glass hatch
    rrect(ctx, -halfL * 0.68, -halfW * 0.46, halfL * 0.50, halfW * 0.92, 0.5, '#0b0f17', deform, '#475569', 0.35);
    rrect(ctx, -halfL * 0.62, -1.65, halfL * 0.36, 3.3, 0.4, '#1f2937', deform, '#94a3b8', 0.28);
    for (const side of [-1, 1] as const) {
      for (let hx = -halfL * 0.58; hx <= -halfL * 0.30; hx += 1.75) {
        strokePoly(ctx, [[hx, 1.8 * side], [hx - 0.5, 3.3 * side]], '#f59e0b', 0.35, deform);
        drawDeformedDot(ctx, hx, 2.35 * side, 0.38, '#475569', deform);
      }
    }
    // Carbon structural X-brace over the V8
    strokePoly(ctx, [[-halfL * 0.66, -halfW * 0.42], [-halfL * 0.20, halfW * 0.42]], '#94a3b8', 0.42, deform);
    strokePoly(ctx, [[-halfL * 0.66, halfW * 0.42], [-halfL * 0.20, -halfW * 0.42]], '#94a3b8', 0.42, deform);
    endClearcoatShell(ctx, poly, polyDvs);
    // Signature twin high-exit center titanium exhaust cannons
    drawExhaustTip(ctx, rx - 0.95, -1.15, 2.0, 1.25, false, deform, true);
    drawExhaustTip(ctx, rx - 0.95, 1.15, 2.0, 1.25, false, deform, true);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, deform } = vCtx;
    const base = car.color || '#eab308';
    const wsF = halfL * 0.36 - fc * 0.14;
    const wsR = halfL * 0.08;
    const rr = -halfL * 0.20;
    const rg = -halfL * 0.30;
    const bhw = halfW * 0.78;
    const rhw = halfW * 0.58;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW * 0.96, 'aero_carbon', base, opt, deform, false);
    // Teardrop jet-fighter cockpit canopy
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasRearBench: false, sportSeats: true,
        accentStitch: '#facc15', defroster: false, seatColor: '#0f172a',
        pillarColor: '#090d14', cPillarWidth: 1.0,
      },
      [[wsF, -bhw * 0.80], [wsF + 1.0, 0], [wsF, bhw * 0.80], [wsR, bhw], [rr, bhw * 0.82], [rg, bhw * 0.58], [rg, -bhw * 0.58], [rr, -bhw * 0.82], [wsR, -bhw]],
      [[wsR, -rhw * 0.88], [wsR + 0.5, 0], [wsR, rhw * 0.88], [rr, rhw * 0.74], [rr, -rhw * 0.74]],
      '#0b1018', deform
    );
    // Iconic twin flying buttresses sweeping back from canopy to tail deck
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, rr + 0.4, rhw * 0.78, -halfL * 0.82, halfW * 0.76, -halfL * 0.82, halfW * 0.58, rr + 0.2, rhw * 0.44, side, shadePaint(base, 0.14), deform, 'rgba(2,6,23,0.48)', 0.4);
    }
    // Roof snorkel air scoop
    rrect(ctx, rr - 0.5, -1.0, 3.6, 2.0, 0.5, '#0b1018', deform, '#475569', 0.28);
    // Active rear swan-neck LMP wing
    const wx = -halfL * 0.90;
    drawCarbonPatch(ctx, wx - 1.7, -halfW * 1.04, 3.0, halfW * 2.08, 0.45, deform, '#475569');
    for (const s of [-1, 1] as const) {
      rrect(ctx, wx + 0.8, halfW * 0.28 * s - 0.28, 2.8, 0.56, 0.1, '#cbd5e1', deform);
      rrect(ctx, wx - 2.3, halfW * 1.04 * s - (s < 0 ? 0.58 : 0.08), 4.2, 0.66, 0.14, shadePaint(base, -0.05), deform, '#090d14', 0.26);
    }
  },
  // Panoramic transparent mid-engine glass cover
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#eab308', (ctx, x1, x2, hw, _p, d) => {
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[x1 + 0.9, hw * 0.84 * s], [x2 - 0.9, hw * 0.78 * s]], '#0f172a', 0.85, d);
    }
    // Slatted rear heat vents flanking glass
    for (let vx = x1 + 1.4; vx < x2 - 1.2; vx += 1.65) {
      strokePoly(ctx, [[vx, -hw * 0.52], [vx, hw * 0.52]], 'rgba(186,230,253,0.22)', 0.28, d);
    }
  }, 0.8, true),
};

// ============================================================================
// 7. NV_SUPER_ALDENBERG_HYPERION — Aldenberg Hyperion V10
//    Broader muscular hyper-GT with carbon sideblades & longitudinal V10 louvers
// ============================================================================
export const MODEL_ALDENBERG_HYPERION: BespokeModelDef = {
  type: 'nv_super_aldenberg_hyperion',
  wheel: { frontXFrac: 0.63, rearXFrac: 0.60, len: 8.35, wid: 3.45, rearLen: 8.9, rearWid: 4.1, tread: 'sport', rimColor: '#dc2626', caliperColor: '#dc2626' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.74, tailW: 0.96, frontFlare: 0.055, rearFlare: 0.115, waistPinch: 0.03, noseBevel: 2.3, tailBevel: 0.75, noseCurve: 0.65,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#334155';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 2.6, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Iconic contrasting matte-carbon hexagonal SIDEBLADES behind doors
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, halfL * 0.08, halfW * 0.78, -halfL * 0.28, halfW * 0.80, -halfL * 0.38, halfW * 1.11, halfL * 0.02, halfW * 1.05, side, '#11161f', deform, '#64748b', 0.42);
      strokePoly(ctx, [[halfL * 0.04, halfW * 0.94 * side], [-halfL * 0.30, halfW * 0.98 * side]], '#dc2626', 0.35, deform);
      // Lower widebody carbon rocker blade
      drawCarbonPatch(ctx, -halfL * 0.32, (halfW * 0.99) * side - (side < 0 ? 1.15 : 0), halfL * 0.76, 1.15, 0.18, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.63, -halfL * 0.60, halfW * 1.03, 5.1, 'crease', deform, 2.3);
    drawDoorSeams(ctx, [halfL * 0.28, -halfL * 0.02], halfW * 0.78, halfW * 1.0, pal.seam, deform);

    // Wide hexagonal hyper-GT front grille + twin razor L-shaped matrix LEDs
    rrect(ctx, fx - 2.2, -halfW * 0.48, 1.65, halfW * 0.96, 0.35, '#070a0f', deform, '#cbd5e1', 0.45);
    strokePoly(ctx, [[fx - 1.38, -halfW * 0.42], [fx - 1.38, halfW * 0.42]], '#dc2626', 0.35, deform);
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, fx - 2.1, halfW * 0.54, fx - 0.5, halfW * 0.56, fx - 0.9, halfW * 0.90, fx - 2.4, halfW * 0.88, side, '#070a0f', deform, '#475569', 0.26);
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      mirQuad(ctx, fx - 3.6, halfW * 0.52, fx - 1.9, halfW * 0.50, fx - 2.2, halfW * 0.88, fx - 4.0, halfW * 0.86, side, '#0b1018', deform, '#cbd5e1', 0.34);
      if (!br) {
        // Signature L-shaped razor DRL matrix signature
        strokePoly(ctx, [[fx - 2.35, halfW * 0.54 * side], [fx - 2.35, halfW * 0.84 * side], [fx - 3.65, halfW * 0.84 * side]], opt.lights.headlightsOn || opt.lights.drlOn ? '#ffffff' : '#94a3b8', 0.56, deform);
        drawDeformedDot(ctx, fx - 3.05, halfW * 0.66 * side, 0.48, opt.lights.highBeam ? '#e0f2fe' : '#94a3b8', deform);
      }
    }

    // Longitudinal V10 engine bay visible with signature RED valve covers
    rrect(ctx, -halfL * 0.72, -halfW * 0.50, halfL * 0.52, halfW * 1.0, 0.4, '#0b0f17', deform, '#475569', 0.35);
    for (const side of [-1, 1] as const) {
      rrect(ctx, -halfL * 0.66, 1.85 * side - (side < 0 ? 1.45 : 0), halfL * 0.40, 1.45, 0.25, '#991b1b', deform, '#ef4444', 0.22);
      for (let cx = -halfL * 0.62; cx <= -halfL * 0.32; cx += 1.45) {
        drawDeformedDot(ctx, cx, 2.55 * side, 0.24, '#e2e8f0', deform);
      }
    }
    rrect(ctx, -halfL * 0.66, -1.2, halfL * 0.40, 2.4, 0.3, '#1e293b', deform, '#94a3b8', 0.28);

    // Full-width hexagonal rear honeycomb grill + flush dynamic lightbar
    rrect(ctx, rx + 0.3, -halfW * 1.0, 2.3, halfW * 2.0, 0.28, '#090d14', deform, '#475569', 0.38);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      if (!tb) {
        strokePoly(ctx, [[rx + 1.15, halfW * 0.28 * side], [rx + 1.15, halfW * 0.94 * side]], opt.lights.braking ? '#ff2d20' : '#dc2626', 0.88, deform);
        if (ts > 0.08) drawSeqStrip(ctx, rx + 1.85, halfW * 0.30 * side, rx + 1.85, halfW * 0.92 * side, 5, opt.sweep, deform);
      }
    }
    drawLicensePlate(ctx, rx + 0.95, 0, 0.48, 3.2, deform, '#2563eb');
    endClearcoatShell(ctx, poly, polyDvs);
    // Quad wide-stance hypercar diffuser exhausts
    for (const py of [-halfW * 0.72, -halfW * 0.50, halfW * 0.50, halfW * 0.72]) {
      drawExhaustTip(ctx, rx - 0.85, py, 1.65, 1.0, true, deform);
    }
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, deform } = vCtx;
    const base = car.color || '#334155';
    const wsF = halfL * 0.39 - fc * 0.14;
    const wsR = halfL * 0.10;
    const rr = -halfL * 0.22;
    const rg = -halfL * 0.34;
    const bhw = halfW * 0.82;
    const rhw = halfW * 0.64;
    drawMirrorPair(ctx, wsF * 0.68 + wsR * 0.32, halfW * 1.02, 'aero_carbon', base, opt, deform, true);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasRearBench: false, sportSeats: true,
        accentStitch: '#dc2626', defroster: false, seatColor: '#0f172a',
        pillarColor: '#090d14', cPillarWidth: 1.2,
      },
      [[wsF, -bhw * 0.88], [wsF + 0.6, 0], [wsF, bhw * 0.88], [wsR, bhw], [rr, bhw * 0.86], [rg, bhw * 0.66], [rg, -bhw * 0.66], [rr, -bhw * 0.86], [wsR, -bhw]],
      [[wsR, -rhw * 0.90], [wsR + 0.35, 0], [wsR, rhw * 0.90], [rr, rhw * 0.82], [rr, -rhw * 0.82]],
      '#0b1018', deform
    );
    // Flush split active rear deck spoiler (distinct from Venom's tall swan-neck!)
    const wx = -halfL * 0.92;
    for (const s of [-1, 1] as const) {
      drawCarbonPatch(ctx, wx - 0.9, halfW * 0.10 * s - (s < 0 ? halfW * 0.88 : 0), 2.1, halfW * 0.88, 0.25, deform, '#475569');
    }
    // High-mounted center shark-fin dorsal stabilizer
    rrect(ctx, -halfL * 0.72, -0.32, halfL * 0.42, 0.64, 0.15, '#0b1018', deform);
  },
  // Slatted louvered engine deck cover framing the red V10
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#334155', (ctx, x1, x2, hw, _p, d) => {
    for (let lx = x1 + 1.0; lx < x2 - 0.8; lx += 1.45) {
      for (const s of [-1, 1] as const) {
        strokePoly(ctx, [[lx, hw * 0.56 * s], [lx, hw * 0.90 * s]], '#11161f', 0.88, d);
        strokePoly(ctx, [[lx + 0.24, hw * 0.56 * s], [lx + 0.24, hw * 0.90 * s]], 'rgba(148,163,184,0.22)', 0.22, d);
      }
    }
  }, 0.4, true),
};

// ============================================================================
// 8. MUSCLE_CLASSIC — Detroit Viper V8 1971 (Fastback Pony Car w/ Stripes)
// ============================================================================
export const MODEL_MUSCLE_CLASSIC: BespokeModelDef = {
  type: 'muscle_classic',
  wheel: { frontXFrac: 0.65, rearXFrac: 0.61, len: 7.9, wid: 3.1, rearLen: 8.2, rearWid: 3.55, tread: 'classic', rimColor: '#e2e8f0' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.94, tailW: 0.88, frontFlare: 0.02, rearFlare: 0.045, noseBevel: 1.05, tailBevel: 1.25,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1e40af';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 1.4, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Iconic twin racing Le Mans stripes nose-to-tail
    for (const s of [-1, 1] as const) {
      rrect(ctx, rx + 0.6, s < 0 ? -3.15 : 0.65, fx - rx - 1.2, 2.5, 0.1, '#f8fafc', deform, 'rgba(2,6,23,0.18)', 0.22);
      // Chrome lower rocker trim
      strokePoly(ctx, [[halfL * 0.42, halfW * 0.96 * s], [-halfL * 0.42, halfW * 0.96 * s]], '#e2e8f0', 0.46, deform);
    }
    drawWheelArchLines(ctx, halfL * 0.65, -halfL * 0.61, halfW, 4.6, 'crease', deform, 0.9);
    drawDoorSeams(ctx, [halfL * 0.24, -halfL * 0.22], halfW * 0.84, halfW * 0.98, pal.seam, deform);
    drawDoorHandles(ctx, [-halfL * 0.10], halfW * 0.86, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.56, halfW * 0.86, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.24, halfW * 0.76, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.28, -halfW * 0.70, fx - 2.6 - halfL * 0.28, halfW * 1.40, 0.35, '#0b0f17', deform);
    }

    // Squared blackout pony-car front fascia with recessed quad round lamps
    const cg = chromeGrad(ctx, halfW);
    rrect(ctx, fx - 2.4, -halfW * 0.92, 1.55, halfW * 1.84, 0.25, '#0b0f17', deform, '#e2e8f0', 0.55);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      for (const yFrac of [0.56, 0.76]) {
        drawDeformedDot(ctx, fx - 1.62, halfW * yFrac * side, 0.72, '#cbd5e1', deform, '#1e293b', 0.26);
        if (!br) {
          drawDeformedDot(ctx, fx - 1.62, halfW * yFrac * side, 0.52, opt.lights.headlightsOn ? (opt.lights.highBeam ? '#ffffff' : '#fde68a') : '#e2e8f0', deform);
        }
      }
    }
    rrect(ctx, fx - 0.85, -halfW * 0.95, 1.1, halfW * 1.90, 0.22, cg, deform, '#475569', 0.42);
    drawLicensePlate(ctx, fx - 0.55, 0, 0.48, 3.0, deform, '#1d4ed8');

    // Iconic 3-bar vertical pony-car taillights + deep chrome rear blade bumper
    rrect(ctx, rx + 0.8, -halfW * 0.88, 1.4, halfW * 1.76, 0.22, '#0b0f17', deform, '#e2e8f0', 0.42);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      for (const f of [0.48, 0.63, 0.78]) {
        if (!tb) {
          rrect(ctx, rx + 0.98, halfW * f * side - 0.48, 0.88, 0.96, 0.14, opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        }
      }
      if (!tb && ts > 0.08) drawSeqStrip(ctx, rx + 1.4, halfW * 0.45 * side, rx + 1.4, halfW * 0.82 * side, 3, opt.sweep, deform);
    }
    rrect(ctx, rx - 0.18, -halfW * 0.95, 1.05, halfW * 1.90, 0.22, cg, deform, '#475569', 0.42);
    drawLicensePlate(ctx, rx + 0.65, 0, 0.46, 3.0, deform, '#dc2626');
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 0.95, -halfW * 0.56, 1.75, 0.95, true, deform);
    drawExhaustTip(ctx, rx - 0.95, halfW * 0.56, 1.75, 0.95, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#1e40af';
    const wsF = halfL * 0.26 - fc * 0.15;
    const wsR = halfL * 0.03;
    const rr = -halfL * 0.44;
    const rg = -halfL * 0.76 + rc * 0.15;
    const bhw = halfW * 0.85;
    const rhw = halfW * 0.68;
    drawMirrorPair(ctx, wsF * 0.68 + wsR * 0.32, halfW, 'round_chrome', base, opt, deform, false);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, hasRearLouvers: true, defroster: false,
        chromeWindowSurround: true, seatColor: '#1f2937',
        pillarColor: '#cbd5e1', cPillarWidth: 1.55,
      },
      [[wsF, -bhw * 0.88], [wsF + 0.35, 0], [wsF, bhw * 0.88], [wsR, bhw], [rr, bhw * 0.90], [rg, bhw * 0.76], [rg, -bhw * 0.76], [rr, -bhw * 0.90], [wsR, -bhw]],
      [[wsR, -rhw * 0.94], [wsR + 0.3, 0], [wsR, rhw * 0.94], [rr, rhw * 0.88], [rr, -rhw * 0.88]],
      car.roofColor || base, deform
    );
    // Stripes carried continuously across roof
    for (const s of [-1, 1] as const) {
      rrect(ctx, rr + 0.15, s < 0 ? -3.15 : 0.65, wsR - rr - 0.1, 2.5, 0.08, '#f8fafc', deform);
    }
    // Integrated classic rear deck spoiler
    rrect(ctx, -halfL * 0.90, -halfW * 0.82, 1.55, halfW * 1.64, 0.22, '#0f172a', deform, '#475569', 0.32);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#1e40af', (ctx, x1, x2, hw, p, d) => {
    for (const s of [-1, 1] as const) {
      rrect(ctx, x1 + 0.2, s < 0 ? -3.15 : 0.65, x2 - x1 - 0.4, 2.5, 0.08, '#f8fafc', d);
    }
    // Raised chrome-trimmed cowl induction hood scoop + locking hood pins
    rrect(ctx, x1 + 1.0, -hw * 0.36, Math.max(4, x2 - x1 - 3.6), hw * 0.72, 0.5, shadePaint(p, 0.22), d, '#e2e8f0', 0.46);
    for (const s of [-1, 1] as const) {
      drawDeformedDot(ctx, x2 - 2.1, hw * 0.68 * s, 0.44, '#cbd5e1', d, '#0f172a', 0.22);
      strokePoly(ctx, [[x2 - 2.1, hw * 0.68 * s], [x2 - 1.35, hw * 0.78 * s]], '#94a3b8', 0.22, d);
    }
  }, 0.5),
};

// ============================================================================
// 9. NV_MUSCLE_CL_CALDWELL_BARRACUDA — Caldwell Barracuda 6.6 (1970 Mopar Widebody)
//    Shaker scoop, vinyl roof seam, billboard heritage stripe, fender gills
// ============================================================================
export const MODEL_CALDWELL_BARRACUDA: BespokeModelDef = {
  type: 'nv_muscle_cl_caldwell_barracuda',
  wheel: { frontXFrac: 0.63, rearXFrac: 0.60, len: 8.15, wid: 3.3, rearLen: 8.5, rearWid: 3.9, tread: 'classic', rimColor: '#f59e0b', caliperColor: '#dc2626' },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.90, tailW: 0.92, frontFlare: 0.04, rearFlare: 0.085, waistPinch: 0.04, noseBevel: 1.5, tailBevel: 0.9, noseCurve: 0.45,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#6d28d9';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 2.0, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Iconic 1970 Mopar rear BILLBOARD heritage side stripe wrapping over hips
    for (const side of [-1, 1] as const) {
      mirQuad(ctx, -halfL * 0.24, halfW * 0.84, -halfL * 0.72, halfW * 0.88, -halfL * 0.80, halfW * 1.07, -halfL * 0.30, halfW * 1.03, side, '#111827', deform);
      strokePoly(ctx, [[-halfL * 0.28, halfW * 0.94 * side], [-halfL * 0.74, halfW * 0.98 * side]], '#f8fafc', 0.42, deform);
      // Triple vertical chrome fender shark gills behind front wheels
      for (const gx of [halfL * 0.44, halfL * 0.40, halfL * 0.36]) {
        strokePoly(ctx, [[gx, halfW * 0.92 * side], [gx - 0.3, halfW * 1.01 * side]], '#e2e8f0', 0.42, deform);
      }
    }
    drawWheelArchLines(ctx, halfL * 0.63, -halfL * 0.60, halfW * 1.01, 4.9, 'crease', deform, 1.8);
    drawDoorSeams(ctx, [halfL * 0.26, -halfL * 0.20], halfW * 0.85, halfW * 1.01, pal.seam, deform);
    drawDoorHandles(ctx, [-halfL * 0.08], halfW * 0.88, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.56, halfW * 0.90, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.25, halfW * 0.78, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.29, -halfW * 0.72, fx - 2.6 - halfL * 0.29, halfW * 1.44, 0.35, '#0b0f17', deform);
    }

    // Twin chrome-rimmed deep shark-tooth front grilles + recessed single lamps
    const cg = chromeGrad(ctx, halfW);
    rrect(ctx, fx - 2.45, -halfW * 0.86, 1.5, halfW * 1.72, 0.3, '#0b0f17', deform, '#e2e8f0', 0.5);
    strokePoly(ctx, [[fx - 1.7, -halfW * 0.46], [fx - 1.7, halfW * 0.46]], '#64748b', 0.45, deform);
    for (const side of [-1, 1] as const) {
      const br = side < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      drawDeformedDot(ctx, fx - 1.72, halfW * 0.69 * side, 0.92, '#cbd5e1', deform, '#1e293b', 0.3);
      if (!br) drawDeformedDot(ctx, fx - 1.72, halfW * 0.69 * side, 0.68, opt.lights.headlightsOn ? (opt.lights.highBeam ? '#ffffff' : '#fde68a') : '#e2e8f0', deform);
    }
    // Split body-color elastomeric bumperette nose (70 Cuda signature)
    for (const s of [-1, 1] as const) {
      rrect(ctx, fx - 0.95, halfW * 0.42 * s - 0.65, 1.05, 1.3, 0.22, '#0f172a', deform, '#cbd5e1', 0.28);
    }
    drawLicensePlate(ctx, fx - 0.62, 0, 0.5, 3.0, deform, '#b45309');

    // Smoked full-width rear taillight panel with sequential triple lamps
    rrect(ctx, rx + 0.72, -halfW * 0.94, 1.6, halfW * 1.88, 0.22, '#0a070e', deform, '#e2e8f0', 0.44);
    for (const side of [-1, 1] as const) {
      const tb = side < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      const ts = side < 0 ? opt.lights.leftTurn : opt.lights.rightTurn;
      if (!tb) {
        for (const f of [0.36, 0.56, 0.76]) {
          rrect(ctx, rx + 0.92, halfW * f * side - 0.55, 0.95, 1.1, 0.14, opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
        }
        if (ts > 0.08) drawSeqStrip(ctx, rx + 1.5, halfW * 0.34 * side, rx + 1.5, halfW * 0.82 * side, 4, opt.sweep, deform);
      }
    }
    rrect(ctx, rx - 0.16, -halfW * 0.96, 0.96, halfW * 1.92, 0.22, cg, deform, '#475569', 0.42);
    drawLicensePlate(ctx, rx + 0.58, 0, 0.46, 3.0, deform, '#15803d');
    endClearcoatShell(ctx, poly, polyDvs);
    // Wide rectangular chrome exhaust tips
    drawExhaustTip(ctx, rx - 0.95, -halfW * 0.62, 1.75, 1.3, true, deform);
    drawExhaustTip(ctx, rx - 0.95, halfW * 0.62, 1.75, 1.3, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#6d28d9';
    const wsF = halfL * 0.27 - fc * 0.14;
    const wsR = halfL * 0.05;
    const rr = -halfL * 0.40;
    const rg = -halfL * 0.68 + rc * 0.15;
    const bhw = halfW * 0.87;
    const rhw = halfW * 0.70;
    drawMirrorPair(ctx, wsF * 0.68 + wsR * 0.32, halfW * 1.0, 'modern_body', base, opt, deform, false);
    // Iconic dark textured VINYL contrast roof (distinct from painted Viper fastback!)
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, chromeWindowSurround: true,
        seatColor: '#27272a', pillarColor: '#e2e8f0', cPillarWidth: 1.85,
      },
      [[wsF, -bhw * 0.90], [wsF + 0.3, 0], [wsF, bhw * 0.90], [wsR, bhw], [rr, bhw * 0.92], [rg, bhw * 0.78], [rg, -bhw * 0.78], [rr, -bhw * 0.92], [wsR, -bhw]],
      [[wsR, -rhw * 0.95], [wsR + 0.25, 0], [wsR, rhw * 0.95], [rr, rhw * 0.90], [rr, -rhw * 0.90]],
      '#111318', deform
    );
    // Center vinyl roof seam stitching lines
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[wsR - 0.5, rhw * 0.78 * s], [rr + 0.5, rhw * 0.76 * s]], 'rgba(226,232,240,0.22)', 0.34, deform);
    }
    // Elevated matte-black Go-Wing pedestal rear spoiler
    const wx = -halfL * 0.86;
    rrect(ctx, wx - 1.25, -halfW * 0.86, 2.2, halfW * 1.72, 0.25, '#0b0f17', deform, '#475569', 0.35);
    for (const s of [-1, 1] as const) {
      rrect(ctx, wx + 0.4, halfW * 0.56 * s - 0.35, 1.8, 0.7, 0.14, '#cbd5e1', deform);
    }
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#6d28d9', (ctx, x1, x2, hw, _p, d) => {
    // Matte-black hood blackout panel + protruding twin-throat HEMI SHAKER scoop
    rrect(ctx, x1 + 0.6, -hw * 0.74, Math.max(4, x2 - x1 - 1.4), hw * 1.48, 0.45, '#11161f', d, '#334155', 0.35);
    rrect(ctx, x1 + 2.4, -hw * 0.34, Math.max(4, x2 - x1 - 6.0), hw * 0.68, 0.75, '#080b10', d, '#cbd5e1', 0.45);
    for (const s of [-1, 1] as const) {
      rrect(ctx, x2 - 4.0, hw * 0.15 * s - 0.42, 1.4, 0.84, 0.2, '#dc2626', d);
      drawDeformedDot(ctx, x2 - 2.0, hw * 0.66 * s, 0.46, '#e2e8f0', d, '#090d14', 0.24);
    }
  }, 0.55),
};

// ============================================================================
// 10. PICKUP_HEAVY — Bison Heavy Duty V8 (American 1-Ton Chrome Dually Truck)
// ============================================================================
export const MODEL_PICKUP_HEAVY: BespokeModelDef = {
  type: 'pickup_heavy',
  wheel: { frontXFrac: 0.67, rearXFrac: 0.59, len: 8.8, wid: 3.6, tread: 'heavy', rimColor: '#e2e8f0', duallyRear: true, duallyOffset: 1.55 },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.96, tailW: 0.96, frontFlare: 0.02, rearFlare: 0.10, noseBevel: 0.95, tailBevel: 0.65,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#f8fafc';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 2.8, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Massive American widebody dually rear fender marker lights
    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, -halfL * 0.44, (halfW * 1.07) * side, 0.34, '#f59e0b', deform);
      drawDeformedDot(ctx, -halfL * 0.72, (halfW * 1.07) * side, 0.34, '#ef4444', deform);
      // Heavy chrome cab side steps
      rrect(ctx, -halfL * 0.10, (halfW * 0.98) * side - (side < 0 ? 0.9 : 0), halfL * 0.52, 0.9, 0.18, '#cbd5e1', deform, '#334155', 0.3);
    }
    drawWheelArchLines(ctx, halfL * 0.67, -halfL * 0.59, halfW, 5.2, 'crease', deform, 2.2);
    drawDoorSeams(ctx, [halfL * 0.42, halfL * 0.12, -halfL * 0.16], halfW * 0.85, halfW * 0.98, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.22, -halfL * 0.06], halfW * 0.88, 'chrome', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.36, halfW * 0.95, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.45, halfW * 0.78, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.49, -halfW * 0.74, fx - 2.6 - halfL * 0.49, halfW * 1.48, 0.35, '#0b0f17', deform);
    }

    // Massive American crew-cab chrome bar grille + heavy chrome bumper + red tow hooks
    const cg = chromeGrad(ctx, halfW);
    rrect(ctx, fx - 2.45, -halfW * 0.56, 1.5, halfW * 1.12, 0.25, '#0b0f17', deform, '#e2e8f0', 0.6);
    for (const gx of [fx - 2.05, fx - 1.70, fx - 1.35]) {
      strokePoly(ctx, [[gx, -halfW * 0.52], [gx, halfW * 0.52]], '#e2e8f0', 0.42, deform);
    }
    rrect(ctx, fx - 0.95, -halfW * 0.98, 1.18, halfW * 1.96, 0.28, cg, deform, '#475569', 0.45);
    for (const s of [-1, 1] as const) {
      rrect(ctx, fx - 0.4, halfW * 0.38 * s - 0.42, 0.92, 0.84, 0.2, '#dc2626', deform);
      const br = s < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      rrect(ctx, fx - 2.4, (s < 0 ? -halfW * 0.94 : halfW * 0.60), 1.45, halfW * 0.34, 0.2, '#111827', deform, '#e2e8f0', 0.4);
      if (!br) {
        rrect(ctx, fx - 2.2, (s < 0 ? -halfW * 0.90 : halfW * 0.64), 0.72, halfW * 0.26, 0.14, opt.lights.headlightsOn ? '#fef3c7' : '#cbd5e1', deform);
        drawDeformedDot(ctx, fx - 1.35, halfW * 0.78 * s, 0.38, '#f59e0b', deform);
      }
    }
    drawLicensePlate(ctx, fx - 0.55, 0, 0.5, 3.2, deform, '#1d4ed8');

    // Deep dark spray-in ribbed cargo bed + gooseneck hitch ball + 4 chrome tie-down cleats
    const bedX1 = rx + 2.2;
    const bedX2 = -halfL * 0.18;
    rrect(ctx, bedX1, -halfW * 0.84, bedX2 - bedX1, halfW * 1.68, 0.35, '#171c24', deform, '#475569', 0.45);
    for (let ry = -halfW * 0.74; ry <= halfW * 0.74; ry += 1.4) {
      strokePoly(ctx, [[bedX1 + 0.5, ry], [bedX2 - 0.5, ry]], '#252d3a', 0.42, deform);
    }
    // Center fifth-wheel / gooseneck hitch plate + ball
    const hx = (bedX1 + bedX2) * 0.52;
    rrect(ctx, hx - 2.2, -2.2, 4.4, 4.4, 0.45, '#0b0e14', deform, '#64748b', 0.32);
    drawDeformedDot(ctx, hx, 0, 0.78, '#cbd5e1', deform, '#334155', 0.25);
    for (const cx of [bedX1 + 1.2, bedX2 - 1.2]) {
      for (const s of [-1, 1] as const) {
        rrect(ctx, cx - 0.4, halfW * 0.78 * s - 0.25, 0.8, 0.5, 0.1, '#e2e8f0', deform);
      }
    }
    // Rear tailgate + chrome step bumper + vertical LED taillights
    rrect(ctx, rx + 0.95, -halfW * 0.86, 1.25, halfW * 1.72, 0.18, shadePaint(base, -0.06), deform, pal.seam, 0.45);
    for (const s of [-1, 1] as const) {
      const tb = s < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      rrect(ctx, rx + 0.9, (s < 0 ? -halfW * 0.98 : halfW * 0.84), 1.35, halfW * 0.14, 0.16, '#14090c', deform, '#cbd5e1', 0.3);
      if (!tb) {
        rrect(ctx, rx + 1.0, (s < 0 ? -halfW * 0.96 : halfW * 0.86), 0.78, halfW * 0.10, 0.08, opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
      }
    }
    rrect(ctx, rx - 0.15, -halfW * 0.98, 1.05, halfW * 1.96, 0.25, cg, deform, '#475569', 0.42);
    drawLicensePlate(ctx, rx + 0.55, 0, 0.48, 3.2, deform, '#1d4ed8');
    endClearcoatShell(ctx, poly, polyDvs);
    drawExhaustTip(ctx, rx - 1.0, halfW * 0.62, 1.8, 1.05, true, deform);
    drawExhaustTip(ctx, rx - 1.0, halfW * 0.74, 1.8, 1.05, true, deform);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, deform } = vCtx;
    const base = car.color || '#f8fafc';
    const wsF = halfL * 0.46 - fc * 0.14;
    const wsR = halfL * 0.28;
    const rr = -halfL * 0.14;
    const rg = -halfL * 0.17;
    const bhw = halfW * 0.88;
    const rhw = halfW * 0.78;
    // Signature extended dual-arm heavy-duty tow mirrors
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW * 0.99, 'tow_dual', base, opt, deform, true);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, defroster: false, seatColor: '#3f3f46',
        pillarColor: '#0f172a', bPillarColor: '#0f172a', cPillarWidth: 1.5,
      },
      [[wsF, -bhw * 0.92], [wsF + 0.3, 0], [wsF, bhw * 0.92], [wsR, bhw], [rr, bhw * 0.96], [rg, bhw * 0.92], [rg, -bhw * 0.92], [rr, -bhw * 0.96], [wsR, -bhw]],
      [[wsR, -rhw * 0.96], [wsR + 0.25, 0], [wsR, rhw * 0.96], [rr, rhw * 0.96], [rr, -rhw * 0.96]],
      car.roofColor || base, deform
    );
    // Iconic 5 amber heavy-duty DOT roof clearance marker lights
    for (const fy of [-0.62, -0.31, 0, 0.31, 0.62]) {
      rrect(ctx, wsR - 0.95, rhw * fy - 0.42, 0.75, 0.84, 0.2, '#f59e0b', deform, '#78350f', 0.22);
    }
    // Cab-rear third brake cargo lamp
    rrect(ctx, rr - 0.35, -1.65, 0.45, 3.3, 0.14, opt.lights.braking ? '#ff2d20' : '#7f1d1d', deform);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#f8fafc', (ctx, x1, x2, hw, p, d) => {
    // Bulky American turbo-diesel hood dome with chrome intake bezel
    rrect(ctx, x1 + 1.0, -hw * 0.44, Math.max(4, x2 - x1 - 2.6), hw * 0.88, 0.65, shadePaint(p, 0.14), d, 'rgba(2,6,23,0.34)', 0.4);
    rrect(ctx, x2 - 3.6, -hw * 0.30, 1.35, hw * 0.60, 0.25, '#0b0f17', d, '#e2e8f0', 0.36);
  }, 0.45),
};

// ============================================================================
// 11. NV_PICKUP_HD_IRONWOOD_MAMMOTH — Ironwood Mammoth 3500
//     Rugged industrial expedition dually: bullbar + winch, headache rack,
//     spare tire, diamond-plate tool chest, side stacks, riveted flares!
// ============================================================================
export const MODEL_IRONWOOD_MAMMOTH: BespokeModelDef = {
  type: 'nv_pickup_hd_ironwood_mammoth',
  wheel: { frontXFrac: 0.65, rearXFrac: 0.58, len: 9.2, wid: 3.85, tread: 'offroad', rimColor: '#f59e0b', duallyRear: true, duallyOffset: 1.75 },
  buildPolygon: (hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd) =>
    drawCustomPoly(hL, hW, fc, rc, ld, rd, fld, frd, rld, rrd, {
      noseW: 0.99, tailW: 0.98, frontFlare: 0.06, rearFlare: 0.13, noseBevel: 0.6, tailBevel: 0.5, noseCurve: 0.5,
    }),
  renderChassis: (vCtx, poly, polyDvs, opt) => {
    const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
    const base = car.color || '#3f6212';
    const pal = beginClearcoatShell(ctx, poly, polyDvs, halfL, halfW + 3.2, base);
    const fx = halfL - fc;
    const rx = -halfL + rc;

    // Industrial riveted matte-black widebody fender flares
    drawWheelArchLines(ctx, halfL * 0.65, -halfL * 0.58, halfW * 1.02, 5.5, 'riveted_flare', deform, 2.5);
    for (const side of [-1, 1] as const) {
      // Heavy ribbed rock slider bars
      rrect(ctx, -halfL * 0.10, (halfW * 1.02) * side - (side < 0 ? 1.0 : 0), halfL * 0.52, 1.0, 0.16, '#141923', deform, '#475569', 0.3);
    }
    drawDoorSeams(ctx, [halfL * 0.42, halfL * 0.12, -halfL * 0.16], halfW * 0.86, halfW * 1.02, pal.seam, deform);
    drawDoorHandles(ctx, [halfL * 0.22, -halfL * 0.06], halfW * 0.90, 'black', base, pal.seam, deform);
    drawFuelFlap(ctx, -halfL * 0.36, halfW * 0.98, pal.seam, deform);
    drawCowlAndNozzles(ctx, halfL * 0.45, halfW * 0.80, deform, true);
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      rrect(ctx, halfL * 0.49, -halfW * 0.76, fx - 2.6 - halfL * 0.49, halfW * 1.52, 0.35, '#0b0f17', deform);
    }

    // Matte-black industrial steel grille + protruding tubular bullbar + winch + LED lightbar
    rrect(ctx, fx - 2.45, -halfW * 0.56, 1.55, halfW * 1.12, 0.18, '#0b0f17', deform, '#334155', 0.48);
    rrect(ctx, fx - 0.95, -halfW * 1.02, 1.65, halfW * 2.04, 0.24, '#11161f', deform, '#475569', 0.45);
    // Winch drum + steel cable fairlead slot
    rrect(ctx, fx - 0.55, -2.3, 1.15, 4.6, 0.2, '#334155', deform, '#090d14', 0.3);
    for (let wy = -1.9; wy <= 1.9; wy += 0.42) strokePoly(ctx, [[fx - 0.45, wy], [fx + 0.5, wy]], '#94a3b8', 0.2, deform);
    // Amber auxiliary bullbar LED lightbar
    rrect(ctx, fx + 0.18, -3.2, 0.52, 6.4, 0.15, opt.lights.frontFogOn || opt.lights.headlightsOn ? '#fde047' : '#78350f', deform, '#090d14', 0.22);
    // Corner headlights
    for (const s of [-1, 1] as const) {
      const br = s < 0 ? opt.lights.leftHeadBroken : opt.lights.rightHeadBroken;
      rrect(ctx, fx - 2.35, (s < 0 ? -halfW * 0.96 : halfW * 0.62), 1.35, halfW * 0.34, 0.16, '#0b0f17', deform, '#64748b', 0.36);
      if (!br) {
        rrect(ctx, fx - 2.15, (s < 0 ? -halfW * 0.92 : halfW * 0.66), 0.72, halfW * 0.26, 0.1, opt.lights.headlightsOn ? '#e0f2fe' : '#94a3b8', deform);
        drawDeformedDot(ctx, fx - 1.35, halfW * 0.80 * s, 0.36, '#f59e0b', deform);
      }
    }

    // Diamond-plate aluminum cargo bed + tool chest + spare tire + headache rack
    const bedX1 = rx + 2.2;
    const bedX2 = -halfL * 0.18;
    rrect(ctx, bedX1, -halfW * 0.88, bedX2 - bedX1, halfW * 1.76, 0.28, '#1e2530', deform, '#64748b', 0.45);
    // Diamond-plate tool chest behind cab
    rrect(ctx, bedX2 - 4.2, -halfW * 0.84, 3.8, halfW * 1.68, 0.28, '#cbd5e1', deform, '#334155', 0.38);
    for (let ty = -halfW * 0.74; ty <= halfW * 0.74; ty += 1.6) {
      strokePoly(ctx, [[bedX2 - 3.6, ty], [bedX2 - 0.9, ty + 0.55]], 'rgba(51,65,85,0.34)', 0.28, deform);
    }
    // Full-size spare off-road tire mounted flat inside bed
    const sx = bedX1 + 5.6;
    drawDeformedDot(ctx, sx, 0, 4.4, '#090d14', deform, '#334155', 0.45);
    drawDeformedDot(ctx, sx, 0, 2.2, '#475569', deform, '#f59e0b', 0.35);
    // Steel bed side utility rails
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[bedX1 + 0.4, halfW * 0.85 * s], [bedX2 - 0.4, halfW * 0.85 * s]], '#94a3b8', 0.55, deform);
    }
    // Twin vertical industrial diesel exhaust stacks right behind cab!
    for (const s of [-1, 1] as const) {
      drawDeformedDot(ctx, bedX2 + 0.2, halfW * 0.78 * s, 1.05, '#cbd5e1', deform, '#0f172a', 0.36);
      drawDeformedDot(ctx, bedX2 + 0.2, halfW * 0.78 * s, 0.62, '#05070b', deform);
    }
    // Heavy black rear steel bumper + twin red recovery shackles + tailgate
    rrect(ctx, rx + 0.95, -halfW * 0.90, 1.25, halfW * 1.80, 0.16, shadePaint(base, -0.08), deform, pal.seam, 0.45);
    for (const s of [-1, 1] as const) {
      const tb = s < 0 ? opt.lights.leftTailBroken : opt.lights.rightTailBroken;
      rrect(ctx, rx + 0.85, (s < 0 ? -halfW * 0.99 : halfW * 0.84), 1.35, halfW * 0.15, 0.16, '#14090c', deform, '#64748b', 0.3);
      if (!tb) rrect(ctx, rx + 0.95, (s < 0 ? -halfW * 0.97 : halfW * 0.86), 0.78, halfW * 0.11, 0.08, opt.lights.braking ? '#ff2d20' : opt.lights.positionOn ? '#dc2626' : '#7f1d1d', deform);
      rrect(ctx, rx - 0.5, halfW * 0.42 * s - 0.4, 0.9, 0.8, 0.16, '#dc2626', deform);
    }
    rrect(ctx, rx - 0.18, -halfW * 1.02, 1.08, halfW * 2.04, 0.22, '#11161f', deform, '#475569', 0.45);
    drawLicensePlate(ctx, rx + 0.52, 0, 0.48, 3.2, deform, '#b45309');
    endClearcoatShell(ctx, poly, polyDvs);
  },
  renderUpper: (vCtx, opt) => {
    const { ctx, car, halfL, halfW, fc, deform } = vCtx;
    const base = car.color || '#3f6212';
    const wsF = halfL * 0.46 - fc * 0.14;
    const wsR = halfL * 0.28;
    const rr = -halfL * 0.14;
    const rg = -halfL * 0.17;
    const bhw = halfW * 0.90;
    const rhw = halfW * 0.80;
    drawMirrorPair(ctx, wsF * 0.65 + wsR * 0.35, halfW * 1.03, 'tow_dual', base, opt, deform, true);
    drawLayeredGreenhouse(
      ctx, car,
      {
        wsFrontX: wsF, wsRearX: wsR, roofRearX: rr, rearGlassX: rg,
        baseHalfW: bhw, roofHalfW: rhw, defroster: false, seatColor: '#1f2937',
        pillarColor: '#0f172a', bPillarColor: '#0f172a', cPillarWidth: 1.65,
      },
      [[wsF, -bhw * 0.92], [wsF + 0.3, 0], [wsF, bhw * 0.92], [wsR, bhw], [rr, bhw * 0.96], [rg, bhw * 0.92], [rg, -bhw * 0.92], [rr, -bhw * 0.96], [wsR, -bhw]],
      [[wsR, -rhw * 0.96], [wsR + 0.25, 0], [wsR, rhw * 0.96], [rr, rhw * 0.96], [rr, -rhw * 0.96]],
      car.roofColor || base, deform
    );
    // Expedition steel roof rack + triple forward off-road worklights + amber beacon bar housing
    rrect(ctx, wsR - 2.6, -rhw * 0.78, 1.5, rhw * 1.56, 0.28, '#141923', deform, '#64748b', 0.3);
    for (const fy of [-0.52, 0, 0.52]) {
      drawDeformedDot(ctx, wsR - 1.2, rhw * fy, 0.68, opt.lights.frontFogOn || opt.lights.highBeam ? '#fef9c3' : '#94a3b8', deform, '#090d14', 0.25);
    }
    // Amber utility warning beacon housing on rear of cab roof
    rrect(ctx, rr + 1.0, -rhw * 0.55, 1.35, rhw * 1.10, 0.35, '#1e293b', deform, '#475569', 0.28);
    for (const s of [-1, 1] as const) {
      rrect(ctx, rr + 1.18, rhw * 0.30 * s - 0.55, 0.98, 1.1, 0.22, '#f59e0b', deform);
    }
    // Steel headache rack cage shielding rear cab window
    rrect(ctx, rr - 0.65, -bhw * 0.92, 0.62, bhw * 1.84, 0.14, '#141923', deform, '#64748b', 0.28);
  },
  renderHood: (vCtx) => makeHood(vCtx, vCtx.car.color || '#3f6212', (ctx, x1, x2, hw, _p, d) => {
    // Twin matte industrial hood heat extractors + heavy front latch clasps
    for (const s of [-1, 1] as const) {
      rrect(ctx, x1 + 2.0, hw * 0.22 * s - (s < 0 ? 1.85 : 0), Math.max(3.5, x2 - x1 - 4.8), 1.85, 0.28, '#0e131b', d, '#475569', 0.32);
      for (let gx = x1 + 2.8; gx < x2 - 3.4; gx += 1.35) {
        strokePoly(ctx, [[gx, hw * 0.25 * s], [gx, hw * 0.52 * s]], '#334155', 0.28, d);
      }
      rrect(ctx, x2 - 2.0, hw * 0.72 * s - 0.35, 1.0, 0.7, 0.14, '#111827', d, '#94a3b8', 0.2);
    }
  }, 0.32),
};

export const WAGON_HATCH_SPORT_MODELS: BespokeModelDef[] = [
  MODEL_VOLZHMASH_2106,
  MODEL_HATCH_HOT,
  MODEL_HALDEN_GTLINE,
  MODEL_SPORTS,
  MODEL_KURODA_KATANA,
  MODEL_SUPERCAR,
  MODEL_ALDENBERG_HYPERION,
  MODEL_MUSCLE_CLASSIC,
  MODEL_CALDWELL_BARRACUDA,
  MODEL_PICKUP_HEAVY,
  MODEL_IRONWOOD_MAMMOTH,
];
