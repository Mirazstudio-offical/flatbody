/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vehicle } from './types';
import type { VehicleRenderContext } from './vehicleArchetypes';
import {
  resolveVehicleTruckFrameAndBody,
  getTruckFrameAxlePositions,
  getGazelleWalkableSaloonKind,
  isGazelleIntegralBody,
  GazelleWalkableSaloonKind,
  TruckFrameVariant,
  TruckBodyVariant,
  TruckPlatformId,
} from './truckChassisVariants';
import {
  getGazelleInteriorLayout,
  GazelleInteriorLayout,
  getGazelleDoorVisualPose,
  GazelleDoorVisualPose,
  getTruckBodyDoorVisualPose,
  getVehicleDoorProgress,
} from './busInteriorSystem';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
} from './engineBayVisuals';
import {
  Pt,
  DeformFn,
  shadePaint,
  getLiveOpticsState,
  LiveOpticsState,
  fillPoly,
  strokePoly,
  drawRoundedBox,
  drawDeformedDot,
  drawBoxShadow,
  createBodyMetallicGradient,
  createRoofGradient,
  createCylindricalGradient,
  createGlassGradient,
  drawCabinInteriorHint,
  drawGlassGlint,
  drawIntegratedTaillight,
  drawCorrugatedDeck,
  drawWoodPlankDeck,
  drawTreadplateSurface,
  drawChromePipe,
  drawTreadedTire,
  drawRoadTrainMarkers,
  drawArticulatedDoorLeaf,
} from './vehicleModelPrimitives';

export const REDRAWN_GAZELLE_TYPES = new Set<string>([
  'gazelle_old',
  'gazelle_business',
]);

export function isRedrawnGazelle(type: string | undefined): boolean {
  return !!type && REDRAWN_GAZELLE_TYPES.has(type);
}

interface GazelleResolved {
  platform: TruckPlatformId;
  frame: TruckFrameVariant;
  body: TruckBodyVariant;
  isNewBusiness: boolean;
  isFermer: boolean;
  isAwd: boolean;
  isTipperFrame: boolean;
  walkableKind: GazelleWalkableSaloonKind | null;
  isIntegral: boolean;
  layout: GazelleInteriorLayout | null;
}

function resolveGazelle(car: Vehicle): GazelleResolved {
  const resolved = resolveVehicleTruckFrameAndBody(car);
  const platform: TruckPlatformId =
    resolved?.platform || (car.type === 'gazelle_business' ? 'gazelle_business' : 'gazelle_old');
  const frame: TruckFrameVariant = resolved?.frame || {
    id: 'frm_gazelle_std_2900',
    nameRu: 'Стандартная рама ГАЗ-3302',
    modelCode: '3302-2800010',
    compatiblePlatforms: ['gazelle_old', 'gazelle_business'],
    lengthPx: car.length || 54,
    wheelBasePx: car.wheelBase || 31,
    frameLengthMm: 5475,
    wheelbaseMm: '2900 мм',
    massKg: 820,
    payloadCapacityKg: 1500,
    wheelFormula: '4x2',
    axleCount: 2,
    rearTireType: 'dual',
    totalWheels: 6,
    tireSpecRu: '185/75R16C',
    mountTypes: ['gazelle_std'],
    crossmemberCount: 6,
    frameColor: '#161b24',
    hasFrontDriveAxle: false,
    fuelTankCount: 1,
    spareWheelMount: 'under_rear',
    fifthWheelOffsetPx: -10,
    notes: '',
  };
  const body: TruckBodyVariant = resolved?.body || {
    id: 'body_none',
    nameRu: 'Голая рама',
    modelCode: 'ШАССИ-00',
    massKg: 0,
    requiredMounts: [],
    minPayloadKg: 0,
    attachmentCarType: null,
    notes: '',
  };
  const walkableKind = getGazelleWalkableSaloonKind(car);
  const isIntegral = isGazelleIntegralBody(car);
  const layout = walkableKind ? getGazelleInteriorLayout(car) : null;

  return {
    platform,
    frame,
    body,
    isNewBusiness: platform === 'gazelle_business',
    isFermer: frame.id.includes('fermer'),
    isAwd: frame.hasFrontDriveAxle || frame.wheelFormula === '4x4',
    isTipperFrame: frame.id.includes('tipper'),
    walkableKind,
    isIntegral,
    layout,
  };
}

// ============================================================================
// 1. BESPOKE GAZELLE WHEELS (16" DUAL REAR OR 4x4 OFFROAD SINGLE)
// ============================================================================

export function renderGazelleWheels(vCtx: VehicleRenderContext, steerAngle = 0): void {
  const { ctx, car, halfL, halfW } = vCtx;
  const g = resolveGazelle(car);
  const { frontAxlesX, rearAxlesX } = getTruckFrameAxlePositions(g.frame, halfL, g.platform);
  const dmg = car.damage;
  const wheelDamage = dmg?.wheelDamage || [0, 0, 0, 0];

  const isOffroad = g.frame.rearTireType === 'offroad_single' || g.isAwd;
  const frontLen = isOffroad ? 8.2 : 7.6;
  const frontWid = isOffroad ? 3.2 : 2.6;
  const rearLen = isOffroad ? 8.4 : 7.6;
  const rearSingleWid = isOffroad ? 3.4 : 2.35;
  const tireStyle = isOffroad ? 'agri' : 'heavy';

  const drawSingleWheel = (
    wx: number,
    wy: number,
    len: number,
    wid: number,
    ang: number,
    rimColor: string,
    isBurst: boolean
  ) => {
    if (isBurst) {
      drawTreadedTire(ctx, wx, wy, len * 0.88, wid * 0.78, ang, 'slick', '#475569');
      return;
    }
    drawTreadedTire(ctx, wx, wy, len, wid, ang, tireStyle, rimColor);
  };

  // Front steered axle
  const frontX = frontAxlesX[0];
  const frontTrackY = halfW - (isOffroad ? 1.55 : 1.75);
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const side = sideIdx === 0 ? -1 : 1;
    const isBurst = (wheelDamage[sideIdx] || 0) >= 0.95;
    drawSingleWheel(
      frontX,
      side * frontTrackY,
      frontLen,
      frontWid,
      steerAngle,
      g.isNewBusiness ? '#cbd5e1' : '#94a3b8',
      isBurst
    );
  }

  // Rear drive axle (dual 16C tires on 4x2, aggressive single MT on 4x4)
  const rearX = rearAxlesX[0];
  if (isOffroad) {
    const rearTrackY = halfW - 1.45;
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side = sideIdx === 0 ? -1 : 1;
      const isBurst = (wheelDamage[2 + sideIdx] || 0) >= 0.95;
      drawSingleWheel(rearX, side * rearTrackY, rearLen, rearSingleWid, 0, '#94a3b8', isBurst);
    }
  } else {
    // Classic GAZelle twin rear wheels (outer + inner tire per side)
    const outerY = halfW - 1.45;
    const innerY = outerY - rearSingleWid - 0.55;
    for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
      const side = sideIdx === 0 ? -1 : 1;
      const isBurst = (wheelDamage[2 + sideIdx] || 0) >= 0.95;
      drawSingleWheel(rearX, side * innerY, rearLen, rearSingleWid, 0, '#64748b', isBurst);
      drawSingleWheel(rearX, side * outerY, rearLen, rearSingleWid, 0, '#94a3b8', isBurst);
    }
  }
}

// ============================================================================
// 2. BARE LADDER FRAME, DRIVETRAIN, AXLES, SUSPENSION & REAR LAMP BAR
// ============================================================================

function renderGazelleBareFrame(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  const { ctx, halfL, halfW, fc, rc, cabinX, cabinL, deform } = vCtx;
  const { frontAxlesX, rearAxlesX } = getTruckFrameAxlePositions(g.frame, halfL, g.platform);
  const frontX = frontAxlesX[0];
  const rearX = rearAxlesX[0];
  const cabRearX = cabinX - cabinL * 0.5 - 0.35;

  const railStartX = -halfL + rc + 0.9;
  const railEndX = halfL - fc - 1.2;
  const railCenterY = 3.55;
  const railFlangeW = 1.15;
  const railDark = g.frame.frameColor || '#161b24';
  const railEdge = '#334155';
  const isBareFrame = g.body.id === 'body_none';

  // --- A. UNDER-CHASSIS EXHAUST PIPE & MUFFLER (right side) ---
  const muffX1 = Math.max(railStartX + 4.5, cabRearX - 11.5);
  const muffX2 = Math.min(cabRearX - 1.2, muffX1 + 7.2);
  drawChromePipe(
    ctx,
    [
      [cabRearX + 3.5, 1.8],
      [muffX2 + 0.5, railCenterY + 1.5],
      [muffX1 - 1.4, railCenterY + 1.5],
      [muffX1 - 3.6, halfW - 2.3],
    ],
    0.75,
    deform,
    '#64748b'
  );
  // Muffler resonator canister
  drawRoundedBox(
    ctx,
    muffX1,
    railCenterY + 0.65,
    muffX2,
    railCenterY + 2.45,
    0.55,
    createCylindricalGradient(ctx, railCenterY + 0.65, railCenterY + 2.45, '#525b68', 0.25),
    deform,
    '#1e293b',
    0.42
  );
  // Muffler clamping bands
  strokePoly(ctx, [[muffX1 + 1.4, railCenterY + 0.6], [muffX1 + 1.4, railCenterY + 2.5]], '#1e293b', 0.5, deform);
  strokePoly(ctx, [[muffX2 - 1.4, railCenterY + 0.6], [muffX2 - 1.4, railCenterY + 2.5]], '#1e293b', 0.5, deform);

  // --- B. SPARE WHEEL CARRIER (under rear overhang or side frame) ---
  if (g.frame.spareWheelMount === 'under_rear') {
    const spX = Math.min(rearX - 6.6, railStartX + 4.9);
    if (spX > railStartX + 2.2) {
      drawDeformedDot(ctx, spX, 0, 3.65, '#0b1018', deform, '#1e293b', 0.5);
      drawDeformedDot(ctx, spX, 0, 2.1, '#475569', deform, '#0f172a', 0.4);
      drawDeformedDot(ctx, spX, 0, 0.85, '#94a3b8', deform);
      // Carrier retainer strap
      strokePoly(ctx, [[spX - 3.9, 0], [spX + 3.9, 0]], '#334155', 0.65, deform);
    }
  } else if (g.frame.spareWheelMount === 'frame_side') {
    const spX = (cabRearX + rearX) * 0.5;
    drawRoundedBox(ctx, spX - 3.5, railCenterY + 1.0, spX + 3.5, railCenterY + 3.3, 0.6, '#0d121a', deform, '#334155', 0.4);
  }

  // --- C. AXLE BEAMS, BANJO DIFFERENTIAL & LEAF SPRINGS ---
  // Front axle beam (solid I-beam on 4x2, live differential pumpkin on 4x4)
  strokePoly(ctx, [[frontX, -halfW + 1.6], [frontX, halfW - 1.6]], '#1e293b', g.isAwd ? 1.8 : 1.35, deform);
  strokePoly(ctx, [[frontX, -halfW + 2.2], [frontX, halfW - 2.2]], '#475569', 0.55, deform);
  if (g.isAwd) {
    drawDeformedDot(ctx, frontX, -1.1, 2.05, '#334155', deform, '#0f172a', 0.45);
    drawDeformedDot(ctx, frontX, -1.1, 1.0, '#64748b', deform);
  }

  // Rear Banjo live axle beam + central differential pumpkin + brake drum housings
  strokePoly(ctx, [[rearX, -halfW + 1.4], [rearX, halfW - 1.4]], '#0f172a', 2.4, deform);
  strokePoly(ctx, [[rearX, -halfW + 1.8], [rearX, halfW - 1.8]], '#334155', 1.35, deform);
  // Brake drum backing hubs near inner tires
  for (const side of [-1, 1] as const) {
    drawRoundedBox(
      ctx,
      rearX - 1.7,
      side * (halfW - 4.7) - 0.65,
      rearX + 1.7,
      side * (halfW - 4.7) + 0.65,
      0.3,
      '#1e293b',
      deform,
      '#475569',
      0.35
    );
  }
  // Banjo differential pumpkin (oval housing + bolts + pinion nose)
  drawRoundedBox(ctx, rearX - 2.3, -2.2, rearX + 2.5, 2.2, 1.3, '#1e293b', deform, '#475569', 0.45);
  drawDeformedDot(ctx, rearX, 0, 1.45, '#334155', deform, '#64748b', 0.35);
  for (let bi = 0; bi < 6; bi++) {
    const ba = (bi / 6) * Math.PI * 2;
    drawDeformedDot(ctx, rearX + Math.cos(ba) * 1.15, Math.sin(ba) * 1.15, 0.22, '#cbd5e1', deform);
  }

  // Longitudinal multi-leaf springs & angled shock absorbers along rear axle
  for (const side of [-1, 1] as const) {
    const sy = side * (railCenterY + 0.95);
    const springL = 7.4;
    // Spring pack + clamps + end shackles
    strokePoly(ctx, [[rearX - springL, sy], [rearX + springL, sy]], '#0f172a', 1.45, deform);
    strokePoly(ctx, [[rearX - springL + 0.5, sy], [rearX + springL - 0.5, sy]], '#475569', 0.72, deform);
    // U-bolt mounting plate
    drawRoundedBox(ctx, rearX - 1.15, sy - 0.9, rearX + 1.15, sy + 0.9, 0.25, '#64748b', deform, '#0f172a', 0.35);
    // Spring eye bushings
    drawDeformedDot(ctx, rearX - springL, sy, 0.55, '#94a3b8', deform, '#0f172a', 0.3);
    drawDeformedDot(ctx, rearX + springL, sy, 0.55, '#94a3b8', deform, '#0f172a', 0.3);
    // Angled telescopic shock absorber
    strokePoly(ctx, [[rearX + 0.6, side * (railCenterY + 0.1)], [rearX + 4.4, side * (railCenterY - 1.35)]], '#0284c7', 0.75, deform);
    strokePoly(ctx, [[rearX + 0.6, side * (railCenterY + 0.1)], [rearX + 2.5, side * (railCenterY - 0.62)]], '#cbd5e1', 0.42, deform);
  }

  // --- D. TRANSMISSION, TRANSFER CASE (4x4) & MULTI-PIECE DRIVESHAFT ---
  const gboxX = Math.min(cabRearX + 2.8, frontX - 5.2);
  // Ribbed cast-aluminum 5-speed GAZelle gearbox
  drawRoundedBox(
    ctx,
    gboxX - 2.6,
    -1.65,
    gboxX + 2.8,
    1.65,
    0.55,
    '#64748b',
    deform,
    '#1e293b',
    0.45
  );
  for (let rx = gboxX - 1.8; rx <= gboxX + 1.8; rx += 1.15) {
    strokePoly(ctx, [[rx, -1.45], [rx, 1.45]], '#334155', 0.36, deform);
  }

  let shaftStartX = gboxX - 2.5;
  if (g.isAwd) {
    // 4x4 transfer case ("раздатка") with front prop shaft to front axle
    const tcaseX = gboxX - 6.0;
    drawRoundedBox(ctx, tcaseX - 1.9, -2.3, tcaseX + 1.9, 1.8, 0.55, '#475569', deform, '#0f172a', 0.45);
    strokePoly(ctx, [[gboxX - 2.4, 0], [tcaseX + 1.8, 0]], '#94a3b8', 1.05, deform);
    // Front driveshaft to front axle differential
    drawChromePipe(ctx, [[tcaseX + 1.4, -1.4], [frontX - 1.2, -1.1]], 0.8, deform, '#94a3b8');
    shaftStartX = tcaseX - 1.8;
  }

  // Main rear tubular driveshaft (2-piece with carrier bearing on long/XL/Fermer frames)
  const shaftSpan = shaftStartX - (rearX + 2.3);
  if (shaftSpan > 2.5) {
    drawChromePipe(ctx, [[shaftStartX, 0], [rearX + 2.3, 0]], 0.95, deform, '#94a3b8');
    // Universal joint yokes
    drawRoundedBox(ctx, shaftStartX - 0.8, -0.75, shaftStartX + 0.5, 0.75, 0.25, '#334155', deform, '#0f172a', 0.3);
    drawRoundedBox(ctx, rearX + 1.8, -0.75, rearX + 3.0, 0.75, 0.25, '#334155', deform, '#0f172a', 0.3);
    if (shaftSpan > 15) {
      const midShaftX = (shaftStartX + rearX + 2.3) * 0.5;
      // Carrier bearing cross-strap
      drawRoundedBox(ctx, midShaftX - 0.8, -1.5, midShaftX + 0.8, 1.5, 0.3, '#1e293b', deform, '#64748b', 0.35);
    }
  }

  // Tipper frame PTO & hydraulic cylinder cradle
  if (g.isTipperFrame) {
    const hoistX = (cabRearX + rearX) * 0.52;
    drawRoundedBox(ctx, hoistX - 2.4, -railCenterY + 0.7, hoistX + 2.4, railCenterY - 0.7, 0.4, '#27272a', deform, '#52525b', 0.42);
    drawDeformedDot(ctx, hoistX, 0, 1.65, '#f59e0b', deform, '#0f172a', 0.45);
    drawDeformedDot(ctx, hoistX, 0, 0.85, '#e2e8f0', deform, '#334155', 0.3);
  }

  // --- E. FUEL TANK(S) MOUNTED OUTSIDE FRAME RAILS ---
  const tankX2 = cabRearX - 1.4;
  const tankX1 = Math.max(rearX + 5.2, tankX2 - 8.4);
  const drawFuelTank = (side: -1 | 1) => {
    const ty1 = side < 0 ? -(railCenterY + 3.45) : railCenterY + 0.85;
    const ty2 = side < 0 ? -(railCenterY + 0.85) : railCenterY + 3.45;
    drawRoundedBox(
      ctx,
      tankX1,
      ty1,
      tankX2,
      ty2,
      0.7,
      createCylindricalGradient(ctx, ty1, ty2, '#334155', 0.24),
      deform,
      '#0f172a',
      0.48
    );
    // Steel mounting straps
    strokePoly(ctx, [[tankX1 + 1.8, ty1 - 0.1], [tankX1 + 1.8, ty2 + 0.1]], '#0f172a', 0.7, deform);
    strokePoly(ctx, [[tankX2 - 1.8, ty1 - 0.1], [tankX2 - 1.8, ty2 + 0.1]], '#0f172a', 0.7, deform);
    // Brass filler cap
    const capY = side < 0 ? ty1 + 0.75 : ty2 - 0.75;
    drawDeformedDot(ctx, tankX2 - 1.2, capY, 0.6, '#d97706', deform, '#0f172a', 0.32);
  };
  if (tankX2 - tankX1 > 3.5) {
    drawFuelTank(-1);
    if (g.frame.fuelTankCount >= 2) {
      drawFuelTank(1);
    }
  }

  // --- F. STAMPED C-CHANNEL LADDER FRAME RAILS & CROSSMEMBERS ---
  // Crossmembers
  const cmCount = Math.max(4, g.frame.crossmemberCount || 6);
  const cmSpan = cabRearX - railStartX;
  const visibleCmCount = Math.max(3, cmCount - 2);
  for (let i = 0; i <= visibleCmCount; i++) {
    const cx = railStartX + (i / visibleCmCount) * cmSpan;
    const isRearEnd = i === 0;
    const cmW = isRearEnd ? 1.55 : 1.05;
    drawRoundedBox(
      ctx,
      cx - cmW * 0.5,
      -railCenterY - 0.3,
      cx + cmW * 0.5,
      railCenterY + 0.3,
      0.2,
      isRearEnd ? '#1e293b' : '#242b38',
      deform,
      '#0b0f17',
      0.38
    );
    // Triangular corner gusset rivets
    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, cx, side * (railCenterY - 0.45), 0.25, '#94a3b8', deform);
    }
  }

  // Two main longitudinal C-channel frame rails
  for (const side of [-1, 1] as const) {
    const ry1 = side * railCenterY - railFlangeW * 0.5;
    const ry2 = side * railCenterY + railFlangeW * 0.5;
    drawRoundedBox(ctx, railStartX, ry1, railEndX, ry2, 0.25, railDark, deform, '#090d14', 0.45);
    // Top metallic highlight flange
    strokePoly(ctx, [[railStartX + 0.4, side * railCenterY], [cabRearX + 1.0, side * railCenterY]], railEdge, 0.48, deform);

    // XL frame reinforcement outer doubler plates
    if (g.frame.id === 'frm_gazelle_xl_4200') {
      drawRoundedBox(
        ctx,
        rearX + 1.0,
        ry1 - 0.22,
        cabRearX - 0.4,
        ry2 + 0.22,
        0.15,
        '#273040',
        deform,
        '#0f172a',
        0.35
      );
    }

    // Rivet rows visible on exposed rear frame rails
    for (let rx = railStartX + 1.6; rx < cabRearX - 0.8; rx += 3.2) {
      drawDeformedDot(ctx, rx, side * railCenterY, 0.24, '#64748b', deform);
    }
  }

  // --- G. BARE-FRAME REAR WHEEL MUDGUARDS, FLAPS, LICENSE PLATE & LIVE REAR LAMP BAR ---
  if (isBareFrame) {
    // Plastic arched rear wheel mudguards (крылья) + red/white mudflaps
    for (const side of [-1, 1] as const) {
      const guardY1 = side < 0 ? -(halfW - 0.35) : railCenterY + 1.05;
      const guardY2 = side < 0 ? -(railCenterY + 1.05) : halfW - 0.35;
      drawRoundedBox(
        ctx,
        rearX - 4.7,
        guardY1,
        rearX + 4.7,
        guardY2,
        0.95,
        '#111827',
        deform,
        '#334155',
        0.45
      );
      // Ribbed top reinforcement stripe on plastic wing
      strokePoly(ctx, [[rearX - 4.0, (guardY1 + guardY2) * 0.5], [rearX + 4.0, (guardY1 + guardY2) * 0.5]], '#1f2937', 0.7, deform);
      // Rear rubber mudflap behind wheel
      drawRoundedBox(
        ctx,
        rearX - 5.35,
        guardY1 + 0.3,
        rearX - 4.55,
        guardY2 - 0.3,
        0.2,
        '#090d14',
        deform,
        '#475569',
        0.3
      );
    }

    // Rear closing steel bumper bar / lamp carrier bracket
    const barX1 = -halfL + rc + 0.25;
    const barX2 = -halfL + rc + 1.75;
    drawRoundedBox(ctx, barX1, -(railCenterY + 4.2), barX2, railCenterY + 4.2, 0.35, '#1e293b', deform, '#090d14', 0.45);

    // Central steel tow loop & Russian rear license plate
    drawRoundedBox(ctx, barX1 - 0.3, -1.9, barX2 - 0.2, 1.9, 0.2, '#f8fafc', deform, '#0f172a', 0.35);
    strokePoly(ctx, [[barX1 + 0.2, -1.3], [barX1 + 0.2, 1.2]], '#0f172a', 0.4, deform);
    drawRoundedBox(ctx, barX1 - 0.55, -0.5, barX1 + 0.2, 0.5, 0.2, '#475569', deform, '#0f172a', 0.35);

    // Integrated live GAZelle multi-chamber rear taillights on frame brackets
    for (const side of [-1, 1] as const) {
      const ly1 = side < 0 ? -(railCenterY + 4.05) : railCenterY + 0.95;
      const ly2 = side < 0 ? -(railCenterY + 0.95) : railCenterY + 4.05;
      drawIntegratedTaillight(
        ctx,
        barX1 - 0.15,
        ly1,
        barX2 - 0.1,
        ly2,
        side,
        optics.positionOn,
        optics.braking,
        optics.reversing,
        side < 0 ? optics.leftTurn : optics.rightTurn,
        optics.rearFogOn,
        side < 0 ? optics.leftTailBroken : optics.rightTailBroken,
        deform
      );
    }
  }
}

// ============================================================================
// 3. CAB LOWER SHELL, INTEGRATED FRONT BUMPER, GRILLE & HEADLIGHTS (ON MODEL)
// ============================================================================

function getGazelleCabShellColor(car: Vehicle, _g: GazelleResolved): string {
  return car.color || '#f1f5f9';
}

function renderGazelleCabLower(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, deform } = vCtx;
  const cabRearX = cabinX - cabinL * 0.5 - 0.35;
  const rearEndX = -halfL + rc + 0.45;
  const noseX = halfL - fc - 0.95;
  const cabColor = getGazelleCabShellColor(car, g);
  const bodyGrad = createBodyMetallicGradient(ctx, halfW, cabColor);
  const { rearAxlesX } = getTruckFrameAxlePositions(g.frame, halfL, g.platform);
  const rearAxleX = rearAxlesX[0];

  // --- A. FRONT CAB & SEMI-BONNET BODY SHELL (OR SEAMLESS ЦМФ MONOCOQUE BODY) ---
  const cabHW = halfW - 0.35;
  const frontShoulderX = noseX - (g.isNewBusiness ? 3.2 : 1.8);
  const noseCornerY = g.isNewBusiness ? cabHW * 0.72 : cabHW * 0.84;
  const shellBackX = g.isIntegral ? rearEndX : cabRearX;

  const cabPoly: Pt[] = g.isIntegral
    ? [
        [noseX, 0],
        [noseX - (g.isNewBusiness ? 0.55 : 0.15), noseCornerY],
        [frontShoulderX, cabHW],
        [rearEndX + 0.75, cabHW],
        [rearEndX, cabHW * 0.86],
        [rearEndX, -cabHW * 0.86],
        [rearEndX + 0.75, -cabHW],
        [frontShoulderX, -cabHW],
        [noseX - (g.isNewBusiness ? 0.55 : 0.15), -noseCornerY],
      ]
    : [
        [noseX, 0],
        [noseX - (g.isNewBusiness ? 0.55 : 0.15), noseCornerY],
        [frontShoulderX, cabHW],
        [cabRearX + 0.9, cabHW],
        [cabRearX, cabHW - 0.7],
        [cabRearX, -(cabHW - 0.7)],
        [cabRearX + 0.9, -cabHW],
        [frontShoulderX, -cabHW],
        [noseX - (g.isNewBusiness ? 0.55 : 0.15), -noseCornerY],
      ];

  // Subtle ambient shadow under shell onto frame
  drawBoxShadow(ctx, shellBackX, -cabHW, noseX, cabHW, 1.5, -0.6, 0.7, 0.32, deform);

  // Main metallic painted shell
  fillPoly(ctx, cabPoly, bodyGrad, deform, shadePaint(cabColor, -0.45), 0.72);

  // Subtle side door/fender shoulder highlight line, wheel arches, moldings & integral livery
  const archX = halfL - 10.6;
  const moldingStartX = g.isIntegral ? rearEndX + 1.2 : cabRearX + 1.2;

  for (const side of [-1, 1] as const) {
    strokePoly(
      ctx,
      [
        [moldingStartX, side * (cabHW - 0.75)],
        [frontShoulderX - 0.3, side * (cabHW - 0.75)],
      ],
      'rgba(255,255,255,0.22)',
      0.48,
      deform
    );
    // Front wheel arch lip crease
    strokePoly(
      ctx,
      [
        [archX - 3.9, side * (cabHW - 0.12)],
        [archX - 2.6, side * (cabHW - 1.05)],
        [archX + 2.6, side * (cabHW - 1.05)],
        [archX + 3.9, side * (cabHW - 0.12)],
      ],
      shadePaint(cabColor, -0.35),
      0.55,
      deform
    );
    // Rear wheel arch crease on integral ЦМФ bodies
    if (g.isIntegral) {
      strokePoly(
        ctx,
        [
          [rearAxleX - 4.3, side * (cabHW - 0.12)],
          [rearAxleX - 2.8, side * (cabHW - 1.1)],
          [rearAxleX + 2.8, side * (cabHW - 1.1)],
          [rearAxleX + 4.3, side * (cabHW - 0.12)],
        ],
        shadePaint(cabColor, -0.35),
        0.55,
        deform
      );
    }

    // Door / flank rub-strip molding
    if (g.isIntegral) {
      // Split around rear arch cleanly
      strokePoly(
        ctx,
        [
          [rearEndX + 1.0, side * (cabHW - 0.18)],
          [rearAxleX - 4.6, side * (cabHW - 0.18)],
        ],
        '#1e293b',
        0.65,
        deform
      );
      strokePoly(
        ctx,
        [
          [rearAxleX + 4.6, side * (cabHW - 0.18)],
          [archX - 4.3, side * (cabHW - 0.18)],
        ],
        '#1e293b',
        0.7,
        deform
      );

      // Variant-specific full-flank trim along ЦМФ lower waist (preserves vehicle paint color)
      const stripeY = side * (cabHW - 0.55);
      if (g.walkableKind === 'passenger') {
        strokePoly(ctx, [[rearEndX + 1.1, stripeY], [cabRearX + 2.0, stripeY]], '#0284c7', 0.68, deform);
      } else if (g.walkableKind === 'cargo_cmf') {
        // Stamped protective black rubber body-side molding on cargo van
        strokePoly(ctx, [[rearEndX + 1.4, stripeY], [cabRearX + 1.5, stripeY]], 'rgba(15,23,42,0.52)', 0.55, deform);
      } else if (g.walkableKind === 'armored_incass') {
        // Heavy bolted ballistic skirt rail along lower flank
        strokePoly(ctx, [[rearEndX + 1.0, stripeY], [frontShoulderX - 1.2, stripeY]], '#1e293b', 0.85, deform);
      }
    } else {
      strokePoly(
        ctx,
        [
          [cabRearX + 1.2, side * (cabHW - 0.18)],
          [archX - 4.3, side * (cabHW - 0.18)],
        ],
        '#1e293b',
        0.7,
        deform
      );
    }
  }

  // Sliding boarding door threshold & step pocket on right side (+Y) for integral bodies
  if (g.isIntegral && g.layout) {
    const dx = g.layout.doorSlideX;
    const dh = g.layout.doorSlideHalf;
    drawRoundedBox(
      ctx,
      dx - dh,
      cabHW - 1.0,
      dx + dh,
      cabHW + 0.1,
      0.22,
      '#1e293b',
      deform,
      '#0f172a',
      0.35
    );
    drawRoundedBox(
      ctx,
      dx - dh + 0.35,
      cabHW - 0.7,
      dx + dh - 0.35,
      cabHW - 0.1,
      0.14,
      g.walkableKind === 'passenger' ? '#eab308' : '#94a3b8',
      deform
    );
    // Integrated rear step bumper & live GAZelle taillight blocks
    drawBodyRearLightsAndBumper(ctx, rearEndX + 0.15, cabHW, optics, deform);
  }

  // --- B. MODEL-INTEGRATED FRONT BUMPER, GRILLE & HEADLIGHTS ---
  if (!g.isNewBusiness) {
    // =========================================================================
    // GAZELLE OLD TYPE (ГАЗ-3302 Старый тип):
    // Angular matte-black separate bumper with footstep, slat grille,
    // classic rectangular fluted block headlights + separate amber turn corners
    // =========================================================================
    const bmpX1 = noseX - 0.75;
    const bmpX2 = halfL - fc + 0.55;
    const bmpHW = cabHW + 0.25;

    // Separate protruding matte-black thermoplastic bumper with chamfered ends
    const oldBumperPoly: Pt[] = [
      [bmpX2, -bmpHW * 0.78],
      [bmpX2 - 0.35, -bmpHW],
      [bmpX1 - 0.65, -bmpHW],
      [bmpX1, -bmpHW * 0.85],
      [bmpX1, bmpHW * 0.85],
      [bmpX1 - 0.65, bmpHW],
      [bmpX2 - 0.35, bmpHW],
      [bmpX2, bmpHW * 0.78],
    ];
    fillPoly(ctx, oldBumperPoly, '#1a202c', deform, '#090d14', 0.55);

    // Molded bumper top ribs & central footstep recess (ступенька)
    strokePoly(ctx, [[bmpX2 - 0.45, -bmpHW * 0.76], [bmpX2 - 0.45, bmpHW * 0.76]], '#334155', 0.45, deform);
    drawRoundedBox(ctx, bmpX1 + 0.25, -3.0, bmpX2 - 0.2, 3.0, 0.25, '#0f172a', deform, '#334155', 0.35);
    // License plate on bumper front edge
    drawRoundedBox(ctx, bmpX2 - 0.35, -2.05, bmpX2 + 0.12, 2.05, 0.15, '#f8fafc', deform, '#0f172a', 0.3);
    // Two classic vertical rubber bumperettes
    drawRoundedBox(ctx, bmpX1 + 0.2, -3.65, bmpX2 - 0.1, -3.05, 0.18, '#111827', deform, '#475569', 0.28);
    drawRoundedBox(ctx, bmpX1 + 0.2, 3.05, bmpX2 - 0.1, 3.65, 0.18, '#111827', deform, '#475569', 0.28);
    // Exposed steel front tow eye on right side
    drawDeformedDot(ctx, bmpX2 + 0.15, 4.3, 0.45, '#475569', deform, '#0f172a', 0.3);

    // Classic horizontal-slat black plastic radiator grille behind bumper
    const grX1 = noseX - 1.55;
    const grX2 = noseX - 0.25;
    drawRoundedBox(ctx, grX1, -5.2, grX2, 5.2, 0.35, '#0c111b', deform, '#334155', 0.4);
    for (let gy = -4.3; gy <= 4.35; gy += 1.45) {
      strokePoly(ctx, [[grX1 + 0.25, gy], [grX2 - 0.2, gy]], '#1e293b', 0.42, deform);
    }
    // Classic central GAZ crest badge (silver ring + red shield)
    drawRoundedBox(ctx, grX1 + 0.2, -1.05, grX2 - 0.1, 1.05, 0.3, '#cbd5e1', deform, '#0f172a', 0.3);
    drawDeformedDot(ctx, (grX1 + grX2) * 0.5, 0, 0.52, '#b91c1c', deform);

    // Classic rectangular glass block headlights + separate outboard amber turn signals
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? optics.leftHeadBroken : optics.rightHeadBroken;
      const turnInt = side < 0 ? optics.leftTurn : optics.rightTurn;
      const hlX1 = noseX - 2.15;
      const hlX2 = noseX - 0.15;
      const innerY = side * 5.25;
      const midY = side * 8.15;
      const outerY = side * (cabHW - 0.35);

      const yMinMain = Math.min(innerY, midY);
      const yMaxMain = Math.max(innerY, midY);
      const yMinTurn = Math.min(midY, outerY);
      const yMaxTurn = Math.max(midY, outerY);

      if (broken) {
        drawRoundedBox(ctx, hlX1, yMinMain, hlX2, yMaxMain, 0.3, '#0f172a', deform, '#020617', 0.4);
        strokePoly(ctx, [[hlX1 + 0.25, yMinMain + 0.25], [hlX2 - 0.25, yMaxMain - 0.25]], '#94a3b8', 0.32, deform);
      } else {
        // Chrome bezel + fluted rectangular glass headlamp
        drawRoundedBox(ctx, hlX1, yMinMain, hlX2, yMaxMain, 0.35, '#1e293b', deform, '#475569', 0.38);
        const lampFill = optics.headlightsOn
          ? (optics.highBeam ? '#ffffff' : '#fef3c7')
          : (optics.positionOn ? '#fde68a' : '#cbd5e1');
        drawRoundedBox(ctx, hlX1 + 0.22, yMinMain + 0.22, hlX2 - 0.14, yMaxMain - 0.22, 0.22, lampFill, deform);
        // Classic vertical glass fluting striations
        for (let fy = yMinMain + 0.65; fy < yMaxMain - 0.45; fy += 0.62) {
          strokePoly(ctx, [[hlX1 + 0.32, fy], [hlX2 - 0.22, fy]], 'rgba(15,23,42,0.18)', 0.22, deform);
        }
        // Bright halogen core glow when lit
        if (optics.headlightsOn) {
          drawDeformedDot(ctx, (hlX1 + hlX2) * 0.5 + 0.25, (yMinMain + yMaxMain) * 0.5, 0.85, '#ffffff', deform);
        }
      }

      // Separate outboard amber corner turn signal lamp (classic old GAZelle feature)
      const turnFill = turnInt > 0.08
        ? `rgba(251,191,36,${(0.60 + 0.40 * turnInt).toFixed(2)})`
        : '#c2410c';
      drawRoundedBox(
        ctx,
        hlX1 - 0.45,
        yMinTurn,
        hlX2 - 0.25,
        yMaxTurn,
        0.4,
        broken ? '#111827' : turnFill,
        deform,
        '#1e293b',
        0.35
      );
      if (turnInt > 0.12 && !broken) {
        drawDeformedDot(ctx, (hlX1 + hlX2) * 0.5 - 0.2, (yMinTurn + yMaxTurn) * 0.5, 0.6, '#fef9c3', deform);
      }

      // Classic rectangular amber fender side repeater
      const repX = halfL - 14.3;
      drawRoundedBox(
        ctx,
        repX - 0.6,
        side * (cabHW - 0.35) - 0.28,
        repX + 0.6,
        side * (cabHW - 0.35) + 0.28,
        0.18,
        turnInt > 0.08 ? '#fbbf24' : '#b45309',
        deform,
        '#0f172a',
        0.25
      );

      // Underslung rectangular auxiliary fog lamps on bumper when active
      const fogY = side * 5.9;
      drawRoundedBox(
        ctx,
        bmpX1 + 0.35,
        fogY - 0.95,
        bmpX2 - 0.15,
        fogY + 0.95,
        0.22,
        optics.frontFogOn ? '#fef08a' : '#334155',
        deform,
        '#0f172a',
        0.3
      );
    }
  } else {
    // =========================================================================
    // GAZELLE BUSINESS NEW TYPE (ГАЗель Бизнес Новый тип — Рестайлинг):
    // Iconic integrated one-piece wrap-around bumper-grille fascia,
    // twin silver grille bars + GAZ deer emblem, round recessed bumper fogs,
    // large swept-back clear-lens teardrop headlights with DRL brow & turn corner
    // =========================================================================
    const bmpX1 = noseX - 1.35;
    const bmpX2 = halfL - fc + 0.72;
    const bmpHW = cabHW + 0.28;

    // One-piece sculpted matte graphite Business bumper-grille molding
    const bizBumperPoly: Pt[] = [
      [bmpX2 + 0.15, 0],
      [bmpX2 - 0.05, bmpHW * 0.58],
      [bmpX2 - 0.65, bmpHW * 0.88],
      [bmpX1 - 0.55, bmpHW],
      [bmpX1 - 1.0, bmpHW * 0.92],
      [bmpX1 + 0.25, bmpHW * 0.52],
      [bmpX1 + 0.45, 0],
      [bmpX1 + 0.25, -bmpHW * 0.52],
      [bmpX1 - 1.0, -bmpHW * 0.92],
      [bmpX1 - 0.55, -bmpHW],
      [bmpX2 - 0.65, -bmpHW * 0.88],
      [bmpX2 - 0.05, -bmpHW * 0.58],
    ];
    const bmpGrad = createCylindricalGradient(ctx, -bmpHW, bmpHW, '#272f3d', 0.22);
    fillPoly(ctx, bizBumperPoly, bmpGrad, deform, '#090d14', 0.58);

    // Lower trapezoidal honeycomb air intake dam
    const lowerIntake: Pt[] = [
      [bmpX2 - 0.22, -4.6],
      [bmpX2 - 0.22, 4.6],
      [bmpX2 - 0.88, 3.8],
      [bmpX2 - 0.88, -3.8],
    ];
    fillPoly(ctx, lowerIntake, '#090d16', deform, '#334155', 0.32);

    // Upper iconic Business trapezoidal grille pocket with twin brushed silver bars
    const upperGrille: Pt[] = [
      [bmpX1 + 0.4, -5.0],
      [bmpX2 - 0.85, -4.4],
      [bmpX2 - 0.85, 4.4],
      [bmpX1 + 0.4, 5.0],
    ];
    fillPoly(ctx, upperGrille, '#0b1019', deform, '#475569', 0.36);

    // Twin silver horizontal grille bars (signature GAZelle Business face)
    strokePoly(ctx, [[bmpX1 + 0.72, -4.5], [bmpX1 + 0.72, 4.5]], '#cbd5e1', 0.45, deform);
    strokePoly(ctx, [[bmpX2 - 1.15, -4.15], [bmpX2 - 1.15, 4.15]], '#94a3b8', 0.42, deform);

    // Chrome-ringed GAZ deer emblem medallion on upper center grille
    const embX = (bmpX1 + 0.4 + bmpX2 - 0.85) * 0.5;
    drawRoundedBox(ctx, embX - 0.45, -1.15, embX + 0.45, 1.15, 0.35, '#e2e8f0', deform, '#1e293b', 0.32);
    drawDeformedDot(ctx, embX, 0, 0.48, '#dc2626', deform);

    // Front license plate mounted cleanly on central Business bumper bar
    drawRoundedBox(ctx, bmpX2 - 0.38, -2.05, bmpX2 + 0.14, 2.05, 0.15, '#f8fafc', deform, '#0f172a', 0.3);

    // Round recessed bumper fog lights + swept-back teardrop Business headlights
    for (const side of [-1, 1] as const) {
      const broken = side < 0 ? optics.leftHeadBroken : optics.rightHeadBroken;
      const turnInt = side < 0 ? optics.leftTurn : optics.rightTurn;

      // Round recessed fog light in Business bumper corner
      const fogX = bmpX2 - 0.55;
      const fogY = side * 6.55;
      drawDeformedDot(ctx, fogX, fogY, 0.92, '#0f172a', deform, '#64748b', 0.32);
      drawDeformedDot(
        ctx,
        fogX + 0.08,
        fogY,
        0.65,
        optics.frontFogOn ? '#fef9c3' : '#94a3b8',
        deform
      );

      // Swept-back teardrop clear-lens Business headlight polygon
      const hlPts: Pt[] = [
        [noseX - 0.1, side * 5.0],
        [noseX - 0.55, side * 8.3],
        [noseX - 1.85, side * (cabHW - 0.25)],
        [noseX - 3.35, side * (cabHW - 0.55)],
        [noseX - 2.35, side * 5.4],
      ];

      if (broken) {
        fillPoly(ctx, hlPts, '#0f172a', deform, '#020617', 0.42);
        strokePoly(ctx, [[noseX - 2.6, side * 6.0], [noseX - 0.6, side * 9.0]], '#94a3b8', 0.32, deform);
      } else {
        // Dark polycarbonate housing + crystal clear outer lens
        fillPoly(ctx, hlPts, '#111827', deform, '#475569', 0.42);
        const lensPts: Pt[] = [
          [noseX - 0.28, side * 5.35],
          [noseX - 0.68, side * 8.15],
          [noseX - 1.75, side * (cabHW - 0.55)],
          [noseX - 2.95, side * (cabHW - 0.85)],
          [noseX - 2.12, side * 5.65],
        ];
        const lensFill = optics.headlightsOn
          ? (optics.highBeam ? '#ffffff' : '#fef9c3')
          : 'rgba(226,232,240,0.82)';
        fillPoly(ctx, lensPts, lensFill, deform);

        // Dual chrome parabolic reflector bowls (inner high-beam + outer low-beam)
        drawDeformedDot(
          ctx,
          noseX - 1.15,
          side * 6.45,
          0.78,
          optics.highBeam ? '#ffffff' : (optics.headlightsOn ? '#fef08a' : '#94a3b8'),
          deform,
          '#334155',
          0.25
        );
        drawDeformedDot(
          ctx,
          noseX - 1.45,
          side * 8.05,
          0.88,
          optics.headlightsOn ? '#ffffff' : '#cbd5e1',
          deform,
          '#334155',
          0.25
        );

        // Swept DRL / position light eyebrow along front edge of headlight
        const browColor = optics.headlightsOn || optics.positionOn || optics.ignitionOn
          ? '#e0f2fe'
          : 'rgba(148,163,184,0.45)';
        strokePoly(
          ctx,
          [
            [noseX - 0.32, side * 5.45],
            [noseX - 0.72, side * 8.2],
            [noseX - 1.72, side * (cabHW - 0.65)],
          ],
          browColor,
          0.48,
          deform
        );

        // Swept outer corner turn indicator chamber
        const turnPts: Pt[] = [
          [noseX - 1.65, side * (cabHW - 1.55)],
          [noseX - 1.88, side * (cabHW - 0.55)],
          [noseX - 2.95, side * (cabHW - 0.82)],
          [noseX - 2.62, side * (cabHW - 1.65)],
        ];
        fillPoly(
          ctx,
          turnPts,
          turnInt > 0.08
            ? `rgba(251,191,36,${(0.60 + 0.40 * turnInt).toFixed(2)})`
            : 'rgba(217,119,6,0.55)',
          deform
        );
      }
    }
  }

}

function renderGazelleSaloonCutawayFloorAndFurniture(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  const layout = g.layout;
  if (!layout) return;
  const { ctx, car, halfL, halfW, deform } = vCtx;

  const isPass = layout.kind === 'passenger';
  const isCargo = layout.kind === 'cargo_cmf';
  const isArmored = layout.kind === 'armored_incass';

  if (layout.isIntegral) {
    const cabHW = halfW - 0.35;
    const floorX1 = layout.salRearX;
    const floorX2 = layout.cabFrontX - 1.1;
    const floorHW = cabHW - 0.95;

    // 1. Continuous Interior Floor Deck
    const floorFill = isPass ? '#1b2432' : isArmored ? '#1e293b' : '#2b303a';
    drawRoundedBox(ctx, floorX1, -floorHW, floorX2, floorHW, 0.55, floorFill, deform, '#334155', 0.45);

    if (isPass) {
      // Ribbed dark gray transit flooring + aluminum seat rails + broad central aisle runner
      for (let rx = floorX1 + 2.2; rx < layout.partitionX - 0.6; rx += 3.2) {
        strokePoly(ctx, [[rx, -floorHW + 0.4], [rx, floorHW - 0.4]], 'rgba(148,163,184,0.10)', 0.32, deform);
      }
      for (const ry of [-8.9, -4.1, 4.1, 8.9]) {
        strokePoly(ctx, [[layout.rearBenchX + 2.8, ry], [layout.partitionX - 0.6, ry]], 'rgba(148,163,184,0.28)', 0.36, deform);
      }
      drawRoundedBox(
        ctx,
        layout.rearBenchX + 2.5,
        -3.7,
        layout.partitionX - 0.3,
        3.7,
        0.25,
        '#253143',
        deform
      );
      // Rear wheel arch boxes inside saloon
      const rearWheelX = -halfL + 14.5;
      for (const side of [-1, 1] as const) {
        const y1 = side < 0 ? -floorHW : floorHW - 2.6;
        const y2 = side < 0 ? -floorHW + 2.6 : floorHW;
        drawRoundedBox(ctx, rearWheelX - 3.8, y1, rearWheelX + 3.8, y2, 0.35, '#111827', deform, '#334155', 0.32);
      }
    } else if (isCargo) {
      // Heavy ribbed birch-plywood & galvanized cargo van floor (NO passenger seats)
      drawRoundedBox(ctx, floorX1 + 0.3, -floorHW + 0.3, layout.partitionX - 0.4, floorHW - 0.3, 0.25, '#3b3329', deform, '#1e293b', 0.35);
      for (let ry = -floorHW + 1.4; ry <= floorHW - 1.4; ry += 2.2) {
        strokePoly(ctx, [[floorX1 + 0.8, ry], [layout.partitionX - 0.8, ry]], 'rgba(15,23,42,0.34)', 0.36, deform);
      }
      for (let rx = floorX1 + 3.0; rx < layout.partitionX - 1.0; rx += 5.5) {
        strokePoly(ctx, [[rx, -floorHW + 0.6], [rx, floorHW - 0.6]], 'rgba(148,163,184,0.16)', 0.3, deform);
      }
      // Steel rear wheel arch boxes inside cargo bay
      const rearWheelX = -halfL + 14.5;
      for (const side of [-1, 1] as const) {
        const y1 = side < 0 ? -floorHW : floorHW - 2.8;
        const y2 = side < 0 ? -floorHW + 2.8 : floorHW;
        drawRoundedBox(ctx, rearWheelX - 4.0, y1, rearWheelX + 4.0, y2, 0.35, '#334155', deform, '#0f172a', 0.4);
      }
      // Floor cargo lashing D-rings along both walls
      for (const lx of [floorX1 + 2.6, (floorX1 + layout.partitionX) * 0.5, layout.partitionX - 2.6]) {
        drawDeformedDot(ctx, lx, -floorHW + 1.2, 0.42, '#cbd5e1', deform, '#0f172a', 0.22);
        drawDeformedDot(ctx, lx, floorHW - 1.2, 0.42, '#cbd5e1', deform, '#0f172a', 0.22);
      }
    } else if (isArmored) {
      // Heavy ballistic diamond treadplate steel floor in armored vault
      drawTreadplateSurface(ctx, floorX1 + 0.4, -floorHW + 0.4, layout.partitionX - 0.4, floorHW - 0.4, '#273449', deform, 2.4);
      // Reinforced steel rear wheel arch housings
      const rearWheelX = -halfL + 14.5;
      for (const side of [-1, 1] as const) {
        const y1 = side < 0 ? -floorHW : floorHW - 2.9;
        const y2 = side < 0 ? -floorHW + 2.9 : floorHW;
        drawRoundedBox(ctx, rearWheelX - 4.0, y1, rearWheelX + 4.0, y2, 0.3, '#0f172a', deform, '#475569', 0.45);
      }
    }

    // Yellow high-visibility anti-slip safety step at widened sliding door threshold
    const stepX1 = layout.doorSlideX - layout.doorSlideHalf + 0.15;
    const stepX2 = layout.doorSlideX + layout.doorSlideHalf - 0.15;
    drawRoundedBox(
      ctx,
      stepX1,
      floorHW - 1.55,
      stepX2,
      floorHW + 0.15,
      0.16,
      '#0b111c',
      deform,
      '#334155',
      0.32
    );
    drawRoundedBox(
      ctx,
      stepX1 + 0.15,
      floorHW - 1.55,
      stepX2 - 0.15,
      floorHW - 0.92,
      0.12,
      '#eab308',
      deform,
      '#713f12',
      0.22
    );
    // Rear loading / boarding threshold plate across twin rear doors
    drawRoundedBox(
      ctx,
      floorX1 - 0.35,
      -5.2,
      floorX1 + 0.95,
      5.2,
      0.16,
      isPass ? '#475569' : '#eab308',
      deform,
      '#0f172a',
      0.25
    );

    // 2. Cockpit Dashboard, Illuminated Cluster, Live Steering Wheel & Driver/Passenger Seats
    const dashX = layout.cabFrontX - 1.5;
    drawRoundedBox(ctx, layout.partitionX + 0.4, -floorHW + 0.25, dashX - 1.1, floorHW - 0.25, 0.3, '#0f172a', deform, '#1e293b', 0.28);
    drawRoundedBox(ctx, dashX - 1.4, -floorHW + 0.2, dashX + 0.75, floorHW - 0.2, 0.35, '#0f172a', deform, '#334155', 0.35);

    // Driver illuminated binnacle & center console tray
    const drvY = -5.3;
    drawRoundedBox(ctx, dashX - 1.25, drvY - 1.85, dashX - 0.15, drvY + 1.85, 0.22, '#020617', deform, '#475569', 0.24);
    drawDeformedDot(ctx, dashX - 0.7, drvY - 0.75, 0.38, optics.ignitionOn ? '#38bdf8' : '#1e293b', deform);
    drawDeformedDot(ctx, dashX - 0.7, drvY + 0.75, 0.38, optics.ignitionOn ? '#22c55e' : '#1e293b', deform);
    drawRoundedBox(ctx, dashX - 1.25, -1.25, dashX - 0.25, 1.25, 0.2, '#1e293b', deform, '#475569', 0.22);

    // Pedals on driver footwell
    for (const py of [drvY - 1.2, drvY, drvY + 1.2]) {
      drawRoundedBox(ctx, dashX - 2.3, py - 0.32, dashX - 1.55, py + 0.32, 0.1, '#334155', deform);
    }

    // Live rotating 3-spoke steering wheel
    const swX = dashX - 1.65;
    const swR = 1.75;
    const swPts: Pt[] = [];
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      swPts.push([swX + Math.cos(a) * swR, drvY + Math.sin(a) * swR]);
    }
    strokePoly(ctx, swPts, '#090d16', 0.85, deform, true);
    strokePoly(ctx, swPts, '#475569', 0.42, deform, true);
    const wRot = (car.steerAngle || 0) * 2.2;
    for (const baseA of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
      const a = baseA + wRot;
      strokePoly(ctx, [[swX, drvY], [swX + Math.cos(a) * (swR - 0.2), drvY + Math.sin(a) * (swR - 0.2)]], '#1e293b', 0.48, deform);
    }
    drawDeformedDot(ctx, swX, drvY, 0.55, '#0f172a', deform, '#64748b', 0.22);

    // Gearstick & handbrake between front seats
    drawRoundedBox(ctx, layout.cockpitSeatX + 1.7, -1.35, layout.cockpitSeatX + 3.0, 0.2, 0.3, '#1e293b', deform, '#475569', 0.2);
    drawDeformedDot(ctx, layout.cockpitSeatX + 2.35, -0.58, 0.45, '#090d16', deform, '#cbd5e1', 0.22);
    drawRoundedBox(ctx, layout.cockpitSeatX - 0.4, -0.95, layout.cockpitSeatX + 1.2, -0.25, 0.14, '#1e293b', deform, '#64748b', 0.2);

    for (const sy of [-5.3, 5.3]) {
      const sx = layout.cockpitSeatX;
      drawBoxShadow(ctx, sx - 2.35, sy - 2.35, sx + 2.35, sy + 2.35, 0.45, -0.25, 0.28, 0.24, deform);
      drawRoundedBox(ctx, sx - 2.35, sy - 2.35, sx + 2.35, sy + 2.35, 0.45, '#1e293b', deform, '#090d16', 0.35);
      drawRoundedBox(ctx, sx - 1.35, sy - 2.05, sx + 2.1, sy + 2.05, 0.32, '#334155', deform);
      drawRoundedBox(ctx, sx - 2.25, sy - 1.95, sx - 0.95, sy + 1.95, 0.28, '#475569', deform);
      drawRoundedBox(ctx, sx - 2.15, sy - 0.95, sx - 1.2, sy + 0.95, 0.22, '#0f172a', deform);
    }

    // 3. Cab-to-Saloon Bulkhead Partition (right-hand walkway open to match physics wall)
    const partX = layout.partitionX;
    const partFill = isArmored ? '#0f172a' : '#334155';
    drawRoundedBox(ctx, partX - 0.5, -floorHW, partX + 0.5, 1.2, 0.18, partFill, deform, '#090d16', 0.4);
    if (isPass) {
      strokePoly(ctx, [[partX, -floorHW + 0.8], [partX, 0.6]], '#7dd3fc', 0.38, deform);
    } else if (isCargo) {
      // Steel bulkhead with small mesh cargo observation slot
      strokePoly(ctx, [[partX, -4.2], [partX, -0.5]], '#64748b', 0.42, deform);
    } else if (isArmored) {
      // Thick ballistic steel bulkhead with armored lock bolt
      strokePoly(ctx, [[partX, -floorHW + 0.6], [partX, 0.8]], '#475569', 0.6, deform);
      drawDeformedDot(ctx, partX, 0.8, 0.4, '#cbd5e1', deform);
    }
    drawRoundedBox(ctx, partX - 0.4, floorHW - 1.1, partX + 0.4, floorHW, 0.14, partFill, deform, '#090d16', 0.3);
  }

  // 4. Saloon Furniture (aligned 1:1 with getGazelleInteriorLayout)
  if (isPass) {
    const drawTransitSeat = (sx: number, sy: number, hasGrab = true) => {
      drawBoxShadow(ctx, sx - 2.35, sy - 2.35, sx + 2.35, sy + 2.35, 0.45, -0.24, 0.26, 0.24, deform);
      drawRoundedBox(ctx, sx - 2.35, sy - 2.35, sx + 2.35, sy + 2.35, 0.45, '#0f172a', deform, '#334155', 0.32);
      drawRoundedBox(ctx, sx - 1.35, sy - 2.05, sx + 2.15, sy + 2.05, 0.32, '#0369a1', deform);
      drawRoundedBox(ctx, sx - 0.85, sy - 1.3, sx + 1.65, sy + 1.3, 0.22, '#38bdf8', deform);
      drawRoundedBox(ctx, sx - 0.85, sy - 1.1, sx + 1.5, sy + 1.1, 0.2, '#0284c7', deform);
      drawRoundedBox(ctx, sx - 2.25, sy - 1.95, sx - 1.0, sy + 1.95, 0.26, '#1e293b', deform);
      drawRoundedBox(ctx, sx - 2.15, sy - 0.95, sx - 1.25, sy + 0.95, 0.2, '#0c4a6e', deform);
      if (hasGrab) {
        strokePoly(ctx, [[sx - 2.05, sy - 1.75], [sx - 2.05, sy + 1.75]], '#ca8a04', 0.72, deform);
        strokePoly(ctx, [[sx - 2.05, sy - 1.7], [sx - 2.05, sy + 1.7]], '#facc15', 0.4, deform);
      }
    };
    for (const sx of layout.passengerLeftXs) {
      drawTransitSeat(sx, -6.5, true);
    }
    for (const sx of layout.passengerRightXs) {
      drawTransitSeat(sx, 6.5, true);
    }
    for (const ry of layout.rearSeatYs) {
      drawTransitSeat(layout.rearBenchX, ry, false);
    }

    // Entry stanchion pole, NFC fare validator & ОП-5 fire extinguisher
    const floorHW = halfW - 1.3;
    const poleX = layout.doorSlideX - layout.doorSlideHalf + 0.65;
    const valX = layout.doorSlideX + layout.doorSlideHalf - 0.75;
    drawDeformedDot(ctx, poleX, floorHW - 2.0, 0.46, '#eab308', deform, '#713f12', 0.22);
    drawRoundedBox(ctx, valX - 0.5, floorHW - 2.3, valX + 0.5, floorHW - 1.3, 0.2, '#0284c7', deform, '#0f172a', 0.25);
    drawDeformedDot(ctx, valX, floorHW - 1.8, 0.22, optics.ignitionOn ? '#22c55e' : '#78350f', deform);
    drawDeformedDot(ctx, layout.partitionX - 0.9, -floorHW + 1.1, 0.65, '#dc2626', deform, '#7f1d1d', 0.28);
    return;
  }

  if (isArmored) {
    // Escort armored seat near front-left bulkhead
    const ex = layout.escortSeatX;
    const ey = layout.escortSeatY;
    drawBoxShadow(ctx, ex - 2.2, ey - 2.2, ex + 2.2, ey + 2.2, 0.42, -0.22, 0.24, 0.24, deform);
    drawRoundedBox(ctx, ex - 2.2, ey - 2.2, ex + 2.2, ey + 2.2, 0.42, '#0f172a', deform, '#475569', 0.35);
    drawRoundedBox(ctx, ex - 1.2, ey - 1.9, ex + 2.0, ey + 1.9, 0.3, '#1e293b', deform);
    drawRoundedBox(ctx, ex - 2.1, ey - 1.8, ex - 0.9, ey + 1.8, 0.25, '#334155', deform);

    // Heavy bolted cash vault safe & sealed collector cash cassettes along rear-left wall
    const safeX1 = layout.salRearX + 1.2;
    const safeX2 = safeX1 + 7.2;
    const safeY1 = -(halfW - 1.8);
    const safeY2 = safeY1 + 5.2;
    drawBoxShadow(ctx, safeX1, safeY1, safeX2, safeY2, 0.4, -0.3, 0.35, 0.28, deform);
    drawRoundedBox(ctx, safeX1, safeY1, safeX2, safeY2, 0.35, '#1e293b', deform, '#090d16', 0.55);
    drawRoundedBox(ctx, safeX1 + 0.6, safeY1 + 0.6, safeX2 - 0.6, safeY2 - 0.6, 0.2, '#334155', deform, '#64748b', 0.32);
    // Steel vault combination dial & locking wheel
    drawDeformedDot(ctx, (safeX1 + safeX2) * 0.5, (safeY1 + safeY2) * 0.5, 1.15, '#0f172a', deform, '#cbd5e1', 0.38);
    drawDeformedDot(ctx, (safeX1 + safeX2) * 0.5, (safeY1 + safeY2) * 0.5, 0.45, '#eab308', deform);

    // Two strapped armored cash transport cassettes on rear-right floor
    const casX1 = layout.salRearX + 1.8;
    drawRoundedBox(ctx, casX1, 3.2, casX1 + 4.4, 7.6, 0.3, '#14532d', deform, '#090d16', 0.4);
    strokePoly(ctx, [[casX1 + 2.2, 3.2], [casX1 + 2.2, 7.6]], '#eab308', 0.42, deform);
    drawRoundedBox(ctx, casX1 + 5.2, 3.4, casX1 + 9.2, 7.4, 0.3, '#1e3a8a', deform, '#090d16', 0.4);
    strokePoly(ctx, [[casX1 + 7.2, 3.4], [casX1 + 7.2, 7.4]], '#cbd5e1', 0.4, deform);
    return;
  }

  // cargo_cmf has an open, unobstructed cargo bay (no passenger seats!)
}

export function renderGazelleChassisLayer(vCtx: VehicleRenderContext): void {
  const g = resolveGazelle(vCtx.car);
  const optics = getLiveOpticsState(vCtx.car);

  // 1. Bare ladder frame, drivetrain, axles, suspension, tanks, and rear lamp bar
  renderGazelleBareFrame(vCtx, g, optics);

  // 2. Cab lower body shell (or full ЦМФ lower hull) with model-integrated front bumper, grille & live headlights
  renderGazelleCabLower(vCtx, g, optics);

  // 3. If player is currently walking or sitting inside saloon or cargo bed, render cutaway floor & interior in Pass 1
  if (vCtx.car.isPlayerInsideSaloon) {
    if (g.layout) {
      renderGazelleSaloonCutawayFloorAndFurniture(vCtx, g, optics);
    } else {
      renderGazelleSuperstructureCutawayFloor(vCtx, g);
    }
  }
}

function renderGazelleSuperstructureCutawayFloor(
  vCtx: VehicleRenderContext,
  g: GazelleResolved
): void {
  const bId = g.body.id;
  if (bId === 'body_none') return;
  const { ctx, car, halfL, halfW, rc, cabinX, cabinL, deform } = vCtx;
  const cabRearX = cabinX - cabinL * 0.5 - 0.35;
  const bx2 = cabRearX - 0.9;
  const bx1 = -halfL + rc + 0.65;
  if (bx2 - bx1 < 8) return;

  const bodyHW = halfW + 0.35;
  const wallT = 1.35;

  if (bId === 'body_gazelle_flatbed') {
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, '#475569', deform, '#1e293b', 0.55);
    drawWoodPlankDeck(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 1.9, '#8c6239', deform);
    return;
  }

  if (bId === 'body_gazelle_tipper') {
    const dumpColor = shadePaint(car.color || '#475569', -0.15);
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.4, dumpColor, deform, '#0f172a', 0.65);
    drawRoundedBox(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 0.25, '#334155', deform, '#0f172a', 0.45);
    drawCorrugatedDeck(ctx, bx1 + wallT + 0.5, -bodyHW + wallT + 0.5, bx2 - wallT - 0.5, bodyHW - wallT - 0.5, 2.8, 'transverse', deform, 0.14, 0.26);
    return;
  }

  if (bId === 'body_gazelle_tent') {
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, '#334155', deform, '#0f172a', 0.55);
    drawWoodPlankDeck(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 1.95, '#7c5836', deform);
    // Steel pallet lashing strips along floor
    strokePoly(ctx, [[bx1 + 2.2, -bodyHW * 0.48], [bx2 - 2.2, -bodyHW * 0.48]], '#475569', 0.65, deform);
    strokePoly(ctx, [[bx1 + 2.2, bodyHW * 0.48], [bx2 - 2.2, bodyHW * 0.48]], '#475569', 0.65, deform);
    return;
  }

  if (bId === 'body_gazelle_box_iso') {
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, '#cbd5e1', deform, '#334155', 0.55);
    drawTreadplateSurface(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, '#94a3b8', deform, 2.2);
    // Cold-air duct grate at front bulkhead
    drawRoundedBox(ctx, bx2 - 3.2, -bodyHW + 2.2, bx2 - wallT - 0.3, bodyHW - 2.2, 0.25, '#1e293b', deform);
    return;
  }

  if (bId === 'body_gazelle_bread') {
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, '#d6ccb8', deform, '#78350f', 0.55);
    drawWoodPlankDeck(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 2.0, '#b48a5a', deform);
    // Lateral bread tray rack rails inside front & left side
    for (let rx = bx1 + 3.2; rx < bx2 - 2.4; rx += 5.4) {
      drawRoundedBox(ctx, rx - 1.8, -bodyHW + wallT + 0.3, rx + 1.8, -bodyHW + wallT + 3.0, 0.2, '#78350f', deform, '#451a03', 0.35);
    }
    return;
  }

  if (bId === 'body_gazelle_utility') {
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, '#334155', deform, '#0f172a', 0.55);
    drawTreadplateSurface(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, '#475569', deform, 2.0);
    // Workbench + vise along left wall + tool cabinet along front bulkhead
    drawRoundedBox(ctx, bx1 + 3.0, -bodyHW + wallT + 0.3, bx2 - 3.5, -bodyHW + wallT + 3.1, 0.25, '#92400e', deform, '#1e293b', 0.4);
    drawRoundedBox(ctx, bx2 - 3.4, 1.2, bx2 - wallT - 0.3, bodyHW - wallT - 0.4, 0.25, '#b91c1c', deform, '#0f172a', 0.4);
  }
}

// ============================================================================
// 4. CAB UPPER LAYER: HOOD, WIPERS, GREENHOUSE, FERMER CAB, MIRRORS & ROOF
// ============================================================================

function renderGazelleCabUpper(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  const { ctx, car, halfL, halfW, fc, cabinX, cabinL, cabinW, deform } = vCtx;
  const cabColor = getGazelleCabShellColor(car, g);
  const cabHW = halfW - 0.35;
  const cabFrontX = cabinX + cabinL * 0.5;
  const cabRearX = cabinX - cabinL * 0.5;
  const noseX = halfL - fc - 1.05;
  const hoodBayOpen = isVehicleHoodVisualOpenOrBuckled(car);
  const hoodX1 = cabFrontX;
  const hoodX2 = noseX - (g.isNewBusiness ? 0.55 : 0.25);
  const hoodHW = halfW * 0.72;

  // --- A. FIXED WIPER COWL ("ЖАБО") & RECESSED BAY CAVITY (hood itself renders in renderGazelleHoodLayer) ---
  if (g.isNewBusiness) {
    // Black perforated plastic wiper cowl panel ("жабо") at base of windshield
    drawRoundedBox(ctx, hoodX1 - 0.1, -cabinW * 0.48, hoodX1 + 1.05, cabinW * 0.48, 0.28, '#111827', deform, '#1e293b', 0.32);
  }
  if (hoodBayOpen) {
    const bayStartX = g.isNewBusiness ? hoodX1 + 1.0 : hoodX1 + 0.2;
    fillPoly(
      ctx,
      [
        [bayStartX, -hoodHW * 0.94],
        [hoodX2 - 0.25, -hoodHW * 0.82],
        [hoodX2 - 0.25, hoodHW * 0.82],
        [bayStartX, hoodHW * 0.94],
      ],
      '#0b0f17',
      deform,
      'rgba(148,163,184,0.22)',
      0.5
    );
  }

  // --- B. PANORAMIC WINDSHIELD, INTERIOR HINT & ANIMATED DUAL WIPERS ---
  const wsX2 = cabFrontX + 0.1;
  const wsX1 = cabFrontX - 3.6;
  const wsHW = cabinW * 0.48;
  const wsPts: Pt[] = [
    [wsX1, -wsHW * 0.92],
    [wsX2 - 0.35, -wsHW],
    [wsX2 + 0.35, 0],
    [wsX2 - 0.35, wsHW],
    [wsX1, wsHW * 0.92],
  ];
  // Black rubber windshield gasket frame
  fillPoly(ctx, wsPts, '#090d16', deform, '#1e293b', 0.45);
  // Tinted laminated windshield glass
  const wsInner: Pt[] = [
    [wsX1 + 0.42, -wsHW * 0.86],
    [wsX2 - 0.55, -wsHW * 0.93],
    [wsX2 + 0.02, 0],
    [wsX2 - 0.55, wsHW * 0.93],
    [wsX1 + 0.42, wsHW * 0.86],
  ];
  fillPoly(
    ctx,
    wsInner,
    createGlassGradient(ctx, wsX1, -wsHW, wsX2, wsHW, g.isNewBusiness ? 'blue' : 'green'),
    deform
  );

  // Subtle cabin dashboard, steering wheel & seats visible through windshield
  drawCabinInteriorHint(ctx, wsX2 - 1.35, wsX1 - 1.6, wsHW * 0.86, deform, {
    driverY: -wsHW * 0.44,
    dualFrontSeats: true,
    wheelRadius: 1.35,
  });

  // Glossy diagonal sky reflection glint on windshield
  drawGlassGlint(ctx, wsX1 + 0.5, -wsHW * 0.84, wsX2 - 0.45, wsHW * 0.84, 0.16, deform);

  // Dual animated windshield wipers (directly integrated on model, driven by car.wiperAngle)
  const wAng = car.wiperAngle || 0;
  const sweep = Math.sin(wAng) * 0.9;
  for (const pivotY of [-3.3, 1.5]) {
    const px = wsX2 - 0.15;
    const armLen = 3.85;
    const baseAngle = Math.PI * 0.56 + sweep * 0.58;
    const bx = px - Math.sin(baseAngle) * 2.25;
    const by = pivotY + Math.cos(baseAngle) * armLen;
    strokePoly(ctx, [[px, pivotY], [bx, by]], '#090d14', 0.65, deform);
    strokePoly(ctx, [[bx - 0.35, by - 1.4], [bx + 0.35, by + 1.4]], '#1e293b', 0.55, deform);
  }

  // --- C & D. SIDE WINDOWS & STAMPED CAB ROOF (SKIP FOR INTEGRAL ЦМФ BODIES — HANDLED BY renderGazelleIntegralUpper) ---
  const roofX1 = cabRearX + 0.75;
  const roofX2 = wsX1 + 0.25;
  const roofHW = cabinW * 0.455;

  if (!g.isIntegral) {
    // Side window glass bands tucked between cab shoulder and roof edge
    for (const side of [-1, 1] as const) {
      const syOut = side * (cabHW - 0.55);
      const syIn = side * (roofHW - 0.15);
      const frontWinX1 = g.isFermer ? (roofX2 - 8.2) : (roofX1 + 1.1);
      const frontWinX2 = roofX2 - 0.5;
      fillPoly(
        ctx,
        [
          [frontWinX1, syIn],
          [frontWinX2, syIn],
          [wsX2 - 0.9, syOut],
          [frontWinX1 + 0.35, syOut],
        ],
        createGlassGradient(ctx, frontWinX1, syIn, frontWinX2, syOut, 'smoke'),
        deform,
        '#090d16',
        0.38
      );

      // Front door handle & vertical door shutline
      strokePoly(ctx, [[frontWinX1 - 0.2, side * cabHW], [frontWinX1 - 0.2, side * roofHW]], 'rgba(15,23,42,0.55)', 0.5, deform);
      drawRoundedBox(
        ctx,
        frontWinX1 + 0.4,
        side * (cabHW - 0.45) - 0.22,
        frontWinX1 + 2.0,
        side * (cabHW - 0.45) + 0.22,
        0.16,
        '#111827',
        deform
      );

      // Fermer double cab second-row windows & asymmetric right rear passenger door
      if (g.isFermer) {
        const rearWinX1 = roofX1 + 1.2;
        const rearWinX2 = frontWinX1 - 1.1;
        fillPoly(
          ctx,
          [
            [rearWinX1, syIn],
            [rearWinX2, syIn],
            [rearWinX2 - 0.2, syOut],
            [rearWinX1 + 0.2, syOut],
          ],
          createGlassGradient(ctx, rearWinX1, syIn, rearWinX2, syOut, 'smoke'),
          deform,
          '#090d16',
          0.38
        );
        if (side > 0) {
          strokePoly(ctx, [[rearWinX1 - 0.3, side * cabHW], [rearWinX1 - 0.3, side * roofHW]], 'rgba(15,23,42,0.55)', 0.5, deform);
          drawRoundedBox(
            ctx,
            rearWinX1 + 0.4,
            side * (cabHW - 0.45) - 0.22,
            rearWinX1 + 1.9,
            side * (cabHW - 0.45) + 0.22,
            0.16,
            '#111827',
            deform
          );
        }
      }
    }

    // Rear cab window strip (visible on bare frame, flatbed, tow, tipper)
    drawRoundedBox(
      ctx,
      cabRearX + 0.12,
      -roofHW * 0.72,
      roofX1 + 0.2,
      roofHW * 0.72,
      0.25,
      '#0f172a',
      deform,
      '#334155',
      0.32
    );

    // Stamped Steel Cab Roof (always respects vehicle paint color)
    const roofColor = car.roofColor || cabColor;
    drawBoxShadow(ctx, roofX1, -roofHW, roofX2, roofHW, 1.35, -0.4, 0.45, 0.26, deform);
    drawRoundedBox(
      ctx,
      roofX1,
      -roofHW,
      roofX2,
      roofHW,
      1.35,
      createRoofGradient(ctx, roofHW, roofColor),
      deform,
      shadePaint(roofColor, -0.40),
      0.6
    );

    // Drip rails along roof edges
    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[roofX1 + 0.8, side * (roofHW - 0.22)], [roofX2 - 0.8, side * (roofHW - 0.22)]], '#1e293b', 0.42, deform);
    }

    // Authentic stamped roof stiffening ribs (5 classic ribs on old, 3 sleek channels on Business)
    const ribYs = g.isNewBusiness
      ? [-roofHW * 0.52, 0, roofHW * 0.52]
      : [-roofHW * 0.64, -roofHW * 0.32, 0, roofHW * 0.32, roofHW * 0.64];
    for (const ry of ribYs) {
      strokePoly(ctx, [[roofX1 + 1.1, ry], [roofX2 - 1.1, ry]], 'rgba(15,23,42,0.22)', 0.5, deform);
      strokePoly(ctx, [[roofX1 + 1.1, ry - 0.35], [roofX2 - 1.1, ry - 0.35]], 'rgba(255,255,255,0.22)', 0.32, deform);
    }

    // Roof vent hatch on Fermer 6-seat crew cab
    if (g.isFermer) {
      drawRoundedBox(
        ctx,
        roofX1 + 2.2,
        -2.6,
        roofX1 + 6.0,
        2.6,
        0.55,
        shadePaint(roofColor, 0.08),
        deform,
        '#1e293b',
        0.45
      );
      drawRoundedBox(ctx, roofX1 + 2.7, -2.0, roofX1 + 5.5, 2.0, 0.35, '#1e293b', deform);
    }

    // Front roof clearance / road-train markers
    drawRoadTrainMarkers(
      ctx,
      roofX2 - 0.72,
      [-roofHW * 0.58, 0, roofHW * 0.58],
      optics.roadTrainOn,
      deform
    );

    // Whip radio antenna on left A-pillar/roof corner
    strokePoly(ctx, [[roofX2 - 1.2, -roofHW + 0.9], [roofX2 - 5.2, -roofHW - 0.2]], '#1e293b', 0.35, deform);
  }

  // --- E. SIDE MIRRORS (OLD TUBULAR COMMERCIAL vs NEW BUSINESS AERO WITH LED REPEATERS) ---
  const mirrorBaseX = wsX2 - 1.2;
  for (const side of [-1, 1] as const) {
    const turnInt = side < 0 ? optics.leftTurn : optics.rightTurn;
    if (!g.isNewBusiness) {
      // Classic old GAZelle tubular steel U-bracket + vertical black rectangular commercial mirror
      const tipX = mirrorBaseX + 1.15;
      const tipY = side * (cabHW + 2.1);
      strokePoly(
        ctx,
        [
          [mirrorBaseX - 1.1, side * (cabHW - 0.2)],
          [tipX, tipY],
          [mirrorBaseX + 1.3, side * (cabHW - 0.2)],
        ],
        '#0f172a',
        0.65,
        deform
      );
      drawRoundedBox(
        ctx,
        tipX - 0.95,
        tipY - 1.15,
        tipX + 0.95,
        tipY + 1.15,
        0.32,
        '#111827',
        deform,
        '#334155',
        0.38
      );
      // Mirror glass sliver edge
      strokePoly(ctx, [[tipX - 0.65, tipY - 0.75], [tipX - 0.65, tipY + 0.75]], '#94a3b8', 0.35, deform);
    } else {
      // New GAZelle Business aerodynamic dual-section wide mirrors with live LED amber turn repeaters
      const tipX = mirrorBaseX + 1.25;
      const tipY = side * (cabHW + 2.25);
      // Aerodynamic fairing stalk
      fillPoly(
        ctx,
        [
          [mirrorBaseX - 0.6, side * (cabHW - 0.3)],
          [mirrorBaseX + 1.1, side * (cabHW - 0.3)],
          [tipX + 0.5, tipY - side * 0.45],
          [tipX - 0.5, tipY - side * 0.45],
        ],
        '#111827',
        deform,
        '#020617',
        0.35
      );
      // Sculpted rounded-aero Business mirror shell
      drawRoundedBox(
        ctx,
        tipX - 1.15,
        tipY - 1.35,
        tipX + 1.15,
        tipY + 1.35,
        0.55,
        '#1e242e',
        deform,
        '#090d14',
        0.42
      );
      // Live amber LED turn-signal repeater strip along front leading edge
      const ledColor = turnInt > 0.08
        ? `rgba(251,191,36,${(0.62 + 0.38 * turnInt).toFixed(2)})`
        : 'rgba(203,213,225,0.52)';
      strokePoly(
        ctx,
        [
          [tipX + 0.9, tipY - 0.95],
          [tipX + 0.9, tipY + 0.95],
        ],
        ledColor,
        0.52,
        deform
      );
    }
  }

  // --- F. ROOF WIND FAIRING, BEACON OR EMERGENCY LIGHTBAR ---
  const nowSec = performance.now() * 0.001;
  if (!g.isIntegral) {
    if (g.body.id === 'body_gazelle_tent') {
      const fairPts: Pt[] = [
        [roofX1 - 0.15, -roofHW * 0.94],
        [roofX2 - 1.4, -roofHW * 0.72],
        [roofX2 - 0.65, 0],
        [roofX2 - 1.4, roofHW * 0.72],
        [roofX1 - 0.15, roofHW * 0.94],
      ];
      fillPoly(
        ctx,
        fairPts,
        createRoofGradient(ctx, roofHW, '#f8fafc'),
        deform,
        '#475569',
        0.55
      );
      strokePoly(ctx, [[roofX1 + 0.6, -roofHW * 0.5], [roofX2 - 1.8, -roofHW * 0.38]], 'rgba(15,23,42,0.16)', 0.4, deform);
      strokePoly(ctx, [[roofX1 + 0.6, roofHW * 0.5], [roofX2 - 1.8, roofHW * 0.38]], 'rgba(15,23,42,0.16)', 0.4, deform);
    }
  }
}

// ============================================================================
// 5. ALL 8 GAZELLE SUPERSTRUCTURES (WITH INTEGRATED REAR LAMPS & HARDWARE)
// ============================================================================

function drawBodyRearLightsAndBumper(
  ctx: CanvasRenderingContext2D,
  bx1: number,
  bodyHW: number,
  optics: LiveOpticsState,
  deform: DeformFn
): void {
  // Rear steel underrun protection bar & rubber dock bumpers
  drawRoundedBox(ctx, bx1 - 0.75, -bodyHW + 0.5, bx1 + 0.35, bodyHW - 0.5, 0.28, '#1e293b', deform, '#090d14', 0.42);
  drawRoundedBox(ctx, bx1 - 0.95, -bodyHW + 1.1, bx1 - 0.15, -bodyHW + 2.2, 0.2, '#0f172a', deform);
  drawRoundedBox(ctx, bx1 - 0.95, bodyHW - 2.2, bx1 - 0.15, bodyHW - 1.1, 0.2, '#0f172a', deform);
  // Rear license plate
  drawRoundedBox(ctx, bx1 - 0.82, -1.9, bx1 - 0.25, 1.9, 0.15, '#f8fafc', deform, '#0f172a', 0.28);

  // Integrated live GAZelle multi-chamber rear taillight blocks
  for (const side of [-1, 1] as const) {
    const ly1 = side < 0 ? -(bodyHW - 0.85) : bodyHW - 4.45;
    const ly2 = side < 0 ? -(bodyHW - 4.45) : bodyHW - 0.85;
    drawIntegratedTaillight(
      ctx,
      bx1 - 0.85,
      ly1,
      bx1 + 0.25,
      ly2,
      side,
      optics.positionOn,
      optics.braking,
      optics.reversing,
      side < 0 ? optics.leftTurn : optics.rightTurn,
      optics.rearFogOn,
      side < 0 ? optics.leftTailBroken : optics.rightTailBroken,
      deform
    );
  }
}

function renderGazelleSuperstructure(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  if (g.body.id === 'body_none') return;

  const { ctx, car, halfL, halfW, rc, cabinX, cabinL, deform } = vCtx;
  const cabRearX = cabinX - cabinL * 0.5 - 0.35;
  const bx2 = cabRearX - 0.9;
  const bx1 = -halfL + rc + 0.65;
  if (bx2 - bx1 < 8) return;

  const bodyHW = halfW + 0.35;
  const bId = g.body.id;

  // Drop shadow of superstructure onto chassis rails & rear wheels
  drawBoxShadow(ctx, bx1, -bodyHW, bx2, bodyHW, 0.85, -0.5, 0.6, 0.34, deform);

  const tbPose = getTruckBodyDoorVisualPose(car, null, rc);
  const drawGazelleRearSwingDoors = (
    leafColor: string,
    edgeColor: string,
    accentColor?: string,
    drawSill = true
  ) => {
    if (!tbPose || !tbPose.rearLeaves) return;
    if (!car.isPlayerInsideSaloon && tbPose.rearProg > 0.02) {
      // Open rear doorway cavity & loading sill in exterior view
      drawRoundedBox(
        ctx,
        bx1 + 0.05,
        -tbPose.rearSpanHW + 0.2,
        bx1 + 2.8,
        tbPose.rearSpanHW - 0.2,
        0.16,
        '#090d16',
        deform,
        edgeColor,
        0.36
      );
      if (drawSill) {
        drawRoundedBox(
          ctx,
          bx1 + 0.18,
          -Math.min(5.2, tbPose.rearSpanHW - 0.6),
          bx1 + 1.1,
          Math.min(5.2, tbPose.rearSpanHW - 0.6),
          0.12,
          '#eab308',
          deform,
          '#0f172a',
          0.22
        );
      }
    }
    if (car.isPlayerInsideSaloon || tbPose.rearProg > 0.02) {
      for (const leaf of tbPose.rearLeaves) {
        drawArticulatedDoorLeaf(ctx, leaf, deform, {
          fillColor: leafColor,
          borderColor: edgeColor,
          leafThick: 0.86,
          showHandle: leaf.side > 0,
          glassStripeColor: accentColor,
        });
      }
    }
  };

  // --------------------------------------------------------------------------
  // 1. БОРТОВАЯ ПЛАТФОРМА ГАЗ-3302 (body_gazelle_flatbed)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_flatbed') {
    // Rear lights & underrun bumper underneath rear sill
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);

    const sideColor = '#64748b';
    const wallT = 1.25;
    const tProg = getVehicleDoorProgress(car, 'tailgate');

    if (!car.isPlayerInsideSaloon) {
      // Outer steel sideboard frame & weathered wood/plywood cargo deck
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.55, sideColor, deform, '#1e293b', 0.65);
      drawWoodPlankDeck(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 1.9, '#8c6239', deform);
      for (const tx of [bx1 + 2.8, bx2 - 2.8]) {
        for (const ty of [-bodyHW + 2.4, bodyHW - 2.4]) {
          drawDeformedDot(ctx, tx, ty, 0.42, '#cbd5e1', deform, '#0f172a', 0.28);
        }
      }
    } else {
      // Cutaway mode: floor was drawn in Pass 1; draw raised left/right sideboards only
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, -bodyHW + wallT, 0.3, sideColor, deform, '#1e293b', 0.55);
      drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW, 0.3, sideColor, deform, '#1e293b', 0.55);
    }

    // Front protective bulkhead behind cab with mesh window guard
    drawRoundedBox(ctx, bx2 - wallT - 0.25, -bodyHW, bx2 + 0.15, bodyHW, 0.3, '#334155', deform, '#0f172a', 0.5);
    strokePoly(ctx, [[bx2 - 0.5, -bodyHW + 2.2], [bx2 - 0.5, bodyHW - 2.2]], '#94a3b8', 0.55, deform);

    // Animated rear tailgate (closed vertical board vs dropped horizontal tailgate)
    if (tProg > 0.05) {
      const dropLen = tbPose ? tbPose.tailgateDropLen : 3.8 * tProg;
      drawRoundedBox(ctx, bx1 - dropLen, -bodyHW + 0.2, bx1 + 0.35, bodyHW - 0.2, 0.25, sideColor, deform, '#1e293b', 0.55);
      for (const cy of [-bodyHW + 0.9, bodyHW - 0.9]) {
        strokePoly(ctx, [[bx1 + 0.4, cy], [bx1 - dropLen + 0.4, cy]], '#cbd5e1', 0.45, deform);
      }
    } else {
      drawRoundedBox(ctx, bx1, -bodyHW + 0.2, bx1 + wallT, bodyHW - 0.2, 0.25, sideColor, deform, '#1e293b', 0.55);
    }

    // Sideboard hinge latches & corner locks
    const hingeCount = Math.max(3, Math.round((bx2 - bx1) / 8));
    for (let i = 0; i <= hingeCount; i++) {
      const hx = bx1 + 1.4 + (i / hingeCount) * (bx2 - bx1 - 2.8);
      for (const side of [-1, 1] as const) {
        drawRoundedBox(ctx, hx - 0.4, side * (bodyHW + 0.15) - 0.32, hx + 0.4, side * (bodyHW + 0.15) + 0.32, 0.15, '#1e293b', deform);
      }
    }
    return;
  }

  // --------------------------------------------------------------------------
  // 2. ЕВРОТЕНТ «ЕВРОФУРГОН» (body_gazelle_tent)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_tent') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);
    const rProg = tbPose ? tbPose.rearProg : getVehicleDoorProgress(car, 'rear');
    const rearSpanHW = tbPose ? tbPose.rearSpanHW : bodyHW - 0.55;

    if (car.isPlayerInsideSaloon) {
      // Cutaway euro-tent walls & subtle overhead bow hints (floor drawn in Pass 1)
      const wallT = 1.45;
      drawRoundedBox(ctx, bx1, -bodyHW - 0.1, bx2, -bodyHW + wallT, 0.3, '#475569', deform, '#0f172a', 0.5);
      drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW + 0.1, 0.3, '#475569', deform, '#0f172a', 0.5);
      drawRoundedBox(ctx, bx2 - wallT, -bodyHW, bx2, bodyHW, 0.3, '#334155', deform, '#0f172a', 0.5);
      drawRoundedBox(ctx, bx1, -bodyHW - 0.1, bx1 + 1.1, -rearSpanHW, 0.2, '#334155', deform, '#0f172a', 0.4);
      drawRoundedBox(ctx, bx1, rearSpanHW, bx1 + 1.1, bodyHW + 0.1, 0.2, '#334155', deform, '#0f172a', 0.4);
      for (let rx = bx1 + 3.2; rx < bx2 - 2.0; rx += 5.4) {
        strokePoly(ctx, [[rx, -bodyHW + wallT], [rx, bodyHW - wallT]], 'rgba(148,163,184,0.18)', 0.45, deform);
      }
      drawGazelleRearSwingDoors('#cbd5e1', '#1e293b', '#475569');
      return;
    }

    // Steel base skirt beneath PVC tarpaulin
    drawRoundedBox(ctx, bx1, -bodyHW - 0.1, bx2, bodyHW + 0.1, 0.55, '#334155', deform, '#0f172a', 0.55);

    // Heavy industrial gray-blue PVC tarpaulin canopy with arched crown shading
    const tarpColor = '#64748b';
    const tarpGrad = createCylindricalGradient(ctx, -bodyHW, bodyHW, tarpColor, 0.26);
    drawRoundedBox(ctx, bx1 + 0.35, -bodyHW + 0.15, bx2 - 0.2, bodyHW - 0.15, 0.75, tarpGrad, deform, '#1e293b', 0.6);

    // Transverse steel bow ribs pressing up under canvas + subtle fabric wrinkles
    const bowStep = 4.6;
    for (let rx = bx1 + 3.2; rx < bx2 - 2.0; rx += bowStep) {
      strokePoly(ctx, [[rx, -bodyHW + 0.55], [rx, bodyHW - 0.55]], 'rgba(248,250,252,0.22)', 0.65, deform);
      strokePoly(ctx, [[rx + 0.55, -bodyHW + 0.55], [rx + 0.55, bodyHW - 0.55]], 'rgba(15,23,42,0.24)', 0.52, deform);
      for (const side of [-1, 1] as const) {
        drawDeformedDot(ctx, rx, side * (bodyHW - 0.25), 0.26, '#e2e8f0', deform, '#0f172a', 0.22);
      }
    }

    // Rear swing barn doors top edge & twin vertical locking bar cams (hidden when open)
    if (rProg <= 0.02) {
      drawRoundedBox(ctx, bx1, -bodyHW + 0.2, bx1 + 0.95, bodyHW - 0.2, 0.2, '#cbd5e1', deform, '#1e293b', 0.4);
      for (const ly of [-3.2, -1.0, 1.0, 3.2]) {
        drawDeformedDot(ctx, bx1 + 0.25, ly, 0.34, '#334155', deform, '#0f172a', 0.22);
      }
    }
    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, bx1 + 0.35, side * (bodyHW - 0.8), 0.42, optics.positionOn ? '#ef4444' : '#7f1d1d', deform);
    }
    drawGazelleRearSwingDoors('#cbd5e1', '#1e293b', '#475569');
    return;
  }

  // --------------------------------------------------------------------------
  // 3. ИЗОТЕРМИЧЕСКИЙ ФУРГОН «СЭНДВИЧ» + РЕФРИЖЕРАТОР (body_gazelle_box_iso)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_box_iso') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);
    const rProg = tbPose ? tbPose.rearProg : getVehicleDoorProgress(car, 'rear');
    const rearSpanHW = tbPose ? tbPose.rearSpanHW : bodyHW - 0.55;

    if (car.isPlayerInsideSaloon) {
      const wallT = 1.45;
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, -bodyHW + wallT, 0.35, '#e2e8f0', deform, '#475569', 0.55);
      drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW, 0.35, '#e2e8f0', deform, '#475569', 0.55);
      drawRoundedBox(ctx, bx2 - wallT, -bodyHW, bx2, bodyHW, 0.35, '#e2e8f0', deform, '#475569', 0.55);
      drawRoundedBox(ctx, bx1, -bodyHW, bx1 + 1.1, -rearSpanHW, 0.2, '#cbd5e1', deform, '#475569', 0.45);
      drawRoundedBox(ctx, bx1, rearSpanHW, bx1 + 1.1, bodyHW, 0.2, '#cbd5e1', deform, '#475569', 0.45);
      // Reefer unit overhanging cab
      drawRoundedBox(ctx, bx2 - 1.8, -4.4, bx2 + 1.55, 4.4, 0.7, '#f8fafc', deform, '#334155', 0.5);
      drawGazelleRearSwingDoors('#f1f5f9', '#475569', '#94a3b8');
      return;
    }

    // Crisp white insulated sandwich-panel box with anodized aluminum corner extrusions
    const boxGrad = createRoofGradient(ctx, bodyHW, '#f1f5f9');
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.5, boxGrad, deform, '#475569', 0.65);

    // Aluminum perimeter edge trim & corner caps
    strokePoly(ctx, [[bx1 + 0.55, -bodyHW + 0.55], [bx2 - 0.55, -bodyHW + 0.55]], '#94a3b8', 0.65, deform);
    strokePoly(ctx, [[bx1 + 0.55, bodyHW - 0.55], [bx2 - 0.55, bodyHW - 0.55]], '#94a3b8', 0.65, deform);
    if (rProg <= 0.02) {
      strokePoly(ctx, [[bx1 + 0.55, -bodyHW + 0.55], [bx1 + 0.55, bodyHW - 0.55]], '#94a3b8', 0.65, deform);
    }
    strokePoly(ctx, [[bx2 - 0.55, -bodyHW + 0.55], [bx2 - 0.55, bodyHW - 0.55]], '#94a3b8', 0.65, deform);

    for (let sx = bx1 + 6.5; sx < bx2 - 4.0; sx += 7.5) {
      strokePoly(ctx, [[sx, -bodyHW + 0.7], [sx, bodyHW - 0.7]], 'rgba(100,116,139,0.28)', 0.42, deform);
    }

    // Refrigeration condenser unit
    drawRoundedBox(ctx, bx2 - 1.8, -4.4, bx2 + 1.55, 4.4, 0.7, '#f8fafc', deform, '#334155', 0.5);
    drawRoundedBox(ctx, bx2 - 1.2, -3.4, bx2 + 0.85, 3.4, 0.4, '#1e293b', deform);
    drawDeformedDot(ctx, bx2 - 0.15, -1.65, 1.05, '#334155', deform, '#64748b', 0.3);
    drawDeformedDot(ctx, bx2 - 0.15, 1.65, 1.05, '#334155', deform, '#64748b', 0.3);
    strokePoly(ctx, [[bx2 + 1.15, -3.5], [bx2 + 1.15, 3.5]], '#0284c7', 0.55, deform);

    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, bx1 + 0.35, side * (bodyHW - 0.75), 0.42, optics.positionOn ? '#ef4444' : '#7f1d1d', deform);
      drawDeformedDot(ctx, bx2 - 0.35, side * (bodyHW - 0.75), 0.42, optics.positionOn ? '#f8fafc' : '#94a3b8', deform);
    }
    drawGazelleRearSwingDoors('#f1f5f9', '#475569', '#94a3b8');
    return;
  }

  // --------------------------------------------------------------------------
  // 4. ХЛЕБНЫЙ ФУРГОН «ХЛЕБ» (body_gazelle_bread)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_bread') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);
    const breadBase = '#f3ead8';
    const rProg = tbPose ? tbPose.rearProg : getVehicleDoorProgress(car, 'rear');
    const sProg = tbPose ? tbPose.sideProg : getVehicleDoorProgress(car, 'side');
    const rearSpanHW = tbPose ? tbPose.rearSpanHW : bodyHW - 0.55;
    const sideGapX1 = tbPose ? tbPose.sideGapX1 : (bx1 + bx2) * 0.5 - 3.6;
    const sideGapX2 = tbPose ? tbPose.sideGapX2 : (bx1 + bx2) * 0.5 + 3.6;

    if (car.isPlayerInsideSaloon) {
      const wallT = 1.45;
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, -bodyHW + wallT, 0.3, breadBase, deform, '#78350f', 0.55);
      drawRoundedBox(ctx, bx2 - wallT, -bodyHW, bx2, bodyHW, 0.3, breadBase, deform, '#78350f', 0.55);
      drawRoundedBox(ctx, bx1, -bodyHW, bx1 + 1.1, -rearSpanHW, 0.2, breadBase, deform, '#78350f', 0.45);
      drawRoundedBox(ctx, bx1, rearSpanHW, bx1 + 1.1, bodyHW, 0.2, breadBase, deform, '#78350f', 0.45);
      if (sProg > 0.02) {
        drawRoundedBox(ctx, bx1, bodyHW - wallT, sideGapX1, bodyHW, 0.25, breadBase, deform, '#78350f', 0.5);
        drawRoundedBox(ctx, sideGapX2, bodyHW - wallT, bx2, bodyHW, 0.25, breadBase, deform, '#78350f', 0.5);
        // Side compartment threshold step
        drawRoundedBox(ctx, sideGapX1 + 0.15, bodyHW - 1.15, sideGapX2 - 0.15, bodyHW + 0.05, 0.12, '#d97706', deform, '#451a03', 0.25);
        if (tbPose?.sideHingedLeaf) {
          drawArticulatedDoorLeaf(ctx, tbPose.sideHingedLeaf, deform, {
            fillColor: breadBase,
            borderColor: '#78350f',
            leafThick: 0.88,
            showHandle: true,
            glassStripeColor: '#92400e',
          });
        }
      } else {
        drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW, 0.3, breadBase, deform, '#78350f', 0.55);
      }
      drawGazelleRearSwingDoors(breadBase, '#78350f', '#92400e');
      return;
    }

    // Warm cream/beige insulated aluminum bread-van body
    drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.45, createRoofGradient(ctx, bodyHW, breadBase), deform, '#78350f', 0.62);
    drawCorrugatedDeck(ctx, bx1 + 0.9, -bodyHW + 0.8, bx2 - 0.9, bodyHW - 0.8, 3.4, 'transverse', deform, 0.22, 0.14);

    strokePoly(ctx, [[bx1 + 0.6, -(bodyHW - 0.55)], [bx2 - 0.6, -(bodyHW - 0.55)]], '#92400e', 0.95, deform);
    if (sProg > 0.02) {
      // Split right-side brown stripe around open side loading bay + show dark open cavity & sill
      strokePoly(ctx, [[bx1 + 0.6, bodyHW - 0.55], [sideGapX1, bodyHW - 0.55]], '#92400e', 0.95, deform);
      strokePoly(ctx, [[sideGapX2, bodyHW - 0.55], [bx2 - 0.6, bodyHW - 0.55]], '#92400e', 0.95, deform);
      drawRoundedBox(ctx, sideGapX1 + 0.1, bodyHW - 2.35, sideGapX2 - 0.1, bodyHW + 0.1, 0.14, '#090d16', deform, '#78350f', 0.34);
      drawRoundedBox(ctx, sideGapX1 + 0.25, bodyHW - 1.05, sideGapX2 - 0.25, bodyHW - 0.1, 0.1, '#d97706', deform);
    } else {
      strokePoly(ctx, [[bx1 + 0.6, bodyHW - 0.55], [bx2 - 0.6, bodyHW - 0.55]], '#92400e', 0.95, deform);
      drawRoundedBox(ctx, sideGapX1 + 0.8, bodyHW - 0.22, sideGapX1 + 2.0, bodyHW + 0.22, 0.12, '#1e293b', deform);
    }

    if (sProg > 0.02 && tbPose?.sideHingedLeaf) {
      drawArticulatedDoorLeaf(ctx, tbPose.sideHingedLeaf, deform, {
        fillColor: breadBase,
        borderColor: '#78350f',
        leafThick: 0.88,
        showHandle: true,
        glassStripeColor: '#92400e',
      });
    }

    const ventX1 = bx1 + (bx2 - bx1) * 0.30;
    const ventX2 = bx1 + (bx2 - bx1) * 0.70;
    for (const vx of [ventX1, ventX2]) {
      drawDeformedDot(ctx, vx, 0, 1.55, '#cbd5e1', deform, '#475569', 0.45);
      drawDeformedDot(ctx, vx, 0, 0.65, '#64748b', deform);
    }
    drawGazelleRearSwingDoors(breadBase, '#78350f', '#92400e');
    return;
  }

  // --------------------------------------------------------------------------
  // 5. САМОСВАЛ ГАЗ-САЗ-3512 (body_gazelle_tipper)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_tipper') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);

    const dumpColor = shadePaint(car.color || '#475569', -0.15);
    const wallT = 1.45;
    if (!car.isPlayerInsideSaloon) {
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, bodyHW, 0.4, dumpColor, deform, '#0f172a', 0.72);
      drawRoundedBox(ctx, bx1 + wallT, -bodyHW + wallT, bx2 - wallT, bodyHW - wallT, 0.25, '#334155', deform, '#0f172a', 0.45);
      drawCorrugatedDeck(ctx, bx1 + wallT + 0.5, -bodyHW + wallT + 0.5, bx2 - wallT - 0.5, bodyHW - wallT - 0.5, 2.8, 'transverse', deform, 0.14, 0.26);
    } else {
      // Cutaway mode: floor was drawn in Pass 1; draw raised hopper perimeter rims only
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, -bodyHW + wallT, 0.3, dumpColor, deform, '#0f172a', 0.65);
      drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW, 0.3, dumpColor, deform, '#0f172a', 0.65);
      drawRoundedBox(ctx, bx1, -bodyHW, bx1 + wallT, bodyHW, 0.3, dumpColor, deform, '#0f172a', 0.65);
      drawRoundedBox(ctx, bx2 - wallT, -bodyHW, bx2, bodyHW, 0.3, dumpColor, deform, '#0f172a', 0.65);
    }

    for (let rx = bx1 + 3.2; rx < bx2 - 2.2; rx += 4.2) {
      for (const side of [-1, 1] as const) {
        drawRoundedBox(ctx, rx - 0.45, side * (bodyHW - 1.5), rx + 0.45, side * (bodyHW + 0.2), 0.15, shadePaint(dumpColor, 0.12), deform, '#0f172a', 0.35);
      }
    }

    drawRoundedBox(ctx, bx2 - 0.6, -bodyHW + 0.2, bx2 + 3.2, bodyHW - 0.2, 0.4, shadePaint(dumpColor, 0.08), deform, '#0f172a', 0.55);
    for (const side of [-1, 1] as const) {
      drawDeformedDot(ctx, bx1 + 0.45, side * (bodyHW - 0.65), 0.5, '#cbd5e1', deform, '#0f172a', 0.3);
    }
    return;
  }

  // --------------------------------------------------------------------------
  // 6. ЭВАКУАТОР С ЛОМАНОЙ ПЛАТФОРМОЙ И ЛЕБЁДКОЙ (body_gazelle_tow)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_tow') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);

    const towBase = '#334155';
    drawRoundedBox(ctx, bx1, -bodyHW - 0.2, bx2 + 0.3, bodyHW + 0.2, 0.45, towBase, deform, '#0f172a', 0.65);

    for (const side of [-1, 1] as const) {
      const sy = side * (bodyHW - 0.45);
      strokePoly(ctx, [[bx1 + 0.6, sy], [bx2 - 0.3, sy]], '#f59e0b', 1.15, deform);
      for (let cx = bx1 + 1.8; cx < bx2 - 1.2; cx += 3.6) {
        strokePoly(ctx, [[cx, sy], [cx + 1.4, sy]], '#0f172a', 1.15, deform);
      }
    }

    const trackIn = 2.4;
    const trackOut = bodyHW - 1.35;
    for (const side of [-1, 1] as const) {
      const ty1 = side < 0 ? -trackOut : trackIn;
      const ty2 = side < 0 ? -trackIn : trackOut;
      drawTreadplateSurface(ctx, bx1 + 0.6, ty1, bx2 - 2.6, ty2, '#475569', deform, 2.3);
    }

    const breakX = bx1 + 5.8;
    strokePoly(ctx, [[breakX, -bodyHW + 0.8], [breakX, bodyHW - 0.8]], '#0f172a', 0.75, deform);
    for (const side of [-1, 1] as const) {
      const ry1 = side < 0 ? -trackOut + 0.5 : trackIn + 0.5;
      const ry2 = side < 0 ? -trackIn - 0.5 : trackOut - 0.5;
      drawRoundedBox(ctx, bx1 - 0.4, ry1, bx1 + 1.6, ry2, 0.2, '#94a3b8', deform, '#1e293b', 0.35);
    }

    drawRoundedBox(ctx, bx2 - 2.4, -bodyHW + 0.5, bx2 + 0.2, bodyHW - 0.5, 0.35, '#1e293b', deform, '#090d14', 0.5);
    drawRoundedBox(ctx, bx2 - 2.1, -2.5, bx2 - 0.2, 2.5, 0.4, '#0f172a', deform, '#64748b', 0.4);
    drawRoundedBox(ctx, bx2 - 1.8, -1.4, bx2 - 0.5, 1.4, 0.25, '#94a3b8', deform);
    strokePoly(ctx, [[bx2 - 2.1, 0], [bx2 - 5.5, 0]], '#cbd5e1', 0.42, deform);
    drawDeformedDot(ctx, bx2 - 5.8, 0, 0.55, '#dc2626', deform, '#0f172a', 0.28);
    for (const wy of [-4.6, 4.6]) {
      drawRoundedBox(ctx, bx2 - 1.4, wy - 0.65, bx2 - 0.4, wy + 0.65, 0.2, optics.headlightsOn ? '#e0f2fe' : '#64748b', deform, '#0f172a', 0.28);
    }
    return;
  }

  // --------------------------------------------------------------------------
  // 7. АВАРИЙНО-РЕМОНТНАЯ МАСТЕРСКАЯ «АВМ» (body_gazelle_utility)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_utility') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);
    const utilColor = car.color || '#eab308';
    const rProg = tbPose ? tbPose.rearProg : getVehicleDoorProgress(car, 'rear');
    const rearSpanHW = tbPose ? tbPose.rearSpanHW : bodyHW - 0.55;

    if (car.isPlayerInsideSaloon) {
      const wallT = 1.45;
      drawRoundedBox(ctx, bx1, -bodyHW, bx2, -bodyHW + wallT, 0.35, utilColor, deform, shadePaint(utilColor, -0.45), 0.55);
      drawRoundedBox(ctx, bx1, bodyHW - wallT, bx2, bodyHW, 0.35, utilColor, deform, shadePaint(utilColor, -0.45), 0.55);
      drawRoundedBox(ctx, bx2 - wallT, -bodyHW, bx2, bodyHW, 0.35, utilColor, deform, shadePaint(utilColor, -0.45), 0.55);
      drawRoundedBox(ctx, bx1, -bodyHW, bx1 + 1.1, -rearSpanHW, 0.2, utilColor, deform, shadePaint(utilColor, -0.45), 0.45);
      drawRoundedBox(ctx, bx1, rearSpanHW, bx1 + 1.1, bodyHW, 0.2, utilColor, deform, shadePaint(utilColor, -0.45), 0.45);
      drawGazelleRearSwingDoors(utilColor, shadePaint(utilColor, -0.45), '#dc2626');
      return;
    }

    drawRoundedBox(
      ctx,
      bx1,
      -bodyHW,
      bx2,
      bodyHW,
      0.55,
      createRoofGradient(ctx, bodyHW, utilColor),
      deform,
      shadePaint(utilColor, -0.45),
      0.65
    );

    for (const side of [-1, 1] as const) {
      strokePoly(ctx, [[bx1 + 0.6, side * (bodyHW - 0.55)], [bx2 - 0.6, side * (bodyHW - 0.55)]], '#dc2626', 0.9, deform);
    }
    if (rProg <= 0.02) {
      strokePoly(ctx, [[bx1 + 0.55, -bodyHW + 0.7], [bx1 + 0.55, bodyHW - 0.7]], '#dc2626', 0.85, deform);
    }

    const rackX1 = bx1 + 1.4;
    const rackX2 = bx2 - 1.4;
    const rackHW = bodyHW - 1.45;
    strokePoly(
      ctx,
      [
        [rackX1, -rackHW],
        [rackX2, -rackHW],
        [rackX2, rackHW],
        [rackX1, rackHW],
      ],
      '#1e293b',
      0.8,
      deform,
      true
    );
    for (let rx = rackX1 + 3.4; rx < rackX2 - 1.5; rx += 3.8) {
      strokePoly(ctx, [[rx, -rackHW], [rx, rackHW]], '#334155', 0.5, deform);
    }

    const ladY1 = -rackHW + 0.85;
    const ladY2 = -1.1;
    strokePoly(ctx, [[rackX1 + 0.4, ladY1], [rackX2 - 0.4, ladY1]], '#e2e8f0', 0.65, deform);
    strokePoly(ctx, [[rackX1 + 0.4, ladY2], [rackX2 - 0.4, ladY2]], '#e2e8f0', 0.65, deform);
    for (let lx = rackX1 + 1.4; lx < rackX2 - 1.0; lx += 1.9) {
      strokePoly(ctx, [[lx, ladY1], [lx, ladY2]], '#cbd5e1', 0.38, deform);
    }

    drawRoundedBox(ctx, rackX1 + 1.8, 1.2, rackX2 - 2.6, 3.1, 0.85, '#0284c7', deform, '#0f172a', 0.4);
    drawRoundedBox(ctx, rackX1 + 1.8, 3.7, rackX2 - 2.6, 5.6, 0.85, '#dc2626', deform, '#0f172a', 0.4);
    drawRoundedBox(ctx, rackX1 + 0.6, 6.2, rackX2 - 0.6, 7.6, 0.55, '#64748b', deform, '#0f172a', 0.38);
    drawGazelleRearSwingDoors(utilColor, shadePaint(utilColor, -0.45), '#dc2626');
    return;
  }

  // --------------------------------------------------------------------------
  // 8. ТЕРМОЦИСТЕРНА АЦПТ-1.5 «МОЛОКО / ВОДА» (body_gazelle_tanker_milk)
  // --------------------------------------------------------------------------
  if (bId === 'body_gazelle_tanker_milk') {
    drawBodyRearLightsAndBumper(ctx, bx1, bodyHW, optics, deform);

    // Tanker subframe cradle & side walkways
    drawRoundedBox(ctx, bx1 + 0.6, -bodyHW + 0.3, bx2 - 0.4, bodyHW - 0.3, 0.5, '#334155', deform, '#0f172a', 0.55);

    // Left-side anti-slip inspection catwalk
    drawTreadplateSurface(ctx, bx1 + 1.8, -bodyHW + 0.6, bx2 - 1.6, -bodyHW + 2.6, '#475569', deform, 2.0);
    // Right-side food-grade discharge hose tube
    drawRoundedBox(ctx, bx1 + 1.8, bodyHW - 2.3, bx2 - 1.8, bodyHW - 0.8, 0.55, '#94a3b8', deform, '#1e293b', 0.4);

    // Insulated elliptical stainless-steel / white food-grade milk/water tank barrel
    const tankX1 = bx1 + 2.6;
    const tankX2 = bx2 - 1.0;
    const tankHW = bodyHW - 2.65;
    const tankGrad = createCylindricalGradient(ctx, -tankHW, tankHW, '#e2e8f0', 0.42);
    drawRoundedBox(ctx, tankX1, -tankHW, tankX2, tankHW, 3.2, tankGrad, deform, '#475569', 0.62);

    // Stainless clamping bands & blue hygienic accent stripe
    for (const bandFrac of [0.22, 0.5, 0.78]) {
      const bandX = tankX1 + (tankX2 - tankX1) * bandFrac;
      strokePoly(ctx, [[bandX, -tankHW + 0.25], [bandX, tankHW - 0.25]], '#64748b', 0.85, deform);
      strokePoly(ctx, [[bandX + 0.35, -tankHW + 0.35], [bandX + 0.35, tankHW - 0.35]], '#f8fafc', 0.35, deform);
    }

    // Central thermal filler dome hatch with locking dog bolts
    const domeX = (tankX1 + tankX2) * 0.5;
    drawDeformedDot(ctx, domeX, 0, 2.55, '#cbd5e1', deform, '#334155', 0.55);
    drawDeformedDot(ctx, domeX, 0, 1.7, '#f8fafc', deform, '#475569', 0.4);
    for (let bi = 0; bi < 4; bi++) {
      const ba = (bi / 4) * Math.PI * 2 + Math.PI * 0.25;
      drawDeformedDot(ctx, domeX + Math.cos(ba) * 2.1, Math.sin(ba) * 2.1, 0.3, '#0f172a', deform);
    }

    // Rear insulated valve/pump compartment box at tail of tank
    drawRoundedBox(ctx, bx1 + 0.2, -4.4, tankX1 + 0.4, 4.4, 0.45, '#f1f5f9', deform, '#334155', 0.5);
    strokePoly(ctx, [[bx1 + 0.55, -3.5], [bx1 + 0.55, 3.5]], '#0284c7', 0.6, deform);
    return;
  }
}

function renderGazelleIntegralAnimatedDoors(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  cabColor: string,
  rearEndX: number,
  roofX1: number,
  cabHW: number,
  pose: GazelleDoorVisualPose,
  isCutaway: boolean
): void {
  const { ctx, deform } = vCtx;
  const kind = g.walkableKind;
  if (!kind) return;

  const isPass = kind === 'passenger';
  const isArmored = kind === 'armored_incass';
  const wallBorder = isArmored ? '#090d16' : '#0f172a';

  // --- 1. RIGHT-SIDE SLIDING DOOR (+Y FLANK) ---
  // Exterior stainless-steel sliding door track rail spanning full retracted travel
  const railX1 = pose.gapX1 - pose.slideTravel - 0.45;
  const railX2 = pose.gapX1 + 0.25;
  strokePoly(
    ctx,
    [
      [railX1, cabHW + 0.08],
      [railX2, cabHW + 0.08],
    ],
    '#334155',
    0.44,
    deform
  );
  drawDeformedDot(ctx, railX1, cabHW + 0.08, 0.22, '#0f172a', deform);
  drawDeformedDot(ctx, railX2, cabHW + 0.08, 0.22, '#0f172a', deform);

  // Open side doorway recess (visible in exterior view as door slides open)
  if (!isCutaway && pose.sideProg > 0.02) {
    const uncoveredX1 = Math.max(pose.gapX1, pose.slideDoorX2 - 0.15);
    const uncoveredX2 = pose.gapX2;
    if (uncoveredX2 - uncoveredX1 > 0.25) {
      drawRoundedBox(
        ctx,
        uncoveredX1,
        cabHW - 2.35,
        uncoveredX2,
        cabHW - 0.08,
        0.14,
        '#090d16',
        deform,
        '#1e293b',
        0.3
      );
      // Yellow anti-slip stepwell threshold visible in open side doorway
      drawRoundedBox(
        ctx,
        uncoveredX1 + 0.15,
        cabHW - 1.1,
        uncoveredX2 - 0.15,
        cabHW - 0.32,
        0.1,
        '#eab308',
        deform
      );
    }
  }

  // Render the animated sliding door leaf (always in cutaway mode, or whenever opening/open in exterior mode)
  if (isCutaway || pose.sideProg > 0.02) {
    const x1 = pose.slideDoorX1;
    const x2 = pose.slideDoorX2;
    const yIn = pose.slideDoorInY;
    const yOut = pose.slideDoorOutY;

    // Roller arm brackets bridging between body track and popped-out door leaf
    if (pose.slidePopT > 0.08) {
      for (const bx of [x1 + 0.85, x2 - 0.85]) {
        strokePoly(ctx, [[bx, cabHW - 0.15], [bx, yIn + 0.2]], '#1e293b', 0.45, deform);
      }
      // Cast shadow beneath extended sliding door leaf
      drawBoxShadow(ctx, x1, yIn, x2, yOut, 0.2, -0.35, 0.7, 0.26 * pose.slidePopT, deform);
    }

    // Main sliding door body panel
    drawRoundedBox(
      ctx,
      x1,
      yIn,
      x2,
      yOut,
      0.18,
      shadePaint(cabColor, -0.05),
      deform,
      wallBorder,
      isArmored ? 0.56 : 0.42
    );

    // Interior dark trim edge along inner face of door
    strokePoly(ctx, [[x1 + 0.25, yIn + 0.18], [x2 - 0.25, yIn + 0.18]], '#1e293b', 0.34, deform);

    // Variant detail on sliding door leaf
    if (isPass) {
      strokePoly(
        ctx,
        [[x1 + 0.55, (yIn + yOut) * 0.5], [x2 - 0.55, (yIn + yOut) * 0.5]],
        'rgba(56,189,248,0.65)',
        0.48,
        deform
      );
    } else if (isArmored) {
      drawDeformedDot(ctx, (x1 + x2) * 0.5, (yIn + yOut) * 0.5, 0.35, '#0f172a', deform, '#64748b', 0.2);
    } else {
      strokePoly(
        ctx,
        [[x1 + 0.5, yOut - 0.25], [x2 - 0.5, yOut - 0.25]],
        'rgba(255,255,255,0.22)',
        0.25,
        deform
      );
    }

    // Black exterior pull handle near leading edge of sliding door
    drawRoundedBox(ctx, x2 - 1.75, yOut - 0.15, x2 - 0.45, yOut + 0.22, 0.1, '#111827', deform);
  }

  // --- 2. REAR TWIN SWING BARN DOORS (-X TAIL) ---
  // Open rear doorway cavity & loading threshold (exterior view when doors swing open)
  if (!isCutaway && pose.rearProg > 0.02) {
    drawRoundedBox(
      ctx,
      rearEndX + 0.15,
      -pose.rearSpanHW + 0.25,
      roofX1 + 1.35,
      pose.rearSpanHW - 0.25,
      0.16,
      '#090d16',
      deform,
      '#1e293b',
      0.34
    );
    drawRoundedBox(
      ctx,
      rearEndX + 0.35,
      -5.4,
      rearEndX + 1.25,
      5.4,
      0.12,
      isPass ? '#475569' : '#eab308',
      deform,
      '#0f172a',
      0.22
    );
  }

  // Render articulated twin rear leaves (always in cutaway mode, or whenever opening/open in exterior mode)
  if (isCutaway || pose.rearProg > 0.02) {
    const leafThick = isArmored ? 1.1 : 0.84;
    const halfT = leafThick * 0.5;

    for (const leaf of pose.rearLeaves) {
      const hOut: Pt = [leaf.hingeX + leaf.outX * halfT, leaf.hingeY + leaf.outY * halfT];
      const tOut: Pt = [leaf.tipX + leaf.outX * halfT, leaf.tipY + leaf.outY * halfT];
      const tIn: Pt = [leaf.tipX - leaf.outX * halfT, leaf.tipY - leaf.outY * halfT];
      const hIn: Pt = [leaf.hingeX - leaf.outX * halfT, leaf.hingeY - leaf.outY * halfT];

      // Soft cast shadow on ground under swinging door leaf
      if (leaf.openT > 0.04) {
        const shAlpha = (0.28 * leaf.openT).toFixed(2);
        const shPts: Pt[] = [
          [hOut[0] - 0.55, hOut[1] + 0.75],
          [tOut[0] - 0.55, tOut[1] + 0.75],
          [tIn[0] - 0.55, tIn[1] + 0.75],
          [hIn[0] - 0.55, hIn[1] + 0.75],
        ];
        fillPoly(ctx, shPts, `rgba(2,6,23,${shAlpha})`, deform);
      }

      // Main rear barn door leaf polygon
      fillPoly(
        ctx,
        [hOut, tOut, tIn, hIn],
        shadePaint(cabColor, -0.06),
        deform,
        isArmored ? '#090d16' : shadePaint(cabColor, -0.45),
        isArmored ? 0.58 : 0.42
      );

      // Inner dark trim strip along interior face of door
      strokePoly(
        ctx,
        [
          [leaf.hingeX - leaf.outX * (halfT * 0.65) + leaf.dirX * 0.35, leaf.hingeY - leaf.outY * (halfT * 0.65) + leaf.dirY * 0.35],
          [leaf.tipX - leaf.outX * (halfT * 0.65) - leaf.dirX * 0.35, leaf.tipY - leaf.outY * (halfT * 0.65) - leaf.dirY * 0.35],
        ],
        '#1e293b',
        0.34,
        deform
      );

      // Variant-specific door detail (glass on passenger, steel rib on cargo, armor plate on incassation)
      if (isPass) {
        strokePoly(
          ctx,
          [
            [leaf.hingeX + leaf.dirX * 1.1, leaf.hingeY + leaf.dirY * 1.1],
            [leaf.tipX - leaf.dirX * 0.9, leaf.tipY - leaf.dirY * 0.9],
          ],
          'rgba(56,189,248,0.68)',
          0.46,
          deform
        );
      } else if (isArmored) {
        strokePoly(
          ctx,
          [
            [leaf.hingeX + leaf.dirX * 0.9, leaf.hingeY + leaf.dirY * 0.9],
            [leaf.tipX - leaf.dirX * 0.9, leaf.tipY - leaf.dirY * 0.9],
          ],
          '#0f172a',
          0.48,
          deform
        );
      }

      // Rear corner heavy hinge knuckle
      drawDeformedDot(ctx, leaf.hingeX, leaf.hingeY, isArmored ? 0.52 : 0.42, '#1e293b', deform, '#64748b', 0.22);

      // Right primary leaf exterior handle / deadbolt near latch tip
      if (leaf.side > 0) {
        const hx = leaf.tipX - leaf.dirX * 0.85 + leaf.outX * (halfT + 0.14);
        const hy = leaf.tipY - leaf.dirY * 0.85 + leaf.outY * (halfT + 0.14);
        drawDeformedDot(ctx, hx, hy, isArmored ? 0.42 : 0.32, isArmored ? '#0f172a' : '#111827', deform, '#cbd5e1', 0.2);
      }
    }
  }
}

function renderGazelleIntegralUpper(
  vCtx: VehicleRenderContext,
  g: GazelleResolved,
  optics: LiveOpticsState
): void {
  const { ctx, car, halfL, halfW, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const kind = g.walkableKind;
  if (!kind || !g.isIntegral) return;

  const cabFrontX = cabinX + cabinL * 0.5;
  const wsX1 = cabFrontX - 3.6;
  const wsX2 = cabFrontX + 0.1;
  const rearEndX = -halfL + rc + 0.45;
  const cabHW = halfW - 0.35;
  const roofX1 = rearEndX + 1.15;
  const roofX2 = wsX1 + 0.25;
  const roofHW = cabinW * 0.46;
  const cabColor = getGazelleCabShellColor(car, g);
  const roofColor = car.roofColor || cabColor;
  const doorPose = getGazelleDoorVisualPose(car, g.layout, rearEndX);

  // --- A. CUTAWAY OPEN-ROOF MODE WHEN PLAYER IS WALKING / SITTING INSIDE ---
  if (car.isPlayerInsideSaloon) {
    const doorSlideX = g.layout?.doorSlideX ?? (cabFrontX - 15.6);
    const hasSideGlass = kind === 'passenger';
    const wallBorder = kind === 'armored_incass' ? '#090d16' : '#0f172a';
    // Thin side upper rail eaves framing the open cabin (leaving door opening clear on +Y)
    for (const side of [-1, 1] as const) {
      const wyOut = side * (cabHW - 0.25);
      const wyIn = side * (cabHW - (kind === 'armored_incass' ? 1.15 : 0.95));
      if (side < 0) {
        drawRoundedBox(ctx, roofX1, wyIn, wsX1 + 0.4, wyOut, 0.2, cabColor, deform, wallBorder, 0.45);
        if (hasSideGlass) {
          strokePoly(ctx, [[roofX1 + 1.2, side * (cabHW - 0.6)], [wsX1 - 0.4, side * (cabHW - 0.6)]], 'rgba(56,189,248,0.45)', 0.55, deform);
        }
      } else {
        // Split around widened sliding door gap
        const slideHalf = g.layout?.doorSlideHalf ?? 5.4;
        const gapX1 = doorPose ? doorPose.gapX1 : doorSlideX - slideHalf;
        const gapX2 = doorPose ? doorPose.gapX2 : doorSlideX + slideHalf;
        if (gapX1 > roofX1 + 1.0) {
          drawRoundedBox(ctx, roofX1, wyIn, gapX1, wyOut, 0.2, cabColor, deform, wallBorder, 0.45);
          if (hasSideGlass) {
            strokePoly(ctx, [[roofX1 + 1.2, side * (cabHW - 0.6)], [gapX1 - 0.4, side * (cabHW - 0.6)]], 'rgba(56,189,248,0.45)', 0.55, deform);
          }
        }
        if (wsX1 + 0.4 > gapX2 + 0.5) {
          drawRoundedBox(ctx, gapX2, wyIn, wsX1 + 0.4, wyOut, 0.2, cabColor, deform, wallBorder, 0.45);
          if (hasSideGlass) {
            strokePoly(ctx, [[gapX2 + 0.4, side * (cabHW - 0.6)], [wsX1 - 0.4, side * (cabHW - 0.6)]], 'rgba(56,189,248,0.45)', 0.55, deform);
          }
        }
      }
      // Subtle rear-edge outer corner pillars (outside twin rear door hinges)
      drawRoundedBox(ctx, rearEndX + 0.35, -cabHW + 0.15, roofX1 + 0.4, -cabHW * 0.86, 0.15, cabColor, deform, '#0f172a', 0.35);
      drawRoundedBox(ctx, rearEndX + 0.35, cabHW * 0.86, roofX1 + 0.4, cabHW - 0.15, 0.15, cabColor, deform, '#0f172a', 0.35);
    }

    // Live animated right sliding door + rear twin swing doors in cutaway mode
    if (doorPose) {
      renderGazelleIntegralAnimatedDoors(vCtx, g, cabColor, rearEndX, roofX1, cabHW, doorPose, true);
    }

    // Thin front header brow above windshield
    drawRoundedBox(ctx, wsX1 - 2.3, -roofHW, wsX1 + 0.35, roofHW, 0.5, roofColor, deform, '#1e293b', 0.45);
    if (kind === 'passenger') {
      drawRoadTrainMarkers(ctx, wsX1 - 0.7, [-2.2, 0, 2.2], optics.roadTrainOn, deform);
      // Semi-transparent dual overhead grab rails & LED ceiling dome strip
      if (g.layout) {
        ctx.save();
        ctx.globalAlpha = 0.54;
        for (const ry of [-2.4, 2.4]) {
          strokePoly(ctx, [[g.layout.rearBenchX + 1.2, ry], [g.layout.partitionX - 0.4, ry]], '#713f12', 0.75, deform);
          strokePoly(ctx, [[g.layout.rearBenchX + 1.2, ry], [g.layout.partitionX - 0.4, ry]], '#facc15', 0.45, deform);
          for (let sx = g.layout.rearBenchX + 4.0; sx < g.layout.partitionX - 2.5; sx += 7.5) {
            drawRoundedBox(ctx, sx - 0.32, ry - 0.6, sx + 0.32, ry + 0.6, 0.18, '#1e293b', deform, '#eab308', 0.2);
          }
        }
        strokePoly(
          ctx,
          [[g.layout.rearBenchX + 3.0, 0], [g.layout.partitionX - 2.0, 0]],
          optics.ignitionOn || optics.positionOn ? 'rgba(254,249,195,0.82)' : 'rgba(148,163,184,0.34)',
          0.55,
          deform
        );
        ctx.restore();
      }
    }
    return;
  }

  // --- B. FULL SEALED EXTERIOR MONOCOQUE ЦМФ SIDES & REAR DOORS ---
  const frontCabDoorBackX = cabFrontX - 10.6;
  const sideDoorIsMoving = !!doorPose && doorPose.sideProg > 0.02;
  const rearDoorsAreMoving = !!doorPose && doorPose.rearProg > 0.02;

  for (const side of [-1, 1] as const) {
    const syOut = side * (cabHW - 0.5);
    const syIn = side * (roofHW - 0.15);
    const winX1 = roofX1 + 1.2;
    const winX2 = wsX1 + 0.1;

    const slideGapX1 = side > 0 && g.layout ? g.layout.doorSlideX - g.layout.doorSlideHalf : 9999;
    const slideGapX2 = side > 0 && g.layout ? g.layout.doorSlideX + g.layout.doorSlideHalf : -9999;

    if (kind === 'passenger') {
      // Flush-bonded panoramic side window bands + pillar mullions
      fillPoly(
        ctx,
        [
          [winX1, syIn],
          [winX2, syIn],
          [wsX2 - 0.9, syOut],
          [winX1 + 0.2, syOut],
        ],
        createGlassGradient(ctx, winX1, syIn, winX2, syOut, 'blue'),
        deform,
        '#090d16',
        0.42
      );
      for (let px = winX1 + 5.8; px < winX2 - 2.5; px += 7.2) {
        if (side > 0 && px > slideGapX1 - 0.6 && px < slideGapX2 + 0.6) continue;
        strokePoly(ctx, [[px, syIn], [px, syOut]], '#090d16', 0.62, deform);
      }
    } else if (kind === 'cargo_cmf') {
      // FRONT CAB DOORS ONLY get glass windows — rear cargo flanks are SOLID stamped metal (NO windows!)
      fillPoly(
        ctx,
        [
          [frontCabDoorBackX, syIn],
          [winX2, syIn],
          [wsX2 - 0.9, syOut],
          [frontCabDoorBackX + 0.2, syOut],
        ],
        createGlassGradient(ctx, frontCabDoorBackX, syIn, winX2, syOut, 'smoke'),
        deform,
        '#090d16',
        0.42
      );
      // Solid stamped sheet-metal blind side panels behind front doors (in vehicle's paint color!)
      fillPoly(
        ctx,
        [
          [winX1, syIn],
          [frontCabDoorBackX - 0.35, syIn],
          [frontCabDoorBackX - 0.35, syOut],
          [winX1 + 0.2, syOut],
        ],
        shadePaint(cabColor, -0.06),
        deform,
        shadePaint(cabColor, -0.42),
        0.45
      );
      // Authentic GAZ-2705 recessed stamped panel ribs along blind cargo sides
      const midSideY = (syIn + syOut) * 0.5;
      strokePoly(ctx, [[winX1 + 1.0, midSideY], [frontCabDoorBackX - 1.2, midSideY]], 'rgba(15,23,42,0.34)', 0.45, deform);
      strokePoly(ctx, [[winX1 + 1.0, midSideY - side * 0.32], [frontCabDoorBackX - 1.2, midSideY - side * 0.32]], 'rgba(255,255,255,0.22)', 0.32, deform);
      // Vertical B/C-pillar body panel stamp seams
      for (let px = winX1 + 6.2; px < frontCabDoorBackX - 2.2; px += 7.8) {
        if (side > 0 && px > slideGapX1 - 0.6 && px < slideGapX2 + 0.6) continue;
        strokePoly(ctx, [[px, syIn], [px, syOut]], 'rgba(15,23,42,0.38)', 0.48, deform);
      }
    } else if (kind === 'armored_incass') {
      // Narrow heavily framed ballistic front cab door windows
      fillPoly(
        ctx,
        [
          [frontCabDoorBackX + 0.8, syIn],
          [winX2 - 0.2, syIn],
          [wsX2 - 1.1, syOut],
          [frontCabDoorBackX + 1.0, syOut],
        ],
        createGlassGradient(ctx, frontCabDoorBackX + 0.8, syIn, winX2, syOut, 'smoke'),
        deform,
        '#090d16',
        0.85
      );
      // Heavy welded ballistic steel side armor panels behind front doors (in vehicle's paint color!)
      fillPoly(
        ctx,
        [
          [winX1, syIn],
          [frontCabDoorBackX + 0.2, syIn],
          [frontCabDoorBackX + 0.2, syOut],
          [winX1 + 0.2, syOut],
        ],
        shadePaint(cabColor, -0.10),
        deform,
        '#0f172a',
        0.65
      );
      // Narrow armored slit observation port + 2 circular gunports (бойницы) per side
      const midSideY = (syIn + syOut) * 0.5;
      const slitX = (winX1 + frontCabDoorBackX) * 0.5 + 1.4;
      drawRoundedBox(
        ctx,
        slitX - 2.2,
        midSideY - 0.42,
        slitX + 2.2,
        midSideY + 0.42,
        0.14,
        '#0f172a',
        deform,
        '#334155',
        0.32
      );
      strokePoly(ctx, [[slitX - 1.6, midSideY], [slitX + 1.6, midSideY]], '#38bdf8', 0.32, deform);
      for (const gx of [winX1 + 4.4, frontCabDoorBackX - 3.0]) {
        drawDeformedDot(ctx, gx, midSideY, 0.72, '#0f172a', deform, '#64748b', 0.28);
        drawDeformedDot(ctx, gx, midSideY, 0.32, '#475569', deform);
      }
      // Welded armor seam ribs & bolt dots along flanks
      for (let px = winX1 + 7.2; px < frontCabDoorBackX - 2.0; px += 8.0) {
        if (side > 0 && px > slideGapX1 - 0.6 && px < slideGapX2 + 0.6) continue;
        strokePoly(ctx, [[px, syIn], [px, syOut]], '#1e293b', 0.62, deform);
      }
    }

    // Front door handle + closed right sliding door handle & shutlines
    drawRoundedBox(ctx, cabFrontX - 10.2, side * (cabHW - 0.42) - 0.2, cabFrontX - 8.6, side * (cabHW - 0.42) + 0.2, 0.14, '#111827', deform);
    if (side > 0 && g.layout && !sideDoorIsMoving) {
      const dx = g.layout.doorSlideX;
      const dh = g.layout.doorSlideHalf;
      drawRoundedBox(ctx, dx + dh - 2.0, side * (cabHW - 0.42) - 0.2, dx + dh - 0.45, side * (cabHW - 0.42) + 0.2, 0.14, '#111827', deform);
      strokePoly(ctx, [[dx - dh, side * cabHW], [dx - dh, side * roofHW]], 'rgba(15,23,42,0.62)', 0.52, deform);
      strokePoly(ctx, [[dx + dh, side * cabHW], [dx + dh, side * roofHW]], 'rgba(15,23,42,0.62)', 0.52, deform);
    }
  }

  // 2. Closed rear twin barn doors (skipped when animated rear doors are opening/open)
  if (!rearDoorsAreMoving) {
    if (kind === 'passenger') {
      for (const side of [-1, 1] as const) {
        const wy1 = side < 0 ? -roofHW * 0.78 : 0.7;
        const wy2 = side < 0 ? -0.7 : roofHW * 0.78;
        drawRoundedBox(
          ctx,
          rearEndX + 0.2,
          wy1,
          roofX1 + 0.1,
          wy2,
          0.22,
          createGlassGradient(ctx, rearEndX, wy1, roofX1, wy2, 'smoke'),
          deform,
          '#090d16',
          0.35
        );
      }
      // Subtle center vertical seam + handle between passenger rear doors
      strokePoly(ctx, [[rearEndX + 0.15, 0], [roofX1 + 0.1, 0]], '#0f172a', 0.45, deform);
      drawRoundedBox(ctx, rearEndX - 0.08, 0.35, rearEndX + 0.55, 1.15, 0.14, '#111827', deform);
    } else {
      // Solid steel rear barn doors without glass
      for (const side of [-1, 1] as const) {
        const wy1 = side < 0 ? -roofHW * 0.82 : 0.45;
        const wy2 = side < 0 ? -0.45 : roofHW * 0.82;
        drawRoundedBox(
          ctx,
          rearEndX + 0.2,
          wy1,
          roofX1 + 0.1,
          wy2,
          0.18,
          shadePaint(cabColor, -0.08),
          deform,
          kind === 'armored_incass' ? '#0f172a' : shadePaint(cabColor, -0.45),
          kind === 'armored_incass' ? 0.55 : 0.38
        );
      }
      // Center rear door latch / heavy vault deadbolt on armored_incass
      drawRoundedBox(
        ctx,
        rearEndX - 0.15,
        -0.55,
        rearEndX + 0.75,
        0.55,
        0.16,
        kind === 'armored_incass' ? '#0f172a' : '#334155',
        deform,
        '#cbd5e1',
        0.24
      );
    }
  }

  // 2.5 Animated side sliding door & rear twin swing barn doors (exterior mode)
  if (doorPose) {
    renderGazelleIntegralAnimatedDoors(vCtx, g, cabColor, rearEndX, roofX1, cabHW, doorPose, false);
  }

  // 3. Seamless Full-Length Integral Roof Deck
  drawBoxShadow(ctx, roofX1, -roofHW, roofX2, roofHW, 1.4, -0.45, 0.5, 0.28, deform);
  drawRoundedBox(
    ctx,
    roofX1,
    -roofHW,
    roofX2,
    roofHW,
    1.4,
    createRoofGradient(ctx, roofHW, roofColor),
    deform,
    shadePaint(roofColor, -0.4),
    0.62
  );

  // Drip rails along full monocoque roof
  for (const side of [-1, 1] as const) {
    strokePoly(ctx, [[roofX1 + 0.8, side * (roofHW - 0.22)], [roofX2 - 0.8, side * (roofHW - 0.22)]], '#1e293b', 0.42, deform);
  }

  // Front whip antenna
  strokePoly(ctx, [[roofX2 - 1.2, -roofHW + 0.9], [roofX2 - 5.2, -roofHW - 0.2]], '#1e293b', 0.35, deform);

  const roofMidX = (roofX1 + roofX2) * 0.5;

  // --- C. VARIANT-SPECIFIC ROOF HARDWARE ---
  if (kind === 'passenger') {
    // Stamped longitudinal roof ribs + front backlit LED route display + clearance lights + mid HVAC + rear escape hatch
    for (const ry of [-roofHW * 0.62, 0, roofHW * 0.62]) {
      strokePoly(ctx, [[roofX1 + 1.5, ry], [roofX2 - 2.2, ry]], 'rgba(15,23,42,0.18)', 0.45, deform);
    }
    // Amber LED route display at windshield top header
    drawRoundedBox(ctx, wsX1 + 0.15, -roofHW * 0.42, wsX1 + 1.45, roofHW * 0.42, 0.2, '#090d16', deform);
    strokePoly(
      ctx,
      [[wsX1 + 0.8, -roofHW * 0.34], [wsX1 + 0.8, roofHW * 0.34]],
      optics.ignitionOn || optics.positionOn ? '#fbbf24' : '#78350f',
      0.65,
      deform
    );
    drawRoadTrainMarkers(ctx, roofX2 - 0.72, [-2.2, 0, 2.2], optics.roadTrainOn, deform);

    // Slim passenger HVAC pod
    drawBoxShadow(ctx, roofMidX - 2.2, -roofHW * 0.52, roofMidX + 4.4, roofHW * 0.52, 0.8, -0.55, 0.5, 0.24, deform);
    drawRoundedBox(ctx, roofMidX - 2.2, -roofHW * 0.52, roofMidX + 4.4, roofHW * 0.52, 0.8, '#f1f5f9', deform, '#475569', 0.48);
    for (const side of [-1, 1] as const) {
      drawRoundedBox(ctx, roofMidX - 1.1, side * roofHW * 0.22 - 1.35, roofMidX + 3.2, side * roofHW * 0.22 + 1.35, 0.32, '#1e293b', deform);
    }

    // Rear smoked-glass emergency escape hatch
    const hatchX = roofX1 + 4.8;
    drawRoundedBox(ctx, hatchX - 2.2, -2.8, hatchX + 2.2, 2.8, 0.45, '#334155', deform, '#0f172a', 0.4);
    drawRoundedBox(ctx, hatchX - 1.7, -2.2, hatchX + 1.7, 2.2, 0.3, createGlassGradient(ctx, hatchX - 1.7, -2.2, hatchX + 1.7, 2.2, 'smoke'), deform);
    return;
  }

  if (kind === 'cargo_cmf') {
    // Classic 5 stamped longitudinal steel cargo van roof stiffening ribs
    for (const ry of [-roofHW * 0.68, -roofHW * 0.34, 0, roofHW * 0.34, roofHW * 0.68]) {
      strokePoly(ctx, [[roofX1 + 1.5, ry], [roofX2 - 2.0, ry]], 'rgba(15,23,42,0.22)', 0.5, deform);
      strokePoly(ctx, [[roofX1 + 1.5, ry - 0.35], [roofX2 - 2.0, ry - 0.35]], 'rgba(255,255,255,0.20)', 0.32, deform);
    }
    // Subtle transverse structural roof bow weld seams
    for (let sx = roofX1 + 8.5; sx < roofX2 - 4.5; sx += 9.5) {
      strokePoly(ctx, [[sx, -roofHW + 0.6], [sx, roofHW - 0.6]], 'rgba(15,23,42,0.16)', 0.38, deform);
    }
    // Compact spun-aluminum cargo bay roof vent mushroom
    drawDeformedDot(ctx, roofX1 + 5.4, 0, 1.45, '#cbd5e1', deform, '#334155', 0.38);
    drawDeformedDot(ctx, roofX1 + 5.4, 0, 0.65, '#64748b', deform);
    drawRoadTrainMarkers(ctx, roofX2 - 0.72, [-2.2, 0, 2.2], optics.roadTrainOn, deform);
    return;
  }

  if (kind === 'armored_incass') {
    // Reinforced armored ballistic steel roof: bolted plate overlap seams + rivet dots
    const roofSpan = roofX2 - roofX1;
    const seamStep = Math.max(7.2, roofSpan / 4);
    for (let sx = roofX1 + seamStep; sx < roofX2 - 3.2; sx += seamStep) {
      strokePoly(ctx, [[sx, -roofHW + 0.5], [sx, roofHW - 0.5]], '#1e293b', 0.78, deform);
      for (let ry = -roofHW + 1.4; ry <= roofHW - 1.4; ry += 2.2) {
        drawDeformedDot(ctx, sx - 0.32, ry, 0.22, '#0f172a', deform);
      }
    }
    // Perimeter armored steel roof lip frame
    strokePoly(
      ctx,
      [
        [roofX1 + 0.7, -roofHW + 0.65],
        [roofX2 - 0.7, -roofHW + 0.65],
        [roofX2 - 0.7, roofHW - 0.65],
        [roofX1 + 0.7, roofHW - 0.65],
      ],
      '#0f172a',
      0.72,
      deform,
      true
    );

    // Armored ballistic steel escape hatch with cross-brace & locking handles
    const hatchX = roofMidX - 1.0;
    drawBoxShadow(ctx, hatchX - 2.9, -2.7, hatchX + 2.9, 2.7, 0.5, -0.45, 0.45, 0.28, deform);
    drawRoundedBox(ctx, hatchX - 2.9, -2.7, hatchX + 2.9, 2.7, 0.42, '#1e293b', deform, '#090d16', 0.5);
    drawRoundedBox(ctx, hatchX - 2.3, -2.1, hatchX + 2.3, 2.1, 0.3, shadePaint(roofColor, -0.18), deform, '#334155', 0.38);
    strokePoly(ctx, [[hatchX - 2.1, 0], [hatchX + 2.1, 0]], '#0f172a', 0.65, deform);
    strokePoly(ctx, [[hatchX, -1.9], [hatchX, 1.9]], '#0f172a', 0.65, deform);
    drawDeformedDot(ctx, hatchX - 1.0, 0, 0.42, '#cbd5e1', deform);
    drawDeformedDot(ctx, hatchX + 1.0, 0, 0.42, '#cbd5e1', deform);

    // Dual FVU armored air-filtration mushroom domes behind hatch
    const fvuX = roofX1 + 4.4;
    drawDeformedDot(ctx, fvuX, -roofHW * 0.44, 1.35, '#1e293b', deform, '#64748b', 0.4);
    drawDeformedDot(ctx, fvuX, roofHW * 0.44, 1.35, '#1e293b', deform, '#64748b', 0.4);

    // GLONASS / satellite armored tracking dome ahead of hatch
    drawDeformedDot(ctx, roofX2 - 5.2, 0, 1.15, '#e2e8f0', deform, '#1e293b', 0.42);
    drawRoadTrainMarkers(ctx, roofX2 - 0.72, [-2.2, 0, 2.2], optics.roadTrainOn, deform);
  }
}

export function renderGazelleUpperLayer(vCtx: VehicleRenderContext): void {
  const g = resolveGazelle(vCtx.car);
  const optics = getLiveOpticsState(vCtx.car);

  if (g.isIntegral) {
    // Integral ЦМФ monocoque: render hood/windshield/mirrors via cab upper, then full integral greenhouse/roof/cutaway
    renderGazelleCabUpper(vCtx, g, optics);
    renderGazelleIntegralUpper(vCtx, g, optics);
    return;
  }

  // 1. Render mounted superstructure (if any) behind cab
  renderGazelleSuperstructure(vCtx, g, optics);

  // 2. Render semi-bonnet hood, wipers, panoramic windshield, Fermer/standard roof, mirrors & beacons
  renderGazelleCabUpper(vCtx, g, optics);
}

/**
 * Renders the GAZelle's OWN sculpted semi-bonnet hood (Old ribbed/louvered hood or
 * Business V-bulge hood + medical cross) after the under-hood engine bay pass,
 * inheriting live soft-body mesh deformation and smoothly articulating on its hinges.
 */
export function renderGazelleHoodLayer(vCtx: VehicleRenderContext): void {
  const { ctx, car, halfL, halfW, fc, cabinX, cabinL, deform } = vCtx;
  const g = resolveGazelle(car);
  const cabColor = getGazelleCabShellColor(car, g);
  const cabFrontX = cabinX + cabinL * 0.5;
  const noseX = halfL - fc - 1.05;
  const hoodX1 = cabFrontX;
  const hingeX = g.isNewBusiness ? hoodX1 + 0.95 : hoodX1;
  const hoodX2 = noseX - (g.isNewBusiness ? 0.55 : 0.25);
  const hoodHW = halfW * 0.72;
  const frontHW = hoodHW * (g.isNewBusiness ? 0.80 : 0.88);

  if (hoodX2 - hingeX < 1.5) return;

  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeX, hoodHW);
    return;
  }

  const hoodDeform = createArticulatedHoodDeform(car, deform, hingeX, hoodX2);

  drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hingeX, hoodX2, hoodHW, frontHW);

  if (!g.isNewBusiness) {
    // Old GAZelle flat ribbed hood with twin cooling intake louvers ("жабры")
    const hoodPts: Pt[] = [
      [hoodX1, -hoodHW],
      [hoodX2, -frontHW],
      [hoodX2 + 0.2, 0],
      [hoodX2, frontHW],
      [hoodX1, hoodHW],
    ];
    fillPoly(
      ctx,
      hoodPts,
      createBodyMetallicGradient(ctx, hoodHW, cabColor),
      hoodDeform,
      'rgba(15,23,42,0.48)',
      0.55
    );
    strokePoly(ctx, [[hoodX1 + 0.5, -hoodHW * 0.54], [hoodX2 - 0.4, -hoodHW * 0.46]], 'rgba(255,255,255,0.28)', 0.5, hoodDeform);
    strokePoly(ctx, [[hoodX1 + 0.5, hoodHW * 0.54], [hoodX2 - 0.4, hoodHW * 0.46]], 'rgba(255,255,255,0.28)', 0.5, hoodDeform);
    strokePoly(ctx, [[hoodX1 + 0.5, -hoodHW * 0.58], [hoodX2 - 0.4, -hoodHW * 0.50]], 'rgba(15,23,42,0.26)', 0.38, hoodDeform);
    strokePoly(ctx, [[hoodX1 + 0.5, hoodHW * 0.58], [hoodX2 - 0.4, hoodHW * 0.50]], 'rgba(15,23,42,0.26)', 0.38, hoodDeform);

    // Iconic twin dark slotted cowl cooling louvers on old GAZelle hood
    for (const side of [-1, 1] as const) {
      const lvY1 = side < 0 ? -hoodHW * 0.78 : hoodHW * 0.18;
      const lvY2 = side < 0 ? -hoodHW * 0.18 : hoodHW * 0.78;
      drawRoundedBox(ctx, hoodX1 + 0.45, lvY1, hoodX1 + 2.05, lvY2, 0.25, '#0f172a', hoodDeform, '#334155', 0.28);
      for (let sy = lvY1 + 0.5; sy < lvY2 - 0.3; sy += 0.62) {
        strokePoly(ctx, [[hoodX1 + 0.6, sy], [hoodX1 + 1.9, sy]], '#334155', 0.26, hoodDeform);
      }
    }
  } else {
    // New GAZelle Business aerodynamic hood with V-bulge
    const hoodPts: Pt[] = [
      [hingeX, -hoodHW],
      [hoodX2 - 0.2, -frontHW],
      [hoodX2 + 0.35, 0],
      [hoodX2 - 0.2, frontHW],
      [hingeX, hoodHW],
    ];
    fillPoly(
      ctx,
      hoodPts,
      createBodyMetallicGradient(ctx, hoodHW, cabColor),
      hoodDeform,
      'rgba(15,23,42,0.45)',
      0.55
    );
    strokePoly(ctx, [[hoodX1 + 1.15, -hoodHW * 0.62], [hoodX2 - 0.3, -hoodHW * 0.30]], 'rgba(255,255,255,0.34)', 0.55, hoodDeform);
    strokePoly(ctx, [[hoodX1 + 1.15, hoodHW * 0.62], [hoodX2 - 0.3, hoodHW * 0.30]], 'rgba(255,255,255,0.34)', 0.55, hoodDeform);
  }

  // Dual windshield washer nozzles
  drawDeformedDot(ctx, hoodX1 + 1.4, -2.2, 0.32, '#0f172a', hoodDeform);
  drawDeformedDot(ctx, hoodX1 + 1.4, 2.2, 0.32, '#0f172a', hoodDeform);

  drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, hoodX2, hoodHW, frontHW, cabColor);
}
