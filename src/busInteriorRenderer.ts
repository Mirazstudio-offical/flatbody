/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from './vehicleArchetypes';
import {
  getCityBusInteriorLayout,
  getMinibusInteriorLayout,
  getCityBusDoorsVisualPose,
  CITY_BUS_DOOR_HALF_SPAN,
  getMinibusDoorVisualPose,
} from './busInteriorSystem';
import {
  Pt,
  DeformFn,
  LiveOpticsState,
  shadePaint,
  fillPoly,
  strokePoly,
  drawRoundedBox,
  drawDeformedDot,
  drawBoxShadow,
  createGlassGradient,
  drawGlassGlint,
  drawArticulatedDoorLeaf,
} from './vehicleModelPrimitives';

// ============================================================================
// SHARED HIGH-DETAIL TRANSIT INTERIOR PRIMITIVES (SOFTBODY DEFORM-SAFE)
// Two-pass cutaway renderer for CityBus (12m) & Urban Minibus saloons
// ============================================================================

function drawTransitSeat(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  seatLen: number,
  seatWid: number,
  angle: number,
  deform: DeformFn,
  options?: {
    isDriver?: boolean;
    hasGrabRail?: boolean;
    cushionColor?: string;
    accentColor?: string;
    hasArmrests?: boolean;
  }
): void {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const toLocal = (lx: number, ly: number): Pt => [
    sx + lx * cos - ly * sin,
    sy + lx * sin + ly * cos,
  ];
  const rectPts = (x1: number, y1: number, x2: number, y2: number): Pt[] => [
    toLocal(x1, y1),
    toLocal(x2, y1),
    toLocal(x2, y2),
    toLocal(x1, y2),
  ];

  const hl = seatLen * 0.5;
  const hw = seatWid * 0.5;
  const isDriver = !!options?.isDriver;
  const cushion = options?.cushionColor ?? (isDriver ? '#1e3a8a' : '#0369a1');
  const accent = options?.accentColor ?? (isDriver ? '#3b82f6' : '#38bdf8');

  // Subtle floor shadow under seat frame
  fillPoly(
    ctx,
    rectPts(-hl - 0.35, -hw - 0.25, hl + 0.15, hw + 0.45),
    'rgba(2,6,23,0.34)',
    deform
  );

  // Outer molded ABS/steel seat bucket shell
  fillPoly(
    ctx,
    rectPts(-hl, -hw, hl, hw),
    '#0f172a',
    deform,
    '#334155',
    0.35
  );

  // Contoured lower thigh & hip cushion
  fillPoly(
    ctx,
    rectPts(-hl + 1.05, -hw + 0.38, hl - 0.25, hw - 0.38),
    cushion,
    deform,
    'rgba(15,23,42,0.55)',
    0.25
  );

  // Woven transit pattern center insert
  fillPoly(
    ctx,
    rectPts(-hl + 1.55, -hw * 0.62, hl - 0.65, hw * 0.62),
    accent,
    deform
  );
  // Dark side bolster shading on cushion
  fillPoly(
    ctx,
    rectPts(-hl + 1.5, -hw * 0.52, hl - 0.8, hw * 0.52),
    shadePaint(cushion, 0.08),
    deform
  );
  // Ergonomic cushion front knee roll seam
  strokePoly(
    ctx,
    [toLocal(hl - 0.85, -hw + 0.5), toLocal(hl - 0.85, hw - 0.5)],
    'rgba(255,255,255,0.16)',
    0.3,
    deform
  );

  // Sculpted backrest bolster
  fillPoly(
    ctx,
    rectPts(-hl + 0.15, -hw + 0.25, -hl + 1.55, hw - 0.25),
    '#1e293b',
    deform,
    '#090d16',
    0.25
  );

  // Padded headrest cushion
  fillPoly(
    ctx,
    rectPts(-hl + 0.18, -hw * 0.48, -hl + 1.25, hw * 0.48),
    shadePaint(cushion, -0.18),
    deform,
    '#0f172a',
    0.22
  );

  // Folding side armrests (for driver / executive cockpit seats)
  if (options?.hasArmrests) {
    for (const side of [-1, 1] as const) {
      fillPoly(
        ctx,
        rectPts(-hl + 0.8, side * (hw + 0.05) - 0.38, hl * 0.45, side * (hw + 0.05) + 0.38),
        '#1e293b',
        deform,
        '#090d16',
        0.22
      );
    }
  }

  // Safety-yellow tubular grab bar on back of passenger seat
  if (options?.hasGrabRail !== false && !isDriver) {
    strokePoly(
      ctx,
      [toLocal(-hl + 0.32, -hw + 0.65), toLocal(-hl + 0.32, hw - 0.65)],
      '#ca8a04',
      0.85,
      deform
    );
    strokePoly(
      ctx,
      [toLocal(-hl + 0.32, -hw + 0.72), toLocal(-hl + 0.32, hw - 0.72)],
      '#facc15',
      0.48,
      deform
    );
  }
}


function drawRotatingSteeringWheel(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  steerAngle: number,
  deform: DeformFn,
  spokes: 3 | 4 = 4
): void {
  // Steering column shroud
  drawRoundedBox(ctx, cx - 0.65, cy - 0.75, cx + 1.15, cy + 0.75, 0.35, '#1e293b', deform, '#090d16', 0.3);

  const rimPts: Pt[] = [];
  const segs = 16;
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    rimPts.push([cx + Math.cos(a) * radius, cy + Math.sin(a) * radius]);
  }
  // Outer dark leather wheel rim + subtle top gloss
  strokePoly(ctx, rimPts, '#090d16', 1.05, deform, true);
  strokePoly(ctx, rimPts, '#334155', 0.55, deform, true);

  // Spokes rotating smoothly with steerAngle * 2.2
  const wheelRot = (steerAngle || 0) * 2.2;
  const spokeAngles =
    spokes === 4
      ? [0.45, Math.PI - 0.45, Math.PI + 0.45, -0.45]
      : [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];

  for (const baseA of spokeAngles) {
    const a = baseA + wheelRot;
    strokePoly(
      ctx,
      [
        [cx, cy],
        [cx + Math.cos(a) * (radius - 0.22), cy + Math.sin(a) * (radius - 0.22)],
      ],
      '#1e293b',
      0.58,
      deform
    );
  }

  // Center horn boss & transit emblem dot
  drawDeformedDot(ctx, cx, cy, radius * 0.34, '#0f172a', deform, '#475569', 0.28);
  drawDeformedDot(ctx, cx, cy, radius * 0.14, '#94a3b8', deform);
}

function drawCardValidator(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  active: boolean,
  deform: DeformFn
): void {
  // Yellow vertical mounting pole collar
  drawDeformedDot(ctx, x, y, 0.56, '#eab308', deform, '#713f12', 0.28);
  // Contactless NFC validator housing
  drawRoundedBox(ctx, x - 0.9, y - 0.95, x + 0.4, y + 0.15, 0.24, '#0284c7', deform, '#0f172a', 0.3);
  // Dark NFC tap display screen
  drawRoundedBox(ctx, x - 0.7, y - 0.78, x + 0.15, y - 0.12, 0.14, '#090d16', deform);
  // Status LED (green when active/ignition on, dim amber when off)
  drawDeformedDot(ctx, x - 0.32, y - 0.45, 0.24, active ? '#22c55e' : '#78350f', deform);
}

function drawDoorStepwell(
  ctx: CanvasRenderingContext2D,
  doorX: number,
  innerY: number,
  outerY: number,
  doorSpan: number,
  deform: DeformFn
): void {
  const x1 = doorX - doorSpan * 0.5;
  const x2 = doorX + doorSpan * 0.5;
  const yMin = Math.min(innerY, outerY);
  const yMax = Math.max(innerY, outerY);

  // Recessed charcoal anti-slip entry trough
  drawRoundedBox(ctx, x1, yMin, x2, yMax, 0.28, '#0b111c', deform, '#334155', 0.38);

  // Ribbed dark drainage grooves along stepwell
  for (let rx = x1 + 0.85; rx <= x2 - 0.85; rx += 1.05) {
    strokePoly(ctx, [[rx, yMin + 0.65], [rx, yMax - 0.45]], '#1e293b', 0.35, deform);
  }

  // High-visibility safety-yellow hazard nosing edge facing saloon
  drawRoundedBox(ctx, x1 + 0.1, yMin, x2 - 0.1, yMin + 0.78, 0.14, '#eab308', deform, '#713f12', 0.22);
  for (let hx = x1 + 0.65; hx <= x2 - 0.65; hx += 1.3) {
    strokePoly(ctx, [[hx, yMin + 0.08], [hx + 0.42, yMin + 0.70]], 'rgba(15,23,42,0.48)', 0.35, deform);
  }

  // Brushed aluminum outer pneumatic door sill plate
  drawRoundedBox(ctx, x1 + 0.1, yMax - 0.52, x2 - 0.1, yMax, 0.1, '#94a3b8', deform);
}

function drawPazEngineDoghouse(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  steerX: number,
  driverSeatY: number,
  deform: DeformFn
): void {
  // Heavy insulated PAZ front engine cover ("моторный капот / кожух") between driver and front stairwell
  drawBoxShadow(ctx, x1, y1, x2, y2, 0.75, -0.45, 0.55, 0.34, deform);
  drawRoundedBox(ctx, x1, y1, x2, y2, 0.75, '#292524', deform, '#090d16', 0.52);
  // Stitched quilted thermal leatherette cover panels
  drawRoundedBox(ctx, x1 + 0.55, y1 + 0.45, x2 - 0.55, y2 - 0.45, 0.5, '#3f3a36', deform, '#57534e', 0.3);
  for (let qx = x1 + 2.2; qx < x2 - 1.5; qx += 3.0) {
    strokePoly(ctx, [[qx, y1 + 0.55], [qx, y2 - 0.55]], 'rgba(15,23,42,0.45)', 0.35, deform);
  }
  strokePoly(ctx, [[x1 + 0.65, 0], [x2 - 0.65, 0]], 'rgba(245,158,11,0.18)', 0.3, deform);
  // Twin recessed metal snap latches along sides
  for (const ly of [y1 + 0.28, y2 - 0.28]) {
    drawRoundedBox(ctx, x1 + 2.2, ly - 0.22, x1 + 3.4, ly + 0.22, 0.1, '#cbd5e1', deform);
    drawRoundedBox(ctx, x2 - 3.6, ly - 0.22, x2 - 2.4, ly + 0.22, 0.1, '#cbd5e1', deform);
  }
  // Tall curved manual PAZ 5-speed gearshift lever emerging from driver-side pocket
  const shiftBaseX = steerX - 5.2;
  const shiftBaseY = y1 - 0.55;
  drawDeformedDot(ctx, shiftBaseX, shiftBaseY, 0.78, '#0f172a', deform, '#334155', 0.25);
  strokePoly(ctx, [[shiftBaseX, shiftBaseY], [shiftBaseX - 1.45, driverSeatY + 2.45]], '#cbd5e1', 0.46, deform);
  drawDeformedDot(ctx, shiftBaseX - 1.45, driverSeatY + 2.45, 0.54, '#090d16', deform, '#475569', 0.22);
  // Manual parking brake ratchet lever behind shifter
  drawRoundedBox(ctx, shiftBaseX - 3.5, shiftBaseY - 0.45, shiftBaseX - 1.6, shiftBaseY + 0.45, 0.15, '#1e293b', deform, '#94a3b8', 0.24);
}

function drawExtinguisher(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  deform: DeformFn
): void {
  drawBoxShadow(ctx, x - 0.7, y - 0.7, x + 0.7, y + 0.7, 0.55, -0.25, 0.25, 0.28, deform);
  drawDeformedDot(ctx, x, y, 0.75, '#dc2626', deform, '#7f1d1d', 0.32);
  drawDeformedDot(ctx, x + 0.15, y - 0.15, 0.28, '#f87171', deform);
  drawDeformedDot(ctx, x, y, 0.22, '#facc15', deform, '#0f172a', 0.18);
}

// ============================================================================
// PASS 1: FLOORING, WHEELHOUSES, STEPWELLS, COCKPIT & PASSENGER SEATS
// ============================================================================

export function renderBusInteriorChassisLayer(
  vCtx: VehicleRenderContext,
  opt: LiveOpticsState
): void {
  const { ctx, car, deform } = vCtx;
  if (car.type === 'bus') {
    renderCityBusInteriorChassis(ctx, car.steerAngle || 0, opt, deform, car);
  } else if (car.type === 'bus_minibus') {
    renderMinibusInteriorChassis(ctx, car.steerAngle || 0, opt, deform, car);
  }
}

function renderCityBusInteriorChassis(
  ctx: CanvasRenderingContext2D,
  steerAngle: number,
  opt: LiveOpticsState,
  deform: DeformFn,
  car: { length?: number; width?: number }
): void {
  const cb = getCityBusInteriorLayout(car);
  const wY = cb.wallInY;
  const fX = cb.frontWallX;
  const rX = cb.rearWallX;

  // 1. Classic PAZ Ribbed Rubberized Autolin Saloon Floor Deck
  drawRoundedBox(ctx, rX - 0.5, -wY, fX + 0.8, wY, 0.85, '#1b2430', deform, '#090d16', 0.55);

  // Brushed aluminum longitudinal floor joint strips
  for (const fy of [-wY + 1.2, -3.5, 3.5, wY - 1.2]) {
    strokePoly(ctx, [[cb.rearBenchFrontX, fy], [cb.cabPartitionX, fy]], 'rgba(203,213,225,0.22)', 0.35, deform);
  }

  // Central ribbed rubberized PAZ walking aisle runner (~7.0 px clear)
  drawRoundedBox(
    ctx,
    cb.rearBenchFrontX,
    -3.3,
    cb.cabPartitionX + 1.5,
    3.3,
    0.35,
    '#243040',
    deform
  );
  for (let rx = cb.rearBenchFrontX + 2.0; rx < cb.cabPartitionX; rx += 4.2) {
    strokePoly(ctx, [[rx, -3.1], [rx, 3.1]], 'rgba(15,23,42,0.30)', 0.32, deform);
  }

  // 2. Front & Rear Molded Wheelhouse Housings Under Seats
  for (const ax of [cb.frontAxleX, cb.rearAxleX]) {
    const halfAx = ax > 0 ? 5.2 : 5.6;
    for (const side of [-1, 1] as const) {
      const yOut = side * wY;
      const yIn = side * (wY - 4.5);
      drawRoundedBox(
        ctx,
        ax - halfAx,
        Math.min(yOut, yIn),
        ax + halfAx,
        Math.max(yOut, yIn),
        0.5,
        '#111827',
        deform,
        '#334155',
        0.36
      );
    }
  }

  // 3. Two Recessed PAZ 2-Step Boarding Stairwells (Front & Rear Right Side)
  drawDoorStepwell(ctx, cb.doorFrontX, wY - 2.6, wY + 0.15, CITY_BUS_DOOR_HALF_SPAN.front * 2, deform);
  drawDoorStepwell(ctx, cb.doorRearX, wY - 2.6, wY + 0.15, CITY_BUS_DOOR_HALF_SPAN.rear * 2, deform);

  // 4. Rear Raised 4-Seat PAZ Bench & Heater Register
  drawRoundedBox(
    ctx,
    rX,
    -wY,
    cb.rearBenchFrontX,
    wY,
    0.55,
    '#141c28',
    deform,
    '#334155',
    0.42
  );
  strokePoly(ctx, [[cb.rearBenchFrontX, -wY + 0.5], [cb.rearBenchFrontX, wY - 0.5]], '#94a3b8', 0.55, deform);
  for (const ry of cb.rearSeatYs) {
    drawTransitSeat(ctx, cb.rearBenchSeatX, ry, 5.2, 5.3, 0, deform, {
      hasGrabRail: false,
      cushionColor: '#7c2d12',
      accentColor: '#9a3412',
    });
  }

  // 5. Classic PAZ-4234 Front Cockpit, Steel Dashboard & Quilted Engine Doghouse
  // Rubberized driver footwell mat + floor-mounted pedal assembly
  drawRoundedBox(ctx, cb.cabPartitionX + 0.8, -wY + 0.5, fX - 2.2, cb.cabSideY - 0.4, 0.4, '#0c121d', deform, '#1e293b', 0.35);
  for (const py of [cb.driverSeatY - 1.5, cb.driverSeatY, cb.driverSeatY + 1.5]) {
    drawRoundedBox(ctx, cb.steerX - 0.7, py - 0.42, cb.steerX + 0.5, py + 0.42, 0.14, '#334155', deform, '#64748b', 0.22);
  }

  // Full-width stamped sheet-metal PAZ front cowl shelf & driver instrument binnacle
  drawRoundedBox(ctx, fX - 2.4, -wY + 0.3, fX + 0.5, wY - 0.3, 0.4, '#1e293b', deform, '#475569', 0.42);
  drawRoundedBox(ctx, fX - 2.25, cb.driverSeatY - 2.6, fX - 0.7, cb.driverSeatY + 2.6, 0.24, '#090d16', deform, '#475569', 0.28);
  for (const [gy, col] of [
    [cb.driverSeatY - 1.5, opt.ignitionOn ? '#fde68a' : '#1e293b'],
    [cb.driverSeatY, opt.ignitionOn ? '#22c55e' : '#1e293b'],
    [cb.driverSeatY + 1.5, opt.ignitionOn ? '#f59e0b' : '#1e293b'],
  ] as const) {
    drawDeformedDot(ctx, fX - 1.45, gy, 0.52, col, deform);
  }
  // Toggle switch panel + dual pneumatic folding-door valve switches
  drawDeformedDot(ctx, fX - 1.5, 5.2, 0.32, '#ef4444', deform);
  drawDeformedDot(ctx, fX - 1.5, 6.2, 0.32, '#22c55e', deform);

  // Iconic PAZ front engine doghouse ("моторный кожух / капот") with gearstick & handbrake
  drawPazEngineDoghouse(
    ctx,
    cb.engineBoxX1,
    cb.engineBoxY1,
    cb.engineBoxX2,
    cb.engineBoxY2,
    cb.steerX,
    cb.driverSeatY,
    deform
  );

  // Live Rotating 3-Spoke Vintage Bus Steering Wheel & Sprung Driver Seat
  drawRotatingSteeringWheel(ctx, cb.steerX, cb.steerY, 2.35, steerAngle, deform, 3);
  drawTransitSeat(ctx, cb.driverSeatX, cb.driverSeatY, 5.8, 5.8, 0, deform, {
    isDriver: true,
    hasArmrests: false,
    cushionColor: '#7c2d12',
    accentColor: '#b45309',
  });

  // Tubular steel guardrail behind driver seat + cabin fire extinguisher
  strokePoly(ctx, [[cb.cabPartitionX, -wY + 0.3], [cb.cabPartitionX, cb.cabSideY]], '#cbd5e1', 0.85, deform);
  strokePoly(ctx, [[cb.cabPartitionX + 5.8, cb.cabSideY], [fX - 2.2, cb.cabSideY]], '#94a3b8', 0.72, deform);
  drawDeformedDot(ctx, cb.cabPartitionX, cb.cabSideY, 0.48, '#cbd5e1', deform, '#334155', 0.2);
  drawExtinguisher(ctx, cb.cabPartitionX + 1.0, cb.cabSideY - 1.4, deform);

  // 6. Classic 2+2 Tubular PAZ Bench Rows (Left & Right) + Chrome Seat Grab Bars
  const drawPazDoubleBench = (sx: number, y1: number, y2: number) => {
    const minY = Math.min(y1, y2) - 2.15;
    const maxY = Math.max(y1, y2) + 2.15;
    drawBoxShadow(ctx, sx - 2.5, minY, sx + 2.5, maxY, 0.45, -0.3, 0.35, 0.25, deform);
    drawRoundedBox(ctx, sx - 2.5, minY, sx + 2.5, maxY, 0.45, '#1e293b', deform, '#475569', 0.32);
    for (const sy of [y1, y2]) {
      drawTransitSeat(ctx, sx, sy, 4.9, 4.1, 0, deform, {
        hasGrabRail: false,
        cushionColor: '#7c2d12',
        accentColor: '#9a3412',
      });
    }
    // Signature PAZ chrome steel grab rail running along rear backrest top
    strokePoly(ctx, [[sx - 2.25, minY + 0.45], [sx - 2.25, maxY - 0.45]], '#cbd5e1', 0.62, deform);
  };

  for (const sx of cb.leftRowXs) {
    drawPazDoubleBench(sx, cb.leftWinY, cb.leftAisleY);
  }
  for (const sx of cb.rightRowXs) {
    drawPazDoubleBench(sx, cb.rightAisleY, cb.rightWinY);
  }

  // 7. Chrome Stanchion Tubes & Partition Bars Flanking Both PAZ Stepwells
  const stanchions: [number, number][] = [
    [cb.doorFrontX - (CITY_BUS_DOOR_HALF_SPAN.front + 0.35), wY - 4.2],
    [cb.doorFrontX + (CITY_BUS_DOOR_HALF_SPAN.front + 0.35), wY - 4.2],
    [cb.doorRearX + (CITY_BUS_DOOR_HALF_SPAN.rear + 0.35), wY - 4.2],
    [cb.doorRearX - (CITY_BUS_DOOR_HALF_SPAN.rear + 0.35), wY - 4.2],
  ];
  for (const [mx, my] of stanchions) {
    strokePoly(ctx, [[mx, my], [mx, wY - 0.25]], '#cbd5e1', 0.62, deform);
    drawDeformedDot(ctx, mx, my, 0.44, '#e2e8f0', deform, '#334155', 0.2);
  }
}

function renderMinibusInteriorChassis(
  ctx: CanvasRenderingContext2D,
  steerAngle: number,
  opt: LiveOpticsState,
  deform: DeformFn,
  car: { length?: number; width?: number }
): void {
  const mb = getMinibusInteriorLayout(car);
  const wY = mb.wallInY;
  const fX = mb.frontWallX;
  const rX = mb.rearWallX;

  // 1. Textured charcoal commercial minibus floor deck
  drawRoundedBox(ctx, rX - 0.5, -wY, fX + 0.8, wY, 0.8, '#1a2332', deform, '#090d16', 0.5);

  // Brushed aluminum seat-rail channels along floor
  for (const ry of [-wY + 1.1, -4.9, 4.9, wY - 1.1]) {
    strokePoly(ctx, [[rX + 4.5, ry], [mb.cabPartitionX - 0.8, ry]], 'rgba(148,163,184,0.34)', 0.42, deform);
  }

  // Light-slate ribbed central walkable aisle runner (~9.8 px wide!)
  drawRoundedBox(ctx, mb.rearBenchX + 2.4, -4.6, mb.cabPartitionX + 0.4, 4.6, 0.3, '#253143', deform);
  for (let rx = mb.rearBenchX + 3.6; rx < mb.cabPartitionX; rx += 3.2) {
    strokePoly(ctx, [[rx, -4.3], [rx, 4.3]], 'rgba(15,23,42,0.28)', 0.32, deform);
  }

  // Rear wheelhouse floor boxes
  for (const side of [-1, 1] as const) {
    const yOut = side * wY;
    const yIn = side * (wY - 3.6);
    drawRoundedBox(
      ctx,
      mb.rearAxleX - 4.8,
      Math.min(yOut, yIn),
      mb.rearAxleX + 4.8,
      Math.max(yOut, yIn),
      0.45,
      '#111827',
      deform,
      '#334155',
      0.35
    );
  }

  // 2. Wide Sliding Door Stepwell (+ Vertical Entry Stanchion & NFC Validator)
  drawDoorStepwell(ctx, mb.doorSlideX, wY - 2.35, wY + 0.15, 7.6, deform);
  drawDeformedDot(ctx, mb.doorSlideX - 3.6, wY - 2.8, 0.52, '#cbd5e1', deform, '#334155', 0.25);
  drawCardValidator(ctx, mb.doorSlideX + 3.6, wY - 2.4, opt.ignitionOn, deform);

  // 3. Front Semi-Bonnet Cockpit (Dashboard, Cluster, Screen, Gearstick, Pedals, Wheel, Dual Seats)
  drawRoundedBox(ctx, mb.cabPartitionX + 0.6, -wY + 0.4, fX - 1.8, wY - 0.4, 0.45, '#111827', deform, '#1e293b', 0.32);

  // Sculpted Sprinter/Transit full-width dashboard
  drawRoundedBox(ctx, fX - 2.3, -wY + 0.3, fX + 0.5, wY - 0.3, 0.45, '#0f172a', deform, '#334155', 0.4);
  // Driver illuminated instrument binnacle
  drawRoundedBox(ctx, fX - 2.0, mb.driverSeatY - 2.3, fX - 0.6, mb.driverSeatY + 2.3, 0.25, '#020617', deform, '#475569', 0.26);
  drawDeformedDot(ctx, fX - 1.3, mb.driverSeatY - 1.0, 0.48, opt.ignitionOn ? '#38bdf8' : '#1e293b', deform);
  drawDeformedDot(ctx, fX - 1.3, mb.driverSeatY + 1.0, 0.48, opt.ignitionOn ? '#22c55e' : '#1e293b', deform);
  // Center infotainment / navigation display
  drawRoundedBox(ctx, fX - 2.1, -1.5, fX - 0.9, 1.5, 0.22, opt.ignitionOn ? '#0c4a6e' : '#090d16', deform, '#475569', 0.25);
  // Pedals on driver floor
  for (const py of [mb.driverSeatY - 1.4, mb.driverSeatY, mb.driverSeatY + 1.4]) {
    drawRoundedBox(ctx, mb.steerX - 0.5, py - 0.38, mb.steerX + 0.5, py + 0.38, 0.12, '#334155', deform);
  }
  // Gearshift lever & boot + handbrake between front seats
  drawRoundedBox(ctx, mb.steerX - 1.8, -1.6, mb.steerX - 0.2, 0.2, 0.35, '#1e293b', deform, '#475569', 0.22);
  drawDeformedDot(ctx, mb.steerX - 1.0, -0.7, 0.52, '#090d16', deform, '#cbd5e1', 0.24);
  drawRoundedBox(ctx, mb.driverSeatX - 0.5, -1.1, mb.driverSeatX + 1.6, -0.3, 0.15, '#1e293b', deform, '#64748b', 0.22);

  // Live Rotating 3-Spoke Minibus Steering Wheel
  drawRotatingSteeringWheel(ctx, mb.steerX, mb.steerY, 2.1, steerAngle, deform, 3);

  // Driver & Front Co-Driver Seats
  drawTransitSeat(ctx, mb.driverSeatX, mb.driverSeatY, 5.5, 5.6, 0, deform, {
    isDriver: true,
    hasArmrests: true,
    cushionColor: '#1e3a8a',
    accentColor: '#60a5fa',
  });
  drawTransitSeat(ctx, mb.frontPassSeatX, mb.frontPassSeatY, 5.5, 5.6, 0, deform, {
    hasGrabRail: false,
    hasArmrests: true,
    cushionColor: '#1e3a8a',
    accentColor: '#60a5fa',
  });

  // Glazed Partition Behind Driver Seat + Yellow Top Grab Bar
  drawRoundedBox(
    ctx,
    mb.cabPartitionX - 0.38,
    -wY,
    mb.cabPartitionX + 0.38,
    mb.cabPartitionEndY,
    0.18,
    '#334155',
    deform,
    '#090d16',
    0.35
  );
  strokePoly(ctx, [[mb.cabPartitionX, -wY + 0.8], [mb.cabPartitionX, mb.cabPartitionEndY - 0.5]], '#eab308', 0.55, deform);
  drawExtinguisher(ctx, mb.cabPartitionX - 0.9, -wY + 1.15, deform);

  // 4. Passenger Saloon Seats (4 Left + 3 Right + 3 Rear Bench)
  for (const sx of mb.leftSeatXs) {
    drawBoxShadow(ctx, sx - 2.65, mb.leftSeatY - 2.65, sx + 2.65, mb.leftSeatY + 2.65, 0.45, -0.28, 0.32, 0.24, deform);
    drawTransitSeat(ctx, sx, mb.leftSeatY, 5.3, 5.4, 0, deform, {
      cushionColor: '#0369a1',
      accentColor: '#38bdf8',
    });
  }
  for (const sx of mb.rightSeatXs) {
    drawBoxShadow(ctx, sx - 2.65, mb.rightSeatY - 2.65, sx + 2.65, mb.rightSeatY + 2.65, 0.45, -0.28, 0.32, 0.24, deform);
    drawTransitSeat(ctx, sx, mb.rightSeatY, 5.3, 5.4, 0, deform, {
      cushionColor: '#0369a1',
      accentColor: '#38bdf8',
    });
  }

  // Rear 3-seat full-width padded row
  drawBoxShadow(ctx, mb.rearBenchX - 2.8, -wY + 0.6, mb.rearBenchX + 2.6, wY - 0.6, 0.5, -0.3, 0.32, 0.24, deform);
  for (const ry of mb.rearSeatYs) {
    drawTransitSeat(ctx, mb.rearBenchX, ry, 5.3, 5.5, 0, deform, {
      hasGrabRail: false,
      cushionColor: '#0369a1',
      accentColor: '#38bdf8',
    });
  }
}

// ============================================================================
// PASS 2: CUTAWAY EAVES, GLASS, OPEN DOOR LEAVES & OVERHEAD HANDRAILS
// ============================================================================

export function renderBusInteriorUpperLayer(
  vCtx: VehicleRenderContext,
  opt: LiveOpticsState
): void {
  const { ctx, car, halfL, halfW, fc, rc, deform } = vCtx;
  if (car.type === 'bus') {
    renderCityBusInteriorUpper(ctx, car, halfL, halfW, fc, rc, opt, deform);
  } else if (car.type === 'bus_minibus') {
    renderMinibusInteriorUpper(ctx, car, halfL, halfW, fc, rc, opt, deform);
  }
}

function renderCityBusInteriorUpper(
  ctx: CanvasRenderingContext2D,
  car: { color?: string; length?: number; width?: number; wiperAngle?: number },
  halfL: number,
  halfW: number,
  fc: number,
  rc: number,
  opt: LiveOpticsState,
  deform: DeformFn
): void {
  const cb = getCityBusInteriorLayout(car);
  const fX = halfL - fc;
  const rX = -halfL + rc;
  const wsFront = fX - 1.2;
  const wsRear = fX - 6.8;
  const gW = halfW * 0.90;
  const baseColor = car.color || '#0284c7';
  const wallIn = cb.wallInY;

  // 1. Cutaway Side Window Rails & Mullions (Split around the 2 PAZ folding doors on +Y!)
  drawRoundedBox(ctx, rX + 2.0, -halfW + 0.15, wsRear + 0.4, -wallIn + 0.15, 0.2, '#0f172a', deform, '#020617', 0.4);
  strokePoly(ctx, [[rX + 3.0, -halfW + 0.7], [wsRear - 0.4, -halfW + 0.7]], 'rgba(56,189,248,0.48)', 0.68, deform);

  const doorsPose = getCityBusDoorsVisualPose(car);
  const [frontEntry, rearEntry] = doorsPose.doors;

  const rSegments: [number, number][] = [
    [rX + 2.0, rearEntry.gapX1 - 0.1],
    [rearEntry.gapX2 + 0.1, frontEntry.gapX1 - 0.1],
    [frontEntry.gapX2 + 0.1, wsRear + 0.4],
  ];
  for (const [sx1, sx2] of rSegments) {
    if (sx2 > sx1 + 1.2) {
      drawRoundedBox(ctx, sx1, wallIn - 0.15, sx2, halfW - 0.15, 0.2, '#0f172a', deform, '#020617', 0.4);
      strokePoly(ctx, [[sx1 + 0.8, halfW - 0.7], [sx2 - 0.8, halfW - 0.7]], 'rgba(56,189,248,0.48)', 0.68, deform);
    }
  }

  for (let px = -halfL * 0.74; px <= halfL * 0.70; px += 10.2) {
    strokePoly(ctx, [[px, -halfW + 0.15], [px, -wallIn + 0.15]], shadePaint(baseColor, -0.1), 0.72, deform);
    drawRoundedBox(ctx, px - 0.35, -wallIn - 0.1, px + 0.35, -wallIn + 0.4, 0.1, '#dc2626', deform);
  }

  // Two 4-leaf accordion PAZ folding doors ("ширмовые двери") on right flank
  for (const entry of doorsPose.doors) {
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

  // 2. Cutaway PAZ Split Windshield Header, Route Brow, Interior Mirror & Exterior Tubular Mirrors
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
    0.65
  );
  strokePoly(ctx, [[wsFront + 0.1, 0], [wsRear - 0.1, 0]], '#090d16', 1.0, deform);
  drawGlassGlint(ctx, wsRear + 0.4, -gW * 0.80, wsFront - 0.4, gW * 0.80, 0.17, deform);

  // Route number plate above front header + wide-angle saloon mirror
  drawRoundedBox(ctx, wsRear - 1.2, -gW * 0.42, wsRear + 0.2, gW * 0.42, 0.25, '#090d16', deform, '#334155', 0.32);
  strokePoly(ctx, [[wsRear - 0.5, -gW * 0.34], [wsRear - 0.5, gW * 0.34]], opt.ignitionOn || opt.positionOn ? '#fde68a' : '#78350f', 0.72, deform);
  drawRoundedBox(ctx, wsRear - 0.3, -2.5, wsRear + 0.5, -0.5, 0.2, '#e2e8f0', deform, '#0f172a', 0.3);

  for (const side of [-1, 1] as const) {
    const mBaseX = wsRear + 0.6;
    const mBaseY = side * (halfW - 0.35);
    const mTipX = fX + (side > 0 ? 1.6 : 1.0);
    const mTipY = side * (halfW + 2.35);
    strokePoly(ctx, [[mBaseX, mBaseY], [mTipX - 0.9, mTipY], [mTipX, mTipY]], '#1e293b', 0.65, deform);
    strokePoly(ctx, [[mBaseX + 2.1, mBaseY], [mTipX - 0.4, mTipY]], '#334155', 0.45, deform);
    drawRoundedBox(ctx, mTipX - 1.25, mTipY - 0.65, mTipX + 1.15, mTipY + 0.65, 0.42, '#0f172a', deform, '#475569', 0.35);
  }

  // Rear header trim lip
  drawRoundedBox(ctx, rX + 0.4, -wallIn, rX + 2.0, wallIn, 0.28, shadePaint(baseColor, -0.15), deform, '#090d16', 0.45);

  // 3. Semi-Transparent Overhead Chrome Handrails, Leather Grip Loops & 4 Round PAZ Ceiling Plafonds
  ctx.save();
  ctx.globalAlpha = 0.56;
  const railStartX = cb.rearBenchFrontX + 1.5;
  const railEndX = cb.cabPartitionX + 0.5;

  for (const railY of [-3.2, 3.2]) {
    strokePoly(ctx, [[railStartX, railY], [railEndX, railY]], '#475569', 0.92, deform);
    strokePoly(ctx, [[railStartX, railY], [railEndX, railY]], '#e2e8f0', 0.52, deform);
    for (let sx = railStartX + 4.2; sx <= railEndX - 3.0; sx += 7.8) {
      drawRoundedBox(ctx, sx - 0.38, railY - 0.85, sx + 0.38, railY + 0.85, 0.22, '#0f172a', deform, '#64748b', 0.22);
    }
  }

  for (const bx of [cb.doorFrontX - (CITY_BUS_DOOR_HALF_SPAN.front + 0.3), 0, cb.doorRearX + (CITY_BUS_DOOR_HALF_SPAN.rear + 0.3)]) {
    strokePoly(ctx, [[bx, -wallIn + 0.5], [bx, wallIn - 0.5]], '#cbd5e1', 0.5, deform);
  }

  // 4 round frosted PAZ ceiling plafonds along centerline
  const lampGlow = opt.ignitionOn || opt.positionOn ? '#fef08a' : '#94a3b8';
  for (const lx of [halfL * 0.32, halfL * 0.04, -halfL * 0.24, -halfL * 0.52]) {
    drawDeformedDot(ctx, lx, 0, 1.5, '#cbd5e1', deform, '#334155', 0.28);
    drawDeformedDot(ctx, lx, 0, 1.05, lampGlow, deform);
  }
  ctx.restore();
}

function renderMinibusInteriorUpper(
  ctx: CanvasRenderingContext2D,
  car: { color?: string; length?: number; width?: number; wiperAngle?: number },
  halfL: number,
  halfW: number,
  fc: number,
  rc: number,
  opt: LiveOpticsState,
  deform: DeformFn
): void {
  const mb = getMinibusInteriorLayout(car);
  const fX = halfL - fc;
  const rX = -halfL + rc;
  const wsFront = halfL * 0.68;
  const wsRear = halfL * 0.48;
  const gW = halfW * 0.88;
  const baseColor = car.color || '#cbd5e1';
  const wallIn = mb.wallInY;

  // 1. Cutaway Side Window Rails (Left intact, Right cleanly open at sliding door mb.doorSlideX)
  drawRoundedBox(ctx, rX + 1.5, -halfW + 0.15, wsRear + 0.4, -wallIn + 0.15, 0.2, '#0f172a', deform, '#020617', 0.38);
  strokePoly(ctx, [[rX + 2.5, -halfW + 0.62], [wsRear - 0.4, -halfW + 0.62]], 'rgba(56,189,248,0.48)', 0.65, deform);

  const doorPose = getMinibusDoorVisualPose(car, mb, rX);
  const doorX1 = doorPose.gapX1;
  const doorX2 = doorPose.gapX2;
  drawRoundedBox(ctx, rX + 1.5, wallIn - 0.15, doorX1, halfW - 0.15, 0.2, '#0f172a', deform, '#020617', 0.38);
  strokePoly(ctx, [[rX + 2.5, halfW - 0.62], [doorX1 - 0.6, halfW - 0.62]], 'rgba(56,189,248,0.48)', 0.65, deform);
  drawRoundedBox(ctx, doorX2, wallIn - 0.15, wsRear + 0.4, halfW - 0.15, 0.2, '#0f172a', deform, '#020617', 0.38);
  strokePoly(ctx, [[doorX2 + 0.5, halfW - 0.62], [wsRear - 0.4, halfW - 0.62]], 'rgba(56,189,248,0.48)', 0.65, deform);

  // Side window pillars
  for (let px = -halfL * 0.68; px <= halfL * 0.38; px += 11.2) {
    strokePoly(ctx, [[px, -halfW + 0.15], [px, -wallIn + 0.15]], shadePaint(baseColor, -0.12), 0.72, deform);
  }

  // Sliding side door leaf with pop-and-slide roller animation
  {
    const sx1 = doorPose.slideDoorX1;
    const sx2 = doorPose.slideDoorX2;
    const syIn = doorPose.slideDoorInY;
    const syOut = doorPose.slideDoorOutY;
    if (doorPose.slidePopT > 0.08) {
      for (const bx of [sx1 + 0.8, sx2 - 0.8]) {
        strokePoly(ctx, [[bx, doorPose.cabHW - 0.15], [bx, syIn + 0.2]], '#1e293b', 0.45, deform);
      }
      drawBoxShadow(ctx, sx1, syIn, sx2, syOut, 0.2, -0.35, 0.7, 0.26 * doorPose.slidePopT, deform);
    }
    drawRoundedBox(ctx, sx1, syIn, sx2, syOut, 0.2, shadePaint(baseColor, -0.06), deform, '#090d16', 0.42);
    strokePoly(ctx, [[sx1 + 0.5, (syIn + syOut) * 0.5], [sx2 - 0.5, (syIn + syOut) * 0.5]], 'rgba(56,189,248,0.58)', 0.45, deform);
    drawRoundedBox(ctx, sx2 - 1.7, syOut - 0.15, sx2 - 0.45, syOut + 0.2, 0.1, '#111827', deform);
  }

  // Articulated rear corner pillars outside barn hinges + twin barn doors
  drawRoundedBox(ctx, rX + 0.25, -halfW + 0.15, rX + 1.8, -doorPose.rearSpanHW - 0.05, 0.2, shadePaint(baseColor, -0.14), deform, '#090d16', 0.38);
  drawRoundedBox(ctx, rX + 0.25, doorPose.rearSpanHW + 0.05, rX + 1.8, halfW - 0.15, 0.2, shadePaint(baseColor, -0.14), deform, '#090d16', 0.38);
  for (const leaf of doorPose.rearLeaves) {
    drawArticulatedDoorLeaf(ctx, leaf, deform, {
      leafThick: 0.82,
      fillColor: shadePaint(baseColor, -0.06),
      borderColor: shadePaint(baseColor, -0.45),
      borderWidth: 0.42,
      innerTrimColor: '#1e293b',
      glassStripeColor: 'rgba(56,189,248,0.62)',
      showHinge: true,
      hingeRadius: 0.4,
      showHandle: leaf.side > 0,
    });
  }

  // 2. Front Panoramic Windshield, Amber Route Display & Mirrors
  fillPoly(
    ctx,
    [
      [wsFront, -gW * 0.88],
      [wsFront, gW * 0.88],
      [wsRear, gW * 0.95],
      [wsRear, -gW * 0.95],
    ],
    createGlassGradient(ctx, wsFront, -gW, wsRear, gW, 'blue'),
    deform,
    '#090d16',
    0.6
  );
  drawGlassGlint(ctx, wsRear + 0.3, -gW * 0.82, wsFront - 0.3, gW * 0.82, 0.16, deform);

  // Lit Amber Shuttle Route Display Box
  drawRoundedBox(ctx, wsRear - 0.8, -gW * 0.42, wsRear + 0.5, gW * 0.42, 0.2, '#090d16', deform);
  strokePoly(
    ctx,
    [[wsRear - 0.15, -gW * 0.34], [wsRear - 0.15, gW * 0.34]],
    opt.ignitionOn || opt.positionOn ? '#fbbf24' : '#78350f',
    0.65,
    deform
  );

  // Side mirrors
  for (const side of [-1, 1] as const) {
    const mBaseX = halfL * 0.56;
    const mBaseY = side * (halfW - 0.35);
    const mTipX = mBaseX + 0.85;
    const mTipY = mBaseY + side * 2.35;
    strokePoly(ctx, [[mBaseX - 0.7, mBaseY], [mTipX, mTipY], [mBaseX + 1.0, mBaseY]], '#0f172a', 0.72, deform);
    drawRoundedBox(ctx, mTipX - 1.15, mTipY - 0.58, mTipX + 1.15, mTipY + 0.58, 0.4, '#1e293b', deform, '#475569', 0.32);
  }

  // 3. Semi-Transparent Overhead Handrails & Dome Strips
  ctx.save();
  ctx.globalAlpha = 0.55;
  const railStartX = mb.rearBenchX + 1.2;
  const railEndX = mb.cabPartitionX + 0.6;
  for (const ry of [-3.5, 3.5]) {
    strokePoly(ctx, [[railStartX, ry], [railEndX, ry]], '#713f12', 0.85, deform);
    strokePoly(ctx, [[railStartX, ry], [railEndX, ry]], '#facc15', 0.52, deform);
    for (let sx = railStartX + 4.0; sx <= railEndX - 3.0; sx += 8.2) {
      drawRoundedBox(ctx, sx - 0.35, ry - 0.72, sx + 0.35, ry + 0.72, 0.2, '#1e293b', deform, '#eab308', 0.22);
    }
  }
  const ledCol = opt.ignitionOn || opt.positionOn ? 'rgba(254,249,195,0.82)' : 'rgba(148,163,184,0.34)';
  strokePoly(ctx, [[railStartX + 2.0, 0], [railEndX - 2.0, 0]], ledCol, 0.65, deform);
  ctx.restore();
}
