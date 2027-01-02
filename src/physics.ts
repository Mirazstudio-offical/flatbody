/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { isVehicleReverseGearActive, getVehicleTurnSignalDynamicState, CAR_CONFIGS, canVehicleHaveHitch, createDefaultEngineState, createDefaultFuelSystem, createDefaultFluidTank, ensureVehicleFluidTank, liquidTypeToStainType, createDefaultVehicleDamage, ensureVehicleDamage, getVehicleFuelCapPosition, getVehicleVacuumValveWorldPos, getVehicleAxleGeometry, isTrailerVehicle, isRoadMachinery, getVehicleDriveType, SPEED_KMH_TO_PX_S, PX_S_TO_SPEED_KMH, getLPGDefaultCapacity, cycleVehicleDiffLock, getVehicleDiffCapabilities, ensureVehicleDiffLock } from './vehicleHelpers';
import { getLightingBatteryDrainRate, stepVehicleElectrics } from './vehicleLighting';
import { getWorldBounds } from './worldBounds';
import { getClutchCapacity, getLaunchEngagement, getSlipHeat, stepClutch, stepConverter, stepFreeEngine, STALL_RPM_SHARE } from './clutchModel';
import { applyPowertrain, getVehiclePowertrainCategory, isVehicleCraneTruck, getVehicleCraneGeometry } from './powertrainVariants';
import { getJunctionShapes, isInsideJunction, type JunctionShape } from './junctionGeometry';
import { Building, GameWorld, InputState, Particle, Pedestrian, Player, SkidMark, Vehicle, WheelState, StreetProp, FluidStainType, FluidStain, Roundabout, RollingStockCar, WorldWind, RoadSegment, Intersection, EngineState, Tree } from './types';
import type { SpatialGrid } from './spatialGrid';
import { getFenceGateSpan, getGraveBlockBlueprint, type GraveBlockSubBoxSpec } from './cemeteryRenderer';
import { getBuildingLayout, constrainPlayerToInterior } from './buildingInteriors';
import { constrainPlayerToBusInterior, getTruckBodyInteriorLayout } from './busInteriorSystem';
import { sound } from './audio';
import { isPtoOn, hasPtoDrive, getPtoWorkingRPM } from './ptoSystem';
import { isVehicleVacuumTruck, resolveVehicleTruckFrameAndBody } from './truckChassisVariants';
import { isExcavatorVehicle, isExcavatorRoadLocked, updateExcavatorSuperstructure, EK12_EXHAUST_LOCAL, EK12_TURRET_LOCAL_X } from './excavatorSystem';
import { getTractorLightAnchors } from './heavyEquipmentModels';
import {
  isTractorWithBlade,
  isTractorWithBrush,
  updateTractorBlade,
  updateTractorBrush,
  computeTractorBladePhysicsModifiers,
  computeTractorBrushPhysicsModifiers,
  getBladeSnowClearAt
} from './tractorBladeSystem';
import { trafficDiagnostics, isVehicleDisabledOrCrashed } from './aiTraffic';
import { doesRoofLightbarPlaySirenAudio } from './vehicleAppearanceModifiers';
import { performanceConfig } from './performanceConfig';
import {
  getVehicleWheelTrackSpecs,
  createEmptySubstanceCoat,
  emitEntityFootprint,
  updateGroundFootprints,
  SubstanceCoat,
} from './groundTracks';
import { createDefaultPlayerInventory, addPlayerNotification, getPlayerTotalCarriedWeight } from './items';
import { defaultBodyState } from './sensations';
import { updateBodySystem, distributeImpactDamage, addInjuryToPart } from './bodySystem';
import { updateMedicineSystem } from './medicineSystem';
import { updateWorldItemsThermodynamics } from './itemThermalSystem';
import { tickActiveStovesInBackground, tickActiveAppliancesInBackground } from './furnitureStorageSystem';
import { GuardrailPhysics } from './guardrailPhysics';
import { BirdSystem } from './birdSystem';
import { LitterSystem } from './litterSystem';
import { separatePlayerFromAnimals } from './animalContact';
import { circleTrunkPush, treeTrunkRadius } from './treeTrunks';
import { ForestSystem } from './forestSystem';
import { AGRICULTURAL_FIELDS, getTerrainSlope, getFieldTramlineFactor, isPointInAgriculturalField } from './terrainElevation';
import { stepOutriggers, isCraneStabilized } from './craneOutriggers';
import {
  computeEndStopCushion,
  computeFlowShare,
  computePumpFlowFactor,
  stepHydraulicVelocity,
} from './hydraulics';
import { getRiverWaterAt, getUniversalWaterDepthAt, emitWaterDisturbance } from './riverSystem';
import { getBiomeSampleAt } from './biomeSystem';
import { calculateClimateAtmosphere, createInitialCalendarState, isWorldFreezing } from './calendarSystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import {
  ImpactZone,
  calculateStructureStiffness,
  crushFromEnergy,
  nodeZone,
  normalAndTangential,
  severityFromEnergy,
  strikeEnergy,
  totalCapPx
} from './damageModel';
import {
  ensureVehicleNodeBeam,
  stepNodeBeamSimulation,
  applyNodeBeamImpact,
  stepNodeBeamContinuousContact,
  advanceCrashStroke
} from './nodeBeamPhysics';
import { getFuelTankLocalPoints, registerSoftBodyImpactContext } from './softbodyDamage';
import { getVehicleNodeBeamDefinition } from './vehicleMeshConfigs';

export { isWorldFreezing };

export interface CollisionResult {
  collided: boolean;
  normalX: number;
  normalY: number;
  depth: number;
}

type RecyclableParticle = Particle & { _recycleAfterPush?: boolean };

function angleDiff(a: number, b: number): number {
  let diff = (a - b) % (Math.PI * 2);
  if (diff < -Math.PI) diff += Math.PI * 2;
  if (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

/**
 * Последний рубеж защиты кинематики автомобиля.
 *
 * Любая ошибка в столкновениях, буксировке или сетке могла записать NaN в
 * x/y/vx/vy/angle. После этого Math.max/min и cos/sin только размножали NaN,
 * HUD показывал «NaN», а Canvas получал нефинитные координаты. Здесь мы
 * восстанавливаем последнее корректное состояние и жёстко ограничиваем
 * безразмерные выбросы.
 */
function sanitizeVehicleKinematics(vehicle: Vehicle): void {
  const v = vehicle as any;
  const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  const last = v._lastGoodKinematics as { x: number; y: number; angle: number } | undefined;

  if (!finite(vehicle.x) || !finite(vehicle.y) || !finite(vehicle.angle)) {
    if (last) {
      vehicle.x = last.x;
      vehicle.y = last.y;
      vehicle.angle = last.angle;
    } else {
      if (!finite(vehicle.x)) vehicle.x = 0;
      if (!finite(vehicle.y)) vehicle.y = 0;
      if (!finite(vehicle.angle)) vehicle.angle = 0;
    }
    if (!finite(vehicle.vx)) vehicle.vx = 0;
    if (!finite(vehicle.vy)) vehicle.vy = 0;
    if (!finite(vehicle.angularVelocity)) vehicle.angularVelocity = 0;
  }

  if (!finite(vehicle.vx)) vehicle.vx = 0;
  if (!finite(vehicle.vy)) vehicle.vy = 0;
  if (!finite(vehicle.angularVelocity)) vehicle.angularVelocity = 0;
  if (!finite(vehicle.steerAngle)) vehicle.steerAngle = 0;
  if (!finite(vehicle.lateralVelocity)) vehicle.lateralVelocity = 0;

  // Абсолютные предохранители: даже без NaN машина не должна улетать
  // со сверхзвуковой скоростью из-за накопленной ошибки импульса.
  const speedAbs = Math.hypot(vehicle.vx, vehicle.vy);
  const maxLinear = 3000;
  if (speedAbs > maxLinear) {
    const k = maxLinear / speedAbs;
    vehicle.vx *= k;
    vehicle.vy *= k;
  }
  if (vehicle.angularVelocity > 25) vehicle.angularVelocity = 25;
  if (vehicle.angularVelocity < -25) vehicle.angularVelocity = -25;

  if (!finite(vehicle.speed)) {
    const cosA = Math.cos(vehicle.angle);
    const sinA = Math.sin(vehicle.angle);
    vehicle.speed = vehicle.vx * cosA + vehicle.vy * sinA;
  }
  if (!finite(vehicle.speed)) vehicle.speed = 0;

  vehicle.angle = ((vehicle.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  v._lastGoodKinematics = { x: vehicle.x, y: vehicle.y, angle: vehicle.angle };
}

const GAS_STATION_STRUCTURAL_SUB_BOXES = [
  // Island 0 (West fuel island, pumps & support pillars)
  { x: 5003, y: 5190, width: 34, height: 180 },
  // Island 1 (East fuel island, pumps & support pillars)
  { x: 5143, y: 5190, width: 34, height: 180 },
  // Island 2 (LPG Gas Island, Propane Storage Tank & Dispenser)
  { x: 4950, y: 4923, width: 180, height: 34 },
  // Price Totem on corner lawn
  { x: 4872, y: 4872, width: 16, height: 16 }
];

export interface VehicleCollisionOBB {
  centerX: number;
  centerY: number;
  halfL: number;
  halfW: number;
  angle: number;
  corners: { x: number; y: number }[];
  axes: { x: number; y: number }[];
}

export interface VehicleStaticContact {
  nx: number;
  ny: number;
  pointX: number;
  pointY: number;
  obstacleLabel: string;
  wallMass: number;
}

interface VehicleCollisionRuntime {
  subPrevX: number;
  subPrevY: number;
  staticContacts: VehicleStaticContact[];
  crushAccum: number;
  crushLastUpdateMs: number;
  crushTargetX: number;
  crushTargetY: number;
  crushWallX: number;
  crushWallY: number;
  crushNormalX: number;
  crushNormalY: number;
  crushStrikerMass: number;
  crushLabel: string;
  framePrevAngularVelocity: number;
  zoneLastDamageSec: Record<'front' | 'rear' | 'left' | 'right', number>;
  zoneLastImpactSpeed: Record<'front' | 'rear' | 'left' | 'right', number>;
}

const vehicleCollisionRuntimeMap = new WeakMap<Vehicle, VehicleCollisionRuntime>();

function getOrCreateVehicleCollisionRuntime(veh: Vehicle): VehicleCollisionRuntime {
  let rt = vehicleCollisionRuntimeMap.get(veh);
  if (!rt) {
    rt = {
      subPrevX: veh.x,
      subPrevY: veh.y,
      staticContacts: [],
      crushAccum: 0,
      crushLastUpdateMs: 0,
      crushTargetX: veh.x,
      crushTargetY: veh.y,
      crushWallX: veh.x,
      crushWallY: veh.y,
      crushNormalX: 1,
      crushNormalY: 0,
      crushStrikerMass: 0,
      crushLabel: 'препятствие',
      framePrevAngularVelocity: veh.angularVelocity || 0,
      zoneLastDamageSec: { front: 0, rear: 0, left: 0, right: 0 },
      zoneLastImpactSpeed: { front: 0, rear: 0, left: 0, right: 0 }
    };
    vehicleCollisionRuntimeMap.set(veh, rt);
  }
  return rt;
}

export function setVehicleSubPrevPos(veh: Vehicle, x: number, y: number): void {
  const rt = getOrCreateVehicleCollisionRuntime(veh);
  rt.subPrevX = x;
  rt.subPrevY = y;
}

export function getVehicleSubPrevPos(veh: Vehicle): { x: number; y: number } | undefined {
  const rt = vehicleCollisionRuntimeMap.get(veh);
  if (!rt) return undefined;
  return { x: rt.subPrevX, y: rt.subPrevY };
}

export function clearVehicleStaticContacts(veh: Vehicle): void {
  const rt = vehicleCollisionRuntimeMap.get(veh);
  if (rt) {
    rt.staticContacts.length = 0;
  }
}

export function recordVehicleStaticContact(
  veh: Vehicle,
  nx: number,
  ny: number,
  pointX: number,
  pointY: number,
  obstacleLabel: string = 'препятствие',
  wallMass: number = Infinity
): void {
  const len = Math.hypot(nx, ny);
  if (!Number.isFinite(len) || len < 1e-6) return;
  const ux = nx / len;
  const uy = ny / len;
  const rt = getOrCreateVehicleCollisionRuntime(veh);
  // Deduplicate nearly identical static contact normals
  for (let i = 0; i < rt.staticContacts.length; i++) {
    const c = rt.staticContacts[i];
    if (c.nx * ux + c.ny * uy > 0.92) {
      if (wallMass > c.wallMass) {
        c.wallMass = wallMass;
        c.obstacleLabel = obstacleLabel;
      }
      return;
    }
  }
  if (rt.staticContacts.length < 8) {
    rt.staticContacts.push({
      nx: ux,
      ny: uy,
      pointX,
      pointY,
      obstacleLabel,
      wallMass
    });
  }
}

export function getVehicleStaticContacts(veh: Vehicle): readonly VehicleStaticContact[] {
  return vehicleCollisionRuntimeMap.get(veh)?.staticContacts ?? [];
}

export function getVehicleSpatialBounds(v: Vehicle): { minX: number; maxX: number; minY: number; maxY: number } {
  const ang = v.angle || 0;
  const cosA = Math.abs(Math.cos(ang));
  const sinA = Math.abs(Math.sin(ang));
  const halfL = (v.length || 40) * 0.5;
  const halfW = (v.width || 20) * 0.5;
  const extX = halfL * cosA + halfW * sinA + 4;
  const extY = halfL * sinA + halfW * cosA + 4;
  return {
    minX: v.x - extX,
    maxX: v.x + extX,
    minY: v.y - extY,
    maxY: v.y + extY
  };
}

export function getPropSpatialBounds(prop: StreetProp): { minX: number; maxX: number; minY: number; maxY: number } {
  const hb = getPropHitbox(prop);
  if (hb.shape === 'none') {
    return { minX: prop.x - 10, maxX: prop.x + 10, minY: prop.y - 10, maxY: prop.y + 10 };
  }
  if (hb.shape === 'circle') {
    const r = (hb.radius ?? 5) + 4;
    return { minX: prop.x - r, maxX: prop.x + r, minY: prop.y - r, maxY: prop.y + r };
  }
  const ang = prop.angle || 0;
  const cosA = Math.abs(Math.cos(ang));
  const sinA = Math.abs(Math.sin(ang));
  const hw = hb.halfWidth ?? 8;
  const hh = hb.halfHeight ?? 8;
  const extX = hw * cosA + hh * sinA + 4;
  const extY = hw * sinA + hh * cosA + 4;
  return { minX: prop.x - extX, maxX: prop.x + extX, minY: prop.y - extY, maxY: prop.y + extY };
}

/**
 * Global player preference: when 'auto', manual (MT) gearboxes of the player's
 * car shift up/down by themselves (PauseMenu > Game > "КПП: Авто").
 * Lives at module scope because the fixed-timestep sim reads it every frame.
 */
let playerAutoShiftPref: 'auto' | 'manual' = 'manual';

// Clutch assist: there is no player clutch input yet, so the clutch is depressed automatically
// for every shift. Turn off together with the analog pedal (roadmap P2-4).
const CLUTCH_ASSIST: boolean = true;
const CLUTCH_ASSIST_SHIFT_SEC = 0.3;
/** Below this a car taken from a bot counts as standing */
const TAKEOVER_STANDING_KMH = 5;
/** A car taken from a bot rolls in the lowest gear that keeps the engine under this share of the gear's top speed */
const TAKEOVER_MAX_REV_SHARE = 0.6;

// Gearbox speed thresholds in km/h (vehicle.speed is in px/s, convert with PX_S_TO_SPEED_KMH)
const PARK_PAWL_DAMAGE_KMH = 2.25;
const REVERSE_DAMAGE_KMH = 2.7;
const GRIND_MIN_KMH = 0.45;
const RANGE_SHIFT_STANDSTILL_KMH = 2;
// Below these the drivetrain treats the car as standing
const DRIVETRAIN_STANDSTILL_KMH = 0.7875;
const BRAKE_STALL_KMH = 1.0125;
const RUNAWAY_BRAKE_STALL_KMH = 0.675;
// Simple coupling: lugging stall limits, unloaded and towing (tractor, road vehicle)
const LUGGING_KMH = 1.9125;
const LUGGING_TOWING_TRACTOR_KMH = 3.375;
const LUGGING_TOWING_KMH = 6.3;
const ATF_HEAT_ROLLING_KMH = 0.45;
// Engine braking fades out below these
const AUTO_COAST_MIN_KMH = 0.135;
const ENGINE_BRAKE_MIN_KMH = 0.225;
const ENGINE_OFF_DRAG_MIN_KMH = 0.0675;
const LIMITER_WEAR_AFTER_SEC = 10;
const LIMITER_WEAR_PER_SEC = 0.15;
// Share of the rev range where an automatic shifts up with a calm pedal
const AUTO_UPSHIFT_SHARE = 0.62;
// A single-clutch robot (AMT) delivers no thrust while it swaps gears
const AMT_TORQUE_CUT_SEC = 0.4;
/** Parking pawl or reverse engaged on the move: the damage grows with road speed. */
function applyMovingSelectorDamage(vehicle: Vehicle, eng: EngineState, mode: 'P' | 'R'): void {
  const speedKmh = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH;
  if (mode === 'P') {
    if (speedKmh <= PARK_PAWL_DAMAGE_KMH) return;
    eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - Math.min(80, 15 + speedKmh * 0.5));
    sound.playParkingPawlRatchet(Math.min(1, Math.abs(vehicle.speed) / 60));
    vehicle.speed *= 0.15; // violent jerk / parking pawl snap
  } else {
    if (speedKmh <= REVERSE_DAMAGE_KMH) return;
    eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - Math.min(70, 12 + speedKmh * 0.4));
    sound.playGearGrind(0.9, 0.42);
  }
  if (eng.transmissionHealth <= 20) eng.transmissionJammed = true;
}

/** Main gear ratio factor that scales top speed, relative to the nominal final drive of the vehicle class. */
function getFinalDriveFactors(vehicle: Vehicle, eng: EngineState): { accel: number; speed: number } {
  const pwCat = getVehiclePowertrainCategory(vehicle.type);
  // Anchored per class so heavy truck/bus/tractor gearboxes (4.8–5.4) are not penalized against passenger 3.9
  const refFd = (pwCat === 'truck' || pwCat === 'heavy' || pwCat === 'bus')
    ? 4.65
    : (pwCat === 'tractor' ? 5.4 : (pwCat === 'moto' || pwCat === 'moped') ? 4.4 : 3.9);
  const fd = eng.transmissionKind === undefined ? refFd : Math.max(2.0, eng.finalDriveRatio || refFd);
  return {
    accel: Math.max(0.85, Math.min(1.22, fd / refFd)),
    speed: Math.max(0.84, Math.min(1.16, refFd / fd)),
  };
}

/** Catalog top speed in px/s with the tire rating and power reserve of the fitted variant. */
function getVariantTopSpeedPx(vehicle: Vehicle, eng: EngineState): number {
  const cfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;
  const mult = (eng.tireTopSpeedMult ?? 1) * Math.pow(Math.max(0.5, eng.powerMult ?? 1), 0.35);
  return (cfg.maxSpeed || 150) * mult * SPEED_KMH_TO_PX_S;
}

/** Speed at which the wheels would spin the engine to the rev limit margin in a forward gear of a stepped box. */
function getManualGearMaxSpeedPx(vehicle: Vehicle, eng: EngineState, gear: number): number {
  const topRatio = Math.abs(eng.gearRatios[eng.gearRatios.length - 1] || 0.78);
  const lowMult = eng.hasTransferCase && eng.transferCaseMode === 'LOW' ? 3.0 : 1.0;
  const ratio = Math.abs(eng.gearRatios[gear + 1] || 0) * lowMult;
  if (ratio <= 0) return Infinity;
  return getVariantTopSpeedPx(vehicle, eng) * (topRatio / Math.max(0.2, ratio)) * getFinalDriveFactors(vehicle, eng).speed * 1.08;
}

/** Engine speed the wheels impose through the gear: zero at standstill, the redline at the gear's redline speed. */
function getShaftRPM(vehicle: Vehicle, eng: EngineState, redlineRPM: number): number {
  const cfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;
  const speedAtRedline = eng.currentGear === -1
    ? (cfg.reverseMaxSpeed || 35) * SPEED_KMH_TO_PX_S
    : getManualGearMaxSpeedPx(vehicle, eng, eng.currentGear) / 1.08;
  return (Math.abs(vehicle.speed) / Math.max(1, speedAtRedline)) * redlineRPM;
}

/**
 * The gear an automatic takes when D is picked on the move. A real one never drops into
 * 1st at speed: the governor or the electronics choose a gear below the upshift point.
 */
function pickDriveGear(vehicle: Vehicle, eng: EngineState): number {
  const redlineRPM = eng.redlineRPM ?? 6000;
  const maxForwardGear = (eng.gearRatios?.length || 7) - 2;
  let gear = 1;
  if (eng.transmissionKind === 'CVT' || vehicle.speed <= 0) return gear;
  while (gear < maxForwardGear && getShaftRPM(vehicle, { ...eng, currentGear: gear }, redlineRPM) > redlineRPM * AUTO_UPSHIFT_SHARE) gear++;
  return gear;
}

/**
 * A selector position picked directly (touch lever). Same rules as the keyboard path in
 * updateVehiclePhysics: clutch assist guards, hill hold of the pedal, shift lock and damage.
 * Returns false when the box refuses the position. Hydrostatic machinery is not handled here.
 */
export function selectLeverGear(vehicle: Vehicle, target: 'P' | 'R' | 'N' | 'D' | number, brakeApplied: boolean): boolean {
  const eng = vehicle.engineState;
  if (!eng || eng.transmissionJammed) return false;
  const speedKmh = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH;

  if (eng.transmissionType === 'AUTO') {
    if (typeof target !== 'string') return false;
    const oldMode = eng.autoGearMode;
    if (target === oldMode) return true;
    if (oldMode === 'P' && !brakeApplied) return false;
    if (target === 'P' || target === 'R') applyMovingSelectorDamage(vehicle, eng, target);
    eng.autoGearMode = target;
    eng.currentGear = target === 'R' ? -1 : target === 'D' ? Math.max(0, eng.currentGear) || pickDriveGear(vehicle, eng) : 0;
    eng.shiftCooldown = 0.25;
    return true;
  }

  if (target === 'P' || target === 'D') return false;
  const gear = target === 'R' ? -1 : target === 'N' ? 0 : target;
  if (gear === eng.currentGear) return true;
  const isMachinery = isRoadMachinery(vehicle.type);
  if (CLUTCH_ASSIST && !isMachinery) {
    if (gear > 0 && vehicle.speed > getManualGearMaxSpeedPx(vehicle, eng, gear)) return false;
    if (gear === -1 && vehicle.speed * PX_S_TO_SPEED_KMH > REVERSE_DAMAGE_KMH) return false;
  }
  eng.currentGear = gear;
  eng.shiftCooldown = isMachinery ? 0.25 : CLUTCH_ASSIST ? CLUTCH_ASSIST_SHIFT_SEC : 0.45;
  eng.clutchAssistHolding = CLUTCH_ASSIST && gear !== 0 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < DRIVETRAIN_STANDSTILL_KMH;
  return true;
}

/**
 * The player takes a car from a bot. Traffic has no gearbox of its own and always
 * carries first gear, so choose what a driver would have left: neutral when the car
 * stands, a gear that fits the road speed when it rolls.
 * "КПП: Авто" stays in first at a stop: it works the clutch itself and cannot leave neutral.
 */
export function takeOverTrafficGearbox(vehicle: Vehicle): void {
  const eng = vehicle.engineState;
  if (!eng || !eng.engineRunning || eng.transmissionType !== 'MANUAL' || isRoadMachinery(vehicle.type)) return;
  const idleRPM = eng.idleRPM ?? 850;
  const redlineRPM = eng.redlineRPM ?? 6000;
  const speedKmh = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH;
  eng.shiftCooldown = 0;
  eng.clutchAssistHolding = false;

  if (speedKmh < TAKEOVER_STANDING_KMH) {
    eng.currentGear = playerAutoShiftPref === 'auto' ? 1 : 0;
    eng.clutchAssistHolding = eng.currentGear !== 0;
    eng.clutchPedal = 0;
    eng.engineRPM = idleRPM;
    return;
  }

  if (vehicle.speed < 0) {
    eng.currentGear = -1;
  } else {
    const maxForwardGear = (eng.gearRatios?.length || 7) - 2;
    let gear = 1;
    while (gear < maxForwardGear && vehicle.speed > getManualGearMaxSpeedPx(vehicle, eng, gear) * TAKEOVER_MAX_REV_SHARE) gear++;
    eng.currentGear = gear;
  }
  eng.clutchPedal = 1.0;
  eng.engineRPM = Math.max(idleRPM, getShaftRPM(vehicle, eng, redlineRPM));
}

/** Highest gear a standing start is possible in, heavy boxes have more low gears and a trailer takes some away. */
function getHighestLaunchGear(vehicle: Vehicle): number {
  const isTractor = vehicle.type.startsWith('tractor_');
  const isHeavy = isTractor || vehicle.type.startsWith('truck_') || vehicle.type === 'bus' || vehicle.type === 'bus_minibus'
    || vehicle.type === 'pickup_heavy' || vehicle.type === 'delivery_truck' || vehicle.type === 'van_camper';
  if (vehicle.trailerId) return isTractor ? 2 : (isHeavy ? 3 : 2);
  return isHeavy ? 5 : 2;
}

export function setManualAutoShiftPref(mode: 'auto' | 'manual'): void {
  playerAutoShiftPref = mode;
}

export function isArticulatedRoller(car: Vehicle): boolean {
  return car.type === 'roller_heavy_tandem' || car.type === 'roller_compact_sidewalk';
}

/**
 * Resolves the true outer perimeter vertex count for a vehicle's soft-body mesh.
 * Never truncates densified 28/32/36-node perimeters down to 16 (which would discard
 * the entire left half of the hull).
 */
function resolveNodeBeamPerimeterCount(car: Vehicle, nodeCount: number, explicitPerim?: number): number {
  if (typeof explicitPerim === 'number' && Number.isFinite(explicitPerim) && explicitPerim >= 8 && explicitPerim <= nodeCount) {
    return Math.min(Math.floor(explicitPerim), 64);
  }
  try {
    const defPerim = getVehicleNodeBeamDefinition(car.type, car.customMeshConfig).perimeterCount;
    if (Number.isFinite(defPerim) && defPerim >= 8 && defPerim <= nodeCount) {
      return Math.min(Math.floor(defPerim), 64);
    }
  } catch {
    // Fallback below if vehicle type is custom/unknown
  }
  if (nodeCount === 24) return 16; // Legacy 16-perimeter + 8-internal layout
  return Math.min(nodeCount, 64);
}

const scratchLivePerimX = new Float64Array(64);
const scratchLivePerimY = new Float64Array(64);

/**
 * Populates outX/outY with the vehicle's complete live closed perimeter in car-local space.
 * Prefers the authoritative Node-Beam nodes (when present) to avoid mismatches against
 * legacy 24-vertex deformedVertices, and falls back to deformedVertices (e.g. remote
 * multiplayer vehicles) using the vehicle's true perimeterCount from its mesh definition.
 * Returns 0 if no valid, non-degenerate perimeter is available.
 */
function collectLiveVehiclePerimeter(
  car: Vehicle,
  outX: Float64Array,
  outY: Float64Array
): number {
  const dmg = car.damage;
  if (!dmg) return 0;

  const halfL = car.length * 0.5;
  const halfW = car.width * 0.5;
  const nb = dmg.nodeBeam;
  const verts = dmg.deformedVertices;

  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  const hasFullWidthTruckBody = !!(
    resolvedTruck &&
    resolvedTruck.body.id !== 'body_none' &&
    resolvedTruck.body.id !== 'body_fifth_wheel'
  );
  const truckSuperstructureHalfW = halfW * 0.94;

  let count = 0;
  if (nb && Array.isArray(nb.nodes) && nb.nodes.length >= 8) {
    const perim = resolveNodeBeamPerimeterCount(car, nb.nodes.length, nb.perimeterCount);
    // Keep nb.perimeterCount repaired on old saves missing the field
    if (!nb.perimeterCount || nb.perimeterCount !== perim) {
      nb.perimeterCount = perim;
    }
    for (let i = 0; i < perim; i++) {
      const n = nb.nodes[i];
      const origX = Number.isFinite(n.origX) ? n.origX : 0;
      let baseY = Number.isFinite(n.origY) ? n.origY : 0;
      if (hasFullWidthTruckBody && Math.abs(baseY) > halfW * 0.15 && Math.abs(baseY) < halfW * 0.55) {
        baseY = baseY > 0 ? truckSuperstructureHalfW : -truckSuperstructureHalfW;
      }
      let ox = Number.isFinite(n.offsetX) ? n.offsetX : 0;
      let oy = Number.isFinite(n.offsetY) ? n.offsetY : 0;
      const limit = halfL * 0.6 + halfW * 0.5;
      ox = Math.max(-limit, Math.min(limit, ox));
      oy = Math.max(-limit, Math.min(limit, oy));
      const x = origX + ox;
      const y = baseY + oy;
      if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
      outX[i] = x;
      outY[i] = y;
    }
    count = perim;
  } else if (verts && verts.length >= 8) {
    const perim = resolveNodeBeamPerimeterCount(car, verts.length, undefined);
    for (let i = 0; i < perim; i++) {
      const v = verts[i];
      const baseX = Number.isFinite(v.localX) ? v.localX : 0;
      let baseY = Number.isFinite(v.localY) ? v.localY : 0;
      if (hasFullWidthTruckBody && Math.abs(baseY) > halfW * 0.15 && Math.abs(baseY) < halfW * 0.55) {
        baseY = baseY > 0 ? truckSuperstructureHalfW : -truckSuperstructureHalfW;
      }
      const x = baseX + (Number.isFinite(v.offsetX) ? v.offsetX : 0) + (Number.isFinite(v.elasticX) ? v.elasticX : 0);
      const y = baseY + (Number.isFinite(v.offsetY) ? v.offsetY : 0) + (Number.isFinite(v.elasticY) ? v.elasticY : 0);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return 0;
      outX[i] = x;
      outY[i] = y;
    }
    count = perim;
  }

  if (count < 8) return 0;

  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const x = outX[i];
    const y = outY[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }

  if (maxX - minX <= car.length * 0.25 || maxY - minY <= car.width * 0.25) {
    return 0;
  }

  // Sanity guard: an undamaged hull must straddle both sides of the longitudinal centerline.
  // Reject any partial/half-ring perimeter rather than silently dropping half the car's collision.
  const nearlyIntactLat = (dmg.leftDent || 0) < 0.5 && (dmg.rightDent || 0) < 0.5;
  if (nearlyIntactLat && (minY > -halfW * 0.20 || maxY < halfW * 0.20)) {
    return 0;
  }
  const nearlyIntactLong = (dmg.frontCrumple || 0) < 0.5 && (dmg.rearCrumple || 0) < 0.5;
  if (nearlyIntactLong && (minX > -halfL * 0.20 || maxX < halfL * 0.20)) {
    return 0;
  }

  return count;
}

/**
 * Реальное пятно контакта кузова с прямоугольным препятствием (стена, здание).
 * Раньше точка контакта бралась «по центру носа», а ширина — по всему кузову, поэтому удар
 * правой половиной мял весь перед одинаково. Теперь пятно берётся по узлам живого контура,
 * которые зашли в препятствие: центр и ширина вдоль стены. Нормаль направлена от препятствия к машине.
 */
const scratchPatchPtsX = new Float64Array(64);
const scratchPatchPtsY = new Float64Array(64);
const scratchInsideIndices = new Int32Array(64);

function computeBoxContactPatch(
  car: Vehicle,
  box: { x: number; y: number; width: number; height: number },
  nX: number,
  nY: number
): { x: number; y: number; widthPx: number } {
  const fallback = {
    x: car.x - nX * (car.length / 2),
    y: car.y - nY * (car.width / 2),
    widthPx: car.width
  };
  const nodes = car.damage?.nodeBeam?.nodes;
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  let ptsCount = 0;
  if (nodes && nodes.length >= 8) {
    const perim = resolveNodeBeamPerimeterCount(car, nodes.length, car.damage!.nodeBeam!.perimeterCount);
    for (let i = 0; i < perim; i++) {
      const n = nodes[i];
      scratchPatchPtsX[ptsCount] = car.x + n.x * cosA - n.y * sinA;
      scratchPatchPtsY[ptsCount] = car.y + n.x * sinA + n.y * cosA;
      ptsCount++;
    }
  } else {
    const hl = car.length / 2;
    const hw = car.width / 2;
    const offsets = [hl, -hw, hl, hw, -hl, -hw, -hl, hw, hl, 0, -hl, 0, 0, -hw, 0, hw];
    for (let i = 0; i < offsets.length; i += 2) {
      const lx = offsets[i];
      const ly = offsets[i + 1];
      scratchPatchPtsX[ptsCount] = car.x + lx * cosA - ly * sinA;
      scratchPatchPtsY[ptsCount] = car.y + lx * sinA + ly * cosA;
      ptsCount++;
    }
  }

  const tX = -nY;
  const tY = nX;
  const margin = 1.0;
  const minBoxX = box.x - margin;
  const maxBoxX = box.x + box.width + margin;
  const minBoxY = box.y - margin;
  const maxBoxY = box.y + box.height + margin;

  let insideCount = 0;
  for (let i = 0; i < ptsCount; i++) {
    const px = scratchPatchPtsX[i];
    const py = scratchPatchPtsY[i];
    if (px >= minBoxX && px <= maxBoxX && py >= minBoxY && py <= maxBoxY) {
      scratchInsideIndices[insideCount++] = i;
    }
  }

  if (insideCount === 0) {
    let minProj = Infinity;
    for (let i = 0; i < ptsCount; i++) {
      const proj = scratchPatchPtsX[i] * nX + scratchPatchPtsY[i] * nY;
      if (proj < minProj) minProj = proj;
    }
    const thresh = minProj + 1.5;
    for (let i = 0; i < ptsCount; i++) {
      const proj = scratchPatchPtsX[i] * nX + scratchPatchPtsY[i] * nY;
      if (proj <= thresh) {
        scratchInsideIndices[insideCount++] = i;
      }
    }
  }

  if (insideCount === 0) return fallback;

  let minS = Infinity, maxS = -Infinity;
  let deepestIdx = scratchInsideIndices[0];
  let deepestProj = Infinity;

  for (let i = 0; i < insideCount; i++) {
    const idx = scratchInsideIndices[i];
    const px = scratchPatchPtsX[idx];
    const py = scratchPatchPtsY[idx];
    const sCoord = px * tX + py * tY;
    if (sCoord < minS) minS = sCoord;
    if (sCoord > maxS) maxS = sCoord;
    const proj = px * nX + py * nY;
    if (proj < deepestProj) {
      deepestProj = proj;
      deepestIdx = idx;
    }
  }

  const sCenter = (minS + maxS) / 2;
  const deepX = scratchPatchPtsX[deepestIdx];
  const deepY = scratchPatchPtsY[deepestIdx];
  const sDeep = deepX * tX + deepY * tY;

  return {
    x: deepX + tX * (sCenter - sDeep),
    y: deepY + tY * (sCenter - sDeep),
    widthPx: Math.max(4, Math.min(car.width, maxS - minS + 3))
  };
}

/** Угол излома, начиная с которого длинный кузов сталкивается двумя коробками. */
const BENT_HULL_MIN_ANGLE = 0.10;

/**
 * Изломанный длинный кузов (автобус, грузовик) одной коробкой не описать: она накрывает пустоту
 * на внутренней стороне излома. Строит по коробке на переднюю и заднюю половины вдоль их осей.
 * Возвращает null, если кузов короткий или прямой.
 */
function getBentVehicleOBBs(car: Vehicle, perimCount: number, extraMargin: number): VehicleCollisionOBB[] | null {
  const nodes = car.damage?.nodeBeam?.nodes;
  if (!nodes || perimCount < 8 || car.length < car.width * 2.8) return null;
  const L = car.length;

  // Средняя линия: центры кормы, середины и носа по живому контуру
  const sum = [0, 0, 0], sumX = [0, 0, 0], sumY = [0, 0, 0];
  for (let i = 0; i < perimCount; i++) {
    const ox = nodes[i].origX;
    const part = ox < -L * 0.3 ? 0 : ox > L * 0.3 ? 2 : Math.abs(ox) < L * 0.2 ? 1 : -1;
    if (part < 0) continue;
    sum[part]++;
    sumX[part] += scratchLivePerimX[i];
    sumY[part] += scratchLivePerimY[i];
  }
  if (!sum[0] || !sum[1] || !sum[2]) return null;
  const rearAng = Math.atan2(sumY[1] / sum[1] - sumY[0] / sum[0], sumX[1] / sum[1] - sumX[0] / sum[0]);
  const frontAng = Math.atan2(sumY[2] / sum[2] - sumY[1] / sum[1], sumX[2] / sum[2] - sumX[1] / sum[1]);
  if (Math.abs(Math.atan2(Math.sin(frontAng - rearAng), Math.cos(frontAng - rearAng))) < BENT_HULL_MIN_ANGLE) return null;

  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const result: VehicleCollisionOBB[] = [];
  for (const [side, ang] of [[-1, rearAng], [1, frontAng]]) {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
    for (let i = 0; i < perimCount; i++) {
      if (nodes[i].origX * side < -L * 0.04) continue;
      const u = scratchLivePerimX[i] * cos + scratchLivePerimY[i] * sin;
      const v = -scratchLivePerimX[i] * sin + scratchLivePerimY[i] * cos;
      minU = Math.min(minU, u);
      maxU = Math.max(maxU, u);
      minV = Math.min(minV, v);
      maxV = Math.max(maxV, v);
    }
    if (!(maxU > minU) || !(maxV > minV)) return null;
    const halfLength = (maxU - minU) / 2 + extraMargin;
    const halfWidth = (maxV - minV) / 2 + extraMargin;
    const u = (maxU + minU) / 2;
    const v = (maxV + minV) / 2;
    const lx = u * cos - v * sin;
    const ly = u * sin + v * cos;
    const centerX = car.x + lx * carCos - ly * carSin;
    const centerY = car.y + lx * carSin + ly * carCos;
    const angle = car.angle + ang;
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    result.push({
      corners: [
        [1, 1], [1, -1], [-1, -1], [-1, 1]
      ].map(([a, b]) => ({
        x: centerX + c * halfLength * a - sn * halfWidth * b,
        y: centerY + sn * halfLength * a + c * halfWidth * b
      })),
      angle,
      centerX,
      centerY,
      halfL: halfLength,
      halfW: halfWidth,
      axes: [{ x: c, y: sn }, { x: -sn, y: c }]
    });
  }
  return result;
}

export function getVehicleCollisionOBBs(car: Vehicle, extraMargin = 0.5): VehicleCollisionOBB[] {
  const dmg = car.damage;
  const baseHalfL = car.length * 0.5;
  const baseHalfW = car.width * 0.5;

  // Derive the OBB from the COMPLETE live node-beam/deformed perimeter (all perimeterCount nodes,
  // never truncated to 16). Never let monotonic historical single-node scalar dents (leftDent/rightDent)
  // shave away intact regions of the live visual hull — doing so caused intact cars to lose half their collision.
  const perimCount = collectLiveVehiclePerimeter(car, scratchLivePerimX, scratchLivePerimY);
  const bent = getBentVehicleOBBs(car, perimCount, extraMargin);
  if (bent) return bent;
  let minLocalX = Infinity;
  let maxLocalX = -Infinity;
  let minLocalY = Infinity;
  let maxLocalY = -Infinity;

  for (let i = 0; i < perimCount; i++) {
    const x = Math.max(-baseHalfL * 1.08, Math.min(baseHalfL * 1.08, scratchLivePerimX[i]));
    const y = Math.max(-baseHalfW * 1.08, Math.min(baseHalfW * 1.08, scratchLivePerimY[i]));
    if (x < minLocalX) minLocalX = x;
    if (x > maxLocalX) maxLocalX = x;
    if (y < minLocalY) minLocalY = y;
    if (y > maxLocalY) maxLocalY = y;
  }

  const hasLivePerimeter = perimCount >= 8 &&
    Number.isFinite(minLocalX) && Number.isFinite(maxLocalX) &&
    Number.isFinite(minLocalY) && Number.isFinite(maxLocalY) &&
    maxLocalX - minLocalX > car.length * 0.25 &&
    maxLocalY - minLocalY > car.width * 0.25;

  let collisionMinX: number;
  let collisionMaxX: number;
  let collisionMinY: number;
  let collisionMaxY: number;

  if (hasLivePerimeter) {
    collisionMinX = minLocalX;
    collisionMaxX = maxLocalX;
    collisionMinY = minLocalY;
    collisionMaxY = maxLocalY;
  } else {
    const frontC = Math.max(0, Math.min(baseHalfL * 0.45, dmg?.frontCrumple || 0));
    const rearC = Math.max(0, Math.min(baseHalfL * 0.45, dmg?.rearCrumple || 0));
    const leftD = Math.max(0, Math.min(baseHalfW * 0.45, dmg?.leftDent || 0));
    const rightD = Math.max(0, Math.min(baseHalfW * 0.45, dmg?.rightDent || 0));
    collisionMinX = -baseHalfL + rearC;
    collisionMaxX = baseHalfL - frontC;
    collisionMinY = -baseHalfW + leftD;
    collisionMaxY = baseHalfW - rightD;
  }

  const effL = Math.max(car.length * 0.45, collisionMaxX - collisionMinX);
  const effW = Math.max(car.width * 0.45, collisionMaxY - collisionMinY);
  const centerLongShift = (collisionMaxX + collisionMinX) * 0.5;
  const centerLatShift = (collisionMaxY + collisionMinY) * 0.5;

  if (isArticulatedRoller(car) && Math.abs(car.steerAngle || 0) > 0.001) {
    const gamma = car.steerAngle || 0;
    const rearL = effL * 0.50;
    const frontL = effL * 0.50;

    const rearHalfL = rearL / 2 + extraMargin;
    const rearHalfW = effW / 2 + extraMargin;
    const rearAngle = car.angle;
    const cosR = Math.cos(rearAngle);
    const sinR = Math.sin(rearAngle);
    const rearCenterX = car.x + cosR * (-rearL / 2);
    const rearCenterY = car.y + sinR * (-rearL / 2);

    const rearCorners = [
      { x: rearCenterX + cosR * rearHalfL - sinR * rearHalfW, y: rearCenterY + sinR * rearHalfL + cosR * rearHalfW },
      { x: rearCenterX + cosR * rearHalfL + sinR * rearHalfW, y: rearCenterY + sinR * rearHalfL - cosR * rearHalfW },
      { x: rearCenterX - cosR * rearHalfL + sinR * rearHalfW, y: rearCenterY - sinR * rearHalfL - cosR * rearHalfW },
      { x: rearCenterX - cosR * rearHalfL - sinR * rearHalfW, y: rearCenterY - sinR * rearHalfL + cosR * rearHalfW }
    ];

    const frontHalfL = frontL / 2 + extraMargin;
    const frontHalfW = effW / 2 + extraMargin;
    const frontAngle = car.angle + gamma;
    const cosF = Math.cos(frontAngle);
    const sinF = Math.sin(frontAngle);
    const frontCenterX = car.x + cosF * (frontL / 2);
    const frontCenterY = car.y + sinF * (frontL / 2);

    const frontCorners = [
      { x: frontCenterX + cosF * frontHalfL - sinF * frontHalfW, y: frontCenterY + sinF * frontHalfL + cosF * frontHalfW },
      { x: frontCenterX + cosF * frontHalfL + sinF * frontHalfW, y: frontCenterY + sinF * frontHalfL - cosF * frontHalfW },
      { x: frontCenterX - cosF * frontHalfL + sinF * frontHalfW, y: frontCenterY - sinF * frontHalfL - cosF * frontHalfW },
      { x: frontCenterX - cosF * frontHalfL - sinF * frontHalfW, y: frontCenterY - sinF * frontHalfL + cosF * frontHalfW }
    ];

    return [
      {
        centerX: rearCenterX,
        centerY: rearCenterY,
        halfL: rearHalfL,
        halfW: rearHalfW,
        angle: rearAngle,
        corners: rearCorners,
        axes: [{ x: cosR, y: sinR }, { x: -sinR, y: cosR }]
      },
      {
        centerX: frontCenterX,
        centerY: frontCenterY,
        halfL: frontHalfL,
        halfW: frontHalfW,
        angle: frontAngle,
        corners: frontCorners,
        axes: [{ x: cosF, y: sinF }, { x: -sinF, y: cosF }]
      }
    ];
  }

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const centerX = car.x + cosA * centerLongShift - sinA * centerLatShift;
  const centerY = car.y + sinA * centerLongShift + cosA * centerLatShift;

  const halfL = effL / 2 + extraMargin;
  const halfW = effW / 2 + extraMargin;

  const corners = [
    { x: centerX + cosA * halfL - sinA * halfW, y: centerY + sinA * halfL + cosA * halfW },
    { x: centerX + cosA * halfL + sinA * halfW, y: centerY + sinA * halfL - cosA * halfW },
    { x: centerX - cosA * halfL + sinA * halfW, y: centerY - sinA * halfL - cosA * halfW },
    { x: centerX - cosA * halfL - sinA * halfW, y: centerY - sinA * halfL + cosA * halfW }
  ];

  return [
    {
      centerX,
      centerY,
      halfL,
      halfW,
      angle: car.angle,
      corners,
      axes: [{ x: cosA, y: sinA }, { x: -sinA, y: cosA }]
    }
  ];
}

export function checkOBBBoxCollision(
  obb: VehicleCollisionOBB,
  box: { x: number; y: number; width: number; height: number },
  velX: number = 0,
  velY: number = 0,
  prevCenterX?: number,
  prevCenterY?: number
): CollisionResult {
  const cornersB = [
    { x: box.x, y: box.y },
    { x: box.x + box.width, y: box.y },
    { x: box.x + box.width, y: box.y + box.height },
    { x: box.x, y: box.y + box.height }
  ];

  const axes = [
    obb.axes[0],
    obb.axes[1],
    { x: 1, y: 0 },
    { x: 0, y: 1 }
  ];

  const bCenterX = box.x + box.width / 2;
  const bCenterY = box.y + box.height / 2;
  const dirX = obb.centerX - bCenterX;
  const dirY = obb.centerY - bCenterY;
  const hasPrev = typeof prevCenterX === 'number' && typeof prevCenterY === 'number' &&
    Number.isFinite(prevCenterX) && Number.isFinite(prevCenterY);
  const prevDirX = hasPrev ? (prevCenterX! - bCenterX) : dirX;
  const prevDirY = hasPrev ? (prevCenterY! - bCenterY) : dirY;
  const stepDx = hasPrev ? (obb.centerX - prevCenterX!) : 0;
  const stepDy = hasPrev ? (obb.centerY - prevCenterY!) : 0;

  let minOverlap = 999999;
  let smallestAxisX = 0;
  let smallestAxisY = 0;

  // Ось удара выбирается не только по минимальному перекрытию, но и по
  // направлению движения. Раньше при скорости 1500 px/s машина за один кадр
  // заходила в стену глубже, чем её полширины, и SAT выбирал поперечную ось:
  // машину выталкивало вбок, она не тормозила и проходила сквозь здание.
  let impactOverlap = 0;
  let impactAxisX = 0;
  let impactAxisY = 0;
  let bestApproach = -Infinity;

  for (const axis of axes) {
    let minA = 999999;
    let maxA = -999999;
    for (const p of obb.corners) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }

    let minB = 999999;
    let maxB = -999999;
    for (const p of cornersB) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }

    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) {
      return { collided: false, normalX: 0, normalY: 0, depth: 0 };
    }

    // Нормаль ориентируем от препятствия к машине (с защитой от перехлёста центра на тонких стенах).
    let orientedX = axis.x;
    let orientedY = axis.y;
    const curProj = dirX * orientedX + dirY * orientedY;
    let orientSign = curProj;
    let resolvedByPrev = false;
    if (hasPrev) {
      const prevProj = prevDirX * orientedX + prevDirY * orientedY;
      const moveAlong = Math.abs(stepDx * orientedX + stepDy * orientedY);
      if (prevProj * curProj <= 0 && moveAlong >= Math.abs(curProj) * 0.9 && Math.abs(prevProj) > 0.05) {
        orientSign = prevProj;
        resolvedByPrev = true;
      }
    }
    if (orientSign < 0) {
      orientedX = -orientedX;
      orientedY = -orientedY;
    }
    if (!resolvedByPrev && Math.abs(curProj) < Math.min(3.5, overlap * 0.45) && (velX * velX + velY * velY) > 36) {
      if ((velX * orientedX + velY * orientedY) > 6.0) {
        orientedX = -orientedX;
        orientedY = -orientedY;
      }
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      smallestAxisX = orientedX;
      smallestAxisY = orientedY;
    }

    // approach > 0 — машина движется в сторону препятствия по этой оси.
    const approach = -(velX * orientedX + velY * orientedY);
    if (approach > bestApproach) {
      bestApproach = approach;
      impactAxisX = orientedX;
      impactAxisY = orientedY;
      impactOverlap = overlap;
    }
  }

  const speedSq = velX * velX + velY * velY;
  // Ось удара берём только если её перекрытие сопоставимо с минимальным.
  // Иначе при скольжении вдоль стены «ось движения» (вдоль стены) имела бы
  // огромное перекрытие и машину отбрасывало бы назад вместо бокового скольжения.
  const impactAxisComparable = impactOverlap <= minOverlap * 2.5 + 2.0;
  const useImpactAxis =
    speedSq > 36 &&
    bestApproach > 1.0 &&
    impactOverlap > 0 &&
    impactAxisComparable &&
    Number.isFinite(impactOverlap);

  return {
    collided: true,
    normalX: useImpactAxis ? impactAxisX : smallestAxisX,
    normalY: useImpactAxis ? impactAxisY : smallestAxisY,
    depth: useImpactAxis ? impactOverlap : minOverlap
  };
}

const scratchPolyWX = new Float64Array(64);
const scratchPolyWY = new Float64Array(64);

function pointInFloatPoly(px: number, py: number, xs: Float64Array, ys: Float64Array, count: number): boolean {
  let inside = false;
  for (let i = 0, j = count - 1; i < count; j = i++) {
    const xi = xs[i], yi = ys[i];
    const xj = xs[j], yj = ys[j];
    const denom = (yj - yi) === 0 ? 1e-9 : (yj - yi);
    if (((yi > py) !== (yj > py)) && px < ((xj - xi) * (py - yi)) / denom + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function segmentIntersectsBox(
  x0: number, y0: number, x1: number, y1: number,
  bx0: number, by0: number, bx1: number, by1: number
): boolean {
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  const p = [-dx, dx, -dy, dy];
  const q = [x0 - bx0, bx1 - x0, y0 - by0, by1 - y0];
  for (let k = 0; k < 4; k++) {
    if (Math.abs(p[k]) < 1e-9) {
      if (q[k] < 0) return false;
    } else {
      const r = q[k] / p[k];
      if (p[k] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function refineCarBoxCollisionWithPolygon(
  car: Vehicle,
  box: { x: number; y: number; width: number; height: number },
  broadphase: CollisionResult,
  prevCenterX?: number,
  prevCenterY?: number
): CollisionResult {
  if (!broadphase.collided || isArticulatedRoller(car)) return broadphase;
  const perimCount = collectLiveVehiclePerimeter(car, scratchLivePerimX, scratchLivePerimY);
  if (perimCount < 8) return broadphase;

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
  for (let i = 0; i < perimCount; i++) {
    const lx = scratchLivePerimX[i];
    const ly = scratchLivePerimY[i];
    const wx = car.x + lx * cosA - ly * sinA;
    const wy = car.y + lx * sinA + ly * cosA;
    scratchPolyWX[i] = wx;
    scratchPolyWY[i] = wy;
    if (wx < pMinX) pMinX = wx;
    if (wx > pMaxX) pMaxX = wx;
    if (wy < pMinY) pMinY = wy;
    if (wy > pMaxY) pMaxY = wy;
  }

  const bx0 = box.x;
  const bx1 = box.x + box.width;
  const by0 = box.y;
  const by1 = box.y + box.height;

  if (pMaxX <= bx0 || pMinX >= bx1 || pMaxY <= by0 || pMinY >= by1) {
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  // Verify true polygon-vs-AABB intersection (excludes ghost unhit corners of bounding OBB)
  let intersects = false;
  for (let i = 0; i < perimCount; i++) {
    const wx = scratchPolyWX[i], wy = scratchPolyWY[i];
    if (wx > bx0 && wx < bx1 && wy > by0 && wy < by1) {
      intersects = true;
      break;
    }
  }
  if (!intersects) {
    if (
      pointInFloatPoly(bx0, by0, scratchPolyWX, scratchPolyWY, perimCount) ||
      pointInFloatPoly(bx1, by0, scratchPolyWX, scratchPolyWY, perimCount) ||
      pointInFloatPoly(bx1, by1, scratchPolyWX, scratchPolyWY, perimCount) ||
      pointInFloatPoly(bx0, by1, scratchPolyWX, scratchPolyWY, perimCount)
    ) {
      intersects = true;
    }
  }
  if (!intersects) {
    for (let i = 0; i < perimCount; i++) {
      const next = (i + 1) % perimCount;
      if (segmentIntersectsBox(scratchPolyWX[i], scratchPolyWY[i], scratchPolyWX[next], scratchPolyWY[next], bx0, by0, bx1, by1)) {
        intersects = true;
        break;
      }
    }
  }
  if (!intersects) {
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  // Compute exact slab-clipped penetration depth along box X and Y faces
  let slabMinX = Infinity, slabMaxX = -Infinity;
  let slabMinY = Infinity, slabMaxY = -Infinity;
  for (let i = 0; i < perimCount; i++) {
    const x0 = scratchPolyWX[i], y0 = scratchPolyWY[i];
    const next = (i + 1) % perimCount;
    const x1 = scratchPolyWX[next], y1 = scratchPolyWY[next];

    if (y0 >= by0 && y0 <= by1) {
      if (x0 < slabMinX) slabMinX = x0;
      if (x0 > slabMaxX) slabMaxX = x0;
    }
    if (y0 !== y1) {
      if ((y0 < by0 && y1 >= by0) || (y1 < by0 && y0 >= by0)) {
        const ix = x0 + ((by0 - y0) / (y1 - y0)) * (x1 - x0);
        if (ix < slabMinX) slabMinX = ix;
        if (ix > slabMaxX) slabMaxX = ix;
      }
      if ((y0 <= by1 && y1 > by1) || (y1 <= by1 && y0 > by1)) {
        const ix = x0 + ((by1 - y0) / (y1 - y0)) * (x1 - x0);
        if (ix < slabMinX) slabMinX = ix;
        if (ix > slabMaxX) slabMaxX = ix;
      }
    }

    if (x0 >= bx0 && x0 <= bx1) {
      if (y0 < slabMinY) slabMinY = y0;
      if (y0 > slabMaxY) slabMaxY = y0;
    }
    if (x0 !== x1) {
      if ((x0 < bx0 && x1 >= bx0) || (x1 < bx0 && x0 >= bx0)) {
        const iy = y0 + ((bx0 - x0) / (x1 - x0)) * (y1 - y0);
        if (iy < slabMinY) slabMinY = iy;
        if (iy > slabMaxY) slabMaxY = iy;
      }
      if ((x0 <= bx1 && x1 > bx1) || (x1 <= bx1 && x0 > bx1)) {
        const iy = y0 + ((bx1 - x0) / (x1 - x0)) * (y1 - y0);
        if (iy < slabMinY) slabMinY = iy;
        if (iy > slabMaxY) slabMaxY = iy;
      }
    }
  }
  if (!Number.isFinite(slabMinX)) { slabMinX = pMinX; slabMaxX = pMaxX; }
  if (!Number.isFinite(slabMinY)) { slabMinY = pMinY; slabMaxY = pMaxY; }

  const bCenterX = (bx0 + bx1) * 0.5;
  const bCenterY = (by0 + by1) * 0.5;
  const refX = typeof prevCenterX === 'number' && Number.isFinite(prevCenterX) ? prevCenterX : car.x;
  const refY = typeof prevCenterY === 'number' && Number.isFinite(prevCenterY) ? prevCenterY : car.y;

  const dLeft = Math.max(0, slabMaxX - bx0);
  const dRight = Math.max(0, bx1 - slabMinX);
  const pushLeft = Math.abs(refX - bCenterX) > Math.max(2.0, (bx1 - bx0) * 0.35)
    ? (refX < bCenterX)
    : (dLeft <= dRight);
  const nxX = pushLeft ? -1 : 1;
  const depthX = pushLeft ? dLeft : dRight;

  const dTop = Math.max(0, slabMaxY - by0);
  const dBottom = Math.max(0, by1 - slabMinY);
  const pushTop = Math.abs(refY - bCenterY) > Math.max(2.0, (by1 - by0) * 0.35)
    ? (refY < bCenterY)
    : (dTop <= dBottom);
  const nyY = pushTop ? -1 : 1;
  const depthY = pushTop ? dTop : dBottom;

  const minDepth = Math.min(depthX, depthY);
  if (minDepth <= 1e-5) {
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  let outNx = depthX <= depthY ? nxX : 0;
  let outNy = depthX <= depthY ? 0 : nyY;
  let outDepth = minDepth;

  const vx = car.vx || 0;
  const vy = car.vy || 0;
  if (vx * vx + vy * vy > 36) {
    const appX = -vx * nxX;
    const appY = -vy * nyY;
    if (appX > appY && appX > 1.0 && depthX <= minDepth * 2.5 + 2.0 && depthX > 0) {
      outNx = nxX; outNy = 0; outDepth = depthX;
    } else if (appY > appX && appY > 1.0 && depthY <= minDepth * 2.5 + 2.0 && depthY > 0) {
      outNx = 0; outNy = nyY; outDepth = depthY;
    }
  }

  return { collided: true, normalX: outNx, normalY: outNy, depth: outDepth };
}

export function checkCarBoxCollision(
  car: Vehicle,
  box: { x: number; y: number; width: number; height: number },
  prevCenterX?: number,
  prevCenterY?: number
): CollisionResult {
  const obbs = getVehicleCollisionOBBs(car, 0);
  let bestResult: CollisionResult = { collided: false, normalX: 0, normalY: 0, depth: 0 };
  let maxDepth = 0;

  for (const obb of obbs) {
    const offsetPrevX = typeof prevCenterX === 'number' ? prevCenterX + (obb.centerX - car.x) : undefined;
    const offsetPrevY = typeof prevCenterY === 'number' ? prevCenterY + (obb.centerY - car.y) : undefined;
    const res = checkOBBBoxCollision(obb, box, car.vx || 0, car.vy || 0, offsetPrevX, offsetPrevY);
    if (res.collided && res.depth > maxDepth) {
      maxDepth = res.depth;
      bestResult = res;
    }
  }

  if (!bestResult.collided) return bestResult;
  return refineCarBoxCollisionWithPolygon(car, box, bestResult, prevCenterX, prevCenterY);
}

function polySignedArea(poly: { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    a += p0.x * p1.y - p1.x * p0.y;
  }
  return a * 0.5;
}

function pointInPoly(px: number, py: number, poly: { x: number; y: number }[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function checkCirclePolygonCollision(
  px: number,
  py: number,
  radius: number,
  poly: { x: number; y: number }[]
): { collided: boolean; normalX: number; normalY: number; depth: number } {
  const n = poly.length;
  const inside = pointInPoly(px, py, poly);
  const sign = polySignedArea(poly) >= 0 ? 1 : -1;

  let bestDistSq = Infinity;
  let bestNx = 0;
  let bestNy = -1;

  for (let i = 0; i < n; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % n];
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const lenSq = ex * ex + ey * ey;
    if (lenSq < 1e-6) continue;
    const t = Math.max(0, Math.min(1, ((px - a.x) * ex + (py - a.y) * ey) / lenSq));
    const cx = a.x + ex * t;
    const cy = a.y + ey * t;
    const dx = px - cx;
    const dy = py - cy;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      if (inside || dSq < 1e-6) {
        const len = Math.sqrt(lenSq);
        bestNx = (sign * ey) / len;
        bestNy = (-sign * ex) / len;
      } else {
        const d = Math.sqrt(dSq);
        bestNx = dx / d;
        bestNy = dy / d;
      }
    }
  }

  const dist = Math.sqrt(bestDistSq);
  if (inside) {
    return { collided: true, normalX: bestNx, normalY: bestNy, depth: dist + radius };
  }
  if (dist < radius) {
    return { collided: true, normalX: bestNx, normalY: bestNy, depth: radius - dist };
  }
  return { collided: false, normalX: 0, normalY: 0, depth: 0 };
}

function checkCarPolygonCollision(car: Vehicle, building: Building): CollisionResult {
  const poly = building.polygon!;
  const halfL = car.length * 0.5;
  const halfW = car.width * 0.5;
  const boundR = Math.hypot(halfL, halfW);
  if (
    car.x + boundR < building.x ||
    car.x - boundR > building.x + building.width ||
    car.y + boundR < building.y ||
    car.y - boundR > building.y + building.height
  ) {
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);
  const sign = polySignedArea(poly) >= 0 ? 1 : -1;
  const n = poly.length;

  let bestDepth = 0;
  let bestNx = 0;
  let bestNy = 0;

  const perimCount = !isArticulatedRoller(car) ? collectLiveVehiclePerimeter(car, scratchLivePerimX, scratchLivePerimY) : 0;
  if (perimCount >= 8) {
    for (let pi = 0; pi < perimCount; pi++) {
      const lx = scratchLivePerimX[pi];
      const ly = scratchLivePerimY[pi];
      const wx = car.x + lx * cos - ly * sin;
      const wy = car.y + lx * sin + ly * cos;
      const hit = checkCirclePolygonCollision(wx, wy, 0.25, poly);
      if (hit.collided && hit.depth > bestDepth) {
        bestDepth = hit.depth;
        bestNx = hit.normalX;
        bestNy = hit.normalY;
      }
    }
  } else {
    // Fallback probes against angled wall
    const probeR = 2.0;
    const localProbes: [number, number][] = [
      [halfL - probeR, -halfW + probeR],
      [halfL - probeR, halfW - probeR],
      [-halfL + probeR, -halfW + probeR],
      [-halfL + probeR, halfW - probeR],
      [halfL - probeR, 0],
      [-halfL + probeR, 0],
      [0, -halfW + probeR],
      [0, halfW - probeR],
      [0, 0],
    ];

    for (let pi = 0; pi < localProbes.length; pi++) {
      const [lx, ly] = localProbes[pi];
      const wx = car.x + lx * cos - ly * sin;
      const wy = car.y + lx * sin + ly * cos;
      const r = pi === 8 ? Math.min(halfL, halfW) : probeR;
      const hit = checkCirclePolygonCollision(wx, wy, r, poly);
      if (hit.collided && hit.depth > bestDepth) {
        bestDepth = hit.depth;
        bestNx = hit.normalX;
        bestNy = hit.normalY;
      }
    }
  }

  // Also test polygon vertices poking into the car's oriented box
  for (let i = 0; i < n; i++) {
    const vx = poly[i].x - car.x;
    const vy = poly[i].y - car.y;
    const lx = vx * cos + vy * sin;
    const ly = -vx * sin + vy * cos;
    if (Math.abs(lx) < halfL && Math.abs(ly) < halfW) {
      const penX = halfL - Math.abs(lx);
      const penY = halfW - Math.abs(ly);
      if (Math.min(penX, penY) > bestDepth) {
        if (penX < penY) {
          const s = lx > 0 ? -1 : 1;
          bestDepth = penX;
          bestNx = s * cos;
          bestNy = s * sin;
        } else {
          const s = ly > 0 ? -1 : 1;
          bestDepth = penY;
          bestNx = -s * sin;
          bestNy = s * cos;
        }
      }
    }
  }

  // Sanity guard: if car center is strictly inside, ensure outward edge normal
  if (bestDepth > 0) {
    if (bestNx * bestNx + bestNy * bestNy < 0.01) {
      const a = poly[0];
      const b = poly[1];
      const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      bestNx = (sign * (b.y - a.y)) / len;
      bestNy = (-sign * (b.x - a.x)) / len;
    }
    return { collided: true, normalX: bestNx, normalY: bestNy, depth: bestDepth };
  }
  return { collided: false, normalX: 0, normalY: 0, depth: 0 };
}

// Check intersection between rotated car box and AABB / polygon building
export function checkCarBuildingCollision(
  car: Vehicle,
  building: Building,
  prevCenterX?: number,
  prevCenterY?: number
): CollisionResult {
  if (building.type === 'garage_ramp' || (building as any).garageSubtype === 'ramp' || building.isCanopy) {
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  if (building.type === 'gas_station_canopy'|| building.type === 'gas_station_island') {
    for (const sub of GAS_STATION_STRUCTURAL_SUB_BOXES) {
      const res = checkCarBoxCollision(car, sub, prevCenterX, prevCenterY);
      if (res.collided) {
        return res;
      }
    }
    return { collided: false, normalX: 0, normalY: 0, depth: 0 };
  }

  if (building.polygon && building.polygon.length >= 3) {
    return checkCarPolygonCollision(car, building);
  }

  return checkCarBoxCollision(car, building, prevCenterX, prevCenterY);
}

export function checkPedestrianBoxCollision(
  px: number,
  py: number,
  radius: number,
  box: { x: number; y: number; width: number; height: number }
): { x: number; y: number; collided: boolean } {
  const closestX = Math.max(box.x, Math.min(px, box.x + box.width));
  const closestY = Math.max(box.y, Math.min(py, box.y + box.height));

  const distX = px - closestX;
  const distY = py - closestY;
  const distSq = distX * distX + distY * distY;

  if (distSq < radius * radius && distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    const nx = distX / dist;
    const ny = distY / dist;
    return {
      x: px + nx * overlap,
      y: py + ny * overlap,
      collided: true
    };
  } else if (distSq <= 0.0001) {
    // Inside box, push out towards nearest edge
    const dLeft = px - box.x;
    const dRight = (box.x + box.width) - px;
    const dTop = py - box.y;
    const dBottom = (box.y + box.height) - py;
    const minD = Math.min(dLeft, dRight, dTop, dBottom);
    if (minD === dLeft) return { x: box.x - radius, y: py, collided: true };
    if (minD === dRight) return { x: box.x + box.width + radius, y: py, collided: true };
    if (minD === dTop) return { x: px, y: box.y - radius, collided: true };
    return { x: px, y: box.y + box.height + radius, collided: true };
  }

  return { x: px, y: py, collided: false };
}

// Circle-AABB / Circle-Circle collision for pedestrian against building
export function checkPedestrianBuildingCollision(
  px: number,
  py: number,
  radius: number,
  building: Building
): { x: number; y: number; collided: boolean } {
  if (building.type === 'garage_ramp' || (building as any).garageSubtype === 'ramp' || building.isCanopy) {
    return { x: px, y: py, collided: false };
  }

  if (building.type === 'gas_station_canopy'|| building.type === 'gas_station_island') {
    let currentX = px;
    let currentY = py;
    let collidedAny = false;
    for (const sub of GAS_STATION_STRUCTURAL_SUB_BOXES) {
      const res = checkPedestrianBoxCollision(currentX, currentY, radius, sub);
      if (res.collided) {
        currentX = res.x;
        currentY = res.y;
        collidedAny = true;
      }
    }
    return { x: currentX, y: currentY, collided: collidedAny };
  }

  if (building.type === 'park_monument') {
    const cx = building.x + building.width / 2;
    const cy = building.y + building.height / 2;
    const fountainRadius = building.width / 2;
    const dx = px - cx;
    const dy = py - cy;
    const distSq = dx * dx + dy * dy;
    const minSafeDist = fountainRadius + radius;

    if (distSq < minSafeDist * minSafeDist) {
      const dist = Math.sqrt(distSq);
      if (dist > 0.0001) {
        return {
          x: cx + (dx / dist) * minSafeDist,
          y: cy + (dy / dist) * minSafeDist,
          collided: true
        };
      } else {
        return {
          x: cx + minSafeDist,
          y: cy,
          collided: true
        };
      }
    }
    return { x: px, y: py, collided: false };
  }

  if (building.polygon && building.polygon.length >= 3) {
    if (
      px + radius < building.x ||
      px - radius > building.x + building.width ||
      py + radius < building.y ||
      py - radius > building.y + building.height
    ) {
      return { x: px, y: py, collided: false };
    }
    const hit = checkCirclePolygonCollision(px, py, radius, building.polygon);
    if (hit.collided) {
      return {
        x: px + hit.normalX * hit.depth,
        y: py + hit.normalY * hit.depth,
        collided: true,
      };
    }
    return { x: px, y: py, collided: false };
  }

  const closestX = Math.max(building.x, Math.min(px, building.x + building.width));
  const closestY = Math.max(building.y, Math.min(py, building.y + building.height));

  const distX = px - closestX;
  const distY = py - closestY;
  const distSq = distX * distX + distY * distY;

  if (distSq < radius * radius && distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    const nx = distX / dist;
    const ny = distY / dist;
    return {
      x: px + nx * overlap,
      y: py + ny * overlap,
      collided: true
    };
  } else if (distSq <= 0.0001) {
    // Inside building, push out towards nearest edge
    const dLeft = px - building.x;
    const dRight = (building.x + building.width) - px;
    const dTop = py - building.y;
    const dBottom = (building.y + building.height) - py;
    const minD = Math.min(dLeft, dRight, dTop, dBottom);
    if (minD === dLeft) return { x: building.x - radius, y: py, collided: true };
    if (minD === dRight) return { x: building.x + building.width + radius, y: py, collided: true };
    if (minD === dTop) return { x: px, y: building.y - radius, collided: true };
    return { x: px, y: building.y + building.height + radius, collided: true };
  }

  return { x: px, y: py, collided: false };
}

// Circle-Vehicle collision for pedestrian, circular props, poles, and trees against vehicle body
export function checkPedestrianVehicleCollision(
  px: number,
  py: number,
  radius: number,
  car: Vehicle
): { x: number; y: number; collided: boolean; normalX: number; normalY: number } {
  // Broadphase distance check
  const dx = px - car.x;
  const dy = py - car.y;
  const halfL = car.length / 2;
  const halfW = car.width / 2;
  const maxDim = halfL + radius + 15;
  if (dx * dx + dy * dy > maxDim * maxDim) {
    return { x: px, y: py, collided: false, normalX: 0, normalY: 0 };
  }

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);

  // Transform circular obstacle/pedestrian into car local space
  const localX = dx * cosA + dy * sinA;
  const localY = -dx * sinA + dy * cosA;

  // --- REALISTIC DEFORMED PERIMETER POLYGON COLLISION ---
  // Check against the vehicle's COMPLETE closed perimeter polygon (all perimeterCount nodes:
  // 28/32/36 on densified node-beam meshes, or 16 on legacy meshes — never hardcoded to 16).
  const perimCount = !isArticulatedRoller(car)
    ? collectLiveVehiclePerimeter(car, scratchLivePerimX, scratchLivePerimY)
    : 0;
  if (perimCount >= 8) {
    let minDistSq = Infinity;
    let closestX = localX;
    let closestY = localY;
    let bestSegIdx = 0;

    for (let i = 0; i < perimCount; i++) {
      const nextIdx = (i + 1) % perimCount;
      const ax = scratchLivePerimX[i];
      const ay = scratchLivePerimY[i];
      const bx = scratchLivePerimX[nextIdx];
      const by = scratchLivePerimY[nextIdx];

      const abx = bx - ax;
      const aby = by - ay;
      const segLenSq = abx * abx + aby * aby;
      let t = 0;
      if (segLenSq > 0.0001) {
        t = Math.max(0, Math.min(1, ((localX - ax) * abx + (localY - ay) * aby) / segLenSq));
      }
      const qx = ax + t * abx;
      const qy = ay + t * aby;
      const dSq = (localX - qx) * (localX - qx) + (localY - qy) * (localY - qy);
      if (dSq < minDistSq) {
        minDistSq = dSq;
        closestX = qx;
        closestY = qy;
        bestSegIdx = i;
      }
    }

    // 2D Ray-casting point-in-polygon test across the full closed perimeter
    let inside = false;
    for (let i = 0, j = perimCount - 1; i < perimCount; j = i++) {
      const xi = scratchLivePerimX[i];
      const yi = scratchLivePerimY[i];
      const xj = scratchLivePerimX[j];
      const yj = scratchLivePerimY[j];

      const denom = (yj - yi) === 0 ? 0.0001 : (yj - yi);
      const intersect = ((yi > localY) !== (yj > localY)) &&
        (localX < (xj - xi) * (localY - yi) / denom + xi);
      if (intersect) inside = !inside;
    }

    if (inside) {
      // Circle center is inside the car body metal
      const d = Math.sqrt(minDistSq);
      const dirX = localX - closestX;
      const dirY = localY - closestY;
      const dLen = Math.hypot(dirX, dirY);
      let outNx = 0;
      let outNy = 0;
      if (dLen > 0.001) {
        // Points outward from surface toward circle center
        outNx = -dirX / dLen;
        outNy = -dirY / dLen;
      } else {
        const nextIdx = (bestSegIdx + 1) % perimCount;
        const segX = scratchLivePerimX[nextIdx] - scratchLivePerimX[bestSegIdx];
        const segY = scratchLivePerimY[nextIdx] - scratchLivePerimY[bestSegIdx];
        const sLen = Math.hypot(segY, -segX) || 1;
        outNx = segY / sLen;
        outNy = -segX / sLen;
      }

      const overlap = radius + d;
      const pushLocalX = outNx * overlap;
      const pushLocalY = outNy * overlap;

      const pushWorldX = pushLocalX * cosA - pushLocalY * sinA;
      const pushWorldY = pushLocalX * sinA + pushLocalY * cosA;

      const pDist = Math.hypot(pushWorldX, pushWorldY);
      return {
        x: px + pushWorldX,
        y: py + pushWorldY,
        collided: true,
        normalX: pDist > 0.001 ? pushWorldX / pDist : 0,
        normalY: pDist > 0.001 ? pushWorldY / pDist : 0
      };
    } else if (minDistSq < radius * radius) {
      // Circle center is outside car body, but circle perimeter overlaps the deformed boundary
      const dist = Math.sqrt(minDistSq);
      const overlap = radius - dist;
      let normLocalX = 0;
      let normLocalY = 0;
      if (dist > 0.0001) {
        normLocalX = (localX - closestX) / dist;
        normLocalY = (localY - closestY) / dist;
      } else {
        const nextIdx = (bestSegIdx + 1) % perimCount;
        const segX = scratchLivePerimX[nextIdx] - scratchLivePerimX[bestSegIdx];
        const segY = scratchLivePerimY[nextIdx] - scratchLivePerimY[bestSegIdx];
        const sLen = Math.hypot(segY, -segX) || 1;
        normLocalX = segY / sLen;
        normLocalY = -segX / sLen;
      }

      const pushLocalX = normLocalX * overlap;
      const pushLocalY = normLocalY * overlap;

      const pushWorldX = pushLocalX * cosA - pushLocalY * sinA;
      const pushWorldY = pushLocalX * sinA + pushLocalY * cosA;

      const pDist = Math.hypot(pushWorldX, pushWorldY);
      return {
        x: px + pushWorldX,
        y: py + pushWorldY,
        collided: true,
        normalX: pDist > 0.001 ? pushWorldX / pDist : 0,
        normalY: pDist > 0.001 ? pushWorldY / pDist : 0
      };
    }

    return { x: px, y: py, collided: false, normalX: 0, normalY: 0 };
  }

  // Fallback for articulated machinery or un-initialized meshes: OBB loop
  const obbs = getVehicleCollisionOBBs(car, 0);
  let curX = px;
  let curY = py;
  let hasCollided = false;

  for (const obb of obbs) {
    const oDx = curX - obb.centerX;
    const oDy = curY - obb.centerY;
    const oCosA = Math.cos(obb.angle);
    const oSinA = Math.sin(obb.angle);

    const oLocalX = oDx * oCosA + oDy * oSinA;
    const oLocalY = -oDx * oSinA + oDy * oCosA;

    const closestX = Math.max(-obb.halfL, Math.min(oLocalX, obb.halfL));
    const closestY = Math.max(-obb.halfW, Math.min(oLocalY, obb.halfW));

    const diffX = oLocalX - closestX;
    const diffY = oLocalY - closestY;
    const distSq = diffX * diffX + diffY * diffY;

    if (distSq < radius * radius && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const overlap = radius - dist;

      const localPushX = (diffX / dist) * overlap;
      const localPushY = (diffY / dist) * overlap;

      const pushX = localPushX * oCosA - localPushY * oSinA;
      const pushY = localPushX * oSinA + localPushY * oCosA;

      curX += pushX;
      curY += pushY;
      hasCollided = true;
    } else if (distSq <= 0.0001) {
      const dLeft = oLocalX + obb.halfL;
      const dRight = obb.halfL - oLocalX;
      const dTop = oLocalY + obb.halfW;
      const dBottom = obb.halfW - oLocalY;
      const minD = Math.min(dLeft, dRight, dTop, dBottom);

      let localPushX = 0;
      let localPushY = 0;

      if (minD === dLeft) {
        localPushX = -(radius + dLeft);
      } else if (minD === dRight) {
        localPushX = radius + dRight;
      } else if (minD === dTop) {
        localPushY = -(radius + dTop);
      } else {
        localPushY = radius + dBottom;
      }

      const pushX = localPushX * oCosA - localPushY * oSinA;
      const pushY = localPushX * oSinA + localPushY * oCosA;

      curX += pushX;
      curY += pushY;
      hasCollided = true;
    }
  }

  const pushDx = curX - px;
  const pushDy = curY - py;
  const pushDist = Math.hypot(pushDx, pushDy);
  const normX = pushDist > 0.0001 ? pushDx / pushDist : 0;
  const normY = pushDist > 0.0001 ? pushDy / pushDist : 0;

  return { x: curX, y: curY, collided: hasCollided, normalX: normX, normalY: normY };
}

export function checkPedestrianRollingStockCollision(
  px: number,
  py: number,
  radius: number,
  car: RollingStockCar
): { x: number; y: number; collided: boolean } {
  const dx = px - car.x;
  const dy = py - car.y;
  const halfL = car.length / 2;
  const halfW = car.width / 2;
  const maxDim = halfL + radius + 10;
  if (dx * dx + dy * dy > maxDim * maxDim) {
    return { x: px, y: py, collided: false };
  }

  const cos = Math.cos(car.angle);
  const sin = Math.sin(car.angle);

  // Transform pedestrian point into car local coordinates
  const localX = dx * cos + dy * sin;
  const localY = -dx * sin + dy * cos;

  // Clamped closest point on car body OBB
  const closestX = Math.max(-halfL, Math.min(halfL, localX));
  const closestY = Math.max(-halfW, Math.min(halfW, localY));

  const diffX = localX - closestX;
  const diffY = localY - closestY;
  const distSq = diffX * diffX + diffY * diffY;

  if (distSq < radius * radius && distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const overlap = radius - dist;
    const normLocalX = diffX / dist;
    const normLocalY = diffY / dist;

    const pushLocalX = normLocalX * overlap;
    const pushLocalY = normLocalY * overlap;

    const pushWorldX = pushLocalX * cos - pushLocalY * sin;
    const pushWorldY = pushLocalX * sin + pushLocalY * cos;

    return { x: px + pushWorldX, y: py + pushWorldY, collided: true };
  } else if (distSq <= 0.0001) {
    const dLeft = localX + halfL;
    const dRight = halfL - localX;
    const dTop = localY + halfW;
    const dBottom = halfW - localY;
    const minD = Math.min(dLeft, dRight, dTop, dBottom);

    let pushLocalX = 0;
    let pushLocalY = 0;
    if (minD === dLeft) pushLocalX = -(radius + dLeft);
    else if (minD === dRight) pushLocalX = radius + dRight;
    else if (minD === dTop) pushLocalY = -(radius + dTop);
    else pushLocalY = radius + dBottom;

    const pushWorldX = pushLocalX * cos - pushLocalY * sin;
    const pushWorldY = pushLocalX * sin + pushLocalY * cos;

    return { x: px + pushWorldX, y: py + pushWorldY, collided: true };
  }

  return { x: px, y: py, collided: false };
}

export function constrainPlayerToCarInterior(
  player: Player,
  car: RollingStockCar,
  dt: number
): void {
  const scale = (car.width || 30) / 60;
  let px = player.carLocalX ?? 0;
  let py = player.carLocalY ?? 8 * scale;

  const playerRadius = 4.8 * scale;
  const halfL = car.length / 2;
  const halfW = car.width / 2;

  // 1. Boundary of outer car hull and end gangways
  const minX = -halfL + 4 * scale + playerRadius;
  const maxX = halfL - 4 * scale - playerRadius;
  const minY = -halfW + 3 * scale + playerRadius;
  const maxY = halfW - 3 * scale - playerRadius;

  px = Math.max(minX, Math.min(maxX, px));
  py = Math.max(minY, Math.min(maxY, py));

  const isPlatskart = (car.type && car.type.includes('platskart')) ||
    (car.name && car.name.toLowerCase().includes('плацкарт'));

  // 2. Define interior wall segments [{ x1, y1, x2, y2 }]
  const nwVestEnd = -halfL + 36 * scale;
  const wcEndX = -halfL + 85 * scale;
  const saloonStartX = wcEndX;
  const saloonEndX = halfL - 75 * scale;
  const srvEndX = halfL - 33 * scale;
  const yInset = 2 * scale;

  const walls: { x1: number; y1: number; x2: number; y2: number }[] = [
    // Non-working vestibule bulkhead
    { x1: nwVestEnd, y1: -halfW + yInset, x2: nwVestEnd, y2: 2 * scale },
    { x1: nwVestEnd, y1: 16 * scale, x2: nwVestEnd, y2: halfW - yInset },

    // Working vestibule bulkhead
    { x1: srvEndX, y1: -halfW + yInset, x2: srvEndX, y2: 2 * scale },
    { x1: srvEndX, y1: 14 * scale, x2: srvEndX, y2: halfW - yInset },

    // WC sanitary cabins
    { x1: nwVestEnd, y1: 0, x2: nwVestEnd + 7 * scale, y2: 0 },
    { x1: nwVestEnd + 17 * scale, y1: 0, x2: nwVestEnd + 31 * scale, y2: 0 },
    { x1: nwVestEnd + 41 * scale, y1: 0, x2: wcEndX, y2: 0 },
    { x1: (nwVestEnd + wcEndX) / 2, y1: -halfW + yInset, x2: (nwVestEnd + wcEndX) / 2, y2: 0 },
    { x1: wcEndX, y1: -halfW + yInset, x2: wcEndX, y2: 0 },

    // Conductor's compartment in service zone
    { x1: saloonEndX, y1: -halfW + yInset, x2: saloonEndX, y2: 0 },
    { x1: saloonEndX, y1: 0, x2: saloonEndX + 8 * scale, y2: 0 },
    { x1: saloonEndX + 20 * scale, y1: 0, x2: srvEndX, y2: 0 }
  ];

  // Compartment partitions & corridor doors
  const saloonL = saloonEndX - saloonStartX;
  const numComps = 9;
  const compW = saloonL / numComps;

  for (let i = 0; i < numComps; i++) {
    const compX = saloonStartX + i * compW;

    // Transverse partition wall between compartments (i > 0)
    if (i > 0) {
      walls.push({
        x1: compX,
        y1: -halfW + yInset,
        x2: compX,
        y2: isPlatskart ? 0 : 1.5 * scale
      });
    }

    if (!isPlatskart) {
      // In Kupe: longitudinal corridor wall
      walls.push({
        x1: compX,
        y1: 1.5 * scale,
        x2: compX + 11 * scale,
        y2: 1.5 * scale
      });
      walls.push({
        x1: compX + compW - 11 * scale,
        y1: 1.5 * scale,
        x2: compX + compW,
        y2: 1.5 * scale
      });
    }
  }

  // 3. Resolve collision against all interior wall segments
  for (const wall of walls) {
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = ((px - wall.x1) * dx + (py - wall.y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const closestX = wall.x1 + t * dx;
    const closestY = wall.y1 + t * dy;

    const distDx = px - closestX;
    const distDy = py - closestY;
    const distSq = distDx * distDx + distDy * distDy;
    const minDist = playerRadius + 1.2 * scale;

    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      if (dist > 0.001) {
        px += (distDx / dist) * overlap;
        py += (distDy / dist) * overlap;
      } else {
        px += minDist;
      }
    }
  }

  // 4. Resolve collision against solid interior furniture & equipment
  const furnitureBoxes: { minX: number; maxX: number; minY: number; maxY: number }[] = [];

  // Titan copper boiler & fireplace hearth in service zone
  furnitureBoxes.push({
    minX: saloonEndX + 4 * scale,
    maxX: saloonEndX + 20 * scale,
    minY: 14.5 * scale,
    maxY: halfW - yInset
  });

  // Conductor's desk inside conductor compartment
  furnitureBoxes.push({
    minX: saloonEndX + 22 * scale,
    maxX: srvEndX - 3 * scale,
    minY: -halfW + 3 * scale,
    maxY: -halfW + 15 * scale
  });

  // Toilets inside WC cabins
  const cabinW = (wcEndX - nwVestEnd) / 2;
  furnitureBoxes.push({
    minX: nwVestEnd + 4 * scale,
    maxX: nwVestEnd + 10 * scale,
    minY: -halfW + 3 * scale,
    maxY: -halfW + 12 * scale
  });
  furnitureBoxes.push({
    minX: nwVestEnd + cabinW + 4 * scale,
    maxX: nwVestEnd + cabinW + 10 * scale,
    minY: -halfW + 3 * scale,
    maxY: -halfW + 12 * scale
  });

  // Compartment dining tables & berths
  for (let i = 0; i < numComps; i++) {
    const compX = saloonStartX + i * compW;

    // Dining table by window in every compartment
    furnitureBoxes.push({
      minX: compX + 13.5 * scale,
      maxX: compX + compW - 13.5 * scale,
      minY: -halfW + yInset,
      maxY: -halfW + 15.5 * scale
    });

    if (isPlatskart) {
      // Platskart side berths (боковушки) on bottom wall
      furnitureBoxes.push({
        minX: compX + 2 * scale,
        maxX: compX + compW - 2 * scale,
        minY: 14.0 * scale,
        maxY: halfW - yInset
      });
    }
  }

  // Resolve box collisions
  for (const box of furnitureBoxes) {
    const closestX = Math.max(box.minX, Math.min(px, box.maxX));
    const closestY = Math.max(box.minY, Math.min(py, box.maxY));

    const distDx = px - closestX;
    const distDy = py - closestY;
    const distSq = distDx * distDx + distDy * distDy;
    const minDist = playerRadius + 0.5;

    if (distSq < minDist * minDist && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      px += (distDx / dist) * overlap;
      py += (distDy / dist) * overlap;
    } else if (distSq <= 0.0001) {
      const dLeft = px - box.minX;
      const dRight = box.maxX - px;
      const dTop = py - box.minY;
      const dBottom = box.maxY - py;
      const minD = Math.min(dLeft, dRight, dTop, dBottom);

      if (minD === dLeft) px = box.minX - minDist;
      else if (minD === dRight) px = box.maxX + minDist;
      else if (minD === dTop) py = box.minY - minDist;
      else py = box.maxY + minDist;
    }
  }

  player.carLocalX = px;
  player.carLocalY = py;
}

// --- EXACT ORIENTED BOUNDING BOX (OBB) SAT COLLISION DETECTION ---
export interface VehicleCollisionResult {
  collided: boolean;
  normalX: number;
  normalY: number;
  overlap: number;
  contactX: number;
  contactY: number;
  contactWidthPx?: number;
  isNarrow?: boolean;
}

export function getCarCorners(car: Vehicle, extraMargin = 1.0) {
  const obbs = getVehicleCollisionOBBs(car, extraMargin);
  const allCorners: { x: number; y: number }[] = [];
  for (const obb of obbs) {
    for (const c of obb.corners) {
      allCorners.push(c);
    }
  }
  return allCorners;
}

export function isPointInsideCar(px: number, py: number, car: Vehicle): boolean {
  const obbs = getVehicleCollisionOBBs(car, 1.5);
  for (const obb of obbs) {
    const dx = px - obb.centerX;
    const dy = py - obb.centerY;
    const cosA = Math.cos(obb.angle);
    const sinA = Math.sin(obb.angle);
    const localX = dx * cosA + dy * sinA;
    const localY = -dx * sinA + dy * cosA;
    if (Math.abs(localX) <= obb.halfL && Math.abs(localY) <= obb.halfW) {
      return true;
    }
  }
  return false;
}

export function checkOBBOBBCollision(
  obbA: VehicleCollisionOBB,
  obbB: VehicleCollisionOBB
): { collided: boolean; normalX: number; normalY: number; overlap: number } {
  const axes = [
    obbA.axes[0],
    obbA.axes[1],
    obbB.axes[0],
    obbB.axes[1]
  ];

  let minOverlap = 999999;
  let smallestAxisX = 0;
  let smallestAxisY = 0;

  for (const axis of axes) {
    let minA = 999999;
    let maxA = -999999;
    for (const p of obbA.corners) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }

    let minB = 999999;
    let maxB = -999999;
    for (const p of obbB.corners) {
      const proj = p.x * axis.x + p.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }

    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) {
      return { collided: false, normalX: 0, normalY: 0, overlap: 0 };
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      smallestAxisX = axis.x;
      smallestAxisY = axis.y;
    }
  }

  const cdx = obbB.centerX - obbA.centerX;
  const cdy = obbB.centerY - obbA.centerY;
  const centerDir = cdx * smallestAxisX + cdy * smallestAxisY;
  if (centerDir < 0) {
    smallestAxisX = -smallestAxisX;
    smallestAxisY = -smallestAxisY;
  }

  return {
    collided: true,
    normalX: smallestAxisX,
    normalY: smallestAxisY,
    overlap: minOverlap
  };
}

/**
 * Вычисляет геометрическое пятно контакта между двумя сталкивающимися автомобилями.
 * Проецирует внешние узлы/контуры кузовов вдоль нормали и касательной контакта,
 * определяя точный центр контакта, ширину зоны смятия (widthPx) и флаг узкого удара (isNarrow).
 */
export function computeVehicleVehicleContactPatch(
  carA: Vehicle,
  carB: Vehicle,
  nX: number,
  nY: number
): { contactX: number; contactY: number; widthPx: number; isNarrow: boolean } {
  const tX = -nY;
  const tY = nX;

  // Точки внешнего периметра carA в мировых координатах
  const ptsA: { x: number; y: number }[] = [];
  const cosA = Math.cos(carA.angle);
  const sinA = Math.sin(carA.angle);
  const nodesA = carA.damage?.nodeBeam?.nodes;
  if (nodesA && nodesA.length >= 8) {
    const perim = resolveNodeBeamPerimeterCount(carA, nodesA.length, carA.damage!.nodeBeam!.perimeterCount);
    for (let i = 0; i < perim; i++) {
      const n = nodesA[i];
      ptsA.push({
        x: carA.x + n.x * cosA - n.y * sinA,
        y: carA.y + n.x * sinA + n.y * cosA
      });
    }
  } else {
    const hlA = carA.length * 0.5;
    const hwA = carA.width * 0.5;
    for (const [lx, ly] of [
      [hlA, -hwA], [hlA, hwA], [-hlA, -hwA], [-hlA, hwA],
      [hlA, 0], [-hlA, 0], [0, -hwA], [0, hwA]
    ]) {
      ptsA.push({
        x: carA.x + lx * cosA - ly * sinA,
        y: carA.y + lx * sinA + ly * cosA
      });
    }
  }

  // Точки внешнего периметра carB в мировых координатах
  const ptsB: { x: number; y: number }[] = [];
  const cosB = Math.cos(carB.angle);
  const sinB = Math.sin(carB.angle);
  const nodesB = carB.damage?.nodeBeam?.nodes;
  if (nodesB && nodesB.length >= 8) {
    const perim = resolveNodeBeamPerimeterCount(carB, nodesB.length, carB.damage!.nodeBeam!.perimeterCount);
    for (let i = 0; i < perim; i++) {
      const n = nodesB[i];
      ptsB.push({
        x: carB.x + n.x * cosB - n.y * sinB,
        y: carB.y + n.x * sinB + n.y * cosB
      });
    }
  } else {
    const hlB = carB.length * 0.5;
    const hwB = carB.width * 0.5;
    for (const [lx, ly] of [
      [hlB, -hwB], [hlB, hwB], [-hlB, -hwB], [-hlB, hwB],
      [hlB, 0], [-hlB, 0], [0, -hwB], [0, hwB]
    ]) {
      ptsB.push({
        x: carB.x + lx * cosB - ly * sinB,
        y: carB.y + lx * sinB + ly * cosB
      });
    }
  }

  // 1. Узлы фронта контакта carA вдоль +n
  let maxProjA = -Infinity;
  for (const p of ptsA) {
    const proj = p.x * nX + p.y * nY;
    if (proj > maxProjA) maxProjA = proj;
  }
  const frontA = ptsA.filter(p => p.x * nX + p.y * nY >= maxProjA - 3.5);

  // 2. Узлы фронта контакта carB вдоль -n
  let minProjB = Infinity;
  for (const p of ptsB) {
    const proj = p.x * nX + p.y * nY;
    if (proj < minProjB) minProjB = proj;
  }
  const frontB = ptsB.filter(p => p.x * nX + p.y * nY <= minProjB + 3.5);

  // Касательные проекции фронтов контакта
  let sMinA = Infinity, sMaxA = -Infinity;
  for (const p of (frontA.length > 0 ? frontA : ptsA)) {
    const s = p.x * tX + p.y * tY;
    if (s < sMinA) sMinA = s;
    if (s > sMaxA) sMaxA = s;
  }

  let sMinB = Infinity, sMaxB = -Infinity;
  for (const p of (frontB.length > 0 ? frontB : ptsB)) {
    const s = p.x * tX + p.y * tY;
    if (s < sMinB) sMinB = s;
    if (s > sMaxB) sMaxB = s;
  }

  let sCenter: number;
  let widthPx: number;
  const sMin = Math.max(sMinA, sMinB);
  const sMax = Math.min(sMaxA, sMaxB);

  if (sMax >= sMin - 0.5) {
    sCenter = (sMin + sMax) * 0.5;
    widthPx = Math.max(4.0, sMax - sMin);
  } else {
    // Касательное/угловое соприкосновение
    sCenter = (sMinA + sMaxA + sMinB + sMaxB) * 0.25;
    const spanA = Math.max(4.0, sMaxA - sMinA);
    const spanB = Math.max(4.0, sMaxB - sMinB);
    widthPx = Math.min(spanA, spanB);
  }

  const minVehW = Math.min(carA.width, carB.width);
  // Prevent broad or head-on impacts from collapsing into a narrow central dent due to projection jitter
  if (widthPx < minVehW * 0.5 && Math.abs(sMaxA - sMinA) > minVehW * 0.35 && Math.abs(sMaxB - sMinB) > minVehW * 0.35) {
    widthPx = minVehW * 0.85;
  }

  // Координата контакта вдоль нормали — плоскость соприкосновения
  const hContact = (maxProjA + minProjB) * 0.5;
  const contactX = hContact * nX + sCenter * tX;
  const contactY = hContact * nY + sCenter * tY;

  const isNarrow = widthPx < minVehW * 0.38;

  return {
    contactX,
    contactY,
    widthPx: Math.max(4.0, Math.min(Math.max(carA.width, carB.width), widthPx)),
    isNarrow
  };
}

const scratchPolyAU = new Float64Array(64);
const scratchPolyAS = new Float64Array(64);
const scratchPolyBU = new Float64Array(64);
const scratchPolyBS = new Float64Array(64);

function evalScanlineSliceOverlap(
  s: number,
  uA: Float64Array, sA: Float64Array, cA: number,
  uB: Float64Array, sB: Float64Array, cB: number
): number {
  let uMinA = Infinity, uMaxA = -Infinity, hitA = 0;
  for (let i = 0; i < cA; i++) {
    const j = (i + 1) % cA;
    const s0 = sA[i], s1 = sA[j];
    const u0 = uA[i], u1 = uA[j];
    const ds = s1 - s0;
    if (Math.abs(ds) < 1e-6) {
      if (Math.abs(s0 - s) < 0.05) {
        if (u0 < uMinA) uMinA = u0;
        if (u0 > uMaxA) uMaxA = u0;
        if (u1 < uMinA) uMinA = u1;
        if (u1 > uMaxA) uMaxA = u1;
        hitA++;
      }
      continue;
    }
    if ((s0 <= s && s1 >= s) || (s1 <= s && s0 >= s)) {
      const u = u0 + ((s - s0) / ds) * (u1 - u0);
      if (u < uMinA) uMinA = u;
      if (u > uMaxA) uMaxA = u;
      hitA++;
    }
  }
  if (hitA === 0) return 0;

  let uMinB = Infinity, uMaxB = -Infinity, hitB = 0;
  for (let i = 0; i < cB; i++) {
    const j = (i + 1) % cB;
    const s0 = sB[i], s1 = sB[j];
    const u0 = uB[i], u1 = uB[j];
    const ds = s1 - s0;
    if (Math.abs(ds) < 1e-6) {
      if (Math.abs(s0 - s) < 0.05) {
        if (u0 < uMinB) uMinB = u0;
        if (u0 > uMaxB) uMaxB = u0;
        if (u1 < uMinB) uMinB = u1;
        if (u1 > uMaxB) uMaxB = u1;
        hitB++;
      }
      continue;
    }
    if ((s0 <= s && s1 >= s) || (s1 <= s && s0 >= s)) {
      const u = u0 + ((s - s0) / ds) * (u1 - u0);
      if (u < uMinB) uMinB = u;
      if (u > uMaxB) uMaxB = u;
      hitB++;
    }
  }
  if (hitB === 0) return 0;

  if (uMaxA > uMinB + 1e-5 && uMaxB > uMinA + 1e-5) {
    return uMaxA - uMinB;
  }
  return 0;
}

function refineVehicleVehicleOverlapWithPolygons(
  carA: Vehicle,
  carB: Vehicle,
  nX: number,
  nY: number,
  broadOverlap: number
): number {
  if (isArticulatedRoller(carA) || isArticulatedRoller(carB)) return broadOverlap;
  const cA = collectLiveVehiclePerimeter(carA, scratchLivePerimX, scratchLivePerimY);
  if (cA < 8) return broadOverlap;
  const cosA = Math.cos(carA.angle);
  const sinA = Math.sin(carA.angle);
  const tX = -nY;
  const tY = nX;
  for (let i = 0; i < cA; i++) {
    const lx = scratchLivePerimX[i];
    const ly = scratchLivePerimY[i];
    const wx = carA.x + lx * cosA - ly * sinA;
    const wy = carA.y + lx * sinA + ly * cosA;
    scratchPolyAU[i] = wx * nX + wy * nY;
    scratchPolyAS[i] = wx * tX + wy * tY;
  }

  const cB = collectLiveVehiclePerimeter(carB, scratchLivePerimX, scratchLivePerimY);
  if (cB < 8) return broadOverlap;
  const cosB = Math.cos(carB.angle);
  const sinB = Math.sin(carB.angle);
  for (let i = 0; i < cB; i++) {
    const lx = scratchLivePerimX[i];
    const ly = scratchLivePerimY[i];
    const wx = carB.x + lx * cosB - ly * sinB;
    const wy = carB.y + lx * sinB + ly * cosB;
    scratchPolyBU[i] = wx * nX + wy * nY;
    scratchPolyBS[i] = wx * tX + wy * tY;
  }

  let maxPen = 0;
  for (let i = 0; i < cA; i++) {
    const pen = evalScanlineSliceOverlap(scratchPolyAS[i], scratchPolyAU, scratchPolyAS, cA, scratchPolyBU, scratchPolyBS, cB);
    if (pen > maxPen) maxPen = pen;
  }
  for (let i = 0; i < cB; i++) {
    const pen = evalScanlineSliceOverlap(scratchPolyBS[i], scratchPolyAU, scratchPolyAS, cA, scratchPolyBU, scratchPolyBS, cB);
    if (pen > maxPen) maxPen = pen;
  }

  // Also test edge-edge crossing s-coordinates and segment midpoints so angled corners are exact
  for (let i = 0; i < cA; i++) {
    const i2 = (i + 1) % cA;
    const au0 = scratchPolyAU[i], as0 = scratchPolyAS[i];
    const au1 = scratchPolyAU[i2], as1 = scratchPolyAS[i2];
    const minSA = as0 < as1 ? as0 : as1;
    const maxSA = as0 > as1 ? as0 : as1;
    for (let j = 0; j < cB; j++) {
      const j2 = (j + 1) % cB;
      const bu0 = scratchPolyBU[j], bs0 = scratchPolyBS[j];
      const bu1 = scratchPolyBU[j2], bs1 = scratchPolyBS[j2];
      const minSB = bs0 < bs1 ? bs0 : bs1;
      const maxSB = bs0 > bs1 ? bs0 : bs1;
      if (maxSA < minSB || maxSB < minSA) continue;
      const duA = au1 - au0, dsA = as1 - as0;
      const duB = bu1 - bu0, dsB = bs1 - bs0;
      const denom = duA * dsB - dsA * duB;
      if (Math.abs(denom) > 1e-6) {
        const dx = bu0 - au0;
        const dy = bs0 - as0;
        const ta = (dx * dsB - dy * duB) / denom;
        const tb = (dx * dsA - dy * duA) / denom;
        if (ta >= 0 && ta <= 1 && tb >= 0 && tb <= 1) {
          const sCross = as0 + ta * dsA;
          const penC = evalScanlineSliceOverlap(sCross, scratchPolyAU, scratchPolyAS, cA, scratchPolyBU, scratchPolyBS, cB);
          if (penC > maxPen) maxPen = penC;
        }
      }
    }
  }

  if (maxPen <= 0) return 0;
  return Math.min(broadOverlap, maxPen);
}

export function checkVehicleVehicleCollision(
  carA: Vehicle,
  carB: Vehicle,
  prevAX?: number,
  prevAY?: number,
  prevBX?: number,
  prevBY?: number
): VehicleCollisionResult {
  const obbsA = getVehicleCollisionOBBs(carA, 0.0);
  const obbsB = getVehicleCollisionOBBs(carB, 0.0);

  const cdx = carB.x - carA.x;
  const cdy = carB.y - carA.y;
  const radA = Math.max(carA.length, carA.width) * 0.7 + 10;
  const radB = Math.max(carB.length, carB.width) * 0.7 + 10;
  const speedExpansion = (Math.hypot(carA.vx || 0, carA.vy || 0) + Math.hypot(carB.vx || 0, carB.vy || 0)) * 0.05;
  const maxDist = radA + radB + speedExpansion;

  if (cdx * cdx + cdy * cdy > maxDist * maxDist) {
    return { collided: false, normalX: 0, normalY: 0, overlap: 0, contactX: 0, contactY: 0 };
  }

  const prevPosA = (typeof prevAX === 'number' && typeof prevAY === 'number') ? { x: prevAX, y: prevAY } : getVehicleSubPrevPos(carA);
  const prevPosB = (typeof prevBX === 'number' && typeof prevBY === 'number') ? { x: prevBX, y: prevBY } : getVehicleSubPrevPos(carB);
  const hasPrev = Boolean(prevPosA && prevPosB);

  // Относительная скорость сближения
  const relVx = (carB.vx || 0) - (carA.vx || 0);
  const relVy = (carB.vy || 0) - (carA.vy || 0);
  const relSpeedSq = relVx * relVx + relVy * relVy;

  let collided = false;
  let finalNormalX = 0;
  let finalNormalY = 0;
  let finalOverlap = 0;

  // Проверяем все пары OBB между двумя автомобилями через Separating Axis Theorem (SAT)
  for (const obbA of obbsA) {
    for (const obbB of obbsB) {
      const candidateAxes = [
        obbA.axes[0],
        obbA.axes[1],
        obbB.axes[0],
        obbB.axes[1]
      ];

      let obbCollided = true;
      let trueMinOverlap = 999999;
      let trueMinAxisX = 0;
      let trueMinAxisY = 0;
      let impactOverlap = 999999;
      let impactAxisX = 0;
      let impactAxisY = 0;
      let bestClosing = -Infinity;

      const obbDx = obbB.centerX - obbA.centerX;
      const obbDy = obbB.centerY - obbA.centerY;
      const prevObbDx = hasPrev ? ((prevPosB!.x + (obbB.centerX - carB.x)) - (prevPosA!.x + (obbA.centerX - carA.x))) : obbDx;
      const prevObbDy = hasPrev ? ((prevPosB!.y + (obbB.centerY - carB.y)) - (prevPosA!.y + (obbA.centerY - carA.y))) : obbDy;
      const relStepDx = obbDx - prevObbDx;
      const relStepDy = obbDy - prevObbDy;

      for (const axis of candidateAxes) {
        let minA = 999999, maxA = -999999;
        for (const p of obbA.corners) {
          const proj = p.x * axis.x + p.y * axis.y;
          if (proj < minA) minA = proj;
          if (proj > maxA) maxA = proj;
        }

        let minB = 999999, maxB = -999999;
        for (const p of obbB.corners) {
          const proj = p.x * axis.x + p.y * axis.y;
          if (proj < minB) minB = proj;
          if (proj > maxB) maxB = proj;
        }

        const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
        if (overlap <= 0) {
          obbCollided = false;
          break; // Найдена разделяющая ось: OBB не пересекаются
        }

        // Ориентируем ось строго от obbA к obbB (с защитой от перехлёста центра при глубоком входе)
        let orientedX = axis.x;
        let orientedY = axis.y;
        const curProj = obbDx * orientedX + obbDy * orientedY;
        let orientSign = curProj;
        let resolvedByPrev = false;
        if (hasPrev) {
          const prevProj = prevObbDx * orientedX + prevObbDy * orientedY;
          const relMoveAlong = Math.abs(relStepDx * orientedX + relStepDy * orientedY);
          if (prevProj * curProj <= 0 && relMoveAlong >= Math.abs(curProj) * 0.9 && Math.abs(prevProj) > 0.05) {
            orientSign = prevProj;
            resolvedByPrev = true;
          }
        }
        if (orientSign < 0) {
          orientedX = -orientedX;
          orientedY = -orientedY;
        }
        if (!resolvedByPrev && Math.abs(curProj) < Math.min(4.0, overlap * 0.45) && relSpeedSq > 100) {
          if ((relVx * orientedX + relVy * orientedY) > 6.0) {
            orientedX = -orientedX;
            orientedY = -orientedY;
          }
        }

        if (overlap < trueMinOverlap) {
          trueMinOverlap = overlap;
          trueMinAxisX = orientedX;
          trueMinAxisY = orientedY;
        }

        // Скорость сближения вдоль оси: v_close = (vA - vB) . n > 0
        const closingSpeed = -relVx * orientedX - relVy * orientedY;
        if (closingSpeed > bestClosing) {
          bestClosing = closingSpeed;
          impactAxisX = orientedX;
          impactAxisY = orientedY;
          impactOverlap = overlap;
        }
      }

      if (obbCollided && trueMinOverlap > 0 && trueMinOverlap < 999999) {
        const useImpactAxis =
          relSpeedSq > 36 &&
          bestClosing > 1.0 &&
          impactOverlap < 999999 &&
          impactOverlap <= trueMinOverlap * 1.18 + 0.35;

        const chosenOverlap = useImpactAxis ? impactOverlap : trueMinOverlap;
        const chosenAxisX = useImpactAxis ? impactAxisX : trueMinAxisX;
        const chosenAxisY = useImpactAxis ? impactAxisY : trueMinAxisY;

        collided = true;
        if (chosenOverlap > finalOverlap) {
          finalOverlap = chosenOverlap;
          finalNormalX = chosenAxisX;
          finalNormalY = chosenAxisY;
        }
      }
    }
  }

  if (!collided || finalOverlap <= 0) {
    return { collided: false, normalX: 0, normalY: 0, overlap: 0, contactX: 0, contactY: 0 };
  }

  finalOverlap = refineVehicleVehicleOverlapWithPolygons(carA, carB, finalNormalX, finalNormalY, finalOverlap);
  if (finalOverlap <= 1e-5) {
    return { collided: false, normalX: 0, normalY: 0, overlap: 0, contactX: 0, contactY: 0 };
  }

  // Расчёт физического пятна контакта по реальным узлам кузова
  const patch = computeVehicleVehicleContactPatch(carA, carB, finalNormalX, finalNormalY);

  return {
    collided: true,
    normalX: finalNormalX,
    normalY: finalNormalY,
    overlap: finalOverlap,
    contactX: patch.contactX,
    contactY: patch.contactY,
    contactWidthPx: patch.widthPx,
    isNarrow: patch.isNarrow
  };
}

// --- STREET PROP HITBOX & COLLISION SYSTEM ---
export type PropAnchorType =
  | 'foundation_fixed'  // Cast concrete/granite/masonry structure permanently fixed to ground
  | 'ground_anchored'   // Bolted or embedded into ground; bends first, shears at high energy
  | 'movable_rigid'     // Free-standing or wheeled heavy object; slides/rolls with friction
  | 'granular_mound'    // Bulk pile (sand, dirt, hay, scrap, wood); decelerates vehicle and slumps
  | 'flush';            // Flush with road surface (manhole, drain grate, path tile)

export type PropPostBreakMode =
  | 'remain_solid'      // Never disappears or loses collision; deforms in place (kiosk, bus_stop, flowerbed, dumpster, barrier)
  | 'detach_body'       // Shears off foundation bolts; body becomes movable_rigid while base pad/pipe stays at origin (hydrant, bench, trash_can, mailbox)
  | 'topple_pole'       // Bends then topples at origin; leaves a wheel-bumping stump & fallen shaft (lamp, traffic_light, bollard)
  | 'collapse_breach'   // Fence/gate section collapses in place when breached; leaves low rubble bump
  | 'pedestal_only';    // Boom arm / sign board snaps; pedestal/post base remains solid

export interface PropSubBox {
  lx: number;
  ly: number;
  halfWidth: number;
  halfHeight: number;
  angle?: number;
}

export interface PropHitbox {
  shape: 'circle' | 'box' | 'none';
  radius?: number;
  halfWidth?: number;  // extent along prop.angle (local X)
  halfHeight?: number; // extent perpendicular to prop.angle (local Y)
  subBoxes?: PropSubBox[];
  isIndestructible?: boolean;
  resistance: number;
  displayNameRu: string;
  anchorType: PropAnchorType;
  postBreakMode: PropPostBreakMode;
  massKg: number;
  frictionStatic: number;
  frictionKinetic: number;
  yieldEnergy: number; // Normal kinetic energy (0.5 * m * vn^2 in kg*(px/s)^2) to begin plastic deformation
  breakEnergy: number; // Normal kinetic energy to shear anchor / breach structure
  isWalkableWhenBroken?: boolean;
}

const familyFenceSubBoxCache = new Map<string, PropSubBox[]>();

function getGraveFamilyFenceSubBoxes(w: number, h: number, isOpen: boolean): PropSubBox[] {
  const key = `${w}_${h}_${isOpen ? 1 : 0}`;
  let cached = familyFenceSubBoxCache.get(key);
  if (cached) return cached;
  const hw = w * 0.5;
  const hh = h * 0.5;
  const railHalf = 0.72;
  const gateHalf = getFenceGateSpan(w);
  const armW = Math.max(0.5, hw - gateHalf);
  cached = [
    { lx: 0, ly: -hh, halfWidth: hw, halfHeight: railHalf },
    { lx: -hw, ly: 0, halfWidth: railHalf, halfHeight: hh },
    { lx: hw, ly: 0, halfWidth: railHalf, halfHeight: hh },
    { lx: -hw + armW * 0.5, ly: hh, halfWidth: armW * 0.5, halfHeight: railHalf },
    { lx: hw - armW * 0.5, ly: hh, halfWidth: armW * 0.5, halfHeight: railHalf },
  ];
  if (!isOpen) {
    cached.push({ lx: 0, ly: hh, halfWidth: gateHalf, halfHeight: railHalf });
  }
  familyFenceSubBoxCache.set(key, cached);
  return cached;
}

function getGraveBlockSubBoxes(prop: StreetProp): GraveBlockSubBoxSpec[] {
  const bp = getGraveBlockBlueprint(prop);
  const openMask = prop.openSubGates ?? 0;
  if (bp.gates.length === 0) return bp.subBoxes;
  let byMask = bp.subBoxesByMask;
  if (!byMask) {
    byMask = new Map();
    bp.subBoxesByMask = byMask;
  }
  const relevantMask = openMask & ((1 << bp.gates.length) - 1);
  let cached = byMask.get(relevantMask);
  if (cached) return cached;
  cached = bp.subBoxes.slice();
  for (const g of bp.gates) {
    if ((relevantMask & (1 << g.gateIndex)) === 0) {
      cached.push({
        lx: g.cx,
        ly: g.cy,
        halfWidth: g.width * 0.5,
        halfHeight: g.halfHeight,
        angle: g.angle,
      });
    }
  }
  byMask.set(relevantMask, cached);
  return cached;
}

export function getPropHitbox(prop: StreetProp): PropHitbox {
  switch (prop.type as string) {
    case 'bench':
      return {
        shape: 'box', halfWidth: 7.5, halfHeight: 3.5, resistance: 0.14, displayNameRu: 'скамейка',
        anchorType: prop.isBroken ? 'movable_rigid' : 'ground_anchored',
        postBreakMode: 'detach_body',
        massKg: 95, frictionStatic: 0.55, frictionKinetic: 0.65,
        yieldEnergy: 1.6e6, breakEnergy: 5.2e6,
        isWalkableWhenBroken: false
      };
    case 'dumpster':
      return {
        shape: 'box', halfWidth: 7.5, halfHeight: 5.0, resistance: 0.34, displayNameRu: 'мусорный контейнер',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 380, frictionStatic: 0.28, frictionKinetic: 0.42, // Heavy steel bin on caster wheels
        yieldEnergy: 3.5e6, breakEnergy: 4.5e7,
        isWalkableWhenBroken: false
      };
    case 'flowerbed':
      return {
        shape: 'box', halfWidth: 8.0, halfHeight: 5.2, resistance: 0.55, displayNameRu: 'бетонная клумба',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 1400, frictionStatic: 0.95, frictionKinetic: 0.90,
        yieldEnergy: 3.0e6, breakEnergy: 3.8e7,
        isWalkableWhenBroken: false
      };
    case 'bus_stop':
      return {
        shape: 'box', halfWidth: 14.0, halfHeight: 8.5, resistance: 0.52, displayNameRu: 'автобусная остановка',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 1650, frictionStatic: 0.95, frictionKinetic: 0.90,
        yieldEnergy: 2.2e6, breakEnergy: 2.8e7,
        isWalkableWhenBroken: false
      };
    case 'kiosk':
      return {
        shape: 'box', halfWidth: 9.5, halfHeight: 9.5, resistance: 0.68, displayNameRu: 'киоск',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 2400, frictionStatic: 0.98, frictionKinetic: 0.95,
        yieldEnergy: 3.8e6, breakEnergy: 4.8e7,
        isWalkableWhenBroken: false
      };
    case 'mailbox':
      return {
        shape: 'box', halfWidth: 2.8, halfHeight: 2.8, resistance: 0.12, displayNameRu: 'почтовый ящик',
        anchorType: prop.isBroken ? 'movable_rigid' : 'ground_anchored',
        postBreakMode: 'detach_body',
        massKg: 55, frictionStatic: 0.50, frictionKinetic: 0.60,
        yieldEnergy: 1.2e6, breakEnergy: 4.2e6,
        isWalkableWhenBroken: false
      };
    case 'playground_swing':
      return {
        shape: 'box', halfWidth: 10.0, halfHeight: 5.0, resistance: 0.35, displayNameRu: 'детские качели',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 320, frictionStatic: 0.90, frictionKinetic: 0.85,
        yieldEnergy: 2.8e6, breakEnergy: 1.8e7,
        isWalkableWhenBroken: false
      };
    case 'sandbox':
      return {
        shape: 'box', halfWidth: 10.0, halfHeight: 10.0, resistance: 0.28, displayNameRu: 'детская песочница',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 480, frictionStatic: 0.90, frictionKinetic: 0.85,
        yieldEnergy: 2.4e6, breakEnergy: 1.6e7,
        isWalkableWhenBroken: true
      };
    case 'carpet_rack':
      return {
        shape: 'box', halfWidth: 12, halfHeight: 3, resistance: 0.32, displayNameRu: 'стойка для выбивания ковров',
        anchorType: 'ground_anchored',
        postBreakMode: 'remain_solid',
        massKg: 180, frictionStatic: 0.88, frictionKinetic: 0.82,
        yieldEnergy: 2.2e6, breakEnergy: 1.4e7,
        isWalkableWhenBroken: false
      };
    case 'yard_rotunda':
      return {
        shape: 'circle', radius: 15, resistance: 0.65, displayNameRu: 'дворовая беседка',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 1450, frictionStatic: 0.95, frictionKinetic: 0.90,
        yieldEnergy: 3.6e6, breakEnergy: 3.5e7,
        isWalkableWhenBroken: false
      };
    case 'garage_door':
      return {
        shape: 'box', halfWidth: 11, halfHeight: 5, resistance: 10.0, isIndestructible: true, displayNameRu: 'гаражные ворота',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 5000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'lamp':
      return {
        shape: 'circle', radius: prop.isBroken ? 2.6 : 3.5, resistance: 0.22, displayNameRu: 'парковый фонарь',
        anchorType: 'ground_anchored',
        postBreakMode: 'topple_pole',
        massKg: 140, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.8e6, breakEnergy: 6.8e6,
        isWalkableWhenBroken: true
      };
    case 'lamp_highway':
    case 'street_lamp':
      return {
        shape: 'circle', radius: prop.isBroken ? 2.8 : 3.8, resistance: 0.28, displayNameRu: 'автодорожный фонарь',
        anchorType: 'ground_anchored',
        postBreakMode: 'topple_pole',
        massKg: 260, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 2.6e6, breakEnergy: 9.8e6,
        isWalkableWhenBroken: true
      };
    case 'cctv_pole':
      return {
        shape: 'circle', radius: prop.isBroken ? 2.6 : 3.5, resistance: 0.25, displayNameRu: 'опора видеонаблюдения',
        anchorType: 'ground_anchored',
        postBreakMode: 'topple_pole',
        massKg: 195, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 2.1e6, breakEnergy: 7.8e6,
        isWalkableWhenBroken: true
      };
    case 'lamp_concrete':
      return {
        shape: 'box', halfWidth: 4.5, halfHeight: 4.5, resistance: 10.0, isIndestructible: true, displayNameRu: 'старый бетонный столб',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 8000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'hydrant':
      return {
        shape: 'circle', radius: 2.2, resistance: 0.36, displayNameRu: 'пожарный гидрант',
        anchorType: prop.isBroken ? 'movable_rigid' : 'ground_anchored',
        postBreakMode: 'detach_body',
        massKg: 135, frictionStatic: 0.65, frictionKinetic: 0.72,
        yieldEnergy: 3.2e6, breakEnergy: 9.2e6,
        isWalkableWhenBroken: false
      };
    case 'trash_can':
      return {
        shape: 'circle', radius: 2.2, resistance: 0.10, displayNameRu: 'урна',
        anchorType: prop.isBroken ? 'movable_rigid' : 'ground_anchored',
        postBreakMode: 'detach_body',
        massKg: 45, frictionStatic: 0.45, frictionKinetic: 0.58,
        yieldEnergy: 0.85e6, breakEnergy: 2.8e6,
        isWalkableWhenBroken: false
      };
    case 'bollard':
      return {
        shape: 'circle', radius: prop.isBroken ? 1.4 : 1.6, resistance: 0.30, displayNameRu: 'столбик ограждения',
        anchorType: 'ground_anchored',
        postBreakMode: 'topple_pole',
        massKg: 110, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 2.8e6, breakEnergy: 8.8e6,
        isWalkableWhenBroken: true
      };
    case 'cone':
      return {
        shape: 'circle', radius: 1.6, resistance: 0.02, displayNameRu: 'дорожный конус',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 5, frictionStatic: 0.35, frictionKinetic: 0.55,
        yieldEnergy: 0.15e6, breakEnergy: 1.5e6,
        isWalkableWhenBroken: true
      };
    case 'tire_flowerbed':
      return {
        shape: 'circle', radius: 4.2, resistance: 0.18, displayNameRu: 'клумба из покрышки',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 120, frictionStatic: 0.72, frictionKinetic: 0.82,
        yieldEnergy: 1.5e6, breakEnergy: 9.5e6,
        isWalkableWhenBroken: false
      };
    case 'traffic_light':
      return {
        shape: 'circle', radius: prop.isBroken ? 2.6 : 3.2, resistance: 0.25, displayNameRu: 'светофор',
        anchorType: 'ground_anchored',
        postBreakMode: 'topple_pole',
        massKg: 190, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 2.2e6, breakEnergy: 8.2e6,
        isWalkableWhenBroken: true
      };
    case 'manhole':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'канализационный люк',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 80, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'drain_grate':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'ливневая решётка',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 60, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'village_well':
      return {
        shape: 'circle', radius: 11, resistance: 10.0, isIndestructible: true, displayNameRu: 'деревенский колодец',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 9000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'rail_road_sign':
      return {
        shape: 'circle', radius: 2, resistance: 0.12, displayNameRu: 'дорожный знак',
        anchorType: 'ground_anchored',
        postBreakMode: 'pedestal_only',
        massKg: 40, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 8e5, breakEnergy: 3e6,
        isWalkableWhenBroken: true
      };
    case 'height_gate':
      return {
        shape: 'circle', radius: 3.5, resistance: 1.2, displayNameRu: 'стойка габаритных ворот',
        anchorType: 'foundation_fixed',
        postBreakMode: 'pedestal_only',
        massKg: 450, frictionStatic: 0.9, frictionKinetic: 0.85,
        yieldEnergy: 6e6, breakEnergy: 2e7,
        isWalkableWhenBroken: true
      };
    case 'village_sign':
      return {
        shape: 'box', halfWidth: prop.isBroken ? 2.8 : 7.2, halfHeight: 2.2, resistance: 0.18, displayNameRu: 'дорожный указатель',
        anchorType: 'ground_anchored',
        postBreakMode: 'pedestal_only',
        massKg: 85, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.5e6, breakEnergy: 5.5e6,
        isWalkableWhenBroken: false
      };
    case 'haystack':
      return {
        shape: 'circle', radius: 14, resistance: 0.22, displayNameRu: 'стог сена',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 450, frictionStatic: 0.90, frictionKinetic: 0.85,
        yieldEnergy: 0.8e6, breakEnergy: 1.6e7,
        isWalkableWhenBroken: false
      };
    case 'woodpile':
      return {
        shape: 'box', halfWidth: 9.5, halfHeight: 4.8, resistance: 0.38, displayNameRu: 'поленница дров',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 680, frictionStatic: 0.88, frictionKinetic: 0.82,
        yieldEnergy: 2.0e6, breakEnergy: 1.8e7,
        isWalkableWhenBroken: false
      };
    case 'rustic_car_wreck':
      return {
        shape: 'box', halfWidth: 20, halfHeight: 10, resistance: 10.0, isIndestructible: true, displayNameRu: 'ржавый остов машины',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 1100, frictionStatic: 0.95, frictionKinetic: 0.90, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'concrete_barrier':
      return {
        shape: 'box', halfWidth: 16, halfHeight: 6, resistance: 0.85, displayNameRu: 'бетонный блок ФБС',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 1850, frictionStatic: 0.78, frictionKinetic: 0.85,
        yieldEnergy: 8.5e6, breakEnergy: 9.0e7,
        isWalkableWhenBroken: false
      };
    case 'concrete_fence_po2':
      return {
        shape: 'box', halfWidth: 19, halfHeight: 6, resistance: 10.0, isIndestructible: true, displayNameRu: 'бетонный забор ПО-2',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 1600, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'power_pole':
      return {
        shape: 'circle', radius: 3.2, resistance: 10.0, isIndestructible: true, displayNameRu: 'деревянный столб ЛЭП',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 4500, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'power_pole_concrete':
      return {
        shape: 'circle', radius: 3.6, resistance: 10.0, isIndestructible: true, displayNameRu: 'железобетонная опора ЛЭП',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 6500, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'power_pylon_hv':
      return {
        shape: 'box', halfWidth: 10, halfHeight: 10, resistance: 10.0, isIndestructible: true, displayNameRu: 'высоковольтная опора ЛЭП',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 24000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'transformer_kiosk':
      return {
        shape: 'box', halfWidth: 12, halfHeight: 9, resistance: 10.0, isIndestructible: true, displayNameRu: 'трансформаторная подстанция',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 14000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'wind_turbine':
      return {
        shape: 'circle', radius: 9.5, resistance: 10.0, isIndestructible: true, displayNameRu: 'ветрогенератор',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 45000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'solar_panel_array':
      return {
        shape: 'box', halfWidth: 11, halfHeight: 7, resistance: 0.28, displayNameRu: 'солнечная батарея',
        anchorType: 'ground_anchored',
        postBreakMode: 'remain_solid',
        massKg: 280, frictionStatic: 0.85, frictionKinetic: 0.75,
        yieldEnergy: 2.2e6, breakEnergy: 1.1e7,
        isWalkableWhenBroken: false
      };
    case 'shipping_container': {
      const is20ft = ((prop.variant ?? 0) % 2) === 1;
      return {
        shape: 'box', halfWidth: is20ft ? 29 : 57, halfHeight: 12, resistance: 10.0, isIndestructible: true, displayNameRu: 'грузовой контейнер',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: is20ft ? 4200 : 7800, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    }
    case 'pallet_stack':
      return {
        shape: 'box', halfWidth: 6.0, halfHeight: 4.2, resistance: 0.24, displayNameRu: 'стопка деревянных поддонов',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 210, frictionStatic: 0.58, frictionKinetic: 0.68,
        yieldEnergy: 1.8e6, breakEnergy: 1.2e7,
        isWalkableWhenBroken: false
      };
    case 'industrial_tank':
      return {
        shape: 'box', halfWidth: 22, halfHeight: 12, resistance: 10.0, isIndestructible: true, displayNameRu: 'резервуар ГСМ',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 12000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'grain_silo':
      return {
        shape: 'circle', radius: 48, resistance: 10.0, isIndestructible: true, displayNameRu: 'силос элеватора',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 400000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'grain_conveyor':
    case 'truck_scale':
      return {
        shape: 'none', resistance: 0, displayNameRu: prop.type === 'truck_scale' ? 'автомобильные весы' : 'транспортерная галерея',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 5000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'silo_tank':
      return {
        shape: 'circle', radius: 16, resistance: 10.0, isIndestructible: true, displayNameRu: 'силосная башня',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 15000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'cable_spool':
      return {
        shape: 'circle', radius: 6.5, resistance: 0.42, displayNameRu: 'кабельный барабан',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 520, frictionStatic: 0.45, frictionKinetic: 0.55,
        yieldEnergy: 4.5e6, breakEnergy: 2.8e7,
        isWalkableWhenBroken: false
      };
    case 'security_barrier':
      if (prop.isOpen) {
        return {
          shape: 'box', halfWidth: 3.5, halfHeight: 3.5, resistance: 0.35, displayNameRu: 'тумба шлагбаума КПП',
          anchorType: 'ground_anchored', postBreakMode: 'pedestal_only',
          massKg: 180, frictionStatic: 0.90, frictionKinetic: 0.85, yieldEnergy: 3.5e6, breakEnergy: 1.5e7,
          isWalkableWhenBroken: false
        };
      }
      return {
        shape: 'box', halfWidth: prop.isBroken ? 3.5 : 12, halfHeight: 3, resistance: 0.18, displayNameRu: 'шлагбаум КПП',
        anchorType: 'ground_anchored',
        postBreakMode: 'pedestal_only',
        massKg: 160, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.2e6, breakEnergy: 3.8e6,
        isWalkableWhenBroken: false
      };
    case 'industrial_floodlight':
      return {
        shape: 'box', halfWidth: 5, halfHeight: 5, resistance: 10.0, isIndestructible: true, displayNameRu: 'прожекторная мачта',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 9000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'industrial_tires':
      return {
        shape: 'circle', radius: 8.2, resistance: 0.48, displayNameRu: 'штабель карьерных шин',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 620, frictionStatic: 0.78, frictionKinetic: 0.86,
        yieldEnergy: 4.0e6, breakEnergy: 3.5e7,
        isWalkableWhenBroken: false
      };
    case 'scrap_pile':
      return {
        shape: 'circle', radius: 12, resistance: 0.62, displayNameRu: 'куча металлолома',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 1100, frictionStatic: 0.92, frictionKinetic: 0.88,
        yieldEnergy: 3.5e6, breakEnergy: 3.2e7,
        isWalkableWhenBroken: false
      };
    case 'industrial_sign':
      return {
        shape: 'box', halfWidth: prop.isBroken ? 2.8 : 6.0, halfHeight: 2.2, resistance: 0.18, displayNameRu: 'щит-указатель',
        anchorType: 'ground_anchored',
        postBreakMode: 'pedestal_only',
        massKg: 95, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.6e6, breakEnergy: 5.8e6,
        isWalkableWhenBroken: false
      };
    case 'industrial_pipe':
      return {
        shape: 'box', halfWidth: 16, halfHeight: 4, resistance: 10.0, isIndestructible: true, displayNameRu: 'эстакада трубопровода',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 9500, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'pipeline_support':
      return {
        shape: 'box', halfWidth: 3.6, halfHeight: prop.variant === 1 ? 11.5 : 9.5, resistance: 10.0, isIndestructible: true,
        displayNameRu: prop.variant === 1 ? 'опора эстакады трубопровода' : 'опора водопровода',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 8500, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'pipeline_valve':
      return {
        shape: 'box', halfWidth: 7.5, halfHeight: 7.5, resistance: 10.0, isIndestructible: true,
        displayNameRu: 'задвижка водопровода',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 6500, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'water_tower':
      return {
        shape: 'circle', radius: 11.5, resistance: 10.0, isIndestructible: true,
        displayNameRu: 'водонапорная башня',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 48000, frictionStatic: 1.0, frictionKinetic: 1.0, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'water_standpipe':
      return {
        shape: 'circle', radius: 2.6, resistance: 0.34, displayNameRu: 'водоразборная колонка',
        anchorType: prop.isBroken ? 'movable_rigid' : 'ground_anchored',
        postBreakMode: 'detach_body',
        massKg: 115, frictionStatic: 0.65, frictionKinetic: 0.72,
        yieldEnergy: 2.8e6, breakEnergy: 8.2e6,
        isWalkableWhenBroken: false
      };
    case 'fence_wood_vertical':
      return {
        shape: 'box', halfWidth: (prop.gateWidth ?? 36) / 2, halfHeight: 3.5, resistance: 0.30, displayNameRu: 'деревянный штакетник',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 140, frictionStatic: 0.90, frictionKinetic: 0.85,
        yieldEnergy: 1.8e6, breakEnergy: 6.2e6,
        isWalkableWhenBroken: true
      };
    case 'fence_metal_vertical':
      return {
        shape: 'box', halfWidth: (prop.gateWidth ?? 36) / 2, halfHeight: 3.5, resistance: 0.45, displayNameRu: 'забор из профнастила',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 240, frictionStatic: 0.92, frictionKinetic: 0.88,
        yieldEnergy: 2.8e6, breakEnergy: 1.05e7,
        isWalkableWhenBroken: true
      };
    case 'cottage_gate':
      if (prop.isOpen) {
        return {
          shape: 'none', resistance: 0, displayNameRu: 'открытые въездные ворота',
          anchorType: 'flush', postBreakMode: 'remain_solid',
          massKg: 350, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
        };
      }
      return {
        shape: 'box', halfWidth: (prop.gateWidth ?? 72) / 2, halfHeight: 4.5, resistance: 0.55, displayNameRu: 'въездные ворота',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 360, frictionStatic: 0.92, frictionKinetic: 0.88,
        yieldEnergy: 3.5e6, breakEnergy: 1.4e7,
        isWalkableWhenBroken: true
      };
    case 'wicket_gate':
      if (prop.isOpen) {
        return {
          shape: 'none', resistance: 0, displayNameRu: 'открытая калитка',
          anchorType: 'flush', postBreakMode: 'remain_solid',
          massKg: 80, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
        };
      }
      return {
        shape: 'box', halfWidth: 12, halfHeight: 2.5, resistance: 0.22, displayNameRu: 'калитка',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 90, frictionStatic: 0.88, frictionKinetic: 0.82,
        yieldEnergy: 1.5e6, breakEnergy: 5.5e6,
        isWalkableWhenBroken: true
      };
    case 'garden_path_tile':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'садовая дорожка',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 40, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'catenary_pole':
    case 'railway_catenary_mast':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'опора контактной сети',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 3000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'railway_km_post':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'километровый столб',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 100, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'rail_switch':
      return {
        shape: 'none', resistance: 0, displayNameRu: 'стрелочный перевод',
        anchorType: 'flush', postBreakMode: 'remain_solid',
        massKg: 500, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9, isWalkableWhenBroken: true
      };
    case 'garage_sofa':
      return {
        shape: 'box', halfWidth: 8.5, halfHeight: 4.5, resistance: 0.25, displayNameRu: 'гаражный диван',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 85, frictionStatic: 0.55, frictionKinetic: 0.68,
        yieldEnergy: 1.2e6, breakEnergy: 8.5e6,
        isWalkableWhenBroken: false
      };
    case 'garage_workbench':
      return {
        shape: 'box', halfWidth: 9.0, halfHeight: 4.0, resistance: 0.48, displayNameRu: 'верстак с тисками',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 290, frictionStatic: 0.68, frictionKinetic: 0.78,
        yieldEnergy: 3.5e6, breakEnergy: 2.2e7,
        isWalkableWhenBroken: false
      };
    case 'garage_dirt_pile':
    case 'garage_sand_pile':
      return {
        shape: 'circle', radius: 10, resistance: 0.35, displayNameRu: 'куча грунта',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 950, frictionStatic: 0.95, frictionKinetic: 0.90,
        yieldEnergy: 1.0e6, breakEnergy: 2.5e7,
        isWalkableWhenBroken: false
      };
    case 'garage_tires_heap':
      return {
        shape: 'circle', radius: 12, resistance: 0.32, displayNameRu: 'горка старых шин',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 240, frictionStatic: 0.72, frictionKinetic: 0.80,
        yieldEnergy: 2.2e6, breakEnergy: 1.8e7,
        isWalkableWhenBroken: false
      };
    case 'garage_scrap_metal':
      return {
        shape: 'circle', radius: 13, resistance: 0.62, displayNameRu: 'свалка металлолома',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 1150, frictionStatic: 0.92, frictionKinetic: 0.88,
        yieldEnergy: 3.5e6, breakEnergy: 3.5e7,
        isWalkableWhenBroken: false
      };
    case 'tarp_covered_car':
      return {
        shape: 'box', halfWidth: 20, halfHeight: 10, resistance: 1.80, isIndestructible: true, displayNameRu: 'машина под брезентом',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 1350, frictionStatic: 0.95, frictionKinetic: 0.90, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'car_on_blocks':
      return {
        shape: 'box', halfWidth: 19, halfHeight: 9, resistance: 1.80, isIndestructible: true, displayNameRu: 'автомобиль на колодках',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 1250, frictionStatic: 0.95, frictionKinetic: 0.90, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'oil_barrel_cluster':
      return {
        shape: 'circle', radius: 10, resistance: 0.38, displayNameRu: 'бочки из-под масел',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 340, frictionStatic: 0.58, frictionKinetic: 0.68,
        yieldEnergy: 2.5e6, breakEnergy: 1.9e7,
        isWalkableWhenBroken: false
      };
    case 'garage_trash_heap':
      return {
        shape: 'circle', radius: 10, resistance: 0.25, displayNameRu: 'куча мусора',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 320, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.0e6, breakEnergy: 1.4e7,
        isWalkableWhenBroken: false
      };
    case 'fallen_log':
      return {
        shape: 'box', halfWidth: 16, halfHeight: 4, resistance: 0.45, displayNameRu: 'поваленное бревно',
        anchorType: 'movable_rigid',
        postBreakMode: 'remain_solid',
        massKg: 420, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 2.5e6, breakEnergy: 2.0e7,
        isWalkableWhenBroken: false
      };
    case 'tree_stump':
      return {
        shape: 'circle', radius: 6, resistance: 0.85, isIndestructible: true, displayNameRu: 'лесной пень',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 800, frictionStatic: 1.0, frictionKinetic: 1.0,
        yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'moss_boulder':
      return {
        shape: 'circle', radius: 8.5, resistance: 10.0, isIndestructible: true, displayNameRu: 'лесной валун',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 2500, frictionStatic: 1.0, frictionKinetic: 1.0,
        yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'anthill':
      return {
        shape: 'circle', radius: 7.5, resistance: 0.18, displayNameRu: 'лесной муравейник',
        anchorType: 'granular_mound',
        postBreakMode: 'remain_solid',
        massKg: 180, frictionStatic: 0.92, frictionKinetic: 0.88,
        yieldEnergy: 0.5e6, breakEnergy: 8.0e6,
        isWalkableWhenBroken: false
      };
    case 'grave_block': {
      const subBoxes = getGraveBlockSubBoxes(prop);
      if (subBoxes.length === 0) {
        return {
          shape: 'none', resistance: 0, displayNameRu: 'свободный участок',
          anchorType: 'flush', postBreakMode: 'remain_solid', massKg: 10,
          frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9,
          isWalkableWhenBroken: true
        };
      }
      return {
        shape: 'box', halfWidth: 66, halfHeight: 30, subBoxes,
        displayNameRu: 'могилы', resistance: 10.0, isIndestructible: true,
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 9000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    }
    case 'cemetery_mazar':
      return {
        shape: 'box', halfWidth: 30.5, halfHeight: 30.5, resistance: 10.0, isIndestructible: true,
        displayNameRu: 'мазар', anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 9000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'cemetery_arch':
      return {
        shape: 'box',
        halfWidth: 96,
        halfHeight: 14,
        subBoxes: [
          { lx: -82, ly: 0, halfWidth: 14, halfHeight: 14 },
          { lx: 82, ly: 0, halfWidth: 14, halfHeight: 14 },
        ],
        resistance: 10.0, isIndestructible: true, displayNameRu: 'кладбищенская арка',
        anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
        massKg: 14000, frictionStatic: 1, frictionKinetic: 1, yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'cemetery_sign':
      return {
        shape: 'circle', radius: 1.8, resistance: 0.12, displayNameRu: 'указатель сектора',
        anchorType: 'ground_anchored', postBreakMode: 'topple_pole',
        massKg: 35, frictionStatic: 0.80, frictionKinetic: 0.75,
        yieldEnergy: 0.8e6, breakEnergy: 3.0e6, isWalkableWhenBroken: true
      };
    case 'grave_plot':
      return {
        shape: 'box',
        halfWidth: 8.5,
        halfHeight: 12.5,
        subBoxes: [{ lx: 0, ly: -2.0, halfWidth: 7.5, halfHeight: 10.5 }],
        resistance: 0.65, isIndestructible: true, displayNameRu: 'могила',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 900, frictionStatic: 0.95, frictionKinetic: 0.90,
        yieldEnergy: 1e9, breakEnergy: 1e9
      };
    case 'grave_family_fence': {
      const fw = prop.gateWidth ?? 56;
      const fh = prop.armLength ?? 46;
      return {
        shape: 'box',
        halfWidth: fw * 0.5 + 1,
        halfHeight: fh * 0.5 + 1,
        subBoxes: getGraveFamilyFenceSubBoxes(fw, fh, Boolean(prop.isOpen)),
        resistance: 0.35,
        displayNameRu: 'оградка',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 160,
        frictionStatic: 0.88,
        frictionKinetic: 0.82,
        yieldEnergy: 2.0e6,
        breakEnergy: 7.5e6,
        isWalkableWhenBroken: true
      };
    }
    case 'cemetery_monument': {
      const v = ((prop.variant ?? 0) % 4 + 4) % 4;
      if (v === 3) {
        return {
          shape: 'circle', radius: 13,
          resistance: 10.0, isIndestructible: true, displayNameRu: 'памятник',
          anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
          massKg: 14000, frictionStatic: 1.0, frictionKinetic: 1.0,
          yieldEnergy: 1e9, breakEnergy: 1e9
        };
      }
      if (v === 0) {
        return {
          shape: 'box', halfWidth: 36, halfHeight: 24,
          subBoxes: [
            { lx: 0, ly: -15, halfWidth: 24, halfHeight: 5 },
            { lx: 0, ly: -7, halfWidth: 9, halfHeight: 8 },
            { lx: 0, ly: 12, halfWidth: 7.5, halfHeight: 7.5 },
          ],
          resistance: 10.0, isIndestructible: true, displayNameRu: 'воинский мемориал',
          anchorType: 'foundation_fixed', postBreakMode: 'remain_solid',
          massKg: 18000, frictionStatic: 1.0, frictionKinetic: 1.0,
          yieldEnergy: 1e9, breakEnergy: 1e9
        };
      }
      return {
        shape: 'box',
        halfWidth: 22,
        halfHeight: v === 1 ? 20 : 21,
        subBoxes: [{ lx: 0, ly: v === 1 ? -1 : -2, halfWidth: v === 1 ? 22 : 21, halfHeight: 19 }],
        resistance: 10.0, isIndestructible: true, displayNameRu: v === 1 ? 'склеп' : 'часовня',
        anchorType: 'foundation_fixed',
        postBreakMode: 'remain_solid',
        massKg: 14000, frictionStatic: 1.0, frictionKinetic: 1.0,
        yieldEnergy: 1e9, breakEnergy: 1e9
      };
    }
    case 'cemetery_table':
      return {
        shape: 'box',
        halfWidth: 7.2,
        halfHeight: 6.5,
        subBoxes: [{ lx: 0, ly: 1.0, halfWidth: 6.8, halfHeight: 6.1 }],
        resistance: 0.22, displayNameRu: 'поминальный столик',
        anchorType: 'ground_anchored',
        postBreakMode: 'collapse_breach',
        massKg: 85, frictionStatic: 0.85, frictionKinetic: 0.80,
        yieldEnergy: 1.5e6, breakEnergy: 6e6, isWalkableWhenBroken: true
      };
    default:
      return {
        shape: 'circle', radius: 3.0, resistance: 0.15, displayNameRu: 'уличный объект',
        anchorType: 'ground_anchored', postBreakMode: 'topple_pole',
        massKg: 90, frictionStatic: 0.80, frictionKinetic: 0.75,
        yieldEnergy: 1.5e6, breakEnergy: 5.5e6,
        isWalkableWhenBroken: true
      };
  }
}

/**
 * Ширина пятна контакта пропа, px — «тень» хитбокса на нормаль удара.
 * Передаётся в урон как contactWidthPx: узкий столб (круг r=3.2 → 6.4 px)
 * продавливает кузов глубже, чем стена на ту же энергию (см. CONE_SPREAD
 * в damageModel.ts). Box: полу-ширина тени = |hw·(n·u)| + |hh·(n·v)|.
 */
export function propContactWidthPx(hitbox: PropHitbox, propAngle: number, nx: number, ny: number): number {
  if (hitbox.shape === 'circle') {
    return Math.max(1, (hitbox.radius ?? 3) * 2);
  }
  const cos = Math.cos(propAngle);
  const sin = Math.sin(propAngle);
  const shadowHalf = Math.abs((hitbox.halfWidth ?? 3) * (nx * cos + ny * sin)) +
    Math.abs((hitbox.halfHeight ?? 3) * (-nx * sin + ny * cos));
  return Math.max(1, shadowHalf * 2);
}

function checkOrientedBoxVehicleCollision(
  boxX: number,
  boxY: number,
  boxAngle: number,
  halfHW: number,
  halfHH: number,
  propBreakVX: number,
  propBreakVY: number,
  veh: Vehicle
): { collided: boolean; pushX: number; pushY: number; contactX: number; contactY: number; overlap: number; contactWidthPx?: number } {
  const cosP = Math.cos(boxAngle);
  const sinP = Math.sin(boxAngle);

  // Broadphase radius check
  const propRad = Math.hypot(halfHW, halfHH);
  const vehRad = Math.hypot(veh.length / 2, veh.width / 2);
  const cdx = veh.x - boxX;
  const cdy = veh.y - boxY;
  if (cdx * cdx + cdy * cdy > (propRad + vehRad) * (propRad + vehRad)) {
    return { collided: false, pushX: 0, pushY: 0, contactX: boxX, contactY: boxY, overlap: 0 };
  }

  // 4 corners of oriented box in world space
  const propCorners = [
    { x: boxX + cosP * halfHW - sinP * halfHH, y: boxY + sinP * halfHW + cosP * halfHH },
    { x: boxX + cosP * halfHW + sinP * halfHH, y: boxY + sinP * halfHW - cosP * halfHH },
    { x: boxX - cosP * halfHW + sinP * halfHH, y: boxY - sinP * halfHW - cosP * halfHH },
    { x: boxX - cosP * halfHW - sinP * halfHH, y: boxY - sinP * halfHW + cosP * halfHH }
  ];

  const vehObbs = getVehicleCollisionOBBs(veh, 0);
  const vehCorners = getCarCorners(veh, 0);
  const testAxes: { x: number; y: number }[] = [
    { x: cosP, y: sinP },
    { x: -sinP, y: cosP }
  ];
  for (const obb of vehObbs) {
    testAxes.push(obb.axes[0], obb.axes[1]);
  }

  const prevPos = getVehicleSubPrevPos(veh);
  const pCdx = prevPos ? (prevPos.x - boxX) : cdx;
  const pCdy = prevPos ? (prevPos.y - boxY) : cdy;
  const stepDx = prevPos ? (veh.x - prevPos.x) : 0;
  const stepDy = prevPos ? (veh.y - prevPos.y) : 0;
  const relVx = (veh.vx || 0) - propBreakVX;
  const relVy = (veh.vy || 0) - propBreakVY;
  const speedSq = relVx * relVx + relVy * relVy;

  let minOverlap = Infinity;
  let smallestAxisX = 0;
  let smallestAxisY = 0;
  let impactOverlap = Infinity;
  let impactAxisX = 0;
  let impactAxisY = 0;
  let bestApproach = -Infinity;

  for (const axis of testAxes) {
    let minA = Infinity, maxA = -Infinity;
    for (const c of propCorners) {
      const proj = c.x * axis.x + c.y * axis.y;
      if (proj < minA) minA = proj;
      if (proj > maxA) maxA = proj;
    }

    let minB = Infinity, maxB = -Infinity;
    for (const c of vehCorners) {
      const proj = c.x * axis.x + c.y * axis.y;
      if (proj < minB) minB = proj;
      if (proj > maxB) maxB = proj;
    }

    const overlap = Math.min(maxA, maxB) - Math.max(minA, minB);
    if (overlap <= 0) {
      return { collided: false, pushX: 0, pushY: 0, contactX: boxX, contactY: boxY, overlap: 0 };
    }

    let orientedX = axis.x;
    let orientedY = axis.y;
    const curProj = cdx * orientedX + cdy * orientedY;
    let orientSign = curProj;
    let resolvedByPrev = false;
    if (prevPos) {
      const prevProj = pCdx * orientedX + pCdy * orientedY;
      const moveAlong = Math.abs(stepDx * orientedX + stepDy * orientedY);
      if (prevProj * curProj <= 0 && moveAlong >= Math.abs(curProj) * 0.9 && Math.abs(prevProj) > 0.05) {
        orientSign = prevProj;
        resolvedByPrev = true;
      }
    }
    if (orientSign < 0) {
      orientedX = -orientedX;
      orientedY = -orientedY;
    }
    if (!resolvedByPrev && Math.abs(curProj) < Math.min(3.0, overlap * 0.45) && speedSq > 36) {
      if ((relVx * orientedX + relVy * orientedY) > 6.0) {
        orientedX = -orientedX;
        orientedY = -orientedY;
      }
    }

    if (overlap < minOverlap) {
      minOverlap = overlap;
      smallestAxisX = orientedX;
      smallestAxisY = orientedY;
    }

    const approach = -(relVx * orientedX + relVy * orientedY);
    if (approach > bestApproach) {
      bestApproach = approach;
      impactAxisX = orientedX;
      impactAxisY = orientedY;
      impactOverlap = overlap;
    }
  }

  const impactAxisComparable = impactOverlap <= minOverlap * 1.18 + 0.35;
  const useImpactAxis =
    speedSq > 36 &&
    bestApproach > 1.0 &&
    impactOverlap > 0 &&
    impactAxisComparable &&
    Number.isFinite(impactOverlap);

  const normalX = useImpactAxis ? impactAxisX : smallestAxisX;
  const normalY = useImpactAxis ? impactAxisY : smallestAxisY;
  minOverlap = useImpactAxis ? impactOverlap : minOverlap;

  let sumCx = 0;
  let sumCy = 0;
  let contactPts = 0;
  for (let i = 0; i < vehCorners.length; i++) {
    const vc = vehCorners[i];
    const rx = vc.x - boxX;
    const ry = vc.y - boxY;
    const lx = rx * cosP + ry * sinP;
    const ly = -rx * sinP + ry * cosP;
    if (Math.abs(lx) <= halfHW + 1.5 && Math.abs(ly) <= halfHH + 1.5) {
      const clampedLx = Math.max(-halfHW, Math.min(halfHW, lx));
      const clampedLy = Math.max(-halfHH, Math.min(halfHH, ly));
      sumCx += boxX + cosP * clampedLx - sinP * clampedLy;
      sumCy += boxY + sinP * clampedLx + cosP * clampedLy;
      contactPts++;
    }
  }
  const vCos = Math.cos(veh.angle || 0);
  const vSin = Math.sin(veh.angle || 0);
  const vHalfL = veh.length * 0.5 + 1.5;
  const vHalfW = veh.width * 0.5 + 1.5;
  for (let i = 0; i < propCorners.length; i++) {
    const pc = propCorners[i];
    const rx = pc.x - veh.x;
    const ry = pc.y - veh.y;
    const vxLoc = rx * vCos + ry * vSin;
    const vyLoc = -rx * vSin + ry * vCos;
    if (Math.abs(vxLoc) <= vHalfL && Math.abs(vyLoc) <= vHalfW) {
      sumCx += pc.x;
      sumCy += pc.y;
      contactPts++;
    }
  }
  if (contactPts === 0) {
    let bestProj = Infinity;
    for (let i = 0; i < vehCorners.length; i++) {
      const vc = vehCorners[i];
      const proj = vc.x * normalX + vc.y * normalY;
      if (proj < bestProj) {
        bestProj = proj;
        const rx = vc.x - boxX;
        const ry = vc.y - boxY;
        const lx = Math.max(-halfHW, Math.min(halfHW, rx * cosP + ry * sinP));
        const ly = Math.max(-halfHH, Math.min(halfHH, -rx * sinP + ry * cosP));
        sumCx = boxX + cosP * lx - sinP * ly;
        sumCy = boxY + sinP * lx + cosP * ly;
      }
    }
    contactPts = 1;
  }

  const shadowHalf =
    Math.abs(halfHW * (normalX * cosP + normalY * sinP)) +
    Math.abs(halfHH * (-normalX * sinP + normalY * cosP));

  return {
    collided: true,
    pushX: normalX * minOverlap,
    pushY: normalY * minOverlap,
    contactX: sumCx / contactPts,
    contactY: sumCy / contactPts,
    overlap: minOverlap,
    contactWidthPx: Math.max(1, shadowHalf * 2)
  };
}

export function checkPropVehicleCollision(
  prop: StreetProp,
  veh: Vehicle
): { collided: boolean; pushX: number; pushY: number; contactX: number; contactY: number; overlap: number; contactWidthPx?: number } {
  const hitbox = getPropHitbox(prop);
  if (hitbox.shape === 'none') {
    return { collided: false, pushX: 0, pushY: 0, contactX: prop.x, contactY: prop.y, overlap: 0 };
  }

  if (hitbox.shape === 'circle') {
    const res = checkPedestrianVehicleCollision(prop.x, prop.y, hitbox.radius!, veh);
    if (res.collided) {
      const pushX = prop.x - res.x;
      const pushY = prop.y - res.y;
      const overlap = Math.hypot(pushX, pushY);
      const radius = hitbox.radius!;
      const pLen = overlap > 1e-4 ? overlap : 1;
      const pnx = pushX / pLen;
      const pny = pushY / pLen;
      return {
        collided: true,
        pushX,
        pushY,
        contactX: prop.x + pnx * radius,
        contactY: prop.y + pny * radius,
        overlap
      };
    }
    return { collided: false, pushX: 0, pushY: 0, contactX: prop.x, contactY: prop.y, overlap: 0 };
  }

  const halfHW = hitbox.halfWidth!;
  const halfHH = hitbox.halfHeight!;
  const pAngle = prop.angle || 0;
  const propBreakVX = prop.breakVX || 0;
  const propBreakVY = prop.breakVY || 0;

  if (hitbox.subBoxes) {
    if (hitbox.subBoxes.length === 0) {
      return { collided: false, pushX: 0, pushY: 0, contactX: prop.x, contactY: prop.y, overlap: 0 };
    }
    const propRad = Math.hypot(halfHW, halfHH);
    const vehRad = Math.hypot(veh.length / 2, veh.width / 2);
    const cdx = veh.x - prop.x;
    const cdy = veh.y - prop.y;
    if (cdx * cdx + cdy * cdy > (propRad + vehRad) * (propRad + vehRad)) {
      return { collided: false, pushX: 0, pushY: 0, contactX: prop.x, contactY: prop.y, overlap: 0 };
    }

    const cosP = Math.cos(pAngle);
    const sinP = Math.sin(pAngle);
    let best: { collided: boolean; pushX: number; pushY: number; contactX: number; contactY: number; overlap: number; contactWidthPx?: number } | null = null;
    for (let i = 0; i < hitbox.subBoxes.length; i++) {
      const sub = hitbox.subBoxes[i];
      const subX = prop.x + cosP * sub.lx - sinP * sub.ly;
      const subY = prop.y + sinP * sub.lx + cosP * sub.ly;
      const hit = checkOrientedBoxVehicleCollision(
        subX,
        subY,
        pAngle + (sub.angle || 0),
        sub.halfWidth,
        sub.halfHeight,
        propBreakVX,
        propBreakVY,
        veh
      );
      if (hit.collided && (!best || hit.overlap > best.overlap)) {
        best = hit;
      }
    }
    return best ?? { collided: false, pushX: 0, pushY: 0, contactX: prop.x, contactY: prop.y, overlap: 0 };
  }

  return checkOrientedBoxVehicleCollision(prop.x, prop.y, pAngle, halfHW, halfHH, propBreakVX, propBreakVY, veh);
}

export function pushCircleOutOfPropBox(
  cx: number,
  cy: number,
  radius: number,
  boxX: number,
  boxY: number,
  boxAngle: number,
  hw: number,
  hh: number
): { x: number; y: number; nx: number; ny: number } | null {
  const dx = cx - boxX;
  const dy = cy - boxY;
  const cosP = Math.cos(boxAngle);
  const sinP = Math.sin(boxAngle);
  const localX = dx * cosP + dy * sinP;
  const localY = -dx * sinP + dy * cosP;

  if (Math.abs(localX) >= hw + radius || Math.abs(localY) >= hh + radius) {
    return null;
  }

  const closestX = Math.max(-hw, Math.min(hw, localX));
  const closestY = Math.max(-hh, Math.min(hh, localY));
  const diffX = localX - closestX;
  const diffY = localY - closestY;
  const distSq = diffX * diffX + diffY * diffY;

  if (distSq >= radius * radius) {
    return null;
  }

  let lnx = 0;
  let lny = 0;
  let overlap = 0;
  if (distSq > 1e-6) {
    const dist = Math.sqrt(distSq);
    lnx = diffX / dist;
    lny = diffY / dist;
    overlap = radius - dist;
  } else {
    const dLeft = localX + hw;
    const dRight = hw - localX;
    const dTop = localY + hh;
    const dBottom = hh - localY;
    const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
    if (minEdge === dLeft) {
      lnx = -1;
      overlap = dLeft + radius;
    } else if (minEdge === dRight) {
      lnx = 1;
      overlap = dRight + radius;
    } else if (minEdge === dTop) {
      lny = -1;
      overlap = dTop + radius;
    } else {
      lny = 1;
      overlap = dBottom + radius;
    }
  }

  const nx = lnx * cosP - lny * sinP;
  const ny = lnx * sinP + lny * cosP;
  return {
    x: cx + nx * overlap,
    y: cy + ny * overlap,
    nx,
    ny,
  };
}

// --- BEAMNG-GRADE REALISTIC CRASH PARTICLES EMITTER ---
export function emitBeamNGCrashParticles(
  world: GameWorld,
  options: {
    contactX: number;
    contactY: number;
    normalX: number;
    normalY: number;
    tangentX?: number;
    tangentY?: number;
    impactSpeed: number;
    scrapeSpeed?: number;
    vehicleA: Vehicle;
    vehicleB?: Vehicle;
    hasWindshieldCrack?: boolean;
    hasHeadlightBreak?: boolean;
    hasTaillightBreak?: boolean;
    hasRadiatorPuncture?: boolean;
    isGuardrail?: boolean;
    isConcrete?: boolean;
    guardrailType?: string;
  }
) {
  if (!world.particles) world.particles = [];
  const pList = world.particles;
  const {
    contactX,
    contactY,
    normalX,
    normalY,
    impactSpeed,
    scrapeSpeed = 0,
    vehicleA,
    vehicleB,
    hasWindshieldCrack = false,
    hasHeadlightBreak = false,
    hasTaillightBreak = false,
    hasRadiatorPuncture = false,
    isConcrete = false
  } = options;
  const impactAngle = Math.atan2(normalY, normalX);
  const pushCrashParticle = (particle: Particle) => {
    if (Object.prototype.hasOwnProperty.call(pList, '_hooked')) {
      (particle as RecyclableParticle)._recycleAfterPush = true;
    }
    pList.push(particle);
  };

  // 1. INCANDESCENT METAL FRICTION SPARKS (BeamNG high-velocity directional streaks)
  const totalFriction = impactSpeed + scrapeSpeed * 1.4;
  if (totalFriction > 12) {
    // Tangent vector along scraping interface
    let tx = options.tangentX ?? -normalY;
    let ty = options.tangentY ?? normalX;
    const tLen = Math.hypot(tx, ty) || 1;
    tx /= tLen;
    ty /= tLen;

    // Alignment with relative sliding velocity
    const relVx = (vehicleA.vx || 0) - (vehicleB ? (vehicleB.vx || 0) : 0);
    const relVy = (vehicleA.vy || 0) - (vehicleB ? (vehicleB.vy || 0) : 0);
    if (relVx * tx + relVy * ty < 0) {
      tx = -tx;
      ty = -ty;
    }

    const sparkCount = Math.min(20, Math.floor(4 + totalFriction * 0.14));
    for (let i = 0; i < sparkCount; i++) {
      // BeamNG sparks eject backward along scraping tangent + rebound outward from collision normal
      const cone = (Math.random() - 0.5) * 0.95;
      const cosC = Math.cos(cone);
      const sinC = Math.sin(cone);

      // Blend normal rebound (45%) and scrape backward direction (55%)
      const baseDirX = normalX * 0.45 - tx * 0.55;
      const baseDirY = normalY * 0.45 - ty * 0.55;
      const bLen = Math.hypot(baseDirX, baseDirY) || 1;
      const dirX = (baseDirX / bLen) * cosC - (baseDirY / bLen) * sinC;
      const dirY = (baseDirX / bLen) * sinC + (baseDirY / bLen) * cosC;

      // High initial ejection velocity (70 - 320 px/s)
      const spd = 65 + Math.random() * (totalFriction * 2.2 + 80);
      const sparkInheritVx = vehicleA.vx * 0.32 + (vehicleB ? vehicleB.vx * 0.2 : 0);
      const sparkInheritVy = vehicleA.vy * 0.32 + (vehicleB ? vehicleB.vy * 0.2 : 0);

      pushCrashParticle({
        x: contactX + (Math.random() - 0.5) * 5,
        y: contactY + (Math.random() - 0.5) * 5,
        vx: dirX * spd + sparkInheritVx,
        vy: dirY * spd + sparkInheritVy,
        radius: 1.0 + Math.random() * 1.4,
        color: '#ffffff', // Blackbody thermal cooling calculated by renderer
        secondaryColor: Math.random() < 0.6 ? '#fef08a' : '#fbbf24',
        alpha: 1.0,
        life: 0,
        maxLife: 0.14 + Math.random() * 0.24,
        type: 'spark',
        streakLength: 0.040 + Math.random() * 0.038,
        shapeSeed: Math.floor(Math.random() * 10000),
        z: 0.6 + Math.random() * 1.2,
        vz: 12 + Math.random() * 30,
        bounces: 1
      });
    }
  }

  // 2. TEMPERED SAFETY GLASS SHARDS & POLYCARBONATE LENS SPLINTERS
  if (hasWindshieldCrack || hasHeadlightBreak || hasTaillightBreak) {
    // Front windshield / side tempered glass nuggets (visible crystalline fragments, no sub-pixel spam)
    if (hasWindshieldCrack) {
      const pebbleCount = Math.floor(6 + Math.min(9, impactSpeed * 0.08));
      for (let g = 0; g < pebbleCount; g++) {
        const spreadAngle = impactAngle + (Math.random() - 0.5) * 1.8;
        const spd = 45 + Math.random() * (impactSpeed * 2.0 + 75);
        pushCrashParticle({
          x: contactX + (Math.random() - 0.5) * 8,
          y: contactY + (Math.random() - 0.5) * 8,
          vx: Math.cos(spreadAngle) * spd + vehicleA.vx * 0.25,
          vy: Math.sin(spreadAngle) * spd + vehicleA.vy * 0.25,
          radius: 1.25 + Math.random() * 1.15,
          aspect: 1.2 + Math.random() * 0.55,
          color: 'rgba(224, 242, 254, 0.88)',
          alpha: 0.95,
          life: 0,
          maxLife: 24.0 + Math.random() * 12.0,
          type: 'glass_shard',
          glassSubtype: 'safety_pebble',
          z: 1.4 + Math.random() * 1.8,
          vz: 24 + Math.random() * 45,
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 26,
          shapeSeed: Math.floor(Math.random() * 10000),
          bounces: 2,
          splatted: false,
          isGrounded: false
        });
      }
    }

    // Headlight clear & amber polycarbonate splinters
    if (hasHeadlightBreak) {
      const hlCount = 4 + Math.floor(Math.random() * 4);
      for (let h = 0; h < hlCount; h++) {
        const spreadAngle = impactAngle + (Math.random() - 0.5) * 1.5;
        const spd = 50 + Math.random() * (impactSpeed * 1.9 + 65);
        const isAmber = (h % 3 === 0);
        pushCrashParticle({
          x: contactX + (Math.random() - 0.5) * 6,
          y: contactY + (Math.random() - 0.5) * 6,
          vx: Math.cos(spreadAngle) * spd + vehicleA.vx * 0.25,
          vy: Math.sin(spreadAngle) * spd + vehicleA.vy * 0.25,
          radius: 1.35 + Math.random() * 1.20,
          aspect: 1.3 + Math.random() * 0.6,
          color: isAmber ? '#fbbf24' : '#f8fafc',
          alpha: 0.92,
          life: 0,
          maxLife: 24.0 + Math.random() * 12.0,
          type: 'glass_shard',
          glassSubtype: 'headlight',
          z: 1.2 + Math.random() * 1.6,
          vz: 22 + Math.random() * 40,
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 28,
          shapeSeed: Math.floor(Math.random() * 10000),
          bounces: 2,
          splatted: false,
          isGrounded: false
        });
      }
    }

    // Taillight ruby red splinters
    if (hasTaillightBreak) {
      const tlCount = 4 + Math.floor(Math.random() * 4);
      for (let t = 0; t < tlCount; t++) {
        const spreadAngle = impactAngle + (Math.random() - 0.5) * 1.5;
        const spd = 45 + Math.random() * (impactSpeed * 1.9 + 55);
        pushCrashParticle({
          x: contactX + (Math.random() - 0.5) * 6,
          y: contactY + (Math.random() - 0.5) * 6,
          vx: Math.cos(spreadAngle) * spd + vehicleA.vx * 0.25,
          vy: Math.sin(spreadAngle) * spd + vehicleA.vy * 0.25,
          radius: 1.35 + Math.random() * 1.20,
          aspect: 1.3 + Math.random() * 0.6,
          color: '#ef4444',
          alpha: 0.92,
          life: 0,
          maxLife: 24.0 + Math.random() * 12.0,
          type: 'glass_shard',
          glassSubtype: 'taillight',
          z: 1.2 + Math.random() * 1.6,
          vz: 20 + Math.random() * 38,
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 26,
          shapeSeed: Math.floor(Math.random() * 10000),
          bounces: 2,
          splatted: false,
          isGrounded: false
        });
      }
    }
  }

  // 3. BODY PANEL DEBRIS: TORN PAINT FLAKES & DARK PLASTIC BUMPER CLIPS
  if (impactSpeed > 22 || scrapeSpeed > 20) {
    // Paint flakes (thin sheet metal flakes, matching vehicle body color with primer back)
    const flakeCount = Math.min(7, Math.floor(2 + impactSpeed * 0.06));
    for (let f = 0; f < flakeCount; f++) {
      const ang = impactAngle + (Math.random() - 0.5) * 2.0;
      const spd = 30 + Math.random() * (impactSpeed * 1.5 + 45);
      pushCrashParticle({
        x: contactX + (Math.random() - 0.5) * 6,
        y: contactY + (Math.random() - 0.5) * 6,
        vx: Math.cos(ang) * spd + vehicleA.vx * 0.2,
        vy: Math.sin(ang) * spd + vehicleA.vy * 0.2,
        radius: 1.45 + Math.random() * 1.35,
        aspect: 1.35 + Math.random() * 0.65,
        color: vehicleA.color,
        secondaryColor: '#475569', // Bare metal / dark primer
        alpha: 0.92,
        life: 0,
        maxLife: 28.0 + Math.random() * 12.0,
        type: 'debris',
        debrisSubtype: 'metal_flake',
        z: 1.0 + Math.random() * 1.5,
        vz: 18 + Math.random() * 32,
        angle: Math.random() * Math.PI * 2,
        angularVelocity: (Math.random() - 0.5) * 22,
        shapeSeed: Math.floor(Math.random() * 10000),
        bounces: 2,
        splatted: false,
        isGrounded: false
      });
    }

    // Plastic bumper clips & black fascia fragments
    const clipCount = Math.min(5, Math.floor(1 + impactSpeed * 0.04));
    for (let c = 0; c < clipCount; c++) {
      const ang = impactAngle + (Math.random() - 0.5) * 1.8;
      const spd = 25 + Math.random() * (impactSpeed * 1.4 + 40);
      pushCrashParticle({
        x: contactX + (Math.random() - 0.5) * 6,
        y: contactY + (Math.random() - 0.5) * 6,
        vx: Math.cos(ang) * spd + vehicleA.vx * 0.2,
        vy: Math.sin(ang) * spd + vehicleA.vy * 0.2,
        radius: 1.40 + Math.random() * 1.25,
        aspect: 1.3 + Math.random() * 0.6,
        color: '#1e293b', // Dark ABS plastic
        alpha: 0.94,
        life: 0,
        maxLife: 28.0 + Math.random() * 12.0,
        type: 'debris',
        debrisSubtype: 'plastic_chunk',
        z: 1.0 + Math.random() * 1.4,
        vz: 16 + Math.random() * 28,
        angle: Math.random() * Math.PI * 2,
        angularVelocity: (Math.random() - 0.5) * 18,
        shapeSeed: Math.floor(Math.random() * 10000),
        bounces: 2,
        splatted: false,
        isGrounded: false
      });
    }

    // Concrete chips if hitting concrete building, curb or post
    if (isConcrete) {
      const chipCount = 3 + Math.floor(Math.random() * 4);
      for (let k = 0; k < chipCount; k++) {
        const ang = impactAngle + (Math.random() - 0.5) * 1.6;
        const spd = 20 + Math.random() * 65;
        pushCrashParticle({
          x: contactX + (Math.random() - 0.5) * 6,
          y: contactY + (Math.random() - 0.5) * 6,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: 1.50 + Math.random() * 1.40,
          aspect: 1.15 + Math.random() * 0.5,
          color: '#94a3b8',
          secondaryColor: '#64748b',
          alpha: 0.92,
          life: 0,
          maxLife: 28.0 + Math.random() * 12.0,
          type: 'debris',
          debrisSubtype: 'concrete_chip',
          z: 0.8 + Math.random() * 1.2,
          vz: 14 + Math.random() * 25,
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 16,
          shapeSeed: Math.floor(Math.random() * 10000),
          bounces: 2,
          splatted: false,
          isGrounded: false
        });
      }
    }
  }

  // 4. UNDERCARRIAGE DISLODGED ROAD DUST (BeamNG crash puff)
  if (impactSpeed > 36) {
    const dustPuffCount = 1 + Math.floor(Math.random() * 2);
    for (let d = 0; d < dustPuffCount; d++) {
      pushCrashParticle({
        x: contactX + (Math.random() - 0.5) * 10,
        y: contactY + (Math.random() - 0.5) * 10,
        vx: vehicleA.vx * 0.25 + (Math.random() - 0.5) * 20,
        vy: vehicleA.vy * 0.25 + (Math.random() - 0.5) * 20,
        radius: 14 + Math.random() * 12,
        targetRadius: 30 + Math.random() * 16,
        color: '#78716c',
        alpha: 0.42,
        initialAlpha: 0.42,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
        type: 'dust'
      });
    }
  }

  // 5. RADIATOR COOLANT AEROSOL BURST (BeamNG pressurized radiator punch)
  if (hasRadiatorPuncture && impactSpeed > 28) {
    const steamCount = 3 + Math.floor(Math.random() * 3);
    for (let s = 0; s < steamCount; s++) {
      const ang = impactAngle + (Math.random() - 0.5) * 1.2;
      const spd = 30 + Math.random() * 60;
      pushCrashParticle({
        x: contactX + (Math.random() - 0.5) * 8,
        y: contactY + (Math.random() - 0.5) * 8,
        vx: Math.cos(ang) * spd + vehicleA.vx * 0.3,
        vy: Math.sin(ang) * spd + vehicleA.vy * 0.3,
        radius: 7 + Math.random() * 8,
        color: '#f8fafc',
        alpha: 0.68,
        initialAlpha: 0.68,
        life: 0,
        maxLife: 1.0 + Math.random() * 0.7,
        type: 'engine_smoke',
        isSteam: true,
        tempC: 108,
        buoyancy: 16,
        expansionRate: 15
      });
    }
  }
}

function subdivideNodes(car: Vehicle) {
  if (!car.damage?.deformedVertices) return;
  const verts = car.damage.deformedVertices;
  if (verts.length >= 64) return;

  for (let i = 0; i < verts.length; i++) {
    const nextIdx = (i + 1) % verts.length;
    const v1 = verts[i];
    const v2 = verts[nextIdx];

    if ((v1.plasticStrain || 0) > 1.2 || (v2.plasticStrain || 0) > 1.2) {
      const newNode: any = {
        localX: (v1.localX + v2.localX) / 2,
        localY: (v1.localY + v2.localY) / 2,
        offsetX: (v1.offsetX + v2.offsetX) / 2,
        offsetY: (v1.offsetY + v2.offsetY) / 2,
        targetOffsetX: ((v1.targetOffsetX || 0) + (v2.targetOffsetX || 0)) / 2,
        targetOffsetY: ((v1.targetOffsetY || 0) + (v2.targetOffsetY || 0)) / 2,
        plasticStrain: 0,
        structuralType: v1.structuralType
      };
      verts.splice(i + 1, 0, newNode);
      i++;
    }
  }
}

function inferVehicleObstacleOutNormal(
  car: Vehicle,
  localX: number,
  localY: number
): { x: number; y: number } {
  const halfL = Math.max(1, car.length * 0.5);
  const halfW = Math.max(1, car.width * 0.5);
  const nxRatio = Math.abs(localX) / halfL;
  const nyRatio = Math.abs(localY) / halfW;
  let locInX = 0;
  let locInY = 0;
  if (nxRatio > 0.78 && nyRatio > 0.78) {
    locInX = -(Math.sign(localX) || 1);
    locInY = -(Math.sign(localY) || 1);
  } else if (nxRatio >= nyRatio) {
    locInX = -(Math.sign(localX) || 1);
  } else {
    locInY = -(Math.sign(localY) || 1);
  }
  const len = Math.hypot(locInX, locInY) || 1;
  locInX /= len;
  locInY /= len;
  const cosA = Math.cos(car.angle || 0);
  const sinA = Math.sin(car.angle || 0);
  return {
    x: locInX * cosA - locInY * sinA,
    y: locInX * sinA + locInY * cosA
  };
}

// --- DYNAMIC DAMAGE & DEFORMATION APPLICATION ---
export function applyVehicleDamageAndDeformation(
  car: Vehicle,
  contactX: number,
  contactY: number,
  impactSpeed: number,
  scrapeSpeed: number,
  world: GameWorld,
  strikerMass: number = 1400,
  /** Физическая ширина пятна контакта (px) либо legacy-аргумент narrow */
  contactWidthOrNarrow?: number | boolean,
  /** Физическая ширина пятна контакта (px), если 8-й аргумент был boolean */
  contactWidthPx?: number,
  /** При длительном сдавливании (зажатие у стены/между авто) порог мягкого бампера 18 px/s снижается */
  allowSustainedCrush: boolean = false,
  /** Мировая нормаль от препятствия ВНУТРЬ кузова (как col.normal / activeCrumple.normal). */
  impactNormalX?: number,
  impactNormalY?: number
) {
  const effContactWidth: number = typeof contactWidthOrNarrow === 'number'
    ? Math.max(1.5, Math.min(car.width, contactWidthOrNarrow))
    : (typeof contactWidthPx === 'number'
        ? Math.max(1.5, Math.min(car.width, contactWidthPx))
        : (contactWidthOrNarrow ? 4.5 : car.width));

  car.damage = ensureVehicleDamage(car);
  // Сетка узлов теперь фиксированной топологии (включая колёсные узлы) и
  // синхронизируется целиком; старый subdivideNodes только раздувал массив
  // deformedVertices и ломал соответствие индексов.
  let spawnedMissingPowertrain = false;
  if (!car.engineState) {
    car.engineState = createDefaultEngineState(car.type);
    spawnedMissingPowertrain = true;
  }
  if (!car.fuelSystem) {
    car.fuelSystem = createDefaultFuelSystem(car.type);
  }
  if (spawnedMissingPowertrain) {
    applyPowertrain(car);
  }
  ensureVehicleFluidTank(car);

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const dx = contactX - car.x;
  const dy = contactY - car.y;
  const localX = dx * cosA + dy * sinA;  // +halfL = front, -halfL = rear
  const localY = -dx * sinA + dy * cosA; // -halfW = left, +halfW = right

  const rawNormSq = typeof impactNormalX === 'number' && typeof impactNormalY === 'number' &&
    Number.isFinite(impactNormalX) && Number.isFinite(impactNormalY)
    ? (impactNormalX * impactNormalX + impactNormalY * impactNormalY)
    : 0;
  let obsOutNx: number;
  let obsOutNy: number;
  if (rawNormSq > 1e-6) {
    const invLen = 1 / Math.sqrt(rawNormSq);
    obsOutNx = (impactNormalX as number) * invLen;
    obsOutNy = (impactNormalY as number) * invLen;
  } else {
    const inferred = inferVehicleObstacleOutNormal(car, localX, localY);
    obsOutNx = inferred.x;
    obsOutNy = inferred.y;
  }
  const surfOutNx = -obsOutNx;
  const surfOutNy = -obsOutNy;

  const now = performance.now() / 1000;

  // Real-world automobile safety threshold: Modern polyurethane/foam bumpers absorb very gentle nudges
  // (< 18 px/s) completely without structural metal crumple or mechanical shock, EXCEPT under sustained crushing.
  const minImpactGate = allowSustainedCrush ? 10 : 18;
  if (impactSpeed < minImpactGate && scrapeSpeed < 18) {
    if (scrapeSpeed > 12 && car.damage.scratches.length < 10) {
      const halfL = car.length / 2;
      const halfW = car.width / 2;
      car.damage.scratches.push({
        x: Math.max(-halfL + 2, Math.min(halfL - 2, localX)),
        y: Math.max(-halfW + 1, Math.min(halfW - 1, localY)),
        length: 2 + Math.random() * 5,
        angle: (Math.random() - 0.5) * 0.4,
        depth: 0.1
      });
    }
    if (scrapeSpeed > 14 && world.particles) {
      emitBeamNGCrashParticles(world, {
        contactX,
        contactY,
        normalX: surfOutNx,
        normalY: surfOutNy,
        impactSpeed: 0,
        scrapeSpeed,
        vehicleA: car,
        isConcrete: effContactWidth < Math.min(25, car.width * 0.40)
      });
    }
    return;
  }

  const dmg = car.damage;
  const eng = car.engineState;
  const fuel = car.fuelSystem;
  const halfL = car.length / 2;
  const halfW = car.width / 2;

  const locInX = obsOutNx * cosA + obsOutNy * sinA;
  const locInY = -obsOutNx * sinA + obsOutNy * cosA;
  const cooldownZone: 'front' | 'rear' | 'left' | 'right' =
    Math.abs(locInY) > Math.abs(locInX) * 1.1
      ? (locInY < 0 ? 'right' : 'left')
      : (locInX <= 0 ? 'front' : 'rear');

  // Per-zone Damage Cooldown Protection: prevent duplicate micro-scrapes on the same zone,
  // while NEVER dropping genuine opposite-side impacts (wall pinning / two-car sandwich) or sustained crushing!
  const rt = getOrCreateVehicleCollisionRuntime(car);
  const zonePrevTime = rt.zoneLastDamageSec[cooldownZone] || 0;
  const zonePrevSpeed = rt.zoneLastImpactSpeed[cooldownZone] || 0;
  if (
    zonePrevTime > 0 &&
    (now - zonePrevTime < 0.10) &&
    !(allowSustainedCrush && (now - zonePrevTime >= 0.075)) &&
    (impactSpeed <= zonePrevSpeed * 1.15)
  ) {
    // Continuous scraping during cooldown still emits directional sparks
    if (world.particles && scrapeSpeed > 14) {
      emitBeamNGCrashParticles(world, {
        contactX,
        contactY,
        normalX: surfOutNx,
        normalY: surfOutNy,
        impactSpeed: 0,
        scrapeSpeed,
        vehicleA: car,
        isConcrete: effContactWidth < Math.min(25, car.width * 0.40)
      });
    }
    return;
  }
  rt.zoneLastDamageSec[cooldownZone] = now;
  rt.zoneLastImpactSpeed[cooldownZone] = impactSpeed;
  car.lastDamageTime = now;
  (car as any).lastImpactSpeed = impactSpeed;

  // Старые/повреждённые сохранения могли содержать NaN в агрегатах урона.
  // Без этого existingDepthPx = NaN превращал весь ход смятия в NaN.
  const damageScalars = [
    'frontCrumple', 'rearCrumple', 'leftDent', 'rightDent',
    'frontLeftDent', 'frontRightDent', 'rearLeftDent', 'rearRightDent',
    'wheelRubResistance', 'steeringDrift'
  ] as const;
  for (const key of damageScalars) {
    if (!Number.isFinite((dmg as any)[key])) (dmg as any)[key] = 0;
  }

  // Dynamic Mass & Kinetic Momentum Factor
  const impactKmh = impactSpeed * PX_S_TO_SPEED_KMH;
  const scrapeKmh = scrapeSpeed * PX_S_TO_SPEED_KMH;

  const isExtremeStriker = Number.isFinite(strikerMass) && strikerMass >= 40000;
  const isHeavyRigidTrailer = car.type.startsWith('trailer_semi');
  const isCommercialHeavy =
    car.type.startsWith('truck_') ||
    car.type === 'bus' ||
    car.type === 'bus_minibus' ||
    car.type === 'delivery_truck';
  const isMachinery = isRoadMachinery(car.type);

  if ((isHeavyRigidTrailer || isMachinery || isCommercialHeavy) && impactKmh < 10 && scrapeKmh < 10) {
    return; // Heavy I-beam chassis / commercial truck frames do not dent from minor nudges or scrapes
  }

  // --- ENERGY-BASED CRASH MODEL (чистая физика энергии и масс, без эвристик) ---
  const crashE = strikeEnergy(car.mass, strikerMass, impactSpeed);

  let severity = severityFromEnergy(crashE);

  if ((car as any).hasHeavySuspension) {
    severity *= 0.75;
  }
  if (isCommercialHeavy) {
    severity *= 0.65; // Heavy steel channel frame rails absorb heavy impacts, but bumper and front fascia crumple realistically
  }
  if (isHeavyRigidTrailer) {
    severity *= 0.30;
  }
  if (isMachinery) {
    severity *= 0.15;
  }

  const impactZone: ImpactZone = Math.abs(locInX) >= Math.abs(locInY) * 0.85
    ? (locInX <= 0 ? 'front' : 'rear')
    : 'side';

  // Жёсткость структуры: учитывает тип ТС, массу и зону удара (рама спереди/сзади жёстче тонкой обшивки бортов).
  const structureStiffness = calculateStructureStiffness(car, impactZone);

  // Уже накопленная глубина в зоне удара: повторный удар продолжает ход по кривой силы
  // (смятый металл не работает заново), см. crushFromEnergy.existingDepthPx.
  const existingZoneDepthRaw = impactZone === 'front'
    ? dmg.frontCrumple
    : impactZone === 'rear'
      ? dmg.rearCrumple
      : (locInY > 0 ? dmg.leftDent : dmg.rightDent);
  const existingZoneDepth = Number.isFinite(existingZoneDepthRaw) ? existingZoneDepthRaw : 0;

  const crushZoneParams = {
    zone: impactZone,
    length: car.length,
    width: car.width,
    contactWidthPx: effContactWidth,
    structureStiffness,
    intrusionZoneFraction: isExtremeStriker ? 1.0 : 0.70,
    maxZoneLengthPx: isMachinery ? 3.5 : (isHeavyRigidTrailer ? 9.0 : undefined)
  };

  // Глубина деформации по кривой «сила–смятие» (зона → кабина → упор), см. crushFromEnergy.
  const crush = crushFromEnergy({
    energy: crashE,
    ...crushZoneParams,
    existingDepthPx: existingZoneDepth
  });
  if (!Number.isFinite(crush.depthPx)) crush.depthPx = 0;
  if (!Number.isFinite(crush.totalCapPx)) crush.totalCapPx = 0;
  if (!Number.isFinite(crush.zoneLengthPx)) crush.zoneLengthPx = 0;

  // Целевая глубина вмятины для многокадрового сжатия softbody (см. stepNodeBeamContinuousContact).
  // This is an absolute stroke from the intact body, not the stroke of only
  // this hit. Without the already absorbed depth, a repeated impact reset the
  // visual target and the mesh stopped matching recorded damage.
  if (car.activeCrumple) {
    const ac = car.activeCrumple;
    ac.targetCrushPx = Math.min(
      crush.totalCapPx,
      Math.max(ac.targetCrushPx || 0, existingZoneDepth + crush.depthPx)
    );
    // Силовая модель хода: торможение и глубина считаются по той же кривой, что и урон.
    // Только для удара о неподвижное препятствие (скорость решается здесь, а не импульсным контактом).
    if (!ac.crushModel && !ac.preserveVelocity && ac.initialNormalSpeed !== undefined) {
      ac.crushModel = {
        zone: impactZone,
        length: car.length,
        width: car.width,
        contactWidthPx: effContactWidth,
        structureStiffness,
        intrusionZoneFraction: crushZoneParams.intrusionZoneFraction,
        maxZoneLengthPx: crushZoneParams.maxZoneLengthPx,
        share: (Number.isFinite(strikerMass) && strikerMass > 0) ? strikerMass / (car.mass + strikerMass) : 1
      };
      ac.crushStartPx = existingZoneDepth;
    }
  }

  // 1. BEAMNG.DRIVE 2D NODE-BEAM PHYSICAL DEFORMATION ENGINE
  if (dmg.deformedVertices && (impactKmh > 5.0 || allowSustainedCrush || isExtremeStriker || scrapeKmh > 10.0)) {
    applyNodeBeamImpact(
      car,
      contactX,
      contactY,
      surfOutNx,
      surfOutNy,
      impactSpeed,
      scrapeSpeed,
      world,
      strikerMass,
      effContactWidth,
      effContactWidth,
      crush.depthPx
    );
  }

  const isTrailer = isTrailerVehicle(car);

  // 2. Mechanical & structural component damage (engine, transmission, radiator,
  // oil pan, fuel tank, suspension, steering drift, wheel rub, lights, glass, hood, fire)
  // is evaluated directly from the live Node-Beam soft-body mesh in syncNodeBeamToVehicle
  // via evaluateSoftBodyComponentDamage (src/softbodyDamage.ts).
  if (isTrailer) {
    // Force clean trailer engine / fuel states
    if (eng) {
      eng.radiatorPunctured = false;
      eng.oilPunctured = false;
      eng.engineRunning = false;
      eng.engineKnocking = false;
      eng.engineStalled = false;
      eng.overheatingSteam = false;
      eng.oilPressure = 0;
      eng.starterWorking = false;
      eng.isSeized = false;
      eng.transmissionJammed = false;
      eng.hoodOpen = false;
      eng.hoodOpenProgress = 0;
      eng.hoodAnimPhase = 0;
    }
    if (fuel) {
      fuel.tankPunctured = false;
      fuel.fuelRailBroken = false;
      fuel.tankLevel = 0;
      fuel.tankCapacity = 0;
    }
    if (dmg) {
      dmg.hoodBuckled = false;
      dmg.engineSmoking = false;
      dmg.underHoodSmolder = false;
      dmg.underHoodSteam = 'none';
      dmg.underHoodSmoke = 'none';
      dmg.engineFire = false;
      dmg.fuelTankFire = false;
      dmg.cabinFire = false;
    }
  }

  // 4. Scrapes & Paint Scuffs
  if (scrapeSpeed > 20 || impactSpeed > 25) {
    if (dmg.scratches.length < 14) {
      dmg.scratches.push({
        x: Math.max(-halfL + 2, Math.min(halfL - 2, localX)),
        y: Math.max(-halfW + 1, Math.min(halfW - 1, localY)),
        length: 4 + Math.random() * 10,
        angle: (Math.random() - 0.5) * 0.5,
        depth: Math.min(1.0, (impactSpeed + scrapeSpeed) / 100)
      });
    }
  }

  // 5. Volumetric Glass Shrapnel & Body Part Detachment on High-Speed Crash
  if (!world.detachedParts) world.detachedParts = [];

  // Emit comprehensive BeamNG-grade crash particles (directional sparks, safety glass nuggets, lens fragments, paint flakes, plastic clips, road dust)
  const hasWindshieldCrack = !!dmg.windshieldCracked;
  const hasHeadlightBreak = !!(dmg.leftHeadlightBroken || dmg.rightHeadlightBroken);
  const hasTaillightBreak = !!(dmg.leftTaillightBroken || dmg.rightTaillightBroken);
  const hasRadiatorPuncture = !!eng.radiatorPunctured;

  emitBeamNGCrashParticles(world, {
    contactX,
    contactY,
    normalX: surfOutNx,
    normalY: surfOutNy,
    impactSpeed,
    scrapeSpeed,
    vehicleA: car,
    hasWindshieldCrack,
    hasHeadlightBreak,
    hasTaillightBreak,
    hasRadiatorPuncture,
    // Бетонная крошка — только от узких жёстких препятствий (столб, стена,
    // проп, отбойник — все они передают isNarrowImpact=true). Масса удара
    // для этого НЕ используется: «встречка» с грузовиком (mass>10000) или
    // царапание рейки отбойника не должны ронять бетонные сколы.
    isConcrete: effContactWidth < Math.min(25, car.width * 0.40)
  });

  // Physical Detachable Body Parts (driven strictly by soft-body crumple/latch failure)
  if (impactSpeed > 32 || severity > 0.50) {
    // Hood detachment
    if (dmg.frontCrumple > 7.5 && !dmg.hoodDetached) {
      dmg.hoodDetached = true;
      dmg.hoodBuckled = true;
      world.detachedParts.push({
        id: 'hood_' + car.id + '_' + Date.now(),
        vehicleId: car.id,
        partType: 'hood',
        color: car.color,
        x: car.x + cosA * (halfL * 0.3),
        y: car.y + sinA * (halfL * 0.3),
        vx: car.vx * 0.5 + cosA * (60 + impactSpeed * 0.8) + (Math.random() - 0.5) * 40,
        vy: car.vy * 0.5 + sinA * (60 + impactSpeed * 0.8) + (Math.random() - 0.5) * 40,
        angle: car.angle + (Math.random() - 0.5) * 0.6,
        angularVelocity: (Math.random() - 0.5) * 12.0,
        length: halfL * 0.75,
        width: halfW * 1.6,
        life: 0,
        maxLife: 240,
        strain: severity
      });
    }

    // Front Bumper detachment
    if (dmg.frontCrumple > 6.5 && !dmg.frontBumperDetached) {
      dmg.frontBumperDetached = true;
      world.detachedParts.push({
        id: 'bumper_f_' + car.id + '_' + Date.now(),
        vehicleId: car.id,
        partType: 'bumper_front',
        color: car.color,
        x: car.x + cosA * (halfL * 0.9),
        y: car.y + sinA * (halfL * 0.9),
        vx: car.vx * 0.4 + cosA * (50 + impactSpeed * 0.6) + (Math.random() - 0.5) * 30,
        vy: car.vy * 0.4 + sinA * (50 + impactSpeed * 0.6) + (Math.random() - 0.5) * 30,
        angle: car.angle + (Math.random() - 0.5) * 0.8,
        angularVelocity: (Math.random() - 0.5) * 15.0,
        length: 6,
        width: halfW * 2.1,
        life: 0,
        maxLife: 240,
        strain: severity
      });
    }

    // Rear Bumper detachment
    if (dmg.rearCrumple > 5.5 && !dmg.rearBumperDetached) {
      dmg.rearBumperDetached = true;
      world.detachedParts.push({
        id: 'bumper_r_' + car.id + '_' + Date.now(),
        vehicleId: car.id,
        partType: 'bumper_rear',
        color: car.color,
        x: car.x - cosA * (halfL * 0.9),
        y: car.y - sinA * (halfL * 0.9),
        vx: car.vx * 0.4 - cosA * (50 + impactSpeed * 0.6) + (Math.random() - 0.5) * 30,
        vy: car.vy * 0.4 - sinA * (50 + impactSpeed * 0.6) + (Math.random() - 0.5) * 30,
        angle: car.angle + (Math.random() - 0.5) * 0.8,
        angularVelocity: (Math.random() - 0.5) * 15.0,
        length: 6,
        width: halfW * 2.1,
        life: 0,
        maxLife: 240,
        strain: severity
      });
    }

    // Left Door detachment (порог ≈ 0.58 м вмятины двери — дверь срывает с петель)
    if (dmg.leftDent > 5.5 && !dmg.leftDoorDetached) {
      dmg.leftDoorDetached = true;
      world.detachedParts.push({
        id: 'door_l_' + car.id + '_' + Date.now(),
        vehicleId: car.id,
        partType: 'door_left',
        color: car.color,
        x: car.x - sinA * (halfW * 0.8),
        y: car.y + cosA * (halfW * 0.8),
        vx: car.vx * 0.4 - sinA * (40 + impactSpeed * 0.5) + (Math.random() - 0.5) * 25,
        vy: car.vy * 0.4 + cosA * (40 + impactSpeed * 0.5) + (Math.random() - 0.5) * 25,
        angle: car.angle + (Math.random() - 0.5) * 0.9,
        angularVelocity: (Math.random() - 0.5) * 10.0,
        length: halfL * 0.6,
        width: 5,
        life: 0,
        maxLife: 240,
        strain: severity
      });
    }

    // Right Door detachment (порог ≈ 0.58 м вмятины двери — дверь срывает с петель)
    if (dmg.rightDent > 5.5 && !dmg.rightDoorDetached) {
      dmg.rightDoorDetached = true;
      world.detachedParts.push({
        id: 'door_r_' + car.id + '_' + Date.now(),
        vehicleId: car.id,
        partType: 'door_right',
        color: car.color,
        x: car.x + sinA * (halfW * 0.8),
        y: car.y - cosA * (halfW * 0.8),
        vx: car.vx * 0.4 + sinA * (40 + impactSpeed * 0.5) + (Math.random() - 0.5) * 25,
        vy: car.vy * 0.4 - cosA * (40 + impactSpeed * 0.5) + (Math.random() - 0.5) * 25,
        angle: car.angle + (Math.random() - 0.5) * 0.9,
        angularVelocity: (Math.random() - 0.5) * 10.0,
        length: halfL * 0.6,
        width: 5,
        life: 0,
        maxLife: 240,
        strain: severity
      });
    }
  }

  // 6. Camera Micro-Freeze & Directional Impact Shockwave
  if (impactSpeed > 28 && (car.isPlayerControlled || (world as any)._lastPlayer?.currentVehicleId === car.id)) {
    world.impactFreezeTimer = Math.min(0.045, 0.016 + impactSpeed * 0.0002);
    if ((world as any).camera) {
      const cam = (world as any).camera;
      cam.shakeTimer = Math.min(0.85, 0.30 + impactSpeed * 0.005);
      cam.shakeIntensity = Math.min(22.0, 5.0 + impactSpeed * 0.14);
      cam.shakeVx = -cosA * Math.min(35.0, impactSpeed * 0.28);
      cam.shakeVy = -sinA * Math.min(35.0, impactSpeed * 0.28);
    }
  }

  // Set NPC emergency hazard lights & stop state if vehicle was disabled or crashed
  if (!car.isPlayerControlled && isVehicleDisabledOrCrashed(car)) {
    car.turnSignal = 'hazard';
    car.brakeLightsOn = true;
    car.targetSpeed = 0;
    car.idmAcceleration = 0;
    if (Math.hypot(car.vx || 0, car.vy || 0) < 0.5) {
      car.speed = 0;
      car.angularVelocity = 0;
      car.steerAngle = 0;
      car.vx = 0;
      car.vy = 0;
    }
    car.aiState = 'stopping_obstacle';
    if (car.engineState) {
      car.engineState.engineRunning = false;
      car.engineState.engineRPM = 0;
    }
  }
}

// --- MODULAR VEHICLE ANCHORS & FLUID STAINS ---
export interface WorldAnchor {
  x: number;
  y: number;
}

export function getVehicleAnchor(
  car: Vehicle, 
  type: 'radiator'| 'oil'| 'fuel'| 'fuel_left'| 'fuel_right'| 'exhaust'): WorldAnchor {
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const L = car.length;
  const W = car.width;
  const carType = car.type || 'sedan';
  
  let f = 0; // localForward
  let r = 0; // localRight
  
  const isTruck = carType.startsWith('truck_') || carType === 'pickup_heavy'|| carType === 'delivery_truck';
  const isTractor = carType.startsWith('tractor_');
  const isBike = carType.startsWith('moto_') || carType.startsWith('moped_');
  const isFrontEngineBus = carType === 'bus';
  const isRearEngineBus = carType === 'bus_minibus';

  if (type === 'radiator') {
    if (isRearEngineBus) {
      f = -0.45 * L;
      r = 0;
    } else if (isFrontEngineBus) {
      f = 0.47 * L;
      r = 0;
    } else if (isTruck || isTractor) {
      f = 0.42 * L;
      r = 0;
    } else {
      f = 0.48 * L;
      r = 0;
    }
  } else if (type === 'oil') {
    if (isRearEngineBus) {
      f = -0.45 * L;
      r = 0;
    } else if (isFrontEngineBus) {
      f = 0.36 * L;
      r = 0;
    } else if (isTruck || isTractor) {
      f = 0.30 * L;
      r = 0;
    } else {
      f = 0.30 * L;
      r = 0;
    }
  } else if (type === 'fuel'|| type === 'fuel_left'|| type === 'fuel_right') {
    if (isTruck) {
      f = 0.05 * L;
      r = type === 'fuel_left'? -0.48 * W : (type === 'fuel_right'? 0.48 * W : (Math.random() < 0.5 ? -0.48 * W : 0.48 * W));
    } else if (isFrontEngineBus) {
      f = -0.05 * L;
      r = -0.48 * W;
    } else if (isTractor) {
      f = -0.42 * L;
      r = 0.28 * W;
    } else if (isBike) {
      f = 0.08 * L;
      r = 0;
    } else if (isRearEngineBus) {
      f = -0.15 * L;
      r = 0.48 * W;
    } else {
      f = -0.35 * L;
      r = 0.45 * W;
    }
  } else if (type === 'exhaust') {
    if (carType === 'excavator_ek12') {
      // EK-12: the stack stands on the revolving turret deck, so the smoke follows the slewing angle
      const ta = (car as Vehicle).exTurretAngle ?? 0;
      const cosT = Math.cos(ta);
      const sinT = Math.sin(ta);
      f = EK12_TURRET_LOCAL_X + cosT * EK12_EXHAUST_LOCAL.x - sinT * EK12_EXHAUST_LOCAL.y;
      r = sinT * EK12_EXHAUST_LOCAL.x + cosT * EK12_EXHAUST_LOCAL.y;
    } else if (isTractor) {
      // MTZ Tractor: Vertical hood exhaust stack synchronized with top-down blueprint model
      const tAnch = getTractorLightAnchors(car as Vehicle);
      f = tAnch.exhaustX;
      r = tAnch.exhaustY;
    } else if (isTruck) {
      // All Trucks (KamAZ, ZIL, KrAZ, MAZ, GAZ, Dumpers, Tankers, Mixers, Garbage Trucks): Side exit pipe under chassis frame (выхлоп под рамой в бок)
      f = -0.05 * L;
      r = -0.48 * W;
    } else if (isBike) {
      // Motorcycle / Moped: Right side chrome pipe
      f = -0.35 * L;
      r = 0.38 * W;
    } else if (carType === 'muscle_classic'|| carType === 'muscle'|| carType === 'supercar') {
      // Muscle / Supercar: Side rocker pipe or rear center pipe
      f = carType === 'muscle_classic'? -0.05 * L : -0.50 * L;
      r = carType === 'muscle_classic'? -0.48 * W : 0;
    } else if (isFrontEngineBus) {
      f = -0.49 * L;
      r = -0.34 * W;
    } else if (isRearEngineBus) {
      f = -0.50 * L;
      r = -0.40 * W;
    } else {
      // Standard Passenger Cars
      f = -0.50 * L;
      r = -0.32 * W;
    }
  }

  return {
    x: car.x + cosA * f - sinA * r,
    y: car.y + sinA * f + cosA * r
  };
}

export function addOrGrowFluidStain(
  world: GameWorld, 
  x: number, 
  y: number, 
  type: FluidStainType,
  color?: string
) {
  if (!world.stains) world.stains = [];

  // If water stain, douse any overlapping fire stains immediately
  if (type === 'water' || type === 'washer_fluid' || type === 'milk' || type === 'beer' || type === 'wine' || type === 'coffee_tea' || type === 'sewage') {
    for (const st of world.stains) {
      if (st.onFire) {
        const dx = st.x - x;
        const dy = st.y - y;
        if (dx * dx + dy * dy < (st.radius + 18) * (st.radius + 18)) {
          st.onFire = false;
          st.fireIntensity = 0;
          if (world.particles) {
            world.particles.push({
              x: st.x,
              y: st.y,
              vx: (Math.random() - 0.5) * 16,
              vy: -25 - Math.random() * 20,
              radius: 4 + Math.random() * 4,
              color: '#f8fafc',
              alpha: 0.75,
              life: 0,
              maxLife: 0.65,
              type: 'engine_smoke'});
          }
        }
      }
    }
  }
  
  // Find nearby existing stain of same type to grow - reduced radius from 22 to 10 for continuous track support
  for (const stain of world.stains) {
    if (stain.type === type) {
      const dx = stain.x - x;
      const dy = stain.y - y;
      if (dx * dx + dy * dy < 10 * 10) {
        stain.radius = Math.min(stain.maxRadius, stain.radius + 0.18);
        stain.life = Math.max(0, stain.life - 8); // Refresh lifespan
        stain.alpha = Math.min(0.85, stain.alpha + 0.05);
        if (color && !stain.color) stain.color = color;
        return;
      }
    }
  }

  if (world.stains.length < 600) {
    const startRadius = type === 'water' || type === 'alcohol' ? 2.2 : type === 'blood' ? 4.2 : 2.5;
    const maxRadius = type === 'water' || type === 'alcohol'
      ? (6 + Math.random() * 4)
      : type === 'blood'
        ? (8 + Math.random() * 8)
        : (8 + Math.random() * 12);
    const initAlpha =
      type === 'oil' ? 0.78 :
      type === 'blood' ? 0.82 :
      type === 'milk' || type === 'sewage' || type === 'juice_sauce' ? 0.78 :
      type === 'coolant' || type === 'diesel' || type === 'brake_fluid' || type === 'culinary_oil' || type === 'coffee_tea' || type === 'wine' ? 0.68 :
      type === 'water' || type === 'washer_fluid' || type === 'beer' || type === 'detergent' ? 0.58 :
      type === 'alcohol' ? 0.48 : 0.45;
    const maxLife =
      type === 'alcohol' ? (45 + Math.random() * 20) :
      type === 'water' || type === 'washer_fluid' || type === 'wine' || type === 'beer' ? (60 + Math.random() * 30) :
      (180 + Math.random() * 120);
    const surf = getSurfaceTypeAt(world, x, y).type;

    world.stains.push({
      id: Math.random().toString(36).substring(2, 9),
      x,
      y,
      radius: startRadius,
      maxRadius,
      type,
      alpha: initAlpha,
      life: 0,
      maxLife,
      surfaceType: surf,
      ...(color ? { color } : {})
    });
  }
}

// --- FLUID SPREADING: liquids flatten out into a thin film instead of staying round drops ---
// Film growth slows as the fluid spreads (r grows ~ sqrt(t) like a real thin film) and as the spill ages.
// Real spills: a drop of a few ml covers only a small area. The film grows fast at first, then
// stalls as viscosity and the thinning film hold it back. Caps are kept close to the drop size
// so a small spill stays a puddle instead of covering the street.
const FILM_SPREAD_RATE: Partial<Record<FluidStainType, number>> = {
  alcohol: 1.55,
  washer_fluid: 1.35,
  water: 1.30,
  wine: 1.25,
  beer: 1.22,
  fuel: 1.10,
  coffee_tea: 1.10,
  detergent: 0.95,
  diesel: 0.85,
  milk: 0.85,
  coolant: 0.80,
  sewage: 0.75,
  brake_fluid: 0.72,
  juice_sauce: 0.58,
  blood: 0.55,
  culinary_oil: 0.52,
  oil: 0.45,
};
const FILM_CAP_MULT: Partial<Record<FluidStainType, number>> = {
  alcohol: 1.80,
  fuel: 1.60,
  diesel: 1.50,
  washer_fluid: 1.50,
  coolant: 1.50,
  wine: 1.45,
  detergent: 1.45,
  water: 1.40,
  beer: 1.40,
  coffee_tea: 1.40,
  brake_fluid: 1.40,
  sewage: 1.35,
  milk: 1.35,
  blood: 1.35,
  culinary_oil: 1.35,
  juice_sauce: 1.30,
  oil: 1.30,
};
const FILM_CAP_MAX: Partial<Record<FluidStainType, number>> = {
  alcohol: 36,
  fuel: 34,
  washer_fluid: 32,
  water: 30,
  diesel: 30,
  coolant: 30,
  wine: 28,
  beer: 28,
  coffee_tea: 28,
  detergent: 28,
  sewage: 28,
  milk: 26,
  brake_fluid: 26,
  culinary_oil: 26,
  oil: 26,
  juice_sauce: 24,
  blood: 22,
};

// Viscosity-driven elongation ranges (low-tension fluids stretch & finger; thick sauce/blood/oils stay round)
const FILM_ELONG_BASE: Partial<Record<FluidStainType, [number, number]>> = {
  alcohol: [0.65, 1.25],
  fuel: [0.60, 1.15],
  washer_fluid: [0.50, 0.95],
  water: [0.45, 0.90],
  wine: [0.40, 0.82],
  beer: [0.40, 0.82],
  coffee_tea: [0.42, 0.84],
  diesel: [0.42, 0.85],
  coolant: [0.32, 0.68],
  detergent: [0.30, 0.62],
  sewage: [0.35, 0.72],
  milk: [0.28, 0.58],
  brake_fluid: [0.25, 0.55],
  culinary_oil: [0.14, 0.36],
  oil: [0.12, 0.32],
  blood: [0.10, 0.28],
  juice_sauce: [0.06, 0.22],
};

// Surface-dependent spread rate, max film radius multiplier, and absorption/drying multipliers
const SURFACE_SPREAD_RATE: Record<string, number> = {
  ice: 1.35,
  asphalt: 1.0,
  concrete: 0.95,
  mud: 0.60,
  gravel_road: 0.55,
  snow: 0.52,
  dirt_road: 0.50,
  grass: 0.45,
  sand: 0.42,
};
const SURFACE_CAP_MULT: Record<string, number> = {
  ice: 1.35,
  concrete: 1.08,
  asphalt: 1.0,
  gravel_road: 0.72,
  mud: 0.72,
  snow: 0.72,
  dirt_road: 0.65,
  grass: 0.65,
  sand: 0.60,
};
const SURFACE_DRY_MULT_AQUEOUS: Record<string, number> = {
  sand: 2.6,
  mud: 2.2,
  dirt_road: 2.0,
  gravel_road: 1.8,
  grass: 1.7,
  concrete: 1.25,
  snow: 1.2,
  asphalt: 1.0,
  ice: 0.45,
};
const SURFACE_DRY_MULT_OIL: Record<string, number> = {
  sand: 1.3,
  dirt_road: 1.15,
  gravel_road: 1.1,
  grass: 1.1,
  concrete: 1.05,
  asphalt: 1.0,
  snow: 0.95,
  ice: 0.85,
  mud: 0.75,
};

function getEffectiveStainSurface(st: FluidStain, world?: GameWorld): string {
  if (!st.surfaceType && world) {
    st.surfaceType = getSurfaceTypeAt(world, st.x, st.y).type;
  }
  const base = st.surfaceType || 'asphalt';
  if (world && base !== 'ice' && base !== 'water') {
    const snowCover = world.snowCover ?? 0;
    if (snowCover > 0.35) return 'snow';
  }
  return base;
}

export function updateFluidSpread(st: FluidStain, dt: number, world?: GameWorld) {
  const baseRate = FILM_SPREAD_RATE[st.type];
  if (baseRate === undefined) return; // sand and other granular spills don't flow
  const effSurface = getEffectiveStainSurface(st, world);
  const surfRate = SURFACE_SPREAD_RATE[effSurface] ?? 1.0;
  const surfCap = SURFACE_CAP_MULT[effSurface] ?? 1.0;
  if (st.filmCap === undefined) {
    const base = Math.max(st.maxRadius, 5);
    const cap = (FILM_CAP_MAX[st.type] ?? 28) * surfCap;
    st.filmCap = Math.min(cap, base * (FILM_CAP_MULT[st.type] ?? 1.4) * surfCap * (0.85 + Math.random() * 0.3));
    const [eMin, eMax] = FILM_ELONG_BASE[st.type] ?? [0.35, 0.75];
    const iceRound = effSurface === 'ice' ? 0.55 : 1.0;
    st.spreadElong = (eMin + Math.random() * (eMax - eMin)) * iceRound;
    // On concrete slabs, fluid gently channels along orthogonal slab joints
    if (effSurface === 'concrete' && Math.random() < 0.7) {
      st.spreadAngle = (Math.random() < 0.5 ? 0 : Math.PI * 0.5) + (Math.random() - 0.5) * 0.25;
      st.spreadElong = Math.min(1.35, st.spreadElong * 1.25);
    } else {
      st.spreadAngle = Math.random() * Math.PI * 2;
    }
  }
  if (st.radius >= st.filmCap) return;
  const ageFactor = Math.max(0, 1 - (st.life / Math.max(1, st.maxLife)) * 1.5);
  if (ageFactor <= 0) return;
  // Growth slows strongly as the film widens (rate drops off ~ 1/r^2 near the cap)
  const slowdown = 1 / (1 + st.radius * st.radius * 0.02);
  const growth = (baseRate * surfRate * ageFactor * slowdown * dt);
  st.radius = Math.min(st.filmCap, st.radius + growth);
  // Let later merges grow the film up to its cap too
  if (st.maxRadius < st.filmCap) st.maxRadius = st.filmCap;
}

// --- DYNAMIC REALISTIC EXHAUST SMOKE EMISSION SYSTEM ---
export function emitVehicleExhaust(car: Vehicle, dt: number, world: GameWorld) {
  if (world.cleanMode) return;
  const eng = car.engineState;
  if (!eng || !eng.engineRunning) return;

  const fuel = car.fuelSystem;
  const carType = car.type as string;
  const fuelTypeStr = (fuel?.fuelType || car.requiredFuel || 'ai92') as string;

  // Electric vehicles produce zero exhaust smoke
  if (fuelTypeStr === 'electric'|| carType === 'electric_sedan'|| carType === 'electric_suv') {
    return;
  }

  // Distance culling optimization: skip offscreen vehicles far from active player
  const activePlayer = (world as any)._lastPlayer;
  if (activePlayer && !car.isPlayerControlled) {
    const dx = car.x - activePlayer.x;
    const dy = car.y - activePlayer.y;
    if (dx * dx + dy * dy > 1960000) return; // 1400^2 px
  }

  const isTractor = carType.startsWith('tractor_') || carType === 'tractor';
  const isExcavator = carType === 'excavator_ek12';
  const hasTopStack = isTractor || isExcavator;
  const isTruck = carType.startsWith('truck_') ||
    carType === 'pickup_heavy'|| carType === 'delivery_truck' ||
    carType === 'gazelle_old' || carType === 'gazelle_business';

  const isOldHeavyTruck = carType === 'truck_zil_dump'||
    carType === 'truck_semi'|| carType === 'truck_flatbed'|| carType === 'truck_water';

  const durability = (car as any).durability ?? 100;
  const engineHealth = eng.engineHealth ?? 100;

  const isOldCar = carType === 'sedan_classic'|| carType === 'coupe_old'|| carType === 'pickup_old'||
    carType === 'muscle_classic'|| durability < 65 || engineHealth < 70;

  const isDiesel = fuelTypeStr === 'diesel'|| hasTopStack || (isOldHeavyTruck && carType !== 'truck_zil_dump') || carType === 'pickup_heavy'|| carType === 'delivery_truck'|| carType === 'van_camper';
  const isSports = carType === 'supercar'|| carType === 'sports'|| carType === 'moto_sport';

  const throttle = (car as any)._lastThrottle ?? 0.0;
  const rpm = eng.engineRPM || 800;
  const temp = eng.temperature ?? 85;
  const oilLevel = eng.oilLevel ?? 100;

  // 1. Calculate Emission Frequency Chance (per frame)
  // Balanced emission rate: modern cars produce subtle wisps; diesels/tractors produce rhythmic gas puffs
  let emissionChance = 0.035; // Base chance per frame at idle for standard modern warm car
  if (isOldHeavyTruck) emissionChance = 0.12;
  else if (hasTopStack) emissionChance = 0.10; // Rhythmic diesel idle chug
  else if (isOldCar) emissionChance = 0.065;
  else if (isDiesel) emissionChance = 0.055;
  else if (isSports) emissionChance = 0.025;

  // Moderate boost under throttle and engine load
  emissionChance *= (1.0 + throttle * 1.6 + (rpm / 3800) * 0.8);

  // Cold engine steam / condensation
  if (temp < 45) emissionChance *= 1.4;

  // Burning oil / damaged engine
  if (engineHealth < 40 || oilLevel < 20) emissionChance *= 1.5;
  if (durability < 45) emissionChance *= 1.25;

  // Hard safety clamp to prevent particle flooding and lag
  emissionChance = Math.min(0.28, emissionChance);

  if (Math.random() > emissionChance * dt * 60) return;

  // 2. Obtain Exact Exhaust Pipe Anchor
  const exhaustAnchor = getVehicleAnchor(car, 'exhaust');
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);

  // 3. Obtain Atmospheric State & Thermodynamic Properties
  const atmo = getAtmosphereState(world, world.timeHour);
  const outsideTemp = atmo.outsideTemp;
  const cond = atmo.condensationFactor;
  const isCold = atmo.isCold;
  const isFreezing = atmo.isFreezing;

  // Determine Smoke Color, Initial Size, Lifetime & Initial Gas Opacity
  let smokeColor = '#94a3b8';
  let initialRadius = 1.8 + Math.random() * 0.8;
  let maxLife = 0.50 + Math.random() * 0.30;
  let initialAlpha = 0.32 + throttle * 0.20;
  let isSteamPlume = false;
  let exhaustGasTemp = Math.max(55, temp * 0.85 + throttle * 35);
  let buoyancyForce = hasTopStack ? 26 : (isCold ? 14 : 6);
  let expansionBloomRate = 8.5;

  const isLpgActive = car.hasGBO && fuel && fuel.gboActive !== false && (fuel.gboLevel === undefined || fuel.gboLevel > 0) && temp >= 40;

  if (isLpgActive) {
    isSteamPlume = true;
    exhaustGasTemp = 80;
    if (outsideTemp > 16.0) {
      // Warm / summer: virtually invisible clean water vapor & heat shimmer
      smokeColor = '#ffffff';
      initialAlpha = 0.015 + Math.random() * 0.012;
      maxLife = 0.24 + Math.random() * 0.14;
      initialRadius = 1.2 + Math.random() * 0.4;
      expansionBloomRate = 4.2;
    } else {
      // Cool / winter / autumn: crisp white steam condensation
      smokeColor = outsideTemp < 4 ? '#ffffff' : '#f8fafc';
      initialAlpha = 0.45 + cond * 0.22 + throttle * 0.08;
      maxLife = 0.70 + cond * 0.45 + Math.random() * 0.25;
      initialRadius = 2.0 + cond * 0.7 + Math.random() * 0.6;
      expansionBloomRate = 6.5;

      // Condensed water droplets dripping from low tailpipe onto asphalt
      if (!hasTopStack && Math.random() < (0.18 + cond * 0.25) * dt * 60) {
        if (Math.abs(car.speed) < 2.0 && Math.random() < 0.12) {
          addOrGrowFluidStain(world, exhaustAnchor.x, exhaustAnchor.y, 'water');
        }
      }
    }
  } else if (temp < 42) {
    // Cold Engine Vapor: visible condensate steam plume until engine warms up
    isSteamPlume = true;
    exhaustGasTemp = 50;
    smokeColor = isFreezing ? '#ffffff' : (outsideTemp < 8 ? '#f8fafc' : '#e2e8f0');
    initialAlpha = 0.48 + cond * 0.20 + Math.random() * 0.08;
    maxLife = 0.68 + cond * 0.42 + Math.random() * 0.22;
    initialRadius = 2.0 + cond * 0.65 + Math.random() * 0.6;
    expansionBloomRate = 6.5;

    // Cold engine drops water condensate from low tailpipe
    if (!hasTopStack && Math.random() < 0.15 * dt * 60 && Math.abs(car.speed) < 2.5) {
      addOrGrowFluidStain(world, exhaustAnchor.x, exhaustAnchor.y, 'water');
    }
  } else if (engineHealth < 40 || oilLevel < 20) {
    // Burning Oil Smoke: thick pungent translucent blue-gray clouds
    smokeColor = '#64748b';
    initialAlpha = 0.62 + Math.random() * 0.14;
    maxLife = 0.85 + cond * 0.25 + Math.random() * 0.30;
    initialRadius = 2.4 + cond * 0.45 + Math.random() * 0.8;
    expansionBloomRate = 7.5;
  } else if (isOldHeavyTruck) {
    // Old Heavy Truck: Dark slate indigo / soot diesel clouds
    const blueSootColors = isCold 
      ? ['#263346', '#334155', '#475569'] // Lightened by water vapor condensation in cold air
      : ['#1a2230', '#222b3d', '#151d2a'];
    smokeColor = blueSootColors[Math.floor(Math.random() * blueSootColors.length)];
    initialAlpha = 0.68 + Math.min(0.14, throttle * 0.14) + (isCold ? 0.06 : 0);
    maxLife = 0.85 + cond * 0.35 + Math.random() * 0.30;
    initialRadius = 2.5 + cond * 0.7 + Math.random() * 0.8;
    expansionBloomRate = 7.5;
    exhaustGasTemp = 120;
    buoyancyForce = 22;
  } else if (hasTopStack) {
    // Tractor MTZ & Excavator EK-12 (MMZ D-245): Dark charcoal diesel soot puffs rising from vertical top stack
    const tractorColors = isCold 
      ? ['#1e293b', '#334155', '#475569'] 
      : ['#0f172a', '#1e293b', '#111827'];
    smokeColor = tractorColors[Math.floor(Math.random() * tractorColors.length)];
    initialAlpha = 0.72 + Math.min(0.12, throttle * 0.12) + (isCold ? 0.06 : 0);
    maxLife = 0.80 + cond * 0.35 + Math.random() * 0.28;
    initialRadius = 2.3 + cond * 0.7 + Math.random() * 0.7;
    expansionBloomRate = 8.0;
    exhaustGasTemp = 125;
    buoyancyForce = 28;
  } else if (isOldCar) {
    // Old classic car: gray-blue or brownish-gray exhaust with prominent steam in cold
    const oldCarColors = isCold
      ? ['#94a3b8', '#cbd5e1', '#e2e8f0']
      : ['#475569', '#52525b', '#3f3f46'];
    smokeColor = oldCarColors[Math.floor(Math.random() * oldCarColors.length)];
    initialAlpha = 0.44 + Math.min(0.20, throttle * 0.18) + cond * 0.16;
    maxLife = 0.55 + cond * 0.35 + Math.random() * 0.22;
    initialRadius = 1.9 + cond * 0.6 + Math.random() * 0.6;
    expansionBloomRate = 6.0;
    isSteamPlume = isCold;
  } else if (isDiesel) {
    // Standard Diesel
    smokeColor = isCold ? '#64748b' : '#334155';
    initialAlpha = 0.48 + throttle * 0.20 + (isCold ? 0.14 : 0);
    maxLife = 0.60 + cond * 0.32 + Math.random() * 0.22;
    initialRadius = 2.0 + cond * 0.6 + Math.random() * 0.6;
    expansionBloomRate = 6.2;
  } else {
    // Modern Standard Warm Petrol Engine:
    if (outsideTemp >= 18.0) {
      // Warm dry day: almost completely invisible clean hot gas shimmer
      smokeColor = '#cbd5e1';
      initialAlpha = 0.03 + throttle * 0.08;
      maxLife = 0.26 + Math.random() * 0.14;
      initialRadius = 1.4 + Math.random() * 0.5;
      expansionBloomRate = 4.5;
      isSteamPlume = false;
    } else if (outsideTemp >= 11.0) {
      // Cool day: mild light grey-white condensate puffs
      smokeColor = '#e2e8f0';
      initialAlpha = 0.20 + throttle * 0.14 + cond * 0.14;
      maxLife = 0.45 + cond * 0.24 + Math.random() * 0.18;
      initialRadius = 1.7 + cond * 0.45 + Math.random() * 0.5;
      expansionBloomRate = 5.4;
      isSteamPlume = true;
    } else {
      // Cold day (< 11°C): visible white winter steam condensation plume (realistic ~1.5-3.5m length)
      smokeColor = isFreezing ? '#ffffff' : '#f8fafc';
      initialAlpha = 0.45 + throttle * 0.16 + cond * 0.18;
      maxLife = 0.65 + cond * 0.40 + Math.random() * 0.25;
      initialRadius = 2.0 + cond * 0.65 + Math.random() * 0.6;
      expansionBloomRate = 6.5;
      isSteamPlume = true;

      // Occasional water condensate droplets from tailpipe in cold weather
      if (Math.random() < (0.12 + cond * 0.15) * dt * 60 && Math.abs(car.speed) < 2.0) {
        addOrGrowFluidStain(world, exhaustAnchor.x, exhaustAnchor.y, 'water');
      }
    }
  }

  // 4. Physics: Ejection Velocity & Placement (Above Hood vs Under Chassis)
  let pVx = 0;
  let pVy = 0;

  if (hasTopStack) {
    // VERTICAL TOP-STACK EXHAUST PHYSICS (ABOVE HOOD / TURRET ROOF — TRACTORS & EK-12 EXCAVATOR)
    // Vertical pipe shoots gases UPWARDS into 3D airspace (-y is up); excavator uses rotating turret orientation
    const stackAngle = isExcavator ? (car.angle + (car.exTurretAngle ?? 0)) : car.angle;
    const stackCos = Math.cos(stackAngle);
    const stackSin = Math.sin(stackAngle);
    const ejectUpward = 24 + throttle * 30 + Math.random() * 12;
    const ejectBack = -stackCos * (6 + throttle * 10) + (Math.random() * 8 - 4);
    const ejectSide = -stackSin * (6 + throttle * 10) + (Math.random() * 8 - 4);

    pVx = car.vx * 0.25 + ejectBack;
    pVy = car.vy * 0.25 + ejectSide - ejectUpward;
  } else if (isTruck || isOldHeavyTruck) {
    // ALL TRUCKS SIDE EXHAUST UNDER CHASSIS FRAME (ВЫХЛОП ПОД РАМОЙ В БОК)
    // Ejected outwards to the side from under the chassis frame and trailing low along asphalt
    const normX = -sinA;
    const normY = cosA;
    const sideSign = -1; // Right side under chassis frame

    const sideSpeed = 14 + throttle * 22 + Math.random() * 6;
    const backSpeed = 10 + throttle * 18 + Math.random() * 5;

    const ejectSideX = (sideSign * normX) * sideSpeed;
    const ejectSideY = (sideSign * normY) * sideSpeed;
    const ejectBackX = -cosA * backSpeed;
    const ejectBackY = -sinA * backSpeed;

    pVx = car.vx * 0.2 + ejectSideX + ejectBackX;
    pVy = car.vy * 0.2 + ejectSideY + ejectBackY;
  } else {
    // PASSENGER CAR / LIGHT BUS PHYSICS (UNDER REAR BUMPER / GROUND LEVEL)
    // Pipe exits under rear bumper near asphalt surface
    const ejectBack = -cosA * (18 + throttle * 32) + (Math.random() * 12 - 6);
    const ejectSide = -sinA * (18 + throttle * 32) + (Math.random() * 12 - 6);

    pVx = car.vx * 0.2 + ejectBack;
    pVy = car.vy * 0.2 + ejectSide;
  }

  // Atmospheric wind bias at moment of ejection
  pVx += atmo.wind.vx * 0.16;
  pVy += atmo.wind.vy * 0.16;

  world.particles.push({
    x: exhaustAnchor.x + (Math.random() * 2 - 1),
    y: exhaustAnchor.y + (Math.random() * 2 - 1),
    vx: pVx,
    vy: pVy,
    radius: initialRadius,
    color: smokeColor,
    alpha: initialAlpha,
    initialAlpha: initialAlpha,
    life: 0,
    maxLife: maxLife,
    type: 'exhaust',
    underVehicle: !hasTopStack,
    isSteam: isSteamPlume,
    tempC: exhaustGasTemp,
    buoyancy: buoyancyForce,
    expansionRate: expansionBloomRate
  });
}

// --- MODULAR VEHICLE TICK SYSTEMS (ENGINE, COOLING, OIL, FUEL, SUSPENSION) ---
function updateVehicleFluidStorageSystem(
  car: Vehicle,
  dt: number,
  world: GameWorld,
  cosA: number,
  sinA: number,
  dmg: NonNullable<Vehicle['damage']>
) {
  const mightHaveTank =
    !!car.fluidTank ||
    !!car.truckBodyType ||
    car.type === 'trailer_barrel' ||
    car.type === 'trailer_vacuum' ||
    car.type === 'truck_water' ||
    car.bodyId === 'body_tanker_fuel' ||
    car.bodyId === 'body_tanker_water' ||
    car.type === 'trailer_semi_tanker';
  if (!mightHaveTank) return;

  ensureVehicleFluidTank(car);
  if (!car.fluidTank || car.fluidTank.capacity <= 0) return;

  const fTank = car.fluidTank;

  // Check severe structural damage, crumple, or fire rupture
  const isTankHeavilyDamaged =
    dmg.rearCrumple > 3.5 ||
    dmg.leftDent > 2.0 ||
    dmg.rightDent > 2.0 ||
    dmg.frontLeftDent > 2.8 ||
    dmg.frontRightDent > 2.8 ||
    dmg.rearLeftDent > 2.8 ||
    dmg.rearRightDent > 2.8 ||
    !!dmg.fuelTankFire ||
    !!dmg.cabinFire ||
    !!dmg.engineFire;

  if (isTankHeavilyDamaged && !fTank.isPunctured) {
    fTank.isPunctured = true;
  }

  const halfL = car.length / 2;
  const rearOffset = car.type === 'trailer_barrel' || car.type === 'trailer_vacuum' ? -halfL * 0.75 : -halfL * 0.65;
  const tankAnchor = {
    x: car.x + cosA * rearOffset,
    y: car.y + sinA * rearOffset,
  };

  const targetStainType = liquidTypeToStainType(fTank.liquidType);

  const spawnCisternStain = (wx: number, wy: number, isMajorSpill: boolean) => {
    const stainRadius = isMajorSpill ? 3.8 + Math.random() * 2.2 : 1.6 + Math.random() * 1.2;
    const stainMaxRadius = isMajorSpill ? 12 + Math.random() * 4 : 5.5 + Math.random() * 2.5;
    const stainAlpha =
      targetStainType === 'oil'
        ? 0.8
        : targetStainType === 'coolant'
        ? 0.7
        : targetStainType === 'water'
        ? 0.6
        : 0.65;

    let merged = false;
    for (const st of world.stains) {
      if (st.type === targetStainType) {
        const dx = st.x - wx;
        const dy = st.y - wy;
        const mergeDist = isMajorSpill ? 14 : 7;
        if (dx * dx + dy * dy < mergeDist * mergeDist) {
          st.radius = Math.min(st.maxRadius, st.radius + (isMajorSpill ? 0.35 : 0.15));
          st.maxRadius = Math.max(st.maxRadius, stainMaxRadius);
          st.life = Math.max(0, st.life - 10);
          st.alpha = Math.min(0.85, st.alpha + 0.05);
          merged = true;
          break;
        }
      }
    }

    if (!merged && world.stains.length < 600) {
      world.stains.push({
        id: `tank_stain_${Date.now()}_${Math.random()}`,
        x: wx,
        y: wy,
        radius: stainRadius,
        maxRadius: stainMaxRadius,
        type: targetStainType,
        alpha: stainAlpha,
        life: 0,
        maxLife: targetStainType === 'water' ? 60 + Math.random() * 30 : 200 + Math.random() * 100,
        onFire: false,
        fireIntensity: 0,
      });
    }

    // If water is spilled, douse overlapping ground fire!
    if (targetStainType === 'water' || targetStainType === 'sewage') {
      for (const st of world.stains) {
        if (st.onFire) {
          const dx = st.x - wx;
          const dy = st.y - wy;
          if (dx * dx + dy * dy < 28 * 28) {
            st.onFire = false;
            st.fireIntensity = 0;
            if (world.particles) {
              world.particles.push({
                x: st.x,
                y: st.y,
                vx: (Math.random() - 0.5) * 16,
                vy: -25 - Math.random() * 20,
                radius: 4 + Math.random() * 4,
                color: '#f8fafc',
                alpha: 0.75,
                life: 0,
                maxLife: 0.65,
                type: 'engine_smoke',
              });
            }
          }
        }
      }
    }

    // Droplet particles
    if (isMajorSpill && world.particles && Math.random() < 0.3) {
      const pColor =
        targetStainType === 'water'
          ? Math.random() < 0.6
            ? '#38bdf8'
            : '#e0f2fe'
          : targetStainType === 'sewage'
          ? Math.random() < 0.6
            ? '#5c6b32'
            : '#3f4d22'
          : targetStainType === 'fuel'
          ? Math.random() < 0.7
            ? '#f59e0b'
            : '#ca8a04'
          : targetStainType === 'oil'
          ? '#0f172a'
          : '#22c55e';
      world.particles.push({
        x: wx,
        y: wy,
        vx: (Math.random() - 0.5) * 30,
        vy: (Math.random() - 0.5) * 30,
        radius: 1.5 + Math.random() * 1.4,
        color: pColor,
        alpha: 0.85,
        life: 0,
        maxLife: 0.32,
        type: 'debris',
        debrisSubtype: 'liquid_drop',
      });
    }
  };

  // 0. Vacuum / Compressor Pressure Simulation & SPU Float Cutoff Valve (КО-503В, КО-505А, КО-560, МЖТ)
  let isVacuumPumpRunning = false;
  if (fTank.isVacuumTank) {
    let powerCar = car;
    if (car.type === 'trailer_vacuum' && car.towedById && world.vehicles) {
      const towing = world.vehicles.find((v) => v.id === car.towedById);
      if (towing) powerCar = towing;
    }
    const isEngRun = !!powerCar.engineState?.engineRunning;
    const ptoEngaged =
      car.type === 'trailer_vacuum' ? isPtoOn(car) || isPtoOn(powerCar) : isPtoOn(car);
    isVacuumPumpRunning = isEngRun && ptoEngaged;
    const rpm = isEngRun ? powerCar.engineState?.engineRPM || 800 : 0;
    const rpmFactor = 0.75 + Math.min(1.0, Math.max(0, (rpm - 750) / 1850)) * 0.55;

    // SPU float cutoff valve closes air suction line when cistern is 100% full to protect rotary-vane pump
    if ((fTank.currentVolume ?? 0) >= fTank.capacity - 0.5) {
      fTank.spuCutoffActive = true;
    } else if ((fTank.currentVolume ?? 0) < fTank.capacity - 5) {
      fTank.spuCutoffActive = false;
    }

    const mode = fTank.vacuumPumpMode ?? 'suction';
    let curBar = fTank.vacuumPressureBar ?? 0;

    // Switching 4-way valve to 'discharge' vents any negative vacuum immediately
    if (mode === 'discharge' && curBar < 0) {
      curBar = 0;
      fTank.vacuumPressureBar = 0;
    }

    if (fTank.isPunctured || fTank.rearDoorOpen) {
      fTank.vacuumPressureBar = 0;
      if (fTank.rearDoorOpen) fTank.spuCutoffActive = false;
    } else if (isVacuumPumpRunning) {
      if (mode === 'suction') {
        const openAirLeak = fTank.drainValveOpen && !fTank.isWaterHoseDeployed;
        const targetVac = fTank.spuCutoffActive
          ? -0.85
          : openAirLeak
          ? -0.18
          : fTank.drainValveOpen
          ? -0.76
          : -0.84;
        const buildRate = (openAirLeak ? 0.18 : 0.38) * rpmFactor;
        if (curBar > targetVac) {
          fTank.vacuumPressureBar = Math.max(targetVac, curBar - buildRate * dt);
        } else {
          fTank.vacuumPressureBar = Math.min(targetVac, curBar + 0.15 * dt);
        }
      } else {
        // 'discharge': compressor builds overpressure inside cistern
        const targetPress = fTank.drainValveOpen ? 0.95 : 1.45;
        const buildRate = 0.48 * rpmFactor;
        if (curBar < targetPress) {
          fTank.vacuumPressureBar = Math.min(targetPress, curBar + buildRate * dt);
        } else {
          fTank.vacuumPressureBar = Math.max(targetPress, curBar - 0.2 * dt);
        }
      }
    } else {
      // Pump off: hermetic cistern holds stored vacuum well so the player can walk with the hose to a puddle!
      const openUnplugged = fTank.drainValveOpen && !fTank.isWaterHoseDeployed;
      const bleedRate = openUnplugged ? 0.10 : fTank.drainValveOpen ? 0.012 : 0.003;
      if (Math.abs(curBar) <= bleedRate * dt) {
        fTank.vacuumPressureBar = 0;
      } else {
        fTank.vacuumPressureBar = curBar - Math.sign(curBar) * bleedRate * dt;
      }
    }
  }

  // A. Puncture / High-speed rupture leak
  if (fTank.isPunctured && fTank.currentVolume > 0) {
    const pRate = fTank.punctureRatePerSec || 16.0; // L/s
    const drained = Math.min(fTank.currentVolume, pRate * dt);
    fTank.currentVolume = Math.max(0, fTank.currentVolume - drained);
    fTank.currentAmount = fTank.currentVolume;

    const last = fTank._lastLeakAnchor;
    if (last) {
      const dx = tankAnchor.x - last.x;
      const dy = tankAnchor.y - last.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 10) {
        const steps = Math.min(10, Math.ceil(dist / 14));
        for (let s = 1; s <= steps; s++) {
          const t = s / steps;
          spawnCisternStain(
            last.x + dx * t + (Math.random() * 4 - 2),
            last.y + dy * t + (Math.random() * 4 - 2),
            true
          );
        }
      } else {
        spawnCisternStain(
          tankAnchor.x + (Math.random() * 6 - 3),
          tankAnchor.y + (Math.random() * 6 - 3),
          true
        );
      }
    } else {
      spawnCisternStain(tankAnchor.x, tankAnchor.y, true);
    }
    fTank._lastLeakAnchor = { x: tankAnchor.x, y: tankAnchor.y };
  }
  // B1. КО-505А Hydraulically Opened Full-Bore Rear Dish Door (Залповый сброс густого ила через открытое заднее днище)
  else if (fTank.rearDoorOpen && fTank.currentVolume > 0) {
    const dumpRate = 42.0; // 42 L/s rapid full-bore sludge discharge
    const drained = Math.min(fTank.currentVolume, dumpRate * dt);
    fTank.currentVolume = Math.max(0, fTank.currentVolume - drained);
    fTank.currentAmount = fTank.currentVolume;
    const rearDishPos = {
      x: car.x - cosA * (halfL + 8),
      y: car.y - sinA * (halfL + 8),
    };
    spawnCisternStain(
      rearDishPos.x + (Math.random() * 8 - 4),
      rearDishPos.y + (Math.random() * 8 - 4),
      true
    );
    if (world.particles && world.particles.length < 500) {
      const pAngle = car.angle + Math.PI + (Math.random() - 0.5) * 0.5;
      const pSpeed = 45 + Math.random() * 35;
      world.particles.push({
        x: car.x - cosA * (halfL + 2),
        y: car.y - sinA * (halfL + 2),
        vx: Math.cos(pAngle) * pSpeed + car.vx * 0.2,
        vy: Math.sin(pAngle) * pSpeed + car.vy * 0.2,
        radius: 2.6 + Math.random() * 1.8,
        color: targetStainType === 'water' ? '#38bdf8' : '#5c6b32',
        alpha: 0.88,
        life: 0,
        maxLife: 0.24,
        type: 'water_spray',
      });
    }
    fTank._lastLeakAnchor = rearDishPos;
  }
  // B2. Manual Slide Gate / Drain Valve opened (Only discharges from rear tap if hose is NOT deployed!)
  else if (fTank.drainValveOpen && !(fTank.isVacuumTank && fTank.isWaterHoseDeployed)) {
    const vacBar = fTank.vacuumPressureBar ?? 0;
    const vacMode = fTank.vacuumPumpMode ?? 'suction';
    const rearNozzle = isVehicleVacuumTruck(car)
      ? getVehicleVacuumValveWorldPos(car).rearGateValve
      : { x: car.x - cosA * (halfL + 2.5), y: car.y - sinA * (halfL + 2.5) };

    const isPressurizedDischarge =
      fTank.isVacuumTank &&
      (vacBar > 0.05 || (isVacuumPumpRunning && vacMode === 'discharge'));
    // Strong active suction vacuum holds the fluid column back; otherwise gravity or overpressure drains it!
    const isHeldBackBySuction =
      fTank.isVacuumTank && vacMode === 'suction' && isVacuumPumpRunning && vacBar < -0.22;

    if (fTank.currentVolume > 0 && !isHeldBackBySuction) {
      const effPress = isPressurizedDischarge ? Math.max(0.5, vacBar) : Math.max(0, vacBar);
      const overpressureBonus = fTank.isVacuumTank ? effPress * 9.5 : 0;
      const drainRate = 8.5 + overpressureBonus; // 8.5 L/s gravity ("без вакуума") up to ~22 L/s under compressor discharge
      const drained = Math.min(fTank.currentVolume, drainRate * dt);
      fTank.currentVolume = Math.max(0, fTank.currentVolume - drained);
      fTank.currentAmount = fTank.currentVolume;

      // Stream direction out of the rear gate valve АНМ-53 (backward along -car.angle)
      const streamReach = isPressurizedDischarge ? 18 + effPress * 16 : 9;
      const impactX = rearNozzle.x - cosA * streamReach + (Math.random() * 5 - 2.5);
      const impactY = rearNozzle.y - sinA * streamReach + (Math.random() * 5 - 2.5);
      spawnCisternStain(impactX, impactY, true);
      fTank._lastLeakAnchor = { x: impactX, y: impactY };

      // Emit visible liquid stream particles from the rear gate valve snout!
      if (world.particles && world.particles.length < 500) {
        const count = isPressurizedDischarge ? 2 : 1;
        const pColor =
          targetStainType === 'water'
            ? Math.random() < 0.6
              ? '#38bdf8'
              : '#e0f2fe'
            : targetStainType === 'sewage'
            ? Math.random() < 0.6
              ? '#5c6b32'
              : '#3f4d22'
            : targetStainType === 'fuel'
            ? '#f59e0b'
            : targetStainType === 'oil'
            ? '#1e293b'
            : '#22c55e';
        for (let i = 0; i < count; i++) {
          const outAngle =
            car.angle +
            Math.PI +
            (Math.random() - 0.5) * (isPressurizedDischarge ? 0.28 : 0.2);
          const jetSpeed = isPressurizedDischarge
            ? 85 + effPress * 65 + Math.random() * 20
            : 38 + Math.random() * 16;
          world.particles.push({
            x: rearNozzle.x - cosA * 1.5,
            y: rearNozzle.y - sinA * 1.5,
            vx: Math.cos(outAngle) * jetSpeed + car.vx * 0.2,
            vy: Math.sin(outAngle) * jetSpeed + car.vy * 0.2,
            radius: isPressurizedDischarge
              ? 2.1 + Math.random() * 1.3
              : 1.7 + Math.random() * 1.0,
            color: pColor,
            alpha: 0.88,
            life: 0,
            maxLife: isPressurizedDischarge ? 0.24 : 0.2,
            type: 'water_spray',
          });
        }
      }
    } else if (
      fTank.isVacuumTank &&
      vacMode === 'discharge' &&
      (isVacuumPumpRunning || vacBar > 0.08)
    ) {
      // Tank is empty (0 L), gate valve is open, and pump is in 'discharge' -> blow compressed air/mist from rear valve!
      if (world.particles && world.particles.length < 500 && Math.random() < 0.65) {
        const outAngle = car.angle + Math.PI + (Math.random() - 0.5) * 0.38;
        const airSpeed = 75 + Math.max(0.2, vacBar) * 55;
        world.particles.push({
          x: rearNozzle.x - cosA * 1.5,
          y: rearNozzle.y - sinA * 1.5,
          vx: Math.cos(outAngle) * airSpeed + car.vx * 0.2,
          vy: Math.sin(outAngle) * airSpeed + car.vy * 0.2,
          radius: 1.5 + Math.random() * 1.2,
          color: '#cbd5e1',
          alpha: 0.45,
          life: 0,
          maxLife: 0.18,
          type: 'water_spray',
        });
      }
      fTank._lastLeakAnchor = null;
    } else {
      fTank._lastLeakAnchor = null;
    }
  }
  // C. Non-Hermetic Idle Micro-Leaks (Water Trucks & Barrel Trailers)
  else if (!fTank.isHermetic && fTank.currentVolume > 0) {
    const currentSpeed = Math.hypot(car.vx, car.vy);
    const isIdleOrParked = currentSpeed < 0.6 || car.isParked;

    fTank.idleLeakTimer = (fTank.idleLeakTimer || 0) + dt;

    const dripInterval = isIdleOrParked ? 1.5 : 4.0;
    if (fTank.idleLeakTimer >= dripInterval) {
      fTank.idleLeakTimer = 0;
      const dripChance =
        fTank.leakProbabilityPerSec !== undefined ? fTank.leakProbabilityPerSec : 0.3;
      if (Math.random() < (isIdleOrParked ? Math.max(0.65, dripChance * 2.5) : dripChance)) {
        const dripAmount = (fTank.dripRatePerSec || 0.12) * (isIdleOrParked ? 1.5 : 0.8);
        fTank.currentVolume = Math.max(0, fTank.currentVolume - dripAmount);
        spawnCisternStain(
          tankAnchor.x + (Math.random() * 4 - 2),
          tankAnchor.y + (Math.random() * 4 - 2),
          false
        );
      }
    }
    fTank._lastLeakAnchor = null;
  } else {
    fTank._lastLeakAnchor = null;
  }
}

/** Exponential approach of a temperature to a target; frame-rate independent. */
function approachTemp(cur: number, target: number, tauSec: number, dt: number): number {
  return cur + (target - cur) * (1 - Math.exp(-dt / tauSec));
}

// Разовая детонация (октан, спортивная прошивка, ЭБУ) затихает сама; при постоянной причине стук не гаснет
const KNOCK_HOLD_SEC = 3;
function settleEngineKnock(eng: NonNullable<Vehicle['engineState']>, fuel: Vehicle['fuelSystem'], dt: number) {
  const water = eng.waterInCylinders ?? 0;
  const hasLastingCause = eng.oilLevel < 15 || eng.temperature > 125 || (eng.engineHealth ?? 100) <= 55 ||
    !!eng.isDieselRunaway || water >= 10 || !!fuel?.detonation || (fuel?.fuelQuality ?? 100) < 50;
  if (!eng.engineKnocking || hasLastingCause) {
    eng.knockHoldSec = undefined;
    return;
  }
  eng.knockHoldSec = (eng.knockHoldSec ?? KNOCK_HOLD_SEC) - dt;
  if (eng.knockHoldSec <= 0) {
    eng.engineKnocking = false;
    eng.knockHoldSec = undefined;
  }
}

export function updateVehicleSystems(car: Vehicle, dt: number, world: GameWorld) {
  let spawnedMissingPowertrain = false;
  if (!car.engineState) {
    car.engineState = createDefaultEngineState(car.type, !car.isParked, !!car.isParked);
    spawnedMissingPowertrain = true;
  }
  if (!car.fuelSystem) {
    car.fuelSystem = createDefaultFuelSystem(car.type, !!car.isParked);
  }
  if (spawnedMissingPowertrain && !isTrailerVehicle(car)) {
    applyPowertrain(car);
  }
  car.damage = ensureVehicleDamage(car);

  const eng = car.engineState;
  const fuel = car.fuelSystem;
  const dmg = car.damage;

  // Step BeamNG 2D Node-Beam simulation (viscoelastic spring-dampers, plastic flow & elastic recovery)
  // Во время активного сжатия (stepNodeBeamContinuousContact) солвер уже сделал шаг в этом кадре —
  // второй шаг с тем же dt удваивал бы пластику и скорость отскока.
  if (dmg.nodeBeam) {
    if (dmg.nodeBeam.steppedThisTick) {
      dmg.nodeBeam.steppedThisTick = false;
    } else {
      stepNodeBeamSimulation(dmg.nodeBeam, dt, car, world);
    }
  }

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);

  // Run fluid cistern / vacuum tank physics BEFORE trailer / inactive early returns
  // so trailer_vacuum, trailer_barrel, and engine-off parked trucks ("без вакуума") always drain & update pressure!
  updateVehicleFluidStorageSystem(car, dt, world, cosA, sinA, dmg);

  // Smooth walk-in vehicle & trailer door, sideboard, tailgate, tonneau, and ramp animations
  const animDoor = (
    isOpen: boolean | undefined,
    prog: number | undefined,
    openDuration = 0.54,
    closeDuration = 0.46
  ): number | undefined => {
    if (isOpen === undefined && prog === undefined) return prog;
    const target = isOpen ? 1 : 0;
    if (prog === undefined) return target;
    if (Math.abs(prog - target) > 0.0005) {
      const rate = target > 0.5 ? 1 / openDuration : 1 / closeDuration;
      const step = Math.min(0.25, Math.max(0, dt)) * rate;
      return target > 0.5 ? Math.min(1, prog + step) : Math.max(0, prog - step);
    }
    return target;
  };

  car.sideDoorProgress = animDoor(car.sideDoorOpen, car.sideDoorProgress, 0.56, 0.48);
  car.rearDoorsProgress = animDoor(car.rearDoorsOpen, car.rearDoorsProgress, 0.62, 0.52);
  car.frontDoorProgress = animDoor(car.frontDoorOpen, car.frontDoorProgress, 0.52, 0.44);
  car.midDoorProgress = animDoor(car.midDoorOpen, car.midDoorProgress, 0.52, 0.44);
  car.tailgateProgress = animDoor(car.tailgateOpen, car.tailgateProgress, 0.48, 0.40);

  // Trailers do not have engines, fuel systems, radiators, or internal thermal/fire mechanics
  if (isTrailerVehicle(car)) return;

  // Smooth articulated hood open/close animation (must run even on parked/engine-off vehicles!)
  if (dmg.hoodDetached) {
    eng.hoodOpenProgress = 0;
    eng.hoodAnimPhase = 0;
  } else {
    const targetOpen = !!eng.hoodOpen;
    const targetPhase = targetOpen ? 1 : 0;
    if (eng.hoodAnimPhase === undefined) {
      eng.hoodAnimPhase = targetPhase;
      eng.hoodOpenProgress = targetPhase;
    } else if (Math.abs(eng.hoodAnimPhase - targetPhase) > 0.0005) {
      // Opening takes ~0.78s (latch pop -> two-handed lift -> prop rod settle)
      // Closing takes ~0.62s (unhook rod -> weighted swing down -> latch slam)
      const rate = targetOpen ? (1 / 0.78) : (1 / 0.62);
      const step = Math.min(0.25, Math.max(0, dt)) * rate;
      if (targetOpen) {
        eng.hoodAnimPhase = Math.min(1, eng.hoodAnimPhase + step);
      } else {
        eng.hoodAnimPhase = Math.max(0, eng.hoodAnimPhase - step);
      }
      const ph = eng.hoodAnimPhase;
      if (targetOpen) {
        if (ph < 0.16) {
          // Safety latch pop
          const t = ph / 0.16;
          eng.hoodOpenProgress = 0.08 * (t * t * (3 - 2 * t));
        } else if (ph < 0.88) {
          // Smooth two-handed upward lift with gentle apex overshoot
          const t = (ph - 0.16) / 0.72;
          const ease = t * t * (3 - 2 * t);
          eng.hoodOpenProgress = 0.08 + (1.03 - 0.08) * ease;
        } else {
          // Settle onto metallic prop rod
          const t = (ph - 0.88) / 0.12;
          eng.hoodOpenProgress = 1.03 - 0.03 * (t * t * (3 - 2 * t));
        }
      } else {
        if (ph > 0.84) {
          // Slight lift off prop rod before swinging down
          const t = (1 - ph) / 0.16;
          eng.hoodOpenProgress = 1.0 + Math.sin(t * Math.PI) * 0.04 - t * 0.06;
        } else if (ph > 0.10) {
          // Weighted gravity-assisted downward swing
          const t = (0.84 - ph) / 0.74;
          const accel = t * t * (2.2 - 1.2 * t);
          eng.hoodOpenProgress = 0.94 * (1 - accel) + 0.03 * accel;
        } else {
          // Final latch engagement snap shut
          const t = ph / 0.10;
          eng.hoodOpenProgress = 0.03 * (t * t);
        }
      }
    } else {
      eng.hoodAnimPhase = targetPhase;
      eng.hoodOpenProgress = targetPhase;
    }
  }

  settleEngineKnock(eng, fuel, dt);

  // Fast-path: completely skip inactive parked/stationary cars with engine off, no fire, and no leaks
  const isVehicleInactive = !eng.engineRunning && 
    !eng.radiatorPunctured && 
    !eng.oilPunctured && 
    !fuel.tankPunctured && 
    !fuel.fuelRailBroken && 
    !dmg.engineFire && 
    !dmg.cabinFire && 
    !dmg.fuelTankFire && 
    !dmg.underHoodSmolder &&
    !dmg.underHoodSteam &&
    !dmg.underHoodSmoke &&
    eng.temperature <= 21 && 
    Math.abs(car.speed) < 0.1 && 
    !car.isPlayerControlled;

  if (isVehicleInactive) {
    eng.temperature = 20;
    car.engineTemp = 20;
    eng.overheatingSteam = false;
    eng.oilPressure = 0;
    return;
  }

  // Exact component anchors using vehicle geometry & type
  const radAnchor = getVehicleAnchor(car, 'radiator');
  const oilAnchor = getVehicleAnchor(car, 'oil');
  const fuelAnchor = getVehicleAnchor(car, 'fuel');
  const exhaustAnchor = getVehicleAnchor(car, 'exhaust');

  // 1. RADIATOR & COOLANT LEAK
  if (eng.radiatorPunctured) {
    if (eng.radiatorWater > 0) {
      eng.radiatorWater = Math.max(0, eng.radiatorWater - 12 * dt);
      const last = (car as any)._lastRadAnchor;
      if (last) {
        const dx = radAnchor.x - last.x;
        const dy = radAnchor.y - last.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 3) {
          // Car is moving, interpolate along the path to form a continuous track
          const steps = Math.min(25, Math.ceil(dist / 6));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const ix = last.x + dx * t;
            const iy = last.y + dy * t;
            addOrGrowFluidStain(world, ix + (Math.random() * 1.5 - 0.75), iy + (Math.random() * 1.5 - 0.75), 'coolant');
          }
        } else {
          // Stationary or very slow, grow the local puddle
          addOrGrowFluidStain(world, radAnchor.x + (Math.random() * 4 - 2), radAnchor.y + (Math.random() * 4 - 2), 'coolant');
        }
      } else {
        addOrGrowFluidStain(world, radAnchor.x + (Math.random() * 4 - 2), radAnchor.y + (Math.random() * 4 - 2), 'coolant');
      }
      (car as any)._lastRadAnchor = { x: radAnchor.x, y: radAnchor.y };
    } else {
      (car as any)._lastRadAnchor = null;
    }
  } else {
    (car as any)._lastRadAnchor = null;
  }

  // 2. ENGINE THERMAL DYNAMICS & OVERHEATING
  if (eng.engineRunning) {
    const isMachinery = isRoadMachinery(car.type);
    const rpmNorm = Math.max(0.2, (eng.engineRPM || 800) / 3800);
    const throttleRatio = (car as any)._lastThrottle !== undefined ? (car as any)._lastThrottle : 0.4;
    const baseHeat = car.acOn ? 1.4 : 0.9; // A/C compressor adds extra load and heat generation
    // Combustion heat scales with RPM and throttle; heavy machinery has industrial governing
    // Powertrain variant: engine thermal character * firmware load (turbo boost adds extra heat)
    const pwHeatMult = (eng.heatMult ?? 1.0) * (1 + (eng.turboBoost ?? 0) * 0.35);
    const heatGen = isMachinery
      ? (1.0 + Math.pow(rpmNorm, 1.1) * 2.2) * (0.45 + throttleRatio * 0.55) * pwHeatMult
      : (baseHeat + Math.pow(rpmNorm, 1.6) * 4.8) * (0.42 + throttleRatio * 0.58) * pwHeatMult;

    let cooling = 0;
    const outsideTemp = typeof world?.outsideTemp === 'number' ? world.outsideTemp : 14;
    if (eng.radiatorWater > 10) {
      if (isMachinery) {
        // Heavy road construction equipment has high-flow viscous cooling fans and oversized radiators
        // designed to run continuously at 100% engine load at slow speeds (thermostatically stable at 80-84°C)
        const fanFactor = eng.coolingFanBroken ? 1.15 : 3.6;
        const coolingFactor = (eng.radiatorWater / 100) * fanFactor;
        cooling = Math.max(0, (eng.temperature - 79) * 2.8 * coolingFactor);
      } else {
        // Radiator cooling: base fan flow (lost when coolingFanBroken) + ram-air effect through grille at speed
        // Thermostat stays closed below ~84°C; above 84°C coolant circulates and stabilizes engine at 86-90°C
        const airFlowKmh = Math.abs(car.speed) * PX_S_TO_SPEED_KMH;
        const fanBase = eng.coolingFanBroken ? 0.22 : 1.0;
        const ramAirFactor = fanBase + (airFlowKmh / 50.0) * 1.55;
        const coolingFactor = (eng.radiatorWater / 100) * ramAirFactor;
        cooling = Math.max(0, (eng.temperature - 84) * 1.85 * coolingFactor);
      }
    } else {
      // Dry engine cooling (ambient convective radiation through metal block only)
      cooling = Math.max(0, (eng.temperature - outsideTemp) * 0.04);
    }

    eng.temperature = Math.min(145, Math.max(outsideTemp, eng.temperature + (heatGen - cooling) * dt));
    car.engineTemp = eng.temperature;

    if (eng.temperature > 102) {
      eng.overheatingSteam = true;
      if (Math.random() < 0.6) {
        // Steam clouds burst into air above radiator anchor
        const atmo = getAtmosphereState(world, world.timeHour);
        const cond = atmo.condensationFactor;
        const radSteamRadius = (4 + Math.random() * 5) * (1.0 + cond * 0.75);
        const radSteamAlpha = 0.65 + cond * 0.28;
        const radSteamLife = (0.7 + Math.random() * 0.4) * (atmo.isCold ? 1.55 : 0.85);

        world.particles.push({
          x: radAnchor.x + (Math.random() * 6 - 3),
          y: radAnchor.y + (Math.random() * 6 - 3),
          vx: -cosA * 10 + (Math.random() * 20 - 10) + atmo.wind.vx * 0.22,
          vy: -sinA * 10 - 18 + (Math.random() * 20 - 10) + atmo.wind.vy * 0.22,
          radius: radSteamRadius,
          color: atmo.outsideTemp < 5 ? '#ffffff' : '#f8fafc',
          alpha: radSteamAlpha,
          initialAlpha: radSteamAlpha,
          life: 0,
          maxLife: radSteamLife,
          type: 'engine_smoke',
          isSteam: true,
          tempC: 110,
          buoyancy: 26,
          expansionRate: 13
        });
      }
    } else {
      eng.overheatingSteam = false;
    }

    if (eng.temperature > 125) {
      eng.engineKnocking = true;
      car.speed *= (1 - dt * 0.5);
      eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - 12 * dt);
      if (eng.engineHealth <= 10 || eng.temperature > 134 || Math.random() < 0.15 * dt) {
        eng.engineRunning = false;
        eng.engineStalled = true;
        eng.isSeized = true;
        eng.engineRPM = 0;
        if (eng.temperature > 135) eng.starterWorking = false;
      }
    }
  } else {
    const outsideTemp = typeof world?.outsideTemp === 'number' ? world.outsideTemp : 14;
    eng.temperature = Math.max(outsideTemp, eng.temperature - 0.45 * dt);
    car.engineTemp = eng.temperature;
    eng.overheatingSteam = false;
  }

  // 3. OIL PAN & LUBRICATION SYSTEM
  if (eng.oilPunctured) {
    if (eng.oilLevel > 0) {
      eng.oilLevel = Math.max(0, eng.oilLevel - 8 * dt);
      const last = (car as any)._lastOilAnchor;
      if (last) {
        const dx = oilAnchor.x - last.x;
        const dy = oilAnchor.y - last.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 3) {
          // Car is moving, interpolate along the path to form a continuous track
          const steps = Math.min(25, Math.ceil(dist / 6));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const ix = last.x + dx * t;
            const iy = last.y + dy * t;
            addOrGrowFluidStain(world, ix + (Math.random() * 1.5 - 0.75), iy + (Math.random() * 1.5 - 0.75), 'oil');
          }
        } else {
          // Stationary or very slow
          addOrGrowFluidStain(world, oilAnchor.x + (Math.random() * 4 - 2), oilAnchor.y + (Math.random() * 4 - 2), 'oil');
        }
      } else {
        addOrGrowFluidStain(world, oilAnchor.x + (Math.random() * 4 - 2), oilAnchor.y + (Math.random() * 4 - 2), 'oil');
      }
      (car as any)._lastOilAnchor = { x: oilAnchor.x, y: oilAnchor.y };
    } else {
      (car as any)._lastOilAnchor = null;
    }
  } else {
    (car as any)._lastOilAnchor = null;
  }

  eng.oilPressure = (eng.oilLevel / 100) * (eng.engineRunning ? 100 : 0);

  if (eng.oilLevel < 15 && eng.engineRunning) {
    eng.engineKnocking = true;
    eng.temperature += 12 * dt;
    eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - 18 * dt);
    if ((eng.oilLevel <= 0 || eng.engineHealth <= 10) && Math.random() < 0.25 * dt) {
      eng.engineRunning = false;
      eng.isSeized = true;
      eng.starterWorking = false;
      eng.engineRPM = 0;
    }
  }

  // --- DIESEL RUNAWAY MECHANIC (Разнос дизеля) ---
  const isTractorType = car.type.startsWith('tractor_');
  const isTruckOrBusType = car.type.startsWith('truck_') || car.type === 'bus'|| car.type === 'bus_minibus';
  const isDiesel = fuel?.fuelType === 'diesel'|| isTractorType || isTruckOrBusType || car.type === 'pickup_heavy'|| car.type === 'delivery_truck'|| car.type === 'van_camper';

  // Check trigger: overfilled oil (>105%) OR low engine health (<25%) with oil present
  if (isDiesel && eng.engineRunning && !eng.isDieselRunaway && !eng.isSeized) {
    if (eng.oilLevel > 105 || (eng.engineHealth < 25 && eng.oilLevel > 20 && Math.random() < 0.2 * dt)) {
      eng.isDieselRunaway = true;
    }
  }

  if (eng.isDieselRunaway) {
    // Ignition key cannot stop runaway!
    eng.engineRunning = true;

    // Gradual, realistic oil consumption as fuel (~35-45 seconds total runaway duration)
    eng.oilLevel = Math.max(0, eng.oilLevel - 2.5 * dt);

    // Progressive heat buildup and thermal damage
    eng.temperature = Math.min(145, eng.temperature + 1.5 * dt);
    eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - 2.2 * dt);

    // Escalating smoke, sparks, and soot emission
    const radAnchor = getVehicleAnchor(car, 'radiator');
    const exhaustAnchor = getVehicleAnchor(car, 'exhaust');
    const cosA = Math.cos(car.angle);
    const sinA = Math.sin(car.angle);

    // Emit dense black soot particles from exhaust
    if (Math.random() < 0.90) {
      const isTopRunawayStack = car.type.startsWith('tractor_') || (car.type as string) === 'tractor' || car.type === 'excavator_ek12';
      world.particles.push({
        x: exhaustAnchor.x,
        y: exhaustAnchor.y,
        vx: -cosA * (isTopRunawayStack ? (18 + Math.random() * 16) : (70 + Math.random() * 50)) + (Math.random() * 20 - 10),
        vy: -sinA * (isTopRunawayStack ? (18 + Math.random() * 16) : (70 + Math.random() * 50)) + (Math.random() * 20 - 10) - (isTopRunawayStack ? 44 : 0),
        radius: 4.5 + Math.random() * 4.5,
        color: Math.random() < 0.8 ? '#090d16': '#1e293b',
        alpha: 0.95,
        life: 0,
        maxLife: 1.2,
        type: 'exhaust',
        underVehicle: !isTopRunawayStack});
    }

    // Engine bay smoke & flame sparks escalating with heat
    if (Math.random() < 0.75) {
      world.particles.push({
        x: radAnchor.x + (Math.random() * 20 - 10),
        y: radAnchor.y + (Math.random() * 20 - 10),
        vx: (Math.random() - 0.5) * 50,
        vy: -40 - Math.random() * 30,
        radius: 5.5 + Math.random() * 5.0,
        color: eng.temperature > 120 ? '#0f172a': '#334155',
        alpha: 0.90,
        life: 0,
        maxLife: 1.0,
        type: 'engine_smoke'});
    }

    // Under-hood sparks & small flames when near critical failure
    if (eng.temperature > 115 || eng.oilLevel < 30) {
      if (Math.random() < 0.45) {
        world.particles.push({
          x: radAnchor.x + (Math.random() * 14 - 7),
          y: radAnchor.y + (Math.random() * 14 - 7),
          vx: (Math.random() - 0.5) * 60,
          vy: (Math.random() - 0.5) * 60,
          radius: 1.8 + Math.random() * 2.2,
          color: Math.random() < 0.6 ? '#f97316': '#eab308',
          alpha: 1.0,
          life: 0,
          maxLife: 0.6,
          type: 'spark'});
      }
    }

    // Periodic loud engine knocking sound as runaway progresses
    if (Math.random() < 0.12) {
      sound.playEngineKnock(eng.engineRPM || 4500, sound.vehicleSoundCoords(car.x, car.y, car));
    }

    // CATASTROPHIC EXPLOSION ("КУЛАК ДРУЖБЫ")
    if (eng.oilLevel <= 0 || eng.engineHealth <= 0 || eng.temperature >= 142) {
      eng.isDieselRunaway = false;
      eng.engineRunning = false;
      eng.isSeized = true;
      eng.starterWorking = false;
      eng.engineHealth = 0;
      eng.engineRPM = 0;
      // Блок разорвало, горящее масло уже снаружи: сразу открытое пламя, без стадии тления (0-15 с)
      dmg.engineFire = true;
      dmg.fireOrigin = 'front';
      dmg.fireTimer = Math.max(dmg.fireTimer || 0, 15);
      dmg.fireIntensity = 1.0;

      //  SOUND & CAMERA SHAKE
      sound.playEngineExplosion({ x: car.x, y: car.y });
      sound.playCollision(1.5, { x: car.x, y: car.y });
      sound.playDetonation({ x: car.x, y: car.y });
      const wCamera = (world as any).camera;
      if (wCamera) {
        wCamera.shakeTimer = 1.4;
        wCamera.shakeIntensity = 26.0;
      }

      //  PHYSICAL SHRAPNEL & METAL DEBRIS SPRAY (18 large jagged engine block fragments)
      const debrisColors = ['#1e293b', '#334155', '#475569', '#64748b', '#0f172a', '#b45309', '#ea580c', '#d97706'];
      for (let i = 0; i < 18; i++) {
        const spreadAngle = Math.random() * Math.PI * 2;
        const speed = 90 + Math.random() * 290;
        world.particles.push({
          x: radAnchor.x + (Math.random() * 16 - 8),
          y: radAnchor.y + (Math.random() * 16 - 8),
          vx: Math.cos(spreadAngle) * speed + car.vx * 0.4,
          vy: Math.sin(spreadAngle) * speed + car.vy * 0.4,
          radius: 1.65 + Math.random() * 1.55,
          aspect: 1.3 + Math.random() * 0.65,
          color: debrisColors[Math.floor(Math.random() * debrisColors.length)],
          secondaryColor: '#334155',
          alpha: 1.0,
          life: 0,
          maxLife: 32.0,
          type: 'debris',
          debrisSubtype: 'metal_flake',
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 25,
          shapeSeed: Math.floor(Math.random() * 10000),
          z: 1.2 + Math.random() * 1.5,
          vz: 24 + Math.random() * 35,
          bounces: 2,
          splatted: false
        });
      }

      //  FIERY SPARKS & MOLTEN SPLATTERS (18 branched sparks)
      for (let i = 0; i < 18; i++) {
        const spreadAngle = Math.random() * Math.PI * 2;
        const speed = 130 + Math.random() * 340;
        world.particles.push({
          x: radAnchor.x,
          y: radAnchor.y,
          vx: Math.cos(spreadAngle) * speed,
          vy: Math.sin(spreadAngle) * speed,
          radius: 1.1 + Math.random() * 1.4,
          color: '#ffffff',
          secondaryColor: Math.random() < 0.6 ? '#fef08a' : '#fbbf24',
          alpha: 1.0,
          life: 0,
          maxLife: 0.45 + Math.random() * 0.55,
          type: 'spark',
          streakLength: 0.048,
          shapeSeed: Math.floor(Math.random() * 10000),
          z: 0.8 + Math.random() * 1.2,
          vz: 18 + Math.random() * 32,
          bounces: 1
        });
      }

      // EXPLOSION FIREBALL CLOUD (4 cohesive shader deflagration lobes)
      for (let i = 0; i < 4; i++) {
        const spreadAngle = (i / 4) * Math.PI * 2 + (Math.random() - 0.5) * 0.6;
        const speed = 18 + Math.random() * 55;
        world.particles.push({
          x: radAnchor.x + Math.cos(spreadAngle) * 6,
          y: radAnchor.y + Math.sin(spreadAngle) * 6,
          vx: Math.cos(spreadAngle) * speed,
          vy: Math.sin(spreadAngle) * speed,
          radius: 22 + Math.random() * 14,
          color: '#f97316',
          alpha: 0.98,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.45,
          shapeSeed: Math.floor(Math.random() * 1000),
          type: 'flame'
        });
      }

      //  GROUND STAINS (Burn mark & hot oil spill on asphalt)
      if (world.stains) {
        if (world.stains.length < 580) {
          world.stains.push({
            id: Math.random().toString(36).substring(2, 9),
            x: radAnchor.x,
            y: radAnchor.y,
            radius: 26,
            maxRadius: 36,
            type: 'oil',
            alpha: 0.85,
            life: 0,
            maxLife: 300
          });
          world.stains.push({
            id: Math.random().toString(36).substring(2, 9),
            x: radAnchor.x + (Math.random() * 12 - 6),
            y: radAnchor.y + (Math.random() * 12 - 6),
            radius: 20,
            maxRadius: 32,
            type: 'oil',
            alpha: 0.9,
            life: 0,
            maxLife: 300
          });
        }
      }

      // Tinnitus Sound
      const wPlayer = (world as any).player;
      if (wPlayer && (wPlayer.currentVehicleId === car.id || Math.hypot(car.x - wPlayer.x, car.y - wPlayer.y) < 320)) {
        sound.playTinnitus(2.5);
      }
    }
  }
  
  // --- LAZY INITIALIZE GBO/LPG PROPERTIES ---
  if (car.hasGBO && fuel) {
    if (fuel.gboActive === undefined) {
      fuel.gboActive = true;
    }
    if (fuel.gboLevel === undefined) {
      fuel.gboLevel = car.isParked ? Math.round(15 + Math.random() * 50) : Math.round(35 + Math.random() * 55);
    }
    if (fuel.gboCapacity === undefined) {
      fuel.gboCapacity = getLPGDefaultCapacity(car.type);
    }
  }

  // --- REALISTIC DRIVING FUEL CONSUMPTION (Influenced by Chip Tuning & GBO/LPG) ---
  if (eng.engineRunning && fuel) {
    let consumptionRate = 0.0003 + (eng.engineRPM / 3000) * 0.0012; // liters per second
    // Powertrain variant: engine appetite * firmware map
    if (eng.consumptionMult !== undefined) {
      consumptionRate *= eng.consumptionMult;
    }
    // Turbo enrichment under boost (spoken: fuel mixture goes richer under load)
    if ((eng.turboBoost ?? 0) > 0.05) {
      consumptionRate *= 1 + (eng.turboBoost ?? 0) * 0.6;
    }
    if (car.acOn) {
      consumptionRate *= 1.15; // A/C compressor parasite load (+15% fuel consumption)
    }
    // Firmware-aware chip tuning discount (only eco maps actually save fuel; power maps already cost more)
    if (eng.chipLevel === 1) {
      consumptionRate *= 0.88; // eco ECU map: optimized timing & AFR
    } else if ((car as any).hasChiptuning && eng.chipLevel === undefined) {
      consumptionRate *= 0.85; // legacy chiptuning vehicles
    }

    const isLpgRunning = car.hasGBO && !eng.gboReducerDamaged && fuel.gboActive !== false && (fuel.gboLevel ?? 0) > 0 && (eng.temperature ?? 20) >= 40;

    if (isLpgRunning) {
      // LPG consumption is 18% higher by volume
      const gboCap = fuel.gboCapacity || getLPGDefaultCapacity(car.type);
      const lpgConsumptionRate = consumptionRate * 1.18;
      const consumedLiters = lpgConsumptionRate * dt;
      const consumedPercent = (consumedLiters / gboCap) * 100;
      fuel.gboLevel = Math.max(0, (fuel.gboLevel ?? 100) - consumedPercent);

      if (fuel.gboLevel <= 0) {
        fuel.gboLevel = 0;
        fuel.gboActive = false; // automatically switch back to reserve gasoline
        const player = (world as any).player;
        if (player && player.currentVehicleId === car.id) {
          addPlayerNotification(player, "Закончился газ! ГБО автоматически переключилось на резервный бензин.", "warning");
        }
      }
    } else {
      // Standard Gasoline/Diesel consumption
      const consumedLiters = consumptionRate * dt;
      const consumedPercent = (consumedLiters / (fuel.tankCapacity || 55)) * 100;
      fuel.tankLevel = Math.max(0, fuel.tankLevel - consumedPercent);
      
      if (fuel.tankLevel <= 0) {
        fuel.tankLevel = 0;
        eng.engineRunning = false;
        eng.engineRPM = 0;
        eng.engineStalled = true;
      }
    }
  }
  
  // --- MODULE 3: ELECTRICAL CIRCUIT, BATTERY & ALTERNATOR ---
  const hasElectricalCircuit = eng.batteryInstalled !== false && eng.batteryPosConnected !== false && eng.batteryNegConnected !== false;
  const reverseLampActive = isVehicleReverseGearActive(car);
  const turnDynPhys = car.turnSignal !== 'none' ? getVehicleTurnSignalDynamicState(car) : null;
  const turnPhaseOnPhys = Boolean(turnDynPhys?.isPhaseOn);

  // Electrical wear, voltage spikes & rare age/overvoltage bulb/fuse failures
  stepVehicleElectrics(car, dt, {
    engineRunning: !!eng.engineRunning,
    hasCircuit: hasElectricalCircuit,
    reverseActive: reverseLampActive,
    turnPhaseOn: turnPhaseOnPhys,
  });

  if (eng.engineRunning && eng.engineRPM > 900 && eng.alternatorWorking !== false && hasElectricalCircuit) {
    // Recharge (Alternator)
    const chargeRate = 1.2 * Math.min(1.5, eng.engineRPM / 2000) * dt;
    eng.batteryCharge = Math.min(100, eng.batteryCharge + chargeRate);
  } else {
    // Discharge (consumers or running with dead alternator)
    let drainRate = 0;
    if (eng.engineRunning && eng.alternatorWorking === false && hasElectricalCircuit) {
      drainRate += 0.14;
    }
    if (hasElectricalCircuit) {
      drainRate += getLightingBatteryDrainRate(car, {
        reverseActive: reverseLampActive,
        turnPhaseOn: turnPhaseOnPhys,
        hasTrailerConnected: Boolean(car.trailerId && car.trailerPlugConnected !== false),
      });
    }
    if (car.heaterMode && car.heaterMode !== 'off' && hasElectricalCircuit) {
      drainRate += 0.05;
    }
    if (car.acOn && hasElectricalCircuit) {
      drainRate += 0.08; // A/C blower & electronics discharge
    }
    if (car.recircOn && hasElectricalCircuit) {
      drainRate += 0.02; // Recirculation flap & fan discharge
    }
    if (drainRate > 0) {
      eng.batteryCharge = Math.max(0, eng.batteryCharge - drainRate * dt);
    }
    if (eng.engineRunning && eng.alternatorWorking === false && eng.batteryCharge <= 0 && !isRoadMachinery(car.type)) {
      eng.engineRunning = false;
      eng.engineStalled = true;
      eng.engineRPM = 0;
    }
  }

  // 4. FUEL SYSTEM & LEAKS
  const isTankerHeavilyDamaged = car.bodyId === 'body_tanker_fuel' && (
    dmg.rearCrumple > 4.5 || 
    dmg.leftDent > 2.2 || 
    dmg.rightDent > 2.2 || 
    dmg.frontLeftDent > 3.0 || 
    dmg.frontRightDent > 3.0 || 
    dmg.rearLeftDent > 3.0 || 
    dmg.rearRightDent > 3.0 || 
    fuel.tankPunctured || 
    !!dmg.engineFire ||
    !!dmg.fuelTankFire ||
    !!dmg.cabinFire
  );

  if (isTankerHeavilyDamaged && !fuel.tankPunctured) {
    fuel.tankPunctured = true;
  }

  // 4a. Engine fuel rail/line leak (at most 0.5 - 1.0 liters in a head-on collision)
  if (fuel.fuelRailBroken && !fuel.tankPunctured) {
    if (fuel.engineFuelLeaked === undefined) {
      fuel.engineFuelLeaked = 0;
    }
    const maxEngineLeak = 0.5 + ((car.mass ?? 1400) % 500) / 1000; // deterministic range 0.5 - 1.0L
    const isLpgRunning = car.hasGBO && fuel.gboActive !== false && (fuel.gboLevel ?? 0) > 0 && (eng.temperature ?? 20) >= 40;

    if (isLpgRunning) {
      if (fuel.engineFuelLeaked < maxEngineLeak && (fuel.gboLevel ?? 0) > 0) {
        const leakRateSec = 0.08 * 1.18; // LPG leaks slightly faster due to higher pressure
        const leakLiters = Math.min(leakRateSec * dt, maxEngineLeak - fuel.engineFuelLeaked);
        fuel.engineFuelLeaked += leakLiters;

        const leakPercent = (leakLiters / (fuel.gboCapacity || 42)) * 100;
        fuel.gboLevel = Math.max(0, (fuel.gboLevel ?? 100) - leakPercent);

        // Periodically spawn cold white gas vapor in the engine bay
        if (Math.random() < 0.65) {
          world.particles.push({
            x: radAnchor.x + (Math.random() * 4 - 2),
            y: radAnchor.y + (Math.random() * 4 - 2),
            vx: (Math.random() - 0.5) * 20,
            vy: -25 - Math.random() * 15,
            radius: 3.5 + Math.random() * 3.5,
            color: '#f1f5f9', // cold gas condensation
            alpha: 0.6,
            life: 0,
            maxLife: 0.4 + Math.random() * 0.3,
            type: 'engine_smoke'} as any);
        }
      }
    } else {
      if (fuel.engineFuelLeaked < maxEngineLeak && fuel.tankLevel > 0) {
        const leakRateSec = 0.08; // leak 0.08L per second
        const leakLiters = Math.min(leakRateSec * dt, maxEngineLeak - fuel.engineFuelLeaked);
        fuel.engineFuelLeaked += leakLiters;

        // Convert liters to percentage of fuel tank capacity (usually 55L)
        const leakPercent = (leakLiters / (fuel.tankCapacity || 55)) * 100;
        fuel.tankLevel = Math.max(0, fuel.tankLevel - leakPercent);

        // Periodically spawn small fuel stain under the engine/radiator anchor
        if (Math.random() < 3.0 * dt) {
          const leakStainType: FluidStainType = fuel.fuelType === 'diesel' ? 'diesel' : 'fuel';
          addOrGrowFluidStain(world, radAnchor.x + (Math.random() * 4 - 2), radAnchor.y + (Math.random() * 4 - 2), leakStainType);
        }
      }
    }
  }

  if (fuel.tankPunctured) {
    // LPG GBO Tank leak
    if (car.hasGBO && fuel.gboLevel !== undefined && fuel.gboLevel > 0) {
      const gboLeakRateSec = 2.0; // 2% tank level or 2L per sec
      const gboCapacity = fuel.gboCapacity || 42;
      const leakLiters = gboLeakRateSec * dt;
      const leakPercent = (leakLiters / gboCapacity) * 100;
      fuel.gboLevel = Math.max(0, fuel.gboLevel - leakPercent);

      // Spawn cold white gas vapor cloud at the rear of the car
      if (Math.random() < 0.6) {
        const cosA = Math.cos(car.angle);
        const sinA = Math.sin(car.angle);
        const gboTankX = car.x - cosA * (car.length * 0.4);
        const gboTankY = car.y - sinA * (car.length * 0.4);
        world.particles.push({
          x: gboTankX + (Math.random() * 4 - 2),
          y: gboTankY + (Math.random() * 4 - 2),
          vx: -cosA * (15 + Math.random() * 15) + (Math.random() * 12 - 6),
          vy: -sinA * (15 + Math.random() * 15) + (Math.random() * 12 - 6),
          radius: 4.0 + Math.random() * 4.0,
          color: '#f8fafc', // cold white condensate vapor
          alpha: 0.7,
          life: 0,
          maxLife: 0.6 + Math.random() * 0.4,
          type: 'engine_smoke'} as any);
      }
    }

    if (fuel.tankLevel > 0) {
      const isTanker = car.bodyId === 'body_tanker_fuel';
      const leakRate = isTanker ? 15.0 * dt : 2.5 * dt;
      fuel.tankLevel = Math.max(0, fuel.tankLevel - leakRate);
      
      const last = (car as any)._lastFuelAnchor;
      const fuelLeakType: FluidStainType = fuel.fuelType === 'diesel' ? 'diesel' : 'fuel';
      const addFuelStain = (wx: number, wy: number) => {
        if (isTanker) {
          // Spawn multiple and larger stains
          const count = Math.random() < 0.5 ? 2 : 1;
          for (let i = 0; i < count; i++) {
            const sx = wx + (Math.random() * 24 - 12);
            const sy = wy + (Math.random() * 24 - 12);
            let found = false;
            for (const stain of world.stains) {
              if (stain.type === fuelLeakType) {
                const dx = stain.x - sx;
                const dy = stain.y - sy;
                if (dx * dx + dy * dy < 25 * 25) { // larger merge radius for tanker spills
                  stain.radius = Math.min(38, stain.radius + 1.2); // larger growth
                  stain.maxRadius = Math.max(stain.maxRadius, 38);
                  stain.life = Math.max(0, stain.life - 30);
                  stain.alpha = Math.min(0.95, stain.alpha + 0.15);
                  found = true;
                  break;
                }
              }
            }
            if (!found && world.stains.length < 600) {
              world.stains.push({
                id: Math.random().toString(36).substring(2, 9),
                x: sx,
                y: sy,
                radius: 12 + Math.random() * 8, // much larger starting radius
                maxRadius: 28 + Math.random() * 20, // much larger max radius
                type: fuelLeakType,
                alpha: 0.85,
                life: 0,
                maxLife: 240 + Math.random() * 120
              });
            }
          }
        } else {
          addOrGrowFluidStain(world, wx, wy, fuelLeakType);
        }
      };

      if (last) {
        const dx = fuelAnchor.x - last.x;
        const dy = fuelAnchor.y - last.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 3) {
          // Car is moving, interpolate along the path to form a continuous track
          const steps = Math.min(25, Math.ceil(dist / (isTanker ? 4 : 6)));
          for (let s = 1; s <= steps; s++) {
            const t = s / steps;
            const ix = last.x + dx * t;
            const iy = last.y + dy * t;
            addFuelStain(ix + (Math.random() * (isTanker ? 6 : 1.5) - (isTanker ? 3 : 0.75)), iy + (Math.random() * (isTanker ? 6 : 1.5) - (isTanker ? 3 : 0.75)));
          }
        } else {
          // Stationary or very slow
          addFuelStain(fuelAnchor.x + (Math.random() * (isTanker ? 12 : 4) - (isTanker ? 6 : 2)), fuelAnchor.y + (Math.random() * (isTanker ? 12 : 4) - (isTanker ? 6 : 2)));
        }
      } else {
        addFuelStain(fuelAnchor.x + (Math.random() * (isTanker ? 12 : 4) - (isTanker ? 6 : 2)), fuelAnchor.y + (Math.random() * (isTanker ? 12 : 4) - (isTanker ? 6 : 2)));
      }
      (car as any)._lastFuelAnchor = { x: fuelAnchor.x, y: fuelAnchor.y };
    } else {
      (car as any)._lastFuelAnchor = null;
    }
  } else {
    (car as any)._lastFuelAnchor = null;
  }

  // 5. FRONT STREET-WASHING NOZZLES (Поливомоечные сопла водовоза КО-829А с приводом от КОМ)
  if (car.fluidTank && car.fluidTank.capacity > 0) {
    const fTank = car.fluidTank;
    if (car.type === 'truck_water'&& car.isWashingNozzlesActive) {
      const curWater = fTank.currentVolume ?? fTank.currentAmount ?? 0;
      const isEngineRunning = !!car.engineState?.engineRunning;
      const isPtoActive = isPtoOn(car);
      const isPumpPowered = isEngineRunning && isPtoActive;

      if (curWater <= 0) {
        car.isWashingNozzlesActive = false;
        fTank.currentVolume = 0;
        fTank.currentAmount = 0;
      } else if (!isPumpPowered) {
        // Without engine running & PTO engaged, pump cannot generate pressure (gentle gravity drip)
        fTank.currentVolume = Math.max(0, curWater - 0.25 * dt);
        fTank.currentAmount = fTank.currentVolume;

        // Micro-drips under front bumper
        car._washParticleTimer = (car._washParticleTimer || 0) + dt;
        if (car._washParticleTimer >= 0.12 && world.particles && world.particles.length < 450) {
          car._washParticleTimer = 0;
          const halfL = car.length / 2;
          const frontX = car.x + cosA * (halfL + 2);
          const frontY = car.y + sinA * (halfL + 2);
          world.particles.push({
            x: frontX + (Math.random() - 0.5) * 6,
            y: frontY + (Math.random() - 0.5) * 6,
            vx: car.vx * 0.1 + (Math.random() - 0.5) * 5,
            vy: car.vy * 0.1 + (Math.random() - 0.5) * 5,
            radius: 1.2,
            color: '#e0f2fe',
            alpha: 0.6,
            life: 0,
            maxLife: 0.15,
            type: 'water_spray'});
        }
      } else {
        // High pressure pump driven by PTO (КОМ) & engine RPM
        const rpm = car.engineState?.engineRPM || 800;
        const rpmRatio = Math.min(1.0, Math.max(0, (rpm - 750) / 1850));
        const nozPressureFactor = 0.65 + rpmRatio * 0.55; // 0.65 at idle (3.8 bar), up to 1.20 at high RPM (7.6 bar)!

        // Drain water rate scales with RPM pump pressure (~1.8 to 3.4 L/s)
        const drainRate = 1.6 + nozPressureFactor * 1.5;
        const drained = Math.min(curWater, drainRate * dt);
        fTank.currentVolume = Math.max(0, curWater - drained);
        fTank.currentAmount = fTank.currentVolume;

        // Front bumper nozzle coordinates
        const halfL = car.length / 2;
        const halfW = car.width / 2;
        const frontDist = halfL + 2;
        const frontX = car.x + cosA * frontDist;
        const frontY = car.y + sinA * frontDist;

        const normX = -sinA;
        const normY = cosA;

        const nozzleLX = frontX - normX * (halfW * 0.85);
        const nozzleLY = frontY - normY * (halfW * 0.85);
        const nozzleRX = frontX + normX * (halfW * 0.85);
        const nozzleRY = frontY + normY * (halfW * 0.85);

        // Realistic downward-angled ground impact geometry:
        // Nozzles hit the pavement ~2.0 - 3.0m (20 - 30px) in front of the bumper and fan outwards
        const impactForward = 20 + nozPressureFactor * 9;
        const impactOutward = 12 + nozPressureFactor * 14;

        // Left & right ground impact points
        const leftImpX = frontX + cosA * impactForward - normX * (halfW * 0.85 + impactOutward);
        const leftImpY = frontY + sinA * impactForward - normY * (halfW * 0.85 + impactOutward);
        const rightImpX = frontX + cosA * impactForward + normX * (halfW * 0.85 + impactOutward);
        const rightImpY = frontY + sinA * impactForward + normY * (halfW * 0.85 + impactOutward);

        // Spray emission angles
        const leftSprayAngle = Math.atan2(leftImpY - nozzleLY, leftImpX - nozzleLX);
        const rightSprayAngle = Math.atan2(rightImpY - nozzleRY, rightImpX - nozzleRX);

        // Particles: Downward high-speed jet streams and ground splash/mist
        car._washParticleTimer = (car._washParticleTimer || 0) + dt;
        if (car._washParticleTimer >= 0.032) { // ~30 FPS particle rate
          car._washParticleTimer = 0;
          if (world.particles && world.particles.length < 480) {
            const jetSpeed = (160 + nozPressureFactor * 140) + Math.abs(car.speed) * 0.3;

            // 1. High velocity downward jet stream particles from nozzles
            for (const [nx, ny, sang] of [[nozzleLX, nozzleLY, leftSprayAngle], [nozzleRX, nozzleRY, rightSprayAngle]] as const) {
              const spread = (Math.random() - 0.5) * 0.22;
              const pAng = sang + spread;
              world.particles.push({
                x: nx,
                y: ny,
                vx: Math.cos(pAng) * jetSpeed + car.vx * 0.2,
                vy: Math.sin(pAng) * jetSpeed + car.vy * 0.2,
                radius: 1.6 + nozPressureFactor * 0.8 + Math.random() * 1.2,
                color: Math.random() < 0.70 ? '#ffffff': (Math.random() < 0.5 ? '#e0f2fe': '#38bdf8'),
                alpha: 0.85,
                life: 0,
                maxLife: 0.12 + nozPressureFactor * 0.04,
                type: 'water_spray'});
            }

            // 2. Ground impact splash & mist bursting along the contact zone
            for (const [ix, iy, sideSign] of [[leftImpX, leftImpY, -1], [rightImpX, rightImpY, 1]] as const) {
              const splashAng = car.angle + sideSign * (0.65 + Math.random() * 0.45);
              const splashSpeed = (40 + nozPressureFactor * 60) + Math.random() * 30;
              world.particles.push({
                x: ix + (Math.random() - 0.5) * 8,
                y: iy + (Math.random() - 0.5) * 8,
                vx: Math.cos(splashAng) * splashSpeed + car.vx * 0.3,
                vy: Math.sin(splashAng) * splashSpeed + car.vy * 0.3,
                radius: 2.0 + nozPressureFactor * 1.5 + Math.random() * 1.8,
                color: Math.random() < 0.6 ? '#f0f9ff': '#bae6fd',
                alpha: 0.65,
                life: 0,
                maxLife: 0.22 + nozPressureFactor * 0.08,
                type: 'water_spray'});
            }
          }
        }

        // Sound throttling
        if (!car._waterSpraySoundTimer) car._waterSpraySoundTimer = 0;
        car._waterSpraySoundTimer += dt;
        const soundInterval = Math.max(0.08, 0.15 - rpmRatio * 0.05);
        if (car._waterSpraySoundTimer >= soundInterval) {
          car._waterSpraySoundTimer = 0;
          sound.playWaterSpray(sound.vehicleSoundCoords(car.x, car.y, car));
        }

        // Hydrodynamic sweep & washing physics (Runs frequently for smooth, responsive interaction)
        car._washSweepTimer = (car._washSweepTimer || 0) + dt;
        if (car._washSweepTimer >= 0.04) {
          const sweepDt = car._washSweepTimer;
          car._washSweepTimer = 0;

          const sweepCenterDist = frontDist + 14 + nozPressureFactor * 8;
          const sweepCenterX = car.x + cosA * sweepCenterDist;
          const sweepCenterY = car.y + sinA * sweepCenterDist;
          const sweepReachFwd = frontDist + impactForward + 10;
          const sweepReachSide = halfW * 0.85 + impactOutward + 12;

          // 1) Hydrodynamic physical push on street litter (Снос мусора струей воды к обочине)
          if (world.litter && world.litter.length > 0) {
            for (let i = world.litter.length - 1; i >= 0; i--) {
              const lit = world.litter[i];
              // Transform to truck local coordinates
              const relFwd = (lit.x - car.x) * cosA + (lit.y - car.y) * sinA;
              const relSide = -(lit.x - car.x) * sinA + (lit.y - car.y) * cosA;

              // Check if within the forward washing blast cone
              if (relFwd >= halfL - 2 && relFwd <= sweepReachFwd && Math.abs(relSide) <= sweepReachSide) {
                const sideSign = relSide < 0 ? -1 : 1; // Left or right side of truck
                const pushStrength = (110 + nozPressureFactor * 160);

                // Water jet vector: sweeps forward and pushes outward towards curb
                const pushNormX = cosA * 0.45 + (sideSign * normX) * 0.88;
                const pushNormY = sinA * 0.45 + (sideSign * normY) * 0.88;

                lit.vx += pushNormX * pushStrength * sweepDt;
                lit.vy += pushNormY * pushStrength * sweepDt;
                lit.rotationSpeed += sideSign * (15 + Math.random() * 20);
                lit.isAirborne = true;
                lit.airborneTimer = Math.max(lit.airborneTimer || 0, 0.4);

                // Spawn micro water splash at litter position
                if (Math.random() < 0.25 && world.particles && world.particles.length < 480) {
                  world.particles.push({
                    x: lit.x,
                    y: lit.y,
                    vx: pushNormX * 35 + (Math.random() - 0.5) * 20,
                    vy: pushNormY * 35 + (Math.random() - 0.5) * 20,
                    radius: 1.8,
                    color: '#e0f2fe',
                    alpha: 0.75,
                    life: 0,
                    maxLife: 0.18,
                    type: 'water_spray'});
                }

                // Track continuous high-pressure wash duration on litter
                const litAny = lit as { washDuration?: number };
                litAny.washDuration = (litAny.washDuration || 0) + sweepDt;

                // After sustained high pressure washing (~1.8-2.4s), small paper/trash disintegrates and is washed away
                const isLightDebris = lit.type === 'paper'|| lit.type === 'newspaper'|| lit.type === 'leaf'|| lit.type === 'butt'|| lit.type === 'wrapper';
                const dissolveThreshold = isLightDebris ? 1.4 : 2.5;

                if (litAny.washDuration >= dissolveThreshold) {
                  world.litter.splice(i, 1);
                  if (world.particles && world.particles.length < 480) {
                    for (let p = 0; p < 3; p++) {
                      world.particles.push({
                        x: lit.x + (Math.random() - 0.5) * 6,
                        y: lit.y + (Math.random() - 0.5) * 6,
                        vx: pushNormX * 45 + (Math.random() - 0.5) * 30,
                        vy: pushNormY * 45 + (Math.random() - 0.5) * 30,
                        radius: 2.2,
                        color: '#f0f9ff',
                        alpha: 0.85,
                        life: 0,
                        maxLife: 0.25,
                        type: 'water_spray'});
                    }
                  }
                }
              }
            }
          }

          // 2) Gradual scrubbing of stains & instant extinguishing of fires
          if (world.stains && world.stains.length > 0) {
            for (let i = world.stains.length - 1; i >= 0; i--) {
              const st = world.stains[i];
              const relFwd = (st.x - car.x) * cosA + (st.y - car.y) * sinA;
              const relSide = -(st.x - car.x) * sinA + (st.y - car.y) * cosA;

              if (relFwd >= halfL - 4 && relFwd <= sweepReachFwd && Math.abs(relSide) <= sweepReachSide) {
                // Instantly extinguish any burning stain
                if (st.onFire) {
                  st.onFire = false;
                  st.fireIntensity = 0;
                }

                // Gradually dilute and wash non-water stains (oil, coolant, fuel, sand)
                if (st.type !== 'water') {
                  const sideSign = relSide < 0 ? -1 : 1;
                  // Hydrodynamic scrubbing erosion rate
                  st.radius -= (0.45 + nozPressureFactor * 0.45) * sweepDt * 8;
                  st.alpha -= (0.15 + nozPressureFactor * 0.20) * sweepDt * 6;
                  // Shift stain slightly towards road curb under wash current
                  st.x += (sideSign * normX) * sweepDt * 18;
                  st.y += (sideSign * normY) * sweepDt * 18;

                  if (st.radius <= 0.8 || st.alpha <= 0.05) {
                    world.stains.splice(i, 1);
                  }
                }
              }
            }
          }

          // 3) Glistening wet road trail (Creates wide clean wet asphalt track behind nozzles)
          if (world.stains) {
            let merged = false;
            for (let i = 0; i < world.stains.length; i++) {
              const st = world.stains[i];
              if (st.type === 'water') {
                const dx = st.x - sweepCenterX;
                const dy = st.y - sweepCenterY;
                if (dx * dx + dy * dy < 40 * 40) {
                  st.radius = Math.min(22, st.radius + 0.6);
                  st.life = 0; // Refresh drying lifetime
                  st.alpha = Math.min(0.65, st.alpha + 0.06);
                  merged = true;
                  break;
                }
              }
            }

            // Spawn new wet track segment if none exists at current position
            if (!merged && world.stains.length < 400) {
              world.stains.push({
                id: `w_track_${Math.floor(sweepCenterX)}_${Math.floor(sweepCenterY)}`,
                x: sweepCenterX + (Math.random() - 0.5) * 12,
                y: sweepCenterY + (Math.random() - 0.5) * 12,
                radius: 8 + nozPressureFactor * 4,
                maxRadius: 20,
                type: 'water',
                alpha: 0.55,
                life: 0,
                maxLife: 45,
                onFire: false,
                fireIntensity: 0
              });
            }
          }
        }
      }
    }
  }

  if (fuel.detonation || fuel.fuelQuality < 50) {
    eng.engineKnocking = true;
    if (eng.engineRunning && Math.random() < 0.08) {
      // Backfire sparks at exhaust pipe
      world.particles.push({
        x: exhaustAnchor.x,
        y: exhaustAnchor.y,
        vx: -cosA * 60 + (Math.random() * 20 - 10),
        vy: -sinA * 60 + (Math.random() * 20 - 10),
        radius: 2 + Math.random() * 2,
        color: '#f97316',
        alpha: 0.9,
        life: 0,
        maxLife: 0.15,
        type: 'spark'});
      if (car.isPlayerControlled) {
        sound.playDetonation({ x: exhaustAnchor.x, y: exhaustAnchor.y });
      }
    }
  }

  // --- REALISTIC VEHICLE EXHAUST SMOKE EMISSION ---
  emitVehicleExhaust(car, dt, world);

  // --- VEHICLE FIRE SPREAD & DYNAMIC MULTI-MINUTE LIFECYCLE (210s) ---
  const isFireActive = (dmg.underHoodSmolder || dmg.engineFire || dmg.fuelTankFire || dmg.cabinFire) && !dmg.isFullyBurnt;
  if (isFireActive) {
    dmg.fireTimer = (dmg.fireTimer || 0) + dt;
    const t = dmg.fireTimer;
    const isRearOrigin = dmg.fireOrigin === 'rear'|| (dmg.fuelTankFire && !dmg.engineFire && t < 70.0);

    // Continuous fuel tank draining & feeding the ground puddle beneath the car
    if (fuel.tankLevel > 0 && (dmg.fuelTankFire || dmg.fuelTankBurntThrough || dmg.cabinFire || t > 35.0)) {
      // Tank drains gasoline under the vehicle (fuel burns off gradually over minutes)
      const drainRate = (dmg.fuelTankBurntThrough ? 0.38 : 0.18) * dt;
      fuel.tankLevel = Math.max(0, fuel.tankLevel - drainRate);

      // Periodically spawn / grow burning fuel puddles under the fuel tank & chassis
      const burnLeakType: FluidStainType = fuel.fuelType === 'diesel' ? 'diesel' : 'fuel';
      if (Math.random() < 9.0 * dt) {
        addOrGrowFluidStain(world, fuelAnchor.x + (Math.random() * 8 - 4), fuelAnchor.y + (Math.random() * 8 - 4), burnLeakType);
      }
    }

    // Ground puddle ignition and life refresh under burning car
    if (world.stains) {
      for (const st of world.stains) {
        if (st.type === 'fuel' || st.type === 'diesel' || st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'alcohol') {
          const dx = st.x - car.x;
          const dy = st.y - car.y;
          if (Math.hypot(dx, dy) < car.length * 0.48 + st.radius) {
            st.onFire = true;
            st.fireIntensity = Math.max(st.fireIntensity || 0.4, 0.85);
            // Refresh puddle lifespan while fuel is actively dripping from burning vehicle!
            if (fuel.tankLevel > 0) {
              st.life = Math.max(0, st.life - 12.0 * dt);
            }
            dmg.groundPuddleIgnited = true;
          }
        }
      }
    }

    if (isRearOrigin) {
      // =======================================================================
      // ТРАЕКТОРИЯ 1: ВОЗГОРАНИЕ СЗАДИ (БЕНЗОБАК / ТОПЛИВОПРОВОД / ДНИЩЕ)
      // Пострадавшая машина, удар в корму или бок в районе бака.
      // Двигатель спереди цел и не горит! Огонь питается вытекающим бензином.
      // =======================================================================
      if (t < 20.0) {
        // ЭТАП 1: Горение бензобака и лужи под кормой (0–20 сек)
        // Огонь бушует сзади и под днищем, капот цел, мотор спереди не дымит!
        dmg.fuelTankFire = true;
        dmg.engineFire = false;
        dmg.underHoodSmolder = false;
        dmg.cabinFire = false;
        dmg.fireProgress = Math.min(0.25, 0.12 + (t / 20.0) * 0.13);
        dmg.fireIntensity = 0.65;
        car.cabinSmoke = Math.min(25, (t / 20.0) * 25); // дым начинает подсасываться сзади
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 70, 20, dt);
      } else if (t < 60.0) {
        // ЭТАП 2: Прогорание бака и прорыв через багажник в салон (20–60 сек)
        // Бак окончательно прогорает / плавится, разливая остатки бензина под днищем
        if (!dmg.fuelTankBurntThrough) {
          dmg.fuelTankBurntThrough = true;
          fuel.tankPunctured = true;
          dmg.rearGlassCracked = true;
        }
        const p2 = (t - 20.0) / 40.0;
        dmg.fireProgress = 0.25 + p2 * 0.30; // 0.25 to 0.55
        dmg.fireIntensity = 0.90;

        // Дым и температура в салоне нарастают с задней части
        car.cabinSmoke = Math.min(100, 25 + p2 * 75);
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 150 + p2 * 250, 12, dt);

        if (t > 42.0 && !dmg.cabinFire) {
          dmg.cabinFire = true;
        }
      } else if (t < 135.0) {
        // ЭТАП 3: Полномасштабный пожар всего кузова (60–135 сек)
        // Салон полностью охвачен пламенем, горят сиденья, шины, обшивка потолка
        dmg.cabinFire = true;
        dmg.fuelTankFire = true;
        dmg.windshieldCracked = true;
        if (t > 85.0 && !dmg.engineFire) {
          dmg.engineFire = true; // Пламя охватывает и переднюю панель с капотом
          eng.engineRunning = false;
          eng.isSeized = true;
        }
        const p3 = (t - 60.0) / 75.0;
        dmg.fireProgress = 0.55 + p3 * 0.30; // 0.55 to 0.85
        dmg.fireIntensity = 1.0;
        car.cabinSmoke = 100;
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 650 + p3 * 200, 10, dt);
        if (dmg.engineFire) {
          eng.temperature = approachTemp(eng.temperature, 600, 15, dt);
          car.engineTemp = eng.temperature;
        }
        eng.engineHealth = 0;
      } else if (t < 195.0) {
        // ЭТАП 4: Догорание обшивки, резины и каркаса (135–195 сек)
        const p4 = (t - 135.0) / 60.0;
        dmg.fireProgress = 0.85 + p4 * 0.15;
        dmg.fireIntensity = Math.max(0.15, 1.0 - p4 * 0.75); // пламя постепенно спадает
        car.cabinSmoke = 100;
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 200 + (1 - p4) * 450, 20, dt);
        eng.temperature = approachTemp(eng.temperature, 250 + (1 - p4) * 350, 25, dt);
        car.engineTemp = eng.temperature;
      } else {
        // ЭТАП 5: Обугленный остов (195+ сек)
        dmg.isFullyBurnt = true;
        dmg.fuelTankFire = false;
        dmg.cabinFire = false;
        dmg.engineFire = false;
        dmg.underHoodSmolder = false;
        dmg.fireIntensity = 0;
        car.cabinSmoke = 0;
      }
    } else {
      // =======================================================================
      // ТРАЕКТОРИЯ 2: ВОЗГОРАНИЕ СПЕРЕДИ (МОТОРНЫЙ ОТСЕК / РАМПА)
      // Влетевшая передом машина. Очаг под капотом.
      // =======================================================================
      if (t < 15.0) {
        // ЭТАП 1: Тление под капотом (0–15 сек)
        dmg.underHoodSmolder = true;
        dmg.engineFire = false;
        dmg.cabinFire = false;
        dmg.fuelTankFire = false;
        dmg.engineSmoking = true;
        dmg.fireProgress = Math.min(0.15, (t / 15.0) * 0.15);
        dmg.fireIntensity = 0.05;
        eng.temperature = Math.max(eng.temperature, 95 + (t / 15.0) * 25);
        car.engineTemp = eng.temperature;
        car.cabinSmoke = 0;
      } else if (t < 48.0) {
        // ЭТАП 2: Открытое пламя в моторном отсеке (15–48 сек)
        if (!dmg.engineFire) {
          dmg.engineFire = true;
          dmg.underHoodSmolder = false;
        }
        const p2 = (t - 15.0) / 33.0;
        dmg.fireProgress = 0.15 + p2 * 0.30; // 0.15 to 0.45
        dmg.fireIntensity = Math.min(1.0, 0.3 + p2 * 0.5);
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 40 + p2 * 260, 14, dt);
        car.cabinSmoke = Math.min(100, p2 * 100);
        eng.temperature = Math.max(eng.temperature, approachTemp(eng.temperature, 250 + p2 * 350, 8, dt));
        car.engineTemp = eng.temperature;
        eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - 15 * dt);

        if (t > 22.0 && eng.engineRunning) {
          eng.engineRunning = false;
          eng.engineStalled = true;
          eng.isSeized = true;
          eng.starterWorking = false;
        }
      } else if (t < 95.0) {
        // ЭТАП 3: Прорыв через моторный щит в салон и перегрев магистралей (48–95 сек)
        if (!dmg.cabinFire) {
          dmg.cabinFire = true;
          dmg.windshieldCracked = true;
          dmg.hoodBuckled = true;
        }
        // На 65-й секунде огонь доходит по топливопроводу до бака, бак прогорает
        if (t > 65.0 && !dmg.fuelTankBurntThrough) {
          dmg.fuelTankBurntThrough = true;
          dmg.fuelTankFire = true;
          fuel.tankPunctured = true;
        }
        const p3 = (t - 48.0) / 47.0;
        dmg.fireProgress = 0.45 + p3 * 0.35; // 0.45 to 0.80
        dmg.fireIntensity = 1.0;
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 300 + p3 * 450, 10, dt);
        eng.temperature = approachTemp(eng.temperature, 650, 10, dt);
        car.engineTemp = eng.temperature;
        car.cabinSmoke = 100;
        eng.engineHealth = 0;
      } else if (t < 165.0) {
        // ЭТАП 4: Полномасштабный инферно (95–165 сек)
        dmg.cabinFire = true;
        dmg.engineFire = true;
        dmg.fuelTankFire = true;
        dmg.rearGlassCracked = true;
        const p4 = (t - 95.0) / 70.0;
        dmg.fireProgress = 0.80 + p4 * 0.15; // 0.80 to 0.95
        dmg.fireIntensity = 1.0;
        car.cabinSmoke = 100;
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 780, 12, dt);
        eng.temperature = approachTemp(eng.temperature, 700, 12, dt);
        car.engineTemp = eng.temperature;
      } else if (t < 215.0) {
        // ЭТАП 5: Затухание и обугливание каркаса (165–215 сек)
        const p5 = (t - 165.0) / 50.0;
        dmg.fireProgress = 0.95 + p5 * 0.05;
        dmg.fireIntensity = Math.max(0.1, 1.0 - p5 * 0.8);
        car.cabinSmoke = 100;
        car.heaterTemp = approachTemp(car.heaterTemp ?? 20, 150 + (1 - p5) * 600, 20, dt);
        eng.temperature = approachTemp(eng.temperature, 200 + (1 - p5) * 500, 25, dt);
        car.engineTemp = eng.temperature;
      } else {
        // ЭТАП 6: Полное выгорание
        dmg.isFullyBurnt = true;
        dmg.engineFire = false;
        dmg.cabinFire = false;
        dmg.fuelTankFire = false;
        dmg.underHoodSmolder = false;
        dmg.fireIntensity = 0;
        car.cabinSmoke = 0;
      }
    }
  }

  // Flames out (put out or burnt out): hot cabin air and engine bay shed heat quickly instead of lingering
  if (!isFireActive) {
    const outsideForCooling = typeof world?.outsideTemp === 'number' ? world.outsideTemp : 14;
    if (typeof car.heaterTemp === 'number' && car.heaterTemp > 60) {
      car.heaterTemp = approachTemp(car.heaterTemp, outsideForCooling, 12, dt);
    }
    if (eng.temperature > 145) {
      eng.temperature = approachTemp(eng.temperature, 145, 10, dt);
      car.engineTemp = eng.temperature;
    }
  }

  // --- CHAIN REACTION LOGIC FOR ADJACENT VEHICLES ---
  // A neighboring vehicle can ONLY ignite if:
  // 1. Proximity < 1.5m to open flame torch for 45-60 continuous seconds, OR
  // 2. Burning fuel puddle directly reaches its fuel tank
  if (!dmg.isFullyBurnt && !dmg.engineFire && !dmg.underHoodSmolder && !dmg.cabinFire && !dmg.fuelTankFire) {
    let nearOpenFlame = false;
    if (world.vehicles) {
      for (const other of world.vehicles) {
        if (other !== car && other.damage && (other.damage.engineFire || other.damage.cabinFire || other.damage.fuelTankFire) && !other.damage.isFullyBurnt) {
          const distCenters = Math.hypot(other.x - car.x, other.y - car.y);
          const gap = Math.max(0, distCenters - (car.length + other.length) * 0.42);
          // 1.5 meters is ~18-20 pixels
          if (gap < 20) {
            nearOpenFlame = true;
            break;
          }
        }
      }
    }

    if (nearOpenFlame) {
      car.externalHeatTimer = (car.externalHeatTimer || 0) + dt;
      // After 50 seconds of continuous severe heat exposure (45-60s range)
      if (car.externalHeatTimer >= 50.0) {
        dmg.underHoodSmolder = true;
        dmg.fireTimer = 0;
        dmg.engineSmoking = true;
        car.externalHeatTimer = 0;
      }
    } else if (car.externalHeatTimer && car.externalHeatTimer > 0) {
      car.externalHeatTimer = Math.max(0, car.externalHeatTimer - 0.5 * dt);
    }
  }

  // --- MODULE 5: 4-CORNER INDIVIDUAL SUSPENSION PHYSICS ---
  // Damaged front corner suspension increases localized rolling resistance and introduces asymmetric steering pull
  dmg.steeringDrift = (dmg.frontLeftSuspensionDamage - dmg.frontRightSuspensionDamage) * 1.0;
  
  if (dmg.wheelRubResistance > 0) {
    if (Math.abs(car.speed) > 0) {
      const rubDrag = Math.min(120, dmg.wheelRubResistance) * 1.5 * dt;
      if (car.speed > 0) car.speed = Math.max(0, car.speed - rubDrag);
      else car.speed = Math.min(0, car.speed + rubDrag);
    }
  }

  if (Math.abs(dmg.steeringDrift) > 0.01 && Math.abs(car.speed) > 10) {
    const pullRate = dmg.steeringDrift * (car.speed / 120) * 0.35 * dt;
    car.angle += pullRate;
  }
  
  // Rear suspension damage reduces rear lateral grip (consumed in updateVehiclePhysics).
  car.driftFactor = Math.min(1.0, (dmg.rearLeftSuspensionDamage + dmg.rearRightSuspensionDamage) / 2);
}

const _pedPropsScratch: StreetProp[] = [];
let _firePropsCacheWorld: GameWorld | null = null;
let _firePropsCacheLen = -1;
let _firePropsCache: StreetProp[] = [];

function getCachedFireProps(world: GameWorld): StreetProp[] {
  const props = world.props;
  if (!props) return _firePropsCache;
  if (_firePropsCacheWorld !== world || _firePropsCacheLen !== props.length) {
    _firePropsCacheWorld = world;
    _firePropsCacheLen = props.length;
    const list: StreetProp[] = [];
    for (let i = 0; i < props.length; i++) {
      const pType = props[i].type as string;
      if (pType === 'camp_fire_pit' || pType === 'barrel_fire' || pType === 'wood_stove') {
        list.push(props[i]);
      }
    }
    _firePropsCache = list;
  }
  return _firePropsCache;
}

function normalizeAngleDelta(a: number): number {
  let d = a % (Math.PI * 2);
  if (d < -Math.PI) d += Math.PI * 2;
  if (d > Math.PI) d -= Math.PI * 2;
  return d;
}

/**
 * Synchronizes a passenger walking or sitting inside a moving vehicle/train carriage
 * with the parent's updated position, heading rotation, and local-frame velocity.
 */
export function syncPlayerWithMovingParent(
  player: Player,
  parent: Vehicle | RollingStockCar,
  isVehicle: boolean
): void {
  const parentVx = typeof (parent as any).vx === 'number'
    ? (parent as any).vx
    : Math.cos(parent.angle) * (parent.speed || 0);
  const parentVy = typeof (parent as any).vy === 'number'
    ? (parent as any).vy
    : Math.sin(parent.angle) * (parent.speed || 0);

  const track = (player as any)._parentTrack as
    | { id: string; angle: number; vx: number; vy: number }
    | undefined;

  if (track && track.id === parent.id) {
    const dAngle = normalizeAngleDelta(parent.angle - track.angle);
    if (Math.abs(dAngle) > 1e-7) {
      player.angle = normalizeAngleDelta(player.angle + dAngle);
      if (player.aimAngle !== undefined) {
        player.aimAngle = normalizeAngleDelta(player.aimAngle + dAngle);
      }
      const c = Math.cos(dAngle);
      const s = Math.sin(dAngle);
      const nvx = (player.vx || 0) * c - (player.vy || 0) * s;
      const nvy = (player.vx || 0) * s + (player.vy || 0) * c;
      player.vx = nvx;
      player.vy = nvy;
    }
    track.angle = parent.angle;
  } else {
    (player as any)._parentTrack = {
      id: parent.id,
      angle: parent.angle,
      vx: parentVx,
      vy: parentVy,
    };
  }

  const cos = Math.cos(parent.angle);
  const sin = Math.sin(parent.angle);
  const seat = player.sittingState;
  const isSeatedInParent = Boolean(
    seat &&
    seat.targetId === parent.id &&
    ((isVehicle && seat.type === 'bus_seat') || (!isVehicle && seat.type === 'train_seat'))
  );

  if (isSeatedInParent && seat) {
    const lx = seat.localX ?? 0;
    const ly = seat.localY ?? 0;
    player.x = parent.x + lx * cos - ly * sin;
    player.y = parent.y + lx * sin + ly * cos;
    player.angle = normalizeAngleDelta(parent.angle + (seat.angle || 0));
    player.aimAngle = player.angle;
    seat.worldX = player.x;
    seat.worldY = player.y;
    if (isVehicle) {
      player.busLocalX = lx;
      player.busLocalY = ly;
    } else {
      player.carLocalX = lx;
      player.carLocalY = ly;
    }
    if ((player as any)._parentTrack) {
      (player as any)._parentTrack.vx = parentVx;
      (player as any)._parentTrack.vy = parentVy;
    }
  } else if ((isVehicle && player.insideBusId === parent.id) || (!isVehicle && player.insideCarId === parent.id)) {
    const lx = isVehicle ? (player.busLocalX ?? 0) : (player.carLocalX ?? 0);
    const ly = isVehicle ? (player.busLocalY ?? 0) : (player.carLocalY ?? 0);
    player.x = parent.x + lx * cos - ly * sin;
    player.y = parent.y + lx * sin + ly * cos;
  }
}

const _pedTreesScratch: Tree[] = [];

export function updatePlayerPedestrianPhysics(
  player: Player,
  input: InputState,
  buildings: Building[],
  dt: number,
  cameraAngle: number = 0,
  worldWidth: number = 52000,
  worldHeight: number = 30000,
  world?: GameWorld,
  vehGrid?: any,
  propsGrid?: any,
  treeGrid?: SpatialGrid<Tree>
) {
  if (player.isInVehicle) return;

  const effectiveWorldW = world?.width ?? worldWidth;
  const effectiveWorldH = world?.height ?? worldHeight;

  // FLYING / NOCLIP CREATIVE MODE
  if (player.isFlying) {
    let moveX = 0;
    let moveY = 0;
    if (input.forward) moveY -= 1;
    if (input.backward) moveY += 1;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;
    if ((moveX || moveY) && typeof input.moveAxisX === 'number' && typeof input.moveAxisY === 'number') {
      moveX = input.moveAxisX;
      moveY = input.moveAxisY;
    }

    const len = Math.hypot(moveX, moveY);
    const flySpeed = input.sprint ? 800 : 350; // Super fast fly when holding Shift

    if (len > 0.01) {
      moveX /= len;
      moveY /= len;

      const rotAngle = cameraAngle + Math.PI / 2;
      const cos = Math.cos(rotAngle);
      const sin = Math.sin(rotAngle);
      const worldMoveX = moveX * cos - moveY * sin;
      const worldMoveY = moveX * sin + moveY * cos;

      player.vx = worldMoveX * flySpeed;
      player.vy = worldMoveY * flySpeed;
      player.angle = Math.atan2(worldMoveY, worldMoveX);
      player.speed = flySpeed;
    } else {
      player.vx *= 0.8;
      player.vy *= 0.8;
      player.speed = Math.hypot(player.vx, player.vy);
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.walkCycle += dt * 12;
    return; // Completely bypass all building/vehicle/map collision logic when flying!
  }
  
  if (player.isFainting || player.isHospitalized || player.isSleeping) {
    player.vx = 0;
    player.vy = 0;
    return;
  }

  // Active Sitting Posture Physics (Сидение в кресле автобуса, поезда или квартиры)
  let justStoodUp = false;
  if (player.sittingState) {
    const seat = player.sittingState;
    // Check if player intended to stand up via WASD / Space movement
    if (input.forward || input.backward || input.left || input.right || input.jump || input.handbrake) {
      player.sittingState = null;
      justStoodUp = true;
      player.aimAngle = player.angle;
      if (seat.type === 'bus_seat' && seat.targetId) {
        if (!player.insideBusId) player.insideBusId = seat.targetId;
        if (typeof seat.localX === 'number') player.busLocalX = seat.localX;
        if (typeof seat.localY === 'number') player.busLocalY = seat.localY;
      } else if (seat.type === 'train_seat' && seat.targetId) {
        if (!player.insideCarId) player.insideCarId = seat.targetId;
        if (typeof seat.localX === 'number') player.carLocalX = seat.localX;
        if (typeof seat.localY === 'number') player.carLocalY = seat.localY;
      }
      sound.playUseItem();
    } else {
      // First-principles physiological recovery while sitting:
      // Restores acute energy, clears oxygen debt and slowly eases muscle fatigue
      if (player.needs && player.needs.energy < 100) {
        player.needs.energy = Math.min(100, player.needs.energy + dt * 1.2);
      }
      if (player.bodyState) {
        player.bodyState.oxygenDebt = Math.max(0, (player.bodyState.oxygenDebt || 0) - dt * 6.0);
        player.bodyState.muscleFatigue = Math.max(0, (player.bodyState.muscleFatigue || 0) - dt * 1.2);
        if (player.bodyState.painLevel > 0) {
          player.bodyState.painLevel = Math.max(0, player.bodyState.painLevel - dt * 0.25);
        }
      }

      // Update position relative to moving parent vehicle / train carriage, or stationary furniture
      if ((seat.type === 'bus_seat' || seat.type === 'train_seat') && seat.targetId && world) {
        const parent = seat.type === 'bus_seat'
          ? (world.vehicles || []).find(v => v.id === seat.targetId)
          : (world.rollingStock || []).find(c => c.id === seat.targetId);
        if (parent) {
          syncPlayerWithMovingParent(player, parent, seat.type === 'bus_seat');
        } else {
          player.sittingState = null;
          if (seat.type === 'bus_seat') player.insideBusId = null;
          else player.insideCarId = null;
          (player as any)._parentTrack = undefined;
        }
      } else {
        player.x = seat.worldX;
        player.y = seat.worldY;
        player.angle = seat.angle || player.angle;
      }

      player.vx = 0;
      player.vy = 0;
      player.speed = 0;
      player.z = 0;
      player.vz = 0;
      player.isJumping = false;
      (player as any)._currentSlopeGrade = 0;
      return;
    }
  }

  // Resolve active interior space (bus/GAZelle saloon, train carriage, or building floor)
  // All spaces share the single unified street locomotion physics below; only environmental effects & spatial constraints differ.
  const insideBus = player.insideBusId && world
    ? (world.vehicles || []).find(v => v.id === player.insideBusId) ?? null
    : null;
  if (player.insideBusId && !insideBus) player.insideBusId = null;

  const insideCar = !insideBus && player.insideCarId && world
    ? (world.rollingStock || []).find(c => c.id === player.insideCarId) ?? null
    : null;
  if (player.insideCarId && !insideCar) player.insideCarId = null;

  const insideBld = !insideBus && !insideCar && player.isInsideBuilding && player.insideBuildingId && world
    ? world.buildings.find(b => b.id === player.insideBuildingId) ?? null
    : null;

  const isIndoors = Boolean(insideBus || insideCar || insideBld);
  if (!insideBus && !insideCar) {
    (player as any)._parentTrack = undefined;
  } else if (insideCar) {
    // Trains advance before player physics; apply carriage rotation to player heading & local velocity now
    syncPlayerWithMovingParent(player, insideCar, false);
  }

  // Decay jump recovery cooldown & landing knee compression
  if ((player.jumpCooldown || 0) > 0) {
    player.jumpCooldown = Math.max(0, (player.jumpCooldown || 0) - dt);
  }
  if ((player.landingImpact || 0) > 0) {
    player.landingImpact = Math.max(0, (player.landingImpact || 0) - dt * 3.8);
  }
  // Clear legacy dash flag cleanly
  player.isDashing = false;
  player.dashTimer = 0;

  let moveX = 0;
  let moveY = 0;
  if (!player.isFainting) {
    if (input.forward) moveY -= 1;
    if (input.backward) moveY += 1;
    if (input.left) moveX -= 1;
    if (input.right) moveX += 1;
    if ((moveX || moveY) && typeof input.moveAxisX === 'number' && typeof input.moveAxisY === 'number') {
      moveX = input.moveAxisX;
      moveY = input.moveAxisY;
    }
  }

  const len = Math.hypot(moveX, moveY);

  // Check leg injuries (thigh, shin, foot) for speed penalties, limping, and jump restrictions
  const bp = player.bodyState?.bodyParts;
  const leftLegParts = bp ? [...(bp.leftLeg || []), ...(bp.leftShin || []), ...(bp.leftFoot || [])] : [];
  const rightLegParts = bp ? [...(bp.rightLeg || []), ...(bp.rightShin || []), ...(bp.rightFoot || [])] : [];
  const leftFractured = leftLegParts.some(i => i.type === 'fracture' && !i.treated);
  const rightFractured = rightLegParts.some(i => i.type === 'fracture' && !i.treated);
  const isDoubleFracture = leftFractured && rightFractured;
  const hasFracture = leftFractured || rightFractured;
  const hasLegInjury =
    leftLegParts.some(i => !i.treated && i.type !== 'abrasion') ||
    rightLegParts.some(i => !i.treated && i.type !== 'abrasion');
  const legPenalty = isDoubleFracture ? 0.10 : (hasFracture ? 0.24 : (hasLegInjury ? 0.58 : 1.0));

  // Calculate realistic carried weight and bulky hands penalty
  const carriedWeight = getPlayerTotalCarriedWeight(player);
  const leftBulky = !!(player.leftHandItem && (player.leftHandItem.volume || 0) >= 10);
  const rightBulky = !!(player.rightHandItem && (player.rightHandItem.volume || 0) >= 10);
  const isCarryingBulky = leftBulky || rightBulky;

  // Weight penalty (75 kg adult baseline):
  // 0 - 8 kg: 1.0 (unencumbered)
  // 8 - 25 kg: 1.0 -> 0.78
  // 25 - 45 kg: 0.78 -> 0.50
  // 45 - 80 kg: 0.50 -> 0.16
  // 80+ kg: down to 0.05 crawl
  let weightPenalty = 1.0;
  if (carriedWeight > 8) {
    if (carriedWeight <= 25) {
      weightPenalty = 1.0 - ((carriedWeight - 8) / 17) * 0.22;
    } else if (carriedWeight <= 45) {
      weightPenalty = 0.78 - ((carriedWeight - 25) / 20) * 0.28;
    } else if (carriedWeight <= 80) {
      weightPenalty = 0.50 - ((carriedWeight - 45) / 35) * 0.34;
    } else {
      weightPenalty = Math.max(0.05, 0.16 - ((carriedWeight - 80) / 40) * 0.11);
    }
  }
  if (isCarryingBulky) {
    weightPenalty *= 0.84;
  }

  // Clothing bulk & boot weight mobility penalty
  let mPenalty = 0;
  if (player.equippedClothing) {
    for (const slot of Object.values(player.equippedClothing)) {
      for (const item of Object.values(slot || {})) {
        if (item && item.clothingStats) mPenalty += item.clothingStats.mobilityPenalty || 0;
      }
    }
  }

  // Sprint hysteresis gate (avoids frame oscillation near zero stamina)
  const curEnergy = player.needs?.energy ?? 100;
  if (curEnergy <= 4.0) {
    (player as any)._sprintExhaustedLock = true;
  } else if (curEnergy >= 14.0) {
    (player as any)._sprintExhaustedLock = false;
  }
  const sprintAllowed = !(player as any)._sprintExhaustedLock;
  const canSprint = Boolean(input.sprint) && sprintAllowed && !hasLegInjury && carriedWeight < 42 && !isCarryingBulky;

  // Physiological fatigue, hydration, glycemic & temperature modulation of locomotion
  const energyFrac = Math.max(0, Math.min(1, curEnergy / 100));
  const oxygenDebt = player.bodyState?.oxygenDebt || 0;
  const muscleFatigue = player.bodyState?.muscleFatigue || 0;
  const sleepiness = player.needs?.sleepiness ?? 0;
  const hunger = player.needs?.hunger ?? 100;
  const thirst = player.needs?.thirst ?? 100;
  const coreTemp = player.bodyState?.temperature ?? 36.6;

  // Normal walk: 30 px/s (~1.875 m/s = 6.75 km/h); tired/starving/dehydrated walk tapers gently down to ~21 px/s (4.7 km/h)
  const walkPhysioMod =
    Math.max(0.70, 1.0 - (sleepiness > 75 ? 0.10 : 0) - (hunger < 18 ? 0.10 : 0) - (thirst < 20 ? 0.12 : 0) - (muscleFatigue / 100) * 0.10);
  // Sprint/Run taper: fresh peak 114 px/s (7.125 m/s = 25.65 km/h), fading smoothly into sustained run (~82 px/s) & jog (~54 px/s) as ATP/EPOC/fatigue shift
  const anaerobicCapacity = Math.max(
    0.15,
    (0.45 + 0.55 * Math.pow(energyFrac, 0.65)) *
    (1.0 - (oxygenDebt / 100) * 0.34) *
    (1.0 - (muscleFatigue / 100) * 0.25) *
    (thirst < 25 ? 0.84 : 1.0) *
    (hunger < 18 ? 0.86 : 1.0) *
    (coreTemp < 35.3 ? 0.82 : 1.0)
  );
  let sprintBasePx = 54 + (114 - 54) * Math.min(1.0, anaerobicCapacity);
  let walkBasePx = 30 * walkPhysioMod;
  if (insideBus) {
    walkBasePx = Math.min(walkBasePx, 25);
    sprintBasePx = Math.min(sprintBasePx, 46);
  } else if (insideCar) {
    walkBasePx = Math.min(walkBasePx, 28);
    sprintBasePx = Math.min(sprintBasePx, 58);
  }

  const clothingFactor = Math.max(0.45, 1.0 - mPenalty * 0.0065);
  const mobilityFactor = clothingFactor * weightPenalty;
  let targetSpeed = (canSprint ? sprintBasePx : walkBasePx) * legPenalty * mobilityFactor;

  // Water Immersion, Wading & Swimming Physics (First-Principles Hydrodynamics - outdoors only)
  const isAirborne = Boolean(player.isJumping && (player.z || 0) > 0.02);
  const pWaterDepth = !isIndoors && world ? getUniversalWaterDepthAt(world, player.x, player.y) : 0;
  player.waterDepth = pWaterDepth;
  player.isWading = !isAirborne && pWaterDepth > 0.12 && pWaterDepth <= 0.85;
  player.isSwimming = !isAirborne && pWaterDepth > 0.85;

  let riverDriftVx = 0;
  let riverDriftVy = 0;

  if (!isAirborne && pWaterDepth > 0.06) {
    if (player.isSwimming) {
      // Advance rhythmic breaststroke / crawl stroke phase (treads water slowly when idle)
      const strokeRate = len > 0.01 ? (canSprint ? 5.2 : 3.6) : 1.7;
      player.swimStrokePhase = ((player.swimStrokePhase || 0) + dt * strokeRate) % (Math.PI * 2);
      // Breaststroke propulsion surge (~1.1-1.5 m/s = 18-24 px/s realistic swim speed)
      const strokeSurge = 1.0 + 0.24 * Math.max(-0.4, Math.sin(player.swimStrokePhase));
      targetSpeed = (canSprint ? 24 : 17.5) * clothingFactor * Math.max(0.45, weightPenalty) * strokeSurge;
    } else {
      // Non-linear hydrodynamic drag proportional to submerged limb cross-section
      const wadeResistance = Math.max(0.32, 1.0 - Math.pow(Math.min(1, pWaterDepth / 0.85), 1.15) * 0.62);
      targetSpeed *= wadeResistance;
    }

    // Emit dispersive capillary-gravity wave rings ONLY when physically moving or pulling a swim stroke
    const groundMoveSpeed = Math.hypot(player.vx || 0, player.vy || 0);
    const isSwimStrokePeak = Boolean(player.isSwimming) && Math.sin(player.swimStrokePhase || 0) > 0.72;
    if (!isWorldFreezing(world) && (groundMoveSpeed > 3.5 || (len > 0.05 && isSwimStrokePeak))) {
      emitWaterDisturbance(
        player.x,
        player.y,
        player.vx || 0,
        player.vy || 0,
        player.isSwimming ? 8.5 : 5.5,
        Math.min(0.95, 0.24 + pWaterDepth * 0.35 + groundMoveSpeed * 0.008),
        groundMoveSpeed > 18,
        'phys_player_step',
        player.isSwimming ? 160 : 120
      );
    }

    // Wetness accumulation while in water
    if (player.bodyState) {
      const soakRate = Math.min(1.5, pWaterDepth) * 42.0;
      player.bodyState.wetness = Math.min(100, (player.bodyState.wetness || 0) + soakRate * dt);
    }
    player.wetFootstepCount = 30;

    // Energy drain from wading and swimming (treading deep water also expends baseline effort)
    if (player.needs) {
      const swimStaminaDrain = player.isSwimming
        ? (len > 0.01 ? (canSprint ? 7.2 : 4.4) : 1.4) * dt
        : (len > 0.01 ? 1.8 * pWaterDepth : 0) * dt;
      player.needs.energy = Math.max(0, player.needs.energy - swimStaminaDrain);
    }

    // Compute river current advection velocity (applied whether moving or treading water)
    if (pWaterDepth > 0.14 && !isWorldFreezing(world)) {
      const river = getRiverWaterAt(player.x, player.y);
      if (river.inWater && !river.isBridge) {
        const currentCoupling = player.isSwimming ? 0.82 : Math.min(0.55, (pWaterDepth - 0.14) * 0.65);
        riverDriftVx = river.currentVx * currentCoupling;
        riverDriftVy = river.currentVy * currentCoupling;
      }
    }

    // Water splash particles
    if (len > 0.01 && world && world.particles && Math.random() < (player.isSwimming ? 0.55 : 0.30)) {
      world.particles.push({
        x: player.x + (Math.random() * 14 - 7),
        y: player.y + (Math.random() * 14 - 7),
        vx: (Math.random() * 20 - 10),
        vy: (Math.random() * 20 - 10),
        radius: player.isSwimming ? 2.5 + Math.random() * 2.5 : 1.8 + Math.random() * 1.8,
        color: '#bae6fd',
        alpha: 0.75,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.25,
        type: 'water_splash'
      });
    }
  } else if (!isIndoors && !isAirborne && pWaterDepth <= 0.05 && (player.wetFootstepCount || 0) > 0 && len > 0.01 && world) {
    const pAny = player as any;
    if (!pAny._footCoat) pAny._footCoat = createEmptySubstanceCoat();
    pAny._footCoat.water = Math.max(pAny._footCoat.water, Math.min(0.85, (player.wetFootstepCount || 0) / 30));
    player.wetFootstepCount = Math.max(0, (player.wetFootstepCount || 0) - dt * 14);
  }

  // Resolve Surface Traction, Rolling/Foot Resistance & Weather Cover
  let surfaceType = 'indoor';
  let surfaceGrip = 0.96;
  let surfaceSpeedMod = 1.0;
  let localSnowDepth = 0;
  let localSlush = 0;
  let localWetness = 0;
  let stepTempC = typeof world?.outsideTemp === 'number' ? world.outsideTemp : 14;

  if (!isIndoors && world) {
    const surf = getSurfaceTypeAt(world, player.x, player.y);
    surfaceType = surf.type;
    surfaceGrip = surf.grip;
    const ww = getEffectiveWeatherWeights(world);
    const isHardSurface = surfaceType === 'asphalt' || surfaceType === 'concrete' || surfaceType === 'rock';
    localSnowDepth = isHardSurface ? ww.roadSnowCover : ww.snowCover;
    localSlush = ww.slushLevel;
    localWetness = ww.surfaceWetness;
    const freezing = isWorldFreezing(world);

    // Check freezing puddles / black ice even on non-river spots
    let onIcePatch = surfaceType === 'ice';
    if (!onIcePatch && freezing && world.puddles && world.puddles.length > 0) {
      for (let i = 0; i < world.puddles.length; i++) {
        const pud = world.puddles[i];
        if (Math.hypot(player.x - pud.x, player.y - pud.y) < Math.max(pud.radiusX, pud.radiusY)) {
          onIcePatch = true;
          break;
        }
      }
    }
    if (!onIcePatch && ww.roadIceLevel > 0.30) {
      onIcePatch = true;
    }

    if (onIcePatch) {
      surfaceType = 'ice';
      surfaceGrip = 0.14;
      surfaceSpeedMod = 0.72;
    } else if (surfaceType === 'mud') {
      surfaceSpeedMod = 0.64;
      surfaceGrip = 0.46;
    } else if (surfaceType === 'sand') {
      surfaceSpeedMod = 0.76;
      surfaceGrip = 0.64;
    } else if (surfaceType === 'frozen_sand' || surfaceType === 'frozen_ground') {
      surfaceSpeedMod = 0.86;
      surfaceGrip = 0.72;
    } else if (surfaceType === 'dirt_road') {
      surfaceSpeedMod = 0.90;
      surfaceGrip = 0.78;
      if (localWetness > 0.35) {
        surfaceSpeedMod *= 0.85;
        surfaceGrip *= 0.70;
      }
    } else if (surfaceType === 'gravel_road') {
      surfaceSpeedMod = 0.94;
      surfaceGrip = 0.86;
    } else if (surfaceType === 'grass') {
      surfaceSpeedMod = surf.extraDrag > 15 ? 0.78 : 0.91;
      surfaceGrip = surf.extraDrag > 15 ? 0.64 : 0.86;
    } else {
      // Asphalt / Concrete
      surfaceSpeedMod = 1.0;
      surfaceGrip = localWetness > 0.25 ? 0.84 : 0.98;
    }

    if (localSnowDepth > 0.12 && surfaceType !== 'ice') {
      surfaceSpeedMod *= Math.max(0.66, 1.0 - localSnowDepth * 0.28);
      surfaceGrip *= Math.max(0.45, 1.0 - localSnowDepth * 0.44);
    } else if (localSlush > 0.15 && surfaceType !== 'ice') {
      surfaceSpeedMod *= Math.max(0.74, 1.0 - localSlush * 0.22);
      surfaceGrip *= Math.max(0.48, 1.0 - localSlush * 0.40);
    }
  }
  (player as any)._currentSurfaceType = surfaceType;

  // Authentic gait hitching / limping rhythm when walking with an injured leg or fracture
  if (hasLegInjury && len > 0.01 && !isAirborne) {
    const hitchRhythm = Math.sin(player.walkCycle * (hasFracture ? 3.5 : 2.2));
    if (hitchRhythm > (hasFracture ? 0.2 : 0.55)) {
      targetSpeed *= (isDoubleFracture ? 0.22 : (hasFracture ? 0.34 : 0.48));
    }

    // Pain shock & health drain from moving on untreated fractures
    if (hasFracture) {
      const shockDrain = isDoubleFracture ? 5.5 : 2.2;
      player.needs.health = Math.max(0, player.needs.health - shockDrain * dt);

      if (player.bodyState) {
        player.bodyState.painLevel = Math.min(100, (player.bodyState.painLevel || 0) + (isDoubleFracture ? 30 : 12) * dt);
        player.bodyState.shockLevel = Math.min(100, (player.bodyState.shockLevel || 0) + (isDoubleFracture ? 25 : 10) * dt);
      }

      if (!player.isHospitalized && !player.needsHospitalEvacuation && (player.needs.health <= 0 || (player.bodyState && player.bodyState.painLevel >= 95 && Math.random() < 0.35 * dt))) {
        player.needs.health = 0;
        player.isFainting = true;
        player.needsHospitalEvacuation = true;
        player.evacCause = 'fractures_shock';
        player.evacPhase = 'dispatch';
        player.hospitalEvacTimer = 0;
        if (player.isInVehicle) {
          player.isInVehicle = false;
          player.currentVehicleId = null;
        }
        sound.playGroan();
      }
    }
  }

  // Transform screen WASD input to world-space direction
  let worldMoveX = 0;
  let worldMoveY = 0;
  if (len > 0.01) {
    const nx = moveX / len;
    const ny = moveY / len;
    let rotAngle = cameraAngle + Math.PI / 2;

    // Panic & Fear spatial disorientation
    const panicLevel = player.bodyState?.panicLevel || 0;
    if (panicLevel > 10) {
      const panicNorm = Math.min(1.0, panicLevel / 100);
      const panicSwayAngle = Math.sin(Date.now() * 0.0038) * (panicNorm * 0.45) + Math.cos(Date.now() * 0.0075) * (panicNorm * 0.25);
      rotAngle += panicSwayAngle;
    }

    const cosM = Math.cos(rotAngle);
    const sinM = Math.sin(rotAngle);
    worldMoveX = nx * cosM - ny * sinM;
    worldMoveY = nx * sinM + ny * cosM;
  }

  // ---------------------------------------------------------------------------
  // TRUE BALLISTIC 3D VERTICAL JUMP (Space key on foot)
  // ---------------------------------------------------------------------------
  const wantsJump = Boolean(input.jump || input.handbrake);
  const truckBedLayout = insideBus ? getTruckBodyInteriorLayout(insideBus) : null;
  const inEnclosedVehicle = Boolean(insideCar || (insideBus && !(truckBedLayout && (truckBedLayout.isOpenBed || truckBedLayout.isTipper))));
  if (wantsJump && !justStoodUp && !inEnclosedVehicle && !player.isJumping && (player.jumpCooldown || 0) <= 0 && !player.isSwimming && pWaterDepth < 0.55) {
    if (hasFracture) {
      const nowMs = Date.now();
      const lastWarn = (player as any)._lastFractureJumpWarn || 0;
      if (nowMs - lastWarn > 2200) {
        (player as any)._lastFractureJumpWarn = nowMs;
        sound.playHurt();
        if (player.bodyState) {
          player.bodyState.painLevel = Math.min(100, (player.bodyState.painLevel || 0) + 8);
        }
        addPlayerNotification(player, 'Невозможно оттолкнуться для прыжка со сломанной ногой.', 'warning');
      }
    } else if (curEnergy >= 6) {
      const massRatio = Math.sqrt(75 / (75 + carriedWeight));
      const staminaJumpMod = 0.72 + 0.28 * Math.min(1, curEnergy / 70);
      const legJumpMod = hasLegInjury ? 0.62 : 1.0;
      const surfacePushMod = Math.max(0.74, Math.min(1.0, 0.74 + surfaceGrip * 0.26));
      // 3.25 m/s takeoff => ~0.54 m apex height & ~0.66 s realistic airborne arc under g = 9.81 m/s^2
      player.vz = 3.25 * massRatio * staminaJumpMod * legJumpMod * surfacePushMod;
      player.z = 0.015;
      player.isJumping = true;

      // Forward horizontal hurdle impulse when jumping while moving
      if (len > 0.01) {
        const curHVel = Math.hypot(player.vx, player.vy);
        const hurdleBoost = Math.max(curHVel, targetSpeed * surfaceSpeedMod * 1.12);
        player.vx = worldMoveX * hurdleBoost;
        player.vy = worldMoveY * hurdleBoost;
        player.angle = Math.atan2(worldMoveY, worldMoveX);
      }

      if (player.needs) {
        const jumpEnergyCost = 7.5 + carriedWeight * 0.12;
        player.needs.energy = Math.max(0, player.needs.energy - jumpEnergyCost);
      }
      if (player.bodyState) {
        player.bodyState.oxygenDebt = Math.min(100, (player.bodyState.oxygenDebt || 0) + 5.5 + carriedWeight * 0.08);
        player.bodyState.muscleFatigue = Math.min(100, (player.bodyState.muscleFatigue || 0) + 0.9);
      }

      sound.resume();
      sound.playJumpTakeoff(carriedWeight);

      if (!isIndoors && world && world.particles && pWaterDepth <= 0.03) {
        const pCount = localSnowDepth > 0.12 ? 4 : 3;
        for (let pi = 0; pi < pCount; pi++) {
          world.particles.push({
            x: player.x + (Math.random() * 6 - 3),
            y: player.y + (Math.random() * 6 - 3),
            vx: -player.vx * 0.25 + (Math.random() * 14 - 7),
            vy: -player.vy * 0.25 + (Math.random() * 14 - 7),
            radius: 2.2 + Math.random() * 1.4,
            targetRadius: 6.5 + Math.random() * 3.0,
            color: localSnowDepth > 0.12 ? '#e2e8f0' : '#a8a29e',
            alpha: 0.42,
            initialAlpha: 0.42,
            life: 0,
            maxLife: 0.34,
            type: 'dust'
          });
        }
      }
    }
  }

  // Integrate vertical Z ballistics when airborne
  if (player.isJumping) {
    player.vz = (player.vz || 0) - 9.81 * dt;
    player.z = (player.z || 0) + player.vz * dt;
    if (player.z <= 0) {
      const impactSpeed = Math.abs(player.vz || 0);
      player.z = 0;
      player.vz = 0;
      player.isJumping = false;
      player.jumpCooldown = 0.22;
      player.landingImpact = Math.max(0.35, Math.min(1.0, impactSpeed / 3.4));
      sound.playJumpLand(player.landingImpact, surfaceType, pWaterDepth);

      // Heavy overloaded / injured landing shock
      if (carriedWeight > 46 && player.bodyState) {
        player.bodyState.painLevel = Math.min(100, (player.bodyState.painLevel || 0) + (carriedWeight - 44) * 0.18);
      } else if (hasLegInjury && player.bodyState) {
        player.bodyState.painLevel = Math.min(100, (player.bodyState.painLevel || 0) + 5);
      }

      if (!isIndoors && world && world.particles) {
        if (pWaterDepth > 0.03) {
          emitWaterDisturbance(player.x, player.y, player.vx, player.vy, 9.0, 0.85, true, 'phys_player_land', 160);
        } else {
          for (let pi = 0; pi < 4; pi++) {
            world.particles.push({
              x: player.x + (Math.random() * 8 - 4),
              y: player.y + (Math.random() * 8 - 4),
              vx: Math.cos((pi / 4) * Math.PI * 2) * (10 + Math.random() * 8),
              vy: Math.sin((pi / 4) * Math.PI * 2) * (10 + Math.random() * 8),
              radius: 2.5 + Math.random() * 1.5,
              targetRadius: 8.0 + Math.random() * 3.0,
              color: localSnowDepth > 0.12 ? '#e2e8f0' : '#a8a29e',
              alpha: 0.40,
              initialAlpha: 0.40,
              life: 0,
              maxLife: 0.36,
              type: 'dust'
            });
          }
        }
      }
    }
  }

  // Terrain slope effect along travel direction
  let directionalSlopeGrade = 0;
  let slopeSpeedMod = 1.0;
  if (!isIndoors && len > 0.01 && !player.isSwimming) {
    const tSlope = getTerrainSlope(player.x, player.y);
    directionalSlopeGrade = tSlope.slopeX * worldMoveX + tSlope.slopeY * worldMoveY;
    if (directionalSlopeGrade > 0.005) {
      // Climbing uphill slows stride proportionally to slope steepness
      slopeSpeedMod = Math.max(0.54, 1.0 / (1.0 + directionalSlopeGrade * 2.1));
    } else if (directionalSlopeGrade < -0.005) {
      // Mild downhill assist (slippery on ice/mud)
      slopeSpeedMod = Math.min(surfaceGrip < 0.45 ? 1.18 : 1.12, 1.0 - directionalSlopeGrade * 0.55);
    }
  }
  (player as any)._currentSlopeGrade = directionalSlopeGrade;

  // Horizontal Velocity, Traction-Limited Acceleration & Ice/Mud Momentum Drift
  if (len > 0.01) {
    const finalTargetSpeed = targetSpeed * surfaceSpeedMod * slopeSpeedMod;
    const targetVx = worldMoveX * finalTargetSpeed + riverDriftVx;
    const targetVy = worldMoveY * finalTargetSpeed + riverDriftVy;

    // Ground traction limits how quickly we can accelerate, brake, or change direction;
    // Airborne phase retains ballistic inertia with subtle ~12% air steering control.
    const accelRate = player.isJumping
      ? 1.4
      : player.isSwimming
      ? 4.6
      : (1.6 + surfaceGrip * 10.4) * (canSprint ? 0.92 : 1.08);

    player.vx += (targetVx - player.vx) * Math.min(1.0, accelRate * dt);
    player.vy += (targetVy - player.vy) * Math.min(1.0, accelRate * dt);

    // Panic stumble velocity jitter
    const panicLevel = player.bodyState?.panicLevel || 0;
    if (panicLevel > 25 && !player.isJumping) {
      const panicJitter = (panicLevel / 100) * 18;
      player.vx += (Math.random() - 0.5) * panicJitter;
      player.vy += (Math.random() - 0.5) * panicJitter;
    }

    // Smooth body rotation toward movement direction
    const targetAngle = Math.atan2(worldMoveY, worldMoveX);
    let angleDiff = (targetAngle - player.angle) % (Math.PI * 2);
    if (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
    if (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
    const turnRate = player.isJumping ? 5.0 : (player.isSwimming ? 7.5 : (8.0 + surfaceGrip * 16.0));
    player.angle += angleDiff * Math.min(1.0, turnRate * dt);
  } else {
    // Deceleration / sliding friction towards ambient fluid velocity
    const settleRate = player.isJumping
      ? 0.25
      : player.isSwimming
      ? 3.8
      : (1.2 + surfaceGrip * 9.5);
    player.vx += (riverDriftVx - player.vx) * Math.min(1.0, settleRate * dt);
    player.vy += (riverDriftVy - player.vy) * Math.min(1.0, settleRate * dt);
    if (!player.isJumping && Math.hypot(player.vx - riverDriftVx, player.vy - riverDriftVy) < 0.8 && Math.hypot(riverDriftVx, riverDriftVy) < 0.5) {
      player.vx = 0;
      player.vy = 0;
    }

    // When standing still, smoothly rotate towards aimAngle (pointer / cursor direction)
    if (player.aimAngle !== undefined) {
      let angleDiff = (player.aimAngle - player.angle) % (Math.PI * 2);
      if (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      if (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      player.angle += angleDiff * Math.min(1.0, (player.isSwimming ? 7 : 18) * dt);
    }
  }

  // Inertial / centrifugal sway inside accelerating, braking, or sharply cornering vehicles
  const activeMovingParent = insideBus ?? insideCar;
  if (activeMovingParent && dt > 0.0001) {
    const curPVx = typeof (activeMovingParent as any).vx === 'number'
      ? (activeMovingParent as any).vx
      : Math.cos(activeMovingParent.angle) * (activeMovingParent.speed || 0);
    const curPVy = typeof (activeMovingParent as any).vy === 'number'
      ? (activeMovingParent as any).vy
      : Math.sin(activeMovingParent.angle) * (activeMovingParent.speed || 0);
    const track = (player as any)._parentTrack as
      | { id: string; angle: number; vx: number; vy: number }
      | undefined;

    if (track && track.id === activeMovingParent.id) {
      const dvx = curPVx - track.vx;
      const dvy = curPVy - track.vy;
      const ax = dvx / dt;
      const ay = dvy / dt;
      const accelMag = Math.hypot(ax, ay);
      const braceThreshold = 62; // ~0.4g human leg/handrail bracing threshold
      if (accelMag > braceThreshold) {
        const excessFrac = (accelMag - braceThreshold) / accelMag;
        const inertialScale = 0.28;
        const impX = -ax * excessFrac * inertialScale * dt;
        const impY = -ay * excessFrac * inertialScale * dt;
        const impMag = Math.hypot(impX, impY);
        const maxImpulse = 65;
        if (impMag > maxImpulse) {
          player.vx += (impX / impMag) * maxImpulse;
          player.vy += (impY / impMag) * maxImpulse;
        } else {
          player.vx += impX;
          player.vy += impY;
        }
        if (Math.hypot(dvx, dvy) > 140) {
          player.landingImpact = Math.max(player.landingImpact || 0, 0.45);
        }
      }
      track.vx = curPVx;
      track.vy = curPVy;
    } else {
      (player as any)._parentTrack = {
        id: activeMovingParent.id,
        angle: activeMovingParent.angle,
        vx: curPVx,
        vy: curPVy,
      };
    }
  }

  // Relative speed over ground (excluding river drift when swimming)
  const relVx = player.vx - riverDriftVx;
  const relVy = player.vy - riverDriftVy;
  const groundSpeed = Math.hypot(relVx, relVy);
  player.speed = Math.hypot(player.vx, player.vy);

  // Biomechanically locked walkCycle & All-Surface Footsteps
  if (!player.isJumping && !player.isSwimming && groundSpeed > 2.2) {
    // Natural human half-stride length scales from ~11.5 px (0.72 m) walking up to ~19.5 px (1.22 m) sprinting
    const stepLengthPx = 11.5 + Math.min(1.0, groundSpeed / 110) * 8.0;
    const prevWalkCycle = player.walkCycle;
    player.walkCycle += dt * (groundSpeed / stepLengthPx) * Math.PI;

    const isActivelyRunning = groundSpeed > 44 || canSprint;
    const speedRatio = groundSpeed / 30;

    if (Math.floor(prevWalkCycle / Math.PI) !== Math.floor(player.walkCycle / Math.PI)) {
      const pAny = player as any;
      if (!pAny._footCoat) pAny._footCoat = createEmptySubstanceCoat();
      const footCoat: SubstanceCoat = pAny._footCoat;
      const stepParity: -1 | 1 = (Math.floor(player.walkCycle / Math.PI) & 1) === 0 ? -1 : 1;

      if (world) {
        const feetOuter = player.equippedClothing?.feet?.outerwear;
        const shoeId = String(feetOuter?.originalCatalogId || feetOuter?.itemId || '').toLowerCase();
        const playerFootKind = !feetOuter
          ? 'barefoot'
          : shoeId.includes('winter') || shoeId.includes('valenk')
            ? 'winter_boots'
            : shoeId.includes('boot')
              ? 'boots'
              : shoeId.includes('loafer') || shoeId.includes('shoe')
                ? 'loafers'
                : shoeId.includes('sandal')
                  ? 'sandals'
                  : 'sneakers';
        const footLat = 2.35 * stepParity;
        const fx = player.x - Math.sin(player.angle) * footLat;
        const fy = player.y + Math.cos(player.angle) * footLat;

        emitEntityFootprint({
          world,
          x: fx,
          y: fy,
          angle: player.angle,
          kind: playerFootKind,
          side: stepParity,
          scale: 1.0,
          surfaceType: isIndoors ? 'indoor' : surfaceType,
          snowDepth: isIndoors ? 0 : localSnowDepth,
          slushLevel: isIndoors ? 0 : localSlush,
          isWetGround: !isIndoors && (localWetness > 0.22 || pWaterDepth > 0.02 || surfaceType === 'mud'),
          waterDepth: isIndoors ? 0 : pWaterDepth,
          coat: footCoat,
          slipDrag: isActivelyRunning ? 0.22 : 0.05,
        });
      }

      if (isIndoors) {
        sound.playDryFootstep('indoor', isActivelyRunning, speedRatio);
      } else if (world) {
        if (localSnowDepth > 0.10 && pWaterDepth <= 0.04) {
          sound.playSnowFootstep(stepTempC, isActivelyRunning, localSlush > 0.22 && stepTempC > -1.2);
        } else if (pWaterDepth > 0.02 || localWetness > 0.22 || localSlush > 0.15) {
          sound.playWetFootstep(pWaterDepth > 0.02, isActivelyRunning);
        } else {
          sound.playDryFootstep(surfaceType, isActivelyRunning, speedRatio);
        }
      }
    }

    // Footstep dust particles ONLY on dry non-snowy outdoor ground while running/striding fast
    const dustWw = !isIndoors && world ? getEffectiveWeatherWeights(world) : null;
    const isGroundDusty = !dustWw || (dustWw.surfaceWetness < 0.15 && dustWw.snowCover < 0.12 && dustWw.soilMoisture < 0.35);
    if (!isIndoors && groundSpeed > 52 && pWaterDepth <= 0.03 && world && isGroundDusty && Math.random() < 0.18) {
      world.particles.push({
        x: player.x,
        y: player.y,
        vx: (Math.random() * 14 - 7),
        vy: (Math.random() * 14 - 7),
        radius: 2.4 + Math.random() * 1.6,
        targetRadius: 8.0 + Math.random() * 3.5,
        color: '#a8a29e',
        alpha: 0.34,
        initialAlpha: 0.34,
        life: 0,
        maxLife: 0.30,
        type: 'dust'
      });
    }
  }

  // Apply unified velocity inside moving vehicle/carriage or building interior with anti-tunneling sub-steps
  const movingParent = insideBus ?? insideCar;
  if (movingParent) {
    const cos = Math.cos(movingParent.angle);
    const sin = Math.sin(movingParent.angle);
    const localDx = (player.vx * cos + player.vy * sin) * dt;
    const localDy = (-player.vx * sin + player.vy * cos) * dt;
    const subSteps = Math.max(1, Math.ceil(Math.hypot(localDx, localDy) / 2.0));
    const stepX = localDx / subSteps;
    const stepY = localDy / subSteps;
    const subDt = dt / subSteps;

    if (insideBus) {
      if (player.busLocalX === undefined) player.busLocalX = insideBus.length / 2 - 14;
      if (player.busLocalY === undefined) player.busLocalY = 5.5;
      for (let s = 0; s < subSteps; s++) {
        player.busLocalX += stepX;
        player.busLocalY += stepY;
        constrainPlayerToBusInterior(player, insideBus, subDt);
      }
      player.x = insideBus.x + player.busLocalX * cos - player.busLocalY * sin;
      player.y = insideBus.y + player.busLocalX * sin + player.busLocalY * cos;
    } else if (insideCar) {
      if (player.carLocalX === undefined) player.carLocalX = 0;
      if (player.carLocalY === undefined) player.carLocalY = 9;
      for (let s = 0; s < subSteps; s++) {
        player.carLocalX += stepX;
        player.carLocalY += stepY;
        constrainPlayerToCarInterior(player, insideCar, subDt);
      }
      player.x = insideCar.x + player.carLocalX * cos - player.carLocalY * sin;
      player.y = insideCar.y + player.carLocalX * sin + player.carLocalY * cos;
    }
    return;
  }

  if (insideBld) {
    const floor = player.currentFloor ?? 0;
    const layout = getBuildingLayout(insideBld, floor, player.insideApartmentId || undefined);
    const dx = player.vx * dt;
    const dy = player.vy * dt;
    const subSteps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 2.0));
    const stepX = dx / subSteps;
    const stepY = dy / subSteps;
    const subDt = dt / subSteps;
    for (let s = 0; s < subSteps; s++) {
      player.x += stepX;
      player.y += stepY;
      constrainPlayerToInterior(player, insideBld, layout, subDt);
    }
    return;
  }

  let newX = player.x + player.vx * dt;
  let newY = player.y + player.vy * dt;

  // Animal bodies. Resolved before walls and cars, so those have the last word on the player.
  const outOfAnimals = separatePlayerFromAnimals(world?.animals, newX, newY);
  newX = outOfAnimals.x;
  newY = outOfAnimals.y;

  // Collision with buildings
  const pedRadius = 4.6;
  for (const bld of buildings) {
    if (newX + pedRadius > bld.x && newX - pedRadius < bld.x + bld.width &&
        newY + pedRadius > bld.y && newY - pedRadius < bld.y + bld.height) {
      const res = checkPedestrianBuildingCollision(newX, newY, pedRadius, bld);
      newX = res.x;
      newY = res.y;
    }
  }

  // Explicit collision with Gas Station structural islands (including LPG island & propane tank)
  for (const sub of GAS_STATION_STRUCTURAL_SUB_BOXES) {
    if (newX + pedRadius > sub.x && newX - pedRadius < sub.x + sub.width &&
        newY + pedRadius > sub.y && newY - pedRadius < sub.y + sub.height) {
      const res = checkPedestrianBoxCollision(newX, newY, pedRadius, sub);
      newX = res.x;
      newY = res.y;
    }
  }

  // Collision with rolling stock (trains, passenger cars, locomotives, freight cars)
  if (world && world.rollingStock) {
    for (const car of world.rollingStock) {
      const col = checkPedestrianRollingStockCollision(newX, newY, pedRadius, car);
      if (col.collided) {
        newX = col.x;
        newY = col.y;
      }
    }
  }

  // Collision with vehicles
  if (world) {
    const nearbyVehicles = vehGrid ? vehGrid.queryRadius(newX, newY, 150) : world.vehicles;
    for (const car of nearbyVehicles) {
      const res = checkPedestrianVehicleCollision(newX, newY, pedRadius, car);
      if (res.collided) {
        newX = res.x;
        newY = res.y;

        // Calculate relative normal velocity (from car towards player along collision normal)
        const carVx = Math.cos(car.angle) * (car.speed || 0);
        const carVy = Math.sin(car.angle) * (car.speed || 0);
        const playerVx = player.vx || 0;
        const playerVy = player.vy || 0;

        const relVx = carVx - playerVx;
        const relVy = carVy - playerVy;

        const normX = res.normalX || 0;
        const normY = res.normalY || 0;

        // Projected impact velocity along the collision normal (px/s -> km/h)
        const normalImpactPxS = relVx * normX + relVy * normY;
        const impactSpeedKmh = Math.round(Math.max(0, normalImpactPxS) * PX_S_TO_SPEED_KMH);

        // ONLY apply impact trauma if the vehicle is ACTUALLY striking the player along the normal at >= 12 km/h!
        // Touching, brushing against, or walking into a parked/idling car applies ZERO damage.
        if (impactSpeedKmh >= 12 && player.needs) {
          const now = Date.now() / 1000;
          if (!player.lastHurtTime || now - player.lastHurtTime > 0.5) {
            player.lastHurtTime = now;
            const carType = car.type || '';
            const isTruck = carType.includes('truck') || carType.includes('bus') || carType.includes('cement') || carType.includes('garbage') || carType.includes('fire');
            
            let impactForce = impactSpeedKmh * 1.45;
            if (isTruck) impactForce *= 1.6;

            const impactAngle = Math.atan2(normY, normX);
            const impulseMag = Math.min(550, impactSpeedKmh * 7.0);
            player.vx += normX * impulseMag;
            player.vy += normY * impulseMag;

            if (!player.isInvincible && !player.isCleanMode) {
              distributeImpactDamage(player, impactForce, impactAngle, true);
              sound.playHurt();
            }
          }
        }
      }
    }
  }

  // Collision with props (streetlamps, trash cans, benches, kiosks, cemetery graves & fences, etc.)
  if (world) {
    const propsToCheck: StreetProp[] = propsGrid
      ? propsGrid.queryRadius(newX, newY, 85, _pedPropsScratch)
      : world.props;
    for (let pi = 0; pi < propsToCheck.length; pi++) {
      const prop = propsToCheck[pi];
      if (!propsGrid && (Math.abs(newX - prop.x) > 120 || Math.abs(newY - prop.y) > 120)) continue;
      const hitbox = getPropHitbox(prop);
      if (hitbox.shape === 'none') continue;
      if (prop.isBroken && hitbox.isWalkableWhenBroken) continue;

      if (hitbox.shape === 'circle') {
        const propRadius = hitbox.radius!;
        const dx = newX - prop.x;
        const dy = newY - prop.y;
        const distSq = dx * dx + dy * dy;
        const minDist = pedRadius + propRadius;

        if (distSq < minDist * minDist) {
          const dist = Math.sqrt(distSq);
          const overlap = minDist - dist;
          if (prop.type === 'cone' && dist > 0.0001) {
            const nx = dx / dist;
            const ny = dy / dist;
            prop.x -= nx * overlap * 0.65;
            prop.y -= ny * overlap * 0.65;
            newX += nx * overlap * 0.35;
            newY += ny * overlap * 0.35;
          } else if (dist > 0.0001) {
            newX += (dx / dist) * overlap;
            newY += (dy / dist) * overlap;
          } else {
            newX += minDist;
          }
        }
      } else if (hitbox.shape === 'box') {
        const pAngle = prop.angle || 0;
        const cosP = Math.cos(pAngle);
        const sinP = Math.sin(pAngle);

        if (hitbox.subBoxes) {
          const maxR = Math.hypot(hitbox.halfWidth || 0, hitbox.halfHeight || 0) + pedRadius + 2;
          const bdx = newX - prop.x;
          const bdy = newY - prop.y;
          if (bdx * bdx + bdy * bdy <= maxR * maxR) {
            for (let si = 0; si < hitbox.subBoxes.length; si++) {
              const sub = hitbox.subBoxes[si];
              const subX = prop.x + cosP * sub.lx - sinP * sub.ly;
              const subY = prop.y + sinP * sub.lx + cosP * sub.ly;
              const res = pushCircleOutOfPropBox(
                newX,
                newY,
                pedRadius,
                subX,
                subY,
                pAngle + (sub.angle || 0),
                sub.halfWidth,
                sub.halfHeight
              );
              if (res) {
                newX = res.x;
                newY = res.y;
              }
            }
          }
        } else {
          const res = pushCircleOutOfPropBox(
            newX,
            newY,
            pedRadius,
            prop.x,
            prop.y,
            pAngle,
            hitbox.halfWidth!,
            hitbox.halfHeight!
          );
          if (res) {
            newX = res.x;
            newY = res.y;
          }
        }
      }
    }
  }

  // Collision with tree trunks
  if (treeGrid) {
    const trunks = treeGrid.queryRadius(newX, newY, 24, _pedTreesScratch);
    for (let i = 0; i < trunks.length; i++) {
      const out = circleTrunkPush(trunks[i], newX, newY, pedRadius);
      if (out) {
        newX += out.x;
        newY += out.y;
      }
    }
  }

  // World bounds clamp (full world size including northern wilderness)
  const { minX: minWorldX, maxX: maxWorldX, minY: minWorldY, maxY: maxWorldY } =
    getWorldBounds({ width: effectiveWorldW, height: effectiveWorldH, features: world?.features }, 20);
  player.x = Math.max(minWorldX, Math.min(maxWorldX, newX));
  player.y = Math.max(minWorldY, Math.min(maxWorldY, newY));
}

// === WINDSHIELD FOGGING, CONDENSATION & EVAPORATION LOGIC ===

export interface AtmosphereState {
  outsideTemp: number;         // Ambient air temperature in °C
  wind: WorldWind;             // Unified atmospheric wind vector
  condensationFactor: number;  // 0.0 to 1.8 (water vapor condensation intensity into visible micro-droplets)
  dissipationRate: number;     // Dispersion & evaporation rate multiplier based on wind shear & temperature
  airDensityRatio: number;     // Archimedes buoyancy factor relative to 20°C
  isCold: boolean;             // outsideTemp < 12°C
  isFreezing: boolean;         // outsideTemp <= 2°C
}

/**
 * Updates the global atmospheric wind simulation vector based on weather weights,
 * macro direction shifts, and boundary layer multi-frequency turbulence.
 */
export function updateWorldWind(world: GameWorld, dt: number): WorldWind {
  const safeDt = Number.isFinite(dt) ? Math.min(0.1, Math.max(0.001, dt)) : 0.016;
  const weights = getEffectiveWeatherWeights(world);

  if (!world.wind) {
    const initSpeed = 22 * weights.clear 
      + 34 * weights.overcast 
      + 26 * weights.drizzle 
      + 72 * weights.rain 
      + 155 * weights.storm 
      + 38 * weights.snow 
      + 168 * weights.blizzard 
      + 6 * weights.fog;
    const initAngle = 0.42; // natural prevailing westerly/southwesterly wind
    world.wind = {
      speed: Math.max(5, initSpeed),
      angle: initAngle,
      vx: Math.cos(initAngle) * initSpeed,
      vy: Math.sin(initAngle) * initSpeed,
      gust: 1.0,
      targetAngle: initAngle,
      targetSpeed: initSpeed,
      turbulenceTimer: 0
    };
  }

  const wind = world.wind;
  wind.turbulenceTimer = (wind.turbulenceTimer || 0) + safeDt;
  const t = wind.turbulenceTimer;

  // Determine continuous target speed based on smooth weather profile (px/s, ~10 px/s = 3.6 km/h)
  let targetSpeed = 22 * weights.clear 
    + 34 * weights.overcast 
    + 26 * weights.drizzle 
    + 72 * weights.rain 
    + 155 * weights.storm 
    + 38 * weights.snow 
    + 168 * weights.blizzard 
    + 6 * weights.fog;
  targetSpeed = Math.max(5, Math.min(195, targetSpeed));
  wind.targetSpeed = targetSpeed;

  // Severe storms and blizzards accelerate wind transitions; calm weather changes lazily
  const stormFactor = Math.max(weights.storm, weights.blizzard);
  const steerRate = 0.35 + stormFactor * 0.45;
  wind.speed += (targetSpeed - wind.speed) * Math.min(1.0, steerRate * safeDt);

  // Slow macro shift in prevailing wind direction (squall fronts create stronger directional shifts)
  const shiftChance = (0.015 + stormFactor * 0.05) * safeDt;
  if (Math.random() < shiftChance) {
    const maxShift = 0.35 + stormFactor * 0.65;
    wind.targetAngle = (wind.targetAngle ?? wind.angle) + (Math.random() - 0.5) * maxShift;
  }
  if (wind.targetAngle !== undefined) {
    let diff = wind.targetAngle - wind.angle;
    while (diff < -Math.PI) diff += Math.PI * 2;
    while (diff > Math.PI) diff -= Math.PI * 2;
    wind.angle += diff * Math.min(1.0, 0.28 * safeDt);
  }

  // Multi-frequency boundary-layer turbulence (macro surge, convective eddy, high-freq buffeting)
  const gustFreq1 = 0.55 + stormFactor * 1.6;  // Long atmospheric wave (period ~5-11s)
  const gustFreq2 = 1.8 + stormFactor * 3.2;   // Intermediate eddy (period ~1.5-3.5s)
  const gustFreq3 = 4.5 + stormFactor * 5.8;   // Rapid micro-flutter (period ~0.6-1.4s)
  const gustMag = 0.14 + 0.52 * stormFactor + 0.18 * weights.rain;

  const rawGust = 1.0 
    + Math.sin(t * gustFreq1) * (gustMag * 0.52) 
    + Math.sin(t * gustFreq2 + 1.25) * (gustMag * 0.34) 
    + Math.cos(t * gustFreq3 + 2.70) * (gustMag * 0.14);
  wind.gust = Math.max(0.35, Math.min(2.35, rawGust));

  // Compute effective velocity vector
  const effectiveSpeed = wind.speed * wind.gust;
  wind.vx = Math.cos(wind.angle) * effectiveSpeed;
  wind.vy = Math.sin(wind.angle) * effectiveSpeed;

  return wind;
}

/**
 * Calculates ambient outside air temperature in °C based on time of day, calendar date, season, and weather.
 */
export function getOutsideTemperature(world: GameWorld, timeHour?: number): number {
  if (typeof (world as any)?.outsideTempOverride === 'number' && Number.isFinite((world as any).outsideTempOverride)) {
    return (world as any).outsideTempOverride;
  }
  let hour = 12;
  if (typeof timeHour === 'number' && Number.isFinite(timeHour)) {
    hour = timeHour;
  } else if (world && typeof world.timeHour === 'number' && Number.isFinite(world.timeHour)) {
    hour = world.timeHour;
  }

  const prevWeather = world?.previousWeather;
  const transition = typeof world?.weatherTransition === 'number' ? world.weatherTransition : 1.0;

  if (world?.calendar) {
    const cal = { ...world.calendar, timeHour: hour };
    const atmo = calculateClimateAtmosphere(cal, world.weather || 'clear', prevWeather, transition);
    return atmo.temperature;
  }

  // Fallback to default calendar state (October 8, 2026)
  const defaultCal = createInitialCalendarState(2026, 10, 8, hour);
  return calculateClimateAtmosphere(defaultCal, world?.weather || 'clear', prevWeather, transition).temperature;
}

/**
 * Computes thermodynamic atmospheric state: ambient temperature, wind, water vapor condensation curve,
 * and turbulent dispersion factors.
 */
export function getAtmosphereState(world: GameWorld, timeHour?: number): AtmosphereState {
  const safeHour = typeof timeHour === 'number' && Number.isFinite(timeHour)
    ? timeHour
    : (typeof world.timeHour === 'number' && Number.isFinite(world.timeHour) ? world.timeHour : 12);
  const outsideTemp = getOutsideTemperature(world, safeHour);
  const wind = world.wind || {
    speed: 24,
    angle: 0.38,
    vx: 22,
    vy: 9,
    gust: 1.0,
    targetAngle: 0.38,
    targetSpeed: 24
  };

  const isHumid = world.weather === 'rain' || world.weather === 'storm' || world.weather === 'fog' || world.weather === 'snow' || world.weather === 'blizzard' || world.weather === 'drizzle';
  // Clausius-Clapeyron condensation curve:
  // Starts gently below 12°C, reaches ~0.75 around 0°C, and caps at 1.2 in deep winter frost.
  let condensationFactor = Math.max(0, (12.0 - outsideTemp) / 16.0);
  if (isHumid) {
    condensationFactor += (world.weather === 'fog' ? 0.22 : 0.12);
  }
  condensationFactor = Math.min(1.2, condensationFactor);

  // Evaporation & turbulent mixing in ambient air:
  // Cold air slows water droplet evaporation modestly, while ambient turbulence & wind still disperse plumes quickly.
  const tempEvap = Math.max(0.70, Math.min(1.85, (outsideTemp + 24.0) / 30.0));
  const effectiveWindSpeed = wind.speed * (wind.gust ?? 1.0);
  const windDisperse = 1.0 + (effectiveWindSpeed / 55.0) * 1.15;
  const dissipationRate = tempEvap * windDisperse;

  const airDensityRatio = (273.15 + 20) / (273.15 + Math.max(-30, outsideTemp));

  return {
    outsideTemp,
    wind,
    condensationFactor,
    dissipationRate,
    airDensityRatio,
    isCold: outsideTemp < 12.0,
    isFreezing: outsideTemp <= 0.0
  };
}

/**
 * Updates windshield condensation / fogging level according to thermodynamic balance.
 * Returns normalized fog level strictly between 0.0 (crystal clear) and 1.0 (completely opaque).
 * 
 * 1. Accumulation factors (+ to fogging):
 *    - Cold glass condensation: ONLY occurs when outer glass is cold (outsideTemp < 14°C)
 *      or in humid weather (rain, storm, fog) where dew point is exceeded.
 *    - Wet clothing: evaporation from soaked clothes (player.wetness > 12) saturates cabin air.
 *    - Cold air blower: if heater is on but engineTemp < 55°C, cold damp air blows directly onto glass.
 *    - In warm, dry weather (>16°C, sunny/cloudy, dry clothes), glass DOES NOT fog, and natural dry air dissipates moisture.
 * 
 * 2. Evaporation factors (- to fogging):
 *    - Warm heater defroster: effective drying when engineTemp > 65°C.
 *    - Open window (windowOpen): draft equalizes humidity and clears fog.
 *    - Natural dry air ventilation: warm dry ambient air naturally evaporates fog.
 */
export function updateFog(
  car: Vehicle,
  player: Player | undefined,
  world: GameWorld,
  dt: number,
  timeHour: number = 12
): number {
  const safeDt = Number.isFinite(dt) ? dt : 0.016;
  const delta = Math.min(0.2, Math.max(0.0, safeDt));
  const safeHour = (typeof timeHour === 'number'&& Number.isFinite(timeHour)) ? timeHour : 12;
  if (world?.gameMode === 'freeroam') {
    car.fogLevel = 0.0;
    return 0.0;
  }
  if (delta <= 0) return (typeof car.fogLevel === 'number'&& Number.isFinite(car.fogLevel)) ? car.fogLevel : 0.0;

  // 1. Environmental inputs
  const outsideTemp = getOutsideTemperature(world, safeHour);
  const isRaining = world?.weather === 'rain'|| world?.weather === 'storm';
  const isHumidWeather = isRaining || world?.weather === 'fog';

  // 2. Engine temperature resolution (sync car.engineTemp and car.engineState.temperature)
  let engineTemp = typeof car.engineTemp === 'number'&& Number.isFinite(car.engineTemp)
    ? car.engineTemp
    : (typeof car.engineState?.temperature === 'number'&& Number.isFinite(car.engineState.temperature) ? car.engineState.temperature : 20);
  car.engineTemp = engineTemp;
  if (car.engineState) {
    car.engineState.temperature = engineTemp;
  }

  // 3. Occupancy & Respiration
  const isPlayerInside = !!(player && player.isInVehicle && player.currentVehicleId === car.id);
  let passengerCount = (car as any).passengers ?? 0;
  if (isPlayerInside) {
    passengerCount = Math.max(1, passengerCount);
  }

  // 4. Wet clothing evaporation
  let wetness = 0;
  if (isPlayerInside && player) {
    wetness = player.bodyState?.wetness ?? (player as any).wetness ?? 0;
  }
  const wetRatio = Math.max(0, Math.min(100, Number.isFinite(wetness) ? wetness : 0)) / 100;
  
  // Recirculation factor makes humidity accumulate 1.8x faster because we are breathing the same air
  const recircFactor = car.recircOn ? 1.8 : 1.0;
  const wetClothesRate = wetRatio > 0.12 ? (wetRatio - 0.12) * 0.045 * recircFactor : 0;

  // 5. Glass Temperature & Dew Point Check:
  // On warm dry days (outsideTemp >= 16°C, no rain, dry clothes), the windshield surface temperature
  // is well above dew point. Human breath disperses into the dry cabin air without condensing on glass.
  let isCondensationCondition = false;
  let coldGlassFactor = 0.0;

  if (outsideTemp < 14.0) {
    // Cold weather drops glass temp below cabin dew point
    isCondensationCondition = true;
    coldGlassFactor = Math.min(2.5, (14.0 - outsideTemp) / 8.0);
  } else if (isHumidWeather) {
    // Rain or fog pushes relative humidity near 100%
    isCondensationCondition = true;
    coldGlassFactor = isRaining ? 1.4 : 1.1;
  } else if (wetRatio > 0.20) {
    // Soaked clothing over-saturates cabin humidity
    isCondensationCondition = true;
    coldGlassFactor = 1.0;
  } else if (car.recircOn) {
    // Air recirculation causes gradual fogging even in warm weather due to moisture buildup
    isCondensationCondition = true;
    coldGlassFactor = 0.5;
  }

  // Respiration moisture only condenses when glass is cold or air is saturated
  const breathCondensationRate = isCondensationCondition
    ? passengerCount * 0.009 * (1.0 + coldGlassFactor) * recircFactor
    : (car.recircOn ? passengerCount * 0.004 : 0.0);

  // 6. Heater / Blower state
  const heaterMode = car.heaterMode || 'off';
  const fanSpeed = heaterMode === 'high'? 1.0 : heaterMode === 'med'? 0.65 : heaterMode === 'low'? 0.35 : 0.0;

  // A/C compressor is active when enabled, engine is running and fan speed is not zero
  const isAcActive = !!(car.acOn && car.engineState?.engineRunning && fanSpeed > 0);

  let coldBlowerFogRate = 0.0;
  let warmBlowerDryRate = 0.0;
  let acDryRate = 0.0;

  if (fanSpeed > 0) {
    if (engineTemp < 55) {
      // COLD BLOWER: When engineTemp < 55°C, heater core is cold and damp, blowing wet cold air directly onto glass
      const coldFraction = Math.max(0, Math.min(1.0, (55 - engineTemp) / 35));
      coldBlowerFogRate = fanSpeed * (0.016 + 0.032 * coldFraction);
      if (isAcActive) {
        coldBlowerFogRate *= 0.1; // A/C dries incoming air, neutralizing the cold damp core effect!
      }
    } else if (engineTemp > 65) {
      // WARM HEATER DRYING: Effective drying when engineTemp > 65°C
      const warmFraction = Math.max(0, Math.min(1.0, (engineTemp - 65) / (90 - 65)));
      warmBlowerDryRate = fanSpeed * (0.032 + 0.078 * warmFraction);
    } else {
      // Lukewarm transition (55°C - 65°C)
      const lukewarmFraction = (engineTemp - 55) / 10;
      warmBlowerDryRate = fanSpeed * lukewarmFraction * 0.015;
    }

    if (isAcActive) {
      // A/C dehumidification drying effect scales with fan speed
      acDryRate = fanSpeed * 0.14;
    }
  }

  // 7. Open window draft dynamics
  const windowOpen = !!car.windowOpen;
  let windowDraftDryRate = 0.0;

  if (windowOpen) {
    const speedKmh = Math.abs(car.speed || 0) * PX_S_TO_SPEED_KMH;
    const speedDraftBonus = Math.min(0.05, (speedKmh / 75) * 0.05);
    windowDraftDryRate = 0.035 + speedDraftBonus;

    // Open window cools down cabin temperature towards outside ambient
    const cabinTemp = (typeof car.heaterTemp === 'number'&& Number.isFinite(car.heaterTemp)) ? car.heaterTemp : 18;
    const tempDelta = cabinTemp - outsideTemp;
    car.heaterTemp = cabinTemp - tempDelta * 0.35 * delta;
  }

  // 8. Natural dry air evaporation on warm dry days
  let naturalDryAirEvaporation = 0.0;
  if (!isHumidWeather && outsideTemp >= 15.0) {
    // Warm, dry atmospheric air naturally clears any residual glass haze
    const warmthBonus = Math.min(0.04, (outsideTemp - 15.0) * 0.005);
    naturalDryAirEvaporation = 0.025 + warmthBonus;
  }

  // 9. Accumulation vs Evaporation Balance
  const windowRetention = windowOpen ? 0.15 : 1.0;
  let accumulationRate = (breathCondensationRate + wetClothesRate) * windowRetention + coldBlowerFogRate;

  let evaporationRate = warmBlowerDryRate + windowDraftDryRate + naturalDryAirEvaporation + acDryRate;

  // 10. Net Balance, Smooth dt Integration & Clamping to [0.0, 1.0]
  const netRate = accumulationRate - evaporationRate;
  const prevFog = (typeof car.fogLevel === 'number'&& Number.isFinite(car.fogLevel)) ? car.fogLevel : 0.0;
  let newFog = prevFog + netRate * delta;
  if (!Number.isFinite(newFog) || (!isCondensationCondition && fanSpeed === 0 && !windowOpen && newFog < 0.001)) {
    newFog = 0.0;
  }
  newFog = Math.max(0.0, Math.min(1.0, newFog));
  car.fogLevel = newFog;

  return newFog;
}

/**
 * Alias for updateFog to support both naming conventions.
 */
export function updateWindows(
  car: Vehicle,
  player: Player | undefined,
  world: GameWorld,
  dt: number,
  timeHour: number = 12
): number {
  return updateFog(car, player, world, dt, timeHour);
}

// === PLAYER SURVIVAL NEEDS & VITALS SIMULATION ===
export function updatePlayerNeedsAndVitals(
  player: Player,
  world: GameWorld,
  dt: number,
  inputOrHour: InputState | number,
  hourOrInput?: number | InputState
) {
  const defaultInput: InputState = {
    forward: false,
    backward: false,
    left: false,
    right: false,
    handbrake: false,
    sprint: false,
    actionE: false,
    hornH: false,
    headlightsL: false,
    timeToggleT: false,
    cameraZoomC: false,
    minimapZoomM: false,
    resetR: false,
    turnLeftQ: false,
    turnRightZ: false,
    shiftUp: false,
    shiftDown: false,
    hazardX: false,
    mouseX: 0,
    mouseY: 0,
    isMouseDown: false
  };
  let input: InputState;
  let timeHour: number;
  if (typeof inputOrHour === 'number') {
    timeHour = inputOrHour;
    input = (hourOrInput as InputState) || defaultInput;
  } else {
    input = inputOrHour || defaultInput;
    timeHour = typeof hourOrInput === 'number'? hourOrInput : 12;
  }
  if (!Number.isFinite(timeHour)) timeHour = 12;
  if (!player.needs) {
    player.needs = {
      health: 100,
      hunger: 90,
      thirst: 85,
      energy: 100,
      sleepiness: 15,
      fullness: 60,
      nausea: 0
    };
  }
  if (!player.inventory) {
    player.inventory = createDefaultPlayerInventory();
  }
  if (!player.notifications) {
    player.notifications = [];
  }

  // Таймеры уведомлений идут до любых ранних выходов: в свободной езде и во сне сообщения тоже должны гаснуть
  for (let i = player.notifications.length - 1; i >= 0; i--) {
    player.notifications[i].timer -= dt;
    if (player.notifications[i].timer <= 0) {
      player.notifications.splice(i, 1);
    }
  }
  if (player.maxInventorySlots === undefined) {
    player.maxInventorySlots = 18;
  }
  if (player.selectedHotbarIndex === undefined) {
    player.selectedHotbarIndex = 0;
  }
  if (!player.bodyState) {
    player.bodyState = defaultBodyState();
  }

  // Invincibility / Creative Mode / Freeroam vitals override
  const isFreeroam = world?.gameMode === 'freeroam';
  if (player.isInvincible || player.isCreativeMode || player.isCleanMode || isFreeroam) {
    player.isInvincible = true;
    player.needs.health = 100;
    player.needs.hunger = 100;
    player.needs.thirst = 100;
    player.needs.energy = 100;
    player.needs.sleepiness = 0;
    player.needs.nausea = 0;
    player.isFainting = false;
    player.isHospitalized = false;
    player.needsHospitalEvacuation = false;
    if (player.bodyState) {
      player.bodyState.painLevel = 0;
      player.bodyState.effectivePain = 0;
      player.bodyState.painPulse = 0;
      player.bodyState.shockLevel = 0;
      player.bodyState.bloodLoss = 0;
      player.bodyState.panicLevel = 0;
      player.bodyState.dizziness = 0;
      player.bodyState.coPoisoning = 0;
      player.bodyState.temperature = 36.6;
      player.bodyState.wetness = 0;
      player.bodyState.shiverIntensity = 0;
      player.bodyState.comfort = 100;
      for (const k of ['head', 'torso', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'] as const) {
        if (player.bodyState[k]) {
          player.bodyState[k].injuries = [];
        }
      }
    }
  }

  // --- BODY STATE & PHYSIOLOGICAL SIMULATION ---
  const bs = player.bodyState;
  const weights = getEffectiveWeatherWeights(world);
  const liquidPrecip = weights.rain * 1.0 + weights.drizzle * 0.45 + weights.storm * 1.45;
  const frozenPrecip = weights.snow * 0.70 + weights.blizzard * 1.50;
  const isRaining = liquidPrecip > 0.05;

  // Shelter detection: vehicles, indoor buildings, or protective canopies/roofs overhead
  const isVehicleSheltered = !!(player.isInVehicle && player.currentVehicleId);
  const isBuildingSheltered = !!player.isInsideBuilding;
  let isCanopySheltered = false;
  if (!isVehicleSheltered && !isBuildingSheltered && world.buildings) {
    for (const b of world.buildings) {
      if (b.type === 'gas_station_canopy' || (b as any).hasCanopy || (b.type as string) === 'canopy') {
        if (player.x >= b.x && player.x <= b.x + b.width && player.y >= b.y && player.y <= b.y + b.height) {
          isCanopySheltered = true;
          break;
        }
      }
    }
  }

  const isSheltered = isVehicleSheltered || isBuildingSheltered || isCanopySheltered;
  const isExposedToRain = !isSheltered && (liquidPrecip > 0.04);
  const isExposedToSnow = !isSheltered && (frozenPrecip > 0.05);

  // Find vehicle if player is inside one
  const curVehicle = player.isInVehicle && player.currentVehicleId
    ? world.vehicles.find(v => v.id === player.currentVehicleId)
    : undefined;

  if (curVehicle) {
    // Ensure heater mode & temperatures are initialized
    curVehicle.heaterMode = curVehicle.heaterMode || 'off';
    const outsideTemp = getOutsideTemperature(world, timeHour);
    if (typeof curVehicle.heaterTemp !== 'number'|| !Number.isFinite(curVehicle.heaterTemp)) {
      // Parked unheated cars are noticeably colder inside than outside ambient during morning/cold weather
      curVehicle.heaterTemp = outsideTemp < 20 ? Math.round(outsideTemp - 2.5) : outsideTemp;
    }
    curVehicle.fogLevel = (typeof curVehicle.fogLevel === 'number'&& Number.isFinite(curVehicle.fogLevel)) ? curVehicle.fogLevel : 0.0;
    curVehicle.windshieldRainLevel = (typeof curVehicle.windshieldRainLevel === 'number'&& Number.isFinite(curVehicle.windshieldRainLevel)) ? curVehicle.windshieldRainLevel : 0;
    curVehicle.windshieldSnowLevel = (typeof curVehicle.windshieldSnowLevel === 'number'&& Number.isFinite(curVehicle.windshieldSnowLevel)) ? curVehicle.windshieldSnowLevel : 0;

    // Sync engine temperature
    const engTemp = typeof curVehicle.engineTemp === 'number'? curVehicle.engineTemp
      : (curVehicle.engineState?.temperature ?? 20);
    curVehicle.engineTemp = engTemp;

    // Heat target and progression:
    // If heater is OFF, the cabin remains distinctly cold (cool shaded interior, no heating element)
    // If heater is ON, blowing air temperature scales directly with engine coolant temperature!
    let targetCabinTemp = outsideTemp < 20 ? outsideTemp - 2.5 : outsideTemp;
    const heaterMode = curVehicle.heaterMode || 'off';
    const isAcActive = !!(curVehicle.acOn && curVehicle.engineState?.engineRunning && heaterMode !== 'off');

    if (heaterMode !== 'off') {
      let modeTarget = heaterMode === 'low'? 22 : heaterMode === 'med'? 27 : 34;

      // If A/C is active, it cools down the incoming target temperature
      if (isAcActive) {
        if (heaterMode === 'low') {
          modeTarget = 16; // Chilled air conditioning
        } else if (heaterMode === 'med') {
          modeTarget = 21; // Gentle cooled dry climate
        } else {
          modeTarget = 26; // Warm but dried climate
        }
      }

      // If engine is cold (<50°C) and AC is OFF, blowing air is cold!
      // But if AC is ON, it can cool the cabin even if the engine is cold or hot.
      if (isAcActive) {
        targetCabinTemp = modeTarget;
      } else {
        const maxAirFromEngine = Math.max(outsideTemp - 2.5, engTemp - 6);
        targetCabinTemp = Math.min(modeTarget, maxAirFromEngine);
      }
    }

    // Cooling/heating transfer rate
    let transferSpeed = heaterMode !== 'off'? 0.14 : 0.07;
    if (curVehicle.recircOn) {
      transferSpeed *= 1.4; // 40% faster heating/cooling since we recycle the cabin air and don't draw outside ambient air!
    }
    const hasActiveFire = curVehicle.damage && (curVehicle.damage.engineFire || curVehicle.damage.fuelTankFire || curVehicle.damage.cabinFire || curVehicle.damage.underHoodSmolder);
    if (!hasActiveFire) {
      if (curVehicle.windowOpen) {
        // Open window rushes outside air into cabin, rapidly pulling cabin temp towards outsideTemp
        const carSpeedKmh = Math.abs(curVehicle.speed) * 3.6;
        const draftRate = 0.32 + Math.min(0.5, carSpeedKmh / 75);
        curVehicle.heaterTemp += (outsideTemp - curVehicle.heaterTemp) * draftRate * dt;
      } else {
        curVehicle.heaterTemp += (targetCabinTemp - curVehicle.heaterTemp) * transferSpeed * dt;
      }
    } else {
      // In fire conditions, cabin temperature is governed by the 4-phase fire timeline in updateVehicleSystems
      // Open window allows fresh air draft, venting out smoke
      if (curVehicle.windowOpen && curVehicle.cabinSmoke && curVehicle.cabinSmoke > 0) {
        curVehicle.cabinSmoke = Math.max(0, curVehicle.cabinSmoke - 20 * dt);
      }
    }

    if (isFreeroam) {
      curVehicle.windshieldRainLevel = 0;
      curVehicle.windshieldSnowLevel = 0;
      curVehicle.fogLevel = 0;
    } else {
      const carSpeedKmh = Math.abs(curVehicle.speed || 0) * 3.6;
      const isSnowingOnGlass = frozenPrecip > 0.05;

      // Wipers and windshield rain level (exterior water on the glass with aerodynamic airflow)
      if (isRaining) {
        // Faster forward travel sweeps through more volumetric raindrops per second
        const speedAccFlux = 1.0 + Math.min(2.2, carSpeedKmh / 50.0);

        if (!curVehicle.wipersOn) {
          // Build up water on the screen
          curVehicle.windshieldRainLevel = Math.min(100, curVehicle.windshieldRainLevel + 16 * liquidPrecip * speedAccFlux * dt);
        } else {
          // Clear rain quickly with wipers
          curVehicle.windshieldRainLevel = Math.max(0, curVehicle.windshieldRainLevel - 45 * dt);
        }

        // High-speed aerodynamic shear blow-off: beyond ~65 km/h, the rush of air over the windshield
        // shears and blows away surface water beads
        if (carSpeedKmh > 65) {
          const aeroBlowOff = Math.min(28, (carSpeedKmh - 65) * 0.45);
          curVehicle.windshieldRainLevel = Math.max(0, curVehicle.windshieldRainLevel - aeroBlowOff * dt);
        }
      } else {
        // Dry out gradually; ambient wind and forward travel accelerate drying
        const windDryBonus = (world.wind ? (world.wind.speed * 0.05) : 0) + Math.min(25, carSpeedKmh * 0.25);
        curVehicle.windshieldRainLevel = Math.max(0, curVehicle.windshieldRainLevel - (15 + windDryBonus) * dt);
      }

      // Windshield snow / slush accumulation, wipers, aero blow-off & cabin heater defrosting
      if (isSnowingOnGlass) {
        const speedSnowFlux = 0.85 + Math.min(1.9, carSpeedKmh / 55.0);
        if (!curVehicle.wipersOn) {
          curVehicle.windshieldSnowLevel = Math.min(100, (curVehicle.windshieldSnowLevel || 0) + 12.5 * frozenPrecip * speedSnowFlux * dt);
        } else {
          // Wipers clear snow/slush from glass
          curVehicle.windshieldSnowLevel = Math.max(0, (curVehicle.windshieldSnowLevel || 0) - 38 * dt);
        }
        // Loose powdery snow blows off windshield at speed
        if (carSpeedKmh > 55) {
          const snowBlowOff = Math.min(22, (carSpeedKmh - 55) * 0.35);
          curVehicle.windshieldSnowLevel = Math.max(0, (curVehicle.windshieldSnowLevel || 0) - snowBlowOff * dt);
        }
      } else if ((curVehicle.windshieldSnowLevel || 0) > 0) {
        if (curVehicle.wipersOn) {
          curVehicle.windshieldSnowLevel = Math.max(0, (curVehicle.windshieldSnowLevel || 0) - 42 * dt);
        } else {
          const ambientMelt = Math.max(0, outsideTemp) * 1.8;
          const speedBlow = carSpeedKmh > 40 ? (carSpeedKmh - 40) * 0.22 : 0;
          curVehicle.windshieldSnowLevel = Math.max(0, (curVehicle.windshieldSnowLevel || 0) - (1.8 + ambientMelt + speedBlow) * dt);
        }
      }

      // Warm cabin defroster melts snow on the windshield into liquid droplets
      if ((curVehicle.windshieldSnowLevel || 0) > 0 && curVehicle.heaterMode !== 'off' && engTemp > 50) {
        const fanBoost = curVehicle.heaterMode === 'high' ? 1.0 : curVehicle.heaterMode === 'med' ? 0.65 : 0.35;
        const defrostMelt = fanBoost * Math.min(14, (engTemp - 45) * 0.28) * dt;
        const melted = Math.min(curVehicle.windshieldSnowLevel || 0, defrostMelt);
        curVehicle.windshieldSnowLevel = Math.max(0, (curVehicle.windshieldSnowLevel || 0) - melted);
        if (!curVehicle.wipersOn) {
          curVehicle.windshieldRainLevel = Math.min(100, curVehicle.windshieldRainLevel + melted * 0.35);
        }
      }

      // Mathematical update of windshield fogging (moisture & temperature balance)
      updateFog(curVehicle, player, world, dt, timeHour);
    }
  }

  if (isFreeroam) {
    return;
  }


  // Calculate clothing stats
  let totalInsulation = 0;
  let totalWaterResist = 0;
  let totalBreathability = 0;
  let totalMobilityPenalty = 0;
  
  if (player.equippedClothing) {
    for (const slot of Object.values(player.equippedClothing)) {
      for (const item of Object.values(slot || {})) {
        if (item && item.clothingStats) {
          totalInsulation += item.clothingStats.insulation || 0;
          totalWaterResist += item.clothingStats.waterResistance || 0;
          totalBreathability += item.clothingStats.breathability || 0;
          totalMobilityPenalty += item.clothingStats.mobilityPenalty || 0;
        }
      }
    }
  }

  // 1. Wetness accumulation / drying
  if (!isSheltered && (isExposedToRain || isExposedToSnow)) {
    // Water resistance of equipped clothing across body parts
    const torsoWaterResist = player.equippedClothing?.torso?.outerwear?.clothingStats?.waterResistance
      ?? player.equippedClothing?.torso?.jacket?.clothingStats?.waterResistance
      ?? player.equippedClothing?.torso?.shirt?.clothingStats?.waterResistance
      ?? 0;
    const legsWaterResist = player.equippedClothing?.legs?.outerwear?.clothingStats?.waterResistance
      ?? player.equippedClothing?.legs?.shirt?.clothingStats?.waterResistance
      ?? 0;
    const headWaterResist = player.equippedClothing?.head?.outerwear?.clothingStats?.waterResistance ?? 0;
    const bodyWaterResist = (torsoWaterResist * 0.50 + legsWaterResist * 0.35 + headWaterResist * 0.15);

    let wetFlux = 0;
    if (isExposedToRain) {
      // Liquid rain directly penetrates and soaks non-waterproof fabric rapidly
      const rainPenetration = Math.max(0.04, 1.0 - (bodyWaterResist / 100));
      wetFlux += liquidPrecip * 5.4 * rainPenetration;
    }
    if (isExposedToSnow) {
      // Driving snow cakes onto clothes; body temperature (36°C) melts surface snow into ice water
      const snowPenetration = Math.max(0.06, 1.0 - (bodyWaterResist / 100));
      wetFlux += frozenPrecip * 3.4 * snowPenetration;
    }

    bs.wetness = Math.min(100, bs.wetness + wetFlux * dt);
  } else {
    // Realistic slow drying:
    // Natural room temp (20°C): 0.025 - 0.035 %/sec (40-50 minutes for completely soaked wool/jeans)
    // Heated building (21°C): 0.055 %/sec
    // In vehicle:
    //   If blower is blowing warm (>60°C): 0.18 + fanSpeed * 0.45 %/sec (~3-5 minutes to dry)
    //   If A/C is active (dehumidification): +0.15 %/sec
    //   If open window draft: +0.06 %/sec
    //   If cold blower or heater off: 0.015 %/sec
    // Near campfire / barrel fire / stove: 0.6 - 1.4 %/sec
    let dryRate = 0.028; // base natural air drying
    if (player.isInsideBuilding) {
      dryRate = 0.055;
    } else if (curVehicle) {
      const heaterMode = curVehicle.heaterMode || 'off';
      const fanSpeed = heaterMode === 'high' ? 1.0 : heaterMode === 'med' ? 0.65 : heaterMode === 'low' ? 0.35 : 0.0;
      const engTemp = curVehicle.engineTemp ?? 20;
      let blowerDry = 0;
      if (fanSpeed > 0 && engTemp > 60) {
        blowerDry = fanSpeed * (0.15 + Math.min(0.40, (engTemp - 60) / 35));
      }
      const acDry = (curVehicle.acOn && fanSpeed > 0) ? 0.15 : 0;
      const draftDry = curVehicle.windowOpen ? 0.06 : 0;
      dryRate = 0.015 + blowerDry + acDry + draftDry;
    }
    bs.wetness = Math.max(0, bs.wetness - dryRate * dt);
  }

  // Keep equipped clothing items synchronized with the player's clothing wetness
  if (player.equippedClothing) {
    for (const slot of Object.values(player.equippedClothing)) {
      for (const item of Object.values(slot || {})) {
        if (item) {
          item.wetness = Math.round(bs.wetness * 10) / 10;
          if (item.clothingStats) {
            item.clothingStats.wetness = item.wetness;
          }
        }
      }
    }
  }

  // 2. Body Temperature dynamics (Thermodynamic heat balance, wind chill, clothing wind shear, hypothermia)
  const outsideTemp = getOutsideTemperature(world, timeHour);
  let ambientTemp = outsideTemp;
  let isEnclosed = false;
  let hasDraft = false;
  let windKmh = 0;

  if (curVehicle) {
    ambientTemp = curVehicle.heaterTemp ?? outsideTemp;
    isEnclosed = !curVehicle.windowOpen;
    hasDraft = !!curVehicle.windowOpen;
    windKmh = curVehicle.windowOpen ? 15 : 0;
  } else if (player.isInsideBuilding) {
    ambientTemp = 21.0; // heated indoor environment
    isEnclosed = true;
    windKmh = 0;
  } else {
    const rawWindSpeed = world.wind ? (world.wind.speed * (world.wind.gust ?? 1.0)) : 24;
    windKmh = rawWindSpeed * 0.36;
    hasDraft = windKmh > 12;

    // Atmospheric Wind Chill Index (JAG/TI standard formula):
    // In sub-zero weather and gale wind (blizzard/storm), wind shear strips skin boundary heat massively
    if (outsideTemp <= 10.0 && windKmh > 4.5) {
      const vPow = Math.pow(windKmh, 0.16);
      const windChill = 13.12 + 0.6215 * outsideTemp - 11.37 * vPow + 0.3965 * outsideTemp * vPow;
      ambientTemp = Math.min(outsideTemp, windChill);
    }
    
    // Standing near or in burning puddles
    if (world.stains) {
      let maxHeatFromStains = 0;
      for (const stain of world.stains) {
        if (stain.onFire) {
          const dx = stain.x - player.x;
          const dy = stain.y - player.y;
          const dist = Math.hypot(dx, dy);
          if (dist < stain.radius + 50) {
            const proximityFactor = 1.0 - (dist / (stain.radius + 50));
            const heatAdded = 25.0 + proximityFactor * 135.0; // Up to 160°C on top
            if (heatAdded > maxHeatFromStains) {
              maxHeatFromStains = heatAdded;
            }
          }
        }
      }
      if (maxHeatFromStains > 0) {
        ambientTemp = Math.max(ambientTemp, maxHeatFromStains);
      }
    }

    // Near campfire, barrel fire, or wood stove: rapid drying and cozy radiant heat
    if (world.props) {
      const fireProps = getCachedFireProps(world);
      for (let fi = 0; fi < fireProps.length; fi++) {
        const prop = fireProps[fi];
        const dxF = prop.x - player.x;
        const dyF = prop.y - player.y;
        const dFireSq = dxF * dxF + dyF * dyF;
        if (dFireSq < 16900) { // 130^2
          const dFire = Math.sqrt(dFireSq);
          const fireProx = 1.0 - (dFire / 130);
          ambientTemp = Math.max(ambientTemp, 22.0 + fireProx * 38.0);
          bs.wetness = Math.max(0, bs.wetness - 1.2 * fireProx * dt);
        }
      }
    }
  }

  // 1.5 Indoor heating radiators, convector stoves & radiant sources
  let isNearRadiator = false;
  let radiatorProximity = 0;
  let indoorRadiatorTempBoost = 0;

  if (player.isInsideBuilding && player.insideBuildingId) {
    const bld = world.buildings?.find(b => b.id === player.insideBuildingId);
    if (bld) {
      const layout = getBuildingLayout(bld, player.currentFloor || 0, player.insideApartmentId || undefined);
      if (layout && layout.furniture) {
        for (const f of layout.furniture) {
          if (f.type === 'radiator' || f.type === 'stove') {
            const fx = f.x + f.width / 2;
            const fy = f.y + f.height / 2;
            const dist = Math.hypot(player.x - fx, player.y - fy);
            if (dist < 42) {
              const prox = 1.0 - (dist / 42);
              if (prox > radiatorProximity) {
                radiatorProximity = prox;
                isNearRadiator = true;
                indoorRadiatorTempBoost = (f.type === 'stove' ? 45.0 : 38.0) * prox;
              }
            }
          }
        }
      }
    }
  }

  bs.nearRadiator = isNearRadiator;
  if (isNearRadiator && indoorRadiatorTempBoost > 0) {
    ambientTemp = Math.max(ambientTemp, 22.0 + indoorRadiatorTempBoost);
    // Accelerated drying right in front of radiator / stove (~1.4 to 3.2% per sec)
    const radiatorDryRate = 1.4 + radiatorProximity * 1.8;
    bs.wetness = Math.max(0, bs.wetness - radiatorDryRate * dt);
  }

  // Realistic Clothing Thermal Dynamics:
  // A. Wind Penetration (Ветропродуваемость): loose knitted wool sweaters / t-shirts (windResistance 15)
  // allow high wind to penetrate and flush out trapped air, destroying up to 85% of their insulation!
  const torsoWindResist = player.equippedClothing?.torso?.outerwear?.clothingStats?.windResistance
    ?? player.equippedClothing?.torso?.jacket?.clothingStats?.windResistance
    ?? player.equippedClothing?.torso?.shirt?.clothingStats?.windResistance
    ?? 5;
  const legsWindResist = player.equippedClothing?.legs?.outerwear?.clothingStats?.windResistance
    ?? player.equippedClothing?.legs?.shirt?.clothingStats?.windResistance
    ?? 10;
  const avgWindResist = (torsoWindResist * 0.60 + legsWindResist * 0.40);
  const windRetention = isSheltered ? 1.0 : ((avgWindResist / 100) + (1.0 - (avgWindResist / 100)) * Math.exp(-windKmh / 14.0));

  // B. Bare Head & Hands Penalty: In freezing weather (<4°C), uncovered head radiates 35% of heat, bare hands 22%
  const hasHat = !!player.equippedClothing?.head?.outerwear;
  const hasGloves = !!player.equippedClothing?.hands?.outerwear;
  let exposurePenalty = 0;
  if (ambientTemp < 4.0 && !isSheltered) {
    if (!hasHat) exposurePenalty += 0.35;
    if (!hasGloves) exposurePenalty += 0.22;
  }

  // C. Wet Fabric Conductivity: water conducts heat 24x faster than dry still air.
  // Soaked clothes crush insulation and draw substantial latent heat of evaporation (2260 kJ/kg)
  const wetConductiveLoss = (bs.wetness / 100) * 0.90;
  const wetInsulationRatio = Math.max(0.06, 1.0 - wetConductiveLoss);
  const evaporativeChilling = (bs.wetness / 100) * 6.8;
  const feltAmbient = ambientTemp - evaporativeChilling;

  // Effective thermal envelope & continuous metabolic work rate (MET)
  const carriedMassKg = getPlayerTotalCarriedWeight(player);
  const onFootSpeedPx = !player.isInVehicle ? Math.hypot(player.vx || 0, player.vy || 0) : 0;
  const speedMps = onFootSpeedPx / 16.0;
  const slopeGrade = Math.max(0, (player as any)._currentSlopeGrade || 0);
  const surfName = (player as any)._currentSurfaceType || 'asphalt';
  const terrainEffortMult = surfName === 'mud' ? 1.38 : (surfName === 'sand' ? 1.24 : (surfName === 'grass' ? 1.12 : 1.0));
  const shiverMetBonus = bs.temperature < 36.4 ? Math.min(2.0, ((36.5 - bs.temperature) / 1.5) * 2.0) : 0;

  let currentMet = 1.30; // Standing baseline
  if (player.isSleeping) {
    currentMet = 0.95;
  } else if (player.isInVehicle || player.sittingState) {
    currentMet = 1.15;
  } else if (player.isSwimming) {
    currentMet = speedMps > 0.25 ? (speedMps > 1.25 ? 9.4 : 6.4) : 3.2;
  } else if (onFootSpeedPx > 2.2) {
    const loadMult = 1.0 + Math.min(0.85, carriedMassKg / 75.0);
    const climbMet = slopeGrade * speedMps * 16.0;
    const wadeMet = (player.waterDepth || 0) > 0.12 ? (player.waterDepth || 0) * 2.6 : 0;
    currentMet = (1.3 + speedMps * 1.42) * loadMult * terrainEffortMult + climbMet + wadeMet;
  }
  if (player.isJumping) {
    currentMet = Math.max(currentMet, 7.2);
  }
  currentMet = Math.min(14.5, currentMet + shiverMetBonus);
  bs.metabolicRateMet = currentMet;

  const effectiveInsulation = totalInsulation * windRetention * wetInsulationRatio * Math.max(0.12, 1.0 - exposurePenalty);
  const effectiveAmbientTemp = feltAmbient < 18.0 ? feltAmbient + (effectiveInsulation * 0.22) : feltAmbient;

  // Thermogenic heat from physical exertion (warms the body in cold, triggers sweating in warm air or heavy coats)
  const exertionHeatCPerSec = !player.isInVehicle ? Math.max(0, (currentMet - 1.3) * 0.0048) * (1.0 + effectiveInsulation * 0.012) : 0;
  const needsThermoregCooling =
    !player.isInVehicle &&
    ((feltAmbient >= 24.0 && totalInsulation > 25) ||
      (currentMet > 4.6 && effectiveAmbientTemp >= 14.0) ||
      (currentMet > 5.8 && effectiveInsulation > 26) ||
      bs.temperature > 37.05);

  let sweatRate = 0;
  if (needsThermoregCooling && (player.needs.thirst ?? 0) > 6) {
    const heatStress =
      Math.max(0, (feltAmbient - 21.0) * 0.05) +
      Math.max(0, (currentMet - 3.2) * 0.14) +
      Math.max(0, (effectiveInsulation - 20) * 0.015) +
      Math.max(0, (bs.temperature - 36.8) * 1.4);
    sweatRate = Math.min(2.2, Math.max(0.05, heatStress - totalBreathability * 0.006));
    const evapCooling = sweatRate * 0.012 * (0.45 + Math.min(0.65, totalBreathability / 60));
    const netThermalDrift = exertionHeatCPerSec + (feltAmbient >= 25.0 ? totalInsulation * 0.00022 : 0) - evapCooling;
    bs.temperature = Math.min(39.4, Math.max(35.8, bs.temperature + netThermalDrift * dt));
    // Heavy low-breathability clothes get damp from heavy sweating
    if (sweatRate > 0.75 && totalBreathability < 28) {
      bs.wetness = Math.min(55, (bs.wetness || 0) + sweatRate * 0.35 * dt);
    }
  } else if (!player.isInVehicle && exertionHeatCPerSec > 0 && bs.temperature < 37.1) {
    bs.temperature = Math.min(37.1, bs.temperature + exertionHeatCPerSec * dt);
  }
  bs.sweatRate = sweatRate;

  if (effectiveAmbientTemp < 18.0) {
    ambientTemp = effectiveAmbientTemp;

    // Player is exposed to cold
    const coldDeficit = (18.0 - ambientTemp) / 10;
    const wetConductiveMultiplier = 1.0 + (bs.wetness / 100) * 3.6; // wet clothes cause severe conductive cooling
    const draftMultiplier = hasDraft ? (1.35 + Math.min(1.2, windKmh / 35)) : (isEnclosed ? 0.85 : 1.15);

    // Shivering thermogenesis attempt by the body
    let shiveringHeatProduction = 0;
    if (bs.temperature < 36.5 && bs.temperature > 33.5) {
      shiveringHeatProduction = 0.018 * Math.min(1.0, (36.5 - bs.temperature) / 1.5);
    }

    const coolingRate = Math.max(0.0, 0.048 * coldDeficit * wetConductiveMultiplier * draftMultiplier - shiveringHeatProduction - exertionHeatCPerSec);
    bs.temperature = Math.max(28.0, bs.temperature - coolingRate * dt);

    // Hypothermia stages
    if (bs.temperature < 35.0) {
      const hypothermiaSeverity = (35.0 - bs.temperature);
      player.needs.health = Math.max(0, (player.needs.health ?? 100) - (0.25 + hypothermiaSeverity * 0.45) * dt);

      if (bs.temperature < 32.5 && !player.isFainting && !player.isHospitalized && !player.needsHospitalEvacuation) {
        player.isFainting = true;
        player.faintTimer = 16;
        sound.playGroan();
      }
    }
  } else if (!player.isInvincible && !player.isCleanMode && (ambientTemp >= 38.0 || (player.isInVehicle && (curVehicle?.cabinSmoke ?? 0) > 0))) {
    // -------------------------------------------------------------------------
    // SCALDING HEAT, CO POISONING & SMOKE INHALATION DYNAMICS
    // -------------------------------------------------------------------------
    const inCarSmoke = curVehicle ? (curVehicle.cabinSmoke ?? 0) : 0;
    const isVehicleFireActive = !!(curVehicle?.damage && (curVehicle.damage.engineFire || curVehicle.damage.fuelTankFire || curVehicle.damage.cabinFire || curVehicle.damage.underHoodSmolder));
    const fireProgress = curVehicle?.damage?.fireProgress || (ambientTemp > 80 ? 0.4 : 0.1);

    // 1. CARBON MONOXIDE (CO) ACCUMULATION & BLOOD POISONING (0-100%)
    if (player.isInVehicle && inCarSmoke > 0) {
      // In burning cabin: grows proportionally to smoke concentration
      bs.coPoisoning = Math.min(100, (bs.coPoisoning || 0) + inCarSmoke * 0.08 * dt);
    } else {
      // In fresh air: gradually dissipates
      bs.coPoisoning = Math.max(0, (bs.coPoisoning || 0) - 1.5 * dt);
    }

    const co = bs.coPoisoning || 0;
    bs.dizziness = Math.min(100, co * 1.15);
    bs.suffocationLevel = Math.min(100, co);

    // Symptoms from CO poisoning:
    // > 20%: Dizziness and rapid stamina / energy drain
    if (co > 20) {
      const staminaDrain = (co / 100) * 16.0;
      player.needs.energy = Math.max(0, player.needs.energy - staminaDrain * dt);
    }

    // > 50%: Severe coughing fits (and dynamic tunnel vision in screenEffects)
    if (co > 45 || inCarSmoke > 45) {
      bs.coughTimer = (bs.coughTimer || 0) - dt;
      if (bs.coughTimer <= 0) {
        sound.playCough();
        bs.coughTimer = Math.max(2.0, 7.0 - (co / 20.0));
      }
    }

    // > 80%: Hypoxic collapse / unconsciousness
    if (co >= 80 && !player.isFainting && !player.isHospitalized && !player.needsHospitalEvacuation) {
      player.isFainting = true;
      player.faintTimer = 18;
      sound.playGroan();
    }

    // 2. THERMAL BURNS & CABIN HEAT (3 Realistic Tiers)
    if (ambientTemp <= 60.0) {
      // -----------------------------------------------------------------------
      // Tier 1: До 60°C — терпимо (одышка, потливость, жажда)
      // -----------------------------------------------------------------------
      if (ambientTemp > 38.0) {
        const heatExcess = ambientTemp - 37.0;
        // Profuse sweating
        player.needs.thirst = Math.max(0, player.needs.thirst - (0.35 + heatExcess * 0.02) * dt);
        // Mild core temperature elevation
        bs.temperature = Math.min(38.6, bs.temperature + 0.035 * dt);
        // Mild panic
        bs.panicLevel = Math.min(100, (bs.panicLevel || 0) + 2.5 * dt);
      }
    } else if (ambientTemp <= 120.0) {
      // -----------------------------------------------------------------------
      // Tier 2: 60–120°C — легкие ожоги, нарастающая пульсирующая боль
      // -----------------------------------------------------------------------
      const heatExcess = ambientTemp - 60.0;
      const heatRatio = heatExcess / 60.0; // 0.0 at 60°C to 1.0 at 120°C

      // Dehydration & hyperthermia
      player.needs.thirst = Math.max(0, player.needs.thirst - (1.0 + heatRatio * 1.5) * dt);
      bs.temperature = Math.min(40.2, bs.temperature + (0.08 + heatRatio * 0.15) * dt);

      // Mild burns (Degree 1 up to 90°C, Degree 2 above 90°C)
      const degree: 1 | 2 = ambientTemp > 90 ? 2 : 1;
      const burnSeverity = Math.min(100, Math.round(15 + heatRatio * 45));
      addInjuryToPart(bs, 'torso', 'burn', burnSeverity * 0.7, degree);
      addInjuryToPart(bs, 'abdomen', 'burn', burnSeverity * 0.6, degree);
      addInjuryToPart(bs, 'leftShin', 'burn', burnSeverity * 0.72, degree);
      addInjuryToPart(bs, 'rightShin', 'burn', burnSeverity * 0.72, degree);
      addInjuryToPart(bs, 'leftForearm', 'burn', burnSeverity * 0.65, degree);
      addInjuryToPart(bs, 'rightForearm', 'burn', burnSeverity * 0.65, degree);
      addInjuryToPart(bs, 'leftHand', 'burn', burnSeverity * 0.75, degree);
      addInjuryToPart(bs, 'rightHand', 'burn', burnSeverity * 0.75, degree);

      // Increasing pulsating pain & panic
      bs.panicLevel = Math.min(100, (bs.panicLevel || 0) + (10 + heatRatio * 18) * dt);
      bs.shockLevel = Math.min(100, (bs.shockLevel || 0) + (5 + heatRatio * 12) * dt);

      // Moderate health loss (1.5 to 4.5 HP/sec)
      const hpDamage = 1.5 + heatRatio * 3.0;
      player.needs.health = Math.max(0, player.needs.health - hpDamage * dt);
    } else {
      // -----------------------------------------------------------------------
      // Tier 3: > 120°C (and > 150°C) — тяжелые ожоги, крики, стремительная потеря HP
      // -----------------------------------------------------------------------
      const isExtreme = ambientTemp > 150;
      const heatExcess = ambientTemp - 120.0;
      const heatRatio = Math.min(1.0, heatExcess / 100.0);

      // Severe hyperthermia & rapid dehydration
      player.needs.thirst = Math.max(0, player.needs.thirst - 3.2 * dt);
      bs.temperature = Math.min(41.9, bs.temperature + 0.35 * dt);

      // Severe burns (Degree 2 or 3)
      const degree: 2 | 3 = isExtreme ? 3 : 2;
      const burnSeverity = Math.min(100, Math.round(50 + heatRatio * 50));
      addInjuryToPart(bs, 'torso', 'burn', burnSeverity, degree);
      addInjuryToPart(bs, 'neck', 'burn', burnSeverity * 0.85, degree);
      addInjuryToPart(bs, 'head', 'burn', burnSeverity * 0.85, degree);
      addInjuryToPart(bs, 'abdomen', 'burn', burnSeverity * 0.85, degree);
      addInjuryToPart(bs, 'leftLeg', 'burn', burnSeverity * 0.8, degree);
      addInjuryToPart(bs, 'rightLeg', 'burn', burnSeverity * 0.8, degree);
      addInjuryToPart(bs, 'leftShin', 'burn', burnSeverity * 0.9, degree);
      addInjuryToPart(bs, 'rightShin', 'burn', burnSeverity * 0.9, degree);
      addInjuryToPart(bs, 'leftFoot', 'burn', burnSeverity * 0.75, degree);
      addInjuryToPart(bs, 'rightFoot', 'burn', burnSeverity * 0.75, degree);
      addInjuryToPart(bs, 'leftArm', 'burn', burnSeverity * 0.75, degree);
      addInjuryToPart(bs, 'rightArm', 'burn', burnSeverity * 0.75, degree);
      addInjuryToPart(bs, 'leftForearm', 'burn', burnSeverity * 0.85, degree);
      addInjuryToPart(bs, 'rightForearm', 'burn', burnSeverity * 0.85, degree);
      addInjuryToPart(bs, 'leftHand', 'burn', burnSeverity * 0.9, degree);
      addInjuryToPart(bs, 'rightHand', 'burn', burnSeverity * 0.9, degree);

      // High shock & maximum panic
      bs.panicLevel = 100;
      bs.shockLevel = Math.min(100, (bs.shockLevel || 0) + 25 * dt);

      // Character screams / groans in pain
      bs.groanTimer = (bs.groanTimer || 0) - dt;
      if (bs.groanTimer <= 0) {
        sound.playHurt();
        bs.groanTimer = Math.max(1.0, 2.8 - heatRatio * 1.5);
      }

      // Rapid health loss
      const hpDamage = isExtreme
        ? (16.0 + (Math.min(ambientTemp, 350) - 150) * 0.12) // deadly inferno > 150°C
        : (5.0 + (ambientTemp - 120) * 0.35); // 5 to 15.5 HP/sec
      player.needs.health = Math.max(0, player.needs.health - hpDamage * dt);
    }

    // Heat stroke & asphyxiation collapse
    if (player.needs.health <= 0 && !player.isFainting && !player.isHospitalized && !player.needsHospitalEvacuation) {
      player.needs.health = 0;
      player.isFainting = true;
      player.needsHospitalEvacuation = true;
      player.evacCause = 'fire_burns';
      player.evacPhase = 'dispatch';
      player.hospitalEvacTimer = 0;
      if (player.isInVehicle) {
        if (curVehicle) {
          curVehicle.isPlayerControlled = false;
        }
        player.isInVehicle = false;
        player.currentVehicleId = null;
      }
      sound.playGroan();
    }

    // Fire audio synthesis & groans
    const hasAudibleFire = isVehicleFireActive || ambientTemp > 65;
    sound.updateEngineFireSound(hasAudibleFire, Math.min(1.0, 0.3 + fireProgress * 0.7), 'cabin');
  } else if (bs.temperature < 36.6) {
    // Rewarming condition: only if clothes are dry (wetness < 20%) OR we are near a heat source / radiator / fire / ambient > 28°C!
    if (bs.wetness < 20 || isNearRadiator || ambientTemp > 28.0) {
      const warmFactor = Math.min(1.8, Math.max(0, (ambientTemp - 18.0) / 12));
      const radiatorBonus = isNearRadiator ? (0.22 + radiatorProximity * 0.40) : 0;
      const heatRate = 0.06 + 0.16 * warmFactor + radiatorBonus;
      bs.temperature = Math.min(36.6, bs.temperature + heatRate * dt);
    }
  }

  // 2.5 Compute Psychological & Physical Comfort index (0 to 100%)
  const isPlayerMoving = Math.hypot(player.vx, player.vy) > 8;
  const dryScore = Math.max(0, 1.0 - (bs.wetness || 0) / 25) * 25; // up to 25 pts
  const thermalScore = Math.max(0, 1.0 - Math.abs(bs.temperature - 36.6) / 1.0) * 25; // up to 25 pts
  const radiatorScore = isNearRadiator ? 15 : 0; // up to 15 pts bonus for cozy radiant heat
  const nutritionScore = ((Math.min(100, player.needs.hunger) / 100) * 0.5 + (Math.min(100, player.needs.thirst) / 100) * 0.5) * 20; // up to 20 pts
  const seatScore = (player.sittingState || player.isInVehicle ? 15 : (isPlayerMoving ? 0 : 8)); // up to 15 pts
  const painPenalty = Math.min(1.0, (bs.effectivePain || 0) / 35 + (bs.panicLevel || 0) / 35 + (player.needs.nausea || 0) / 40);
  const healthScore = Math.max(0, (1.0 - painPenalty)) * 15; // up to 15 pts

  const rawComfort = dryScore + thermalScore + radiatorScore + nutritionScore + seatScore + healthScore;
  bs.comfort = Math.min(100, Math.max(0, Math.round(rawComfort)));

  // Comfort benefits:
  if (bs.comfort > 50) {
    // Soothe panic faster in comfortable conditions
    bs.panicLevel = Math.max(0, (bs.panicLevel || 0) - 2.5 * dt);
  }

  // 3. Hydration & Energy sync
  bs.hydration = player.needs.thirst;
  bs.energy = player.needs.energy;

  // 4. Update Pharmacokinetics & Body Physiology Systems
  updateMedicineSystem(player, dt);
  updateBodySystem(player, input, dt, Date.now() / 1000);

  // 4.1. Update Item Thermodynamics & Thermal Contact Burns
  updateWorldItemsThermodynamics(world, player, dt);
  tickActiveStovesInBackground(dt);
  tickActiveAppliancesInBackground(dt);

  // 5. Audio symptom triggers & timers
  // Cold Teeth Chattering & Shivering
  if (bs.temperature < 36.1) {
    bs.shiverTimer = (bs.shiverTimer || 0) - dt;
    if (bs.shiverTimer <= 0) {
      sound.playShiver();
      bs.shiverTimer = 6 + Math.random() * 8;
    }
  }

  // Cold / Cough
  if (bs.wetness > 60 || bs.temperature < 35.8) {
    bs.coughTimer = (bs.coughTimer || 0) - dt;
    if (bs.coughTimer <= 0) {
      sound.playCough();
      bs.coughTimer = 14 + Math.random() * 16;
    }
  }

  // Dehydration / Exhaustion gasping
  if (bs.hydration < 22 || bs.energy < 18) {
    bs.heavyBreathTimer = (bs.heavyBreathTimer || 0) - dt;
    if (bs.heavyBreathTimer <= 0) {
      sound.playHeavyBreathing();
      bs.heavyBreathTimer = 7 + Math.random() * 8;
    }
  }

  // Timers countdown
  if ((bs.tinnitusTimer || 0) > 0) bs.tinnitusTimer! -= dt;
  if ((bs.impactFlashTimer || 0) > 0) bs.impactFlashTimer! -= dt;

  // Handle sleeping state
  if (player.isSleeping) {
    player.sleepTimer = (player.sleepTimer || 0) - dt;
    // Rapidly restore sleepiness and health during sleep
    player.needs.sleepiness = Math.max(0, player.needs.sleepiness - 40 * dt);
    player.needs.energy = Math.min(100, player.needs.energy + 35 * dt);
    player.needs.health = Math.min(100, player.needs.health + 20 * dt);
    
    if (player.sleepTimer <= 0) {
      player.isSleeping = false;
      player.sleepTimer = 0;
      player.needs.sleepiness = 0;
      player.needs.energy = 100;
      player.needs.health = 100;
      // Slight hunger/thirst from sleeping hours
      player.needs.hunger = Math.max(15, player.needs.hunger - 8);
      player.needs.thirst = Math.max(15, player.needs.thirst - 12);
      sound.playSleep();
      addPlayerNotification(player, 'Вы отлично выспались! Здоровье и силы на максимуме.', 'sleep');
    }
    return;
  }

  // 0. Gastric & Osmotic Absorption Buffers (food & water digest gradually into blood/tissues)
  const sprintDigestThrottle = (bs.metabolicRateMet || 1.3) > 7.5 ? 0.45 : 1.0; // Splanchnic vasoconstriction under intense exertion
  if ((bs.stomachWater || 0) > 0.01) {
    const absorbWaterRate = (1.9 + Math.max(0, 100 - player.needs.thirst) * 0.025) * sprintDigestThrottle;
    const absorbedW = Math.min(bs.stomachWater!, absorbWaterRate * dt);
    bs.stomachWater = Math.max(0, bs.stomachWater! - absorbedW);
    player.needs.thirst = Math.min(100, player.needs.thirst + absorbedW);
  }
  if ((bs.stomachFood || 0) > 0.01) {
    const absorbFoodRate = 0.95 * sprintDigestThrottle;
    const absorbedF = Math.min(bs.stomachFood!, absorbFoodRate * dt);
    bs.stomachFood = Math.max(0, bs.stomachFood! - absorbedF);
    player.needs.hunger = Math.min(100, player.needs.hunger + absorbedF);
    bs.bloodGlucose = Math.min(125, (bs.bloodGlucose ?? 85) + absorbedF * 0.42);
  }

  // Glycemic balance (blood glucose drifts toward baseline when fed, drops during fasting or intense sprint)
  const targetGlucose = player.needs.hunger < 22 ? (52 + player.needs.hunger * 1.1) : (82 + (bs.stomachFood || 0) * 0.25);
  const glucoseBurn = (bs.metabolicRateMet || 1.3) > 6.5 ? (bs.metabolicRateMet! - 6.0) * 0.32 * dt : 0;
  bs.bloodGlucose = Math.max(42, Math.min(130, (bs.bloodGlucose ?? 85) + (targetGlucose - (bs.bloodGlucose ?? 85)) * 0.045 * dt - glucoseBurn));

  if ((bs.bloodGlucose ?? 85) < 50 && !player.isSleeping) {
    bs.dizziness = Math.min(18, (bs.dizziness || 0) + 0.2 * dt);
  }

  // 1. Drain Hunger (Голод) - Balanced caloric expenditure
  const metVal = bs.metabolicRateMet ?? 1.3;
  const hungerDrain = 0.012 * metVal;
  player.needs.hunger = Math.max(0, player.needs.hunger - hungerDrain * dt);

  // 2. Drain Thirst (Жажда) - Basal + sweat evaporation + cold respiratory moisture loss
  const coldRespWaterLoss = (!player.isInVehicle && ambientTemp < 4.0) ? Math.min(0.025, (4.0 - ambientTemp) * 0.001 * metVal) : 0;
  const sweatFluidLoss = (bs.sweatRate || 0) * 0.12;
  const thirstDrain = 0.028 + Math.max(0, metVal - 1.0) * 0.012 + sweatFluidLoss + coldRespWaterLoss;
  if (ambientTemp > 24.0 && !player.isInVehicle && (bs.sweatRate || 0) < 0.05) {
    player.needs.thirst = Math.max(0, player.needs.thirst - (thirstDrain + Math.min(0.10, (ambientTemp - 24.0) * 0.01)) * dt);
  } else {
    player.needs.thirst = Math.max(0, player.needs.thirst - thirstDrain * dt);
  }
  bs.hydration = player.needs.thirst;

  // 3. Stamina / Oxygen Debt (EPOC) / Muscle Fatigue (Анаэробный резерв, кислородный долг и мышечная усталость)
  const isDrowsy = player.needs.sleepiness > 80;
  const isDehydrated = player.needs.thirst < 22;
  const isStarving = player.needs.hunger < 18 || (bs.bloodGlucose ?? 85) < 55;

  // Peripheral muscle fatigue accumulates slowly during heavy exertion (> 4.5 MET) and eases during low intensity / sitting
  if (metVal > 4.5 && !player.isInVehicle) {
    bs.muscleFatigue = Math.min(100, (bs.muscleFatigue || 0) + (metVal - 4.3) * 0.18 * dt);
  } else {
    const fatigueClearRate = (player.sittingState || player.isInVehicle) ? 1.15 : (onFootSpeedPx < 2.0 ? 0.65 : 0.18);
    bs.muscleFatigue = Math.max(0, (bs.muscleFatigue || 0) - fatigueClearRate * dt);
  }

  let maxEnergy = 100 - (bs.muscleFatigue || 0) * 0.30;
  if (isDrowsy) maxEnergy = Math.min(maxEnergy, 72);
  if (isDehydrated) maxEnergy = Math.min(maxEnergy, 58);
  if (isStarving) maxEnergy = Math.min(maxEnergy, 62);
  if ((bs.coPoisoning || 0) > 20) maxEnergy = Math.min(maxEnergy, 100 - bs.coPoisoning! * 0.7);
  maxEnergy = Math.max(15, maxEnergy);

  // A jump flag can outlive the jump itself (player sat down or boarded a vehicle mid-air, and the pedestrian
  // integrator that lands the player is skipped while seated). A stale flag used to feed oxygen debt forever.
  if ((player.isInVehicle || player.sittingState) && player.isJumping) {
    player.isJumping = false;
    player.z = 0;
    player.vz = 0;
  }

  const isHeavyExertion = !player.isInVehicle && !player.sittingState && metVal > 5.8 && onFootSpeedPx > 32;
  if (isHeavyExertion) {
    const anaerobicEffort = metVal - 5.2;
    const staminaBurnRate = anaerobicEffort * (3.1 + totalMobilityPenalty * 0.08) * (isDehydrated ? 1.25 : 1.0);
    player.needs.energy = Math.max(0, player.needs.energy - staminaBurnRate * dt);
    // Anaerobic work builds the debt; the aerobic system still pays back a small share while running
    const debtNow = bs.oxygenDebt || 0;
    bs.oxygenDebt = Math.max(0, Math.min(100, debtNow + anaerobicEffort * 2.2 * dt - debtNow * 0.006 * dt));
  } else {
    // EPOC (excess post-exercise oxygen consumption) decays exponentially, not linearly: the fast
    // alactacid/lactacid phase has a half-life of roughly 10-25 s, dominated by posture and residual effort.
    // A small constant floor guarantees the tail reaches zero instead of lingering asymptotically.
    const epocDecayPerSec = (player.sittingState || player.isInVehicle)
      ? 0.060
      : (onFootSpeedPx < 2.2 ? 0.046 : (onFootSpeedPx < 36 ? 0.032 : 0.018));
    const debtNow = bs.oxygenDebt || 0;
    const hydrationMod = isDehydrated ? 0.65 : 1.0;
    const epocClear = (debtNow * epocDecayPerSec + 0.6) * hydrationMod;
    bs.oxygenDebt = Math.max(0, debtNow - epocClear * dt);

    // ATP stamina recovers proportional to posture & throttled slightly while oxygen debt is high
    let recoveryRate = (player.sittingState || player.isInVehicle)
      ? 32.0
      : (onFootSpeedPx < 2.2 ? 24.0 : 12.0);
    if ((bs.oxygenDebt || 0) > 35) recoveryRate *= 0.68;
    if (isDrowsy) recoveryRate *= 0.68;
    if (isDehydrated) recoveryRate *= 0.50;
    if (isStarving) recoveryRate *= 0.70;
    if (player.needs.energy < maxEnergy) {
      player.needs.energy = Math.min(maxEnergy, player.needs.energy + recoveryRate * dt);
    } else if (player.needs.energy > maxEnergy) {
      player.needs.energy = Math.max(maxEnergy, player.needs.energy - 3.5 * dt);
    }
  }
  bs.energy = player.needs.energy;

  // 4. Sleepiness (Сонливость) - Circadian rhythm and homeostatic sleep drive
  if (player.consecutiveWakeHours === undefined) {
    player.consecutiveWakeHours = 4.0; // Assume fresh waking state on initialization
  }

  // Smooth time tracking without artificial starvation/fatigue penalties on time presets or skips
  player.prevTimeHour = timeHour;

  if (player.isSleeping) {
    player.consecutiveWakeHours = 0;
  } else {
    // 24 real minutes = 24 in-game hours (1 in-game hour per 60 real seconds)
    const elapsedHours = dt * (1 / 60);
    player.consecutiveWakeHours = (player.consecutiveWakeHours || 0) + elapsedHours;
  }

  // A. Base fatigue accumulation rate (calibrated so player comfortably enjoys 30-45 real minutes of activity)
  let baseRate = 0.022;

  // B. Circadian Rhythm Multiplier based on biological clock
  let circadianMultiplier = 1.0;
  if (timeHour >= 2.0 && timeHour < 6.0) {
    circadianMultiplier = 1.6; // Melatonin peak, gentle biological sleep pressure
  } else if (timeHour >= 6.0 && timeHour < 12.0) {
    // "Second wind" morning alert window. Sun & morning cortisol block sleepiness
    circadianMultiplier = 0.45;
  } else if (timeHour >= 12.0 && timeHour < 16.0) {
    circadianMultiplier = 0.85; // Afternoon dip
  } else if (timeHour >= 16.0 && timeHour < 21.0) {
    circadianMultiplier = 0.65; // Evening plateau
  } else {
    // 21:00 to 02:00
    circadianMultiplier = 1.35; // Night onset
  }

  // C. Homeostatic Sleep Pressure (Time awake multiplier)
  let homeostaticMultiplier = 1.0;
  const wakeHours = player.consecutiveWakeHours || 0;
  if (wakeHours > 20.0) {
    homeostaticMultiplier = 1.0 + Math.min(1.5, (wakeHours - 20.0) * 0.08);
  } else if (wakeHours < 6.0) {
    homeostaticMultiplier = 0.65;
  }

  // D. Physical Exertion & Driving Factors
  let physicalFactor = 1.0;
  if (!player.isInVehicle && (bs.metabolicRateMet || 1.3) > 6.5) {
    physicalFactor = 1.35; // Sustained heavy physical sprinting
  } else if (player.isInVehicle && player.speed > 10) {
    const isNightTime = timeHour >= 22 || timeHour < 6;
    physicalFactor = isNightTime ? 1.1 : 0.95;
  }

  // Calculate final sleepiness rate with safety cap
  const rawSleepinessRate = baseRate * circadianMultiplier * homeostaticMultiplier * physicalFactor;
  const finalSleepinessRate = Math.min(0.045, rawSleepinessRate);
  player.needs.sleepiness = Math.min(100, player.needs.sleepiness + finalSleepinessRate * dt);

  // F. Sleep deprivation side effects: gentle drowsiness (no sudden violent dizziness storms or surprise faints)
  if (player.needs.sleepiness > 85 && !player.isSleeping && !player.isFainting) {
    if (!player.bodyState.dizziness) player.bodyState.dizziness = 0;
    // Mild drowsy blur up to 25%, not a 100% spinning cyclone
    player.bodyState.dizziness = Math.min(25, player.bodyState.dizziness + 0.35 * dt);

    if (player.needs.sleepiness >= 99 && wakeHours > 48.0) {
      if (Math.random() < 0.005 * dt) {
        player.isFainting = true;
        player.faintTimer = 12 + Math.random() * 8; // Brief 12-20s micro-sleep
        sound.playGroan();

        player.needs.sleepiness = Math.max(65, player.needs.sleepiness - 25);
        player.needs.energy = Math.min(50, player.needs.energy + 25);
        player.consecutiveWakeHours = Math.max(14.0, player.consecutiveWakeHours - 10.0);
      }
    }
  }

  // 4b. Fullness drain (Наполненность желудка - еда и вода перевариваются)
  if ((player.needs.fullness || 0) > 0) {
    const fullnessDrain = (bs.metabolicRateMet || 1.3) > 6.5 ? 0.09 : 0.055;
    player.needs.fullness = Math.max(0, player.needs.fullness! - fullnessDrain * dt);
  }

  // 4c. Nausea drain (Тошнота проходит со временем)
  if ((player.needs.nausea || 0) > 0) {
    player.needs.nausea = Math.max(0, player.needs.nausea! - 0.8 * dt);
  }

  // 4d. Nausea effects: if very nauseous, lose health
  if ((player.needs.nausea || 0) > 80) {
    player.needs.health = Math.max(0, player.needs.health - 1.5 * dt);
  }

  // 5. Health & Survival Effects (Здоровье и Выживание)
  if (player.needs.hunger <= 0) {
    // Starvation damage (gradual organ & tissue depletion)
    player.needs.health = Math.max(0, player.needs.health - 0.25 * dt);
  }
  if (player.needs.thirst <= 0) {
    // Dehydration damage (severe cellular dehydration & circulatory collapse)
    player.needs.health = Math.max(0, player.needs.health - 0.65 * dt);
  }
  if (
    player.needs.hunger > 60 &&
    player.needs.thirst > 60 &&
    player.needs.energy > 30 &&
    (bs.temperature >= 36.2 && bs.temperature <= 37.3) &&
    player.needs.health < 100 &&
    player.needs.health > 0
  ) {
    player.needs.health = Math.min(100, player.needs.health + 0.85 * dt);
  }

  // Hospital emergency revival if health <= 0
  if (player.needs.health <= 0 && !player.isFainting && !player.isHospitalized && !player.needsHospitalEvacuation) {
    player.isFainting = true;
    player.needsHospitalEvacuation = true;
    player.evacPhase = 'dispatch';
    if (!player.evacCause) {
      const bs = player.bodyState;
      if (bs && (bs.temperature || 36.6) < 34) {
        player.evacCause = 'hypothermia';
      } else if (bs && (bs.bloodLoss || 0) > 25) {
        player.evacCause = 'blood_loss';
      } else if (player.needs.hunger < 5 || player.needs.thirst < 5) {
        player.evacCause = 'starvation';
      } else {
        player.evacCause = 'general';
      }
    }
    player.faintTimer = 0;
    player.vx = 0;
    player.vy = 0;
    if (player.isInVehicle) {
      const evacVeh = player.currentVehicleId
        ? world.vehicles.find((v) => v.id === player.currentVehicleId)
        : null;
      if (evacVeh) {
        evacVeh.isPlayerControlled = false;
      }
      player.isInVehicle = false;
      player.currentVehicleId = null;
    }
    sound.playGroan();
  }

}

// Helper to compute if point is within road segment bounds
function isPointInRoadSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  halfWidth: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) {
    const dSq = (px - x1) * (px - x1) + (py - y1) * (py - y1);
    return dSq <= halfWidth * halfWidth;
  }
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  if (t < 0) t = 0;
  else if (t > 1) t = 1;
  const projX = x1 + t * dx;
  const projY = y1 + t * dy;
  const dSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);
  return dSq <= halfWidth * halfWidth;
}

type Road = RoadSegment;

interface StaticSurfaceCell {
  roads: Road[];
  intersections: Intersection[];
  junctions: JunctionShape[];
  roundabouts: any[];
  parkings: any[];
  sidewalks: any[];
  driveways: any[];
  fields: any[];
}

const SURFACE_CELL_SIZE = 500;
let lastIndexedWorldForSurface: GameWorld | null = null;
const surfaceSpatialGrid = new Map<number, StaticSurfaceCell>();

function getSurfaceGridKey(cx: number, cy: number): number {
  return ((cx & 0xffff) << 16) | (cy & 0xffff);
}

function getOrCreateSurfaceCell(cx: number, cy: number): StaticSurfaceCell {
  const key = getSurfaceGridKey(cx, cy);
  let cell = surfaceSpatialGrid.get(key);
  if (!cell) {
    cell = {
      roads: [],
      intersections: [],
      junctions: [],
      roundabouts: [],
      parkings: [],
      sidewalks: [],
      driveways: [],
      fields: []
    };
    surfaceSpatialGrid.set(key, cell);
  }
  return cell;
}

export function ensureSurfaceSpatialIndex(world: GameWorld): void {
  if (lastIndexedWorldForSurface === world && surfaceSpatialGrid.size > 0) {
    return;
  }
  lastIndexedWorldForSurface = world;
  surfaceSpatialGrid.clear();

  // Index Roads
  const roads = world.roads || [];
  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    const halfWidth = road.width / 2 + 10;
    let rMinX = road._minX;
    let rMaxX = road._maxX;
    let rMinY = road._minY;
    let rMaxY = road._maxY;

    if (rMinX === undefined || rMaxX === undefined || rMinY === undefined || rMaxY === undefined) {
      if (road.curvePoints && road.curvePoints.length > 0) {
        let mx = Infinity, Mx = -Infinity, my = Infinity, My = -Infinity;
        for (let k = 0; k < road.curvePoints.length; k++) {
          const pt = road.curvePoints[k];
          if (pt.x < mx) mx = pt.x;
          if (pt.x > Mx) Mx = pt.x;
          if (pt.y < my) my = pt.y;
          if (pt.y > My) My = pt.y;
        }
        road._minX = rMinX = mx;
        road._maxX = rMaxX = Mx;
        road._minY = rMinY = my;
        road._maxY = rMaxY = My;
      } else {
        road._minX = rMinX = Math.min(road.x1, road.x2);
        road._maxX = rMaxX = Math.max(road.x1, road.x2);
        road._minY = rMinY = Math.min(road.y1, road.y2);
        road._maxY = rMaxY = Math.max(road.y1, road.y2);
      }
    }

    const minCx = Math.floor((rMinX - halfWidth) / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((rMaxX + halfWidth) / SURFACE_CELL_SIZE);
    const minCy = Math.floor((rMinY - halfWidth) / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((rMaxY + halfWidth) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).roads.push(road);
      }
    }
  }

  // Index Intersections
  const intersections = world.intersections || [];
  const junctionShapes = getJunctionShapes(world);
  for (let i = 0; i < intersections.length; i++) {
    const inter = intersections[i];
    const shape = junctionShapes.get(inter.id);
    const halfW = inter.width / 2 + 4;
    const halfH = inter.height / 2 + 4;
    const minCx = Math.floor((shape ? shape.minX : inter.x - halfW) / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((shape ? shape.maxX : inter.x + halfW) / SURFACE_CELL_SIZE);
    const minCy = Math.floor((shape ? shape.minY : inter.y - halfH) / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((shape ? shape.maxY : inter.y + halfH) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const cell = getOrCreateSurfaceCell(cx, cy);
        if (shape) cell.junctions.push(shape);
        else cell.intersections.push(inter);
      }
    }
  }

  // Index Roundabouts
  const roundabouts = world.roundabouts || [];
  for (let i = 0; i < roundabouts.length; i++) {
    const rb = roundabouts[i];
    const r = rb.radius + 6;
    const minCx = Math.floor((rb.x - r) / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((rb.x + r) / SURFACE_CELL_SIZE);
    const minCy = Math.floor((rb.y - r) / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((rb.y + r) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).roundabouts.push(rb);
      }
    }
  }

  // Index Parkings
  const parkings = world.parkings || [];
  for (let i = 0; i < parkings.length; i++) {
    const pk = parkings[i];
    const minCx = Math.floor(pk.x / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((pk.x + pk.width) / SURFACE_CELL_SIZE);
    const minCy = Math.floor(pk.y / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((pk.y + pk.height) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).parkings.push(pk);
      }
    }
  }

  // Index Sidewalks
  const sidewalks = world.sidewalks || [];
  for (let i = 0; i < sidewalks.length; i++) {
    const sw = sidewalks[i];
    const minCx = Math.floor(sw.x / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((sw.x + sw.width) / SURFACE_CELL_SIZE);
    const minCy = Math.floor(sw.y / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((sw.y + sw.height) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).sidewalks.push(sw);
      }
    }
  }

  // Index Driveways
  const driveways = world.driveways || [];
  for (let i = 0; i < driveways.length; i++) {
    const dw = driveways[i];
    const minCx = Math.floor(dw.x / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((dw.x + dw.width) / SURFACE_CELL_SIZE);
    const minCy = Math.floor(dw.y / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((dw.y + dw.height) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).driveways.push(dw);
      }
    }
  }

  // Index Agricultural fields
  for (let i = 0; i < AGRICULTURAL_FIELDS.length; i++) {
    const f = AGRICULTURAL_FIELDS[i];
    const b = f.bounds;
    const minCx = Math.floor(b.x / SURFACE_CELL_SIZE);
    const maxCx = Math.floor((b.x + b.width) / SURFACE_CELL_SIZE);
    const minCy = Math.floor(b.y / SURFACE_CELL_SIZE);
    const maxCy = Math.floor((b.y + b.height) / SURFACE_CELL_SIZE);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        getOrCreateSurfaceCell(cx, cy).fields.push(f);
      }
    }
  }
}

export function getRoadsNearPoint(world: GameWorld, px: number, py: number): Road[] {
  ensureSurfaceSpatialIndex(world);
  const cx = Math.floor(px / SURFACE_CELL_SIZE);
  const cy = Math.floor(py / SURFACE_CELL_SIZE);
  const cell = surfaceSpatialGrid.get(getSurfaceGridKey(cx, cy));
  return cell ? cell.roads : (world.roads || []);
}

export function getSurfaceTypeAt(world: GameWorld, x: number, y: number): { type: string; grip: number; extraDrag: number } {
  // 0. Check River "Быстрица" and aquatic fluid bodies
  const riverWater = getRiverWaterAt(x, y);
  const isFreezing = isWorldFreezing(world);
  if (riverWater.inWater && !riverWater.isBridge) {
    if (isFreezing) {
      // Solid frozen northern river ice sheet: driftable glaze ice surface
      return {
        type: 'ice',
        grip: 0.12,
        extraDrag: 0.5
      };
    }
    const d = riverWater.depth;
    return {
      type: 'water',
      grip: Math.max(0.08, 0.44 - d * 0.24),
      extraDrag: 45 + d * 150
    };
  } else if (!riverWater.inWater && riverWater.surfaceType === 'river_mud') {
    return { type: isFreezing ? 'frozen_ground' : 'mud', grip: isFreezing ? 0.45 : 0.55, extraDrag: isFreezing ? 2 : 10 };
  } else if (!riverWater.inWater && riverWater.surfaceType === 'river_sand') {
    return { type: isFreezing ? 'frozen_sand' : 'sand', grip: isFreezing ? 0.50 : 0.68, extraDrag: isFreezing ? 1 : 5 };
  }

  // City exit 4-to-2 lane taper into 2-lane M-12 (x = 8000..8240, y = 4000)
  if (x >= 7994 && x <= 8246 && y >= 3898 && y <= 4102) {
    const t = Math.max(0, Math.min(1, (x - 8000) / 240));
    const taperHalfW = 96 - 48 * t + 6;
    if (Math.abs(y - 4000) <= taperHalfW) {
      return { type: 'asphalt', grip: 1.00, extraDrag: 0 };
    }
  }

  ensureSurfaceSpatialIndex(world);
  const cx = Math.floor(x / SURFACE_CELL_SIZE);
  const cy = Math.floor(y / SURFACE_CELL_SIZE);
  const cell = surfaceSpatialGrid.get(getSurfaceGridKey(cx, cy));

  if (cell) {
    // 0. Angled junctions are drawn over the roads that meet there, so they win over them
    for (let i = 0; i < cell.junctions.length; i++) {
      const shape = cell.junctions[i];
      if (!isInsideJunction(shape, x, y)) continue;
      if (shape.surface === 'dirt') return { type: 'dirt_road', grip: 0.82, extraDrag: 3 };
      if (shape.surface === 'gravel') return { type: 'gravel_road', grip: 0.88, extraDrag: 2 };
      return { type: 'asphalt', grip: 1.00, extraDrag: 0 };
    }

    // 1. Check roads in this cell
    const roads = cell.roads;
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i];
      const halfWidth = road.width / 2 + 6;

      const rMinX = road._minX ?? Math.min(road.x1, road.x2);
      const rMaxX = road._maxX ?? Math.max(road.x1, road.x2);
      const rMinY = road._minY ?? Math.min(road.y1, road.y2);
      const rMaxY = road._maxY ?? Math.max(road.y1, road.y2);

      if (x < rMinX - halfWidth || x > rMaxX + halfWidth || y < rMinY - halfWidth || y > rMaxY + halfWidth) {
        continue;
      }

      let onThisRoad = false;

      if (road.curvePoints && road.curvePoints.length > 1) {
        const pts = road.curvePoints;
        const n = pts.length;
        for (let j = 0; j < n - 1; j++) {
          const pA = pts[j];
          const pB = pts[j + 1];
          const segMinX = pA.x < pB.x ? pA.x : pB.x;
          const segMaxX = pA.x > pB.x ? pA.x : pB.x;
          const segMinY = pA.y < pB.y ? pA.y : pB.y;
          const segMaxY = pA.y > pB.y ? pA.y : pB.y;

          if (x < segMinX - halfWidth || x > segMaxX + halfWidth || y < segMinY - halfWidth || y > segMaxY + halfWidth) {
            continue;
          }

          if (isPointInRoadSegment(x, y, pA.x, pA.y, pB.x, pB.y, halfWidth)) {
            onThisRoad = true;
            break;
          }
        }
      } else if (road.direction === 'horizontal') {
        const minRoadX = Math.min(road.x1, road.x2);
        const maxRoadX = Math.max(road.x1, road.x2);
        if (x >= minRoadX - 6 && x <= maxRoadX + 6 && y >= road.y1 - halfWidth && y <= road.y1 + halfWidth) {
          onThisRoad = true;
        }
      } else if (road.direction === 'vertical') {
        const minRoadY = Math.min(road.y1, road.y2);
        const maxRoadY = Math.max(road.y1, road.y2);
        if (y >= minRoadY - 6 && y <= maxRoadY + 6 && x >= road.x1 - halfWidth && x <= road.x1 + halfWidth) {
          onThisRoad = true;
        }
      } else {
        // Diagonal or angled straight segment
        if (isPointInRoadSegment(x, y, road.x1, road.y1, road.x2, road.y2, halfWidth)) {
          onThisRoad = true;
        }
      }

      if (onThisRoad) {
        if (road.isDirt) return { type: 'dirt_road', grip: 0.82, extraDrag: 3 };
        if (road.isGravel) return { type: 'gravel_road', grip: 0.88, extraDrag: 2 };
        if (road.surface === 'rough_asphalt') return { type: 'asphalt', grip: 0.93, extraDrag: 0.5 };
        if (road.surface === 'concrete_plates') return { type: 'asphalt', grip: 0.95, extraDrag: 0.3 };
        if (road.surface === 'patched_asphalt') return { type: 'asphalt', grip: 0.96, extraDrag: 0.2 };
        return { type: 'asphalt', grip: 1.00, extraDrag: 0 };
      }
    }

    // 2. Check intersections in this cell
    const intersections = cell.intersections;
    for (let i = 0; i < intersections.length; i++) {
      const inter = intersections[i];
      const halfW = inter.width / 2;
      const halfH = inter.height / 2;
      if (x >= inter.x - halfW && x <= inter.x + halfW && y >= inter.y - halfH && y <= inter.y + halfH) {
        if (inter.isDirt) return { type: 'dirt_road', grip: 0.82, extraDrag: 3 };
        if (inter.isGravel) return { type: 'gravel_road', grip: 0.88, extraDrag: 2 };
        return { type: 'asphalt', grip: 1.00, extraDrag: 0 };
      }
    }

    // 3. Check roundabouts in this cell
    const roundabouts = cell.roundabouts;
    for (let i = 0; i < roundabouts.length; i++) {
      const rb = roundabouts[i];
      const dx = x - rb.x;
      const dy = y - rb.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= rb.radius && dist >= rb.innerRadius) {
        return { type: 'asphalt', grip: 1.00, extraDrag: 0 };
      }
    }

    // 4. Check parking areas & sidewalks & driveways in this cell
    const parkings = cell.parkings;
    for (let i = 0; i < parkings.length; i++) {
      const pk = parkings[i];
      if (x >= pk.x && x <= pk.x + pk.width && y >= pk.y && y <= pk.y + pk.height) {
        return { type: 'concrete', grip: 0.98, extraDrag: 0 };
      }
    }

    const sidewalks = cell.sidewalks;
    for (let i = 0; i < sidewalks.length; i++) {
      const sw = sidewalks[i];
      if (x >= sw.x && x <= sw.x + sw.width && y >= sw.y && y <= sw.y + sw.height) {
        return { type: 'concrete', grip: 0.98, extraDrag: 1 };
      }
    }

    const driveways = cell.driveways;
    for (let i = 0; i < driveways.length; i++) {
      const dw = driveways[i];
      if (x >= dw.x && x <= dw.x + dw.width && y >= dw.y && y <= dw.y + dw.height) {
        return { type: 'concrete', grip: 0.98, extraDrag: 0 };
      }
    }

    // 5. Check Agricultural Fields in this cell (respecting exclusion cutouts & compacted tramlines)
    const fields = cell.fields;
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i];
      if (!isPointInAgriculturalField(f, x, y)) continue;
      const tramline = getFieldTramlineFactor(f, x, y);
      if (f.type === 'plowed') {
        return { type: 'dirt_road', grip: 0.50, extraDrag: 36 };
      } else if (f.type === 'wheat') {
        if (tramline > 0.3) return { type: 'dirt_road', grip: 0.72, extraDrag: 11 };
        return { type: 'grass', grip: 0.58, extraDrag: 26 };
      } else if (f.type === 'clover') {
        return { type: 'grass', grip: 0.60, extraDrag: 20 };
      } else if (f.type === 'sunflower') {
        if (tramline > 0.3) return { type: 'dirt_road', grip: 0.70, extraDrag: 12 };
        return { type: 'dirt_road', grip: 0.52, extraDrag: 32 };
      } else if (f.type === 'pasture') {
        return { type: 'grass', grip: 0.58, extraDrag: 20 };
      }
    }
  }

  // 6. Natural Offroad Ecological Terrain & Biomes (Seamless First-Principles Simulation)
  const biome = getBiomeSampleAt(x, y);
  return {
    type: biome.surfaceType,
    grip: biome.grip,
    extraDrag: biome.extraDrag
  };
}

export function getSurfaceOffroadProps(surfType: string, isWet: boolean, isStormWeather: boolean, isSnowy: boolean = false) {
  let baseSink = 0.0;
  let wetExtraDrag = 0;
  let wetGripMult = 1.0;
  let isOffroad = false;
  let bermColor = '#452a18';
  let grooveColor = '#24140a';

  switch (surfType) {
    case 'mud':
      isOffroad = true;
      baseSink = isWet ? (isStormWeather ? 1.35 : 1.10) : 0.70;
      wetExtraDrag = isWet ? (isStormWeather ? 34 : 24) : 10;
      wetGripMult = isWet ? 0.42 : 0.68;
      bermColor = isSnowy ? '#cbd5e1' : '#3a200f';
      grooveColor = isSnowy ? '#334155' : '#150c05';
      break;
    case 'dirt_road':
      isOffroad = true;
      baseSink = isSnowy ? 0.45 : (isWet ? (isStormWeather ? 0.85 : 0.65) : 0.10);
      wetExtraDrag = isSnowy ? 8 : (isWet ? (isStormWeather ? 16 : 10) : 1);
      wetGripMult = isSnowy ? 0.58 : (isWet ? 0.65 : 0.98);
      bermColor = isSnowy ? '#e2e8f0' : (isWet ? '#442614' : '#6e4726');
      grooveColor = isSnowy ? '#475569' : (isWet ? '#1c1007' : '#3d2514');
      break;
    case 'grass':
      isOffroad = true;
      baseSink = isSnowy ? 0.55 : (isWet ? (isStormWeather ? 0.70 : 0.52) : 0.24);
      wetExtraDrag = isSnowy ? 10 : (isWet ? (isStormWeather ? 15 : 10) : 3);
      wetGripMult = isSnowy ? 0.52 : (isWet ? 0.62 : 0.92);
      bermColor = isSnowy ? '#f1f5f9' : (isWet ? '#2f3b1b' : '#3f5922');
      grooveColor = isSnowy ? '#cbd5e1' : (isWet ? '#1b1f0e' : '#1e3810');
      break;
    case 'sand':
      isOffroad = true;
      baseSink = isWet ? 0.72 : 0.58;
      wetExtraDrag = isWet ? 14 : 8;
      wetGripMult = isWet ? 0.65 : 0.85;
      bermColor = isSnowy ? '#f1f5f9' : (isWet ? '#78350f' : '#b45309');
      grooveColor = isSnowy ? '#94a3b8' : (isWet ? '#451a03' : '#78350f');
      break;
    case 'gravel_road':
      isOffroad = true;
      baseSink = isSnowy ? 0.25 : (isWet ? 0.22 : 0.06);
      wetExtraDrag = isSnowy ? 6 : (isWet ? 4 : 1);
      wetGripMult = isSnowy ? 0.68 : (isWet ? 0.82 : 0.98);
      bermColor = isSnowy ? '#e2e8f0' : '#64748b';
      grooveColor = isSnowy ? '#94a3b8' : '#334155';
      break;
    case 'rock':
      baseSink = 0.05;
      wetExtraDrag = 1;
      wetGripMult = isSnowy ? 0.50 : (isWet ? 0.82 : 1.0);
      bermColor = isSnowy ? '#e2e8f0' : '#78716c';
      grooveColor = isSnowy ? '#64748b' : '#44403c';
      break;
    default: // asphalt, concrete — weather grip is applied once via getEffectiveWeatherWeights()
      baseSink = 0.0;
      wetExtraDrag = 0;
      wetGripMult = 1.0;
      bermColor = isSnowy ? '#cbd5e1' : '#1e293b';
      grooveColor = isSnowy ? '#475569' : '#0f172a';
      break;
  }
  return { baseSink, wetExtraDrag, wetGripMult, isOffroad, bermColor, grooveColor };
}

interface VehicleFrameTrackCtx {
  wheelFL: WheelState;
  wheelFR: WheelState;
  wheelRL: WheelState;
  wheelRR: WheelState;
  isHandbraking: boolean;
  isBurnoutHolding: boolean;
  isBrakeLocked: boolean;
  isAbsActive: boolean;
  brake: number;
  slipMagnitude: number;
  clearanceFactor: number;
  massFactor: number;
}

function sampleTrackWheelCoating(world: GameWorld, x: number, y: number, coat: SubstanceCoat) {
  if (world.puddles && world.puddles.length > 0) {
    for (let pi = 0; pi < world.puddles.length; pi++) {
      const pud = world.puddles[pi];
      const pr = Math.max(pud.radiusX, pud.radiusY);
      if (Math.abs(x - pud.x) < pr && Math.abs(y - pud.y) < pr) {
        coat.water = Math.min(1.0, coat.water + 0.50);
        coat.mud = Math.max(0, coat.mud - 0.12);
        break;
      }
    }
  }
  if (world.stains && world.stains.length > 0) {
    for (let si = 0; si < world.stains.length; si++) {
      const st = world.stains[si];
      if (st.type === 'soil' || st.type === 'snow_footprint') continue;
      if (Math.abs(x - st.x) < st.radius && Math.abs(y - st.y) < st.radius) {
        if (st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'fuel' || st.type === 'diesel' || st.type === 'brake_fluid') {
          coat.oil = Math.min(1.0, coat.oil + 0.60);
        } else if (st.type === 'sand') {
          coat.sand = Math.min(1.0, coat.sand + 0.58);
        } else if (st.type === 'blood') {
          coat.oil = Math.min(0.65, coat.oil + 0.35);
        } else {
          coat.water = Math.min(1.0, coat.water + 0.46);
        }
        break;
      }
    }
  }
}

export function emitVehicleWheelTracks(
  vehicle: Vehicle,
  world: GameWorld,
  dt: number,
  player?: Player
) {
  if (!world.skidMarks) world.skidMarks = [];
  const specs = getVehicleWheelTrackSpecs(vehicle);
  if (specs.length === 0) return;

  const cosA = Math.cos(vehicle.angle);
  const sinA = Math.sin(vehicle.angle);
  const vAny = vehicle as any;

  if (!vAny._vWheelTracker) {
    const posMap: Record<string, { x: number; y: number; arc: number; coat: SubstanceCoat }> = {};
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      posMap[s.id] = {
        x: vehicle.x + cosA * s.localX - sinA * s.localY,
        y: vehicle.y + sinA * s.localX + cosA * s.localY,
        arc: 0,
        coat: createEmptySubstanceCoat(),
      };
    }
    vAny._vWheelTracker = {
      wheels: posMap,
      lastX: vehicle.x,
      lastY: vehicle.y,
      lastAngle: vehicle.angle,
    };
    return;
  }

  const tracker = vAny._vWheelTracker as {
    wheels: Record<string, { x: number; y: number; arc: number; coat: SubstanceCoat }>;
    lastX: number;
    lastY: number;
    lastAngle: number;
  };

  const movedDist = Math.hypot(vehicle.x - tracker.lastX, vehicle.y - tracker.lastY);
  const dAng = Math.abs(vehicle.angle - tracker.lastAngle);
  if (movedDist > 95) {
    // Teleport / respawn reset
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const wx = vehicle.x + cosA * s.localX - sinA * s.localY;
      const wy = vehicle.y + sinA * s.localX + cosA * s.localY;
      if (!tracker.wheels[s.id]) {
        tracker.wheels[s.id] = { x: wx, y: wy, arc: 0, coat: createEmptySubstanceCoat() };
      } else {
        tracker.wheels[s.id].x = wx;
        tracker.wheels[s.id].y = wy;
      }
    }
    tracker.lastX = vehicle.x;
    tracker.lastY = vehicle.y;
    tracker.lastAngle = vehicle.angle;
    return;
  }

  const frameCtx: VehicleFrameTrackCtx | undefined = vAny._frameTrackCtx;
  const aiTrackState: { isSkidding: boolean; slipRatio: number; absPulse: boolean } | undefined = vAny._aiTrackState;
  const hasSlipping = Boolean(
    frameCtx &&
    (frameCtx.wheelFL.isSlipping || frameCtx.wheelFR.isSlipping || frameCtx.wheelRL.isSlipping || frameCtx.wheelRR.isSlipping || vehicle.isDrifting)
  ) || Boolean(aiTrackState?.isSkidding);

  const minStep = hasSlipping ? 2.8 : 4.8;
  if (movedDist < minStep && dAng * 18 < minStep) return;

  // Distance cull for ambient non-player rolling tracks so far-away traffic doesn't flush out player's local history
  let distSqToPlayer = 0;
  if (player && !vehicle.isPlayerControlled && !vehicle.towedById) {
    const dxP = vehicle.x - player.x;
    const dyP = vehicle.y - player.y;
    distSqToPlayer = dxP * dxP + dyP * dyP;
    if (distSqToPlayer > 1250 * 1250) {
      // Just advance anchors cleanly without emitting
      for (let i = 0; i < specs.length; i++) {
        const s = specs[i];
        const wx = vehicle.x + cosA * s.localX - sinA * s.localY;
        const wy = vehicle.y + sinA * s.localX + cosA * s.localY;
        if (!tracker.wheels[s.id]) {
          tracker.wheels[s.id] = { x: wx, y: wy, arc: 0, coat: createEmptySubstanceCoat() };
        } else {
          tracker.wheels[s.id].x = wx;
          tracker.wheels[s.id].y = wy;
        }
      }
      tracker.lastX = vehicle.x;
      tracker.lastY = vehicle.y;
      tracker.lastAngle = vehicle.angle;
      return;
    }
  }

  const isAmbientFar = distSqToPlayer > 760 * 760 && !hasSlipping;
  const curCal = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
  const curAtmo = calculateClimateAtmosphere(
    curCal,
    world.weather || 'clear',
    world.previousWeather,
    typeof world.weatherTransition === 'number' ? world.weatherTransition : 1.0
  );
  const isFreezing = curAtmo.isFreezing || curAtmo.surfaceTemp <= 0;
  const ww = getEffectiveWeatherWeights(world, isFreezing);

  const isOffroadWet = ww.soilMoisture > 0.28 || ww.rain > 0.10 || ww.slushLevel > 0.15;
  const isRoadWet = ww.isWetSurface || ww.surfaceWetness > 0.24 || ww.rain > 0.12 || ww.slushLevel > 0.15;
  const isStormWeather = world.weather === 'storm' || world.weather === 'blizzard' || ww.soilMoisture > 0.78;
  const isSnowyOffroad = ww.snowCover > 0.14 || ww.snow > 0.12;
  const isSnowyRoad = ww.roadSnowCover > 0.12 || ww.slushLevel > 0.14 || ww.snow > 0.14;
  const isIcy = ww.roadIceLevel > 0.22;

  const cfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;
  const massFactor = frameCtx?.massFactor ?? Math.min(2.6, Math.max(0.65, (cfg?.mass || 1400) / 1400));
  const clearanceFactor = frameCtx?.clearanceFactor ?? 1.0;
  const vSpeedKmh = Math.abs(vehicle.speed || 0) * PX_S_TO_SPEED_KMH;
  const isMachinery = isRoadMachinery(vehicle.type);

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const currX = vehicle.x + cosA * spec.localX - sinA * spec.localY;
    const currY = vehicle.y + sinA * spec.localX + cosA * spec.localY;

    let wState = tracker.wheels[spec.id];
    if (!wState) {
      wState = { x: currX, y: currY, arc: 0, coat: createEmptySubstanceCoat() };
      tracker.wheels[spec.id] = wState;
      continue;
    }

    const prevX = wState.x;
    const prevY = wState.y;
    const segLen = Math.hypot(currX - prevX, currY - prevY);
    if (segLen < 0.45 || segLen > 85) {
      wState.x = currX;
      wState.y = currY;
      continue;
    }

    const prevArc = wState.arc;
    const nextArc = prevArc + segLen;
    wState.arc = nextArc;
    wState.x = currX;
    wState.y = currY;

    const coat = wState.coat;
    const waterHere = getUniversalWaterDepthAt(world, currX, currY);
    if (waterHere > 0.22 && !isFreezing) {
      // Deep river/pond bottom mud washes tires
      coat.water = 1.0;
      coat.mud = Math.max(0, coat.mud - 0.3);
      continue;
    }

    const surf = getSurfaceTypeAt(world, currX, currY);
    const clearFrac = getBladeSnowClearAt(world, currX, currY);
    const isHardRoad = surf.type === 'asphalt' || surf.type === 'concrete' || surf.type === 'rock';
    const baseSnowDepth = isHardRoad ? ww.roadSnowCover : ww.snowCover;
    const snowDepthHere = baseSnowDepth * Math.max(0, 1 - clearFrac * 0.96);
    const slushHere = ww.slushLevel * Math.max(0, 1 - clearFrac * 0.92);
    const isSnowHere = clearFrac < 0.86 && (snowDepthHere > 0.08 || slushHere > 0.12 || ((isHardRoad ? isSnowyRoad : isSnowyOffroad) && clearFrac < 0.55));
    const offroad = getSurfaceOffroadProps(surf.type, isHardRoad ? isRoadWet : isOffroadWet, isStormWeather, isSnowHere);

    // Resolve slip state for this wheel
    let wheelSlip = aiTrackState ? aiTrackState.slipRatio : 0;
    let isWheelSkidding = Boolean(aiTrackState?.isSkidding);
    let isPowerSpin = false;
    let wheelSkidIntensity = isWheelSkidding ? Math.min(1.0, wheelSlip) : 0;

    if (frameCtx) {
      const wRef = spec.isRearAxle
        ? (spec.localY <= 0 ? frameCtx.wheelRL : frameCtx.wheelRR)
        : (spec.localY <= 0 ? frameCtx.wheelFL : frameCtx.wheelFR);
      isPowerSpin = !frameCtx.isHandbraking && !frameCtx.isBrakeLocked && Math.abs(wRef.slipRatio) > 0.85;
      isWheelSkidding = wRef.isSlipping || wRef.skidIntensity > 0.18;
      wheelSkidIntensity = wRef.skidIntensity;
      wheelSlip = Math.min(1.5, Math.max(isPowerSpin ? Math.abs(wRef.slipRatio) - 0.5 : 0, wRef.skidIntensity));
    }

    sampleTrackWheelCoating(world, currX, currY, coat);
    if (waterHere > 0.02) {
      coat.water = Math.min(1.0, coat.water + 0.45);
    }

    // 1. Snow / Slush Compaction Rut (works on BOTH asphalt/concrete AND offroad terrains!)
    if (isSnowHere && (snowDepthHere > 0.09 || slushHere > 0.15)) {
      const isSlushy = slushHere > 0.22 && !isFreezing;
      const snowDepthVal = Math.min(
        1.5,
        (isHardRoad ? 0.16 + Math.max(snowDepthHere, slushHere) * 0.48 : Math.max(0.24, offroad.baseSink * 0.85 + snowDepthHere * 0.55)) *
          Math.min(1.35, 0.72 + spec.loadWeight * 0.28) *
          (1.0 + wheelSlip * 0.35)
      );
      const cutThrough = isHardRoad && (wheelSlip > 0.48 || isSlushy);
      const grooveCol = isHardRoad
        ? (cutThrough ? '#1e293b' : '#3b4c63')
        : (isSlushy ? '#475569' : '#6f87a6');
      const bermCol = isSlushy ? '#cbd8e6' : '#eff6ff';
      const trackW = spec.width * (0.94 + Math.min(0.6, snowDepthVal) * 0.22);

      if (!isAmbientFar) {
        world.skidMarks.push({
          x1: prevX,
          y1: prevY,
          x2: currX,
          y2: currY,
          alpha: Math.min(0.92, 0.38 + Math.max(snowDepthHere, slushHere) * 0.45 + wheelSlip * 0.18),
          color: grooveCol,
          grooveColor: grooveCol,
          bermColor: bermCol,
          width: trackW,
          depth: snowDepthVal,
          surfaceType: surf.type,
          isWet: isSlushy || isRoadWet,
          isSnowy: true,
          isFrozen: isFreezing && snowDepthHere > 0.2,
          isDual: spec.isDual,
          dualGap: spec.dualGap,
          loadWeight: spec.loadWeight,
          slipRatio: wheelSlip,
          arcDist: prevArc,
          trackKind: 'snow_rut',
          treadPattern: spec.treadPattern,
        });
      }
      if (isSlushy) coat.water = Math.min(1.0, coat.water + segLen * 0.02);
      continue;
    }

    // 2. Soft Offroad Terrain (Dirt road, mud, sand, grass, gravel road)
    if (offroad.isOffroad) {
      if (surf.type === 'sand') {
        coat.sand = Math.min(1.0, coat.sand + segLen * 0.024);
      } else if (surf.type === 'gravel_road') {
        coat.sand = Math.min(0.75, coat.sand + segLen * 0.015);
      } else if (surf.type === 'mud' || isOffroadWet) {
        coat.mud = Math.min(1.0, coat.mud + segLen * 0.028);
        coat.water = Math.min(1.0, coat.water + segLen * 0.018);
      } else if (surf.type === 'dirt_road' || surf.type === 'grass') {
        coat.mud = Math.min(0.85, coat.mud + segLen * 0.016);
      }

      if (isAmbientFar && !isWheelSkidding) continue;

      const rawDepth = offroad.baseSink * massFactor * clearanceFactor * (0.75 + spec.loadWeight * 0.25) * (1.0 + wheelSlip * 0.48);
      const tireDepth =
        surf.type === 'gravel_road' && !isOffroadWet && !isWheelSkidding
          ? Math.max(0.06, rawDepth * 0.56)
          : isMachinery && spec.treadPattern === 'drum'
            ? Math.max(0.14, rawDepth * 0.92)
            : Math.max(0.08, rawDepth);

      const rutW = spec.width * (0.94 + Math.min(1.2, tireDepth) * 0.22);
      const rutAlpha = Math.min(0.95, Math.max(0.28, 0.34 + tireDepth * 0.45 + wheelSlip * 0.22));
      const wetRut = isOffroadWet || surf.type === 'mud' || coat.water > 0.35;

      world.skidMarks.push({
        x1: prevX,
        y1: prevY,
        x2: currX,
        y2: currY,
        alpha: rutAlpha,
        color: offroad.grooveColor,
        width: rutW,
        depth: tireDepth,
        surfaceType: surf.type,
        isWet: wetRut,
        isDual: spec.isDual,
        dualGap: spec.dualGap,
        loadWeight: spec.loadWeight,
        bermColor: offroad.bermColor,
        grooveColor: offroad.grooveColor,
        slipRatio: wheelSlip,
        arcDist: prevArc,
        trackKind: spec.treadPattern === 'drum' ? 'compaction' : 'rut',
        treadPattern: spec.treadPattern,
      });
      continue;
    }

    // 3. Hard Pavement (Asphalt / Concrete / Rock)
    const isAxleLocked = Boolean(frameCtx && ((frameCtx.isHandbraking && spec.isRearAxle) || frameCtx.isBrakeLocked));
    const isHardCornerOrBrake = Boolean(
      frameCtx &&
      ((vSpeedKmh > 22.0 && Math.abs(vehicle.steerAngle || 0) > 0.15) || (vSpeedKmh > 14.0 && frameCtx.brake > 0.38))
    );
    const intentionalMark = Boolean(
      frameCtx &&
      (isAxleLocked || (frameCtx.isBurnoutHolding && (spec.isRearAxle ? (frameCtx.wheelRL.isSlipping || frameCtx.wheelRR.isSlipping) : (frameCtx.wheelFL.isSlipping || frameCtx.wheelFR.isSlipping))))
    );
    const isSkidOnRoad =
      Boolean(aiTrackState?.isSkidding) ||
      (vSpeedKmh > 6.0 && (vehicle.isDrifting || isWheelSkidding || isHardCornerOrBrake)) ||
      intentionalMark;

    if (isRoadWet && coat.oil < 0.08 && coat.mud < 0.08) {
      coat.water = Math.max(coat.water, 0.48);
    }

    if (isSkidOnRoad && !isIcy) {
      const markAlpha = Math.max(
        0.18,
        Math.min(
          0.86,
          wheelSkidIntensity * 0.56 +
            ((frameCtx?.slipMagnitude ?? 0) / 75) +
            (isAxleLocked ? 0.32 : 0) +
            (isPowerSpin ? 0.30 : 0) +
            (isHardCornerOrBrake ? 0.18 : 0) +
            (aiTrackState?.isSkidding ? Math.min(0.45, aiTrackState.slipRatio * 0.5) : 0)
        )
      );
      const isAbsPulsed = Boolean((frameCtx?.isAbsActive && (frameCtx?.brake ?? 0) > 0.35 && !isAxleLocked) || aiTrackState?.absPulse);

      world.skidMarks.push({
        x1: prevX,
        y1: prevY,
        x2: currX,
        y2: currY,
        alpha: markAlpha,
        color: '#0e131b',
        width: spec.width * (1.0 + Math.min(0.20, wheelSlip * 0.14)),
        depth: 0,
        surfaceType: surf.type === 'concrete' ? 'concrete' : 'asphalt',
        isWet: isRoadWet || coat.water > 0.25,
        isDual: spec.isDual,
        dualGap: spec.dualGap,
        isAbsPulse: isAbsPulsed,
        loadWeight: spec.loadWeight,
        slipRatio: Math.max(0.28, wheelSlip),
        arcDist: prevArc,
        trackKind: 'rubber',
        treadPattern: spec.treadPattern,
      });
    } else if (coat.oil > 0.06 || coat.mud > 0.06 || coat.sand > 0.06 || coat.water > 0.12) {
      // Wet road water-clearing tracks OR carried mud/sand/oil tracks onto clean pavement
      const isPureAmbientWet = coat.oil <= 0.06 && coat.mud <= 0.06 && coat.sand <= 0.06;
      if (isAmbientFar && isPureAmbientWet) {
        // Skip far-away AI normal wet rolling tracks to preserve buffer
      } else {
        let trackKind: 'oil_carry' | 'mud_carry' | 'sand_carry' | 'wet_carry' = 'wet_carry';
        let carryAlpha = 0.24;
        let carryColor = '#141b24';
        if (coat.oil >= coat.mud && coat.oil >= coat.sand && coat.oil > 0.06) {
          trackKind = 'oil_carry';
          carryAlpha = Math.min(0.76, coat.oil * 0.74);
          carryColor = '#0b0f17';
        } else if (coat.mud >= coat.sand && coat.mud > 0.06) {
          trackKind = 'mud_carry';
          carryAlpha = Math.min(0.72, coat.mud * 0.70);
          carryColor = isRoadWet ? '#2b1e14' : '#4a3523';
        } else if (coat.sand > 0.06) {
          trackKind = 'sand_carry';
          carryAlpha = Math.min(0.66, coat.sand * 0.64);
          carryColor = '#bfa372';
        } else {
          trackKind = 'wet_carry';
          carryAlpha = Math.min(0.50, coat.water * 0.48);
          carryColor = '#151f2b';
        }

        world.skidMarks.push({
          x1: prevX,
          y1: prevY,
          x2: currX,
          y2: currY,
          alpha: carryAlpha,
          color: carryColor,
          width: spec.width * 0.98,
          depth: 0,
          surfaceType: surf.type === 'concrete' ? 'concrete' : 'asphalt',
          isWet: trackKind === 'wet_carry' || trackKind === 'oil_carry' || isRoadWet,
          isDual: spec.isDual,
          dualGap: spec.dualGap,
          loadWeight: spec.loadWeight,
          slipRatio: wheelSlip,
          arcDist: prevArc,
          trackKind,
          treadPattern: spec.treadPattern,
        });
      }
    }

    // Taper tire coatings when rolling on hard pavement
    const wear = segLen * 0.0038;
    coat.oil = Math.max(0, coat.oil - wear * 0.70);
    coat.mud = Math.max(0, coat.mud - wear * 0.85);
    coat.sand = Math.max(0, coat.sand - wear * 1.00);
    coat.water = Math.max(0, coat.water - wear * 1.15);
  }

  tracker.lastX = vehicle.x;
  tracker.lastY = vehicle.y;
  tracker.lastAngle = vehicle.angle;
}

function emitStationaryWheelChurn(
  vehicle: Vehicle,
  world: GameWorld,
  dt: number,
  isFrontSlipping: boolean,
  isRearSlipping: boolean,
  massFactor: number,
  clearanceFactor: number
) {
  const vAny = vehicle as any;
  vAny._wheelChurnTimer = (vAny._wheelChurnTimer || 0) + dt;
  if (vAny._wheelChurnTimer <= 0.08) return;
  vAny._wheelChurnTimer = 0;

  if (!world.skidMarks) world.skidMarks = [];
  const specs = getVehicleWheelTrackSpecs(vehicle);
  const cosA = Math.cos(vehicle.angle);
  const sinA = Math.sin(vehicle.angle);
  const ww = getEffectiveWeatherWeights(world, isWorldFreezing(world));
  const isWet = ww.soilMoisture > 0.28 || ww.rain > 0.10 || ww.slushLevel > 0.15;
  const isStorm = world.weather === 'storm' || world.weather === 'blizzard';
  const isSnow = ww.snowCover > 0.16 || ww.snow > 0.14;

  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i];
    const slipActive = spec.isRearAxle ? isRearSlipping : isFrontSlipping;
    if (!slipActive) continue;
    const wx = vehicle.x + cosA * spec.localX - sinA * spec.localY;
    const wy = vehicle.y + sinA * spec.localX + cosA * spec.localY;
    const surf = getSurfaceTypeAt(world, wx, wy);
    const isHard = surf.type === 'asphalt' || surf.type === 'concrete';
    const snowHere = isHard ? ww.roadSnowCover : ww.snowCover;
    const offroad = getSurfaceOffroadProps(surf.type, isWet, isStorm, isSnow);
    if (!offroad.isOffroad && snowHere <= 0.10) continue;

    const digDepth = Math.min(
      1.55,
      Math.max(0.24, offroad.baseSink) * massFactor * clearanceFactor * (0.8 + spec.loadWeight * 0.2) * 1.45
    );
    world.skidMarks.push({
      x1: wx - cosA * 2.5,
      y1: wy - sinA * 2.5,
      x2: wx + cosA * 2.5,
      y2: wy + sinA * 2.5,
      alpha: 0.90,
      color: snowHere > 0.10 ? '#475569' : offroad.grooveColor,
      width: spec.width * 1.28,
      depth: digDepth,
      surfaceType: surf.type,
      isWet: isWet || surf.type === 'mud',
      isSnowy: snowHere > 0.10,
      isDual: spec.isDual,
      dualGap: spec.dualGap,
      bermColor: snowHere > 0.10 ? '#eff6ff' : offroad.bermColor,
      grooveColor: snowHere > 0.10 ? '#475569' : offroad.grooveColor,
      slipRatio: 1.4,
      arcDist: (Date.now() * 0.05) % 100,
      trackKind: snowHere > 0.10 ? 'snow_rut' : 'rut',
      treadPattern: spec.treadPattern,
    });
  }
}

export function toggleCraneHookAttach(
  craneVehicle: Vehicle,
  world: GameWorld,
  player?: Player
): boolean {
  if (!isVehicleCraneTruck(craneVehicle)) return false;

  if (craneVehicle.craneHookedVehicleId) {
    const prevHooked = world.vehicles.find(v => v.id === craneVehicle.craneHookedVehicleId);
    if (prevHooked) {
      prevHooked.ghostingAlpha = 1.0;
      delete (prevHooked as any)._craneHookAngleOffset;
    }
    craneVehicle.craneHookedVehicleId = null;
    craneVehicle._craneSlingVx = 0;
    craneVehicle._craneSlingVy = 0;
    craneVehicle._craneSlingYawVel = 0;
    if (player) {
      addPlayerNotification(player, 'Стропы отцеплены: груз освобождён с гака КС-3577', 'info');
    }
    sound.playButtonPress();
    return false;
  }

  const geom = getVehicleCraneGeometry(craneVehicle);
  let bestTarget: Vehicle | null = null;
  let bestDist = 38; // 38 px capture radius around crane hook block

  for (const cand of world.vehicles) {
    if (cand.id === craneVehicle.id) continue;
    const d = Math.hypot(cand.x - geom.worldBoomTipX, cand.y - geom.worldBoomTipY);
    if (d < bestDist) {
      bestDist = d;
      bestTarget = cand;
    }
  }

  if (bestTarget) {
    craneVehicle.craneHookedVehicleId = bestTarget.id;
    craneVehicle._craneSlingVx = bestTarget.vx || 0;
    craneVehicle._craneSlingVy = bestTarget.vy || 0;
    craneVehicle._craneSlingYawVel = bestTarget.angularVelocity || 0;
    (bestTarget as any)._craneHookAngleOffset = bestTarget.angle - (craneVehicle.angle + geom.turretAngle);
    if ((craneVehicle.craneHookHeight ?? 0.25) < 0.35) {
      craneVehicle.craneHookHeight = 0.45;
    }
    if (player) {
      addPlayerNotification(player, 'Четырёхветвевой строп зацеплен: груз на гаке КС-3577', 'info');
    }
    sound.playButtonPress();
    return true;
  } else {
    if (player) {
      addPlayerNotification(player, 'Рядом с гаком стрелы нет техники (наведите прицел оголовка на кузов)', 'warning');
    }
    return false;
  }
}

function updateTruckCraneSuperstructure(
  vehicle: Vehicle,
  input: InputState | null,
  world: GameWorld,
  dt: number
) {
  if (!isVehicleCraneTruck(vehicle)) return;

  // 1. Hydraulic pressure from truck engine PTO (КОМ - Коробка отбора мощности)
  const isEngineRunning = vehicle.engineState ? vehicle.engineState.engineRunning : true;
  const isPtoActive = isPtoOn(vehicle);
  const hasHydraulicPressure = isEngineRunning && isPtoActive;

  // 1. Four outrigger legs: lever commands move beams and jacks, the body settles on the terrain and the pads
  stepOutriggers(vehicle, dt, hasHydraulicPressure);

  // Stabilize truck chassis when outriggers are touching the ground
  if ((vehicle.craneOutriggerExt ?? 0) > 0.45) {
    vehicle.vx *= Math.pow(0.02, dt * 10);
    vehicle.vy *= Math.pow(0.02, dt * 10);
    vehicle.speed *= Math.pow(0.02, dt * 10);
    vehicle.angularVelocity = 0;
    if (Math.hypot(vehicle.vx, vehicle.vy) < 1.0) {
      vehicle.vx = 0;
      vehicle.vy = 0;
      vehicle.speed = 0;
    }
  }

  // 2. Safety Interlock (ОНК-140 / ОГП):
  // According to crane safety regulations (ГОСТ 27584-88), operating the boom without deployed outriggers
  // or without hydraulic pressure is strictly interlocked to prevent crane turnover.
  // every beam out, every pad on the ground and the chassis level within the permitted slope
  const outriggersOk = isCraneStabilized(vehicle);
  const canOperateBoom = hasHydraulicPressure && outriggersOk;

  // 3. Operator turret & boom controls when player is actively in the crane operator cab ("скворечник")
  const isOperatorInCab = !!(vehicle.isPlayerControlled && (vehicle.craneOperatorActive || vehicle.craneControlMode));
  const safeDt = Math.max(0.0001, Math.min(0.05, dt));
  vehicle._craneReliefSoundTimer = Math.max(0, (vehicle._craneReliefSoundTimer ?? 0) - safeDt);

  const hookedVeh = vehicle.craneHookedVehicleId
    ? world.vehicles.find(v => v.id === vehicle.craneHookedVehicleId) ?? null
    : null;
  if (vehicle.craneHookedVehicleId && !hookedVeh) {
    vehicle.craneHookedVehicleId = null;
    vehicle._craneSlingVx = 0;
    vehicle._craneSlingVy = 0;
    vehicle._craneSlingYawVel = 0;
  }

  // Slung load mass ratio (0 = empty hook, ~0.45 = compact car, ~0.85 = van/SUV, ~1.25 = heavy truck)
  const hookedMassKg = hookedVeh
    ? Math.max(400, (hookedVeh.mass || CAR_CONFIGS[hookedVeh.type]?.mass || 1400) + (hookedVeh.massBonusKg || 0))
    : 0;
  const loadNorm = hookedVeh ? Math.min(1.25, hookedMassKg / 3000) : 0;

  let slewDir = 0;
  let extDir = 0;
  let hookDir = 0;

  if (isOperatorInCab && input && canOperateBoom) {
    const rotLeft = !!input.craneTurretLeft || (input.left || (typeof input.steeringAxis === 'number' && input.steeringAxis < -0.15));
    const rotRight = !!input.craneTurretRight || (input.right || (typeof input.steeringAxis === 'number' && input.steeringAxis > 0.15));
    const boomExt = !!input.craneBoomExtend || (input.forward || !!input.craneBoomUp);
    const boomRet = !!input.craneBoomRetract || (input.backward || !!input.craneBoomDown);
    const hookUp = !!input.craneHookUp;
    const hookDown = !!input.craneHookDown;

    if (rotLeft) slewDir -= 1;
    if (rotRight) slewDir += 1;
    if (boomExt) extDir += 1;
    if (boomRet) extDir -= 1;
    if (hookUp) hookDir += 1;
    if (hookDown) hookDir -= 1;
  }

  const activeCircuits = (slewDir !== 0 ? 1 : 0) + (extDir !== 0 ? 1 : 0) + (hookDir !== 0 ? 1 : 0);
  const pumpFlow = canOperateBoom ? computePumpFlowFactor(vehicle.engineState?.engineRPM) : 0;
  // Single PTO axial-piston pump on truck crane shares flow across simultaneous turret/boom/winch spools
  const flowShare = computeFlowShare(activeCircuits, false);
  const hydScale = pumpFlow * flowShare;

  const curAngle = vehicle.craneTurretAngle ?? 0;
  const curExt = vehicle.craneBoomExtension ?? 0;
  const curHook = vehicle.craneHookHeight ?? 0.25;

  // Heavy telescopic boom moment of inertia grows steeply with extension and slung load mass
  const slewInertia = 1.0 + curExt * 1.15 + loadNorm * 0.85;
  const baseTurretSpeed = 0.38; // rad/s (~21.8 deg/s, ~3.6 RPM retracted empty; ~1.8-2.3 RPM extended/loaded)
  const maxTurretSpeed = (baseTurretSpeed * hydScale) / (1.0 + curExt * 0.32 + loadNorm * 0.26);
  const targetTurretVel = canOperateBoom && slewDir !== 0 ? slewDir * maxTurretSpeed : 0;

  const baseExtSpeed = 0.15; // ~6.7 s full 21.7 m telescope empty; slower extending under load
  const extLoadBias = extDir > 0 ? Math.max(0.58, 0.92 - loadNorm * 0.20) : extDir < 0 ? 1.06 + loadNorm * 0.06 : 1.0;
  const extCushion = computeEndStopCushion(curExt, extDir, 0.07);
  const targetExtVel = canOperateBoom && extDir !== 0 ? extDir * baseExtSpeed * hydScale * extLoadBias * extCushion : 0;

  const baseHookSpeed = 0.27; // weighty hydraulic winch
  const hookLoadBias = hookDir > 0 ? Math.max(0.56, 0.94 - loadNorm * 0.24) : hookDir < 0 ? 1.06 + loadNorm * 0.06 : 1.0;
  const hookCushion = computeEndStopCushion(curHook, hookDir, 0.065);
  const targetHookVel = canOperateBoom && hookDir !== 0 ? hookDir * baseHookSpeed * hydScale * hookLoadBias * hookCushion : 0;

  const prevTurretVel = vehicle._craneTurretVel ?? 0;
  const prevExtVel = vehicle._craneExtVel ?? 0;
  const prevHookVel = vehicle._craneHookVel ?? 0;

  // Step inertial spool ramp-up and viscous hydraulic coasting (continues braking even after release)
  const nextTurretVel = stepHydraulicVelocity(prevTurretVel, targetTurretVel, 2.6 / slewInertia, 3.2 / slewInertia, safeDt);
  let nextExtVel = stepHydraulicVelocity(prevExtVel, targetExtVel, 3.4, 4.8, safeDt);
  let nextHookVel = stepHydraulicVelocity(prevHookVel, targetHookVel, 4.0, 5.4, safeDt);

  let hittingEndStop = false;
  if (canOperateBoom && extDir !== 0 && ((extDir > 0 && curExt >= 0.999) || (extDir < 0 && curExt <= 0.001))) {
    hittingEndStop = true;
  }
  if (canOperateBoom && hookDir !== 0 && ((hookDir > 0 && curHook >= 0.999) || (hookDir < 0 && curHook <= 0.001))) {
    hittingEndStop = true;
  }
  if (hittingEndStop && (vehicle._craneReliefSoundTimer ?? 0) <= 0) {
    vehicle._craneReliefSoundTimer = 0.65;
    sound.playHydraulicHiss(0.22);
  }

  if (Math.abs(nextTurretVel) > 1e-4) {
    const nextAngle = curAngle + nextTurretVel * safeDt;
    vehicle.craneTurretAngle = ((nextAngle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  }

  if (Math.abs(nextExtVel) > 1e-4) {
    const nextExt = Math.max(0.0, Math.min(1.0, curExt + nextExtVel * safeDt));
    if ((nextExt <= 0 && nextExtVel < 0) || (nextExt >= 1 && nextExtVel > 0)) nextExtVel = 0;
    vehicle.craneBoomExtension = nextExt;
  }

  if (Math.abs(nextHookVel) > 1e-4) {
    const nextHook = Math.max(0.0, Math.min(1.0, curHook + nextHookVel * safeDt));
    if ((nextHook <= 0 && nextHookVel < 0) || (nextHook >= 1 && nextHookVel > 0)) nextHookVel = 0;
    vehicle.craneHookHeight = nextHook;
    vehicle.craneBoomElevation = 0.15 + nextHook * 0.65;
  }

  vehicle._craneTurretVel = nextTurretVel;
  vehicle._craneExtVel = nextExtVel;
  vehicle._craneHookVel = nextHookVel;

  // Subtle chassis level-bubble recoil under heavy crane slewing / hoisting stops (bounded so OGP interlock stays stable)
  const craneAng = vehicle.craneTurretAngle ?? 0;
  const craneMoment = ((nextExtVel - prevExtVel) * 0.12 + (nextHookVel - prevHookVel) * 0.09) * (0.6 + loadNorm * 0.7);
  const craneSlewKick = (nextTurretVel - prevTurretVel) * 0.045 * slewInertia;
  let cPitchR = vehicle._cranePitchRecoil ?? 0;
  let cPitchRV = (vehicle._cranePitchRecoilVel ?? 0) + (-craneMoment * Math.cos(craneAng) + craneSlewKick * Math.sin(craneAng));
  let cRollR = vehicle._craneRollRecoil ?? 0;
  let cRollRV = (vehicle._craneRollRecoilVel ?? 0) + (-craneMoment * Math.sin(craneAng) - craneSlewKick * Math.cos(craneAng));
  cPitchRV += (-42.0 * cPitchR - 8.5 * cPitchRV) * safeDt;
  cRollRV += (-42.0 * cRollR - 8.5 * cRollRV) * safeDt;
  cPitchR = Math.max(-0.010, Math.min(0.010, cPitchR + cPitchRV * safeDt));
  cRollR = Math.max(-0.010, Math.min(0.010, cRollR + cRollRV * safeDt));
  if (Math.abs(cPitchR) < 1e-4 && Math.abs(cPitchRV) < 1e-4) { cPitchR = 0; cPitchRV = 0; }
  if (Math.abs(cRollR) < 1e-4 && Math.abs(cRollRV) < 1e-4) { cRollR = 0; cRollRV = 0; }
  vehicle._cranePitchRecoil = cPitchR;
  vehicle._cranePitchRecoilVel = cPitchRV;
  vehicle._craneRollRecoil = cRollR;
  vehicle._craneRollRecoilVel = cRollRV;
  vehicle.craneChassisPitch = (vehicle.craneChassisPitch ?? 0) + cPitchR * 0.18;
  vehicle.craneChassisRoll = (vehicle.craneChassisRoll ?? 0) + cRollR * 0.18;

  // 4. Move & suspend hooked vehicle / trailer under the boom head with damped 2D pendulum physics
  if (hookedVeh) {
    const geom = getVehicleCraneGeometry(vehicle);
    const liftRatio = Math.max(0, Math.min(1, geom.hookHeight));
    const targetX = geom.worldBoomTipX;
    const targetY = geom.worldBoomTipY - liftRatio * 3.0; // subtle 2.5D vertical lift offset

    const dx = targetX - hookedVeh.x;
    const dy = targetY - hookedVeh.y;
    const dist = Math.hypot(dx, dy);

    // Break sling only if teleported absurdly far (> 220px)
    if (dist > 220) {
      hookedVeh.ghostingAlpha = 1.0;
      vehicle.craneHookedVehicleId = null;
      vehicle._craneSlingVx = 0;
      vehicle._craneSlingVy = 0;
      vehicle._craneSlingYawVel = 0;
    } else {
      // Longer cable at lower liftRatio -> slower natural frequency & wider gentle swing
      const cableNorm = 1.0 - liftRatio * 0.62;
      const kPendulum = 12.0 + (1.0 - cableNorm) * 16.0;
      const dampPendulum = 2.0 * 0.36 * Math.sqrt(kPendulum);

      let svx = vehicle._craneSlingVx ?? hookedVeh.vx ?? 0;
      let svy = vehicle._craneSlingVy ?? hookedVeh.vy ?? 0;

      svx += (dx * kPendulum - svx * dampPendulum) * safeDt;
      svy += (dy * kPendulum - svy * dampPendulum) * safeDt;

      let nextX = hookedVeh.x + svx * safeDt;
      let nextY = hookedVeh.y + svy * safeDt;

      // Soft radial tether clamp so extreme jerk cannot stretch the sling unrealistically
      const maxSwingPx = 14.0 + cableNorm * 14.0;
      const ox = nextX - targetX;
      const oy = nextY - targetY;
      const oDist = Math.hypot(ox, oy);
      if (oDist > maxSwingPx) {
        const inv = maxSwingPx / oDist;
        nextX = targetX + ox * inv;
        nextY = targetY + oy * inv;
        // Bleed outward radial velocity component at tether limit
        const nx = ox / oDist;
        const ny = oy / oDist;
        const radialVel = svx * nx + svy * ny;
        if (radialVel > 0) {
          svx -= nx * radialVel * 0.85;
          svy -= ny * radialVel * 0.85;
        }
      }

      if (oDist < 0.08 && Math.hypot(svx, svy) < 0.15) {
        nextX = targetX;
        nextY = targetY;
        svx = 0;
        svy = 0;
      }

      hookedVeh.x = nextX;
      hookedVeh.y = nextY;
      hookedVeh.vx = svx;
      hookedVeh.vy = svy;
      vehicle._craneSlingVx = svx;
      vehicle._craneSlingVy = svy;
      hookedVeh.speed = 0;
      hookedVeh.isParked = false;

      // Torsional pendulum for slung vehicle heading (rotates with inertia behind the boom)
      const targetAngle = vehicle.angle + geom.turretAngle + ((hookedVeh as any)._craneHookAngleOffset || 0);
      const aDiff = angleDiff(targetAngle, hookedVeh.angle);
      let yawVel = vehicle._craneSlingYawVel ?? 0;
      yawVel += (aDiff * 14.0 - yawVel * 4.6) * safeDt;
      if (Math.abs(aDiff) < 1e-3 && Math.abs(yawVel) < 1e-3) {
        yawVel = 0;
        hookedVeh.angle = ((targetAngle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      } else {
        hookedVeh.angle = ((hookedVeh.angle + yawVel * safeDt + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
      }
      vehicle._craneSlingYawVel = yawVel;
      hookedVeh.angularVelocity = yawVel;
      hookedVeh.ghostingAlpha = liftRatio > 0.15 ? 0.92 : 1.0;
    }
  }
}

export interface UpdateVehiclePhysicsOptions {
  skipMotionAndCollisions?: boolean;
}

export interface BuildingStepOptions {
  allowDamage?: boolean;
  positionOnly?: boolean;
  damageDone?: Set<string>;
  crushDone?: Set<string>;
}

export interface VehiclePairOptions {
  allowDamage?: boolean;
  positionScale?: number;
  iter?: number;
  damageDone?: Set<string>;
  crushDone?: Set<string>;
}

export interface StepWorldVehiclesOptions {
  vehGrid?: SpatialGrid<Vehicle>;
  bldGrid?: SpatialGrid<Building>;
  propsGrid?: SpatialGrid<StreetProp>;
  treeGrid?: SpatialGrid<Tree>;
  isGuest?: boolean;
  sleepMargin?: number;
  resolveTrains?: (vehicles: Vehicle[], subDt: number, iter: number, hitOnceSet: Set<string>) => boolean;
}

function accumulateVehicleCrush(
  veh: Vehicle,
  contactX: number,
  contactY: number,
  wallX: number,
  wallY: number,
  deltaV: number,
  strikerMass: number,
  obstacleLabel: string,
  world: GameWorld,
  player?: Player,
  contactWidthPx?: number,
  normalX?: number,
  normalY?: number
): void {
  if (!Number.isFinite(deltaV) || deltaV <= 0.15) return;
  const rt = getOrCreateVehicleCollisionRuntime(veh);
  const nowMs = performance.now();
  const elapsed = rt.crushLastUpdateMs > 0 ? Math.max(0, (nowMs - rt.crushLastUpdateMs) * 0.001) : 0;
  if (elapsed > 0.35) {
    rt.crushAccum = 0;
    rt.crushStrikerMass = 0;
  } else if (elapsed > 0) {
    rt.crushAccum = Math.max(0, rt.crushAccum - elapsed * 8.0);
  }
  rt.crushLastUpdateMs = nowMs;
  rt.crushAccum += deltaV;
  rt.crushTargetX = contactX;
  rt.crushTargetY = contactY;
  rt.crushWallX = wallX;
  rt.crushWallY = wallY;
  if (typeof normalX === 'number' && typeof normalY === 'number' && Number.isFinite(normalX) && Number.isFinite(normalY)) {
    rt.crushNormalX = normalX;
    rt.crushNormalY = normalY;
  }
  rt.crushStrikerMass = Math.max(rt.crushStrikerMass, strikerMass);
  rt.crushLabel = obstacleLabel;

  if (rt.crushAccum >= 14) {
    const effSpeed = Math.min(85, Math.max(12, rt.crushAccum * 0.85));
    applyVehicleDamageAndDeformation(
      veh,
      rt.crushTargetX,
      rt.crushTargetY,
      effSpeed,
      0,
      world,
      rt.crushStrikerMass,
      false,
      contactWidthPx ?? veh.width * 0.85,
      true,
      rt.crushNormalX,
      rt.crushNormalY
    );
    if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
      registerSoftBodyImpactContext(veh, rt.crushLabel);
    }
    if (effSpeed > 18) {
      sound.playCollision(Math.min(0.45, effSpeed / 120), sound.vehicleSoundCoords(veh.x, veh.y, veh));
    }
    rt.crushAccum = 0;
    rt.crushStrikerMass = 0;
  }
}

function syncVehicleVelocityScalars(veh: Vehicle): void {
  const cos = Math.cos(veh.angle);
  const sin = Math.sin(veh.angle);
  veh.speed = veh.vx * cos + veh.vy * sin;
  const lat = -veh.vx * sin + veh.vy * cos;
  veh.lateralVelocity = lat;
  (veh as any).lateralSlip = lat;
  veh.isDrifting = Math.abs(lat) > 10.0 || Math.abs(veh.angularVelocity || 0) > 0.8;
}

/**
 * Мягкий бордюр центрального острова кольца: наезд возможен, но остров
 * гасит скорость внутрь и выталкивает машину обратно на проезжую часть.
 * Чем глубже заезд, тем жёстче отталкивание (упругий бордюр, без урона).
 */
function applyRoundaboutIslandCurb(vehicle: Vehicle, world: GameWorld, dt: number): boolean {
  const rbs = world.roundabouts;
  if (!rbs || rbs.length === 0 || dt <= 0) return false;
  let touched = false;
  for (let i = 0; i < rbs.length; i++) {
    const rb = rbs[i];
    if (!(rb.innerRadius > 0)) continue;
    const dx = vehicle.x - rb.x;
    const dy = vehicle.y - rb.y;
    if (Math.abs(dx) > rb.radius || Math.abs(dy) > rb.radius) continue;
    const r = Math.hypot(dx, dy);
    // Колёса достают до бордюра раньше центра машины
    const reach = rb.innerRadius + Math.min(vehicle.width, vehicle.length) * 0.3;
    const depth = reach - r;
    if (depth <= 0) continue;
    const nx = r > 1e-3 ? dx / r : 1;
    const ny = r > 1e-3 ? dy / r : 0;
    const vn = vehicle.vx * nx + vehicle.vy * ny;
    if (vn < 0) {
      // Гасим скорость внутрь острова, сильнее при глубоком заезде
      const k = Math.min(1, (5 + depth * 0.5) * dt);
      vehicle.vx -= nx * vn * k;
      vehicle.vy -= ny * vn * k;
    }
    // Упругое выталкивание наружу
    const push = Math.min(depth, depth * Math.min(1, 6 * dt) + 0.2);
    vehicle.x += nx * push;
    vehicle.y += ny * push;
    touched = true;
  }
  if (touched) syncVehicleVelocityScalars(vehicle);
  return touched;
}

function resolveVehicleBuildingCollisions(
  vehicle: Vehicle,
  world: GameWorld,
  nearbyBuildings: Building[],
  _dt: number,
  player?: Player,
  options?: BuildingStepOptions
): boolean {
  if (!vehicle.isPlayerControlled && ((vehicle.ghostingAlpha !== undefined && vehicle.ghostingAlpha < 0.9) || vehicle.id === 'evac_ambulance_special')) {
    return false;
  }

  let anyCollided = false;
  const prevSub = getVehicleSubPrevPos(vehicle);

  for (const bld of nearbyBuildings) {
    const col = checkCarBuildingCollision(vehicle, bld, prevSub?.x, prevSub?.y);
    if (!col.collided) continue;
    anyCollided = true;

    const patch = computeBoxContactPatch(vehicle, bld, col.normalX, col.normalY);
    const contactX = patch.x;
    const contactY = patch.y;
    recordVehicleStaticContact(vehicle, col.normalX, col.normalY, contactX, contactY, 'здание', Infinity);

    const velDotN = vehicle.vx * col.normalX + vehicle.vy * col.normalY;
    const tx = -col.normalY;
    const ty = col.normalX;
    const velDotT = vehicle.vx * tx + vehicle.vy * ty;
    const normalImpactSpeed = Math.max(0, -velDotN);
    const tangentialSpeed = Math.abs(velDotT);

    const bldObstacleId = `bld_${bld.id || `${Math.round(bld.x)}_${Math.round(bld.y)}`}`;
    const ac = vehicle.activeCrumple;
    const sameCrumpleWall = Boolean(
      ac &&
      ac.timer > 0 &&
      !ac.preserveVelocity &&
      (ac.obstacleId === bldObstacleId || (col.normalX * ac.normalX + col.normalY * ac.normalY) > 0.65) &&
      normalImpactSpeed <= Math.max(18, (ac.initialNormalSpeed || 0) * 1.25 + 10)
    );

    const bldKey = `${vehicle.id}_bld_${bld.id || `${bld.x}_${bld.y}`}`;
    const alreadyHitBld = Boolean(options?.damageDone && options.damageDone.has(bldKey));

    if (options?.positionOnly || sameCrumpleWall) {
      vehicle.x += col.normalX * col.depth;
      vehicle.y += col.normalY * col.depth;
      if (options?.positionOnly && !sameCrumpleWall && velDotN < 0) {
        vehicle.vx -= col.normalX * velDotN;
        vehicle.vy -= col.normalY * velDotN;
        // Slightly damp sliding against rough masonry when clamped in solver iteration
        vehicle.vx = col.normalX * (vehicle.vx * col.normalX + vehicle.vy * col.normalY) + tx * ((vehicle.vx * tx + vehicle.vy * ty) * 0.94);
        vehicle.vy = col.normalY * (vehicle.vx * col.normalX + vehicle.vy * col.normalY) + ty * ((vehicle.vx * tx + vehicle.vy * ty) * 0.94);
        syncVehicleVelocityScalars(vehicle);
      }
      if (!sameCrumpleWall && normalImpactSpeed > 12 && options?.allowDamage !== false && !alreadyHitBld) {
        // New secondary building hit discovered on a solver iteration after another car pushed this car into wall
      } else {
        continue;
      }
    }

    const impactSpeed = Math.hypot(vehicle.vx, vehicle.vy);
    const canApplyDmg = options?.allowDamage !== false && !alreadyHitBld;

    if ((normalImpactSpeed > 16 || (impactSpeed > 16 && normalImpactSpeed > 4)) && canApplyDmg) {
      options?.damageDone?.add(bldKey);

      const isPlayerVeh = vehicle.isPlayerControlled || (player && player.isInVehicle && player.currentVehicleId === vehicle.id);
      const isGlancingBlow = (isPlayerVeh || normalImpactSpeed <= 14) && (Math.abs(velDotT) > Math.abs(velDotN) * 0.9);
      const crumpleDuration = 0.08 + Math.min(0.06, impactSpeed / 800);

      if (isGlancingBlow && velDotN < 0) {
        const newVelDotN = -velDotN * 0.08;
        const newVelDotT = velDotT * 0.84;

        vehicle.vx = col.normalX * newVelDotN + tx * newVelDotT;
        vehicle.vy = col.normalY * newVelDotN + ty * newVelDotT;

        const rX = contactX - vehicle.x;
        const rY = contactY - vehicle.y;
        const I_yaw = vehicle.mass * (vehicle.width * vehicle.width + vehicle.length * vehicle.length) / 12;
        const tau = -(rX * (col.normalY * Math.abs(velDotN) * vehicle.mass * 0.7) - rY * (col.normalX * Math.abs(velDotN) * vehicle.mass * 0.7));
        vehicle.angularVelocity = (vehicle.angularVelocity || 0) + tau / Math.max(1, I_yaw);
        syncVehicleVelocityScalars(vehicle);
        vehicle.isDrifting = true;

        vehicle.activeCrumple = {
          timer: crumpleDuration,
          totalDuration: crumpleDuration,
          normalX: col.normalX,
          normalY: col.normalY,
          initialSpeed: vehicle.speed,
          reboundSpeed: 0,
          contactX,
          contactY,
          preserveVelocity: true,
          isNarrowImpact: false,
          contactWidthPx: patch.widthPx,
          obstacleId: bldObstacleId
        };
      } else {
        vehicle.activeCrumple = {
          timer: crumpleDuration,
          totalDuration: crumpleDuration,
          normalX: col.normalX,
          normalY: col.normalY,
          initialSpeed: vehicle.speed,
          initialNormalSpeed: normalImpactSpeed,
          initialTangentialSpeed: velDotT,
          reboundSpeed: 0,
          contactX,
          contactY,
          preserveVelocity: false,
          isNarrowImpact: false,
          contactWidthPx: patch.widthPx,
          obstacleId: bldObstacleId
        };
      }

      applyVehicleDamageAndDeformation(vehicle, contactX, contactY, normalImpactSpeed, tangentialSpeed, world, Infinity, patch.widthPx < vehicle.width * 0.35, patch.widthPx, false, col.normalX, col.normalY);

      const recheck = checkCarBuildingCollision(vehicle, bld, prevSub?.x, prevSub?.y);
      if (recheck.collided) {
        vehicle.x += recheck.normalX * recheck.depth;
        vehicle.y += recheck.normalY * recheck.depth;
      }

      if (isPlayerVeh) {
        sound.playCollision(Math.min(1.0, impactSpeed / 120));
        if (player) {
          registerSoftBodyImpactContext(vehicle, 'здание');
        }
      } else {
        if (isVehicleDisabledOrCrashed(vehicle)) {
          vehicle.turnSignal = 'hazard';
          vehicle.brakeLightsOn = true;
          vehicle.targetSpeed = 0;
          vehicle.speed = 0;
          vehicle.angularVelocity = 0;
          vehicle.steerAngle = 0;
          vehicle.vx = 0;
          vehicle.vy = 0;
          vehicle.aiState = 'stopping_obstacle';
          if (vehicle.engineState) {
            vehicle.engineState.engineRunning = false;
            vehicle.engineState.engineRPM = 0;
          }
        } else if (vehicle.aiState === 'reversing') {
          vehicle.reverseTimer = 0;
        } else {
          vehicle.aiState = (vehicle.inIntersection || vehicle.currentConnection) ? 'in_intersection' : 'driving';
          vehicle.avoidanceCooldown = 0;
          vehicle.speed = Math.max(14, vehicle.speed * 0.5);
          if (vehicle.routeWaypoints && vehicle.routeWaypoints.length > 1) {
            const targetWp = vehicle.routeWaypoints[vehicle.targetWaypointIndex || 1];
            if (targetWp) {
              const targetAng = Math.atan2(targetWp.y - vehicle.y, targetWp.x - vehicle.x);
              const aD = ((targetAng - vehicle.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
              vehicle.angle += aD * 0.25;
            }
          }
        }
      }
    } else {
      vehicle.x += col.normalX * col.depth;
      vehicle.y += col.normalY * col.depth;
      if (!vehicle.isPlayerControlled && (isVehicleDisabledOrCrashed(vehicle) || vehicle.aiState === 'stopping_obstacle')) {
        if (Math.hypot(vehicle.vx, vehicle.vy) < 2.0) {
          vehicle.speed = 0;
          vehicle.vx = 0;
          vehicle.vy = 0;
          vehicle.angularVelocity = 0;
          vehicle.steerAngle = 0;
        } else {
          if (velDotN < 0) {
            vehicle.vx -= col.normalX * velDotN;
            vehicle.vy -= col.normalY * velDotN;
          }
          vehicle.vx *= 0.65;
          vehicle.vy *= 0.65;
          syncVehicleVelocityScalars(vehicle);
        }
      } else {
        if (velDotN < 0) {
          vehicle.vx -= col.normalX * velDotN;
          vehicle.vy -= col.normalY * velDotN;
        }
        vehicle.vx = col.normalX * (vehicle.vx * col.normalX + vehicle.vy * col.normalY) + tx * (velDotT * 0.85);
        vehicle.vy = col.normalY * (vehicle.vx * col.normalX + vehicle.vy * col.normalY) + ty * (velDotT * 0.85);
        syncVehicleVelocityScalars(vehicle);
      }

      if (
        options?.allowDamage !== false &&
        normalImpactSpeed > 6.5 &&
        (!options?.crushDone || !options.crushDone.has(bldKey))
      ) {
        options?.crushDone?.add(bldKey);
        accumulateVehicleCrush(vehicle, contactX, contactY, contactX, contactY, normalImpactSpeed * 0.65, Infinity, 'здание', world, player, patch.widthPx, col.normalX, col.normalY);
      }
    }
  }

  // Explicit collision with Gas Station structural islands (including LPG island & propane tank)
  if (vehicle.x >= 4800 && vehicle.x <= 5500 && vehicle.y >= 4800 && vehicle.y <= 5500) {
    for (let si = 0; si < GAS_STATION_STRUCTURAL_SUB_BOXES.length; si++) {
      const sub = GAS_STATION_STRUCTURAL_SUB_BOXES[si];
      const col = checkCarBoxCollision(vehicle, sub, prevSub?.x, prevSub?.y);
      if (!col.collided) continue;
      anyCollided = true;

      const patch = computeBoxContactPatch(vehicle, sub, col.normalX, col.normalY);
      const contactX = patch.x;
      const contactY = patch.y;
      recordVehicleStaticContact(vehicle, col.normalX, col.normalY, contactX, contactY, 'конструкция АЗС', Infinity);

      const stationParts = normalAndTangential(vehicle.vx, vehicle.vy, col.normalX, col.normalY);
      const stationNormalSpeed = stationParts.normalApproach;
      const stationTangentialSpeed = Math.abs(stationParts.tangential);

      const gasObstacleId = `gas_${si}`;
      const ac = vehicle.activeCrumple;
      const sameCrumpleStation = Boolean(
        ac &&
        ac.timer > 0 &&
        !ac.preserveVelocity &&
        (ac.obstacleId === gasObstacleId || (col.normalX * ac.normalX + col.normalY * ac.normalY) > 0.65) &&
        stationNormalSpeed <= Math.max(18, (ac.initialNormalSpeed || 0) * 1.25 + 10)
      );

      const stKey = `${vehicle.id}_gas_${si}`;
      const alreadyHitSt = Boolean(options?.damageDone && options.damageDone.has(stKey));

      if (options?.positionOnly || sameCrumpleStation) {
        vehicle.x += col.normalX * col.depth;
        vehicle.y += col.normalY * col.depth;
        if (options?.positionOnly && !sameCrumpleStation && stationNormalSpeed > 0) {
          vehicle.vx += col.normalX * stationNormalSpeed;
          vehicle.vy += col.normalY * stationNormalSpeed;
          syncVehicleVelocityScalars(vehicle);
        }
        if (!sameCrumpleStation && stationNormalSpeed > 12 && options?.allowDamage !== false && !alreadyHitSt) {
          // Fall through for genuine secondary collision discovered during solver iteration
        } else {
          continue;
        }
      }

      const impactSpeed = Math.hypot(vehicle.vx, vehicle.vy);
      if ((stationNormalSpeed > 16 || (impactSpeed > 16 && stationNormalSpeed > 4)) && options?.allowDamage !== false && !alreadyHitSt) {
        options?.damageDone?.add(stKey);
        const crumpleDuration = 0.08 + Math.min(0.06, impactSpeed / 800);
        const rebound = -0.12 * Math.sign(vehicle.speed || 1) * Math.min(25, Math.abs(vehicle.speed));

        vehicle.activeCrumple = {
          timer: crumpleDuration,
          totalDuration: crumpleDuration,
          normalX: col.normalX,
          normalY: col.normalY,
          initialSpeed: vehicle.speed,
          initialNormalSpeed: stationNormalSpeed,
          initialTangentialSpeed: stationParts.tangential,
          reboundSpeed: rebound,
          contactX,
          contactY,
          isNarrowImpact: patch.widthPx < 18,
          contactWidthPx: patch.widthPx,
          obstacleId: gasObstacleId
        };

        vehicle.x += col.normalX * col.depth;
        vehicle.y += col.normalY * col.depth;

        applyVehicleDamageAndDeformation(vehicle, contactX, contactY, stationNormalSpeed, stationTangentialSpeed, world, Infinity, patch.widthPx < 18, patch.widthPx, false, col.normalX, col.normalY);
      } else {
        vehicle.x += col.normalX * col.depth;
        vehicle.y += col.normalY * col.depth;
        if (stationNormalSpeed > 0) {
          vehicle.vx += col.normalX * stationNormalSpeed;
          vehicle.vy += col.normalY * stationNormalSpeed;
        }
        vehicle.vx *= 0.72;
        vehicle.vy *= 0.72;
        syncVehicleVelocityScalars(vehicle);

        if (
          options?.allowDamage !== false &&
          stationNormalSpeed > 6.5 &&
          (!options?.crushDone || !options.crushDone.has(stKey))
        ) {
          options?.crushDone?.add(stKey);
          accumulateVehicleCrush(vehicle, contactX, contactY, contactX, contactY, stationNormalSpeed * 0.65, Infinity, 'конструкция АЗС', world, player, patch.widthPx, col.normalX, col.normalY);
        }
      }
    }
  }

  if (applyRoundaboutIslandCurb(vehicle, world, _dt)) anyCollided = true;

  // Clamp to world boundaries and register static wall contact if pressed against boundary
  const { minX: minVehX, maxX: maxVehX, minY: minVehY, maxY: maxVehY } = getWorldBounds(world, 15);
  if (vehicle.x < minVehX) {
    vehicle.x = minVehX;
    if (vehicle.vx < 0) vehicle.vx = 0;
    recordVehicleStaticContact(vehicle, 1, 0, minVehX, vehicle.y, 'граница карты', Infinity);
    syncVehicleVelocityScalars(vehicle);
    anyCollided = true;
  } else if (vehicle.x > maxVehX) {
    vehicle.x = maxVehX;
    if (vehicle.vx > 0) vehicle.vx = 0;
    recordVehicleStaticContact(vehicle, -1, 0, maxVehX, vehicle.y, 'граница карты', Infinity);
    syncVehicleVelocityScalars(vehicle);
    anyCollided = true;
  }
  if (vehicle.y < minVehY) {
    vehicle.y = minVehY;
    if (vehicle.vy < 0) vehicle.vy = 0;
    recordVehicleStaticContact(vehicle, 0, 1, vehicle.x, minVehY, 'граница карты', Infinity);
    syncVehicleVelocityScalars(vehicle);
    anyCollided = true;
  } else if (vehicle.y > maxVehY) {
    vehicle.y = maxVehY;
    if (vehicle.vy > 0) vehicle.vy = 0;
    recordVehicleStaticContact(vehicle, 0, -1, vehicle.x, maxVehY, 'граница карты', Infinity);
    syncVehicleVelocityScalars(vehicle);
    anyCollided = true;
  }

  return anyCollided;
}

function getWallBackingForNormal(
  contacts: readonly VehicleStaticContact[],
  outwardDirX: number,
  outwardDirY: number
): { block: number; wall: VehicleStaticContact | null } {
  let maxBlock = 0;
  let bestWall: VehicleStaticContact | null = null;
  for (let i = 0; i < contacts.length; i++) {
    const c = contacts[i];
    // c.nx/ny pushes OUT of wall; push direction from impact is -outwardDir -> backing is dot(c.n, outwardDir)
    const dot = c.nx * outwardDirX + c.ny * outwardDirY;
    if (dot > maxBlock) {
      maxBlock = dot;
      bestWall = c;
    }
  }
  return { block: Math.min(1.0, maxBlock), wall: bestWall };
}

function resolveVehicleVehiclePair(
  vehicle: Vehicle,
  other: Vehicle,
  world: GameWorld,
  dt: number,
  player?: Player,
  options?: VehiclePairOptions
): boolean {
  if (other.id === vehicle.id) return false;
  if (
    vehicle.trailerId === other.id ||
    vehicle.towedById === other.id ||
    other.trailerId === vehicle.id ||
    other.towedById === vehicle.id
  ) {
    return false;
  }

  if (
    (vehicle.type === 'truck_semi' && other.type.startsWith('trailer_semi')) ||
    (vehicle.type.startsWith('trailer_semi') && other.type === 'truck_semi')
  ) {
    const truck = vehicle.type === 'truck_semi' ? vehicle : other;
    const trailer = vehicle.type.startsWith('trailer_semi') ? vehicle : other;
    if (!truck.trailerId && !trailer.towedById) {
      return false;
    }
  }

  if (!vehicle.isPlayerControlled && !other.isPlayerControlled) {
    if (
      (vehicle.ghostingAlpha !== undefined && vehicle.ghostingAlpha < 0.85) ||
      (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.85)
    ) {
      return false;
    }
  }

  const col = checkVehicleVehicleCollision(vehicle, other);
  if (!col.collided) return false;

  const m1 = Math.max(100, vehicle.mass || 1400);
  const m2 = Math.max(100, other.mass || 1400);
  const relSpeed = Math.hypot((vehicle.vx || 0) - (other.vx || 0), (vehicle.vy || 0) - (other.vy || 0));

  // Query wall contacts backing each car against this collision normal (col.normal points A -> B)
  const aStatic = getVehicleStaticContacts(vehicle);
  const bStatic = getVehicleStaticContacts(other);
  const { block: aBlock, wall: aWall } = getWallBackingForNormal(aStatic, col.normalX, col.normalY);
  const { block: bBlock, wall: bWall } = getWallBackingForNormal(bStatic, -col.normalX, -col.normalY);

  const protectOther = !!other.isParked && bBlock < 0.2 && ((!vehicle.isPlayerControlled && !other.isPlayerControlled && relSpeed < 22) || relSpeed < 6);
  const protectSelf = !!vehicle.isParked && aBlock < 0.2 && ((!vehicle.isPlayerControlled && !other.isPlayerControlled && relSpeed < 22) || relSpeed < 6);

  // Propagate virtual wall contacts through multi-car pileups so a 2nd/3rd car acts pinned as well
  if (bBlock > 0.45 && bWall) {
    recordVehicleStaticContact(vehicle, -col.normalX, -col.normalY, col.contactX, col.contactY, bWall.obstacleLabel, bWall.wallMass);
  }
  if (aBlock > 0.45 && aWall) {
    recordVehicleStaticContact(other, col.normalX, col.normalY, col.contactX, col.contactY, aWall.obstacleLabel, aWall.wallMass);
  }

  const posInv1 = protectSelf ? 0 : (1 / m1) * (1 - aBlock * 0.98);
  const posInv2 = protectOther ? 0 : (1 / m2) * (1 - bBlock * 0.98);
  const posSum = posInv1 + posInv2;
  const ratioSelf = posSum > 1e-9 ? posInv1 / posSum : 0.5;
  const ratioOther = posSum > 1e-9 ? posInv2 / posSum : 0.5;

  // 1. Positional Separation: resolve full penetration without artificial slop or bounce gap
  const positionScale = options?.positionScale ?? 1.0;
  const sepMag = Math.max(0, col.overlap) * positionScale;
  vehicle.x -= col.normalX * sepMag * ratioSelf;
  vehicle.y -= col.normalY * sepMag * ratioSelf;
  other.x += col.normalX * sepMag * ratioOther;
  other.y += col.normalY * sepMag * ratioOther;

  const rX_vehicle = col.contactX - vehicle.x;
  const rY_vehicle = col.contactY - vehicle.y;
  const rX_other = col.contactX - other.x;
  const rY_other = col.contactY - other.y;

  const w1 = vehicle.angularVelocity || 0;
  const w2 = other.angularVelocity || 0;

  const vp1x = vehicle.vx - w1 * rY_vehicle;
  const vp1y = vehicle.vy + w1 * rX_vehicle;
  const vp2x = other.vx - w2 * rY_other;
  const vp2y = other.vy + w2 * rX_other;

  const relVx = vp2x - vp1x;
  const relVy = vp2y - vp1y;
  const velAlongNormal = relVx * col.normalX + relVy * col.normalY;

  const I1 = Math.max(1000, m1 * (vehicle.width * vehicle.width + vehicle.length * vehicle.length) / 12);
  const I2 = Math.max(1000, m2 * (other.width * other.width + other.length * other.length) / 12);

  const invMass1 = protectSelf ? 0 : 1 / m1;
  const invMass2 = protectOther ? 0 : 1 / m2;
  const invI1 = protectSelf ? 0 : 1 / I1;
  const invI2 = protectOther ? 0 : 1 / I2;

  const invMass1_N = protectSelf ? 0 : invMass1 * (1 - aBlock * 0.95);
  const invMass2_N = protectOther ? 0 : invMass2 * (1 - bBlock * 0.95);
  const invI1_N = protectSelf ? 0 : invI1 * (1 - aBlock * 0.75);
  const invI2_N = protectOther ? 0 : invI2 * (1 - bBlock * 0.75);

  const r1CrossN = rX_vehicle * col.normalY - rY_vehicle * col.normalX;
  const r2CrossN = rX_other * col.normalY - rY_other * col.normalX;
  const invMassN = invMass1_N + invMass2_N + (r1CrossN * r1CrossN) * invI1_N + (r2CrossN * r2CrossN) * invI2_N;

  const pairKey = vehicle.id < other.id ? `${vehicle.id}_${other.id}` : `${other.id}_${vehicle.id}`;
  const isPinned = aBlock > 0.35 || bBlock > 0.35;
  const contactW = col.contactWidthPx || Math.max(12, Math.min(vehicle.width, other.width) * 0.85);
  const isNarrow = col.isNarrow ?? false;

  if (velAlongNormal < 0) {
    const impactSpeed = Math.abs(velAlongNormal);
    const iter = options?.iter ?? 0;
    const baseRestitution = impactSpeed < 18 ? 0.14 : 0.0;
    const restitution = iter === 0 ? (isPinned ? baseRestitution * 0.35 : baseRestitution) : 0;
    const impulseNormalMag = -(1 + restitution) * velAlongNormal / Math.max(0.00001, invMassN);

    const vNormalX = velAlongNormal * col.normalX;
    const vNormalY = velAlongNormal * col.normalY;
    const vTanX = relVx - vNormalX;
    const vTanY = relVy - vNormalY;
    const vTanSpeed = Math.hypot(vTanX, vTanY);

    let impulseTanX = 0;
    let impulseTanY = 0;

    if (vTanSpeed > 0.2) {
      const tX = vTanX / vTanSpeed;
      const tY = vTanY / vTanSpeed;
      const r1CrossT = rX_vehicle * tY - rY_vehicle * tX;
      const r2CrossT = rX_other * tY - rY_other * tX;
      const invMass1_T = invMass1 * (1 - aBlock * 0.5);
      const invMass2_T = invMass2 * (1 - bBlock * 0.5);
      const invMassT = invMass1_T + invMass2_T + (r1CrossT * r1CrossT) * invI1 + (r2CrossT * r2CrossT) * invI2;
      const jtIdeal = -vTanSpeed / Math.max(0.00001, invMassT);

      const frictionCoeff = isPinned ? 0.62 : (impactSpeed > 80 ? 0.65 : 0.45);
      const frictionLimit = frictionCoeff * impulseNormalMag;
      const jt = Math.max(-frictionLimit, Math.min(frictionLimit, jtIdeal));

      impulseTanX = jt * tX;
      impulseTanY = jt * tY;
    }

    const totalImpulseX = impulseNormalMag * col.normalX + impulseTanX;
    const totalImpulseY = impulseNormalMag * col.normalY + impulseTanY;

    vehicle.vx -= (impulseNormalMag * col.normalX) * invMass1_N + impulseTanX * invMass1 * (1 - aBlock * 0.5);
    vehicle.vy -= (impulseNormalMag * col.normalY) * invMass1_N + impulseTanY * invMass1 * (1 - aBlock * 0.5);
    other.vx += (impulseNormalMag * col.normalX) * invMass2_N + impulseTanX * invMass2 * (1 - bBlock * 0.5);
    other.vy += (impulseNormalMag * col.normalY) * invMass2_N + impulseTanY * invMass2 * (1 - bBlock * 0.5);

    const tau1 = -(rX_vehicle * totalImpulseY - rY_vehicle * totalImpulseX);
    const tau2 = (rX_other * totalImpulseY - rY_other * totalImpulseX);
    vehicle.angularVelocity = (vehicle.angularVelocity || 0) + tau1 * invI1_N;
    other.angularVelocity = (other.angularVelocity || 0) + tau2 * invI2_N;

    const alreadyDamaged = Boolean(options?.damageDone && options.damageDone.has(pairKey));
    const pinDamageKey = `${pairKey}_pin`;
    const alreadyPinDamaged = Boolean(options?.damageDone && options.damageDone.has(pinDamageKey));
    const canDmg = options?.allowDamage !== false && (!alreadyDamaged || (isPinned && !alreadyPinDamaged && impactSpeed >= 12));

    if (canDmg) {
      options?.damageDone?.add(pairKey);
      if (isPinned) options?.damageDone?.add(pinDamageKey);

      const scrapeSpeed = vTanSpeed;
      if (impactSpeed > 16) {
        const crumpleDuration = 0.06 + Math.min(0.06, impactSpeed / 900);
        if (!vehicle.activeCrumple || vehicle.activeCrumple.timer <= 0) {
          vehicle.activeCrumple = {
            timer: crumpleDuration,
            totalDuration: crumpleDuration,
            normalX: -col.normalX,
            normalY: -col.normalY,
            initialSpeed: vehicle.speed,
            reboundSpeed: 0,
            contactX: col.contactX,
            contactY: col.contactY,
            preserveVelocity: true,
            isNarrowImpact: isNarrow,
            contactWidthPx: contactW,
            pairVehicleId: other.id
          };
        } else {
          const acDotSelf = vehicle.activeCrumple.normalX * (-col.normalX) + vehicle.activeCrumple.normalY * (-col.normalY);
          if (acDotSelf > 0.75 && Math.hypot(vehicle.activeCrumple.contactX - col.contactX, vehicle.activeCrumple.contactY - col.contactY) < 10) {
            vehicle.activeCrumple.timer = Math.max(vehicle.activeCrumple.timer, crumpleDuration * 0.8);
            vehicle.activeCrumple.normalX = -col.normalX;
            vehicle.activeCrumple.normalY = -col.normalY;
            vehicle.activeCrumple.contactX = col.contactX;
            vehicle.activeCrumple.contactY = col.contactY;
            vehicle.activeCrumple.contactWidthPx = contactW;
            vehicle.activeCrumple.isNarrowImpact = isNarrow;
            vehicle.activeCrumple.pairVehicleId = other.id;
          }
        }
        if (!other.activeCrumple || other.activeCrumple.timer <= 0) {
          other.activeCrumple = {
            timer: crumpleDuration,
            totalDuration: crumpleDuration,
            normalX: col.normalX,
            normalY: col.normalY,
            initialSpeed: other.speed,
            reboundSpeed: 0,
            contactX: col.contactX,
            contactY: col.contactY,
            preserveVelocity: true,
            isNarrowImpact: isNarrow,
            contactWidthPx: contactW,
            pairVehicleId: vehicle.id
          };
        } else {
          const acDotOther = other.activeCrumple.normalX * col.normalX + other.activeCrumple.normalY * col.normalY;
          if (acDotOther > 0.75 && Math.hypot(other.activeCrumple.contactX - col.contactX, other.activeCrumple.contactY - col.contactY) < 10) {
            other.activeCrumple.timer = Math.max(other.activeCrumple.timer, crumpleDuration * 0.8);
            other.activeCrumple.normalX = col.normalX;
            other.activeCrumple.normalY = col.normalY;
            other.activeCrumple.contactX = col.contactX;
            other.activeCrumple.contactY = col.contactY;
            other.activeCrumple.contactWidthPx = contactW;
            other.activeCrumple.isNarrowImpact = isNarrow;
            other.activeCrumple.pairVehicleId = vehicle.id;
          }
        }
      }

      const m2ForSelf = bBlock > 0.35 && bWall ? Math.max(m2, bWall.wallMass) : m2;
      const m1ForOther = aBlock > 0.35 && aWall ? Math.max(m1, aWall.wallMass) : m1;

      applyVehicleDamageAndDeformation(vehicle, col.contactX, col.contactY, impactSpeed, scrapeSpeed, world, m2ForSelf, isNarrow, contactW, isPinned, -col.normalX, -col.normalY);
      applyVehicleDamageAndDeformation(other, col.contactX, col.contactY, impactSpeed, scrapeSpeed, world, m1ForOther, isNarrow, contactW, isPinned, col.normalX, col.normalY);

      if (bBlock > 0.35 && bWall && impactSpeed >= 10) {
        applyVehicleDamageAndDeformation(other, bWall.pointX, bWall.pointY, impactSpeed * bBlock, scrapeSpeed * 0.25, world, bWall.wallMass, false, contactW, true, bWall.nx, bWall.ny);
        if (player && (other.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === other.id))) {
          registerSoftBodyImpactContext(other, bWall.obstacleLabel);
        }
      }
      if (aBlock > 0.35 && aWall && impactSpeed >= 10) {
        applyVehicleDamageAndDeformation(vehicle, aWall.pointX, aWall.pointY, impactSpeed * aBlock, scrapeSpeed * 0.25, world, aWall.wallMass, false, contactW, true, aWall.nx, aWall.ny);
        if (player && (vehicle.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === vehicle.id))) {
          registerSoftBodyImpactContext(vehicle, aWall.obstacleLabel);
        }
      }

      const impactIntensity = Math.min(1.0, impactSpeed / 140);
      if (impactIntensity > 0.08) {
        sound.playCollision(impactIntensity, sound.vehicleSoundCoords((vehicle.x + other.x) * 0.5, (vehicle.y + other.y) * 0.5, vehicle, other));
      }

      if (player) {
        if (vehicle.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === vehicle.id)) {
          registerSoftBodyImpactContext(vehicle, 'автомобиль');
        } else if (other.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === other.id)) {
          registerSoftBodyImpactContext(other, 'автомобиль');
        }
      }
    }

    // Continuous sustained crushing accumulator while wedged/pinned at < 18 px/s per frame
    if (isPinned && impactSpeed < 18 && options?.allowDamage !== false && (!options?.crushDone || !options.crushDone.has(pairKey))) {
      options?.crushDone?.add(pairKey);
      const dvCrush = Math.max(0, impactSpeed);
      if (bBlock > 0.35 && bWall) {
        accumulateVehicleCrush(vehicle, col.contactX, col.contactY, bWall.pointX, bWall.pointY, dvCrush * 1.15, Math.max(m2, bWall.wallMass), bWall.obstacleLabel, world, player, contactW, -col.normalX, -col.normalY);
        accumulateVehicleCrush(other, col.contactX, col.contactY, bWall.pointX, bWall.pointY, dvCrush * 1.15, m1, 'автомобиль', world, player, contactW, col.normalX, col.normalY);
        accumulateVehicleCrush(other, bWall.pointX, bWall.pointY, bWall.pointX, bWall.pointY, dvCrush * bBlock * 1.25, bWall.wallMass, bWall.obstacleLabel, world, player, contactW, bWall.nx, bWall.ny);
      }
      if (aBlock > 0.35 && aWall) {
        accumulateVehicleCrush(other, col.contactX, col.contactY, aWall.pointX, aWall.pointY, dvCrush * 1.15, Math.max(m1, aWall.wallMass), aWall.obstacleLabel, world, player, contactW, col.normalX, col.normalY);
        accumulateVehicleCrush(vehicle, col.contactX, col.contactY, aWall.pointX, aWall.pointY, dvCrush * 1.15, m2, 'автомобиль', world, player, contactW, -col.normalX, -col.normalY);
        accumulateVehicleCrush(vehicle, aWall.pointX, aWall.pointY, aWall.pointX, aWall.pointY, dvCrush * aBlock * 1.25, aWall.wallMass, aWall.obstacleLabel, world, player, contactW, aWall.nx, aWall.ny);
      }
    }
  } else {
    // --- CONTINUOUS CONTACT PUSH / SHOVING ---
    const vPushSelf = vehicle.vx * col.normalX + vehicle.vy * col.normalY;
    const vPushOther = other.vx * col.normalX + other.vy * col.normalY;
    const pushDiff = vPushSelf - vPushOther;
    if (pushDiff > 0) {
      const wSum = invMass1_N + invMass2_N;
      if (wSum > 1e-9) {
        const blend = Math.min(1.0, dt * 30.0);
        const dvSelf = pushDiff * (invMass1_N / wSum) * blend;
        const dvOther = pushDiff * (invMass2_N / wSum) * blend;
        other.vx += col.normalX * dvOther;
        other.vy += col.normalY * dvOther;
        vehicle.vx -= col.normalX * dvSelf;
        vehicle.vy -= col.normalY * dvSelf;
      }

      if (isPinned && options?.allowDamage !== false && (!options?.crushDone || !options.crushDone.has(pairKey))) {
        options?.crushDone?.add(pairKey);
        if (bBlock > 0.35 && bWall) {
          accumulateVehicleCrush(vehicle, col.contactX, col.contactY, bWall.pointX, bWall.pointY, pushDiff * 1.15, Math.max(m2, bWall.wallMass), bWall.obstacleLabel, world, player, contactW, -col.normalX, -col.normalY);
          accumulateVehicleCrush(other, col.contactX, col.contactY, bWall.pointX, bWall.pointY, pushDiff * 1.15, m1, 'автомобиль', world, player, contactW, col.normalX, col.normalY);
          accumulateVehicleCrush(other, bWall.pointX, bWall.pointY, bWall.pointX, bWall.pointY, pushDiff * bBlock * 1.25, bWall.wallMass, bWall.obstacleLabel, world, player, contactW, bWall.nx, bWall.ny);
        }
        if (aBlock > 0.35 && aWall) {
          accumulateVehicleCrush(other, col.contactX, col.contactY, aWall.pointX, aWall.pointY, pushDiff * 1.15, Math.max(m1, aWall.wallMass), aWall.obstacleLabel, world, player, contactW, col.normalX, col.normalY);
          accumulateVehicleCrush(vehicle, col.contactX, col.contactY, aWall.pointX, aWall.pointY, pushDiff * 1.15, m2, 'автомобиль', world, player, contactW, -col.normalX, -col.normalY);
          accumulateVehicleCrush(vehicle, aWall.pointX, aWall.pointY, aWall.pointX, aWall.pointY, pushDiff * aBlock * 1.25, aWall.wallMass, aWall.obstacleLabel, world, player, contactW, aWall.nx, aWall.ny);
        }
      }
    }
  }

  syncVehicleVelocityScalars(vehicle);
  syncVehicleVelocityScalars(other);

  if (protectOther) {
    other.vx = 0;
    other.vy = 0;
    other.speed = 0;
    other.lateralVelocity = 0;
    other.angularVelocity = 0;
    other.isParked = true;
  }
  if (protectSelf) {
    vehicle.vx = 0;
    vehicle.vy = 0;
    vehicle.speed = 0;
    vehicle.lateralVelocity = 0;
    vehicle.angularVelocity = 0;
    vehicle.isParked = true;
  }

  const totalImpactSpdKmh = Math.hypot(vehicle.vx - other.vx, vehicle.vy - other.vy) * PX_S_TO_SPEED_KMH;

  if (!protectSelf) {
    if (!vehicle.isPlayerControlled && !vehicle.isParked) {
      if (totalImpactSpdKmh > 18 || Math.abs(vehicle.angularVelocity || 0) > 0.8) {
        vehicle.spinoutTimer = Math.min(6.0, Math.max(1.5, 0.8 + totalImpactSpdKmh / 45));
        vehicle.pushedTimer = Math.max(vehicle.pushedTimer || 0, Math.min(5.0, 1.2 + totalImpactSpdKmh / 55));
        vehicle.stunnedTimer = Math.max(vehicle.stunnedTimer || 0, 1.5);
        vehicle.aiState = 'spinout';
        vehicle.turnSignal = 'hazard';
        vehicle.brakeLightsOn = true;
      } else {
        vehicle.pushedTimer = Math.max(vehicle.pushedTimer || 0, 0.8);
      }
    } else if (vehicle.isParked && bBlock < 0.35) {
      vehicle.pushedTimer = Math.max(vehicle.pushedTimer || 0, 0.8);
    }
  }

  if (!protectOther) {
    if (!other.isPlayerControlled && !other.isParked) {
      if (totalImpactSpdKmh > 18 || Math.abs(other.angularVelocity || 0) > 0.8) {
        other.spinoutTimer = Math.min(6.0, Math.max(1.5, 0.8 + totalImpactSpdKmh / 45));
        other.pushedTimer = Math.max(other.pushedTimer || 0, Math.min(5.0, 1.2 + totalImpactSpdKmh / 55));
        other.stunnedTimer = Math.max(other.stunnedTimer || 0, 1.5);
        other.aiState = 'spinout';
        other.turnSignal = 'hazard';
        other.brakeLightsOn = true;
      } else {
        other.pushedTimer = Math.max(other.pushedTimer || 0, 0.8);
      }
    } else if (other.isParked) {
      other.pushedTimer = Math.max(other.pushedTimer || 0, 0.8);
    }
  }

  return true;
}

function finalizeVehicleSubstepPosture(
  vehicle: Vehicle,
  input: InputState | null,
  world: GameWorld,
  dt: number,
  prevAngularVelocity: number
): void {
  if (vehicle.type.startsWith('trailer_') || vehicle.isTrailer) {
    sanitizeVehicleKinematics(vehicle);
    const { minX: minVehX, maxX: maxVehX, minY: minVehY, maxY: maxVehY } = getWorldBounds(world, 15);
    vehicle.x = Math.max(minVehX, Math.min(maxVehX, vehicle.x));
    vehicle.y = Math.max(minVehY, Math.min(maxVehY, vehicle.y));
    return;
  }

  {
    const isEngineActiveForHold = vehicle.engineState ? (vehicle.engineState.engineRunning || vehicle.engineState.isDieselRunaway) : false;
    const playerWantsMotion = !!input && isEngineActiveForHold && (input.forward || input.backward);
    const holdEng = vehicle.engineState;
    const converterCreeps = !!holdEng?.hasTorqueConverter && isEngineActiveForHold && !!vehicle.isPlayerControlled
      && (holdEng.autoGearMode === 'D' || holdEng.autoGearMode === 'R') && !input?.backward && !input?.handbrake;
    const aiWantsMotion = !vehicle.isPlayerControlled && (
      (vehicle.targetSpeed || 0) > 0.3 ||
      (vehicle.idmAcceleration || 0) > 1.0
    );
    const busy = !!vehicle.activeCrumple ||
      (vehicle.pushedTimer || 0) > 0 ||
      (vehicle.spinoutTimer || 0) > 0 ||
      !!vehicle.towedById ||
      !!vehicle.trailerId;
    const lowSpeed = Math.abs(vehicle.speed) < 0.6 &&
      Math.hypot(vehicle.vx || 0, vehicle.vy || 0) < 0.6 &&
      Math.abs(vehicle.angularVelocity || 0) < 0.08;
    if (!playerWantsMotion && !converterCreeps && !aiWantsMotion && !busy && lowSpeed) {
      vehicle.speed = 0;
      vehicle.vx = 0;
      vehicle.vy = 0;
      vehicle.lateralVelocity = 0;
      vehicle.angularVelocity = 0;
      vehicle.knockbackVx = 0;
      vehicle.knockbackVy = 0;
      vehicle.knockbackSpin = 0;
    }
  }

  {
    const nb = vehicle.damage?.nodeBeam;
    if (nb) {
      const safeDt = Math.max(0.001, dt);
      const alpha = (vehicle.angularVelocity - prevAngularVelocity) / safeDt;
      nb.bodyAlpha = Number.isFinite(alpha) ? Math.max(-250, Math.min(250, alpha)) : 0;
      nb.bodyOmega = Number.isFinite(vehicle.angularVelocity) ? vehicle.angularVelocity : 0;
    }
  }

  sanitizeVehicleKinematics(vehicle);
  const { minX: minVehX, maxX: maxVehX, minY: minVehY, maxY: maxVehY } = getWorldBounds(world, 15);
  const clampedX = Math.max(minVehX, Math.min(maxVehX, vehicle.x));
  const clampedY = Math.max(minVehY, Math.min(maxVehY, vehicle.y));
  let hitEdge = false;
  if (clampedX !== vehicle.x) { hitEdge = true; vehicle.x = clampedX; vehicle.vx = 0; }
  if (clampedY !== vehicle.y) { hitEdge = true; vehicle.y = clampedY; vehicle.vy = 0; }
  if (hitEdge) vehicle.speed = vehicle.vx * Math.cos(vehicle.angle) + vehicle.vy * Math.sin(vehicle.angle);
}

const _handbrakeAudioState = new WeakMap<object, boolean>();

interface VehicleTireRuntime {
  aLongActual: number;
  aLatActual: number;
  lockBlendFL: number;
  lockBlendFR: number;
  lockBlendRL: number;
  lockBlendRR: number;
  spinDerateFL: number;
  spinDerateFR: number;
  spinDerateRL: number;
  spinDerateRR: number;
  omegaFL: number;
  omegaFR: number;
  omegaRL: number;
  omegaRR: number;
  escMoment: number;
}
const _vehicleTireRuntime = new WeakMap<object, VehicleTireRuntime>();

function getVehicleTireRuntime(v: Vehicle): VehicleTireRuntime {
  let rt = _vehicleTireRuntime.get(v);
  if (!rt) {
    rt = {
      aLongActual: 0,
      aLatActual: 0,
      lockBlendFL: 0,
      lockBlendFR: 0,
      lockBlendRL: 0,
      lockBlendRR: 0,
      spinDerateFL: 1.0,
      spinDerateFR: 1.0,
      spinDerateRL: 1.0,
      spinDerateRR: 1.0,
      omegaFL: 0,
      omegaFR: 0,
      omegaRL: 0,
      omegaRR: 0,
      escMoment: 0,
    };
    _vehicleTireRuntime.set(v, rt);
  }
  return rt;
}

export function updateVehiclePhysics(
  vehicle: Vehicle,
  input: InputState | null,
  world: GameWorld,
  nearbyBuildings: Building[],
  nearbyVehicles: Vehicle[],
  dt: number,
  player?: Player,
  options?: UpdateVehiclePhysicsOptions
) {
  sanitizeVehicleKinematics(vehicle);
  updateTruckCraneSuperstructure(vehicle, input, world, dt);
  if (isExcavatorVehicle(vehicle)) {
    updateExcavatorSuperstructure(vehicle, input, world, dt, (wx, wy) => getSurfaceTypeAt(world, wx, wy), player);
    if (!isExcavatorRoadLocked(vehicle) && (vehicle.exBladePos ?? 0) > 0.62) {
      // Grading resistance while scraping earth with front 2500mm blade in travel mode
      const maxCrawlPx = 9.5 * SPEED_KMH_TO_PX_S;
      if (Math.abs(vehicle.speed) > maxCrawlPx) {
        vehicle.speed *= Math.pow(0.68, dt * 10);
      }
    }
  }
  if (isTractorWithBlade(vehicle)) {
    updateTractorBlade(vehicle, input, world, dt, (wx, wy) => getSurfaceTypeAt(world, wx, wy), player);
    if ((vehicle.tractorBladePos ?? 0) > 0.52) {
      const bladeCrawlMod = computeTractorBladePhysicsModifiers(
        vehicle,
        world,
        getSurfaceTypeAt(world, vehicle.x, vehicle.y).type,
        vehicle.mass || 3900
      );
      if (bladeCrawlMod.maxCrawlPxS !== null && Math.abs(vehicle.speed) > bladeCrawlMod.maxCrawlPxS) {
        vehicle.speed *= Math.pow(0.68, dt * 10);
      }
    }
  }
  if (isTractorWithBrush(vehicle)) {
    updateTractorBrush(vehicle, input, world, dt, (wx, wy) => getSurfaceTypeAt(world, wx, wy), player);
    if ((vehicle.tractorBrushPos ?? 0) > 0.56) {
      const brushCrawlMod = computeTractorBrushPhysicsModifiers(
        vehicle,
        world,
        getSurfaceTypeAt(world, vehicle.x, vehicle.y).type,
        vehicle.mass || 3900
      );
      if (brushCrawlMod.maxCrawlPxS !== null && Math.abs(vehicle.speed) > brushCrawlMod.maxCrawlPxS) {
        vehicle.speed *= Math.pow(0.75, dt * 10);
      }
    }
  }
  if (input && (
    (isVehicleCraneTruck(vehicle) && (vehicle.craneControlMode || vehicle.craneOutriggersDeployed || (vehicle.craneOutriggerExt ?? 0) > 0.35)) ||
    isExcavatorRoadLocked(vehicle)
  )) {
    input = {
      ...input,
      forward: false,
      backward: false,
      left: false,
      right: false,
      steeringAxis: 0,
      handbrake: true,
    };
  }
  const prevAngularVelocity = vehicle.angularVelocity;
  // Update turn signal timer, comfort lane-change (3 blinks) and steering-wheel auto-cancel
  if (vehicle.turnSignal !== 'none') {
    vehicle.turnSignalTimer = (vehicle.turnSignalTimer || 0) + dt;
    if (vehicle.turnSignal === 'left' || vehicle.turnSignal === 'right') {
      const st = getVehicleTurnSignalDynamicState(vehicle, vehicle.turnSignalTimer);
      const prevOn = Boolean(vehicle.turnSignalPrevPhaseOn);
      vehicle.turnSignalPrevPhaseOn = st.isPhaseOn;

      if (vehicle.turnSignalLaneChange) {
        if (prevOn && !st.isPhaseOn) {
          const nextCount = (vehicle.turnSignalBlinkCount || 0) + 1;
          vehicle.turnSignalBlinkCount = nextCount;
          if (nextCount >= 3) {
            vehicle.turnSignal = 'none';
            vehicle.turnSignalTimer = 0;
            vehicle.turnSignalLaneChange = false;
            vehicle.turnSignalBlinkCount = 0;
            vehicle.turnSignalCancelArmed = false;
            vehicle.turnSignalPrevPhaseOn = false;
          }
        }
      } else if (vehicle.isPlayerControlled) {
        const dirSign = vehicle.turnSignal === 'left' ? -1 : 1;
        const steer = vehicle.steerAngle || 0;
        if (steer * dirSign >= 0.22) {
          vehicle.turnSignalCancelArmed = true;
        } else if (vehicle.turnSignalCancelArmed && Math.abs(steer) < 0.08 && Math.abs(vehicle.speed) > 8) {
          vehicle.turnSignal = 'none';
          vehicle.turnSignalTimer = 0;
          vehicle.turnSignalLaneChange = false;
          vehicle.turnSignalBlinkCount = 0;
          vehicle.turnSignalCancelArmed = false;
          vehicle.turnSignalPrevPhaseOn = false;
          sound.playDashSwitch('generic', false);
        }
      }
    } else {
      vehicle.turnSignalLaneChange = false;
      vehicle.turnSignalBlinkCount = 0;
      vehicle.turnSignalCancelArmed = false;
      vehicle.turnSignalPrevPhaseOn = false;
    }
  } else {
    vehicle.turnSignalTimer = 0;
    vehicle.turnSignalLaneChange = false;
    vehicle.turnSignalBlinkCount = 0;
    vehicle.turnSignalCancelArmed = false;
    vehicle.turnSignalPrevPhaseOn = false;
  }

  // Advance siren strobe phase smoothly for all player/world emergency vehicles
  if (vehicle.sirenOn) {
    vehicle.sirenStrobe = ((vehicle.sirenStrobe || 0) + dt * 16) % (Math.PI * 2);
  }

  // Smoothly recover ghosting alpha over time when no priority-pass / deadlock ghosting is active.
  // CRITICAL: Never cross the 0.85 collision re-enable threshold while overlapping or inside safe
  // clearance of another vehicle, otherwise hard OBB collision snaps on mid-overlap and causes spinouts.
  const nowSecPhys = performance.now() / 1000;
  const holdGhosting =
    (vehicle.priorityPassUntil !== undefined && nowSecPhys < vehicle.priorityPassUntil) ||
    ((vehicle.id === 'evac_ambulance_special' || (vehicle as any).isFireDispatch || (vehicle.sirenOn && doesRoofLightbarPlaySirenAudio(vehicle))) && (vehicle.stuckTimer || 0) > 1.5);
  if (!holdGhosting && vehicle.ghostingAlpha !== undefined && vehicle.ghostingAlpha < 1.0) {
    let overlappingNearbyVehicle = false;
    if (vehicle.ghostingAlpha < 0.85 && !vehicle.isPlayerControlled) {
      for (let i = 0; i < nearbyVehicles.length; i++) {
        const other = nearbyVehicles[i];
        if (other === vehicle || other.id === vehicle.id) continue;
        if (
          vehicle.trailerId === other.id ||
          vehicle.towedById === other.id ||
          other.trailerId === vehicle.id ||
          other.towedById === vehicle.id
        ) {
          continue;
        }
        const dx = other.x - vehicle.x;
        const dy = other.y - vehicle.y;
        const safeR = (vehicle.length + other.length) * 0.5 + 18;
        if (dx * dx + dy * dy < safeR * safeR) {
          overlappingNearbyVehicle = true;
          break;
        }
      }
    }
    if (overlappingNearbyVehicle) {
      // Hold safely below 0.85 (physics collision gate) and 0.82 (AI radar gate) until clear
      vehicle.ghostingAlpha = Math.min(0.75, vehicle.ghostingAlpha + dt * 0.5);
    } else {
      vehicle.ghostingAlpha = Math.min(1.0, vehicle.ghostingAlpha + dt * 1.5);
    }
  }

  const cfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;

  // Trailers are unpowered passive vehicles (no driver, no autonomous engine, no NPC AI cruising)
  if (vehicle.type.startsWith('trailer_') || vehicle.isTrailer) {
    if (vehicle.towedById) {
      // Position and kinematics are 100% computed in updateTrailerTowingPhysics!
      return;
    }
    // Unhitched trailer: simple passive rolling friction to a halt
    const rollingFriction = 0.92;
    vehicle.speed *= Math.pow(rollingFriction, dt * 60);
    vehicle.vx = Math.cos(vehicle.angle) * vehicle.speed;
    vehicle.vy = Math.sin(vehicle.angle) * vehicle.speed;
    if (!options?.skipMotionAndCollisions) {
      vehicle.x += vehicle.vx * dt;
      vehicle.y += vehicle.vy * dt;
    }
    if (vehicle.pushedTimer && vehicle.pushedTimer > 0) {
      vehicle.pushedTimer = Math.max(0, vehicle.pushedTimer - dt);
    }
    if (
      Math.abs(vehicle.speed) < 0.2 &&
      Math.hypot(vehicle.knockbackVx || 0, vehicle.knockbackVy || 0) < 0.2 &&
      !(vehicle.pushedTimer && vehicle.pushedTimer > 0)
    ) {
      vehicle.speed = 0;
      vehicle.vx = 0;
      vehicle.vy = 0;
      vehicle.isParked = true;
    }
    return;
  }

  if (vehicle.isPlayerControlled && input) {
    // --- REALISTIC PROGRESSIVE STEERING MODEL ---
    const currentSpeedKmh = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH;
    const speedRatio = Math.min(1.0, currentSpeedKmh / cfg.maxSpeed);
    
    // Check if the vehicle is currently sliding or handbraking to adjust steering limits
    const isSliding = Math.abs(vehicle.lateralVelocity || 0) > 12.0 || (input.handbrake && currentSpeedKmh > 6.0);

    // Front axle lateral velocity and motion angle relative to vehicle heading (Caster & Slip Angle)
    // Front axle is offset by wheelbase along heading; yaw rotation adds angular velocity * wheelbase
    const steerWheelBase = cfg.wheelBase || 40;
    const frontAxleLatVel = (vehicle.lateralVelocity || 0) + (vehicle.angularVelocity || 0) * steerWheelBase;
    const vForward = Math.max(8.0, Math.abs(vehicle.speed));
    const frontMotionAngle = (Math.abs(vehicle.speed) > 2.0)
      ? Math.atan2(frontAxleLatVel, vForward) * Math.sign(vehicle.speed || 1)
      : 0;

    // Determine if the player is actively counter-steering to catch a slide:
    // In our coordinate system:
    // - angularVelocity > 0: vehicle is yawing CLOCKWISE (nose right, tail stepping out to the left).
    //   Counter-steering requires steering LEFT (input.left / steeringAxis < -0.05).
    // - angularVelocity < 0: vehicle is yawing COUNTER-CLOCKWISE (nose left, tail stepping out to the right).
    //   Counter-steering requires steering RIGHT (input.right / steeringAxis > 0.05).
    // Normal corner turn-in has steer and yaw in the SAME direction and is NEVER counter-steering!
    const yawVel = vehicle.angularVelocity || 0;
    const hasAnalogSteer = typeof input.steeringAxis === 'number' && Math.abs(input.steeringAxis) > 0.005;
    let steerInputDir = 0;
    if (hasAnalogSteer) {
      if (input.steeringAxis! < -0.05) steerInputDir = -1;
      else if (input.steeringAxis! > 0.05) steerInputDir = 1;
    } else if (input.left) {
      steerInputDir = -1;
    } else if (input.right) {
      steerInputDir = 1;
    }

    const isCounterSteerLeft = isSliding && yawVel > 0.25 && steerInputDir < 0;
    const isCounterSteerRight = isSliding && yawVel < -0.25 && steerInputDir > 0;
    const isCounterSteeringForLimit = isCounterSteerLeft || isCounterSteerRight;

    // 1. Physical Steering Rack Limit: speed-sensitive lock angle at high speed so 300 km/h
    // cannot command ~26 degrees of front steer, while preserving counter-steer authority in a slide.
    const highSpeedDamp = Math.max(0.24, 1.0 - Math.pow(speedRatio, 0.85) * 0.76);
    const dynamicMaxSteer = isCounterSteeringForLimit
      ? Math.max(cfg.maxSteerAngle * 0.85, cfg.maxSteerAngle * highSpeedDamp)
      : cfg.maxSteerAngle * highSpeedDamp;

    // 2. Physical Steering Rack Speed (Steering Weight & Lack of Power Steering)
    // Without power steering (ГУР), turning wheels on the spot (0 km/h) is physically exhausting and slow.
    // As the car rolls, steering gets lighter.
    // If the player is counter-steering to catch a slide, we boost steering speed heavily to mimic caster self-alignment!
    let desiredSteer = vehicle.steerAngle; // Default stay

    let targetDesiredSteerTemp = 0;
    if (hasAnalogSteer) {
      const clampedAxis = Math.max(-1.0, Math.min(1.0, input.steeringAxis!));
      targetDesiredSteerTemp = clampedAxis * dynamicMaxSteer;
    } else if (input.left) {
      targetDesiredSteerTemp = -dynamicMaxSteer;
    } else if (input.right) {
      targetDesiredSteerTemp = dynamicMaxSteer;
    }

    const isCounterSteering = isCounterSteeringForLimit;
    const isFightingCaster = isSliding && (
      (steerInputDir > 0 && yawVel > 0.6) ||
      (steerInputDir < 0 && yawVel < -0.6)
    );

    const isArticulatedMachinery = vehicle.type === 'roller_heavy_tandem' || 
                                    vehicle.type === 'roller_compact_sidewalk' || 
                                    vehicle.type === 'roller_pneumatic';

    const isPerformanceCar = ['sports', 'supercar', 'muscle', 'muscle_classic', 'coupe_gt', 'hatch_hot', 'sedan_classic'].includes(cfg.type);
    const steerRateMultiplier = isCounterSteering ? 2.6 : (isFightingCaster ? 0.65 : 1.0);
    let steerRate = cfg.turnSpeed * (isArticulatedMachinery ? 0.90 : (isPerformanceCar ? 1.05 : 0.65)) * steerRateMultiplier; 
    if (currentSpeedKmh < 10.0 && !isArticulatedMachinery) {
      // Standstill steering weight (hydraulic/electric power steering keeps sports cars responsive)
      const standstillFactor = isPerformanceCar ? 0.75 : (0.4 + (currentSpeedKmh / 10.0) * 0.6);
      steerRate *= standstillFactor;
    } else if (!isCounterSteering && !isArticulatedMachinery) {
      // Natural high-speed steering resistance and hydraulic caster centering
      const speedDampFactor = isPerformanceCar ? 0.35 : 0.65;
      steerRate *= Math.max(0.55, 1.0 - speedRatio * speedDampFactor);
    }

    if (hasAnalogSteer) {
      desiredSteer = targetDesiredSteerTemp;
    } else if (input.left) {
      desiredSteer = -dynamicMaxSteer;
    } else if (input.right) {
      desiredSteer = dynamicMaxSteer;
    }
    
    // Apply steering over time
    if (hasAnalogSteer || input.left || input.right) {
      // Manual steering towards desired lock (analog wheel follows touch directly with steering rack dynamics)
      const maxDelta = hasAnalogSteer ? steerRate * 2.2 * dt : steerRate * dt;
      if (vehicle.steerAngle < desiredSteer) {
        vehicle.steerAngle = Math.min(desiredSteer, vehicle.steerAngle + maxDelta);
      } else if (vehicle.steerAngle > desiredSteer) {
        vehicle.steerAngle = Math.max(desiredSteer, vehicle.steerAngle - maxDelta);
      }
    } else {
      // 3. Physical Caster Trail & Self-Aligning Torque (SAT / Самовозврат и контр-руление)
      // Runs ONLY when the steering input is neutral: the same caster loop running
      // while the player is actively steering would race the steering rack and
      // collapse the steer angle back to zero, making the car impossible to steer.
      // When hands are off the wheel or steering is neutral, caster smoothly pulls the front wheels back to center (0).
      // During a deep power drift or slide (isDriftActive), dynamic caster helps maintain counter-steering smoothly without oscillation.
      if (!isArticulatedMachinery) {
        const isTrueDrift = vehicle.isDrifting && currentSpeedKmh > 15.0 && Math.abs(vehicle.lateralVelocity || 0) > 28.0;
        let casterTarget = 0;
        if (isTrueDrift) {
          // Counter-steer caster aligns gently with the front motion angle, clamped and damped (gain <= 0.65 to guarantee asymptotic stability)
          const clampedMotionAngle = Math.max(-dynamicMaxSteer * 0.70, Math.min(dynamicMaxSteer * 0.70, frontMotionAngle * 0.60));
          casterTarget = clampedMotionAngle;
        }

        const centerRate = steerRate * 1.35 * Math.max(0.35, Math.min(1.0, currentSpeedKmh / 15.0));
        const delta = casterTarget - vehicle.steerAngle;
        if (Math.abs(delta) > 0.002) {
          const step = Math.sign(delta) * Math.min(Math.abs(delta), centerRate * dt);
          vehicle.steerAngle += step;
        } else {
          vehicle.steerAngle = casterTarget;
        }
      }
    }

    // Acceleration & Braking with progressive throttle
    const isHandbraking = input.handbrake;
    const rawForward = input.forward && !input.backward;
    
    // Time how long the throttle has been continuously held (for adaptive automatic transmission)
    if (rawForward) {
      (vehicle as any)._throttleHoldTimer = ((vehicle as any)._throttleHoldTimer || 0) + dt;
    } else {
      (vehicle as any)._throttleHoldTimer = 0;
    }
    
    // "Kickdown"is recognized if Sprint is held, or if the throttle is held continuously for >0.6s
    const isKickdown = rawForward && (input.sprint || (vehicle as any)._throttleHoldTimer > 0.6);
    
    const throttle = rawForward ? 1.0 : 0;
    
    // Split brakes calculation for MTZ tractors
    const isTractor = vehicle.type.startsWith('tractor_');
    const latchEnabled = vehicle.tractorBrakeLatch !== false;
    let brakeLeftVal = 0;
    let brakeRightVal = 0;
    
    if (isTractor) {
      if (latchEnabled) {
        const anyBrake = (input.backward || input.brakeLeft || input.brakeRight) ? 1.0 : 0.0;
        brakeLeftVal = anyBrake;
        brakeRightVal = anyBrake;
      } else {
        brakeLeftVal = (input.backward || input.brakeLeft) ? 1.0 : 0.0;
        brakeRightVal = (input.backward || input.brakeRight) ? 1.0 : 0.0;
      }
    } else {
      brakeLeftVal = input.backward ? 1.0 : 0.0;
      brakeRightVal = input.backward ? 1.0 : 0.0;
    }
    
    // Save these values on the vehicle for rendering / HUD access
    (vehicle as any)._brakeLeftVal = brakeLeftVal;
    (vehicle as any)._brakeRightVal = brakeRightVal;
    
    const brake = Math.max(brakeLeftVal, brakeRightVal);
    (vehicle as any)._lastThrottle = throttle;
    
    // --- MODULE 1 & 2: POWERTRAIN, ENGINE RPM, FUEL COMBUSTION ---
    // engineAccel — только тяга/торможение двигателем (НЕ тормоза, НЕ сопротивление
    // и НЕ уклон: они приходят в пятна контакта отдельными силами). Раньше сюда
    // складывалось всё сразу, а потом ещё раз применялось через шины и кузов —
    // силы считались дважды, и машина «клевала»/дрожала при торможении.
    let engineAccel = 0;
    // Требуемое замедление от рабочего тормоза и ручника (в px/s²). Превращается
    // в силы на колёсах позже, где ограничивается сцеплением и не может
    // развернуть колесо через ноль.
    let brakeAccelDemand = 0;
    let handbrakeAccelDemand = 0;
    let gearAccelMult = 1.0;
    let T_factor = 1.0;
    // Torque through a modelled clutch, null for the simple coupling
    let clutchTorque: number | null = null;
    let modelsClutch = false;
    const eng = vehicle.engineState;
    const fuel = vehicle.fuelSystem;
    
    if (eng) {
      let idleRPM = 800;
      let redlineRPM = 6200;
      let maxRPM = 7500;

      if (vehicle.type === 'supercar'|| vehicle.type === 'sports'|| vehicle.type === 'muscle'|| vehicle.type === 'muscle_classic'|| vehicle.type === 'coupe_gt'|| vehicle.type === 'hatch_hot'|| vehicle.type === 'moto_sport') {
        idleRPM = 950;
        redlineRPM = 7200;
        maxRPM = 8800;
      } else if (vehicle.type.startsWith('truck_') || vehicle.type === 'bus'|| vehicle.type === 'bus_minibus'|| vehicle.type === 'delivery_truck'|| vehicle.type === 'pickup_heavy') {
        idleRPM = 600;
        redlineRPM = 2800;
        maxRPM = 3600;
      } else if (vehicle.type.startsWith('tractor_')) {
        idleRPM = 650;
        redlineRPM = 2400;
        maxRPM = 3000;
      } else if (vehicle.type.startsWith('moto_')) {
        idleRPM = 1000;
        redlineRPM = 7000;
        maxRPM = 8500;
      } else if (vehicle.type === 'moped_soviet') {
        idleRPM = 1100;
        redlineRPM = 6000;
        maxRPM = 7200;
      } else if ((vehicle.type || '').includes('retro') || (vehicle.type || '').includes('classic') || vehicle.type === 'micro_car') {
        idleRPM = 750;
        redlineRPM = 5200;
        maxRPM = 6200;
      }

      // --- Powertrain Variant: engine-specific RPM bands (motor + firmware + governor) ---
      if (eng.idleRPM !== undefined) {
        idleRPM = eng.idleRPM;
      }
      if (eng.redlineRPM !== undefined) {
        redlineRPM = Math.max(idleRPM + 600, eng.redlineRPM);
      }
      if (eng.maxRPMLimit !== undefined) {
        maxRPM = Math.max(redlineRPM + 100, eng.maxRPMLimit);
      }

      const stallThreshold = idleRPM * 0.55;

      // КОМ drives a pump: the governor holds a raised idle so the hydraulics / vacuum / water pump get their flow
      if (hasPtoDrive(vehicle)) {
        idleRPM = Math.max(idleRPM, Math.min(getPtoWorkingRPM(vehicle), idleRPM + (redlineRPM - idleRPM) * 0.5));
      }
      
      // Transfer Case Toggle Logic
      if (input.transferCaseToggle) {
        if (eng.hasTransferCase) {
          // Neutral, a depressed clutch or a standstill. currentGear is 0 in P and N too.
          const rangeShiftAllowed = eng.currentGear === 0 || eng.clutchPedal < 0.40 || Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < RANGE_SHIFT_STANDSTILL_KMH;
          if (rangeShiftAllowed) {
            eng.transferCaseMode = eng.transferCaseMode === 'LOW'? 'HIGH': 'LOW';
            sound.playGearShift({
              transmissionKind: eng.transmissionKind || 'RANGE',
              transmissionId: eng.transmissionId,
              carType: vehicle.type,
              vehicleId: vehicle.id,
              isRangeToggle: true,
              toGear: eng.transferCaseMode === 'LOW' ? 1 : 2,
            });
            if (player && player.currentVehicleId === vehicle.id) {
              addPlayerNotification(player, `Раздатка: ${eng.transferCaseMode === 'LOW'? 'Пониженная [LO]': 'Повышенная [HI]'}`, 'info');
            }
          } else {
            if (player && player.currentVehicleId === vehicle.id) {
              addPlayerNotification(player, 'Раздатка переключается на месте или в нейтрали', 'warning');
            }
          }
        }
        input.transferCaseToggle = false;
      }

      // Differential Lock Cycling Toggle Logic (по осям: МОБ -> МКБ-З -> Полная -> Выкл)
      if (input.diffLockToggle) {
        const diffCaps = getVehicleDiffCapabilities(vehicle.type);
        if (diffCaps.supported) {
          const res = cycleVehicleDiffLock(vehicle);
          if (res.changed) {
            if (res.isEngaged) {
              sound.playDiffLockEngage();
            } else {
              sound.playDiffLockDisengage();
            }
          } else {
            sound.playDiffLockWarning();
          }
          if (player && (player.currentVehicleId === vehicle.id || player.currentVehicleId === vehicle.id)) {
            addPlayerNotification(player, res.message, res.isEngaged ? 'info' : (res.changed ? 'info' : 'warning'));
          }
        } else {
          if (player && (player.currentVehicleId === vehicle.id || player.currentVehicleId === vehicle.id)) {
            addPlayerNotification(player, 'На данном автомобиле установлен свободный дифференциал без принудительной блокировки.', 'warning');
          }
          sound.playDiffLockWarning();
        }
        input.diffLockToggle = false;
      }
      
      // Auto & Hydrostatic transmission logic
      if (eng.transmissionType === 'AUTO') {
        const isHydro = eng.transmissionKind === 'HYDRO' || isRoadMachinery(vehicle.type);
        if (isHydro) {
          // 2-range Hydrostatic drive (ГСТ): R (-1) <-> N (0) <-> 1 (Рабочая) <-> 2 (Транспортная)
          // Single Neutral (no Park pawl 'P' on hydrostatic range lever); operator chooses Working vs Transport range directly.
          if (!eng.autoGearMode || eng.autoGearMode === 'P') {
            eng.autoGearMode = 'N';
            eng.currentGear = 0;
          }
          const maxHydroForward = Math.max(1, (eng.gearRatios?.length || 4) - 2);
          eng.shiftCooldown = Math.max(0, (eng.shiftCooldown || 0) - dt);
          if (eng.shiftCooldown <= 0) {
            if (input.shiftUp) {
              if (eng.autoGearMode === 'R' || eng.currentGear === -1) {
                eng.autoGearMode = 'N';
                eng.currentGear = 0;
              } else if (eng.autoGearMode === 'N' || eng.currentGear === 0) {
                eng.autoGearMode = 'D';
                eng.currentGear = 1;
              } else if (eng.currentGear < maxHydroForward) {
                eng.autoGearMode = 'D';
                eng.currentGear++;
              }
              eng.shiftCooldown = 0.25;
              sound.playGearShift({
                transmissionKind: 'HYDRO',
                transmissionId: eng.transmissionId,
                carType: vehicle.type,
                vehicleId: vehicle.id,
                mode: eng.autoGearMode,
                toGear: eng.currentGear,
              });
              input.shiftUp = false;
            } else if (input.shiftDown) {
              if (eng.autoGearMode === 'D' && eng.currentGear > 1) {
                eng.currentGear--;
              } else if (eng.autoGearMode === 'D') {
                eng.autoGearMode = 'N';
                eng.currentGear = 0;
              } else if (eng.autoGearMode === 'N' || eng.currentGear === 0) {
                eng.autoGearMode = 'R';
                eng.currentGear = -1;
              }
              eng.shiftCooldown = 0.25;
              sound.playGearShift({
                transmissionKind: 'HYDRO',
                transmissionId: eng.transmissionId,
                carType: vehicle.type,
                vehicleId: vehicle.id,
                mode: eng.autoGearMode,
                toGear: eng.currentGear,
              });
              input.shiftDown = false;
            }
          }

          if (eng.autoGearMode === 'R') {
            eng.currentGear = -1;
          } else if (eng.autoGearMode === 'N') {
            eng.currentGear = 0;
          } else {
            eng.autoGearMode = 'D';
            eng.currentGear = Math.max(1, Math.min(maxHydroForward, eng.currentGear || 1));
          }
          eng.clutchPedal = 1.0;
        } else {
          if (!eng.autoGearMode) eng.autoGearMode = 'D';

          eng.shiftCooldown = Math.max(0, (eng.shiftCooldown || 0) - dt);
          eng.torqueCutSec = Math.max(0, (eng.torqueCutSec || 0) - dt);
          if (eng.shiftCooldown <= 0) {
            if (input.shiftUp) {
              // Shift selector ladder: P -> R -> N -> D
              // Shift lock: the selector leaves P only with a brake applied (roadmap P1-4)
              const shiftLocked = eng.autoGearMode === 'P' && !input.backward && !input.handbrake;
              if (shiftLocked) {
                if (player && player.currentVehicleId === vehicle.id) {
                  sound.playGearJammed();
                }
              } else if (eng.autoGearMode === 'P') eng.autoGearMode = 'R';
              else if (eng.autoGearMode === 'R') eng.autoGearMode = 'N';
              else if (eng.autoGearMode === 'N') eng.autoGearMode = 'D';
              eng.shiftCooldown = 0.25;
              sound.playGearShift({
                transmissionKind: eng.transmissionKind || 'AT',
                transmissionId: eng.transmissionId,
                carType: vehicle.type,
                vehicleId: vehicle.id,
                mode: eng.autoGearMode,
                toGear: eng.currentGear,
              });
              input.shiftUp = false;
            } else if (input.shiftDown) {
              // Shift selector ladder: D -> N -> R -> P
              const oldMode = eng.autoGearMode;
              if (eng.autoGearMode === 'D') eng.autoGearMode = 'N';
              else if (eng.autoGearMode === 'N') eng.autoGearMode = 'R';
              else if (eng.autoGearMode === 'R') eng.autoGearMode = 'P';
              eng.shiftCooldown = 0.25;
              sound.playGearShift({
                transmissionKind: eng.transmissionKind || 'AT',
                transmissionId: eng.transmissionId,
                carType: vehicle.type,
                vehicleId: vehicle.id,
                mode: eng.autoGearMode,
                toGear: eng.currentGear,
              });
              input.shiftDown = false;

              // Destructive shift into Park 'P' or Reverse 'R' at speed
              if (eng.autoGearMode === 'P') applyMovingSelectorDamage(vehicle, eng, 'P');
              else if (oldMode === 'N' && eng.autoGearMode === 'R') applyMovingSelectorDamage(vehicle, eng, 'R');
            }
          }

          // Apply physical gear based on autoGearMode
          if (eng.autoGearMode === 'P') {
            eng.currentGear = 0;
            vehicle.speed = 0;
            vehicle.vx = 0;
            vehicle.vy = 0;
          } else if (eng.autoGearMode === 'R') {
            eng.currentGear = -1;
          } else if (eng.autoGearMode === 'N') {
            eng.currentGear = 0;
          } else if (eng.autoGearMode === 'D') {
            if (eng.currentGear <= 0) eng.currentGear = pickDriveGear(vehicle, eng);

            // Smooth automatic upshifts & downshifts with cooldown (only if engine is running)
            // CVT: continuously variable belt — no stepped shifts at all (pulley ratio varies)
            if (eng.transmissionKind === 'CVT') {
              eng.shiftCooldown = 0;
              // keep virtual first gear; ratio behavior handled in RPM coupling below
            } else if (eng.engineRunning && eng.shiftCooldown <= 0) {
              const maxForwardGear = (eng.gearRatios?.length || 7) - 2;
              // A converter lets the engine slip far above road speed, so its shift points follow the output shaft
              const shiftRPM = eng.hasTorqueConverter
                ? idleRPM + getShaftRPM(vehicle, eng, redlineRPM) * ((redlineRPM - idleRPM) / redlineRPM)
                : eng.engineRPM;
              
              // Adaptive Shift Logic (Smart Automatic Transmission)
              // If in kickdown mode (holding W for >0.6s or pressing Shift) or in diesel runaway, hold gears until redline
              const upshiftRatio = (isKickdown || eng.isDieselRunaway) ? 0.94 : AUTO_UPSHIFT_SHARE;
              const upshiftRPM = idleRPM + (redlineRPM - idleRPM) * upshiftRatio;
              
              // Downshift early if braking hard (engine braking assist) or in runaway, otherwise wait until low RPM
              let downshiftRatio = (isKickdown || eng.isDieselRunaway) ? 0.65 : 0.32;
              if (brake > 0.5) downshiftRatio = Math.max(downshiftRatio, 0.48);
              
              const downshiftRPM = idleRPM + (redlineRPM - idleRPM) * downshiftRatio;

              if (shiftRPM > upshiftRPM && eng.currentGear < maxForwardGear) {
                const fromGear = eng.currentGear;
                eng.currentGear++;
                // DSG dual-clutch: nearly instant; AMT robot: slow and jerky; classic AT: torque-converter pace
                eng.shiftCooldown = eng.shiftDelaySec ?? (eng.transmissionKind === 'DSG' ? 0.11 : eng.transmissionKind === 'AMT' ? 0.8 : 0.35);
                sound.playGearShift({
                  transmissionKind: eng.transmissionKind || 'AT',
                  transmissionId: eng.transmissionId,
                  carType: vehicle.type,
                  vehicleId: vehicle.id,
                  fromGear,
                  toGear: eng.currentGear,
                  rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
                });
                if (eng.transmissionKind === 'AMT') eng.torqueCutSec = AMT_TORQUE_CUT_SEC;
              } else if (shiftRPM < downshiftRPM && eng.currentGear > 1 && !((eng.transmissionKind === 'AMT' || eng.hasTorqueConverter) &&
                  // Hysteresis for AMT and converter automatics: do not drop into a gear that would upshift right away
                  (shiftRPM - idleRPM) * Math.abs(eng.gearRatios[eng.currentGear] / eng.gearRatios[eng.currentGear + 1]) > (upshiftRPM - idleRPM) * 0.9)) {
                const fromGear = eng.currentGear;
                eng.currentGear--;
                eng.shiftCooldown = eng.shiftDelaySec ?? (eng.transmissionKind === 'DSG' ? 0.11 : eng.transmissionKind === 'AMT' ? 0.8 : 0.35);
                sound.playGearShift({
                  transmissionKind: eng.transmissionKind || 'AT',
                  transmissionId: eng.transmissionId,
                  carType: vehicle.type,
                  vehicleId: vehicle.id,
                  fromGear,
                  toGear: eng.currentGear,
                  rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
                });
                if (eng.transmissionKind === 'AMT') eng.torqueCutSec = AMT_TORQUE_CUT_SEC;
              }
            }
          }
          eng.clutchPedal = 1.0;
        }
      }
      
      // Powertrain & Transmission Thermodynamics Initialization
      const ambientTemp = world?.outsideTemp ?? 20;
      if (eng.clutchTemperature === undefined || !Number.isFinite(eng.clutchTemperature)) {
        eng.clutchTemperature = ambientTemp;
      }
      if (eng.clutchWear === undefined || !Number.isFinite(eng.clutchWear)) {
        eng.clutchWear = 0;
      }
      if (eng.transmissionTemp === undefined || !Number.isFinite(eng.transmissionTemp)) {
        eng.transmissionTemp = ambientTemp;
      }

      // Transmission Fluid Temperature & ATF Overheat Simulation
      if (eng.engineRunning) {
        const isMachinery = isRoadMachinery(vehicle.type);
        // Friction and hydraulic pumping heat input
        const transLoadFactor = (eng.engineRPM / redlineRPM) * (throttle * 0.7 + (Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > ATF_HEAT_ROLLING_KMH ? 0.3 : 0.1));
        const atfHeatRate = eng.transmissionType === 'AUTO' && eng.autoGearMode !== 'P' && eng.autoGearMode !== 'N' && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < 15 && throttle > 0.3
          ? (isMachinery ? 0.4 : 3.5)
          : 0.8;
        const heatInput = transLoadFactor * atfHeatRate * 0.45 * dt;
        const heatCooling = (eng.transmissionTemp - ambientTemp) * (isMachinery ? 0.08 : 0.035) * dt;
        eng.transmissionTemp = Math.max(ambientTemp, Math.min(185, eng.transmissionTemp + heatInput - heatCooling));

        // Automatic Transmission ATF Boiling / Overheat (> 130°C)
        if (eng.transmissionType === 'AUTO' && eng.transmissionTemp > 130) {
          eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - 2.5 * dt);
          if (eng.transmissionHealth <= 20) {
            eng.transmissionJammed = true;
          }
        }
      } else {
        // Cool down towards ambient when engine is off
        eng.transmissionTemp += (ambientTemp - eng.transmissionTemp) * 0.02 * dt;
      }

      // Manual transmission logic
      if (eng.transmissionType === 'MANUAL') {
        eng.shiftCooldown = Math.max(0, (eng.shiftCooldown || 0) - dt);
        eng.gearGrindTimer = Math.max(0, (eng.gearGrindTimer || 0) - dt);

        if (eng.transmissionJammed) {
          if (input.shiftUp || input.shiftDown) {
            sound.playGearJammed();
            input.shiftUp = false;
            input.shiftDown = false;
          }
        } else {
          // --- REALISTIC CLUTCHLESS SHIFTING & GEAR GRINDING (Скрежет шестерен при переключении без сцепления) ---
          const isMachinery = isRoadMachinery(vehicle.type);
          // Clutch pedal pressed down, clutch assist or hydrostatic drive
          const isClutchDepressed = isMachinery || CLUTCH_ASSIST || eng.clutchPedal < 0.40;
          const shiftPauseSec = isMachinery ? 0.25 : CLUTCH_ASSIST ? CLUTCH_ASSIST_SHIFT_SEC : 0.45;
          const isVehicleMovingOrRevving = !isMachinery && (Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > GRIND_MIN_KMH || eng.engineRPM > 1200);

          // Clutch assist refuses a gear the wheels would spin past the rev limit (and reverse while rolling forward)
          const assistGuards = CLUTCH_ASSIST && !isMachinery;
          const forwardPx = vehicle.speed;
          const overRevs = (gear: number): boolean =>
            assistGuards && gear > 0 && forwardPx > getManualGearMaxSpeedPx(vehicle, eng, gear);
          const refuseShift = (_text: string): void => {
            if (eng.gearGrindTimer <= 0 && player && player.currentVehicleId === vehicle.id) {
              sound.playGearJammed();
              eng.gearGrindTimer = 2.0;
            }
          };

          if (input.shiftUp && eng.shiftCooldown <= 0) {
            const maxForwardGear = (eng.gearRatios?.length || 7) - 2;
            // From neutral at speed take the lowest gear that fits, otherwise the driver is stuck behind 1st
            let nextGear = eng.currentGear + 1;
            if (eng.currentGear === 0) {
              while (nextGear < maxForwardGear && overRevs(nextGear)) nextGear++;
            }
            if (eng.currentGear < maxForwardGear && overRevs(nextGear)) {
              refuseShift(`Слишком быстро для ${nextGear} передачи`);
            } else if (eng.currentGear < maxForwardGear) {
              // Shifting without clutch on moving vehicle causes violent gear grinding and synchro destruction!
              if (!isClutchDepressed && isVehicleMovingOrRevving && eng.currentGear !== 0) {
                sound.playGearGrind(0.75, 0.36);
                eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - 8);
                if (eng.transmissionHealth <= 20) eng.transmissionJammed = true;
                eng.gearGrindTimer = 2.0;
                // Metal sparks from bellhousing / gearbox
                const cosA = Math.cos(vehicle.angle);
                const sinA = Math.sin(vehicle.angle);
                world.particles.push({
                  x: vehicle.x - cosA * 10,
                  y: vehicle.y - sinA * 10,
                  vx: -cosA * 30 + (Math.random() * 20 - 10),
                  vy: -sinA * 30 + (Math.random() * 20 - 10),
                  radius: 2.8, color: '#f97316', alpha: 0.9, life: 0, maxLife: 0.25, type: 'spark'
                });
                eng.shiftCooldown = 0.60;
              } else {
                const fromGear = eng.currentGear;
                eng.currentGear = nextGear;
                sound.playGearShift({
                  transmissionKind: eng.transmissionKind || 'MT',
                  transmissionId: eng.transmissionId,
                  carType: vehicle.type,
                  vehicleId: vehicle.id,
                  fromGear,
                  toGear: eng.currentGear,
                  rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
                });
                eng.shiftCooldown = shiftPauseSec;
                eng.clutchAssistHolding = CLUTCH_ASSIST && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < DRIVETRAIN_STANDSTILL_KMH;
              }
            }
            input.shiftUp = false;
          }

          if (input.shiftDown && eng.shiftCooldown <= 0) {
            const lowerGear = eng.currentGear - 1;
            if (assistGuards && lowerGear === -1 && forwardPx * PX_S_TO_SPEED_KMH > REVERSE_DAMAGE_KMH) {
              refuseShift('Задняя передача включается только после остановки');
            } else if (overRevs(lowerGear)) {
              refuseShift(`Слишком быстро для ${lowerGear} передачи`);
            } else if (eng.currentGear > -1) {
              if (!isClutchDepressed && isVehicleMovingOrRevving && eng.currentGear !== 0 && eng.currentGear !== 1) {
                sound.playGearGrind(0.75, 0.36);
                eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - 8);
                if (eng.transmissionHealth <= 20) eng.transmissionJammed = true;
                eng.gearGrindTimer = 2.0;
                eng.shiftCooldown = 0.60;
              } else {
                const fromGear = eng.currentGear;
                eng.currentGear--;
                sound.playGearShift({
                  transmissionKind: eng.transmissionKind || 'MT',
                  transmissionId: eng.transmissionId,
                  carType: vehicle.type,
                  vehicleId: vehicle.id,
                  fromGear,
                  toGear: eng.currentGear,
                  rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
                });
                eng.shiftCooldown = shiftPauseSec;

                // Catastrophic downshift into reverse while moving forward at speed
                if (!isMachinery && eng.currentGear === -1 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > REVERSE_DAMAGE_KMH) {
                  const damage = Math.min(65, 20 + Math.abs(vehicle.speed) * 0.8);
                  eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - damage);
                  sound.playGearGrind(0.95, 0.44);
                  vehicle.speed *= 0.3; // sudden violent deceleration
                  if (eng.transmissionHealth <= 20) {
                    eng.transmissionJammed = true;
                  }
                }
                if (eng.currentGear === -1) eng.shiftCooldown = 0.45;
                eng.clutchAssistHolding = CLUTCH_ASSIST && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < DRIVETRAIN_STANDSTILL_KMH;
              }
            }
            input.shiftDown = false;
          }
        }

        // Full clutch model only for a car the player drives; AI and parked cars keep the simple coupling (P1-7)
        modelsClutch = !isRoadMachinery(vehicle.type) && eng.engineRunning && !eng.isDieselRunaway
          && !!(vehicle.isPlayerControlled || (player && (player.currentVehicleId === vehicle.id || player.currentVehicleId === vehicle.id)));

        // Clutch engagement for manual
        if (eng.currentGear === 0) {
          eng.clutchPedal += (0.0 - eng.clutchPedal) * Math.min(1.0, 18 * dt);
        } else if (eng.shiftCooldown > 0) {
          eng.clutchPedal += (0.0 - eng.clutchPedal) * Math.min(1.0, 12 * dt);
        } else {
          // Clutch assist lets the clutch in by engine speed while the shaft is still slower than a launching engine
          let target = 1.0;
          if (throttle >= 0.12 || Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH >= DRIVETRAIN_STANDSTILL_KMH) eng.clutchAssistHolding = false;
          if (modelsClutch && eng.clutchAssistHolding) {
            target = 0;
          } else if (modelsClutch) {
            const shaftRPM = getShaftRPM(vehicle, eng, redlineRPM);
            if (throttle >= 0.12) {
              // The assist only launches from the gears meant for it, in a higher one the clutch just comes in
              if (eng.currentGear <= getHighestLaunchGear(vehicle) && shaftRPM < eng.engineRPM - 150 && shaftRPM < idleRPM + 1500) {
                target = getLaunchEngagement(eng.engineRPM, idleRPM);
              }
            } else if (playerAutoShiftPref === 'auto' && shaftRPM < idleRPM) {
              // "КПП: Авто" also works the clutch at a stop
              target = 0;
            }
          }
          if (target < eng.clutchPedal && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < DRIVETRAIN_STANDSTILL_KMH) {
            eng.clutchPedal = target;
          } else {
            eng.clutchPedal += (target - eng.clutchPedal) * Math.min(1.0, 10 * dt);
          }
        }

        // Game setting "КПП: Авто" — manual gearbox shifts by itself for the player,
        // exactly like a proper automatic: early up, low-rpm down, with a cooldown
        if (playerAutoShiftPref === 'auto' && eng.engineRunning && eng.currentGear !== -1
            && (vehicle.isPlayerControlled || (player && (player.currentVehicleId === vehicle.id || player.currentVehicleId === vehicle.id)))) {
          const maxFwdGear = (eng.gearRatios?.length || 7) - 2;
          const autoUpRPM = idleRPM + (redlineRPM - idleRPM) * 0.92;
          const autoDownRPM = idleRPM + (redlineRPM - idleRPM) * 0.25;
          const autoT = ((eng as any)._autoShiftTimer || 0) - dt;
          if (autoT > 0) {
            (eng as any)._autoShiftTimer = autoT;
          } else if (eng.shiftCooldown <= 0 && eng.engineRPM > autoUpRPM && eng.currentGear >= 1 && eng.currentGear < maxFwdGear) {
            const fromGear = eng.currentGear;
            eng.currentGear++;
            eng.shiftCooldown = 0.24;
            (eng as any)._autoShiftTimer = 0.40;
            sound.playGearShift({
              transmissionKind: eng.transmissionKind || 'MT',
              transmissionId: eng.transmissionId,
              carType: vehicle.type,
              vehicleId: vehicle.id,
              fromGear,
              toGear: eng.currentGear,
              rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
            });
          } else if (eng.shiftCooldown <= 0 && eng.engineRPM < autoDownRPM && eng.currentGear > 1) {
            const fromGear = eng.currentGear;
            eng.currentGear--;
            eng.shiftCooldown = 0.24;
            (eng as any)._autoShiftTimer = 0.40;
            sound.playGearShift({
              transmissionKind: eng.transmissionKind || 'MT',
              transmissionId: eng.transmissionId,
              carType: vehicle.type,
              vehicleId: vehicle.id,
              fromGear,
              toGear: eng.currentGear,
              rpmRatio: Math.min(1, eng.engineRPM / Math.max(2500, redlineRPM)),
            });
          }
        }

        // --- CLUTCH THERMODYNAMICS, SLIPPING & BURNOUT (Перегрев, дым и выгорание сцепления) ---
        if (eng.engineRunning && eng.currentGear !== 0) {
          // Modelled clutches heat from the real slip below; the estimate here is for the simple coupling
          // Slipping occurs when clutch pedal is partially engaged under throttle or when clutch is worn/overheated
          const isPartialPedal = eng.clutchPedal > 0.12 && eng.clutchPedal < 0.88;
          const isHeavyLoadLaunch = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < 12 && throttle > 0.25;

          if (!modelsClutch && (isPartialPedal || isHeavyLoadLaunch) && eng.engineRPM > 1300) {
            const slipEnergy = (eng.engineRPM / redlineRPM) * throttle * (1 - Math.abs(eng.clutchPedal - 0.5) * 1.8);
            const heatInput = slipEnergy * 38.0 * dt; // Rapid temperature rise under slip
            eng.clutchTemperature = (eng.clutchTemperature || ambientTemp) + heatInput;
          }

          // Overheating effects (> 220°C): acrid white smoke & permanent lining wear (> 330°C)
          if ((eng.clutchTemperature || ambientTemp) > 220) {
            eng.clutchSmokeTimer = Math.max(0, (eng.clutchSmokeTimer || 0) - dt);

            // Emit acrid white/grey burning friction smoke from under vehicle
            if (Math.random() < 0.35) {
              const cosA = Math.cos(vehicle.angle);
              const sinA = Math.sin(vehicle.angle);
              world.particles.push({
                x: vehicle.x - cosA * 8 + (Math.random() * 6 - 3),
                y: vehicle.y - sinA * 8 + (Math.random() * 6 - 3),
                vx: -cosA * (12 + Math.random() * 8) + (Math.random() * 10 - 5),
                vy: -sinA * (12 + Math.random() * 8) + (Math.random() * 10 - 5),
                radius: 3.2 + Math.random() * 2.0,
                color: '#e2e8f0',
                alpha: 0.80,
                initialAlpha: 0.80,
                life: 0,
                maxLife: 0.65,
                type: 'engine_smoke',
                underVehicle: true
              });
            }

            if (eng.clutchSmokeTimer <= 0) {
              eng.clutchSmokeTimer = 3.5;
            }

            // Permanent lining wear when temperature exceeds 330°C
            if (eng.clutchTemperature > 330) {
              eng.clutchWear = Math.min(100, (eng.clutchWear || 0) + 8 * dt);
            }
          }
        }

        // Clutch disc cools towards ambient in any gear, in neutral and with the engine off
        const clutchCooling = ((eng.clutchTemperature || ambientTemp) - ambientTemp) * 0.08 * dt;
        eng.clutchTemperature = Math.max(ambientTemp, (eng.clutchTemperature || ambientTemp) - clutchCooling);

        // Manual stalling (only if engine is running and not in runaway)
        const isMachinery = isRoadMachinery(vehicle.type);
        // Scripted stalls of the simple coupling, a modelled clutch stalls the engine by its own rpm
        if (eng.engineRunning && !eng.isDieselRunaway && !isMachinery && !modelsClutch) {
          let hasStalled = false;
          let stallImpulse = 0;
          const isTractor = vehicle.type?.startsWith('tractor_');
          const isHeavyTruckOrBus = vehicle.type?.startsWith('truck_') || vehicle.type === 'bus'|| vehicle.type === 'bus_minibus';
          const isDieselEngine = fuel?.fuelType === 'diesel'|| isTractor || isHeavyTruckOrBus || vehicle.type === 'pickup_heavy'|| vehicle.type === 'delivery_truck'|| vehicle.type === 'van_camper';
          const isTractorOrHeavy = isDieselEngine || isTractor;
          const luggingGearThreshold = isTractorOrHeavy ? 5 : 2;

          // 1. In gear with clutch engaged, stopped or stationary without sufficient throttle
          if (eng.currentGear !== 0 && eng.clutchPedal > 0.60 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < DRIVETRAIN_STANDSTILL_KMH && throttle < 0.12) {
            hasStalled = true;
            stallImpulse = 3.8;
          }
          // 2. High gear lugging at low speed or under heavy towing load
          const isTowingHeavy = !!vehicle.trailerId;
          // For tractors, enforce very strict gear limits when towing heavy loads
          const maxAllowedGearForLowSpeed = isTowingHeavy 
            ? (isTractor ? 2 : (isHeavyTruckOrBus ? 3 : 2)) 
            : luggingGearThreshold;
          const maxLuggingKmh = isTowingHeavy ? (isTractor ? LUGGING_TOWING_TRACTOR_KMH : LUGGING_TOWING_KMH) : LUGGING_KMH;

          if (eng.currentGear > maxAllowedGearForLowSpeed && eng.clutchPedal > 0.60 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < maxLuggingKmh && (throttle < 0.20 || eng.engineRPM <= idleRPM * 0.85)) {
            hasStalled = true;
            stallImpulse = 2.4;
          }
          // 3. Hard braking to dead stop in gear with clutch engaged
          else if (eng.currentGear !== 0 && eng.clutchPedal > 0.60 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < BRAKE_STALL_KMH && brake > 0 && throttle < 0.10) {
            hasStalled = true;
            vehicle.speed = 0;
            stallImpulse = 2.0;
          }

          if (hasStalled) {
            eng.isStalled = true;
            eng.engineRunning = false;
            eng.engineStalled = true;
            eng.engineRPM = 0;
            const jerkDir = eng.currentGear === -1 ? -1 : 1;
            if (stallImpulse > 0) {
              const cosS = Math.cos(vehicle.angle);
              const sinS = Math.sin(vehicle.angle);
              const baseVx = Number.isFinite(vehicle.vx) ? vehicle.vx : cosS * vehicle.speed;
              const baseVy = Number.isFinite(vehicle.vy) ? vehicle.vy : sinS * vehicle.speed;
              vehicle.vx = baseVx + cosS * jerkDir * stallImpulse;
              vehicle.vy = baseVy + sinS * jerkDir * stallImpulse;
              vehicle.speed = vehicle.vx * cosS + vehicle.vy * sinS;
            }
            sound.playEngineStall();
          }
        }
      }

      // Calculate RPM & engine response (only if engine is running)
      if (eng.engineRunning) {
        const topGearIdx = (eng.gearRatios?.length || 7) - 1;
        const topGearRatio = Math.abs(eng.gearRatios[topGearIdx] || 0.78);
        const firstGearRatio = Math.abs(eng.gearRatios[2] || 3.5);

        // Final drive (главная пара) anchored to each vehicle class's nominal final drive
        const { accel: fdAccel, speed: fdSpeed } = getFinalDriveFactors(vehicle, eng);
        const pwCat = getVehiclePowertrainCategory(vehicle.type);

        let currentGearRatio = eng.gearRatios[eng.currentGear + 1] !== undefined ? eng.gearRatios[eng.currentGear + 1] : 0;

        // Belt CVT: one forward "gear" whose ratio varies continuously between the first and top
        // ratios, so the engine holds its target RPM while the vehicle keeps gaining speed
        const isCvt = eng.transmissionKind === 'CVT' && eng.transmissionType === 'AUTO' && !isRoadMachinery(vehicle.type);
        if (isCvt && eng.currentGear > 0) {
          const cvtThrottle = eng.isDieselRunaway ? 1.0 : throttle;
          const cvtRpmShare = 0.16 + cvtThrottle * 0.52;
          const cvtTopSpeedPx = (cfg.maxSpeed || 150) * (eng.tireTopSpeedMult ?? 1) * Math.pow(Math.max(0.5, eng.powerMult ?? 1), 0.35) * SPEED_KMH_TO_PX_S * fdSpeed;
          const wantedRatio = topGearRatio * cvtTopSpeedPx * cvtRpmShare / Math.max(1, Math.abs(vehicle.speed));
          currentGearRatio = Math.max(topGearRatio, Math.min(firstGearRatio, wantedRatio));
        }
        
        // Apply Transfer Case LOW multiplier
        if (eng.hasTransferCase && eng.transferCaseMode === 'LOW') {
          currentGearRatio *= 3.0;
        }

        const gearRatio = Math.abs(currentGearRatio);
        const v_speed = Math.abs(vehicle.speed);
        
        // Variant top-speed factors: tire speed rating + power reserve (powerPw)
        const maxSpeedPx = getVariantTopSpeedPx(vehicle, eng);
        const reverseMaxSpeedPx = (cfg.reverseMaxSpeed || 35) * SPEED_KMH_TO_PX_S;

        // Speed corresponding to redline in current gear
        const isHydroDrive = eng.transmissionKind === 'HYDRO' || isRoadMachinery(vehicle.type);
        let speedAtRedline = maxSpeedPx;
        if (isHydroDrive) {
          // Hydrostatic 2-range drive (ГСТ): catalog maxSpeed IS the transport top speed (do not slash it by passenger fdSpeed = 3.9/6.2).
          // Ratio scaling naturally sets Transport (2.0) = 100% maxSpeed, Reverse (-3.6) = ~55% maxSpeed, Working (5.2) = ~38% maxSpeed.
          if (eng.currentGear === -1) {
            const revScale = gearRatio > 0 ? Math.min(0.65, topGearRatio / gearRatio) : 0.55;
            speedAtRedline = Math.min(reverseMaxSpeedPx, maxSpeedPx * revScale);
          } else if (eng.currentGear > 0 && gearRatio > 0) {
            speedAtRedline = maxSpeedPx * (topGearRatio / Math.max(0.2, gearRatio));
          }
        } else if (eng.currentGear === -1) {
          speedAtRedline = reverseMaxSpeedPx;
        } else if (eng.currentGear > 0 && gearRatio > 0) {
          speedAtRedline = maxSpeedPx * (topGearRatio / Math.max(0.2, gearRatio)) * fdSpeed;
        }

        // Mechanical top speed allowable in current gear with over-rev margin before rev limiter cutoff
        // (the manual clutch assist uses the same margin through getManualGearMaxSpeedPx)
        const gearMaxSpeedPx = speedAtRedline * (isHydroDrive ? 1.02 : 1.08);

        const wheelDrivenRPM = idleRPM + (v_speed / Math.max(1, speedAtRedline)) * (redlineRPM - idleRPM);

        // Determine engine rise/decay speeds based on vehicle flywheel inertia
        let rpmRiseRate = 13.0;
        let rpmDecayRate = 9.5;
        const isTractor = vehicle.type.startsWith('tractor_');
        const isHeavyTruckOrBus = vehicle.type.startsWith('truck_') || vehicle.type === 'bus'|| vehicle.type === 'bus_minibus';
        const isDieselEngine = fuel?.fuelType === 'diesel'|| isTractor || isHeavyTruckOrBus || vehicle.type === 'pickup_heavy'|| vehicle.type === 'delivery_truck'|| vehicle.type === 'van_camper';

        const hasVariantRpmResp = eng.rpmResponseMult !== undefined && eng.rpmResponseMult !== 1.0;
        if (isTractor) {
          // Heavy flywheel on MTZ tractor (avoid double-slowdown when diesel variant rpmResponseMult is present)
          rpmRiseRate = hasVariantRpmResp ? 8.5 : 4.2;
          rpmDecayRate = hasVariantRpmResp ? 6.5 : 3.5;
        } else if (isHeavyTruckOrBus) {
          rpmRiseRate = hasVariantRpmResp ? 10.5 : 5.5;
          rpmDecayRate = hasVariantRpmResp ? 8.0 : 4.5;
        } else if (vehicle.type === 'supercar'|| vehicle.type === 'sports'|| vehicle.type === 'moto_sport') {
          rpmRiseRate = 22.0;
          rpmDecayRate = 16.0;
        }

        // Powertrain variant response: flywheel inertia / sport cams / ECU map
        if (hasVariantRpmResp) {
          const resp = eng.rpmResponseMult!;
          rpmRiseRate *= resp;
          rpmDecayRate *= Math.max(0.45, 0.9 + (resp - 1.0) * 0.55);
        }

        // Full throttle (100%) allows RPM to reach into redline zone (up to 45% between redline & maxRPM)
        const effectiveThrottle = eng.isDieselRunaway ? 1.0 : throttle;
        // A diesel governor cuts fuel at the rated speed, a petrol engine can be revved into the red zone
        const maxThrottleRPM = isDieselEngine ? redlineRPM : redlineRPM + (maxRPM - redlineRPM) * 0.45;
        const isMachineryVeh = isRoadMachinery(vehicle.type);
        let freeRevRPM = isMachineryVeh
          ? idleRPM + effectiveThrottle * (1650 - idleRPM)
          : idleRPM + effectiveThrottle * (maxThrottleRPM - idleRPM);
        if (eng.isDieselRunaway) {
          freeRevRPM = maxRPM * 1.05;
        }

        // Stalling runaway engine by heavy braking in gear
        if (eng.isDieselRunaway && eng.currentGear !== 0 && brake > 0.70 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < RUNAWAY_BRAKE_STALL_KMH) {
          if (eng.transmissionType !== 'AUTO') {
            eng.isDieselRunaway = false;
            eng.engineRunning = false;
            eng.engineRPM = 0;
            eng.isStalled = true;
            sound.playEngineStall();
          }
        }

        if (modelsClutch && eng.currentGear !== 0) {
          // Clutch assist lifts the throttle while the pedal is down for a shift, so the engine does not flare
          const shifting = (eng.shiftCooldown || 0) > 0;
          const step = stepClutch({
            engineRPM: eng.engineRPM,
            shaftRPM: getShaftRPM(vehicle, eng, redlineRPM),
            idleRPM,
            freeRevLimitRPM: maxThrottleRPM,
            throttle: shifting ? 0 : effectiveThrottle,
            engagement: eng.clutchPedal,
            capacity: getClutchCapacity(eng.clutchTemperature || ambientTemp, eng.clutchWear || 0),
            responseRate: rpmRiseRate,
            dt,
          });
          eng.engineRPM = step.engineRPM;
          clutchTorque = step.torque;
          eng.clutchTemperature = (eng.clutchTemperature || ambientTemp) + getSlipHeat(step.torque, step.slipRPM, redlineRPM, dt);
          if (eng.engineRPM < idleRPM * STALL_RPM_SHARE && eng.clutchPedal > 0.3 && !shifting) {
            const lugging = eng.currentGear > getHighestLaunchGear(vehicle);
            eng.isStalled = true;
            eng.engineStalled = true;
            eng.engineRunning = false;
            eng.engineRPM = 0;
            const cosS = Math.cos(vehicle.angle);
            const sinS = Math.sin(vehicle.angle);
            const jerkDir = eng.currentGear === -1 ? -1 : 1;
            const jerkMag = lugging ? 2.4 : 3.8;
            const baseVx = Number.isFinite(vehicle.vx) ? vehicle.vx : cosS * vehicle.speed;
            const baseVy = Number.isFinite(vehicle.vy) ? vehicle.vy : sinS * vehicle.speed;
            vehicle.vx = baseVx + cosS * jerkDir * jerkMag;
            vehicle.vy = baseVy + sinS * jerkDir * jerkMag;
            vehicle.speed = vehicle.vx * cosS + vehicle.vy * sinS;
            sound.playEngineStall();
          }
        } else if (eng.currentGear !== 0 && eng.hasTorqueConverter && eng.transmissionType === 'AUTO' && !isMachineryVeh && !eng.isDieselRunaway
            && !!(vehicle.isPlayerControlled || (player && (player.currentVehicleId === vehicle.id || player.currentVehicleId === vehicle.id)))) {
          const step = stepConverter({
            engineRPM: eng.engineRPM,
            shaftRPM: getShaftRPM(vehicle, eng, redlineRPM),
            idleRPM,
            freeRevLimitRPM: maxThrottleRPM,
            throttle: effectiveThrottle,
            // Lock-up in the upper gears once rolling
            lockedUp: eng.currentGear >= 3 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > 50,
            responseRate: rpmRiseRate,
            dt,
          });
          eng.engineRPM = step.engineRPM;
          clutchTorque = step.torque;
        } else if (eng.currentGear !== 0 && (!eng.autoGearMode || eng.autoGearMode !== 'P')) {
          let coupledRPM = wheelDrivenRPM;
          if (isMachineryVeh) {
            // Industrial hydrostatic diesel governor: RPM is governed smoothly around 1400-1650 RPM under load
            const governedRPM = idleRPM + (1600 - idleRPM) * Math.min(1.0, Math.max(0.15, effectiveThrottle * 1.05));
            coupledRPM = governedRPM;
          } else if (eng.transmissionKind === 'CVT' && eng.transmissionType === 'AUTO') {
            // Belt CVT: the variable ratio above already keeps wheelDrivenRPM in the power band;
            // past the ratio limits the engine simply follows the wheels
            coupledRPM = Math.max(wheelDrivenRPM, idleRPM + 120);
          } else if (eng.transmissionType === 'AUTO') {
            const launchRPM = idleRPM + effectiveThrottle * (maxThrottleRPM - idleRPM) * 0.32;
            coupledRPM = Math.max(launchRPM, wheelDrivenRPM);
          } else {
            // Manual: at launch, allow clutch slip when throttle is actively pressed
            if (v_speed * PX_S_TO_SPEED_KMH < (isHeavyTruckOrBus ? 3.2 : 4.3) && effectiveThrottle >= 0.10) {
              const launchRPM = idleRPM + effectiveThrottle * (maxThrottleRPM - idleRPM) * 0.30;
              coupledRPM = Math.max(launchRPM, wheelDrivenRPM);
            } else {
              coupledRPM = wheelDrivenRPM;
            }
          }
          if (eng.isDieselRunaway) {
            // Runaway oil combustion drives crankshaft forcefully. Engine stays high (~70%+ redline) while pulling vehicle
            const runawayGearMinRPM = redlineRPM * 0.72;
            coupledRPM = Math.max(coupledRPM, runawayGearMinRPM);
          }
          const targetRPM = freeRevRPM * (1 - eng.clutchPedal) + coupledRPM * eng.clutchPedal;
          const lerpRate = targetRPM > eng.engineRPM ? rpmRiseRate : rpmDecayRate;
          eng.engineRPM += (targetRPM - eng.engineRPM) * Math.min(1.0, lerpRate * dt);
        } else if (modelsClutch) {
          // Neutral: the engine speed comes from its own torque against friction (roadmap P1-5)
          eng.engineRPM = stepFreeEngine(eng.engineRPM, idleRPM, maxThrottleRPM, effectiveThrottle, rpmRiseRate, dt);
        } else {
          // Neutral or Park: free revving with flywheel inertia
          const lerpRate = (effectiveThrottle > 0.05 || eng.isDieselRunaway) ? rpmRiseRate : rpmDecayRate;
          eng.engineRPM += (freeRevRPM - eng.engineRPM) * Math.min(1.0, lerpRate * dt);
        }
        const minAllowableRPM = (eng.transmissionType === 'MANUAL'&& eng.currentGear !== 0) ? 0 : (idleRPM - 50);
        eng.engineRPM = Math.max(minAllowableRPM, Math.min(maxRPM * (eng.isDieselRunaway ? 1.08 : 1.0), eng.engineRPM));
        
        // Dynamic torque curve: diesels deliver broad low-end torque; petrol peaks at mid-range
        const normRPM = Math.max(0, Math.min(1.15, (eng.engineRPM - idleRPM) / Math.max(1, redlineRPM - idleRPM)));
        T_factor = eng.isDieselRunaway
          ? 1.25
          : (isDieselEngine
              ? (0.86 + 0.14 * Math.sin(Math.pow(Math.min(1.0, normRPM), 0.7) * Math.PI))
              : (0.75 + 0.25 * Math.sin(Math.min(1.0, normRPM) * Math.PI)));
        
        // Apply Chip Tuning torque boost (+15% torque) — only for legacy non-variant vehicles
        if (vehicle.hasChiptuning && eng.chipLevel === undefined) {
          T_factor *= 1.15;
        }

        // --- Powertrain variant: engine & firmware base torque ---
        if (eng.powerMult !== undefined) {
          T_factor *= eng.powerMult;
        }

        // --- Turbocharger / supercharger boost dynamics (spool-up & lag, scaled by turbo & intercooler health) ---
        if (eng.turboSpec && eng.turboSpec.boostMax > 0) {
          const spec = eng.turboSpec;
          const turboHp = Math.max(0, Math.min(1, (eng.turboHealth ?? 100) / 100));
          const icHp = Math.max(0, Math.min(1, (eng.intercoolerHealth ?? 100) / 100));
          const loadThrottle = eng.isDieselRunaway ? 1.0 : effectiveThrottle;
          // Clamp spool threshold into the engine's actual RPM band so low-RPM diesels (2200–2600 redline)
          // always build boost cleanly even on saved vehicles with legacy turbo specs
          const rpmSpan = Math.max(600, redlineRPM - idleRPM);
          const effectiveSpoolRPM = Math.min(spec.spoolRPM, idleRPM + rpmSpan * 0.38);
          const spoolBand = Math.max(350, Math.min(spec.spoolRPM * 0.55, rpmSpan * 0.42));
          const rpmReady = Math.min(1.0, Math.max(0, (eng.engineRPM - effectiveSpoolRPM) / spoolBand));
          const boostCap = spec.boostMax * turboHp * (0.28 + 0.72 * icHp);
          const boostTarget = loadThrottle > 0.05 && turboHp > 0.12 ? boostCap * rpmReady : 0;
          const prevBoost = eng.turboBoost ?? 0;
          eng.turboBoost = Math.max(0, prevBoost + (boostTarget - prevBoost) * Math.min(1.0, spec.lagRate * dt));
          // Forced induction multiplies available torque (+ extra heat load)
          T_factor *= 1 + eng.turboBoost;
          if (turboHp < 0.25) {
            T_factor *= 0.80; // Shattered/seized turbine chokes intake flow
          }
          if (icHp < 0.45 && loadThrottle > 0.4) {
            eng.temperature = Math.min(145, (eng.temperature ?? 85) + 1.4 * dt);
          }
          if (eng.turboBoost > 0.02) {
            eng.temperature = Math.min(145, (eng.temperature ?? 85) + eng.turboBoost * (spec.isSupercharged ? 1.5 : 3.0) * dt);
          }
        }

        // --- Soft-body engine-bay auxiliary module penalties ---
        if (eng.airIntakeDamaged) {
          T_factor *= 0.84;
        }
        if (eng.ecuDamaged) {
          T_factor *= 0.76;
          if (effectiveThrottle > 0.5 && Math.random() < 0.12 * dt) {
            eng.engineKnocking = true;
          }
        }

        // --- Firmware knock risk at high sustained load (маловатый октан + агрессивные углы) ---
        if ((eng.knockRisk ?? 0) > 0 && effectiveThrottle > 0.5 && eng.engineRPM > idleRPM + (redlineRPM - idleRPM) * 0.7
            && Math.random() < (eng.knockRisk ?? 0) * 0.5 * dt) {
          eng.engineKnocking = true;
          T_factor *= 0.85;
        }

        if (normRPM > 1.0 && !eng.isDieselRunaway) {
          T_factor *= Math.max(0.1, 1.0 - (normRPM - 1.0) * 2.5);
        }

        // Rev Limiter / Governor & Exhaust Particles
        if (eng.engineRPM >= redlineRPM) {
          const prevTimer = eng.revLimiterTimer || 0;
          eng.revLimiterTimer = prevTimer + dt;

          if (isDieselEngine) {
            // --- DIESEL GOVERNOR & DIESEL SOOT SMOKE (ТНВД) ---
            // Diesel mechanical governor smoothly trims fuel delivery without popping backfires or sparks
            const overRevRatio = Math.min(1.0, (eng.engineRPM - redlineRPM) / Math.max(1, maxRPM - redlineRPM));
            T_factor *= Math.max(0.15, 1.0 - overRevRatio * 0.85);

            // Authentic black diesel soot smoke puffs on diesel governor limit
            if (Math.random() < 0.22) {
              const isTr = vehicle.type.startsWith('tractor_') || (vehicle.type as string) === 'tractor' || vehicle.type === 'excavator_ek12';
              const govAngle = vehicle.type === 'excavator_ek12' ? (vehicle.angle + (vehicle.exTurretAngle ?? 0)) : vehicle.angle;
              const cosA = Math.cos(govAngle);
              const sinA = Math.sin(govAngle);
              const exhaustAnchor = getVehicleAnchor(vehicle, 'exhaust');
              world.particles.push({
                x: exhaustAnchor.x,
                y: exhaustAnchor.y,
                vx: -cosA * (isTr ? (10 + Math.random() * 8) : (22 + Math.random() * 14)) + (Math.random() * 8 - 4),
                vy: -sinA * (isTr ? (10 + Math.random() * 8) : (22 + Math.random() * 14)) + (Math.random() * 8 - 4) - (isTr ? 26 : 0),
                radius: 2.8 + Math.random() * 1.6,
                color: Math.random() < 0.75 ? '#0f172a': '#1e293b',
                alpha: 0.88,
                initialAlpha: 0.88,
                life: 0,
                maxLife: 0.85 + Math.random() * 0.35,
                type: 'exhaust',
                underVehicle: !isTr
              });
            }
          } else {
            // --- GASOLINE ELECTRONIC REV LIMITER (ОТСЕЧКА С ИСКРАМИ) ---
            const cutCycle = (eng.revLimiterTimer * 18) % 1.0;

            // A healthy engine survives the limiter for minutes: slow wear, coolant damage comes from the thermal model
            if (eng.revLimiterTimer > LIMITER_WEAR_AFTER_SEC) {
              eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - LIMITER_WEAR_PER_SEC * dt);
              if (Math.random() < 0.3) {
                world.particles.push({
                  x: vehicle.x, y: vehicle.y,
                  vx: -Math.cos(vehicle.angle) * 20 + (Math.random() * 10 - 5),
                  vy: -Math.sin(vehicle.angle) * 20 + (Math.random() * 10 - 5),
                  radius: 3.5, color: '#94a3b8', alpha: 0.7, life: 0, maxLife: 0.4, type: 'engine_smoke'});
              }
            }

            if (cutCycle > 0.5) {
              T_factor *= 0.2;
              eng.engineRPM -= 1200 * dt;
              if (Math.random() < 0.22) {
                const cosA = Math.cos(vehicle.angle);
                const sinA = Math.sin(vehicle.angle);
                const exhaustAnchor = getVehicleAnchor(vehicle, 'exhaust');
                world.particles.push({
                  x: exhaustAnchor.x,
                  y: exhaustAnchor.y,
                  vx: -cosA * 55 + (Math.random() * 24 - 12),
                  vy: -sinA * 55 + (Math.random() * 24 - 12),
                  radius: 2.5 + Math.random() * 1.5,
                  color: '#f97316',
                  alpha: 0.95,
                  life: 0,
                  maxLife: 0.12,
                  type: 'spark'});
              }
            }
          }
        } else {
          eng.revLimiterTimer = 0;
        }

        // Cold engine viscous resistance (thick cold oil reduces available torque by ~12% until warmed up to 60°C)
        if ((eng.temperature ?? 85) < 60) {
          const warmupRatio = Math.max(0, Math.min(1.0, ((eng.temperature ?? 20) - 20) / 40));
          T_factor *= (0.88 + 0.12 * warmupRatio);
        }
        
        // Gear acceleration multiplier: wheel thrust scales proportionally with gear ratio vs 1st gear
        gearAccelMult = 1.0;
        if (isHydroDrive) {
          if (eng.currentGear === -1) {
            // Hydrostatic reverse (З): controlled maneuvering thrust, gentler than transport & working
            gearAccelMult = 0.95;
          } else if (eng.currentGear === 1) {
            // Hydrostatic working range (Р): maximum digging/blade/climbing torque at low speed
            gearAccelMult = 1.65;
          } else {
            // Hydrostatic transport range (Т): strong, responsive road travel acceleration
            gearAccelMult = 1.30;
          }
        } else if (eng.currentGear === -1) {
          // Reverse gear: High torque reduction for climbing/pulling out of mud
          gearAccelMult = 1.45;
        } else if (eng.currentGear === 1 && !isCvt) {
          // 1st gear: Maximum low-end launch & climbing torque
          gearAccelMult = 1.65;
        } else if ((eng.currentGear > 1 || isCvt) && firstGearRatio > 0) {
          // A very short 1st (8 and 10 speed automatics) must not make every other gear count as weak
          const thrustBaseRatio = eng.hasTorqueConverter ? Math.min(firstGearRatio, 3.2) : firstGearRatio;
          const ratioFraction = Math.min(1.0, Math.max(0.12, gearRatio / thrustBaseRatio));
          // Smooth mechanical ratio scaling without abrupt 1st->2nd torque cliff
          gearAccelMult = 0.52 + 0.98 * Math.pow(ratioFraction, 0.78);
        }

        // Transfer case / Tractor range low-gear reduction (пониженная передача)
        if (eng.hasTransferCase && eng.transferCaseMode === 'LOW') {
          gearAccelMult *= 2.5; // 2.5x torque multiplier in LOW range!
        }
        if (eng.tractorRange === 1) {
          gearAccelMult *= 2.8; // 2.8x torque multiplier in Tractor Low Range!
        }

        // Final drive torque scaling (short pair = more wheel thrust, long pair = less)
        // A converter automatic pairs its long final drive with short gears, so the penalty is capped there
        gearAccelMult *= eng.hasTorqueConverter ? Math.max(0.95, fdAccel) : fdAccel;

        // Fuel System Consequences
        let fuelFactor = eng.fuelInjectorPumpDamaged ? 0.72 : 1.0;
        if (eng.fuelInjectorPumpDamaged && Math.random() < 0.08 * dt) {
          eng.engineKnocking = true;
        }
        if (fuel && vehicle.requiredFuel) {
          // 1. Wrong fuel
          if (vehicle.requiredFuel !== 'diesel'&& fuel.fuelType === 'diesel') {
            eng.engineKnocking = true;
            fuelFactor = 0.0;
            if (!eng.isStalled && Math.random() < 0.02) {
              eng.isStalled = true;
              eng.engineRunning = false;
            }
            if (Math.random() < 0.3) {
              world.particles.push({
                x: vehicle.x, y: vehicle.y, vx: -Math.cos(vehicle.angle)*20, vy: -Math.sin(vehicle.angle)*20,
                radius: 4, color: '#e2e8f0', alpha: 0.8, life: 0, maxLife: 0.5, type: 'engine_smoke'});
            }
          }
          // 2. Sub-Octane Fuel (generalized: engine/firmware minimum octane requirement)
          const reqOctane = (eng.minOctaneRequirement !== undefined)
            ? eng.minOctaneRequirement
            : ((vehicle.requiredFuel as string) === 'ai98' ? 98
              : (vehicle.requiredFuel as string) === 'ai100' ? 100
              : vehicle.requiredFuel === 'ai95' ? 95
              : vehicle.requiredFuel === 'ai92' ? 92 : 0);
          const tankOctane = fuel.octaneNumber;
          if (reqOctane > 0 && tankOctane > 0 && tankOctane < reqOctane) {
            const octaneDeficit = Math.min(8, reqOctane - tankOctane);
            fuelFactor *= Math.max(0.45, 1.0 - octaneDeficit * 0.06);
            const knockChance = (0.02 + 0.05 * (eng.knockRisk ?? 0.15)) * dt;
            if (throttle > 0.7 && Math.random() < knockChance) {
              eng.temperature += 4 + octaneDeficit;
              eng.engineKnocking = true;
              vehicle.speed *= 0.965;
              sound.playEngineKnock(eng.engineRPM);
            }
          }
          // 3. Low Quality
          if (fuel.fuelQuality < 65) {
            if (Math.random() < 0.1) fuelFactor = 0;
            if (Math.random() < 0.05) {
              const isTopBadFuel = vehicle.type.startsWith('tractor_') || (vehicle.type as string) === 'tractor' || vehicle.type === 'excavator_ek12';
              const badExh = isTopBadFuel ? getVehicleAnchor(vehicle, 'exhaust') : { x: vehicle.x, y: vehicle.y };
              world.particles.push({
                x: badExh.x, y: badExh.y,
                vx: -Math.cos(vehicle.angle) * (isTopBadFuel ? 8 : 20),
                vy: -Math.sin(vehicle.angle) * (isTopBadFuel ? 8 : 20) - (isTopBadFuel ? 20 : 0),
                radius: 3, color: '#111827', alpha: 0.8, life: 0, maxLife: 0.3, type: 'exhaust',
                underVehicle: !isTopBadFuel});
            }
          }
        }
        
        const isParkedMode = eng.transmissionType === 'AUTO'&& eng.autoGearMode === 'P';
        const isNeutralMode = (eng.transmissionType === 'AUTO'&& eng.autoGearMode === 'N') || eng.currentGear === 0;

        // Calculate Engine Compression Braking & Over-Rev Retardation Force
        let engineBrakeFactor = 0;
        if (eng.clutchPedal > 0.3 && eng.currentGear !== 0 && !isNeutralMode && !isParkedMode) {
          // 1. Standard throttle-off engine compression braking
          if (throttle === 0 && eng.engineRPM > idleRPM + 300) {
            engineBrakeFactor = (gearRatio / Math.max(1, firstGearRatio)) * (eng.engineRPM / redlineRPM) * 16.0 * eng.clutchPedal;
          }

          // 2. Downshift / Over-rev braking (Money shift / Downshifting at excessively high speed)
          if (v_speed > gearMaxSpeedPx && !isRoadMachinery(vehicle.type)) {
            const overSpeedRatio = (v_speed - gearMaxSpeedPx) / gearMaxSpeedPx;
            const overRevBrake = (35.0 + overSpeedRatio * 75.0) * (gearRatio / Math.max(1, firstGearRatio)) * eng.clutchPedal;
            engineBrakeFactor = Math.max(engineBrakeFactor, overRevBrake);

            // Transmission synchro & gear damage during over-rev
            if (overSpeedRatio > 0.20) {
              eng.transmissionHealth = Math.max(0, (eng.transmissionHealth ?? 100) - overSpeedRatio * 25 * dt);
              if (eng.transmissionHealth <= 20) eng.transmissionJammed = true;
            }

            // Severe Money Shift: Catastrophic engine mechanical over-rev
            if (overSpeedRatio > 0.35) {
              eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - overSpeedRatio * 45 * dt);
              eng.temperature = Math.min(130, (eng.temperature ?? 85) + overSpeedRatio * 12 * dt);
              if (eng.engineHealth <= 0) {
                eng.isSeized = true;
                eng.engineRunning = false;
                eng.engineRPM = 0;
              }
              if (Math.random() < 0.2 * dt) {
                sound.playGearGrind(1.0, 0.45);
              }
            }
          }
        }

        let driveAccel = 0;
        if (!isParkedMode && !isNeutralMode) {
          let effectiveThrottle = eng.isDieselRunaway ? 1.0 : throttle;
          // Automatic transmission creep in D/R: только если машина уже катится.
          // Крол с полного нуля давал «стоящие» машины, которые сами уезжали
          // и дёргались на месте.
          if (eng.transmissionType === 'AUTO'&& brake === 0 && throttle === 0 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > AUTO_COAST_MIN_KMH && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH < 5.8) {
            effectiveThrottle = 0.16;
          }
          if (eng.isDieselRunaway) {
            effectiveThrottle = 1.0;
          }

          // A modelled converter also pulls with the throttle closed (creep)
          if (effectiveThrottle > 0 || (clutchTorque ?? 0) > 0) {
            // Engine power drops off smoothly as vehicle approaches top speed for current gear
            // (fade only in the final ~5% of the gear's speed range, so usable speed stays close to redline)
            const headroom = Math.max(6, gearMaxSpeedPx * 0.045);
            const speedCapFactor = Math.max(0, Math.min(1.0, (gearMaxSpeedPx - v_speed) / headroom));
            
            // Clutch Grip factor: pedal engagement + thermal fade + permanent lining wear
            let clutchGrip = Math.max(0.4, eng.clutchPedal);
            if (clutchTorque !== null) {
              // The modelled torque already includes throttle, pedal, fade and wear; only fluid fade is left
              clutchGrip = eng.transmissionType === 'AUTO' && (eng.transmissionTemp || 20) > 130
                ? Math.max(0.2, 1.0 - ((eng.transmissionTemp || 20) - 130) / 50)
                : 1.0;
            } else if (eng.transmissionType === 'MANUAL') {
              const clutchTemp = eng.clutchTemperature || 20;
              const clutchFade = clutchTemp > 220 ? Math.max(0.15, 1.0 - (clutchTemp - 220) / 180) : 1.0;
              const wearFactor = Math.max(0.0, 1.0 - (eng.clutchWear || 0) / 100);
              clutchGrip *= clutchFade * wearFactor;
            } else if (eng.transmissionType === 'AUTO') {
              // ATF fluid boiling / overheating torque converter slip (> 130°C)
              const atfTemp = eng.transmissionTemp || 20;
              if (atfTemp > 130) {
                const atfSlip = Math.max(0.2, 1.0 - (atfTemp - 130) / 50);
                clutchGrip *= atfSlip;
              }
            }

            // Real mass-to-power scaling: bare frames accelerate crisply while heavy superstructures & full tanks feel heavier
            const resolvedTruckForMass = resolveVehicleTruckFrameAndBody(vehicle);
            const ownFluidVol = vehicle.fluidTank ? (vehicle.fluidTank.currentVolume ?? vehicle.fluidTank.currentAmount ?? 0) : 0;
            const ownFluidPayloadKg = ownFluidVol * 0.45;
            const curOwnMass = Math.max(300, (cfg.mass || 1400) + (vehicle.massBonusKg || 0) + ownFluidPayloadKg);
            let refOwnMass: number;
            if (resolvedTruckForMass) {
              const plat = resolvedTruckForMass.platform;
              const isGazellePlat = plat === 'gazelle_old' || plat === 'gazelle_business';
              const nomPwMass = isGazellePlat ? 260 : 1150;
              const nomBodyMass = isGazellePlat ? 450 : (plat === 'kamaz' ? 1500 : (plat === 'gaz53' ? 850 : 1100));
              refOwnMass = (cfg.mass || 4000) + nomPwMass + nomBodyMass;
            } else {
              const nomPwMass = (pwCat === 'truck' || pwCat === 'heavy' || pwCat === 'bus')
                ? 1050
                : (pwCat === 'tractor' ? 850 : (pwCat === 'moto' || pwCat === 'moped') ? 55 : 200);
              refOwnMass = (cfg.mass || 1400) + nomPwMass;
            }
            const chassisMassFactor = Math.max(0.60, Math.min(1.38, refOwnMass / curOwnMass));

            const speedScaleFactor = SPEED_KMH_TO_PX_S / 2.7778; // 1.6
            const driveTorque = clutchTorque !== null ? Math.max(0, clutchTorque) * clutchGrip : effectiveThrottle * clutchGrip;
            driveAccel = (cfg.acceleration || 30) * speedScaleFactor * gearAccelMult * T_factor * fuelFactor * driveTorque * speedCapFactor * (eng.transmissionEfficiency ?? 0.97) * chassisMassFactor;
            if ((eng.torqueCutSec || 0) > 0) driveAccel = 0;
          }
        }
        
        // Determine propulsion direction
        const isReverseMode = eng.currentGear === -1 || (eng.transmissionType === 'AUTO'&& eng.autoGearMode === 'R');
        if (isReverseMode && !isParkedMode) {
          engineAccel = -driveAccel;
          vehicle.isReversing = true;
        } else if (!isReverseMode && !isParkedMode && !isNeutralMode && eng.currentGear > 0) {
          engineAccel = driveAccel;
          vehicle.isReversing = false;
        } else {
          engineAccel = 0;
          vehicle.isReversing = false;
        }

        // Apply engine compression and downshift braking
        if (engineBrakeFactor > 0 && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > ENGINE_BRAKE_MIN_KMH) {
          engineAccel -= Math.sign(vehicle.speed) * engineBrakeFactor;
        }
      } else {
        // Engine Off Coasting (RPM decays to 0)
        if (eng.engineRPM > 0) {
          eng.engineRPM -= 800 * dt;
          eng.engineRPM = Math.max(0, eng.engineRPM);
        }
        // Engine-off in-gear mechanical compression drag (holding car on slope or coasting)
        const inGear = eng.currentGear !== 0 && (!eng.autoGearMode || (eng.autoGearMode !== 'N' && eng.autoGearMode !== 'P'));
        const clutchEngaged = (eng.clutchPedal ?? 1.0) > 0.45;
        if (inGear && clutchEngaged && Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH > ENGINE_OFF_DRAG_MIN_KMH) {
          const compBrake = 180.0 * (SPEED_KMH_TO_PX_S / 2.7778) * (eng.clutchPedal ?? 1.0);
          engineAccel -= Math.sign(vehicle.speed) * compBrake;
        }
      }

      // Reverse effects follow the selector, but only with a live engine
      vehicle.isReversing = isVehicleReverseGearActive(vehicle);
    }
    
    // Braking & Rolling Resistance logic
    const speedScaleFactor = SPEED_KMH_TO_PX_S / 2.7778; // 1.6

    // Physical ground surface check under front and rear axles
    const wheelBaseForSurf = cfg.length * 0.70;
    const rearAxleDistForSurf = cfg.length * 0.35;
    const currentAngleForSurf = vehicle.angle;
    const headingCosForSurf = Math.cos(currentAngleForSurf);
    const headingSinForSurf = Math.sin(currentAngleForSurf);

    const rearXForSurf = vehicle.x - headingCosForSurf * rearAxleDistForSurf;
    const rearYForSurf = vehicle.y - headingSinForSurf * rearAxleDistForSurf;
    const frontXForSurf = rearXForSurf + headingCosForSurf * wheelBaseForSurf;
    const frontYForSurf = rearYForSurf + headingSinForSurf * wheelBaseForSurf;

    const frontSurf = getSurfaceTypeAt(world, frontXForSurf, frontYForSurf);
    const rearSurf = getSurfaceTypeAt(world, rearXForSurf, rearYForSurf);
    
    // Sluggish engine performance due to trailer mass
    let massRatio = 1.0;
    let extraDrag = ((frontSurf.extraDrag + rearSurf.extraDrag) / 2.0) * speedScaleFactor * 0.45;

    const curCal = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
    const curAtmo = calculateClimateAtmosphere(
      curCal,
      world.weather || 'clear',
      world.previousWeather,
      typeof world.weatherTransition === 'number' ? world.weatherTransition : 1.0
    );
    const isFreezingAtStart = curAtmo.isFreezing || curAtmo.surfaceTemp <= 0;
    const startWeatherWeights = getEffectiveWeatherWeights(world, isFreezingAtStart);
    const isWetSoilOrRain = startWeatherWeights.soilMoisture > 0.28 || startWeatherWeights.rain > 0.10 || startWeatherWeights.slushLevel > 0.15;
    const isStormWeather = world.weather === 'storm' || world.weather === 'blizzard' || startWeatherWeights.soilMoisture > 0.78;
    const isSnowyOffroad = startWeatherWeights.snowCover > 0.18 || startWeatherWeights.snow > 0.15;

    const isOffroaderVeh = ['offroad_hardcore', 'suv', 'suv_luxury', 'suv_classic_box', 'pickup', 'pickup_heavy', 'tractor_mtz82', 'tractor_mtz80', 'tractor_mtz80_old'].includes(cfg.type);
    const isLowClearanceVeh = ['supercar', 'sports', 'coupe_gt', 'hatch_hot', 'micro_car', 'retro_bubble', 'sedan_compact', 'moto_sport'].includes(cfg.type);
    const clearanceFactor = isOffroaderVeh ? 0.50 : (isLowClearanceVeh ? 1.85 : 1.0);

    const frontOffroad = getSurfaceOffroadProps(frontSurf.type, isWetSoilOrRain, isStormWeather, isSnowyOffroad);
    const rearOffroad = getSurfaceOffroadProps(rearSurf.type, isWetSoilOrRain, isStormWeather, isSnowyOffroad);

    // Wet washed-out offroad terrain adds heavy rolling resistance scaled continuously by soilMoisture / snowCover
    const mudScale = isSnowyOffroad ? Math.max(0.35, startWeatherWeights.snowCover) : (isWetSoilOrRain ? Math.max(0.35, startWeatherWeights.soilMoisture) : 1.0);
    const wetOffroadDrag = ((frontOffroad.wetExtraDrag + rearOffroad.wetExtraDrag) / 2.0) * mudScale * clearanceFactor * speedScaleFactor;
    extraDrag += wetOffroadDrag;

    if (vehicle.trailerId) {
      const trailer = world.vehicles.find(v => v.id === vehicle.trailerId);
      if (trailer) {
        const trailerCfg = CAR_CONFIGS[trailer.type] || CAR_CONFIGS.sedan;
        const vehMass = cfg.mass || 1500;
        let trailMass = trailerCfg.mass || 1000;
        // Include liquid payload (water tank, fuel tanker) mass (1 Liter = 1 kg)
        if (trailer.fluidTank) {
          const liquidKg = trailer.fluidTank.currentVolume ?? trailer.fluidTank.currentAmount ?? 0;
          trailMass += liquidKg;
        }
        if ((trailer as any).cargoMass) {
          trailMass += (trailer as any).cargoMass;
        }
        massRatio = vehMass / (vehMass + trailMass);
        
        // Scale down positive or negative drivetrain acceleration by mass ratio
        engineAccel *= massRatio;

        // If trailer parking brake is engaged, apply massive dragging force!
        if (trailer.trailerParkingBrakeEngaged !== false) {
          extraDrag += 180 * speedScaleFactor;
        }
      }
    }

    // Tow rope attached vehicle mass, inertia and dragging resistance
    if (world.towingRopes && world.towingRopes.length > 0) {
      for (const rope of world.towingRopes) {
        let isThisVehicleTowing = false;
        let towedVehId = '';
        if (rope.vehicleAId === vehicle.id && !rope.isFrontA) {
          isThisVehicleTowing = true;
          towedVehId = rope.vehicleBId;
        } else if (rope.vehicleBId === vehicle.id && !rope.isFrontB) {
          isThisVehicleTowing = true;
          towedVehId = rope.vehicleAId;
        }

        if (isThisVehicleTowing && towedVehId) {
          const towedVeh = world.vehicles.find(v => v.id === towedVehId);
          if (towedVeh) {
            const towedCfg = CAR_CONFIGS[towedVeh.type] || CAR_CONFIGS.sedan;
            const vehMass = cfg.mass || 1500;
            let towedMass = towedCfg.mass || 1400;
            if (towedVeh.fluidTank) {
              towedMass += (towedVeh.fluidTank.currentVolume ?? towedVeh.fluidTank.currentAmount ?? 0);
            }
            if ((towedVeh as any).cargoMass) {
              towedMass += (towedVeh as any).cargoMass;
            }

            // Only apply mass ratio drag when rope is taut or actively pulling
            if (rope.isTaut) {
              const towMassRatio = vehMass / (vehMass + towedMass);
              massRatio *= towMassRatio;
              engineAccel *= towMassRatio;

              // Check towed vehicle braking / handbrake resistance
              const isTowedHandbraking = (towedVeh as any).isHandbraking || (towedVeh as any).handbrakeActive || towedVeh.isParked;
              if (isTowedHandbraking) {
                extraDrag += 170 * speedScaleFactor;
              }

              // Engine compression drag if towed in gear with engine stopped & clutch engaged
              const towedEng = towedVeh.engineState;
              if (towedEng && !towedEng.engineRunning && towedEng.currentGear !== 0 && (towedEng.clutchPedal ?? 1) > 0.5) {
                extraDrag += 105 * speedScaleFactor;
              }

              // Damaged/blown tires on towed vehicle
              const tDmg = towedVeh.damage as any;
              if (tDmg?.wheelPopFL || tDmg?.wheelPopFR || tDmg?.wheelPopRL || tDmg?.wheelPopRR || tDmg?.flatTireFL || tDmg?.flatTireFR) {
                extraDrag += 65 * speedScaleFactor;
              }
            }
          }
        }
      }
    }

    // 1 g at the world's drawing scale: cars and roads are 10 px per metre while the speedometer
    // runs 16 px/s per m/s. 250 makes turn radius and braking distance true to what is on screen.
    const g_acc = 250.0;
    const preGroundSpeed = Math.hypot(
      Number.isFinite(vehicle.vx) ? vehicle.vx : Math.cos(vehicle.angle) * (vehicle.speed || 0),
      Number.isFinite(vehicle.vy) ? vehicle.vy : Math.sin(vehicle.angle) * (vehicle.speed || 0)
    );
    let serviceBrakeForceTotal = 0;
    let serviceBrakeHasTrailerSplit = false;
    let auxDragAccel = 0;

    if (brake > 0) {
      vehicle.brakeLightsOn = true;
      const avgBrake = isTractor ? (brakeLeftVal + brakeRightVal) / 2 : brake;
      let brakeAccelDemandLocal = (cfg.brakingForce || 220) * speedScaleFactor * avgBrake;

      // Surface adhesion and weather grip limit calculation (driven by actual persistent wetness/snow/ice)
      const centerSurf = getSurfaceTypeAt(world, vehicle.x, vehicle.y);
      const isFreezingAtBrake = curAtmo.isFreezing || curAtmo.surfaceTemp <= 0;
      const localWeatherWeights = getEffectiveWeatherWeights(world, isFreezingAtBrake);
      let localWeatherGrip = localWeatherWeights.effectiveGrip;
      const isRoadBrake = centerSurf.type === 'asphalt' || centerSurf.type === 'concrete';
      if (!isRoadBrake && localWeatherWeights.snowCover > 0.25) {
        localWeatherGrip = Math.min(localWeatherGrip, 1.0 - Math.min(0.64, localWeatherWeights.snowCover * 0.72));
      }

      const surfaceAdhesion = localWeatherGrip * centerSurf.grip * (cfg.grip || 1.0);
      const maxAdhesionDecel = g_acc * surfaceAdhesion;

      // Modern passenger vehicles (2005+) and sports/luxury models carry ABS; classic/utility/tractors lock up
      const cfgYear = (cfg as { year?: number }).year ?? 2000;
      const isTractorOrOldUtil = isTractor || isRoadMachinery(vehicle.type) || cfg.type.includes('retro') || cfg.type.includes('classic') || cfg.type === 'moped_soviet';
      const hasABS = !isTractorOrOldUtil && (
        cfgYear >= 2005 ||
        ['supercar', 'sports', 'coupe_gt', 'sedan', 'sedan_luxury', 'suv_luxury', 'crossover_compact', 'wagon_modern', 'sedan_polo'].includes(cfg.type)
      );

      if (brakeAccelDemandLocal > maxAdhesionDecel * 1.02 && preGroundSpeed > 2.0) {
        if (hasABS) {
          vehicle.isBrakeLocked = false;
          vehicle.absActive = true;
          brakeAccelDemandLocal = maxAdhesionDecel * 0.96;
        } else {
          // Classic hydraulic brakes without ABS lock the wheels ("юз")
          vehicle.isBrakeLocked = true;
          vehicle.absActive = false;
          brakeAccelDemandLocal = maxAdhesionDecel * 0.82;
        }
      } else {
        vehicle.isBrakeLocked = false;
        vehicle.absActive = false;
      }

      serviceBrakeForceTotal = brakeAccelDemandLocal * Math.max(300, ((cfg.mass || 1400) + (vehicle.massBonusKg || 0)) * massRatio);

      if (vehicle.trailerId) {
        const trailer = world.vehicles.find(v => v.id === vehicle.trailerId);
        if (trailer) {
          const trailerCfg = CAR_CONFIGS[trailer.type] || CAR_CONFIGS.sedan;
          const hasBrakes = trailer.type === 'trailer_flatbed_2axle' || trailer.type.startsWith('trailer_semi');
          const isBrakesConnected = trailer.trailerBrakesConnected;
          serviceBrakeHasTrailerSplit = true;
          const baseMass = Math.max(300, ((cfg.mass || 1400) + (vehicle.massBonusKg || 0)) * massRatio);
          if (hasBrakes && isBrakesConnected) {
            const trailBrakeForce = trailerCfg.brakingForce || 140;
            serviceBrakeForceTotal = ((cfg.brakingForce || 220) + trailBrakeForce) * speedScaleFactor * avgBrake * massRatio * baseMass;
          } else {
            serviceBrakeForceTotal = (cfg.brakingForce || 220) * speedScaleFactor * avgBrake * massRatio * baseMass;
          }
        }
      }
      // Keep engineAccel strictly separate from service brake force so braking distributes 60/40 across both axles
    } else {
      vehicle.isBrakeLocked = false;
      vehicle.absActive = false;
      vehicle.brakeLightsOn = isHandbraking;
      // Cold gear oil / ATF viscosity drag (< 15°C) + offroad/towing extraDrag.
      // Scaled with speed so cold winter oil or soft dirt never pins a car dead at 0 km/h.
      const tireRollingMult = eng?.tireRollingMult ?? 1.0;

      const transTemp = eng?.transmissionTemp ?? 20;
      if (transTemp < 15) {
        const coldViscousDrag = Math.min(4.5, (15 - transTemp) * 0.14);
        auxDragAccel += coldViscousDrag;
      }

      if (extraDrag > 0) {
        auxDragAccel += extraDrag * (0.55 + 0.45 * tireRollingMult);
      }
    }

    if (isHandbraking) {
      vehicle.brakeLightsOn = true;
    }

    const prevHandbrakeAudio = _handbrakeAudioState.get(vehicle) ?? false;
    if (Boolean(isHandbraking) !== prevHandbrakeAudio) {
      _handbrakeAudioState.set(vehicle, Boolean(isHandbraking));
      if (isHandbraking) sound.playHandbrakePull(vehicle.type, vehicle.id);
      else sound.playHandbrakeRelease(vehicle.type, vehicle.id);
    }

    // Horn
    if (input.hornH) {
      if (!vehicle.isHonking) {
        vehicle.isHonking = true;
        sound.playHorn(vehicle.type, undefined, undefined, vehicle.id);
      }
      sound.holdHorn(vehicle.id);
      vehicle.hornEffectTimer = 0.2;
    } else {
      if (vehicle.isHonking) {
        vehicle.isHonking = false;
        sound.stopHorn(false, vehicle.id);
      }
    }

    // Slope calculation for physical rigid-body gravity forces (applied in chassis force summation)
    const slope = getTerrainSlope(vehicle.x, vehicle.y);

    const pwTopSpeedMultClamp = (eng?.tireTopSpeedMult ?? 1) * Math.pow(Math.max(0.5, eng?.powerMult ?? 1), 0.35);
    const maxSpeedPx = cfg.maxSpeed * pwTopSpeedMultClamp * SPEED_KMH_TO_PX_S;
    const reverseMaxSpeedPx = cfg.reverseMaxSpeed * SPEED_KMH_TO_PX_S;

    // Gentle propulsion cutoff at top speed (does not wipe lateral momentum or collision speed)
    const preLongSpeed = (Number.isFinite(vehicle.vx) ? vehicle.vx : Math.cos(vehicle.angle) * (vehicle.speed || 0)) * Math.cos(vehicle.angle)
      + (Number.isFinite(vehicle.vy) ? vehicle.vy : Math.sin(vehicle.angle) * (vehicle.speed || 0)) * Math.sin(vehicle.angle);
    if (preLongSpeed >= maxSpeedPx && engineAccel > 0) engineAccel = 0;
    if (preLongSpeed <= -reverseMaxSpeedPx && engineAccel < 0) engineAccel = 0;

    // A converter in D or R creeps off the standstill, unless a brake holds the car
    const isCreeping = eng?.transmissionType === 'AUTO' && (clutchTorque ?? 0) > 0 && !input.backward && !isHandbraking;

    // --- FIRST-PRINCIPLES 4-WHEEL DYNAMICS & PACEJKA BRUSH TIRE SIMULATION ---
    const { rearAxleDist: geomRearAxleDist, wheelBase: geomWheelBase } = getVehicleAxleGeometry(vehicle);
    const wheelBase = Math.max(16, geomWheelBase);
    const isSoloMoto = cfg.type.startsWith('moto_') || cfg.type === 'moped_soviet';
    const halfTrack = isSoloMoto ? 0 : Math.max(3.5, (cfg.width || 20) * 0.42);
    const trackWidth = halfTrack * 2;
    const baseTireWidth = (cfg.width || 20) * 0.16 + 2.0;

    const isArticulated = vehicle.type === 'roller_heavy_tandem' || 
                          vehicle.type === 'roller_compact_sidewalk' || 
                          vehicle.type === 'roller_pneumatic';

    // Mass properties & Moments of Inertia (includes powertrain variant hard-parts mass)
    const totalMass = Math.max(300, ((cfg.mass || 1400) + (vehicle.massBonusKg || 0)) * massRatio);
    const fallbackIz = (totalMass / 12) * ((cfg.length || 45) ** 2 + (cfg.width || 20) ** 2) * 1.15;
    // Инерция берётся из реальной массы узлов сетки (включая ступицы колёс),
    // а не из прямоугольника. Так кузов с тяжёлым двигателем спереди и
    // облегчённой кормой поворачивается иначе, чем однородная плита.
    const nbSystem = vehicle.damage?.nodeBeam;
    const nodeInertia = nbSystem?.nodeInertia;
    const nodeMass = nbSystem?.totalNodeMass;
    const inertiaScale = nodeMass && nodeMass > 1 ? totalMass / nodeMass : 1;
    let Iz = fallbackIz;
    if (typeof nodeInertia === 'number' && Number.isFinite(nodeInertia) && nodeInertia > 1e-3) {
      const candidate = nodeInertia * inertiaScale * 1.05;
      // Защита от вырожденной/повреждённой сетки: инерция не должна уходить
      // на порядки от физически разумного прямоугольника.
      if (candidate > fallbackIz * 0.45 && candidate < fallbackIz * 2.2) {
        Iz = candidate;
      }
    }

    // Center of gravity distances to axles (52% front, 48% rear)
    const Lf = wheelBase * 0.52;
    const Lr = wheelBase * 0.48;

    // Current vehicle orientation and velocity vectors
    const curAngle = vehicle.angle;
    // cosA/sinA/vLong/vLat are refreshed on every tire sub-step (see TIRE SUB-STEPPING below)
    let cosA = Math.cos(curAngle);
    let sinA = Math.sin(curAngle);

    // Physical continuous velocities in world space (preserving ballistic momentum & collision impulses)
    let curVx = Number.isFinite(vehicle.vx) ? vehicle.vx : cosA * (vehicle.speed || 0);
    let curVy = Number.isFinite(vehicle.vy) ? vehicle.vy : sinA * (vehicle.speed || 0);
    let curYaw = Number.isFinite(vehicle.angularVelocity) ? vehicle.angularVelocity : 0;

    // Body coordinate velocities: vLong (+ forward, - reverse), vLat (+ right, - left)
    let vLong = curVx * cosA + curVy * sinA;
    let vLat = -curVx * sinA + curVy * cosA;

    // --- 1. DYNAMIC 3D WEIGHT TRANSFER (NORMAL LOAD Fz ON 4 WHEELS, CONSERVING TOTAL LOAD) ---
    const tireRt = getVehicleTireRuntime(vehicle);
    let hCg = 5.5; // effective center of gravity height in pixels
    if (['supercar', 'sports', 'coupe_gt', 'hatch_hot'].includes(cfg.type)) hCg = 4.2;
    else if (cfg.type.startsWith('truck_') || cfg.type === 'bus' || cfg.type === 'pickup_heavy' || cfg.type === 'delivery_truck') hCg = 10.5;
    else if (cfg.type.startsWith('tractor_') || ['suv', 'suv_luxury', 'offroad_hardcore', 'suv_classic_box', 'van', 'van_camper', 'van_cargo_old', 'gazelle_old', 'gazelle_business', 'bus_minibus'].includes(cfg.type)) hCg = 7.8;

    // Speed-dependent aerodynamic downforce on performance cars
    let downforceCoeff = 0;
    if (cfg.type === 'supercar') downforceCoeff = 0.000048;
    else if (cfg.type === 'sports') downforceCoeff = 0.000030;
    else if (cfg.type === 'coupe_gt' || cfg.type === 'hatch_hot' || cfg.type === 'moto_sport') downforceCoeff = 0.000018;
    const vFwdAero = Math.max(0, vLong);
    const totalDownforce = downforceCoeff * vFwdAero * vFwdAero * totalMass;

    const Fz_total = totalMass * g_acc + totalDownforce;
    const Fz_f_axle0 = totalMass * g_acc * (Lr / wheelBase) + totalDownforce * 0.40;
    const Fz_r_axle0 = totalMass * g_acc * (Lf / wheelBase) + totalDownforce * 0.60;

    // Use real achieved tire acceleration from the previous step (clamped to physical limits)
    // so ice/snow never cause phantom nose-dive and pure lateral slides still transfer weight.
    const aLongEst = Math.max(-g_acc * 2.0, Math.min(g_acc * 2.0, tireRt.aLongActual));
    const aLatEst = Math.max(-g_acc * 2.0, Math.min(g_acc * 2.0, tireRt.aLatActual));

    const maxLongTransfer = Math.min(Fz_f_axle0, Fz_r_axle0) * 0.72;
    const dFz_long = Math.max(-maxLongTransfer, Math.min(maxLongTransfer, totalMass * aLongEst * (hCg / wheelBase)));
    const Fz_f_axle = Fz_f_axle0 - dFz_long;
    const Fz_r_axle = Fz_r_axle0 + dFz_long;
    const Fz_f0 = Fz_f_axle * 0.5;
    const Fz_r0 = Fz_r_axle * 0.5;

    const rawLatF = isSoloMoto ? 0 : totalMass * aLatEst * (hCg / Math.max(8, trackWidth)) * (Lr / wheelBase);
    const rawLatR = isSoloMoto ? 0 : totalMass * aLatEst * (hCg / Math.max(8, trackWidth)) * (Lf / wheelBase);
    // Cap lateral transfer to 44% of each axle load so inside wheel stays >= 6% and total axle load stays exact
    const dFz_lat_f = Math.max(-Fz_f0 * 0.88, Math.min(Fz_f0 * 0.88, rawLatF));
    const dFz_lat_r = Math.max(-Fz_r0 * 0.88, Math.min(Fz_r0 * 0.88, rawLatR));

    const Fz_FL = Fz_f0 - dFz_lat_f;
    const Fz_FR = Fz_f0 + dFz_lat_f;
    const Fz_RL = Fz_r0 - dFz_lat_r;
    const Fz_RR = Fz_r0 + dFz_lat_r;
    // Reference nominal per-wheel load for tire load sensitivity
    const Fz_nom_wheel = Math.max(100, Fz_total * 0.25);

    // --- 2. 4-WHEEL CONTACT PATCH WORLD COORDINATES ---
    const tFLX = vehicle.x + cosA * Lf - sinA * (-halfTrack);
    const tFLY = vehicle.y + sinA * Lf + cosA * (-halfTrack);
    const tFRX = isSoloMoto ? (vehicle.x + cosA * Lf) : (vehicle.x + cosA * Lf - sinA * halfTrack);
    const tFRY = isSoloMoto ? (vehicle.y + sinA * Lf) : (vehicle.y + sinA * Lf + cosA * halfTrack);

    const tRLX = vehicle.x - cosA * Lr - sinA * (-halfTrack);
    const tRLY = vehicle.y - sinA * Lr + cosA * (-halfTrack);
    const tRRX = isSoloMoto ? (vehicle.x - cosA * Lr) : (vehicle.x - cosA * Lr - sinA * halfTrack);
    const tRRY = isSoloMoto ? (vehicle.y - sinA * Lr) : (vehicle.y - sinA * Lr + cosA * halfTrack);

    // Surface & Weather grip calculations (using real persistent hydrology, snowpack, slush & gradual ice)
    const isFreezing = curAtmo.isFreezing || curAtmo.surfaceTemp <= 0;
    const weatherWeights = getEffectiveWeatherWeights(world, isFreezing);
    const freezeProg = weatherWeights.iceFreezeProgress;
    let weatherGrip = weatherWeights.effectiveGrip;
    let isWetSurface = weatherWeights.isWetSurface;
    let isSnowySurface = weatherWeights.roadSnowCover > 0.14 || weatherWeights.slushLevel > 0.15 || weatherWeights.snow > 0.1;
    let isIcySurface = weatherWeights.roadIceLevel > 0.22;
    let wheelOnIcePatch = false;

    const isOffroadWet = weatherWeights.soilMoisture > 0.28 || weatherWeights.rain > 0.10 || weatherWeights.slushLevel > 0.15;
    const isOffroadSnowy = weatherWeights.snowCover > 0.18 || weatherWeights.snow > 0.15;

    // Sample terrain surface and blade-cleared snow lanes under EACH individual wheel
    const surfFL = getSurfaceTypeAt(world, tFLX, tFLY);
    const surfFR = getSurfaceTypeAt(world, tFRX, tFRY);
    const surfRL = getSurfaceTypeAt(world, tRLX, tRLY);
    const surfRR = getSurfaceTypeAt(world, tRRX, tRRY);

    const clearFracFL = getBladeSnowClearAt(world, tFLX, tFLY);
    const clearFracFR = isSoloMoto ? clearFracFL : getBladeSnowClearAt(world, tFRX, tFRY);
    const clearFracRL = getBladeSnowClearAt(world, tRLX, tRLY);
    const clearFracRR = isSoloMoto ? clearFracRL : getBladeSnowClearAt(world, tRRX, tRRY);

    const offroadFL = getSurfaceOffroadProps(surfFL.type, isOffroadWet, isStormWeather, clearFracFL > 0.65 ? false : isOffroadSnowy);
    const offroadFR = getSurfaceOffroadProps(surfFR.type, isOffroadWet, isStormWeather, clearFracFR > 0.65 ? false : isOffroadSnowy);
    const offroadRL = getSurfaceOffroadProps(surfRL.type, isOffroadWet, isStormWeather, clearFracRL > 0.65 ? false : isOffroadSnowy);
    const offroadRR = getSurfaceOffroadProps(surfRR.type, isOffroadWet, isStormWeather, clearFracRR > 0.65 ? false : isOffroadSnowy);

    // Heavy mass load damping for commercial vehicles cutting through fluid films
    const heavyMassLoadDamping = Math.min(0.68, Math.max(0, (totalMass - 1500) / 22000));

    let stainFL = 1.0;
    let stainFR = 1.0;
    let stainRL = 1.0;
    let stainRR = 1.0;

    if (world.stains && world.stains.length > 0) {
      for (let i = 0; i < world.stains.length; i++) {
        const st = world.stains[i];
        if (st.type === 'snow_footprint') continue;
        const rSt = st.radius || 15;
        let baseGripReduction = 0.35;
        if (st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'fuel' || st.type === 'diesel' || st.type === 'brake_fluid') baseGripReduction = 0.28;
        else if (st.type === 'coolant' || st.type === 'detergent') baseGripReduction = 0.36;
        else if (st.type === 'water' || st.type === 'wine' || st.type === 'beer' || st.type === 'milk' || st.type === 'coffee_tea' || st.type === 'juice_sauce' || st.type === 'sewage') baseGripReduction = 0.52 - freezeProg * 0.40;
        else if (st.type === 'alcohol' || st.type === 'washer_fluid') baseGripReduction = 0.54;
        else if (st.type === 'sand') baseGripReduction = 0.65;

        const effectiveGrip = baseGripReduction + (1.0 - baseGripReduction) * heavyMassLoadDamping;
        const isFreezableAqueous = st.type === 'water' || st.type === 'wine' || st.type === 'beer' || st.type === 'milk' || st.type === 'coffee_tea' || st.type === 'sewage';

        if (Math.hypot(tFLX - st.x, tFLY - st.y) < rSt + 6) { stainFL = Math.min(stainFL, effectiveGrip); if (isFreezableAqueous) { if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; } }
        if (Math.hypot(tFRX - st.x, tFRY - st.y) < rSt + 6) { stainFR = Math.min(stainFR, effectiveGrip); if (isFreezableAqueous) { if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; } }
        if (Math.hypot(tRLX - st.x, tRLY - st.y) < rSt + 6) { stainRL = Math.min(stainRL, effectiveGrip); if (isFreezableAqueous) { if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; } }
        if (Math.hypot(tRRX - st.x, tRRY - st.y) < rSt + 6) { stainRR = Math.min(stainRR, effectiveGrip); if (isFreezableAqueous) { if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; } }
      }
    }

    if (world.puddles && world.puddles.length > 0) {
      for (let i = 0; i < world.puddles.length; i++) {
        const pud = world.puddles[i];
        const rPud = Math.max(pud.radiusX, pud.radiusY);
        const liquidPudGrip = isWetSurface ? 0.58 : 0.66;
        // Smooth transition from wet puddle grip -> brittle ice crust -> solid sheet ice (0.12)
        const pudGripBase = liquidPudGrip * (1 - freezeProg) + 0.12 * freezeProg;
        const effectivePudGrip = pudGripBase + (1.0 - pudGripBase) * heavyMassLoadDamping;

        if (Math.hypot(tFLX - pud.x, tFLY - pud.y) < rPud + 4) { stainFL = Math.min(stainFL, effectivePudGrip); if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; }
        if (Math.hypot(tFRX - pud.x, tFRY - pud.y) < rPud + 4) { stainFR = Math.min(stainFR, effectivePudGrip); if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; }
        if (Math.hypot(tRLX - pud.x, tRLY - pud.y) < rPud + 4) { stainRL = Math.min(stainRL, effectivePudGrip); if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; }
        if (Math.hypot(tRRX - pud.x, tRRY - pud.y) < rPud + 4) { stainRR = Math.min(stainRR, effectivePudGrip); if (freezeProg > 0.35) { isIcySurface = true; wheelOnIcePatch = true; } else isWetSurface = true; }
      }
    }

    // Tire puncture and flat tire damage penalty
    const dmg = vehicle.damage as any;
    const tireDmgFL = (dmg?.flatTireFL || dmg?.wheelPopFL) ? 0.35 : 1.0;
    const tireDmgFR = (dmg?.flatTireFR || dmg?.wheelPopFR) ? 0.35 : 1.0;
    const tireDmgRL = (dmg?.flatTireRL || dmg?.wheelPopRL) ? 0.35 : 1.0;
    const tireDmgRR = (dmg?.flatTireRR || dmg?.wheelPopRR) ? 0.35 : 1.0;

    // Combined coefficient of friction (mu) for each individual wheel contact patch
    // Powertrain variant tire set: grip in dry / wet / ice conditions (studded advantage on ice)
    const tireSetGripMult = eng?.tireGripMult ?? 1.0;
    const tireSetWetMult = eng?.tireWetGripMult ?? 1.0;
    const tireSetIceMult = eng?.tireIceGripMult ?? 1.0;
    const clearedRoadGrip = Math.max(weatherGrip, isWetSurface ? 0.78 : 0.94);
    const effClearFL = Math.min(1, Math.max(0, (clearFracFL - 0.12) / 0.80));
    const effClearFR = Math.min(1, Math.max(0, (clearFracFR - 0.12) / 0.80));
    const effClearRL = Math.min(1, Math.max(0, (clearFracRL - 0.12) / 0.80));
    const effClearRR = Math.min(1, Math.max(0, (clearFracRR - 0.12) / 0.80));
    const roadGripFL = weatherGrip + (clearedRoadGrip - weatherGrip) * effClearFL;
    const roadGripFR = weatherGrip + (clearedRoadGrip - weatherGrip) * effClearFR;
    const roadGripRL = weatherGrip + (clearedRoadGrip - weatherGrip) * effClearRL;
    const roadGripRR = weatherGrip + (clearedRoadGrip - weatherGrip) * effClearRR;
    let muFL = roadGripFL * stainFL * surfFL.grip * offroadFL.wetGripMult * tireDmgFL;
    let muFR = roadGripFR * stainFR * surfFR.grip * offroadFR.wetGripMult * tireDmgFR;
    let muRL = roadGripRL * stainRL * surfRL.grip * offroadRL.wetGripMult * tireDmgRL;
    let muRR = roadGripRR * stainRR * surfRR.grip * offroadRR.wetGripMult * tireDmgRR;
    if (tireSetGripMult !== 1.0) {
      muFL *= tireSetGripMult; muFR *= tireSetGripMult; muRL *= tireSetGripMult; muRR *= tireSetGripMult;
    }
    if (isWetSurface && tireSetWetMult !== 1.0) {
      muFL *= tireSetWetMult; muFR *= tireSetWetMult; muRL *= tireSetWetMult; muRR *= tireSetWetMult;
    }
    if (isIcySurface && tireSetIceMult !== 1.0) {
      const iceSeverity = wheelOnIcePatch
        ? 1.0
        : Math.min(1.0, Math.max(0, weatherWeights.roadIceLevel));
      const appliedIceMult = 1.0 + (tireSetIceMult - 1.0) * iceSeverity;
      muFL *= appliedIceMult; muFR *= appliedIceMult; muRL *= appliedIceMult; muRR *= appliedIceMult;
    }

    if (vehicle.isHeavySuspended) {
      muFL *= 1.10; muFR *= 1.10; muRL *= 1.10; muRR *= 1.10;
    }

    // Apply rear/front suspension damage to individual wheel lateral/overall grip (ignore negligible wear < 5%)
    const suspDmgFL = Math.min(1.0, Math.max(0.0, Number(dmg?.frontLeftSuspensionDamage) || 0));
    const suspDmgFR = Math.min(1.0, Math.max(0.0, Number(dmg?.frontRightSuspensionDamage) || 0));
    const suspDmgRL = Math.min(1.0, Math.max(0.0, Number(dmg?.rearLeftSuspensionDamage) || 0));
    const suspDmgRR = Math.min(1.0, Math.max(0.0, Number(dmg?.rearRightSuspensionDamage) || 0));
    if (suspDmgFL > 0.05) muFL *= (1.0 - suspDmgFL * 0.35);
    if (suspDmgFR > 0.05) muFR *= (1.0 - suspDmgFR * 0.35);
    if (suspDmgRL > 0.05) muRL *= (1.0 - suspDmgRL * 0.45);
    if (suspDmgRR > 0.05) muRR *= (1.0 - suspDmgRR * 0.45);

    // Differential lock states
    const dlState = vehicle.diffLock;
    const isRearLocked = !!dlState?.rear;
    const isFrontLocked = !!dlState?.front;
    const isCenterLocked = !!dlState?.center;
    const driveType = getVehicleDriveType(vehicle.type);

    // --- 3. POWERTRAIN DRIVE & BRAKE DISTRIBUTION ON 4 WHEELS ---
    const totalPropulsionForce = engineAccel * totalMass;
    let fDriveFL = 0, fDriveFR = 0, fDriveRL = 0, fDriveRR = 0;

    if (driveType === 'RWD') {
      const halfDrive = totalPropulsionForce * 0.5;
      const isPerformanceRwd = ['sports', 'supercar', 'muscle', 'muscle_classic', 'coupe_gt', 'hatch_hot'].includes(cfg.type);

      if (isRearLocked || isSoloMoto) {
        fDriveRL = halfDrive;
        fDriveRR = halfDrive;
      } else if (isPerformanceRwd) {
        // Limited-Slip Differential (LSD / 1.5-way clutch pack / viscous differential):
        // Under acceleration, clutch pack locks the two axle shafts together (locking coefficient 0.75).
        // Prevents open-diff single-wheel torque evaporation and ensures both rear wheels
        // spin up together under full throttle for controllable power oversteer.
        const lsdLockCoeff = 0.75;
        const maxTracRL = muRL * Fz_RL * (cfg.grip || 1.0);
        const maxTracRR = muRR * Fz_RR * (cfg.grip || 1.0);
        const totalAxleTraction = maxTracRL + maxTracRR;

        if (Math.abs(totalPropulsionForce) > totalAxleTraction) {
          // Engine exceeds combined axle grip: both wheels break into power wheelspin
          fDriveRL = halfDrive;
          fDriveRR = halfDrive;
        } else {
          // Distribute with LSD torque bias ratio (TBR ~ 3:1)
          const diffTrac = maxTracRR - maxTracRL;
          fDriveRL = halfDrive - diffTrac * lsdLockCoeff * 0.5;
          fDriveRR = halfDrive + diffTrac * lsdLockCoeff * 0.5;
        }
      } else {
        // Open differential: cap torque just under the weaker wheel so winter snow/dirt doesn't
        // automatically force both wheels into wheelspin and wipe out lateral stability.
        const maxTracRL = muRL * Fz_RL * (cfg.grip || 1.0);
        const maxTracRR = muRR * Fz_RR * (cfg.grip || 1.0);
        const minTrac = Math.min(maxTracRL, maxTracRR) * 0.98;
        if (Math.abs(halfDrive) > minTrac) {
          fDriveRL = Math.sign(halfDrive) * minTrac;
          fDriveRR = Math.sign(halfDrive) * minTrac;
        } else {
          fDriveRL = halfDrive;
          fDriveRR = halfDrive;
        }
      }
    } else if (driveType === 'FWD') {
      const halfDrive = totalPropulsionForce * 0.5;
      if (isFrontLocked || isSoloMoto) {
        fDriveFL = halfDrive;
        fDriveFR = halfDrive;
      } else {
        const maxTracFL = muFL * Fz_FL * (cfg.grip || 1.0);
        const maxTracFR = muFR * Fz_FR * (cfg.grip || 1.0);
        const minTrac = Math.min(maxTracFL, maxTracFR) * 0.98;
        if (Math.abs(halfDrive) > minTrac) {
          fDriveFL = Math.sign(halfDrive) * minTrac;
          fDriveFR = Math.sign(halfDrive) * minTrac;
        } else {
          fDriveFL = halfDrive;
          fDriveFR = halfDrive;
        }
      }
    } else {
      // AWD / 4WD
      const qDrive = totalPropulsionForce * 0.25;
      fDriveFL = qDrive; fDriveFR = qDrive; fDriveRL = qDrive; fDriveRR = qDrive;
    }

    // Brake force distribution (Standard: 60% front, 40% rear; MTZ tractor: split left/right)
    // Properly scaled in Force units (mass * decel) instead of dividing by 1400.
    let fBrakeFL = serviceBrakeForceTotal * 0.30;
    let fBrakeFR = serviceBrakeForceTotal * 0.30;
    let fBrakeRL = serviceBrakeForceTotal * 0.20;
    let fBrakeRR = serviceBrakeForceTotal * 0.20;

    if (isTractor && !latchEnabled && !serviceBrakeHasTrailerSplit) {
      const tractorBrakeF = (cfg.brakingForce || 220) * speedScaleFactor * totalMass * 0.5;
      fBrakeFL = (brakeLeftVal || 0) * tractorBrakeF;
      fBrakeRL = (brakeLeftVal || 0) * tractorBrakeF;
      fBrakeFR = (brakeRightVal || 0) * tractorBrakeF;
      fBrakeRR = (brakeRightVal || 0) * tractorBrakeF;
    }

    // Handbrake: applies strictly to rear wheels (RL, RR) in proper Force units
    const isHandbrakePulled = !!isHandbraking;
    const handbrakeBrakeF = isHandbrakePulled ? (cfg.brakingForce || 220) * speedScaleFactor * totalMass * 0.95 : 0;
    fBrakeRL += handbrakeBrakeF * 0.5;
    fBrakeRR += handbrakeBrakeF * 0.5;

    // --- 4. INDIVIDUAL WHEEL BRUSH TIRE SIMULATION ---
    const steerAngle = vehicle.steerAngle || 0;
    const cosSteer = Math.cos(steerAngle);
    const sinSteer = Math.sin(steerAngle);

    // Tire kinetic grip ratio derived from vehicle config driftGrip (0.22..0.995 -> realistic 0.67..0.86)
    const cfgDriftGrip = Math.max(0, Math.min(1, cfg.driftGrip ?? 0.40));
    const kineticPeakRatio = 0.62 + cfgDriftGrip * 0.24;

    // Traction control and stability control: cars built since 2014. Older cars, classics,
    // motorcycles, tractors and road machinery have neither.
    const buildYear = (cfg as { year?: number }).year ?? 0;
    const hasStabilityAids = buildYear >= 2014 && !isTractor && !isSoloMoto && !isRoadMachinery(vehicle.type)
      && !/classic|retro|old|moto|moped|trailer/.test(vehicle.type);

    const ESC_MIN_SPEED_PX_S = 10 * SPEED_KMH_TO_PX_S; // real systems sleep at walking pace
    const ESC_SKID_DEADBAND = 0.15;   // rad/s of mismatch left to the driver in a skid
    const ESC_WIDE_DEADBAND = 0.3;    // the same when the car runs wide
    const ESC_SIDESLIP_FREE = 0.12;   // rad of rear axle slip, ordinary cornering
    const ESC_SIDESLIP_GAIN = 10.0;   // 1/s, how fast it wants the nose back
    const ESC_YAW_GAIN = 20.0;        // 1/s, yaw acceleration asked per rad/s of mismatch
    const ESC_PRESSURE_RATE = 20.0;   // 1/s, about 0.05 s to build brake pressure
    const ESC_GRIP_SHARE = 0.85;      // share of the tyre limit taken as an achievable turn
    const ESC_SKID_BRAKE_SHARE = 0.75; // of the wheel's grip, so the wheel never locks
    const ESC_WIDE_BRAKE_SHARE = 0.3;
    const escMu = Math.max(0.05, (muFL + muFR + muRL + muRR) * 0.25) * (cfg.grip || 1.0);

    const computeWheelForce = (
      xb: number, yb: number,
      isFront: boolean, isLeft: boolean,
      Fz: number, mu: number,
      fDrive: number, fBrake: number,
      stepDt: number
    ): WheelState => {
      // Linear hub velocity in body coordinates (V + omega x r)
      const vHubX = vLong - curYaw * yb;
      const vHubY = vLat + curYaw * xb;

      // Transform into wheel rolling direction
      let vTireLong = vHubX;
      let vTireLat = vHubY;

      if (isFront && !isArticulated) {
        vTireLong = vHubX * cosSteer + vHubY * sinSteer;
        vTireLat = -vHubX * sinSteer + vHubY * cosSteer;
      }

      // Tire load sensitivity: heavily loaded outside tires produce slightly less grip per Newton
      const loadRatio = Fz / Fz_nom_wheel;
      const loadSensitivity = Math.max(0.78, Math.min(1.08, 1.0 - 0.14 * (loadRatio - 1.0)));

      // Max friction capacity (Kamm friction circle radius)
      const baseGrip = cfg.grip || 1.0;
      const Fmax = Math.max(10.0, mu * Fz * baseGrip * loadSensitivity);

      // Check for locked wheel state (handbrake on rear or locked brakes without ABS)
      const isWheelLocked = (isHandbrakePulled && !isFront) || (vehicle.isBrakeLocked && fBrake > 0);
      const wheelKey = isFront ? (isLeft ? 'FL' : 'FR') : (isLeft ? 'RL' : 'RR');
      const lockBlendKey = wheelKey === 'FL' ? 'lockBlendFL' : wheelKey === 'FR' ? 'lockBlendFR' : wheelKey === 'RL' ? 'lockBlendRL' : 'lockBlendRR';
      const spinDerateKey = wheelKey === 'FL' ? 'spinDerateFL' : wheelKey === 'FR' ? 'spinDerateFR' : wheelKey === 'RL' ? 'spinDerateRL' : 'spinDerateRR';
      const omegaKey = wheelKey === 'FL' ? 'omegaFL' : wheelKey === 'FR' ? 'omegaFR' : wheelKey === 'RL' ? 'omegaRL' : 'omegaRR';

      let fx = 0;
      let fy = 0;
      let isSlipping = false;
      let slipRatio = 0;
      let slipAngle = 0;

      const vFwd = Math.abs(vTireLong);
      const alphaPeak = isFront ? 0.16 : 0.14;
      const contactSpeed = Math.hypot(vTireLong, vTireLat);
      const lockLatMult = isHandbrakePulled && !isFront ? 0.22 : 0.28;
      const fyLockedRef = contactSpeed > 0.5
        ? -(vTireLat / contactSpeed) * Fmax * 0.82 * lockLatMult
        : 0;

      if (isWheelLocked) {
        isSlipping = contactSpeed > 2.0;
        slipRatio = -1.0;
        slipAngle = Math.atan2(vTireLat, Math.max(2.0, vFwd));

        tireRt[lockBlendKey] += (1.0 - tireRt[lockBlendKey]) * Math.min(1.0, stepDt * 18.0);
        tireRt[spinDerateKey] += (1.0 - tireRt[spinDerateKey]) * Math.min(1.0, stepDt * 8.0);

        if (contactSpeed > 0.5) {
          const kineticMu = 0.82;
          fx = -(vTireLong / contactSpeed) * Fmax * kineticMu;
          fy = fyLockedRef;
        }
      } else {
        // Decay lock blend smoothly (~0.25s) so releasing handbrake or brake lock never snaps Fy up 3-4x in 1 frame
        tireRt[lockBlendKey] += (0.0 - tireRt[lockBlendKey]) * Math.min(1.0, stepDt * 7.0);

        const c_rr = 0.0045 * (eng?.tireRollingMult ?? 1.0);
        let effectiveBrakeForce = 0;
        if (vFwd > 1.0) {
          effectiveBrakeForce = Math.sign(vTireLong) * fBrake;
        } else if (fDrive !== 0 && fBrake > 0) {
          effectiveBrakeForce = Math.sign(fDrive) * Math.min(fBrake, Math.abs(fDrive));
        }
        const effectiveRollingDrag = vFwd > 0.5 ? Math.sign(vTireLong) * c_rr * Fz : 0;
        // Traction control trims the drive force before the tyre breaks loose; the more the tyre
        // is already working sideways, the less it lets through. The handbrake switches it off.
        let drive = fDrive;
        if (hasStabilityAids && !isHandbrakePulled) {
          const sideUse = Math.abs(Math.atan2(vTireLat, Math.max(25.0, vFwd))) / alphaPeak;
          const driveLimit = Fmax * Math.max(0.3, 0.95 - sideUse * 0.65);
          drive = Math.max(-driveLimit, Math.min(driveLimit, fDrive));
        }
        const netDemand = drive - effectiveBrakeForce - effectiveRollingDrag;

        if (Math.abs(netDemand) > Fmax) {
          isSlipping = true;
          slipRatio = Math.sign(netDemand) * Math.min(3.0, Math.abs(netDemand) / Fmax);
          fx = Math.sign(netDemand) * Fmax * 0.88;
        } else {
          fx = netDemand;
          slipRatio = vFwd > 1.0 ? (netDemand / Fmax) * 0.15 : 0;
        }

        // Smoothly track wheelspin lateral derate so lifting off throttle does not snap fLatLimit to 100% in 1 frame
        const excessWheelspin = isSlipping ? Math.max(0, Math.abs(slipRatio) - 0.75) : 0;
        const targetSpinDerate = excessWheelspin > 0 ? 1.0 / Math.sqrt(1.0 + excessWheelspin * excessWheelspin * 3.5) : 1.0;
        const spinRate = targetSpinDerate < tireRt[spinDerateKey] ? 18.0 : 7.5;
        tireRt[spinDerateKey] += (targetSpinDerate - tireRt[spinDerateKey]) * Math.min(1.0, stepDt * spinRate);

        const fLatLimit = Math.sqrt(Math.max(0, Fmax * Fmax - fx * fx)) * tireRt[spinDerateKey];

        const vFwdDenom = Math.max(25.0, vFwd);
        slipAngle = -Math.atan2(vTireLat, vFwdDenom);
        const absAlpha = Math.abs(slipAngle);

        const prevWheelState = isFront
          ? (isLeft ? vehicle.wheelFL : vehicle.wheelFR)
          : (isLeft ? vehicle.wheelRL : vehicle.wheelRR);
        const wasSliding = !!(prevWheelState && prevWheelState.isSlipping);
        const slideThreshold = wasSliding ? alphaPeak * 0.72 : alphaPeak;
        const slideBlendRange = Math.max(0.02, alphaPeak * 0.35);
        const slideBlend = Math.min(1.0, Math.max(0.0, (absAlpha - slideThreshold) / slideBlendRange));
        const easedBlend = slideBlend * slideBlend * (3.0 - 2.0 * slideBlend);

        // Elastic adhesion regime capped at alphaPeak
        const alphaRatio = Math.min(1.0, absAlpha / alphaPeak);
        const fyStatic = fLatLimit * Math.sin(alphaRatio * (Math.PI * 0.5)) * Math.sign(slipAngle);
        // Kinetic slide regime uses vehicle driftGrip and tapers past ~35 deg instead of staying a flat plateau to 90 deg
        const deepAngleDrop = Math.min(0.14, Math.max(0, absAlpha - 0.55) * 0.14);
        const fyKinetic = fLatLimit * Math.max(0.45, kineticPeakRatio - deepAngleDrop) * Math.sign(slipAngle);
        const effectiveBlend = excessWheelspin > 0.4 ? Math.max(easedBlend, Math.min(1.0, excessWheelspin)) : easedBlend;
        const fyRolling = fyStatic * (1.0 - effectiveBlend) + fyKinetic * effectiveBlend;
        const lb = tireRt[lockBlendKey];
        const rollBlend = (1.0 - lb) * (1.0 - lb);
        fy = fyLockedRef * (1.0 - rollBlend) + fyRolling * rollBlend;
        if (effectiveBlend > 0.5) {
          isSlipping = true;
        }
      }

      // Dynamic wheel angular velocity (rad/s) with rotational inertia approximation
      const wheelRadiusPx = 3.2;
      const rollingOmega = vTireLong / wheelRadiusPx;
      let targetOmega = rollingOmega;
      if (isWheelLocked) {
        targetOmega = 0;
      } else if (isSlipping && Math.abs(slipRatio) > 0.25) {
        targetOmega = rollingOmega + Math.sign(slipRatio) * Math.min(35.0, Math.abs(slipRatio) * 14.0 + (Math.abs(fDrive) / Fmax) * 6.0);
      } else if (vehicle.absActive && fBrake > 0) {
        targetOmega = rollingOmega * 0.85;
      }
      const omegaRate = isWheelLocked ? 22.0 : 12.0;
      tireRt[omegaKey] += (targetOmega - tireRt[omegaKey]) * Math.min(1.0, stepDt * omegaRate);

      // Calculate skid intensity for visuals, smoke, skid marks and tire screech
      const lateralSlideSpeed = Math.abs(vTireLat);
      const longSlideSpeed = Math.abs(vTireLong * slipRatio);
      const totalSlideSpeed = Math.hypot(lateralSlideSpeed, longSlideSpeed);
      const skidIntensity = Math.min(1.0, Math.max(
        isWheelLocked && vFwd > 4.0 ? 0.75 : 0,
        isSlipping ? Math.min(1.0, totalSlideSpeed / 55.0) : 0,
        Math.abs(slipAngle) > alphaPeak * 1.4 ? Math.min(1.0, Math.abs(slipAngle) / 0.55) : 0
      ));

      const contactWorldX = isFront
        ? (isLeft ? tFLX : tFRX)
        : (isLeft ? tRLX : tRRX);
      const contactWorldY = isFront
        ? (isLeft ? tFLY : tFRY)
        : (isLeft ? tRLY : tRRY);

      return {
        angularVelocity: tireRt[omegaKey],
        slipRatio,
        slipAngle,
        normalLoad: Fz,
        fx,
        fy,
        isSlipping,
        skidIntensity,
        surfaceGrip: mu,
        x: contactWorldX,
        y: contactWorldY
      };
    };

    // Hard-surface flag is constant within a frame (used by sub-steps and by tire audio/smoke below)
    const onHardRoad = surfFL.type === 'asphalt' || surfFL.type === 'concrete' || surfFL.type === 'rock' ||
                       surfRR.type === 'asphalt' || surfRR.type === 'concrete';

    // --- TIRE SUB-STEPPING ---
    // Always substep whenever dt > 8 ms (at any speed, including 300 km/h and frame spikes)
    // so tire integration stays accurate and free of Euler overshoot.
    const SUBSTEP_MAX_DT = 0.008;
    const MAX_TIRE_SUBSTEPS = 6;
    const tireSubSteps = dt <= SUBSTEP_MAX_DT
      ? 1
      : Math.min(MAX_TIRE_SUBSTEPS, Math.ceil(dt / SUBSTEP_MAX_DT));
    const subDt = dt / tireSubSteps;

    // Aerodynamic drag coefficient (constant for frame; bare-frame trucks have lower frontal area than boxed bodies)
    const resolvedTruckAero = resolveVehicleTruckFrameAndBody(vehicle);
    const isBareFrameTruck = resolvedTruckAero?.body.id === 'body_none';
    let aeroCoeff = 0.000032;
    if (['supercar', 'sports', 'coupe_gt', 'hatch_hot', 'moto_sport'].includes(cfg.type)) aeroCoeff = 0.000024;
    else if (isBareFrameTruck) aeroCoeff = 0.000042;
    else if (cfg.type.startsWith('truck_') || cfg.type === 'bus') aeroCoeff = 0.000052;
    else if (cfg.type.startsWith('tractor_') || ['suv', 'suv_luxury', 'offroad_hardcore', 'suv_classic_box', 'van', 'van_camper', 'van_cargo_old', 'gazelle_old', 'gazelle_business', 'bus_minibus', 'delivery_truck', 'pickup_heavy'].includes(cfg.type)) aeroCoeff = 0.000044;

    const bladePhysMod = isTractorWithBlade(vehicle)
      ? computeTractorBladePhysicsModifiers(vehicle, world, surfFL.type, totalMass)
      : null;
    const brushPhysMod = isTractorWithBrush(vehicle)
      ? computeTractorBrushPhysicsModifiers(vehicle, world, surfFL.type, totalMass)
      : null;
    const frontBladeFzMult = bladePhysMod ? Math.max(0.42, 1.0 - bladePhysMod.frontAxleUnloadFrac) : 1.0;

    let wheelFL!: WheelState;
    let wheelFR!: WheelState;
    let wheelRL!: WheelState;
    let wheelRR!: WheelState;

    for (let tireSub = 0; tireSub < tireSubSteps; tireSub++) {
    // Stability control compares the rotation the driver asks for with the real one and brakes ONE
    // wheel: the outer front against a skid, the inner rear when the car runs wide. The yaw moment
    // and the lost speed both come out of the tyre model, so it can never add energy.
    let escFL = fBrakeFL, escFR = fBrakeFR, escRL = fBrakeRL, escRR = fBrakeRR;
    let escDriveMult = 1.0;
    if (hasStabilityAids) {
      let targetMoment = 0;
      // Slip of the rear axle: zero in a clean turn at any steering angle, unlike slip at the centre
      const sideslip = Math.atan2(vLat - curYaw * Lr, Math.max(1.0, vLong));
      const deepSlip = Math.sign(sideslip) * Math.max(0, Math.abs(sideslip) - ESC_SIDESLIP_FREE);
      if (!isHandbrakePulled && !isArticulated && !vehicle.isBrakeLocked && vLong > ESC_MIN_SPEED_PX_S) {
        const gripYaw = (g_acc * escMu * ESC_GRIP_SHARE) / vLong;
        const wantedYaw = Math.max(-gripYaw, Math.min(gripYaw, (vLong * Math.tan(steerAngle)) / wheelBase));
        // In a skid the nose must also come back to the direction of travel
        const yawError = curYaw - wantedYaw - deepSlip * ESC_SIDESLIP_GAIN;
        const runsWide = yawError * wantedYaw < 0 && deepSlip === 0;
        const deadband = runsWide ? ESC_WIDE_DEADBAND : ESC_SKID_DEADBAND;
        const excess = Math.sign(yawError) * Math.max(0, Math.abs(yawError) - deadband);
        targetMoment = -excess * ESC_YAW_GAIN * Iz;
        escDriveMult = 1.0 - Math.min(0.9, Math.abs(excess) * (runsWide ? 0.6 : 2.0));
      }
      // Hydraulic pressure needs a moment to build and to drop
      tireRt.escMoment += (targetMoment - tireRt.escMoment) * Math.min(1.0, subDt * ESC_PRESSURE_RATE);
      const escForce = Math.abs(tireRt.escMoment) / halfTrack;
      if (escForce > totalMass * 0.5) {
        const isSkid = deepSlip !== 0 || tireRt.escMoment * curYaw < 0;
        const share = isSkid ? ESC_SKID_BRAKE_SHARE : ESC_WIDE_BRAKE_SHARE;
        const gripF = (cfg.grip || 1.0) * share;
        // In a skid the driver's braking on the other side is eased off so it does not cancel the moment
        const easeOff = !isSkid ? 1.0 : 1.0 - 0.6 * Math.min(1.0, escForce / (totalMass * g_acc * 0.25));
        // Braking a left wheel turns the car left (negative yaw), a right one turns it right
        if (tireRt.escMoment < 0) {
          if (isSkid) escFL = Math.max(fBrakeFL, Math.min(escForce, muFL * Fz_FL * gripF));
          else escRL = Math.max(fBrakeRL, Math.min(escForce, muRL * Fz_RL * gripF));
          escFR *= easeOff; escRR *= easeOff;
        } else {
          if (isSkid) escFR = Math.max(fBrakeFR, Math.min(escForce, muFR * Fz_FR * gripF));
          else escRR = Math.max(fBrakeRR, Math.min(escForce, muRR * Fz_RR * gripF));
          escFL *= easeOff; escRL *= easeOff;
        }
      }
    }

    // Calculate forces on all 4 independent contact patches
    wheelFL = computeWheelForce(Lf, -halfTrack, true, true, Fz_FL * frontBladeFzMult, muFL, fDriveFL * escDriveMult, escFL, subDt);
    wheelFR = isSoloMoto ? wheelFL : computeWheelForce(Lf, halfTrack, true, false, Fz_FR * frontBladeFzMult, muFR, fDriveFR * escDriveMult, escFR, subDt);
    wheelRL = computeWheelForce(-Lr, -halfTrack, false, true, Fz_RL, muRL, fDriveRL * escDriveMult, escRL, subDt);
    wheelRR = isSoloMoto ? wheelRL : computeWheelForce(-Lr, halfTrack, false, false, Fz_RR, muRR, fDriveRR * escDriveMult, escRR, subDt);

    // Save wheel states directly onto vehicle
    vehicle.wheelFL = wheelFL;
    vehicle.wheelFR = wheelFR;
    vehicle.wheelRL = wheelRL;
    vehicle.wheelRR = wheelRR;

    // --- 5. TRANSFORM WHEEL FORCES INTO CHASSIS ACCELERATION & YAW MOMENT ---
    // Rotate front wheel forces from steered tire frame into body frame
    const fbx_FL = wheelFL.fx * cosSteer - wheelFL.fy * sinSteer;
    const fby_FL = wheelFL.fx * sinSteer + wheelFL.fy * cosSteer;

    const fbx_FR = wheelFR.fx * cosSteer - wheelFR.fy * sinSteer;
    const fby_FR = wheelFR.fx * sinSteer + wheelFR.fy * cosSteer;

    // Rear wheel forces (fixed along vehicle long axis)
    const fbx_RL = wheelRL.fx;
    const fby_RL = wheelRL.fy;

    const fbx_RR = wheelRR.fx;
    const fby_RR = wheelRR.fy;

    // Center differential binding resistance when locked on dry asphalt (proper Force units)
    let centerDiffDrag = 0;
    if (isCenterLocked && onHardRoad && Math.abs(steerAngle) > 0.08) {
      centerDiffDrag = Math.abs(steerAngle) * 12.0 * totalMass;
    }

    // Separate longitudinal and lateral aerodynamic drag in body frame
    const fAeroLong = aeroCoeff * vLong * Math.abs(vLong) * totalMass;
    const fAeroLat = aeroCoeff * 2.5 * vLat * Math.abs(vLat) * totalMass;

    // Auxiliary chassis drag (cold oil viscosity, offroad mud/snow, towed resistance).
    // Taper gently at very low speed so winter oil or soft dirt never locks a car at standstill.
    const curGroundSpd = Math.hypot(curVx, curVy);
    const meanMu = Math.max(0.15, (muFL + muFR + muRL + muRR) * 0.25);
    const offroadFactor = onHardRoad ? 0.0 : 1.0;
    let fAuxLong = 0;
    let fAuxLat = 0;
    if (auxDragAccel > 0 && curGroundSpd > 0.5) {
      const lowSpdFade = Math.min(1.0, curGroundSpd / 24.0);
      const maxAuxDecel = curGroundSpd / Math.max(0.0001, subDt);
      const effAux = Math.min(auxDragAccel * lowSpdFade, maxAuxDecel);
      fAuxLong = (vLong / curGroundSpd) * effAux * totalMass;
      fAuxLat = (vLat / curGroundSpd) * effAux * totalMass;
    }

    // Offroad turf/rut plowing lateral resistance: sliding sideways across a field/dirt/grass scrubs speed fast
    const fOffroadPlowLat = (offroadFactor > 0 && Math.abs(vLat) > 6.0)
      ? Math.sign(vLat) * Math.min(Math.abs(vLat) / Math.max(0.0001, subDt), 42.0 + Math.abs(vLat) * 0.85) * totalMass
      : 0;

    // Slope force along body axes (kept calibrated to 29 px/s^2 per unit slope gradient)
    const terrainSlope = slope || getTerrainSlope(vehicle.x, vehicle.y);
    const fSlopeLong = -(terrainSlope.slopeX * cosA + terrainSlope.slopeY * sinA) * 29.0 * totalMass;
    const fSlopeLat = -(-terrainSlope.slopeX * sinA + terrainSlope.slopeY * cosA) * 29.0 * totalMass;

    // Sum of body forces
    const F_body_x = (fbx_FL + fbx_FR + fbx_RL + fbx_RR) - (Math.sign(vLong) * centerDiffDrag) - fAeroLong - fAuxLong + fSlopeLong - (bladePhysMod?.longitudinalDragN ?? 0) - (brushPhysMod?.longitudinalDragN ?? 0);
    const F_body_y = (fby_FL + fby_FR + fby_RL + fby_RR) - fAeroLat - fAuxLat - fOffroadPlowLat + fSlopeLat;

    // Sum of Yaw Moments around Center of Mass: Tau = r x F
    let Tau_z = (Lf * fby_FL + halfTrack * fbx_FL) +
                (Lf * fby_FR - halfTrack * fbx_FR) +
                (-Lr * fby_RL + halfTrack * fbx_RL) +
                (-Lr * fby_RR - halfTrack * fbx_RR) +
                (bladePhysMod?.yawMoment ?? 0) +
                (brushPhysMod?.yawMoment ?? 0);

    // Articulated hydraulic steering moment for rollers
    if (isArticulated) {
      const artYawDemand = (vLong / Math.max(10, wheelBase)) * Math.sin(steerAngle);
      Tau_z += artYawDemand * Iz * 8.5;
    }

    // --- 6. RIGID BODY NEWTON-EULER INTEGRATION ---
    const aBodyX = F_body_x / totalMass;
    const aBodyY = F_body_y / totalMass;
    // Save actual body accelerations for next frame's weight transfer
    tireRt.aLongActual = aBodyX;
    tireRt.aLatActual = aBodyY;

    let alphaYaw = Math.max(-40.0, Math.min(40.0, Tau_z / Iz));

    const isEngineActiveForEuler = eng ? (eng.engineRunning || eng.isDieselRunaway) : false;
    const activeThrottleEuler = isEngineActiveForEuler ? throttle : 0;

    // Balanced rotational damping:
    // - On asphalt: gentle damping (0.85..1.55 1/s) preserves long high-speed drifts while stabilizing bumps.
    // - On oil/ice: scaled down with meanMu so tail kicks out realistically without spinning endlessly.
    // - On offroad fields/dirt/grass: adds rut/turf rotational resistance so 20 km/h spins settle quickly.
    const vehSpeedKmh = curGroundSpd * PX_S_TO_SPEED_KMH;
    const baseYawDamp = (0.85 + Math.min(0.70, vehSpeedKmh * 0.004)) * (0.48 + 0.52 * Math.min(1.0, meanMu));
    const offroadYawDamp = offroadFactor * (1.65 + Math.min(1.0, Math.abs(vLat) * 0.02));
    const yawDampRate = baseYawDamp + offroadYawDamp;
    curYaw *= Math.max(0.75, 1.0 - yawDampRate * subDt);

    // Stationary steering scrub resistance & spin-in-place stop (checks total 2D speed)
    if (vehSpeedKmh < 3.5 && activeThrottleEuler === 0) {
      alphaYaw *= 0.15;
      curYaw *= Math.exp(-subDt * (4.5 + 3.0 * Math.min(1.0, meanMu) + offroadFactor * 4.0));
    }

    // Transform body accelerations into world coordinates
    const aWorldX = aBodyX * cosA - aBodyY * sinA;
    const aWorldY = aBodyX * sinA + aBodyY * cosA;

    curVx += aWorldX * subDt;
    curVy += aWorldY * subDt;
    curYaw += alphaYaw * subDt;

    // A solo motorcycle turns by leaning, and lean is limited by grip: cap its rotation.
    // Only ever take rotation away, adding it would feed free energy into the turn.
    if (isSoloMoto && !isHandbrakePulled && vLong > 30.0) {
      const gripYaw = (g_acc * meanMu) / vLong;
      const wantedYaw = Math.max(-gripYaw, Math.min(gripYaw, (vLong * Math.tan(steerAngle)) / wheelBase));
      const excess = curYaw - Math.max(Math.min(curYaw, wantedYaw + 0.15), wantedYaw - 0.15);
      if (excess * curYaw > 0) {
        curYaw -= Math.sign(excess) * Math.min(Math.abs(excess), Math.abs(curYaw), 8.0 * subDt);
      }
    }

    // Low-speed static friction / stiction lock gated strictly on TOTAL 2D groundSpeed,
    // never on longitudinal-only vLong (fixes wiping out a 300 km/h sideways slide at 90 deg).
    const groundSpeed = Math.hypot(curVx, curVy);
    if (!isCreeping && groundSpeed < 2.8 && activeThrottleEuler === 0 && !isHandbrakePulled) {
      curVx *= Math.pow(0.05, subDt * 12);
      curVy *= Math.pow(0.05, subDt * 12);
      curYaw *= Math.pow(0.05, subDt * 12);
      if (groundSpeed < 1.5 && Math.abs(curYaw) < 0.25) {
        curVx = 0;
        curVy = 0;
        curYaw = 0;
      }
    } else if (!isCreeping && isHandbrakePulled && groundSpeed < 2.0 && activeThrottleEuler === 0) {
      curVx = 0;
      curVy = 0;
      curYaw *= Math.pow(0.05, subDt * 12);
      if (Math.abs(curYaw) < 0.2) curYaw = 0;
    }

    // Advance heading inside the sub-step and refresh the body-frame velocities for the next one
    vehicle.angle += curYaw * subDt;
    cosA = Math.cos(vehicle.angle);
    sinA = Math.sin(vehicle.angle);
    vLong = curVx * cosA + curVy * sinA;
    vLat = -curVx * sinA + curVy * cosA;
    } // end of tire sub-step loop

    // Update vehicle orientation and velocities
    vehicle.angularVelocity = curYaw;
    vehicle.angle = ((vehicle.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

    vehicle.vx = curVx;
    vehicle.vy = curVy;

    // Scalar longitudinal & lateral speeds for dashboard, HUD, engine revs and transmission
    const newCosA = Math.cos(vehicle.angle);
    const newSinA = Math.sin(vehicle.angle);
    vehicle.speed = vehicle.vx * newCosA + vehicle.vy * newSinA;
    vehicle.lateralVelocity = -vehicle.vx * newSinA + vehicle.vy * newCosA;
    (vehicle as any).lateralSlip = vehicle.lateralVelocity;

    const vSpeedKmh = Math.abs(vehicle.speed) * PX_S_TO_SPEED_KMH;
    const newHeadingCos = newCosA;
    const newHeadingSin = newSinA;
    const isEngineRunning = !eng || (eng.engineRunning && !eng.isStalled && (eng.engineRPM || 0) > 400);
    const effectiveThrottle = isEngineRunning ? (throttle > 0 ? throttle : 0) : 0;
    const isInGear = eng ? (eng.currentGear !== 0 && (!eng.autoGearMode || (eng.autoGearMode !== 'N' && eng.autoGearMode !== 'P'))) : true;
    const massFactor = Math.min(2.5, Math.max(0.65, totalMass / 1400.0));
    const isBurnoutHolding = isEngineRunning && isHandbrakePulled && effectiveThrottle > 0.65 && vSpeedKmh < 12.0;

    // Oversteer & Drift State
    const rearSlipping = wheelRL.isSlipping || wheelRR.isSlipping;
    const frontSlipping = wheelFL.isSlipping || wheelFR.isSlipping;
    const slipMagnitude = Math.abs(vehicle.lateralVelocity);
    const isDriftActive = (rearSlipping && (vSpeedKmh > 6.0 || isHandbrakePulled)) || (slipMagnitude > 18.0 && vSpeedKmh > 10.0);
    vehicle.isDrifting = isDriftActive;
    vehicle.driftFactor = Math.min(1.0, slipMagnitude / 80.0 + (rearSlipping ? 0.35 : 0));

    const isFrontSlipping = frontSlipping;
    const isRearSlipping = rearSlipping;

    // Differential locked tire scrubbing in turns on dry asphalt
    const isLockedTireScrubbing = onHardRoad && (isRearLocked || isFrontLocked) && Math.abs(vehicle.steerAngle) > 0.08 && vSpeedKmh > 3.0 && vSpeedKmh < 60.0;

    // --- 7. TIRE SCREECH AUDIO ---
    const anyTireSkidding = wheelFL.skidIntensity > 0.22 || wheelFR.skidIntensity > 0.22 || wheelRL.skidIntensity > 0.22 || wheelRR.skidIntensity > 0.22;
    const isScreechAllowed = onHardRoad && !isSnowySurface && !isIcySurface;
    if (isScreechAllowed && (anyTireSkidding || vehicle.isDrifting || isLockedTireScrubbing)) {
      const maxSkid = Math.max(wheelFL.skidIntensity, wheelFR.skidIntensity, wheelRL.skidIntensity, wheelRR.skidIntensity);
      const screechIntensity = Math.min(1.0, Math.max(
        maxSkid,
        vehicle.isDrifting ? 0.82 : 0,
        isLockedTireScrubbing ? 0.45 : 0
      ));
      sound.startTireScreech(screechIntensity);
    } else {
      sound.stopTireScreech();
      if (onHardRoad && !isSnowySurface && !isIcySurface && vehicle.brakeLightsOn && !isHandbrakePulled && vSpeedKmh > 4.0 && vSpeedKmh < 34.0) {
        sound.playBrakeSqueak(Math.min(0.85, 0.25 + (1 - vSpeedKmh / 36) * 0.5));
      }
    }

    // Geometry anchors for wheel particle effects
    const newRearX = vehicle.x - newCosA * geomRearAxleDist;
    const newRearY = vehicle.y - newSinA * geomRearAxleDist;

    const leftRearX = isSoloMoto ? newRearX : (newRearX - newSinA * halfTrack);
    const leftRearY = isSoloMoto ? newRearY : (newRearY + newCosA * halfTrack);
    const rightRearX = isSoloMoto ? newRearX : (newRearX + newSinA * halfTrack);
    const rightRearY = isSoloMoto ? newRearY : (newRearY - newCosA * halfTrack);

    const frontCenterX = newRearX + newCosA * wheelBase;
    const frontCenterY = newRearY + newSinA * wheelBase;
    const leftFrontX = isSoloMoto ? frontCenterX : (frontCenterX - newSinA * halfTrack);
    const leftFrontY = isSoloMoto ? frontCenterY : (frontCenterY + newCosA * halfTrack);
    const rightFrontX = isSoloMoto ? frontCenterX : (frontCenterX + newSinA * halfTrack);
    const rightFrontY = isSoloMoto ? frontCenterY : (frontCenterY - newCosA * halfTrack);

    // 4. Store dynamic brush-model tire telemetry for unified post-step volumetric wheel tracks
    const vAnyTrack = vehicle as any;
    vAnyTrack._frameTrackCtx = {
      wheelFL,
      wheelFR,
      wheelRL,
      wheelRR,
      isHandbraking,
      isBurnoutHolding,
      isBrakeLocked: !!vehicle.isBrakeLocked,
      isAbsActive: !!vehicle.absActive,
      brake,
      slipMagnitude,
      clearanceFactor,
      massFactor,
    };

    // 5. Stationary wheel churn: digging deep trenches when spinning wheels in place in mud/dirt/snow
    if (Math.abs(vehicle.speed) < 3.0 && effectiveThrottle > 0.35 && (isFrontSlipping || isRearSlipping)) {
      emitStationaryWheelChurn(vehicle, world, dt, isFrontSlipping, isRearSlipping, massFactor, clearanceFactor);
    }

    // 6. Dynamic Particles: Dust clouds and Mud clods ejected from wheels based on first-principles traction physics
    const has4WdActive = (vehicle.hasTransferCase && vehicle.transferCaseMode && vehicle.transferCaseMode !== '2H') || driveType === 'AWD';
    const isFrontDrive = driveType === 'FWD' || has4WdActive;
    const isRearDrive = driveType === 'RWD' || has4WdActive;

    // Wheel thrust kickback vector: in forward gear, spinning drive wheels fling backward; in reverse, forward
    const isReverseGear = eng ? (eng.currentGear === -1 || (eng.transmissionType === 'AUTO' && eng.autoGearMode === 'R')) : (throttle < -0.1 || vehicle.speed < -0.5);
    const kickDir = isReverseGear ? 1.0 : -1.0;
    const kickCos = Math.cos(vehicle.angle) * kickDir;
    const kickSin = Math.sin(vehicle.angle) * kickDir;
    const latCos = -Math.sin(vehicle.angle);
    const latSin = Math.cos(vehicle.angle);

    const drivePedal = Math.abs(throttle);
    const isNeutral = !isInGear;

    const emitDriveWheelParticles = (tireX: number, tireY: number, isFrontAxle: boolean, isLeftWheel: boolean, wheel: WheelState) => {
      if (vSpeedKmh < 2.0 && !isBurnoutHolding) {
        return;
      }

      const isAxleDriven = isFrontAxle ? isFrontDrive : isRearDrive;
      const isWheelLocked = (isHandbrakePulled && !isFrontAxle) || (vehicle.isBrakeLocked && brake > 0.05);

      // True longitudinal power wheelspin ONLY occurs when the axle is driven, in gear, engine running,
      // wheel is NOT locked by brakes, throttle is applied, and net drive force exceeds Fmax (|slipRatio| > 0.85)
      // or during stationary burnout holding.
      const isPowerWheelspin = isAxleDriven && !isNeutral && isEngineRunning && !isWheelLocked && drivePedal > 0.22 && (
        isBurnoutHolding || (wheel.isSlipping && Math.abs(wheel.slipRatio) > 0.85)
      );
      const isScrubbing = vehicle.isDrifting && slipMagnitude > 24.0;
      const isTireSliding = isPowerWheelspin || isScrubbing || (isWheelLocked && vSpeedKmh > 14.0);

      const surf = getSurfaceTypeAt(world, tireX, tireY);
      const isHardPavement = surf.type === 'asphalt' || surf.type === 'concrete' || surf.type === 'rock';
      const isWetOrMud = isWetSurface || surf.type === 'mud';

      // --- SITUATION WATER: RIVER, FORDS, PONDS & PUDDLES (HYDRODYNAMIC WHEEL ARCH SPRAY & GPU WAKES) ---
      const univTireWater = getUniversalWaterDepthAt(world, tireX, tireY);
      const tireWaterDepth = univTireWater > 0.01 ? univTireWater : (surf.type === 'water' ? (vehicle.waterDepth || 0.12) : 0);
      const isTireInWater = tireWaterDepth > 0.02 || surf.type === 'water';

      if (isTireInWater) {
        vehicle.wetCoatTimer = Math.max(vehicle.wetCoatTimer || 0, 12.0);
        const depthBoost = Math.min(1.35, 0.55 + tireWaterDepth * 1.4);
        const waterIntensity = Math.min(1.0, ((isPowerWheelspin ? 0.72 : 0) + vSpeedKmh * 0.028) * depthBoost);
        if (waterIntensity > 0.06 && !isWorldFreezing(world)) {
          emitWaterDisturbance(
            tireX,
            tireY,
            vehicle.vx + kickCos * (isPowerWheelspin ? 45 : 0),
            vehicle.vy + kickSin * (isPowerWheelspin ? 45 : 0),
            7.5 + Math.min(6.0, tireWaterDepth * 10),
            waterIntensity * 0.85,
            vSpeedKmh > 12 || isPowerWheelspin
          );
        }
        if (waterIntensity > 0.06 && Math.random() < 0.72) {
          const flingSpeed = (32 + (isPowerWheelspin ? 75 * drivePedal : 0) + vSpeedKmh * 0.72) * (0.82 + Math.random() * 0.36);
          const sideSign = isLeftWheel ? -1 : 1;
          const outLatX = latCos * sideSign;
          const outLatY = latSin * sideSign;

          // 1. Tangential wheel-arch rooster-tail aerosol mist plume
          const sprayVx = vehicle.vx * 0.32 + kickCos * flingSpeed + outLatX * (14 + Math.random() * 24);
          const sprayVy = vehicle.vy * 0.32 + kickSin * flingSpeed + outLatY * (14 + Math.random() * 24);
          world.particles.push({
            x: tireX + kickCos * 3 + (Math.random() * 4 - 2),
            y: tireY + kickSin * 3 + (Math.random() * 4 - 2),
            vx: sprayVx,
            vy: sprayVy,
            radius: (2.2 + Math.random() * 2.8) * Math.min(1.3, 0.75 + tireWaterDepth),
            color: Math.random() > 0.4 ? '#e0f2fe' : '#bae6fd',
            alpha: Math.min(0.72, 0.38 + waterIntensity * 0.34),
            initialAlpha: Math.min(0.72, 0.38 + waterIntensity * 0.34),
            life: 0,
            maxLife: 0.28 + Math.random() * 0.22,
            type: 'water_spray',
            shapeSeed: (Math.random() * 1024) | 0,
            angle: Math.atan2(sprayVy, sprayVx),
            aspect: 1.35 + Math.random() * 0.45,
            underVehicle: false
          });

          // 2. Outward hydrodynamic chine sheet / V-fan splash from tire sidewall
          const chineSpeed = (28 + vSpeedKmh * 0.65) * (0.8 + Math.random() * 0.4);
          const chineVx = vehicle.vx * 0.45 + outLatX * chineSpeed + kickCos * (flingSpeed * 0.35);
          const chineVy = vehicle.vy * 0.45 + outLatY * chineSpeed + kickSin * (flingSpeed * 0.35);
          world.particles.push({
            x: tireX + outLatX * 3.5 + (Math.random() * 4 - 2),
            y: tireY + outLatY * 3.5 + (Math.random() * 4 - 2),
            vx: chineVx,
            vy: chineVy,
            radius: (1.8 + Math.random() * 2.2) * Math.min(1.25, 0.75 + tireWaterDepth),
            color: '#f0f9ff',
            alpha: Math.min(0.68, 0.34 + waterIntensity * 0.32),
            initialAlpha: Math.min(0.68, 0.34 + waterIntensity * 0.32),
            life: 0,
            maxLife: 0.24 + Math.random() * 0.18,
            type: 'water_splash',
            shapeSeed: (Math.random() * 1024) | 0,
            angle: Math.atan2(chineVy, chineVx),
            aspect: 1.45 + Math.random() * 0.4,
            underVehicle: false
          });
        }
        return; // ABSOLUTELY PREVENT falling through into dust or soil logic!
      }

      // --- SITUATION A: ASPHALT & HARD PAVEMENT ---
      // ABSOLUTELY NEVER spawn mud clods or dirt on hard paved roads!
      if (isHardPavement) {
        const wwRoad = getEffectiveWeatherWeights(world, isWorldFreezing(world));
        // Post-rain aerosol mist plume & first-snow slush spray at speed on wet/slushy asphalt
        if (vSpeedKmh > 26.0 && wwRoad.iceFreezeProgress < 0.72 && (wwRoad.surfaceWetness > 0.24 || wwRoad.slushLevel > 0.16)) {
          const isSlushSpray = wwRoad.slushLevel > 0.18;
          const sprayStrength = Math.max(wwRoad.surfaceWetness, wwRoad.slushLevel);
          const emitProb = Math.min(0.45, ((vSpeedKmh - 24) / 85) * sprayStrength * 0.42);
          if (Math.random() < emitProb) {
            const flingSpeed = (22 + vSpeedKmh * 0.52) * (0.85 + Math.random() * 0.30);
            const sideSign = isLeftWheel ? -1 : 1;
            const sprayVx = vehicle.vx * 0.38 + kickCos * flingSpeed + latCos * sideSign * (6 + Math.random() * 12);
            const sprayVy = vehicle.vy * 0.38 + kickSin * flingSpeed + latSin * sideSign * (6 + Math.random() * 12);
            world.particles.push({
              x: tireX + kickCos * 2.5 + (Math.random() * 3 - 1.5),
              y: tireY + kickSin * 2.5 + (Math.random() * 3 - 1.5),
              vx: sprayVx,
              vy: sprayVy,
              radius: isSlushSpray ? (1.8 + Math.random() * 1.8) : (2.4 + Math.random() * 2.4),
              color: isSlushSpray ? (Math.random() > 0.45 ? '#94a3b8' : '#cbd5e1') : '#e2e8f0',
              alpha: Math.min(0.46, (0.14 + sprayStrength * 0.28) * Math.min(1.0, vSpeedKmh / 65)),
              initialAlpha: Math.min(0.46, (0.14 + sprayStrength * 0.28) * Math.min(1.0, vSpeedKmh / 65)),
              life: 0,
              maxLife: isSlushSpray ? 0.24 : 0.34,
              type: 'water_spray',
              shapeSeed: (Math.random() * 1024) | 0,
              angle: Math.atan2(sprayVy, sprayVx),
              aspect: 1.4 + Math.random() * 0.4,
              underVehicle: false
            });
          }
        }
        if (isPowerWheelspin || (isScrubbing && vSpeedKmh > 18.0) || (isWheelLocked && vSpeedKmh > 22.0) || isBurnoutHolding) {
          if (!isWetSurface && Math.random() < 0.45) {
            const atmo = getAtmosphereState(world, world.timeHour);
            const cond = atmo.condensationFactor;
            const isCold = atmo.isCold;
            const tireSmokeColor = isCold ? (atmo.outsideTemp < 4 ? '#ffffff' : '#f8fafc') : '#e2e8f0';
            const tireSmokeAlpha = (0.42 + (isCold ? 0.25 : 0)) * (1.0 + cond * 0.4);
            const tireSmokeRadius = (4.0 + Math.random() * 5.5) * (1.0 + cond * 0.45);
            const tireSmokeLife = (0.45 + Math.random() * 0.25) * (isCold ? 1.4 : 0.85);

            world.particles.push({
              x: tireX + (Math.random() * 6 - 3),
              y: tireY + (Math.random() * 6 - 3),
              vx: (Math.random() - 0.5) * 20 + atmo.wind.vx * 0.2,
              vy: (Math.random() - 0.5) * 20 + atmo.wind.vy * 0.2,
              radius: tireSmokeRadius,
              color: tireSmokeColor,
              alpha: Math.min(0.95, tireSmokeAlpha),
              initialAlpha: Math.min(0.95, tireSmokeAlpha),
              life: 0,
              maxLife: tireSmokeLife,
              type: 'tire_smoke',
              underVehicle: false,
              isSteam: false,
              tempC: 180,
              buoyancy: 12,
              expansionRate: 8.5
            });
          } else if (isWetSurface && Math.random() < 0.45) {
            world.particles.push({
              x: tireX + (Math.random() * 6 - 3),
              y: tireY + (Math.random() * 6 - 3),
              vx: vehicle.vx * 0.35 + kickCos * 38 + (Math.random() - 0.5) * 24,
              vy: vehicle.vy * 0.35 + kickSin * 38 + (Math.random() - 0.5) * 24,
              radius: 1.8 + Math.random() * 2.2,
              color: '#bae6fd',
              alpha: 0.55,
              initialAlpha: 0.55,
              life: 0,
              maxLife: 0.25 + Math.random() * 0.15,
              type: 'water_spray',
              underVehicle: false
            });
          }
        } else if (isWetSurface && vSpeedKmh > 32.0) {
          if (Math.random() < 0.30) {
            world.particles.push({
              x: tireX + (Math.random() * 6 - 3),
              y: tireY + (Math.random() * 6 - 3),
              vx: vehicle.vx * 0.35 + kickCos * 32 + (Math.random() - 0.5) * 20,
              vy: vehicle.vy * 0.35 + kickSin * 32 + (Math.random() - 0.5) * 20,
              radius: 1.6 + Math.random() * 2.0,
              color: '#bae6fd',
              alpha: 0.50,
              initialAlpha: 0.50,
              life: 0,
              maxLife: 0.25 + Math.random() * 0.15,
              type: 'water_spray',
              underVehicle: false
            });
          }
        }
        return;
      }

      // --- SITUATION B: UNPAVED TERRAIN (грунтовка, грязь, трава, поле, песок, гравий) ---
      // 1. MUD & SOIL CLODS (комья земли и грязи):
      // Physically, solid clods are ONLY torn and flung when:
      //  (a) A driven wheel breaks longitudinal traction under engine power (isPowerWheelspin),
      //  (b) A driven wheel is churning deep wet mud under heavy throttle at speed, or
      //  (c) A tire is plowing sideways in a high-speed lateral drift on soft soil (mud/dirt/sand).
      // Pure rolling without wheelspin, coasting, or braking NEVER shoots mud clods backward!
      const isDeepMudDrive = isAxleDriven && !isNeutral && isEngineRunning && !isWheelLocked &&
        (surf.type === 'mud' || (surf.type === 'dirt_road' && isWetSurface)) &&
        drivePedal > 0.58 && vSpeedKmh > 26.0;
      const isLateralSoilPlow = !isPowerWheelspin && vehicle.isDrifting && slipMagnitude > 30.0 && vSpeedKmh > 25.0 &&
        (surf.type === 'mud' || surf.type === 'dirt_road' || surf.type === 'sand' || (surf.type === 'grass' && isWetSurface));

      // On dry grass, require strong wheelspin (drivePedal > 0.45) to tear through turf into soil.
      // On dry gravel roads, never fling mud clods.
      const canSurfaceYieldClods = surf.type !== 'gravel_road' &&
        (surf.type !== 'grass' || isWetSurface || (isPowerWheelspin && drivePedal > 0.48));

      let clodProb = 0;
      if (canSurfaceYieldClods) {
        if (isPowerWheelspin) {
          const spinSeverity = Math.min(1.0, (Math.abs(wheel.slipRatio) - 0.80) * 0.75 + (isBurnoutHolding ? 0.5 : 0));
          clodProb = (isWetOrMud ? 0.46 : 0.30) * (0.45 + spinSeverity * 0.55);
        } else if (isDeepMudDrive) {
          clodProb = 0.16;
        } else if (isLateralSoilPlow) {
          clodProb = 0.18;
        }
      }

      if (clodProb > 0 && Math.random() < clodProb) {
        let pVx = 0;
        let pVy = 0;
        if (isLateralSoilPlow) {
          // Lateral slide plows soil sideways away from the sliding tire sidewall
          const plowDir = vehicle.lateralVelocity > 0 ? 1.0 : -1.0;
          const plowSpeed = (22 + Math.min(45, slipMagnitude * 0.55)) * (0.75 + Math.random() * 0.4);
          pVx = vehicle.vx * 0.35 + latCos * plowDir * plowSpeed + (Math.random() - 0.5) * 14;
          pVy = vehicle.vy * 0.35 + latSin * plowDir * plowSpeed + (Math.random() - 0.5) * 14;
        } else {
          // Spinning drive wheel kicks clods tangentially backward from the rear contact patch
          const spinExcess = isPowerWheelspin ? Math.max(0.15, Math.min(1.8, Math.abs(wheel.slipRatio) - 0.75)) : 0.25;
          const ejectSpeed = (26 + spinExcess * 48 + drivePedal * 32) * (0.78 + Math.random() * 0.38);
          pVx = vehicle.vx * 0.32 + kickCos * ejectSpeed + latCos * (Math.random() - 0.5) * 16;
          pVy = vehicle.vy * 0.32 + kickSin * ejectSpeed + latSin * (Math.random() - 0.5) * 16;
        }

        // Authentic soil/mud color & secondary shade based on wetness and terrain
        let chosenColor: string;
        let secondaryColor: string;
        if (isWetOrMud) {
          const wetMudColors = ['#1c1008', '#24140a', '#2c190d', '#170d06', '#28160b'];
          chosenColor = wetMudColors[Math.floor(Math.random() * wetMudColors.length)];
          secondaryColor = '#0c0603';
        } else if (surf.type === 'sand') {
          const sandColors = ['#9c723f', '#b3854c', '#8a6234', '#bd9156'];
          chosenColor = sandColors[Math.floor(Math.random() * sandColors.length)];
          secondaryColor = '#5e4120';
        } else {
          const earthColors = ['#362010', '#422714', '#4d2e18', '#2b180c', '#3c2312'];
          chosenColor = earthColors[Math.floor(Math.random() * earthColors.length)];
          secondaryColor = '#170c05';
        }

        // Compact 3D clod dimensions (no oversized flat pancakes!)
        const randSize = Math.random();
        let clodRadius: number;
        let initVz: number;
        if (randSize < 0.22) {
          // Chunky 3D clay/turf clod
          clodRadius = 2.4 + Math.random() * 1.2;
          initVz = 28 + Math.random() * 32 + drivePedal * 16;
        } else if (randSize < 0.68) {
          // Medium soil clump
          clodRadius = 1.6 + Math.random() * 0.9;
          initVz = 36 + Math.random() * 38 + drivePedal * 20;
        } else {
          // Fine flying earth granule
          clodRadius = 1.0 + Math.random() * 0.7;
          initVz = 42 + Math.random() * 44 + drivePedal * 22;
        }

        const spawnX = tireX + kickCos * (5 + Math.random() * 5) + latCos * (Math.random() * 5 - 2.5);
        const spawnY = tireY + kickSin * (5 + Math.random() * 5) + latSin * (Math.random() * 5 - 2.5);

        world.particles.push({
          x: spawnX,
          y: spawnY,
          vx: pVx,
          vy: pVy,
          radius: clodRadius,
          color: chosenColor,
          secondaryColor,
          alpha: 0.96,
          initialAlpha: 0.96,
          life: 0,
          maxLife: 2.2 + Math.random() * 1.4,
          type: 'mud_clod',
          underVehicle: false,
          z: 0.8 + Math.random() * 1.2,
          vz: initVz,
          splatted: false,
          isWet: isWetOrMud,
          shapeSeed: Math.floor(Math.random() * 1000)
        });

        // In wet mud conditions under active wheelspin, also fling dirty liquid mud spray droplets
        if (isWetOrMud && isPowerWheelspin && Math.random() < 0.55) {
          world.particles.push({
            x: spawnX,
            y: spawnY,
            vx: pVx * 1.08 + (Math.random() - 0.5) * 14,
            vy: pVy * 1.08 + (Math.random() - 0.5) * 14,
            radius: 1.2 + Math.random() * 1.4,
            color: Math.random() > 0.5 ? '#3b2212' : '#4a2c17',
            alpha: 0.62,
            initialAlpha: 0.62,
            life: 0,
            maxLife: 0.26 + Math.random() * 0.16,
            type: 'water_spray',
            underVehicle: false
          });
        }
      }

      // 2. ATMOSPHERIC DUST CLOUDS (клубящаяся пыль на сухом грунте, песке и гравии)
      if (!isWetOrMud && !isSnowySurface) {
        const isDustySurface = surf.type === 'dirt_road' || surf.type === 'sand' || surf.type === 'gravel_road';
        let dustProb = 0;
        if (isDustySurface) {
          if (isPowerWheelspin) dustProb = 0.65;
          else if (isTireSliding && vSpeedKmh > 18.0) dustProb = 0.45;
          else if (vSpeedKmh > 24.0) dustProb = Math.min(0.32, (vSpeedKmh - 24.0) * 0.006);
        } else if (surf.type === 'grass') {
          // Lush grass only raises light dust under severe wheelspin or high-speed sliding
          if (isPowerWheelspin && drivePedal > 0.5) dustProb = 0.25;
          else if (isScrubbing && vSpeedKmh > 38.0) dustProb = 0.18;
        }

        if (dustProb > 0 && Math.random() < dustProb) {
          const dustSpeed = 12 + (isPowerWheelspin ? drivePedal * 32 : 0) + vSpeedKmh * 0.18;
          const pVx = kickCos * dustSpeed + latCos * (Math.random() - 0.5) * 14;
          const pVy = kickSin * dustSpeed + latSin * (Math.random() - 0.5) * 14;

          let dustColor = '#a07b53'; // warm dirt brown
          if (surf.type === 'sand') {
            dustColor = Math.random() > 0.5 ? '#caa062' : '#d8b277';
          } else if (surf.type === 'gravel_road') {
            dustColor = Math.random() > 0.5 ? '#aba398' : '#beb7ad';
          } else if (surf.type === 'grass') {
            dustColor = Math.random() > 0.5 ? '#8a795d' : '#968568';
          }

          const initDustAlpha = surf.type === 'grass' ? 0.35 : 0.58;
          world.particles.push({
            x: tireX + kickCos * 4 + latCos * (Math.random() * 6 - 3),
            y: tireY + kickSin * 4 + latSin * (Math.random() * 6 - 3),
            vx: pVx,
            vy: pVy,
            radius: 5.5 + Math.random() * 3.5,
            targetRadius: 22.0 + Math.random() * 14.0,
            color: dustColor,
            alpha: initDustAlpha,
            initialAlpha: initDustAlpha,
            life: 0,
            maxLife: 1.0 + Math.random() * 0.6,
            type: 'dust',
            underVehicle: false
          });
        }
      }
    };

    // Emit wheel particles per individual wheel state
    emitDriveWheelParticles(leftRearX, leftRearY, false, true, wheelRL);
    if (!isSoloMoto) {
      emitDriveWheelParticles(rightRearX, rightRearY, false, false, wheelRR);
    }
    emitDriveWheelParticles(leftFrontX, leftFrontY, true, true, wheelFL);
    if (!isSoloMoto) {
      emitDriveWheelParticles(rightFrontX, rightFrontY, true, false, wheelFR);
    }

    if (eng && eng.engineRunning) {
      const redline = Math.max(2500, (vehicle as any).redlineRPM || 6000);
      const rpmRatio = (eng.engineRPM || 800) / redline;
      sound.setEngineProfile({
        vehicleId: vehicle.id,
        engineId: eng.engineId,
        transmissionKind: eng.transmissionKind,
        transmissionId: eng.transmissionId,
        carType: vehicle.type,
        fuelType: vehicle.requiredFuel,
        isElectric: Boolean((vehicle as any).isElectric),
        isTurbo: Boolean((vehicle as any).hasTurbo),
        redlineRpm: redline,
        exhaustHealth: Math.max(0.2, ((eng.engineHealth ?? 100) - (vehicle.damage?.rearCrumple ?? 0) * 4) / 100),
      });
      // The audio graph is torn down on tab hide / window blur; bring it back while the engine still runs
      sound.startEngine(false);
      sound.updateEngine(rpmRatio, input.forward);
    } else {
      sound.stopEngine();
    }

    // Update breakdown procedural Web Audio API sounds for player vehicle
    sound.updateEngineKnocking(
      eng ? (eng.engineKnocking || (fuel ? fuel.detonation : false) || eng.oilLevel < 15) && eng.engineRunning : false,
      eng ? eng.engineRPM : 1000,
      dt
    );

    sound.updateOverheatingSteam(
      eng ? (eng.overheatingSteam && !world.cleanMode) : false,
      eng ? (eng.temperature - 100) / 35 : 0
    );

    sound.updateWheelRubScrape(
      vehicle.damage ? vehicle.damage.wheelRubResistance : 0,
      vehicle.speed
    );

    sound.updateEngineFireSound(
      vehicle.damage ? (!!vehicle.damage.engineFire || !!vehicle.damage.fuelTankFire || !!vehicle.damage.cabinFire) : false,
      Math.min(1.0, 0.3 + (vehicle.damage?.fireProgress || 0.1) * 0.7),
      'vehicle'
    );

  } else {
    // --- NPC AI VEHICLE OR PARKED CAR PHYSICS ---
    const hasMotionOrImpact =
      (vehicle.pushedTimer && vehicle.pushedTimer > 0) ||
      (vehicle.spinoutTimer && vehicle.spinoutTimer > 0) ||
      Boolean(vehicle.activeCrumple && vehicle.activeCrumple.timer > 0) ||
      Math.hypot(vehicle.vx || 0, vehicle.vy || 0) > 0.8 ||
      Math.abs(vehicle.angularVelocity || 0) > 0.05;
    if (vehicle.isParked && !hasMotionOrImpact) {
      vehicle.vx = 0;
      vehicle.vy = 0;
      vehicle.speed = 0;
      vehicle.angularVelocity = 0;
      vehicle.steerAngle = 0;
      return;
    }

    if (vehicle.spinoutTimer && vehicle.spinoutTimer > 0) {
      // NPC vehicle in post-collision uncontrolled ballistic spinout & slide
      vehicle.spinoutTimer -= dt;
      if (!vehicle.isParked) vehicle.aiState = 'spinout';

      // Realistic angular rotation from yaw momentum
      vehicle.angle += (vehicle.angularVelocity || 0) * dt;
      vehicle.angle = ((vehicle.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

      // Tire yaw grip scrubbing rotational speed on asphalt
      vehicle.angularVelocity = (vehicle.angularVelocity || 0) * Math.max(0, 1.0 - 2.0 * dt);

      // Coulomb tire sliding friction scrubbing linear momentum
      const curSpeed = Math.hypot(vehicle.vx, vehicle.vy);
      if (curSpeed > 1.2) {
        const tireFrictionDecel = (vehicle.isParked ? 240 : 150) * dt; // px/s^2 tire friction drag
        const newSpeed = Math.max(0, curSpeed - tireFrictionDecel);
        const speedRatio = newSpeed / curSpeed;
        vehicle.vx *= speedRatio;
        vehicle.vy *= speedRatio;
        vehicle.speed = newSpeed;

        // Mark continuous high-speed spinout state for unified post-step multi-wheel ribbon tracker
        if (curSpeed > 28) {
          (vehicle as any)._aiTrackState = {
            isSkidding: true,
            slipRatio: Math.min(1.3, 0.55 + curSpeed / 120),
            absPulse: false,
          };
        }
      } else {
        vehicle.vx = 0;
        vehicle.vy = 0;
        vehicle.speed = 0;
        vehicle.angularVelocity = 0;
        vehicle.spinoutTimer = 0;
      }
    } else {
      if ((vehicle.pushedTimer && vehicle.pushedTimer > 0) || (vehicle.spinoutTimer && vehicle.spinoutTimer > 0) || (vehicle.stunnedTimer && vehicle.stunnedTimer > 0) || vehicle.isParked || (!vehicle.isPlayerControlled && isVehicleDisabledOrCrashed(vehicle))) {
        // Pushed, stunned, parked-under-impact, or disabled/crashed NPC: physics momentum and asphalt Coulomb tire friction
        vehicle.targetSpeed = 0;
        vehicle.idmAcceleration = 0;
        const cosA = Math.cos(vehicle.angle);
        const sinA = Math.sin(vehicle.angle);
        const curSpeed = Math.hypot(vehicle.vx, vehicle.vy);
        if (curSpeed > 0.8) {
          const tireFrictionDecel = (vehicle.isParked ? 420 : 340) * dt; // px/s^2 natural Coulomb tire drag on asphalt
          const newSpeed = Math.max(0, curSpeed - tireFrictionDecel);
          const ratio = newSpeed / curSpeed;
          vehicle.vx *= ratio;
          vehicle.vy *= ratio;
          vehicle.speed = vehicle.vx * cosA + vehicle.vy * sinA;
          vehicle.lateralVelocity = -vehicle.vx * sinA + vehicle.vy * cosA;
          (vehicle as any).lateralSlip = vehicle.lateralVelocity;

          // Continuous pushed/disabled skid state for unified multi-wheel tracker
          if (curSpeed > 32) {
            (vehicle as any)._aiTrackState = {
              isSkidding: true,
              slipRatio: Math.min(1.25, 0.50 + curSpeed / 135),
              absPulse: false,
            };
          }
        } else {
          vehicle.vx = 0;
          vehicle.vy = 0;
          vehicle.speed = 0;
          vehicle.lateralVelocity = 0;
          vehicle.angularVelocity = 0;
        }

        // Apply angular rotation during spinout
        if (Math.abs(vehicle.angularVelocity || 0) > 0.01) {
          vehicle.angle += (vehicle.angularVelocity || 0) * dt;
          vehicle.angle = ((vehicle.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
          // Natural tire yaw friction damping
          vehicle.angularVelocity = (vehicle.angularVelocity || 0) * Math.max(0, 1.0 - 3.2 * dt);
        }

        if (!vehicle.isPlayerControlled && isVehicleDisabledOrCrashed(vehicle)) {
          vehicle.aiState = 'stopping_obstacle';
          vehicle.turnSignal = 'hazard';
          vehicle.brakeLightsOn = true;
          if (vehicle.engineState) {
            vehicle.engineState.engineRunning = false;
            vehicle.engineState.engineRPM = 0;
          }
        }
      } else {
        // Smooth, gentle acceleration and polite braking for AI
        const speedScaleFactor = SPEED_KMH_TO_PX_S / 2.7778; // 1.6
        const accelRate = 90 * speedScaleFactor; // px/s^2 (no rapid jerking or shoving)
        const brakeRate = 180 * speedScaleFactor; // px/s^2

        if (vehicle.aiState === 'reversing') {
          // Smoothly reverse
          if (vehicle.speed > vehicle.targetSpeed) {
            vehicle.speed = Math.max(vehicle.targetSpeed, vehicle.speed - accelRate * 1.2 * dt);
          } else {
            vehicle.speed = Math.min(vehicle.targetSpeed, vehicle.speed + accelRate * dt);
          }
          vehicle.brakeLightsOn = false;
          vehicle.isReversing = true;
        } else {
          vehicle.isReversing = vehicle.speed * PX_S_TO_SPEED_KMH < -0.7;
          if (vehicle.idmAcceleration !== undefined) {
            const isWetRoad = world.weather === 'rain' || world.weather === 'storm';
            const maxPhysicalTireDecel = isWetRoad ? -465 : -620;
            const effectiveIdmAccel = Math.max(maxPhysicalTireDecel, vehicle.idmAcceleration);

            // IDM Controlled speed and brake lights
            vehicle.speed = Math.max(0, vehicle.speed + effectiveIdmAccel * dt);
            // AI на целевой нулевой скорости не должен «кролиться» от
            // микроскопического плюса IDM: иначе стоящая машина дрожит и едет.
            if ((vehicle.targetSpeed || 0) <= 0.25 && vehicle.speed < 0.6) {
              vehicle.speed = 0;
              vehicle.idmAcceleration = 0;
            }
            vehicle.brakeLightsOn = effectiveIdmAccel < -20 * speedScaleFactor || vehicle.speed * PX_S_TO_SPEED_KMH < 1.4;

            // Continuous emergency braking tire tracks (modern AI cars use ABS cadence)
            if (effectiveIdmAccel < -340 && vehicle.speed > 38) {
              (vehicle as any)._aiTrackState = {
                isSkidding: true,
                slipRatio: Math.min(1.1, Math.abs(effectiveIdmAccel) / 620),
                absPulse: !cfg?.type.includes('classic') && !cfg?.type.includes('soviet') && !cfg?.type.includes('truck'),
              };
            }
          } else {
            if (vehicle.speed < vehicle.targetSpeed) {
              vehicle.speed = Math.min(vehicle.targetSpeed, vehicle.speed + accelRate * dt);
              vehicle.brakeLightsOn = false;
            } else if (vehicle.speed > vehicle.targetSpeed) {
              vehicle.speed = Math.max(vehicle.targetSpeed, vehicle.speed - brakeRate * dt);
              vehicle.brakeLightsOn = ((vehicle.speed - vehicle.targetSpeed) * PX_S_TO_SPEED_KMH > 3.6) || (vehicle.targetSpeed * PX_S_TO_SPEED_KMH < 1.8);
            } else {
              vehicle.brakeLightsOn = false;
            }
          }
        }

        // Kinematic velocity aligned with vehicle heading and rear-axle pivot rotation
        const { rearAxleDist: npcRearAxleDist } = getVehicleAxleGeometry(vehicle);
        const velAngle = typeof (vehicle as any)._aiMidAngle === 'number' ? (vehicle as any)._aiMidAngle : vehicle.angle;
        (vehicle as any)._aiMidAngle = undefined;
        const cosA = Math.cos(velAngle);
        const sinA = Math.sin(velAngle);
        let yawRate = vehicle.angularVelocity || 0;
        if (Math.abs(vehicle.speed) < 0.5) {
          yawRate = 0;
          vehicle.angularVelocity = 0;
        }
        vehicle.vx = cosA * vehicle.speed - sinA * (yawRate * npcRearAxleDist);
        vehicle.vy = sinA * vehicle.speed + cosA * (yawRate * npcRearAxleDist);

        if (Math.abs(vehicle.speed) < 0.1 && yawRate === 0 && (!vehicle.knockbackVx || Math.abs(vehicle.knockbackVx) < 0.1) && (!vehicle.knockbackVy || Math.abs(vehicle.knockbackVy) < 0.1)) {
          vehicle.vx = 0;
          vehicle.vy = 0;
        }
      }
    }
  }

  // --- PROGRESSIVE MULTI-FRAME CRUMPLE ZONE CUSHIONING & DECELERATION ---
  if (!options?.skipMotionAndCollisions) {
    stepVehicleActiveCrumple(vehicle, world, dt);
  }

  // Update position with combined engine velocity and physical knockback momentum
  const totalVx = vehicle.vx + (vehicle.knockbackVx || 0);
  const totalVy = vehicle.vy + (vehicle.knockbackVy || 0);
  const moveX = totalVx * dt;
  const moveY = totalVy * dt;
  const moveDist = Math.hypot(moveX, moveY);

  // Swept building check для standalone-вызовов (вне substep solver).
  let sweptIntoBuilding = false;
  if (
    !options?.skipMotionAndCollisions &&
    moveDist > Math.max(8, vehicle.width * 0.45) &&
    !vehicle.activeCrumple &&
    nearbyBuildings.length > 0 &&
    Number.isFinite(moveX) &&
    Number.isFinite(moveY)
  ) {
    const sampleStep = Math.max(3, Math.min(8, vehicle.width * 0.25));
    const steps = Math.min(48, Math.ceil(moveDist / sampleStep));
    if (steps > 1) {
      const startX = vehicle.x;
      const startY = vehicle.y;
      for (let s = 1; s <= steps; s++) {
        vehicle.x = startX + moveX * (s / steps);
        vehicle.y = startY + moveY * (s / steps);
        let hit = false;
        for (const bld of nearbyBuildings) {
          if (checkCarBuildingCollision(vehicle, bld).collided) {
            hit = true;
            break;
          }
        }
        if (!hit && vehicle.x >= 4800 && vehicle.x <= 5500 && vehicle.y >= 4800 && vehicle.y <= 5500) {
          for (const sub of GAS_STATION_STRUCTURAL_SUB_BOXES) {
            if (checkCarBoxCollision(vehicle, sub).collided) {
              hit = true;
              break;
            }
          }
        }
        if (hit) {
          sweptIntoBuilding = true;
          break;
        }
      }
      if (!sweptIntoBuilding) {
        vehicle.x = startX;
        vehicle.y = startY;
      }
    }
  }
  if (!options?.skipMotionAndCollisions && !sweptIntoBuilding) {
    vehicle.x += moveX;
    vehicle.y += moveY;
  }

  // Emit continuous multi-wheel volumetric tracks (all axles, duals, motos, tractors, rollers, AI & active vehicles)
  emitVehicleWheelTracks(vehicle, world, dt, player);
  (vehicle as any)._aiTrackState = undefined;
  (vehicle as any)._frameTrackCtx = undefined;

  // Smooth exponential decay of physics knockback & spin recoil (Cushioned tire friction dampening)
  if (vehicle.knockbackVx || vehicle.knockbackVy || vehicle.knockbackSpin) {
    const kDecay = Math.pow(0.008, dt);
    vehicle.knockbackVx = (vehicle.knockbackVx || 0) * kDecay;
    vehicle.knockbackVy = (vehicle.knockbackVy || 0) * kDecay;
    vehicle.knockbackSpin = (vehicle.knockbackSpin || 0) * Math.pow(0.015, dt);
    
    vehicle.angle += (vehicle.knockbackSpin || 0) * dt;

    if (Math.abs(vehicle.knockbackVx) < 0.1) vehicle.knockbackVx = 0;
    if (Math.abs(vehicle.knockbackVy) < 0.1) vehicle.knockbackVy = 0;
    if (Math.abs(vehicle.knockbackSpin) < 0.01) vehicle.knockbackSpin = 0;
  }
  if (vehicle.stunnedTimer && vehicle.stunnedTimer > 0) {
    vehicle.stunnedTimer -= dt;
    if (vehicle.stunnedTimer <= 0) vehicle.stunnedTimer = 0;
  }
  if (vehicle.pushedTimer && vehicle.pushedTimer > 0) {
    vehicle.pushedTimer -= dt;
    if (vehicle.pushedTimer <= 0) vehicle.pushedTimer = 0;
  }

  // --- WATER IMMERSION, HYDRODYNAMIC DRAG & REALISTIC HYDROLOCK (ГИДРОУДАР) ---
  const centerWaterDepth = getUniversalWaterDepthAt(world, vehicle.x, vehicle.y);
  vehicle.waterDepth = centerWaterDepth;

  const vCos = Math.cos(vehicle.angle);
  const vSin = Math.sin(vehicle.angle);

  // Calculate vehicle mass, ground clearance, and intake architecture
  const vType = vehicle.type as string;
  const vMass = (vehicle as any).mass || (cfg.mass || 1400);

  let intakeHeight = 0.65; // Default passenger car air intake (~65 cm)
  let intakeOffsetDist = (cfg.length || 45) * 0.35;
  let groundClearance = 0.18; // 18 cm ground clearance for sedans
  let isHeavyCommercial = false;

  if (['sports', 'supercar', 'coupe_gt', 'moto_sport', 'micro_car', 'moped_soviet', 'scooter'].includes(vType)) {
    intakeHeight = 0.52;
    groundClearance = 0.13;
  } else if (['hatchback', 'cabrio', 'hatch_hot'].includes(vType)) {
    intakeHeight = 0.60;
    groundClearance = 0.16;
  } else if (['station_wagon', 'sedan_classic', 'muscle', 'muscle_classic', 'limousine'].includes(vType)) {
    intakeHeight = 0.68;
    groundClearance = 0.18;
  } else if (['suv', 'suv_luxury', 'pickup', 'pickup_dually', 'pickup_heavy', 'offroad_hardcore'].includes(vType)) {
    intakeHeight = 2.15; // Snorkel / raised A-pillar intake (2.15m)
    intakeOffsetDist = 0;
    groundClearance = 0.38;
  } else if (['van', 'bus', 'bus_minibus', 'van_camper', 'gazelle_old', 'gazelle_business'].includes(vType)) {
    intakeHeight = 1.55;
    intakeOffsetDist = (cfg.length || 45) * 0.25;
    groundClearance = 0.26;
  } else if ([
    'truck_zil_dump', 'truck_semi', 'truck_water', 'truck_flatbed', 'delivery_truck'
  ].includes(vType)) {
    // Cabover and Heavy Trucks: High vertical air intake stack behind the cab near roof level!
    intakeHeight = 2.75;
    intakeOffsetDist = -(cfg.length || 45) * 0.15;
    groundClearance = 0.85; // Massive commercial tires & high axle clearance
    isHeavyCommercial = true;
  } else if (vType === 'tractor') {
    intakeHeight = 2.45;
    intakeOffsetDist = (cfg.length || 45) * 0.10;
    groundClearance = 0.70;
    isHeavyCommercial = true;
  }

  // Air intake & 4-corner hydrodynamic sampling coordinates
  const halfL = (cfg.length || 45) * 0.5;
  const halfW = (cfg.width || 22) * 0.5;
  const perpX = -vSin;
  const perpY = vCos;

  const frontIntakeX = vehicle.x + vCos * intakeOffsetDist;
  const frontIntakeY = vehicle.y + vSin * intakeOffsetDist;
  const rawFrontWaterDepth = getUniversalWaterDepthAt(world, frontIntakeX, frontIntakeY);

  const rearX = vehicle.x - vCos * (halfL * 0.82);
  const rearY = vehicle.y - vSin * (halfL * 0.82);
  const rawRearWaterDepth = getUniversalWaterDepthAt(world, rearX, rearY);

  // Sample left & right wheel tracks for asymmetric puddle / bank wedge pull
  const flX = vehicle.x + vCos * (halfL * 0.68) - perpX * (halfW * 0.85);
  const flY = vehicle.y + vSin * (halfL * 0.68) - perpY * (halfW * 0.85);
  const frX = vehicle.x + vCos * (halfL * 0.68) + perpX * (halfW * 0.85);
  const frY = vehicle.y + vSin * (halfL * 0.68) + perpY * (halfW * 0.85);
  const rlX = vehicle.x - vCos * (halfL * 0.68) - perpX * (halfW * 0.85);
  const rlY = vehicle.y - vSin * (halfL * 0.68) - perpY * (halfW * 0.85);
  const rrX = vehicle.x - vCos * (halfL * 0.68) + perpX * (halfW * 0.85);
  const rrY = vehicle.y - vSin * (halfL * 0.68) + perpY * (halfW * 0.85);

  const flWater = getUniversalWaterDepthAt(world, flX, flY);
  const frWater = getUniversalWaterDepthAt(world, frX, frY);
  const rlWater = getUniversalWaterDepthAt(world, rlX, rlY);
  const rrWater = getUniversalWaterDepthAt(world, rrX, rrY);

  const leftWaterDepth = (flWater + rlWater) * 0.5;
  const rightWaterDepth = (frWater + rrWater) * 0.5;
  const maxWheelWater = Math.max(flWater, frWater, rlWater, rrWater);

  // Dynamic bow wave elevation (water climbs up front grille ONLY when actually driving in water)
  const speedAbs = Math.abs(vehicle.speed);
  const fwdSign = vehicle.speed >= 0 ? 1 : -1;
  const dynamicBowWave = Math.min(0.35, (speedAbs * 0.05) ** 2 * 1.2);
  const frontWaterDepth = rawFrontWaterDepth > 0.02
    ? rawFrontWaterDepth + (fwdSign > 0 ? dynamicBowWave * Math.min(1, rawFrontWaterDepth / 0.18) : 0)
    : 0;
  const rearWaterDepth = rawRearWaterDepth > 0.02
    ? rawRearWaterDepth + (fwdSign < 0 ? dynamicBowWave * 0.75 * Math.min(1, rawRearWaterDepth / 0.18) : 0)
    : 0;

  vehicle.frontWaterDepth = frontWaterDepth;
  vehicle.rearWaterDepth = rearWaterDepth;
  vehicle.leftWaterDepth = leftWaterDepth;
  vehicle.rightWaterDepth = rightWaterDepth;

  if (maxWheelWater > 0.03 || centerWaterDepth > 0.03) {
    vehicle.wetCoatTimer = Math.max(vehicle.wetCoatTimer || 0, 12.0);
  } else if ((vehicle.wetCoatTimer || 0) > 0) {
    vehicle.wetCoatTimer = Math.max(0, (vehicle.wetCoatTimer || 0) - dt);
  }

  // Asymmetric Hydrodynamic Wedge Drag (driving one side through a deep puddle or river edge pulls steering toward deeper water)
  const lateralWaterDiff = rightWaterDepth - leftWaterDepth; // + means right side is deeper
  if (Math.abs(lateralWaterDiff) > 0.015 && speedAbs > 18 && !isWorldFreezing(world)) {
    const wedgeAsymmetry = Math.max(-0.6, Math.min(0.6, lateralWaterDiff));
    const massResistance = Math.min(1.0, 1450 / Math.max(600, vMass));
    const hydroYawTorque = wedgeAsymmetry * (speedAbs / 120) * 1.35 * massResistance * fwdSign;
    vehicle.angle += hydroYawTorque * dt;
    vehicle.angularVelocity = (vehicle.angularVelocity || 0) + hydroYawTorque * 0.45 * dt;
    // Asymmetric longitudinal drag from the water wedge
    const wedgeDrag = Math.abs(lateralWaterDiff) * (speedAbs * 0.38) * massResistance * dt;
    if (vehicle.speed > 0) vehicle.speed = Math.max(0, vehicle.speed - wedgeDrag);
    else if (vehicle.speed < 0) vehicle.speed = Math.min(0, vehicle.speed + wedgeDrag);
  }

  // Tire Hydroplaning / Aquaplaning onset at high speed over standing water (> 2cm depth)
  const speedKmh = speedAbs * PX_S_TO_SPEED_KMH;
  if (maxWheelWater > 0.02 && speedKmh > 52 && !isHeavyCommercial && !isWorldFreezing(world)) {
    const depthFactor = Math.min(1, (maxWheelWater - 0.02) / 0.14);
    const speedFactor = Math.min(1, (speedKmh - 52) / 48);
    vehicle.aquaplaneFactor = depthFactor * speedFactor;
    // Aquaplaning causes loss of lateral cornering grip & slight directional drift
    if (vehicle.aquaplaneFactor > 0.15) {
      const slipLerp = Math.min(1, vehicle.aquaplaneFactor * 2.5 * dt);
      vehicle.vx = vehicle.vx * (1 - slipLerp * 0.12);
      vehicle.vy = vehicle.vy * (1 - slipLerp * 0.12);
    }
  } else {
    vehicle.aquaplaneFactor = 0;
  }

  // Progressive Hydrolock & Water Ingestion Physics
  const eng = vehicle.engineState;
  if (eng) {
    const isIntakeInWaterZone = frontWaterDepth >= (intakeHeight - 0.15);

    if (isIntakeInWaterZone && eng.engineRunning && !eng.hydrolocked) {
      // Ingestion rate scales with depth over intake threshold and throttle
      const ingestionSeverity = Math.max(0.1, frontWaterDepth - (intakeHeight - 0.15));
      const waterIngestRate = (ingestionSeverity * 45.0 + (vehicle.speed > 20 ? 30.0 : 10.0));
      eng.waterInCylinders = Math.min(100, (eng.waterInCylinders || 0) + waterIngestRate * dt);

      // 1. Choking / Sputtering Phase (5% to 90% water in cylinders)
      if (eng.waterInCylinders >= 10 && eng.waterInCylinders < 95) {
        eng.engineKnocking = true;
        // Engine misfire and sudden loss of combustion torque
        if (Math.random() < 0.40) {
          eng.engineRPM = Math.max(300, (eng.engineRPM || 800) * 0.75);
        }

        // Exhaust / hood sputtering steam & water mist
        if (world && world.particles && Math.random() < 0.50) {
          world.particles.push({
            x: frontIntakeX + (Math.random() * 14 - 7),
            y: frontIntakeY + (Math.random() * 14 - 7),
            vx: (Math.random() - 0.5) * 20,
            vy: -15 - Math.random() * 20,
            radius: 2.0 + Math.random() * 2.5,
            color: '#e2e8f0',
            alpha: 0.70,
            life: 0,
            maxLife: 0.35 + Math.random() * 0.20,
            type: 'water_spray'
          });
        }
      }

      // 2. Definitive Hydrolock Phase (>= 95% water in cylinders)
      if (eng.waterInCylinders >= 95) {
        eng.hydrolocked = true;
        eng.waterInCylinders = 100;
        eng.engineRunning = false;
        eng.isStalled = true;
        eng.engineStalled = true;
        eng.isSeized = true;
        eng.engineRPM = 0;
        eng.engineHealth = Math.max(0, (eng.engineHealth ?? 100) - 50);
        eng.overheatingSteam = true;

        sound.playCollision(0.85, sound.vehicleSoundCoords(vehicle.x, vehicle.y, vehicle));

        // Burst of bubbling steam particles under hood
        if (world && world.particles) {
          for (let p = 0; p < 16; p++) {
            world.particles.push({
              x: frontIntakeX + (Math.random() * 20 - 10),
              y: frontIntakeY + (Math.random() * 20 - 10),
              vx: (Math.random() * 30 - 15),
              vy: -20 - Math.random() * 30,
              radius: 2.2 + Math.random() * 3.5,
              color: '#cbd5e1',
              alpha: 0.8,
              life: 0,
              maxLife: 0.45 + Math.random() * 0.35,
              type: 'water_spray'
            });
          }
        }
      }
    } else if (!eng.engineRunning && !eng.hydrolocked && frontWaterDepth > intakeHeight + 0.12) {
      // Submerged stationary vehicle: water seeps into cylinders gradually
      eng.waterInCylinders = Math.min(100, (eng.waterInCylinders || 0) + dt * 25);
      if (eng.waterInCylinders >= 70) {
        eng.hydrolocked = true;
        eng.isSeized = true;
      }
    }
  }

  // Fluid immersion dynamics: Drag, Progressive Cabin Flooding, Buoyancy & River Current Drift
  const effectiveHullDepth = Math.max(centerWaterDepth, (frontWaterDepth + rearWaterDepth) * 0.45);
  if (effectiveHullDepth > 0.05) {
    // 1. Progressive Cabin Flooding (water seeps through door seals, faster if windows are open or body is deformed)
    const doorSillHeight = groundClearance + 0.18;
    if (effectiveHullDepth > doorSillHeight) {
      const headPressure = effectiveHullDepth - doorSillHeight;
      const sealLeakMultiplier = (vehicle.windowOpen ? 2.8 : 1.0) + ((vehicle.damage && ((vehicle.damage.leftDent || 0) + (vehicle.damage.rightDent || 0) + (vehicle.damage.frontCrumple || 0) > 3)) ? 1.4 : 0);
      const targetCabinFill = Math.min(1.0, headPressure / 1.05);
      const currentCabinFill = vehicle.cabinWaterLevel || 0;
      if (currentCabinFill < targetCabinFill) {
        vehicle.cabinWaterLevel = Math.min(targetCabinFill, currentCabinFill + headPressure * 0.11 * sealLeakMultiplier * dt);
      }
      // If player is seated inside a flooding cabin, cold river water physically soaks their clothing
      if (player && (player.currentVehicleId === vehicle.id || (player as any).vehicleId === vehicle.id) && (vehicle.cabinWaterLevel || 0) > 0.15) {
        if (player.bodyState) {
          const cabinSoakRate = (vehicle.cabinWaterLevel || 0) * 38.0;
          player.bodyState.wetness = Math.min(100, (player.bodyState.wetness || 0) + cabinSoakRate * dt);
        }
      }
    } else if ((vehicle.cabinWaterLevel || 0) > 0) {
      // Water slowly drains out through floor/door drains in shallow water
      vehicle.cabinWaterLevel = Math.max(0, (vehicle.cabinWaterLevel || 0) - 0.04 * dt);
    }

    const cabinWater = vehicle.cabinWaterLevel || 0;

    // 2. Hydrodynamic Drag (Smooth progressive fluid drag proportional to depth, cabin water mass, and speed)
    const submergedFraction = isHeavyCommercial
      ? Math.min(1.0, Math.max(0, (effectiveHullDepth - groundClearance) / 1.8))
      : Math.min(1.0, Math.max(0, (effectiveHullDepth - groundClearance) / 1.0));
    vehicle.submergedFraction = submergedFraction;

    const hydroDrag = (submergedFraction * (75 + cabinWater * 45) + effectiveHullDepth * 35) * (1 + speedAbs * 0.035) * dt;
    if (vehicle.speed > 0) vehicle.speed = Math.max(0, vehicle.speed - hydroDrag);
    else if (vehicle.speed < 0) vehicle.speed = Math.min(0, vehicle.speed + hydroDrag);

    // 3. Realistic Buoyancy & Tire Contact Normal Force
    // An unflooded passenger cabin traps air and floats at ~0.95m; as cabinWaterLevel fills to 1.0, buoyancy is lost and the car settles on the riverbed!
    const baseFloatDepth = isHeavyCommercial ? 2.35 : (groundClearance + 0.78);
    const floodedFloatPenalty = isHeavyCommercial ? cabinWater * 0.55 : cabinWater * 1.45;
    const floatDepthThreshold = baseFloatDepth + floodedFloatPenalty;
    const isFloating = effectiveHullDepth >= floatDepthThreshold && cabinWater < 0.88;
    vehicle.isFloating = isFloating;

    const buoyantFraction = Math.min(1.0, effectiveHullDepth / Math.max(0.5, floatDepthThreshold));
    const tireNormalForceRatio = Math.max(0, 1.0 - buoyantFraction * (1.0 - cabinWater * 0.55));

    if (isFloating) {
      vehicle.speed *= Math.pow(0.92, dt * 60);
    }

    // 4. River Current Drift & Differential Bow/Stern Hydrodynamic Torque
    const riverCenter = getRiverWaterAt(vehicle.x, vehicle.y);
    const riverFront = getRiverWaterAt(frontIntakeX, frontIntakeY);
    const riverRear = getRiverWaterAt(rearX, rearY);

    if ((riverCenter.inWater || riverFront.inWater || riverRear.inWater) && !riverCenter.isBridge) {
      const avgCurVx = (riverCenter.currentVx * 0.5 + riverFront.currentVx * 0.25 + riverRear.currentVx * 0.25);
      const avgCurVy = (riverCenter.currentVy * 0.5 + riverFront.currentVy * 0.25 + riverRear.currentVy * 0.25);

      const currentDriftPush = isFloating
        ? 0.96
        : Math.max(0.04, (1.0 - tireNormalForceRatio) * 0.85 + (isHeavyCommercial ? 0.04 : 0.16) * Math.min(1.0, effectiveHullDepth * 0.45));

      vehicle.x += avgCurVx * currentDriftPush * dt;
      vehicle.y += avgCurVy * currentDriftPush * dt;

      // Differential current torque: if bow is in stronger current than stern (or vice versa), current rotates the hull!
      const frontCrossCurrent = (riverFront.currentVx * perpX + riverFront.currentVy * perpY) * Math.min(1, frontWaterDepth);
      const rearCrossCurrent = (riverRear.currentVx * perpX + riverRear.currentVy * perpY) * Math.min(1, rearWaterDepth);
      const diffTorque = (frontCrossCurrent - rearCrossCurrent) * 0.014 * (isFloating ? 1.4 : (1.0 - tireNormalForceRatio * 0.75));
      vehicle.angle += diffTorque * dt;

      // When floating, current exerts longitudinal weathercocking torque aligning vehicle with river flow
      if (isFloating && Math.hypot(avgCurVx, avgCurVy) > 1) {
        const riverAngle = Math.atan2(avgCurVy, avgCurVx);
        let aDiff = riverAngle - vehicle.angle;
        while (aDiff > Math.PI) aDiff -= Math.PI * 2;
        while (aDiff < -Math.PI) aDiff += Math.PI * 2;
        vehicle.angle += aDiff * 0.78 * dt;
      }
    }

    // 5. Hull Bow Corner Hydrodynamic Spray Sheets (when plowing through water)
    if (speedAbs > 14 && world && world.particles && Math.random() < 0.55) {
      const dirSign = vehicle.speed >= 0 ? 1 : -1;
      const bowLon = halfL * 0.76 * dirSign;
      for (const side of [-1, 1]) {
        const sideDepth = side < 0 ? leftWaterDepth : rightWaterDepth;
        if (sideDepth < 0.06) continue;
        const bx = vehicle.x + vCos * bowLon + perpX * (halfW * 0.92 * side) + (Math.random() * 5 - 2.5);
        const by = vehicle.y + vSin * bowLon + perpY * (halfW * 0.92 * side) + (Math.random() * 5 - 2.5);
        const outSpeed = (20 + Math.min(45, speedAbs * 0.35)) * (0.8 + Math.random() * 0.4);
        const svx = vehicle.vx * 0.35 + perpX * side * outSpeed - vCos * dirSign * (speedAbs * 0.16);
        const svy = vehicle.vy * 0.35 + perpY * side * outSpeed - vSin * dirSign * (speedAbs * 0.16);
        world.particles.push({
          x: bx,
          y: by,
          vx: svx,
          vy: svy,
          radius: 2.2 + Math.random() * 2.6,
          color: Math.random() > 0.45 ? '#e0f2fe' : '#bae6fd',
          alpha: Math.min(0.68, 0.32 + sideDepth * 0.45),
          initialAlpha: Math.min(0.68, 0.32 + sideDepth * 0.45),
          life: 0,
          maxLife: 0.28 + Math.random() * 0.18,
          type: 'water_spray',
          shapeSeed: (Math.random() * 1024) | 0,
          angle: Math.atan2(svy, svx),
          aspect: 1.4 + Math.random() * 0.4,
          underVehicle: false
        });
      }
    }
  } else {
    vehicle.isFloating = false;
    vehicle.submergedFraction = 0;
    if ((vehicle.cabinWaterLevel || 0) > 0) {
      vehicle.cabinWaterLevel = Math.max(0, (vehicle.cabinWaterLevel || 0) - 0.06 * dt);
    }
  }

  const rtPhase1 = getOrCreateVehicleCollisionRuntime(vehicle);
  rtPhase1.framePrevAngularVelocity = prevAngularVelocity;
  if (options?.skipMotionAndCollisions) {
    return;
  }

  setVehicleSubPrevPos(vehicle, vehicle.x - moveX, vehicle.y - moveY);
  clearVehicleStaticContacts(vehicle);

  // Frame-level deduplication for standalone single-vehicle callers
  const currentFrame = (world as any)._physicsFrameId || 0;
  if ((world as any)._lastResolvedFrame !== currentFrame || !(world as any)._resolvedCollisionPairs) {
    (world as any)._lastResolvedFrame = currentFrame;
    (world as any)._resolvedCollisionPairs = new Set<string>();
  }
  const resolvedPairs: Set<string> = (world as any)._resolvedCollisionPairs;
  const standaloneBldDmg = new Set<string>();
  const standaloneBldCrush = new Set<string>();
  const standaloneCarCrush = new Set<string>();

  resolveVehicleBuildingCollisions(vehicle, world, nearbyBuildings, dt, player, {
    allowDamage: true,
    positionOnly: false,
    damageDone: standaloneBldDmg,
    crushDone: standaloneBldCrush
  });

  for (const other of nearbyVehicles) {
    const pairKey = vehicle.id < other.id ? `${vehicle.id}_${other.id}` : `${other.id}_${vehicle.id}`;
    if (resolvedPairs.has(pairKey)) continue;
    const hit = resolveVehicleVehiclePair(vehicle, other, world, dt, player, {
      allowDamage: true,
      positionScale: 1.0,
      iter: 0,
      crushDone: standaloneCarCrush
    });
    if (hit) {
      resolvedPairs.add(pairKey);
    }
  }

  // Re-verify building clearance if car-car push moved vehicle into a wall
  resolveVehicleBuildingCollisions(vehicle, world, nearbyBuildings, dt, player, {
    allowDamage: true,
    positionOnly: false,
    damageDone: standaloneBldDmg,
    crushDone: standaloneBldCrush
  });

  finalizeVehicleSubstepPosture(vehicle, input, world, dt, prevAngularVelocity);
}

const stepScratchBldList: Building[] = [];
const stepScratchVehList: Vehicle[] = [];
const stepScratchPairSet = new Set<string>();
const stepScratchTrainHitSet = new Set<string>();
const stepScratchBldDmgSet = new Set<string>();
const stepScratchBldCrushSet = new Set<string>();
const stepScratchCarDmgSet = new Set<string>();
const stepScratchCarCrushSet = new Set<string>();
const stepScratchPropDmgSet = new Set<string>();
const stepScratchGuardrailHitSet = new Set<string>();

export function stepWorldVehiclesAndCollisions(
  world: GameWorld,
  input: InputState,
  dt: number,
  player: Player,
  options: StepWorldVehiclesOptions = {}
): Vehicle | null {
  const { vehGrid, bldGrid, propsGrid, treeGrid, isGuest = false, sleepMargin = 1400, resolveTrains } = options;
  (world as any)._lastPlayer = player;
  (world as any)._physicsFrameId = ((world as any)._physicsFrameId || 0) + 1;
  const frameId: number = (world as any)._physicsFrameId;

  let playerCar: Vehicle | null = null;
  const activeList: Vehicle[] = [];
  const activeSet = new Set<Vehicle>();

  for (let i = 0; i < world.vehicles.length; i++) {
    const veh = world.vehicles[i];
    if (veh.isPlayerControlled) {
      playerCar = veh;
    }

    if (!veh.isPlayerControlled && ((veh as any).isRemoteControlled || (isGuest && (veh as any).isSyncedTraffic))) {
      continue;
    }

    const dxP = veh.x - player.x;
    const dyP = veh.y - player.y;
    const distToPlayerSq = dxP * dxP + dyP * dyP;
    const isMoving =
      Math.abs(veh.speed) > 0.3 ||
      Math.abs(veh.vx || 0) > 0.3 ||
      Math.abs(veh.vy || 0) > 0.3 ||
      Math.abs(veh.knockbackVx || 0) > 0.2 ||
      Math.abs(veh.knockbackVy || 0) > 0.2 ||
      Boolean(veh.activeCrumple && veh.activeCrumple.timer > 0) ||
      (veh.pushedTimer || 0) > 0 ||
      (veh.spinoutTimer || 0) > 0 ||
      Boolean(veh.towedById) ||
      Boolean(veh.trailerId);

    if (!veh.isPlayerControlled && !isMoving && !(veh.id === 'grid_tbone_kamaz' && !veh.isParked) && distToPlayerSq > sleepMargin * sleepMargin) {
      continue;
    }

    if (
      !veh.isPlayerControlled &&
      !isMoving &&
      veh.isParked &&
      !veh.engineState?.engineRunning &&
      !veh.damage?.engineFire &&
      !veh.damage?.fuelTankFire &&
      !veh.damage?.cabinFire &&
      !veh.damage?.engineSmoking &&
      !veh.towedById &&
      !veh.trailerId &&
      veh.turnSignal === 'none' &&
      !veh.craneControlMode &&
      !veh.exOperatorMode &&
      (frameId % 30 !== 0)
    ) {
      const nearCheck = vehGrid ? vehGrid.queryRadius(veh.x, veh.y, 180, stepScratchVehList) : world.vehicles;
      let hasMovingNeighbor = false;
      for (let ni = 0; ni < nearCheck.length; ni++) {
        const nv = nearCheck[ni];
        if (nv !== veh && (nv.isPlayerControlled || Math.abs(nv.speed) > 0.5 || Math.abs(nv.vx || 0) > 0.5 || Math.abs(nv.vy || 0) > 0.5)) {
          hasMovingNeighbor = true;
          break;
        }
      }
      if (!hasMovingNeighbor) {
        continue;
      }
    }

    activeSet.add(veh);
    activeList.push(veh);
  }

  // Ensure any trailer attached to an active tractor is also inside activeList
  for (let i = 0; i < activeList.length; i++) {
    const v = activeList[i];
    if (v.trailerId) {
      const tr = world.vehicles.find(t => t.id === v.trailerId);
      if (tr && !activeSet.has(tr)) {
        activeSet.add(tr);
        activeList.push(tr);
      }
    }
  }

  // Phase 1: Acceleration, engine/transmission, steering, tires, hydrodynamics (without position integration)
  for (let i = 0; i < activeList.length; i++) {
    const veh = activeList[i];
    const nearCars = vehGrid ? vehGrid.queryRadius(veh.x, veh.y, 180, stepScratchVehList) : world.vehicles;
    const nearBlds = bldGrid ? bldGrid.queryRadius(veh.x, veh.y, 250, stepScratchBldList) : world.buildings;
    updateVehiclePhysics(
      veh,
      veh.isPlayerControlled ? input : null,
      world,
      nearBlds,
      nearCars,
      dt,
      player,
      { skipMotionAndCollisions: true }
    );
  }

  // Determine adaptive substep count based on peak displacement (~4.2px per substep)
  let maxDisp = 0;
  for (let i = 0; i < activeList.length; i++) {
    const v = activeList[i];
    const disp = Math.hypot((v.vx || 0) + (v.knockbackVx || 0), (v.vy || 0) + (v.knockbackVy || 0)) * dt;
    if (disp > maxDisp) maxDisp = disp;
  }
  const subSteps = Math.max(1, Math.min(10, Math.ceil(maxDisp / 4.2)));
  const subDt = dt / subSteps;

  // Pre-query building spatial grid for each active vehicle covering full frame sweep distance
  const bldQueryRadius = Math.max(250, Math.min(950, maxDisp + 260));
  const buildingCache = new Map<string, Building[]>();
  const getCachedBuildings = (veh: Vehicle): Building[] => {
    let cached = buildingCache.get(veh.id);
    if (!cached) {
      cached = bldGrid ? bldGrid.queryRadius(veh.x, veh.y, bldQueryRadius) : world.buildings;
      buildingCache.set(veh.id, cached);
    }
    return cached;
  };
  for (let i = 0; i < activeList.length; i++) {
    getCachedBuildings(activeList[i]);
  }

  // Phase 2: Substepped integration + iterative 4-pass rigid/softbody constraint solver
  const SOLVER_ITERATIONS = 4;
  for (let sub = 0; sub < subSteps; sub++) {
    stepScratchTrainHitSet.clear();
    stepScratchBldDmgSet.clear();
    stepScratchBldCrushSet.clear();
    stepScratchCarDmgSet.clear();
    stepScratchCarCrushSet.clear();
    stepScratchPropDmgSet.clear();
    stepScratchGuardrailHitSet.clear();

    // Advance free vehicles over subDt
    for (let i = 0; i < activeList.length; i++) {
      const v = activeList[i];
      setVehicleSubPrevPos(v, v.x, v.y);
      clearVehicleStaticContacts(v);
      if (!v.towedById) {
        v.x += ((v.vx || 0) + (v.knockbackVx || 0)) * subDt;
        v.y += ((v.vy || 0) + (v.knockbackVy || 0)) * subDt;
        vehGrid?.relocate(v);
      }
    }

    // Coupled trailer & towing rope kinematics stay synchronized per substep
    updateTrailerTowingPhysics(world, subDt, player, sub === subSteps - 1);
    updateTowingRopesPhysics(world, subDt, player);
    for (let i = 0; i < activeList.length; i++) {
      const v = activeList[i];
      if (v.towedById) {
        vehGrid?.relocate(v);
      }
    }

    for (let iter = 0; iter < SOLVER_ITERATIONS; iter++) {
      let anyContact = false;
      const posScale = iter === 0 ? 1.0 : 0.85;

      // 1. Trains (infinite mass)
      if (resolveTrains) {
        if (resolveTrains(activeList, subDt, iter, stepScratchTrainHitSet)) {
          anyContact = true;
          for (let i = 0; i < activeList.length; i++) {
            vehGrid?.relocate(activeList[i]);
          }
        }
      }

      // 2. Buildings, gas station islands & world bounds
      for (let i = 0; i < activeList.length; i++) {
        const v = activeList[i];
        if (!v.isPlayerControlled && ((v as any).isRemoteControlled || (isGuest && (v as any).isSyncedTraffic))) {
          continue;
        }
        if (resolveVehicleBuildingCollisions(v, world, getCachedBuildings(v), subDt, player, {
          allowDamage: true,
          positionOnly: iter > 0,
          damageDone: stepScratchBldDmgSet,
          crushDone: stepScratchBldCrushSet
        })) {
          anyContact = true;
          vehGrid?.relocate(v);
        }
      }

      // 3. Props, trees & guardrails
      if (stepWorldPropsAndGuardrails(world, player, subDt, vehGrid, propsGrid, {
        positionOnly: iter > 0,
        allowDamage: true,
        skipDynamicIntegration: iter > 0,
        vehicles: activeList,
        skipPlayer: sub > 0 || iter > 0,
        propDamageDone: stepScratchPropDmgSet,
        guardrailHitDone: stepScratchGuardrailHitSet,
        treeGrid
      })) {
        anyContact = true;
        for (let i = 0; i < activeList.length; i++) {
          vehGrid?.relocate(activeList[i]);
        }
      }

      // 4. Vehicle-to-Vehicle pairs (wakes dormant parked/AI cars into activeList on impact)
      stepScratchPairSet.clear();
      for (let i = 0; i < activeList.length; i++) {
        const v = activeList[i];
        if (!v.isPlayerControlled && ((v as any).isRemoteControlled || (isGuest && (v as any).isSyncedTraffic))) {
          continue;
        }
        const queryR = Math.max(185, (v.length || 50) + 95);
        const nearVehs = vehGrid ? vehGrid.queryRadius(v.x, v.y, queryR, stepScratchVehList) : world.vehicles;
        for (let ni = 0; ni < nearVehs.length; ni++) {
          const other = nearVehs[ni];
          if (other === v || other.id === v.id) continue;
          const pairKey = v.id < other.id ? `${v.id}_${other.id}` : `${other.id}_${v.id}`;
          if (stepScratchPairSet.has(pairKey)) continue;
          stepScratchPairSet.add(pairKey);

          const hit = resolveVehicleVehiclePair(v, other, world, subDt, player, {
            allowDamage: true,
            positionScale: posScale,
            iter,
            damageDone: stepScratchCarDmgSet,
            crushDone: stepScratchCarCrushSet
          });
          if (hit) {
            anyContact = true;
            if (!activeSet.has(other)) {
              activeSet.add(other);
              activeList.push(other);
              setVehicleSubPrevPos(other, other.x, other.y);
              getCachedBuildings(other);
            }
            vehGrid?.relocate(v);
            vehGrid?.relocate(other);
          }
        }
      }

      if (iter === 0 && !anyContact) {
        break;
      }
    }
  }

  // Phase 3: Active crumple & node-beam continuous crush, final posture, anti-creep hold, rotational sync, bounds & grid
  for (let i = 0; i < activeList.length; i++) {
    const v = activeList[i];
    stepVehicleActiveCrumple(v, world, dt);
    const rt = vehicleCollisionRuntimeMap.get(v);
    const prevOmega = rt ? rt.framePrevAngularVelocity : (v.angularVelocity || 0);
    finalizeVehicleSubstepPosture(v, v.isPlayerControlled ? input : null, world, dt, prevOmega);
    vehGrid?.relocate(v);
  }

  return playerCar;
}

function measureContactFrontierAlongNormal(
  vehicle: Vehicle,
  c: NonNullable<Vehicle['activeCrumple']>
): number | null {
  if (isArticulatedRoller(vehicle)) return null;
  const perimCount = collectLiveVehiclePerimeter(vehicle, scratchLivePerimX, scratchLivePerimY);
  if (perimCount < 8) return null;

  const cosA = Math.cos(vehicle.angle);
  const sinA = Math.sin(vehicle.angle);
  const nX = c.normalX;
  const nY = c.normalY;

  if (c.isNarrowImpact) {
    const r = Math.max(1.5, (c.contactWidthPx ?? 6.4) * 0.5);
    const ox = c.contactX - nX * r;
    const oy = c.contactY - nY * r;
    for (let i = 0; i < perimCount; i++) {
      const lx = scratchLivePerimX[i];
      const ly = scratchLivePerimY[i];
      scratchPolyWX[i] = vehicle.x + lx * cosA - ly * sinA;
      scratchPolyWY[i] = vehicle.y + lx * sinA + ly * cosA;
    }
    let minDistSq = Infinity;
    for (let i = 0; i < perimCount; i++) {
      const j = (i + 1) % perimCount;
      const ax = scratchPolyWX[i];
      const ay = scratchPolyWY[i];
      const abx = scratchPolyWX[j] - ax;
      const aby = scratchPolyWY[j] - ay;
      const lenSq = abx * abx + aby * aby;
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((ox - ax) * abx + (oy - ay) * aby) / lenSq)) : 0;
      const dx = ox - (ax + t * abx);
      const dy = oy - (ay + t * aby);
      const dSq = dx * dx + dy * dy;
      if (dSq < minDistSq) minDistSq = dSq;
    }
    return Number.isFinite(minDistSq) ? Math.sqrt(minDistSq) - r : null;
  }

  const tX = -nY;
  const tY = nX;
  const cS = (c.contactX - vehicle.x) * tX + (c.contactY - vehicle.y) * tY;
  const patchHalf = Math.max(2.0, (c.contactWidthPx ?? vehicle.width * 0.8) * 0.42);
  const sLo = cS - patchHalf;
  const sHi = cS + patchHalf;

  let minPatchProj = Infinity;
  let minAnyProj = Infinity;
  for (let i = 0; i < perimCount; i++) {
    const lx0 = scratchLivePerimX[i];
    const ly0 = scratchLivePerimY[i];
    const rx0 = lx0 * cosA - ly0 * sinA;
    const ry0 = lx0 * sinA + ly0 * cosA;
    const proj0 = rx0 * nX + ry0 * nY;
    const s0 = rx0 * tX + ry0 * tY;
    if (proj0 < minAnyProj) minAnyProj = proj0;
    if (s0 >= sLo && s0 <= sHi && proj0 < minPatchProj) {
      minPatchProj = proj0;
    }

    const j = (i + 1) % perimCount;
    const lx1 = scratchLivePerimX[j];
    const ly1 = scratchLivePerimY[j];
    const rx1 = lx1 * cosA - ly1 * sinA;
    const ry1 = lx1 * sinA + ly1 * cosA;
    const proj1 = rx1 * nX + ry1 * nY;
    const s1 = rx1 * tX + ry1 * tY;

    let tMin = 0;
    let tMax = 1;
    const ds = s1 - s0;
    if (Math.abs(ds) > 1e-6) {
      const ta = (sLo - s0) / ds;
      const tb = (sHi - s0) / ds;
      tMin = Math.max(0, Math.min(ta, tb));
      tMax = Math.min(1, Math.max(ta, tb));
      if (tMin <= tMax) {
        const pA = proj0 + (proj1 - proj0) * tMin;
        const pB = proj0 + (proj1 - proj0) * tMax;
        if (pA < minPatchProj) minPatchProj = pA;
        if (pB < minPatchProj) minPatchProj = pB;
      }
    }
  }
  const best = Number.isFinite(minPatchProj) ? minPatchProj : minAnyProj;
  return Number.isFinite(best) ? best : null;
}

function stepVehicleActiveCrumple(vehicle: Vehicle, world: GameWorld, dt: number): void {
  if (!vehicle.activeCrumple || vehicle.activeCrumple.timer <= 0) {
    return;
  }
  const c = vehicle.activeCrumple;

  if (c.timer > 0) {
    c.timer = Math.max(0, c.timer - dt);
  }
  const progress = c.totalDuration > 0 ? (1 - c.timer / c.totalDuration) : 1.0;

  const frontBefore = measureContactFrontierAlongNormal(vehicle, c);
  const strokePhase = advanceCrashStroke(vehicle, dt);
  stepNodeBeamContinuousContact(vehicle, dt, world);
  const frontAfter = measureContactFrontierAlongNormal(vehicle, c);

  if (frontBefore !== null && frontAfter !== null) {
    const retract = frontAfter - frontBefore;
    if (retract > 0.001 && Number.isFinite(retract)) {
      if (!c.preserveVelocity) {
        const sepVel = vehicle.vx * c.normalX + vehicle.vy * c.normalY;
        if (sepVel <= 15) {
          vehicle.x -= c.normalX * retract;
          vehicle.y -= c.normalY * retract;
        }
      } else if (c.pairVehicleId && world.vehicles) {
        const partner = world.vehicles.find(v => v.id === c.pairVehicleId);
        if (partner) {
          const relSepVel = ((vehicle.vx || 0) - (partner.vx || 0)) * c.normalX + ((vehicle.vy || 0) - (partner.vy || 0)) * c.normalY;
          if (relSepVel < 18) {
            const backBlock = getWallBackingForNormal(getVehicleStaticContacts(vehicle), -c.normalX, -c.normalY).block;
            if (backBlock > 0.35) {
              partner.x += c.normalX * retract;
              partner.y += c.normalY * retract;
            } else {
              vehicle.x -= c.normalX * retract;
              vehicle.y -= c.normalY * retract;
            }
          }
        }
      }
    }
  }

  if (!c.preserveVelocity) {
    let phaseSpeed: number;
    if (strokePhase !== undefined) {
      phaseSpeed = strokePhase;
    } else if (progress < 0.72) {
      const compressProgress = progress / 0.72;
      const decel = Math.cos(compressProgress * Math.PI * 0.5);
      phaseSpeed = (c.initialNormalSpeed !== undefined ? c.initialNormalSpeed : c.initialSpeed) * decel;
    } else {
      const reboundProgress = (progress - 0.72) / 0.28;
      phaseSpeed = c.reboundSpeed * Math.sin(reboundProgress * Math.PI * 0.5);
    }

    if (c.initialNormalSpeed !== undefined) {
      const nX = c.normalX;
      const nY = c.normalY;
      const tX = -c.normalY;
      const tY = c.normalX;
      const tanVel = (c.initialTangentialSpeed ?? 0) * Math.max(0, 1.0 - 1.5 * dt);
      c.initialTangentialSpeed = tanVel;
      vehicle.vx = -nX * phaseSpeed + tX * tanVel;
      vehicle.vy = -nY * phaseSpeed + tY * tanVel;
      const cCos = Math.cos(vehicle.angle);
      const cSin = Math.sin(vehicle.angle);
      vehicle.speed = vehicle.vx * cCos + vehicle.vy * cSin;
      const lat = -vehicle.vx * cSin + vehicle.vy * cCos;
      vehicle.lateralVelocity = lat;
      (vehicle as any).lateralSlip = lat;
    } else {
      vehicle.speed = phaseSpeed;
      vehicle.vx = Math.cos(vehicle.angle) * vehicle.speed;
      vehicle.vy = Math.sin(vehicle.angle) * vehicle.speed;
      if (vehicle.lateralVelocity) {
        vehicle.lateralVelocity *= Math.max(0, 1.0 - 1.2 * dt);
        (vehicle as any).lateralSlip = vehicle.lateralVelocity;
      }
    }
  }

  if (Math.abs(c.initialSpeed) > 30 && Math.random() < 0.65 && world.particles) {
    const spkAngle = Math.atan2(c.normalY, c.normalX) + (Math.random() - 0.5) * 1.5;
    const spkSpeed = 50 + Math.random() * 95;
    world.particles.push({
      x: c.contactX + (Math.random() - 0.5) * 6,
      y: c.contactY + (Math.random() - 0.5) * 6,
      vx: Math.cos(spkAngle) * spkSpeed,
      vy: Math.sin(spkAngle) * spkSpeed,
      radius: 0.8 + Math.random() * 1.2,
      color: '#ffffff',
      secondaryColor: Math.random() > 0.35 ? '#fef08a' : '#fbbf24',
      alpha: 1.0,
      life: 0,
      maxLife: 0.10 + Math.random() * 0.15,
      type: 'spark',
      streakLength: 0.045,
      z: 0.5 + Math.random() * 0.7,
      vz: 10 + Math.random() * 20,
      bounces: 1
    });
  }

  if (c.timer <= 0) {
    vehicle.activeCrumple = undefined;
  }
}

export function updateDetachedParts(world: GameWorld, dt: number) {
  if (!world.detachedParts || world.detachedParts.length === 0) return;

  const parts = world.detachedParts;
  let writeIdx = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    p.life += dt;
    if (p.life > p.maxLife) continue;

    // Motion & Asphalt Friction
    const spd = Math.hypot(p.vx, p.vy);
    const fric = Math.pow(0.91, dt * 60);
    p.vx *= fric;
    p.vy *= fric;
    p.angularVelocity *= Math.pow(0.86, dt * 60);

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.angle += p.angularVelocity * dt;

    // Spark trails when sliding fast on asphalt
    if (spd > 15 && world.particles && Math.random() < 0.65) {
      world.particles.push({
        x: p.x + (Math.random() * p.length - p.length / 2),
        y: p.y + (Math.random() * p.width - p.width / 2),
        vx: -p.vx * 0.45 + (Math.random() - 0.5) * 25,
        vy: -p.vy * 0.45 + (Math.random() - 0.5) * 25,
        radius: 0.8 + Math.random() * 1.1,
        color: '#ffffff',
        secondaryColor: Math.random() < 0.7 ? '#fef08a' : '#fbbf24',
        alpha: 1.0,
        life: 0,
        maxLife: 0.12 + Math.random() * 0.16,
        type: 'spark',
        streakLength: 0.045,
        z: 0.4 + Math.random() * 0.6,
        vz: 8 + Math.random() * 18,
        bounces: 1
      });
    }

    // Retain active part
    parts[writeIdx++] = p;
  }
  parts.length = writeIdx;
}

export function updateSkidMarksAndParticles(world: GameWorld, player: Player, dt: number, skipTrailersAndRopes: boolean = false) {
  (world as any)._lastPlayer = player;

  // Handle micro-stutter frame freeze on heavy impact
  if (world.impactFreezeTimer && world.impactFreezeTimer > 0) {
    world.impactFreezeTimer -= dt;
    dt = dt * 0.15; // Slow down simulation tick during freeze frame
  }

  // Update physical detached body parts (hoods, bumpers, doors)
  updateDetachedParts(world, dt);

  // 0. Update atmospheric wind vector and thermodynamic temperature state
  updateWorldWind(world, dt);
  const atmo = getAtmosphereState(world, world.timeHour);
  const wind = atmo.wind;
  const outsideTemp = atmo.outsideTemp;
  const condFactor = atmo.condensationFactor;
  const windSpeed = wind.speed * (wind.gust ?? 1.0);

  // Skid marks fade (O(N) in-place retention, zero splice overhead)
  // Deep offroad ruts remain carved into the soil significantly longer than faint surface tire marks,
  // while wind erodes dry sand tracks and rain washes carried mud/water tracks!
  const smList = world.skidMarks;
  const smLen = smList.length;
  let smWrite = 0;
  const isRainingNow = world.weather === 'rain' || world.weather === 'storm';
  const windErosionBoost = Math.min(2.4, 1.0 + (windSpeed / 85.0) * 0.95);
  for (let i = 0; i < smLen; i++) {
    const sm = smList[i];
    let decayRate = (sm.depth && sm.depth > 0.05) ? (0.0045 / Math.max(0.35, sm.depth)) : 0.013;
    if (sm.surfaceType === 'sand' || sm.trackKind === 'sand_carry') {
      // Wind-driven sand saltation gradually fills in sandy ruts and blows away sand tracks
      decayRate *= windErosionBoost * 1.45;
    } else if (sm.trackKind === 'wet_carry') {
      decayRate = isRainingNow ? 0.025 : 0.042 * windErosionBoost;
    } else if (sm.trackKind === 'mud_carry') {
      decayRate = isRainingNow ? 0.028 : 0.011;
    }
    if (isRainingNow && sm.depth && sm.depth > 0.08) {
      sm.isWet = true; // Rain fills sunken offroad wheel ruts with standing water sheen
    }
    sm.alpha -= dt * decayRate;
    if (sm.alpha > 0.01) {
      smList[smWrite++] = sm;
    }
  }
  smList.length = smWrite;

  const maxMarks = Math.max(100, performanceConfig.skidMarksLimit || 1500);
  if (smList.length > maxMarks) {
    const dropCount = smList.length - maxMarks;
    for (let i = 0; i < maxMarks; i++) {
      smList[i] = smList[i + dropCount];
    }
    smList.length = maxMarks;
  }

  // Weather-aware decay & snow infill for player/NPC/animal footprints
  updateGroundFootprints(world, dt, windSpeed);

  // Fluid Stains aging & drying & BURNING dynamics
  if (!world.stains) world.stains = [];
  const newlyIgnited = new Set<string>();

  const stainsList = world.stains;
  const stainsLen = stainsList.length;
  let stWrite = 0;

  for (let i = 0; i < stainsLen; i++) {
    const st = stainsList[i];
    const dxSt = st.x - player.x;
    const dySt = st.y - player.y;
    const isStainNear = (dxSt * dxSt + dySt * dySt <= 1960000); // 1400^2 px

    if (st.onFire) {
      // Fuel/oil burns: increase fire intensity quickly
      st.fireIntensity = Math.min(1.0, (st.fireIntensity || 0.1) + dt * 2.0);

      if (st.type === 'fuel' || st.type === 'alcohol') {
        st.life += dt * (st.type === 'alcohol' ? 30 : 25); // volatile spirits & gasoline burn briskly
        st.radius = Math.min(st.maxRadius, st.radius + dt * 1.5);
        const ratio = st.life / st.maxLife;
        if (ratio > 0.5) {
          st.radius = Math.max(0.1, st.radius - dt * 2.5);
        }
      } else if (st.type === 'diesel') {
        st.life += dt * 14; // heavy diesel burns steadier and slower than gasoline
        st.radius = Math.min(st.maxRadius, st.radius + dt * 0.9);
        const ratio = st.life / st.maxLife;
        if (ratio > 0.55) {
          st.radius = Math.max(0.1, st.radius - dt * 1.6);
        }
      } else if (st.type === 'oil' || st.type === 'culinary_oil') {
        st.life += dt * (st.type === 'culinary_oil' ? 10 : 8); // oils burn more slowly and thickly
        st.radius = Math.min(st.maxRadius, st.radius + dt * 0.5);
        const ratio = st.life / st.maxLife;
        if (ratio > 0.6) {
          st.radius = Math.max(0.1, st.radius - dt * 1.0);
        }
      } else {
        // aqueous / non-flammable liquids and solids cannot sustain open fire
        st.onFire = false;
        st.fireIntensity = 0;
      }

      // Flames and near-field smoke crown are rendered via GpuFireRenderer WebGL2 volumetric shader.
      // Emit billowing overhead top-down pyrolysis smoke clouds and sparse embers that drift with horizontal wind.
      if (isStainNear) {
        const smokeMult = st.type === 'alcohol' ? 1.2 : st.type === 'fuel' ? 6.2 : st.type === 'diesel' ? 7.8 : 7.4;
        const stainSmokeChance = smokeMult * dt * (0.45 + 0.55 * (st.fireIntensity || 0.5));
        if (Math.random() < stainSmokeChance) {
          const eddyAng = Math.random() * Math.PI * 2;
          const eddySpd = 4 + Math.random() * 10;
          world.particles.push({
            x: st.x + (Math.random() * st.radius * 0.85 - st.radius * 0.425),
            y: st.y + (Math.random() * st.radius * 0.85 - st.radius * 0.425),
            vx: Math.cos(eddyAng) * eddySpd + wind.vx * 0.52,
            vy: Math.sin(eddyAng) * eddySpd + wind.vy * 0.52,
            z: 2.0,
            radius: 7.5 + st.radius * 0.65 + Math.random() * 5.5,
            color: (st.type === 'oil' || st.type === 'diesel') ? '#0b0f17' : '#18202c',
            secondaryColor: st.type === 'alcohol' ? '#60a5fa' : '#f97316',
            alpha: st.type === 'alcohol' ? 0.35 : 0.86,
            initialAlpha: st.type === 'alcohol' ? 0.35 : 0.86,
            life: 0,
            maxLife: 1.85 + Math.random() * 0.95,
            type: 'engine_smoke',
            tempC: 360,
            buoyancy: 26,
            expansionRate: 14.5
          });
        }

        // Occasional 360-degree radially ejecting incandescent carbon embers
        if (st.type !== 'alcohol' && Math.random() < 1.8 * dt * (st.fireIntensity || 0.5)) {
          const spAng = Math.random() * Math.PI * 2;
          const spSpd = 14 + Math.random() * 34;
          world.particles.push({
            x: st.x + (Math.random() * st.radius - st.radius * 0.5),
            y: st.y + (Math.random() * st.radius - st.radius * 0.5),
            vx: Math.cos(spAng) * spSpd + wind.vx * 0.55,
            vy: Math.sin(spAng) * spSpd + wind.vy * 0.55,
            z: 2.0,
            vz: 28 + Math.random() * 24,
            radius: 0.9 + Math.random() * 1.4,
            color: '#fef08a',
            alpha: 0.95,
            life: 0,
            maxLife: 0.22 + Math.random() * 0.24,
            type: 'spark'});
        }
      }

      // SPREAD FIRE TO NEIGHBORING FLAMMABLE STAINS (chain reaction!)
      if (st.fireIntensity > 0.45) {
        for (let j = 0; j < stainsLen; j++) {
          const other = stainsList[j];
          const isOtherFlammable = other.type === 'fuel' || other.type === 'diesel' || other.type === 'oil' || other.type === 'culinary_oil' || other.type === 'alcohol';
          if (other !== st && !other.onFire && !newlyIgnited.has(other.id) && isOtherFlammable) {
            const dx = other.x - st.x;
            const dy = other.y - st.y;
            const distSq = dx * dx + dy * dy;
            const spreadDist = st.radius + other.radius + 3.0; // Must be in physical overlap + tiny 3px margin
            if (distSq < spreadDist * spreadDist) {
              // Gradual ignition delay (takes ~0.25s under direct contact to catch)
              if (Math.random() < 4.0 * dt) {
                other.onFire = true;
                other.fireIntensity = 0.1;
                newlyIgnited.add(other.id);
              }
            }
          }
        }
      }

      // SPREAD FIRE TO VEHICLES:
      // A burning puddle on the ground can ONLY ignite a vehicle IF:
      // 1. It is a FUEL / DIESEL / ALCOHOL puddle
      // 2. The puddle directly reaches the vehicle's fuel tank (getFuelTankLocalPoints)
      if ((st.type === 'fuel' || st.type === 'diesel' || st.type === 'alcohol') && st.fireIntensity > 0.4) {
        for (const car of world.vehicles) {
          if (!car.damage) {
            car.damage = createDefaultVehicleDamage(car.length, car.width);
          }
          if (!car.damage.isFullyBurnt && !car.damage.engineFire && !car.damage.underHoodSmolder && !car.damage.cabinFire && !car.damage.fuelTankFire) {
            const cosA = Math.cos(car.angle);
            const sinA = Math.sin(car.angle);
            // Баки стоят по-разному: у грузовиков по бортам, у мотоцикла под сиденьем
            const puddleReachesTank = getFuelTankLocalPoints(car).some((tank) => Math.hypot(
              st.x - (car.x + cosA * tank.x - sinA * tank.y),
              st.y - (car.y + sinA * tank.x + cosA * tank.y)
            ) < st.radius + 3.0);
            if (puddleReachesTank) {
              // Direct contact with the fuel tank initiates rear fuel tank fire only after sustained exposure
              // Driving across a puddle at > 10 km/h does not ignite the tank
              const isStationaryOverFire = Math.abs(car.speed) < 10;
              if (isStationaryOverFire) {
                (car.damage as any).tankFireExposureTimer = ((car.damage as any).tankFireExposureTimer || 0) + dt;
                if ((car.damage as any).tankFireExposureTimer > 3.0) {
                  car.damage.fireOrigin = 'rear';
                  car.damage.fuelTankFire = true;
                  car.damage.fireTimer = 0;
                  car.damage.fireProgress = 0.2;
                  car.damage.fireIntensity = 0.7;
                  car.damage.groundPuddleIgnited = true;
                }
              } else {
                (car.damage as any).tankFireExposureTimer = Math.max(0, ((car.damage as any).tankFireExposureTimer || 0) - dt * 2.0);
              }
            }
          }
        }
      }
    } else {
      if (st.type !== 'snow_footprint') {
        updateFluidSpread(st, dt, world);
      }

      // Climate- and surface-aware drying & snow footprint infill
      let dryMultiplier = 1.0;
      const effSurf = st.type !== 'snow_footprint' ? getEffectiveStainSurface(st, world) : 'snow';
      const isAqueous = st.type === 'water' || st.type === 'washer_fluid' || st.type === 'wine' || st.type === 'beer' || st.type === 'coffee_tea' || st.type === 'detergent' || st.type === 'milk' || st.type === 'sewage';
      const isOily = st.type === 'oil' || st.type === 'diesel' || st.type === 'culinary_oil' || st.type === 'brake_fluid' || st.type === 'coolant';
      const surfDryMult = isAqueous
        ? (SURFACE_DRY_MULT_AQUEOUS[effSurf] ?? 1.0)
        : isOily
          ? (SURFACE_DRY_MULT_OIL[effSurf] ?? 1.0)
          : (SURFACE_DRY_MULT_AQUEOUS[effSurf] ? Math.sqrt(SURFACE_DRY_MULT_AQUEOUS[effSurf]) : 1.0);
      if (st.type === 'water' || st.type === 'washer_fluid' || st.type === 'wine' || st.type === 'beer' || st.type === 'coffee_tea' || st.type === 'detergent') {
        const tDry = outsideTemp <= 0 ? (st.type === 'washer_fluid' ? 0.35 : 0.12) : Math.max(0.30, Math.min(2.2, 0.35 + outsideTemp * 0.06));
        const wDry = 1.0 + Math.min(1.0, windSpeed * 0.01);
        dryMultiplier = tDry * wDry * surfDryMult;
      } else if (st.type === 'alcohol') {
        const tDry = Math.max(0.95, Math.min(3.5, 1.3 + outsideTemp * 0.07));
        const wDry = 1.0 + Math.min(1.2, windSpeed * 0.014);
        dryMultiplier = tDry * wDry * surfDryMult;
      } else if (st.type === 'snow_footprint') {
        const wwFoot = getEffectiveWeatherWeights(world);
        // Active snowfall fills in footprints; warm weather melts them away
        const infillBoost = 1.0 + wwFoot.snow * 3.5 + wwFoot.blizzard * 5.0 + (wwFoot.snowCover < 0.08 ? 8.0 : 0);
        dryMultiplier = 0.65 * infillBoost;
      } else {
        dryMultiplier = surfDryMult;
      }
      st.life += dt * dryMultiplier;
    }

    const baseAlphaVal =
      st.type === 'oil' || st.type === 'blood' || st.type === 'milk' || st.type === 'sewage' || st.type === 'juice_sauce'
        ? 0.78
        : st.type === 'coolant' || st.type === 'diesel' || st.type === 'brake_fluid' || st.type === 'culinary_oil' || st.type === 'coffee_tea' || st.type === 'wine'
          ? 0.68
          : st.type === 'water' || st.type === 'washer_fluid' || st.type === 'beer' || st.type === 'detergent'
            ? 0.60
            : st.type === 'snow_footprint'
              ? 0.55
              : 0.48;

    if (typeof st.alpha !== 'number' || !isFinite(st.alpha)) {
      st.alpha = baseAlphaVal;
    }

    const fadeDuration =
      st.type === 'water' || st.type === 'alcohol' || st.type === 'washer_fluid'
        ? 20
        : st.type === 'snow_footprint'
          ? 28
          : 60;
    const fadeStart = Math.max(0, st.maxLife - fadeDuration);
    if (st.life > fadeStart) {
      st.alpha = Math.max(0, (1 - (st.life - fadeStart) / fadeDuration) * baseAlphaVal);
    }

    // In-place retention condition
    if (st.life < st.maxLife && st.alpha > 0.005 && st.radius > 0.15) {
      stainsList[stWrite++] = st;
    }
  }
  stainsList.length = stWrite;

  if (stainsList.length > 600) {
    const dropStains = stainsList.length - 600;
    for (let i = 0; i < 600; i++) {
      stainsList[i] = stainsList[i + dropStains];
    }
    stainsList.length = 600;
  }

  // Tick modular vehicle systems (engine heat, radiator leak, oil level/pressure, fuel tank, suspension drag & steering pull)
  for (const car of world.vehicles) {
    updateVehicleSystems(car, dt, world);
  }


  // Automatic Fifth-Wheel Coupling for Semi-Trucks
  for (const veh of world.vehicles) {
    if (veh.type === 'truck_semi'&& !veh.trailerId && veh.speed < -0.1) {
      const vehCfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
      const hitchOffset = veh.hitchOffset !== undefined ? veh.hitchOffset : (vehCfg.hitchOffset !== undefined ? vehCfg.hitchOffset : -vehCfg.length / 2 - 2);
      const hitchX = veh.x + Math.cos(veh.angle) * hitchOffset;
      const hitchY = veh.y + Math.sin(veh.angle) * hitchOffset;

      for (const trailer of world.vehicles) {
        if (trailer.type.startsWith('trailer_semi') && !trailer.towedById) {
          const trailerCfg = CAR_CONFIGS[trailer.type] || CAR_CONFIGS.sedan;
          const couplerOffset = trailer.couplerOffset !== undefined ? trailer.couplerOffset : (trailerCfg.couplerOffset || 50);
          const couplerX = trailer.x + Math.cos(trailer.angle) * couplerOffset;
          const couplerY = trailer.y + Math.sin(trailer.angle) * couplerOffset;
          
          if (Math.hypot(hitchX - couplerX, hitchY - couplerY) < 16) {
            hitchTrailerToVehicle(veh, trailer, world);
            
            // Notify player if they are driving this truck
            if (player && player.currentVehicleId === veh.id) {
              const towName = CAR_CONFIGS[trailer.type]?.name || trailer.type;
              addPlayerNotification(player, `Шкворень ${towName} защелкнут в седле! Выйдите, чтобы подключить тормозные и электрические косички.`, 'info');
            }
            break; // Only hitch one
          }
        }
      }
    }
  }

  // Update trailer towing physics, hitch constraints, and continuous trailer wheel tracks (unless handled inside substep solver)
  if (!skipTrailersAndRopes) {
    updateTrailerTowingPhysics(world, dt, player, true);
    updateTowingRopesPhysics(world, dt, player);
  }


  // Spawn smoke/steam/embers for damaged vehicles (flames are rendered directly via GpuFireRenderer shader)
  for (const car of world.vehicles) {
    if (isTrailerVehicle(car)) continue; // Trailers do not emit engine smoke, steam or flames!
    
    // Skip visual particle spawning if vehicle is too far from player (offscreen optimization)
    const dxCar = car.x - player.x;
    const dyCar = car.y - player.y;
    if (dxCar * dxCar + dyCar * dyCar > 1960000) continue; // 1400^2 px

    if (car.damage && (car.damage.engineSmoking || car.damage.underHoodSmolder || car.damage.engineFire || car.damage.fuelTankFire || car.damage.cabinFire)) {
      const hasActiveFlame = car.damage.engineFire || car.damage.cabinFire || car.damage.fuelTankFire;
      // Billowing top-down smoke plume rate
      const spawnChance = (hasActiveFlame ? 16.5 : 14.0) * dt;
      if (Math.random() < spawnChance) {
        const cosA = Math.cos(car.angle);
        const sinA = Math.sin(car.angle);
        const hoodX = car.x + cosA * (car.length * 0.35);
        const hoodY = car.y + sinA * (car.length * 0.35);

        if (hasActiveFlame) {
          const fireProgress = Math.max(0.15, car.damage.fireProgress || 0.15);

          // Active fire emission points along car length:
          const fireOffsets: number[] = [];
          if (car.damage.fuelTankFire) {
            fireOffsets.push(-car.length * 0.35); // Trunk & fuel tank area
            fireOffsets.push(-car.length * 0.22); // Rear axle / underbody
          }
          if (car.damage.engineFire) {
            fireOffsets.push(car.length * 0.35); // Hood & engine bay
          }
          if (car.damage.cabinFire) {
            fireOffsets.push(car.length * 0.08); // Dashboard & front seats
            fireOffsets.push(-car.length * 0.10); // Rear seats & carpet
          }
          if (fireOffsets.length === 0) {
            fireOffsets.push(car.damage.fireOrigin === 'rear'? -car.length * 0.35 : car.length * 0.35);
          }

          const offL = fireOffsets[Math.floor(Math.random() * fireOffsets.length)];
          const offW = (Math.random() - 0.5) * (car.width * 0.55);
          const fireX = car.x + cosA * offL - sinA * offW;
          const fireY = car.y + sinA * offL + cosA * offW;

          // 1. Dense billowing pyrolysis soot smoke column rising toward camera (+Z) and drifting with horizontal wind
          const eddyAng = Math.random() * Math.PI * 2;
          const eddySpd = 5 + Math.random() * 11;
          world.particles.push({
            x: fireX,
            y: fireY,
            vx: -cosA * (car.speed * 0.25) + Math.cos(eddyAng) * eddySpd + wind.vx * 0.52,
            vy: -sinA * (car.speed * 0.25) + Math.sin(eddyAng) * eddySpd + wind.vy * 0.52,
            z: 3.0,
            radius: 10 + fireProgress * 14 + Math.random() * 7.5,
            color: '#0d1320',
            secondaryColor: '#f97316',
            alpha: 0.88,
            initialAlpha: 0.88,
            life: 0,
            maxLife: 2.05 + Math.random() * 1.15,
            type: 'engine_smoke',
            tempC: 400,
            buoyancy: 30,
            expansionRate: 15
          });

          // 2. Sparse 360-degree incandescent carbon-steel sparks / embers
          if (Math.random() < 0.36) {
            const spAng = Math.random() * Math.PI * 2;
            const spSpd = 18 + Math.random() * 42;
            world.particles.push({
              x: fireX,
              y: fireY,
              vx: Math.cos(spAng) * spSpd + wind.vx * 0.55,
              vy: Math.sin(spAng) * spSpd + wind.vy * 0.55,
              z: 3.0,
              vz: 30 + Math.random() * 25,
              radius: 1.0 + Math.random() * 1.6,
              color: '#fef08a',
              alpha: 0.95,
              life: 0,
              maxLife: 0.24 + Math.random() * 0.28,
              type: 'spark'});
          }
        } else {
          // Detailed under-hood steam and smoke rendering (top-down radial + wind drift)
          const steamType = car.damage.underHoodSteam || 'none';
          const smokeType = car.damage.underHoodSmolder ? 'oil_gray_wiring_black': (car.damage.underHoodSmoke || 'none');

          let hasRenderedSteam = false;
          let hasRenderedSmoke = false;

          // 1. STEAM GENERATION
          if (steamType === 'thin') {
            hasRenderedSteam = true;
            if (Math.random() < 0.40) {
              world.particles.push({
                x: hoodX + (Math.random() * 3 - 1.5),
                y: hoodY + (Math.random() * 3 - 1.5),
                vx: -cosA * 6 + (Math.random() * 10 - 5) + wind.vx * 0.35,
                vy: -sinA * 6 + (Math.random() * 10 - 5) + wind.vy * 0.35,
                z: 1.5,
                radius: (2.4 + Math.random() * 1.8) * (1.0 + condFactor * 0.65),
                color: outsideTemp < 5 ? '#ffffff' : '#f8fafc',
                alpha: 0.65 + condFactor * 0.25,
                initialAlpha: 0.65 + condFactor * 0.25,
                life: 0,
                maxLife: (0.75 + Math.random() * 0.45) * (atmo.isCold ? 1.5 : 0.9),
                type: 'engine_smoke',
                isSteam: true,
                tempC: 102,
                buoyancy: 22,
                expansionRate: 11
              });
            }
          } else if (steamType === 'dense') {
            hasRenderedSteam = true;
            if (Math.random() < 0.70) {
              world.particles.push({
                x: hoodX + (Math.random() * 8 - 4),
                y: hoodY + (Math.random() * 8 - 4),
                vx: -cosA * 8 + (Math.random() * 14 - 7) + wind.vx * 0.38,
                vy: -sinA * 8 + (Math.random() * 14 - 7) + wind.vy * 0.38,
                z: 2.0,
                radius: (5.5 + Math.random() * 4.0) * (1.0 + condFactor * 0.8),
                color: outsideTemp < 5 ? '#ffffff' : '#f8fafc',
                alpha: 0.85 + condFactor * 0.12,
                initialAlpha: 0.85 + condFactor * 0.12,
                life: 0,
                maxLife: (1.15 + Math.random() * 0.60) * (atmo.isCold ? 1.55 : 0.85),
                type: 'engine_smoke',
                isSteam: true,
                tempC: 108,
                buoyancy: 26,
                expansionRate: 13
              });
            }
          } else if (steamType === 'geyser') {
            hasRenderedSteam = true;
            const geyserCount = Math.floor(Math.random() * 2) + 1;
            for (let g = 0; g < geyserCount; g++) {
              world.particles.push({
                x: hoodX + (Math.random() * 5 - 2.5),
                y: hoodY + (Math.random() * 5 - 2.5),
                vx: -cosA * 14 + (Math.random() * 24 - 12) + wind.vx * 0.42,
                vy: -sinA * 14 + (Math.random() * 24 - 12) + wind.vy * 0.42,
                z: 2.5,
                radius: (5.5 + Math.random() * 4.5) * (1.0 + condFactor * 0.85),
                color: outsideTemp < 5 ? '#ffffff' : '#f8fafc',
                alpha: 0.92,
                initialAlpha: 0.92,
                life: 0,
                maxLife: (0.75 + Math.random() * 0.45) * (atmo.isCold ? 1.5 : 0.9),
                type: 'engine_smoke',
                isSteam: true,
                tempC: 115,
                buoyancy: 32,
                expansionRate: 16
              });
            }
          }

          // 2. SMOKE GENERATION
          if (smokeType === 'oil_blue') {
            hasRenderedSmoke = true;
            if (Math.random() < 0.50) {
              world.particles.push({
                x: hoodX + (Math.random() * 7 - 3.5),
                y: hoodY + (Math.random() * 7 - 3.5),
                vx: -cosA * 6 + (Math.random() * 14 - 7) + wind.vx * 0.42,
                vy: -sinA * 6 + (Math.random() * 14 - 7) + wind.vy * 0.42,
                z: 1.5,
                radius: 4.5 + Math.random() * 3.5,
                color: '#64748b',
                alpha: 0.78,
                initialAlpha: 0.78,
                life: 0,
                maxLife: 1.15 + Math.random() * 0.55,
                type: 'engine_smoke',
                tempC: 160,
                buoyancy: 18,
                expansionRate: 10
              });
            }
          } else if (smokeType === 'oil_gray_wiring_black') {
            hasRenderedSmoke = true;
            if (Math.random() < 0.60) {
              world.particles.push({
                x: hoodX + (Math.random() * 9 - 4.5),
                y: hoodY + (Math.random() * 9 - 4.5),
                vx: -cosA * 7 + (Math.random() * 16 - 8) + wind.vx * 0.45,
                vy: -sinA * 7 + (Math.random() * 16 - 8) + wind.vy * 0.45,
                z: 2.0,
                radius: 6.0 + Math.random() * 4.5,
                color: '#334155',
                alpha: 0.86,
                initialAlpha: 0.86,
                life: 0,
                maxLife: 1.45 + Math.random() * 0.65,
                type: 'engine_smoke',
                tempC: 220,
                buoyancy: 22,
                expansionRate: 11.5
              });
            }
            if (Math.random() < 0.45) {
              world.particles.push({
                x: hoodX + (Math.random() * 7 - 3.5),
                y: hoodY + (Math.random() * 7 - 3.5),
                vx: -cosA * 5 + (Math.random() * 14 - 7) + wind.vx * 0.45,
                vy: -sinA * 5 + (Math.random() * 14 - 7) + wind.vy * 0.45,
                z: 2.5,
                radius: 5.0 + Math.random() * 4.0,
                color: '#090d16',
                alpha: 0.92,
                initialAlpha: 0.92,
                life: 0,
                maxLife: 1.35 + Math.random() * 0.55,
                type: 'engine_smoke',
                tempC: 260,
                buoyancy: 26,
                expansionRate: 11
              });
            }
          }

          // Fallback to standard white radiator steam if no other smoke/steam generated but smoking flag is set
          if (!hasRenderedSteam && !hasRenderedSmoke) {
            const isSteamFallback = !!car.engineState?.overheatingSteam;
            const fallbackColor = isSteamFallback ? (outsideTemp < 5 ? '#ffffff' : '#f8fafc') : '#94a3b8';
            world.particles.push({
              x: hoodX + (Math.random() * 7 - 3.5),
              y: hoodY + (Math.random() * 7 - 3.5),
              vx: -cosA * 15 + (Math.random() * 20 - 10) + wind.vx * 0.25,
              vy: -sinA * 15 + (Math.random() * 20 - 10) + wind.vy * 0.25,
              radius: (4 + Math.random() * 4.5) * (1.0 + (isSteamFallback ? condFactor * 0.75 : 0)),
              color: fallbackColor,
              alpha: 0.78,
              initialAlpha: 0.78,
              life: 0,
              maxLife: (0.75 + Math.random() * 0.45) * (atmo.isCold ? 1.5 : 0.9),
              type: 'engine_smoke',
              isSteam: isSteamFallback,
              tempC: isSteamFallback ? 105 : 90,
              buoyancy: 20,
              expansionRate: 11
            });
          }
        }
      }
    }
  }

  // Define module-level particle pool
  if (!(globalThis as any)._particlePool) {
    (globalThis as any)._particlePool = [];
  }
  const particlePool: Particle[] = (globalThis as any)._particlePool;

  // Particles Pooling and Recycling System
  if (!world.particles.hasOwnProperty('_hooked')) {
    (world.particles as any)._hooked = true;
    // Pre-hook the push method to draw from the pool whenever possible to avoid allocating new objects
    const originalPush = world.particles.push;
    world.particles.push = function(...items: Particle[]) {
      const activePlayer = (world as any)._lastPlayer;
      const cleanMode = world.cleanMode;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const recycleInput = (item as RecyclableParticle)._recycleAfterPush === true;
        if (cleanMode && (item.type === 'engine_smoke'|| item.type === 'tire_smoke'|| item.type === 'exhaust')) {
          if (recycleInput && particlePool.length < 250) {
            delete (item as RecyclableParticle)._recycleAfterPush;
            particlePool.push(item);
          }
          continue;
        }

        // Offscreen particle optimization - discard if too far from the player
        if (activePlayer) {
          const dx = item.x - activePlayer.x;
          const dy = item.y - activePlayer.y;
          if (dx * dx + dy * dy > 1960000) { // 1400^2 px
            if (recycleInput && particlePool.length < 250) {
              delete (item as RecyclableParticle)._recycleAfterPush;
              particlePool.push(item);
            }
            continue;
          }
        }

        if (recycleInput) {
          delete (item as RecyclableParticle)._recycleAfterPush;
          if (item.initialAlpha === undefined) {
            item.initialAlpha = item.alpha;
          }
          if (item.shapeSeed === undefined) {
            item.shapeSeed = (Math.random() * 16384) | 0;
          }
          if (item.angle === undefined) {
            item.angle = (item.shapeSeed & 63) * 0.1;
          }
          if (item.angularVelocity === undefined) {
            item.angularVelocity = (((item.shapeSeed >> 6) & 15) - 7.5) * 0.18;
          }
          originalPush.call(this, item);
          continue;
        }

        const p = particlePool.pop();
        if (p) {
          p.type = item.type;
          p.x = item.x;
          p.y = item.y;
          p.vx = item.vx;
          p.vy = item.vy;
          p.radius = item.radius;
          p.color = item.color;
          p.alpha = item.alpha;
          p.initialAlpha = item.initialAlpha !== undefined ? item.initialAlpha : item.alpha;
          p.underVehicle = item.underVehicle;
          p.life = item.life;
          p.maxLife = item.maxLife;
          p.isSteam = item.isSteam;
          p.tempC = item.tempC;
          p.buoyancy = item.buoyancy;
          p.expansionRate = item.expansionRate;
          p.baseRadius = item.baseRadius;
          p.baseColor = item.baseColor;
          p.targetRadius = item.targetRadius;
          p.splatted = item.splatted;
          p.z = item.z;
          p.vz = item.vz;
          p.shapeSeed = item.shapeSeed !== undefined ? item.shapeSeed : ((Math.random() * 16384) | 0);
          p.angle = item.angle !== undefined ? item.angle : (p.shapeSeed & 63) * 0.1;
          p.angularVelocity = item.angularVelocity !== undefined ? item.angularVelocity : (((p.shapeSeed >> 6) & 15) - 7.5) * 0.18;
          p.aspect = item.aspect;
          p.secondaryColor = item.secondaryColor;
          p.bounces = item.bounces;
          p.streakLength = item.streakLength;
          p.debrisSubtype = item.debrisSubtype;
          p.glassSubtype = item.glassSubtype;
          p.isGrounded = item.isGrounded;
          p.isWet = item.isWet;
          delete (p as RecyclableParticle)._recycleAfterPush;
          originalPush.call(this, p);
        } else {
          if (item.initialAlpha === undefined) {
            item.initialAlpha = item.alpha;
          }
          if (item.shapeSeed === undefined) {
            item.shapeSeed = (Math.random() * 16384) | 0;
          }
          if (item.angle === undefined) {
            item.angle = (item.shapeSeed & 63) * 0.1;
          }
          if (item.angularVelocity === undefined) {
            item.angularVelocity = (((item.shapeSeed >> 6) & 15) - 7.5) * 0.18;
          }
          originalPush.call(this, item);
        }
      }
      return this.length;
    };
  }

  if (world.particles.length > performanceConfig.particleLimit) {
    const excessCount = world.particles.length - performanceConfig.particleLimit;
    for (let i = 0; i < excessCount; i++) {
      if (particlePool.length < 250) {
        particlePool.push(world.particles[i]);
      }
    }
    const remCount = performanceConfig.particleLimit;
    for (let i = 0; i < remCount; i++) {
      world.particles[i] = world.particles[i + excessCount];
    }
    world.particles.length = remCount;
  }

  // --- PLAYER & PEDESTRIAN COLD BREATH CONDENSATION EMISSION ---
  // When outside temperature is below 11°C, warm moist human breath condenses into visible steam clouds!
  if (!player.isInVehicle && !player.isInsideBuilding && outsideTemp < 11.0) {
    if ((player as any)._breathTimer === undefined) {
      (player as any)._breathTimer = 0.5 + Math.random() * 2.0;
    }
    (player as any)._breathTimer -= dt;

    if ((player as any)._breathTimer <= 0) {
      const isExhausted = (player.needs?.energy ?? 100) < 40 || player.speed > 80;
      // Normal breathing: every 3.5 - 4.5s; Heavy breathing / sprinting: every 1.4 - 2.0s
      (player as any)._breathTimer = isExhausted ? (1.4 + Math.random() * 0.6) : (3.5 + Math.random() * 1.0);

      const mouthDist = 12.0;
      const mouthX = player.x + Math.cos(player.angle) * mouthDist;
      const mouthY = player.y + Math.sin(player.angle) * mouthDist;

      const breathSpeed = isExhausted ? 24 : 14;
      const puffVx = Math.cos(player.angle) * breathSpeed + wind.vx * 0.22;
      const puffVy = Math.sin(player.angle) * breathSpeed + wind.vy * 0.22 - 6; // warm breath body draft

      const puffAlpha = 0.42 + condFactor * 0.18;
      const puffRadius = (isExhausted ? 1.7 : 1.2) + condFactor * 0.35;
      const puffLife = (isExhausted ? 0.65 : 0.48) + condFactor * 0.28;

      world.particles.push({
        x: mouthX,
        y: mouthY,
        vx: puffVx,
        vy: puffVy,
        radius: puffRadius,
        color: '#ffffff',
        alpha: puffAlpha,
        initialAlpha: puffAlpha,
        life: 0,
        maxLife: puffLife,
        type: 'exhaust',
        underVehicle: false,
        isSteam: true,
        tempC: 36.6,
        buoyancy: 6,
        expansionRate: 3.5
      });
    }
  }

  // Outdoor living pedestrians breathing in cold weather
  if (outsideTemp < 10.0 && world.pedestrians && world.pedestrians.length > 0) {
    const pedCount = world.pedestrians.length;
    for (let pi = 0; pi < pedCount; pi++) {
      const ped = world.pedestrians[pi];
      const dSq = (ped.x - player.x) * (ped.x - player.x) + (ped.y - player.y) * (ped.y - player.y);
      if (dSq > 360000) continue; // within 600px of player

      if ((ped as any)._breathTimer === undefined) {
        (ped as any)._breathTimer = Math.random() * 3.5;
      }
      (ped as any)._breathTimer -= dt;
      if ((ped as any)._breathTimer <= 0) {
        (ped as any)._breathTimer = 3.6 + Math.random() * 1.5;
        const pMouthX = ped.x + Math.cos(ped.angle) * 10;
        const pMouthY = ped.y + Math.sin(ped.angle) * 10;
        world.particles.push({
          x: pMouthX,
          y: pMouthY,
          vx: Math.cos(ped.angle) * 12 + wind.vx * 0.20,
          vy: Math.sin(ped.angle) * 12 + wind.vy * 0.20 - 5,
          radius: 1.1 + condFactor * 0.3,
          color: '#ffffff',
          alpha: 0.38 + condFactor * 0.16,
          initialAlpha: 0.38 + condFactor * 0.16,
          life: 0,
          maxLife: 0.45 + condFactor * 0.25,
          type: 'exhaust',
          underVehicle: false,
          isSteam: true,
          tempC: 36.6,
          buoyancy: 5,
          expansionRate: 3.0
        });
      }
    }
  }

  const pList = world.particles;
  const pCount = pList.length;
  let pWrite = 0;

  // Gather active aerodynamic wake colliders (only vehicles moving >= 10 px/s) and precompute heading vectors once
  const allVehicles = world.vehicles;
  const allVehLen = allVehicles.length;
  scratchVehicleList.length = 0;
  for (let vi = 0; vi < allVehLen; vi++) {
    const veh = allVehicles[vi];
    const vSpd = Math.abs(veh.speed);
    if (vSpd >= 10) {
      const sign = veh.speed >= 0 ? 1 : -1;
      (veh as any)._wakeSpd = vSpd;
      (veh as any)._wakeDirX = Math.cos(veh.angle) * sign;
      (veh as any)._wakeDirY = Math.sin(veh.angle) * sign;
      (veh as any)._wakeBaseRad = (veh.length || 54) * 1.45;
      scratchVehicleList.push(veh);
    }
  }
  const wakeVehLen = scratchVehicleList.length;
  const playerFootSpeed = !player.isInVehicle && !player.isInsideBuilding && !player.insideBusId && !player.insideCarId
    ? Math.hypot(player.vx || 0, player.vy || 0)
    : 0;

  for (let i = 0; i < pCount; i++) {
    const p = pList[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Aerodynamic entity wake interaction for airborne aerosols, dust, leaves, and grounded micro-debris
    const isAerosol = p.type === 'exhaust' || p.type === 'tire_smoke' || p.type === 'engine_smoke' || p.type === 'dust' || p.type === 'water_spray' || p.type === 'snow_spray' || p.type === 'leaf' || p.type === 'feather';
    const isLightDebris = (p.type === 'debris' || p.type === 'glass_shard') && (p.radius < 3.5);
    if (isAerosol || isLightDebris) {
      // 1. Moving vehicle bow-wave & Kármán slipstream vortex
      for (let vi = 0; vi < wakeVehLen; vi++) {
        const veh = scratchVehicleList[vi];
        const dxV = p.x - veh.x;
        const dyV = p.y - veh.y;
        const distSq = dxV * dxV + dyV * dyV;
        const wakeRad = (veh as any)._wakeBaseRad + p.radius;
        if (distSq < wakeRad * wakeRad && distSq > 1.0) {
          const vSpd = (veh as any)._wakeSpd;
          const dist = Math.sqrt(distSq);
          const falloff = (1.0 - dist / wakeRad);
          const vDirX = (veh as any)._wakeDirX;
          const vDirY = (veh as any)._wakeDirY;
          const along = (dxV * vDirX + dyV * vDirY) / dist;
          const side = dxV * (-vDirY) + dyV * vDirX;
          const sideSign = side >= 0 ? 1 : -1;
          // Bow wave pushes aerosols outward ahead; rear wake pulls into swirling twin vortices
          const latPush = (along > 0.1 ? 0.65 : -0.28 * Math.sin(dist * 0.12)) * vSpd * falloff;
          const dragPull = (along < 0.0 ? 0.58 : 0.25) * vSpd * falloff;
          const mult = isAerosol ? 2.4 : 0.85;
          p.vx += ((-vDirY * sideSign) * latPush + vDirX * dragPull) * mult * dt;
          p.vy += ((vDirX * sideSign) * latPush + vDirY * dragPull) * mult * dt;
          p.angularVelocity = (p.angularVelocity ?? 0) + sideSign * (vSpd * 0.04 * falloff) * dt;
          if (isLightDebris && p.splatted && vSpd > 42 && dist < 38) {
            p.splatted = false;
            p.z = 0.6;
            p.vz = 15 + Math.min(45, vSpd * 0.35);
            p.bounces = 1;
          }
        }
      }
      // 2. Player on foot wake (walking through low-hanging smoke, steam, mist, or leaves parts the cloud)
      if (!player.isInVehicle && (p.z ?? 0) < 42) {
        const dxP = p.x - player.x;
        const dyP = p.y - player.y;
        const dSqP = dxP * dxP + dyP * dyP;
        const pRad = 28 + p.radius * 0.85;
        if (dSqP < pRad * pRad && dSqP > 0.25) {
          const dP = Math.sqrt(dSqP);
          const pFall = 1.0 - dP / pRad;
          const pushSpd = Math.max(18, playerFootSpeed * 0.9);
          p.vx += ((dxP / dP) * pushSpd + (player.vx || 0) * 0.45) * pFall * 3.0 * dt;
          p.vy += ((dyP / dP) * pushSpd + (player.vy || 0) * 0.45) * pFall * 3.0 * dt;
          p.angularVelocity = (p.angularVelocity ?? 0) + (dxP * (player.vy || 0) - dyP * (player.vx || 0)) * 0.002 * dt;
        }
      }
    }

    if (p.type === 'exhaust') {
      // 1. Aerodynamic wind advection: aerosol particles quickly align with wind vector
      p.vx += (wind.vx - p.vx) * Math.min(1.0, 3.2 * dt);
      p.vy += (wind.vy - p.vy) * Math.min(1.0, 3.2 * dt);

      // 2. Top-down thermal buoyancy: hot gas rises vertically along +Z toward camera and expands radially
      const gasTemp = p.tempC ?? (p.isSteam ? 85 : 75);
      const deltaT = Math.max(0, gasTemp - outsideTemp);
      const buoyancy = (p.buoyancy ?? 8.0) * (1.0 + Math.min(1.5, deltaT / 40.0));
      p.z = (p.z ?? 0) + buoyancy * dt;

      // 3. Sub-linear asymptotic plume expansion (fast near tailpipe, tapers smoothly to realistic ~1.4-1.8m cap)
      const isCondensing = p.isSteam || condFactor > 0.25;
      const progressPre = Math.min(1.0, Math.max(0, p.life / Math.max(0.05, p.maxLife)));
      const maxExhRadius = p.tempC !== undefined && p.tempC < 40
        ? (5.5 + condFactor * 2.2)
        : (12.0 + (isCondensing ? condFactor * 4.5 : 2.0));
      const baseExp = (p.expansionRate ?? 6.5) * (1.0 + (isCondensing ? condFactor * 0.25 : 0));
      const headroom = Math.max(0, 1.0 - p.radius / maxExhRadius);
      p.radius += dt * baseExp * (0.18 + 0.82 * headroom) * (1.0 - progressPre * 0.45);

      // 4. Micro-eddy atmospheric turbulence / flutter perpendicular to wind
      const perpX = -Math.sin(wind.angle);
      const perpY = Math.cos(wind.angle);
      const flutter = Math.sin(p.life * 6.5 + p.y * 0.04) * (3.5 * dt);
      p.x += perpX * flutter;
      p.y += perpY * flutter;

      // 5. Vortex eddy rotation & realistic dissipation speed (wind shear + ambient air mixing)
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0.4) * dt;
      const windShearDispersal = 1.0 + (windSpeed / 55.0) * 1.05;
      const tempEvap = isCondensing
        ? Math.max(0.72, Math.min(2.0, (outsideTemp + 24.0) / 30.0))
        : Math.max(0.85, Math.min(1.6, (outsideTemp + 28.0) / 38.0));
      const dissipationRate = windShearDispersal * tempEvap;
      p.life += dt * dissipationRate;

      // 6. Volumetric dispersion & distinctness curve (dense at pipe, wispy soft fade as it drifts)
      const baseAlpha = p.initialAlpha ?? 0.45;
      const progress = Math.min(1.0, Math.max(0, p.life / p.maxLife));
      const falloffPower = (isCondensing && windSpeed < 45) ? 1.35 : (windSpeed > 90 ? 1.85 : 1.55);
      p.alpha = baseAlpha * Math.pow(Math.max(0, 1.0 - progress), falloffPower);
    } else if (p.type === 'tire_smoke'|| p.type === 'engine_smoke') {
      // Wind advection in the horizontal X-Y plane
      p.vx += (wind.vx - p.vx) * Math.min(1.0, 2.4 * dt);
      p.vy += (wind.vy - p.vy) * Math.min(1.0, 2.4 * dt);

      // Top-down vertical buoyancy lifts smoke along +Z toward camera instead of pushing it North (-Y)
      const isRadiatorSteam = p.isSteam || (p.color && (p.color === '#ffffff' || p.color.startsWith('#f')));
      const gasTemp = p.tempC ?? (p.isSteam ? 110 : 250);
      const deltaT = Math.max(0, gasTemp - outsideTemp);
      const buoyancy = (p.buoyancy ?? (p.type === 'engine_smoke' ? 18.0 : 8.0)) * (1.0 + Math.min(1.6, deltaT / 60.0));
      p.z = (p.z ?? 0) + buoyancy * dt;

      const maxSmokeRadius = p.type === 'engine_smoke'
        ? (28.0 + (isRadiatorSteam ? condFactor * 6.0 : 4.0))
        : (22.0 + condFactor * 4.0);
      const expMult = isRadiatorSteam ? (1.0 + condFactor * 0.28) : (1.0 + condFactor * 0.12);
      const smokeHeadroom = Math.max(0, 1.0 - p.radius / maxSmokeRadius);
      p.radius += dt * (p.expansionRate ?? 8.0) * expMult * (0.15 + 0.85 * smokeHeadroom);

      // Isotropic 360-degree turbulent curl swirl as the smoke cloud rises
      const swirlAng = (p.shapeSeed ?? 0) * 0.17 + p.life * 3.8;
      p.x += Math.cos(swirlAng) * (5.5 * dt);
      p.y += Math.sin(swirlAng) * (5.5 * dt);
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0.5) * dt;

      // Dissipation speed: wind shear + realistic ambient dispersion
      const windShearDispersal = 1.0 + (windSpeed / 65.0) * 0.90;
      const tempEvap = isRadiatorSteam
        ? Math.max(0.68, Math.min(1.9, (outsideTemp + 22.0) / 30.0))
        : Math.max(0.80, Math.min(1.35, (outsideTemp + 26.0) / 40.0));
      p.life += dt * (windShearDispersal * tempEvap);

      const baseAlpha = p.initialAlpha !== undefined ? p.initialAlpha : (p.type === 'engine_smoke' ? 0.85 : 0.65);
      const progress = Math.min(1.0, Math.max(0, p.life / p.maxLife));
      const falloffPower = (isRadiatorSteam && condFactor > 0.4 && windSpeed < 45) ? 1.15 : 1.35;
      p.alpha = baseAlpha * Math.pow(Math.max(0, 1.0 - progress), falloffPower);
    } else if (p.type === 'dust') {
      // Atmospheric dust carried by wind
      p.vx += (wind.vx - p.vx) * Math.min(1.0, 1.8 * dt);
      p.vy += (wind.vy - p.vy) * Math.min(1.0, 1.8 * dt);
      const targetR = p.targetRadius || 26.0;
      p.radius += (targetR - p.radius) * Math.min(1.0, 3.2 * dt);
      p.x += Math.sin(p.life * 2.0 + p.y * 0.04) * (2.0 * dt);
      p.y += Math.cos(p.life * 1.8 + p.x * 0.04) * (1.5 * dt);
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0.35) * dt;
      const windShear = 1.0 + (windSpeed / 80.0) * 0.5;
      p.life += dt * windShear;
      const baseAlpha = p.initialAlpha ?? 0.75;
      const progress = Math.min(1.0, Math.max(0, p.life / p.maxLife));
      p.alpha = baseAlpha * Math.pow(Math.max(0, 1.0 - progress), 1.1);
    } else if (p.type === 'flame') {
      // Top-down deflagration / ignition flash lobe drifts with horizontal wind
      p.vx += wind.vx * (0.35 * dt);
      p.vy += wind.vy * (0.35 * dt);
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0.6) * dt;
      p.life += dt * (1.0 + (windSpeed / 100.0) * 0.4);
      p.alpha = Math.max(0, 1 - (p.life / p.maxLife));
    } else if (p.type === 'spark') {
      // BeamNG-grade incandescent spark dynamics: severe aerodynamic drag, ballistic bounce & wind advection
      const drag = Math.pow(0.50, dt * 60);
      p.vx *= drag;
      p.vy *= drag;

      // Ballistic height & asphalt bounce
      if (p.z !== undefined) {
        p.vz = (p.vz ?? 15) - 340 * dt;
        p.z += p.vz * dt;
        if (p.z <= 0) {
          p.z = 0;
          if ((p.bounces ?? 1) > 0) {
            p.bounces = (p.bounces ?? 1) - 1;
            p.vz = -p.vz * 0.35; // Ground ricochet
            p.vx += (Math.random() - 0.5) * 30;
            p.vy += (Math.random() - 0.5) * 30;
          } else {
            p.vz = 0;
          }
        }
      }

      p.vx += (wind.vx - p.vx) * Math.min(1.0, 1.2 * dt);
      p.vy += (wind.vy - p.vy) * Math.min(1.0, 1.2 * dt);
      p.life += dt;
      const progress = p.life / p.maxLife;
      p.alpha = Math.max(0, 1.0 - Math.pow(progress, 1.5));
    } else if (p.type === 'glass_shard') {
      // BeamNG-grade tempered safety glass & lens shatter: 3D ballistic arc, rotational tumbling, asphalt bouncing and skidding
      p.life += dt;

      if (!p.splatted) {
        p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0) * dt;
        if (p.z === undefined) p.z = 1.4;
        if (p.vz === undefined) p.vz = 25;
        p.vz -= 360 * dt; // Gravity
        p.z += p.vz * dt;

        if (p.z <= 0) {
          p.z = 0;
          if ((p.bounces ?? 2) > 0) {
            p.bounces = (p.bounces ?? 2) - 1;
            p.vz = -p.vz * 0.28; // Low-restitution bounce on hard asphalt
            p.vx *= 0.65;
            p.vy *= 0.65;
            p.angularVelocity = (p.angularVelocity ?? 0) * 0.75;
          } else {
            p.vz = 0;
            p.vx = 0;
            p.vy = 0;
            p.angularVelocity = 0;
            p.splatted = true;
            p.isGrounded = true;
          }
        } else {
          // Air drag during flight
          p.vx *= Math.pow(0.94, dt * 60);
          p.vy *= Math.pow(0.94, dt * 60);
        }

        const progress = Math.min(1.0, p.life / Math.min(2.5, p.maxLife));
        p.alpha = Math.max(0, (p.initialAlpha ?? 0.95) * (1.0 - Math.pow(progress, 2.0)));
      } else {
        // Resting on the asphalt ground, fading smoothly near end of life
        p.z = 0;
        p.vz = 0;
        p.vx = 0;
        p.vy = 0;
        p.angularVelocity = 0;
        const remain = Math.max(0, 1.0 - p.life / (p.maxLife || 30));
        p.alpha = (p.initialAlpha ?? 0.92) * Math.min(1.0, remain * 3.0);
      }
    } else if (p.type === 'debris') {
      // BeamNG-grade vehicle body debris: torn sheet metal flakes, plastic clips, concrete chips, wood splinters, sand/liquid
      p.life += dt;

      if (!p.splatted) {
        p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0) * dt;
        if (p.z === undefined) p.z = 1.2;
        if (p.vz === undefined) p.vz = 20;
        p.vz -= 380 * dt; // Gravity
        p.z += p.vz * dt;

        if (p.z <= 0) {
          p.z = 0;
          if ((p.bounces ?? 2) > 0 && p.debrisSubtype !== 'sand_grain' && p.debrisSubtype !== 'liquid_drop') {
            p.bounces = (p.bounces ?? 2) - 1;
            p.vz = -p.vz * 0.24;
            p.vx *= 0.60;
            p.vy *= 0.60;
            p.angularVelocity = (p.angularVelocity ?? 0) * 0.65;
          } else {
            p.vz = 0;
            p.vx = 0;
            p.vy = 0;
            p.angularVelocity = 0;
            p.splatted = true;
            p.isGrounded = true;
          }
        } else {
          // Air drag
          p.vx *= Math.pow(0.92, dt * 60);
          p.vy *= Math.pow(0.92, dt * 60);
        }

        const progress = Math.min(1.0, p.life / Math.min(2.5, p.maxLife));
        p.alpha = Math.max(0, (p.initialAlpha ?? 0.90) * (1.0 - Math.pow(progress, 2.2)));
      } else {
        // Resting on the asphalt ground, fading smoothly near end of life
        p.z = 0;
        p.vz = 0;
        p.vx = 0;
        p.vy = 0;
        p.angularVelocity = 0;
        const remain = Math.max(0, 1.0 - p.life / (p.maxLife || 30));
        p.alpha = (p.initialAlpha ?? 0.90) * Math.min(1.0, remain * 3.0);
      }
    } else if (p.type === 'mud_clod') {
      // Solid 3D earth/mud clod with ballistic arc, gravity and volumetric ground settling
      p.life += dt;
      if (!p.splatted) {
        p.vz = (p.vz ?? 40) - 460 * dt; // Strong gravity pulling heavy mud chunk downward
        p.z = (p.z ?? 1.2) + p.vz * dt;
        p.vx *= Math.max(0, 1 - 1.6 * dt);
        p.vy *= Math.max(0, 1 - 1.6 * dt);

        if (p.z <= 0) {
          // Clod impacts the ground, retaining its compact 3D lump form (no giant flat pancake!)
          p.z = 0;
          p.vz = 0;
          p.vx = 0;
          p.vy = 0;
          p.splatted = true;
          p.radius = Math.min(4.2, p.radius * 1.08);
        }
      } else {
        // Resting 3D mud/earth lump on the ground, gradually weathering away
        p.vx = 0;
        p.vy = 0;
        const remain = Math.max(0, 1.0 - p.life / p.maxLife);
        p.alpha = (p.initialAlpha ?? 0.96) * Math.min(1.0, remain * 1.6);
      }
    } else if (p.type === 'water_fountain'|| p.type === 'water_splash' || p.type === 'water_spray') {
      // Aerodynamic drag & spray expansion as liquid ligaments break up into atomized mist
      const airDrag = Math.pow(0.92, dt * 60);
      p.vx = (p.vx + wind.vx * 0.15 * dt) * airDrag;
      p.vy = (p.vy + wind.vy * 0.15 * dt) * airDrag;
      p.radius += dt * (p.type === 'water_fountain' ? 5.5 : 3.2);
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0.8) * dt;
      p.life += dt;
      p.alpha = (p.initialAlpha ?? 0.82) * Math.max(0, 1 - Math.pow(p.life / p.maxLife, 1.15));
    } else if (p.type === 'snow_spray') {
      // Thrown snow powder & slush spray: strong drag on initial throw velocity, wind drift, ballistic settling, gradual dispersion
      const snowDrag = Math.pow(0.91, dt * 60);
      p.vx = p.vx * snowDrag + (wind.vx - p.vx) * Math.min(1.0, 1.45 * dt);
      p.vy = p.vy * snowDrag + (wind.vy - p.vy) * Math.min(1.0, 1.45 * dt);
      if (p.z !== undefined) {
        p.vz = (p.vz ?? 12) - 180 * dt;
        p.z = Math.max(0, p.z + p.vz * dt);
        if (p.z <= 0) {
          p.vz = 0;
          p.vx *= 0.86;
          p.vy *= 0.86;
        }
      }
      const targetR = p.targetRadius ?? Math.max(p.radius * 2.1, 7.5);
      p.radius += (targetR - p.radius) * Math.min(1.0, 2.8 * dt);
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 1.2) * dt;
      p.life += dt * (1.0 + (windSpeed / 90.0) * 0.45);
      const progress = Math.min(1.0, Math.max(0, p.life / Math.max(0.05, p.maxLife)));
      p.alpha = (p.initialAlpha ?? 0.86) * Math.max(0, 1 - Math.pow(progress, 1.25));
    } else if (p.type === 'leaf' || p.type === 'feather') {
      // Botanical leaf / bird feather fluttering in turbulent wind
      p.vx += (wind.vx - p.vx) * Math.min(1.0, 2.5 * dt) + Math.sin(p.life * 7.0 + (p.shapeSeed || 0)) * 18 * dt;
      p.vy += (wind.vy - p.vy) * Math.min(1.0, 2.5 * dt) + Math.cos(p.life * 5.5 + (p.shapeSeed || 0)) * 18 * dt;
      p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 2.4) * dt;
      p.life += dt;
      p.alpha = (p.initialAlpha ?? 0.95) * Math.max(0, 1 - (p.life / p.maxLife));
    } else {
      p.life += dt;
      p.alpha = Math.max(0, 1 - (p.life / p.maxLife));
    }

    // Dynamic off-screen early culling & persistent ground debris
    const dx = p.x - player.x;
    const dy = p.y - player.y;
    const isOffscreen = (dx * dx + dy * dy > 3240000); // 1800^2 px
    const isGroundDebris = (p.type === 'glass_shard' || p.type === 'debris') && p.splatted;

    if (isGroundDebris) {
      // Glass & plastic debris remain on ground while in reasonable range around player
      if (!isOffscreen && p.life < (p.maxLife || 600)) {
        pList[pWrite++] = p;
      } else if (particlePool.length < 250) {
        particlePool.push(p);
      }
    } else {
      if (p.life < p.maxLife && !isOffscreen) {
        pList[pWrite++] = p;
      } else {
        if (particlePool.length < 250) {
          particlePool.push(p); // Recycle to pool without unbounded array growth
        }
      }
    }
  }
  pList.length = pWrite;
  if (particlePool.length > 250) {
    particlePool.length = 250;
  }
}

const scratchVehicleList: Vehicle[] = [];
const PROP_CELL_SIZE = 120;
const PROP_STAMP_MASK = 8191;
const activeVehiclePropCellStamp = new Int32Array(PROP_STAMP_MASK + 1);
let currentPropCellStampId = 1;
const activeDynamicProps = new Set<StreetProp>();
const propCandidateScratch: StreetProp[] = [];
let propCandidateVisitId = 1;
let lastDynamicPropsWorldRef: GameWorld | null = null;

let treeCandidateVisitId = 1;

export interface PropsStepOptions {
  positionOnly?: boolean;
  allowDamage?: boolean;
  skipDynamicIntegration?: boolean;
  vehicles?: Vehicle[];
  skipPlayer?: boolean;
  propDamageDone?: Set<string>;
  guardrailHitDone?: Set<string>;
  treeGrid?: SpatialGrid<Tree>;
}

export function stepWorldPropsAndGuardrails(
  world: GameWorld,
  player: Player,
  dt: number,
  vehGrid?: any,
  propsGrid?: any,
  options?: PropsStepOptions
): boolean {
  if (lastDynamicPropsWorldRef !== world) {
    activeDynamicProps.clear();
    lastDynamicPropsWorldRef = world;
  }
  let anyContact = false;

  // Stamp 3x3 cells (120px grid) around all active/moving vehicles and collect ONLY nearby + dynamic props
  currentPropCellStampId = (currentPropCellStampId + 1) & 0x3fffffff;
  if (currentPropCellStampId === 0) {
    activeVehiclePropCellStamp.fill(0);
    currentPropCellStampId = 1;
  }
  const stamp = currentPropCellStampId;
  const usePropsGrid = Boolean(propsGrid && typeof propsGrid.queryCallback === 'function');
  let propsToProcess: StreetProp[] = world.props;
  const sourceVehicles = options?.vehicles ?? world.vehicles;

  if (usePropsGrid) {
    propCandidateScratch.length = 0;
    propCandidateVisitId = (propCandidateVisitId + 1) & 0x3fffffff;
    if (propCandidateVisitId === 0) propCandidateVisitId = 1;
    const visitId = propCandidateVisitId;

    activeDynamicProps.forEach((p) => {
      (p as any)._propCandidateVisitId = visitId;
      propCandidateScratch.push(p);
    });

    const addPropCandidate = (p: StreetProp) => {
      if ((p as any)._propCandidateVisitId !== visitId) {
        (p as any)._propCandidateVisitId = visitId;
        propCandidateScratch.push(p);
      }
    };

    if (!options?.skipPlayer) {
      propsGrid.queryCallback(player.x - 160, player.y - 160, 320, 320, addPropCandidate);
    }

    for (let vi = 0; vi < sourceVehicles.length; vi++) {
      const v = sourceVehicles[vi];
      if (
        !options?.vehicles &&
        v.isParked &&
        !v.isPlayerControlled &&
        Math.abs(v.speed) < 0.2 &&
        Math.abs(v.vx || 0) < 0.2 &&
        Math.abs(v.vy || 0) < 0.2
      ) {
        continue;
      }
      const vcx = Math.floor(v.x / PROP_CELL_SIZE);
      const vcy = Math.floor(v.y / PROP_CELL_SIZE);
      for (let dx = -1; dx <= 1; dx++) {
        const hx = Math.imul(vcx + dx, 73856093);
        for (let dy = -1; dy <= 1; dy++) {
          const idx = (hx ^ Math.imul(vcy + dy, 19349663)) & PROP_STAMP_MASK;
          activeVehiclePropCellStamp[idx] = stamp;
        }
      }
      propsGrid.queryCallback(v.x - 130, v.y - 130, 260, 260, addPropCandidate);
    }
    propsToProcess = propCandidateScratch;
  } else {
    for (let vi = 0; vi < sourceVehicles.length; vi++) {
      const v = sourceVehicles[vi];
      if (
        !options?.vehicles &&
        v.isParked &&
        !v.isPlayerControlled &&
        Math.abs(v.speed) < 0.2 &&
        Math.abs(v.vx || 0) < 0.2 &&
        Math.abs(v.vy || 0) < 0.2
      ) {
        continue;
      }
      const vcx = Math.floor(v.x / PROP_CELL_SIZE);
      const vcy = Math.floor(v.y / PROP_CELL_SIZE);
      for (let dx = -1; dx <= 1; dx++) {
        const hx = Math.imul(vcx + dx, 73856093);
        for (let dy = -1; dy <= 1; dy++) {
          const idx = (hx ^ Math.imul(vcy + dy, 19349663)) & PROP_STAMP_MASK;
          activeVehiclePropCellStamp[idx] = stamp;
        }
      }
    }
  }

  // 1. UPDATE PROPS, RIGID-BODY SLIDING, STRUCTURAL DEFORMATION & WATER FOUNTAINS
  for (let propLoopIdx = 0; propLoopIdx < propsToProcess.length; propLoopIdx++) {
    const prop = propsToProcess[propLoopIdx];
    if (prop.originX === undefined) prop.originX = prop.x;
    if (prop.originY === undefined) prop.originY = prop.y;
    if (prop.originAngle === undefined) prop.originAngle = prop.angle ?? 0;

    const isSliding = Boolean(prop.breakVX || prop.breakVY || prop.breakSpin);
    const hasFountain = prop.type === 'hydrant' && (prop.waterFountainTimer ?? 0) > 0;
    if (!isSliding && !hasFountain) {
      const pcx = Math.floor(prop.x / PROP_CELL_SIZE);
      const pcy = Math.floor(prop.y / PROP_CELL_SIZE);
      const pIdx = (Math.imul(pcx, 73856093) ^ Math.imul(pcy, 19349663)) & PROP_STAMP_MASK;
      if (activeVehiclePropCellStamp[pIdx] !== stamp) {
        continue;
      }
    }

    const hitbox = getPropHitbox(prop);
    const canBodyMove =
      hitbox.anchorType === 'movable_rigid' ||
      (prop.isBroken && hitbox.postBreakMode === 'detach_body');

    if (!options?.skipDynamicIntegration) {
      if (!canBodyMove) {
        prop.x = prop.originX;
        prop.y = prop.originY;
        prop.breakVX = 0;
        prop.breakVY = 0;
        prop.breakSpin = 0;
      } else if (prop.breakVX || prop.breakVY || prop.breakSpin) {
        const vx = prop.breakVX || 0;
        const vy = prop.breakVY || 0;
        const speed = Math.hypot(vx, vy);
        if (speed > 0.5) {
          const nextX = prop.x + vx * dt;
          const nextY = prop.y + vy * dt;

          let hitBuilding = false;
          for (const b of world.buildings) {
            if (
              nextX >= b.x - 5 &&
              nextX <= b.x + b.width + 5 &&
              nextY >= b.y - 5 &&
              nextY <= b.y + b.height + 5
            ) {
              hitBuilding = true;
              break;
            }
          }
          if (hitBuilding) {
            prop.breakVX = -vx * 0.2;
            prop.breakVY = -vy * 0.2;
            prop.breakSpin = (prop.breakSpin || 0) * 0.3;
          } else {
            prop.x = nextX;
            prop.y = nextY;
            propsGrid?.relocate?.(prop);
          }

          const decel = hitbox.frictionKinetic * 420 * dt;
          const newSpeed = Math.max(0, speed - decel);
          const ratio = newSpeed / speed;
          prop.breakVX = (prop.breakVX || 0) * ratio;
          prop.breakVY = (prop.breakVY || 0) * ratio;
        } else {
          prop.breakVX = 0;
          prop.breakVY = 0;
        }

        const spin = prop.breakSpin || 0;
        if (Math.abs(spin) > 0.02) {
          prop.angle = (prop.angle ?? 0) + spin * dt;
          const spinDecel = hitbox.frictionKinetic * 14 * dt;
          const newSpin = Math.max(0, Math.abs(spin) - spinDecel) * Math.sign(spin);
          prop.breakSpin = newSpin;
        } else {
          prop.breakSpin = 0;
        }
      }

      if (prop.type === 'hydrant' && (prop.waterFountainTimer ?? 0) > 0) {
        prop.waterFountainTimer = (prop.waterFountainTimer ?? 35) - dt;
        const pipeX = prop.originX ?? prop.x;
        const pipeY = prop.originY ?? prop.y;
        if (Math.random() < 0.85) {
          const fountainSpeed = 180 + Math.random() * 100;
          const fountainAngle = -Math.PI / 2 + (Math.random() * 0.3 - 0.15);
          world.particles.push({
            x: pipeX + (Math.random() * 4 - 2),
            y: pipeY - 4,
            vx: Math.cos(fountainAngle) * fountainSpeed * 0.3,
            vy: Math.sin(fountainAngle) * fountainSpeed,
            radius: 3 + Math.random() * 4,
            color: '#60a5fa',
            alpha: 0.85,
            life: 0,
            maxLife: 0.6 + Math.random() * 0.4,
            type: 'water_fountain'
          });
        }
      }
    }

    if (hitbox.shape === 'none') {
      if (!options?.skipDynamicIntegration && prop.type === 'manhole') {
        const nearVehs = vehGrid ? vehGrid.queryRadius(prop.x, prop.y, 35, scratchVehicleList) : sourceVehicles;
        for (const veh of nearVehs) {
          const dx = veh.x - prop.x;
          const dy = veh.y - prop.y;
          if (dx * dx + dy * dy < 144 && Math.abs(veh.speed) > 18) {
            sound.playManholeClank(sound.vehicleSoundCoords(prop.x, prop.y, veh));
          }
        }
      }
      continue;
    }

    const vehQueryR =
      hitbox.shape === 'box' && ((hitbox.halfWidth ?? 0) > 55 || (hitbox.halfHeight ?? 0) > 55)
        ? Math.max(110, Math.hypot(hitbox.halfWidth ?? 0, hitbox.halfHeight ?? 0) + 55)
        : 110;
    const vehiclesToCheck = vehGrid ? vehGrid.queryRadius(prop.x, prop.y, vehQueryR, scratchVehicleList) : sourceVehicles;

    for (const veh of vehiclesToCheck) {
      const col = checkPropVehicleCollision(prop, veh);
      if (!col.collided) continue;
      anyContact = true;

      const contactX = col.contactX;
      const contactY = col.contactY;
      const pushDist = Math.hypot(col.pushX, col.pushY) || 1;
      let pushX = col.pushX;
      let pushY = col.pushY;
      let normX = pushX / pushDist;
      let normY = pushY / pushDist;
      const propObstacleId = `prop_${prop.id || `${Math.round(prop.originX ?? prop.x)}_${Math.round(prop.originY ?? prop.y)}`}`;
      const propHitKey = `${veh.id}_${prop.id || `${Math.round(prop.x)}_${Math.round(prop.y)}_${propLoopIdx}`}`;
      const alreadyDamagedProp = Boolean(options?.propDamageDone && options.propDamageDone.has(propHitKey));

      // CASE A: Toppled pole stump or collapsed fence breach on the ground
      if (
        prop.isBroken &&
        (hitbox.postBreakMode === 'topple_pole' || hitbox.postBreakMode === 'collapse_breach')
      ) {
        if (!options?.skipDynamicIntegration) {
          const vehSpeed = Math.hypot(veh.vx, veh.vy);
          if (vehSpeed > 8) {
            const rubbleDrag = Math.min(0.18, (hitbox.resistance * 0.25) * dt * 8);
            veh.vx *= 1 - rubbleDrag;
            veh.vy *= 1 - rubbleDrag;
            veh.speed *= 1 - rubbleDrag;
            if (vehSpeed > 32 && (!prop.lastImpactTime || Date.now() - prop.lastImpactTime > 380)) {
              prop.lastImpactTime = Date.now();
              sound.playManholeClank(sound.vehicleSoundCoords(prop.x, prop.y, veh));
            }
          }
        }
        continue;
      }

      // CASE B: Indestructible heavy structures (concrete poles, wells, containers, fuel tanks, garage doors)
      if (hitbox.isIndestructible) {
        const acB = veh.activeCrumple;
        const sameCrumpleB = Boolean(
          acB &&
          acB.timer > 0 &&
          !acB.preserveVelocity &&
          (acB.obstacleId === propObstacleId || (normX * acB.normalX + normY * acB.normalY) > 0.65)
        );
        if (sameCrumpleB && acB && (normX * acB.normalX + normY * acB.normalY) < 0.25) {
          normX = acB.normalX;
          normY = acB.normalY;
          const mag = Math.max(0.1, pushDist);
          pushX = normX * mag;
          pushY = normY * mag;
        }
        recordVehicleStaticContact(veh, normX, normY, contactX, contactY, hitbox.displayNameRu, 14000);
        const poleParts = normalAndTangential(veh.vx, veh.vy, normX, normY);
        const poleNormalSpeed = poleParts.normalApproach;
        const poleTangentialSpeed = Math.abs(poleParts.tangential);

        if (options?.positionOnly || sameCrumpleB) {
          veh.x += pushX;
          veh.y += pushY;
          if (options?.positionOnly && !sameCrumpleB && poleNormalSpeed > 0) {
            veh.vx += normX * poleNormalSpeed;
            veh.vy += normY * poleNormalSpeed;
            syncVehicleVelocityScalars(veh);
          }
          if (!sameCrumpleB && poleNormalSpeed > 12 && options?.allowDamage !== false && !alreadyDamagedProp) {
            // Secondary impact onto indestructible prop discovered during solver pass
          } else {
            continue;
          }
        }

        const impactSpeed = Math.hypot(veh.vx, veh.vy);
        if (poleNormalSpeed > 16 && options?.allowDamage !== false && !alreadyDamagedProp) {
          options?.propDamageDone?.add(propHitKey);
          const crumpleDuration = 0.10 + Math.min(0.08, impactSpeed / 800);
          const cWidth = col.contactWidthPx ?? propContactWidthPx(hitbox, prop.angle || 0, normX, normY);

          veh.activeCrumple = {
            timer: crumpleDuration,
            totalDuration: crumpleDuration,
            normalX: normX,
            normalY: normY,
            initialSpeed: veh.speed,
            initialNormalSpeed: poleNormalSpeed,
            initialTangentialSpeed: poleParts.tangential,
            reboundSpeed: 0,
            contactX,
            contactY,
            isNarrowImpact: cWidth < 14,
            contactWidthPx: cWidth,
            obstacleId: propObstacleId
          };

          applyVehicleDamageAndDeformation(
            veh, contactX, contactY, poleNormalSpeed, poleTangentialSpeed, world, 14000, true, cWidth, false, normX, normY
          );

          const recheck = checkPropVehicleCollision(prop, veh);
          if (recheck.collided) {
            veh.x += recheck.pushX;
            veh.y += recheck.pushY;
          }

          sound.playCollision(Math.min(1.0, poleNormalSpeed / 80), sound.vehicleSoundCoords(prop.x, prop.y, veh));

          if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
            registerSoftBodyImpactContext(veh, hitbox.displayNameRu);
          } else {
            if (isVehicleDisabledOrCrashed(veh)) {
              veh.turnSignal = 'hazard';
              veh.brakeLightsOn = true;
              veh.targetSpeed = 0;
              veh.speed = 0;
              veh.aiState = 'stopping_obstacle';
            } else {
              veh.aiState = (veh.inIntersection || veh.currentConnection) ? 'in_intersection' : 'driving';
              veh.avoidanceCooldown = 0;
            }
          }
        } else {
          veh.x += pushX;
          veh.y += pushY;
          if (poleNormalSpeed > 0) {
            veh.vx += normX * poleNormalSpeed;
            veh.vy += normY * poleNormalSpeed;
            syncVehicleVelocityScalars(veh);
          }
          if (poleNormalSpeed > 6.5 && options?.allowDamage !== false && !alreadyDamagedProp) {
            options?.propDamageDone?.add(propHitKey);
            const cWidth = col.contactWidthPx ?? propContactWidthPx(hitbox, prop.angle || 0, normX, normY);
            accumulateVehicleCrush(veh, contactX, contactY, contactX, contactY, poleNormalSpeed * 0.65, 14000, hitbox.displayNameRu, world, player, cWidth, normX, normY);
          }
        }

        if (!options?.skipDynamicIntegration && Math.hypot(veh.vx, veh.vy) > 20) {
          for (let d = 0; d < 4; d++) {
            const dAngle = Math.random() * Math.PI * 2;
            const dSpeed = 25 + Math.random() * 70;
            world.particles.push({
              x: contactX,
              y: contactY,
              vx: Math.cos(dAngle) * dSpeed,
              vy: Math.sin(dAngle) * dSpeed,
              radius: 1.50 + Math.random() * 1.35,
              aspect: 1.2 + Math.random() * 0.5,
              color: '#a8a29e',
              secondaryColor: '#57534e',
              alpha: 0.92,
              life: 0,
              maxLife: 25.0,
              type: 'debris',
              debrisSubtype: 'concrete_chip',
              angle: Math.random() * Math.PI * 2,
              angularVelocity: (Math.random() - 0.5) * 20,
              shapeSeed: Math.floor(Math.random() * 10000),
              z: 0.8 + Math.random() * 1.0,
              vz: 15 + Math.random() * 25,
              bounces: 2,
              splatted: false
            });
          }
        }
        continue;
      }

      // Disabled / stopped AI vehicle clamp
      if (!veh.isPlayerControlled && (isVehicleDisabledOrCrashed(veh) || (veh.aiState === 'stopping_obstacle' && Math.abs(veh.speed) < 2.0))) {
        veh.x += pushX;
        veh.y += pushY;
        if (Math.hypot(veh.vx, veh.vy) < 2.0) {
          veh.speed = 0;
          veh.vx = 0;
          veh.vy = 0;
          veh.angularVelocity = 0;
          veh.steerAngle = 0;
          continue;
        }
      }

      const vehMass = Math.max(400, (veh.mass || CAR_CONFIGS[veh.type]?.mass || 1400) + (veh.massBonusKg || 0));
      const propMass = Math.max(5, hitbox.massKg);
      const cWidth = col.contactWidthPx ?? propContactWidthPx(hitbox, prop.angle || 0, normX, normY);

      const propVX = prop.breakVX || 0;
      const propVY = prop.breakVY || 0;
      const relVX = veh.vx - propVX;
      const relVY = veh.vy - propVY;
      const velIntoNormal = -(relVX * normX + relVY * normY);
      const tangentialVel = Math.abs(-relVX * normY + relVY * normX);

      const pAngle = prop.angle ?? 0;
      const cosP = Math.cos(pAngle);
      const sinP = Math.sin(pAngle);
      const dxC = contactX - prop.x;
      const dyC = contactY - prop.y;
      prop.dentLocalX = dxC * cosP + dyC * sinP;
      prop.dentLocalY = -dxC * sinP + dyC * cosP;

      // CASE C: Granular / bulk mounds
      if (hitbox.anchorType === 'granular_mound') {
        veh.x += col.pushX * 0.92;
        veh.y += col.pushY * 0.92;

        if (velIntoNormal > 0 && (!options?.positionOnly || (velIntoNormal > 12 && options?.allowDamage !== false && !alreadyDamagedProp))) {
          options?.propDamageDone?.add(propHitKey);
          const reducedMass = (vehMass * propMass) / (vehMass + propMass);
          const normalEnergy = 0.5 * reducedMass * velIntoNormal * velIntoNormal;
          const absorbFrac = Math.min(0.92, 0.55 + hitbox.resistance * 0.45);

          veh.vx += normX * velIntoNormal * absorbFrac;
          veh.vy += normY * velIntoNormal * absorbFrac;
          veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(veh.speed || 1);

          const dmgDelta = Math.min(0.45, normalEnergy / Math.max(1e6, hitbox.breakEnergy));
          prop.damageLevel = Math.min(0.85, (prop.damageLevel ?? 0) + dmgDelta);

          if (velIntoNormal > 24 && options?.allowDamage !== false) {
            const effDamageSpeed = velIntoNormal * hitbox.resistance;
            applyVehicleDamageAndDeformation(
              veh, contactX, contactY, effDamageSpeed, tangentialVel, world, propMass * 3, true, cWidth, false, normX, normY
            );
            sound.playCollision(Math.min(0.85, velIntoNormal / 110), sound.vehicleSoundCoords(prop.x, prop.y, veh));
            if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
              registerSoftBodyImpactContext(veh, hitbox.displayNameRu);
            }
          }
        }
        continue;
      }

      // CASE D: Movable rigid bodies
      if (canBodyMove) {
        const invVeh = 1 / vehMass;
        const invProp = 1 / propMass;
        const invSum = invVeh + invProp;
        const vehShare = invVeh / invSum;
        const propShare = invProp / invSum;

        veh.x += col.pushX * (0.45 + 0.55 * vehShare);
        veh.y += col.pushY * (0.45 + 0.55 * vehShare);
        prop.x -= col.pushX * (0.55 * propShare);
        prop.y -= col.pushY * (0.55 * propShare);
        propsGrid?.relocate?.(prop);

        if (velIntoNormal > 0 && options?.allowDamage !== false && !alreadyDamagedProp) {
          options?.propDamageDone?.add(propHitKey);
          const reducedMass = 1 / invSum;
          const normalEnergy = 0.5 * reducedMass * velIntoNormal * velIntoNormal;
          const restitution = prop.type === 'cone' || prop.type === 'industrial_tires' || prop.type === 'garage_tires_heap' ? 0.25 : 0.10;
          const impulseJ = (1 + restitution) * velIntoNormal * reducedMass;

          const staticThresholdVel = hitbox.frictionStatic * 18 * (propMass / (vehMass + propMass));

          const dvVeh = impulseJ * invVeh;
          veh.vx += normX * dvVeh;
          veh.vy += normY * dvVeh;
          veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(veh.speed || 1);

          const rVehX = contactX - veh.x;
          const rVehY = contactY - veh.y;
          const torqueArmVeh = rVehX * normY - rVehY * normX;
          veh.angularVelocity = (veh.angularVelocity || 0) + (torqueArmVeh * dvVeh) / Math.max(180, veh.length * veh.width * 0.35);

          if (velIntoNormal > staticThresholdVel || Math.hypot(propVX, propVY) > 1.0) {
            const dvProp = impulseJ * invProp;
            prop.breakVX = propVX - normX * dvProp;
            prop.breakVY = propVY - normY * dvProp;

            const rPropX = contactX - prop.x;
            const rPropY = contactY - prop.y;
            const torqueArmProp = -(rPropX * normY - rPropY * normX);
            const propInertiaRadiusSq =
              hitbox.shape === 'box'
                ? ((hitbox.halfWidth ?? 8) ** 2 + (hitbox.halfHeight ?? 8) ** 2) / 3
                : ((hitbox.radius ?? 5) ** 2) * 0.6;
            prop.breakSpin = (prop.breakSpin || 0) + (torqueArmProp * dvProp) / Math.max(12, propInertiaRadiusSq);
          }

          if (normalEnergy > hitbox.yieldEnergy) {
            const dentAdd = (normalEnergy - hitbox.yieldEnergy) / Math.max(1e6, hitbox.breakEnergy - hitbox.yieldEnergy);
            prop.damageLevel = Math.min(1.0, (prop.damageLevel ?? 0) + dentAdd * 0.65);
          }

          const effectiveImpactSpeed = Math.max(dvVeh, velIntoNormal * (propMass / (vehMass + propMass)) * 1.35);
          if (effectiveImpactSpeed > 16 && prop.type !== 'cone') {
            applyVehicleDamageAndDeformation(
              veh, contactX, contactY, effectiveImpactSpeed, tangentialVel, world, propMass * 2.2, true, cWidth, false, normX, normY
            );
            sound.playCollision(Math.min(1.0, effectiveImpactSpeed / 95), sound.vehicleSoundCoords(prop.x, prop.y, veh));
            if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
              registerSoftBodyImpactContext(veh, hitbox.displayNameRu);
            }
          } else if (velIntoNormal > 14 && (!prop.lastImpactTime || Date.now() - prop.lastImpactTime > 220)) {
            prop.lastImpactTime = Date.now();
            sound.playCollision(Math.min(0.45, velIntoNormal / 120), sound.vehicleSoundCoords(prop.x, prop.y, veh));
          }
        }
        continue;
      }

      // CASE E: Fixed & Ground-Anchored Props
      recordVehicleStaticContact(veh, normX, normY, contactX, contactY, hitbox.displayNameRu, Math.max(6000, hitbox.massKg));

      const acE = veh.activeCrumple;
      const sameCrumpleE = Boolean(
        acE &&
        acE.timer > 0 &&
        !acE.preserveVelocity &&
        (acE.obstacleId === propObstacleId || (normX * acE.normalX + normY * acE.normalY) > 0.65)
      );
      if (sameCrumpleE && acE && (normX * acE.normalX + normY * acE.normalY) < 0.25) {
        normX = acE.normalX;
        normY = acE.normalY;
        const mag = Math.max(0.1, pushDist);
        pushX = normX * mag;
        pushY = normY * mag;
      }

      if (velIntoNormal <= 0 || options?.positionOnly || sameCrumpleE) {
        veh.x += pushX;
        veh.y += pushY;
        if (options?.positionOnly && !sameCrumpleE && velIntoNormal > 0) {
          veh.vx += normX * velIntoNormal;
          veh.vy += normY * velIntoNormal;
          syncVehicleVelocityScalars(veh);
        }
        if (!(options?.positionOnly && !sameCrumpleE && velIntoNormal > 14 && options?.allowDamage !== false && !alreadyDamagedProp)) {
          continue;
        }
      }

      if (options?.allowDamage === false || alreadyDamagedProp) {
        veh.x += pushX;
        veh.y += pushY;
        if (velIntoNormal > 0) {
          veh.vx += normX * velIntoNormal;
          veh.vy += normY * velIntoNormal;
          syncVehicleVelocityScalars(veh);
        }
        continue;
      }

      const normalEnergy = 0.5 * vehMass * velIntoNormal * velIntoNormal;
      const impactDirAngle = Math.atan2(-normY, -normX);

      // E1. Low-energy elastic contact
      if (normalEnergy < hitbox.yieldEnergy) {
        options?.propDamageDone?.add(propHitKey);
        veh.x += pushX;
        veh.y += pushY;
        veh.vx += normX * velIntoNormal * 1.08;
        veh.vy += normY * velIntoNormal * 1.08;
        veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(veh.speed || 1);

        if (normalEnergy > hitbox.yieldEnergy * 0.35) {
          prop.damageLevel = Math.min(0.25, (prop.damageLevel ?? 0) + 0.05);
          if (velIntoNormal > 15 && (!prop.lastImpactTime || Date.now() - prop.lastImpactTime > 250)) {
            prop.lastImpactTime = Date.now();
            sound.playCollision(Math.min(0.35, velIntoNormal / 100), sound.vehicleSoundCoords(prop.x, prop.y, veh));
          }
        }
        continue;
      }

      // E2. Medium-energy plastic deformation
      if (normalEnergy < hitbox.breakEnergy || hitbox.postBreakMode === 'remain_solid') {
        options?.propDamageDone?.add(propHitKey);
        const energyRatio = Math.min(1.0, (normalEnergy - hitbox.yieldEnergy) / Math.max(1e6, hitbox.breakEnergy - hitbox.yieldEnergy));
        prop.damageLevel = Math.min(0.95, Math.max(prop.damageLevel ?? 0, 0.18 + energyRatio * 0.72));
        prop.tiltAngle = impactDirAngle;
        prop.tiltAmount = Math.min(0.65, Math.max(prop.tiltAmount ?? 0, 0.12 + energyRatio * 0.48));

        const hadGlass = !prop.glassShattered;
        if (
          hadGlass &&
          (prop.type === 'bus_stop' || prop.type === 'kiosk' || prop.type === 'lamp' || prop.type === 'lamp_highway' || prop.type === 'street_lamp' || prop.type === 'cctv_pole' || prop.type === 'traffic_light') &&
          normalEnergy > hitbox.yieldEnergy * 1.15
        ) {
          prop.glassShattered = true;
          const glassCount = prop.type === 'bus_stop' || prop.type === 'kiosk' ? 10 : 5;
          for (let g = 0; g < glassCount; g++) {
            const gAngle = Math.random() * Math.PI * 2;
            const gSpeed = 35 + Math.random() * 75;
            world.particles.push({
              x: contactX + (Math.random() - 0.5) * 10,
              y: contactY + (Math.random() - 0.5) * 10,
              vx: Math.cos(gAngle) * gSpeed,
              vy: Math.sin(gAngle) * gSpeed,
              radius: 1.35 + Math.random() * 1.25,
              aspect: 1.25 + Math.random() * 0.55,
              color: 'rgba(224, 242, 254, 0.88)',
              alpha: 0.95,
              life: 0,
              maxLife: 25.0 + Math.random() * 10.0,
              type: 'glass_shard',
              glassSubtype: prop.type === 'bus_stop' || prop.type === 'kiosk' ? 'safety_pebble' : 'headlight',
              angle: Math.random() * Math.PI * 2,
              angularVelocity: (Math.random() - 0.5) * 26,
              shapeSeed: Math.floor(Math.random() * 10000),
              z: 1.4 + Math.random() * 1.8,
              vz: 24 + Math.random() * 40,
              bounces: 2,
              splatted: false
            });
          }
        }

        const crumpleDuration = 0.09 + Math.min(0.08, velIntoNormal / 800);
        veh.activeCrumple = {
          timer: crumpleDuration,
          totalDuration: crumpleDuration,
          normalX: normX,
          normalY: normY,
          initialSpeed: veh.speed,
          initialNormalSpeed: velIntoNormal,
          initialTangentialSpeed: (-relVX * normY + relVY * normX),
          reboundSpeed: 0,
          contactX,
          contactY,
          isNarrowImpact: cWidth < 14,
          contactWidthPx: cWidth,
          obstacleId: propObstacleId
        };

        applyVehicleDamageAndDeformation(
          veh, contactX, contactY, velIntoNormal * Math.max(0.45, hitbox.resistance), tangentialVel, world, Infinity, true, cWidth, false, normX, normY
        );

        const recheck = checkPropVehicleCollision(prop, veh);
        if (recheck.collided) {
          veh.x += recheck.pushX;
          veh.y += recheck.pushY;
        }
        const residualInto = -(veh.vx * normX + veh.vy * normY);
        if (residualInto > 0) {
          veh.vx += normX * residualInto;
          veh.vy += normY * residualInto;
          veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(veh.speed || 1);
        }

        sound.playCollision(Math.min(1.0, velIntoNormal / 85), sound.vehicleSoundCoords(prop.x, prop.y, veh));
        if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
          registerSoftBodyImpactContext(veh, hitbox.displayNameRu);
        } else if (!veh.isPlayerControlled) {
          veh.aiState = isVehicleDisabledOrCrashed(veh) ? 'stopping_obstacle' : 'reversing';
        }
        continue;
      }

      // E3. High-energy structural shear / breach
      options?.propDamageDone?.add(propHitKey);
      prop.isBroken = true;
      prop.damageLevel = 1.0;
      prop.tiltAngle = impactDirAngle;
      prop.tiltAmount = 1.0;
      prop.breakAngle = impactDirAngle + (Math.random() - 0.5) * 0.15;

      const remainingEnergy = Math.max(0, normalEnergy - hitbox.breakEnergy);
      const afterNormalVel = Math.sqrt((2 * remainingEnergy) / vehMass);
      const absorbedNormalDeltaV = Math.max(0, velIntoNormal - afterNormalVel);

      veh.vx += normX * absorbedNormalDeltaV;
      veh.vy += normY * absorbedNormalDeltaV;
      veh.speed = Math.hypot(veh.vx, veh.vy) * Math.sign(veh.speed || 1);

      const rVehX = contactX - veh.x;
      const rVehY = contactY - veh.y;
      const torqueArmVeh = rVehX * normY - rVehY * normX;
      veh.angularVelocity = (veh.angularVelocity || 0) + (torqueArmVeh * absorbedNormalDeltaV) / Math.max(200, veh.length * veh.width * 0.4);

      if (prop.type === 'traffic_light' && prop.isMasterLight && prop.intersectionId) {
        const inter = world.intersections.find(i => i.id === prop.intersectionId);
        if (inter) {
          inter.isSignalLost = true;
          trafficDiagnostics.log('light', `SIGNAL LOST: Master control box destroyed at ${inter.id.toUpperCase()}`, undefined, inter.id);
        }
      }

      if (hitbox.postBreakMode === 'detach_body') {
        const launchSpeed = Math.max(28, afterNormalVel * 0.85 + absorbedNormalDeltaV * 0.35);
        prop.breakVX = -normX * launchSpeed;
        prop.breakVY = -normY * launchSpeed;
        prop.breakSpin = (Math.random() - 0.5) * 7;
        activeDynamicProps.add(prop);
      } else {
        prop.breakVX = 0;
        prop.breakVY = 0;
        prop.breakSpin = 0;
      }

      sound.playPropBreak(prop.type, { x: prop.x, y: prop.y });

      const damageSpeed = Math.max(absorbedNormalDeltaV * 1.35, velIntoNormal * hitbox.resistance);
      applyVehicleDamageAndDeformation(
        veh, contactX, contactY, damageSpeed, tangentialVel, world, Infinity, true, cWidth, false, normX, normY
      );

      if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
        registerSoftBodyImpactContext(veh, hitbox.displayNameRu);
      }

      if (prop.type === 'hydrant' || prop.type === 'water_standpipe') {
        prop.waterFountainTimer = prop.type === 'hydrant' ? 35 : 22;
        activeDynamicProps.add(prop);
        sound.playWaterSpray({ x: prop.x, y: prop.y });
        const pipeX = prop.originX ?? prop.x;
        const pipeY = prop.originY ?? prop.y;
        world.puddles.push({
          id: `puddle_hydrant_${Date.now()}`,
          x: pipeX,
          y: pipeY,
          radiusX: prop.type === 'hydrant' ? 25 : 18,
          radiusY: prop.type === 'hydrant' ? 18 : 13,
          angle: 0,
          rippleTimer: 0
        });
      }

      let debrisColor = '#64748b';
      let debrisCount = 6;
      let debrisSubtype: 'plastic_chunk' | 'metal_flake' | 'concrete_chip' | 'wood_splinter' = 'plastic_chunk';

      if (prop.type === 'hydrant') { debrisColor = '#ef4444'; debrisCount = 7; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'water_standpipe') { debrisColor = '#0284c7'; debrisCount = 6; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'bench') { debrisColor = '#b45309'; debrisCount = 8; debrisSubtype = 'wood_splinter'; }
      else if (prop.type === 'bus_stop') { debrisColor = '#94a3b8'; debrisCount = 8; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'dumpster') {
        debrisColor = '#15803d'; debrisCount = 8; debrisSubtype = 'metal_flake';
        LitterSystem.spawnTrashCanSpill(world, contactX, contactY, veh.vx, veh.vy, 7);
      }
      else if (prop.type === 'trash_can') {
        debrisColor = '#475569'; debrisCount = 6; debrisSubtype = 'metal_flake';
        LitterSystem.spawnTrashCanSpill(world, contactX, contactY, veh.vx, veh.vy, 5);
      }
      else if (prop.type === 'kiosk') { debrisColor = '#0284c7'; debrisCount = 9; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'mailbox') { debrisColor = '#2563eb'; debrisCount = 6; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'flowerbed') { debrisColor = '#78350f'; debrisCount = 7; debrisSubtype = 'concrete_chip'; }
      else if (prop.type === 'tire_flowerbed') { debrisColor = '#1e293b'; debrisCount = 6; debrisSubtype = 'plastic_chunk'; }
      else if (prop.type === 'cone') { debrisColor = '#ea580c'; debrisCount = 5; debrisSubtype = 'plastic_chunk'; }
      else if (prop.type === 'bollard') { debrisColor = '#334155'; debrisCount = 5; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'traffic_light') { debrisColor = '#eab308'; debrisCount = 7; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'lamp_highway' || prop.type === 'lamp' || prop.type === 'street_lamp' || prop.type === 'cctv_pole') { debrisColor = '#94a3b8'; debrisCount = 7; debrisSubtype = 'metal_flake'; }
      else if (prop.type === 'fallen_log') { debrisColor = '#78350f'; debrisCount = 9; debrisSubtype = 'wood_splinter'; }
      else if (prop.type === 'anthill') { debrisColor = '#5c4028'; debrisCount = 10; debrisSubtype = 'wood_splinter'; }

      for (let d = 0; d < debrisCount; d++) {
        const dAngle = Math.random() * Math.PI * 2;
        const dSpeed = 40 + Math.random() * 85;
        world.particles.push({
          x: contactX,
          y: contactY,
          vx: Math.cos(dAngle) * dSpeed,
          vy: Math.sin(dAngle) * dSpeed,
          radius: 1.45 + Math.random() * 1.35,
          aspect: debrisSubtype === 'wood_splinter' ? (2.2 + Math.random() * 1.2) : (1.3 + Math.random() * 0.5),
          color: debrisColor,
          secondaryColor: debrisSubtype === 'wood_splinter' ? '#fde68a' : '#334155',
          alpha: 0.94,
          life: 0,
          maxLife: 28.0 + Math.random() * 12.0,
          type: 'debris',
          debrisSubtype,
          angle: Math.random() * Math.PI * 2,
          angularVelocity: (Math.random() - 0.5) * 22,
          shapeSeed: Math.floor(Math.random() * 10000),
          z: 1.0 + Math.random() * 1.4,
          vz: 18 + Math.random() * 32,
          bounces: 2,
          splatted: false
        });
      }

      if (prop.type === 'lamp_highway' || prop.type === 'lamp' || prop.type === 'street_lamp' || prop.type === 'cctv_pole' || prop.type === 'traffic_light') {
        prop.glassShattered = true;
        for (let g = 0; g < 6; g++) {
          const gAngle = Math.random() * Math.PI * 2;
          const gSpeed = 30 + Math.random() * 60;
          world.particles.push({
            x: prop.x,
            y: prop.y,
            vx: Math.cos(gAngle) * gSpeed,
            vy: Math.sin(gAngle) * gSpeed,
            radius: 1.35 + Math.random() * 1.25,
            aspect: 1.3 + Math.random() * 0.6,
            color: (prop.type === 'traffic_light' && g % 2 === 0) ? '#fbbf24' : '#f8fafc',
            alpha: 0.95,
            life: 0,
            maxLife: 25.0 + Math.random() * 10.0,
            type: 'glass_shard',
            glassSubtype: 'headlight',
            angle: Math.random() * Math.PI * 2,
            angularVelocity: (Math.random() - 0.5) * 25,
            shapeSeed: Math.floor(Math.random() * 10000),
            z: 1.6 + Math.random() * 1.6,
            vz: 22 + Math.random() * 35,
            bounces: 2,
            splatted: false
          });
        }
      }
      continue;
    }
  }

  if (usePropsGrid && !options?.skipDynamicIntegration) {
    for (let pIdx = 0; pIdx < propCandidateScratch.length; pIdx++) {
      const p = propCandidateScratch[pIdx];
      const isDyn = Boolean(p.breakVX || p.breakVY || p.breakSpin) || (p.type === 'hydrant' && (p.waterFountainTimer ?? 0) > 0);
      if (isDyn) activeDynamicProps.add(p);
      else activeDynamicProps.delete(p);
    }
  }

  // 1a. STANDING & TOPPLED TREE TRUNKS (narrow circular trunks with size-scaled bending/shearing)
  if (world.trees && world.trees.length > 0 && sourceVehicles.length > 0) {
    const treesToProcess: Tree[] = [];
    const useTreeGrid = Boolean(options?.treeGrid && typeof options.treeGrid.queryCallback === 'function');
    if (useTreeGrid) {
      treeCandidateVisitId = (treeCandidateVisitId + 1) & 0x3fffffff;
      if (treeCandidateVisitId === 0) treeCandidateVisitId = 1;
      const tVisit = treeCandidateVisitId;
      const addTreeCandidate = (t: Tree) => {
        if ((t as any)._treeCandidateVisitId !== tVisit) {
          (t as any)._treeCandidateVisitId = tVisit;
          treesToProcess.push(t);
        }
      };
      for (let vi = 0; vi < sourceVehicles.length; vi++) {
        const v = sourceVehicles[vi];
        options!.treeGrid!.queryCallback(v.x - 130, v.y - 130, 260, 260, addTreeCandidate);
      }
    } else {
      for (let ti = 0; ti < world.trees.length; ti++) {
        const tr = world.trees[ti];
        const tcx = Math.floor(tr.x / PROP_CELL_SIZE);
        const tcy = Math.floor(tr.y / PROP_CELL_SIZE);
        const tIdx = (Math.imul(tcx, 73856093) ^ Math.imul(tcy, 19349663)) & PROP_STAMP_MASK;
        if (activeVehiclePropCellStamp[tIdx] === stamp) {
          treesToProcess.push(tr);
        }
      }
    }

    const season = world.calendar?.season || 'summer';
    for (let ti = 0; ti < treesToProcess.length; ti++) {
      const tree = treesToProcess[ti];
      const crownR = Math.max(8, tree.radius || 16);
      const trunkR = treeTrunkRadius(tree);
      const vehiclesToCheck = vehGrid ? vehGrid.queryRadius(tree.x, tree.y, 110, scratchVehicleList) : sourceVehicles;

      for (const veh of vehiclesToCheck) {
        const col = checkPedestrianVehicleCollision(tree.x, tree.y, trunkR, veh);
        if (!col.collided) continue;
        anyContact = true;

        if (tree.isBroken) {
          if (!options?.skipDynamicIntegration) {
            const vehSpeed = Math.hypot(veh.vx, veh.vy);
            if (vehSpeed > 8) {
              const stumpDrag = Math.min(0.22, 0.25 * dt * 8);
              veh.vx *= 1 - stumpDrag;
              veh.vy *= 1 - stumpDrag;
              veh.speed *= 1 - stumpDrag;
              if (vehSpeed > 32 && (!tree.lastImpactTime || Date.now() - tree.lastImpactTime > 400)) {
                tree.lastImpactTime = Date.now();
                sound.playManholeClank(sound.vehicleSoundCoords(tree.x, tree.y, veh));
              }
            }
          }
          continue;
        }

        let pushX = tree.x - col.x;
        let pushY = tree.y - col.y;
        const pushDist = Math.hypot(pushX, pushY) || 1;
        let normX = pushX / pushDist;
        let normY = pushY / pushDist;
        const contactX = tree.x + normX * trunkR;
        const contactY = tree.y + normY * trunkR;

        const treeObstacleId = `tree_${tree.id || `${Math.round(tree.x)}_${Math.round(tree.y)}`}`;
        const treeHitKey = `${veh.id}_${treeObstacleId}`;
        const alreadyDamagedTree = Boolean(options?.propDamageDone && options.propDamageDone.has(treeHitKey));

        const acT = veh.activeCrumple;
        const sameCrumpleT = Boolean(
          acT &&
          acT.timer > 0 &&
          !acT.preserveVelocity &&
          (acT.obstacleId === treeObstacleId || (normX * acT.normalX + normY * acT.normalY) > 0.65)
        );
        if (sameCrumpleT && acT && (normX * acT.normalX + normY * acT.normalY) < 0.25) {
          normX = acT.normalX;
          normY = acT.normalY;
          const mag = Math.max(0.1, pushDist);
          pushX = normX * mag;
          pushY = normY * mag;
        }

        const isThinTree = crownR <= 13;
        const isThickTree = crownR > 18;
        const treeYieldEnergy = isThinTree ? 1.6e6 : isThickTree ? 4.2e6 : 2.8e6;
        const treeBreakEnergy = isThinTree
          ? 1.4e7
          : isThickTree
            ? 2.8e8 * Math.pow(crownR / 18, 2.2)
            : 1.6e8;
        const treeResistance = isThinTree ? 0.55 : isThickTree ? 0.96 : 0.88;
        const treeEffMass = isThinTree ? 4500 : isThickTree ? 18000 : 14000;
        const cWidth = Math.max(4.0, trunkR * 2);

        recordVehicleStaticContact(veh, normX, normY, contactX, contactY, 'дерево', treeEffMass);

        const velIntoNormal = -(veh.vx * normX + veh.vy * normY);
        const tangentialVel = Math.abs(-veh.vx * normY + veh.vy * normX);

        if (velIntoNormal <= 0 || options?.positionOnly || sameCrumpleT) {
          veh.x += pushX;
          veh.y += pushY;
          if (options?.positionOnly && !sameCrumpleT && velIntoNormal > 0) {
            veh.vx += normX * velIntoNormal;
            veh.vy += normY * velIntoNormal;
            syncVehicleVelocityScalars(veh);
          }
          if (!(options?.positionOnly && !sameCrumpleT && velIntoNormal > 14 && options?.allowDamage !== false && !alreadyDamagedTree)) {
            continue;
          }
        }

        if (options?.allowDamage === false || alreadyDamagedTree) {
          veh.x += pushX;
          veh.y += pushY;
          if (velIntoNormal > 0) {
            veh.vx += normX * velIntoNormal;
            veh.vy += normY * velIntoNormal;
            syncVehicleVelocityScalars(veh);
          }
          continue;
        }

        const vehMass = Math.max(400, (veh.mass || CAR_CONFIGS[veh.type]?.mass || 1400) + (veh.massBonusKg || 0));
        const normalEnergy = 0.5 * vehMass * velIntoNormal * velIntoNormal;
        const impactDirAngle = Math.atan2(-normY, -normX);

        if (velIntoNormal > 12) {
          ForestSystem.triggerTreeShake(
            tree.id || treeObstacleId,
            tree.x,
            tree.y,
            crownR,
            Math.min(1.5, velIntoNormal / 90),
            -normX,
            -normY,
            season,
            world
          );
        }

        if (normalEnergy < treeYieldEnergy) {
          options?.propDamageDone?.add(treeHitKey);
          veh.x += pushX;
          veh.y += pushY;
          veh.vx += normX * velIntoNormal * 1.05;
          veh.vy += normY * velIntoNormal * 1.05;
          syncVehicleVelocityScalars(veh);
          if (velIntoNormal > 15 && (!tree.lastImpactTime || Date.now() - tree.lastImpactTime > 260)) {
            tree.lastImpactTime = Date.now();
            sound.playCollision(Math.min(0.45, velIntoNormal / 100), sound.vehicleSoundCoords(tree.x, tree.y, veh));
          }
          continue;
        }

        if (normalEnergy < treeBreakEnergy) {
          options?.propDamageDone?.add(treeHitKey);
          const energyRatio = Math.min(1.0, (normalEnergy - treeYieldEnergy) / Math.max(1e6, treeBreakEnergy - treeYieldEnergy));
          tree.damageLevel = Math.min(0.95, Math.max(tree.damageLevel ?? 0, 0.12 + energyRatio * 0.65));
          tree.tiltAngle = impactDirAngle;
          tree.tiltAmount = Math.min(0.55, Math.max(tree.tiltAmount ?? 0, 0.08 + energyRatio * 0.40));

          const crumpleDuration = 0.10 + Math.min(0.08, velIntoNormal / 800);
          veh.activeCrumple = {
            timer: crumpleDuration,
            totalDuration: crumpleDuration,
            normalX: normX,
            normalY: normY,
            initialSpeed: veh.speed,
            initialNormalSpeed: velIntoNormal,
            initialTangentialSpeed: (-veh.vx * normY + veh.vy * normX),
            reboundSpeed: 0,
            contactX,
            contactY,
            isNarrowImpact: true,
            contactWidthPx: cWidth,
            obstacleId: treeObstacleId
          };

          applyVehicleDamageAndDeformation(
            veh, contactX, contactY, velIntoNormal * treeResistance, tangentialVel, world, treeEffMass, true, cWidth, false, normX, normY
          );

          const recheckT = checkPedestrianVehicleCollision(tree.x, tree.y, trunkR, veh);
          if (recheckT.collided) {
            veh.x += tree.x - recheckT.x;
            veh.y += tree.y - recheckT.y;
          }
          const residualInto = -(veh.vx * normX + veh.vy * normY);
          if (residualInto > 0) {
            veh.vx += normX * residualInto;
            veh.vy += normY * residualInto;
            syncVehicleVelocityScalars(veh);
          }

          sound.playCollision(Math.min(1.0, velIntoNormal / 85), sound.vehicleSoundCoords(tree.x, tree.y, veh));
          if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
            registerSoftBodyImpactContext(veh, 'дерево');
          } else if (!veh.isPlayerControlled) {
            veh.aiState = isVehicleDisabledOrCrashed(veh) ? 'stopping_obstacle' : 'reversing';
          }
        } else {
          // High-energy snap: tree breaks and topples in direction of travel
          options?.propDamageDone?.add(treeHitKey);
          tree.isBroken = true;
          tree.damageLevel = 1.0;
          tree.tiltAngle = impactDirAngle;
          tree.tiltAmount = 1.0;
          tree.breakAngle = impactDirAngle + (Math.random() - 0.5) * 0.18;

          const remainingEnergy = Math.max(0, normalEnergy - treeBreakEnergy);
          const afterNormalVel = Math.sqrt((2 * remainingEnergy) / vehMass);
          const absorbedDeltaV = Math.max(0, velIntoNormal - afterNormalVel);

          veh.vx += normX * absorbedDeltaV;
          veh.vy += normY * absorbedDeltaV;
          syncVehicleVelocityScalars(veh);

          const rVehX = contactX - veh.x;
          const rVehY = contactY - veh.y;
          const torqueArmVeh = rVehX * normY - rVehY * normX;
          veh.angularVelocity = (veh.angularVelocity || 0) + (torqueArmVeh * absorbedDeltaV) / Math.max(200, veh.length * veh.width * 0.4);

          sound.playCollision(Math.min(1.0, absorbedDeltaV / 90), sound.vehicleSoundCoords(tree.x, tree.y, veh));

          const damageSpeed = Math.max(absorbedDeltaV * 1.25, velIntoNormal * treeResistance);
          applyVehicleDamageAndDeformation(
            veh, contactX, contactY, damageSpeed, tangentialVel, world, treeEffMass, true, cWidth, false, normX, normY
          );

          if (player && (veh.isPlayerControlled || (player.isInVehicle && player.currentVehicleId === veh.id))) {
            registerSoftBodyImpactContext(veh, 'дерево');
          }
        }

        if (!options?.skipDynamicIntegration && world.particles && velIntoNormal > 18) {
          for (let d = 0; d < 6; d++) {
            const dAngle = Math.random() * Math.PI * 2;
            const dSpeed = 35 + Math.random() * 80;
            world.particles.push({
              x: contactX,
              y: contactY,
              vx: Math.cos(dAngle) * dSpeed,
              vy: Math.sin(dAngle) * dSpeed,
              radius: 1.4 + Math.random() * 1.2,
              aspect: 2.3 + Math.random() * 1.1,
              color: '#78350f',
              secondaryColor: '#fde68a',
              alpha: 0.94,
              life: 0,
              maxLife: 24.0 + Math.random() * 10.0,
              type: 'debris',
              debrisSubtype: 'wood_splinter',
              angle: Math.random() * Math.PI * 2,
              angularVelocity: (Math.random() - 0.5) * 20,
              shapeSeed: Math.floor(Math.random() * 10000),
              z: 1.0 + Math.random() * 1.4,
              vz: 18 + Math.random() * 30,
              bounces: 2,
              splatted: false
            });
          }
        }
      }
    }
  }

  // 1b. SOFT GUARDRAILS & IMPACT ATTENUATORS PHYSICS
  if (GuardrailPhysics.updateVehicleGuardrailCollisions(world, player, dt, {
    positionOnly: options?.positionOnly,
    allowDamage: options?.allowDamage,
    vehicles: options?.vehicles,
    skipPlayer: options?.skipPlayer,
    hitOnceSet: options?.guardrailHitDone
  })) {
    anyContact = true;
  }

  return anyContact;
}

export function updateLivingWorldEnvironment(world: GameWorld, player: Player, dt: number, vehGrid?: any, propsGrid?: any) {
  const weatherWeights = getEffectiveWeatherWeights(world);
  const isRaining = weatherWeights.rain > 0.15;
  const calPud = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
  const atmoPud = calculateClimateAtmosphere(
    calPud,
    world.weather || 'clear',
    world.previousWeather,
    typeof world.weatherTransition === 'number' ? world.weatherTransition : 1.0
  );
  const outsideTempPud = typeof world.outsideTemp === 'number' && Number.isFinite(world.outsideTemp) ? world.outsideTemp : atmoPud.temperature;
  const isActiveSnowmelt = (weatherWeights.snowCover > 0.06 || weatherWeights.roadSnowCover > 0.04 || weatherWeights.slushLevel > 0.18) && atmoPud.surfaceTemp > 0.4;

  if (isRaining || isActiveSnowmelt) {
    let nonPondCount = 0;
    for (let i = 0; i < world.puddles.length; i++) {
      if (!world.puddles[i].isPond) nonPondCount++;
    }
    const spawnChance = isRaining
      ? (0.055 * weatherWeights.rain)
      : (0.016 * Math.min(1.0, weatherWeights.slushLevel + Math.max(0, atmoPud.surfaceTemp * 0.15)));

    if (nonPondCount < 55 && Math.random() < spawnChance) {
      const roads = world.roads || [];
      const isShelteredSpot = (tx: number, ty: number): boolean => {
        if (world.buildings) {
          for (let bi = 0; bi < world.buildings.length; bi++) {
            const b = world.buildings[bi];
            if (tx >= b.x - 10 && tx <= b.x + b.width + 10 && ty >= b.y - 10 && ty <= b.y + b.height + 10) {
              return true;
            }
          }
        }
        const riv = getRiverWaterAt(tx, ty);
        if (riv.inWater || riv.isBridge) return true;
        return false;
      };

      let bestX = 0;
      let bestY = 0;
      let bestScore = Infinity;
      let foundCandidate = false;

      if (roads.length > 0) {
        for (let attempt = 0; attempt < 4; attempt++) {
          const road = roads[Math.floor(Math.random() * roads.length)];
          const gutterBias = (Math.random() < 0.5 ? -1 : 1) * (0.18 + Math.random() * 0.26);
          const halfW = (road.width || 60) * 0.5;
          const cx = road.direction === 'horizontal'
            ? (road.x1 + road.x2) * 0.5 + (Math.random() * 240 - 120)
            : road.x1 + gutterBias * halfW * 2;
          const cy = road.direction === 'vertical'
            ? (road.y1 + road.y2) * 0.5 + (Math.random() * 240 - 120)
            : road.y1 + gutterBias * halfW * 2;

          if (isShelteredSpot(cx, cy)) continue;
          const slopeInfo = getTerrainSlope(cx, cy);
          let score = slopeInfo.elevation + (slopeInfo.gradient || 0) * 18;
          if (propsGrid && typeof propsGrid.queryCallback === 'function') {
            propsGrid.queryCallback(cx - 85, cy - 85, 170, 170, (pr: StreetProp) => {
              if (pr.type === 'drain_grate' && Math.hypot(pr.x - cx, pr.y - cy) < 85) {
                score -= 4.5;
              }
            });
          } else if (world.props) {
            for (let pi = 0; pi < world.props.length; pi++) {
              const pr = world.props[pi];
              if (pr.type === 'drain_grate') {
                const d = Math.hypot(pr.x - cx, pr.y - cy);
                if (d < 85) { score -= 4.5; break; }
              }
            }
          }
          if (score < bestScore) {
            bestScore = score;
            bestX = cx;
            bestY = cy;
            foundCandidate = true;
          }
        }
      } else {
        const fx = player.x + (Math.random() * 800 - 400);
        const fy = player.y + (Math.random() * 800 - 400);
        if (!isShelteredSpot(fx, fy)) {
          bestX = fx;
          bestY = fy;
          foundCandidate = true;
        }
      }

      if (foundCandidate) {
        const sizeScale = isRaining ? 1.0 : 0.72;
        world.puddles.push({
          id: `puddle_dynamic_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          x: bestX,
          y: bestY,
          radiusX: (18 + Math.random() * 16) * sizeScale,
          radiusY: (10 + Math.random() * 9) * sizeScale,
          angle: Math.random() * Math.PI,
          rippleTimer: 0
        });
      }
    }
  }

  // 2. UNIFIED BIRDS FAUNA ETHOLOGY, AERODYNAMICS & FLOCKING PHYSICS
  BirdSystem.updateBirds(world, player, dt, vehGrid);

  // 3. PUDDLE SPLASHES, GRADUAL FREEZE & CLIMATE-DRIVEN EVAPORATION
  const freezeProg = weatherWeights.iceFreezeProgress;
  const isSolidIce = freezeProg >= 0.75;
  const isBrittleCrust = freezeProg >= 0.25 && freezeProg < 0.75;
  const windSpdEvap = world.wind ? (world.wind.speed * (world.wind.gust ?? 1.0)) : 12;
  const rawHumEvap = typeof world.humidity === 'number' && Number.isFinite(world.humidity) ? world.humidity : atmoPud.humidity;
  const humEvap = rawHumEvap <= 1.0 && rawHumEvap > 0 ? rawHumEvap * 100 : rawHumEvap;

  // Physically grounded puddle evaporation rate (px/sec):
  //  - Hot sunny breezy (+28°C, sun=0.9, hum=40%): ~0.13 px/s (~2.5-3.5 min for typical puddle)
  //  - Cool humid overcast (+5°C, sun=0.1, hum=90%): ~0.012 px/s (~15-25 min)
  const tempEvapFactor = outsideTempPud <= 0 ? 0.04 : Math.max(0.15, Math.min(2.4, 0.22 + outsideTempPud * 0.068));
  const humEvapFactor = Math.max(0.12, 1.0 - (humEvap / 110.0));
  const windEvapFactor = 1.0 + Math.min(1.3, windSpdEvap * 0.012);
  const baseSunFactor = 1.0 + atmoPud.solarIntensity * 1.65;
  const baseEvapPxPerSec = 0.032 * tempEvapFactor * humEvapFactor * windEvapFactor;

  for (let i = world.puddles.length - 1; i >= 0; i--) {
    const puddle = world.puddles[i];
    if (!isSolidIce) {
      puddle.rippleTimer += dt * (isBrittleCrust ? 0.35 : 1.0);
    }

    // Climate-driven evaporation when not raining, not frozen solid, and not a permanent pond
    if (!isRaining && !isActiveSnowmelt && freezeProg < 0.65 && !puddle.isPond) {
      // Check if puddle lies in building shade (cached once per puddle since buildings are static)
      let inShade = false;
      if (atmoPud.solarIntensity > 0.15 && world.buildings) {
        let cachedShade = (puddle as any)._inShade as boolean | undefined;
        if (cachedShade === undefined) {
          cachedShade = false;
          for (let bi = 0; bi < world.buildings.length; bi++) {
            const b = world.buildings[bi];
            if (puddle.x >= b.x - 45 && puddle.x <= b.x + b.width + 45 && puddle.y >= b.y - 45 && puddle.y <= b.y + b.height + 45) {
              cachedShade = true;
              break;
            }
          }
          (puddle as any)._inShade = cachedShade;
        }
        inShade = cachedShade;
      }
      const localSunFactor = inShade ? (1.0 + atmoPud.solarIntensity * 0.28) : baseSunFactor;
      const evapStep = baseEvapPxPerSec * localSunFactor * (1.0 - freezeProg * 0.8) * dt;
      // Preserve aspect ratio as puddle shrinks smoothly
      const aspect = Math.max(0.35, Math.min(2.5, puddle.radiusY / Math.max(1, puddle.radiusX)));
      puddle.radiusX -= evapStep;
      puddle.radiusY -= evapStep * aspect;
      if (puddle.radiusX <= 1.2 || puddle.radiusY <= 0.8) {
        world.puddles.splice(i, 1);
        continue;
      }
    }

    for (const veh of world.vehicles) {
      if (Math.abs(veh.speed) > 25) {
        if (Math.hypot(veh.x - puddle.x, veh.y - puddle.y) < puddle.radiusX + 10) {
          if (isSolidIce || isBrittleCrust) {
            // Chipped ice particles & frost spray (both on solid ice and cracking thin ice crust)
            if (Math.random() < (isSolidIce ? 0.28 : 0.22)) {
              world.particles.push({
                x: veh.x + (Math.random() * 12 - 6),
                y: veh.y + (Math.random() * 12 - 6),
                vx: (Math.random() * 40 - 20),
                vy: (Math.random() * 40 - 20),
                radius: 1.5 + Math.random() * 1.5,
                color: '#f8fafc',
                alpha: 0.82,
                life: 0,
                maxLife: 0.26,
                type: 'dust'
              });
            }
          }
          if (!isSolidIce) {
            // Emit real-time GPU water wake disturbance (attenuated under brittle ice crust)
            const wakeScale = isBrittleCrust ? 0.45 : 1.0;
            emitWaterDisturbance(
              veh.x,
              veh.y,
              veh.vx,
              veh.vy,
              10,
              Math.min(0.85, (0.25 + Math.abs(veh.speed) * 0.006) * wakeScale),
              true,
              `pud_${veh.id}`,
              65
            );
          }
        }
      }
    }
  }

  // 3b & 4. UNIFIED FOLIAGE, LEAVES & STREET LITTER — FIRST-PRINCIPLES 3D AERODYNAMICS, ROLLING, WALL EDDIES & HYDRODYNAMICS
  const atmoLitter = getAtmosphereState(world, world.timeHour);
  const wVec = atmoLitter.wind;
  const wSpd = wVec.speed * (wVec.gust ?? 1.0);
  const rainAmt = weatherWeights.rain;
  LitterSystem.update(world, player, dt, wVec, rainAmt, vehGrid);

  // 4B. WORLD GROUND ITEMS — WIND DRIFT, PLAYER/NPC KICKS & VEHICLE SLIPSTREAM PHYSICS
  if (world.groundItems && world.groundItems.length > 0) {
    const playerOutdoorsOnFoot = !player.isInVehicle && !player.isInsideBuilding && !player.insideBusId && !player.insideCarId;
    const pFootVx = playerOutdoorsOnFoot ? (player.vx || 0) : 0;
    const pFootVy = playerOutdoorsOnFoot ? (player.vy || 0) : 0;
    const pFootSpd = Math.hypot(pFootVx, pFootVy);

    for (let gi = 0; gi < world.groundItems.length; gi++) {
      const gItem = world.groundItems[gi];
      // Only simulate ground items within active simulation radius around player
      const dxPl = gItem.x - player.x;
      const dyPl = gItem.y - player.y;
      if (dxPl * dxPl + dyPl * dyPl > 1440000) continue; // > 1200px

      const itemMassKg = Math.max(0.02, gItem.item?.weight ?? (gItem.item?.category === 'trash' ? 0.04 : 0.35));
      const isLightItem = itemMassKg <= 0.35 || gItem.item?.category === 'trash' || gItem.item?.itemId === 'sack_empty';

      // Rain wetting & mud splash accumulation
      if (rainAmt > 0.05) {
        gItem.wetness = Math.min(1.0, (gItem.wetness ?? 0) + dt * 0.08 * rainAmt);
      } else {
        gItem.wetness = Math.max(0, (gItem.wetness ?? 0) - dt * 0.018);
      }

      // Wind gusts nudge featherweight ground items (wrappers, empty sacks, paper packs)
      if (isLightItem && wSpd > 22) {
        const windForce = Math.max(0, wSpd - 20) / (itemMassKg * 14 + 0.8);
        gItem.vx = (gItem.vx ?? 0) + Math.cos(wVec.angle) * windForce * dt;
        gItem.vy = (gItem.vy ?? 0) + Math.sin(wVec.angle) * windForce * dt;
        gItem.angularVelocity = (gItem.angularVelocity ?? 0) + Math.sin(gItem.x * 0.05 + world.timeHour * 30) * 1.6 * dt;
      }

      // Player foot nudge when walking/sprinting directly over a dropped ground item
      if (!player.isInVehicle && pFootSpd > 14) {
        const distSqP = dxPl * dxPl + dyPl * dyPl;
        if (distSqP < 225 && distSqP > 0.04 && itemMassKg < 6.0) { // < 15px
          const dP = Math.sqrt(distSqP);
          const mobility = 1.0 / (1.0 + itemMassKg * 1.8);
          const kickSpd = (18 + pFootSpd * 0.60) * mobility;
          gItem.vx = (gItem.vx ?? 0) + ((pFootVx / pFootSpd) * 0.65 + (dxPl / dP) * 0.35) * kickSpd;
          gItem.vy = (gItem.vy ?? 0) + ((pFootVy / pFootSpd) * 0.65 + (dyPl / dP) * 0.35) * kickSpd;
          gItem.angularVelocity = (Math.random() - 0.5) * 8 * mobility;
          if (itemMassKg < 0.8) {
            gItem.vz = Math.min(28, 12 + pFootSpd * 0.14 * mobility);
          }
        }
      }

      // NPC Pedestrian foot nudge
      if (itemMassKg < 4.0) {
        for (let pi = 0; pi < world.pedestrians.length; pi++) {
          const ped = world.pedestrians[pi];
          const dxPed = gItem.x - ped.x;
          const dyPed = gItem.y - ped.y;
          const dSqPed = dxPed * dxPed + dyPed * dyPed;
          if (dSqPed < 169 && dSqPed > 0.04) { // < 13px
            const dPed = Math.sqrt(dSqPed);
            const mobility = 1.0 / (1.0 + itemMassKg * 2.0);
            gItem.vx = (gItem.vx ?? 0) + (Math.cos(ped.angle) * 24 + (dxPed / dPed) * 10) * mobility;
            gItem.vy = (gItem.vy ?? 0) + (Math.sin(ped.angle) * 24 + (dyPed / dPed) * 10) * mobility;
            gItem.angularVelocity = (Math.random() - 0.5) * 6 * mobility;
            break;
          }
        }
      }

      // Vehicle tire bump & high-speed slipstream suction on ground items
      for (let vi = 0; vi < world.vehicles.length; vi++) {
        const veh = world.vehicles[vi];
        const vSpd = Math.abs(veh.speed);
        if (vSpd < 4) continue;
        const dxV = gItem.x - veh.x;
        const dyV = gItem.y - veh.y;
        const dSqV = dxV * dxV + dyV * dyV;
        if (dSqV < 784 && dSqV > 0.04) { // < 28px direct vehicle contact
          const dV = Math.sqrt(dSqV);
          const mobility = 1.0 / (1.0 + itemMassKg * 0.9);
          const push = (14 + vSpd * 0.55) * mobility;
          gItem.vx = (gItem.vx ?? 0) + (dxV / dV) * push;
          gItem.vy = (gItem.vy ?? 0) + (dyV / dV) * push;
          gItem.angularVelocity = (Math.random() - 0.5) * 9 * mobility;
          gItem.mudCoat = Math.min(1.0, (gItem.mudCoat ?? 0) + 0.18);
          if (itemMassKg < 1.5) gItem.vz = Math.min(32, 10 + vSpd * 0.22 * mobility);
        } else if (isLightItem && vSpd > 25 && dSqV < 4225) { // < 65px aerodynamic slipstream
          const dV = Math.sqrt(dSqV);
          const falloff = (1.0 - dV / 65) / (1.0 + itemMassKg * 2.5);
          const vDirX = Math.cos(veh.angle) * (veh.speed >= 0 ? 1 : -1);
          const vDirY = Math.sin(veh.angle) * (veh.speed >= 0 ? 1 : -1);
          gItem.vx = (gItem.vx ?? 0) + (vDirX * 0.7 + (dxV / dV) * 0.3) * vSpd * 0.52 * falloff * dt * 6.0;
          gItem.vy = (gItem.vy ?? 0) + (dyV / dV) * 0.3 * vSpd * 0.52 * falloff * dt * 6.0 + vDirY * 0.7 * vSpd * 0.52 * falloff * dt * 6.0;
          gItem.angularVelocity = (gItem.angularVelocity ?? 0) + (Math.random() - 0.5) * 6 * falloff * dt;
        }
      }

      // Integrate ground item kinematics if moving
      const vx = gItem.vx ?? 0;
      const vy = gItem.vy ?? 0;
      const vz = gItem.vz ?? 0;
      const z = gItem.z ?? 0;
      const angVel = gItem.angularVelocity ?? 0;

      if (Math.abs(vx) > 0.05 || Math.abs(vy) > 0.05 || z > 0.01 || Math.abs(vz) > 0.05 || Math.abs(angVel) > 0.01) {
        const nextX = gItem.x + vx * dt;
        const nextY = gItem.y + vy * dt;
        // Prevent ground items from sliding inside solid closed building walls
        let blocked = false;
        for (let bi = 0; bi < world.buildings.length; bi++) {
          const b = world.buildings[bi];
          if ((b as any).interiors || (b as any).hasInterior) continue;
          if (nextX > b.x - 4 && nextX < b.x + b.width + 4 && nextY > b.y - 4 && nextY < b.y + b.height + 4) {
            blocked = true;
            break;
          }
        }
        if (!blocked) {
          gItem.x = nextX;
          gItem.y = nextY;
        } else {
          gItem.vx = -vx * 0.35;
          gItem.vy = -vy * 0.35;
        }

        gItem.angle = (gItem.angle ?? 0) + angVel * dt;
        const fric = Math.max(0, 1.0 - dt * (z > 0.2 ? 1.4 : 4.2));
        gItem.vx = (gItem.vx ?? 0) * fric;
        gItem.vy = (gItem.vy ?? 0) * fric;
        gItem.angularVelocity = angVel * Math.max(0, 1.0 - dt * 3.8);

        if (z > 0 || vz > 0) {
          const nextVz = vz - 180 * dt;
          const nextZ = z + nextVz * dt;
          if (nextZ <= 0) {
            gItem.z = 0;
            gItem.vz = 0;
          } else {
            gItem.z = nextZ;
            gItem.vz = nextVz;
          }
        }
      }
    }
  }

  // 5. WIPERS & BODYWORK SNOW COAT ON VEHICLES
  const isSnowingNow = weatherWeights.snow > 0.12;
  const isAnyPrecip = isRaining || isSnowingNow;
  for (const veh of world.vehicles) {
    const shouldSweep = veh.isPlayerControlled ? !!veh.wipersOn : (isAnyPrecip && !veh.isParked);
    if (shouldSweep) {
      veh.wiperDir = veh.wiperDir || 1;
      veh.wiperAngle = (veh.wiperAngle || 0) + veh.wiperDir * dt * 5.0;
      if (veh.wiperAngle > 0.8) {
        veh.wiperAngle = 0.8;
        veh.wiperDir = -1;
      } else if (veh.wiperAngle < -0.8) {
        veh.wiperAngle = -0.8;
        veh.wiperDir = 1;
      }
    } else {
      // Return wipers slowly to standard park position (-0.8 radians)
      if (veh.wiperAngle !== undefined && veh.wiperAngle !== -0.8) {
        veh.wiperAngle -= dt * 3.5;
        if (veh.wiperAngle < -0.8) veh.wiperAngle = -0.8;
      }
    }

    // Bodywork snow accumulation (parked cold cars catch first snow rapidly; driving blows powder off; warm engine melts hood)
    const speedKmh = Math.abs(veh.speed || 0) * 3.6;
    const engTemp = veh.engineTemp ?? veh.engineState?.temperature ?? 20;
    let snowCoat = veh.snowCoat ?? 0;

    if (isSnowingNow && outsideTempPud <= 2.2) {
      const stickFactor = outsideTempPud <= 0 ? 1.0 : Math.max(0.25, (2.2 - outsideTempPud) / 2.2);
      // Parked & slow vehicles accumulate snow; fast moving vehicles blow off most flakes
      const speedRetention = Math.max(0.08, 1.0 - speedKmh / 48);
      snowCoat = Math.min(1.0, snowCoat + (0.009 + weatherWeights.blizzard * 0.012) * weatherWeights.snow * stickFactor * speedRetention * dt);
    }

    // Blow off loose snow at driving speed, melt with engine warmth or positive ambient temperature
    if (snowCoat > 0) {
      let loss = 0;
      if (speedKmh > 25) loss += Math.min(0.18, (speedKmh - 25) * 0.0038);
      if (outsideTempPud > 0.3) loss += (outsideTempPud * 0.004 + atmoPud.solarIntensity * 0.012);
      if (engTemp > 52) loss += Math.min(0.025, (engTemp - 52) * 0.0005);
      if (isRaining) loss += 0.045 * weatherWeights.rain;
      if (loss > 0) {
        const melted = Math.min(snowCoat, loss * dt);
        snowCoat -= melted;
        if (outsideTempPud > 0.2 || engTemp > 55) {
          veh.wetCoatTimer = Math.max(veh.wetCoatTimer || 0, 5.0);
        }
      }
    }
    veh.snowCoat = Math.max(0, Math.min(1, snowCoat));
  }

  // 5. STORM LIGHTNING & THUNDER
  if (world.weather === 'storm') {
    if (Math.random() < 0.0035) { // Thunder strike chance
      world.lightningFlashTimer = 0.38;
      const strikeCenterX = (player.x || 1000) + (Math.random() - 0.5) * 600;
      const strikeCenterY = (player.y || 1000) + (Math.random() - 0.5) * 400;
      world.lightningStrike = {
        startX: strikeCenterX + (Math.random() - 0.5) * 350,
        startY: strikeCenterY - 650,
        endX: strikeCenterX + (Math.random() - 0.5) * 200,
        endY: strikeCenterY + 150,
        seed: Math.random() * 1000,
        intensity: 1.0
      };
      const thunderDistM = 140 + Math.random() * 440;
      sound.playThunder({ x: strikeCenterX, y: strikeCenterY, distM: thunderDistM });
    }
  }
  if ((world.lightningFlashTimer ?? 0) > 0) {
    world.lightningFlashTimer = (world.lightningFlashTimer ?? 0) - dt;
    if (world.lightningFlashTimer <= 0) {
      world.lightningStrike = null;
    }
  }
}

export function updateBreakablePropsAndLivingWorld(world: GameWorld, player: Player, dt: number, vehGrid?: any, propsGrid?: any) {
  stepWorldPropsAndGuardrails(world, player, dt, vehGrid, propsGrid);
  updateLivingWorldEnvironment(world, player, dt, vehGrid, propsGrid);
}

export interface BuildingEntranceInfo {
  x: number;
  y: number;
  side: 'north'| 'south'| 'east'| 'west';
  offsetRatio: number;
  number: number;
  nx?: number;
  ny?: number;
  kind?: string;
  ref?: string;
}

export function getAllBuildingEntrances(bld: Building): BuildingEntranceInfo[] {
  const result: BuildingEntranceInfo[] = [];
  if (bld.entrances && bld.entrances.length > 0) {
    for (let i = 0; i < bld.entrances.length; i++) {
      const ent = bld.entrances[i];
      let ex = 0;
      let ey = 0;

      const hasDirectPos = ent.x !== undefined && ent.y !== undefined &&
                           Number.isFinite(ent.x) && Number.isFinite(ent.y);

      let ratio = ent.offsetRatio;
      if (ratio === undefined || !Number.isFinite(ratio)) {
        if (hasDirectPos) {
          if (ent.side === 'west'|| ent.side === 'east') {
            ratio = Math.max(0, Math.min(1, (ent.y! - bld.y) / (bld.height || 1)));
          } else {
            ratio = Math.max(0, Math.min(1, (ent.x! - bld.x) / (bld.width || 1)));
          }
        } else {
          ratio = 0.5;
        }
      }

      if (hasDirectPos) {
        ex = ent.x!;
        ey = ent.y!;
      } else {
        const side = ent.side || 'south';
        if (side === 'north') {
          ex = bld.x + bld.width * ratio;
          ey = bld.y;
        } else if (side === 'south') {
          ex = bld.x + bld.width * ratio;
          ey = bld.y + bld.height;
        } else if (side === 'west') {
          ex = bld.x;
          ey = bld.y + bld.height * ratio;
        } else if (side === 'east') {
          ex = bld.x + bld.width;
          ey = bld.y + bld.height * ratio;
        } else {
          ex = bld.x + bld.width * ratio;
          ey = bld.y + bld.height;
        }
      }

      if (!Number.isFinite(ex)) ex = bld.x + bld.width / 2;
      if (!Number.isFinite(ey)) ey = bld.y + bld.height;

      result.push({
        x: ex,
        y: ey,
        side: ent.side || 'south',
        offsetRatio: ratio,
        number: ent.number ?? (i + 1),
        ...(typeof ent.nx === 'number' && Number.isFinite(ent.nx) && typeof ent.ny === 'number' && Number.isFinite(ent.ny)
          ? { nx: ent.nx, ny: ent.ny }
          : {}),
        ...(ent.kind ? { kind: ent.kind } : {}),
        ...(ent.ref ? { ref: ent.ref } : {}),
      });
    }
  } else if (bld.entranceSide) {
    let ex = bld.x + bld.width / 2;
    let ey = bld.y + bld.height;
    if (bld.entranceSide === 'north') {
      ex = bld.x + bld.width / 2;
      ey = bld.y;
    } else if (bld.entranceSide === 'west') {
      ex = bld.x;
      ey = bld.y + bld.height / 2;
    } else if (bld.entranceSide === 'east') {
      ex = bld.x + bld.width;
      ey = bld.y + bld.height / 2;
    }
    result.push({
      x: ex,
      y: ey,
      side: bld.entranceSide,
      offsetRatio: 0.5,
      number: 1
    });
  } else {
    result.push({
      x: bld.x + bld.width / 2,
      y: bld.y + bld.height,
      side: 'south',
      offsetRatio: 0.5,
      number: 1
    });
  }
  return result;
}

export function getBuildingEntrancePos(bld: Building): { x: number; y: number } {
  const ents = getAllBuildingEntrances(bld);
  return { x: ents[0].x, y: ents[0].y };
}

// ============================================================================
// TRAILER & TOW HITCH SYSTEM PHYSICS
// ============================================================================

export function updateTowingRopesPhysics(world: GameWorld, dt: number, player: Player) {
  // 1. Simulate active physical ropes between connected vehicles
  if (world.towingRopes && world.towingRopes.length > 0) {
    const activeRopes = [];
    for (const rope of world.towingRopes) {
      const vehA = world.vehicles.find(v => v.id === rope.vehicleAId);
      const vehB = world.vehicles.find(v => v.id === rope.vehicleBId);

      if (!vehA || !vehB) {
        // One of the connected vehicles was deleted or destroyed -> Drop rope
        continue;
      }

      // Decrement audio/haptic cooldowns
      rope.jerkCooldown = Math.max(0, (rope.jerkCooldown || 0) - dt);
      rope.groanCooldown = Math.max(0, (rope.groanCooldown || 0) - dt);

      // Determine attachment point coordinates on bumper of Vehicle A
      const cfgA = CAR_CONFIGS[vehA.type] || CAR_CONFIGS.sedan;
      const cosA = Math.cos(vehA.angle);
      const sinA = Math.sin(vehA.angle);
      const ax = vehA.x + (rope.isFrontA ? 1 : -1) * cosA * (cfgA.length / 2 + 1);
      const ay = vehA.y + (rope.isFrontA ? 1 : -1) * sinA * (cfgA.length / 2 + 1);

      // Determine attachment point coordinates on bumper of Vehicle B
      const cfgB = CAR_CONFIGS[vehB.type] || CAR_CONFIGS.sedan;
      const cosB = Math.cos(vehB.angle);
      const sinB = Math.sin(vehB.angle);
      const bx = vehB.x + (rope.isFrontB ? 1 : -1) * cosB * (cfgB.length / 2 + 1);
      const by = vehB.y + (rope.isFrontB ? 1 : -1) * sinB * (cfgB.length / 2 + 1);

      const numNodes = rope.segments.length;
      if (numNodes < 2) continue;

      // Pin first and last nodes of rope to bumper anchors
      rope.segments[0].x = ax;
      rope.segments[0].y = ay;
      rope.segments[0].oldX = ax;
      rope.segments[0].oldY = ay;

      rope.segments[numNodes - 1].x = bx;
      rope.segments[numNodes - 1].y = by;
      rope.segments[numNodes - 1].oldX = bx;
      rope.segments[numNodes - 1].oldY = by;

      // Verlet Integration for intermediate nodes of the rope
      const friction = 0.82;
      for (let i = 1; i < numNodes - 1; i++) {
        const node = rope.segments[i];
        const rvx = (node.x - node.oldX) * friction;
        const rvy = (node.y - node.oldY) * friction;

        node.oldX = node.x;
        node.oldY = node.y;

        node.x += rvx;
        node.y += rvy;
      }

      // Relaxation constraints (Verlet stiffness iterations)
      const targetSegLen = rope.maxLength / (numNodes - 1);
      const iterations = 10;
      for (let iter = 0; iter < iterations; iter++) {
        for (let i = 0; i < numNodes - 1; i++) {
          const n1 = rope.segments[i];
          const n2 = rope.segments[i + 1];

          const rdx = n2.x - n1.x;
          const rdy = n2.y - n1.y;
          const rd = Math.hypot(rdx, rdy) || 0.001;
          const diff = (rd - targetSegLen) / rd;

          const isN1Fixed = (i === 0);
          const isN2Fixed = (i + 1 === numNodes - 1);

          if (isN1Fixed && !isN2Fixed) {
            n2.x -= rdx * diff;
            n2.y -= rdy * diff;
          } else if (!isN1Fixed && isN2Fixed) {
            n1.x += rdx * diff;
            n1.y += rdy * diff;
          } else if (!isN1Fixed && !isN2Fixed) {
            n1.x += rdx * diff * 0.5;
            n1.y += rdy * diff * 0.5;
            n2.x -= rdx * diff * 0.5;
            n2.y -= rdy * diff * 0.5;
          }
        }
      }

      // --- TOWING CONSTRAINT FORCE & DYNAMIC TENSION ---
      const dx = bx - ax;
      const dy = by - ay;
      const dist = Math.hypot(dx, dy);

      const prevDist = rope.lastDistance || dist;
      rope.lastDistance = dist;

      const isSlack = dist < rope.maxLength;
      rope.isTaut = !isSlack;
      rope.slackAmount = rope.maxLength - dist;

      if (dist > rope.maxLength) {
        const excess = dist - rope.maxLength;
        const tensionVal = Math.min(2.0, excess / 16.0);
        rope.tension = tensionVal;
        rope.vibration = Math.min(1.0, tensionVal * 0.9);

        // Mass ratio calculation including cargo & fluids
        let massA = (cfgA.mass || 1500);
        let massB = (cfgB.mass || 1500);
        if (vehA.fluidTank) massA += (vehA.fluidTank.currentVolume ?? 0);
        if (vehB.fluidTank) massB += (vehB.fluidTank.currentVolume ?? 0);
        if ((vehA as any).cargoMass) massA += (vehA as any).cargoMass;
        if ((vehB as any).cargoMass) massB += (vehB as any).cargoMass;

        const totalMass = massA + massB;
        const ratioA = massB / totalMass;
        const ratioB = massA / totalMass;

        // Determine which vehicle is active towing vs towed
        const isPullingForward = (vehA.speed > 0.5 || vehA.engineState?.engineRunning);
        const towingCar = isPullingForward ? vehA : vehB;
        const towedCar = isPullingForward ? vehB : vehA;
        const towedCfg = isPullingForward ? cfgB : cfgA;
        const isTowedFront = isPullingForward ? rope.isFrontB : rope.isFrontA;

        // Dynamic Jerk / Shock Load when transitioning from slack to taut under speed
        const relVx = vehB.vx - vehA.vx;
        const relVy = vehB.vy - vehA.vy;
        const relSpeed = Math.hypot(relVx, relVy);

        if (prevDist <= rope.maxLength + 1.0 && excess > 1.5 && relSpeed > 6.0 && rope.jerkCooldown <= 0) {
          const jerkPower = Math.min(2.5, (excess * 0.15) + (relSpeed / 12.0));
          sound.playRopeJerk(jerkPower, sound.vehicleSoundCoords((ax + bx) * 0.5, (ay + by) * 0.5, vehA, vehB));
          rope.jerkCooldown = 0.45;

          // Shock load affects towing vehicle engine
          if (towingCar.engineState?.engineRunning) {
            const eng = towingCar.engineState;
            eng.engineRPM = Math.max(0, eng.engineRPM - 380 * jerkPower);
            if (eng.transmissionType === 'MANUAL' && eng.currentGear > 2 && eng.engineRPM < 450) {
              eng.engineRunning = false;
              eng.isStalled = true;
              sound.playEngineStall(sound.vehicleSoundCoords(towingCar.x, towingCar.y, towingCar));
            }
          }

          // Extreme shock load snapping check (> 45 px/s relative speed with heavy total mass)
          if (relSpeed > 45 && totalMass > 3600 && Math.random() < 0.4) {
            sound.playRopeSnap(sound.vehicleSoundCoords((ax + bx) * 0.5, (ay + by) * 0.5, vehA, vehB));
            continue; // Break rope
          }
        } else if (tensionVal > 0.6 && rope.groanCooldown <= 0) {
          sound.playRopeTension(sound.vehicleSoundCoords((ax + bx) * 0.5, (ay + by) * 0.5, vehA, vehB));
          rope.groanCooldown = 0.75;
        }

        // Direct position correction
        const pullA_X = (dx / dist) * excess * ratioA * 0.40;
        const pullA_Y = (dy / dist) * excess * ratioA * 0.40;
        const pullB_X = -(dx / dist) * excess * ratioB * 0.40;
        const pullB_Y = -(dy / dist) * excess * ratioB * 0.40;

        vehA.x += pullA_X;
        vehA.y += pullA_Y;
        vehB.x += pullB_X;
        vehB.y += pullB_Y;

        // Apply physical pulling velocity impulse
        const impulseScale = 4.4;
        const ux = dx / dist;
        const uy = dy / dist;

        vehA.vx += ux * excess * ratioA * impulseScale * dt;
        vehA.vy += uy * excess * ratioA * impulseScale * dt;
        vehB.vx -= ux * excess * ratioB * impulseScale * dt;
        vehB.vy -= uy * excess * ratioB * impulseScale * dt;

        // --- REALISTIC AUTO-STEERING & CASTOR ALIGNMENT FOR TOWED VEHICLE ---
        // Release unattended towed vehicle handbrake/parked state so it rolls freely
        if (!towedCar.isPlayerControlled) {
          towedCar.isParked = false;
        }

        // Vector from towed vehicle anchor towards towing vehicle anchor
        const towAnchorX = isPullingForward ? ax : bx;
        const towAnchorY = isPullingForward ? ay : by;
        const myAnchorX = isPullingForward ? bx : ax;
        const myAnchorY = isPullingForward ? by : ay;

        const pullDirX = towAnchorX - myAnchorX;
        const pullDirY = towAnchorY - myAnchorY;
        const pullAngle = Math.atan2(pullDirY, pullDirX);

        if (isTowedFront) {
          // Attached to front bumper of towed car:
          // Front steering wheels naturally pivot into the direction of pull (caster angle physics)
          let angleDiff = pullAngle - towedCar.angle;
          while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
          while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

          const maxSteerRad = 0.65; // ~37 degrees max lock
          const targetSteer = Math.max(-maxSteerRad, Math.min(maxSteerRad, angleDiff * 1.1));
          towedCar.steerAngle = (towedCar.steerAngle || 0) + (targetSteer - (towedCar.steerAngle || 0)) * Math.min(1.0, dt * 9.0);

          // Bicycle model turning rate: dAngle/dt = (v / wheelbase) * sin(steerAngle)
          const forwardSpeed = towedCar.vx * Math.cos(towedCar.angle) + towedCar.vy * Math.sin(towedCar.angle);
          const effectiveWheelBase = towedCfg.length * 0.68;
          const turnRate = (forwardSpeed / Math.max(12, effectiveWheelBase)) * Math.sin(towedCar.steerAngle);
          
          towedCar.angle += turnRate * dt;

          // Align towed car velocity along its rolling axis with realistic tire cornering grip (no ice skating)
          const headCos = Math.cos(towedCar.angle);
          const headSin = Math.sin(towedCar.angle);
          const longSpeed = towedCar.vx * headCos + towedCar.vy * headSin;
          const latSpeed = -towedCar.vx * headSin + towedCar.vy * headCos;

          // Realistic tire lateral cornering stiffness: tires resist sideways motion firmly, creating authentic tracking
          const lateralDamp = 0.22; // 78% lateral friction damping per frame (firm asphalt grip instead of 88% slip)
          towedCar.vx = headCos * longSpeed + (-headSin * latSpeed * (1 - lateralDamp));
          towedCar.vy = headSin * longSpeed + (headCos * latSpeed * (1 - lateralDamp));
          towedCar.speed = longSpeed;

          // Apply rolling resistance and tire scrub drag to both towing and towed vehicles so they don't slide freely like on ice
          towedCar.vx *= 0.985;
          towedCar.vy *= 0.985;
          vehA.vx *= 0.992;
          vehA.vy *= 0.992;
          vehB.vx *= 0.992;
          vehB.vy *= 0.992;
        } else {
          // Attached to rear bumper of towed car (backward towing)
          let revAngleDiff = pullAngle - (towedCar.angle + Math.PI);
          while (revAngleDiff > Math.PI) revAngleDiff -= Math.PI * 2;
          while (revAngleDiff < -Math.PI) revAngleDiff += Math.PI * 2;
          towedCar.angle += revAngleDiff * Math.min(1.0, dt * 6.0);
          
          const headCos = Math.cos(towedCar.angle);
          const headSin = Math.sin(towedCar.angle);
          towedCar.speed = towedCar.vx * headCos + towedCar.vy * headSin;
        }

        // Project velocities to driving speeds for towing car
        const cosAngleA = Math.cos(vehA.angle);
        const sinAngleA = Math.sin(vehA.angle);
        vehA.speed = vehA.vx * cosAngleA + vehA.vy * sinAngleA;

        // --- BUMP / PUSH STARTING MECHANIC ("ЗАПУСК С ТОЛКАЧА") ---
        const towedEng = towedCar.engineState;
        if (towedEng && !towedEng.engineRunning && towedEng.ignition !== false && !towedEng.isDieselRunaway) {
          if (towedEng.transmissionType === 'MANUAL' && towedEng.currentGear !== 0) {
            const clutchEngaged = (towedEng.clutchPedal ?? 1) > 0.45;
            if (clutchEngaged) {
              const vKmh = Math.abs(towedCar.speed) * PX_S_TO_SPEED_KMH;
              const gearRatio = Math.abs(towedEng.gearRatios?.[towedEng.currentGear + 1] || 2.2);
              const crankRPM = Math.min(3200, (vKmh / 45) * 1900 * gearRatio);
              towedEng.engineRPM = Math.max(towedEng.engineRPM || 0, crankRPM);

              // Engine compression drag slows down towing car
              if (crankRPM > 180) {
                const compressDrag = 0.22 * (crankRPM / 1000);
                towingCar.speed = Math.max(0, towingCar.speed - compressDrag * dt * 25);
              }

              // Bump start ignition threshold: > 10.5 km/h and RPM > 480
              const towedFuel = (towedCar as any).fuelState;
              const hasFuel = towedFuel ? (towedFuel.tankLevel > 0 || (towedCar.hasGBO && (towedFuel.gboLevel ?? 0) > 0)) : ((towedCar as any).fuel !== undefined ? (towedCar as any).fuel > 0 : true);
              const noHydrolock = !towedCar.damage?.engineFire && !towedEng.hydrolocked && !towedEng.isSeized;

              if (vKmh >= 10.5 && towedEng.engineRPM >= 480 && hasFuel && noHydrolock) {
                towedEng.engineRunning = true;
                towedEng.isStalled = false;
                towedEng.engineRPM = Math.max(850, towedEng.engineRPM);
                sound.startEngine(true);

                // Spawn exhaust smoke burst
                const exCos = Math.cos(towedCar.angle);
                const exSin = Math.sin(towedCar.angle);
                const exX = towedCar.x - exCos * (towedCfg.length * 0.48);
                const exY = towedCar.y - exSin * (towedCfg.length * 0.48);
                for (let p = 0; p < 8; p++) {
                  world.particles.push({
                    x: exX + (Math.random() * 6 - 3),
                    y: exY + (Math.random() * 6 - 3),
                    vx: -exCos * (20 + Math.random() * 20) + (Math.random() * 10 - 5),
                    vy: -exSin * (20 + Math.random() * 20) + (Math.random() * 10 - 5),
                    radius: 4.5 + Math.random() * 4.0,
                    color: '#334155',
                    alpha: 0.85,
                    life: 0,
                    maxLife: 0.65 + Math.random() * 0.4,
                    type: 'engine_smoke'
                  } as any);
                }
              }
            }
          }
        }
      } else {
        // Slack rope state
        rope.tension = 0;
        rope.vibration = 0;
      }

      activeRopes.push(rope);
    }
    world.towingRopes = activeRopes;
  }

  // 2. Simulate dragging rope if player is holding one end
  if (player && player.heldTowRope) {
    const rope = player.heldTowRope;
    const veh = world.vehicles.find(v => v.id === rope.vehicleId);
    if (!veh) {
      player.heldTowRope = null;
      return;
    }

    const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
    const cosA = Math.cos(veh.angle);
    const sinA = Math.sin(veh.angle);
    const ax = veh.x + (rope.isFront ? 1 : -1) * cosA * (cfg.length / 2 + 1);
    const ay = veh.y + (rope.isFront ? 1 : -1) * sinA * (cfg.length / 2 + 1);

    const numNodes = rope.segments.length;
    if (numNodes < 2) return;

    // Hand position for nozzle/rope end (directly at player body)
    const px = player.x;
    const py = player.y;

    // Max reach constraint (pull player back)
    const dx = px - ax;
    const dy = py - ay;
    const totalDist = Math.hypot(dx, dy);

    if (totalDist > rope.maxLength) {
      const excess = totalDist - rope.maxLength;
      player.x -= (dx / totalDist) * excess;
      player.y -= (dy / totalDist) * excess;

      // Dampen player speed
      const dot = (player.vx * dx + player.vy * dy) / totalDist;
      if (dot > 0) {
        player.vx -= (dx / totalDist) * dot * 0.9;
        player.vy -= (dy / totalDist) * dot * 0.9;
      }
    }

    // Pin end points
    rope.segments[0].x = ax;
    rope.segments[0].y = ay;
    rope.segments[0].oldX = ax;
    rope.segments[0].oldY = ay;

    rope.segments[numNodes - 1].x = player.x;
    rope.segments[numNodes - 1].y = player.y;
    rope.segments[numNodes - 1].oldX = player.x;
    rope.segments[numNodes - 1].oldY = player.y;

    // Integrate Verlet nodes
    const friction = 0.85;
    for (let i = 1; i < numNodes - 1; i++) {
      const node = rope.segments[i];
      const rvx = (node.x - node.oldX) * friction;
      const rvy = (node.y - node.oldY) * friction;

      node.oldX = node.x;
      node.oldY = node.y;

      node.x += rvx;
      node.y += rvy;
    }

    // Distance constraints
    const targetSegLen = rope.maxLength / (numNodes - 1);
    const iterations = 10;
    for (let iter = 0; iter < iterations; iter++) {
      for (let i = 0; i < numNodes - 1; i++) {
        const n1 = rope.segments[i];
        const n2 = rope.segments[i + 1];

        const rdx = n2.x - n1.x;
        const rdy = n2.y - n1.y;
        const rd = Math.hypot(rdx, rdy) || 0.001;
        const diff = (rd - targetSegLen) / rd;

        const isN1Fixed = (i === 0);
        const isN2Fixed = (i + 1 === numNodes - 1);

        if (isN1Fixed && !isN2Fixed) {
          n2.x -= rdx * diff;
          n2.y -= rdy * diff;
        } else if (!isN1Fixed && isN2Fixed) {
          n1.x += rdx * diff;
          n1.y += rdy * diff;
        } else if (!isN1Fixed && !isN2Fixed) {
          n1.x += rdx * diff * 0.5;
          n1.y += rdy * diff * 0.5;
          n2.x -= rdx * diff * 0.5;
          n2.y -= rdy * diff * 0.5;
        }
      }
    }
  }
}

export function updateTrailerTowingPhysics(world: GameWorld, dt: number, player?: Player, emitTracks: boolean = true) {
  for (const veh of world.vehicles) {
    if (!veh.trailerId) continue;
    const trailer = world.vehicles.find(v => v.id === veh.trailerId);
    if (!trailer) {
      veh.trailerId = null;
      continue;
    }
    trailer.towedById = veh.id;
    trailer.isTrailer = true;
    trailer.isParked = false;

    // Duplicate all lights, signals and braking state from the towing vehicle to the trailer only if electrical plug is connected manually
    const needsPlug = trailer.type !== 'trailer_barrel';
    const isPlugConnected = !needsPlug || trailer.trailerPlugConnected;
    if (isPlugConnected) {
      trailer.turnSignal = veh.turnSignal;
      trailer.turnSignalTimer = veh.turnSignalTimer;
      trailer.brakeLightsOn = veh.brakeLightsOn;
      trailer.isReversing = !!veh.isReversing;
      trailer.headlightsOn = veh.headlightsOn;
      trailer.headlightMode = veh.headlightMode;
      trailer.positionLightsOn = veh.positionLightsOn;
      trailer.rearFogLightsOn = veh.rearFogLightsOn;
    } else {
      trailer.turnSignal = 'none';
      trailer.brakeLightsOn = false;
      trailer.isReversing = false;
      trailer.headlightsOn = false;
      trailer.positionLightsOn = false;
      trailer.rearFogLightsOn = false;
    }

    // Tow hitch ball position on towing vehicle (rear)
    const vehCfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
    const vehHalfL = vehCfg.length / 2;
    const hitchOffset = veh.hitchOffset !== undefined ? veh.hitchOffset : (vehCfg.hitchOffset !== undefined ? vehCfg.hitchOffset : -vehHalfL - 2);

    const cosV = Math.cos(veh.angle);
    const sinV = Math.sin(veh.angle);
    const hitchX = veh.x + cosV * hitchOffset;
    const hitchY = veh.y + sinV * hitchOffset;

    // Trailer details
    const trailerCfg = CAR_CONFIGS[trailer.type] || CAR_CONFIGS.sedan;
    const trailerHalfL = trailerCfg.length / 2;

    const oldX = trailer.x;
    const oldY = trailer.y;

    if (trailer.type === 'trailer_flatbed_2axle'|| trailer.trailerType === 'turntable_dolly_2axle') {
      // 2-Axle Turntable Dolly Farm Trailer (2-PTS-4):
      // - Front turntable dolly pivot P sits at front of chassis
      // - Front axle and drawbar are mounted on the dolly and swivel around P
      // - Rear axle R sits at rear of chassis
      // Modeled as two mathematically chained Tractrix barrels for rock-solid stability:
      // 1. Dolly drawbar to towing vehicle hitch (first barrel)
      // 2. Trailer body to dolly turntable pivot (second barrel with persistent rear axle)
      const pivotDist = trailerHalfL * 0.44; // Distance from chassis center to front turntable pivot (~15px)
      const rearAxleDist = trailerHalfL * 0.56; // Distance from chassis center to rear fixed axle (~19px)
      const bodyWheelBase = pivotDist + rearAxleDist; // Total wheelbase between turntable pivot and rear axle (~34px)
      const drawbarL = trailer.drawbarLength || 16; // Length from turntable pivot to hitch ring coupler

      if (trailer.trailerDollyAngle === undefined) {
        trailer.trailerDollyAngle = trailer.angle;
      }

      // Initialize persistent, decoupled dolly coordinates if they don't exist
      if (trailer.trailerDollyX === undefined || trailer.trailerDollyY === undefined) {
        trailer.trailerDollyX = trailer.x + Math.cos(trailer.angle) * pivotDist;
        trailer.trailerDollyY = trailer.y + Math.sin(trailer.angle) * pivotDist;
      }

      // Initialize persistent rear axle coordinates if they don't exist
      if (trailer.trailerRearX === undefined || trailer.trailerRearY === undefined) {
        trailer.trailerRearX = trailer.x - Math.cos(trailer.angle) * rearAxleDist;
        trailer.trailerRearY = trailer.y - Math.sin(trailer.angle) * rearAxleDist;
      }

      // Step 2: First Barrel: Dolly drawbar points towards tow hitch ball
      const dxDolly = hitchX - trailer.trailerDollyX;
      const dyDolly = hitchY - trailer.trailerDollyY;
      const distDolly = Math.hypot(dxDolly, dyDolly);

      if (distDolly > 0.001) {
        trailer.trailerDollyAngle = Math.atan2(dyDolly, dxDolly);
      }

      // Step 3: Set new position of dolly turntable pivot from hitch using the dolly angle
      const newDollyX = hitchX - Math.cos(trailer.trailerDollyAngle) * drawbarL;
      const newDollyY = hitchY - Math.sin(trailer.trailerDollyAngle) * drawbarL;

      // Update persistent dolly coordinates for next frame
      trailer.trailerDollyX = newDollyX;
      trailer.trailerDollyY = newDollyY;

      // Step 4: Second Barrel: Trailer body behaves as a trailer hitched to the new turntable pivot
      // Persistent rear axle position ensures zero feedback oscillation and pristine straight-line tracking
      const dxBody = newDollyX - trailer.trailerRearX;
      const dyBody = newDollyY - trailer.trailerRearY;
      const distBody = Math.hypot(dxBody, dyBody);

      if (distBody > 0.001) {
        trailer.angle = Math.atan2(dyBody, dxBody);
      }

      // Step 5: Update rear axle and trailer chassis coordinates based on the new body angle and pivot position
      const newRearX = newDollyX - Math.cos(trailer.angle) * bodyWheelBase;
      const newRearY = newDollyY - Math.sin(trailer.angle) * bodyWheelBase;
      trailer.trailerRearX = newRearX;
      trailer.trailerRearY = newRearY;

      trailer.x = newDollyX - Math.cos(trailer.angle) * pivotDist;
      trailer.y = newDollyY - Math.sin(trailer.angle) * pivotDist;

      trailer.vx = (trailer.x - oldX) / Math.max(0.001, dt);
      trailer.vy = (trailer.y - oldY) / Math.max(0.001, dt);
      trailer.speed = veh.speed * Math.cos(veh.angle - trailer.angle);

    } else if (trailer.type.startsWith('trailer_semi')) {
      // Semi-Trailer (Fifth-Wheel Coupling)
      // Acts exactly like the second barrel of a dolly trailer, with persistent rear axle
      const couplerOffset = trailer.couplerOffset !== undefined ? trailer.couplerOffset : (trailerCfg.couplerOffset !== undefined ? trailerCfg.couplerOffset : 50);
      const rearAxleOffset = trailerCfg.wheelBase / 2;
      const bodyWheelBase = couplerOffset + rearAxleOffset;

      if (trailer.trailerRearX === undefined || trailer.trailerRearY === undefined) {
        trailer.trailerRearX = trailer.x - Math.cos(trailer.angle) * rearAxleOffset;
        trailer.trailerRearY = trailer.y - Math.sin(trailer.angle) * rearAxleOffset;
      }

      const dxBody = hitchX - trailer.trailerRearX;
      const dyBody = hitchY - trailer.trailerRearY;
      const distBody = Math.hypot(dxBody, dyBody);

      if (distBody > 0.001) {
        trailer.angle = Math.atan2(dyBody, dxBody);
      }

      const newRearX = hitchX - Math.cos(trailer.angle) * bodyWheelBase;
      const newRearY = hitchY - Math.sin(trailer.angle) * bodyWheelBase;
      
      trailer.trailerRearX = newRearX;
      trailer.trailerRearY = newRearY;

      trailer.x = hitchX - Math.cos(trailer.angle) * couplerOffset;
      trailer.y = hitchY - Math.sin(trailer.angle) * couplerOffset;

      trailer.vx = (trailer.x - oldX) / Math.max(0.001, dt);
      trailer.vy = (trailer.y - oldY) / Math.max(0.001, dt);
      trailer.speed = veh.speed * Math.cos(veh.angle - trailer.angle);

    } else {
      // Standard 1-Axle Drawbar Trailer (e.g. trailer_barrel):
      const drawbarL = trailer.couplerOffset !== undefined ? trailer.couplerOffset : (trailerCfg.couplerOffset !== undefined ? trailerCfg.couplerOffset : 26);
      
      const effectiveDrawbarL = drawbarL;

      // Calculate current position of the trailer's axle (for drawbar trailer, pivot is at the center of the chassis, so rearX is trailer.x)
      const rearX = trailer.x;
      const rearY = trailer.y;

      const dx = hitchX - rearX;
      const dy = hitchY - rearY;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.001) {
        trailer.angle = Math.atan2(dy, dx);
      }

      // Geometric coupling: axle is kept exactly effectiveDrawbarL distance behind hitch point
      trailer.x = hitchX - Math.cos(trailer.angle) * effectiveDrawbarL;
      trailer.y = hitchY - Math.sin(trailer.angle) * effectiveDrawbarL;

      trailer.vx = (trailer.x - oldX) / Math.max(0.001, dt);
      trailer.vy = (trailer.y - oldY) / Math.max(0.001, dt);
      trailer.speed = veh.speed * Math.cos(veh.angle - trailer.angle);
    }

    // Continuous multi-axle / dual-bogie trailer wheel tracks
    if (emitTracks && Math.hypot(trailer.x - oldX, trailer.y - oldY) > 0.25) {
      emitVehicleWheelTracks(trailer, world, dt, player);
    }
  }
}

export function hitchTrailerToVehicle(vehicle: Vehicle, trailer: Vehicle, world: GameWorld): boolean {
  if (vehicle.trailerId || trailer.towedById) return false;
  vehicle.trailerId = trailer.id;
  trailer.towedById = vehicle.id;
  trailer.isTrailer = true;
  trailer.isParked = false;
  trailer.trailerPlugConnected = false;
  trailer.trailerBrakesConnected = false;
  trailer.trailerParkingBrakeEngaged = true;

  // Immediately align dolly angle towards tow hitch ball to eliminate initial angle offset on spawn/hitch
  const vehCfg = CAR_CONFIGS[vehicle.type] || CAR_CONFIGS.sedan;
  const hitchOffset = vehicle.hitchOffset !== undefined ? vehicle.hitchOffset : (vehCfg.hitchOffset !== undefined ? vehCfg.hitchOffset : -vehCfg.length / 2 - 2);
  const hitchX = vehicle.x + Math.cos(vehicle.angle) * hitchOffset;
  const hitchY = vehicle.y + Math.sin(vehicle.angle) * hitchOffset;
  const pivotDist = (trailer.length / 2) * 0.46;
  const curPivotX = trailer.x + Math.cos(trailer.angle) * pivotDist;
  const curPivotY = trailer.y + Math.sin(trailer.angle) * pivotDist;
  const dx = hitchX - curPivotX;
  const dy = hitchY - curPivotY;
  if (Math.hypot(dx, dy) > 0.001) {
    trailer.trailerDollyAngle = Math.atan2(dy, dx);
  } else {
    trailer.trailerDollyAngle = vehicle.angle;
  }
  trailer.trailerDollyX = curPivotX;
  trailer.trailerDollyY = curPivotY;

  const rearAxleDist = (trailer.length / 2) * 0.56;
  trailer.trailerRearX = trailer.x - Math.cos(trailer.angle) * rearAxleDist;
  trailer.trailerRearY = trailer.y - Math.sin(trailer.angle) * rearAxleDist;

  sound.playButtonPress();
  return true;
}

export function unhitchTrailerFromVehicle(vehicle: Vehicle, world: GameWorld): boolean {
  if (!vehicle.trailerId) return false;
  const trailer = world.vehicles.find(v => v.id === vehicle.trailerId);
  if (trailer) {
    trailer.towedById = null;
    trailer.speed = 0;
    trailer.vx = 0;
    trailer.vy = 0;
    trailer.isParked = true;
    trailer.trailerDollyX = undefined;
    trailer.trailerDollyY = undefined;
    trailer.trailerRearX = undefined;
    trailer.trailerRearY = undefined;
  }
  vehicle.trailerId = null;
  sound.playButtonPress();
  return true;
}

export function toggleTrailerHitch(vehicle: Vehicle, world: GameWorld, playerNotifications?: any): boolean {
  if (playerNotifications && typeof playerNotifications.add === 'function') {
    playerNotifications.add('Для сцепки/расцепки прицепа выйдите из машины и нажмите ПКМ или удерживайте палец на сцепке.', 'warning');
  }
  return false;
}



