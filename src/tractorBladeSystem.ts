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
import {
  computeEndStopCushion,
  computeFlowShare,
  computePumpFlowFactor,
  stepHydraulicVelocity,
} from './hydraulics';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const clampNegPos = (v: number) => Math.max(-1, Math.min(1, v));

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
  maxAngleDeg: 28,
  maxAngleRad: (28 * Math.PI) / 180,
  defaultAngleNorm: 1, // +28 deg sweeping to right road shoulder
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

function stampSegmentIntoGrid(
  grid: Map<number, number>,
  maxCells: number,
  cellPx: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfWidth: number,
  value: number
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const segLen = Math.hypot(dx, dy);
  const tx = segLen > 0.01 ? dx / segLen : 1;
  const ty = segLen > 0.01 ? dy / segLen : 0;
  const nx = -ty;
  const ny = tx;

  const alongStep = Math.max(2, cellPx * 0.7);
  const latStep = Math.max(2, cellPx * 0.7);
  const alongSteps = Math.max(1, Math.ceil(segLen / alongStep));
  const latSteps = Math.max(1, Math.ceil(halfWidth / latStep));

  for (let a = 0; a <= alongSteps; a++) {
    const u = alongSteps === 0 ? 0.5 : a / alongSteps;
    const bx = x1 + dx * u;
    const by = y1 + dy * u;
    for (let l = -latSteps; l <= latSteps; l++) {
      const off = (l / latSteps) * halfWidth;
      const wx = bx + nx * off;
      const wy = by + ny * off;
      const cx = Math.floor(wx / cellPx);
      const cy = Math.floor(wy / cellPx);
      const key = getSpatialKey(cx, cy);
      const prev = grid.get(key) ?? 0;
      if (value > prev) {
        if (!grid.has(key) && grid.size >= maxCells) {
          const oldest = grid.keys().next().value;
          if (oldest !== undefined) grid.delete(oldest);
        }
        grid.set(key, value);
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
      ? (isFloatSkim ? 28 : 24 - depthFrac * 10)
      : (isFloatSkim ? 32 : 24 - depthFrac * 14)
    : 22 - depthFrac * 11;
  const maxCrawlPxS = maxKmh * 2.0833;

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

  // 1. Disperse / sweep puddles
  if (isMoving && world.puddles && world.puddles.length > 0) {
    for (let i = world.puddles.length - 1; i >= 0; i--) {
      const p = world.puddles[i];
      const maxR = Math.max(p.radiusX, p.radiusY);
      const dC = Math.hypot(p.x - geom.worldCenterX, p.y - geom.worldCenterY);
      const dL = Math.hypot(p.x - geom.worldLeftTipX, p.y - geom.worldLeftTipY);
      const dR = Math.hypot(p.x - geom.worldRightTipX, p.y - geom.worldRightTipY);
      if (Math.min(dC, dL, dR) < maxR + 6) {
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
          sound.playWaterSpray();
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

  // 3. Sweep loose street litter / leaves / trash ahead & toward trailing wing
  if (isMoving && world.litter && world.litter.length > 0) {
    const maxLitReach = geom.effSweepWidthPx * 0.58 + 5;
    for (let i = world.litter.length - 1; i >= 0; i--) {
      const lit = world.litter[i];
      if ((lit as any).canopyFloating) continue;
      const dx = lit.x - geom.worldCenterX;
      const dy = lit.y - geom.worldCenterY;
      if (Math.abs(dx) > maxLitReach + 4 || Math.abs(dy) > maxLitReach + 4) continue;
      if (Math.hypot(dx, dy) > maxLitReach) continue;

      const sidePush = geom.sideDischargeSign !== 0 ? 0.82 : (Math.random() < 0.5 ? -0.45 : 0.45);
      const nx = cosV * dirSign * 0.55 + geom.worldDischargeX * sidePush;
      const ny = sinV * dirSign * 0.55 + geom.worldDischargeY * sidePush;
      const lenN = Math.hypot(nx, ny) || 1;
      const pushSpeed = Math.max(24, speedAbs * 0.95);
      lit.vx = (nx / lenN) * pushSpeed + (Math.random() - 0.5) * 14;
      lit.vy = (ny / lenN) * pushSpeed + (Math.random() - 0.5) * 14;
      lit.rotationSpeed = (lit.rotationSpeed || 0) + (geom.sideDischargeSign || 1) * (10 + Math.random() * 14);
      lit.isAirborne = true;
      lit.airborneTimer = Math.max(lit.airborneTimer || 0, 0.28);

      // Light leaves/papers caught repeatedly under heavy moldboard crumble/clear away
      const litAny = lit as { _bladeScrapeTime?: number };
      litAny._bladeScrapeTime = (litAny._bladeScrapeTime || 0) + safeDt;
      const isOrganicOrPaper = lit.type === 'leaf' || lit.type === 'paper' || lit.type === 'newspaper' || lit.type === 'wrapper' || lit.type === 'butt';
      if (litAny._bladeScrapeTime > (isOrganicOrPaper ? 0.42 : 1.15)) {
        world.litter.splice(i, 1);
      }
    }
  }

  // 4. Erase footprints under the blade edge
  if (isMoving && world.footprints && world.footprints.length > 0) {
    const fpReach = geom.effSweepWidthPx * 0.54 + 2.5;
    for (let i = world.footprints.length - 1; i >= 0; i--) {
      const fp = world.footprints[i];
      if (Math.abs(fp.x - geom.worldCenterX) > fpReach || Math.abs(fp.y - geom.worldCenterY) > fpReach) continue;
      if (Math.hypot(fp.x - geom.worldCenterX, fp.y - geom.worldCenterY) <= fpReach) {
        world.footprints.splice(i, 1);
      }
    }
  }

  // 5. Push / grade stains (sand heaps, soil heaps, oil/coolant/sewage, snow_footprint)
  if (isMoving && world.stains && world.stains.length > 0) {
    const latFactor = geom.sideDischargeSign !== 0 ? 0.82 : 0.0;
    for (let i = world.stains.length - 1; i >= 0; i--) {
      const st = world.stains[i];
      const maxReach = geom.effSweepWidthPx * 0.58 + st.radius;
      if (Math.abs(st.x - geom.worldCenterX) > maxReach + 4 || Math.abs(st.y - geom.worldCenterY) > maxReach + 4) continue;
      if (Math.hypot(st.x - geom.worldCenterX, st.y - geom.worldCenterY) > maxReach) continue;

      if (st.type === 'snow_footprint') {
        world.stains.splice(i, 1);
        continue;
      }

      if (st.type === 'sand' || st.type === 'soil' || st.type === 'sewage') {
        const pushStep = Math.min(28, speedAbs * safeDt * 1.18);
        st.x += cosV * dirSign * pushStep * (1 - latFactor * 0.38) + geom.worldDischargeX * pushStep * latFactor;
        st.y += sinV * dirSign * pushStep * (1 - latFactor * 0.38) + geom.worldDischargeY * pushStep * latFactor;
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

  // 6a. Level existing wheel ruts (world.skidMarks) beneath the blade sweep path
  if (isMoving && world.skidMarks && world.skidMarks.length > 0 && (hasSnowOnSurface || !isHardPavement)) {
    const rutReachSq = (halfSweepW + 2.5) * (halfSweepW + 2.5);
    for (let i = world.skidMarks.length - 1; i >= 0; i--) {
      const sm = world.skidMarks[i];
      const smx = (sm.x1 + sm.x2) * 0.5;
      const smy = (sm.y1 + sm.y2) * 0.5;
      const dSq = (smx - segMidX) * (smx - segMidX) + (smy - segMidY) * (smy - segMidY);
      if (dSq > rutReachSq) continue;
      // Erase shallow tracks / reduce deep ruts smoothly under the scraper
      if ((sm.depth ?? 0) < 0.7 || sm.trackKind === 'snow_rut' || sm.trackKind === 'compaction' || !isHardPavement) {
        world.skidMarks.splice(i, 1);
      } else {
        sm.alpha *= 0.45;
        if (sm.alpha < 0.12) world.skidMarks.splice(i, 1);
      }
    }
  }

  // 6b. Clear old displaced windrow banks from previous overlapping passes so multi-pass plowing pushes snow/dirt off the road!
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
      const bankX = pMidX + pnx * (prevSw.dischargeSide * prevSw.dischargeOffset);
      const bankY = pMidY + pny * (prevSw.dischargeSide * prevSw.dischargeOffset);
      if (Math.hypot(bankX - segMidX, bankY - segMidY) < halfSweepW + 2.5) {
        absorbedPrevBank = Math.min(0.6, absorbedPrevBank + prevSw.bankAmount * 0.45);
        prevSw.bankAmount = 0;
      }
    }
  }

  // CASE A: Snow clearing on any snow-covered surface
  if (hasSnowOnSurface && waterDepth <= 0.03) {
    const snowIntensity = isHardPavement ? Math.max(roadSnow, slush * 0.75) : Math.max(groundSnow, roadSnow, slush * 0.75);
    vehicle._tractorBladeSnowLoad = clamp01(
      (vehicle._tractorBladeSnowLoad ?? 0) + 0.14 * Math.max(0.35, snowIntensity) + absorbedPrevBank * 0.5
    );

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
        1.0
      );
    }

    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    const hasTrailingBank = snowIntensity > 0.14 || absorbedPrevBank > 0.05;
    const dischargeSide = geom.sideDischargeSign !== 0 ? geom.sideDischargeSign : 1;
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: sweepW,
      kind: 'snow_clear',
      surfaceType: surfC,
      isWet: slush > 0.16 || (weather.surfaceWetness ?? 0) > 0.16 || !isHardPavement,
      alpha: 0.94,
      dischargeSide: geom.sideDischargeSign === 0 ? 0 : dischargeSide,
      dischargeOffset: halfSweepW + 2.4,
      bankAmount: hasTrailingBank ? clamp01(0.28 + snowIntensity * 0.58 + absorbedPrevBank * 0.45) : 0,
      bermColor: slush > 0.30 ? '#cbd5e1' : '#f1f5f9',
    });

    if (world.particles && world.particles.length < 420 && isMoving && snowIntensity > 0.10) {
      const count = Math.min(4, 1 + Math.floor(speedAbs / 12));
      for (let i = 0; i < count; i++) {
        world.particles.push({
          x: trailingWingX + (Math.random() - 0.5) * 3.5,
          y: trailingWingY + (Math.random() - 0.5) * 3.5,
          vx: geom.worldDischargeX * (18 + Math.random() * 24) + (Math.random() - 0.5) * 14,
          vy: geom.worldDischargeY * (18 + Math.random() * 24) + (Math.random() - 0.5) * 14,
          radius: 1.8 + Math.random() * 2.4,
          color: slush > 0.26 ? '#cbd5e1' : '#f8fafc',
          alpha: 0.88,
          life: 0,
          maxLife: 0.52,
          type: 'water_spray',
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
      // Skimming grass lightly without cutting sod: no soil swath, just minor dust/dew
      return;
    }

    vehicle._tractorBladeSoilType = isSand ? 'sand' : 'soil';
    vehicle._tractorBladeSoilLoad = clamp01(
      (vehicle._tractorBladeSoilLoad ?? 0) + (isTurfCut ? 0.14 : 0.11) + absorbedPrevBank * 0.4
    );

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
        0.55 + depthFrac * 0.45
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
      dischargeSide: geom.sideDischargeSign,
      dischargeOffset: halfSweepW + 2.0,
      bankAmount: geom.sideDischargeSign !== 0 && depthFrac > 0.22 ? clamp01(0.28 + depthFrac * 0.55) : 0,
      bermColor: isSand ? '#d97706' : isGravel ? '#71717a' : soilWet ? '#331f11' : '#573b22',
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
        world.particles.push({
          x: trailingWingX + (Math.random() - 0.5) * 4,
          y: trailingWingY + (Math.random() - 0.5) * 4,
          vx: geom.worldDischargeX * (14 + Math.random() * 20) + (Math.random() - 0.5) * 14,
          vy: geom.worldDischargeY * (14 + Math.random() * 20) + (Math.random() - 0.5) * 14,
          radius: 1.7 + Math.random() * 2.0,
          color: isSand ? '#d97706' : isGravel ? '#78716c' : '#573b22',
          alpha: 0.85,
          life: 0,
          maxLife: 0.48,
          type: isSand || isGravel ? 'dust' : 'mud_clod',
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

// ============================================================================
// MTZ REAR 3-POINT HITCH ROTARY SWEEPER BRUSH (ЩЁТКА МК-454 С ПРИВОДОМ ОТ ВОМ)
// ============================================================================

export function ensureTractorBrushState(v: Vehicle): void {
  if (!isTractorWithBrush(v)) return;
  if (v.tractorBrushPos === undefined || !Number.isFinite(v.tractorBrushPos)) v.tractorBrushPos = 0.14;
  if (v.tractorBrushAngle === undefined || !Number.isFinite(v.tractorBrushAngle)) {
    v.tractorBrushAngle = TRACTOR_BRUSH_SPECS.defaultAngleNorm;
  }
  v.tractorBrushPos = clamp01(v.tractorBrushPos);
  v.tractorBrushAngle = clampNegPos(v.tractorBrushAngle);
}

export function cycleTractorBrushAngle(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBrush(v)) return;
  ensureTractorBrushState(v);
  const cur = v.tractorBrushAngle ?? TRACTOR_BRUSH_SPECS.defaultAngleNorm;
  const next = cur > 0.35 ? 0 : cur < -0.35 ? 1 : -1;
  v.tractorBrushAngle = next;
  sound.playHydraulicHiss(0.18);
  if (player && player.currentVehicleId === v.id) {
    const label = next > 0 ? '+28° (вправо)' : next < 0 ? '-28° (влево)' : '0° (прямо)';
    addPlayerNotification(player, `Угол поворота задней щётки: ${label}`, 'info');
  }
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
  brushAngleNorm: number;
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
  const brushAngleNorm = clampNegPos(v.tractorBrushAngle ?? TRACTOR_BRUSH_SPECS.defaultAngleNorm);
  const brushYawRad = brushAngleNorm * TRACTOR_BRUSH_SPECS.maxAngleRad;
  const brushWidthPx = TRACTOR_BRUSH_SPECS.widthPx;
  const halfBW = brushWidthPx * 0.5;
  // Clear rear 15.5R38 tires cleanly even when brush is angled at 28 deg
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

  const sideDischargeSign = Math.abs(brushAngleNorm) < 0.08 ? 0 : Math.sign(brushAngleNorm);
  const edgeDirLX = -sinB * (sideDischargeSign || 1);
  const edgeDirLY = cosB * (sideDischargeSign || 1);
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
    brushAngleNorm,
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
  _world: GameWorld,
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
  const baseDrag = ptoOn ? 0.12 + depthFrac * 0.16 : 0.34 + depthFrac * 0.28;
  const speedFactor = Math.min(1.0, Math.abs(speed) / 14);
  const longitudinalDragN =
    Math.sign(speed) * speedFactor * vehicleMassKg * 9.81 * baseDrag;
  const yawMoment =
    ptoOn && geom.sideDischargeSign !== 0 ? Math.sign(speed) * speedFactor * geom.sideDischargeSign * 420 : 0;
  const maxCrawlPxS = ptoOn ? 115 : 88;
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
  const isHardPavement = surfC === 'asphalt' || surfC === 'concrete';
  const hasSnow = isHardPavement ? roadSnow > 0.05 || slush > 0.1 : groundSnow > 0.05 || roadSnow > 0.05 || slush > 0.1;

  // 1. Disperse/dry puddles
  if (world.puddles && world.puddles.length > 0) {
    const reach = geom.effSweepWidthPx * 0.56;
    for (let i = world.puddles.length - 1; i >= 0; i--) {
      const p = world.puddles[i];
      const maxR = Math.max(p.radiusX, p.radiusY);
      if (Math.hypot(p.x - geom.worldCenterX, p.y - geom.worldCenterY) < maxR + reach) {
        const shrink = safeDt * 18.0;
        p.radiusX = Math.max(0, p.radiusX - shrink);
        p.radiusY = Math.max(0, p.radiusY - shrink * 0.85);
        if (world.particles && world.particles.length < 420 && Math.random() < 0.45) {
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

  // 2. Sweep litter completely clean
  if (world.litter && world.litter.length > 0) {
    const reach = geom.brushWidthPx * 0.62;
    for (let i = world.litter.length - 1; i >= 0; i--) {
      const lit = world.litter[i];
      if ((lit as any).canopyFloating) continue;
      if (Math.hypot(lit.x - geom.worldCenterX, lit.y - geom.worldCenterY) <= reach) {
        world.litter.splice(i, 1);
      }
    }
  }

  // 3. Scrub stains (oil, mud, sand, snow footprints) & footprints
  if (world.footprints && world.footprints.length > 0) {
    const reach = geom.brushWidthPx * 0.56;
    for (let i = world.footprints.length - 1; i >= 0; i--) {
      const fp = world.footprints[i];
      if (Math.hypot(fp.x - geom.worldCenterX, fp.y - geom.worldCenterY) <= reach) {
        world.footprints.splice(i, 1);
      }
    }
  }

  if (world.stains && world.stains.length > 0) {
    const reach = geom.brushWidthPx * 0.56;
    for (let i = world.stains.length - 1; i >= 0; i--) {
      const st = world.stains[i];
      if (Math.hypot(st.x - geom.worldCenterX, st.y - geom.worldCenterY) <= reach + st.radius) {
        st.radius = Math.max(0, st.radius - safeDt * 9.5);
        if (st.radius < 2.0) world.stains.splice(i, 1);
      }
    }
  }

  // 4. Scrub shallow skidMarks / snow ruts & paint bare-pavement clean snow swath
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

  if (hasSnow) {
    if (spatial) {
      stampSegmentIntoGrid(spatial.snowClearedCells, 28000, SNOW_GRID_CELL_PX, backX, backY, frontX, frontY, halfW, 1.0);
    }
    if (swaths.length >= MAX_BLADE_SWATHS) swaths.splice(0, 120);
    swaths.push({
      x1: backX,
      y1: backY,
      x2: frontX,
      y2: frontY,
      width: geom.effSweepWidthPx * 0.94,
      kind: 'snow_clear',
      surfaceType: surfC,
      alpha: Math.min(0.95, 0.72 + Math.max(roadSnow, groundSnow) * 0.28),
      dischargeSide: geom.sideDischargeSign,
      dischargeOffset: halfW + 1.5,
      bankAmount: 0,
    });
    vehicle._tractorBrushLoad = clamp01((vehicle._tractorBrushLoad ?? 0) + safeDt * 0.4);
  } else if (isHardPavement) {
    if (spatial) {
      stampSegmentIntoGrid(spatial.snowClearedCells, 28000, SNOW_GRID_CELL_PX, backX, backY, frontX, frontY, halfW, 0.85);
    }
  }

  // Discharge snow/dust plume sideways off the spinning polypropylene bristles
  if (world.particles && world.particles.length < 420 && Math.random() < 0.7) {
    const snowColor = Math.random() < 0.5 ? '#f8fafc' : '#e2e8f0';
    const dustColor = Math.random() < 0.5 ? '#9ca3af' : '#d6d3d1';
    world.particles.push({
      x: dischargeTipX + (Math.random() - 0.5) * 3,
      y: dischargeTipY + (Math.random() - 0.5) * 3,
      vx: dischargeDirX * (24 + Math.random() * 24) - cosV * 8 + (Math.random() - 0.5) * 10,
      vy: dischargeDirY * (24 + Math.random() * 24) - sinV * 8 + (Math.random() - 0.5) * 10,
      radius: hasSnow ? 1.8 + Math.random() * 1.9 : 1.4 + Math.random() * 1.6,
      color: hasSnow ? snowColor : dustColor,
      alpha: hasSnow ? 0.78 : 0.45,
      life: 0,
      maxLife: 0.36,
      type: hasSnow ? 'snow_spray' : 'dust',
    });
  }
}
