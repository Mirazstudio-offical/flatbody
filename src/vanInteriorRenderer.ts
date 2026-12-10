/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from './vehicleArchetypes';
import {
  getVanInteriorLayout,
  getVanDoorVisualPose,
} from './busInteriorSystem';
import {
  DeformFn,
  LiveOpticsState,
  shadePaint,
  strokePoly,
  drawRoundedBox,
  drawDeformedDot,
  drawBoxShadow,
  drawArticulatedDoorLeaf,
} from './vehicleModelPrimitives';

// ============================================================================
// REALISTIC VAN INTERIOR CUTAWAY RENDERER
// Full walk-in interior models for:
// - Modern Cargo Van (`van` / Bison Transporter)
// - Classic Soviet Utility Van (`van_cargo_old` / УАЗ-452 «Буханка»)
// - Commercial Stepvan (`delivery_truck` / Bison Package Delivery)
// - C-Class Coachbuilt RV (`van_camper` / Bison Nomad Camper)
// ============================================================================

export function renderVanInteriorChassisLayer(
  vCtx: VehicleRenderContext,
  _opt: LiveOpticsState
): void {
  const { ctx, car, halfL, deform } = vCtx;
  const layout = getVanInteriorLayout(car);
  if (!layout) return;

  const { minX, maxX, minY, maxY, wallOutY, type } = layout;
  const floorW = maxY - minY;

  // 1. Base Saloon Floor Cutaway
  if (type === 'van') {
    // Heavy-duty non-slip coated birch plywood floor (translucent dark slate)
    drawRoundedBox(ctx, minX, minY, maxX, maxY, 0.4, '#1e293b', deform, '#0f172a', 0.5);
    // Longitudinal recessed lashing tracks (airline rails with tie-down rings)
    for (const ty of [-floorW * 0.32, 0, floorW * 0.32]) {
      strokePoly(ctx, [[minX + 1.2, ty], [maxX - 1.2, ty]], '#64748b', 0.8, deform);
      for (let rx = minX + 3.0; rx < maxX - 2.5; rx += 5.5) {
        drawDeformedDot(ctx, rx, ty, 0.32, '#cbd5e1', deform, '#0f172a', 0.2);
      }
    }
  } else if (type === 'van_cargo_old') {
    // Stamped ribbed steel floor with dark olive-drab paint + central black ribbed rubber runner mat
    const floorColor = shadePaint(car.color || '#3f4f3e', -0.22);
    drawRoundedBox(ctx, minX, minY, maxX, maxY, 0.4, floorColor, deform, '#1c241c', 0.6);
    for (let rx = minX + 2.0; rx < maxX - 2.0; rx += 3.2) {
      strokePoly(ctx, [[rx, minY + 0.6], [rx, maxY - 0.6]], 'rgba(0,0,0,0.35)', 0.55, deform);
    }
    drawRoundedBox(ctx, minX + 1.0, -floorW * 0.22, maxX - 1.0, floorW * 0.22, 0.2, '#181e24', deform, '#0f172a', 0.4);
  } else if (type === 'delivery_truck') {
    // Commercial embossed aluminum diamond treadplate deck
    drawRoundedBox(ctx, minX, minY, maxX, maxY, 0.4, '#334155', deform, '#0f172a', 0.6);
    for (let rx = minX + 2.2; rx < maxX - 2.2; rx += 3.6) {
      strokePoly(ctx, [[rx, minY + 0.8], [rx, maxY - 0.8]], '#64748b', 0.5, deform);
    }
    // High-visibility safety yellow rear loading dock edge + bulkhead step edge
    drawRoundedBox(ctx, maxX - 2.2, minY + 0.5, maxX - 0.6, maxY - 0.5, 0.15, '#eab308', deform);
    drawRoundedBox(ctx, minX + 0.2, minY + 0.8, minX + 1.4, maxY - 0.8, 0.15, '#eab308', deform);
  } else if (type === 'van_camper') {
    // Warm natural oak vinyl flooring planks
    drawRoundedBox(ctx, minX, minY, maxX, maxY, 0.4, '#78350f', deform, '#451a03', 0.6);
    const plankW = floorW / 6;
    for (let p = 0; p < 6; p++) {
      const py = minY + p * plankW;
      const shade = p % 2 === 0 ? '#92400e' : '#854d0e';
      drawRoundedBox(ctx, minX + 0.5, py + 0.2, maxX - 0.5, py + plankW - 0.2, 0.1, shade, deform);
    }
    // Cozy woven corridor carpet runner
    drawRoundedBox(ctx, minX + 4.0, -2.4, maxX - 2.0, 2.4, 0.25, '#0284c7', deform, '#0369a1', 0.35);
  }

  // 2. Interior Wheel Arch Boxes (Left & Right rear wheel wells)
  const archX = type === 'van_camper' ? -halfL * 0.44 : -halfL * 0.52;
  const archL = 7.2;
  const archW = 2.3;
  for (const side of [-1, 1] as const) {
    const archY1 = side > 0 ? maxY - archW : minY;
    const archY2 = side > 0 ? maxY : minY + archW;
    drawRoundedBox(
      ctx,
      archX - archL * 0.5,
      archY1,
      archX + archL * 0.5,
      archY2,
      0.3,
      '#0f172a',
      deform,
      '#334155',
      0.4
    );
  }

  // 3. Side Boarding Door Recessed Stepwell (aligned strictly with sideDoorX & sideDoorHalf)
  if (layout.hasSideDoor) {
    const sx1 = layout.sideDoorX - (layout.sideDoorHalf - 0.15);
    const sx2 = layout.sideDoorX + (layout.sideDoorHalf - 0.15);
    drawRoundedBox(
      ctx,
      sx1,
      maxY - 1.65,
      sx2,
      wallOutY - 0.15,
      0.2,
      '#090d16',
      deform,
      '#334155',
      0.35
    );
    drawRoundedBox(
      ctx,
      sx1 + 0.25,
      maxY - 0.45,
      sx2 - 0.25,
      wallOutY - 0.55,
      0.1,
      type === 'van_camper' ? '#94a3b8' : '#eab308',
      deform
    );
  }

  // 4. Saloon Variant Interior Furniture & Cargo Props
  if (type === 'van') {
    const palX = minX + 4.5;
    const palY = -1.5;
    drawRoundedBox(ctx, palX - 3.5, palY - 4.2, palX + 3.5, palY + 4.2, 0.2, '#a16207', deform, '#78350f', 0.4);
    for (const by of [-3.0, 0, 3.0]) {
      strokePoly(ctx, [[palX - 3.4, palY + by], [palX + 3.4, palY + by]], '#78350f', 0.5, deform);
    }
    drawRoundedBox(ctx, palX - 3.0, palY - 3.6, palX + 0.2, palY + 0.2, 0.2, '#ca8a04', deform, '#854d0e', 0.35);
    drawRoundedBox(ctx, palX + 0.5, palY - 3.5, palX + 3.0, palY + 1.2, 0.2, '#d97706', deform, '#9a3412', 0.35);
    drawRoundedBox(ctx, palX - 2.8, palY + 0.6, palX + 2.8, palY + 3.8, 0.2, '#eab308', deform, '#a16207', 0.35);
    strokePoly(ctx, [[palX - 3.8, palY - 0.5], [palX + 3.8, palY - 0.5]], '#0f172a', 0.65, deform);
  } else if (type === 'van_cargo_old') {
    const benchX1 = minX + 3.0;
    const benchX2 = maxX - 2.5;
    drawRoundedBox(ctx, benchX1, minY + 0.4, benchX2, minY + 2.5, 0.15, '#78350f', deform, '#451a03', 0.4);
    for (let bx = benchX1 + 1.5; bx < benchX2 - 1.0; bx += 3.5) {
      strokePoly(ctx, [[bx, minY + 0.5], [bx, minY + 2.4]], '#451a03', 0.4, deform);
    }
    // Spare tire mounted forward of rear wheel / aft of side door on right wall
    const tireX = minX + 4.2;
    const tireY = maxY - 1.2;
    drawRoundedBox(ctx, tireX - 2.0, tireY - 1.4, tireX + 2.0, tireY + 0.8, 0.4, '#0f172a', deform, '#334155', 0.5);
    drawDeformedDot(ctx, tireX, tireY - 0.3, 0.55, '#cbd5e1', deform);
    drawRoundedBox(ctx, minX + 1.8, -1.8, minX + 5.2, 1.8, 0.2, '#2d4a22', deform, '#182b13', 0.4);
    drawDeformedDot(ctx, minX + 3.5, 0, 0.28, '#ca8a04', deform);
  } else if (type === 'delivery_truck') {
    for (const side of [-1, 1] as const) {
      const shelfY1 = side > 0 ? maxY - 3.2 : minY + 0.4;
      const shelfY2 = side > 0 ? maxY - 0.4 : minY + 3.2;
      drawRoundedBox(ctx, minX + 1.8, shelfY1, maxX - 2.0, shelfY2, 0.2, '#475569', deform, '#1e293b', 0.4);
      const boxCount = 4;
      const boxStep = (maxX - minX - 4.2) / boxCount;
      const colors = ['#ca8a04', '#d97706', '#e2e8f0', '#94a3b8'];
      for (let b = 0; b < boxCount; b++) {
        const bx1 = minX + 2.2 + b * boxStep;
        const bx2 = bx1 + boxStep * 0.82;
        drawRoundedBox(ctx, bx1, shelfY1 + 0.3, bx2, shelfY2 - 0.3, 0.15, colors[b % colors.length], deform, '#0f172a', 0.3);
        drawRoundedBox(ctx, bx1 + 0.4, shelfY1 + 0.6, bx1 + 1.4, shelfY1 + 1.2, 0.05, '#ffffff', deform);
      }
    }
  } else if (type === 'van_camper') {
    // 1. Kitchenette Galley along Left Wall (-Y)
    const kitX1 = minX + 7.5;
    const kitX2 = maxX - 1.5;
    const kitY1 = minY + 0.4;
    const kitY2 = minY + 3.6;
    drawRoundedBox(ctx, kitX1, kitY1, kitX2, kitY2, 0.2, '#f8fafc', deform, '#94a3b8', 0.4);
    drawRoundedBox(ctx, kitX1 + 1.0, kitY1 + 0.6, kitX1 + 3.4, kitY2 - 0.6, 0.2, '#94a3b8', deform, '#475569', 0.35);
    drawDeformedDot(ctx, kitX1 + 1.6, kitY1 + 1.2, 0.25, '#cbd5e1', deform);
    drawRoundedBox(ctx, kitX1 + 4.2, kitY1 + 0.6, kitX2 - 1.0, kitY2 - 0.6, 0.2, '#0f172a', deform, '#334155', 0.3);
    drawDeformedDot(ctx, kitX1 + 5.5, (kitY1 + kitY2) * 0.5, 0.45, '#38bdf8', deform);
    drawDeformedDot(ctx, kitX2 - 2.2, (kitY1 + kitY2) * 0.5, 0.45, '#38bdf8', deform);

    // 2. Dinette Dining Table & Benches cleanly aft of side entry stepwell (no overlap with doorway!)
    const dinX1 = minX + 7.5;
    const dinX2 = Math.min(maxX - 1.5, layout.sideDoorX - layout.sideDoorHalf - 1.0);
    if (dinX2 - dinX1 > 5.5) {
      const dinY1 = maxY - 3.6;
      const dinY2 = maxY - 0.4;
      drawRoundedBox(ctx, dinX2 - 2.0, dinY1, dinX2, dinY2, 0.2, '#0284c7', deform, '#0f172a', 0.35);
      drawRoundedBox(ctx, dinX1, dinY1, dinX1 + 2.0, dinY2, 0.2, '#0284c7', deform, '#0f172a', 0.35);
      drawRoundedBox(ctx, dinX1 + 2.3, dinY1 + 0.3, dinX2 - 2.3, dinY2 - 0.3, 0.2, '#e2e8f0', deform, '#64748b', 0.4);
    }

    // 3. Rear Double Bed
    const bedX1 = minX + 0.5;
    const bedX2 = minX + 6.6;
    drawRoundedBox(ctx, bedX1, minY + 0.5, bedX2, maxY - 0.5, 0.35, '#38bdf8', deform, '#0284c7', 0.45);
    for (let rx = bedX1 + 1.2; rx < bedX2 - 0.8; rx += 1.6) {
      strokePoly(ctx, [[rx, minY + 0.8], [rx, maxY - 0.8]], '#0284c7', 0.4, deform);
    }
    drawRoundedBox(ctx, bedX1 + 0.4, minY + 1.0, bedX1 + 1.8, -0.6, 0.2, '#ffffff', deform, '#cbd5e1', 0.3);
    drawRoundedBox(ctx, bedX1 + 0.4, 0.6, bedX1 + 1.8, maxY - 1.0, 0.2, '#ffffff', deform, '#cbd5e1', 0.3);
  }
}

export function renderVanInteriorUpperLayer(
  vCtx: VehicleRenderContext,
  opt: LiveOpticsState
): void {
  const { ctx, car, halfL, rc, deform } = vCtx;
  const layout = getVanInteriorLayout(car);
  if (!layout) return;

  const rearEndX = -halfL + rc + 0.45;
  const doorPose = getVanDoorVisualPose(car, layout, rearEndX);
  if (!doorPose) return;

  const { minX, maxX, minY, maxY, partitionX, type } = layout;
  const wallThick = Math.max(0.95, doorPose.cabHW - maxY);
  const baseColor = type === 'van_camper' ? car.color || '#f8fafc' : car.color || '#cbd5e1';
  const wallEdgeColor = shadePaint(baseColor, -0.25);

  // 1. Cockpit Bulkhead Partition (Separating driver cockpit from saloon)
  if (type === 'van_camper') {
    drawRoundedBox(ctx, partitionX - 0.6, minY - 0.2, partitionX + 0.6, minY + 2.6, 0.15, '#475569', deform);
    drawRoundedBox(ctx, partitionX - 0.6, maxY - 2.6, partitionX + 0.6, maxY + 0.2, 0.15, '#475569', deform);
    strokePoly(ctx, [[partitionX, minY + 2.4], [partitionX, maxY - 2.4]], '#cbd5e1', 0.45, deform);
  } else {
    drawRoundedBox(ctx, partitionX - 0.6, minY - 0.2, partitionX + 0.6, maxY + 0.2, 0.2, '#0f172a', deform, '#334155', 0.4);
    drawRoundedBox(ctx, partitionX - 0.3, -3.2, partitionX + 0.3, 3.2, 0.1, 'rgba(56,189,248,0.35)', deform, '#475569', 0.3);
  }

  // 2. Cutaway Perimeter Walls & Roof Eaves (aligned with rearHingeX and side doorway gaps)
  const wallStartX = Math.min(minX - 0.2, doorPose.rearHingeX + 0.4);
  drawRoundedBox(ctx, wallStartX, minY - wallThick, maxX + 0.2, minY, 0.2, '#0f172a', deform, wallEdgeColor, 0.35);

  if (layout.hasSideDoor) {
    if (maxX + 0.2 > doorPose.gapX2 + 0.2) {
      drawRoundedBox(ctx, doorPose.gapX2, maxY, maxX + 0.2, maxY + wallThick, 0.2, '#0f172a', deform, wallEdgeColor, 0.35);
    }
    if (doorPose.gapX1 > wallStartX + 0.2) {
      drawRoundedBox(ctx, wallStartX, maxY, doorPose.gapX1, maxY + wallThick, 0.2, '#0f172a', deform, wallEdgeColor, 0.35);
    }
  } else {
    drawRoundedBox(ctx, wallStartX, maxY, maxX + 0.2, maxY + wallThick, 0.2, '#0f172a', deform, wallEdgeColor, 0.35);
  }

  // Solid rear bulkhead on camper (no rear doors!) vs rear corner hinge pillars on barn/rollup vans
  if (doorPose.rearDoorKind === 'none') {
    drawRoundedBox(
      ctx,
      rearEndX + 0.25,
      minY - wallThick,
      minX,
      maxY + wallThick,
      0.22,
      shadePaint(baseColor, -0.08),
      deform,
      '#0f172a',
      0.42
    );
  } else {
    drawRoundedBox(
      ctx,
      rearEndX + 0.25,
      -doorPose.cabHW,
      wallStartX + 1.0,
      -doorPose.rearSpanHW - 0.05,
      0.16,
      shadePaint(baseColor, -0.14),
      deform,
      '#0f172a',
      0.35
    );
    drawRoundedBox(
      ctx,
      rearEndX + 0.25,
      doorPose.rearSpanHW + 0.05,
      wallStartX + 1.0,
      doorPose.cabHW,
      0.16,
      shadePaint(baseColor, -0.14),
      deform,
      '#0f172a',
      0.35
    );
  }

  // 3. Interior Saloon LED Ceiling Strip / Lamps
  const ledLit = opt.ignitionOn || opt.positionOn;
  const ledColor = ledLit ? '#fef08a' : '#475569';
  const glowColor = ledLit ? 'rgba(254,240,138,0.25)' : 'transparent';
  for (let lx = minX + 3.5; lx < maxX - 3.0; lx += 9.0) {
    if (ledLit) {
      drawRoundedBox(ctx, lx - 2.8, -1.8, lx + 2.8, 1.8, 0.8, glowColor, deform);
    }
    drawRoundedBox(ctx, lx - 1.8, -0.5, lx + 1.8, 0.5, 0.15, ledColor, deform, '#1e293b', 0.25);
  }

  // 4. Side Sliding / Hinged Door Leaf (synchronized strictly with getVanDoorVisualPose)
  if (layout.hasSideDoor) {
    if (doorPose.sideDoorKind === 'hinged' && doorPose.sideHingedLeaf) {
      drawArticulatedDoorLeaf(ctx, doorPose.sideHingedLeaf, deform, {
        leafThick: 0.78,
        fillColor: shadePaint(baseColor, -0.06),
        borderColor: '#0f172a',
        borderWidth: 0.42,
        innerTrimColor: '#1e293b',
        glassStripeColor: type === 'van_camper' ? 'rgba(56,189,248,0.62)' : undefined,
        showHinge: true,
        hingeRadius: 0.38,
        showHandle: true,
      });
    } else if (doorPose.sideDoorKind === 'slide') {
      const x1 = doorPose.slideDoorX1;
      const x2 = doorPose.slideDoorX2;
      const yIn = doorPose.slideDoorInY;
      const yOut = doorPose.slideDoorOutY;
      if (doorPose.slidePopT > 0.08) {
        for (const bx of [x1 + 0.8, x2 - 0.8]) {
          strokePoly(ctx, [[bx, doorPose.cabHW - 0.15], [bx, yIn + 0.2]], '#1e293b', 0.45, deform);
        }
        drawBoxShadow(ctx, x1, yIn, x2, yOut, 0.2, -0.35, 0.7, 0.26 * doorPose.slidePopT, deform);
      }
      drawRoundedBox(ctx, x1, yIn, x2, yOut, 0.18, shadePaint(baseColor, -0.06), deform, '#0f172a', 0.42);
      strokePoly(ctx, [[x1 + 0.25, yIn + 0.18], [x2 - 0.25, yIn + 0.18]], '#1e293b', 0.34, deform);
      drawRoundedBox(ctx, x2 - 1.7, yOut - 0.15, x2 - 0.45, yOut + 0.2, 0.1, '#111827', deform);
    }
  }

  // 5. Rear Doors (Twin Barn Doors OR Stepvan Overhead Roll-Up Shutter)
  if (doorPose.rearDoorKind === 'barn' && doorPose.rearLeaves) {
    for (const leaf of doorPose.rearLeaves) {
      drawArticulatedDoorLeaf(ctx, leaf, deform, {
        leafThick: 0.82,
        fillColor: shadePaint(baseColor, -0.08),
        borderColor: '#0f172a',
        borderWidth: 0.42,
        innerTrimColor: '#1e293b',
        glassStripeColor: type === 'van_cargo_old' ? 'rgba(56,189,248,0.48)' : undefined,
        showHinge: true,
        hingeRadius: 0.4,
        showHandle: leaf.side > 0,
      });
    }
  } else if (doorPose.rearDoorKind === 'rollup') {
    const shY = doorPose.rearSpanHW;
    // Ceiling guide rails along left & right walls of stepvan bay
    for (const side of [-1, 1] as const) {
      strokePoly(
        ctx,
        [[rearEndX + 0.4, side * shY], [doorPose.shutterDrumX + 0.4, side * shY]],
        '#475569',
        0.52,
        deform
      );
    }
    // Coiled / closing aluminum slatted roll-up shutter curtain
    drawRoundedBox(
      ctx,
      doorPose.shutterPanelX1,
      -shY + 0.15,
      doorPose.shutterPanelX2,
      shY - 0.15,
      0.2,
      '#cbd5e1',
      deform,
      '#1e293b',
      0.42
    );
    // Horizontal aluminum slat seams
    for (let sx = doorPose.shutterPanelX1 + 0.45; sx < doorPose.shutterPanelX2 - 0.35; sx += 0.55) {
      strokePoly(ctx, [[sx, -shY + 0.35], [sx, shY - 0.35]], '#64748b', 0.28, deform);
    }
    // Pull strap / T-latch handle at rear bottom lip of shutter
    drawRoundedBox(
      ctx,
      doorPose.shutterPanelX1 - 0.22,
      -1.2,
      doorPose.shutterPanelX1 + 0.35,
      1.2,
      0.1,
      '#0f172a',
      deform,
      '#94a3b8',
      0.2
    );
  }
}
