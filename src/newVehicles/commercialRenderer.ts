/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from '../vehicleArchetypes';
import type { EngineBayBounds } from '../engineBlueprint';
import { getEngineBayLayout } from '../engineBlueprint';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
} from '../engineBayVisuals';
import {
  type Pt,
  createBodyMetallicGradient,
  createCylindricalGradient,
  createGlassGradient,
  createRoofGradient,
  drawAmberBeacon,
  drawBoxShadow,
  drawChromePipe,
  drawCorrugatedDeck,
  drawDeformedDot,
  drawGlassGlint,
  drawRoadTrainMarkers,
  drawRoundedBox,
  drawSideMirrorArm,
  drawTreadedTire,
  drawWoodPlankDeck,
  fillPoly,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type { NewVehicleEntry } from './types';
import {
  drawFullRearLightbar,
  drawStyledBumper,
  drawStyledFrontLamp,
  drawStyledGrille,
  drawStyledRearLamp,
  drawWiperBlades,
  getNewVehicleLightState,
} from './opticsAndDetails';

export function computeNewCommercialEngineBay(
  entry: NewVehicleEntry,
  halfL: number,
  halfW: number,
  fc: number
): EngineBayBounds {
  const c = entry.commercial!;
  if (c.bayZone === 'none') {
    return {
      zone: 'none', bayX1: 0, bayX2: 0, bayHalfW: 0, hoodX1: 0, hoodX2: 0, hoodHalfW: 0,
      hingeSide: 'rear', isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: false, isCabOver: false,
    };
  }
  if (c.bayZone === 'rear') {
    const x1 = -halfL + 1.8;
    const x2 = -halfL + Math.min(18, halfL * 0.34);
    return {
      zone: 'rear', bayX1: x1 + 0.6, bayX2: x2 - 0.6, bayHalfW: halfW * 0.65,
      hoodX1: x1, hoodX2: x2, hoodHalfW: halfW * 0.7, hingeSide: 'front',
      isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: false, isCabOver: false,
    };
  }
  if (c.bayZone === 'cabover') {
    const x1 = halfL * (c.cabRearFrac * 2) + 1.5;
    const x2 = halfL - fc - 1.5;
    const hw = halfW * 0.68;
    return {
      zone: 'cabover', bayX1: x1 + 0.6, bayX2: x2 - 0.6, bayHalfW: hw - 0.5,
      hoodX1: x1, hoodX2: x2, hoodHalfW: hw, hingeSide: 'front',
      isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: false, isCabOver: true,
    };
  }
  const cabFrontX = halfL - fc - 1.5;
  const x1 = Math.max(halfL * (c.cabRearFrac * 2) + 4, cabFrontX - (c.isTruckHood ? 14 : 9));
  const hw = halfW * (c.isTruckHood ? 0.58 : 0.72);
  return {
    zone: 'front', bayX1: x1 + 0.5, bayX2: cabFrontX - 0.6, bayHalfW: hw - 0.5,
    hoodX1: x1, hoodX2: cabFrontX, hoodHalfW: hw, hingeSide: c.hingeSide,
    isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: c.isTruckHood, isCabOver: false,
  };
}

export function renderNewCommercialWheels(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, deform } = vCtx;
  const c = entry.commercial!;
  const isHeavy = c.tireStyle === 'heavy' || c.tireStyle === 'offroad';
  const wheelL = isHeavy ? 10.4 : 8.4;
  const wheelW = isHeavy ? 3.5 : 3.0;
  const tread: 'heavy' | 'agri' | 'road' = c.tireStyle === 'offroad' ? 'agri' : isHeavy ? 'heavy' : 'road';
  const rimCol = c.chromeTrim ? '#cbd5e1' : '#64748b';
  const trackY = halfW - wheelW * 0.5;

  const frontX = halfL * c.frontAxleFrac * 2;
  const rearBaseX = halfL * c.rearAxleFrac * 2;
  const steer = car.steerAngle || 0;

  const drawPair = (ax: number, dual: boolean, ang: number) => {
    const [lx, ly] = deform(ax, -trackY);
    const [rx, ry] = deform(ax, trackY);
    drawTreadedTire(ctx, lx, ly, wheelL, wheelW, ang, tread, rimCol);
    drawTreadedTire(ctx, rx, ry, wheelL, wheelW, ang, tread, rimCol);
    if (dual) {
      const [ilx, ily] = deform(ax, -(trackY - wheelW - 0.35));
      const [irx, iry] = deform(ax, trackY - wheelW - 0.35);
      drawTreadedTire(ctx, ilx, ily, wheelL, wheelW * 0.94, ang, tread, rimCol);
      drawTreadedTire(ctx, irx, iry, wheelL, wheelW * 0.94, ang, tread, rimCol);
    }
  };

  drawPair(frontX, false, steer);
  if (c.rearAxles === 3) {
    drawPair(frontX - wheelL - 2.6, false, steer * 0.55);
    drawPair(rearBaseX + 5.8, c.rearDual, 0);
    drawPair(rearBaseX - 6.0, c.rearDual, 0);
  } else if (c.rearAxles === 2) {
    drawPair(rearBaseX + 5.8, c.rearDual, 0);
    drawPair(rearBaseX - 5.8, c.rearDual, 0);
  } else {
    drawPair(rearBaseX, c.rearDual, 0);
  }
}

export function renderNewCommercialChassis(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
  const c = entry.commercial!;
  const basePaint = car.color || '#cbd5e1';
  const noseX = halfL - fc;
  const tailX = -halfL + rc;
  const cabRearX = halfL * (c.cabRearFrac * 2);
  const cabW = halfW * c.cabWFrac;

  drawBoxShadow(ctx, tailX - 0.8, -halfW - 0.5, noseX + 0.8, halfW + 0.5, 2.2, 1.0, 1.2, 0.35, deform);

  // Heavy steel ladder frame for trucks/tractors
  if (c.kind === 'delivery_truck' || c.kind === 'flatbed_truck' || c.kind === 'dump_truck' || c.kind === 'water_truck' || c.kind === 'semi_tractor') {
    drawRoundedBox(ctx, tailX + 0.6, -halfW * 0.42, noseX - 1.5, halfW * 0.42, 0.3, '#111827', deform, '#334155', 0.4);
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, tailX + 1.0, s * halfW * 0.32 - 0.7, noseX - 2.0, s * halfW * 0.32 + 0.7, 0.2, '#1e293b', deform);
    }
    // Side fuel tank cylinders
    drawRoundedBox(ctx, cabRearX - 10, -halfW + 0.8, cabRearX - 1.6, -halfW * 0.52, 0.8, c.chromeTrim ? '#94a3b8' : '#334155', deform, '#0f172a', 0.4);
    drawRoundedBox(ctx, cabRearX - 10, halfW * 0.52, cabRearX - 1.6, halfW - 0.8, 0.8, c.chromeTrim ? '#94a3b8' : '#334155', deform, '#0f172a', 0.4);
  }

  // Cab body shell (or full body for integral vans/buses)
  const shellX1 = c.kind === 'city_bus' || c.kind === 'van_cargo_old' || c.kind === 'van_modern' || c.kind === 'minibus'
    ? tailX
    : cabRearX;
  const cabGrad = createBodyMetallicGradient(ctx, cabW, basePaint);
  drawRoundedBox(ctx, shellX1, -cabW, noseX, cabW, c.cabStyle === 'bus_highfloor' || c.cabStyle === 'cabover_vintage' ? 1.4 : 2.2, cabGrad, deform, '#090d16', 0.85);

  // Decorative side livery stripe if defined
  if (c.stripeHex) {
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[shellX1 + 1.5, s * (cabW - 0.8)], [noseX - 3.5, s * (cabW - 0.8)]], c.stripeHex, 0.9, deform);
    }
  }

  // Integrated front & rear bumpers
  drawStyledBumper(ctx, c.bumper, true, noseX, cabW, basePaint, deform);
  drawStyledBumper(ctx, c.bumper, false, tailX, halfW, basePaint, deform);
  drawStyledGrille(ctx, c.grille, noseX - 0.1, cabW * 0.42, deform);

  // Superstructure (behind cab)
  const bodyX1 = tailX + 0.8;
  const bodyX2 = cabRearX - 1.0;
  if (bodyX2 > bodyX1 + 4) {
    if (c.bodyDeck === 'wood_planks') {
      drawRoundedBox(ctx, bodyX1, -halfW, bodyX2, halfW, 0.4, '#3f3020', deform, '#0f172a', 0.75);
      drawWoodPlankDeck(ctx, bodyX1 + 0.8, -halfW + 0.9, bodyX2 - 0.8, halfW - 0.9, 9, '#5c4331', deform);
    } else if (c.bodyDeck === 'steel_ribbed') {
      drawRoundedBox(ctx, bodyX1, -halfW, bodyX2, halfW, 0.5, shadePaint(basePaint, -0.14), deform, '#090d16', 0.8);
      drawCorrugatedDeck(ctx, bodyX1 + 0.9, -halfW + 1.0, bodyX2 - 0.9, halfW - 1.0, 3.2, 'transverse', deform);
      // Dump hydraulic ram housing near front wall
      drawRoundedBox(ctx, bodyX2 - 3.2, -2.0, bodyX2 - 0.5, 2.0, 0.4, '#1e293b', deform, '#94a3b8', 0.3);
    } else if (c.bodyDeck === 'reefer_box' || c.bodyDeck === 'corrugated') {
      drawRoundedBox(ctx, bodyX1, -halfW, bodyX2, halfW, 0.6, '#e2e8f0', deform, '#334155', 0.75);
      drawCorrugatedDeck(ctx, bodyX1 + 0.8, -halfW + 0.8, bodyX2 - 0.8, halfW - 0.8, 3.0, 'transverse', deform, 0.12, 0.18);
      if (c.hasTailLift) {
        drawRoundedBox(ctx, bodyX1 - 0.9, -halfW * 0.92, bodyX1 + 0.3, halfW * 0.92, 0.2, '#475569', deform, '#0f172a', 0.3);
      }
    } else if (c.bodyDeck === 'tank_round' || c.bodyDeck === 'tank_oval') {
      const tankGrad = createCylindricalGradient(ctx, -halfW * 0.9, halfW * 0.9, c.chromeTrim ? '#cbd5e1' : basePaint);
      drawRoundedBox(ctx, bodyX1 + 0.6, -halfW * 0.9, bodyX2 - 0.6, halfW * 0.9, halfW * 0.35, tankGrad, deform, '#0f172a', 0.75);
      // Manhole hatches & walkways
      for (const frac of [0.3, 0.7]) {
        const mx = bodyX1 + (bodyX2 - bodyX1) * frac;
        drawDeformedDot(ctx, mx, 0, 2.0, '#1e293b', deform, '#94a3b8', 0.35);
      }
      if (c.hasSprayBars) {
        strokePoly(ctx, [[noseX + 0.85, -halfW * 0.78], [noseX + 0.85, halfW * 0.78]], '#cbd5e1', 0.85, deform);
      }
    } else if (c.bodyDeck === 'fifth_wheel') {
      const fwX = bodyX1 + (bodyX2 - bodyX1) * 0.45;
      drawDeformedDot(ctx, fwX, 0, 5.2, '#1e293b', deform, '#64748b', 0.55);
      drawDeformedDot(ctx, fwX, 0, 1.4, '#020617', deform);
      drawRoundedBox(ctx, fwX - 4.8, -1.2, fwX - 1.2, 1.2, 0.2, '#0f172a', deform);
    } else if (c.bodyDeck === 'camper_coach') {
      drawRoundedBox(ctx, bodyX1, -halfW, bodyX2 + 5.0, halfW, 1.2, '#f3ead6', deform, '#334155', 0.75);
      if (c.stripeHex) {
        for (const s of [-1, 1] as const) {
          strokePoly(ctx, [[bodyX1 + 1.0, s * (halfW - 0.7)], [bodyX2 + 3.5, s * (halfW - 0.7)]], c.stripeHex, 1.1, deform);
        }
      }
      if (c.hasAwning) {
        drawRoundedBox(ctx, bodyX1 + 5.0, halfW - 0.4, bodyX2 - 2.0, halfW + 1.1, 0.3, '#cbd5e1', deform, '#334155', 0.35);
      }
      if (c.hasBikeRack) {
        strokePoly(ctx, [[bodyX1 - 1.1, -5.0], [bodyX1 - 1.1, 5.0]], '#94a3b8', 0.65, deform);
        strokePoly(ctx, [[bodyX1 - 0.2, -3.5], [bodyX1 - 1.2, -3.5]], '#334155', 0.55, deform);
        strokePoly(ctx, [[bodyX1 - 0.2, 3.5], [bodyX1 - 1.2, 3.5]], '#334155', 0.55, deform);
      }
    }
  }
}

export function renderNewCommercialUpper(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, nightAlpha, deform } = vCtx;
  const c = entry.commercial!;
  const basePaint = car.color || '#cbd5e1';
  const roofPaint = car.roofColor || basePaint;
  const noseX = halfL - fc;
  const tailX = -halfL + rc;
  const cabRearX = c.kind === 'city_bus' || c.kind === 'van_cargo_old' || c.kind === 'van_modern' || c.kind === 'minibus'
    ? tailX
    : halfL * (c.cabRearFrac * 2);
  const cabW = halfW * c.cabWFrac;
  const lights = getNewVehicleLightState(car, nightAlpha);

  // Live Integrated Front Headlights & Fog Lights
  const hlX = noseX - (c.headlightInset ?? 1.7);
  const hlY = cabW * (c.headlightYFrac ?? 0.72);
  drawStyledFrontLamp(ctx, c.frontLamp, hlX, -hlY, -1, 1.08, lights, lights.leftFrontBroken, deform);
  drawStyledFrontLamp(ctx, c.frontLamp, hlX, hlY, 1, 1.08, lights, lights.rightFrontBroken, deform);
  if (c.hasFogLights) {
    for (const s of [-1, 1] as const) {
      drawDeformedDot(ctx, noseX - 0.6, s * hlY * 0.85, 0.6, lights.frontFogOn ? '#fef08a' : '#475569', deform);
    }
  }

  // Live Integrated Rear Lamps
  const tlX = tailX + (c.taillightInset ?? 1.4);
  const tlY = halfW * (c.taillightYFrac ?? 0.80);
  if (c.rearLamp === 'full_lightbar') {
    drawFullRearLightbar(ctx, tlX, halfW * 0.84, lights, deform);
  } else {
    drawStyledRearLamp(ctx, c.rearLamp, tlX, -tlY, -1, 1.08, lights, lights.leftRearBroken, deform);
    drawStyledRearLamp(ctx, c.rearLamp, tlX, tlY, 1, 1.08, lights, lights.rightRearBroken, deform);
  }

  // Windshield + Roof
  const wsX1 = noseX - (c.isCabOver ? 4.8 : 7.5);
  const wsX2 = noseX - (c.isCabOver ? 1.2 : 3.2);
  drawRoundedBox(ctx, wsX1, -cabW * 0.9, wsX2, cabW * 0.9, 0.8, createGlassGradient(ctx, wsX1, -cabW * 0.9, wsX2, cabW * 0.9), deform, '#0f172a', 0.55);
  drawGlassGlint(ctx, wsX1 + 0.3, -cabW * 0.78, wsX2 - 0.4, cabW * 0.58, 0.24, deform);
  drawWiperBlades(ctx, wsX2, cabW, c.kind === 'city_bus' ? 3 : 2, deform);

  const roofX1 = cabRearX + 0.6;
  const roofX2 = wsX1 + 0.4;
  if (roofX2 > roofX1 + 2) {
    const rFill = c.bodyDeck === 'camper_coach' ? '#f8fafc' : createRoofGradient(ctx, cabW * 0.9, roofPaint);
    drawRoundedBox(ctx, roofX1, -cabW * 0.92, roofX2, cabW * 0.92, 1.0, rFill, deform, 'rgba(2,6,23,0.42)', 0.5);
    if (c.kind === 'city_bus' || c.kind === 'minibus' || c.kind === 'van_cargo_old' || c.kind === 'van_modern') {
      drawCorrugatedDeck(ctx, roofX1 + 2, -cabW * 0.8, roofX2 - 2, cabW * 0.8, 3.8, 'transverse', deform, 0.12, 0.18);
    }
  }

  // Wind fairing / sleeper cap
  if (c.hasWindFairing) {
    fillPoly(ctx, [[cabRearX + 0.5, -cabW * 0.88], [cabRearX + 6.5, -cabW * 0.72], [cabRearX + 6.5, cabW * 0.72], [cabRearX + 0.5, cabW * 0.88]], shadePaint(basePaint, 0.08), deform, '#0f172a', 0.45);
  }

  // Roof AC units, skylights, solar panels
  if (c.hasAcUnit) {
    const count = c.acCount ?? 1;
    for (let i = 0; i < count; i++) {
      const ax = roofX1 + (roofX2 - roofX1) * (count === 1 ? 0.45 : i === 0 ? 0.28 : 0.72);
      drawRoundedBox(ctx, ax - 4.2, -5.0, ax + 4.2, 5.0, 0.8, '#e2e8f0', deform, '#334155', 0.45);
      drawRoundedBox(ctx, ax - 2.4, -3.2, ax + 2.4, 3.2, 0.4, '#475569', deform);
    }
  }
  if (c.hasSkylights) {
    for (const frac of [0.22, 0.58]) {
      const sx = roofX1 + (roofX2 - roofX1) * frac;
      drawRoundedBox(ctx, sx - 2.8, -2.8, sx + 2.8, 2.8, 0.4, '#94a3b8', deform, '#1e293b', 0.35);
    }
  }
  if (c.hasSolarPanels) {
    const px = roofX1 + (roofX2 - roofX1) * 0.5;
    drawRoundedBox(ctx, px - 7.5, -cabW * 0.65, px + 7.5, cabW * 0.65, 0.3, '#0f172a', deform, '#38bdf8', 0.4);
    for (let x = px - 5.0; x <= px + 5.0; x += 2.5) {
      strokePoly(ctx, [[x, -cabW * 0.62], [x, cabW * 0.62]], '#1e3a8a', 0.25, deform);
    }
  }

  // Vertical chrome exhaust stacks (American sleeper / mining dump)
  if (c.hasExhaustStacks) {
    for (const s of [-1, 1] as const) {
      drawChromePipe(ctx, [[cabRearX - 0.6, s * (cabW + 0.5)], [cabRearX - 1.2, s * (cabW + 0.5)]], 1.35, deform);
    }
  }

  // West-Coast heavy truck side mirrors
  for (const s of [-1, 1] as const) {
    drawSideMirrorArm(ctx, wsX2 - 1.2, s * (cabW - 0.3), s, 2.4, 2.6, 1.2, '#1e293b', deform);
  }

  // Amber beacon & road-train triple lights
  if (c.hasBeacon) {
    drawAmberBeacon(ctx, wsX1 - 2.2, 0, 1.35, car.headlightsOn || lights.sirenOn || true, deform, car.turnSignalTimer || 0);
  }
  if (c.hasRoadTrainLights) {
    drawRoadTrainMarkers(ctx, wsX1 - 0.4, [-3.8, 0, 3.8], lights.positionOn, deform);
  }
}

export function renderNewCommercialHood(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const c = entry.commercial!;
  const bounds = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bounds.zone === 'none') return;
  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, bounds.hingeSide === 'front' ? bounds.hoodX2 : bounds.hoodX1, bounds.hoodHalfW * 0.5);
    return;
  }
  const basePaint = car.color || '#cbd5e1';
  const pts: Pt[] = [
    [bounds.hoodX1, -bounds.hoodHalfW],
    [bounds.hoodX2, -bounds.hoodHalfW * 0.94],
    [bounds.hoodX2, bounds.hoodHalfW * 0.94],
    [bounds.hoodX1, bounds.hoodHalfW],
  ];
  const hingeX = bounds.hingeSide === 'front' ? bounds.hoodX2 : bounds.hoodX1;
  const leadX = bounds.hingeSide === 'front' ? bounds.hoodX1 : bounds.hoodX2;
  const rearHW = bounds.hingeSide === 'front' ? bounds.hoodHalfW * 0.94 : bounds.hoodHalfW;
  const frontHW = bounds.hingeSide === 'front' ? bounds.hoodHalfW : bounds.hoodHalfW * 0.94;
  const artDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  drawNativeHoodUnderEffects(ctx, car, deform, artDeform, hingeX, leadX, rearHW, frontHW);
  if (c.isTruckHood || c.bayZone === 'rear') {
    fillPoly(ctx, pts, createBodyMetallicGradient(ctx, bounds.hoodHalfW, shadePaint(basePaint, 0.02)), artDeform, 'rgba(2,6,23,0.45)', 0.55);
  }
  drawNativeHoodOverEffects(ctx, car, artDeform, hingeX, leadX, rearHW, frontHW, basePaint);
}
