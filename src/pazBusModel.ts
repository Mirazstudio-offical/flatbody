/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from './vehicleArchetypes';
import { getEngineBayLayout } from './engineBlueprint';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
} from './engineBayVisuals';
import {
  Pt,
  shadePaint,
  getLiveOpticsState,
  fillPoly,
  strokePoly,
  drawRoundedBox,
  drawDeformedDot,
  drawBoxShadow,
  createBodyMetallicGradient,
  createRoofGradient,
  createGlassGradient,
  drawGlassGlint,
  drawTreadedTire,
  drawArticulatedDoorLeaf,
} from './vehicleModelPrimitives';
import { getCityBusDoorsVisualPose, getCityBusInteriorLayout } from './busInteriorSystem';

/**
 * Strictly 90° overhead PAZ-4234 City Bus (ПАЗ-4234 Городской).
 * Zero folded front/rear faces: all bumpers, lamps, cowl louvers, hatches,
 * 4-leaf folding accordion doors, tubular mirrors and split windshield are
 * rendered strictly from overhead orthographic geometry.
 */

export function drawPazBusHullShape(
  halfL: number,
  halfW: number,
  fc: number,
  rc: number
): Pt[] {
  const fX = halfL - fc;
  const rX = -halfL + rc;
  return [
    [fX, -halfW * 0.76],
    [fX - 0.75, -halfW * 0.94],
    [fX - 2.3, -halfW],
    [rX + 2.2, -halfW],
    [rX + 0.65, -halfW * 0.93],
    [rX, -halfW * 0.78],
    [rX, halfW * 0.78],
    [rX + 0.65, halfW * 0.93],
    [rX + 2.2, halfW],
    [fX - 2.3, halfW],
    [fX - 0.75, halfW * 0.94],
    [fX, halfW * 0.76],
  ];
}

export function renderPazBusWheels(
  vCtx: VehicleRenderContext,
  steerAngle: number
): void {
  const { ctx, halfL, halfW, deform } = vCtx;
  const effSteer = steerAngle || 0;

  // Synchronized strictly with getVehicleAxleGeometry ('bus': 0.62 / 0.40)
  const frontX = halfL * 0.62;
  const rearX = -halfL * 0.40;
  const wheelLen = 8.4;
  const wheelW = 2.75;
  const trackY = halfW - 1.15;

  for (const side of [-1, 1] as const) {
    const [fx, fy] = deform(frontX, side * trackY);
    drawTreadedTire(ctx, fx, fy, wheelLen, wheelW, effSteer, 'heavy');

    const [rx, ry] = deform(rearX, side * trackY);
    drawTreadedTire(ctx, rx, ry, wheelLen, wheelW, 0, 'heavy');

    // Dual inner rear tire (двускатная ошиновка)
    const [rxIn, ryIn] = deform(rearX, side * (trackY - wheelW * 0.86));
    drawTreadedTire(ctx, rxIn, ryIn, wheelLen, wheelW * 0.88, 0, 'heavy');
  }
}

export function renderPazBusChassisLayer(vCtx: VehicleRenderContext): void {
  const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
  const opt = getLiveOpticsState(car);
  const fX = halfL - fc;
  const rX = -halfL + rc;
  const baseColor = car.color || '#0284c7';
  const cbPose = getCityBusDoorsVisualPose(car);
  const cbLayout = getCityBusInteriorLayout(car);

  const frontAxleX = halfL * 0.62;
  const rearAxleX = -halfL * 0.40;

  // 1. Subtle molded rubber wheel-arch flare lips on outer flanks
  for (const side of [-1, 1] as const) {
    const outerY = side * halfW;
    const innerY = side * (halfW - 0.82);
    for (const ax of [frontAxleX, rearAxleX]) {
      const hl = 4.9;
      fillPoly(
        ctx,
        [
          [ax - hl, outerY],
          [ax - hl * 0.72, innerY],
          [ax + hl * 0.72, innerY],
          [ax + hl, outerY],
        ],
        '#18202c',
        deform,
        'rgba(2,6,23,0.48)',
        0.34
      );
    }
  }

  // 2. Classic PAZ lower skirt trim, aluminum rub-rail, and 3 amber flank marker lights
  const doorFront = cbPose.doors.find((d) => d.doorKey === 'front');
  const doorRear = cbPose.doors.find((d) => d.doorKey === 'rear');
  const rightSegs: [number, number][] = [
    [rX + 2.4, (doorRear?.gapX1 ?? -halfL * 0.74) - 0.2],
    [(doorRear?.gapX2 ?? -halfL * 0.52) + 0.2, (doorFront?.gapX1 ?? halfL * 0.20) - 0.2],
    [(doorFront?.gapX2 ?? halfL * 0.42) + 0.2, fX - 2.6],
  ];

  // Left flank (-Y): continuous rub-rail & driver cab door seams
  const leftBeltY = -(halfW - 0.52);
  strokePoly(ctx, [[rX + 2.4, leftBeltY], [fX - 2.6, leftBeltY]], '#1e293b', 0.65, deform);
  strokePoly(ctx, [[rX + 2.6, -(halfW - 0.86)], [fX - 2.8, -(halfW - 0.86)]], 'rgba(241,245,249,0.28)', 0.34, deform);

  // Driver's left-side cab door shutlines + recessed handle + fuel filler door
  const drvDoorX1 = cbLayout.cabPartitionX + 1.0;
  const drvDoorX2 = fX - 6.6;
  for (const sx of [drvDoorX1, drvDoorX2]) {
    strokePoly(ctx, [[sx, -(halfW - 1.3)], [sx, -(halfW - 0.15)]], 'rgba(15,23,42,0.52)', 0.42, deform);
  }
  drawRoundedBox(
    ctx,
    drvDoorX1 + 1.0,
    -halfW + 0.25,
    drvDoorX1 + 2.4,
    -halfW + 0.75,
    0.15,
    '#0f172a',
    deform,
    '#475569',
    0.22
  );
  // Left-side diesel fuel filler cap between axles (matches fuelCapOffset localFFrac=-0.05, localRFrac=-0.48)
  drawRoundedBox(
    ctx,
    -halfL * 0.13,
    -halfW + 0.22,
    -halfL * 0.03,
    -halfW + 0.92,
    0.2,
    shadePaint(baseColor, -0.18),
    deform,
    '#0f172a',
    0.32
  );
  drawDeformedDot(ctx, -halfL * 0.08, -halfW + 0.56, 0.26, '#334155', deform);

  // Right flank (+Y): rub-rails segmented cleanly around the 2 folding door cutouts
  for (const [sx1, sx2] of rightSegs) {
    if (sx2 > sx1 + 1.2) {
      strokePoly(ctx, [[sx1, halfW - 0.52], [sx2, halfW - 0.52]], '#1e293b', 0.65, deform);
      strokePoly(ctx, [[sx1, halfW - 0.86], [sx2, halfW - 0.86]], 'rgba(241,245,249,0.28)', 0.34, deform);
    }
  }

  // Amber side clearance marker pips along both lower edges
  const markerColor = opt.positionOn ? '#fbbf24' : '#92400e';
  for (const mx of [-halfL * 0.80, -halfL * 0.04, halfL * 0.80]) {
    drawRoundedBox(ctx, mx - 0.55, -halfW + 0.08, mx + 0.55, -halfW + 0.44, 0.12, markerColor, deform);
    if (mx > -halfL * 0.50 || mx < -halfL * 0.78) {
      drawRoundedBox(ctx, mx - 0.55, halfW - 0.44, mx + 0.55, halfW - 0.08, 0.12, markerColor, deform);
    }
  }

  // 3. Recessed PAZ 2-step stairwells beneath the 2 folding doors on right flank (+Y)
  for (const entry of cbPose.doors) {
    drawRoundedBox(
      ctx,
      entry.gapX1 + 0.12,
      halfW - 2.6,
      entry.gapX2 - 0.12,
      halfW - 0.10,
      0.22,
      '#0b1019',
      deform,
      'rgba(148,163,184,0.34)',
      0.32
    );
    // Yellow safety tread edge & aluminum outer sill plate
    drawRoundedBox(
      ctx,
      entry.gapX1 + 0.35,
      halfW - 1.15,
      entry.gapX2 - 0.35,
      halfW - 0.25,
      0.12,
      '#eab308',
      deform
    );
  }

  // 4. Strictly Overhead Steel Front Bumper Shelf + Rubber Overriders ("Клыки") + Tow Loops
  fillPoly(
    ctx,
    [
      [fX + 0.92, -halfW * 0.72],
      [fX + 0.35, -halfW * 0.90],
      [fX - 0.55, -halfW * 0.96],
      [fX - 0.55, halfW * 0.96],
      [fX + 0.35, halfW * 0.90],
      [fX + 0.92, halfW * 0.72],
    ],
    '#273244',
    deform,
    '#090d16',
    0.55
  );
  // Chrome/metallic top bumper highlight strip
  strokePoly(
    ctx,
    [
      [fX + 0.65, -halfW * 0.66],
      [fX + 0.22, -halfW * 0.85],
      [fX - 0.30, -halfW * 0.92],
    ],
    'rgba(226,232,240,0.42)',
    0.34,
    deform
  );
  strokePoly(
    ctx,
    [
      [fX + 0.65, halfW * 0.66],
      [fX + 0.22, halfW * 0.85],
      [fX - 0.30, halfW * 0.92],
    ],
    'rgba(226,232,240,0.42)',
    0.34,
    deform
  );
  // Center step pad + 2 rubber bumper overriders ("клыки") + recessed tow hooks
  drawRoundedBox(ctx, fX + 0.15, -3.4, fX + 0.82, 3.4, 0.18, '#0f172a', deform, '#475569', 0.22);
  for (const side of [-1, 1] as const) {
    const ky = side * (halfW * 0.34);
    drawRoundedBox(ctx, fX + 0.12, ky - 0.72, fX + 1.15, ky + 0.72, 0.22, '#090d16', deform, '#334155', 0.26);
    drawDeformedDot(ctx, fX + 0.62, side * (halfW * 0.50), 0.28, '#1e293b', deform, '#64748b', 0.2);
  }

  // 5. Overhead Front Corner Bevel Headlamps, Corner Amber Turn Signals & Bumper Fog Pips
  // Aligned strictly with opticsMounts: headlightYFrac = ±0.40 (±11.2), fogYFrac = ±0.34 (±9.52)
  for (const side of [-1, 1] as const) {
    const broken = side < 0 ? opt.leftHeadBroken : opt.rightHeadBroken;
    const turnInt = side < 0 ? opt.leftTurn : opt.rightTurn;
    const hy = side * (halfW * 2) * 0.40;
    const fy = side * (halfW * 2) * 0.34;

    // Overhead bezel housing tucked into rounded front corner
    drawRoundedBox(
      ctx,
      fX - 1.15,
      Math.min(hy - 1.55, hy + 1.55),
      fX - 0.08,
      Math.max(hy - 1.55, hy + 1.55),
      0.32,
      '#0f172a',
      deform,
      '#475569',
      0.28
    );

    if (broken) {
      drawRoundedBox(ctx, fX - 0.95, hy - 1.25, fX - 0.22, hy + 1.25, 0.2, '#020617', deform);
    } else {
      // Main round sealed-beam headlamp top-edge lens rim (inboard)
      const mainY1 = side < 0 ? hy - 0.25 : hy - 1.35;
      const mainY2 = side < 0 ? hy + 1.35 : hy + 0.25;
      const lensCol = opt.headlightsOn
        ? opt.highBeam
          ? '#ffffff'
          : '#fef08a'
        : opt.positionOn
          ? '#fef3c7'
          : '#cbd5e1';
      drawRoundedBox(ctx, fX - 0.85, mainY1, fX - 0.14, mainY2, 0.22, '#334155', deform);
      drawRoundedBox(ctx, fX - 0.42, mainY1 + 0.15, fX - 0.08, mainY2 - 0.15, 0.15, lensCol, deform);
      if (opt.headlightsOn) {
        drawDeformedDot(ctx, fX - 0.25, (mainY1 + mainY2) * 0.5, 0.42, '#ffffff', deform);
      }

      // Wraparound corner amber turn indicator rim (outboard)
      const sigY1 = side < 0 ? hy - 1.45 : hy + 0.35;
      const sigY2 = side < 0 ? hy - 0.35 : hy + 1.45;
      const sigCol = turnInt > 0.2 ? '#fbbf24' : '#b45309';
      drawRoundedBox(ctx, fX - 1.02, sigY1, fX - 0.20, sigY2, 0.2, sigCol, deform);
      if (turnInt > 0.3) {
        drawDeformedDot(ctx, fX - 0.52, (sigY1 + sigY2) * 0.5, 0.38, '#fef08a', deform);
      }
    }

    // Rectangular yellow fog lamp mounted on top of bumper shelf
    drawRoundedBox(ctx, fX + 0.05, fy - 0.72, fX + 0.72, fy + 0.72, 0.18, '#0f172a', deform);
    drawRoundedBox(
      ctx,
      fX + 0.18,
      fy - 0.54,
      fX + 0.62,
      fy + 0.54,
      0.12,
      opt.frontFogOn && !broken ? '#fde047' : '#94a3b8',
      deform
    );
  }

  // 6. Strictly Overhead Rear Steel Bumper Shelf + Exhaust Tailpipe + Rear Corner Taillight Top Edges
  fillPoly(
    ctx,
    [
      [rX - 0.85, -halfW * 0.72],
      [rX - 0.32, -halfW * 0.90],
      [rX + 0.55, -halfW * 0.95],
      [rX + 0.55, halfW * 0.95],
      [rX - 0.32, halfW * 0.90],
      [rX - 0.85, halfW * 0.72],
    ],
    '#273244',
    deform,
    '#090d16',
    0.55
  );
  // Rubber corner buffer ends on rear bumper
  for (const side of [-1, 1] as const) {
    const ry = side * halfW * 0.78;
    drawRoundedBox(ctx, rX - 0.72, ry - 0.85, rX + 0.15, ry + 0.85, 0.2, '#0f172a', deform);
  }
  // Single left-rear steel exhaust pipe stub protruding beneath left corner
  drawRoundedBox(ctx, rX - 1.15, -halfW * 0.70, rX + 0.25, -halfW * 0.58, 0.18, '#64748b', deform, '#0f172a', 0.32);

  // Overhead rear corner taillight rims aligned with opticsMounts (taillightYFrac = ±0.41)
  for (const side of [-1, 1] as const) {
    const broken = side < 0 ? opt.leftTailBroken : opt.rightTailBroken;
    const turnInt = side < 0 ? opt.leftTurn : opt.rightTurn;
    const ty = side * (halfW * 2) * 0.41;

    drawRoundedBox(ctx, rX + 0.08, ty - 1.45, rX + 1.02, ty + 1.45, 0.25, '#0f172a', deform, '#334155', 0.25);
    if (broken) {
      drawRoundedBox(ctx, rX + 0.20, ty - 1.20, rX + 0.88, ty + 1.20, 0.15, '#020617', deform);
      continue;
    }

    // 3 classic PAZ vertical taillight lens top edges (outboard amber turn, middle red tail/brake, inboard reverse)
    const sigY1 = side < 0 ? ty - 1.32 : ty + 0.42;
    const sigY2 = side < 0 ? ty - 0.42 : ty + 1.32;
    drawRoundedBox(ctx, rX + 0.18, sigY1, rX + 0.84, sigY2, 0.15, turnInt > 0.2 ? '#fbbf24' : '#92400e', deform);

    const redY1 = side < 0 ? ty - 0.36 : ty - 0.62;
    const redY2 = side < 0 ? ty + 0.62 : ty + 0.36;
    const redCol = opt.braking ? '#ff3b3b' : opt.positionOn ? '#dc2626' : '#7f1d1d';
    drawRoundedBox(ctx, rX + 0.18, redY1, rX + 0.86, redY2, 0.15, redCol, deform);
    if (opt.braking) {
      drawDeformedDot(ctx, rX + 0.48, (redY1 + redY2) * 0.5, 0.38, '#fecaca', deform);
    }

    const revY1 = side < 0 ? ty + 0.68 : ty - 1.32;
    const revY2 = side < 0 ? ty + 1.32 : ty - 0.68;
    drawRoundedBox(ctx, rX + 0.22, revY1, rX + 0.82, revY2, 0.15, opt.reversing ? '#f8fafc' : '#cbd5e1', deform);
  }
}

export function renderPazBusUpperLayer(vCtx: VehicleRenderContext): void {
  const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
  const opt = getLiveOpticsState(car);
  const fX = halfL - fc;
  const rX = -halfL + rc;
  const baseColor = car.color || '#0284c7';
  const roofColor = car.roofColor || '#f8fafc';
  const hoodExposed = isVehicleHoodVisualOpenOrBuckled(car);
  const cbPose = getCityBusDoorsVisualPose(car);
  const [frontEntry, rearEntry] = cbPose.doors;

  // Front nose cowl, service flap & panoramic split windshield geometry
  const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, vCtx.cabinX, vCtx.cabinL, vCtx.cabinW);
  const wsFront = fX - 1.35;
  const wsRear = fX - 7.6;
  const roofRear = rX + 1.95;
  const gW = halfW * 0.90;
  const roofW = halfW * 0.86;

  // 1. Overhead Front Engine Service Flap & Cowl Intake Louvers (flat top deck)
  if (!hoodExposed && bay.zone === 'front') {
    const flapX1 = Math.max(wsRear, bay.hoodX1);
    const flapX2 = Math.min(fX - 0.65, bay.hoodX2);
    if (flapX2 > flapX1 + 1.2) {
      drawRoundedBox(
        ctx,
        flapX1,
        -bay.hoodHalfW,
        flapX2,
        bay.hoodHalfW,
        0.55,
        createBodyMetallicGradient(ctx, bay.hoodHalfW, shadePaint(baseColor, 0.03)),
        deform,
        'rgba(15,23,42,0.55)',
        0.48
      );
      // Stamped cooling louvers & central PAZ cowl emblem button
      for (let vy = -bay.hoodHalfW * 0.68; vy <= bay.hoodHalfW * 0.68; vy += 1.45) {
        strokePoly(ctx, [[flapX1 + 1.2, vy], [flapX2 - 1.4, vy]], 'rgba(15,23,42,0.34)', 0.42, deform);
      }
      // Twin recessed front service hatch latches
      for (const side of [-1, 1] as const) {
        drawRoundedBox(
          ctx,
          flapX2 - 1.15,
          side * bay.hoodHalfW * 0.56 - 0.45,
          flapX2 - 0.35,
          side * bay.hoodHalfW * 0.56 + 0.45,
          0.16,
          '#1e293b',
          deform
        );
      }
    }
  } else if (hoodExposed && bay.zone === 'front') {
    // Dark recessed under-cowl engine cavity revealed beneath articulated service hatch
    drawRoundedBox(
      ctx,
      bay.bayX1 - 0.2,
      -bay.bayHalfW - 0.3,
      bay.bayX2 + 0.2,
      bay.bayHalfW + 0.3,
      0.35,
      '#090d16',
      deform,
      '#334155',
      0.4
    );
  }

  // 2. Overhead Left & Right Bonded/Gasketed Side Window Rails (split cleanly around the 2 PAZ doors)
  // Left flank (-Y): classic PAZ multi-pane window top strip + vent frame mullions
  fillPoly(
    ctx,
    [
      [wsFront - 1.1, -gW * 0.92],
      [roofRear + 0.4, -gW * 0.93],
      [roofRear + 0.4, -(halfW - 0.65)],
      [wsFront - 1.4, -(halfW - 0.72)],
    ],
    createGlassGradient(ctx, wsFront, 0, roofRear, -halfW, 'smoke'),
    deform,
    '#090d16',
    0.48
  );
  // Aluminum window pillars + upper sliding vent ticks along left flank
  for (let px = -halfL * 0.74; px <= halfL * 0.72; px += 10.2) {
    strokePoly(ctx, [[px, -gW * 0.93], [px, -(halfW - 0.65)]], '#090d16', 0.72, deform);
    strokePoly(ctx, [[px + 0.38, -gW * 0.93], [px + 0.38, -(halfW - 0.65)]], 'rgba(226,232,240,0.45)', 0.28, deform);
    // Small sliding upper vent latch tick ("форточка")
    if (px < halfL * 0.56) {
      strokePoly(ctx, [[px + 1.2, -(halfW - 0.85)], [px + 4.4, -(halfW - 0.85)]], 'rgba(226,232,240,0.34)', 0.26, deform);
    }
  }

  // Right flank (+Y): window top strips segmented around front and rear folding door openings
  const rightGlassSegs: [number, number][] = [
    [roofRear + 0.4, (rearEntry?.gapX1 ?? -halfL * 0.74) - 0.15],
    [(rearEntry?.gapX2 ?? -halfL * 0.52) + 0.15, (frontEntry?.gapX1 ?? halfL * 0.20) - 0.15],
    [(frontEntry?.gapX2 ?? halfL * 0.42) + 0.15, wsFront - 1.1],
  ];
  for (const [wx1, wx2] of rightGlassSegs) {
    if (wx2 > wx1 + 1.6) {
      fillPoly(
        ctx,
        [
          [wx2, gW * 0.92],
          [wx1, gW * 0.93],
          [wx1, halfW - 0.65],
          [wx2, halfW - 0.72],
        ],
        createGlassGradient(ctx, wx2, 0, wx1, halfW, 'smoke'),
        deform,
        '#090d16',
        0.48
      );
    }
  }
  for (let px = -halfL * 0.74; px <= halfL * 0.72; px += 10.2) {
    const inDoor = cbPose.doors.some((e) => px >= e.gapX1 - 0.45 && px <= e.gapX2 + 0.45);
    if (!inDoor) {
      strokePoly(ctx, [[px, gW * 0.93], [px, halfW - 0.65]], '#090d16', 0.72, deform);
      strokePoly(ctx, [[px + 0.38, gW * 0.93], [px + 0.38, halfW - 0.65]], 'rgba(226,232,240,0.45)', 0.28, deform);
    }
  }

  // Thin overhead top edge of the rear emergency glass gasket (strictly overhead rim, NO vertical face)
  drawRoundedBox(ctx, rX + 0.65, -halfW * 0.64, rX + 1.85, halfW * 0.64, 0.28, '#090d16', deform, '#334155', 0.3);
  strokePoly(ctx, [[rX + 1.15, -halfW * 0.56], [rX + 1.15, halfW * 0.56]], 'rgba(148,163,184,0.35)', 0.42, deform);

  // Native rear glass shatter spiderweb when rearGlassCracked is set
  if (car.damage?.rearGlassCracked) {
    const cx = rX + 1.25;
    for (let i = -3; i <= 3; i++) {
      strokePoly(
        ctx,
        [
          [cx, i * 1.4],
          [cx + (i % 2 === 0 ? 0.55 : -0.45), i * 2.1],
        ],
        'rgba(224,242,254,0.88)',
        0.38,
        deform
      );
    }
  }

  // 3. Split 2-Pane Curved PAZ Front Windshield + Center Rubber Mullion + Articulated Wipers
  fillPoly(
    ctx,
    [
      [wsFront, -gW * 0.86],
      [wsFront, gW * 0.86],
      [wsRear, gW * 0.95],
      [wsRear, -gW * 0.95],
    ],
    createGlassGradient(ctx, wsFront, -gW, wsRear, gW, 'blue'),
    deform,
    '#090d16',
    0.72
  );
  // Subtle interior dashboard & steering wheel hint visible under glass
  drawRoundedBox(ctx, wsFront - 2.3, -gW * 0.80, wsFront - 0.5, gW * 0.80, 0.4, 'rgba(9,13,22,0.55)', deform);
  drawDeformedDot(ctx, wsFront - 3.3, -gW * 0.54, 1.85, 'rgba(15,23,42,0.45)', deform, 'rgba(148,163,184,0.22)', 0.42);
  drawGlassGlint(ctx, wsRear + 0.5, -gW * 0.82, wsFront - 0.5, gW * 0.82, 0.17, deform);
  // Iconic PAZ center vertical rubber divider post (splits windshield into 2 halves)
  strokePoly(ctx, [[wsFront + 0.1, 0], [wsRear - 0.1, 0]], '#090d16', 1.05, deform);
  strokePoly(ctx, [[wsFront, 0], [wsRear, 0]], '#334155', 0.35, deform);

  // Twin live articulated wipers synced with car.wiperAngle
  const wiperAngle = car.wiperAngle || 0;
  for (const baseY of [-gW * 0.48, gW * 0.36]) {
    const px1 = wsFront - 0.25;
    const py1 = baseY;
    const swing = 0.42 + wiperAngle * 0.95;
    const px2 = px1 - Math.cos(swing) * 3.8;
    const py2 = py1 + Math.sin(swing) * 3.2;
    strokePoly(ctx, [[px1, py1], [px2, py2]], '#090d16', 0.58, deform);
    drawDeformedDot(ctx, px1, py1, 0.28, '#334155', deform);
  }

  // Native 2-pane PAZ windshield crack damage overlay (renderer.ts skips generic cracks for 'bus')
  if (car.damage?.windshieldCracked) {
    const cx = (wsFront + wsRear) * 0.5;
    const cy = -gW * 0.38;
    drawDeformedDot(ctx, cx, cy, 1.1, 'rgba(15,23,42,0.82)', deform);
    for (let i = 0; i < 7; i++) {
      const ang = (i / 7) * Math.PI * 2 + 0.25;
      const len = 1.8 + (i % 2) * 1.1;
      strokePoly(
        ctx,
        [
          [cx, cy],
          [cx + Math.cos(ang) * len, cy + Math.sin(ang) * len],
        ],
        'rgba(224,242,254,0.92)',
        0.44,
        deform
      );
    }
  }

  // 4. Signature PAZ Tubular A-Pillar Dual Mirror Brackets (overhead view)
  for (const side of [-1, 1] as const) {
    const mBaseX = wsRear + 0.6;
    const mBaseY = side * (halfW - 0.35);
    const mTipX = fX + (side > 0 ? 1.6 : 1.0); // passenger mirror sweeps farther forward to view front door
    const mTipY = side * (halfW + 2.35);
    // Upper and lower tubular steel stays forming an open A-frame bracket
    strokePoly(ctx, [[mBaseX, mBaseY], [mTipX - 0.9, mTipY], [mTipX, mTipY]], '#1e293b', 0.65, deform);
    strokePoly(ctx, [[mBaseX + 2.1, mBaseY], [mTipX - 0.4, mTipY]], '#334155', 0.45, deform);
    // Vertical commercial mirror pod + slim lower wide-angle spotter rim
    drawRoundedBox(ctx, mTipX - 1.25, mTipY - 0.65, mTipX + 1.15, mTipY + 0.65, 0.42, '#0f172a', deform, '#475569', 0.35);
    strokePoly(ctx, [[mTipX - 0.85, mTipY - side * 0.45], [mTipX + 0.75, mTipY - side * 0.45]], '#94a3b8', 0.25, deform);
  }

  // 5. Classic Rounded PAZ Cream-White Roof Deck, Rain Drip Gutters & Panel Seams
  drawRoundedBox(
    ctx,
    roofRear,
    -roofW,
    wsRear + 0.35,
    roofW,
    1.75,
    createRoofGradient(ctx, roofW, roofColor),
    deform,
    'rgba(15,23,42,0.52)',
    0.68
  );

  // Subtle curved roof crown highlight along centerline
  strokePoly(
    ctx,
    [[roofRear + 2.2, 0], [wsRear - 1.4, 0]],
    'rgba(255,255,255,0.34)',
    2.4,
    deform
  );

  // Aluminum drip-rail rain gutters along both roof edges ("водосточные желоба")
  for (const side of [-1, 1] as const) {
    const gy = side * (roofW + 0.22);
    strokePoly(ctx, [[roofRear + 1.2, gy], [wsRear - 0.2, gy]], '#64748b', 0.55, deform);
    strokePoly(ctx, [[roofRear + 1.2, side * (roofW - 0.15)], [wsRear - 0.2, side * (roofW - 0.15)]], 'rgba(255,255,255,0.45)', 0.28, deform);
  }

  // Transverse stamped PAZ roof ribs / sheet-metal joint seams
  for (const sx of [-24, -8, 8, 24]) {
    if (sx > roofRear + 2.0 && sx < wsRear - 2.0) {
      strokePoly(ctx, [[sx, -roofW + 0.65], [sx, roofW - 0.65]], 'rgba(15,23,42,0.22)', 0.45, deform);
    }
  }

  // Subtle front route-sign visor brow & 2 white front + 2 red rear upper corner outline markers
  drawRoundedBox(
    ctx,
    wsRear - 1.35,
    -roofW * 0.42,
    wsRear + 0.15,
    roofW * 0.42,
    0.32,
    '#0f172a',
    deform,
    '#334155',
    0.32
  );
  strokePoly(
    ctx,
    [[wsRear - 0.58, -roofW * 0.34], [wsRear - 0.58, roofW * 0.34]],
    opt.ignitionOn || opt.positionOn ? '#fde68a' : '#78350f',
    0.72,
    deform
  );

  for (const side of [-1, 1] as const) {
    // Upper white front clearance marker pips
    drawRoundedBox(
      ctx,
      wsRear - 0.95,
      side * (roofW - 0.85) - 0.45,
      wsRear - 0.05,
      side * (roofW - 0.85) + 0.45,
      0.18,
      opt.positionOn ? '#fef9c3' : '#94a3b8',
      deform,
      '#1e293b',
      0.22
    );
    // Upper red rear clearance marker pips
    drawRoundedBox(
      ctx,
      roofRear + 0.15,
      side * (roofW - 0.85) - 0.45,
      roofRear + 1.05,
      side * (roofW - 0.85) + 0.45,
      0.18,
      opt.positionOn ? '#ef4444' : '#7f1d1d',
      deform,
      '#1e293b',
      0.22
    );
  }

  // 6. Three Stamped Steel PAZ Roof Escape / Ventilation Hatches ("Люки крыши")
  // Spaced cleanly to avoid overlapping front roof lightbar (halfL - 12.2 = 33.8) and livery decals (halfL - 19.5 = 26.5)
  for (const hx of [halfL * 0.28, -halfL * 0.16, -halfL * 0.60]) {
    const hwL = 2.85;
    const hwW = roofW * 0.32;
    drawBoxShadow(ctx, hx - hwL, -hwW, hx + hwL, hwW, 0.55, -0.45, 0.45, 0.20, deform);
    // Outer rubber weatherstrip gasket + painted stamped steel hatch cover
    drawRoundedBox(ctx, hx - hwL, -hwW, hx + hwL, hwW, 0.55, '#1e293b', deform, '#0f172a', 0.35);
    drawRoundedBox(
      ctx,
      hx - hwL + 0.35,
      -hwW + 0.35,
      hx + hwL - 0.35,
      hwW - 0.35,
      0.42,
      shadePaint(roofColor, -0.05),
      deform,
      '#64748b',
      0.38
    );
    // Stamped stiffening flutes & central twist handle
    for (const ry of [-hwW * 0.48, 0, hwW * 0.48]) {
      strokePoly(ctx, [[hx - hwL + 0.9, ry], [hx + hwL - 0.9, ry]], 'rgba(15,23,42,0.20)', 0.36, deform);
    }
    drawRoundedBox(ctx, hx - 0.45, -0.55, hx + 0.45, 0.55, 0.15, '#334155', deform);
  }

  // 7. Two 4-Leaf Articulated PAZ Accordion Folding Doors ("Ширмовые двери") on Right Flank (+Y)
  for (const entry of cbPose.doors) {
    if (entry.prog > 0.02) {
      // Exposed deep stepwell cavity visible along roof cutout when folding leaves tuck inward
      const bayInY = Math.min(halfW - 3.6, roofW - 0.8);
      drawRoundedBox(
        ctx,
        entry.gapX1 - 0.4,
        bayInY,
        entry.gapX2 + 0.4,
        halfW - 0.12,
        0.22,
        '#090d16',
        deform,
        '#334155',
        0.34
      );
      drawRoundedBox(
        ctx,
        entry.gapX1 + 0.35,
        bayInY + 0.25,
        entry.gapX2 - 0.35,
        bayInY + 0.85,
        0.1,
        '#eab308',
        deform
      );
    }

    for (const leaf of entry.leaves) {
      drawArticulatedDoorLeaf(ctx, leaf, deform, {
        leafThick: 0.72,
        fillColor: shadePaint(baseColor, -0.06),
        borderColor: '#0f172a',
        borderWidth: 0.36,
        innerTrimColor: '#e2e8f0',
        glassStripeColor: 'rgba(56,189,248,0.58)',
        showHinge: true,
        hingeRadius: 0.26,
      });
    }
  }
}

export function renderPazBusHoodLayer(vCtx: VehicleRenderContext): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  if (!isVehicleHoodVisualOpenOrBuckled(car)) return;
  const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bay.zone === 'none') return;

  const baseColor = car.color || '#0284c7';
  const hingeX = bay.hoodX1;
  const leadX = bay.hoodX2;
  const hw = bay.hoodHalfW;

  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeX, hw);
    return;
  }

  const hoodDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hingeX, leadX, hw, hw);

  drawRoundedBox(
    ctx,
    hingeX,
    -hw,
    leadX,
    hw,
    0.5,
    createBodyMetallicGradient(ctx, hw, shadePaint(baseColor, 0.03)),
    hoodDeform,
    'rgba(15,23,42,0.56)',
    0.52
  );

  // Cooling intake louvers & latches on the articulated PAZ service hatch
  const xLo = Math.min(hingeX, leadX);
  const xHi = Math.max(hingeX, leadX);
  for (let vy = -hw * 0.66; vy <= hw * 0.66; vy += 1.45) {
    strokePoly(ctx, [[xLo + 1.2, vy], [xHi - 1.4, vy]], 'rgba(15,23,42,0.34)', 0.42, hoodDeform);
  }
  for (const side of [-1, 1] as const) {
    drawRoundedBox(
      ctx,
      xHi - 1.15,
      side * hw * 0.56 - 0.45,
      xHi - 0.35,
      side * hw * 0.56 + 0.45,
      0.16,
      '#1e293b',
      hoodDeform
    );
  }

  drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, leadX, hw, hw, baseColor);
}
