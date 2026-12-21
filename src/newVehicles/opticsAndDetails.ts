/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vehicle } from '../types';
import type { VehicleOpticsMounts } from '../vehicleMasterRegistry';
import { getVehicleTurnSignalDynamicState } from '../vehicleHelpers';
import {
  type DeformFn,
  type Pt,
  drawDeformedDot,
  drawRoundedBox,
  fillPoly,
  isReverseActive,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type {
  NewBumperStyle,
  NewExhaustStyle,
  NewFrontLampStyle,
  NewGrilleStyle,
  NewHoodStyle,
  NewRearLampStyle,
  NewVehicleEntry,
} from './types';

export interface NewVehicleLightState {
  headlightsOn: boolean;
  highBeam: boolean;
  positionOn: boolean;
  drlOn: boolean;
  frontFogOn: boolean;
  rearFogOn: boolean;
  braking: boolean;
  reversing: boolean;
  leftSignal: boolean;
  rightSignal: boolean;
  turnIntensity: number;
  turnSweep: number;
  isSequential: boolean;
  hasMirrorRepeaters: boolean;
  hasFenderRepeaters: boolean;
  leftFrontBroken: boolean;
  rightFrontBroken: boolean;
  leftRearBroken: boolean;
  rightRearBroken: boolean;
  sirenOn: boolean;
}

export function getNewVehicleLightState(car: Vehicle, nightAlpha: number): NewVehicleLightState {
  const dmg = car.damage;
  const headlightsOn = car.isPlayerControlled
    ? !!car.headlightsOn
    : !!(car.headlightsOn || (nightAlpha > 0.05 && !car.isParked));
  const positionOn = !!(car.positionLightsOn || headlightsOn);
  const drlOn = !!(car.engineState?.engineRunning || car.engineState?.ignition || positionOn);
  const turnDyn = getVehicleTurnSignalDynamicState(car);
  return {
    headlightsOn,
    highBeam: headlightsOn && car.headlightMode === 'high',
    positionOn,
    drlOn,
    frontFogOn: !!car.frontFogLightsOn,
    rearFogOn: !!car.rearFogLightsOn,
    braking: !!car.brakeLightsOn,
    reversing: isReverseActive(car),
    leftSignal: car.turnSignal === 'left' || car.turnSignal === 'hazard',
    rightSignal: car.turnSignal === 'right' || car.turnSignal === 'hazard',
    turnIntensity: turnDyn.intensity,
    turnSweep: turnDyn.sweepProgress,
    isSequential: turnDyn.config.type === 'dynamic_sequential_led',
    hasMirrorRepeaters: !!turnDyn.config.hasSideMirrorRepeaters,
    hasFenderRepeaters: !!turnDyn.config.hasFenderRepeaters,
    leftFrontBroken: !!dmg?.leftHeadlightBroken,
    rightFrontBroken: !!dmg?.rightHeadlightBroken,
    leftRearBroken: !!dmg?.leftTaillightBroken,
    rightRearBroken: !!dmg?.rightTaillightBroken,
    sirenOn: !!car.sirenOn,
  };
}

/**
 * Single source of truth for headlight, fog light, taillight, and CHMSL coordinates
 * matching the exact pixel position where each model renders its integrated lamps.
 */
export function computeNewVehicleOpticsMounts(entry: NewVehicleEntry): VehicleOpticsMounts {
  if (entry.meta.opticsOverride) return entry.meta.opticsOverride;
  const L = entry.meta.length;
  const W = entry.meta.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  if (entry.family === 'moto' && entry.moto) {
    const isSidecar = entry.moto.kind === 'sidecar';
    return {
      headlightLeft: { xFrac: 0.44, yFrac: isSidecar ? -0.18 : 0 },
      headlightRight: { xFrac: 0.44, yFrac: isSidecar ? 0.28 : 0 },
      taillightLeft: { xFrac: -0.45, yFrac: isSidecar ? -0.18 : 0 },
      taillightRight: { xFrac: -0.45, yFrac: isSidecar ? 0.28 : 0 },
    };
  }

  const p = entry.passenger;
  const c = entry.commercial;
  const h = entry.heavy;

  const hlInset = p?.headlightInset ?? c?.headlightInset ?? 1.7;
  const hlYFrac = p?.headlightYFrac ?? c?.headlightYFrac ?? 0.68;
  const tlInset = p?.taillightInset ?? c?.taillightInset ?? 1.4;
  const tlYFrac = p?.taillightYFrac ?? c?.taillightYFrac ?? 0.72;

  let hlXFrac = (halfL - hlInset) / L;
  let tlXFrac = (-halfL + tlInset) / L;
  let yHL = (halfW * hlYFrac) / W;
  let yTL = (halfW * tlYFrac) / W;

  if (h?.kind === 'tractor') {
    hlXFrac = 0.42;
    yHL = 0.20;
    tlXFrac = -0.38;
    yTL = 0.36;
  } else if (h?.kind.startsWith('trailer_')) {
    hlXFrac = 0.46;
    yHL = 0.42;
    tlXFrac = -0.47;
    yTL = 0.38;
  } else if (h?.kind === 'paver' || h?.kind.startsWith('roller_') || h?.kind.startsWith('excavator_')) {
    hlXFrac = 0.36;
    yHL = 0.30;
    tlXFrac = -0.42;
    yTL = 0.34;
  }

  const hasFog = !!(p?.hasFogLights || c?.hasFogLights);
  const hasChmsl = !!(p?.hasChmsl);

  return {
    headlightLeft: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number((-yHL).toFixed(3)) },
    headlightRight: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number(yHL.toFixed(3)) },
    taillightLeft: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number((-yTL).toFixed(3)) },
    taillightRight: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number(yTL.toFixed(3)) },
    ...(hasFog
      ? {
          fogLightLeft: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((-yHL * 0.85).toFixed(3)) },
          fogLightRight: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((yHL * 0.85).toFixed(3)) },
        }
      : {}),
    ...(hasChmsl
      ? {
          thirdBrakeLight: {
            enabled: true,
            xFrac: p?.bodyClass === 'sedan' || p?.bodyClass === 'coupe' || p?.bodyClass === 'muscle' ? -0.26 : -0.36,
            yFrac: 0,
            width: Math.min(5.2, W * 0.24),
            height: 0.9,
            type: p?.rearLamp === 'full_lightbar' ? 'oled_bar' : 'led_strip',
          },
        }
      : {}),
  };
}

/**
 * Draws an individual sculpted front headlamp integrated directly into the nose geometry.
 */
export function drawStyledFrontLamp(
  ctx: CanvasRenderingContext2D,
  style: NewFrontLampStyle,
  cx: number,
  cy: number,
  side: -1 | 1,
  scale: number,
  lights: NewVehicleLightState,
  broken: boolean,
  deform: DeformFn
): void {
  const sigOn = side < 0 ? lights.leftSignal : lights.rightSignal;
  const tInt = sigOn ? lights.turnIntensity : 0;
  const lit = lights.headlightsOn && !broken;
  const hi = lit && lights.highBeam;
  const drl = lights.drlOn && !broken;

  const amber = tInt > 0.06
    ? `rgba(251,191,36,${(0.45 + 0.55 * tInt).toFixed(2)})`
    : '#78350f';
  const beamCol = hi ? '#ffffff' : lit ? '#fef3c7' : '#cbd5e1';

  if (broken) {
    drawRoundedBox(ctx, cx - 1.1 * scale, cy - 1.8 * scale, cx + 1.0 * scale, cy + 1.8 * scale, 0.35, '#0b1120', deform, '#334155', 0.35);
    strokePoly(ctx, [[cx - 0.8 * scale, cy - 1.1 * scale], [cx + 0.6 * scale, cy + 1.0 * scale]], 'rgba(148,163,184,0.45)', 0.35, deform);
    strokePoly(ctx, [[cx - 0.4 * scale, cy + 1.0 * scale], [cx + 0.5 * scale, cy - 0.8 * scale]], 'rgba(148,163,184,0.35)', 0.3, deform);
    return;
  }

  if (style === 'round_single' || style === 'bug_eye') {
    const r = (style === 'bug_eye' ? 1.55 : 1.35) * scale;
    drawDeformedDot(ctx, cx, cy, r + 0.32, '#cbd5e1', deform, '#1e293b', 0.38);
    drawDeformedDot(ctx, cx, cy, r, lit ? beamCol : '#94a3b8', deform, '#334155', 0.25);
    drawDeformedDot(ctx, cx + 0.25 * scale, cy, r * 0.55, lit ? '#ffffff' : '#e2e8f0', deform);
    if (sigOn && tInt > 0.05) {
      drawDeformedDot(ctx, cx - 0.25 * scale, cy + side * (r + 0.72), 0.55 * scale, amber, deform, '#451a03', 0.22);
    } else {
      drawDeformedDot(ctx, cx - 0.25 * scale, cy + side * (r + 0.72), 0.45 * scale, '#92400e', deform, '#451a03', 0.2);
    }
    return;
  }

  if (style === 'round_twin') {
    const r = 0.96 * scale;
    for (const off of [-0.95, 0.95]) {
      const py = cy + side * off * scale;
      drawDeformedDot(ctx, cx, py, r + 0.26, '#cbd5e1', deform, '#1e293b', 0.32);
      drawDeformedDot(ctx, cx, py, r, lit ? (off > 0 ? beamCol : '#fef08a') : '#94a3b8', deform, '#334155', 0.22);
      drawDeformedDot(ctx, cx + 0.16 * scale, py, r * 0.48, lit ? '#ffffff' : '#f1f5f9', deform);
    }
    drawRoundedBox(ctx, cx - 0.65 * scale, cy + side * 2.1 * scale - 0.35, cx + 0.35 * scale, cy + side * 2.1 * scale + 0.35, 0.2, amber, deform);
    return;
  }

  if (style === 'muscle_hidden') {
    // Hidden headlight flip door / blacked-out slatted cover
    if (lit) {
      drawRoundedBox(ctx, cx - 1.1 * scale, cy - 2.0 * scale, cx + 0.9 * scale, cy + 2.0 * scale, 0.35, '#0b1120', deform, '#334155', 0.35);
      drawDeformedDot(ctx, cx + 0.1 * scale, cy - 0.85 * scale, 0.75 * scale, beamCol, deform);
      drawDeformedDot(ctx, cx + 0.1 * scale, cy + 0.85 * scale, 0.75 * scale, hi ? '#ffffff' : '#fef08a', deform);
    } else {
      drawRoundedBox(ctx, cx - 1.0 * scale, cy - 2.1 * scale, cx + 0.9 * scale, cy + 2.1 * scale, 0.25, '#0f172a', deform, '#334155', 0.35);
      for (let i = -1.4; i <= 1.4; i += 0.7) {
        strokePoly(ctx, [[cx - 0.8 * scale, cy + i * scale], [cx + 0.7 * scale, cy + i * scale]], '#1e293b', 0.35, deform);
      }
    }
    return;
  }

  if (style === 'muscle_halo') {
    drawRoundedBox(ctx, cx - 1.1 * scale, cy - 2.1 * scale, cx + 0.9 * scale, cy + 2.1 * scale, 0.45, '#090d16', deform, '#334155', 0.35);
    for (const off of [-0.92, 0.92]) {
      const py = cy + side * off * scale;
      drawDeformedDot(ctx, cx + 0.1 * scale, py, 0.78 * scale, lit ? beamCol : '#1e293b', deform, drl ? '#e0f2fe' : '#64748b', 0.42);
      if (lit) drawDeformedDot(ctx, cx + 0.15 * scale, py, 0.42 * scale, '#ffffff', deform);
    }
    if (sigOn && tInt > 0.05) {
      strokePoly(ctx, [[cx + 0.72 * scale, cy - 1.9 * scale], [cx + 0.72 * scale, cy + 1.9 * scale]], amber, 0.55, deform);
    }
    return;
  }

  if (style === 'quad_rect' || style === 'rect_classic') {
    const hw = (style === 'quad_rect' ? 2.2 : 1.95) * scale;
    drawRoundedBox(ctx, cx - 1.0 * scale, cy - hw, cx + 0.9 * scale, cy + hw, 0.25, '#0f172a', deform, '#cbd5e1', 0.38);
    if (style === 'quad_rect') {
      drawRoundedBox(ctx, cx - 0.75 * scale, cy - hw + 0.22, cx + 0.7 * scale, cy - 0.12, 0.18, lit ? beamCol : '#94a3b8', deform);
      drawRoundedBox(ctx, cx - 0.75 * scale, cy + 0.12, cx + 0.7 * scale, cy + hw - 0.22, 0.18, lit ? (hi ? '#ffffff' : '#fef08a') : '#94a3b8', deform);
    } else {
      drawRoundedBox(ctx, cx - 0.75 * scale, cy - hw + 0.22, cx + 0.7 * scale, cy + hw - 0.22, 0.18, lit ? beamCol : '#cbd5e1', deform);
      strokePoly(ctx, [[cx + 0.58 * scale, cy - hw + 0.3], [cx + 0.58 * scale, cy + hw - 0.3]], lit ? '#ffffff' : '#e2e8f0', 0.4, deform);
    }
    const ay = cy + side * (hw + 0.45);
    drawRoundedBox(ctx, cx - 0.7 * scale, ay - 0.42, cx + 0.65 * scale, ay + 0.42, 0.18, amber, deform, '#451a03', 0.2);
    return;
  }

  if (style === 'split_drl' || style === 'slit_modern' || style === 'razor_blade') {
    // Sleek upper DRL blade + lower recessed projector pod
    const hw = (style === 'slit_modern' ? 2.55 : 2.35) * scale;
    const drlColor = tInt > 0.06 ? amber : drl ? '#f0f9ff' : '#94a3b8';
    const bladePts: Pt[] = [
      [cx + 0.85 * scale, cy - side * hw * 0.85],
      [cx + 0.55 * scale, cy + side * hw * 0.85],
      [cx - 0.1 * scale, cy + side * hw * 0.92],
      [cx + 0.18 * scale, cy - side * hw * 0.78],
    ];
    fillPoly(ctx, bladePts, '#090d16', deform, '#334155', 0.3);
    strokePoly(ctx, [bladePts[0], bladePts[1]], drlColor, 0.72 * scale, deform);
    if (lights.isSequential && tInt > 0.05) {
      const p = Math.max(0, Math.min(1, lights.turnSweep));
      const ex = bladePts[0][0] + (bladePts[1][0] - bladePts[0][0]) * p;
      const ey = bladePts[0][1] + (bladePts[1][1] - bladePts[0][1]) * p;
      strokePoly(ctx, [bladePts[0], [ex, ey]], '#fde047', 0.82 * scale, deform);
    }
    if (style === 'split_drl') {
      drawRoundedBox(ctx, cx - 1.1 * scale, cy + side * hw * 0.25 - 0.7, cx - 0.25 * scale, cy + side * hw * 0.25 + 0.7, 0.25, lit ? beamCol : '#1e293b', deform, '#334155', 0.28);
    } else {
      drawDeformedDot(ctx, cx + 0.25 * scale, cy, 0.55 * scale, lit ? '#ffffff' : '#64748b', deform);
    }
    return;
  }

  if (style === 'c_clamp') {
    const hw = 2.4 * scale;
    drawRoundedBox(ctx, cx - 1.1 * scale, cy - hw, cx + 0.9 * scale, cy + hw, 0.45, '#0b1120', deform, '#334155', 0.38);
    const drlCol = tInt > 0.06 ? amber : drl ? '#e0f2fe' : '#94a3b8';
    strokePoly(
      ctx,
      [
        [cx - 0.7 * scale, cy + side * (hw - 0.25)],
        [cx + 0.75 * scale, cy + side * (hw - 0.25)],
        [cx + 0.75 * scale, cy - side * (hw - 0.25)],
      ],
      drlCol,
      0.62 * scale,
      deform
    );
    drawDeformedDot(ctx, cx, cy - side * 0.65 * scale, 0.68 * scale, lit ? beamCol : '#475569', deform);
    drawDeformedDot(ctx, cx, cy + side * 0.65 * scale, 0.62 * scale, lit ? (hi ? '#ffffff' : '#fef08a') : '#475569', deform);
    return;
  }

  // euro_block / swept_led / matrix_lux
  const hw = (style === 'matrix_lux' ? 2.55 : style === 'swept_led' ? 2.35 : 2.1) * scale;
  const pts: Pt[] = [
    [cx + 0.95 * scale, cy - side * hw * 0.92],
    [cx + 0.55 * scale, cy + side * hw * 0.95],
    [cx - 1.15 * scale, cy + side * hw * 0.95],
    [cx - 0.75 * scale, cy - side * hw * 0.85],
  ];
  fillPoly(ctx, pts, '#0b1220', deform, '#334155', 0.35);
  const inner: Pt[] = [
    [cx + 0.72 * scale, cy - side * hw * 0.75],
    [cx + 0.42 * scale, cy + side * hw * 0.78],
    [cx - 0.75 * scale, cy + side * hw * 0.78],
    [cx - 0.48 * scale, cy - side * hw * 0.68],
  ];
  fillPoly(ctx, inner, lit ? beamCol : 'rgba(203,213,225,0.6)', deform);
  if (style === 'matrix_lux') {
    for (const k of [-0.45, 0, 0.45]) {
      drawDeformedDot(ctx, cx + 0.05 * scale, cy + k * hw, 0.38 * scale, lit ? '#ffffff' : '#64748b', deform);
    }
  } else {
    drawDeformedDot(ctx, cx + 0.08 * scale, cy - side * 0.4 * scale, 0.58 * scale, lit ? '#ffffff' : '#94a3b8', deform);
  }
  const drlCol = tInt > 0.06 ? amber : drl ? '#e0f2fe' : '#cbd5e1';
  strokePoly(ctx, [pts[0], pts[1]], drlCol, 0.56 * scale, deform);
  if (lights.isSequential && tInt > 0.05) {
    const p = Math.max(0, Math.min(1, lights.turnSweep));
    strokePoly(
      ctx,
      [pts[0], [pts[0][0] + (pts[1][0] - pts[0][0]) * p, pts[0][1] + (pts[1][1] - pts[0][1]) * p]],
      '#fde047',
      0.68 * scale,
      deform
    );
  }
}

/**
 * Draws an individual sculpted rear taillamp cluster (or full-width OLED lightbar).
 */
export function drawStyledRearLamp(
  ctx: CanvasRenderingContext2D,
  style: NewRearLampStyle,
  cx: number,
  cy: number,
  side: -1 | 1,
  scale: number,
  lights: NewVehicleLightState,
  broken: boolean,
  deform: DeformFn
): void {
  const sigOn = side < 0 ? lights.leftSignal : lights.rightSignal;
  const tInt = sigOn ? lights.turnIntensity : 0;
  const redCol = broken ? '#111827' : lights.braking ? '#ff2a2a' : lights.positionOn ? '#ef4444' : '#7f1d1d';
  const amber = tInt > 0.06 ? `rgba(251,191,36,${(0.5 + 0.5 * tInt).toFixed(2)})` : '#78350f';
  const revCol = lights.reversing ? '#ffffff' : '#94a3b8';

  if (broken) {
    drawRoundedBox(ctx, cx - 0.65 * scale, cy - 1.9 * scale, cx + 0.75 * scale, cy + 1.9 * scale, 0.3, '#0b1120', deform, '#334155', 0.3);
    return;
  }

  if (style === 'classic_round_pair') {
    drawDeformedDot(ctx, cx, cy - side * 0.85 * scale, 0.78 * scale, redCol, deform, '#450a0a', 0.25);
    drawDeformedDot(ctx, cx, cy + side * 0.85 * scale, 0.72 * scale, amber, deform, '#451a03', 0.22);
    if (lights.braking) drawDeformedDot(ctx, cx, cy - side * 0.85 * scale, 0.35 * scale, '#fecaca', deform);
    return;
  }

  if (style === 'muscle_triple') {
    drawRoundedBox(ctx, cx - 0.6 * scale, cy - 2.3 * scale, cx + 0.7 * scale, cy + 2.3 * scale, 0.25, '#090d16', deform, '#334155', 0.3);
    for (const off of [-1.45, 0, 1.45]) {
      const litSeg = sigOn && tInt > 0.1 && lights.isSequential
        ? ((off * side + 1.5) / 3.0 <= lights.turnSweep + 0.15)
        : true;
      drawRoundedBox(
        ctx,
        cx - 0.42 * scale,
        cy + off * scale - 0.42 * scale,
        cx + 0.5 * scale,
        cy + off * scale + 0.42 * scale,
        0.15,
        litSeg && sigOn && tInt > 0.08 && off * side > 0 ? '#f59e0b' : redCol,
        deform
      );
    }
    return;
  }

  if (style === 'quad_sport') {
    for (const off of [-1.05, 1.05]) {
      drawDeformedDot(ctx, cx, cy + side * off * scale, 0.86 * scale, '#0f172a', deform, '#475569', 0.28);
      drawDeformedDot(ctx, cx, cy + side * off * scale, 0.68 * scale, redCol, deform);
      if (lights.braking) drawDeformedDot(ctx, cx, cy + side * off * scale, 0.32 * scale, '#fecaca', deform);
    }
    if (sigOn && tInt > 0.05) {
      drawDeformedDot(ctx, cx, cy + side * 1.95 * scale, 0.42 * scale, amber, deform);
    }
    return;
  }

  if (style === 'micro_pod') {
    drawDeformedDot(ctx, cx, cy, 0.95 * scale, '#111827', deform, '#475569', 0.25);
    drawDeformedDot(ctx, cx, cy, 0.72 * scale, redCol, deform);
    drawDeformedDot(ctx, cx, cy + side * 0.42 * scale, 0.32 * scale, amber, deform);
    return;
  }

  const hw = (style === 'classic_vert' || style === 'truck_vert' ? 1.55 : style === 'boomerang_led' ? 2.45 : 2.3) * scale;
  const hd = (style === 'classic_vert' || style === 'truck_vert' ? 0.92 : 0.78) * scale;
  drawRoundedBox(ctx, cx - hd, cy - hw, cx + hd, cy + hw, 0.3, '#0b1120', deform, '#1e293b', 0.3);
  const yMin = cy - hw + 0.16;
  const yMax = cy + hw - 0.16;
  const span = yMax - yMin;
  const outerW = span * 0.28;
  const innerW = span * 0.22;
  if (side < 0) {
    drawRoundedBox(ctx, cx - hd + 0.15, yMin, cx + hd - 0.15, yMin + outerW, 0.15, amber, deform);
    drawRoundedBox(ctx, cx - hd + 0.15, yMin + outerW, cx + hd - 0.15, yMax - innerW, 0.15, redCol, deform);
    drawRoundedBox(ctx, cx - hd + 0.15, yMax - innerW, cx + hd - 0.15, yMax, 0.15, lights.rearFogOn && !lights.reversing ? '#ff1f1f' : revCol, deform);
  } else {
    drawRoundedBox(ctx, cx - hd + 0.15, yMin, cx + hd - 0.15, yMin + innerW, 0.15, revCol, deform);
    drawRoundedBox(ctx, cx - hd + 0.15, yMin + innerW, cx + hd - 0.15, yMax - outerW, 0.15, redCol, deform);
    drawRoundedBox(ctx, cx - hd + 0.15, yMax - outerW, cx + hd - 0.15, yMax, 0.15, amber, deform);
  }
  if (lights.braking) {
    strokePoly(ctx, [[cx - hd * 0.2, yMin + outerW], [cx - hd * 0.2, yMax - innerW]], '#fecaca', 0.42, deform);
  }
}

export function drawFullRearLightbar(
  ctx: CanvasRenderingContext2D,
  x: number,
  halfSpan: number,
  lights: NewVehicleLightState,
  deform: DeformFn
): void {
  const broken = lights.leftRearBroken && lights.rightRearBroken;
  const col = broken ? '#1f2937' : lights.braking ? '#ff2b2b' : lights.positionOn ? '#ef4444' : '#7f1d1d';
  drawRoundedBox(ctx, x - 0.52, -halfSpan, x + 0.52, halfSpan, 0.28, '#090d16', deform, '#334155', 0.25);
  strokePoly(ctx, [[x, -halfSpan + 0.35], [x, halfSpan - 0.35]], col, lights.braking ? 0.92 : 0.65, deform);
  if (lights.braking && !broken) {
    strokePoly(ctx, [[x, -halfSpan + 0.8], [x, halfSpan - 0.8]], 'rgba(255,220,220,0.8)', 0.34, deform);
  }
  if (lights.leftSignal && lights.turnIntensity > 0.08) {
    strokePoly(ctx, [[x, -halfSpan + 0.3], [x, -halfSpan * 0.52]], `rgba(251,191,36,${(0.5 + 0.5 * lights.turnIntensity).toFixed(2)})`, 0.78, deform);
  }
  if (lights.rightSignal && lights.turnIntensity > 0.08) {
    strokePoly(ctx, [[x, halfSpan * 0.52], [x, halfSpan - 0.3]], `rgba(251,191,36,${(0.5 + 0.5 * lights.turnIntensity).toFixed(2)})`, 0.78, deform);
  }
}

export function drawStyledGrille(
  ctx: CanvasRenderingContext2D,
  style: NewGrilleStyle,
  xFront: number,
  halfSpan: number,
  deform: DeformFn
): void {
  if (style === 'closed_ev') {
    strokePoly(ctx, [[xFront - 0.2, -halfSpan * 0.7], [xFront - 0.2, halfSpan * 0.7]], 'rgba(15,23,42,0.4)', 0.55, deform);
    return;
  }
  const d = style === 'supercar_vents' ? 2.1 : style === 'offroad_winch' ? 1.85 : 1.35;
  if (style === 'split_kidney') {
    for (const side of [-1, 1] as const) {
      const y1 = side * 0.55;
      const y2 = side * halfSpan;
      drawRoundedBox(ctx, xFront - d, Math.min(y1, y2), xFront - 0.15, Math.max(y1, y2), 0.35, '#090d16', deform, '#cbd5e1', 0.4);
    }
    return;
  }
  const bg = style === 'chrome_waterfall' || style === 'hd_chrome' ? '#1e293b' : '#090d16';
  const rim = style === 'chrome_bars' || style === 'chrome_waterfall' || style === 'hd_chrome' ? '#cbd5e1' : '#334155';
  drawRoundedBox(ctx, xFront - d, -halfSpan, xFront - 0.15, halfSpan, 0.32, bg, deform, rim, 0.42);
  const step = style === 'chrome_waterfall' || style === 'hd_chrome' ? 0.95 : 1.3;
  const slatCol = style === 'chrome_bars' || style === 'chrome_waterfall' || style === 'hd_chrome' ? '#e2e8f0' : '#475569';
  for (let y = -halfSpan + step * 0.7; y < halfSpan - 0.4; y += step) {
    strokePoly(ctx, [[xFront - d + 0.25, y], [xFront - 0.3, y]], slatCol, 0.32, deform);
  }
  if (style === 'offroad_winch') {
    drawRoundedBox(ctx, xFront - 0.6, -2.0, xFront + 0.6, 2.0, 0.2, '#334155', deform, '#94a3b8', 0.3);
    drawRoundedBox(ctx, xFront + 0.15, -0.7, xFront + 0.95, 0.7, 0.2, '#dc2626', deform);
  }
  if (style === 'hex_sport') {
    strokePoly(ctx, [[xFront - 0.35, -halfSpan + 0.4], [xFront - 0.35, halfSpan - 0.4]], '#ef4444', 0.35, deform);
  }
}

export function drawStyledBumper(
  ctx: CanvasRenderingContext2D,
  style: NewBumperStyle,
  isFront: boolean,
  edgeX: number,
  halfW: number,
  basePaint: string,
  deform: DeformFn
): void {
  const dir = isFront ? 1 : -1;
  const x1 = isFront ? edgeX - 1.4 : edgeX - 0.45;
  const x2 = isFront ? edgeX + 0.45 : edgeX + 1.4;
  const hw = halfW * 0.96;

  let fill = shadePaint(basePaint, -0.05);
  let rim = 'rgba(2,6,23,0.45)';
  if (style === 'chrome_blade' || style === 'chrome_step' || style === 'retro_pods') {
    fill = '#cbd5e1';
    rim = '#334155';
  } else if (style === 'unpainted_90s' || style === 'cladding_offroad') {
    fill = '#1f2937';
    rim = '#0b1120';
  } else if (style === 'steel_winch') {
    fill = '#1e293b';
    rim = '#020617';
  } else if (style === 'carbon_splitter') {
    fill = '#111827';
    rim = '#334155';
  }

  drawRoundedBox(ctx, Math.min(x1, x2), -hw, Math.max(x1, x2), hw, 0.55, fill, deform, rim, 0.42);
  if (style === 'chrome_blade' || style === 'chrome_step') {
    strokePoly(ctx, [[edgeX + dir * 0.12, -hw + 0.8], [edgeX + dir * 0.12, hw - 0.8]], 'rgba(255,255,255,0.65)', 0.42, deform);
  }
  if (style === 'retro_pods') {
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, edgeX - 0.7, s * hw * 0.42 - 0.7, edgeX + 0.8, s * hw * 0.42 + 0.7, 0.25, '#0f172a', deform, '#cbd5e1', 0.3);
    }
  }
  if (style === 'carbon_splitter' && isFront) {
    drawRoundedBox(ctx, edgeX + 0.1, -hw * 0.94, edgeX + 0.95, hw * 0.94, 0.3, '#0b1120', deform, '#475569', 0.3);
  }
  if (style === 'steel_winch' && isFront) {
    for (const s of [-1, 1] as const) {
      drawDeformedDot(ctx, edgeX + 0.55, s * hw * 0.48, 0.42, '#dc2626', deform, '#450a0a', 0.2);
    }
  }
}

export function drawHoodSculptDetail(
  ctx: CanvasRenderingContext2D,
  style: NewHoodStyle,
  x1: number,
  x2: number,
  halfW: number,
  paint: string,
  deform: DeformFn
): void {
  const mx = (x1 + x2) * 0.5;
  const len = x2 - x1;
  if (len <= 2) return;
  if (style === 'power_dome') {
    drawRoundedBox(ctx, x1 + len * 0.12, -halfW * 0.46, x2 - len * 0.12, halfW * 0.46, 0.65, shadePaint(paint, 0.06), deform, 'rgba(2,6,23,0.28)', 0.35);
  } else if (style === 'center_spine') {
    strokePoly(ctx, [[x1 + 0.5, 0], [x2 - 0.5, 0]], shadePaint(paint, 0.18), 0.75, deform);
    strokePoly(ctx, [[x1 + 0.5, -0.5], [x2 - 0.5, -0.5]], 'rgba(2,6,23,0.22)', 0.3, deform);
  } else if (style === 'ribbed_classic') {
    for (const f of [-0.42, 0.42]) {
      strokePoly(ctx, [[x1 + 0.7, halfW * f], [x2 - 0.8, halfW * f * 0.9]], 'rgba(2,6,23,0.28)', 0.45, deform);
    }
  } else if (style === 'twin_vents' || style === 'side_gills') {
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, mx - len * 0.22, s * halfW * 0.42 - 0.75, mx + len * 0.22, s * halfW * 0.42 + 0.75, 0.25, '#0f172a', deform, '#334155', 0.25);
      for (let rx = mx - len * 0.15; rx <= mx + len * 0.16; rx += Math.max(0.8, len * 0.1)) {
        strokePoly(ctx, [[rx, s * halfW * 0.42 - 0.55], [rx, s * halfW * 0.42 + 0.55]], '#334155', 0.22, deform);
      }
    }
  } else if (style === 'muscle_scoop' || style === 'shaker') {
    drawRoundedBox(ctx, mx - len * 0.28, -halfW * 0.30, mx + len * 0.26, halfW * 0.30, 0.4, '#111827', deform, '#475569', 0.35);
    strokePoly(ctx, [[mx + len * 0.22, -halfW * 0.24], [mx + len * 0.22, halfW * 0.24]], '#020617', 0.75, deform);
    if (style === 'shaker') {
      drawRoundedBox(ctx, mx - len * 0.14, -halfW * 0.2, mx + len * 0.14, halfW * 0.2, 0.25, '#94a3b8', deform, '#1e293b', 0.28);
    }
  } else if (style === 'clamshell') {
    strokePoly(ctx, [[x1 + 0.6, -halfW * 0.68], [x2 - 0.8, -halfW * 0.48]], 'rgba(2,6,23,0.3)', 0.4, deform);
    strokePoly(ctx, [[x1 + 0.6, halfW * 0.68], [x2 - 0.8, halfW * 0.48]], 'rgba(2,6,23,0.3)', 0.4, deform);
  } else if (style === 'aero_duct') {
    drawRoundedBox(ctx, mx - len * 0.2, -halfW * 0.34, mx + len * 0.26, halfW * 0.34, 0.4, '#0b1120', deform, '#334155', 0.3);
  } else if (style === 'box_louvers') {
    for (let i = 0; i < 4; i++) {
      const lx = x1 + len * (0.28 + i * 0.14);
      strokePoly(ctx, [[lx, -halfW * 0.56], [lx, halfW * 0.56]], '#0f172a', 0.42, deform);
    }
  }
}

export function drawExhaustTips(
  ctx: CanvasRenderingContext2D,
  style: NewExhaustStyle,
  rearX: number,
  halfW: number,
  deform: DeformFn
): void {
  if (style === 'hidden') return;
  const tipCol = style === 'dual_chrome' || style === 'quad' ? '#cbd5e1' : '#475569';
  const drawTip = (y: number, r = 0.55) => {
    drawRoundedBox(ctx, rearX - 0.9, y - r, rearX + 0.25, y + r, 0.2, tipCol, deform, '#0f172a', 0.22);
    drawRoundedBox(ctx, rearX - 0.85, y - r * 0.55, rearX - 0.45, y + r * 0.55, 0.12, '#020617', deform);
  };
  if (style === 'single_left') drawTip(-halfW * 0.56);
  else if (style === 'single_right') drawTip(halfW * 0.56);
  else if (style === 'dual' || style === 'dual_chrome') {
    drawTip(-halfW * 0.56);
    drawTip(halfW * 0.56);
  } else if (style === 'center_twin') {
    drawTip(-0.78, 0.5);
    drawTip(0.78, 0.5);
  } else if (style === 'quad') {
    drawTip(-halfW * 0.62, 0.45);
    drawTip(-halfW * 0.44, 0.45);
    drawTip(halfW * 0.44, 0.45);
    drawTip(halfW * 0.62, 0.45);
  } else if (style === 'side_exit') {
    drawRoundedBox(ctx, -4, -halfW - 0.7, -2.5, -halfW + 0.1, 0.2, '#cbd5e1', deform);
    drawRoundedBox(ctx, -4, halfW - 0.1, -2.5, halfW + 0.7, 0.2, '#cbd5e1', deform);
  }
}

export function drawWiperBlades(
  ctx: CanvasRenderingContext2D,
  wsBaseX: number,
  halfW: number,
  count: 1 | 2 | 3,
  deform: DeformFn
): void {
  const ys = count === 1 ? [0] : count === 2 ? [-halfW * 0.42, halfW * 0.22] : [-halfW * 0.55, 0, halfW * 0.55];
  for (const y of ys) {
    strokePoly(ctx, [[wsBaseX + 0.25, y - halfW * 0.24], [wsBaseX + 1.05, y + halfW * 0.22]], '#0f172a', 0.42, deform);
  }
}
