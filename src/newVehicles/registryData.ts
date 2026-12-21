/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Pure, dependency-free data index for all 138 new fictional vehicles.
 * Safe to import from `engineBlueprint.ts`, `vehicleMasterRegistry.ts`,
 * `vehicleAppearanceModifiers.ts`, and `excavatorSystem.ts` without cycles.
 */
import type {
  CarType,
  FluidStorageTank,
  StoredLiquidType,
  TurnSignalSoundType,
  TurnSignalType,
  VehicleTurnSignalConfig,
} from '../types';
import type { EngineBayBounds } from '../engineBlueprint';
import type {
  HeadlightBulbType,
  MasterVehicleConfig,
  VehicleChassisAnatomy,
  VehicleHeadlightConfig,
  VehicleOpticsMounts,
} from '../vehicleMasterRegistry';
import { NEW_PASSENGER_VEHICLES } from './passengerSpecs';
import { NEW_COMMERCIAL_VEHICLES } from './commercialSpecs';
import { NEW_HEAVY_AND_TRAILER_VEHICLES } from './trailersAndHeavySpecs';
import { NEW_MOTO_VEHICLES } from './motoSpecs';
import type { NewVehicleEntry } from './types';

export const ALL_NEW_FICTIONAL_VEHICLES: NewVehicleEntry[] = [
  ...NEW_PASSENGER_VEHICLES,
  ...NEW_COMMERCIAL_VEHICLES,
  ...NEW_HEAVY_AND_TRAILER_VEHICLES,
  ...NEW_MOTO_VEHICLES,
];

export const NEW_VEHICLE_MAP: ReadonlyMap<string, NewVehicleEntry> = new Map(
  ALL_NEW_FICTIONAL_VEHICLES.map((entry) => [entry.meta.type, entry])
);

export function getNewVehicleEntry(type: string | undefined): NewVehicleEntry | undefined {
  if (!type) return undefined;
  return NEW_VEHICLE_MAP.get(type);
}

export function isNewFictionalVehicle(type: string | undefined): boolean {
  if (!type) return false;
  return NEW_VEHICLE_MAP.has(type);
}

export function isNewPassengerVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.family === 'passenger';
}

export function isNewCommercialVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.family === 'commercial';
}

export function isNewHeavyTrailerVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.family === 'heavy_trailer';
}

export function isNewMotoVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.family === 'moto';
}

export function isNewTractorVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.heavy?.kind === 'tractor';
}

export function isNewTrailerVehicle(type: string | undefined): boolean {
  const kind = getNewVehicleEntry(type)?.heavy?.kind;
  return !!kind && kind.startsWith('trailer_');
}

export function isNewRoadMachineryVehicle(type: string | undefined): boolean {
  const kind = getNewVehicleEntry(type)?.heavy?.kind;
  return !!kind && (kind === 'paver' || kind.startsWith('roller_') || kind.startsWith('excavator_'));
}

export function isNewExcavatorVehicle(type: string | undefined): boolean {
  const kind = getNewVehicleEntry(type)?.heavy?.kind;
  return !!kind && kind.startsWith('excavator_');
}

export function hasNewVehicleEngineBay(type: string | undefined): boolean {
  const entry = getNewVehicleEntry(type);
  if (!entry) return false;
  if (entry.family === 'moto') return false;
  if (entry.family === 'passenger') return entry.passenger?.bayZone !== 'none';
  if (entry.family === 'commercial') return entry.commercial?.bayZone !== 'none';
  if (entry.family === 'heavy_trailer') return entry.heavy?.kind === 'tractor';
  return false;
}

const EMPTY_BAY: EngineBayBounds = {
  zone: 'none',
  bayX1: 0,
  bayX2: 0,
  bayHalfW: 0,
  hoodX1: 0,
  hoodX2: 0,
  hoodHalfW: 0,
  hingeSide: 'rear',
  isTransparentCover: false,
  isNarrowTractorBonnet: false,
  isTruckHood: false,
  isCabOver: false,
};

export function getNewVehicleEngineBayLayoutPure(
  type: string,
  halfL: number,
  halfW: number,
  fc: number,
  rc: number
): EngineBayBounds {
  const entry = getNewVehicleEntry(type);
  if (!entry) return EMPTY_BAY;

  if (entry.family === 'passenger' && entry.passenger) {
    const p = entry.passenger;
    const zone = p.bayZone ?? (p.rearEngine ? 'rear' : p.midEngine ? 'mid_rear' : 'front');
    if (zone === 'none') return EMPTY_BAY;
    const noseX = halfL - fc;
    const tailX = -halfL + rc;
    const wsFrontX = halfL * p.wsFrontFrac;
    const rearGlassX = halfL * p.rearGlassFrac;
    if (zone === 'mid_rear') {
      const bayRearX = Math.max(tailX + 2.5, rearGlassX - 10.5);
      const bayFrontX = Math.min(rearGlassX - 0.5, bayRearX + 12.0);
      const hw = halfW * 0.54;
      return {
        zone: 'mid_rear',
        bayX1: bayRearX,
        bayX2: bayFrontX,
        bayHalfW: hw,
        hoodX1: bayRearX - 0.6,
        hoodX2: bayFrontX + 0.6,
        hoodHalfW: hw + 0.5,
        hingeSide: p.hingeSide ?? 'front',
        isTransparentCover: !!p.isTransparentCover,
        isNarrowTractorBonnet: false,
        isTruckHood: false,
        isCabOver: false,
      };
    }
    if (zone === 'rear') {
      const x1 = tailX + 1.8;
      const x2 = Math.min(rearGlassX - 0.6, x1 + 10.5);
      const hw = halfW * 0.62;
      return {
        zone: 'rear',
        bayX1: x1 + 0.4,
        bayX2: x2 - 0.4,
        bayHalfW: hw - 0.4,
        hoodX1: x1,
        hoodX2: x2,
        hoodHalfW: hw,
        hingeSide: p.hingeSide ?? 'front',
        isTransparentCover: !!p.isTransparentCover,
        isNarrowTractorBonnet: false,
        isTruckHood: false,
        isCabOver: false,
      };
    }
    const hoodX1 = wsFrontX + 0.4;
    const hoodX2 = Math.max(hoodX1 + 4.5, noseX - 1.6);
    const hw = halfW * (p.noseWFrac * 0.80);
    return {
      zone: 'front',
      bayX1: hoodX1 + 0.5,
      bayX2: hoodX2 - 0.5,
      bayHalfW: Math.max(4.5, hw - 0.6),
      hoodX1,
      hoodX2,
      hoodHalfW: hw,
      hingeSide: p.hingeSide ?? 'rear',
      isTransparentCover: !!p.isTransparentCover,
      isNarrowTractorBonnet: false,
      isTruckHood: false,
      isCabOver: false,
    };
  }

  if (entry.family === 'commercial' && entry.commercial) {
    const c = entry.commercial;
    if (c.bayZone === 'none') return EMPTY_BAY;
    const cabRearX = halfL * (c.cabRearFrac * 2);
    if (c.bayZone === 'rear') {
      const x1 = -halfL + 1.8;
      const x2 = -halfL + Math.min(18, halfL * 0.34);
      return {
        zone: 'rear',
        bayX1: x1 + 0.6,
        bayX2: x2 - 0.6,
        bayHalfW: halfW * 0.65,
        hoodX1: x1,
        hoodX2: x2,
        hoodHalfW: halfW * 0.7,
        hingeSide: 'front',
        isTransparentCover: false,
        isNarrowTractorBonnet: false,
        isTruckHood: false,
        isCabOver: false,
      };
    }
    if (c.bayZone === 'cabover') {
      const x1 = cabRearX + 1.5;
      const x2 = halfL - fc - 1.5;
      const hw = halfW * 0.68;
      return {
        zone: 'cabover',
        bayX1: x1 + 0.6,
        bayX2: x2 - 0.6,
        bayHalfW: hw - 0.5,
        hoodX1: x1,
        hoodX2: x2,
        hoodHalfW: hw,
        hingeSide: 'front',
        isTransparentCover: false,
        isNarrowTractorBonnet: false,
        isTruckHood: false,
        isCabOver: true,
      };
    }
    const cabFrontX = halfL - fc - 1.5;
    const x1 = Math.max(cabRearX + 4, cabFrontX - (c.isTruckHood ? 14 : 9));
    const hw = halfW * (c.isTruckHood ? 0.58 : 0.72);
    return {
      zone: 'front',
      bayX1: x1 + 0.5,
      bayX2: cabFrontX - 0.6,
      bayHalfW: hw - 0.5,
      hoodX1: x1,
      hoodX2: cabFrontX,
      hoodHalfW: hw,
      hingeSide: c.hingeSide,
      isTransparentCover: false,
      isNarrowTractorBonnet: false,
      isTruckHood: c.isTruckHood,
      isCabOver: false,
    };
  }

  if (entry.family === 'heavy_trailer' && entry.heavy?.kind === 'tractor') {
    const h = entry.heavy;
    const hoodLen = (halfL * 2) * (h.hoodFrac ?? 0.44);
    const noseX = halfL - fc - 1.0;
    const x1 = noseX - hoodLen;
    const hw = h.isNarrowBonnet ? halfW * 0.34 : halfW * 0.42;
    return {
      zone: 'front',
      bayX1: x1 + 0.6,
      bayX2: noseX - 0.8,
      bayHalfW: Math.max(2.6, hw - 0.4),
      hoodX1: x1,
      hoodX2: noseX,
      hoodHalfW: hw,
      hingeSide: 'rear',
      isTransparentCover: false,
      isNarrowTractorBonnet: !!h.isNarrowBonnet,
      isTruckHood: false,
      isCabOver: false,
    };
  }

  return EMPTY_BAY;
}

/**
 * Pure optics mount computation (single source of truth shared between
 * `vehicleMasterRegistry.ts` and the integrated lamp renderers).
 */
export function computeNewVehicleOpticsMountsPure(entry: NewVehicleEntry): VehicleOpticsMounts {
  if (entry.meta.opticsOverride) return entry.meta.opticsOverride;
  const L = entry.meta.length;
  const W = entry.meta.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  if (entry.family === 'moto' && entry.moto) {
    const isSidecar = entry.moto.kind === 'sidecar';
    return {
      headlightLeft: { xFrac: 0.44, yFrac: isSidecar ? -0.18 : 0 },
      headlightRight: { xFrac: 0.44, yFrac: isSidecar ? 0.28 : 0 },
      taillightLeft: { xFrac: -0.45, yFrac: isSidecar ? -0.18 : 0 },
      taillightRight: { xFrac: -0.45, yFrac: isSidecar ? 0.28 : 0 },
    };
  }

  const p = entry.passenger;
  const c = entry.commercial;
  const h = entry.heavy;

  const hlInset = p?.headlightInset ?? c?.headlightInset ?? 1.7;
  const hlYFrac = p?.headlightYFrac ?? c?.headlightYFrac ?? 0.68;
  const tlInset = p?.taillightInset ?? c?.taillightInset ?? 1.4;
  const tlYFrac = p?.taillightYFrac ?? c?.taillightYFrac ?? 0.72;

  let hlXFrac = (halfL - hlInset) / L;
  let tlXFrac = (-halfL + tlInset) / L;
  let yHL = (halfW * hlYFrac) / W;
  let yTL = (halfW * tlYFrac) / W;

  if (h?.kind === 'tractor') {
    hlXFrac = 0.42;
    yHL = 0.20;
    tlXFrac = -0.38;
    yTL = 0.36;
  } else if (h?.kind.startsWith('trailer_')) {
    hlXFrac = 0.46;
    yHL = 0.42;
    tlXFrac = -0.47;
    yTL = 0.38;
  } else if (h?.kind === 'paver' || h?.kind.startsWith('roller_') || h?.kind.startsWith('excavator_')) {
    hlXFrac = 0.36;
    yHL = 0.30;
    tlXFrac = -0.42;
    yTL = 0.34;
  }

  const hasFog = !!(p?.hasFogLights || c?.hasFogLights);
  const hasChmsl = !!(p?.hasChmsl);

  return {
    headlightLeft: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number((-yHL).toFixed(3)) },
    headlightRight: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number(yHL.toFixed(3)) },
    taillightLeft: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number((-yTL).toFixed(3)) },
    taillightRight: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number(yTL.toFixed(3)) },
    ...(hasFog
      ? {
          fogLightLeft: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((-yHL * 0.85).toFixed(3)) },
          fogLightRight: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((yHL * 0.85).toFixed(3)) },
        }
      : {}),
    ...(hasChmsl
      ? {
          thirdBrakeLight: {
            enabled: true,
            xFrac: p?.bodyClass === 'sedan' || p?.bodyClass === 'coupe' || p?.bodyClass === 'muscle' ? -0.26 : -0.36,
            yFrac: 0,
            width: Math.min(5.2, W * 0.24),
            height: 0.9,
            type: p?.rearLamp === 'full_lightbar' ? 'oled_bar' : 'led_strip',
          },
        }
      : {}),
  };
}

function buildHeadlightConfig(bulbType: HeadlightBulbType, colorTemp: string): VehicleHeadlightConfig {
  switch (bulbType) {
    case 'vintage_sealed_beam':
      return { bulbType, riseTime: 0.28, decayTime: 0.36, colorTemp, hasIgnitionFlicker: true };
    case 'halogen_standard':
      return { bulbType, riseTime: 0.18, decayTime: 0.26, colorTemp, hasIgnitionFlicker: false };
    case 'hid_xenon':
      return { bulbType, riseTime: 0.42, decayTime: 0.12, colorTemp, hasIgnitionFlicker: true };
    case 'led_matrix':
      return { bulbType, riseTime: 0.04, decayTime: 0.06, colorTemp, hasIgnitionFlicker: false };
  }
}

function normalizeTurnSound(raw: string): TurnSignalSoundType {
  switch (raw) {
    case 'bimetal_relay':
    case 'heavy_truck_relay':
      return 'bimetal_relay';
    case 'bcm_relay':
      return 'bcm_relay';
    case 'modern_soft_tick':
    case 'electronic_click':
      return 'electronic_click';
    case 'digital_chime':
    case 'luxury_acoustic':
      return 'luxury_acoustic';
    default:
      return 'bcm_relay';
  }
}

function normalizeRepeaterStyle(
  raw: string | undefined,
  turnType: TurnSignalType,
  hasMirror: boolean
): VehicleTurnSignalConfig['repeaterStyle'] {
  if (raw === 'fender_round') return 'fender_round';
  if (raw === 'fender_rect' || raw === 'side_marker') return 'fender_rect';
  if (raw === 'mirror_led' || raw === 'mirror_led_static' || raw === 'mirror_led_dynamic' || hasMirror) {
    return turnType === 'dynamic_sequential_led' ? 'mirror_led_dynamic' : 'mirror_led_static';
  }
  return turnType === 'incandescent_classic' ? 'fender_round' : 'fender_rect';
}

function buildTurnSignalConfig(entry: NewVehicleEntry): VehicleTurnSignalConfig {
  const m = entry.meta;
  const isSeq = m.turnType === 'dynamic_sequential_led';
  const hasMirror = !!m.hasMirrorRepeaters;
  const hasFender = !!m.hasFenderRepeaters;
  const freq =
    m.turnType === 'incandescent_classic'
      ? 1.42
      : m.turnType === 'incandescent_modern'
        ? 1.52
        : 1.58;
  return {
    type: m.turnType,
    baseFrequency: freq,
    dutyCycle: m.turnType === 'led_crisp' ? 0.48 : 0.5,
    sweepDuration: isSeq ? 0.28 : 0,
    hasSideMirrorRepeaters: hasMirror,
    hasFenderRepeaters: hasFender,
    repeaterStyle: normalizeRepeaterStyle(m.repeaterStyle, m.turnType, hasMirror),
    soundType: normalizeTurnSound(m.turnSound),
  };
}

function buildChassisAnatomy(entry: NewVehicleEntry): VehicleChassisAnatomy {
  const m = entry.meta;
  const wbFrac = Math.min(0.84, Math.max(0.45, m.wheelBase / Math.max(1, m.length)));
  if (entry.family === 'moto' && entry.moto) {
    return {
      xNose: 0.48,
      xTail: -0.48,
      xFrontAxle: wbFrac * 0.5,
      xRearAxle: -wbFrac * 0.5,
      xEngine: 0,
      xCore: -0.05,
      specialPreset: entry.moto.kind === 'sidecar' ? 'moto_sidecar' : 'motorcycle',
    };
  }
  if (entry.family === 'heavy_trailer' && entry.heavy) {
    const k = entry.heavy.kind;
    if (k.startsWith('trailer_semi_')) {
      return {
        xNose: 0.5,
        xTail: -0.5,
        xRearAxle: -0.28,
        frameRatio: 0.85,
        specialPreset: 'semi_trailer',
      };
    }
    if (k.startsWith('trailer_')) {
      return {
        xNose: 0.5,
        xTail: -0.5,
        xFrontAxle: k === 'trailer_vacuum' ? 0 : 0.24,
        xRearAxle: k === 'trailer_vacuum' ? 0 : -0.24,
        frameRatio: 0.82,
        specialPreset: 'trailer',
      };
    }
    if (k === 'tractor') {
      const hf = entry.heavy.hoodFrac ?? 0.44;
      return {
        xNose: 0.48,
        xCowl: 0.48 - hf,
        xA: 0.48 - hf - 0.04,
        xB: -0.14,
        xC: -0.32,
        xRearHeader: -0.36,
        xTail: -0.46,
        xFrontAxle: 0.34,
        xRearAxle: -0.24,
        xEngine: 0.26,
        xCore: -0.12,
      };
    }
    return {
      xNose: 0.48,
      xTail: -0.48,
      xFrontAxle: 0.30,
      xRearAxle: -0.28,
      xEngine: -0.12,
      xCore: 0.04,
    };
  }
  if (entry.family === 'commercial' && entry.commercial) {
    const c = entry.commercial;
    const isHooded = c.isTruckHood && !c.isCabOver;
    return {
      xNose: 0.5,
      xCowl: isHooded ? Math.min(0.46, c.cabRearFrac + 0.14) : 0.44,
      xA: 0.42,
      xB: c.cabRearFrac,
      xC: Math.max(-0.42, c.cabRearFrac - 0.15),
      xRearHeader: -0.46,
      xTail: -0.5,
      xFrontAxle: c.frontAxleFrac,
      xRearAxle: c.rearAxleFrac,
      xEngine: c.bayZone === 'rear' ? -0.34 : isHooded ? 0.35 : 0.28,
      xCore: 0,
      frameRatio:
        c.kind === 'delivery_truck' ||
        c.kind === 'flatbed_truck' ||
        c.kind === 'dump_truck' ||
        c.kind === 'water_truck' ||
        c.kind === 'semi_tractor'
          ? 0.72
          : undefined,
    };
  }
  const p = entry.passenger!;
  return {
    xNose: 0.5,
    xCowl: Number((p.wsFrontFrac * 0.5).toFixed(3)),
    xA: Number((p.wsRearFrac * 0.5).toFixed(3)),
    xB: Number((((p.wsRearFrac + p.roofRearFrac) * 0.5) * 0.5).toFixed(3)),
    xC: Number((p.roofRearFrac * 0.5).toFixed(3)),
    xRearHeader: Number((p.rearGlassFrac * 0.5).toFixed(3)),
    xTail: -0.5,
    xFrontAxle: Number((wbFrac * 0.5).toFixed(3)),
    xRearAxle: Number((-wbFrac * 0.5).toFixed(3)),
    xEngine: p.rearEngine ? -0.28 : p.midEngine ? -0.14 : 0.26,
    xCore: -0.02,
  };
}

function mapStoredLiquid(raw: NonNullable<NewVehicleEntry['meta']['fluidTankType']>): StoredLiquidType {
  switch (raw) {
    case 'fuel':
      return 'fuel_ai95';
    case 'diesel':
      return 'diesel';
    case 'oil':
      return 'oil';
    case 'coolant':
      return 'coolant';
    case 'water':
    case 'milk':
    default:
      return 'water';
  }
}

function buildFluidTank(entry: NewVehicleEntry): FluidStorageTank | undefined {
  const m = entry.meta;
  if (!m.fluidTankCapacityL || !m.fluidTankType) return undefined;
  const liquidType = mapStoredLiquid(m.fluidTankType);
  const isVacuum = entry.heavy?.kind === 'trailer_vacuum';
  const isHermetic = liquidType !== 'water' && !isVacuum;
  return {
    capacity: m.fluidTankCapacityL,
    currentVolume: m.fluidTankCapacityL,
    currentAmount: m.fluidTankCapacityL,
    liquidType,
    isHermetic,
    hasWaterHose: liquidType === 'water' || isVacuum,
    isVacuumTank: isVacuum,
  };
}

function buildMasterConfig(entry: NewVehicleEntry): MasterVehicleConfig {
  const m = entry.meta;
  const isTrailer = isNewTrailerVehicle(m.type);
  const isMoto = entry.family === 'moto';
  const isTractor = isNewTractorVehicle(m.type);
  const isRoad = isNewRoadMachineryVehicle(m.type);
  const defaultPanels = !(isTrailer || isMoto || isRoad);
  const fluidTank = buildFluidTank(entry);

  return {
    id: `cat_${m.id}`,
    type: m.type as CarType,
    name: m.name,
    nameRu: m.nameRu,
    brand: m.brand,
    category: m.category,
    classType: m.classType,
    year: m.year,
    descriptionRu: m.descriptionRu,
    priceRub: m.priceRub,
    width: m.width,
    length: m.length,
    wheelBase: m.wheelBase,
    mass: m.mass,
    maxSpeed: m.maxSpeed,
    reverseMaxSpeed: m.reverseMaxSpeed,
    acceleration: m.acceleration,
    brakingForce: m.brakingForce,
    friction: m.friction,
    turnSpeed: m.turnSpeed,
    maxSteerAngle: m.maxSteerAngle,
    minSteerAngle: m.minSteerAngle,
    grip: m.grip,
    driftGrip: m.driftGrip,
    topSpeedKmh: m.maxSpeed,
    powerHp: m.powerHp,
    accelSec: m.accelSec,
    displacementL: m.displacementL,
    engineSpec: m.engineSpec,
    driveType: m.driveType,
    transmission: m.transmission,
    gearRatios: m.gearRatios,
    finalDriveRatio: m.finalDriveRatio,
    hasTransferCase: m.hasTransferCase,
    powertrainCategory: m.powertrainCategory,
    fuelType: m.fuelType,
    fuelTypeLabel: m.fuelTypeLabel,
    tankCapacity: m.tankCapacity,
    lpgCapacity: m.lpgCapacity,
    fuelCapOffset: m.fuelCapOffset,
    diffCapabilities: m.diffCapabilities,
    headlightConfig: buildHeadlightConfig(m.bulbType, m.colorTemp),
    turnSignalConfig: buildTurnSignalConfig(entry),
    hasRoadTrainLights: !!(m.hasRoadTrainLights || entry.commercial?.hasRoadTrainLights || entry.heavy?.hasRoadTrainLights),
    bodyPanels: {
      hasHood: m.hasHood ?? (defaultPanels || isTractor),
      hasFrontBumper: m.hasFrontBumper ?? (defaultPanels && !isTractor),
      hasRearBumper: m.hasRearBumper ?? (defaultPanels && !isTractor),
      hasFenders: m.hasFenders ?? defaultPanels,
      hasDoors: m.hasDoors ?? (defaultPanels || isTractor),
      hasTrunk: m.hasTrunk ?? (entry.family === 'passenger'),
      ...(m.isTractorBonnet ? { isTractorBonnet: true } : {}),
      ...(m.isTractorDoors ? { isTractorDoors: true } : {}),
    },
    keyTier: m.keyTier,
    requiredKeyType: null,
    availableColors: m.availableColors,
    ...(fluidTank ? { fluidTank } : {}),
    ...(m.drawbarLength !== undefined ? { drawbarLength: m.drawbarLength } : {}),
    ...(m.couplerOffset !== undefined ? { couplerOffset: m.couplerOffset } : {}),
    ...(m.hitchOffset !== undefined ? { hitchOffset: m.hitchOffset } : {}),
    chassisAnatomy: buildChassisAnatomy(entry),
    opticsMounts: computeNewVehicleOpticsMountsPure(entry),
  };
}

export const NEW_FICTIONAL_VEHICLE_CONFIGS: Record<string, MasterVehicleConfig> = Object.fromEntries(
  ALL_NEW_FICTIONAL_VEHICLES.map((entry) => [entry.meta.type, buildMasterConfig(entry)])
);

export const NEW_FICTIONAL_CAR_TYPES: readonly string[] = ALL_NEW_FICTIONAL_VEHICLES.map((e) => e.meta.type);
