/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from '../vehicleArchetypes';
import type { Vehicle } from '../types';
import type { EngineBayBounds } from '../engineBlueprint';
import { getEngineBayLayout } from '../engineBlueprint';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
} from '../engineBayVisuals';
import {
  type Pt,
  createBodyMetallicGradient,
  createGlassGradient,
  createRoofGradient,
  drawBoxShadow,
  drawCabinInteriorHint,
  drawDeformedDot,
  drawGlassGlint,
  drawRoundedBox,
  drawSideMirrorArm,
  drawTreadedTire,
  drawWoodPlankDeck,
  drawCorrugatedDeck,
  fillPoly,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type { NewPassengerVisualSpec, NewVehicleEntry } from './types';
import {
  drawExhaustTips,
  drawFullRearLightbar,
  drawHoodSculptDetail,
  drawStyledBumper,
  drawStyledFrontLamp,
  drawStyledGrille,
  drawStyledRearLamp,
  drawWiperBlades,
  getNewVehicleLightState,
} from './opticsAndDetails';

function buildSculptedBodyPts(halfL: number, halfW: number, spec: NewPassengerVisualSpec): Pt[] {
  const nW = halfW * spec.noseWFrac;
  const tW = halfW * spec.tailWFrac;
  const nr = Math.min(spec.noseRound, nW * 0.45);
  const tr = Math.min(spec.tailRound, tW * 0.45);
  const pinch = spec.waistPinch ?? 0;
  const flare = spec.fenderFlare ?? 0;
  const fAx = halfL * 0.56;
  const rAx = -halfL * 0.56;

  return [
    [halfL, -nW + nr],
    [halfL - nr * 0.35, -nW + nr * 0.25],
    [halfL - nr, -nW],
    [fAx + 3.8, -halfW - flare * 0.55],
    [fAx, -halfW - flare],
    [fAx - 3.8, -halfW - flare * 0.35],
    [0, -halfW + pinch],
    [rAx + 3.8, -halfW - flare * 0.35],
    [rAx, -halfW - flare],
    [rAx - 3.8, -halfW - flare * 0.55],
    [-halfL + tr, -tW],
    [-halfL + tr * 0.35, -tW + tr * 0.25],
    [-halfL, -tW + tr],
    [-halfL, tW - tr],
    [-halfL + tr * 0.35, tW - tr * 0.25],
    [-halfL + tr, tW],
    [rAx - 3.8, halfW + flare * 0.55],
    [rAx, halfW + flare],
    [rAx + 3.8, halfW + flare * 0.35],
    [0, halfW - pinch],
    [fAx - 3.8, halfW + flare * 0.35],
    [fAx, halfW + flare],
    [fAx + 3.8, halfW + flare * 0.55],
    [halfL - nr, nW],
    [halfL - nr * 0.35, nW - nr * 0.25],
    [halfL, nW - nr],
  ];
}

export function computeNewPassengerEngineBay(
  entry: NewVehicleEntry,
  halfL: number,
  halfW: number,
  fc: number,
  rc: number
): EngineBayBounds {
  const spec = entry.passenger!;
  const zone = spec.bayZone ?? (spec.midEngine ? 'mid_rear' : spec.rearEngine ? 'rear' : spec.isEv ? 'none' : 'front');
  if (zone === 'none') {
    return {
      zone: 'none', bayX1: 0, bayX2: 0, bayHalfW: 0, hoodX1: 0, hoodX2: 0, hoodHalfW: 0,
      hingeSide: 'rear', isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: false, isCabOver: false,
    };
  }
  if (zone === 'mid_rear' || zone === 'rear') {
    const x1 = -halfL + rc + 1.8;
    const x2 = halfL * spec.rearGlassFrac - 0.6;
    const hw = halfW * 0.64;
    return {
      zone,
      bayX1: Math.min(x1, x2) + 0.6,
      bayX2: Math.max(x1, x2) - 0.6,
      bayHalfW: hw - 0.6,
      hoodX1: Math.min(x1, x2),
      hoodX2: Math.max(x1, x2),
      hoodHalfW: hw,
      hingeSide: spec.hingeSide ?? 'front',
      isTransparentCover: !!spec.isTransparentCover,
      isNarrowTractorBonnet: false,
      isTruckHood: false,
      isCabOver: false,
    };
  }
  const hoodX1 = halfL * spec.wsFrontFrac + 0.3;
  const hoodX2 = halfL - fc - 1.5;
  const hoodHalfW = halfW * (spec.noseWFrac * 0.72);
  return {
    zone: 'front',
    bayX1: Math.min(hoodX1, hoodX2 - 1) + 0.5,
    bayX2: Math.max(hoodX1 + 1.2, hoodX2) - 0.6,
    bayHalfW: Math.max(3.0, hoodHalfW - 0.5),
    hoodX1: Math.min(hoodX1, hoodX2 - 1),
    hoodX2: Math.max(hoodX1 + 1.2, hoodX2),
    hoodHalfW,
    hingeSide: spec.hingeSide ?? 'rear',
    isTransparentCover: false,
    isNarrowTractorBonnet: false,
    isTruckHood: spec.bodyClass === 'pickup' && !!spec.dually,
    isCabOver: false,
  };
}

export function renderNewPassengerWheels(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, deform } = vCtx;
  const spec = entry.passenger!;
  const isHeavy = !!spec.dually;
  const isOff = spec.tireStyle === 'offroad' || spec.tireStyle === 'heavy_dually';
  const isSport = spec.tireStyle === 'sport';
  const isMicro = spec.bodyClass === 'micro';

  const wheelL = isHeavy ? 9.6 : isOff ? 8.6 : isSport ? 8.1 : isMicro ? 6.2 : 7.6;
  const wheelW = isHeavy ? 3.2 : isOff ? 3.4 : isSport ? 3.3 : isMicro ? 2.2 : 2.85;
  const fAx = halfL * (spec.midEngine ? 0.62 : 0.60);
  const rAx = -halfL * (spec.midEngine ? 0.60 : 0.60);
  const trackY = halfW + (spec.fenderFlare ?? 0) * 0.4 - wheelW * 0.58;
  const tread: 'road' | 'agri' | 'slick' = isOff ? 'agri' : isSport ? 'slick' : 'road';
  const rimCol = spec.chromeTrim ? '#cbd5e1' : isSport ? '#475569' : '#94a3b8';

  const drawW = (wx: number, wy: number, ang: number) => {
    const [dx, dy] = deform(wx, wy);
    drawTreadedTire(ctx, dx, dy, wheelL, wheelW, ang, tread, rimCol);
  };
  drawW(rAx, -trackY, 0);
  drawW(rAx, trackY, 0);
  if (isHeavy) {
    drawW(rAx, -(trackY + wheelW * 0.92), 0);
    drawW(rAx, trackY + wheelW * 0.92, 0);
  }
  drawW(fAx, -trackY, car.steerAngle || 0);
  drawW(fAx, trackY, car.steerAngle || 0);
}

export function renderNewPassengerChassis(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
  const spec = entry.passenger!;
  const basePaint = car.color || '#64748b';
  const noseX = halfL - fc;
  const tailX = -halfL + rc;
  const bodyPts = buildSculptedBodyPts(halfL - fc * 0.45, halfW, spec);

  // Subtle ambient contact shadow under the sill
  drawBoxShadow(ctx, tailX - 0.8, -halfW - 0.6, noseX + 0.8, halfW + 0.6, 2.2, 0.9, 1.2, 0.34, deform);

  // Base metallic clearcoat shell
  const grad = createBodyMetallicGradient(ctx, halfW, basePaint);
  fillPoly(ctx, bodyPts, grad, deform, '#090d16', 0.95);

  // Side bevel specular shoulder lines
  strokePoly(ctx, [[noseX - 3.5, -halfW + 0.9], [tailX + 3.5, -halfW + 0.9]], 'rgba(255,255,255,0.22)', 0.55, deform);
  strokePoly(ctx, [[noseX - 3.5, halfW - 0.9], [tailX + 3.5, halfW - 0.9]], 'rgba(2,6,23,0.26)', 0.55, deform);

  // Classic American woodie side paneling
  if (spec.woodPanels) {
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, tailX + 2.5, s * (halfW - 0.25) - 0.45, noseX - 6.0, s * (halfW - 0.25) + 0.45, 0.2, '#78350f', deform, '#d97706', 0.28);
    }
  }

  // Dark wheel arch cladding & rocker panels
  if (spec.archCladding) {
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[tailX + 3, s * halfW], [noseX - 3, s * halfW]], '#1f2937', 1.35, deform);
    }
  }

  // Racing stripes on body
  if (spec.racingStripes && spec.racingStripes !== 'none') {
    const sc = spec.stripeColor || '#f8fafc';
    if (spec.racingStripes === 'twin') {
      drawRoundedBox(ctx, tailX + 1.0, -2.6, noseX - 1.0, -0.7, 0.1, sc, deform);
      drawRoundedBox(ctx, tailX + 1.0, 0.7, noseX - 1.0, 2.6, 0.1, sc, deform);
    } else if (spec.racingStripes === 'center') {
      drawRoundedBox(ctx, tailX + 1.0, -2.2, noseX - 1.0, 2.2, 0.1, sc, deform);
    } else if (spec.racingStripes === 'offset') {
      drawRoundedBox(ctx, tailX + 1.0, -halfW * 0.48, noseX - 1.0, -halfW * 0.26, 0.1, sc, deform);
    }
  }

  // Integrated Front & Rear Bumpers (zero legacy overlays!)
  drawStyledBumper(ctx, spec.bumper, true, noseX, halfW * spec.noseWFrac, basePaint, deform);
  drawStyledBumper(ctx, spec.bumper, false, tailX, halfW * spec.tailWFrac, basePaint, deform);

  // Integrated Front Grille
  drawStyledGrille(ctx, spec.grille, noseX - 0.1, halfW * spec.noseWFrac * 0.44, deform);

  // Off-road bullbar tubular steel guard
  if (spec.bullbar) {
    const bx = noseX + 0.85;
    const bh = halfW * 0.62;
    strokePoly(ctx, [[noseX - 0.2, -bh * 0.8], [bx, -bh * 0.72], [bx, bh * 0.72], [noseX - 0.2, bh * 0.8]], '#0f172a', 1.15, deform);
    strokePoly(ctx, [[bx - 0.1, -bh * 0.68], [bx - 0.1, bh * 0.68]], '#475569', 0.42, deform);
  }

  // Rear exhaust tips
  drawExhaustTips(ctx, spec.exhaust, tailX, halfW, deform);

  // Pickup cargo bed (corrugated steel, wood planks, or sleek tonneau cover)
  if (spec.bodyClass === 'pickup') {
    const bedX2 = halfL * spec.rearGlassFrac - 1.1;
    const bedX1 = tailX + 1.8;
    const bedW = halfW - 1.4;
    if (spec.bedLiner === 'tonneau') {
      drawRoundedBox(ctx, bedX1, -bedW, bedX2, bedW, 0.5, '#1e293b', deform, '#475569', 0.55);
      strokePoly(ctx, [[(bedX1 + bedX2) * 0.5, -bedW + 0.4], [(bedX1 + bedX2) * 0.5, bedW - 0.4]], '#0f172a', 0.5, deform);
    } else {
      drawRoundedBox(ctx, bedX1, -bedW, bedX2, bedW, 0.4, '#1e293b', deform, '#090d16', 0.7);
      if (spec.bedLiner === 'wood') {
        drawWoodPlankDeck(ctx, bedX1 + 0.5, -bedW + 0.5, bedX2 - 0.5, bedW - 0.5, 6, '#78350f', deform);
      } else {
        drawCorrugatedDeck(ctx, bedX1 + 0.4, -bedW + 0.4, bedX2 - 0.4, bedW - 0.4, 2.2, 'longitudinal', deform);
      }
      // Tailgate handle
      drawRoundedBox(ctx, bedX1 - 0.55, -2.0, bedX1 + 0.25, 2.0, 0.2, '#0f172a', deform, '#94a3b8', 0.25);
    }
    if (spec.rollbar) {
      strokePoly(ctx, [[bedX2 - 0.8, -bedW + 0.4], [bedX2 - 0.8, bedW - 0.4]], '#1e293b', 1.35, deform);
      strokePoly(ctx, [[bedX2 - 0.8, -bedW * 0.72], [bedX2 - 6.0, -bedW * 0.82]], '#334155', 0.9, deform);
      strokePoly(ctx, [[bedX2 - 0.8, bedW * 0.72], [bedX2 - 6.0, bedW * 0.82]], '#334155', 0.9, deform);
    }
  }

  // Fuel filler cap aligned to fuelCapOffset
  const fCap = entry.meta.fuelCapOffset;
  if (!fCap.isTrailer && fCap.localRFrac !== 0) {
    const fcx = car.length * fCap.localFFrac;
    const fcy = Math.sign(fCap.localRFrac) * (halfW - 1.35);
    drawRoundedBox(ctx, fcx - 0.8, fcy - 0.55, fcx + 0.8, fcy + 0.55, 0.25, shadePaint(basePaint, -0.14), deform, '#090d16', 0.28);
  }
}

export function renderNewPassengerUpper(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, nightAlpha, deform } = vCtx;
  const spec = entry.passenger!;
  const basePaint = car.color || '#64748b';
  const roofPaint = car.roofColor || spec.roofAccentHex || basePaint;
  const noseX = halfL - fc;
  const tailX = -halfL + rc;
  const lights = getNewVehicleLightState(car, nightAlpha);

  const wsFrontX = halfL * spec.wsFrontFrac;
  const wsRearX = halfL * spec.wsRearFrac;
  const roofRearX = halfL * spec.roofRearFrac;
  const rearGlassX = halfL * spec.rearGlassFrac;
  const cabW = halfW * spec.cabinWFrac;
  const roofW = halfW * spec.roofWFrac;

  // 1. Live Synchronized Integrated Headlights & Fog Lights (exact match with opticsMounts)
  const hlX = noseX - (spec.headlightInset ?? 1.7);
  const hlY = halfW * (spec.headlightYFrac ?? 0.68);
  const lScale = spec.bodyClass === 'micro' ? 0.82 : spec.dually ? 1.12 : 1.0;
  drawStyledFrontLamp(ctx, spec.frontLamp, hlX, -hlY, -1, lScale, lights, lights.leftFrontBroken, deform);
  drawStyledFrontLamp(ctx, spec.frontLamp, hlX, hlY, 1, lScale, lights, lights.rightFrontBroken, deform);

  if (spec.hasFogLights) {
    const fCol = lights.frontFogOn ? '#fef08a' : '#475569';
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, noseX - 1.1, s * hlY * 0.85 - 0.85, noseX - 0.2, s * hlY * 0.85 + 0.85, 0.25, '#090d16', deform);
      drawDeformedDot(ctx, noseX - 0.55, s * hlY * 0.85, 0.55, fCol, deform);
    }
  }

  // 2. Live Synchronized Rear Lamps / OLED Lightbar
  const tlX = tailX + (spec.taillightInset ?? 1.4);
  const tlY = halfW * (spec.taillightYFrac ?? 0.72);
  if (spec.rearLamp === 'full_lightbar') {
    drawFullRearLightbar(ctx, tlX, halfW * 0.82, lights, deform);
  } else {
    drawStyledRearLamp(ctx, spec.rearLamp, tlX, -tlY, -1, lScale, lights, lights.leftRearBroken, deform);
    drawStyledRearLamp(ctx, spec.rearLamp, tlX, tlY, 1, lScale, lights, lights.rightRearBroken, deform);
  }

  // 3. Greenhouse & Cabin Interior
  const trimCol = spec.chromeTrim ? '#cbd5e1' : '#0f172a';
  const ghPts: Pt[] = [
    [wsFrontX, -cabW * 0.96],
    [rearGlassX, -cabW * 0.95],
    [rearGlassX, cabW * 0.95],
    [wsFrontX, cabW * 0.96],
  ];
  fillPoly(ctx, ghPts, createGlassGradient(ctx, rearGlassX, -cabW, wsFrontX, cabW), deform, trimCol, spec.chromeTrim ? 0.85 : 0.65);

  // Subtle interior seats / dash / steering wheel visible through glass
  drawCabinInteriorHint(ctx, wsFrontX - 1.2, (wsRearX + roofRearX) * 0.52, cabW * 0.78, deform);

  // Roof Crown Panel
  const roofPts: Pt[] = [
    [wsRearX, -roofW],
    [roofRearX, -roofW],
    [roofRearX, roofW],
    [wsRearX, roofW],
  ];
  if (spec.roof === 'panoramic' || spec.roof === 'rails_panoramic') {
    fillPoly(ctx, roofPts, createRoofGradient(ctx, roofW, roofPaint), deform, trimCol, 0.55);
    drawRoundedBox(ctx, roofRearX + 1.5, -roofW + 1.1, wsRearX - 1.3, roofW - 1.1, 0.9, 'rgba(9,17,32,0.86)', deform, '#1e293b', 0.4);
  } else if (spec.roof === 'targa_panel') {
    fillPoly(ctx, roofPts, '#0f172a', deform, trimCol, 0.6);
    strokePoly(ctx, [[wsRearX - 0.5, 0], [roofRearX + 0.5, 0]], shadePaint(roofPaint, 0.1), 0.7, deform);
  } else {
    fillPoly(ctx, roofPts, createRoofGradient(ctx, roofW, roofPaint), deform, 'rgba(2,6,23,0.45)', 0.55);
    if (spec.roof === 'sunroof') {
      drawRoundedBox(ctx, wsRearX - 6.8, -roofW * 0.58, wsRearX - 1.8, roofW * 0.58, 0.55, 'rgba(15,23,42,0.88)', deform, '#475569', 0.35);
    }
  }

  // Windshield specular glass glint & wipers
  drawGlassGlint(ctx, wsRearX + 0.2, -cabW * 0.76, wsFrontX - 0.3, cabW * 0.58, 0.24, deform);
  drawWiperBlades(ctx, wsFrontX, cabW, spec.bodyClass === 'micro' ? 1 : 2, deform);
  if (spec.rearWiper) {
    strokePoly(ctx, [[rearGlassX + 0.4, 0], [rearGlassX + 2.4, 2.2]], '#0f172a', 0.38, deform);
  }

  // Pillars (A / B / C)
  for (const s of [-1, 1] as const) {
    strokePoly(ctx, [[wsFrontX, s * cabW * 0.95], [wsRearX, s * roofW]], shadePaint(basePaint, -0.04), 0.95, deform);
    strokePoly(ctx, [[rearGlassX, s * cabW * 0.94], [roofRearX, s * roofW]], shadePaint(basePaint, -0.04), 1.15, deform);
    if (spec.doors === 4) {
      const bX = (wsRearX + roofRearX) * 0.52;
      strokePoly(ctx, [[bX, s * cabW * 0.96], [bX, s * roofW]], '#0f172a', 0.75, deform);
    }
  }

  // Roof Rails / Vintage Rack / Expedition Rack / HD Cab Markers
  if (spec.roof === 'rails' || spec.roof === 'rails_panoramic') {
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[roofRearX + 1.2, s * (roofW - 0.85)], [wsRearX - 1.0, s * (roofW - 0.85)]], spec.chromeTrim ? '#e2e8f0' : '#1e293b', 0.85, deform);
    }
  } else if (spec.roof === 'rack_vintage' || spec.roof === 'expedition_rack') {
    const rX1 = roofRearX + 1.6;
    const rX2 = wsRearX - 2.0;
    const rW = roofW - 1.0;
    strokePoly(ctx, [[rX1, -rW], [rX2, -rW], [rX2, rW], [rX1, rW], [rX1, -rW]], spec.roof === 'rack_vintage' ? '#cbd5e1' : '#0f172a', 0.72, deform);
    for (let x = rX1 + 2.4; x < rX2 - 1.0; x += 2.8) {
      strokePoly(ctx, [[x, -rW], [x, rW]], spec.roof === 'rack_vintage' ? '#94a3b8' : '#1e293b', 0.5, deform);
    }
    if (spec.roof === 'expedition_rack') {
      drawRoundedBox(ctx, rX1 + 1.5, -rW + 1.2, rX1 + 6.5, rW - 1.2, 0.5, '#1e293b', deform, '#475569', 0.35);
      // Auxiliary roof LED bar on expedition racks
      drawRoundedBox(ctx, rX2 - 0.4, -rW * 0.7, rX2 + 0.5, rW * 0.7, 0.2, lights.highBeam ? '#ffffff' : '#334155', deform);
    }
  } else if (spec.roof === 'hd_markers') {
    for (const fy of [-0.52, -0.26, 0, 0.26, 0.52]) {
      drawDeformedDot(ctx, wsRearX - 0.75, roofW * fy, 0.38, lights.positionOn ? '#fbbf24' : '#92400e', deform);
    }
  }

  // Side Mirrors + integrated LED repeaters
  const mx = wsFrontX - 1.8;
  const mCol = spec.mirrorStyle === 'round_chrome' ? '#cbd5e1' : spec.mirrorStyle === 'aero_carbon' ? '#111827' : spec.mirrorStyle === 'square_classic' ? '#1f2937' : basePaint;
  const mSpan = spec.mirrorStyle === 'tow_extended' ? 2.4 : 1.55;
  for (const s of [-1, 1] as const) {
    const sigOn = s < 0 ? lights.leftSignal : lights.rightSignal;
    const repInt = lights.hasMirrorRepeaters && sigOn ? lights.turnIntensity : 0;
    drawSideMirrorArm(ctx, mx, s * (halfW - 0.4), s, mSpan, 1.8, 1.15, mCol, deform, repInt);
  }

  // Door handles & fender repeaters
  const hCol = spec.doorHandleStyle === 'chrome' ? '#e2e8f0' : spec.doorHandleStyle === 'black' ? '#0f172a' : shadePaint(basePaint, -0.18);
  const hxPositions = spec.doors === 4 ? [wsRearX - 2.6, roofRearX + 2.8] : [wsRearX - 4.0];
  for (const s of [-1, 1] as const) {
    for (const hx of hxPositions) {
      drawRoundedBox(ctx, hx - 0.85, s * (halfW - 0.52) - 0.22, hx + 0.85, s * (halfW - 0.52) + 0.22, 0.12, hCol, deform);
    }
    const sigOn = s < 0 ? lights.leftSignal : lights.rightSignal;
    if (lights.hasFenderRepeaters && sigOn && lights.turnIntensity > 0.06) {
      drawDeformedDot(ctx, wsFrontX + 2.8, s * (halfW - 0.1), 0.38, '#f59e0b', deform);
    }
  }

  // Snorkel intake on passenger A-pillar
  if (spec.snorkel) {
    strokePoly(ctx, [[wsFrontX + 6.5, halfW - 0.55], [wsFrontX + 0.3, halfW - 0.35], [wsRearX + 0.5, halfW - 0.5]], '#0f172a', 1.0, deform);
    drawRoundedBox(ctx, wsRearX - 0.2, halfW - 1.15, wsRearX + 1.0, halfW + 0.15, 0.25, '#1e293b', deform);
  }

  // Tailgate-mounted spare tire on 4x4s
  if (spec.spareOnTailgate) {
    drawRoundedBox(ctx, tailX - 2.1, -3.6, tailX + 0.1, 3.6, 0.9, '#0f172a', deform, '#334155', 0.45);
    drawRoundedBox(ctx, tailX - 1.5, -2.0, tailX - 0.2, 2.0, 0.4, shadePaint(basePaint, -0.1), deform, '#64748b', 0.3);
  }

  // Integrated Third Brake Light (CHMSL)
  if (spec.hasChmsl) {
    const cx = spec.bodyClass === 'sedan' || spec.bodyClass === 'coupe' || spec.bodyClass === 'muscle' ? rearGlassX + 0.7 : roofRearX + 0.4;
    const hw = Math.min(2.6, roofW * 0.42);
    drawRoundedBox(ctx, cx - 0.32, -hw, cx + 0.32, hw, 0.18, lights.braking ? '#ff2a2a' : '#450a0a', deform, '#0f172a', 0.22);
  }

  // Rear Spoiler / Wing
  if (spec.spoiler !== 'none') {
    const spX = spec.spoiler === 'hatch_wing' || spec.spoiler === 'rally_wing' ? roofRearX - 1.0 : tailX + 1.6;
    const spW = halfW * (spec.spoiler === 'gt_wing' || spec.spoiler === 'active_aero' ? 0.92 : 0.76);
    const spCol = spec.spoiler === 'gt_wing' || spec.spoiler === 'active_aero' ? '#111827' : spec.spoiler === 'rally_wing' ? shadePaint(basePaint, -0.12) : '#1e293b';
    drawRoundedBox(ctx, spX - 0.95, -spW, spX + 0.95, spW, 0.3, spCol, deform, '#475569', 0.35);
    if (spec.spoiler === 'gt_wing' && spec.accentHex) {
      for (const s of [-1, 1] as const) {
        drawRoundedBox(ctx, spX - 1.2, s * spW - 0.35, spX + 1.2, s * spW + 0.35, 0.12, spec.accentHex, deform);
      }
    }
  }

  // Antenna
  if (spec.antenna === 'sharkfin') {
    fillPoly(ctx, [[roofRearX + 2.4, 0], [roofRearX + 0.8, -0.45], [roofRearX + 0.8, 0.45]], '#0f172a', deform);
  } else if (spec.antenna === 'whip_front' || spec.antenna === 'whip_rear') {
    const ax = spec.antenna === 'whip_front' ? wsRearX - 0.9 : roofRearX + 1.1;
    drawDeformedDot(ctx, ax, 0, 0.38, '#0f172a', deform);
    strokePoly(ctx, [[ax, 0], [ax - 2.8, 0]], 'rgba(15,23,42,0.5)', 0.3, deform);
  }
}

export function renderNewPassengerHood(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const spec = entry.passenger!;
  const bounds = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bounds.zone === 'none') return;

  const { hoodX1, hoodX2, hoodHalfW, hingeSide, isTransparentCover } = bounds;
  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeSide === 'front' ? hoodX2 : hoodX1, hoodHalfW * 0.5);
    return;
  }

  const basePaint = car.color || '#64748b';
  const hoodPts: Pt[] = [
    [hoodX1, -hoodHalfW * 0.96],
    [hoodX2, -hoodHalfW * 0.88],
    [hoodX2, hoodHalfW * 0.88],
    [hoodX1, hoodHalfW * 0.96],
  ];

  const hingeX = hingeSide === 'front' ? hoodX2 : hoodX1;
  const leadX = hingeSide === 'front' ? hoodX1 : hoodX2;
  const rearHW = hingeSide === 'front' ? hoodHalfW * 0.88 : hoodHalfW * 0.96;
  const frontHW = hingeSide === 'front' ? hoodHalfW * 0.96 : hoodHalfW * 0.88;
  const artDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  drawNativeHoodUnderEffects(ctx, car, deform, artDeform, hingeX, leadX, rearHW, frontHW);

  if (isTransparentCover) {
    fillPoly(ctx, hoodPts, 'rgba(15,23,42,0.34)', artDeform, '#334155', 0.6);
    for (let lx = hoodX1 + 1.6; lx < hoodX2 - 1.2; lx += 2.2) {
      strokePoly(ctx, [[lx, -hoodHalfW * 0.78], [lx, hoodHalfW * 0.78]], 'rgba(148,163,184,0.28)', 0.38, artDeform);
    }
  } else {
    const grad = createBodyMetallicGradient(ctx, hoodHalfW, shadePaint(basePaint, 0.02));
    fillPoly(ctx, hoodPts, grad, artDeform, 'rgba(2,6,23,0.48)', 0.52);
    drawHoodSculptDetail(ctx, spec.hood, hoodX1, hoodX2, hoodHalfW, basePaint, artDeform);

    // Preserve racing stripes on hood panel so they swing smoothly when hood opens!
    if (spec.racingStripes === 'twin') {
      const sc = spec.stripeColor || '#f8fafc';
      drawRoundedBox(ctx, hoodX1 + 0.3, -2.5, hoodX2 - 0.3, -0.7, 0.1, sc, artDeform);
      drawRoundedBox(ctx, hoodX1 + 0.3, 0.7, hoodX2 - 0.3, 2.5, 0.1, sc, artDeform);
    } else if (spec.racingStripes === 'center') {
      drawRoundedBox(ctx, hoodX1 + 0.3, -2.1, hoodX2 - 0.3, 2.1, 0.1, spec.stripeColor || '#f8fafc', artDeform);
    }
  }

  drawNativeHoodOverEffects(ctx, car, artDeform, hingeX, leadX, rearHW, frontHW, basePaint);
}

export function isNewPassengerHoodOpen(car: Vehicle): boolean {
  return isVehicleHoodVisualOpenOrBuckled(car);
}
