/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Deterministic Physical Acoustic Profiles
 * Gives every individual vehicle, horn, engine, door, and gearbox its own
 * physically motivated acoustic signature (zero identical generic sounds).
 */

export type HornFamily =
  | 'disc_single'
  | 'disc_dual'
  | 'snail_premium'
  | 'sport_twin'
  | 'air_truck'
  | 'air_bus'
  | 'air_emergency'
  | 'tractor_horn'
  | 'moto_horn';

export interface VehicleHornProfile {
  family: HornFamily;
  /** Horn fundamental frequencies in Hz (1..3 harmonic diaphragms / air trumpets) */
  freqsHz: number[];
  /** Relative amplitude weights matching freqsHz */
  weights: number[];
  /** Waveform basis */
  wave: OscillatorType;
  /** Resonator bandpass center Hz & Q for horn bell / disc housing */
  bodyHz: number;
  bodyQ: number;
  /** Output lowpass ceiling Hz */
  lowpassHz: number;
  /** Saturation drive (1.0 = clean, >1.8 = brassy/buzzy horn distortion) */
  drive: number;
  /** Physical onset time in seconds (electromagnetic ~0.014s, air valve ~0.055s) */
  attackSec: number;
  /** Physical release time in seconds (electromagnetic ~0.032s, air bleed ~0.11s) */
  releaseSec: number;
  /** Pitch bend ratio on air-pressure build (e.g. 0.94 -> 1.0 for air horns) */
  startPitchRatio: number;
  /** Pitch drop ratio on pressure bleed-off */
  endPitchRatio: number;
  /** Slight diaphragm instability / vibrato depth in Hz */
  jitterHz: number;
  /** Base loudness multiplier */
  volume: number;
  /** Whether a pneumatic air valve hiss precedes/trails the horn */
  airHiss: boolean;
  /** Subtle electromagnetic relay click on button press */
  relayClick: boolean;
}

export type TransmissionAudioKind =
  | 'MT'
  | 'AT'
  | 'AMT'
  | 'DSG'
  | 'CVT'
  | 'HYDRO'
  | 'RANGE'
  | 'MOTO'
  | 'MOPED';

export interface GearShiftProfile {
  kind: TransmissionAudioKind;
  /** Release / pull-out-of-gate detent pitch Hz */
  releaseHz: number;
  /** Linkage rod / cable travel duration (s) */
  travelSec: number;
  /** Linkage slide bandpass Hz */
  linkageHz: number;
  /** Linkage weight/volume */
  linkageGain: number;
  /** Gate seat metallic resonance Hz */
  engageHz: number;
  /** Engagement resonance Q (higher = crisper gated/dog-box metal) */
  engageQ: number;
  /** Low chassis/mount thud Hz */
  thudHz: number;
  /** Low thud amplitude */
  thudGain: number;
  /** Whether a pneumatic air splitter hiss fires (truck range/divider) */
  airSplitter: boolean;
  /** Whether an electric actuator servo whine fires (AMT robot) */
  servoActuator: boolean;
  /** Whether a subtle dual-clutch exhaust pop can occur on high-RPM upshift (DSG) */
  dsgBurp: boolean;
  /** Whether heavy detent ratchet lock engages (AT selector / tractor lever) */
  heavyDetent: boolean;
  /** Whether linkage feels loose/metallic (retro / Lada / UAZ / tractor) */
  isLooseMetal: boolean;
  /** Base loudness multiplier */
  volume: number;
}

export interface DoorAudioProfile {
  /** Low cabin air-pressure thump Hz */
  thumpHz: number;
  /** Sheet metal panel ring Hz */
  metalHz: number;
  /** Metal ring decay sec */
  metalDecay: number;
  /** Latch click brightness Hz */
  latchHz: number;
  /** Relative metal tint (higher = lighter/older thin door like Lada) */
  tinFactor: number;
  /** Playback rate multiplier for recorded door base layer */
  rate: number;
  /** Overall door mass/heaviness 0.6..1.5 */
  mass: number;
}

export interface EngineFingerprint {
  /** Subtle per-vehicle pitch detune (0.94..1.06) */
  pitchScale: number;
  /** Cylinder firing order roughness (0..1, higher on diesel/boxer/V8/old engines) */
  roughness: number;
  /** Firing frequency multiplier relative to nominal RPM */
  cylinderMult: number;
  /** Sub-bass body resonance frequency multiplier */
  bodyScale: number;
  /** Exhaust tone brightness shift (0.75..1.3) */
  exhaustBright: number;
  /** Slow idle RPM flutter depth (0.01..0.06) */
  idleFlutter: number;
  /** Slow idle flutter rate Hz */
  idleFlutterHz: number;
  /** Typical turbo whistle base Hz */
  turboBaseHz: number;
  /** Typical cylinder count estimate */
  cylinders: number;
}

/** Deterministic FNV-1a 32-bit hash returning [0, 1) */
export function hashSeed(key: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}

/** Returns deterministic signed value in [-1, 1] */
export function hashSigned(key: string, salt: string): number {
  return hashSeed(`${key}:${salt}`) * 2 - 1;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Resolves a completely individual, physically modeled horn for a vehicle.
 * Even two vehicles of the same carType get subtly distinct tuning, wear, and timbre.
 */
export function getVehicleHornProfile(carType?: string, vehicleId?: string | number): VehicleHornProfile {
  const t = (carType || 'sedan').toLowerCase();
  const idKey = vehicleId !== undefined && vehicleId !== null ? String(vehicleId) : t;
  const detune = 1 + hashSigned(idKey, 'horn_detune') * 0.042; // ±4.2% unique pitch per vehicle
  const bright = hashSigned(idKey, 'horn_bright');
  const wear = hashSeed(idKey + ':horn_wear');
  const intervalPick = hashSeed(idKey + ':horn_int');

  // Heavy emergency vehicles (fire truck / rescue / heavy ambulance)
  if (t.includes('firetruck') || t.includes('fire_truck') || t.includes('fire')) {
    return {
      family: 'air_emergency',
      freqsHz: [196 * detune, 247 * detune, 294 * detune],
      weights: [0.55, 0.42, 0.25],
      wave: 'sawtooth',
      bodyHz: 680 + bright * 90,
      bodyQ: 1.4,
      lowpassHz: 2400 + bright * 250,
      drive: 2.3,
      attackSec: 0.052,
      releaseSec: 0.14,
      startPitchRatio: 0.93,
      endPitchRatio: 0.94,
      jitterHz: 1.2 + wear * 0.9,
      volume: 0.36,
      airHiss: true,
      relayClick: true,
    };
  }

  // Heavy trucks / semis / tankers / dump / crane / mixer / garbage / tow
  if (
    t.includes('truck') ||
    t.includes('semi') ||
    t.includes('tanker') ||
    t.includes('kamaz') ||
    t.includes('maz') ||
    t.includes('ural') ||
    t.includes('zil') ||
    t.includes('dump') ||
    t.includes('crane') ||
    t.includes('mixer') ||
    t.includes('garbage') ||
    t.includes('concrete') ||
    t.includes('cargo')
  ) {
    // Low F-A or D-F#-A dual/triple pneumatic truck horn
    const base = (intervalPick > 0.5 ? 162 : 185) * detune;
    const isTriple = intervalPick > 0.72;
    return {
      family: 'air_truck',
      freqsHz: isTriple ? [base, base * 1.25, base * 1.5] : [base, base * 1.255],
      weights: isTriple ? [0.58, 0.44, 0.28] : [0.62, 0.48],
      wave: 'sawtooth',
      bodyHz: 520 + bright * 110,
      bodyQ: 1.6,
      lowpassHz: 1950 + bright * 320,
      drive: 2.1 + wear * 0.4,
      attackSec: 0.062,
      releaseSec: 0.16,
      startPitchRatio: 0.92,
      endPitchRatio: 0.93,
      jitterHz: 0.9 + wear * 0.8,
      volume: 0.38,
      airHiss: true,
      relayClick: true,
    };
  }

  // Buses & trolleybuses
  if (t.includes('bus') || t.includes('trolley') || t.includes('coach') || t.includes('tram')) {
    const base = (198 + hashSigned(idKey, 'bus_b') * 14) * detune;
    return {
      family: 'air_bus',
      freqsHz: [base, base * 1.26],
      weights: [0.58, 0.46],
      wave: 'sawtooth',
      bodyHz: 620 + bright * 80,
      bodyQ: 1.35,
      lowpassHz: 1850 + bright * 250,
      drive: 1.85,
      attackSec: 0.048,
      releaseSec: 0.125,
      startPitchRatio: 0.94,
      endPitchRatio: 0.95,
      jitterHz: 0.8,
      volume: 0.34,
      airHiss: true,
      relayClick: true,
    };
  }

  // Tractors & heavy agricultural / road machinery
  if (
    t.includes('tractor') ||
    t.includes('excavat') ||
    t.includes('bulldoz') ||
    t.includes('loader') ||
    t.includes('grader') ||
    t.includes('roller') ||
    t.includes('combine')
  ) {
    const base = (288 + hashSigned(idKey, 'tr_b') * 22) * detune;
    return {
      family: 'tractor_horn',
      freqsHz: [base, base * 1.012],
      weights: [0.7, 0.28],
      wave: 'square',
      bodyHz: 760 + bright * 140,
      bodyQ: 1.9,
      lowpassHz: 2100 + bright * 300,
      drive: 2.5 + wear * 0.6,
      attackSec: 0.022,
      releaseSec: 0.048,
      startPitchRatio: 0.97,
      endPitchRatio: 0.96,
      jitterHz: 1.8 + wear * 1.6,
      volume: 0.3,
      airHiss: false,
      relayClick: true,
    };
  }

  // Motorcycles, scooters, mopeds, ATVs
  if (
    t.includes('moto') ||
    t.includes('bike') ||
    t.includes('scooter') ||
    t.includes('moped') ||
    t.includes('atv') ||
    t.includes('quad')
  ) {
    const base = (510 + hashSigned(idKey, 'moto_b') * 55) * detune;
    return {
      family: 'moto_horn',
      freqsHz: [base, base * 2.02],
      weights: [0.78, 0.2],
      wave: 'square',
      bodyHz: 1550 + bright * 280,
      bodyQ: 2.4,
      lowpassHz: 3600 + bright * 400,
      drive: 2.2,
      attackSec: 0.011,
      releaseSec: 0.028,
      startPitchRatio: 0.99,
      endPitchRatio: 0.985,
      jitterHz: 2.2 + wear * 1.5,
      volume: 0.22,
      airHiss: false,
      relayClick: false,
    };
  }

  // Sports cars, supercars, muscle, coupes
  if (
    t.includes('sport') ||
    t.includes('super') ||
    t.includes('hyper') ||
    t.includes('race') ||
    t.includes('coupe') ||
    t.includes('gt') ||
    t.includes('roadster')
  ) {
    const base = (intervalPick > 0.45 ? 432 : 466) * detune;
    const ratio = intervalPick > 0.65 ? 1.26 : 1.20; // major 3rd vs minor 3rd
    return {
      family: 'sport_twin',
      freqsHz: [base, base * ratio],
      weights: [0.54, 0.5],
      wave: 'sawtooth',
      bodyHz: 1180 + bright * 160,
      bodyQ: 1.5,
      lowpassHz: 3300 + bright * 450,
      drive: 1.75,
      attackSec: 0.012,
      releaseSec: 0.036,
      startPitchRatio: 0.988,
      endPitchRatio: 0.99,
      jitterHz: 0.6,
      volume: 0.28,
      airHiss: false,
      relayClick: true,
    };
  }

  // Luxury, executive, flagship SUVs, modern limos
  if (
    t.includes('luxury') ||
    t.includes('exec') ||
    t.includes('limo') ||
    t.includes('maybach') ||
    t.includes('flagship') ||
    t.includes('premium') ||
    t.includes('suv_lux')
  ) {
    const base = 349 * detune; // F4 warm dual snail
    return {
      family: 'snail_premium',
      freqsHz: [base, base * 1.26], // F4 + A4
      weights: [0.56, 0.48],
      wave: 'sawtooth',
      bodyHz: 900 + bright * 90,
      bodyQ: 1.25,
      lowpassHz: 2450 + bright * 280,
      drive: 1.45,
      attackSec: 0.02,
      releaseSec: 0.055,
      startPitchRatio: 0.985,
      endPitchRatio: 0.988,
      jitterHz: 0.4,
      volume: 0.29,
      airHiss: false,
      relayClick: true,
    };
  }

  // Classic / retro / Soviet budget / micro / economy single-disc horn
  if (
    t.includes('classic') ||
    t.includes('retro') ||
    t.includes('lada') ||
    t.includes('vaz') ||
    t.includes('zaz') ||
    t.includes('moskvich') ||
    t.includes('micro') ||
    t.includes('bubble') ||
    t.includes('keicar') ||
    t.includes('compact_old')
  ) {
    const base = (365 + hashSigned(idKey, 'ret_b') * 32) * detune;
    const isDualOld = intervalPick > 0.68; // Volga / higher trim had dual tone
    return {
      family: isDualOld ? 'disc_dual' : 'disc_single',
      freqsHz: isDualOld ? [base, base * 1.24] : [base],
      weights: isDualOld ? [0.6, 0.42] : [0.85],
      wave: 'sawtooth',
      bodyHz: 960 + bright * 180,
      bodyQ: 2.2,
      lowpassHz: 2350 + bright * 350,
      drive: 2.4 + wear * 0.55,
      attackSec: 0.017,
      releaseSec: 0.04,
      startPitchRatio: 0.98,
      endPitchRatio: 0.972,
      jitterHz: 1.4 + wear * 1.8,
      volume: 0.27,
      airHiss: false,
      relayClick: true,
    };
  }

  // SUV, Van, Gazelle, Pickup, Offroad, Police, Ambulance, Taxi -> hearty dual tone
  if (
    t.includes('suv') ||
    t.includes('van') ||
    t.includes('gazelle') ||
    t.includes('pickup') ||
    t.includes('offroad') ||
    t.includes('jeep') ||
    t.includes('minibus') ||
    t.includes('ambul') ||
    t.includes('police')
  ) {
    const base = (370 + hashSigned(idKey, 'suv_b') * 22) * detune;
    const ratio = intervalPick > 0.5 ? 1.25 : 1.19;
    return {
      family: 'disc_dual',
      freqsHz: [base, base * ratio],
      weights: [0.58, 0.48],
      wave: 'sawtooth',
      bodyHz: 980 + bright * 130,
      bodyQ: 1.65,
      lowpassHz: 2650 + bright * 300,
      drive: 1.9 + wear * 0.3,
      attackSec: 0.018,
      releaseSec: 0.048,
      startPitchRatio: 0.982,
      endPitchRatio: 0.985,
      jitterHz: 0.75 + wear * 0.6,
      volume: 0.29,
      airHiss: false,
      relayClick: true,
    };
  }

  // Default passenger sedans / hatchbacks / wagons: individual dual-tone Fiamm-style horn
  const baseChoices = [392, 405, 415, 430, 440, 452];
  const base = baseChoices[Math.floor(hashSeed(idKey + ':sed_b') * baseChoices.length)] * detune;
  const intervals = [1.189, 1.25, 1.26, 1.335]; // minor 3rd, major 3rd, just 3rd, 4th
  const ratio = intervals[Math.floor(hashSeed(idKey + ':sed_i') * intervals.length)];
  const isSingleCheap = hashSeed(idKey + ':sed_s') < 0.16;

  return {
    family: isSingleCheap ? 'disc_single' : 'disc_dual',
    freqsHz: isSingleCheap ? [base] : [base, base * ratio],
    weights: isSingleCheap ? [0.8] : [0.55, 0.48],
    wave: 'sawtooth',
    bodyHz: 1080 + bright * 180,
    bodyQ: isSingleCheap ? 2.1 : 1.55,
    lowpassHz: 2800 + bright * 420,
    drive: 1.7 + wear * 0.45,
    attackSec: 0.015 + wear * 0.008,
    releaseSec: 0.04 + wear * 0.014,
    startPitchRatio: 0.986,
    endPitchRatio: 0.988,
    jitterHz: 0.55 + wear * 0.85,
    volume: 0.27,
    airHiss: false,
    relayClick: true,
  };
}

/**
 * Resolves the authentic mechanical sound profile for every transmission type & car.
 */
export function getGearShiftProfile(
  transmissionKind?: string,
  carType?: string,
  vehicleId?: string | number
): GearShiftProfile {
  const t = (carType || 'sedan').toLowerCase();
  const idKey = vehicleId !== undefined && vehicleId !== null ? String(vehicleId) : `${t}_${transmissionKind || 'MT'}`;
  const det = 1 + hashSigned(idKey, 'trn_det') * 0.08;
  const rawKind = (transmissionKind || '').toUpperCase();

  let kind: TransmissionAudioKind = 'MT';
  if (rawKind === 'AT' || rawKind === 'AUTO') kind = 'AT';
  else if (rawKind === 'AMT') kind = 'AMT';
  else if (rawKind === 'DSG') kind = 'DSG';
  else if (rawKind === 'CVT') kind = 'CVT';
  else if (rawKind === 'HYDRO') kind = 'HYDRO';
  else if (rawKind === 'RANGE') kind = 'RANGE';
  else if (t.includes('moped')) kind = 'MOPED';
  else if (t.includes('moto') || t.includes('scooter') || t.includes('bike')) kind = 'MOTO';
  else if (t.includes('excavat') || t.includes('bulldoz') || t.includes('loader') || t.includes('grader') || t.includes('roller')) {
    kind = 'HYDRO';
  } else if (t.includes('tractor') || t.includes('truck') || t.includes('semi')) {
    kind = 'RANGE';
  }

  const isSport = t.includes('sport') || t.includes('super') || t.includes('coupe') || t.includes('race') || t.includes('muscle');
  const isRetro = t.includes('classic') || t.includes('retro') || t.includes('lada') || t.includes('vaz') || t.includes('zaz') || t.includes('uaz');
  const isLuxury = t.includes('luxury') || t.includes('exec') || t.includes('limo') || t.includes('premium');
  const isTractor = t.includes('tractor');

  switch (kind) {
    case 'DSG':
      return {
        kind,
        releaseHz: 420 * det,
        travelSec: 0.024,
        linkageHz: 680 * det,
        linkageGain: 0.14,
        engageHz: 340 * det,
        engageQ: 3.4,
        thudHz: 118 * det,
        thudGain: 0.34,
        airSplitter: false,
        servoActuator: false,
        dsgBurp: true,
        heavyDetent: false,
        isLooseMetal: false,
        volume: 0.24,
      };
    case 'AMT':
      return {
        kind,
        releaseHz: 260 * det,
        travelSec: 0.115,
        linkageHz: 520 * det,
        linkageGain: 0.24,
        engageHz: 270 * det,
        engageQ: 3.0,
        thudHz: 92 * det,
        thudGain: 0.42,
        airSplitter: false,
        servoActuator: true,
        dsgBurp: false,
        heavyDetent: false,
        isLooseMetal: false,
        volume: 0.31,
      };
    case 'CVT':
      return {
        kind,
        releaseHz: 210 * det,
        travelSec: 0.065,
        linkageHz: 340 * det,
        linkageGain: 0.12,
        engageHz: 220 * det,
        engageQ: 1.8,
        thudHz: 78 * det,
        thudGain: 0.24,
        airSplitter: false,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: true,
        isLooseMetal: false,
        volume: 0.22,
      };
    case 'AT':
      return {
        kind,
        releaseHz: (isLuxury ? 240 : isRetro ? 195 : 225) * det,
        travelSec: isLuxury ? 0.055 : 0.072,
        linkageHz: (isLuxury ? 320 : 410) * det,
        linkageGain: isLuxury ? 0.14 : 0.22,
        engageHz: (isLuxury ? 195 : isRetro ? 255 : 230) * det,
        engageQ: isLuxury ? 1.9 : 2.6,
        thudHz: (isLuxury ? 68 : 82) * det,
        thudGain: isLuxury ? 0.36 : 0.42,
        airSplitter: false,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: true,
        isLooseMetal: isRetro,
        volume: isLuxury ? 0.24 : 0.29,
      };
    case 'HYDRO':
      return {
        kind,
        releaseHz: 155 * det,
        travelSec: 0.095,
        linkageHz: 290 * det,
        linkageGain: 0.28,
        engageHz: 185 * det,
        engageQ: 3.1,
        thudHz: 62 * det,
        thudGain: 0.52,
        airSplitter: true,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: true,
        isLooseMetal: true,
        volume: 0.35,
      };
    case 'RANGE':
      return {
        kind,
        releaseHz: (isTractor ? 165 : 195) * det,
        travelSec: isTractor ? 0.115 : 0.105,
        linkageHz: (isTractor ? 380 : 330) * det,
        linkageGain: isTractor ? 0.36 : 0.28,
        engageHz: (isTractor ? 235 : 210) * det,
        engageQ: isTractor ? 4.2 : 3.5,
        thudHz: (isTractor ? 72 : 58) * det,
        thudGain: 0.58,
        airSplitter: !isTractor,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: true,
        isLooseMetal: true,
        volume: 0.38,
      };
    case 'MOTO':
    case 'MOPED':
      return {
        kind,
        releaseHz: (kind === 'MOPED' ? 490 : 410) * det,
        travelSec: 0.022,
        linkageHz: 940 * det,
        linkageGain: 0.18,
        engageHz: (kind === 'MOPED' ? 620 : 520) * det,
        engageQ: 5.5,
        thudHz: (kind === 'MOPED' ? 175 : 138) * det,
        thudGain: 0.34,
        airSplitter: false,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: false,
        isLooseMetal: true,
        volume: 0.3,
      };
    case 'MT':
    default:
      return {
        kind: 'MT',
        releaseHz: (isSport ? 330 : isRetro ? 230 : 270) * det,
        travelSec: isSport ? 0.044 : isRetro ? 0.095 : 0.074,
        linkageHz: (isSport ? 660 : isRetro ? 460 : 480) * det,
        linkageGain: isSport ? 0.26 : isRetro ? 0.3 : 0.2,
        engageHz: (isSport ? 420 : isRetro ? 280 : 300) * det,
        engageQ: isSport ? 5.2 : isRetro ? 3.8 : 2.9,
        thudHz: (isSport ? 112 : isRetro ? 84 : 94) * det,
        thudGain: isSport ? 0.34 : isRetro ? 0.44 : 0.38,
        airSplitter: false,
        servoActuator: false,
        dsgBurp: false,
        heavyDetent: isRetro,
        isLooseMetal: isRetro || isSport,
        volume: isSport ? 0.31 : isRetro ? 0.34 : 0.28,
      };
  }
}

export function getDoorAudioProfile(carType?: string, vehicleId?: string | number): DoorAudioProfile {
  const t = (carType || 'sedan').toLowerCase();
  const idKey = vehicleId !== undefined && vehicleId !== null ? String(vehicleId) : t;
  const det = 1 + hashSigned(idKey, 'door_det') * 0.07;

  if (t.includes('truck') || t.includes('semi') || t.includes('tanker') || t.includes('bus') || t.includes('fire')) {
    return { thumpHz: 62 * det, metalHz: 265 * det, metalDecay: 0.14, latchHz: 1180 * det, tinFactor: 0.45, rate: 0.78 * det, mass: 1.45 };
  }
  if (t.includes('luxury') || t.includes('exec') || t.includes('limo') || t.includes('suv_lux')) {
    return { thumpHz: 70 * det, metalHz: 220 * det, metalDecay: 0.08, latchHz: 940 * det, tinFactor: 0.12, rate: 0.88 * det, mass: 1.25 };
  }
  if (t.includes('classic') || t.includes('retro') || t.includes('lada') || t.includes('vaz') || t.includes('zaz') || t.includes('micro')) {
    return { thumpHz: 108 * det, metalHz: 420 * det, metalDecay: 0.16, latchHz: 1750 * det, tinFactor: 0.85, rate: 1.1 * det, mass: 0.72 };
  }
  if (t.includes('sport') || t.includes('coupe') || t.includes('super')) {
    return { thumpHz: 86 * det, metalHz: 330 * det, metalDecay: 0.11, latchHz: 1420 * det, tinFactor: 0.32, rate: 1.02 * det, mass: 0.94 };
  }
  if (t.includes('suv') || t.includes('van') || t.includes('gazelle') || t.includes('offroad') || t.includes('pickup')) {
    return { thumpHz: 74 * det, metalHz: 295 * det, metalDecay: 0.13, latchHz: 1280 * det, tinFactor: 0.42, rate: 0.9 * det, mass: 1.2 };
  }
  return { thumpHz: 82 * det, metalHz: 310 * det, metalDecay: 0.1, latchHz: 1320 * det, tinFactor: 0.28, rate: 0.98 * det, mass: 1.0 };
}

export function getEngineFingerprint(
  carType?: string,
  engineId?: string,
  vehicleId?: string | number
): EngineFingerprint {
  const t = (carType || 'sedan').toLowerCase();
  const e = (engineId || '').toLowerCase();
  const idKey = vehicleId !== undefined && vehicleId !== null ? String(vehicleId) : `${t}_${e}`;

  let cylinders = 4;
  let disp = 1.6;
  let roughness = 0.22;
  let exhaustBright = 1.0;

  // Parse displacement & cylinder cues from engineId if available
  if (e.includes('08') || e.includes('3cil')) { cylinders = 3; disp = 0.9; roughness = 0.38; }
  else if (e.includes('12')) { cylinders = 4; disp = 1.2; }
  else if (e.includes('14')) { cylinders = 4; disp = 1.4; }
  else if (e.includes('16')) { cylinders = 4; disp = 1.6; }
  else if (e.includes('18')) { cylinders = 4; disp = 1.8; }
  else if (e.includes('20')) { cylinders = 4; disp = 2.0; }
  else if (e.includes('24') || e.includes('25')) { cylinders = e.includes('v6') ? 6 : 4; disp = 2.5; }
  else if (e.includes('v6') || e.includes('30') || e.includes('32')) { cylinders = 6; disp = 3.0; roughness = 0.18; }
  else if (e.includes('v8') || e.includes('40') || e.includes('44') || e.includes('50') || e.includes('60')) { cylinders = 8; disp = 4.6; roughness = 0.36; }
  else if (e.includes('v12')) { cylinders = 12; disp = 6.0; roughness = 0.14; }
  else if (e.includes('diesel') || e.includes('tdi') || e.includes('dci')) { roughness = 0.48; exhaustBright = 0.85; }

  if (t.includes('truck') || t.includes('semi') || t.includes('kamaz') || t.includes('ural') || t.includes('tanker')) {
    cylinders = 8;
    disp = Math.max(disp, 10.5);
    roughness = 0.56;
    exhaustBright = 0.78;
  } else if (t.includes('tractor') || t.includes('excavat') || t.includes('bulldoz')) {
    cylinders = 4;
    disp = Math.max(disp, 4.7);
    roughness = 0.65;
    exhaustBright = 0.76;
  } else if (t.includes('bus') || t.includes('trolley')) {
    cylinders = 6;
    disp = Math.max(disp, 6.7);
    roughness = 0.44;
    exhaustBright = 0.8;
  } else if (t.includes('moto') || t.includes('scooter') || t.includes('moped')) {
    cylinders = t.includes('sport') ? 4 : t.includes('moped') ? 1 : 2;
    disp = t.includes('moped') ? 0.05 : 0.6;
    roughness = t.includes('moped') ? 0.62 : 0.34;
    exhaustBright = 1.28;
  } else if (t.includes('sport') || t.includes('super') || t.includes('muscle')) {
    roughness = Math.max(roughness, 0.34);
    exhaustBright = 1.22;
  }

  const dispPitch = clamp(Math.pow(1.8 / Math.max(0.4, disp), 0.11), 0.76, 1.22);
  const perVehVar = 1 + hashSigned(idKey, 'eng_var') * 0.045;
  const roughVar = clamp(roughness + hashSigned(idKey, 'eng_rgh') * 0.08, 0.08, 0.85);

  return {
    pitchScale: clamp(dispPitch * perVehVar, 0.72, 1.28),
    roughness: roughVar,
    cylinderMult: cylinders / 4,
    bodyScale: clamp(Math.pow(1.8 / Math.max(0.5, disp), 0.18), 0.65, 1.3),
    exhaustBright: clamp(exhaustBright + hashSigned(idKey, 'eng_brt') * 0.1, 0.68, 1.38),
    idleFlutter: 0.014 + roughVar * 0.032,
    idleFlutterHz: 1.4 + hashSeed(idKey + ':eng_fl') * 2.2,
    turboBaseHz: 1050 + hashSeed(idKey + ':trb_hz') * 650,
    cylinders,
  };
}
