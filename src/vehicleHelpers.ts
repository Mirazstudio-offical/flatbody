import type { AuxLampChannel, VehicleLampState } from './types';
import { isFuseBlown, isTurnSignalSideFaulty } from './vehicleLighting';
/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { 
  CarConfig,
  CarType, 
  DeformVertex,
  EngineState,
  FuelSystem,
  FluidStorageTank,
  StoredLiquidType,
  FluidStainType,
  TurnSignalType,
  TurnSignalSoundType,
  VehicleTurnSignalConfig,
  Vector2D, 
  Vehicle,
  VehicleDamage,
  VehicleDiffLockState 
} from './types';
import { getVehicleNodeBeamDefinition } from './vehicleMeshConfigs';
import { getPowertrainPickByIds, TRANSMISSION_VARIANTS, resolveVehicleTruckFrameAndBody } from './powertrainVariants';
import { getTruckFrameAxlePositions } from './truckChassisVariants';
import { getVehicleCatalogItem } from './vehicleCatalog';
import { isTrailerVehicle, isRoadMachinery, isMotorcycle, isTractorVehicle } from './vehicleArchetypes';
import { createNodeBeamForVehicle, registerNodeBeamBuilder } from './nodeBeamRegistry';
import {
  MASTER_VEHICLE_CONFIGS,
  type MasterVehicleConfig,
  getMasterVehicleConfig,
  getVehicleOpticsMounts,
  getVehicleChassisAnatomy,
  type VehicleBodyPanelsConfig,
  type VehicleDiffLockCapabilities,
  type VehicleHeadlightConfig,
  type HeadlightBulbType,
  type VehicleOpticsMounts,
  type VehicleChassisAnatomy,
  type VehicleThirdBrakeLight
} from './vehicleMasterRegistry';

export {
  isTrailerVehicle,
  isRoadMachinery,
  isMotorcycle,
  isTractorVehicle,
  createNodeBeamForVehicle,
  registerNodeBeamBuilder,
  MASTER_VEHICLE_CONFIGS,
  type MasterVehicleConfig,
  getMasterVehicleConfig,
  getVehicleOpticsMounts,
  getVehicleChassisAnatomy,
  type VehicleBodyPanelsConfig,
  type VehicleDiffLockCapabilities,
  type VehicleHeadlightConfig,
  type HeadlightBulbType,
  type VehicleOpticsMounts,
  type VehicleChassisAnatomy,
  type VehicleThirdBrakeLight
};

export const SPEED_KMH_TO_PX_S = 4.4444; // 1.6x speedup for realistic screen motion (formerly 2.7778)
export const PX_S_TO_SPEED_KMH = 0.225;  // 1 / 4.4444 (formerly 0.36)


export function createDefaultEngineState(
  type: CarType = 'sedan',
  isDrivingTraffic: boolean = false, 
  isParkedOnStreet: boolean = false
): EngineState {
  if (type.startsWith('trailer_') || type === 'trailer_barrel' || type === 'trailer_flatbed_2axle') {
    return {
      radiatorWater: 0,
      radiatorPunctured: false,
      oilLevel: 0,
      oilPunctured: false,
      oilPressure: 0,
      batteryCharge: 0,
      starterWorking: false,
      temperature: 20,
      engineRunning: false,
      engineKnocking: false,
      engineStalled: false,
      overheatingSteam: false,
      engineRPM: 0,
      transmissionType: 'MANUAL',
      currentGear: 0,
      gearRatios: [0],
      finalDriveRatio: 1,
      clutchPedal: 1.0,
      isStalled: false,
      engineHealth: 100,
      isSeized: false,
      transmissionHealth: 100,
      transmissionJammed: false,
      hoodOpen: false,
      hoodOpenProgress: 0,
      hoodAnimPhase: 0
    };
  }

  const radiatorWater = isParkedOnStreet ? Math.round(75 + Math.random() * 25) : 100;
  const oilLevel = isParkedOnStreet ? Math.round(65 + Math.random() * 35) : 100;
  const batteryCharge = isParkedOnStreet ? Math.round(80 + Math.random() * 20) : 100;
  const temperature = isDrivingTraffic ? Math.round(82 + Math.random() * 10) : 20;
  const engineRunning = isDrivingTraffic;
  const engineRPM = isDrivingTraffic ? 850 : 0;

  const catalogItem = getVehicleCatalogItem(type);
  const transmissionType: 'AUTO' | 'MANUAL' = catalogItem?.transmissionType || 'AUTO';
  const hasTransferCase = catalogItem?.hasTransferCase || false;
  const gearRatios = catalogItem?.gearRatios || [-3.4, 0, 3.5, 2.05, 1.38, 1.00, 0.78];
  const finalDriveRatio = catalogItem?.finalDriveRatio || 3.9;

  return {
    radiatorWater,
    radiatorPunctured: false,
    oilLevel,
    oilPunctured: false,
    oilPressure: engineRunning ? oilLevel : 0,
    batteryCharge,
    starterWorking: true,
    temperature,
    engineRunning,
    engineKnocking: false,
    engineStalled: false,
    overheatingSteam: false,
    engineRPM,
    transmissionType,
    autoGearMode: transmissionType === 'AUTO' ? (isParkedOnStreet ? 'P' : 'D') : undefined,
    currentGear: transmissionType === 'AUTO' ? (engineRunning ? 1 : 0) : (engineRunning ? 1 : 0),
    // A running car is handed over in gear: the clutch assist keeps the pedal down until there is throttle
    clutchAssistHolding: engineRunning,
    hasTransferCase,
    transferCaseMode: 'HIGH',
    tractorRange: type.startsWith('tractor_') ? 1 : undefined,
    gearRatios,
    finalDriveRatio,
    clutchPedal: 1.0,
    clutchTemperature: temperature,
    clutchWear: 0,
    transmissionTemp: temperature,
    isStalled: false,
    engineHealth: 100,
    isSeized: false,
    transmissionHealth: 100,
    transmissionJammed: false,
    hoodOpen: false,
    hoodOpenProgress: 0,
    hoodAnimPhase: 0
  };
}

/**
 * A repair replaces the whole engine state with a new one. What the driver left
 * (ignition, running engine, selector, gear, levers, hood) is not damage and stays.
 */
export function restoreDriverControls(veh: Vehicle, prev: EngineState | undefined): void {
  const eng = veh.engineState;
  if (!eng || !prev) return;
  eng.ignition = prev.ignition;
  eng.engineRunning = prev.engineRunning;
  eng.engineRPM = prev.engineRunning ? (eng.idleRPM ?? 850) : 0;
  eng.oilPressure = prev.engineRunning ? eng.oilLevel : 0;
  if (eng.transmissionType === prev.transmissionType) {
    eng.autoGearMode = prev.autoGearMode;
    eng.currentGear = prev.currentGear;
    // A running car standing in gear would stall at once without the clutch held down
    eng.clutchAssistHolding = eng.transmissionType === 'MANUAL' && eng.engineRunning
      && eng.currentGear !== 0 && Math.abs(veh.speed) < 1;
    if (eng.clutchAssistHolding) eng.clutchPedal = 0;
  }
  eng.transferCaseMode = prev.transferCaseMode;
  eng.tractorRange = prev.tractorRange;
  eng.hoodOpen = prev.hoodOpen;
  eng.hoodOpenProgress = prev.hoodOpenProgress;
  eng.hoodAnimPhase = prev.hoodAnimPhase;
}

export function ensureVehicleEngineState(veh: Vehicle): EngineState {
  if (!veh.engineState) {
    veh.engineState = createDefaultEngineState(veh.type, !veh.isParked, veh.isParked);
    return veh.engineState;
  }
  const eng = veh.engineState;
  
  // Resolve defaults from the vehicle's stored powertrain variant (if any), otherwise from type
  const storedPick = getPowertrainPickByIds({
    engineId: eng.engineId,
    transmissionId: eng.transmissionId,
    tuneId: eng.tuneId,
    tireSetId: eng.tireSetId,
    turboKitId: eng.turboKitId,
    frameId: eng.frameId || veh.frameId,
    bodyId: eng.bodyId || veh.bodyId
  });
  const hasVariant = storedPick !== null;

  // Force update to ensure correct length for 9-speed/6-speed/config if mismatched
  const expectedRatioLen = hasVariant ? storedPick!.transmission.ratios.length : createDefaultEngineState(veh.type).gearRatios?.length;
  if (!eng.gearRatios || !Array.isArray(eng.gearRatios) || eng.gearRatios.length !== expectedRatioLen) {
    if (hasVariant) {
      eng.gearRatios = storedPick!.transmission.ratios.slice();
      eng.finalDriveRatio = storedPick!.transmission.finalDrive;
    } else {
      const defaultEng = createDefaultEngineState(veh.type);
      eng.gearRatios = defaultEng.gearRatios;
      eng.finalDriveRatio = defaultEng.finalDriveRatio;
    }
    // ensure currentGear is within bounds
    if (eng.currentGear > eng.gearRatios.length - 2) {
      eng.currentGear = eng.gearRatios.length - 2;
    }
  }

  // Force update transfer case attributes
  if (eng.hasTransferCase === undefined) {
    eng.hasTransferCase = hasVariant
      ? storedPick!.transmission.divider === 'divider'
      : createDefaultEngineState(veh.type).hasTransferCase;
    eng.transferCaseMode = eng.transferCaseMode || 'HIGH';
  }

  // Restore variant RPM/power overlays if lost (e.g. older save without variant fields)
  if (hasVariant) {
    const { engine, tune } = storedPick!;
    if (eng.idleRPM === undefined) {
      eng.idleRPM = engine.idleRPM;
      eng.redlineRPM = Math.round(engine.redlineRPM * tune.redlineMult);
      eng.maxRPMLimit = Math.round(engine.maxRPM * Math.max(1.0, tune.redlineMult));
      eng.powerMult = engine.powerMult * tune.powerMult;
      eng.consumptionMult = engine.consumptionMult * tune.consumptionMult;
      eng.heatMult = engine.heatMult * tune.heatMult;
      eng.rpmResponseMult = engine.rpmResponseMult * tune.rpmResponseMult;
      eng.minOctaneRequirement = engine.fuel === 'diesel' ? 0 : Math.max(
        engine.fuel === 'ai98' ? 98 : engine.fuel === 'ai100' ? 100 : engine.fuel === 'ai95' ? 95 : 92,
        tune.minOctane
      );
      eng.knockRisk = tune.knockRisk;
      eng.chipLevel = tune.chipLevel;
    }
    if (eng.turboSpec === undefined) eng.turboSpec = null;
    if (eng.turboBoost === undefined) eng.turboBoost = 0;
    if (eng.tireGripMult === undefined) eng.tireGripMult = storedPick!.tires.gripMult;
    if (eng.tireWetGripMult === undefined) eng.tireWetGripMult = storedPick!.tires.wetGripMult;
    if (eng.tireIceGripMult === undefined) eng.tireIceGripMult = storedPick!.tires.iceGripMult;
    if (eng.tireRollingMult === undefined) eng.tireRollingMult = storedPick!.tires.rollingMult;
    if (eng.tireTopSpeedMult === undefined) eng.tireTopSpeedMult = storedPick!.tires.topSpeedMult;
    if (eng.transmissionKind === undefined) {
      eng.transmissionKind = storedPick!.transmission.kind;
      eng.transmissionEfficiency = storedPick!.transmission.efficiency;
      eng.hasTorqueConverter = !!storedPick!.transmission.hasTorqueConverter;
    }
  }

  const isMachinery = isRoadMachinery(veh.type);
  if (isMachinery) {
    // Road machinery is strictly 2-range hydrostatic drive (ГСТ): R / N / 1 (РАБ) / 2 (ТР), no Park pawl
    const hydroTrn = TRANSMISSION_VARIANTS.find(t => t.id === 'trn_hydro_2r');
    eng.transmissionType = 'AUTO';
    if (!eng.autoGearMode || eng.autoGearMode === 'P') {
      eng.autoGearMode = veh.isParked ? 'N' : 'D';
    }
    eng.gearRatios = hydroTrn ? hydroTrn.ratios.slice() : [-3.6, 0, 5.2, 2.0];
    eng.finalDriveRatio = hydroTrn ? hydroTrn.finalDrive : 6.2;
    eng.transmissionKind = 'HYDRO';
    eng.tractorRange = undefined;
    eng.clutchPedal = 1.0;
  } else if (veh.type.startsWith('tractor_') && eng.tractorRange === undefined) {
    eng.tractorRange = 1;
  }

  if (eng.clutchPedal === undefined) eng.clutchPedal = 1.0;
  if (eng.engineHealth === undefined) eng.engineHealth = 100;
  if (eng.transmissionHealth === undefined) eng.transmissionHealth = 100;
  if (eng.transmissionType === undefined) {
    eng.transmissionType = CAR_CONFIGS[veh.type]?.transmission || 'AUTO';
  }
  return eng;
}

export function createDefaultFuelSystem(type: CarType = 'sedan', isParkedOnStreet: boolean = false): FuelSystem {
  if (type.startsWith('trailer_') || type === 'trailer_barrel' || type === 'trailer_flatbed_2axle') {
    return {
      fuelType: 'ai95',
      tankLevel: 0,
      tankCapacity: 0,
      tankPunctured: false,
      fuelQuality: 100,
      detonation: false,
      octaneNumber: 0
    };
  }

  const catalogItem = getVehicleCatalogItem(type);
  const fuelType = catalogItem?.fuelType || 'ai95';
  const tankCapacity = catalogItem?.tankCapacity || 55;

  let tankLevel = 100;
  if (isParkedOnStreet) {
    tankLevel = Math.round(15 + Math.random() * 70);
  } else if (Math.random() < 0.9) {
    tankLevel = Math.round(35 + Math.random() * 55);
  }

  const octaneNumber = fuelType === 'diesel' ? 45 : (fuelType === 'ai92' ? 92 : 95);

  return {
    fuelType,
    tankLevel,
    tankCapacity,
    tankPunctured: false,
    fuelQuality: 100,
    detonation: false,
    octaneNumber
  };
}


export function getVehicleBodyPanelsConfig(type?: string): VehicleBodyPanelsConfig {
  if (!type) {
    return { hasHood: true, hasFrontBumper: true, hasRearBumper: true, hasFenders: true, hasDoors: true, hasTrunk: true };
  }
  const cfg = MASTER_VEHICLE_CONFIGS[type as CarType];
  return cfg?.bodyPanels || {
    hasHood: true,
    hasFrontBumper: true,
    hasRearBumper: true,
    hasFenders: true,
    hasDoors: true,
    hasTrunk: true
  };
}

export function getLPGDefaultCapacity(type: string): number {
  const cfg = MASTER_VEHICLE_CONFIGS[type as CarType];
  return cfg?.lpgCapacity ?? 55;
}

export function createDefaultFluidTank(type: CarType): FluidStorageTank | undefined {
  const cfg = MASTER_VEHICLE_CONFIGS[type];
  if (cfg?.fluidTank) {
    return { ...cfg.fluidTank };
  }
  return undefined;
}

export function ensureVehicleFluidTank(car: Vehicle): FluidStorageTank | undefined {
  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  if (resolvedTruck) {
    const spec = resolvedTruck.body.fluidTankSpec;
    if (!spec) {
      car.fluidTank = undefined;
      return undefined;
    }
    if (
      !car.fluidTank ||
      car.fluidTank.capacity !== spec.capacity ||
      car.fluidTank.isVacuumTank !== spec.isVacuumTank
    ) {
      const cap = spec.capacity;
      const amt = spec.currentVolume ?? Math.round(cap * (spec.isVacuumTank ? 0.43 : 0.75));
      car.fluidTank = {
        liquidType: spec.liquidType,
        capacity: cap,
        currentVolume: amt,
        currentAmount: amt,
        isHermetic: spec.isHermetic,
        hasWaterHose: spec.hasWaterHose,
        isVacuumTank: spec.isVacuumTank,
        vacuumPumpMode: spec.vacuumPumpMode ?? (spec.isVacuumTank ? 'suction' : undefined),
        vacuumPressureBar: spec.vacuumPressureBar ?? 0,
        spuCutoffActive: spec.spuCutoffActive ?? false,
        cleanWaterCapacity: spec.cleanWaterCapacity,
        cleanWaterVolume: spec.cleanWaterVolume,
        isJetterPumpActive: spec.isJetterPumpActive ?? false,
        activeHoseMode: spec.activeHoseMode,
        rearDoorOpen: spec.rearDoorOpen ?? false,
        sludgeBoomAngle: spec.sludgeBoomAngle ?? 0,
        sludgeBoomExtension: spec.sludgeBoomExtension ?? 0.35,
      };
    }
  } else if (!car.fluidTank) {
    car.fluidTank = createDefaultFluidTank(car.type);
  }
  if (car.fluidTank) {
    // Keep aliases synced to prevent NaN
    if (car.fluidTank.currentAmount === undefined) {
      car.fluidTank.currentAmount = car.fluidTank.currentVolume;
    }
    if (car.fluidTank.currentVolume === undefined) {
      car.fluidTank.currentVolume = car.fluidTank.currentAmount ?? 0;
    }
    const bId = resolvedTruck?.body.id;
    const isWaterTruck = resolvedTruck
      ? (bId === 'body_tanker_water' || bId === 'body_fire_pumper' || bId === 'body_vacuum_ko503' || bId === 'body_vacuum_twin_ko505' || bId === 'body_vacuum_sludge_ko505' || bId === 'body_vacuum_kombi_ko560')
      : (car.type === 'truck_water');
    if (isWaterTruck || car.type === 'trailer_barrel' || car.type === 'trailer_vacuum') {
      if (car.fluidTank.hasWaterHose === undefined) {
        car.fluidTank.hasWaterHose = true;
      }
    }
    if (car.type === 'trailer_vacuum' || bId === 'body_vacuum_ko503' || bId === 'body_vacuum_twin_ko505' || bId === 'body_vacuum_sludge_ko505' || bId === 'body_vacuum_kombi_ko560') {
      car.fluidTank.isVacuumTank = true;
      if (!car.fluidTank.vacuumPumpMode) {
        car.fluidTank.vacuumPumpMode = 'suction';
      }
      if (car.fluidTank.vacuumPressureBar === undefined) {
        car.fluidTank.vacuumPressureBar = 0;
      }
      if (bId === 'body_vacuum_sludge_ko505') {
        if (car.fluidTank.sludgeBoomAngle === undefined) car.fluidTank.sludgeBoomAngle = 0;
        if (car.fluidTank.sludgeBoomExtension === undefined) car.fluidTank.sludgeBoomExtension = 0.35;
        if (car.fluidTank.rearDoorOpen === undefined) car.fluidTank.rearDoorOpen = false;
      }
      if (bId === 'body_vacuum_kombi_ko560') {
        if (car.fluidTank.cleanWaterCapacity === undefined) car.fluidTank.cleanWaterCapacity = 2500;
        if (car.fluidTank.cleanWaterVolume === undefined) car.fluidTank.cleanWaterVolume = 2500;
        if (!car.fluidTank.activeHoseMode) car.fluidTank.activeHoseMode = 'vacuum';
      }
    }
  }
  return car.fluidTank;
}

/**
 * Calculates world coordinates of the water/vacuum/jetter hose connection point on a vehicle.
 */
export function getVehicleWaterHoseAnchor(car: Vehicle): { x: number; y: number } | null {
  if (!car.fluidTank || !car.fluidTank.hasWaterHose) return null;
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const halfL = car.length / 2;
  const halfW = car.width / 2;

  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  const bodyId = resolvedTruck?.body.id;

  // КО-505А Heavy Sludge Truck: hose attaches to the top revolving hydraulic suction boom tip!
  if (bodyId === 'body_vacuum_sludge_ko505') {
    const turretLocalX = halfL * 0.02;
    const boomSlew = car.fluidTank.sludgeBoomAngle ?? 0;
    const boomExt = car.fluidTank.sludgeBoomExtension ?? 0.35;
    const armReach = (halfL * 0.85) + boomExt * 12;
    // Boom points rearward by default (angle = Math.PI + boomSlew in vehicle local space)
    const localBoomDir = Math.PI + boomSlew;
    const localX = turretLocalX + Math.cos(localBoomDir) * armReach;
    const localY = Math.sin(localBoomDir) * armReach;
    return {
      x: car.x + cosA * localX - sinA * localY,
      y: car.y + sinA * localX + cosA * localY,
    };
  }

  // КО-560 Combined Sewer Jetter & Vacuum Truck: rear high-pressure reel OR lower ANM-53 vacuum snout
  if (bodyId === 'body_vacuum_kombi_ko560') {
    const isJetter = car.fluidTank.activeHoseMode === 'jetter';
    const localX = isJetter ? -halfL + 0.6 : -halfL - 0.4;
    const localY = isJetter ? 0 : -1.2;
    return {
      x: car.x + cosA * localX - sinA * localY,
      y: car.y + sinA * localX + cosA * localY,
    };
  }

  if (bodyId === 'body_vacuum_ko503' || bodyId === 'body_vacuum_twin_ko505') {
    // Rear ANM-53 brass receiving snout nozzle at rear bottom of the vacuum cistern / twin-tank collector
    const localX = -halfL - 1.1;
    const localY = 0;
    return {
      x: car.x + cosA * localX - sinA * localY,
      y: car.y + sinA * localX + cosA * localY
    };
  }

  if (bodyId === 'body_fire_pumper') {
    // Rear pump compartment PN-40UV coupling (back right side of fire engine superstructure)
    const localX = -halfL - 1.2;
    const localY = halfW * 0.45;
    return {
      x: car.x + cosA * localX - sinA * localY,
      y: car.y + sinA * localX + cosA * localY
    };
  }

  if (car.type === 'truck_water' || bodyId === 'body_tanker_water') {
    // Space between cabin and tank on the right equipment platform
    const localX = halfL * 0.08;
    const localY = halfW * 0.76;
    return {
      x: car.x + cosA * localX - sinA * localY,
      y: car.y + sinA * localX + cosA * localY
    };
  }

  if (car.type === 'trailer_barrel') {
    // End of small brass discharge tap
    const localX = -halfL * 0.88 - 4.2;
    const localY = 0;
    return {
      x: car.x + cosA * localX,
      y: car.y + sinA * localX
    };
  }

  if (car.type === 'trailer_vacuum') {
    // End of brass receiving snout nozzle (ANM-53)
    const localX = -halfL * 0.88 - 6.3;
    const localY = 0;
    return {
      x: car.x + cosA * localX,
      y: car.y + sinA * localX
    };
  }

  return null;
}

/**
 * Returns the world positions of the external manual 4-way pump valve (behind cab / front of tank)
 * and the rear slide gate valve АНМ-53 (at the rear dish) for physical operator reach checks.
 */
export function getVehicleVacuumValveWorldPos(car: Vehicle): {
  fourWayValve: { x: number; y: number };
  rearGateValve: { x: number; y: number };
} {
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const halfL = car.length / 2;
  const halfW = car.width / 2;

  if (car.type === 'trailer_vacuum') {
    const frontX = halfL * 0.65;
    const rearX = -halfL * 0.88 - 4.5;
    return {
      fourWayValve: {
        x: car.x + cosA * frontX - sinA * (-halfW * 0.7),
        y: car.y + sinA * frontX + cosA * (-halfW * 0.7),
      },
      rearGateValve: {
        x: car.x + cosA * rearX,
        y: car.y + sinA * rearX,
      },
    };
  }

  // Pump bay behind cab (left side where rotary-vane pump & 4-way lever are mounted)
  const pumpLocalX = halfL * 0.16;
  const pumpLocalY = -halfW - 2.0;
  // Rear bottom slide gate valve АНМ-53
  const gateLocalX = -halfL - 2.4;
  const gateLocalY = 0;

  return {
    fourWayValve: {
      x: car.x + cosA * pumpLocalX - sinA * pumpLocalY,
      y: car.y + sinA * pumpLocalX + cosA * pumpLocalY,
    },
    rearGateValve: {
      x: car.x + cosA * gateLocalX - sinA * gateLocalY,
      y: car.y + sinA * gateLocalX + cosA * gateLocalY,
    },
  };
}

/**
 * Realistic mixing of liquids inside a vacuum cistern so sucking a small puddle of water
 * does not overwrite 4,000 L of oil/sewage into pure water.
 */
export function mixTankLiquidType(
  currentType: StoredLiquidType,
  currentVol: number,
  addedType: StoredLiquidType,
  addedVol: number
): StoredLiquidType {
  if (currentVol <= 3) return addedType;
  if (currentType === addedType) return currentType;
  // Clean water mixed with sewage or dirty runoff becomes sewage
  if (
    (currentType === 'water' && addedType === 'sewage') ||
    (currentType === 'sewage' && addedType === 'water')
  ) {
    return 'sewage';
  }
  // Clean water mixed with oil/coolant/fuel: if contaminant is significant or tank was water, becomes sewage/sludge unless pure petroleum dominates
  if (currentType === 'water' && (addedType === 'oil' || addedType === 'coolant')) {
    return addedVol > currentVol * 0.5 ? addedType : 'sewage';
  }
  // Only switch main petroleum/chemical classification if added volume exceeds existing volume
  if (addedVol > currentVol) {
    return addedType;
  }
  return currentType;
}

export function liquidTypeToStainType(liquid: StoredLiquidType): FluidStainType {
  switch (liquid) {
    case 'water':
      return 'water';
    case 'sewage':
      return 'sewage';
    case 'oil':
      return 'oil';
    case 'coolant':
      return 'coolant';
    case 'diesel':
      return 'diesel';
    case 'fuel_ai95':
    case 'fuel_ai92':
    case 'fuel_ai98':
    case 'fuel_ai100':
    default:
      return 'fuel';
  }
}

export function getLiquidNameRu(liquid: StoredLiquidType): string {
  switch (liquid) {
    case 'water': return 'Чистая вода';
    case 'sewage': return 'Сточные воды / Ил';
    case 'fuel_ai95': return 'Бензин АИ-95';
    case 'fuel_ai92': return 'Бензин АИ-92';
    case 'fuel_ai98': return 'Бензин АИ-98';
    case 'fuel_ai100': return 'Бензин АИ-100';
    case 'diesel': return 'Дизельное топливо';
    case 'oil': return 'Моторное масло / Мазут';
    case 'coolant': return 'Антифриз (ОЖ)';
    default: return 'Жидкость';
  }
}

export function getLiquidColor(liquid: StoredLiquidType): string {
  switch (liquid) {
    case 'water': return '#38bdf8';
    case 'sewage': return '#5c6b32';
    case 'fuel_ai95': return '#f59e0b';
    case 'fuel_ai92': return '#fbbf24';
    case 'fuel_ai98': return '#ef4444';
    case 'fuel_ai100': return '#dc2626';
    case 'diesel': return '#d97706';
    case 'oil': return '#334155';
    case 'coolant': return '#ec4899';
    default: return '#94a3b8';
  }
}

export function createDefaultVehicleDamage(length: number = 42, width: number = 20): VehicleDamage {
  const halfL = length / 2;
  const halfW = width / 2;

  // 16 Perimeter nodes matching 1:1 with basePoly perimeter vertices (0 = front center, 1..7 = right side (+halfW), 8 = rear center, 9..15 = left side (-halfW))
  const base16 = [
    // Front Bumper & Grill (nodes 0..1)
    { localX: halfL, localY: 0, structuralType: 'bumper' },                           // 0: Front center
    { localX: halfL - 0.8, localY: halfW * 0.78, structuralType: 'bumper' },           // 1: Front-Right corner

    // Right Side Flank (nodes 2..6)
    { localX: halfL - 2.0, localY: halfW, structuralType: 'fender' },                  // 2: Front-Right fender
    { localX: halfL * 0.45, localY: halfW, structuralType: 'door' },                   // 3: Right front door
    { localX: 0, localY: halfW, structuralType: 'door' },                              // 4: Right B-pillar
    { localX: -halfL * 0.45, localY: halfW, structuralType: 'door' },                  // 5: Right rear door
    { localX: -halfL + 1.2, localY: halfW * 0.95, structuralType: 'quarter' },         // 6: Rear-Right quarter

    // Rear Bumper & Tailgate (nodes 7..9)
    { localX: -halfL + 0.4, localY: halfW * 0.62, structuralType: 'bumper' },          // 7: Rear-Right bumper
    { localX: -halfL, localY: 0, structuralType: 'bumper' },                           // 8: Rear center
    { localX: -halfL + 0.4, localY: -halfW * 0.62, structuralType: 'bumper' },         // 9: Rear-Left bumper

    // Left Side Flank (nodes 10..14)
    { localX: -halfL + 1.2, localY: -halfW * 0.95, structuralType: 'quarter' },        // 10: Rear-Left quarter
    { localX: -halfL * 0.45, localY: -halfW, structuralType: 'door' },                 // 11: Left rear door
    { localX: 0, localY: -halfW, structuralType: 'door' },                             // 12: Left B-pillar
    { localX: halfL * 0.45, localY: -halfW, structuralType: 'door' },                  // 13: Left front door
    { localX: halfL - 2.0, localY: -halfW, structuralType: 'fender' },                 // 14: Front-Left fender

    // Front-Left Corner (node 15)
    { localX: halfL - 0.8, localY: -halfW * 0.78, structuralType: 'bumper' }          // 15: Front-Left corner
  ];

  const deformedVertices: DeformVertex[] = [];
  for (let i = 0; i < base16.length; i++) {
    deformedVertices.push({
      localX: base16[i].localX, localY: base16[i].localY, 
      offsetX: 0, offsetY: 0, plasticStrain: 0, elasticX: 0, elasticY: 0, velX: 0, velY: 0, 
      structuralType: base16[i].structuralType as any
    });
  }

  // Volumetric internal nodes for roof, cabin, windshield, rear glass, hood & trunk skeleton (indices 16 to 23)
  const roofHalfL = halfL * 0.28;
  const roofHalfW = halfW * 0.42;
  const cabinCenterX = -halfL * 0.04;

  const internalNodes = [
    { localX: halfL * 0.42, localY: 0, structuralType: 'hood' },                          // 16: Hood center
    { localX: cabinCenterX + roofHalfL * 1.5, localY: 0, structuralType: 'windshield' },         // 17: Windshield base/cowl center
    { localX: cabinCenterX, localY: 0, structuralType: 'roof' },                          // 18: Roof center
    { localX: cabinCenterX + roofHalfL, localY: -roofHalfW, structuralType: 'roof' },         // 19: Roof front-left corner
    { localX: cabinCenterX + roofHalfL, localY: roofHalfW, structuralType: 'roof' },          // 20: Roof front-right corner
    { localX: cabinCenterX - roofHalfL, localY: -roofHalfW, structuralType: 'roof' },         // 21: Roof rear-left corner
    { localX: cabinCenterX - roofHalfL, localY: roofHalfW, structuralType: 'roof' },          // 22: Roof rear-right corner
    { localX: cabinCenterX - roofHalfL * 1.6, localY: 0, structuralType: 'trunk' }            // 23: Rear glass base / trunk deck
  ];
  for (const node of internalNodes) {
    deformedVertices.push({
      localX: node.localX, localY: node.localY,
      offsetX: 0, offsetY: 0, plasticStrain: 0, elasticX: 0, elasticY: 0, velX: 0, velY: 0,
      structuralType: node.structuralType as any
    });
  }

  return {
    frontCrumple: 0,
    rearCrumple: 0,
    leftDent: 0,
    rightDent: 0,
    frontLeftDent: 0,
    frontRightDent: 0,
    rearLeftDent: 0,
    rearRightDent: 0,
    frontLeftSuspensionDamage: 0,
    frontRightSuspensionDamage: 0,
    rearLeftSuspensionDamage: 0,
    rearRightSuspensionDamage: 0,
    steeringDrift: 0,
    wheelRubResistance: 0,
    hoodBuckled: false,
    windshieldCracked: false,
    rearGlassCracked: false,
    leftHeadlightBroken: false,
    rightHeadlightBroken: false,
    leftTaillightBroken: false,
    rightTaillightBroken: false,
    engineSmoking: false,
    underHoodSmolder: false,
    underHoodSteam: 'none',
    underHoodSmoke: 'none',
    engineFire: false,
    fuelTankFire: false,
    cabinFire: false,
    fireOrigin: 'front',
    fireProgress: 0,
    fireIntensity: 0,
    fireTimer: 0,
    groundPuddleIgnited: false,
    fuelTankBurntThrough: false,
    isFullyBurnt: false,
    scratches: [],
    deformedVertices,
    nodeBeam: createNodeBeamForVehicle({ type: 'sedan', length, width })
  };
}

export function ensureVehicleDamage(veh: { length?: number; width?: number; damage?: VehicleDamage; type?: string; mass?: number }): VehicleDamage {
  const targetLen = veh.length || 42;
  const targetWid = veh.width || 20;
  if (!veh.damage) {
    const fresh = createDefaultVehicleDamage(targetLen, targetWid);
    if (veh.type) {
      fresh.nodeBeam = createNodeBeamForVehicle({
        type: veh.type,
        length: targetLen,
        width: targetWid,
        mass: veh.mass,
        customMeshConfig: (veh as any).customMeshConfig
      });
    }
    return fresh;
  }

  const dmg = veh.damage;
  // Старые сохранения (и createDefaultVehicleDamage) могли создать сетку
  // седана для грузовика/автобуса/мотоцикла. Проверяем presetId и при
  // несовпадении пересобираем сетку под реальный тип и массу машины.
  let expectedPresetId: string | undefined;
  if (veh.type) {
    try {
      expectedPresetId = getVehicleNodeBeamDefinition(veh.type, (veh as any).customMeshConfig).presetId;
    } catch {
      expectedPresetId = undefined;
    }
  }
  const presetMismatch = !!expectedPresetId && !!dmg.nodeBeam && dmg.nodeBeam.presetId !== expectedPresetId;
  // Старые сохранения содержат сетку без колёсных узлов и с одним анкером —
  // именно она давала «краба». Такие сетки пересобираем под новую версию.
  const meshOutdated = !!dmg.nodeBeam && (
    !Array.isArray(dmg.nodeBeam.nodes) ||
    !dmg.nodeBeam.nodes.some(n => n.group === 'wheel')
  );
  const rebuiltNodeBeam = !dmg.nodeBeam || !Array.isArray(dmg.nodeBeam.nodes) || dmg.nodeBeam.nodes.length < 8 || presetMismatch || meshOutdated;
  if (rebuiltNodeBeam) {
    dmg.nodeBeam = createNodeBeamForVehicle({
      type: veh.type || 'sedan',
      length: targetLen,
      width: targetWid,
      mass: veh.mass,
      customMeshConfig: (veh as any).customMeshConfig
    });
  } else if (dmg.nodeBeam && (!dmg.nodeBeam.perimeterCount || dmg.nodeBeam.perimeterCount < 8 || dmg.nodeBeam.perimeterCount > dmg.nodeBeam.nodes.length)) {
    const def = getVehicleNodeBeamDefinition(veh.type || 'sedan', (veh as any).customMeshConfig);
    dmg.nodeBeam.perimeterCount = Math.min(def.perimeterCount, dmg.nodeBeam.nodes.length);
  }

  const nbNodes = dmg.nodeBeam?.nodes;
  const expectedVertCount = nbNodes && nbNodes.length >= 8
    ? Math.max(dmg.nodeBeam!.perimeterCount || 16, Math.min(nbNodes.length, 64))
    : 24;
  const vertsNeedSync = !Array.isArray(dmg.deformedVertices) ||
    dmg.deformedVertices.length < 8 ||
    (rebuiltNodeBeam && dmg.deformedVertices.length !== expectedVertCount);

  if (vertsNeedSync) {
    if (nbNodes && nbNodes.length >= 8) {
      dmg.deformedVertices = [];
      for (let i = 0; i < expectedVertCount; i++) {
        const n = nbNodes[i] || nbNodes[0];
        dmg.deformedVertices.push({
          localX: n.origX,
          localY: n.origY,
          offsetX: Number.isFinite(n.offsetX) ? n.offsetX : 0,
          offsetY: Number.isFinite(n.offsetY) ? n.offsetY : 0,
          plasticStrain: n.plasticStrain || 0,
          elasticX: 0,
          elasticY: 0,
          velX: n.vx || 0,
          velY: n.vy || 0,
          structuralType: n.group as any
        });
      }
      return dmg;
    }

    const fresh = createDefaultVehicleDamage(targetLen, targetWid);
    if (Array.isArray(dmg.deformedVertices)) {
      const copyCount = Math.min(dmg.deformedVertices.length, fresh.deformedVertices.length);
      for (let i = 0; i < copyCount; i++) {
        const srcV = dmg.deformedVertices[i];
        if (srcV) {
          fresh.deformedVertices[i].offsetX = srcV.offsetX || 0;
          fresh.deformedVertices[i].offsetY = srcV.offsetY || 0;
          fresh.deformedVertices[i].targetOffsetX = srcV.targetOffsetX !== undefined ? srcV.targetOffsetX : (srcV.offsetX || 0);
          fresh.deformedVertices[i].targetOffsetY = srcV.targetOffsetY !== undefined ? srcV.targetOffsetY : (srcV.offsetY || 0);
          fresh.deformedVertices[i].plasticStrain = srcV.plasticStrain || 0;
          fresh.deformedVertices[i].elasticX = srcV.elasticX || 0;
          fresh.deformedVertices[i].elasticY = srcV.elasticY || 0;
          fresh.deformedVertices[i].velX = srcV.velX || 0;
          fresh.deformedVertices[i].velY = srcV.velY || 0;
        }
      }
    }
    return {
      ...fresh,
      ...dmg,
      deformedVertices: fresh.deformedVertices,
      nodeBeam: dmg.nodeBeam || fresh.nodeBeam
    };
  }

  return dmg;
}

export function getVehicleDriveType(type: string): 'FWD' | 'RWD' | 'AWD' {
  const cfg = MASTER_VEHICLE_CONFIGS[type as CarType];
  return cfg?.driveType || 'FWD';
}

export function getVehicleAxleGeometry(car: { type: string; length?: number; frameId?: string; bodyId?: string; engineState?: { frameId?: string; bodyId?: string } }) {
  const cfg = CAR_CONFIGS[car.type] || CAR_CONFIGS.sedan;
  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  const length = car.length || resolvedTruck?.frame.lengthPx || cfg.length || 42;
  const halfL = length / 2;

  if (resolvedTruck) {
    const { frontAxlesX, rearAxlesX } = getTruckFrameAxlePositions(
      resolvedTruck.frame,
      halfL,
      resolvedTruck.platform
    );
    const frontAxleDist = frontAxlesX[0];
    const rearAxleDist = rearAxlesX.length >= 2
      ? -((rearAxlesX[0] + rearAxlesX[1]) * 0.5)
      : -rearAxlesX[0];
    const wheelBase = frontAxleDist + rearAxleDist;
    return { rearAxleDist, frontAxleDist, wheelBase };
  }

  const isTractor = car.type === 'tractor_mtz82' || car.type === 'tractor_mtz80' || car.type === 'tractor_mtz80_old';
  const isThreeAxle = car.type === 'truck_semi' || car.type === 'truck_flatbed';
  const isDually = car.type === 'pickup_heavy';
  const isMoto = car.type.startsWith('moto_') || car.type === 'moped_soviet';
  const isHeavyTruck = isThreeAxle || car.type === 'truck_zil_dump' || car.type === 'truck_water' || car.type === 'delivery_truck' || car.type === 'bus';

  let rearAxleOffsetRatio = 0.65;
  let frontAxleOffsetRatio = 0.65;

  if (isTractor) {
    rearAxleOffsetRatio = 0.48;
    frontAxleOffsetRatio = 0.70;
  } else if (resolvedTruck) {
    frontAxleOffsetRatio = resolvedTruck.platform === 'kamaz' ? 0.74 : 0.70;
    rearAxleOffsetRatio = resolvedTruck.frame.axleCount >= 3 ? 0.56 : 0.62;
  } else if (car.type === 'truck_zil_dump') {
    rearAxleOffsetRatio = 0.58; // Short 3300mm wheelbase tipper rear axle
    frontAxleOffsetRatio = 0.70;
  } else if (isThreeAxle) {
    rearAxleOffsetRatio = 0.55; // center of tandem rear bogies
    frontAxleOffsetRatio = 0.72;
  } else if (isDually) {
    rearAxleOffsetRatio = 0.62;
    frontAxleOffsetRatio = 0.65;
  } else if (isMoto) {
    rearAxleOffsetRatio = 0.68;
    frontAxleOffsetRatio = 0.70;
  } else if (car.type === 'excavator_ek12') {
    rearAxleOffsetRatio = 0.57; // 2750 mm symmetric wheelbase
    frontAxleOffsetRatio = 0.57;
  } else if (car.type === 'bus') {
    rearAxleOffsetRatio = 0.40; // PAZ-4234 long rear passenger overhang
    frontAxleOffsetRatio = 0.62;
  } else if (isHeavyTruck) {
    rearAxleOffsetRatio = 0.65;
    frontAxleOffsetRatio = 0.72;
  }

  const rearAxleDist = halfL * rearAxleOffsetRatio;
  const frontAxleDist = halfL * frontAxleOffsetRatio;
  const wheelBase = rearAxleDist + frontAxleDist;

  return { rearAxleDist, frontAxleDist, wheelBase };
}

export const CAR_CONFIGS: Record<string, CarConfig> = MASTER_VEHICLE_CONFIGS;

export const CAR_PALETTE = [
  '#dc2626', '#2563eb', '#16a34a', '#d97706', '#9333ea', 
  '#0891b2', '#e11d48', '#4b5563', '#1e293b', '#f8fafc',
  '#f59e0b', '#059669', '#3b82f6', '#6366f1', '#84cc16'
];

const PED_SKIN_COLORS = ['#ffd1b3', '#fcd5b5', '#e0ac69', '#c68642', '#8d5524', '#59381e'];
const PED_SHIRT_COLORS = ['#ef4444', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b', '#14b8a6', '#ffffff', '#1e293b', '#22c55e', '#a855f7', '#fb923c'];
const PED_PANTS_COLORS = ['#1e293b', '#334155', '#1e3a8a', '#475569', '#78350f', '#0f172a', '#64748b', '#000000', '#f1f5f9', '#94a3b8'];
const PED_HAIR_COLORS = ['#18181b', '#451a03', '#78350f', '#ca8a04', '#71717a', '#b45309', '#fef3c7', '#dc2626'];

const JACKET_COLORS = ['#1e293b', '#334155', '#475569', '#78350f', '#0f172a', '#1e3a8a', '#14532d', '#701a75', '#312e81'];
const INNER_SHIRT_COLORS = ['#ffffff', '#f8fafc', '#38bdf8', '#f43f5e', '#f59e0b', '#10b981', '#a855f7'];

export function generateRandomPedestrianAppearance(tempC: number = 17) {
  const gender = Math.random() < 0.5 ? 'male' : 'female';

  const ageRoll = Math.random();
  let ageGroup: 'child' | 'adult' | 'elderly' = 'adult';
  if (ageRoll < 0.14) ageGroup = 'child';
  else if (ageRoll < 0.26) ageGroup = 'elderly';

  const hairStylesMale = ['short', 'bald', 'spiky', 'curly', 'afro'] as const;
  const hairStylesFemale = ['short', 'long', 'bun', 'ponytail', 'bob', 'curly'] as const;
  const hairStyle = gender === 'male'
    ? hairStylesMale[Math.floor(Math.random() * hairStylesMale.length)]
    : hairStylesFemale[Math.floor(Math.random() * hairStylesFemale.length)];

  const isCold = tempC <= 6;
  const clothingTypes = isCold
    ? (['parka', 'winter_coat', 'puffer', 'hoodie'] as const)
    : gender === 'female'
      ? (['tshirt', 'button_shirt', 'open_jacket', 'hoodie', 'dress', 'sweater'] as const)
      : (['tshirt', 'button_shirt', 'open_jacket', 'hoodie', 'suit', 'vest'] as const);
  const clothingType = clothingTypes[Math.floor(Math.random() * clothingTypes.length)];

  const jacketColor = JACKET_COLORS[Math.floor(Math.random() * JACKET_COLORS.length)];
  const innerShirtColor = INNER_SHIRT_COLORS[Math.floor(Math.random() * INNER_SHIRT_COLORS.length)];

  const hasHat = Math.random() < (isCold ? 0.65 : 0.2);
  const hatType = isCold
    ? (Math.random() < 0.35 ? 'ushanka' : 'beanie')
    : (['cap', 'beanie', 'sunhat', 'fedora'][Math.floor(Math.random() * 4)] as 'cap' | 'beanie' | 'sunhat' | 'fedora');

  const hasGlasses = Math.random() < 0.24;
  const hasHeadphones = ageGroup !== 'elderly' && Math.random() < 0.18;

  const handheldProps = ['phone', 'coffee', 'bag', 'box', null, null] as const;
  const handheldProp = handheldProps[Math.floor(Math.random() * handheldProps.length)];

  return {
    gender: gender as 'male' | 'female',
    ageGroup,
    clothingType,
    jacketColor,
    innerShirtColor,
    skinColor: PED_SKIN_COLORS[Math.floor(Math.random() * PED_SKIN_COLORS.length)],
    shirtColor: PED_SHIRT_COLORS[Math.floor(Math.random() * PED_SHIRT_COLORS.length)],
    pantsColor: PED_PANTS_COLORS[Math.floor(Math.random() * PED_PANTS_COLORS.length)],
    hairColor: ageGroup === 'elderly' ? '#cbd5e1' : PED_HAIR_COLORS[Math.floor(Math.random() * PED_HAIR_COLORS.length)],
    hairStyle,
    hasHat,
    hatColor: PED_SHIRT_COLORS[Math.floor(Math.random() * PED_SHIRT_COLORS.length)],
    hatType,
    hasGlasses,
    hasHeadphones,
    handheldProp,
    propColor: PED_SHIRT_COLORS[Math.floor(Math.random() * PED_SHIRT_COLORS.length)],
    hasDroppedProp: false
  };
}

export function generateBezierCurve(
  p0: Vector2D,
  p1: Vector2D,
  p2: Vector2D,
  p3: Vector2D,
  steps: number = 8
): Vector2D[] {
  const points: Vector2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const mt2 = mt * mt;
    const t2 = t * t;
    const x = mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x;
    const y = mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y;
    points.push({ x, y });
  }
  return points;
}

export function canVehicleHaveHitch(car: Vehicle | { type: string }): boolean {
  if (!car || !car.type) return false;
  const t = car.type;
  return t.startsWith('tractor_') || 
         t.startsWith('truck_') || 
         t === 'pickup' || 
         t === 'pickup_heavy' || 
         t === 'delivery_truck' ||
         t === 'trailer_flatbed_2axle';
}

export function getVehicleFuelCapPosition(veh: Vehicle): { x: number; y: number; localF: number; localR: number } {
  if (isTrailerVehicle(veh)) {
    return { x: -999999, y: -999999, localF: -999999, localR: -999999 };
  }

  const type = veh.type || 'sedan';
  const cfg = MASTER_VEHICLE_CONFIGS[type as CarType];
  const cosA = Math.cos(veh.angle);
  const sinA = Math.sin(veh.angle);
  const L = veh.length;
  const W = veh.width;

  const localF = (cfg?.fuelCapOffset?.localFFrac ?? -0.35) * L;
  const localR = (cfg?.fuelCapOffset?.localRFrac ?? 0.45) * W;

  const x = veh.x + cosA * localF - sinA * localR;
  const y = veh.y + sinA * localF + cosA * localR;

  return { x, y, localF, localR };
}

export function hasRoadTrainLights(car: Vehicle | CarType | string | null | undefined): boolean {
  if (!car) return false;
  const typeStr = typeof car === 'string' ? car : (car.type || '');
  if (typeStr.startsWith('trailer_')) return false;

  if (typeof car === 'object' && car !== null) {
    const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
    if (resolvedTruck) {
      return resolvedTruck.platform === 'zil130' || resolvedTruck.platform === 'zil4331' || resolvedTruck.platform === 'kamaz';
    }
  }

  const cfg = MASTER_VEHICLE_CONFIGS[typeStr as CarType];
  return Boolean(cfg?.hasRoadTrainLights);
}

/**
 * Returns differential lock capabilities by vehicle archetype.
 * Strictly available ONLY for supported real-world offroaders, heavy commercial trucks, and tractors.
 */
export function getVehicleDiffCapabilities(carType: string): VehicleDiffLockCapabilities {
  const cfg = MASTER_VEHICLE_CONFIGS[carType as CarType];
  return cfg?.diffCapabilities || {
    supported: false,
    hasCenter: false,
    hasRear: false,
    hasFront: false,
    systemNameRu: 'Свободный дифференциал',
    driveLayoutRu: 'Стандартный открытый дифференциал'
  };
}

/**
 * Ensures a vehicle has initialized differential lock state.
 */
export function ensureVehicleDiffLock(car: Vehicle): VehicleDiffLockState {
  if (!car.diffLock) {
    car.diffLock = {
      center: false,
      rear: false,
      front: false
    };
  }
  return car.diffLock;
}

/**
 * Cycles differential lock modes sequentially:
 * Free -> Center (МОБ) -> Center + Rear (МОБ+МКБ-З) -> All (МОБ+МКБ-З+МКБ-П) -> Free
 */
export function cycleVehicleDiffLock(car: Vehicle): {
  changed: boolean;
  message: string;
  stateDesc: string;
  isEngaged: boolean;
} {
  const caps = getVehicleDiffCapabilities(car.type);
  if (!caps.supported) {
    return {
      changed: false,
      message: 'На данном автомобиле установлен свободный дифференциал без принудительной блокировки.',
      stateDesc: 'СВОБОДНЫЙ',
      isEngaged: false
    };
  }

  const dl = ensureVehicleDiffLock(car);
  const speedKmh = Math.abs(car.speed) * PX_S_TO_SPEED_KMH;
  const isCurrentlyLocked = dl.center || dl.rear || dl.front;

  // Realistic mechanical safety interlock: cannot engage dog clutches at speeds over 40 km/h
  if (!isCurrentlyLocked && speedKmh > 40) {
    return {
      changed: false,
      message: `Слишком высокая скорость (${Math.round(speedKmh)} км/ч)! Сбросьте скорость ниже 40 км/ч для включения блокировки.`,
      stateDesc: 'СВОБОДНЫЙ',
      isEngaged: false
    };
  }

  // State 0: All free
  if (!dl.center && !dl.rear && !dl.front) {
    if (caps.hasCenter) {
      dl.center = true;
      dl.rear = false;
      dl.front = false;
      return {
        changed: true,
        message: 'Блокировка: МЕЖОСЕВАЯ [МОБ] ВКЛ (Крутящий момент 50:50 между осями)',
        stateDesc: 'МОБ',
        isEngaged: true
      };
    } else {
      dl.rear = true;
      return {
        changed: true,
        message: 'Блокировка: ЗАДНЯЯ МЕЖКОЛЕСНАЯ [МКБ-З] ВКЛ (Оба задних колеса заблокированы)',
        stateDesc: 'МКБ-З',
        isEngaged: true
      };
    }
  }

  // State 1: Center only
  if (dl.center && !dl.rear && !dl.front) {
    if (caps.hasRear) {
      dl.center = true;
      dl.rear = true;
      dl.front = false;
      return {
        changed: true,
        message: 'Блокировка: МЕЖОСЕВАЯ + ЗАДНЯЯ [МОБ + МКБ-З] ВКЛ (3 колеса жестко связаны)',
        stateDesc: 'МОБ+МКБ',
        isEngaged: true
      };
    } else {
      dl.center = false;
      dl.rear = false;
      dl.front = false;
      return {
        changed: true,
        message: 'Блокировка дифференциала: ВЫКЛЮЧЕНА (Все дифференциалы свободные)',
        stateDesc: 'СВОБОДНЫЙ',
        isEngaged: false
      };
    }
  }

  // State 2: Center + Rear
  if (dl.rear && (!caps.hasCenter || dl.center) && !dl.front) {
    if (caps.hasFront) {
      dl.center = caps.hasCenter;
      dl.rear = true;
      dl.front = true;
      return {
        changed: true,
        message: 'Блокировка: ПОЛНАЯ ТРОЙНАЯ [МОБ + МКБ-З + МКБ-П] ВКЛ (Все 4 колеса заблокированы)',
        stateDesc: 'ПОЛНАЯ (100%)',
        isEngaged: true
      };
    } else {
      dl.center = false;
      dl.rear = false;
      dl.front = false;
      return {
        changed: true,
        message: 'Блокировка дифференциала: ВЫКЛЮЧЕНА (Все дифференциалы свободные)',
        stateDesc: 'СВОБОДНЫЙ',
        isEngaged: false
      };
    }
  }

  // State 3: Disengage everything
  dl.center = false;
  dl.rear = false;
  dl.front = false;
  return {
    changed: true,
    message: 'Блокировка дифференциала: ВЫКЛЮЧЕНА (Все дифференциалы свободные)',
    stateDesc: 'СВОБОДНЫЙ',
    isEngaged: false
  };
}

/**
 * Directly toggles a specific axle's differential lock.
 */
export function toggleAxleDiffLock(
  car: Vehicle, 
  axle: 'center' | 'rear' | 'front'
): { success: boolean; state: boolean; message: string } {
  const caps = getVehicleDiffCapabilities(car.type);
  if (!caps.supported) {
    return {
      success: false,
      state: false,
      message: 'На данном ТС нет принудительной блокировки дифференциала.'
    };
  }

  const dl = ensureVehicleDiffLock(car);
  const speedKmh = Math.abs(car.speed) * PX_S_TO_SPEED_KMH;

  if (axle === 'center') {
    if (!caps.hasCenter) return { success: false, state: false, message: 'Межосевая блокировка отсутствует на данном ТС' };
    if (!dl.center && speedKmh > 40) return { success: false, state: false, message: 'Сбросьте скорость ниже 40 км/ч для блокировки МОБ!' };
    dl.center = !dl.center;
    return {
      success: true,
      state: dl.center,
      message: dl.center ? 'Межосевая блокировка [МОБ]: ВКЛ' : 'Межосевая блокировка [МОБ]: ВЫКЛ'
    };
  }

  if (axle === 'rear') {
    if (!caps.hasRear) return { success: false, state: false, message: 'Блокировка заднего моста отсутствует на данном ТС' };
    if (!dl.rear && speedKmh > 40) return { success: false, state: false, message: 'Сбросьте скорость ниже 40 км/ч для блокировки заднего моста!' };
    dl.rear = !dl.rear;
    return {
      success: true,
      state: dl.rear,
      message: dl.rear ? 'Межколесная задняя блокировка [МКБ-З]: ВКЛ' : 'Межколесная задняя блокировка [МКБ-З]: ВЫКЛ'
    };
  }

  if (axle === 'front') {
    if (!caps.hasFront) return { success: false, state: false, message: 'Блокировка переднего моста отсутствует на данном ТС' };
    if (!dl.front && speedKmh > 30) return { success: false, state: false, message: 'Сбросьте скорость ниже 30 км/ч для блокировки передка!' };
    dl.front = !dl.front;
    return {
      success: true,
      state: dl.front,
      message: dl.front ? 'Межколесная передняя блокировка [МКБ-П]: ВКЛ (Внимание: управляемость ограничена!)' : 'Межколесная передняя блокировка [МКБ-П]: ВЫКЛ'
    };
  }

  return { success: false, state: false, message: 'Неизвестная ось' };
}

/**
 * Returns authentic turn signal specifications per vehicle model/archetype
 */
export function getVehicleTurnSignalConfig(type?: CarType): VehicleTurnSignalConfig {
  const t = type || 'sedan';
  const cfg = MASTER_VEHICLE_CONFIGS[t];
  return cfg?.turnSignalConfig || {
    type: 'incandescent_modern',
    baseFrequency: 1.52,
    dutyCycle: 0.50,
    sweepDuration: 0,
    hasSideMirrorRepeaters: false,
    hasFenderRepeaters: true,
    repeaterStyle: 'fender_rect',
    soundType: 'bcm_relay'
  };
}

export interface VehicleTurnSignalDynamicState {
  intensity: number;          // 0.0 to 1.0 (actual optical brightness with filament thermal inertia)
  sweepProgress: number;      // 0.0 to 1.0 (for dynamic sequential LED "snake" sweep)
  isBlinkingActive: boolean;  // whether turnSignal is active ('left' | 'right' | 'hazard')
  isPhaseOn: boolean;         // logical high in flash cycle
  isTick: boolean;            // frame where relay switches ON
  isTock: boolean;            // frame where relay switches OFF
  frequency: number;          // actual effective frequency in Hz (includes hyperflash & voltage)
  config: VehicleTurnSignalConfig;
}

/**
 * Computes instantaneous turn signal optical intensity, sweeping animation progress,
 * and audio relay tick/tock events based on real vehicle physics and lighting technology.
 */
export function getVehicleTurnSignalDynamicState(
  car: Vehicle,
  externalTimer?: number
): VehicleTurnSignalDynamicState {
  const config = getVehicleTurnSignalConfig(car.type);
  const isBlinkingActive = car.turnSignal !== 'none';

  if (!isBlinkingActive) {
    return {
      intensity: 0,
      sweepProgress: 0,
      isBlinkingActive: false,
      isPhaseOn: false,
      isTick: false,
      isTock: false,
      frequency: config.baseFrequency,
      config
    };
  }

  // 1. Subtle per-vehicle ID hash variance (+-4%) to avoid synchronized robotic NPC flashing
  let idHash = 0;
  if (car.id) {
    for (let i = 0; i < car.id.length; i++) {
      idHash = (idHash * 31 + car.id.charCodeAt(i)) % 1000;
    }
  }
  const varianceFactor = 0.96 + (idHash / 1000) * 0.08;

  // 2. Realistic Hyper-Flash (Частое мигание при перегорании одной из ламп в цепи)
  const turnFuseBlown = isFuseBlown(car, 'turnHazard');
  if (turnFuseBlown) {
    return {
      intensity: 0,
      sweepProgress: 0,
      isBlinkingActive: true,
      isPhaseOn: false,
      isTick: false,
      isTock: false,
      frequency: config.baseFrequency,
      config
    };
  }
  let isHyperflash = false;
  if (car.turnSignal === 'left' && isTurnSignalSideFaulty(car, 'left')) {
    isHyperflash = true;
  } else if (car.turnSignal === 'right' && isTurnSignalSideFaulty(car, 'right')) {
    isHyperflash = true;
  }

  const effectiveFrequency = (config.baseFrequency * varianceFactor) * (isHyperflash ? 2.15 : 1.0);
  const period = 1.0 / effectiveFrequency;

  const timer = externalTimer !== undefined ? externalTimer : (car.turnSignalTimer || 0);
  const cyclePhase = ((timer % period) + period) % period; // 0 to period
  const normalizedPhase = cyclePhase / period;              // 0.0 to 1.0

  const onDuration = period * config.dutyCycle;
  const isPhaseOn = cyclePhase < onDuration;

  let intensity = 0;
  let sweepProgress = 0;

  if (config.type === 'dynamic_sequential_led') {
    // Dynamic Sweeping Sequential LED ("Змейка")
    if (isPhaseOn) {
      const sweepDur = Math.min(config.sweepDuration, onDuration * 0.85);
      sweepProgress = Math.max(0, Math.min(1.0, cyclePhase / Math.max(0.01, sweepDur)));
      intensity = 1.0;
    } else {
      sweepProgress = 0;
      intensity = 0;
    }
  } else if (config.type === 'led_crisp') {
    // Instant Crisp Digital Square Wave (0ms rise / 0ms decay)
    intensity = isPhaseOn ? 1.0 : 0.0;
    sweepProgress = isPhaseOn ? 1.0 : 0.0;
  } else if (config.type === 'incandescent_classic') {
    // Classic Incandescent Filament (Thermal inertia: ~60ms rise, ~110ms decay)
    if (isPhaseOn) {
      const tRise = cyclePhase;
      intensity = Math.min(1.0, 1.0 - Math.exp(-tRise / 0.055));
    } else {
      const tDecay = cyclePhase - onDuration;
      intensity = Math.max(0.0, Math.exp(-tDecay / 0.085));
    }
    sweepProgress = intensity;
  } else {
    // Modern Incandescent / Halogen (Fast rise ~30ms, fast decay ~50ms)
    if (isPhaseOn) {
      const tRise = cyclePhase;
      intensity = Math.min(1.0, 1.0 - Math.exp(-tRise / 0.030));
    } else {
      const tDecay = cyclePhase - onDuration;
      intensity = Math.max(0.0, Math.exp(-tDecay / 0.050));
    }
    sweepProgress = intensity;
  }

  // Edge detection for audio clicks
  const prevPhase = (((timer - 0.016) % period) + period) % period;
  const prevIsOn = prevPhase < onDuration;
  const isTick = isPhaseOn && !prevIsOn;
  const isTock = !isPhaseOn && prevIsOn;

  return {
    intensity: intensity * getLampPowerFactor(car, config.type === 'led_crisp' || config.type === 'dynamic_sequential_led' ? 'led' : 'filament'),
    sweepProgress,
    isBlinkingActive: true,
    isPhaseOn,
    isTick,
    isTock,
    frequency: effectiveFrequency,
    config
  };
}



export function getVehicleHeadlightConfig(type?: CarType): VehicleHeadlightConfig {
  const t = type || 'sedan';
  const cfg = MASTER_VEHICLE_CONFIGS[t];
  return cfg?.headlightConfig || {
    bulbType: 'halogen_standard',
    riseTime: 0.18,
    decayTime: 0.26,
    colorTemp: '#fef3c7',
    hasIgnitionFlicker: false
  };
}

/** Stable 0..1 value per vehicle and trait, so every car keeps its own habits and lamp wear. */
function vehicleTrait(car: Vehicle, salt: string): number {
  const key = `${car.id || 'car'}:${salt}`;
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619);
  return (hash >>> 0) / 4294967296;
}

/** Darkness level (nightAlpha) at which this particular driver reaches for the light switch. */
export function getDriverNightThreshold(car: Vehicle): number {
  return 0.03 + vehicleTrait(car, 'dusk') * 0.2;
}

/** Optical output 0..1 for a given warm-up progress: each bulb family lights up its own way. */
function headlightCurve(bulbType: HeadlightBulbType, p: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  if (bulbType === 'hid_xenon') {
    // Ignition flash, dip while the arc settles, then slow warm-up
    if (p < 0.08) return 0.75;
    return 0.3 + 0.7 * Math.pow((p - 0.08) / 0.92, 1.5);
  }
  if (bulbType === 'led_matrix') return p;
  // Filament: slow to start glowing, then soft approach to full output
  return p * p * (3 - 2 * p);
}

const NOMINAL_LAMP_VOLTS = 14.2;
const CRANK_DIP_MS = 900;

/** On-board voltage seen by the lamps, derived from engine, alternator, battery and starter. */
export function getVehicleSupplyVoltage(car: Vehicle, nowMs: number = performance.now()): number {
  if (car.type.startsWith('trailer_') || car.isTrailer) return car.lampSupplyVolts ?? NOMINAL_LAMP_VOLTS;
  const eng = car.engineState;
  if (!eng) return NOMINAL_LAMP_VOLTS;

  const running = !!eng.engineRunning;
  let power = car.powerState;
  if (!power || nowMs - power.updatedMs > 1000) {
    power = car.powerState = { running, crankMs: -Infinity, updatedMs: nowMs };
  } else {
    // A start from standstill goes through the starter; a bump start on the move does not
    if (running && !power.running && Math.abs(car.speed || 0) < 5) power.crankMs = nowMs;
    power.running = running;
    power.updatedMs = nowMs;
  }

  const battery = eng.batteryInstalled !== false && eng.batteryPosConnected !== false && eng.batteryNegConnected !== false;
  const charge = eng.batteryCharge ?? 100;
  let volts: number;
  if (running && eng.alternatorWorking !== false) {
    volts = car.electrics?.voltageSpikeVolts && (car.electrics.voltageSpikeTimer || 0) > 0
      ? car.electrics.voltageSpikeVolts
      : NOMINAL_LAMP_VOLTS;
  } else if (!battery || charge <= 0) {
    volts = 0;
  } else {
    // Lead-acid: a long flat stretch, then a steep fall near empty
    volts = charge > 20 ? 11.8 + ((charge - 20) / 80) * 0.8 : 8.5 + (charge / 20) * 3.3;
  }

  const sinceCrank = nowMs - power.crankMs;
  if (sinceCrank < CRANK_DIP_MS) {
    const dip = 9.2 + (Math.min(100, charge) / 100) * 1.0;
    const recovery = Math.max(0, (sinceCrank / CRANK_DIP_MS - 0.6) / 0.4);
    volts = dip + (volts - dip) * recovery * recovery;
  }
  return volts;
}

/** Visible brightness 0..1 at the current voltage. Filaments sag, electronic drivers hold. */
export function getLampPowerFactor(car: Vehicle, kind: 'filament' | 'hid' | 'led', nowMs: number = performance.now()): number {
  const volts = getVehicleSupplyVoltage(car, nowMs);
  if (kind === 'hid') return volts >= 9.5 ? 1 : 0;
  if (kind === 'led') return Math.max(0, Math.min(1, (volts - 7) / 2));
  if (volts < 6) return 0;
  return Math.min(1, Math.pow(volts / NOMINAL_LAMP_VOLTS, 1.7));
}

function headlampKind(car: Vehicle): 'filament' | 'hid' | 'led' {
  const bulb = getVehicleHeadlightConfig(car.type).bulbType;
  return bulb === 'led_matrix' ? 'led' : bulb === 'hid_xenon' ? 'hid' : 'filament';
}

/** Daytime running lights became mandatory on new models in 2011; sealed-beam cars never had them. */
const DRL_FIRST_YEAR = 2011;

/** Running lights work on their own circuit: engine running, side lights and headlamps switched off. */
export function isDaytimeRunningLightOn(car: Vehicle): boolean {
  if (!car.engineState?.engineRunning || car.positionLightsOn || car.headlightsOn) return false;
  if (isTrailerVehicle(car) || isRoadMachinery(car.type)) return false;
  const cfg = MASTER_VEHICLE_CONFIGS[car.type];
  return !!cfg && cfg.year >= DRL_FIRST_YEAR && cfg.headlightConfig?.bulbType !== 'vintage_sealed_beam';
}

/** Front LED strip: running lights on their own, or side lights when the driver switches them on. */
export function isDrlLit(car: Vehicle): boolean {
  const sideLights = !!(car.positionLightsOn || car.headlightsOn) && !isFuseBlown(car, 'position');
  const requested = sideLights || isDaytimeRunningLightOn(car);
  return isAuxLampLit(car, 'drl', requested);
}

/**
 * Advances the lamps of one vehicle towards the requested switch state.
 * A player's switch acts almost at once (relay); other drivers react after their own delay.
 */
export function updateVehicleLamps(car: Vehicle, requested: boolean, nowMs: number = performance.now()): VehicleLampState {
  let st = car.lampState;
  // First sighting or long unseen (culled, paused): take the settled state, no replayed switch-on
  if (!st || nowMs - st.updatedMs > 1000) {
    const p = requested ? 1 : 0;
    st = car.lampState = { switchOn: requested, requested, requestedMs: nowMs, updatedMs: nowMs, progressLeft: p, progressRight: p, left: p, right: p };
    st.left = st.right = p * getLampPowerFactor(car, headlampKind(car), nowMs);
    return st;
  }

  if (requested !== st.requested) {
    st.requested = requested;
    st.requestedMs = nowMs;
  }
  const reaction = car.isPlayerControlled
    ? 0.03 + vehicleTrait(car, 'relay') * 0.06
    : 0.3 + vehicleTrait(car, 'reaction') * 6.0;
  if (st.switchOn !== st.requested && (nowMs - st.requestedMs) / 1000 >= reaction) {
    st.switchOn = st.requested;
  }

  const dt = Math.max(0, (nowMs - st.updatedMs) / 1000);
  st.updatedMs = nowMs;

  const config = getVehicleHeadlightConfig(car.type);
  const isXenon = config.bulbType === 'hid_xenon';
  const step = (progress: number, side: 'left' | 'right'): number => {
    const wear = 0.75 + vehicleTrait(car, `wear-${side}`) * 0.6;
    if (st!.switchOn) {
      // Xenon ballasts strike independently and need far longer to reach full output
      const strikeMs = isXenon ? vehicleTrait(car, `strike-${side}`) * 250 : 0;
      if (nowMs - st!.requestedMs < reaction * 1000 + strikeMs) return progress;
      const rise = config.riseTime * (isXenon ? 4 : 1) * wear;
      return Math.min(1, progress + dt / Math.max(0.01, rise));
    }
    return Math.max(0, progress - dt / Math.max(0.01, config.decayTime * wear));
  };
  st.progressLeft = step(st.progressLeft, 'left');
  st.progressRight = step(st.progressRight, 'right');
  const power = getLampPowerFactor(car, headlampKind(car), nowMs);
  st.left = headlightCurve(config.bulbType, st.progressLeft) * power;
  st.right = headlightCurve(config.bulbType, st.progressRight) * power;
  return st;
}

/**
 * Whether the headlamp lenses should be painted as lit. The world renderer drives the state
 * every frame; `fallbackRequest` only applies to vehicles it does not drive (previews, etc).
 */
export function isVehicleLampLit(car: Vehicle, fallbackRequest: boolean): boolean {
  const now = performance.now();
  const st = car.lampState && now - car.lampState.updatedMs < 500 ? car.lampState : updateVehicleLamps(car, fallbackRequest, now);
  return Math.max(st.progressLeft, st.progressRight) >= 0.5 && Math.max(st.left, st.right) > 0.05;
}

/**
 * Advances a tail, brake, reverse, fog or marker circuit. These follow a pedal or a switch,
 * so only the contact play differs between cars, plus the speed of the bulb itself.
 */
export function updateAuxLamp(car: Vehicle, channel: AuxLampChannel, requested: boolean, nowMs: number = performance.now()): number {
  const lamps = car.auxLamps || (car.auxLamps = {});
  const isLed = channel === 'drl' || getVehicleHeadlightConfig(car.type).bulbType === 'led_matrix';
  const power = getLampPowerFactor(car, isLed ? 'led' : 'filament', nowMs);
  let st = lamps[channel];
  if (!st || nowMs - st.updatedMs > 1000) {
    const p = requested ? 1 : 0;
    lamps[channel] = { on: requested, requested, requestedMs: nowMs, updatedMs: nowMs, progress: p, level: p * power };
    return p * power;
  }

  if (requested !== st.requested) {
    st.requested = requested;
    st.requestedMs = nowMs;
  }
  const trait = vehicleTrait(car, `contact-${channel}`);
  // Brake pedal switch closes almost at once, gear and dashboard switches have a bit more play
  const delayMs = channel === 'brake' ? trait * 50 : channel === 'drl' ? 200 + trait * 1000 : 20 + trait * 100;
  if (st.on !== st.requested && nowMs - st.requestedMs >= delayMs) st.on = st.requested;

  const dt = Math.max(0, (nowMs - st.updatedMs) / 1000);
  st.updatedMs = nowMs;

  const wear = 0.75 + vehicleTrait(car, `wear-${channel}`) * 0.6;
  const time = (isLed ? (st.on ? 0.015 : 0.03) : (st.on ? 0.2 : 0.25)) * wear;
  st.progress = st.on ? Math.min(1, st.progress + dt / time) : Math.max(0, st.progress - dt / time);
  st.level = (isLed ? st.progress : st.progress * st.progress * (3 - 2 * st.progress)) * power;
  return st.level;
}

/** Lens paint counterpart of isVehicleLampLit for the auxiliary circuits. */
export function isAuxLampLit(car: Vehicle, channel: AuxLampChannel, fallbackRequest: boolean): boolean {
  const now = performance.now();
  const st = car.auxLamps?.[channel];
  if (!st || now - st.updatedMs >= 500) updateAuxLamp(car, channel, fallbackRequest, now);
  const current = car.auxLamps![channel]!;
  return current.progress >= 0.5 && current.level > 0.05;
}

/**
 * Single source of truth for reverse-gear effects (rear lamps, camera guidelines, trailers).
 * The lever stays in R or -1 after the driver leaves, so the effects also need a live engine.
 */
export function isVehicleReverseGearActive(car: Vehicle): boolean {
  const eng = car.engineState;
  if (!eng) return !!car.isReversing;
  if (!eng.engineRunning || eng.ignition === false) return false;
  return eng.transmissionType === 'AUTO' ? eng.autoGearMode === 'R' : eng.currentGear === -1;
}
