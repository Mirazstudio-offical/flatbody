/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { BulbId, FuseId, HeadlightMode, Vehicle, VehicleElectrics } from './types';
import { getMasterVehicleConfig } from './vehicleMasterRegistry';
import { cornerShortProbability, hasLiveBattery, rollCrushIncrement } from './crashIgnition';

export const BULB_TO_FUSE: Record<BulbId, FuseId> = {
  headLowL: 'headLow',
  headLowR: 'headLow',
  headHighL: 'headHigh',
  headHighR: 'headHigh',
  posFL: 'position',
  posFR: 'position',
  posRL: 'position',
  posRR: 'position',
  frontFogL: 'frontFog',
  frontFogR: 'frontFog',
  rearFogL: 'rearFog',
  rearFogR: 'rearFog',
  brakeL: 'brake',
  brakeR: 'brake',
  brakeCenter: 'brake',
  reverseL: 'reverse',
  reverseR: 'reverse',
  turnFL: 'turnHazard',
  turnFR: 'turnHazard',
  turnRL: 'turnHazard',
  turnRR: 'turnHazard',
  markerRoof: 'aux',
};

export const BULB_LABELS_RU: Record<BulbId, string> = {
  headLowL: 'Ближний Л',
  headLowR: 'Ближний П',
  headHighL: 'Дальний Л',
  headHighR: 'Дальний П',
  posFL: 'Габарит ПЛ',
  posFR: 'Габарит ПП',
  posRL: 'Габарит ЗЛ',
  posRR: 'Габарит ЗП',
  frontFogL: 'ПТФ ПЛ',
  frontFogR: 'ПТФ ПП',
  rearFogL: 'Задн. ПТФ Л',
  rearFogR: 'Задн. ПТФ П',
  brakeL: 'Стоп Л',
  brakeR: 'Стоп П',
  brakeCenter: 'Доп. стоп',
  reverseL: 'З. ход Л',
  reverseR: 'З. ход П',
  turnFL: 'Поворот ПЛ',
  turnFR: 'Поворот ПП',
  turnRL: 'Поворот ЗЛ',
  turnRR: 'Поворот ЗП',
  markerRoof: 'Автопоезд',
};

export const FUSE_LABELS_RU: Record<FuseId, string> = {
  headLow: 'Ближний свет',
  headHigh: 'Дальний свет',
  position: 'Габариты',
  frontFog: 'ПТФ перед.',
  rearFog: 'ПТФ задн.',
  brake: 'Стоп-сигналы',
  reverse: 'Задний ход',
  turnHazard: 'Повороты / авар.',
  aux: 'Доп. огни / маяк',
};

export const ALL_FUSE_IDS: FuseId[] = [
  'headLow',
  'headHigh',
  'position',
  'frontFog',
  'rearFog',
  'brake',
  'reverse',
  'turnHazard',
  'aux',
];

export const ALL_BULB_IDS: BulbId[] = [
  'headLowL', 'headLowR',
  'headHighL', 'headHighR',
  'posFL', 'posFR', 'posRL', 'posRR',
  'frontFogL', 'frontFogR',
  'rearFogL', 'rearFogR',
  'brakeL', 'brakeR', 'brakeCenter',
  'reverseL', 'reverseR',
  'turnFL', 'turnFR', 'turnRL', 'turnRR',
  'markerRoof',
];

export const HEADLIGHT_MODE_CYCLE: readonly HeadlightMode[] = ['off', 'position', 'low', 'high'];

export function ensureVehicleElectrics(car: Vehicle): VehicleElectrics {
  if (!car.electrics) {
    car.electrics = { bulbs: {}, bulbHours: {}, fuses: {} };
  } else {
    if (!car.electrics.bulbs) car.electrics.bulbs = {};
    if (!car.electrics.bulbHours) car.electrics.bulbHours = {};
    if (!car.electrics.fuses) car.electrics.fuses = {};
  }
  return car.electrics;
}

export function isFuseBlown(car: Vehicle, fuse: FuseId): boolean {
  return Boolean(car.electrics?.fuses?.[fuse]);
}

function isHousingSmashedForBulb(car: Vehicle, bulb: BulbId): boolean {
  const dmg = car.damage;
  if (!dmg) return false;
  switch (bulb) {
    case 'headLowL':
    case 'headHighL':
    case 'posFL':
    case 'frontFogL':
    case 'turnFL':
      return Boolean(dmg.leftHeadlightBroken);
    case 'headLowR':
    case 'headHighR':
    case 'posFR':
    case 'frontFogR':
    case 'turnFR':
      return Boolean(dmg.rightHeadlightBroken);
    case 'posRL':
    case 'rearFogL':
    case 'brakeL':
    case 'reverseL':
    case 'turnRL':
      return Boolean(dmg.leftTaillightBroken);
    case 'posRR':
    case 'rearFogR':
    case 'brakeR':
    case 'reverseR':
    case 'turnRR':
      return Boolean(dmg.rightTaillightBroken);
    case 'brakeCenter':
    case 'markerRoof':
      return false;
  }
}

/** True if the individual bulb is burned out, its housing is shattered, or its circuit fuse is blown. */
export function isBulbOut(car: Vehicle, bulb: BulbId): boolean {
  if (isHousingSmashedForBulb(car, bulb)) return true;
  if (car.electrics?.bulbs?.[bulb]) return true;
  if (isFuseBlown(car, BULB_TO_FUSE[bulb])) return true;
  return false;
}

/** True if the bulb itself failed (burned out), ignoring fuse/housing (for diagnostics & repair UI). */
export function isBulbBurnedOut(car: Vehicle, bulb: BulbId): boolean {
  return Boolean(car.electrics?.bulbs?.[bulb]);
}

/** True when at least one main headlamp (low/high beam) is intact on that side and mode. */
export function isHeadlampSideOut(car: Vehicle, side: 'left' | 'right', highBeam: boolean): boolean {
  if (highBeam) {
    return isBulbOut(car, side === 'left' ? 'headHighL' : 'headHighR');
  }
  return isBulbOut(car, side === 'left' ? 'headLowL' : 'headLowR');
}

/** True when the turn-signal relay should hyperflash on the given side (burned or broken bulb, not blown fuse). */
export function isTurnSignalSideFaulty(car: Vehicle, side: 'left' | 'right'): boolean {
  if (isFuseBlown(car, 'turnHazard')) return false;
  const frontBulb: BulbId = side === 'left' ? 'turnFL' : 'turnFR';
  const rearBulb: BulbId = side === 'left' ? 'turnRL' : 'turnRR';
  return isHousingSmashedForBulb(car, frontBulb)
    || isHousingSmashedForBulb(car, rearBulb)
    || isBulbBurnedOut(car, frontBulb)
    || isBulbBurnedOut(car, rearBulb);
}

/** True when flash-to-pass or high-beam switch is active. */
export function isEffectiveHighBeam(car: Vehicle): boolean {
  return Boolean(car.highBeamFlash || (car.headlightsOn && car.headlightMode === 'high'));
}

/** True when either headlight mode (low/high) or flash-to-pass requests the main headlamps ON. */
export function isMainHeadlightRequested(car: Vehicle): boolean {
  return Boolean(car.highBeamFlash || (car.headlightsOn && (car.headlightMode === 'low' || car.headlightMode === 'high')));
}

/** Applies a headlight mode consistently to both headlightMode and legacy boolean flags. */
export function applyHeadlightMode(car: Vehicle, mode: HeadlightMode): void {
  car.headlightMode = mode;
  car.headlightsOn = mode === 'low' || mode === 'high';
  car.positionLightsOn = mode === 'position' || mode === 'low' || mode === 'high';
}

export function getNextHeadlightMode(mode: HeadlightMode | undefined): HeadlightMode {
  const cur: HeadlightMode = mode === 'position' || mode === 'low' || mode === 'high' ? mode : 'off';
  const idx = HEADLIGHT_MODE_CYCLE.indexOf(cur);
  return HEADLIGHT_MODE_CYCLE[(idx + 1) % HEADLIGHT_MODE_CYCLE.length];
}

/** Returns count of individually burned bulbs and blown fuses (excluding smashed housings). */
export function getElectricsFaultCounts(car: Vehicle): { burnedBulbs: number; blownFuses: number; total: number } {
  const el = car.electrics;
  if (!el) return { burnedBulbs: 0, blownFuses: 0, total: 0 };
  let burnedBulbs = 0;
  for (const k of ALL_BULB_IDS) {
    if (el.bulbs[k]) burnedBulbs++;
  }
  let blownFuses = 0;
  for (const k of ALL_FUSE_IDS) {
    if (el.fuses[k]) blownFuses++;
  }
  return { burnedBulbs, blownFuses, total: burnedBulbs + blownFuses };
}

export function getListOfElectricsFaults(car: Vehicle): { bulbs: BulbId[]; fuses: FuseId[] } {
  const el = car.electrics;
  if (!el) return { bulbs: [], fuses: [] };
  const bulbs = ALL_BULB_IDS.filter((k) => Boolean(el.bulbs[k]));
  const fuses = ALL_FUSE_IDS.filter((k) => Boolean(el.fuses[k]));
  return { bulbs, fuses };
}

export function replaceBulb(car: Vehicle, bulb: BulbId): void {
  const el = ensureVehicleElectrics(car);
  el.bulbs[bulb] = false;
  el.bulbHours[bulb] = 0;
}

export function replaceFuse(car: Vehicle, fuse: FuseId): void {
  const el = ensureVehicleElectrics(car);
  el.fuses[fuse] = false;
}

export function repairAllElectrics(car: Vehicle): void {
  if (!car.electrics) return;
  car.electrics.bulbs = {};
  car.electrics.bulbHours = {};
  car.electrics.fuses = {};
  car.electrics.voltageSpikeTimer = 0;
  car.electrics.voltageSpikeVolts = undefined;
}

/** Expected bulb lifetime in game-hours before burnout risk ramps sharply. */
function getBulbRatedHours(car: Vehicle, bulb: BulbId): number {
  const cfg = getMasterVehicleConfig(car.type);
  const bulbType = cfg?.headlightConfig?.bulbType || 'halogen_standard';
  if (bulbType === 'led_matrix') return 220;
  if (bulbType === 'hid_xenon') return bulb.startsWith('head') ? 95 : 140;
  if (bulbType === 'vintage_sealed_beam') return bulb.startsWith('head') ? 26 : 38;
  return bulb.startsWith('head') ? 45 : 60;
}

/**
 * Steps electrical wear, voltage spikes from weak/damaged alternators, and rare age/overvoltage
 * bulb burnouts & fuse trips. Safe to call every physics tick.
 */
export function stepVehicleElectrics(
  car: Vehicle,
  dt: number,
  options: {
    engineRunning: boolean;
    hasCircuit: boolean;
    reverseActive: boolean;
    turnPhaseOn: boolean;
  }
): { burned?: BulbId; blownFuse?: FuseId } {
  if (!options.hasCircuit || dt <= 0) return {};
  const isTrailer = car.type.startsWith('trailer_') || Boolean(car.isTrailer);
  if (isTrailer) return {};

  const eng = car.engineState;
  const el = ensureVehicleElectrics(car);

  // Voltage spike simulation: worn/damaged engine or weak alternator regulator can produce transient surges (15.5-17.8V)
  if ((el.voltageSpikeTimer || 0) > 0) {
    el.voltageSpikeTimer = Math.max(0, (el.voltageSpikeTimer || 0) - dt);
    if (el.voltageSpikeTimer <= 0) el.voltageSpikeVolts = undefined;
  } else if (options.engineRunning && eng && eng.alternatorWorking !== false && (eng.engineRPM || 0) > 1800) {
    const health = eng.engineHealth ?? 100;
    const altCrush = (car.damage?.frontCrumple ?? 0) > 2.5 ? 0.25 : 0;
    const isOld = car.type.includes('classic') || car.type.includes('retro') || car.type.includes('old') || car.type === 'sedan_samara' || car.type === 'hatch_samara';
    const instability = (health < 65 ? (65 - health) / 65 : 0) + (isOld ? 0.18 : 0) + altCrush;
    if (instability > 0.05 && Math.random() < instability * 0.0045 * dt) {
      el.voltageSpikeTimer = 0.6 + Math.random() * 1.4;
      el.voltageSpikeVolts = 15.6 + Math.random() * 2.2;
    }
  }

  const spikeVolts = el.voltageSpikeVolts ?? 0;
  const inSpike = spikeVolts > 15.2;

  // Determine which bulbs are currently energized
  const activeBulbs: BulbId[] = [];
  const mainHigh = isEffectiveHighBeam(car);
  const mainLow = isMainHeadlightRequested(car) && !mainHigh;
  const posOn = Boolean(car.positionLightsOn || mainLow || mainHigh);

  if (mainLow) {
    activeBulbs.push('headLowL', 'headLowR');
  }
  if (mainHigh) {
    activeBulbs.push('headHighL', 'headHighR');
  }
  if (posOn) {
    activeBulbs.push('posFL', 'posFR', 'posRL', 'posRR');
  }
  if (car.frontFogLightsOn) {
    activeBulbs.push('frontFogL', 'frontFogR');
  }
  if (car.rearFogLightsOn && posOn) {
    activeBulbs.push('rearFogL', 'rearFogR');
  }
  if (car.brakeLightsOn) {
    activeBulbs.push('brakeL', 'brakeR', 'brakeCenter');
  }
  if (options.reverseActive) {
    activeBulbs.push('reverseL', 'reverseR');
  }
  if (options.turnPhaseOn && car.turnSignal !== 'none') {
    if (car.turnSignal === 'left' || car.turnSignal === 'hazard') {
      activeBulbs.push('turnFL', 'turnRL');
    }
    if (car.turnSignal === 'right' || car.turnSignal === 'hazard') {
      activeBulbs.push('turnFR', 'turnRR');
    }
  }
  if (car.roadTrainLightsOn) {
    activeBulbs.push('markerRoof');
  }

  const dtHours = dt / 3600;
  // Accelerated slightly under voltage spikes so surges genuinely threaten filaments
  const spikeFactor = inSpike ? 1 + (spikeVolts - 14.8) * 18 : 1;

  for (let i = 0; i < activeBulbs.length; i++) {
    const bulb = activeBulbs[i];
    if (isBulbOut(car, bulb)) continue;
    const prevHours = el.bulbHours[bulb] ?? 0;
    const nextHours = prevHours + dtHours * (inSpike ? 4 : 1);
    el.bulbHours[bulb] = nextHours;

    const rated = getBulbRatedHours(car, bulb);
    const ageRatio = nextHours / rated;
    let burnProbPerSec = 0;

    // Very rare spontaneous burnout when past 75% rated life, ramping steeply above 100%
    if (ageRatio > 0.75) {
      burnProbPerSec += Math.pow(ageRatio - 0.75, 2) * 0.0022;
    }
    // Overvoltage spike hazard (much worse on filament lamps)
    if (inSpike) {
      const cfg = getMasterVehicleConfig(car.type);
      const isLed = cfg?.headlightConfig?.bulbType === 'led_matrix';
      burnProbPerSec += (isLed ? 0.004 : 0.018) * spikeFactor * 0.05;
    }

    if (burnProbPerSec > 0 && Math.random() < burnProbPerSec * dt) {
      el.bulbs[bulb] = true;
      return { burned: bulb };
    }
  }

  // Severe sustained voltage spike can trip one fuse on an active high-load circuit
  if (inSpike && spikeVolts > 16.9 && Math.random() < 0.012 * dt) {
    const candidates: FuseId[] = [];
    if (mainLow && !isFuseBlown(car, 'headLow')) candidates.push('headLow');
    if (mainHigh && !isFuseBlown(car, 'headHigh')) candidates.push('headHigh');
    if (car.frontFogLightsOn && !isFuseBlown(car, 'frontFog')) candidates.push('frontFog');
    if (posOn && !isFuseBlown(car, 'position')) candidates.push('position');
    if (car.turnSignal !== 'none' && !isFuseBlown(car, 'turnHazard')) candidates.push('turnHazard');
    if (candidates.length > 0) {
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];
      el.fuses[chosen] = true;
      return { blownFuse: chosen };
    }
  }

  return {};
}

/**
 * Called during corner impact damage so moderate collisions can knock out individual bulbs
 * (low beam, high beam, turn signal, brake, reverse) or short/blow a fuse before shattering the housing.
 */
export function applyImpactBulbDamage(
  car: Vehicle,
  side: 'FL' | 'FR' | 'RL' | 'RR',
  crush: number,
  previousCrush: number
): void {
  if (crush < 0.08) return;
  const el = ensureVehicleElectrics(car);

  const pool: BulbId[] =
    side === 'FL' ? ['headLowL', 'headHighL', 'turnFL', 'posFL', 'frontFogL']
      : side === 'FR' ? ['headLowR', 'headHighR', 'turnFR', 'posFR', 'frontFogR']
      : side === 'RL' ? ['brakeL', 'turnRL', 'reverseL', 'posRL', 'rearFogL']
      : ['brakeR', 'turnRR', 'reverseR', 'posRR', 'rearFogR'];

  // Deterministic-ish selection seeded by vehicle id + side so each crush step reliably knocks bulbs progressively
  const alive = pool.filter((b) => !el.bulbs[b]);
  if (alive.length > 0 && crush >= 0.11) {
    const targetCount = crush >= 0.17 ? 2 : 1;
    const alreadyBroken = pool.length - alive.length;
    if (alreadyBroken < targetCount) {
      const idx = Math.floor(Math.random() * alive.length);
      el.bulbs[alive[idx]] = true;
    }
  }

  // Hard corner impact on an energized circuit can short and blow its fuse
  if (hasLiveBattery(car) && rollCrushIncrement(previousCrush, crush, cornerShortProbability)) {
    const mainHigh = isEffectiveHighBeam(car);
    const mainLow = isMainHeadlightRequested(car) && !mainHigh;
    const posOn = Boolean(car.positionLightsOn || mainLow || mainHigh);
    const energized: FuseId[] = [];
    if (side === 'FL' || side === 'FR') {
      if (mainLow) energized.push('headLow');
      if (mainHigh) energized.push('headHigh');
      if (car.frontFogLightsOn) energized.push('frontFog');
    } else {
      if (car.brakeLightsOn) energized.push('brake');
      if (car.isReversing) energized.push('reverse');
      if (car.rearFogLightsOn && posOn) energized.push('rearFog');
    }
    if (car.turnSignal !== 'none') energized.push('turnHazard');
    if (posOn) energized.push('position');
    const liveFuses = energized.filter((f) => !el.fuses[f]);
    if (liveFuses.length > 0) {
      el.fuses[liveFuses[Math.floor(Math.random() * liveFuses.length)]] = true;
    }
  }
}

/**
 * Returns total electrical current draw (in battery charge % per second) for all lighting consumers.
 * Used when the alternator is off or dead.
 */
export function getLightingBatteryDrainRate(
  car: Vehicle,
  options: { reverseActive: boolean; turnPhaseOn: boolean; hasTrailerConnected: boolean }
): number {
  let drain = 0;

  const highOn = isEffectiveHighBeam(car);
  const lowOn = isMainHeadlightRequested(car) && !highOn;
  const posOn = Boolean(car.positionLightsOn || lowOn || highOn);

  // Main headlamps (scaled by intact bulb count)
  if (highOn && !isFuseBlown(car, 'headHigh')) {
    const intact = (isBulbOut(car, 'headHighL') ? 0 : 1) + (isBulbOut(car, 'headHighR') ? 0 : 1);
    drain += intact * 0.052;
  } else if (lowOn && !isFuseBlown(car, 'headLow')) {
    const intact = (isBulbOut(car, 'headLowL') ? 0 : 1) + (isBulbOut(car, 'headLowR') ? 0 : 1);
    drain += intact * 0.038;
  }

  // Position / marker lights
  if (posOn && !isFuseBlown(car, 'position')) {
    const intact =
      (isBulbOut(car, 'posFL') ? 0 : 1) +
      (isBulbOut(car, 'posFR') ? 0 : 1) +
      (isBulbOut(car, 'posRL') ? 0 : 1) +
      (isBulbOut(car, 'posRR') ? 0 : 1);
    drain += intact * 0.005;
  }

  // Front fog lamps
  if (car.frontFogLightsOn && !isFuseBlown(car, 'frontFog')) {
    const intact = (isBulbOut(car, 'frontFogL') ? 0 : 1) + (isBulbOut(car, 'frontFogR') ? 0 : 1);
    drain += intact * 0.03;
  }

  // Rear fog lamps
  if (car.rearFogLightsOn && posOn && !isFuseBlown(car, 'rearFog')) {
    const intact = (isBulbOut(car, 'rearFogL') ? 0 : 1) + (isBulbOut(car, 'rearFogR') ? 0 : 1);
    drain += intact * 0.011;
  }

  // Brake lights
  if (car.brakeLightsOn && !isFuseBlown(car, 'brake')) {
    const intact =
      (isBulbOut(car, 'brakeL') ? 0 : 1) +
      (isBulbOut(car, 'brakeR') ? 0 : 1) +
      (isBulbOut(car, 'brakeCenter') ? 0 : 0.5);
    drain += intact * 0.013;
  }

  // Reverse lamps
  if (options.reverseActive && !isFuseBlown(car, 'reverse')) {
    const intact = (isBulbOut(car, 'reverseL') ? 0 : 1) + (isBulbOut(car, 'reverseR') ? 0 : 1);
    drain += intact * 0.011;
  }

  // Turn signals / hazard (draw pulses while flash phase is active)
  if (car.turnSignal !== 'none' && options.turnPhaseOn && !isFuseBlown(car, 'turnHazard')) {
    let intact = 0;
    if (car.turnSignal === 'left' || car.turnSignal === 'hazard') {
      if (!isBulbOut(car, 'turnFL')) intact++;
      if (!isBulbOut(car, 'turnRL')) intact++;
    }
    if (car.turnSignal === 'right' || car.turnSignal === 'hazard') {
      if (!isBulbOut(car, 'turnFR')) intact++;
      if (!isBulbOut(car, 'turnRR')) intact++;
    }
    drain += intact * 0.013;
  }

  // Aux lighting: road train markers, siren lightbar, excavator work lights
  if (car.roadTrainLightsOn && !isFuseBlown(car, 'aux') && !isBulbOut(car, 'markerRoof')) {
    drain += 0.012;
  }
  if (car.sirenOn && !isFuseBlown(car, 'aux')) {
    drain += 0.07;
  }
  if (car.exWorkLightOn && !isFuseBlown(car, 'aux')) {
    drain += 0.08;
  }

  // Connected trailer load
  if (options.hasTrailerConnected) {
    if (posOn) drain += 0.012;
    if (car.brakeLightsOn) drain += 0.016;
    if (car.turnSignal !== 'none' && options.turnPhaseOn) {
      drain += car.turnSignal === 'hazard' ? 0.02 : 0.01;
    }
  }

  return drain;
}
