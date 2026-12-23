/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  BladeClearedSwath,
  GameWorld,
  InputState,
  Player,
  SurfaceType,
  Vehicle,
} from './types';
import { sound } from './audio';
import { addPlayerNotification } from './items';
import { hasVehicleFrontBlade, hasVehicleRearBrush } from './vehicleAppearanceModifiers';
import { hasPtoDrive } from './ptoSystem';
import { emitWaterDisturbance, getUniversalWaterDepthAt } from './riverSystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import { SPEED_KMH_TO_PX_S, PX_S_TO_SPEED_KMH } from './vehicleHelpers';
import {
  computeEndStopCushion,
  computeFlowShare,
  computePumpFlowFactor,
  stepHydraulicVelocity,
} from './hydraulics';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const clampNegPos = (v: number) => Math.max(-1, Math.min(1, v));

function bladeHash2(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function bladeNoise2D(wx: number, wy: number, seed: number): number {
  const ix = Math.floor(wx);
  const iy = Math.floor(wy);
  const fx = wx - ix;
  const fy = wy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = bladeHash2(ix, iy, seed);
  const b = bladeHash2(ix + 1, iy, seed);
  const c = bladeHash2(ix, iy + 1, seed);
  const d = bladeHash2(ix + 1, iy + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-4) {
    const dx = px - ax;
    const dy = py - ay;
    return dx * dx + dy * dy;
  }
  const t = clamp01(((px - ax) * abx + (py - ay) * aby) / lenSq);
  const cx = ax + abx * t;
  const cy = ay + aby * t;
  const dx = px - cx;
  const dy = py - cy;
  return dx * dx + dy * dy;
}

export const TRACTOR_BLADE_SPECS = {
  widthMm: 2300,
  widthPx: 23.0,
  maxSwivelDeg: 28,
  maxSwivelRad: (28 * Math.PI) / 180, // ~0.4887 rad
  maxLiftCm: 52,
  groundContactThreshold: 0.52,
  floatTargetPos: 0.68, // Ground-contour float position (cleans snow/litter without gouging asphalt)
} as const;

export const TRACTOR_BRUSH_SPECS = {
  widthMm: 2000,
  widthPx: 20.0,
  fixedAngleDeg: 28,
  fixedAngleRad: (28 * Math.PI) / 180, // Fixed factory sweep angle (+28 deg to right road shoulder, non-swivelable)
  maxLiftCm: 38,
  groundContactThreshold: 0.56,
  workTargetPos: 0.84,
  spinRateRadS: 26.0,
} as const;

const LIFT_RATE = 0.62;
const SWIVEL_RATE = 0.72;
const SNOW_GRID_CELL_PX = 10;
const TURF_GRID_CELL_PX = 6;
const MAX_BLADE_SWATHS = 3200;

interface WorldBladeSpatialState {
  snowClearedCells: Map<number, number>; // 10x10 px cell -> 0..1 snow cleared
  turfCutCells: Map<number, number>;     // 6x6 px cell -> 0..1 grass/turf stripped
  lastSwathCount: number;
}

const worldSpatialMap = new WeakMap<GameWorld, WorldBladeSpatialState>();

function getSpatialKey(cx: number, cy: number): number {
  return ((cx & 0xffff) << 16) | (cy & 0xffff);
}

function getWorldBladeSpatial(world: GameWorld | null | undefined): WorldBladeSpatialState | null {
  if (!world) return null;
  let state = worldSpatialMap.get(world);
  const swathCount = world.bladeSwaths?.length ?? 0;
  if (!state) {
    state = {
      snowClearedCells: new Map(),
      turfCutCells: new Map(),
      lastSwathCount: 0,
    };
    worldSpatialMap.set(world, state);
  } else if (swathCount === 0 && state.lastSwathCount > 0) {
    state.snowClearedCells.clear();
    state.turfCutCells.clear();
  }
  state.lastSwathCount = swathCount;
  return state;
}

interface StampGridOptions {
  edgeValue?: number;
  chatterAmp?: number;
  roughness?: number;
  seed?: number;
  additive?: boolean;
}

function stampSegmentIntoGrid(
  grid: Map<number, number>,
  maxCells: number,
  cellPx: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfWidth: number,
  value: number,
  opts?: StampGridOptions
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const segLen = Math.hypot(dx, dy);
  const tx = segLen > 0.01 ? dx / segLen : 1;
  const ty = segLen > 0.01 ? dy / segLen : 0;
  const nx = -ty;
  const ny = tx;

  const edgeVal = opts?.edgeValue ?? value * 0.42;
  const chatterAmp = opts?.chatterAmp ?? 0.08;
  const roughness = opts?.roughness ?? 0.24;
  const seed = opts?.seed ?? 137;
  const additive = !!opts?.additive;

  const alongStep = Math.max(1.8, cellPx * 0.55);
  const latStep = Math.max(1.8, cellPx * 0.55);
  const alongSteps = Math.max(1, Math.ceil(segLen / alongStep));
  const latSteps = Math.max(1, Math.ceil(halfWidth / latStep));

  for (let a = 0; a <= alongSteps; a++) {
    const u = alongSteps === 0 ? 0.5 : a / alongSteps;
    const bx = x1 + dx * u;
    const by = y1 + dy * u;

    // Speed-dependent washboard bounce / skip factor along the path
    let alongMod = 1.0;
    if (chatterAmp > 0.01) {
      const chatterWave = Math.sin((bx * tx + by * ty) * 0.34 + bladeNoise2D(bx * 0.08, by * 0.08, seed + 17) * 3.1);
      const skipNoise = bladeNoise2D(bx * 0.14, by * 0.14, seed + 31);
      const skip = clamp01((chatterWave * 0.55 + (skipNoise - 0.5) * 0.9) * chatterAmp);
      alongMod = 1.0 - skip * 0.65;
    }

    for (let l = -latSteps; l <= latSteps; l++) {
      const latFrac = l / latSteps; // -1..+1
      const off = latFrac * halfWidth;
      const wx = bx + nx * off;
      const wy = by + ny * off;

      // Ragged edge boundary perturbation in world space so cleared borders are never ruler-straight
      const edgeNoise = bladeNoise2D(wx * 0.22, wy * 0.22, seed);
      const effAbsFrac = Math.abs(latFrac) + (edgeNoise - 0.5) * roughness;
      if (effAbsFrac > 1.04) continue;

      let cellTarget = value * alongMod;
      if (effAbsFrac > 0.72) {
        const edgeT = clamp01((effAbsFrac - 0.72) / 0.32);
        cellTarget = (value + (edgeVal - value) * edgeT) * alongMod;
      } else {
        // Subtle longitudinal blade/bristle streak variance inside the lane
        const laneVar = (bladeNoise2D(wx * 0.32, wy * 0.32, seed + 53) - 0.5) * 0.12;
        cellTarget = clamp01(cellTarget + laneVar);
      }

      const cx = Math.floor(wx / cellPx);
      const cy = Math.floor(wy / cellPx);
      const key = getSpatialKey(cx, cy);
      const prev = grid.get(key) ?? 0;
      const nextVal = additive
        ? clamp01(Math.max(prev, cellTarget, prev + cellTarget * 0.55))
        : Math.max(prev, cellTarget);

      if (nextVal > prev + 0.004) {
        if (!grid.has(key) && grid.size >= maxCells) {
          const oldest = grid.keys().next().value;
          if (oldest !== undefined) grid.delete(oldest);
        }
        grid.set(key, nextVal);
      }
    }
  }
}

export function getBladeSnowClearAt(world: GameWorld | null | undefined, wx: number, wy: number): number {
  const sp = getWorldBladeSpatial(world);
  if (!sp || sp.snowClearedCells.size === 0) return 0;
  const cx = Math.floor(wx / SNOW_GRID_CELL_PX);
  const cy = Math.floor(wy / SNOW_GRID_CELL_PX);
  return sp.snowClearedCells.get(getSpatialKey(cx, cy)) ?? 0;
}

export function getBladeTurfCutAt(world: GameWorld | null | undefined, wx: number, wy: number): number {
  const sp = getWorldBladeSpatial(world);
  if (!sp || sp.turfCutCells.size === 0) return 0;
  const cx = Math.floor(wx / TURF_GRID_CELL_PX);
  const cy = Math.floor(wy / TURF_GRID_CELL_PX);
  return sp.turfCutCells.get(getSpatialKey(cx, cy)) ?? 0;
}

export function isTractorVehicle(car: Vehicle | { type?: string } | null | undefined): boolean {
  if (!car?.type) return false;
  return (
    car.type === 'tractor_mtz82' ||
    car.type === 'tractor_mtz80' ||
    car.type === 'tractor_mtz80_old'
  );
}

export function isTractorWithBlade(car: Vehicle | { type?: string; frontAttachmentId?: string } | null | undefined): boolean {
  return isTractorVehicle(car) && hasVehicleFrontBlade(car);
}

export function isTractorWithBrush(car: Vehicle | { type?: string; rearAttachmentId?: string } | null | undefined): boolean {
  return isTractorVehicle(car) && hasVehicleRearBrush(car);
}

export function isTractorWithImplement(
  car: Vehicle | { type?: string; frontAttachmentId?: string; rearAttachmentId?: string } | null | undefined
): boolean {
  return isTractorWithBlade(car) || isTractorWithBrush(car);
}

export function ensureTractorBladeState(v: Vehicle): void {
  if (!isTractorWithBlade(v)) return;
  if (v.tractorBladePos === undefined || !Number.isFinite(v.tractorBladePos)) v.tractorBladePos = 0.18;
  if (v.tractorBladeAngle === undefined || !Number.isFinite(v.tractorBladeAngle)) v.tractorBladeAngle = 0;
  v.tractorBladePos = clamp01(v.tractorBladePos);
  v.tractorBladeAngle = clampNegPos(v.tractorBladeAngle);
}

export function stowTractorBladeForTransport(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBlade(v)) return;
  v.tractorBladeFloat = false;
  v.tractorBladePos = 0.08;
  v.tractorBladeAngle = 0;
  v._tractorBladePosVel = 0;
  v._tractorBladeAngleVel = 0;
  sound.playHydraulicHiss(0.24);
  if (player && player.currentVehicleId === v.id) {
    addPlayerNotification(player, 'Отвал переведён в транспортное положение', 'info');
  }
}

export function toggleTractorBladeFloat(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBlade(v)) return;
  if (!v.engineState?.engineRunning) {
    if (player && player.currentVehicleId === v.id) {
      addPlayerNotification(player, 'Заведите дизель для управления гидравликой', 'warning');
    }
    return;
  }
  const next = !v.tractorBladeFloat;
  v.tractorBladeFloat = next;
  if (!next && (v.tractorBladePos ?? 0) > TRACTOR_BLADE_SPECS.groundContactThreshold) {
    v.tractorBladePos = 0.24;
    v._tractorBladePosVel = -0.35;
  }
  sound.playHydraulicHiss(0.22);
  if (player && player.currentVehicleId === v.id) {
    addPlayerNotification(
      player,
      next ? 'Плавающий режим отвала включён (копирование рельефа)' : 'Плавающий режим отвала выключен',
      'info'
    );
  }
}

export function setTractorBladeCutMode(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBlade(v)) return;
  if (!v.engineState?.engineRunning) {
    if (player && player.currentVehicleId === v.id) {
      addPlayerNotification(player, 'Заведите дизель для управления гидравликой', 'warning');
    }
    return;
  }
  v.tractorBladeFloat = false;
  v.tractorBladePos = 0.86;
  v._tractorBladePosVel = 0.35;
  sound.playHydraulicHiss(0.22);
  if (player && player.currentVehicleId === v.id) {
    addPlayerNotification(player, 'Отвал заглублён для срезки дёрна и планировки грунта', 'info');
  }
}

export interface TractorBladeGeometry {
  pivotLocalX: number;
  bladeLocalX: number;
  bladeWidthPx: number;
  effSweepWidthPx: number;
  bladePos: number;
  bladeAngleNorm: number;
  bladeYawRad: number;
  worldPivotX: number;
  worldPivotY: number;
  worldCenterX: number;
  worldCenterY: number;
  worldLeftTipX: number;
  worldLeftTipY: number;
  worldRightTipX: number;
  worldRightTipY: number;
  /** Direction along blade normal pointing toward trailing discharge wing (-1 = pushes left, +1 = pushes right, 0 = straight) */
  sideDischargeSign: number;
  /** World-space unit vector along the blade edge pointing toward trailing discharge side */
  worldDischargeX: number;
  worldDischargeY: number;
  /** Height of cutting knife relative to ground (+52 cm raised .. -4 cm dug in) */
  bladeHeightCm: number;
  isScrapingGround: boolean;
  isFloatMode: boolean;
}

export function getTractorBladeGeometry(v: Vehicle): TractorBladeGeometry {
  const halfL = (v.length || 39) / 2;
  const bladePos = clamp01(v.tractorBladePos ?? 0.18);
  const bladeAngleNorm = clampNegPos(v.tractorBladeAngle ?? 0);
  const bladeYawRad = bladeAngleNorm * TRACTOR_BLADE_SPECS.maxSwivelRad;
  const bladeWidthPx = TRACTOR_BLADE_SPECS.widthPx;
  const halfBW = bladeWidthPx * 0.5;

  // Pivot yoke sits right ahead of the cast front ballast plates; lower drop tucks slightly back along the arc
  const pivotLocalX = halfL + 1.4;
  const reachOffsetX = 3.1 - bladePos * 0.55;
  const bladeLocalX = pivotLocalX + reachOffsetX;

  const cosV = Math.cos(v.angle || 0);
  const sinV = Math.sin(v.angle || 0);
  const cosB = Math.cos(bladeYawRad);
  const sinB = Math.sin(bladeYawRad);

  const localToWorld = (lx: number, ly: number): [number, number] => [
    v.x + cosV * lx - sinV * ly,
    v.y + sinV * lx + cosV * ly,
  ];

  // Blade board rotated by bladeYawRad around (pivotLocalX, 0) at local distance reachOffsetX
  const boardCenterLX = pivotLocalX + cosB * reachOffsetX;
  const boardCenterLY = sinB * reachOffsetX;

  const leftTipLX = boardCenterLX - sinB * (-halfBW);
  const leftTipLY = boardCenterLY + cosB * (-halfBW);
  const rightTipLX = boardCenterLX - sinB * halfBW;
  const rightTipLY = boardCenterLY + cosB * halfBW;

  const [worldPivotX, worldPivotY] = localToWorld(pivotLocalX, 0);
  const [worldCenterX, worldCenterY] = localToWorld(boardCenterLX, boardCenterLY);
  const [worldLeftTipX, worldLeftTipY] = localToWorld(leftTipLX, leftTipLY);
  const [worldRightTipX, worldRightTipY] = localToWorld(rightTipLX, rightTipLY);

  const sideDischargeSign = Math.abs(bladeAngleNorm) < 0.08 ? 0 : Math.sign(bladeAngleNorm);
  const edgeDirLX = -sinB * (sideDischargeSign || 1);
  const edgeDirLY = cosB * (sideDischargeSign || 1);
  const worldDischargeX = cosV * edgeDirLX - sinV * edgeDirLY;
  const worldDischargeY = sinV * edgeDirLX + cosV * edgeDirLY;

  const effSweepWidthPx = bladeWidthPx * Math.max(0.72, cosB);
  const bladeHeightCm = Math.round(TRACTOR_BLADE_SPECS.maxLiftCm * (1 - bladePos / 0.88));
  const isScrapingGround = bladePos > TRACTOR_BLADE_SPECS.groundContactThreshold;

  return {
    pivotLocalX,
    bladeLocalX,
    bladeWidthPx,
    effSweepWidthPx,
    bladePos,
    bladeAngleNorm,
    bladeYawRad,
    worldPivotX,
    worldPivotY,
    worldCenterX,
    worldCenterY,
    worldLeftTipX,
    worldLeftTipY,
    worldRightTipX,
    worldRightTipY,
    sideDischargeSign,
    worldDischargeX,
    worldDischargeY,
    bladeHeightCm,
    isScrapingGround,
    isFloatMode: !!v.tractorBladeFloat,
  };
}

export interface TractorBladePhysicsModifiers {
  active: boolean;
  longitudinalDragN: number;
  yawMoment: number;
  /** 0..0.48 fraction by which front axle normal load is unloaded when jamming blade deep */
  frontAxleUnloadFrac: number;
  maxCrawlPxS: number | null;
}

export function computeTractorBladePhysicsModifiers(
  v: Vehicle,
  world: GameWorld,
  surfaceType: SurfaceType,
  totalMassKg: number
): TractorBladePhysicsModifiers {
  if (!isTractorWithBlade(v)) {
    return { active: false, longitudinalDragN: 0, yawMoment: 0, frontAxleUnloadFrac: 0, maxCrawlPxS: null };
  }
  const bladePos = clamp01(v.tractorBladePos ?? 0.18);
  if (bladePos <= TRACTOR_BLADE_SPECS.groundContactThreshold) {
    return { active: false, longitudinalDragN: 0, yawMoment: 0, frontAxleUnloadFrac: 0, maxCrawlPxS: null };
  }

  const depthFrac = clamp01(
    (bladePos - TRACTOR_BLADE_SPECS.groundContactThreshold) / (1 - TRACTOR_BLADE_SPECS.groundContactThreshold)
  );
  const angleNorm = clampNegPos(v.tractorBladeAngle ?? 0);
  const angleCos = Math.cos(angleNorm * TRACTOR_BLADE_SPECS.maxSwivelRad);
  const speed = v.speed || 0;
  const speedAbs = Math.abs(speed);

  const weather = getEffectiveWeatherWeights(world);
  const hasSnow = (weather.snowCover ?? 0) > 0.08 || (weather.roadSnowCover ?? 0) > 0.08 || (weather.slushLevel ?? 0) > 0.14;
  const snowLoad = v._tractorBladeSnowLoad ?? 0;
  const soilLoad = v._tractorBladeSoilLoad ?? 0;
  const carryPenalty = 1.0 + snowLoad * 0.25 + soilLoad * 0.45;

  const isHard = surfaceType === 'asphalt' || surfaceType === 'concrete';
  const isFloatSkim = !!v.tractorBladeFloat || depthFrac < 0.42;

  let surfaceFactor = 0.68;
  if (isHard) {
    if (isFloatSkim) {
      surfaceFactor = hasSnow ? 0.24 : 0.14;
    } else {
      surfaceFactor = hasSnow ? 0.34 + depthFrac * 0.35 : 0.36 + depthFrac * 0.85;
    }
  } else if (surfaceType === 'mud' || surfaceType === 'dirt_road' || surfaceType === 'grass' || surfaceType === 'sand') {
    surfaceFactor = 0.78 + depthFrac * 0.82;
  } else if (surfaceType === 'gravel_road') {
    surfaceFactor = 0.72 + depthFrac * 0.62;
  }

  // Forward push builds material resistance; reverse drags edge slightly less
  const dirFactor = speed >= 0 ? 1.0 : 0.52;
  const baseForce = totalMassKg * (12.0 + depthFrac * 44.0) * surfaceFactor * carryPenalty * angleCos * dirFactor;
  const speedEngagement = Math.min(1.0, speedAbs / 5.5);
  const longitudinalDragN = speedAbs > 0.4 ? Math.sign(speed) * baseForce * speedEngagement : 0;

  // Angled moldboard pushes tractor nose subtly away from the leading cutting edge
  const yawSign = speed >= 0 ? -1 : 0.38;
  const yawMoment =
    speedAbs > 3.5 && Math.abs(angleNorm) > 0.1
      ? yawSign * angleNorm * (0.24 + depthFrac * 0.76) * surfaceFactor * Math.min(1.0, speedAbs / 38.0) * totalMassKg * 40.0
      : 0;

  // Down-forcing blade past float position unloads the MTZ's front steered tires
  const extraDig = clamp01((bladePos - 0.70) / 0.30);
  const frontAxleUnloadFrac = isFloatSkim ? 0 : extraDig * (isHard ? 0.48 : 0.34);

  const maxKmh = isHard
    ? hasSnow
      ? (isFloatSkim ? 19 : 15 - depthFrac * 5)
      : (isFloatSkim ? 22 : 15 - depthFrac * 7)
    : 13 - depthFrac * 6;
  const maxCrawlPxS = maxKmh * SPEED_KMH_TO_PX_S;

  return {
    active: true,
    longitudinalDragN,
    yawMoment,
    frontAxleUnloadFrac,
    maxCrawlPxS,
  };
}

function depositBladeMound(
  world: GameWorld,
  x: number,
  y: number,
  material: 'soil' | 'sand',
  amount: number
): void {
  if (!world.stains) world.stains = [];
  for (let i = world.stains.length - 1; i >= 0; i--) {
    const st = world.stains[i];
    if (st.type === material && Math.hypot(st.x - x, st.y - y) < 16) {
      st.radius = Math.min(st.maxRadius || 16, st.radius + 1.5 + amount * 2.2);
      st.alpha = Math.min(0.95, (st.alpha || 0.7) + 0.12);
      return;
    }
  }
  if (world.stains.length < 620) {
    world.stains.push({
      id: Math.random().toString(36).substring(2, 9),
      x,
      y,
      radius: 5.5 + amount * 3.5,
      maxRadius: 16,
      type: material,
      alpha: 0.9,
      life: 0,
      maxLife: 600,
    });
  }
}

export function updateTractorBlade(
  vehicle: Vehicle,
  input: InputState | null,
  world: GameWorld,
  dt: number,
  getSurfaceAt?: (x: number, y: number) => { type: SurfaceType },
  player?: Player
): void {
  if (!isTractorWithBlade(vehicle)) return;
  ensureTractorBladeState(vehicle);

  const safeDt = Math.max(0.0001, Math.min(0.05, dt));
  const hasPressure = !!vehicle.engineState?.engineRunning;

  let liftDir = 0;
  let swivelDir = 0;

  if (input && vehicle.isPlayerControlled && hasPressure) {
    if (input.tractorBladeDown) liftDir += 1;
    if (input.tractorBladeUp) liftDir -= 1;
    if (input.tractorBladeLeft) swivelDir -= 1;
    if (input.tractorBladeRight) swivelDir += 1;
  }

  // Manual height lever overrides float mode
  if (liftDir !== 0 && vehicle.tractorBladeFloat) {
    vehicle.tractorBladeFloat = false;
  }

  // Auto float servo when float mode active
  const curPos = vehicle.tractorBladePos ?? 0.18;
  if (hasPressure && vehicle.tractorBladeFloat && liftDir === 0) {
    const floatErr = TRACTOR_BLADE_SPECS.floatTargetPos - curPos;
    if (Math.abs(floatErr) > 0.008) {
      liftDir = Math.sign(floatErr) * Math.min(1.0, Math.abs(floatErr) * 5.0);
    }
  }

  const circuits = (Math.abs(liftDir) > 0.05 ? 1 : 0) + (swivelDir !== 0 ? 1 : 0);
  const pumpFlow = hasPressure
    ? computePumpFlowFactor(vehicle.engineState?.engineRPM, vehicle.engineTemp ?? 45)
    : 0;
  const hydScale = pumpFlow * computeFlowShare(Math.max(1, circuits), false);

  const curAngle = vehicle.tractorBladeAngle ?? 0;

  const liftGroundFactor = liftDir > 0 && curPos > 0.6 ? 0.72 : 1.0;
  const liftCushion = computeEndStopCushion(curPos, liftDir, 0.06);
  const targetPosVel =
    hasPressure && liftDir !== 0
      ? liftDir * LIFT_RATE * hydScale * liftGroundFactor * liftCushion
      : 0;

  const angleNorm01 = (curAngle + 1) * 0.5;
  const angleCushion = computeEndStopCushion(angleNorm01, swivelDir, 0.06);
  const groundSwivelDrag = curPos > 0.65 ? 0.68 : 1.0;
  const targetAngleVel =
    hasPressure && swivelDir !== 0
      ? swivelDir * SWIVEL_RATE * hydScale * groundSwivelDrag * angleCushion
      : 0;

  let nextPosVel = stepHydraulicVelocity(vehicle._tractorBladePosVel ?? 0, targetPosVel, 6.2, 8.8, safeDt);
  let nextAngleVel = stepHydraulicVelocity(vehicle._tractorBladeAngleVel ?? 0, targetAngleVel, 6.5, 9.2, safeDt);

  if (Math.abs(nextPosVel) > 1e-4) {
    const nextPos = clamp01(curPos + nextPosVel * safeDt);
    if ((nextPos <= 0 && nextPosVel < 0) || (nextPos >= 1 && nextPosVel > 0)) nextPosVel = 0;
    vehicle.tractorBladePos = nextPos;
  }
  if (Math.abs(nextAngleVel) > 1e-4) {
    const nextAngle = clampNegPos(curAngle + nextAngleVel * safeDt);
    if ((nextAngle <= -1 && nextAngleVel < 0) || (nextAngle >= 1 && nextAngleVel > 0)) nextAngleVel = 0;
    vehicle.tractorBladeAngle = nextAngle;
  }

  vehicle._tractorBladePosVel = nextPosVel;
  vehicle._tractorBladeAngleVel = nextAngleVel;

  if ((vehicle._tractorBladeCooldown ?? 0) > 0) {
    vehicle._tractorBladeCooldown = Math.max(0, (vehicle._tractorBladeCooldown ?? 0) - safeDt);
  }

  const geom = getTractorBladeGeometry(vehicle);
  const vehSpeed = vehicle.speed || 0;
  const speedAbs = Math.abs(vehSpeed);

  // If blade lifted clear of ground: reset bridging point & drop accumulated soil mound if loaded
  if (!geom.isScrapingGround) {
    vehicle._tractorBladePrevX = undefined;
    vehicle._tractorBladePrevY = undefined;
    if ((vehicle._tractorBladeSoilLoad ?? 0) > 0.28) {
      const tipX = geom.sideDischargeSign >= 0 ? geom.worldRightTipX : geom.worldLeftTipX;
      const tipY = geom.sideDischargeSign >= 0 ? geom.worldRightTipY : geom.worldLeftTipY;
      depositBladeMound(
        world,
        tipX + geom.worldDischargeX * 2.5,
        tipY + geom.worldDischargeY * 2.5,
        vehicle._tractorBladeSoilType || 'soil',
        vehicle._tractorBladeSoilLoad ?? 0.35
      );
      vehicle._tractorBladeSoilLoad = 0;
    } else if ((vehicle._tractorBladeSoilLoad ?? 0) > 0) {
      vehicle._tractorBladeSoilLoad = Math.max(0, (vehicle._tractorBladeSoilLoad ?? 0) - safeDt * 0.25);
    }
    if ((vehicle._tractorBladeSnowLoad ?? 0) > 0) {
      vehicle._tractorBladeSnowLoad = Math.max(0, (vehicle._tractorBladeSnowLoad ?? 0) - safeDt * 0.3);
    }
    return;
  }

  const depthFrac = clamp01(
    (geom.bladePos - TRACTOR_BLADE_SPECS.groundContactThreshold) /
      (1 - TRACTOR_BLADE_SPECS.groundContactThreshold)
  );
  const surfC = getSurfaceAt ? getSurfaceAt(geom.worldCenterX, geom.worldCenterY).type : 'dirt_road';
  const surfL = getSurfaceAt ? getSurfaceAt(geom.worldLeftTipX, geom.worldLeftTipY).type : surfC;
  const surfR = getSurfaceAt ? getSurfaceAt(geom.worldRightTipX, geom.worldRightTipY).type : surfC;
  const weather = getEffectiveWeatherWeights(world);
  const roadSnow = weather.roadSnowCover ?? 0;
  const groundSnow = weather.snowCover ?? 0;
  const slush = weather.slushLevel ?? 0;
  const isHardPavement =
    (surfC === 'asphalt' || surfC === 'concrete') &&
    surfL !== 'dirt_road' &&
    surfR !== 'dirt_road';

  const hasSnowOnSurface = isHardPavement
    ? roadSnow > 0.08 || slush > 0.14
    : groundSnow > 0.08 || roadSnow > 0.08 || slush > 0.14;

  const waterDepth = Math.max(
    getUniversalWaterDepthAt(world, geom.worldCenterX, geom.worldCenterY),
    getUniversalWaterDepthAt(world, geom.worldLeftTipX, geom.worldLeftTipY),
    getUniversalWaterDepthAt(world, geom.worldRightTipX, geom.worldRightTipY)
  );

  const trailingWingX = geom.sideDischargeSign >= 0 ? geom.worldRightTipX : geom.worldLeftTipX;
  const trailingWingY = geom.sideDischargeSign >= 0 ? geom.worldRightTipY : geom.worldLeftTipY;
  const isMoving = speedAbs > 1.8;
  const isDroppingHard = hasPressure && liftDir > 0 && curPos > 0.78;
  const cosV = Math.cos(vehicle.angle || 0);
  const sinV = Math.sin(vehicle.angle || 0);
  const dirSign = vehSpeed >= 0 ? 1 : -1;

  // 1. Disperse / sweep puddles along physical blade edge segment
  if (isMoving && world.puddles && world.puddles.length > 0) {
    for (let i = world.puddles.length - 1; i >= 0; i--) {
      const p = world.puddles[i];
      const maxR = Math.max(p.radiusX, p.radiusY);
      const reach = maxR + 4.5;
      if (distToSegmentSq(p.x, p.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= reach * reach) {
        const shrink = safeDt * Math.min(26, speedAbs * 0.48) * (0.45 + depthFrac * 0.55);
        p.radiusX = Math.max(0, p.radiusX - shrink);
        p.radiusY = Math.max(0, p.radiusY - shrink * 0.85);
        if ('alpha' in p) (p as any).alpha = Math.max(0.05, ((p as any).alpha ?? 0.65) - safeDt * 0.38);

        if (world.particles && world.particles.length < 420 && Math.random() < 0.45) {
          world.particles.push({
            x: (geom.worldCenterX + p.x) * 0.5,
            y: (geom.worldCenterY + p.y) * 0.5,
            vx: geom.worldDischargeX * (22 + Math.random() * 25) + cosV * vehSpeed * 0.35,
            vy: geom.worldDischargeY * (22 + Math.random() * 25) + sinV * vehSpeed * 0.35,
            radius: 1.6 + Math.random() * 2.0,
            color: '#93c5fd',
            alpha: 0.72,
            life: 0,
            maxLife: 0.38,
            type: 'water_spray',
          });
        }
        if ((vehicle._waterSpraySoundTimer ?? 0) <= 0) {
          vehicle._waterSpraySoundTimer = 0.28;
          sound.playWaterSpray(sound.vehicleSoundCoords(vehicle.x, vehicle.y, vehicle));
        }
        if (p.radiusX < 2.2 || p.radiusY < 2.2) {
          world.puddles.splice(i, 1);
        }
      }
    }
  }

  // 2. River / flood bow wave wake
  if (isMoving && waterDepth > 0.03) {
    const fwdX = cosV * dirSign;
    const fwdY = sinV * dirSign;
    const wakeVx = (fwdX * 0.7 + geom.worldDischargeX * 0.55) * Math.min(90, speedAbs * 0.9);
    const wakeVy = (fwdY * 0.7 + geom.worldDischargeY * 0.55) * Math.min(90, speedAbs * 0.9);
    emitWaterDisturbance(
      geom.worldCenterX,
      geom.worldCenterY,
      wakeVx,
      wakeVy,
      Math.max(8, geom.effSweepWidthPx * 0.52),
      Math.min(1.0, 0.38 + (speedAbs / 55) * 0.62),
      true,
      `blade_${vehicle.id}`,
      60
    );
    if (world.particles && world.particles.length < 420 && Math.random() < 0.55) {
      world.particles.push({
        x: trailingWingX,
        y: trailingWingY,
        vx: wakeVx * 0.45 + (Math.random() - 0.5) * 18,
        vy: wakeVy * 0.45 + (Math.random() - 0.5) * 18,
        radius: 1.8 + Math.random() * 2.4,
        color: '#bae6fd',
        alpha: 0.75,
        life: 0,
        maxLife: 0.42,
        type: 'water_spray',
      });
    }
  }

  // 3. Sweep loose street litter / leaves / trash ahead & toward wing tips along physical moldboard segment
  if (isMoving && world.litter && world.litter.length > 0) {
    const bladeHitR = 4.6;
    const bladeHitRSq = bladeHitR * bladeHitR;
    const boxReach = geom.effSweepWidthPx * 0.56 + bladeHitR;
    for (let i = world.litter.length - 1; i >= 0; i--) {
      const lit = world.litter[i];
      if ((lit as any).canopyFloating) continue;
      if (Math.abs(lit.x - geom.worldCenterX) > boxReach || Math.abs(lit.y - geom.worldCenterY) > boxReach) continue;
      if (distToSegmentSq(lit.x, lit.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) > bladeHitRSq) continue;

      const sideSign = geom.sideDischargeSign !== 0
        ? 0.82
        : ((lit.x - geom.worldCenterX) * (-sinV) + (lit.y - geom.worldCenterY) * cosV >= 0 ? 0.48 : -0.48);
      const nx = cosV * dirSign * 0.58 + geom.worldDischargeX * sideSign;
      const ny = sinV * dirSign * 0.58 + geom.worldDischargeY * sideSign;
      const lenN = Math.hypot(nx, ny) || 1;
      const pushSpeed = Math.max(20, speedAbs * 0.92);
      lit.vx = (nx / lenN) * pushSpeed + (Math.random() - 0.5) * 12;
      lit.vy = (ny / lenN) * pushSpeed + (Math.random() - 0.5) * 12;
      lit.rotationSpeed = (lit.rotationSpeed || 0) + (geom.sideDischargeSign || Math.sign(sideSign) || 1) * (10 + Math.random() * 14);
      lit.isAirborne = true;
      lit.airborneTimer = Math.max(lit.airborneTimer || 0, 0.28);

      const litAny = lit as { _bladeScrapeTime?: number };
      litAny._bladeScrapeTime = (litAny._bladeScrapeTime || 0) + safeDt;
      const isOrganicOrPaper = lit.type === 'leaf' || lit.type === 'paper' || lit.type === 'newspaper' || lit.type === 'wrapper' || lit.type === 'butt';
      if (litAny._bladeScrapeTime > (isOrganicOrPaper ? 0.52 : 1.35)) {
        world.litter.splice(i, 1);
      }
    }
  }

  // 4. Erase footprints strictly beneath the blade edge segment
  if (isMoving && world.footprints && world.footprints.length > 0) {
    const fpHitR = 3.6;
    const fpHitRSq = fpHitR * fpHitR;
    const boxReach = geom.effSweepWidthPx * 0.54 + fpHitR;
    for (let i = world.footprints.length - 1; i >= 0; i--) {
      const fp = world.footprints[i];
      if (Math.abs(fp.x - geom.worldCenterX) > boxReach || Math.abs(fp.y - geom.worldCenterY) > boxReach) continue;
      if (distToSegmentSq(fp.x, fp.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= fpHitRSq) {
        world.footprints.splice(i, 1);
      }
    }
  }

  // 5. Push / grade stains (sand heaps, soil heaps, oil/coolant/sewage, snow_footprint) along blade segment
  if (isMoving && world.stains && world.stains.length > 0) {
    const latFactor = geom.sideDischargeSign !== 0 ? 0.82 : 0.0;
    const boxReach = geom.effSweepWidthPx * 0.56 + 18;
    for (let i = world.stains.length - 1; i >= 0; i--) {
      const st = world.stains[i];
      const maxReach = 4.2 + st.radius;
      if (Math.abs(st.x - geom.worldCenterX) > boxReach || Math.abs(st.y - geom.worldCenterY) > boxReach) continue;
      if (distToSegmentSq(st.x, st.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) > maxReach * maxReach) continue;

      if (st.type === 'snow_footprint') {
        world.stains.splice(i, 1);
        continue;
      }

      if (st.type === 'sand' || st.type === 'soil' || st.type === 'sewage') {
        const pushStep = Math.min(28, speedAbs * safeDt * 1.18);
        const sideSpill = geom.sideDischargeSign !== 0
          ? 0
          : ((st.x - geom.worldCenterX) * (-sinV) + (st.y - geom.worldCenterY) * cosV >= 0 ? 0.24 : -0.24);
        st.x += cosV * dirSign * pushStep * (1 - latFactor * 0.38) + geom.worldDischargeX * pushStep * (latFactor + sideSpill);
        st.y += sinV * dirSign * pushStep * (1 - latFactor * 0.38) + geom.worldDischargeY * pushStep * (latFactor + sideSpill);
        st.radius = Math.max(2.0, st.radius - safeDt * 0.55);
        vehicle._tractorBladeSoilType = st.type === 'sand' ? 'sand' : 'soil';
        vehicle._tractorBladeSoilLoad = clamp01((vehicle._tractorBladeSoilLoad ?? 0) + safeDt * 0.65);
        if (st.radius <= 2.1) world.stains.splice(i, 1);
      } else {
        st.radius = Math.max(1.5, st.radius - safeDt * 5.0);
        if (st.radius < 2.2) world.stains.splice(i, 1);
      }
    }
  }

  // 6. Continuous swath clearing, rut leveling, turf scalping & particles
  if (!isMoving && !isDroppingHard) return;

  const prevX = vehicle._tractorBladePrevX;
  const prevY = vehicle._tractorBladePrevY;
  const moveDist = prevX !== undefined && prevY !== undefined ? Math.hypot(geom.worldCenterX - prevX, geom.worldCenterY - prevY) : 99;
  if (isMoving && moveDist < 2.4 && (vehicle._tractorBladeCooldown ?? 0) > 0) return;

  const backX = prevX !== undefined && prevY !== undefined && moveDist < 36
    ? prevX
    : geom.worldCenterX - cosV * dirSign * 4.5;
  const backY = prevX !== undefined && prevY !== undefined && moveDist < 36
    ? prevY
    : geom.worldCenterY - sinV * dirSign * 4.5;
  const frontX = geom.worldCenterX;
  const frontY = geom.worldCenterY;

  vehicle._tractorBladePrevX = frontX;
  vehicle._tractorBladePrevY = frontY;
  vehicle._tractorBladeCooldown = isMoving ? 0.065 : 0.24;

  if (!world.bladeSwaths) world.bladeSwaths = [];
  const swaths = world.bladeSwaths;
  const spatial = getWorldBladeSpatial(world);
  const sweepW = geom.effSweepWidthPx * 0.94;
  const halfSweepW = sweepW * 0.5;
  const segMidX = (backX + frontX) * 0.5;
  const segMidY = (backY + frontY) * 0.5;
  const speedKmh = speedAbs * PX_S_TO_SPEED_KMH;
  const freezeProg = weather.iceFreezeProgress ?? 0;
  const swathSeed = ((Math.floor(segMidX * 13) ^ Math.floor(segMidY * 31)) >>> 0) % 65535;

  // 6a. Level existing wheel ruts (world.skidMarks) beneath the blade sweep path
  if (isMoving && world.skidMarks && world.skidMarks.length > 0 && (hasSnowOnSurface || !isHardPavement)) {
    const rutReachSq = (halfSweepW + 2.5) * (halfSweepW + 2.5);
    for (let i = world.skidMarks.length - 1; i >= 0; i--) {
      const sm = world.skidMarks[i];
      const smx = (sm.x1 + sm.x2) * 0.5;
      const smy = (sm.y1 + sm.y2) * 0.5;
      const dSq = (smx - segMidX) * (smx - segMidX) + (smy - segMidY) * (smy - segMidY);
      if (dSq > rutReachSq) continue;
      if ((sm.depth ?? 0) < 0.7 || sm.trackKind === 'snow_rut' || sm.trackKind === 'compaction' || !isHardPavement) {
        world.skidMarks.splice(i, 1);
      } else {
        sm.alpha *= 0.45;
        if (sm.alpha < 0.12) world.skidMarks.splice(i, 1);
      }
    }
  }

  // 6b. Clear old displaced windrow banks from previous overlapping passes (single-side & dual-wing spillover)
  let absorbedPrevBank = 0;
  if (isMoving && swaths.length > 0) {
    const scanStart = Math.max(0, swaths.length - 500);
    for (let i = scanStart; i < swaths.length; i++) {
      const prevSw = swaths[i];
      if (prevSw.bankAmount <= 0.01) continue;
      const pMidX = (prevSw.x1 + prevSw.x2) * 0.5;
      const pMidY = (prevSw.y1 + prevSw.y2) * 0.5;
      const pdx = prevSw.x2 - prevSw.x1;
      const pdy = prevSw.y2 - prevSw.y1;
      const plen = Math.hypot(pdx, pdy) || 1;
      const pnx = -pdy / plen;
      const pny = pdx / plen;
      if (prevSw.dualWing) {
        const bLx = pMidX - pnx * prevSw.dischargeOffset;
        const bLy = pMidY - pny * prevSw.dischargeOffset;
        const bRx = pMidX + pnx * prevSw.dischargeOffset;
        const bRy = pMidY + pny * prevSw.dischargeOffset;
        if (
          Math.hypot(bLx - segMidX, bLy - segMidY) < halfSweepW + 2.5 ||
          Math.hypot(bRx - segMidX, bRy - segMidY) < halfSweepW + 2.5
        ) {
          absorbedPrevBank = Math.min(0.6, absorbedPrevBank + prevSw.bankAmount * 0.45);
          prevSw.bankAmount = 0;
        }
      } else if (prevSw.dischargeSide !== 0) {
        const bankX = pMidX + pnx * (prevSw.dischargeSide * prevSw.dischargeOffset);
        const bankY = pMidY + pny * (prevSw.dischargeSide * prevSw.dischargeOffset);
        if (Math.hypot(bankX - segMidX, bankY - segMidY) < halfSweepW + 2.5) {
          absorbedPrevBank = Math.min(0.6, absorbedPrevBank + prevSw.bankAmount * 0.45);
          prevSw.bankAmount = 0;
        }
      }
    }
  }

  // CASE A: Snow clearing on any snow-covered surface
  if (hasSnowOnSurface && waterDepth <= 0.03) {
    const snowIntensity = isHardPavement ? Math.max(roadSnow, slush * 0.75) : Math.max(groundSnow, roadSnow, slush * 0.75);
    vehicle._tractorBladeSnowLoad = clamp01(
      (vehicle._tractorBladeSnowLoad ?? 0) + 0.14 * Math.max(0.35, snowIntensity) + absorbedPrevBank * 0.5
    );

    // Physical blade clearing leaves compacted snow/frost ("накат"), especially in float mode, frost crust, or high speed
    const isStraight = geom.sideDischargeSign === 0;
    const excessSpeedFrac = clamp01((speedKmh - (geom.isFloatMode ? 11.0 : 13.0)) / 11.0);
    const residual = clamp01(
      0.16 +
      (geom.isFloatMode ? 0.14 : 0.0) +
      freezeProg * 0.18 +
      excessSpeedFrac * 0.22 -
      depthFrac * 0.12 -
      (isStraight ? 0 : 0.04)
    );
    const chatter = clamp01(
      0.06 +
      excessSpeedFrac * 0.44 +
      (isHardPavement && !geom.isFloatMode ? 0.09 : 0.0) +
      freezeProg * 0.16
    );
    const coreClear = clamp01(1.0 - residual);

    if (spatial) {
      stampSegmentIntoGrid(
        spatial.snowClearedCells,
        28000,
        SNOW_GRID_CELL_PX,
        backX,
        backY,
        frontX,
        frontY,
        halfSweepW,
        coreClear,
        {
          edgeValue: coreClear * 0.45,
          chatterAmp: chatter * 0.55,
          roughness: 0.28 + chatter * 0.16,
          seed: swathSeed,
          additive: true,
        }
      );
    }

    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    const hasTrailingBank = snowIntensity > 0.12 || absorbedPrevBank > 0.05;
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: sweepW,
      kind: 'snow_clear',
      surfaceType: surfC,
      isWet: slush > 0.16 || (weather.surfaceWetness ?? 0) > 0.16 || !isHardPavement,
      alpha: 0.92,
      dischargeSide: isStraight ? 0 : geom.sideDischargeSign,
      dischargeOffset: halfSweepW + 2.2,
      bankAmount: hasTrailingBank
        ? clamp01((isStraight ? 0.22 : 0.30) + snowIntensity * (isStraight ? 0.42 : 0.56) + absorbedPrevBank * 0.42)
        : 0,
      bermColor: slush > 0.30 ? '#cbd5e1' : '#f1f5f9',
      tool: 'blade',
      residual,
      chatter,
      roughness: clamp01(0.28 + chatter * 0.35),
      seed: swathSeed,
      dualWing: isStraight,
      toolAngle: (vehicle.angle || 0) + geom.bladeYawRad,
    });

    // Realistic snow powder / wet slush emission (NOT cyan water vapor for cold dry snow)
    if (world.particles && world.particles.length < 420 && isMoving && speedKmh > 3.2 && snowIntensity > 0.10) {
      const count = Math.min(4, 1 + Math.floor(speedKmh / 6.5));
      for (let i = 0; i < count; i++) {
        const emitSide = isStraight ? (i % 2 === 0 ? 1 : -1) : geom.sideDischargeSign;
        const tipX = emitSide >= 0 ? geom.worldRightTipX : geom.worldLeftTipX;
        const tipY = emitSide >= 0 ? geom.worldRightTipY : geom.worldLeftTipY;
        const disX = isStraight ? (-sinV * emitSide) : geom.worldDischargeX;
        const disY = isStraight ? (cosV * emitSide) : geom.worldDischargeY;
        const isSlushy = slush > 0.28 && freezeProg < 0.35;
        const emitWater = isSlushy && Math.random() < 0.45;
        world.particles.push({
          x: tipX + (Math.random() - 0.5) * 3.2,
          y: tipY + (Math.random() - 0.5) * 3.2,
          vx: disX * (14 + Math.random() * 20) + cosV * vehSpeed * 0.25 + (Math.random() - 0.5) * 12,
          vy: disY * (14 + Math.random() * 20) + sinV * vehSpeed * 0.25 + (Math.random() - 0.5) * 12,
          radius: emitWater ? (1.5 + Math.random() * 1.6) : (1.7 + Math.random() * 2.1),
          targetRadius: emitWater ? undefined : (4.2 + Math.random() * 3.8),
          z: 1.5 + Math.random() * 1.8,
          vz: 18 + Math.random() * 22,
          color: isSlushy ? '#cbd5e1' : (Math.random() < 0.5 ? '#f8fafc' : '#e2e8f0'),
          alpha: isSlushy ? 0.78 : 0.88,
          initialAlpha: isSlushy ? 0.78 : 0.88,
          life: 0,
          maxLife: emitWater ? 0.34 : (0.44 + Math.random() * 0.22),
          shapeSeed: Math.floor(Math.random() * 1024),
          type: emitWater ? 'water_spray' : 'snow_spray',
        });
      }
    }
    return;
  }

  // CASE B: Soft ground (grass turf stripping, dirt road, gravel, sand, mud grading)
  if (!isHardPavement && waterDepth <= 0.04) {
    const isGrass = surfC === 'grass';
    const isSand = surfC === 'sand';
    const isGravel = surfC === 'gravel_road';
    const isMud = surfC === 'mud';
    const soilWet = isMud || (weather.soilMoisture ?? 0) > 0.40;

    // On grass, scalping turf requires deeper setting than gentle float skim, OR explicit deep cut
    const isTurfCut = isGrass && geom.bladePos > 0.62;
    if (isGrass && !isTurfCut) {
      // Skimming grass lightly without cutting sod: no soil swath
      return;
    }

    vehicle._tractorBladeSoilType = isSand ? 'sand' : 'soil';
    vehicle._tractorBladeSoilLoad = clamp01(
      (vehicle._tractorBladeSoilLoad ?? 0) + (isTurfCut ? 0.14 : 0.11) + absorbedPrevBank * 0.4
    );

    const excessSpeedFrac = clamp01((speedKmh - 8.5) / 8.5);
    const chatter = clamp01(0.08 + excessSpeedFrac * 0.42);
    const isStraight = geom.sideDischargeSign === 0;

    if (isTurfCut && spatial) {
      stampSegmentIntoGrid(
        spatial.turfCutCells,
        36000,
        TURF_GRID_CELL_PX,
        backX,
        backY,
        frontX,
        frontY,
        halfSweepW,
        0.58 + depthFrac * 0.42,
        {
          edgeValue: 0.26,
          chatterAmp: chatter * 0.45,
          roughness: 0.36,
          seed: swathSeed + 19,
          additive: true,
        }
      );
    }

    const swathKind: BladeClearedSwath['kind'] = isTurfCut
      ? 'turf_strip'
      : isSand
      ? 'grade_sand'
      : isGravel
      ? 'grade_gravel'
      : 'grade_earth';

    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: sweepW,
      kind: swathKind,
      surfaceType: surfC,
      isWet: soilWet,
      alpha: 0.88,
      dischargeSide: isStraight ? 0 : geom.sideDischargeSign,
      dischargeOffset: halfSweepW + 2.0,
      bankAmount: depthFrac > 0.22
        ? clamp01((isStraight ? 0.22 : 0.28) + depthFrac * (isStraight ? 0.40 : 0.55) + absorbedPrevBank * 0.35)
        : 0,
      bermColor: isSand ? '#d97706' : isGravel ? '#71717a' : soilWet ? '#331f11' : '#573b22',
      tool: 'blade',
      residual: isTurfCut ? 0.12 : 0.16,
      chatter,
      roughness: isTurfCut ? 0.55 : 0.38,
      seed: swathSeed,
      dualWing: isStraight,
      toolAngle: (vehicle.angle || 0) + geom.bladeYawRad,
    });

    // Overflow spills into physical soil/sand mound when blade gets full
    if ((vehicle._tractorBladeSoilLoad ?? 0) >= 0.94 && isMoving) {
      depositBladeMound(
        world,
        trailingWingX + geom.worldDischargeX * 2.8,
        trailingWingY + geom.worldDischargeY * 2.8,
        isSand ? 'sand' : 'soil',
        0.48
      );
      vehicle._tractorBladeSoilLoad = 0.38;
    }

    if (world.particles && world.particles.length < 420 && isMoving) {
      const count = isSand || isGravel ? 2 : 3;
      for (let i = 0; i < count; i++) {
        const emitSide = isStraight ? (i % 2 === 0 ? 1 : -1) : geom.sideDischargeSign;
        const tipX = emitSide >= 0 ? geom.worldRightTipX : geom.worldLeftTipX;
        const tipY = emitSide >= 0 ? geom.worldRightTipY : geom.worldLeftTipY;
        const disX = isStraight ? (-sinV * emitSide) : geom.worldDischargeX;
        const disY = isStraight ? (cosV * emitSide) : geom.worldDischargeY;
        const isSodClump = isTurfCut && i === 0;
        world.particles.push({
          x: tipX + (Math.random() - 0.5) * 4,
          y: tipY + (Math.random() - 0.5) * 4,
          vx: disX * (13 + Math.random() * 18) + (Math.random() - 0.5) * 14,
          vy: disY * (13 + Math.random() * 18) + (Math.random() - 0.5) * 14,
          radius: isSodClump ? (2.0 + Math.random() * 1.4) : (1.5 + Math.random() * 1.8),
          z: 1.2 + Math.random() * 1.6,
          vz: 22 + Math.random() * 24,
          isWet: soilWet,
          color: isSodClump ? '#365314' : isSand ? '#d97706' : isGravel ? '#78716c' : soilWet ? '#3b2615' : '#573b22',
          secondaryColor: isSodClump ? '#3b2615' : undefined,
          alpha: 0.88,
          initialAlpha: 0.88,
          life: 0,
          maxLife: isSand || isGravel ? 0.44 : 0.68,
          shapeSeed: Math.floor(Math.random() * 1024),
          type: isSand || isGravel ? (i === 0 ? 'dust' : 'mud_clod') : 'mud_clod',
        });
      }
    }
    return;
  }

  // CASE C: Clean dry pavement forced deep past float (blade edge sparks + subtle scrape)
  if (isHardPavement && !vehicle.tractorBladeFloat && (geom.bladePos > 0.84 || isDroppingHard)) {
    if (isMoving) {
      if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
      swaths.push({
        x1: backX,
        y1: backY,
        x2: frontX,
        y2: frontY,
        width: geom.effSweepWidthPx * 0.86,
        kind: 'pavement_scrape',
        surfaceType: surfC,
        alpha: 0.25 + depthFrac * 0.2,
        dischargeSide: 0,
        dischargeOffset: 0,
        bankAmount: 0,
        tool: 'blade',
        chatter: clamp01(0.2 + excessKmhFrac(speedKmh) * 0.5),
        seed: swathSeed,
      });
    }
    if (world.particles && world.particles.length < 420 && speedAbs > 6.5) {
      for (let s = 0; s < 3; s++) {
        const tipX = s % 2 === 0 ? geom.worldLeftTipX : geom.worldRightTipX;
        const tipY = s % 2 === 0 ? geom.worldLeftTipY : geom.worldRightTipY;
        world.particles.push({
          x: (tipX + geom.worldCenterX) * 0.5 + (Math.random() - 0.5) * 5,
          y: (tipY + geom.worldCenterY) * 0.5 + (Math.random() - 0.5) * 5,
          vx: -cosV * dirSign * (18 + Math.random() * 24) + (Math.random() - 0.5) * 20,
          vy: -sinV * dirSign * (18 + Math.random() * 24) + (Math.random() - 0.5) * 20,
          radius: 1.35,
          color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
          alpha: 0.95,
          life: 0,
          maxLife: 0.26,
          type: 'spark',
        });
      }
      if (player && player.currentVehicleId === vehicle.id && Math.random() < 0.08) {
        addPlayerNotification(player, 'Нож искрит по сухому асфальту — включите плавающий режим [F]', 'warning');
      }
    }
  }
}

function excessKmhFrac(speedKmh: number): number {
  return clamp01((speedKmh - 12.0) / 10.0);
}

// ============================================================================
// MTZ REAR 3-POINT HITCH ROTARY SWEEPER BRUSH (ЩЁТКА МК-454 С ПРИВОДОМ ОТ ВОМ)
// ============================================================================

export function ensureTractorBrushState(v: Vehicle): void {
  if (!isTractorWithBrush(v)) return;
  if (v.tractorBrushPos === undefined || !Number.isFinite(v.tractorBrushPos)) v.tractorBrushPos = 0.14;
  v.tractorBrushPos = clamp01(v.tractorBrushPos);
}

export function toggleTractorBrushWork(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBrush(v)) return;
  if (!v.engineState?.engineRunning) {
    if (player && player.currentVehicleId === v.id) {
      addPlayerNotification(player, 'Заведите дизель для управления задней навеской', 'warning');
    }
    return;
  }
  ensureTractorBrushState(v);
  const currentlyDown = (v.tractorBrushPos ?? 0.14) >= TRACTOR_BRUSH_SPECS.groundContactThreshold;
  if (currentlyDown) {
    v.tractorBrushPos = 0.08;
    v._tractorBrushPosVel = -0.4;
  } else {
    v.tractorBrushPos = TRACTOR_BRUSH_SPECS.workTargetPos;
    v._tractorBrushPosVel = 0.4;
  }
  sound.playHydraulicHiss(0.22);
  if (player && player.currentVehicleId === v.id) {
    addPlayerNotification(
      player,
      currentlyDown
        ? 'Задняя щётка поднята в транспортное положение'
        : hasPtoDrive(v)
        ? 'Задняя щётка опущена и работает от ВОМ'
        : 'Задняя щётка опущена — включите ВОМ [P] для вращения и чистки',
      currentlyDown || hasPtoDrive(v) ? 'info' : 'warning'
    );
  }
}

export interface TractorBrushGeometry {
  brushLocalX: number;
  brushWidthPx: number;
  effSweepWidthPx: number;
  brushPos: number;
  brushYawRad: number;
  worldCenterX: number;
  worldCenterY: number;
  worldLeftTipX: number;
  worldLeftTipY: number;
  worldRightTipX: number;
  worldRightTipY: number;
  sideDischargeSign: number;
  worldDischargeX: number;
  worldDischargeY: number;
  brushHeightCm: number;
  isBrushingGround: boolean;
  spinAngle: number;
}

export function getTractorBrushGeometry(v: Vehicle): TractorBrushGeometry {
  const halfL = (v.length || 39) / 2;
  const brushPos = clamp01(v.tractorBrushPos ?? 0.14);
  const brushYawRad = TRACTOR_BRUSH_SPECS.fixedAngleRad;
  const brushWidthPx = TRACTOR_BRUSH_SPECS.widthPx;
  const halfBW = brushWidthPx * 0.5;
  // Clear rear 15.5R38 tires cleanly at the fixed 28 deg sweep angle
  const brushLocalX = -halfL - 6.4 - brushPos * 0.45;
  const cosV = Math.cos(v.angle || 0);
  const sinV = Math.sin(v.angle || 0);
  const cosB = Math.cos(brushYawRad);
  const sinB = Math.sin(brushYawRad);

  const localToWorld = (lx: number, ly: number): [number, number] => [
    v.x + cosV * lx - sinV * ly,
    v.y + sinV * lx + cosV * ly,
  ];

  const leftTipLX = brushLocalX - sinB * (-halfBW);
  const leftTipLY = cosB * (-halfBW);
  const rightTipLX = brushLocalX - sinB * halfBW;
  const rightTipLY = cosB * halfBW;

  const [worldCenterX, worldCenterY] = localToWorld(brushLocalX, 0);
  const [worldLeftTipX, worldLeftTipY] = localToWorld(leftTipLX, leftTipLY);
  const [worldRightTipX, worldRightTipY] = localToWorld(rightTipLX, rightTipLY);

  const sideDischargeSign = 1;
  const edgeDirLX = -sinB;
  const edgeDirLY = cosB;
  const worldDischargeX = cosV * edgeDirLX - sinV * edgeDirLY;
  const worldDischargeY = sinV * edgeDirLX + cosV * edgeDirLY;

  const effSweepWidthPx = brushWidthPx * Math.max(0.75, cosB);
  const isBrushingGround = brushPos >= TRACTOR_BRUSH_SPECS.groundContactThreshold;
  const clearanceFrac = clamp01(1 - brushPos / TRACTOR_BRUSH_SPECS.groundContactThreshold);
  const brushHeightCm = isBrushingGround ? 0 : Math.round(clearanceFrac * TRACTOR_BRUSH_SPECS.maxLiftCm);
  return {
    brushLocalX,
    brushWidthPx,
    effSweepWidthPx,
    brushPos,
    brushYawRad,
    worldCenterX,
    worldCenterY,
    worldLeftTipX,
    worldLeftTipY,
    worldRightTipX,
    worldRightTipY,
    sideDischargeSign,
    worldDischargeX,
    worldDischargeY,
    brushHeightCm,
    isBrushingGround,
    spinAngle: v._tractorBrushSpinAngle ?? 0,
  };
}

export interface TractorBrushPhysicsModifier {
  longitudinalDragN: number;
  yawMoment: number;
  maxCrawlPxS: number | null;
}

export function computeTractorBrushPhysicsModifiers(
  vehicle: Vehicle,
  world: GameWorld,
  _surfaceType: string,
  vehicleMassKg: number
): TractorBrushPhysicsModifier {
  if (!isTractorWithBrush(vehicle)) {
    return { longitudinalDragN: 0, yawMoment: 0, maxCrawlPxS: null };
  }
  const geom = getTractorBrushGeometry(vehicle);
  if (!geom.isBrushingGround) {
    return { longitudinalDragN: 0, yawMoment: 0, maxCrawlPxS: null };
  }
  const depthFrac = clamp01(
    (geom.brushPos - TRACTOR_BRUSH_SPECS.groundContactThreshold) /
      (1 - TRACTOR_BRUSH_SPECS.groundContactThreshold)
  );
  const speed = vehicle.speed || 0;
  const ptoOn = hasPtoDrive(vehicle);
  const weather = getEffectiveWeatherWeights(world);
  const deepUnplowedSnow =
    Math.max(weather.roadSnowCover ?? 0, weather.snowCover ?? 0) > 0.45 &&
    getBladeSnowClearAt(world, geom.worldCenterX, geom.worldCenterY) < 0.35;

  const baseDrag = (ptoOn ? 0.14 + depthFrac * 0.16 : 0.36 + depthFrac * 0.28) + (deepUnplowedSnow ? 0.22 : 0);
  const speedFactor = Math.min(1.0, Math.abs(speed) / 14);
  const longitudinalDragN =
    Math.sign(speed) * speedFactor * vehicleMassKg * 9.81 * baseDrag;
  const yawMoment =
    ptoOn && geom.sideDischargeSign !== 0 ? Math.sign(speed) * speedFactor * geom.sideDischargeSign * 420 : 0;
  const maxKmh = deepUnplowedSnow ? (ptoOn ? 8.5 : 6.0) : (ptoOn ? 14.5 : 10.5);
  const maxCrawlPxS = maxKmh * SPEED_KMH_TO_PX_S;
  return { longitudinalDragN, yawMoment, maxCrawlPxS };
}

export function updateTractorBrush(
  vehicle: Vehicle,
  input: InputState | null | undefined,
  world: GameWorld,
  dt: number,
  getSurfaceAt: ((wx: number, wy: number) => { type: string }) | null,
  player: Player | null
): void {
  if (!isTractorWithBrush(vehicle)) return;
  ensureTractorBrushState(vehicle);

  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const isRunning = !!vehicle.engineState?.engineRunning;
  const hasPressure = isRunning && !vehicle.engineState?.isSeized;
  const curPos = vehicle.tractorBrushPos ?? 0.14;

  const liftDir = input ? (input.tractorBrushDown ? 1 : 0) - (input.tractorBrushUp ? 1 : 0) : 0;
  const pumpFactor = hasPressure ? computePumpFlowFactor(vehicle.engineState?.engineRPM ?? 800, vehicle.engineTemp ?? 45) : 0;
  const activeCount = (liftDir !== 0 ? 1 : 0) + (input?.tractorBladeUp || input?.tractorBladeDown ? 1 : 0);
  const share = computeFlowShare(Math.max(1, activeCount));

  let targetPosVel = 0;
  if (hasPressure && liftDir !== 0) {
    targetPosVel = liftDir * LIFT_RATE * pumpFactor * share * computeEndStopCushion(curPos, liftDir);
  }
  let nextPosVel = stepHydraulicVelocity(vehicle._tractorBrushPosVel ?? 0, targetPosVel, 6.0, 9.0, safeDt);
  if (Math.abs(nextPosVel) > 0.0005) {
    const nextPos = clamp01(curPos + nextPosVel * safeDt);
    if ((nextPos === 0 && nextPosVel < 0) || (nextPos === 1 && nextPosVel > 0)) nextPosVel = 0;
    vehicle.tractorBrushPos = nextPos;
  }
  vehicle._tractorBrushPosVel = nextPosVel;

  const ptoDriven = hasPtoDrive(vehicle);
  if (ptoDriven) {
    const rpmFactor = 0.72 + clamp01((vehicle.engineState?.engineRPM ?? 900) / 1800) * 0.48;
    vehicle._tractorBrushSpinAngle = ((vehicle._tractorBrushSpinAngle ?? 0) + TRACTOR_BRUSH_SPECS.spinRateRadS * rpmFactor * safeDt) % (Math.PI * 2);
  }

  vehicle._tractorBrushCooldown = Math.max(0, (vehicle._tractorBrushCooldown ?? 0) - safeDt);
  vehicle._tractorBrushPtoWarnTimer = Math.max(0, (vehicle._tractorBrushPtoWarnTimer ?? 0) - safeDt);

  const geom = getTractorBrushGeometry(vehicle);
  if (!geom.isBrushingGround) {
    vehicle._tractorBrushPrevX = undefined;
    vehicle._tractorBrushPrevY = undefined;
    vehicle._tractorBrushLoad = Math.max(0, (vehicle._tractorBrushLoad ?? 0) - safeDt * 0.45);
    return;
  }

  const vehSpeed = vehicle.speed || 0;
  const speedAbs = Math.abs(vehSpeed);
  const speedKmh = speedAbs * PX_S_TO_SPEED_KMH;
  const isMoving = speedAbs > 1.6;

  if (!ptoDriven) {
    if (isMoving && player && player.currentVehicleId === vehicle.id && vehicle._tractorBrushPtoWarnTimer <= 0) {
      vehicle._tractorBrushPtoWarnTimer = 9.0;
      addPlayerNotification(player, 'Задняя щётка опущена — включите ВОМ [P] для активной чистки', 'warning');
    }
    return;
  }

  const cosV = Math.cos(vehicle.angle || 0);
  const sinV = Math.sin(vehicle.angle || 0);
  const dirSign = vehSpeed >= 0 ? 1 : -1;
  const dischargeTipX = geom.sideDischargeSign < 0 ? geom.worldLeftTipX : geom.worldRightTipX;
  const dischargeTipY = geom.sideDischargeSign < 0 ? geom.worldLeftTipY : geom.worldRightTipY;
  const dischargeDirX = geom.sideDischargeSign !== 0 ? geom.worldDischargeX : -sinV;
  const dischargeDirY = geom.sideDischargeSign !== 0 ? geom.worldDischargeY : cosV;

  const surfC = getSurfaceAt ? getSurfaceAt(geom.worldCenterX, geom.worldCenterY).type : 'asphalt';
  const weather = getEffectiveWeatherWeights(world);
  const roadSnow = weather.roadSnowCover ?? 0;
  const groundSnow = weather.snowCover ?? 0;
  const slush = weather.slushLevel ?? 0;
  const freezeProg = weather.iceFreezeProgress ?? 0;
  const isHardPavement = surfC === 'asphalt' || surfC === 'concrete';
  const maxSnowDepth = isHardPavement ? Math.max(roadSnow, slush * 0.7) : Math.max(groundSnow, roadSnow, slush * 0.7);
  const hasSnow = isHardPavement ? roadSnow > 0.05 || slush > 0.1 : groundSnow > 0.05 || roadSnow > 0.05 || slush > 0.1;
  const isRoadWet = slush > 0.14 || (weather.surfaceWetness ?? 0) > 0.16 || (weather.rain ?? 0) > 0.08;
  let splashedWetPuddle = false;

  // Tighter drum contact radius when parked vs moving forward
  const drumHitMargin = isMoving ? 3.8 : 2.1;
  const drumBoxReach = geom.effSweepWidthPx * 0.56 + drumHitMargin;

  // 1. Disperse/dry puddles strictly under the spinning drum segment
  if (world.puddles && world.puddles.length > 0) {
    for (let i = world.puddles.length - 1; i >= 0; i--) {
      const p = world.puddles[i];
      const maxR = Math.max(p.radiusX, p.radiusY);
      const reach = maxR + drumHitMargin;
      if (Math.abs(p.x - geom.worldCenterX) > drumBoxReach + maxR || Math.abs(p.y - geom.worldCenterY) > drumBoxReach + maxR) continue;
      if (distToSegmentSq(p.x, p.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= reach * reach) {
        splashedWetPuddle = true;
        const shrink = safeDt * (isMoving ? 18.0 : 5.5);
        p.radiusX = Math.max(0, p.radiusX - shrink);
        p.radiusY = Math.max(0, p.radiusY - shrink * 0.85);
        if (world.particles && world.particles.length < 420 && Math.random() < (isMoving ? 0.52 : 0.25)) {
          world.particles.push({
            x: dischargeTipX,
            y: dischargeTipY,
            vx: dischargeDirX * (20 + Math.random() * 18) + (Math.random() - 0.5) * 10,
            vy: dischargeDirY * (20 + Math.random() * 18) + (Math.random() - 0.5) * 10,
            radius: 1.5 + Math.random() * 1.6,
            color: '#93c5fd',
            alpha: 0.68,
            life: 0,
            maxLife: 0.34,
            type: 'water_spray',
          });
        }
        if (p.radiusX < 2.2 || p.radiusY < 2.2) world.puddles.splice(i, 1);
      }
    }
  }

  // 2. Sweep litter ahead/sideways under spinning bristles (requires movement or direct drum contact)
  if (world.litter && world.litter.length > 0) {
    const litRSq = drumHitMargin * drumHitMargin;
    for (let i = world.litter.length - 1; i >= 0; i--) {
      const lit = world.litter[i];
      if ((lit as any).canopyFloating) continue;
      if (Math.abs(lit.x - geom.worldCenterX) > drumBoxReach || Math.abs(lit.y - geom.worldCenterY) > drumBoxReach) continue;
      if (distToSegmentSq(lit.x, lit.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= litRSq) {
        if (isMoving || Math.random() < safeDt * 4.5) {
          world.litter.splice(i, 1);
        }
      }
    }
  }

  // 3. Scrub footprints & stains under brush drum segment
  if (isMoving && world.footprints && world.footprints.length > 0) {
    const fpRSq = 3.2 * 3.2;
    for (let i = world.footprints.length - 1; i >= 0; i--) {
      const fp = world.footprints[i];
      if (Math.abs(fp.x - geom.worldCenterX) > drumBoxReach || Math.abs(fp.y - geom.worldCenterY) > drumBoxReach) continue;
      if (distToSegmentSq(fp.x, fp.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= fpRSq) {
        world.footprints.splice(i, 1);
      }
    }
  }

  let kickedGranularStain: 'sand' | 'soil' | null = null;
  if (world.stains && world.stains.length > 0) {
    const scrubRate = isMoving ? 8.5 : 2.2;
    for (let i = world.stains.length - 1; i >= 0; i--) {
      const st = world.stains[i];
      const reach = drumHitMargin + st.radius;
      if (Math.abs(st.x - geom.worldCenterX) > drumBoxReach + st.radius || Math.abs(st.y - geom.worldCenterY) > drumBoxReach + st.radius) continue;
      if (distToSegmentSq(st.x, st.y, geom.worldLeftTipX, geom.worldLeftTipY, geom.worldRightTipX, geom.worldRightTipY) <= reach * reach) {
        if (st.type === 'sand' || st.type === 'soil') {
          kickedGranularStain = st.type;
        }
        st.radius = Math.max(0, st.radius - safeDt * scrubRate);
        if (st.radius < 2.0) world.stains.splice(i, 1);
      }
    }
  }

  if (kickedGranularStain && world.particles && world.particles.length < 420 && Math.random() < 0.65) {
    world.particles.push({
      x: dischargeTipX + (Math.random() - 0.5) * 3,
      y: dischargeTipY + (Math.random() - 0.5) * 3,
      vx: dischargeDirX * (22 + Math.random() * 20) - cosV * 6 + (Math.random() - 0.5) * 10,
      vy: dischargeDirY * (22 + Math.random() * 20) - sinV * 6 + (Math.random() - 0.5) * 10,
      radius: 1.7 + Math.random() * 1.8,
      targetRadius: 8.5 + Math.random() * 5.0,
      color: kickedGranularStain === 'sand' ? '#d97706' : '#78716c',
      alpha: 0.68,
      initialAlpha: 0.68,
      life: 0,
      maxLife: 0.45,
      shapeSeed: Math.floor(Math.random() * 1024),
      type: 'dust',
    });
  }

  // 4. Scrub shallow skidMarks / snow ruts & sweep snow / slush / dust swath
  if (!isMoving) return;
  const prevX = vehicle._tractorBrushPrevX;
  const prevY = vehicle._tractorBrushPrevY;
  const moveDist = prevX !== undefined && prevY !== undefined ? Math.hypot(geom.worldCenterX - prevX, geom.worldCenterY - prevY) : 99;
  if (moveDist < 2.2 && vehicle._tractorBrushCooldown > 0) return;

  const backX = prevX !== undefined && prevY !== undefined && moveDist < 36
    ? prevX
    : geom.worldCenterX - cosV * dirSign * 4.0;
  const backY = prevX !== undefined && prevY !== undefined && moveDist < 36
    ? prevY
    : geom.worldCenterY - sinV * dirSign * 4.0;
  const frontX = geom.worldCenterX;
  const frontY = geom.worldCenterY;

  vehicle._tractorBrushPrevX = frontX;
  vehicle._tractorBrushPrevY = frontY;
  vehicle._tractorBrushCooldown = 0.065;

  const halfW = geom.effSweepWidthPx * 0.48;
  const segMidX = (backX + frontX) * 0.5;
  const segMidY = (backY + frontY) * 0.5;
  const brushSeed = ((Math.floor(segMidX * 17) ^ Math.floor(segMidY * 29)) >>> 0) % 65535;
  const excessBrushSpeedFrac = clamp01((speedKmh - 11.5) / 8.0);

  if (world.skidMarks && world.skidMarks.length > 0) {
    const reachSq = (halfW + 2.5) * (halfW + 2.5);
    for (let i = world.skidMarks.length - 1; i >= 0; i--) {
      const sm = world.skidMarks[i];
      const smx = (sm.x1 + sm.x2) * 0.5;
      const smy = (sm.y1 + sm.y2) * 0.5;
      if ((smx - segMidX) * (smx - segMidX) + (smy - segMidY) * (smy - segMidY) > reachSq) continue;
      sm.alpha -= safeDt * 2.2;
      if (sm.alpha < 0.14 || sm.trackKind === 'snow_rut') world.skidMarks.splice(i, 1);
    }
  }

  if (!world.bladeSwaths) world.bladeSwaths = [];
  const swaths = world.bladeSwaths;
  const spatial = getWorldBladeSpatial(world);

  const prevBladeClear = getBladeSnowClearAt(world, segMidX, segMidY);
  const deepUnplowedSnow = hasSnow && maxSnowDepth > 0.45 && prevBladeClear < 0.35;
  const isSlushySweep = (hasSnow && slush > 0.22 && freezeProg < 0.35) || (!hasSnow && (isRoadWet || splashedWetPuddle));

  if (hasSnow) {
    // Rotary brush sweeps residual "накат" down to pavement, EXCEPT in deep unplowed snow where bristles clog/smear
    const brushResidual = deepUnplowedSnow
      ? clamp01(0.40 + maxSnowDepth * 0.16 + excessBrushSpeedFrac * 0.14)
      : clamp01(0.05 + (isSlushySweep ? 0.12 : 0.0) + excessBrushSpeedFrac * 0.12 + freezeProg * 0.08);
    const brushChatter = clamp01(0.10 + excessBrushSpeedFrac * 0.35 + (deepUnplowedSnow ? 0.26 : 0.0));
    const coreClear = clamp01(1.0 - brushResidual);

    if (spatial) {
      stampSegmentIntoGrid(
        spatial.snowClearedCells,
        28000,
        SNOW_GRID_CELL_PX,
        backX,
        backY,
        frontX,
        frontY,
        halfW,
        coreClear,
        {
          edgeValue: coreClear * 0.52,
          chatterAmp: brushChatter * 0.42,
          roughness: 0.26,
          seed: brushSeed,
          additive: true,
        }
      );
    }
    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: geom.effSweepWidthPx * 0.94,
      kind: isSlushySweep ? 'brush_slush_smear' : 'brush_snow_sweep',
      surfaceType: surfC,
      isWet: isSlushySweep || isRoadWet,
      alpha: Math.min(0.92, 0.72 + maxSnowDepth * 0.24),
      dischargeSide: geom.sideDischargeSign,
      dischargeOffset: halfW + 1.4,
      bankAmount: clamp01(0.14 + maxSnowDepth * 0.28),
      bermColor: isSlushySweep ? '#94a3b8' : '#e2e8f0',
      tool: 'brush',
      residual: brushResidual,
      chatter: brushChatter,
      roughness: 0.24,
      seed: brushSeed,
      toolAngle: (vehicle.angle || 0) + TRACTOR_BRUSH_SPECS.fixedAngleRad,
    });
    vehicle._tractorBrushLoad = clamp01((vehicle._tractorBrushLoad ?? 0) + safeDt * (deepUnplowedSnow ? 0.7 : 0.35));
  } else if (isHardPavement || surfC === 'dirt_road' || surfC === 'gravel_road') {
    if (isHardPavement && spatial) {
      stampSegmentIntoGrid(
        spatial.snowClearedCells,
        28000,
        SNOW_GRID_CELL_PX,
        backX,
        backY,
        frontX,
        frontY,
        halfW,
        isRoadWet ? 0.78 : 0.88,
        {
          edgeValue: 0.45,
          roughness: 0.22,
          seed: brushSeed,
          additive: true,
        }
      );
    }
    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: geom.effSweepWidthPx * 0.92,
      kind: isRoadWet || splashedWetPuddle ? 'brush_slush_smear' : 'brush_dry_sweep',
      surfaceType: surfC,
      isWet: isRoadWet || splashedWetPuddle,
      alpha: isRoadWet || splashedWetPuddle ? 0.46 : 0.28,
      dischargeSide: geom.sideDischargeSign,
      dischargeOffset: halfW + 1.2,
      bankAmount: isRoadWet || splashedWetPuddle ? 0.08 : 0.14,
      bermColor: isRoadWet ? '#475569' : '#9ca3af',
      tool: 'brush',
      residual: isRoadWet ? 0.20 : 0.06,
      chatter: excessBrushSpeedFrac * 0.22,
      roughness: 0.20,
      seed: brushSeed,
      toolAngle: (vehicle.angle || 0) + TRACTOR_BRUSH_SPECS.fixedAngleRad,
    });
  }

  // Discharge snow/slush/wet spray or dry dust sideways off the spinning polypropylene bristles
  if (world.particles && world.particles.length < 420 && Math.random() < 0.74) {
    if (hasSnow) {
      const snowCol = isSlushySweep
        ? (Math.random() < 0.5 ? '#cbd5e1' : '#94a3b8')
        : (Math.random() < 0.5 ? '#f8fafc' : '#e2e8f0');
      const emitWater = isSlushySweep && Math.random() < 0.42;
      world.particles.push({
        x: dischargeTipX + (Math.random() - 0.5) * 3,
        y: dischargeTipY + (Math.random() - 0.5) * 3,
        vx: dischargeDirX * (22 + Math.random() * 22) - cosV * 7 + (Math.random() - 0.5) * 10,
        vy: dischargeDirY * (22 + Math.random() * 22) - sinV * 7 + (Math.random() - 0.5) * 10,
        radius: 1.7 + Math.random() * 1.9,
        targetRadius: emitWater ? undefined : (5.0 + Math.random() * 3.8),
        z: 1.2 + Math.random() * 1.5,
        vz: 14 + Math.random() * 18,
        color: snowCol,
        alpha: isSlushySweep ? 0.74 : 0.84,
        initialAlpha: isSlushySweep ? 0.74 : 0.84,
        life: 0,
        maxLife: emitWater ? 0.32 : 0.42,
        shapeSeed: Math.floor(Math.random() * 1024),
        type: emitWater ? 'water_spray' : 'snow_spray',
      });
    } else if (isRoadWet || splashedWetPuddle) {
      // Wet road / rain: emit dirty road mist spray, NEVER dry dust
      world.particles.push({
        x: dischargeTipX + (Math.random() - 0.5) * 3,
        y: dischargeTipY + (Math.random() - 0.5) * 3,
        vx: dischargeDirX * (20 + Math.random() * 18) - cosV * 6 + (Math.random() - 0.5) * 9,
        vy: dischargeDirY * (20 + Math.random() * 18) - sinV * 6 + (Math.random() - 0.5) * 9,
        radius: 1.4 + Math.random() * 1.5,
        color: Math.random() < 0.5 ? '#94a3b8' : '#cbd5e1',
        alpha: 0.58,
        initialAlpha: 0.58,
        life: 0,
        maxLife: 0.30,
        shapeSeed: Math.floor(Math.random() * 1024),
        type: 'water_spray',
      });
    } else if (isHardPavement || surfC === 'dirt_road' || surfC === 'gravel_road' || surfC === 'sand') {
      const dustColor = surfC === 'sand' ? '#d97706' : Math.random() < 0.5 ? '#9ca3af' : '#d6d3d1';
      world.particles.push({
        x: dischargeTipX + (Math.random() - 0.5) * 3,
        y: dischargeTipY + (Math.random() - 0.5) * 3,
        vx: dischargeDirX * (20 + Math.random() * 20) - cosV * 7 + (Math.random() - 0.5) * 10,
        vy: dischargeDirY * (20 + Math.random() * 20) - sinV * 7 + (Math.random() - 0.5) * 10,
        radius: 1.5 + Math.random() * 1.6,
        targetRadius: 8.0 + Math.random() * 5.0,
        color: dustColor,
        alpha: 0.46,
        initialAlpha: 0.46,
        life: 0,
        maxLife: 0.40,
        shapeSeed: Math.floor(Math.random() * 1024),
        type: 'dust',
      });
    }
  }
}
