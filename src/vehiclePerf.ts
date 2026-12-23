/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Test drive for the configurator: full throttle on straight asphalt, run by the real vehicle
 * physics so the numbers match what the player will feel. Runs inside vehiclePerf.worker.ts.
 */
import './softbodyDamage'; // must load first: the physics modules import each other in a cycle
import { CAR_CONFIGS, createDefaultEngineState, createDefaultFuelSystem, PX_S_TO_SPEED_KMH } from './vehicleHelpers';
import { updateVehiclePhysics } from './physics';
import { applyPowertrain, buildPowertrainPick } from './powertrainVariants';
import type { CarType, GameWorld, InputState, RoadSegment, Vehicle } from './types';

export type PerfSelection = NonNullable<Parameters<typeof buildPowertrainPick>[1]>;

export interface PerfResult {
  zeroTo60?: number;  // seconds, undefined if never reached
  zeroTo100?: number;
  topKmh: number;
}

const DT = 1 / 60;
const MAX_SECONDS = 45; // the world edge is reached shortly after at highway speed

function createStripWorld(): GameWorld {
  return {
    vehicles: [], props: [], buildings: [],
    roads: Array.from({ length: 30 }, (_, k) => ({
      id: `perf_road_${k}`, x1: -1000 + k * 2000, y1: 0, x2: 1000 + k * 2000, y2: 0,
      lanes: 2, width: 600, isAvenue: false, direction: 'horizontal', name: 'perf', lanePaths: [],
    })) as unknown as RoadSegment[],
    intersections: [], particles: [], trafficLights: [], time: 12, weather: 'clear',
    stains: [], groundItems: [], puddles: [], birds: [], critters: [], pedestrians: [],
    towingRopes: [], guardrails: [],
  } as unknown as GameWorld;
}

export function measurePerformance(type: CarType, selection: PerfSelection): PerfResult | null {
  const cfg = CAR_CONFIGS[type];
  if (!cfg) return null;
  const world = createStripWorld();
  const veh = {
    id: 'perf', type, nameRu: cfg.name, x: 0, y: 0, angle: 0, speed: 0, vx: 0, vy: 0,
    angularVelocity: 0, steerAngle: 0, width: cfg.width, length: cfg.length, mass: cfg.mass,
    color: '#888888', isPlayer: false, isPlayerControlled: true, isDrivingTraffic: false, isParked: false,
    engineState: createDefaultEngineState(type), fuelSystem: createDefaultFuelSystem(type),
  } as unknown as Vehicle;
  const pick = buildPowertrainPick(type, selection);
  applyPowertrain(veh, pick);

  const eng = veh.engineState;
  if (!eng) return null;
  const fuel = veh.fuelSystem;
  if (fuel) {
    fuel.fuelType = pick.engine.fuel === 'diesel' ? 'diesel' : pick.engine.fuel;
    fuel.octaneNumber = 100;
    fuel.tankLevel = 100;
  }
  Object.assign(eng, {
    engineRunning: true, ignition: true, isStalled: false, engineStalled: false,
    engineRPM: eng.idleRPM ?? 850, temperature: 88, oilPressure: 100,
  });
  const manual = eng.transmissionType === 'MANUAL';
  if (manual) eng.currentGear = 0;
  else {
    eng.autoGearMode = 'D';
    eng.currentGear = 1;
  }
  world.vehicles.push(veh);

  const redline = eng.redlineRPM ?? 6500;
  const topGear = (eng.gearRatios?.length || 7) - 2;
  const result: PerfResult = { topKmh: 0 };
  for (let i = 0; i * DT < MAX_SECONDS; i++) {
    const input = {
      forward: true, backward: false, left: false, right: false, handbrake: false, sprint: false,
      shiftUp: false, shiftDown: false,
    } as InputState;
    if (manual && (eng.shiftCooldown ?? 0) <= 0) {
      // competent driver: into first, then up at 90% of the redline
      input.shiftUp = eng.currentGear === 0 ||
        (eng.currentGear < topGear && eng.engineRPM > redline * 0.9 && eng.clutchPedal > 0.95);
    }
    updateVehiclePhysics(veh, input, world, [], [], DT);
    const kmh = Math.abs(veh.speed) * PX_S_TO_SPEED_KMH;
    result.topKmh = Math.max(result.topKmh, kmh);
    if (result.zeroTo60 === undefined && kmh >= 60) result.zeroTo60 = i * DT;
    if (result.zeroTo100 === undefined && kmh >= 100) result.zeroTo100 = i * DT;
  }
  return result;
}
