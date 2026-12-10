/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  Vehicle,
  GameWorld,
  SkidMark,
  FootprintMark,
  FootprintKind,
  FootprintSubstance,
} from './types';
import { getCurrentSunShadowState } from './shadowSystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import { performanceConfig, isMobileOrLowEndDevice } from './performanceConfig';
import { resolveVehicleTruckFrameAndBody, getTruckFrameAxlePositions } from './truckChassisVariants';
import { CAR_CONFIGS, getVehicleAxleGeometry } from './vehicleHelpers';

// ============================================================================
// TYPES & SHARED HELPERS
// ============================================================================

export type TreadPattern = NonNullable<SkidMark['treadPattern']>;
export type TrackKind = NonNullable<SkidMark['trackKind']>;

export interface WheelTrackPointSpec {
  id: string;
  localX: number;       // + forward, - rear
  localY: number;       // - left, + right
  width: number;        // single tire contact width in world px
  treadPattern: TreadPattern;
  isSteered: boolean;
  isDriveDefault: boolean;
  isRearAxle: boolean;
  isDual: boolean;
  dualGap: number;
  loadWeight: number;   // relative load multiplier (0.4..2.0)
}

export interface SubstanceCoat {
  mud: number;
  water: number;
  oil: number;
  sand: number;
  blood: number;
}

export function createEmptySubstanceCoat(): SubstanceCoat {
  return { mud: 0, water: 0, oil: 0, sand: 0, blood: 0 };
}

function hashSeed(x: number, y: number, extra: number = 0): number {
  const ix = Math.floor(x * 3.17);
  const iy = Math.floor(y * 3.17);
  const h = (((ix * 73856093) ^ (iy * 19349663) ^ (extra * 83492791)) >>> 0);
  return (h % 10000) / 10000;
}

// ============================================================================
// PER-VEHICLE WHEEL / AXLE / TREAD LAYOUT RESOLVER
// ============================================================================

export function getVehicleWheelTrackSpecs(veh: Vehicle): WheelTrackPointSpec[] {
  const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
  const vType = String(veh.type || '');
  const resolvedTruck = resolveVehicleTruckFrameAndBody(veh);
  const length = veh.length || resolvedTruck?.frame.lengthPx || cfg?.length || 42;
  const width = veh.width || cfg?.width || 20;
  const halfL = length * 0.5;
  const halfW = width * 0.5;

  // 1. Tractors (МТЗ-80 / МТЗ-82): narrower front steered tires + huge rear agri herringbone lugs
  if (vType === 'tractor_mtz82' || vType === 'tractor_mtz80' || vType === 'tractor_mtz80_old') {
    const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
    const frontTrack = Math.max(4.5, halfW * 0.68);
    const rearTrack = Math.max(5.5, halfW * 0.80);
    const awdFront = vType === 'tractor_mtz82';
    return [
      { id: 'fl', localX: frontAxleDist, localY: -frontTrack, width: 4.4, treadPattern: 'offroad', isSteered: true, isDriveDefault: awdFront, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 0.9 },
      { id: 'fr', localX: frontAxleDist, localY: frontTrack, width: 4.4, treadPattern: 'offroad', isSteered: true, isDriveDefault: awdFront, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 0.9 },
      { id: 'rl', localX: -rearAxleDist, localY: -rearTrack, width: 7.4, treadPattern: 'agri', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.55 },
      { id: 'rr', localX: -rearAxleDist, localY: rearTrack, width: 7.4, treadPattern: 'agri', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.55 },
    ];
  }

  // 2. Sidecar Motorcycle (Урал М-67 с коляской): 3 staggered tracks (bike FL/RL + sidecar wheel)
  if (vType === 'moto_ural_sidecar') {
    const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
    const bikeY = -halfW * 0.44;
    const sideY = halfW * 0.86;
    return [
      { id: 'fl', localX: frontAxleDist, localY: bikeY, width: 3.3, treadPattern: 'moto', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 0.6 },
      { id: 'rl', localX: -rearAxleDist, localY: bikeY, width: 3.5, treadPattern: 'moto', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 0.72 },
      { id: 'sc', localX: -halfL * 0.28, localY: sideY, width: 3.1, treadPattern: 'moto', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 0.55 },
    ];
  }

  // 3. Solo Motorcycles & Mopeds
  if (vType.startsWith('moto_') || vType === 'moped_soviet') {
    const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
    const isMoped = vType === 'moped_soviet';
    const isSportOrChopper = vType === 'moto_sport' || vType === 'moto_chopper';
    const fW = isMoped ? 2.4 : isSportOrChopper ? 3.5 : 3.0;
    const rW = isMoped ? 2.7 : isSportOrChopper ? 4.3 : 3.4;
    return [
      { id: 'fl', localX: frontAxleDist, localY: 0, width: fW, treadPattern: 'moto', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 0.52 },
      { id: 'rl', localX: -rearAxleDist, localY: 0, width: rW, treadPattern: 'moto', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 0.62 },
    ];
  }

  // 4. Road Rollers (Compactors)
  if (vType === 'roller_heavy_tandem' || vType === 'roller_compact_sidewalk') {
    const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
    const drumW = Math.max(8.5, width * 0.84);
    const loadW = vType === 'roller_heavy_tandem' ? 1.95 : 1.35;
    return [
      { id: 'fl', localX: frontAxleDist, localY: 0, width: drumW, treadPattern: 'drum', isSteered: true, isDriveDefault: true, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: loadW },
      { id: 'rl', localX: -rearAxleDist, localY: 0, width: drumW, treadPattern: 'drum', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: loadW },
    ];
  }

  if (vType === 'roller_pneumatic') {
    const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
    const halfTrack = Math.max(4.5, halfW * 0.50);
    return [
      { id: 'fl', localX: frontAxleDist, localY: -halfTrack, width: Math.max(5.5, width * 0.38), treadPattern: 'slick', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 1.5 },
      { id: 'fr', localX: frontAxleDist, localY: halfTrack, width: Math.max(5.5, width * 0.38), treadPattern: 'slick', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 1.5 },
      { id: 'rl', localX: -rearAxleDist, localY: -halfTrack * 0.72, width: Math.max(5.5, width * 0.38), treadPattern: 'slick', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.55 },
      { id: 'rr', localX: -rearAxleDist, localY: halfTrack * 0.72, width: Math.max(5.5, width * 0.38), treadPattern: 'slick', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.55 },
    ];
  }

  // 5. Modular Trucks (GAZ-53, ZIL-130/4331, KAMAZ, Gazelle)
  if (resolvedTruck) {
    const { frontAxlesX, rearAxlesX } = getTruckFrameAxlePositions(resolvedTruck.frame, halfL, resolvedTruck.platform);
    const isOffroadSingle = resolvedTruck.frame.rearTireType === 'offroad_single';
    const isDualRear = resolvedTruck.frame.rearTireType === 'dual';
    const isLightGazelle = resolvedTruck.platform === 'gazelle_old' || resolvedTruck.platform === 'gazelle_business';
    const halfTrack = Math.max(4.2, width * (isDualRear ? 0.38 : 0.42));
    const frontWidth = isLightGazelle ? 4.4 : isOffroadSingle ? 6.4 : 5.2;
    const rearWidth = isLightGazelle ? 3.5 : isDualRear ? 4.4 : isOffroadSingle ? 7.2 : 5.6;
    const loadW = isLightGazelle ? 1.15 : resolvedTruck.frame.axleCount >= 3 ? 1.65 : 1.40;
    const out: WheelTrackPointSpec[] = [];

    for (let i = 0; i < frontAxlesX.length; i++) {
      const fx = frontAxlesX[i];
      const suffix = i === 0 ? '' : `${i + 1}`;
      out.push(
        { id: `fl${suffix}`, localX: fx, localY: -halfTrack, width: frontWidth, treadPattern: isOffroadSingle ? 'offroad' : 'street', isSteered: true, isDriveDefault: resolvedTruck.frame.hasFrontDriveAxle, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: loadW * 0.85 },
        { id: `fr${suffix}`, localX: fx, localY: halfTrack, width: frontWidth, treadPattern: isOffroadSingle ? 'offroad' : 'street', isSteered: true, isDriveDefault: resolvedTruck.frame.hasFrontDriveAxle, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: loadW * 0.85 },
      );
    }
    for (let i = 0; i < rearAxlesX.length; i++) {
      const rx = rearAxlesX[i];
      const suffix = i === 0 ? '' : `${i + 1}`;
      out.push(
        { id: `rl${suffix}`, localX: rx, localY: -halfTrack, width: rearWidth, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: isDualRear, dualGap: isLightGazelle ? 1.05 : 1.45, loadWeight: loadW },
        { id: `rr${suffix}`, localX: rx, localY: halfTrack, width: rearWidth, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: isDualRear, dualGap: isLightGazelle ? 1.05 : 1.45, loadWeight: loadW },
      );
    }
    return out;
  }

  // 6. Trailers (Drawbar, 2-Axle Dolly, Semi-trailers)
  if (vType.startsWith('trailer_')) {
    const halfTrack = Math.max(4.0, width * 0.40);
    if (vType === 'trailer_barrel' || vType === 'trailer_vacuum') {
      const isVacuum = vType === 'trailer_vacuum';
      return [
        { id: 'rl', localX: -halfL * 0.08, localY: -halfTrack, width: isVacuum ? 5.6 : 4.6, treadPattern: isVacuum ? 'heavy_lug' : 'offroad', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: isVacuum ? 1.25 : 0.95 },
        { id: 'rr', localX: -halfL * 0.08, localY: halfTrack, width: isVacuum ? 5.6 : 4.6, treadPattern: isVacuum ? 'heavy_lug' : 'offroad', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: isVacuum ? 1.25 : 0.95 },
      ];
    }
    if (vType === 'trailer_flatbed_2axle') {
      const fx = halfL * 0.56;
      const rx = -halfL * 0.62;
      return [
        { id: 'fl', localX: fx, localY: -halfTrack, width: 4.8, treadPattern: 'heavy_lug', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 1.1 },
        { id: 'fr', localX: fx, localY: halfTrack, width: 4.8, treadPattern: 'heavy_lug', isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: 1.1 },
        { id: 'rl', localX: rx, localY: -halfTrack, width: 4.8, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.15 },
        { id: 'rr', localX: rx, localY: halfTrack, width: 4.8, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: false, dualGap: 0, loadWeight: 1.15 },
      ];
    }
    // Semi-trailers: rear tandem / tridem dual bogies
    const rx1 = -halfL * 0.52;
    const rx2 = -halfL * 0.72;
    return [
      { id: 'rl', localX: rx1, localY: -halfTrack, width: 4.4, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: true, dualGap: 1.4, loadWeight: 1.65 },
      { id: 'rr', localX: rx1, localY: halfTrack, width: 4.4, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: true, dualGap: 1.4, loadWeight: 1.65 },
      { id: 'rl2', localX: rx2, localY: -halfTrack, width: 4.4, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: true, dualGap: 1.4, loadWeight: 1.65 },
      { id: 'rr2', localX: rx2, localY: halfTrack, width: 4.4, treadPattern: 'heavy_lug', isSteered: false, isDriveDefault: false, isRearAxle: true, isDual: true, dualGap: 1.4, loadWeight: 1.65 },
    ];
  }

  // 7. Standard Cars, SUVs, Pickups, Buses, Vans, Special Equipment
  const { frontAxleDist, rearAxleDist } = getVehicleAxleGeometry(veh);
  const halfTrack = Math.max(3.5, width * 0.42);
  const baseTireW = width * 0.16 + 2.0;

  const isHeavyChassis =
    vType.includes('truck') ||
    vType.includes('semi') ||
    vType.includes('kamaz') ||
    vType.includes('dump') ||
    vType === 'bus' ||
    vType === 'delivery_truck' ||
    vType === 'excavator_ek12' ||
    vType === 'paver_asphalt_wheeled';
  const isDuallyRear = isHeavyChassis || vType === 'pickup_heavy';
  const isOffroad =
    vType.includes('suv') ||
    vType.includes('pickup') ||
    vType.includes('niva') ||
    vType.includes('uaz') ||
    vType.includes('jeep') ||
    vType.includes('offroad') ||
    vType.includes('allroad');
  const isSport = vType.includes('sport') || vType.includes('super') || vType.includes('race') || vType === 'muscle';

  const frontPattern: TreadPattern = isSport ? 'slick' : isOffroad ? 'offroad' : 'street';
  const rearPattern: TreadPattern = isHeavyChassis ? 'heavy_lug' : isSport ? 'slick' : isOffroad ? 'offroad' : 'street';
  const rearWidth = isDuallyRear ? Math.max(3.6, baseTireW * 0.72) : isSport ? baseTireW * 1.12 : baseTireW;
  const loadW = isHeavyChassis ? 1.45 : isOffroad ? 1.12 : isSport ? 0.92 : 1.0;

  return [
    { id: 'fl', localX: frontAxleDist, localY: -halfTrack, width: baseTireW, treadPattern: frontPattern, isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: loadW * 0.96 },
    { id: 'fr', localX: frontAxleDist, localY: halfTrack, width: baseTireW, treadPattern: frontPattern, isSteered: true, isDriveDefault: false, isRearAxle: false, isDual: false, dualGap: 0, loadWeight: loadW * 0.96 },
    { id: 'rl', localX: -rearAxleDist, localY: -halfTrack, width: rearWidth, treadPattern: rearPattern, isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: isDuallyRear, dualGap: isDuallyRear ? 1.25 : 0, loadWeight: loadW },
    { id: 'rr', localX: -rearAxleDist, localY: halfTrack, width: rearWidth, treadPattern: rearPattern, isSteered: false, isDriveDefault: true, isRearAxle: true, isDual: isDuallyRear, dualGap: isDuallyRear ? 1.25 : 0, loadWeight: loadW },
  ];
}

// ============================================================================
// VOLUMETRIC WHEEL TRACK RENDERER (COMPLETE REWRITE)
// ============================================================================

function drawTreadImprintForChannel(
  ctx: CanvasRenderingContext2D,
  sm: SkidMark,
  cx1: number,
  cy1: number,
  cx2: number,
  cy2: number,
  dx: number,
  dy: number,
  segLen: number,
  tx: number,
  ty: number,
  nx: number,
  ny: number,
  w: number,
  depth: number,
  tread: TreadPattern,
  sunDirX: number,
  sunDirY: number,
  isCarryStamp: boolean
) {
  if (w < 1.2) return;
  const baseArc = sm.arcDist !== undefined ? sm.arcDist : Math.abs(sm.x1 * 0.7 + sm.y1 * 0.7);
  const surf = sm.surfaceType || 'asphalt';
  const isSnow = Boolean(sm.isSnowy) || sm.trackKind === 'snow_rut';
  const isSand = surf === 'sand';
  const isGrass = surf === 'grass';

  if (tread === 'drum' || tread === 'slick') {
    // Steel drum / slick: subtle compacted edge shear lines & drum pass seam instead of lugs
    if (!isCarryStamp && depth > 0.12) {
      const edgeOff = w * 0.43;
      ctx.strokeStyle = isSnow ? 'rgba(71, 85, 105, 0.38)' : 'rgba(12, 8, 4, 0.34)';
      ctx.globalAlpha = Math.max(0, Math.min(0.65, sm.alpha * 0.42));
      ctx.lineWidth = Math.max(0.7, w * 0.08);
      ctx.beginPath();
      ctx.moveTo(cx1 - nx * edgeOff, cy1 - ny * edgeOff);
      ctx.lineTo(cx2 - nx * edgeOff, cy2 - ny * edgeOff);
      ctx.moveTo(cx1 + nx * edgeOff, cy1 + ny * edgeOff);
      ctx.lineTo(cx2 + nx * edgeOff, cy2 + ny * edgeOff);
      ctx.stroke();
    }
    return;
  }

  const lugSpacing =
    tread === 'agri' ? 7.6 :
    tread === 'heavy_lug' ? 5.8 :
    tread === 'offroad' ? 4.8 :
    tread === 'bicycle' ? 3.2 :
    tread === 'moto' ? 3.8 :
    4.0;

  const firstLug = Math.ceil((baseArc - segLen) / lugSpacing) * lugSpacing;
  const halfLugW = w * (tread === 'agri' ? 0.46 : tread === 'heavy_lug' ? 0.44 : tread === 'offroad' ? 0.41 : 0.36);

  // 1. Dark recessed lug shadow pocket (or carried mud/sand block fill)
  if (isCarryStamp) {
    ctx.strokeStyle = sm.color;
    ctx.globalAlpha = Math.max(0, Math.min(0.90, sm.alpha * 0.80));
  } else {
    ctx.strokeStyle = isSnow
      ? (sm.isWet ? 'rgba(51, 65, 85, 0.65)' : 'rgba(78, 102, 134, 0.60)')
      : sm.isWet
        ? 'rgba(8, 5, 2, 0.72)'
        : isSand
          ? 'rgba(88, 62, 28, 0.56)'
          : isGrass
            ? 'rgba(18, 28, 10, 0.58)'
            : 'rgba(14, 9, 4, 0.58)';
    ctx.globalAlpha = Math.max(0, Math.min(0.84, sm.alpha * (0.36 + Math.min(1.0, depth) * 0.44)));
  }

  ctx.lineWidth =
    tread === 'agri' ? 2.1 :
    tread === 'heavy_lug' ? 1.55 :
    tread === 'offroad' ? 1.3 :
    tread === 'bicycle' ? 0.65 :
    0.95;

  const chevSpan = tread === 'agri' ? 2.3 : tread === 'heavy_lug' ? 1.45 : tread === 'offroad' ? 1.05 : 0.75;
  const chevX = tx * chevSpan;
  const chevY = ty * chevSpan;

  ctx.beginPath();
  for (let dArc = firstLug; dArc <= baseArc; dArc += lugSpacing) {
    const t = Math.max(0, Math.min(1, 1 - (baseArc - dArc) / Math.max(0.4, segLen)));
    const lx = sm.x1 + (cx1 - sm.x1) + dx * t;
    const ly = sm.y1 + (cy1 - sm.y1) + dy * t;
    if (tread === 'agri') {
      // Deep alternating tractor herringbone bars
      const isLeftBar = (Math.round(dArc / lugSpacing) & 1) === 0;
      if (isLeftBar) {
        ctx.moveTo(lx - nx * halfLugW - chevX, ly - ny * halfLugW - chevY);
        ctx.lineTo(lx - nx * 0.45 + chevX * 0.65, ly - ny * 0.45 + chevY * 0.65);
      } else {
        ctx.moveTo(lx + nx * halfLugW - chevX, ly + ny * halfLugW - chevY);
        ctx.lineTo(lx + nx * 0.45 + chevX * 0.65, ly + ny * 0.45 + chevY * 0.65);
      }
    } else if (tread === 'heavy_lug') {
      ctx.moveTo(lx - nx * halfLugW - chevX, ly - ny * halfLugW - chevY);
      ctx.lineTo(lx + chevX * 0.42, ly + chevY * 0.42);
      ctx.lineTo(lx + nx * halfLugW - chevX, ly + ny * halfLugW - chevY);
    } else if (tread === 'offroad') {
      ctx.moveTo(lx - nx * halfLugW, ly - ny * halfLugW);
      ctx.lineTo(lx - nx * 0.25 + chevX * 0.45, ly - ny * 0.25 + chevY * 0.45);
      ctx.moveTo(lx + nx * 0.25 - chevX * 0.45, ly + ny * 0.25 - chevY * 0.45);
      ctx.lineTo(lx + nx * halfLugW, ly + ny * halfLugW);
    } else if (tread === 'moto' || tread === 'bicycle') {
      ctx.moveTo(lx - nx * halfLugW - chevX * 0.65, ly - ny * halfLugW - chevY * 0.65);
      ctx.lineTo(lx + chevX * 0.35, ly + chevY * 0.35);
      ctx.lineTo(lx + nx * halfLugW - chevX * 0.65, ly + ny * halfLugW - chevY * 0.65);
    } else {
      // Street sipes across outer tread ribs
      const innerGap = w * 0.14;
      ctx.moveTo(lx - nx * halfLugW, ly - ny * halfLugW);
      ctx.lineTo(lx - nx * innerGap + chevX * 0.35, ly - ny * innerGap + chevY * 0.35);
      ctx.moveTo(lx + nx * innerGap + chevX * 0.35, ly + ny * innerGap + chevY * 0.35);
      ctx.lineTo(lx + nx * halfLugW, ly + ny * halfLugW);
    }
  }
  ctx.stroke();

  // 2. Micro-relief sunlit lug ridge inside rut (makes each tread imprint pop in 3D!)
  if (!isCarryStamp && depth > 0.16 && w >= 3.2) {
    ctx.strokeStyle = isSnow
      ? 'rgba(241, 247, 255, 0.56)'
      : isSand
        ? 'rgba(240, 214, 164, 0.42)'
        : sm.isWet
          ? 'rgba(176, 214, 242, 0.28)'
          : 'rgba(148, 114, 82, 0.34)';
    ctx.globalAlpha = Math.max(0, Math.min(0.68, sm.alpha * (0.28 + depth * 0.24)));
    ctx.lineWidth = Math.max(0.65, ctx.lineWidth * 0.52);
    const sunOffX = sunDirX * 0.48;
    const sunOffY = sunDirY * 0.48;

    ctx.beginPath();
    for (let dArc = firstLug; dArc <= baseArc; dArc += lugSpacing) {
      const t = Math.max(0, Math.min(1, 1 - (baseArc - dArc) / Math.max(0.4, segLen)));
      const lx = sm.x1 + (cx1 - sm.x1) + dx * t + sunOffX;
      const ly = sm.y1 + (cy1 - sm.y1) + dy * t + sunOffY;
      if (tread === 'agri') {
        const isLeftBar = (Math.round(dArc / lugSpacing) & 1) === 0;
        if (isLeftBar) {
          ctx.moveTo(lx - nx * halfLugW - chevX, ly - ny * halfLugW - chevY);
          ctx.lineTo(lx - nx * 0.45 + chevX * 0.65, ly - ny * 0.45 + chevY * 0.65);
        } else {
          ctx.moveTo(lx + nx * halfLugW - chevX, ly + ny * halfLugW - chevY);
          ctx.lineTo(lx + nx * 0.45 + chevX * 0.65, ly + ny * 0.45 + chevY * 0.65);
        }
      } else if (tread === 'heavy_lug') {
        ctx.moveTo(lx - nx * halfLugW - chevX, ly - ny * halfLugW - chevY);
        ctx.lineTo(lx + chevX * 0.42, ly + chevY * 0.42);
        ctx.lineTo(lx + nx * halfLugW - chevX, ly + ny * halfLugW - chevY);
      } else if (tread === 'offroad') {
        ctx.moveTo(lx - nx * halfLugW, ly - ny * halfLugW);
        ctx.lineTo(lx - nx * 0.25 + chevX * 0.45, ly - ny * 0.25 + chevY * 0.45);
        ctx.moveTo(lx + nx * 0.25 - chevX * 0.45, ly + ny * 0.25 - chevY * 0.45);
        ctx.lineTo(lx + nx * halfLugW, ly + ny * halfLugW);
      }
    }
    ctx.stroke();
  }
}

export function renderVolumetricWheelTracks(
  ctx: CanvasRenderingContext2D,
  skidMarks: SkidMark[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
) {
  if (!skidMarks || skidMarks.length === 0) return;

  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  const sunState = getCurrentSunShadowState();
  const sunDirX = sunState.sunDirX ?? 0.42;
  const sunDirY = sunState.sunDirY ?? 0.91;

  const smStart = Math.max(0, skidMarks.length - (performanceConfig.skidMarksLimit || 1500));
  const isLow = isMobileOrLowEndDevice() || performanceConfig.lowQualityRendering;
  const highDetailCutoff = skidMarks.length - (isLow ? 260 : 640);

  for (let i = smStart; i < skidMarks.length; i++) {
    const sm = skidMarks[i];
    if (sm.alpha < 0.03) continue;
    if (
      Math.max(sm.x1, sm.x2) < minX - 18 ||
      Math.min(sm.x1, sm.x2) > maxX + 18 ||
      Math.max(sm.y1, sm.y2) < minY - 18 ||
      Math.min(sm.y1, sm.y2) > maxY + 18
    ) {
      continue;
    }

    const dx = sm.x2 - sm.x1;
    const dy = sm.y2 - sm.y1;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 0.2) continue;

    const tx = dx / segLen;
    const ty = dy / segLen;
    const nx = -ty;
    const ny = tx;

    // 0.48px micro-overlap seals angled polyline bends without visible end-cap beads
    const x1 = sm.x1 - tx * 0.48;
    const y1 = sm.y1 - ty * 0.48;
    const x2 = sm.x2 + tx * 0.48;
    const y2 = sm.y2 + ty * 0.48;

    const tread: TreadPattern = sm.treadPattern || 'street';
    const surfType = sm.surfaceType || 'asphalt';
    const isFreshDetail = !isLow && i >= highDetailCutoff;
    const segSeed = sm.seed !== undefined ? sm.seed : hashSeed(sm.x1, sm.y1, i);
    const loadW = sm.loadWeight ?? 1.0;

    // Dual-tire expansion: twin parallel contact patches + center extruded ridge
    const isDual = Boolean(sm.isDual) && sm.width >= 2.2;
    const dualCenterOffset = isDual ? (sm.width * 0.5 + (sm.dualGap ?? 1.25) * 0.5) : 0;
    const channelCount = isDual ? 2 : 1;

    const hasDepth = (sm.depth && sm.depth > 0.035) || sm.trackKind === 'snow_rut' || sm.trackKind === 'rut' || sm.trackKind === 'compaction';

    if (hasDepth) {
      const depth = Math.max(0.06, Math.min(1.65, sm.depth ?? 0.22));
      const w = sm.width;
      const isSnowRut = Boolean(sm.isSnowy) || sm.trackKind === 'snow_rut';
      const isSandRut = surfType === 'sand' && !isSnowRut;
      const isGravelRut = surfType === 'gravel_road' && !isSnowRut;
      const isGrassRut = surfType === 'grass' && !isSnowRut;
      const isMudRut = surfType === 'mud' && !isSnowRut;
      const isRoadSnowCompaction = isSnowRut && (surfType === 'asphalt' || surfType === 'concrete');
      const slip = sm.slipRatio ?? 0.15;

      // Lateral displaced soil/snow berm geometry
      const bermJitter = 1.0 + (segSeed - 0.5) * 0.16 + Math.min(0.25, slip * 0.14);
      const bermOffset = (w * (isSandRut ? 0.62 : isSnowRut ? 0.58 : 0.55) + depth * (isSandRut ? 1.0 : 0.85)) * bermJitter;
      const bermWidth = Math.max(1.05, w * ((isSandRut ? 0.34 : isSnowRut ? 0.28 : 0.24) + depth * 0.17) * (0.92 + loadW * 0.08));

      const sunSideSign = nx * sunDirX + ny * sunDirY >= 0 ? 1 : -1;

      const resolvedBermColor = sm.bermColor || (
        isSnowRut ? (sm.isWet ? '#cbd8e6' : '#eff6ff') :
        isSandRut ? '#c7a46b' :
        isGrassRut ? '#384722' :
        isGravelRut ? '#737985' :
        sm.isWet ? '#2b190d' : '#52341f'
      );
      const resolvedGrooveColor = sm.grooveColor || sm.color || (
        isRoadSnowCompaction ? '#334155' :
        isSnowRut ? (sm.isWet ? '#64748b' : '#8aa2bf') :
        isSandRut ? '#755326' :
        sm.isWet ? '#140b05' : '#2c1b10'
      );

      // 1. Extruded Outer Ground Shadow under Displaced Berms (away from sun)
      if (isFreshDetail) {
        ctx.strokeStyle = isSnowRut ? 'rgba(51, 65, 85, 0.34)' : isSandRut ? 'rgba(58, 38, 16, 0.42)' : 'rgba(6, 3, 1, 0.54)';
        ctx.globalAlpha = Math.max(0, Math.min(0.84, sm.alpha * (0.42 + depth * 0.32)));
        ctx.lineWidth = bermWidth * 1.22;
        ctx.beginPath();
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          ctx.moveTo(x1 + bx - nx * bermOffset - sunDirX * 0.72, y1 + by - ny * bermOffset - sunDirY * 0.72);
          ctx.lineTo(x2 + bx - nx * bermOffset - sunDirX * 0.72, y2 + by - ny * bermOffset - sunDirY * 0.72);
          ctx.moveTo(x1 + bx + nx * bermOffset - sunDirX * 0.72, y1 + by + ny * bermOffset - sunDirY * 0.72);
          ctx.lineTo(x2 + bx + nx * bermOffset - sunDirX * 0.72, y2 + by + ny * bermOffset - sunDirY * 0.72);
        }
        ctx.stroke();
      }

      // 2. Displaced Soil / Snow / Sand Berms (Left, Right, plus Central Dual Ridge if twin tires)
      ctx.strokeStyle = resolvedBermColor;
      ctx.globalAlpha = Math.max(0, Math.min(0.95, sm.alpha * (0.64 + depth * 0.24)));
      ctx.lineWidth = bermWidth;
      ctx.beginPath();
      for (let c = 0; c < channelCount; c++) {
        const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
        const bx = latOff * nx;
        const by = latOff * ny;
        // Skip inner overlapping berm pass inside dual center; we draw a dedicated extruded center ridge below
        if (!isDual || c === 0) {
          ctx.moveTo(x1 + bx - nx * bermOffset, y1 + by - ny * bermOffset);
          ctx.lineTo(x2 + bx - nx * bermOffset, y2 + by - ny * bermOffset);
        }
        if (!isDual || c === 1) {
          ctx.moveTo(x1 + bx + nx * bermOffset, y1 + by + ny * bermOffset);
          ctx.lineTo(x2 + bx + nx * bermOffset, y2 + by + ny * bermOffset);
        }
      }
      ctx.stroke();

      // Sunlit Berm Crest Rim
      if (isFreshDetail) {
        ctx.strokeStyle = isSnowRut
          ? 'rgba(255, 255, 255, 0.78)'
          : sm.isWet
            ? 'rgba(196, 224, 246, 0.36)'
            : isSandRut
              ? 'rgba(246, 228, 186, 0.48)'
              : isGravelRut
                ? 'rgba(202, 206, 214, 0.42)'
                : 'rgba(154, 114, 80, 0.38)';
        ctx.globalAlpha = Math.max(0, Math.min(0.84, sm.alpha * (0.42 + depth * 0.24)));
        ctx.lineWidth = Math.max(0.65, bermWidth * 0.44);
        ctx.beginPath();
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          if (!isDual || c === 0) {
            ctx.moveTo(x1 + bx - nx * bermOffset + sunDirX * 0.42, y1 + by - ny * bermOffset + sunDirY * 0.42);
            ctx.lineTo(x2 + bx - nx * bermOffset + sunDirX * 0.42, y2 + by - ny * bermOffset + sunDirY * 0.42);
          }
          if (!isDual || c === 1) {
            ctx.moveTo(x1 + bx + nx * bermOffset + sunDirX * 0.42, y1 + by + ny * bermOffset + sunDirY * 0.42);
            ctx.lineTo(x2 + bx + nx * bermOffset + sunDirX * 0.42, y2 + by + ny * bermOffset + sunDirY * 0.42);
          }
        }
        ctx.stroke();
      }

      // 3. Compacted Sunken Rut Trench Floor(s)
      ctx.strokeStyle = resolvedGrooveColor;
      ctx.globalAlpha = Math.max(0, Math.min(0.96, sm.alpha * (0.76 + depth * 0.20)));
      ctx.lineWidth = w;
      ctx.beginPath();
      for (let c = 0; c < channelCount; c++) {
        const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
        const bx = latOff * nx;
        const by = latOff * ny;
        ctx.moveTo(x1 + bx, y1 + by);
        ctx.lineTo(x2 + bx, y2 + by);
      }
      ctx.stroke();

      // 3b. Dual-tire Central Extruded Ridge (squeezed up cleanly between left & right twin tires)
      if (isDual) {
        const centerRidgeW = Math.max(1.1, (sm.dualGap ?? 1.25) * 1.15);
        ctx.strokeStyle = resolvedBermColor;
        ctx.globalAlpha = Math.max(0, Math.min(0.92, sm.alpha * (0.72 + depth * 0.2)));
        ctx.lineWidth = centerRidgeW;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        if (isFreshDetail) {
          ctx.strokeStyle = isSnowRut ? 'rgba(255,255,255,0.75)' : 'rgba(170, 134, 98, 0.36)';
          ctx.globalAlpha = Math.max(0, Math.min(0.75, sm.alpha * 0.55));
          ctx.lineWidth = Math.max(0.6, centerRidgeW * 0.45);
          ctx.beginPath();
          ctx.moveTo(x1 + sunDirX * 0.3, y1 + sunDirY * 0.3);
          ctx.lineTo(x2 + sunDirX * 0.3, y2 + sunDirY * 0.3);
          ctx.stroke();
        }
      }

      // 4. Directional 3D Inner Trench Wall Shadow + Sunlit Inner Opposite Wall
      const wallShadowOff = w * 0.27;
      ctx.strokeStyle = isRoadSnowCompaction
        ? '#1e293b'
        : isSnowRut
          ? '#4b6280'
          : isSandRut
            ? '#3d2810'
            : '#060301';
      ctx.globalAlpha = Math.max(0, Math.min(0.90, sm.alpha * (0.36 + depth * 0.48)));
      ctx.lineWidth = Math.max(1.0, w * (0.30 + Math.min(0.24, depth * 0.18)));
      ctx.beginPath();
      for (let c = 0; c < channelCount; c++) {
        const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
        const bx = latOff * nx + nx * sunSideSign * wallShadowOff;
        const by = latOff * ny + ny * sunSideSign * wallShadowOff;
        ctx.moveTo(x1 + bx, y1 + by);
        ctx.lineTo(x2 + bx, y2 + by);
      }
      ctx.stroke();

      if (isFreshDetail && w >= 3.2) {
        const litInnerOff = w * 0.33;
        ctx.strokeStyle = isSnowRut
          ? 'rgba(226, 238, 250, 0.48)'
          : sm.isWet
            ? 'rgba(170, 212, 240, 0.26)'
            : isSandRut
              ? 'rgba(224, 192, 134, 0.34)'
              : 'rgba(128, 92, 64, 0.26)';
        ctx.globalAlpha = Math.max(0, Math.min(0.68, sm.alpha * 0.50));
        ctx.lineWidth = Math.max(0.65, w * 0.16);
        ctx.beginPath();
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx - nx * sunSideSign * litInnerOff;
          const by = latOff * ny - ny * sunSideSign * litInnerOff;
          ctx.moveTo(x1 + bx, y1 + by);
          ctx.lineTo(x2 + bx, y2 + by);
        }
        ctx.stroke();
      }

      // 5. Phase-Continuous 3D Embossed Tread Imprints inside each tire channel
      if (isFreshDetail && depth > 0.08) {
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          drawTreadImprintForChannel(
            ctx, sm,
            sm.x1 + bx, sm.y1 + by,
            sm.x2 + bx, sm.y2 + by,
            dx, dy, segLen, tx, ty, nx, ny,
            w, depth, tread, sunDirX, sunDirY, false
          );
        }
      }

      // 6. Churned Wheelspin Mud/Snow Clods along rut rim when tires slipped heavily
      if (isFreshDetail && slip > 0.75 && segSeed > 0.42 && (isMudRut || isSnowRut || isGrassRut || isSandRut)) {
        const clodX = sm.x1 + dx * 0.5 + nx * (segSeed > 0.7 ? 1 : -1) * (bermOffset + 0.9);
        const clodY = sm.y1 + dy * 0.5 + ny * (segSeed > 0.7 ? 1 : -1) * (bermOffset + 0.9);
        const clodR = 0.8 + (segSeed - 0.4) * 1.6;
        ctx.fillStyle = resolvedBermColor;
        ctx.globalAlpha = Math.max(0, Math.min(0.85, sm.alpha * 0.75));
        ctx.beginPath();
        ctx.arc(clodX, clodY, clodR, 0, Math.PI * 2);
        ctx.fill();
      }

      // 7. Standing Water & Specular Sky Sheen inside wet ruts / melting slush tracks
      if (sm.isWet && depth > 0.10) {
        ctx.strokeStyle = isSnowRut ? 'rgba(56, 78, 102, 0.50)' : 'rgba(8, 5, 2, 0.54)';
        ctx.globalAlpha = Math.max(0, Math.min(0.74, sm.alpha * 0.62));
        ctx.lineWidth = Math.max(1.0, w * 0.52);
        ctx.beginPath();
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          ctx.moveTo(x1 + bx, y1 + by);
          ctx.lineTo(x2 + bx, y2 + by);
        }
        ctx.stroke();

        if (segSeed > 0.22) {
          ctx.strokeStyle = 'rgba(192, 230, 255, 0.54)';
          ctx.globalAlpha = Math.max(0, Math.min(0.72, sm.alpha * (0.30 + Math.min(1, depth) * 0.40)));
          ctx.lineWidth = Math.max(0.75, w * 0.20);
          ctx.beginPath();
          for (let c = 0; c < channelCount; c++) {
            const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
            const bx = latOff * nx - nx * sunSideSign * (w * 0.12);
            const by = latOff * ny - ny * sunSideSign * (w * 0.12);
            ctx.moveTo(x1 + bx, y1 + by);
            ctx.lineTo(x2 + bx, y2 + by);
          }
          ctx.stroke();
        }
      }
    } else {
      // ======================================================================
      // HARD PAVEMENT (ASPHALT / CONCRETE):
      // Vulcanized Rubber (with ABS pulse modulation), Mud/Sand Carry-Over, Oil/Wet Tracks, Bicycle
      // ======================================================================
      const w = sm.width;
      const kind: TrackKind = sm.trackKind || 'rubber';
      const slip = sm.slipRatio ?? 0.30;

      // ABS pressure-pulse modulation (distinct rhythmic pressure cadence during ABS braking)
      let absMod = 1.0;
      if (sm.isAbsPulse && sm.arcDist !== undefined) {
        absMod = 0.58 + 0.42 * Math.sin(sm.arcDist * 0.48);
      }

      if (kind === 'mud_carry' || kind === 'sand_carry') {
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          const shoulderOff = w * 0.34;
          const ribW = Math.max(0.85, w * 0.24);

          ctx.strokeStyle = sm.color;
          ctx.globalAlpha = Math.max(0, Math.min(0.88, sm.alpha * 0.66));
          ctx.lineWidth = ribW;
          ctx.beginPath();
          ctx.moveTo(x1 + bx - nx * shoulderOff, y1 + by - ny * shoulderOff);
          ctx.lineTo(x2 + bx - nx * shoulderOff, y2 + by - ny * shoulderOff);
          ctx.moveTo(x1 + bx + nx * shoulderOff, y1 + by + ny * shoulderOff);
          ctx.lineTo(x2 + bx + nx * shoulderOff, y2 + by + ny * shoulderOff);
          ctx.stroke();

          if (isFreshDetail) {
            drawTreadImprintForChannel(
              ctx, sm,
              sm.x1 + bx, sm.y1 + by,
              sm.x2 + bx, sm.y2 + by,
              dx, dy, segLen, tx, ty, nx, ny,
              w, 0.2, tread, sunDirX, sunDirY, true
            );
          }
        }
      } else {
        // Rubber, Oil, Wet Water-Clearing, or Bicycle track
        for (let c = 0; c < channelCount; c++) {
          const latOff = isDual ? (c === 0 ? -dualCenterOffset : dualCenterOffset) : 0;
          const bx = latOff * nx;
          const by = latOff * ny;
          const shoulderOff = w * 0.34;
          const ribW = Math.max(0.85, w * (tread === 'slick' ? 0.34 : 0.25));

          // Base tire contact band
          ctx.strokeStyle = sm.color;
          ctx.globalAlpha = Math.max(0, Math.min(1.0, sm.alpha * absMod * (kind === 'wet_carry' ? 0.44 : sm.isWet ? 0.50 : 0.58)));
          ctx.lineWidth = w * (kind === 'bicycle' || tread === 'moto' ? 0.92 : 0.90);
          ctx.beginPath();
          ctx.moveTo(x1 + bx, y1 + by);
          ctx.lineTo(x2 + bx, y2 + by);
          ctx.stroke();

          // Multi-rib tire shoulder + inner drainage ribs (or crisp center stripe for slick/moto/bicycle)
          ctx.strokeStyle = kind === 'oil_carry' ? '#070a0f' : sm.color;
          ctx.globalAlpha = Math.max(0, Math.min(1.0, sm.alpha * absMod * (kind === 'wet_carry' ? 0.74 : 0.96)));
          ctx.lineWidth = ribW;
          ctx.beginPath();
          if (tread === 'bicycle' || tread === 'moto') {
            ctx.moveTo(x1 + bx, y1 + by);
            ctx.lineTo(x2 + bx, y2 + by);
          } else if (tread === 'slick') {
            ctx.moveTo(x1 + bx - nx * (w * 0.24), y1 + by - ny * (w * 0.24));
            ctx.lineTo(x2 + bx - nx * (w * 0.24), y2 + by - ny * (w * 0.24));
            ctx.moveTo(x1 + bx + nx * (w * 0.24), y1 + by + ny * (w * 0.24));
            ctx.lineTo(x2 + bx + nx * (w * 0.24), y2 + by + ny * (w * 0.24));
          } else {
            ctx.moveTo(x1 + bx - nx * shoulderOff, y1 + by - ny * shoulderOff);
            ctx.lineTo(x2 + bx - nx * shoulderOff, y2 + by - ny * shoulderOff);
            ctx.moveTo(x1 + bx + nx * shoulderOff, y1 + by + ny * shoulderOff);
            ctx.lineTo(x2 + bx + nx * shoulderOff, y2 + by + ny * shoulderOff);
            if (w >= 4.0) {
              const innerOff = w * 0.11;
              ctx.moveTo(x1 + bx - nx * innerOff, y1 + by - ny * innerOff);
              ctx.lineTo(x2 + bx - nx * innerOff, y2 + by - ny * innerOff);
              ctx.moveTo(x1 + bx + nx * innerOff, y1 + by + ny * innerOff);
              ctx.lineTo(x2 + bx + nx * innerOff, y2 + by + ny * innerOff);
            }
          }
          ctx.stroke();

          // High-slip rubber scorching core
          if (kind === 'rubber' && slip > 0.65) {
            ctx.strokeStyle = 'rgba(7, 9, 14, 0.76)';
            ctx.globalAlpha = Math.max(0, Math.min(0.68, sm.alpha * absMod * (slip - 0.5) * 0.72));
            ctx.lineWidth = w * 1.04;
            ctx.beginPath();
            ctx.moveTo(x1 + bx, y1 + by);
            ctx.lineTo(x2 + bx, y2 + by);
            ctx.stroke();
          }

          // Water-displacement meniscus or oil iridescence rim along wet tracks
          if (sm.isWet || kind === 'oil_carry' || kind === 'wet_carry') {
            ctx.strokeStyle = kind === 'oil_carry'
              ? 'rgba(138, 178, 224, 0.36)'
              : 'rgba(196, 228, 252, 0.30)';
            ctx.globalAlpha = Math.max(0, Math.min(0.56, sm.alpha * 0.48));
            ctx.lineWidth = kind === 'bicycle' ? 0.55 : 0.85;
            ctx.beginPath();
            ctx.moveTo(x1 + bx - nx * (w * 0.48), y1 + by - ny * (w * 0.48));
            ctx.lineTo(x2 + bx - nx * (w * 0.48), y2 + by - ny * (w * 0.48));
            ctx.moveTo(x1 + bx + nx * (w * 0.48), y1 + by + ny * (w * 0.48));
            ctx.lineTo(x2 + bx + nx * (w * 0.48), y2 + by + ny * (w * 0.48));
            ctx.stroke();
          }
        }
      }
    }
  }

  ctx.restore();
}

// ============================================================================
// ANATOMICAL FOOTPRINT PALETTES & RENDERER (PLAYER, NPCs, ANIMALS)
// ============================================================================

function getFootprintColors(fp: FootprintMark): {
  rim: string;
  floor: string;
  cavityShadow: string;
  sheen: string | null;
} {
  switch (fp.substance) {
    case 'snow':
      return {
        rim: 'rgba(248, 251, 255, 0.86)',
        floor: 'rgba(126, 150, 178, 0.84)',
        cavityShadow: 'rgba(64, 88, 118, 0.62)',
        sheen: null,
      };
    case 'slush':
      return {
        rim: 'rgba(216, 226, 236, 0.72)',
        floor: 'rgba(72, 86, 102, 0.86)',
        cavityShadow: 'rgba(34, 44, 58, 0.65)',
        sheen: 'rgba(196, 228, 250, 0.42)',
      };
    case 'mud':
      return {
        rim: 'rgba(68, 44, 24, 0.82)',
        floor: 'rgba(28, 17, 9, 0.88)',
        cavityShadow: 'rgba(10, 6, 3, 0.66)',
        sheen: fp.isWet ? 'rgba(182, 218, 246, 0.36)' : null,
      };
    case 'sand':
      return {
        rim: 'rgba(230, 198, 142, 0.78)',
        floor: 'rgba(136, 98, 48, 0.76)',
        cavityShadow: 'rgba(82, 56, 24, 0.52)',
        sheen: null,
      };
    case 'dirt':
      return {
        rim: 'rgba(110, 78, 50, 0.72)',
        floor: 'rgba(48, 32, 20, 0.82)',
        cavityShadow: 'rgba(20, 12, 6, 0.56)',
        sheen: fp.isWet ? 'rgba(176, 212, 238, 0.30)' : null,
      };
    case 'grass':
      return {
        rim: 'rgba(76, 94, 42, 0.65)',
        floor: 'rgba(36, 48, 20, 0.78)',
        cavityShadow: 'rgba(16, 24, 8, 0.50)',
        sheen: fp.isWet ? 'rgba(184, 222, 244, 0.32)' : null,
      };
    case 'oil':
      return {
        rim: 'rgba(128, 164, 212, 0.25)',
        floor: 'rgba(12, 14, 20, 0.86)',
        cavityShadow: 'rgba(4, 6, 10, 0.75)',
        sheen: 'rgba(164, 198, 242, 0.42)',
      };
    case 'blood':
      return {
        rim: 'rgba(148, 24, 30, 0.45)',
        floor: 'rgba(92, 12, 16, 0.88)',
        cavityShadow: 'rgba(48, 6, 8, 0.70)',
        sheen: 'rgba(220, 80, 90, 0.26)',
      };
    case 'water':
    default:
      return {
        rim: 'rgba(186, 222, 248, 0.26)',
        floor: 'rgba(18, 26, 36, 0.54)',
        cavityShadow: 'rgba(8, 12, 18, 0.38)',
        sheen: 'rgba(196, 230, 255, 0.38)',
      };
  }
}

function drawShoeSilhouette(
  ctx: CanvasRenderingContext2D,
  kind: FootprintKind,
  side: -1 | 1,
  len: number,
  wid: number,
  slipMul: number
) {
  const s = side; // -1 left foot, +1 right foot
  if (kind === 'barefoot') {
    // Anatomical curved arch + ball + 5 toes (big toe on inner side = -s)
    ctx.beginPath();
    ctx.ellipse(-len * 0.34 * slipMul, 0, len * 0.22, wid * 0.44, 0, 0, Math.PI * 2);
    ctx.ellipse(len * 0.14 * slipMul, -s * wid * 0.05, len * 0.28 * slipMul, wid * 0.52, -s * 0.12, 0, Math.PI * 2);
    // Big toe + 4 outer toes
    ctx.ellipse(len * 0.50 * slipMul, -s * wid * 0.24, len * 0.10, wid * 0.18, 0, 0, Math.PI * 2);
    ctx.ellipse(len * 0.48 * slipMul, -s * wid * 0.04, len * 0.08, wid * 0.13, 0, 0, Math.PI * 2);
    ctx.ellipse(len * 0.44 * slipMul, s * wid * 0.14, len * 0.07, wid * 0.11, 0, 0, Math.PI * 2);
    ctx.ellipse(len * 0.38 * slipMul, s * wid * 0.30, len * 0.06, wid * 0.10, 0, 0, Math.PI * 2);
    ctx.ellipse(len * 0.30 * slipMul, s * wid * 0.42, len * 0.05, wid * 0.09, 0, 0, Math.PI * 2);
    return;
  }

  if (kind === 'loafers') {
    // Sleek dress shoe with narrow waist and squared flat heel
    ctx.beginPath();
    ctx.moveTo(-len * 0.50 * slipMul, -wid * 0.34);
    ctx.lineTo(-len * 0.24 * slipMul, -wid * 0.36);
    ctx.quadraticCurveTo(-len * 0.05, -wid * 0.22, len * 0.18 * slipMul, -wid * 0.44);
    ctx.quadraticCurveTo(len * 0.52 * slipMul, -wid * 0.38, len * 0.55 * slipMul, -s * wid * 0.06);
    ctx.quadraticCurveTo(len * 0.50 * slipMul, wid * 0.40, len * 0.18 * slipMul, wid * 0.44);
    ctx.quadraticCurveTo(-len * 0.05, wid * 0.22, -len * 0.24 * slipMul, wid * 0.36);
    ctx.lineTo(-len * 0.50 * slipMul, wid * 0.34);
    ctx.closePath();
    return;
  }

  if (kind === 'sneakers') {
    // Rounded ergonomic sneaker sole
    ctx.beginPath();
    ctx.ellipse(len * 0.18 * slipMul, -s * wid * 0.04, len * 0.36 * slipMul, wid * 0.52, -s * 0.08, 0, Math.PI * 2);
    ctx.ellipse(-len * 0.28 * slipMul, s * wid * 0.02, len * 0.24 * slipMul, wid * 0.43, 0, 0, Math.PI * 2);
    return;
  }

  if (kind === 'sandals') {
    ctx.beginPath();
    ctx.roundRect(-len * 0.48 * slipMul, -wid * 0.46, len * 0.96 * slipMul, wid * 0.92, wid * 0.38);
    return;
  }

  // 'winter_boots' & 'boots': hefty lugged heel + wide forefoot toe box
  ctx.beginPath();
  ctx.ellipse(len * 0.20 * slipMul, -s * wid * 0.03, len * 0.35 * slipMul, wid * 0.55, -s * 0.05, 0, Math.PI * 2);
  ctx.ellipse(-len * 0.30 * slipMul, s * wid * 0.02, len * 0.24 * slipMul, wid * 0.48, 0, 0, Math.PI * 2);
}

function drawAnimalPrintShape(
  ctx: CanvasRenderingContext2D,
  kind: FootprintKind,
  side: -1 | 1,
  s: number
) {
  if (kind === 'cloven_hoof' || kind === 'cloven_dewclaw') {
    // Two pointed crescentic hoof halves separated by cleft
    const halfLen = 0.86 * s;
    const halfWid = 0.34 * s;
    const split = 0.26 * s;
    ctx.beginPath();
    // Upper/left digit
    ctx.moveTo(halfLen * 0.95, -split * 0.4);
    ctx.quadraticCurveTo(halfLen * 0.1, -split - halfWid * 1.15, -halfLen * 0.72, -split * 0.95);
    ctx.quadraticCurveTo(-halfLen * 0.52, -split * 0.35, halfLen * 0.75, -split * 0.22);
    ctx.closePath();
    // Lower/right digit
    ctx.moveTo(halfLen * 0.95, split * 0.4);
    ctx.quadraticCurveTo(halfLen * 0.1, split + halfWid * 1.15, -halfLen * 0.72, split * 0.95);
    ctx.quadraticCurveTo(-halfLen * 0.52, split * 0.35, halfLen * 0.75, split * 0.22);
    ctx.closePath();
    if (kind === 'cloven_dewclaw') {
      // Two rear dewclaw imprints
      ctx.ellipse(-halfLen * 1.05, -split * 1.15, 0.20 * s, 0.14 * s, -0.25, 0, Math.PI * 2);
      ctx.ellipse(-halfLen * 1.05, split * 1.15, 0.20 * s, 0.14 * s, 0.25, 0, Math.PI * 2);
    }
    return;
  }

  if (kind === 'hoof') {
    // Horse U-shaped horseshoe arc around an unpressed frog core
    ctx.beginPath();
    ctx.arc(0.05 * s, 0, 0.85 * s, -Math.PI * 0.76, Math.PI * 0.76, false);
    ctx.lineTo(-0.52 * s, 0.46 * s);
    ctx.arc(0.02 * s, 0, 0.44 * s, Math.PI * 0.74, -Math.PI * 0.74, true);
    ctx.closePath();
    return;
  }

  if (kind === 'paw_clawed' || kind === 'paw_retracted') {
    // Central metacarpal pad + 4 oval toe pads
    ctx.beginPath();
    ctx.ellipse(-0.32 * s, 0, 0.36 * s, 0.42 * s, 0, 0, Math.PI * 2);
    const toeAngles = [-0.62, -0.20, 0.20, 0.62];
    for (let ti = 0; ti < 4; ti++) {
      const a = toeAngles[ti];
      const dist = (ti === 1 || ti === 2) ? 0.68 * s : 0.54 * s;
      ctx.ellipse(Math.cos(a) * dist, Math.sin(a) * dist, 0.22 * s, 0.16 * s, a * 0.5, 0, Math.PI * 2);
      if (kind === 'paw_clawed') {
        const cx = Math.cos(a) * (dist + 0.26 * s);
        const cy = Math.sin(a) * (dist + 0.26 * s);
        ctx.moveTo(cx + Math.cos(a) * 0.14 * s, cy + Math.sin(a) * 0.14 * s);
        ctx.lineTo(cx - Math.sin(a) * 0.06 * s, cy + Math.cos(a) * 0.06 * s);
        ctx.lineTo(cx + Math.sin(a) * 0.06 * s, cy - Math.cos(a) * 0.06 * s);
        ctx.closePath();
      }
    }
    return;
  }

  if (kind === 'bear_paw') {
    // Broad plantigrade heel/palm pad + 5 wide toes + 5 long claws
    ctx.beginPath();
    ctx.ellipse(-0.34 * s, 0, 0.44 * s, 0.62 * s, side * 0.08, 0, Math.PI * 2);
    const angles = [-0.85, -0.42, 0.0, 0.42, 0.85];
    for (let ti = 0; ti < 5; ti++) {
      const a = angles[ti];
      const dist = 0.64 * s;
      const tx = Math.cos(a) * dist;
      const ty = Math.sin(a) * dist * 1.1;
      ctx.ellipse(tx, ty, 0.20 * s, 0.15 * s, a * 0.4, 0, Math.PI * 2);
      const cx = tx + Math.cos(a) * 0.26 * s;
      const cy = ty + Math.sin(a) * 0.26 * s;
      ctx.moveTo(cx + Math.cos(a) * 0.22 * s, cy + Math.sin(a) * 0.22 * s);
      ctx.lineTo(cx - Math.sin(a) * 0.07 * s, cy + Math.cos(a) * 0.07 * s);
      ctx.lineTo(cx + Math.sin(a) * 0.07 * s, cy - Math.cos(a) * 0.07 * s);
      ctx.closePath();
    }
    return;
  }

  if (kind === 'bounding_hind') {
    // Elongated hare/squirrel hind foot landing print
    ctx.beginPath();
    ctx.ellipse(-0.15 * s, 0, 0.92 * s, 0.28 * s, 0, 0, Math.PI * 2);
    ctx.ellipse(0.68 * s, -0.14 * s, 0.24 * s, 0.13 * s, -0.15, 0, Math.PI * 2);
    ctx.ellipse(0.68 * s, 0.14 * s, 0.24 * s, 0.13 * s, 0.15, 0, Math.PI * 2);
    return;
  }

  // 'tiny_paw' (hedgehog, squirrel front)
  ctx.beginPath();
  ctx.ellipse(-0.15 * s, 0, 0.25 * s, 0.28 * s, 0, 0, Math.PI * 2);
  const tinyAngles = [-0.75, -0.25, 0.25, 0.75];
  for (let ti = 0; ti < 4; ti++) {
    const a = tinyAngles[ti];
    ctx.ellipse(Math.cos(a) * 0.42 * s, Math.sin(a) * 0.42 * s, 0.14 * s, 0.11 * s, 0, 0, Math.PI * 2);
  }
}

export function renderGroundFootprints(
  ctx: CanvasRenderingContext2D,
  footprints: FootprintMark[] | undefined,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
) {
  if (!footprints || footprints.length === 0) return;

  const isLow = isMobileOrLowEndDevice() || performanceConfig.lowQualityRendering;
  const maxPrints = isLow ? 420 : 1200;
  const startIdx = Math.max(0, footprints.length - maxPrints);
  const highDetailCutoff = footprints.length - (isLow ? 160 : 520);

  const sunState = getCurrentSunShadowState();
  const sunDirX = sunState.sunDirX ?? 0.42;
  const sunDirY = sunState.sunDirY ?? 0.91;

  ctx.save();
  for (let i = startIdx; i < footprints.length; i++) {
    const fp = footprints[i];
    if (fp.alpha < 0.03) continue;
    if (fp.x < minX - 10 || fp.x > maxX + 10 || fp.y < minY - 10 || fp.y > maxY + 10) continue;

    const cosA = Math.cos(fp.angle);
    const sinA = Math.sin(fp.angle);
    // Transform sun direction into local footprint frame
    const sunLocalX = sunDirX * cosA + sunDirY * sinA;
    const sunLocalY = -sunDirX * sinA + sunDirY * cosA;

    const palette = getFootprintColors(fp);
    const depth = Math.max(0, Math.min(1.2, fp.depth));
    const isRecessed = depth > 0.08;
    const isFresh = !isLow && i >= highDetailCutoff;
    const slipMul = 1.0 + Math.min(0.65, fp.slipDrag || 0);

    const isHuman =
      fp.kind === 'winter_boots' ||
      fp.kind === 'boots' ||
      fp.kind === 'sneakers' ||
      fp.kind === 'loafers' ||
      fp.kind === 'sandals' ||
      fp.kind === 'barefoot';

    ctx.save();
    ctx.translate(fp.x, fp.y);
    ctx.rotate(fp.angle);

    if (isHuman) {
      const len = 3.15 * fp.scale; // ~1.9 px half-length = realistic boot matching humanRenderer
      const wid = (fp.kind === 'loafers' ? 1.15 : fp.kind === 'winter_boots' ? 1.55 : 1.38) * fp.scale;

      if (isRecessed) {
        // 1. Displaced snow/mud/sand rim pushed outward & caught by sun
        ctx.globalAlpha = Math.max(0, Math.min(0.90, fp.alpha * (0.45 + depth * 0.40)));
        ctx.fillStyle = palette.rim;
        ctx.save();
        ctx.translate(-sunLocalX * 0.34, -sunLocalY * 0.34);
        ctx.scale(1.18, 1.22);
        drawShoeSilhouette(ctx, fp.kind, fp.side, len, wid, slipMul);
        ctx.fill();
        ctx.restore();
      }

      // 2. Main depressed sole floor or carried print
      ctx.globalAlpha = Math.max(0, Math.min(0.94, fp.alpha * (isRecessed ? 0.85 : 0.74)));
      ctx.fillStyle = palette.floor;
      drawShoeSilhouette(ctx, fp.kind, fp.side, len, wid, slipMul);
      ctx.fill();

      // 3. Directional inner cavity shadow (sun-facing wall casts crescent into depressed print)
      if (isRecessed && isFresh) {
        ctx.globalAlpha = Math.max(0, Math.min(0.75, fp.alpha * (0.35 + depth * 0.38)));
        ctx.fillStyle = palette.cavityShadow;
        ctx.beginPath();
        ctx.ellipse(
          len * 0.14 + sunLocalX * 0.28,
          sunLocalY * 0.28,
          len * 0.30 * slipMul,
          wid * 0.42,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();

        // Lug tread ribs for boots / winter boots / sneakers at high detail
        if (fp.kind === 'winter_boots' || fp.kind === 'boots') {
          ctx.strokeStyle = palette.rim;
          ctx.globalAlpha = Math.max(0, Math.min(0.65, fp.alpha * 0.42));
          ctx.lineWidth = Math.max(0.45, 0.50 * fp.scale);
          ctx.beginPath();
          for (let lx = -0.35; lx <= 0.36; lx += 0.23) {
            if (Math.abs(lx) < 0.08) continue; // arch cutout
            const px = lx * len * slipMul;
            ctx.moveTo(px, -wid * 0.42);
            ctx.lineTo(px, wid * 0.42);
          }
          ctx.stroke();
        }
      }

      // 4. Glossy wet meniscus / slush reflection highlight
      if (palette.sheen && isFresh) {
        ctx.globalAlpha = Math.max(0, Math.min(0.65, fp.alpha * 0.55));
        ctx.fillStyle = palette.sheen;
        ctx.beginPath();
        ctx.ellipse(len * 0.16, -sunLocalY * 0.18, len * 0.20, wid * 0.24, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Animal anatomical print
      const s = 1.35 * fp.scale;

      if (isRecessed) {
        ctx.globalAlpha = Math.max(0, Math.min(0.88, fp.alpha * (0.42 + depth * 0.38)));
        ctx.fillStyle = palette.rim;
        ctx.save();
        ctx.translate(-sunLocalX * 0.28, -sunLocalY * 0.28);
        ctx.scale(1.18, 1.18);
        drawAnimalPrintShape(ctx, fp.kind, fp.side, s);
        ctx.fill();
        ctx.restore();
      }

      ctx.globalAlpha = Math.max(0, Math.min(0.94, fp.alpha * (isRecessed ? 0.86 : 0.76)));
      ctx.fillStyle = palette.floor;
      drawAnimalPrintShape(ctx, fp.kind, fp.side, s);
      ctx.fill();

      if (isRecessed && isFresh) {
        ctx.globalAlpha = Math.max(0, Math.min(0.72, fp.alpha * (0.32 + depth * 0.35)));
        ctx.fillStyle = palette.cavityShadow;
        ctx.save();
        ctx.translate(sunLocalX * 0.16, sunLocalY * 0.16);
        ctx.scale(0.68, 0.68);
        drawAnimalPrintShape(ctx, fp.kind, fp.side, s);
        ctx.fill();
        ctx.restore();
      }

      if (palette.sheen && isFresh) {
        ctx.globalAlpha = Math.max(0, Math.min(0.62, fp.alpha * 0.50));
        ctx.fillStyle = palette.sheen;
        ctx.beginPath();
        ctx.arc(-sunLocalX * 0.15, -sunLocalY * 0.15, 0.32 * s, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }
  ctx.restore();
}

// ============================================================================
// FOOTPRINT / COATING EMISSION & WEATHERING HELPERS
// ============================================================================

export function absorbCoatingFromGround(
  world: GameWorld,
  coat: SubstanceCoat,
  x: number,
  y: number,
  surfaceType: string,
  isWetGround: boolean,
  waterDepth: number
) {
  if (waterDepth > 0.02) {
    coat.water = Math.min(1.0, coat.water + Math.min(0.95, 0.45 + waterDepth));
    // Wading through water washes mud & sand off soles/paws
    coat.mud = Math.max(0, coat.mud - 0.35);
    coat.sand = Math.max(0, coat.sand - 0.35);
  }

  if (surfaceType === 'mud') {
    coat.mud = Math.min(1.0, coat.mud + (isWetGround ? 0.55 : 0.36));
  } else if (surfaceType === 'dirt_road') {
    coat.mud = Math.min(0.85, coat.mud + (isWetGround ? 0.38 : 0.14));
  } else if (surfaceType === 'sand') {
    coat.sand = Math.min(1.0, coat.sand + 0.45);
  } else if (surfaceType === 'grass' && isWetGround) {
    coat.water = Math.min(0.75, coat.water + 0.25);
  } else if ((surfaceType === 'asphalt' || surfaceType === 'concrete') && isWetGround) {
    coat.water = Math.min(0.65, Math.max(coat.water, 0.32));
  }

  if (world.puddles && world.puddles.length > 0) {
    for (let i = 0; i < world.puddles.length; i++) {
      const pud = world.puddles[i];
      const rx = Math.max(pud.radiusX, pud.radiusY);
      if (Math.abs(x - pud.x) < rx && Math.abs(y - pud.y) < rx) {
        coat.water = Math.min(1.0, coat.water + 0.58);
        break;
      }
    }
  }

  if (world.stains && world.stains.length > 0) {
    for (let i = 0; i < world.stains.length; i++) {
      const st = world.stains[i];
      if (st.type === 'snow_footprint' || st.type === 'soil') continue;
      if (Math.abs(x - st.x) < st.radius && Math.abs(y - st.y) < st.radius) {
        if (st.type === 'blood') {
          coat.blood = Math.min(1.0, coat.blood + 0.65);
        } else if (
          st.type === 'oil' ||
          st.type === 'culinary_oil' ||
          st.type === 'fuel' ||
          st.type === 'diesel' ||
          st.type === 'brake_fluid'
        ) {
          coat.oil = Math.min(1.0, coat.oil + 0.62);
        } else if (st.type === 'sand') {
          coat.sand = Math.min(1.0, coat.sand + 0.55);
        } else {
          coat.water = Math.min(1.0, coat.water + 0.48);
        }
        break;
      }
    }
  }
}

export interface EmitFootprintParams {
  world: GameWorld;
  x: number;
  y: number;
  angle: number;
  kind: FootprintKind;
  side: -1 | 1;
  scale: number;
  surfaceType: string;
  snowDepth: number;
  slushLevel: number;
  isWetGround: boolean;
  waterDepth: number;
  coat: SubstanceCoat;
  slipDrag?: number;
}

export function emitEntityFootprint(p: EmitFootprintParams): void {
  const {
    world,
    x,
    y,
    angle,
    kind,
    side,
    scale,
    surfaceType,
    snowDepth,
    slushLevel,
    isWetGround,
    waterDepth,
    coat,
  } = p;

  if (!world.footprints) world.footprints = [];

  // Deep water does not hold footprints on top
  if (waterDepth > 0.16) {
    absorbCoatingFromGround(world, coat, x, y, surfaceType, isWetGround, waterDepth);
    return;
  }

  absorbCoatingFromGround(world, coat, x, y, surfaceType, isWetGround, waterDepth);

  let substance: FootprintSubstance | null = null;
  let depth = 0;
  let alpha = 0;
  let maxAge = 75;
  let isWet = isWetGround || waterDepth > 0.02;
  let isSnowy = false;

  const isHardPavement = surfaceType === 'asphalt' || surfaceType === 'concrete';

  if (snowDepth > 0.08) {
    if (slushLevel > 0.25 && isHardPavement) {
      substance = 'slush';
      depth = Math.min(0.85, 0.26 + snowDepth * 0.55);
      alpha = Math.min(0.84, 0.36 + snowDepth * 0.46);
      isWet = true;
      isSnowy = true;
      maxAge = 65;
    } else {
      substance = 'snow';
      depth = Math.min(1.05, 0.28 + snowDepth * 0.72);
      alpha = Math.min(0.86, 0.38 + snowDepth * 0.48);
      isSnowy = true;
      maxAge = 105;
    }
  } else if (slushLevel > 0.18) {
    substance = 'slush';
    depth = Math.min(0.65, 0.20 + slushLevel * 0.40);
    alpha = Math.min(0.76, 0.32 + slushLevel * 0.40);
    isWet = true;
    isSnowy = true;
    maxAge = 55;
  } else if (surfaceType === 'mud') {
    substance = 'mud';
    depth = isWetGround ? 0.78 : 0.42;
    alpha = isWetGround ? 0.84 : 0.60;
    isWet = isWetGround;
    maxAge = 110;
  } else if (surfaceType === 'sand') {
    substance = 'sand';
    depth = isWetGround ? 0.62 : 0.46;
    alpha = isWetGround ? 0.74 : 0.56;
    maxAge = 70;
  } else if (surfaceType === 'dirt_road') {
    if (isWetGround) {
      substance = 'mud';
      depth = 0.54;
      alpha = 0.72;
      isWet = true;
      maxAge = 95;
    } else {
      substance = 'dirt';
      depth = 0.24;
      alpha = 0.44;
      maxAge = 65;
    }
  } else if (surfaceType === 'grass' && (isWetGround || p.scale >= 0.85)) {
    substance = 'grass';
    depth = isWetGround ? 0.30 : 0.16;
    alpha = isWetGround ? 0.54 : 0.28;
    maxAge = 55;
  } else if (isHardPavement || surfaceType === 'gravel_road' || surfaceType === 'indoor') {
    // Carried substance footprints onto dry asphalt / sidewalks / indoor floors
    if (coat.blood > 0.08) {
      substance = 'blood';
      depth = 0;
      alpha = Math.min(0.82, coat.blood * 0.85);
      maxAge = 60;
      coat.blood = Math.max(0, coat.blood - 0.10);
    } else if (coat.oil > 0.08) {
      substance = 'oil';
      depth = 0;
      alpha = Math.min(0.78, coat.oil * 0.80);
      isWet = true;
      maxAge = 75;
      coat.oil = Math.max(0, coat.oil - 0.09);
    } else if (coat.mud > 0.08) {
      substance = 'mud';
      depth = 0.04;
      alpha = Math.min(0.76, coat.mud * 0.78);
      isWet = coat.water > 0.2;
      maxAge = 65;
      coat.mud = Math.max(0, coat.mud - 0.11);
    } else if (coat.sand > 0.08) {
      substance = 'sand';
      depth = 0.02;
      alpha = Math.min(0.62, coat.sand * 0.64);
      maxAge = 45;
      coat.sand = Math.max(0, coat.sand - 0.13);
    } else if (coat.water > 0.12) {
      substance = 'water';
      depth = 0;
      alpha = Math.min(0.54, coat.water * 0.54);
      isWet = true;
      maxAge = 24;
      coat.water = Math.max(0, coat.water - 0.14);
    }
  }

  // Always slowly decay carried sole coatings when walking on dry hard surfaces
  if (!isWetGround && (isHardPavement || surfaceType === 'gravel_road' || surfaceType === 'indoor')) {
    coat.water = Math.max(0, coat.water - 0.05);
    coat.mud = Math.max(0, coat.mud - 0.04);
    coat.sand = Math.max(0, coat.sand - 0.06);
    coat.oil = Math.max(0, coat.oil - 0.03);
    coat.blood = Math.max(0, coat.blood - 0.03);
  }

  if (!substance || alpha < 0.04) return;

  world.footprints.push({
    x,
    y,
    angle,
    kind,
    substance,
    side,
    scale,
    depth,
    alpha,
    maxAlpha: alpha,
    age: 0,
    maxAge,
    isWet,
    isSnowy,
    slipDrag: p.slipDrag,
    seed: hashSeed(x, y, side + 3),
  });
}

export function emitCyclistWheelTrack(
  world: GameWorld,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  arcDist: number,
  surfaceType: string,
  snowDepth: number,
  slushLevel: number,
  isWetGround: boolean,
  coat: SubstanceCoat
) {
  if (!world.skidMarks) world.skidMarks = [];
  const segLen = Math.hypot(x2 - x1, y2 - y1);
  if (segLen < 0.5 || segLen > 60) return;

  absorbCoatingFromGround(world, coat, x2, y2, surfaceType, isWetGround, 0);

  const isHardPavement = surfaceType === 'asphalt' || surfaceType === 'concrete';
  if (snowDepth > 0.08 || slushLevel > 0.16) {
    world.skidMarks.push({
      x1,
      y1,
      x2,
      y2,
      alpha: Math.min(0.82, 0.35 + Math.max(snowDepth, slushLevel) * 0.45),
      color: isHardPavement ? '#334155' : '#7b92ae',
      bermColor: slushLevel > 0.25 ? '#cbd8e6' : '#eff6ff',
      grooveColor: isHardPavement ? '#273446' : '#5b728e',
      width: 1.55,
      depth: Math.min(0.45, 0.12 + snowDepth * 0.35),
      surfaceType,
      isSnowy: true,
      isWet: slushLevel > 0.20 || isWetGround,
      arcDist,
      trackKind: 'snow_rut',
      treadPattern: 'bicycle',
      seed: hashSeed(x1, y1, 9),
    });
  } else if (!isHardPavement) {
    const isMud = surfaceType === 'mud' || (surfaceType === 'dirt_road' && isWetGround);
    const isSand = surfaceType === 'sand';
    const isGrass = surfaceType === 'grass';
    if (isMud || isSand || surfaceType === 'dirt_road' || (isGrass && isWetGround)) {
      world.skidMarks.push({
        x1,
        y1,
        x2,
        y2,
        alpha: isMud ? 0.72 : isSand ? 0.56 : 0.42,
        color: isSand ? '#755326' : isMud ? '#1b0f08' : '#3a2414',
        bermColor: isSand ? '#c7a46b' : isGrass ? '#3c4e24' : '#52341f',
        grooveColor: isSand ? '#755326' : '#1b0f08',
        width: 1.5,
        depth: isMud ? 0.36 : isSand ? 0.28 : 0.14,
        surfaceType,
        isWet: isWetGround || isMud,
        arcDist,
        trackKind: 'bicycle',
        treadPattern: 'bicycle',
        seed: hashSeed(x1, y1, 11),
      });
    }
  } else if (coat.mud > 0.10 || coat.water > 0.15) {
    world.skidMarks.push({
      x1,
      y1,
      x2,
      y2,
      alpha: Math.min(0.55, Math.max(coat.mud, coat.water) * 0.52),
      color: coat.mud >= coat.water ? '#463222' : '#16202c',
      width: 1.45,
      depth: 0,
      surfaceType,
      isWet: coat.water > 0.15,
      arcDist,
      trackKind: 'bicycle',
      treadPattern: 'bicycle',
      seed: hashSeed(x1, y1, 12),
    });
    coat.mud = Math.max(0, coat.mud - segLen * 0.008);
    coat.water = Math.max(0, coat.water - segLen * 0.012);
  }
}

export function updateGroundFootprints(world: GameWorld, dt: number, windSpeed: number): void {
  if (!world.footprints || world.footprints.length === 0) return;
  const ww = getEffectiveWeatherWeights(world);
  const isRaining = world.weather === 'rain' || world.weather === 'storm' || ww.rain > 0.25;
  const isSnowing = world.weather === 'snow' || world.weather === 'blizzard' || ww.snow > 0.25;
  const windFactor = 1.0 + Math.min(1.6, windSpeed / 45);

  const list = world.footprints;
  let write = 0;
  for (let i = 0; i < list.length; i++) {
    const fp = list[i];
    let rate = 1.0;

    if (fp.substance === 'snow' || fp.substance === 'slush') {
      // Snowfall fills prints quickly; above-freezing melt clears them; freezing dry snow stays long
      const infill = 1.0 + ww.snow * 3.8 + ww.blizzard * 6.5 + (ww.snowCover < 0.06 && ww.roadSnowCover < 0.06 ? 7.5 : 0);
      rate = 0.65 * infill;
    } else if (fp.substance === 'water') {
      rate = isRaining ? 2.5 : 1.25 * windFactor;
    } else if (fp.substance === 'sand') {
      rate = (isRaining ? 2.2 : 0.9) * windFactor;
    } else if (fp.substance === 'mud' || fp.substance === 'dirt') {
      rate = isRaining ? 2.4 : 0.72;
    } else if (fp.substance === 'blood' || fp.substance === 'oil') {
      rate = isRaining ? 1.85 : 0.55;
    }

    if (isSnowing && !fp.isSnowy) {
      rate *= 1.8 + ww.snow * 2.5;
    }

    fp.age += dt * rate;
    if (fp.age >= fp.maxAge) continue;

    const fadeStart = fp.maxAge * 0.60;
    if (fp.age > fadeStart) {
      const k = 1.0 - (fp.age - fadeStart) / Math.max(0.1, fp.maxAge - fadeStart);
      fp.alpha = Math.max(0, fp.maxAlpha * k);
    }

    if (fp.alpha > 0.025) {
      list[write++] = fp;
    }
  }
  list.length = write;

  const limit = isMobileOrLowEndDevice() || performanceConfig.lowQualityRendering ? 500 : 1400;
  if (list.length > limit) {
    const drop = list.length - limit;
    for (let i = 0; i < limit; i++) {
      list[i] = list[i + drop];
    }
    list.length = limit;
  }
}
