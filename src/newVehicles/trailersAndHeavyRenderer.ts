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
import { hasVehicleFrontBlade, hasVehicleRearBrush } from '../vehicleAppearanceModifiers';
import {
  type Pt,
  createBodyMetallicGradient,
  createCylindricalGradient,
  createGlassGradient,
  drawAmberBeacon,
  drawBoxShadow,
  drawChromePipe,
  drawCorrugatedDeck,
  drawDeformedDot,
  drawEceRedTriangle,
  drawGlassGlint,
  drawHydraulicCylinder,
  drawRoadTrainMarkers,
  drawRoundedBox,
  drawSteelCompactorDrum,
  drawTreadedTire,
  drawTreadplateSurface,
  drawWoodPlankDeck,
  fillPoly,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type { NewVehicleEntry } from './types';
import {
  drawStyledFrontLamp,
  drawStyledRearLamp,
  getNewVehicleLightState,
} from './opticsAndDetails';

export function computeNewHeavyEngineBay(
  entry: NewVehicleEntry,
  halfL: number,
  halfW: number,
  fc: number
): EngineBayBounds {
  const h = entry.heavy!;
  if (h.kind !== 'tractor') {
    return {
      zone: 'none', bayX1: 0, bayX2: 0, bayHalfW: 0, hoodX1: 0, hoodX2: 0, hoodHalfW: 0,
      hingeSide: 'rear', isTransparentCover: false, isNarrowTractorBonnet: false, isTruckHood: false, isCabOver: false,
    };
  }
  const hoodX1 = 1.2;
  const hoodX2 = halfL - fc - 1.2;
  const hoodHalfW = halfW * 0.36;
  return {
    zone: 'front',
    bayX1: hoodX1 + 0.6,
    bayX2: hoodX2 - 0.8,
    bayHalfW: Math.max(2.6, hoodHalfW - 0.4),
    hoodX1,
    hoodX2,
    hoodHalfW,
    hingeSide: 'rear',
    isTransparentCover: false,
    isNarrowTractorBonnet: true,
    isTruckHood: false,
    isCabOver: false,
  };
}

export function renderNewHeavyWheels(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, deform } = vCtx;
  const h = entry.heavy!;
  const steer = car.steerAngle || 0;

  if (h.kind.startsWith('trailer_')) {
    const isSemi = h.kind.startsWith('trailer_semi');
    const wheelL = isSemi ? 9.8 : 7.8;
    const wheelW = isSemi ? 3.2 : 2.8;
    const trackY = halfW - wheelW * 0.48;
    const drawAxle = (ax: number) => {
      for (const s of [-1, 1] as const) {
        const [x, y] = deform(ax, s * trackY);
        drawTreadedTire(ctx, x, y, wheelL, wheelW, 0, 'heavy', '#64748b');
        if (h.dualTires) {
          const [ix, iy] = deform(ax, s * (trackY - wheelW - 0.3));
          drawTreadedTire(ctx, ix, iy, wheelL, wheelW * 0.92, 0, 'heavy', '#64748b');
        }
      }
    };
    if (isSemi) {
      const start = -halfL * 0.36;
      for (let i = 0; i < h.axles; i++) drawAxle(start - i * 11.4);
    } else if (h.axles === 2) {
      drawAxle(halfL * 0.52);
      drawAxle(-halfL * 0.52);
    } else {
      drawAxle(-halfL * 0.10);
    }
    return;
  }

  if (h.kind === 'tractor') {
    for (const s of [-1, 1] as const) {
      const [rx, ry] = deform(-halfL * 0.48, s * (halfW - 2.6));
      drawTreadedTire(ctx, rx, ry, 14.5, 5.2, 0, 'agri', h.accentHex);
      const [fx, fy] = deform(halfL * 0.62, s * (halfW * 0.68));
      drawTreadedTire(ctx, fx, fy, 9.2, 3.0, steer, 'agri', h.accentHex);
    }
    return;
  }

  if (h.kind === 'roller_tandem' || h.kind === 'roller_sidewalk') {
    const drumW = halfW * 1.72;
    const drumL = h.kind === 'roller_sidewalk' ? 7.6 : 10.6;
    drawSteelCompactorDrum(ctx, halfL * 0.55, 0, drumL, drumW, deform);
    drawSteelCompactorDrum(ctx, -halfL * 0.55, 0, drumL, drumW, deform);
    return;
  }

  if (h.kind === 'roller_pneumatic') {
    for (let i = -2; i <= 2; i++) {
      const [fx, fy] = deform(halfL * 0.56, i * (halfW * 0.32));
      const [rx, ry] = deform(-halfL * 0.56, i * (halfW * 0.32));
      drawTreadedTire(ctx, fx, fy, 8.2, 2.3, steer * 0.6, 'slick', '#334155');
      drawTreadedTire(ctx, rx, ry, 8.2, 2.3, 0, 'slick', '#334155');
    }
    return;
  }

  if (h.kind === 'excavator_tracked') {
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, -halfL * 0.46, s * (halfW - 4.2) - 2.8, halfL * 0.46, s * (halfW - 4.2) + 2.8, 1.2, '#111827', deform, '#475569', 0.55);
      for (let gx = -halfL * 0.40; gx <= halfL * 0.40; gx += 3.2) {
        strokePoly(ctx, [[gx, s * (halfW - 4.2) - 2.5], [gx, s * (halfW - 4.2) + 2.5]], '#334155', 0.55, deform);
      }
    }
    return;
  }

  // Wheeled excavator & paver
  for (const s of [-1, 1] as const) {
    const [fx, fy] = deform(halfL * 0.36, s * (halfW - 2.2));
    const [rx, ry] = deform(-halfL * 0.36, s * (halfW - 2.2));
    drawTreadedTire(ctx, fx, fy, 9.6, 3.8, steer * 0.7, 'agri', '#475569');
    drawTreadedTire(ctx, rx, ry, 10.6, 4.2, 0, 'heavy', '#475569');
  }
}

export function renderNewHeavyChassis(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, deform } = vCtx;
  const h = entry.heavy!;
  const paint = car.color || h.accentHex;

  drawBoxShadow(ctx, -halfL, -halfW, halfL, halfW, 1.8, 1.0, 1.2, 0.34, deform);

  if (h.kind.startsWith('trailer_')) {
    // Drawbar / kingpin hitch tongue
    drawRoundedBox(ctx, halfL - 0.5, -1.6, halfL + 7.5, 1.6, 0.3, '#1e293b', deform, '#64748b', 0.35);
    if (h.kind === 'trailer_semi_flatbed' || h.kind === 'trailer_farm_2axle') {
      drawRoundedBox(ctx, -halfL, -halfW, halfL, halfW, 0.4, h.secondaryHex, deform, '#090d16', 0.8);
      drawWoodPlankDeck(ctx, -halfL + 1.0, -halfW + 1.0, halfL - 1.0, halfW - 1.0, 9, h.accentHex, deform);
    } else if (h.kind === 'trailer_semi_curtain' || h.kind === 'trailer_semi_box' || h.kind === 'trailer_semi_reefer') {
      drawRoundedBox(ctx, -halfL, -halfW, halfL, halfW, 0.7, paint, deform, '#0f172a', 0.75);
      drawCorrugatedDeck(ctx, -halfL + 1.2, -halfW + 1.0, halfL - 1.2, halfW - 1.0, 3.4, 'transverse', deform, 0.14, 0.2);
      if (h.hasReeferUnit) {
        drawRoundedBox(ctx, halfL - 4.2, -halfW * 0.58, halfL + 1.2, halfW * 0.58, 0.5, '#cbd5e1', deform, '#1e293b', 0.45);
      }
    } else if (h.kind === 'trailer_semi_tanker' || h.kind === 'trailer_vacuum' || h.kind === 'trailer_barrel') {
      const grad = createCylindricalGradient(ctx, -halfW * 0.9, halfW * 0.9, paint);
      drawRoundedBox(ctx, -halfL + 0.8, -halfW * 0.9, halfL - 0.8, halfW * 0.9, halfW * 0.35, grad, deform, '#0f172a', 0.75);
      const bands = h.tankBands ?? 4;
      for (let i = 1; i <= bands; i++) {
        const bx = -halfL + ((halfL * 2) * i) / (bands + 1);
        strokePoly(ctx, [[bx, -halfW * 0.88], [bx, halfW * 0.88]], h.secondaryHex, 0.75, deform);
      }
    } else if (h.kind === 'trailer_semi_container') {
      drawRoundedBox(ctx, -halfL, -halfW, halfL, halfW, 0.4, h.secondaryHex, deform, '#090d16', 0.75);
      drawRoundedBox(ctx, -halfL + 1.8, -halfW + 0.8, halfL - 1.8, halfW - 0.8, 0.4, h.containerColor || '#1e3a8a', deform, '#0f172a', 0.65);
      drawCorrugatedDeck(ctx, -halfL + 2.4, -halfW + 1.4, halfL - 2.4, halfW - 1.4, 3.0, 'transverse', deform, 0.12, 0.2);
    } else if (h.kind === 'trailer_semi_lowboy') {
      drawRoundedBox(ctx, -halfL, -halfW, halfL, halfW, 0.4, h.secondaryHex, deform, '#090d16', 0.8);
      drawTreadplateSurface(ctx, -halfL + 6, -halfW + 1.5, halfL - 8, halfW - 1.5, '#334155', deform);
      drawWoodPlankDeck(ctx, -halfL + 8, -halfW + 1.2, halfL - 10, -halfW + 5.2, 3, '#78350f', deform);
      drawWoodPlankDeck(ctx, -halfL + 8, halfW - 5.2, halfL - 10, halfW - 1.2, 3, '#78350f', deform);
      if (h.hasRamps) {
        drawRoundedBox(ctx, -halfL - 3.6, -halfW + 1.8, -halfL + 0.4, -halfW + 7.2, 0.3, h.accentHex, deform, '#0f172a', 0.45);
        drawRoundedBox(ctx, -halfL - 3.6, halfW - 7.2, -halfL + 0.4, halfW - 1.8, 0.3, h.accentHex, deform, '#0f172a', 0.45);
      }
    }
    return;
  }

  if (h.kind === 'tractor') {
    // Frame & rear fenders
    drawRoundedBox(ctx, -halfL + 2, -halfW * 0.34, halfL - 2, halfW * 0.34, 0.4, '#111827', deform, '#334155', 0.5);
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, -halfL + 1.5, s * (halfW - 2.6) - 2.8, 1.5, s * (halfW - 2.6) + 2.8, 0.8, shadePaint(paint, -0.08), deform, '#0f172a', 0.5);
    }
    // Live front dozer blade & rear brush attachments if equipped
    if (hasVehicleFrontBlade(car)) {
      const bx = halfL + 6.5;
      drawRoundedBox(ctx, bx - 1.6, -halfW * 1.15, bx + 1.4, halfW * 1.15, 0.5, '#d97706', deform, '#0f172a', 0.6);
      strokePoly(ctx, [[halfL - 1, -4.5], [bx, -4.5]], '#334155', 0.9, deform);
      strokePoly(ctx, [[halfL - 1, 4.5], [bx, 4.5]], '#334155', 0.9, deform);
    }
    if (hasVehicleRearBrush(car)) {
      drawRoundedBox(ctx, -halfL - 8.2, -halfW * 1.05, -halfL - 2.8, halfW * 1.05, 1.0, '#ea580c', deform, '#0f172a', 0.55);
      strokePoly(ctx, [[-halfL, -4.0], [-halfL - 3.0, -4.0]], '#334155', 0.9, deform);
      strokePoly(ctx, [[-halfL, 4.0], [-halfL - 3.0, 4.0]], '#334155', 0.9, deform);
    }
    return;
  }

  if (h.kind === 'paver') {
    const hopW = halfW * (h.hopperWidthFrac ?? 1.0);
    const scrW = halfW * (h.screedWidthFrac ?? 1.2);
    // Front asphalt hopper wings
    drawRoundedBox(ctx, 2, -hopW, halfL - 1, hopW, 0.8, '#1e293b', deform, '#475569', 0.7);
    drawRoundedBox(ctx, 6, -hopW * 0.72, halfL - 3, hopW * 0.72, 0.5, '#090d16', deform);
    // Main tractor body
    drawRoundedBox(ctx, -halfL * 0.55, -halfW * 0.82, 3, halfW * 0.82, 0.8, paint, deform, '#0f172a', 0.75);
    // Rear wide vibrating screed plate
    drawRoundedBox(ctx, -halfL, -scrW, -halfL + 7.5, scrW, 0.6, h.secondaryHex, deform, '#f59e0b', 0.55);
    return;
  }

  if (h.kind.startsWith('roller_')) {
    drawRoundedBox(ctx, -halfL * 0.42, -halfW * 0.62, halfL * 0.42, halfW * 0.62, 1.0, paint, deform, '#0f172a', 0.7);
    return;
  }

  // Excavator chassis base
  drawRoundedBox(ctx, -halfL * 0.34, -halfW * 0.68, halfL * 0.34, halfW * 0.68, 0.6, h.secondaryHex, deform, '#0f172a', 0.7);
}

export function renderNewHeavyUpper(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, nightAlpha, deform } = vCtx;
  const h = entry.heavy!;
  const paint = car.color || h.accentHex;
  const lights = getNewVehicleLightState(car, nightAlpha);

  if (h.kind.startsWith('trailer_')) {
    drawStyledRearLamp(ctx, h.rearLamp ?? 'truck_vert', -halfL + 1.2, -halfW * 0.72, -1, 1.0, lights, lights.leftRearBroken, deform);
    drawStyledRearLamp(ctx, h.rearLamp ?? 'truck_vert', -halfL + 1.2, halfW * 0.72, 1, 1.0, lights, lights.rightRearBroken, deform);
    drawEceRedTriangle(ctx, -halfL + 1.8, -halfW * 0.48, 1.8, deform);
    drawEceRedTriangle(ctx, -halfL + 1.8, halfW * 0.48, 1.8, deform);
    if (h.hasBeacon) {
      drawAmberBeacon(ctx, -halfL + 2.5, 0, 1.2, true, deform, car.turnSignalTimer || 0);
    }
    return;
  }

  if (h.kind === 'tractor') {
    // Glazed tractor cab
    drawRoundedBox(ctx, -halfL * 0.62, -halfW * 0.56, 2.0, halfW * 0.56, 1.0, createBodyMetallicGradient(ctx, halfW * 0.56, paint), deform, '#0f172a', 0.65);
    drawRoundedBox(ctx, -halfL * 0.54, -halfW * 0.48, 1.2, halfW * 0.48, 0.7, createGlassGradient(ctx, -halfL * 0.5, -halfW * 0.48, 1.2, halfW * 0.48), deform, '#1e293b', 0.4);
    drawGlassGlint(ctx, -halfL * 0.48, -halfW * 0.4, 1.0, halfW * 0.36, 0.22, deform);
    // Vertical exhaust pipe on side of bonnet
    drawChromePipe(ctx, [[8.5, -halfW * 0.46], [8.5, -halfW * 0.46 - 0.8]], 1.2, deform);
    // Synchronized integrated headlights & taillights
    drawStyledFrontLamp(ctx, h.frontLamp ?? 'round_single', halfL - 3.2, -halfW * 0.36, -1, 0.85, lights, lights.leftFrontBroken, deform);
    drawStyledFrontLamp(ctx, h.frontLamp ?? 'round_single', halfL - 3.2, halfW * 0.36, 1, 0.85, lights, lights.rightFrontBroken, deform);
    drawStyledRearLamp(ctx, h.rearLamp ?? 'classic_round_pair', -halfL + 4.5, -halfW * 0.72, -1, 0.85, lights, lights.leftRearBroken, deform);
    drawStyledRearLamp(ctx, h.rearLamp ?? 'classic_round_pair', -halfL + 4.5, halfW * 0.72, 1, 0.85, lights, lights.rightRearBroken, deform);
    if (h.hasBeacon) {
      drawAmberBeacon(ctx, -2.5, 0, 1.35, true, deform, car.turnSignalTimer || 0);
    }
    drawRoadTrainMarkers(ctx, 0.8, [-3.0, 0, 3.0], lights.positionOn, deform);
    return;
  }

  if (h.kind === 'paver' || h.kind.startsWith('roller_')) {
    if (h.hasCanopyOnly) {
      drawRoundedBox(ctx, -8.5, -halfW * 0.62, 6.5, halfW * 0.62, 0.8, '#e2e8f0', deform, '#0f172a', 0.55);
    } else {
      drawRoundedBox(ctx, -8.5, -halfW * 0.62, 6.5, halfW * 0.62, 0.8, createGlassGradient(ctx, -8, -halfW * 0.62, 6, halfW * 0.62), deform, '#0f172a', 0.55);
    }
    drawAmberBeacon(ctx, 0, 0, 1.3, true, deform, car.turnSignalTimer || 0);
    return;
  }

  // Excavator rotating upper turret + operator cab + articulated boom/stick/bucket
  const turAng = car.exTurretAngle || 0;
  ctx.save();
  ctx.rotate(turAng);
  drawRoundedBox(ctx, -halfL * 0.42, -halfW * 0.62, halfL * 0.24, halfW * 0.62, 1.4, paint, deform, '#0f172a', 0.7);
  // Heavy counterweight
  drawRoundedBox(ctx, -halfL * 0.44, -halfW * 0.62, -halfL * 0.30, halfW * 0.62, 1.2, h.secondaryHex, deform, '#0f172a', 0.6);
  // Operator cab on left side
  drawRoundedBox(ctx, -4.0, -halfW * 0.58, 9.5, -halfW * 0.14, 0.8, createGlassGradient(ctx, -4, -halfW * 0.58, 9.5, -halfW * 0.14), deform, '#0f172a', 0.55);
  // Boom + Stick + Hydraulic cylinders + Bucket
  const bCol = h.boomColor || paint;
  const reach = 28 + (car.exStickExt || 0.2) * 14;
  drawRoundedBox(ctx, 2.0, -2.2, reach * 0.62, 2.2, 0.6, bCol, deform, '#0f172a', 0.55);
  drawHydraulicCylinder(ctx, 0.0, -2.6, reach * 0.38, -2.6, 0.75, '#475569', deform);
  drawRoundedBox(ctx, reach * 0.58, -1.7, reach, 1.7, 0.5, bCol, deform, '#0f172a', 0.5);
  drawHydraulicCylinder(ctx, reach * 0.34, 2.1, reach * 0.74, 2.1, 0.65, '#475569', deform);
  // Toothed steel bucket
  drawRoundedBox(ctx, reach - 0.5, -4.2, reach + 7.2, 4.2, 0.8, '#334155', deform, '#0f172a', 0.6);
  for (let ty = -3.4; ty <= 3.4; ty += 1.7) {
    strokePoly(ctx, [[reach + 6.8, ty], [reach + 8.6, ty]], '#cbd5e1', 0.65, deform);
  }
  drawAmberBeacon(ctx, -8.5, halfW * 0.28, 1.25, true, deform, car.turnSignalTimer || 0);
  ctx.restore();
}

export function renderNewHeavyHood(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const h = entry.heavy!;
  if (h.kind !== 'tractor') return;
  const bounds = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bounds.zone === 'none') return;
  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, bounds.hoodX1, bounds.hoodHalfW * 0.5);
    return;
  }
  const paint = car.color || h.accentHex;
  const pts: Pt[] = [
    [bounds.hoodX1, -bounds.hoodHalfW],
    [bounds.hoodX2, -bounds.hoodHalfW * 0.82],
    [bounds.hoodX2, bounds.hoodHalfW * 0.82],
    [bounds.hoodX1, bounds.hoodHalfW],
  ];
  const hingeX = bounds.hoodX1;
  const leadX = bounds.hoodX2;
  const rearHW = bounds.hoodHalfW;
  const frontHW = bounds.hoodHalfW * 0.82;
  const artDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  drawNativeHoodUnderEffects(ctx, car, deform, artDeform, hingeX, leadX, rearHW, frontHW);
  fillPoly(ctx, pts, createBodyMetallicGradient(ctx, bounds.hoodHalfW, paint), artDeform, '#0f172a', 0.55);
  // Side cooling louvers
  for (let lx = bounds.hoodX1 + 2.5; lx < bounds.hoodX2 - 2.5; lx += 2.2) {
    strokePoly(ctx, [[lx, -bounds.hoodHalfW * 0.72], [lx, bounds.hoodHalfW * 0.72]], 'rgba(2,6,23,0.28)', 0.4, artDeform);
  }
  drawNativeHoodOverEffects(ctx, car, artDeform, hingeX, leadX, rearHW, frontHW, paint);
}
