/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  BodyPartKey,
  BodyPartsMap,
  BodyState,
  ExternalBodyPartKey,
  Injury,
  InjuryType,
  InternalOrganKey,
  Player,
  InputState,
  Vehicle
} from './types';
import { sound } from './audio';
import { addPlayerNotification } from './items';

export const EXTERNAL_BODY_PART_KEYS: ExternalBodyPartKey[] = [
  'head',
  'neck',
  'torso',
  'abdomen',
  'leftArm',
  'leftForearm',
  'leftHand',
  'rightArm',
  'rightForearm',
  'rightHand',
  'leftLeg',
  'leftShin',
  'leftFoot',
  'rightLeg',
  'rightShin',
  'rightFoot'
];

export const INTERNAL_ORGAN_KEYS: InternalOrganKey[] = [
  'brain',
  'heart',
  'lungs',
  'stomach',
  'liver',
  'kidneys'
];

export const BODY_PART_KEYS: BodyPartKey[] = [
  ...EXTERNAL_BODY_PART_KEYS,
  ...INTERNAL_ORGAN_KEYS
];

export const BODY_PART_NAMES_RU: Record<BodyPartKey, string> = {
  head: 'Голова',
  neck: 'Шея',
  torso: 'Грудь',
  abdomen: 'Живот',
  leftArm: 'Левое плечо',
  leftForearm: 'Левое предплечье',
  leftHand: 'Левая кисть',
  rightArm: 'Правое плечо',
  rightForearm: 'Правое предплечье',
  rightHand: 'Правая кисть',
  leftLeg: 'Левое бедро',
  leftShin: 'Левая голень',
  leftFoot: 'Левая стопа',
  rightLeg: 'Правое бедро',
  rightShin: 'Правая голень',
  rightFoot: 'Правая стопа',
  brain: 'Головной мозг',
  heart: 'Сердце',
  lungs: 'Лёгкие',
  stomach: 'Желудок',
  liver: 'Печень',
  kidneys: 'Почки'
};

export const ANATOMY_ZONE_CENTERS: Record<BodyPartKey, { x: number; y: number; rx: number; ry: number }> = {
  head: { x: 110, y: 34, rx: 12, ry: 14 },
  neck: { x: 110, y: 62, rx: 6, ry: 5 },
  torso: { x: 110, y: 97, rx: 22, ry: 18 },
  abdomen: { x: 110, y: 150, rx: 19, ry: 16 },
  leftArm: { x: 67, y: 95, rx: 7, ry: 16 },
  leftForearm: { x: 55, y: 140, rx: 6, ry: 14 },
  leftHand: { x: 46, y: 174, rx: 5, ry: 7 },
  rightArm: { x: 153, y: 95, rx: 7, ry: 16 },
  rightForearm: { x: 165, y: 140, rx: 6, ry: 14 },
  rightHand: { x: 174, y: 174, rx: 5, ry: 7 },
  leftLeg: { x: 92, y: 206, rx: 10, ry: 20 },
  leftShin: { x: 89, y: 268, rx: 8, ry: 20 },
  leftFoot: { x: 85, y: 314, rx: 7, ry: 7 },
  rightLeg: { x: 128, y: 206, rx: 10, ry: 20 },
  rightShin: { x: 131, y: 268, rx: 8, ry: 20 },
  rightFoot: { x: 135, y: 314, rx: 7, ry: 7 },
  brain: { x: 110, y: 29, rx: 10, ry: 8 },
  heart: { x: 115, y: 98, rx: 7, ry: 8 },
  lungs: { x: 110, y: 94, rx: 16, ry: 12 },
  stomach: { x: 118, y: 133, rx: 8, ry: 8 },
  liver: { x: 98, y: 130, rx: 9, ry: 7 },
  kidneys: { x: 110, y: 149, rx: 14, ry: 6 }
};

export function isInternalOrganKey(key: BodyPartKey): key is InternalOrganKey {
  return (INTERNAL_ORGAN_KEYS as readonly string[]).includes(key);
}

/**
 * Deterministic fallback or assigned SVG spot inside the anatomical zone
 */
export function getInjurySpot(partKey: BodyPartKey, injury: Injury): { x: number; y: number } {
  const anchor = ANATOMY_ZONE_CENTERS[partKey] || ANATOMY_ZONE_CENTERS.torso;
  if (typeof injury.spotX === 'number' && typeof injury.spotY === 'number') {
    return { x: injury.spotX, y: injury.spotY };
  }
  let hash = 0;
  for (let i = 0; i < injury.id.length; i++) {
    hash = ((hash << 5) - hash + injury.id.charCodeAt(i)) | 0;
  }
  const normA = ((Math.abs(hash) % 100) / 100) * 2 - 1;
  const normB = ((Math.abs(hash >> 7) % 100) / 100) * 2 - 1;
  return {
    x: Math.round((anchor.x + normA * anchor.rx * 0.52) * 10) / 10,
    y: Math.round((anchor.y + normB * anchor.ry * 0.52) * 10) / 10
  };
}

function generateSpotInZone(partKey: BodyPartKey): { x: number; y: number } {
  const anchor = ANATOMY_ZONE_CENTERS[partKey] || ANATOMY_ZONE_CENTERS.torso;
  const angle = Math.random() * Math.PI * 2;
  const r = Math.sqrt(Math.random()) * 0.58;
  return {
    x: Math.round((anchor.x + Math.cos(angle) * anchor.rx * r) * 10) / 10,
    y: Math.round((anchor.y + Math.sin(angle) * anchor.ry * r) * 10) / 10
  };
}

/**
 * Creates an empty default BodyPartsMap
 */
export function createDefaultBodyPartsMap(): BodyPartsMap {
  return {
    head: [],
    neck: [],
    torso: [],
    abdomen: [],
    leftArm: [],
    leftForearm: [],
    leftHand: [],
    rightArm: [],
    rightForearm: [],
    rightHand: [],
    leftLeg: [],
    leftShin: [],
    leftFoot: [],
    rightLeg: [],
    rightShin: [],
    rightFoot: [],
    brain: [],
    heart: [],
    lungs: [],
    stomach: [],
    liver: [],
    kidneys: []
  };
}

/**
 * Ensures legacy saved BodyPartsMap objects contain all 22 anatomical keys
 */
export function ensureFullBodyPartsMap(parts?: Partial<BodyPartsMap> | null): BodyPartsMap {
  const base = createDefaultBodyPartsMap();
  if (!parts) return base;
  for (const k of BODY_PART_KEYS) {
    const raw = (parts as Record<string, unknown>)[k];
    if (Array.isArray(raw)) {
      base[k] = raw as Injury[];
    } else if (raw && typeof raw === 'object' && Array.isArray((raw as { injuries?: unknown }).injuries)) {
      base[k] = (raw as { injuries: Injury[] }).injuries;
    }
  }
  return base;
}

/**
 * Creates an initial healthy BodyState
 */
export function createDefaultBodyState(): BodyState {
  return {
    hydration: 100,
    energy: 100,
    temperature: 36.6,
    wetness: 0,
    painLevel: 0,
    effectivePain: 0,
    painPulse: 0,
    heartRate: 70,
    bloodLoss: 0,
    shockLevel: 0,
    panicLevel: 0,
    activeMedications: [],
    shiverIntensity: 0,
    bodyParts: createDefaultBodyPartsMap(),
    coPoisoning: 0,
    dizziness: 0,
    suffocationLevel: 0,
    coughTimer: 0,
    groanTimer: 0,
    heavyBreathTimer: 0,
    shiverTimer: 0,
    tinnitusTimer: 0,
    impactFlashTimer: 0,
    oxygenDebt: 0,
    muscleFatigue: 0,
    sweatRate: 0,
    metabolicRateMet: 1.3,
    stomachFood: 0,
    stomachWater: 0,
    bloodGlucose: 85
  };
}

/**
 * Helper to add an injury to a specific body part
 */
export function addInjuryToPart(
  bodyState: BodyState,
  partKey: BodyPartKey,
  type: InjuryType,
  severity: number = 50,
  burnDegree?: 1 | 2 | 3
): Injury {
  bodyState.bodyParts = ensureFullBodyPartsMap(bodyState.bodyParts);
  const part = bodyState.bodyParts[partKey];
  const existing = part.find(i => i.type === type && !i.treated);
  if (existing) {
    existing.severity = Math.min(100, (existing.severity || 50) + severity * 0.5);
    if (burnDegree && (!existing.burnDegree || burnDegree > existing.burnDegree)) {
      existing.burnDegree = burnDegree;
    }
    if (type === 'bleeding' || type === 'internal_bleeding') {
      existing.bleedingRate = Math.min(100, (existing.bleedingRate || 25) + severity * 0.45);
    }
    existing.pain = calculateInjuryPain(existing.type, existing.severity, existing.treated, existing.burnDegree);
    return existing;
  }

  const spot = generateSpotInZone(partKey);
  const newInj: Injury = {
    id: `inj_${partKey}_${type}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    type,
    treated: false,
    severity: Math.min(100, severity),
    pain: calculateInjuryPain(type, severity, false, burnDegree),
    treatedTimer: 0,
    bleedingRate: type === 'bleeding' || type === 'internal_bleeding' ? severity : 0,
    burnDegree: type === 'burn' ? (burnDegree || 1) : undefined,
    spotX: spot.x,
    spotY: spot.y
  };

  part.push(newInj);
  return newInj;
}

/**
 * Calculates raw baseline pain for a given injury type and severity
 */
export function calculateInjuryPain(
  type: InjuryType,
  severity: number = 50,
  treated: boolean = false,
  burnDegree?: 1 | 2 | 3
): number {
  let base = 0;
  switch (type) {
    case 'fracture':
      base = treated ? 25 : 55;
      break;
    case 'internal_bleeding':
      base = treated ? 18 : 48;
      break;
    case 'burn':
      if (burnDegree === 3) base = treated ? 25 : 65;
      else if (burnDegree === 2) base = treated ? 15 : 42;
      else base = treated ? 6 : 20;
      break;
    case 'bleeding':
      base = treated ? 10 : 35;
      break;
    case 'sprain':
      base = treated ? 8 : 22;
      break;
    case 'bruise':
      base = treated ? 4 : 14;
      break;
    case 'abrasion':
      base = treated ? 2 : 8;
      break;
  }
  const factor = (severity / 100) * 0.6 + 0.4;
  return Math.min(100, Math.round(base * factor));
}

/**
 * Distributes vehicle impact or fall collision damage across multiple limbs
 * based on impact velocity and angle
 */
export function distributeImpactDamage(
  player: Player,
  impactForce: number, // e.g. 10 to 100
  impactAngle: number = 0,
  isVehicleCollision: boolean = true
) {
  if (!player || player.isInvincible || player.isCleanMode) return;
  if (!player.bodyState) {
    player.bodyState = createDefaultBodyState();
  }
  const bs = player.bodyState;

  // Impact flash & ringing
  if (impactForce > 20) {
    bs.impactFlashTimer = Math.min(1.5, 0.4 + impactForce * 0.015);
    if (impactForce > 40) {
      bs.tinnitusTimer = Math.min(6.0, 1.5 + impactForce * 0.05);
      sound.playAlert();
    }
  }

  // Calculate damage reduction / health penalty proportional to impact force
  const directHpLoss = Math.min(100, Math.round(impactForce * 0.8));
  player.needs.health = Math.max(1, player.needs.health - directHpLoss);
  player.lastHurtTime = Date.now() / 1000;

  // Trigger traumatic shock, panic attack & potential fainting on heavy impact
  bs.shockLevel = Math.min(100, bs.shockLevel + impactForce * 1.2);
  bs.panicLevel = Math.min(100, (bs.panicLevel || 0) + impactForce * 1.8);
  
  // Fainting from impact is now less frequent and much more realistic.
  // Moderate impacts have a low probability of causing loss of consciousness,
  // and guaranteed unconsciousness is reserved for extreme impacts (>70 force).
  const shouldFaint = (impactForce > 45 && Math.random() < 0.20) || (impactForce > 70) || (bs.shockLevel > 88 && Math.random() < 0.4);
  if (shouldFaint) {
    player.isFainting = true;
    player.faintTimer = Math.min(10, Math.max(3, Math.round(impactForce * 0.08)));
    bs.impactFlashTimer = 2.0;
    bs.tinnitusTimer = 3.5;
    sound.playTinnitus(3.5);
    addPlayerNotification(player, `Вы потеряли сознание от сильного удара! (${Math.round(player.faintTimer)}s)`, 'warning');
  }

  // Multi-limb & internal organ trauma distribution
  if (impactForce >= 25) {
    // 1. Legs: shins, knees/thighs & ankles
    const legDamage = impactForce * (isVehicleCollision ? 0.95 : 0.65);
    if (legDamage >= 28) {
      addInjuryToPart(bs, Math.random() < 0.6 ? 'leftShin' : 'leftLeg', 'fracture', legDamage);
      if (legDamage >= 52) {
        addInjuryToPart(bs, Math.random() < 0.6 ? 'rightShin' : 'rightLeg', 'fracture', legDamage * 0.9);
      } else {
        addInjuryToPart(bs, Math.random() < 0.5 ? 'rightFoot' : 'rightLeg', 'sprain', legDamage * 0.8);
      }
    } else {
      addInjuryToPart(bs, 'leftShin', 'bruise', legDamage);
      addInjuryToPart(bs, 'rightFoot', 'sprain', legDamage * 0.8);
    }
    addInjuryToPart(bs, 'leftShin', 'bleeding', Math.min(85, legDamage * 0.65));

    // 2. Torso & Abdomen + Internal Organs
    const torsoDamage = impactForce * 0.7;
    addInjuryToPart(bs, 'torso', 'bruise', torsoDamage);
    if (torsoDamage >= 35) {
      addInjuryToPart(bs, 'torso', 'fracture', torsoDamage * 0.85); // Broken ribs
      addInjuryToPart(bs, 'abdomen', 'bruise', torsoDamage * 0.75);
      if (torsoDamage >= 48) {
        addInjuryToPart(bs, Math.random() < 0.55 ? 'liver' : 'lungs', 'internal_bleeding', Math.min(85, torsoDamage * 0.75));
      } else {
        addInjuryToPart(bs, 'lungs', 'bruise', torsoDamage * 0.65);
      }
    } else if (torsoDamage >= 18) {
      addInjuryToPart(bs, 'abdomen', 'abrasion', torsoDamage);
    }

    // 3. Head, Neck & Brain
    const headDamage = impactForce * 0.5;
    if (headDamage >= 18) {
      addInjuryToPart(bs, 'head', 'bruise', headDamage);
      addInjuryToPart(bs, 'neck', 'sprain', headDamage * 0.75);
      if (headDamage >= 32) {
        addInjuryToPart(bs, 'head', 'bleeding', headDamage * 0.75);
        addInjuryToPart(bs, 'brain', 'bruise', headDamage * 0.8);
      }
    }

    // 4. Arms, Forearms & Hands
    const armDamage = impactForce * 0.55;
    if (armDamage >= 30) {
      const targetArmSeg: BodyPartKey = Math.random() > 0.5
        ? (Math.random() > 0.45 ? 'leftForearm' : 'leftArm')
        : (Math.random() > 0.45 ? 'rightForearm' : 'rightArm');
      addInjuryToPart(bs, targetArmSeg, 'fracture', armDamage);
    } else {
      addInjuryToPart(bs, 'leftForearm', 'bruise', armDamage);
      addInjuryToPart(bs, 'rightHand', 'abrasion', armDamage);
    }
  } else {
    if (impactForce > 2.5) {
      addInjuryToPart(bs, 'abdomen', 'bruise', Math.max(1, Math.round(impactForce * 1.2)));
      addInjuryToPart(bs, 'leftShin', 'abrasion', Math.max(1, Math.round(impactForce * 1.0)));
      if (impactForce > 12) {
        addInjuryToPart(bs, 'rightFoot', 'sprain', Math.round(impactForce * 0.9));
      }
    }
  }

  // Trigger immediate pain groaning sound
  sound.playGroan();
}

/**
 * Applies anatomically-accurate occupant crash trauma purely from the vehicle's
 * soft-body Node-Beam telemetry:
 *  - Real chassis/cabin deceleration G-load (avgG from Δv pulse + peakG from frame/shell reaction)
 *  - Directional physical intrusion of soft-body nodes into the driver's survival cell
 *    (front firewall/pedals, driver-side door/B-pillar, passenger-side cross-intrusion, rear header)
 *  - Live safety-cage structural integrity (beam compression/fracture around the cabin)
 *  - Open cockpit exposure (motorcycles / cabless vehicles without a safety cage)
 */
export function applySoftBodyOccupantTrauma(
  player: Player,
  vehicle: Vehicle,
  telemetry: import('./types').SoftBodyOccupantTelemetry
) {
  if (!player || !player.needs || player.isInvincible || player.isCleanMode) return;

  const now = performance.now() / 1000;
  if (player.lastHurtTime && now - player.lastHurtTime < 0.35) {
    return;
  }

  const {
    peakG,
    avgG,
    deltaVKmh,
    dirLocalX,
    frontIntrusionDelta,
    driverSideIntrusionDelta,
    passengerSideIntrusionDelta,
    rearIntrusionDelta,
    totalFrontIntrusion,
    totalDriverSideIntrusion,
    cageIntegrity,
    windshieldJustCracked,
    isOpenCockpit,
    obstacleLabel
  } = telemetry;

  // Effective G-load combines sustained crash-pulse deceleration (65%) with peak sharpness (35%).
  // When a crumple zone is already spent, the same Δv stops faster -> higher peakG -> heavier trauma.
  const effectiveG = avgG * 0.65 + peakG * 0.35;

  // Passive restraint threshold (seatbelt + pretensioner + airbag inside an intact safety cage).
  // Open cockpit vehicles (motorcycles) have no safety cage or belts.
  const clampedCage = Math.max(0.25, Math.min(1.0, cageIntegrity));
  const safeG = isOpenCockpit ? 3.5 : (7.2 * (0.45 + 0.55 * clampedCage));

  const excessG = Math.max(0, effectiveG - safeG);
  const gTrauma = excessG * (isOpenCockpit ? 3.1 : (1.55 / Math.max(0.38, clampedCage)));

  // Direct mechanical intrusion trauma from soft-body nodes crushing into driver survival cell
  const frontCrushTrauma = Math.max(0, frontIntrusionDelta) * 95;
  const driverSideCrushTrauma = Math.max(0, driverSideIntrusionDelta) * 115;
  const passengerSideCrushTrauma = Math.max(0, passengerSideIntrusionDelta - 0.30) * 65;
  const rearCrushTrauma = Math.max(0, rearIntrusionDelta) * 75;

  const totalForce =
    gTrauma +
    frontCrushTrauma * 0.85 +
    driverSideCrushTrauma * 0.95 +
    passengerSideCrushTrauma * 0.60 +
    rearCrushTrauma * 0.70 +
    (windshieldJustCracked && effectiveG > safeG ? 6 : 0);

  // Below threshold: crumple zone + seatbelt absorbed the bump cleanly
  if (totalForce < 3.5) {
    return;
  }

  player.lastHurtTime = now;
  if (!player.bodyState) {
    player.bodyState = createDefaultBodyState();
  }
  const bs = player.bodyState;

  // Visual / audio trauma feedback
  if (totalForce > 16) {
    bs.impactFlashTimer = Math.min(1.6, 0.35 + totalForce * 0.015);
    if (totalForce > 34) {
      bs.tinnitusTimer = Math.min(6.0, 1.4 + totalForce * 0.05);
      sound.playAlert();
    }
  }

  // Health, traumatic shock, panic
  const directHpLoss = Math.min(95, Math.round(totalForce * 0.75));
  player.needs.health = Math.max(1, player.needs.health - directHpLoss);
  bs.shockLevel = Math.min(100, (bs.shockLevel || 0) + totalForce * 1.15);
  bs.panicLevel = Math.min(100, (bs.panicLevel || 0) + totalForce * 1.65);

  const shouldFaint =
    (totalForce > 48 && Math.random() < 0.22) ||
    totalForce > 72 ||
    (bs.shockLevel > 88 && Math.random() < 0.4);
  if (shouldFaint) {
    player.isFainting = true;
    player.faintTimer = Math.min(10, Math.max(3, Math.round(totalForce * 0.08)));
    bs.impactFlashTimer = 2.0;
    bs.tinnitusTimer = 3.5;
    sound.playTinnitus(3.5);
    addPlayerNotification(
      player,
      `Потеря сознания от перегрузки (${Math.round(effectiveG)}G, ${Math.round(player.faintTimer)} с)`,
      'warning'
    );
  }

  // --- ANATOMICAL LIMB INJURY DISTRIBUTION FROM SOFT-BODY INTRUSION & G-VECTOR ---
  const isRearEnd = dirLocalX > 0.45 && frontCrushTrauma < 5;

  // 1. LEGS: Pedal-box intrusion crushes feet/shins first, dashboard/sill crushes thighs
  const leftLegLoad =
    frontCrushTrauma * 1.05 +
    driverSideCrushTrauma * 0.85 +
    (isOpenCockpit ? gTrauma * 0.75 : gTrauma * 0.12);
  const rightLegLoad =
    frontCrushTrauma * 0.95 +
    passengerSideCrushTrauma * 0.65 +
    (isOpenCockpit ? gTrauma * 0.65 : gTrauma * 0.10);

  if (leftLegLoad >= 34) {
    addInjuryToPart(bs, frontCrushTrauma > driverSideCrushTrauma ? 'leftShin' : 'leftLeg', 'fracture', Math.min(100, leftLegLoad));
    if (leftLegLoad >= 48) {
      addInjuryToPart(bs, 'leftShin', 'bleeding', Math.min(85, leftLegLoad * 0.65));
    }
  } else if (leftLegLoad >= 18) {
    addInjuryToPart(bs, 'leftFoot', 'sprain', leftLegLoad);
  } else if (leftLegLoad >= 8) {
    addInjuryToPart(bs, 'leftLeg', 'bruise', leftLegLoad);
  }

  if (rightLegLoad >= 38) {
    addInjuryToPart(bs, frontCrushTrauma > passengerSideCrushTrauma ? 'rightShin' : 'rightLeg', 'fracture', Math.min(100, rightLegLoad));
    if (rightLegLoad >= 54) {
      addInjuryToPart(bs, 'rightShin', 'bleeding', Math.min(85, rightLegLoad * 0.6));
    }
  } else if (rightLegLoad >= 20) {
    addInjuryToPart(bs, 'rightFoot', 'sprain', rightLegLoad);
  } else if (rightLegLoad >= 9) {
    addInjuryToPart(bs, 'rightLeg', 'bruise', rightLegLoad);
  }

  // 2. TORSO, ABDOMEN & INTERNAL THORACIC/ABDOMINAL ORGANS
  const torsoLoad =
    gTrauma * 0.72 +
    driverSideCrushTrauma * 1.0 +
    frontCrushTrauma * 0.65 +
    passengerSideCrushTrauma * 0.45 +
    rearCrushTrauma * 0.45;
  if (torsoLoad >= 10) {
    addInjuryToPart(bs, 'torso', 'bruise', Math.min(100, torsoLoad));
    if (torsoLoad >= 18) {
      addInjuryToPart(bs, 'abdomen', 'bruise', Math.min(90, torsoLoad * 0.8));
    }
  }
  if (torsoLoad >= 36) {
    addInjuryToPart(bs, 'torso', 'fracture', Math.min(100, torsoLoad * 0.85)); // Broken ribs
    if (torsoLoad >= 50) {
      addInjuryToPart(bs, 'lungs', 'internal_bleeding', Math.min(85, torsoLoad * 0.65));
      addInjuryToPart(bs, Math.random() < 0.55 ? 'liver' : 'kidneys', 'internal_bleeding', Math.min(80, torsoLoad * 0.55));
    } else {
      addInjuryToPart(bs, 'lungs', 'bruise', Math.min(80, torsoLoad * 0.6));
    }
  } else if (torsoLoad >= 20) {
    addInjuryToPart(bs, 'torso', 'abrasion', torsoLoad * 0.8);
  }

  // 3. ARMS, FOREARMS & HANDS
  const leftArmLoad =
    driverSideCrushTrauma * 1.05 +
    frontCrushTrauma * 0.35 +
    gTrauma * (isOpenCockpit ? 0.65 : 0.32);
  const rightArmLoad =
    passengerSideCrushTrauma * 0.90 +
    frontCrushTrauma * 0.30 +
    gTrauma * (isOpenCockpit ? 0.60 : 0.28);

  if (leftArmLoad >= 30) {
    addInjuryToPart(bs, Math.random() < 0.55 ? 'leftForearm' : 'leftArm', 'fracture', Math.min(100, leftArmLoad));
  } else if (leftArmLoad >= 14) {
    addInjuryToPart(bs, 'leftArm', 'bruise', leftArmLoad);
    if (leftArmLoad >= 20) addInjuryToPart(bs, 'leftHand', 'abrasion', leftArmLoad * 0.7);
  }
  if (rightArmLoad >= 34) {
    addInjuryToPart(bs, Math.random() < 0.55 ? 'rightForearm' : 'rightArm', 'fracture', Math.min(100, rightArmLoad));
  } else if (rightArmLoad >= 16) {
    addInjuryToPart(bs, 'rightForearm', 'abrasion', rightArmLoad);
  }

  // 4. HEAD, NECK & BRAIN (Concussion / whiplash)
  const whiplashMult = isRearEnd ? 1.25 : 1.0;
  const headLoad =
    gTrauma * 0.52 * whiplashMult +
    driverSideCrushTrauma * 0.78 +
    frontCrushTrauma * 0.48 +
    rearCrushTrauma * 0.65 +
    (windshieldJustCracked ? 10 : 0);

  if (headLoad >= 12) {
    addInjuryToPart(bs, 'neck', 'sprain', Math.min(90, headLoad * 0.85));
  }
  if (headLoad >= 15) {
    addInjuryToPart(bs, 'head', 'bruise', Math.min(100, headLoad));
    addInjuryToPart(bs, 'brain', 'bruise', Math.min(85, headLoad * 0.65));
    if (headLoad >= 32 || (windshieldJustCracked && headLoad >= 22)) {
      addInjuryToPart(bs, 'head', 'bleeding', Math.min(90, headLoad * 0.72));
    }
    if (headLoad >= 58) {
      addInjuryToPart(bs, 'brain', 'internal_bleeding', Math.min(90, headLoad * 0.6));
    }
  }

  sound.playHurt();
  sound.playGroan();

  // Soft-body-accurate HUD diagnostics message
  const gText = `${Math.round(effectiveG)}G`;
  const dvText = `${Math.round(deltaVKmh)} км/ч`;
  const obsSuffix = obstacleLabel ? ` (${obstacleLabel})` : '';

  if (isOpenCockpit) {
    addPlayerNotification(
      player,
      `Удар на открытой технике${obsSuffix}: перегрузка ${gText}, потеря скорости ${dvText}`,
      'warning'
    );
  } else if (driverSideIntrusionDelta >= 0.14 || totalDriverSideIntrusion >= 0.35) {
    addPlayerNotification(
      player,
      `Боковое смятие двери водителя${obsSuffix}: перегрузка ${gText}, травма левого бока`,
      'warning'
    );
  } else if (frontIntrusionDelta >= 0.15 || totalFrontIntrusion >= 0.35) {
    addPlayerNotification(
      player,
      `Смещение моторного щита и педального узла${obsSuffix}: перегрузка ${gText}, зажатие ног`,
      'warning'
    );
  } else if (isRearEnd) {
    addPlayerNotification(
      player,
      `Удар сзади${obsSuffix}: хлыстовая нагрузка ${gText} (Δv ${dvText})`,
      'warning'
    );
  } else if (clampedCage < 0.75) {
    addPlayerNotification(
      player,
      `Нарушение силового каркаса салона${obsSuffix}: перегрузка ${gText} (Δv ${dvText})`,
      'warning'
    );
  } else if (totalForce < 16) {
    addPlayerNotification(
      player,
      `Зона деформации и ремень погасили удар${obsSuffix} (${gText}, Δv ${dvText})`,
      'warning'
    );
  } else {
    addPlayerNotification(
      player,
      `Сильная перегрузка в салоне${obsSuffix}: ${gText} (Δv ${dvText})`,
      'warning'
    );
  }
}

/**
 * Legacy entry point retained for backwards compatibility:
 * records obstacle context on the vehicle's soft-body structure so occupant trauma
 * is computed strictly from soft-body deceleration and cabin intrusion.
 */
export function applyDriverVehicleCrashTrauma(
  _player: Player,
  _impactSpeedPx: number,
  obstacleType: string = 'препятствие',
  _resistanceFactor: number = 1.0,
  vehicle?: Vehicle
) {
  if (vehicle?.damage?.nodeBeam) {
    vehicle.damage.nodeBeam.lastImpactObstacle = obstacleType;
  }
}

/**
 * Calculates raw base pain from all body parts
 */
export function calculateTotalBasePain(bodyParts: BodyPartsMap): number {
  let total = 0;
  for (const k of BODY_PART_KEYS) {
    const part = bodyParts[k] || [];
    for (const inj of part) {
      const p = inj.pain !== undefined ? inj.pain : calculateInjuryPain(inj.type, inj.severity || 50, inj.treated);
      total += p;
    }
  }
  // Cap base pain at 100 with diminishing returns for very high numbers
  return Math.min(100, Math.round(total * 0.75));
}

/**
 * Main physiology update loop called every frame (dt in seconds)
 */
export function updateBodySystem(
  player: Player,
  input: InputState | null,
  dt: number,
  gameTime: number
) {
  if (!player.bodyState) {
    player.bodyState = createDefaultBodyState();
  }
  const bs = player.bodyState;
  bs.bodyParts = ensureFullBodyPartsMap(bs.bodyParts);

  const isMoving = Math.hypot(player.vx, player.vy) > 8;

  // 1. Clean / update active injuries & timers
  let activeBleedingCount = 0;
  let totalBleedingRate = 0;
  let internalBleedingRate = 0;
  let hasUntreatedLegFracture = false;
  let hasTreatedLegFracture = false;
  let hasLegInjury = false;
  let hasUntreatedArmFracture = false;

  const isLegPart = (k: BodyPartKey) =>
    k === 'leftLeg' || k === 'leftShin' || k === 'leftFoot' ||
    k === 'rightLeg' || k === 'rightShin' || k === 'rightFoot';
  const isArmPart = (k: BodyPartKey) =>
    k === 'leftArm' || k === 'leftForearm' || k === 'leftHand' ||
    k === 'rightArm' || k === 'rightForearm' || k === 'rightHand';

  for (const k of BODY_PART_KEYS) {
    const part = bs.bodyParts[k] || [];
    for (let i = part.length - 1; i >= 0; i--) {
      const inj = part[i];
      if (inj.treated) {
        inj.treatedTimer = (inj.treatedTimer || 0) + dt;
        if ((inj.type === 'abrasion' || inj.type === 'bruise') && inj.treatedTimer > 90) {
          part.splice(i, 1);
          continue;
        }
        if (inj.type === 'sprain' && inj.treatedTimer > 150) {
          part.splice(i, 1);
          continue;
        }
        if (inj.type === 'bleeding' && inj.treatedTimer > 120) {
          part.splice(i, 1);
          continue;
        }
        if (inj.type === 'internal_bleeding' && inj.treatedTimer > 220) {
          part.splice(i, 1);
          continue;
        }
        if (inj.type === 'fracture' && inj.treatedTimer > 240) {
          part.splice(i, 1);
          continue;
        }
        if (inj.type === 'burn') {
          const burnHealTime = inj.burnDegree === 3 ? 450 : (inj.burnDegree === 2 ? 280 : 160);
          if (inj.treatedTimer > burnHealTime) {
            part.splice(i, 1);
            continue;
          }
        }
      }

      if (inj.type === 'bleeding' && !inj.treated) {
        activeBleedingCount++;
        totalBleedingRate += (inj.bleedingRate || inj.severity || 50);
      }

      if (inj.type === 'internal_bleeding' && !inj.treated) {
        const rate = inj.bleedingRate || inj.severity || 45;
        internalBleedingRate += rate * (isMoving ? 1.25 : 0.75);
        // Minor/moderate internal bleeds can slowly thrombose while resting still
        if (!isMoving && (inj.severity || 50) < 55 && inj.bleedingRate !== undefined) {
          inj.bleedingRate = Math.max(0, inj.bleedingRate - 0.18 * dt);
          if (inj.bleedingRate <= 1) {
            inj.treated = true;
            inj.treatedTimer = 0;
          }
        }
      }

      if (isLegPart(k)) {
        if (inj.type === 'fracture') {
          if (!inj.treated) hasUntreatedLegFracture = true;
          else hasTreatedLegFracture = true;
        }
        if (!inj.treated) hasLegInjury = true;
      }
      if (isArmPart(k)) {
        if (inj.type === 'fracture' && !inj.treated) {
          hasUntreatedArmFracture = true;
        }
      }

      inj.pain = calculateInjuryPain(inj.type, inj.severity || 50, inj.treated, inj.burnDegree);
    }
  }

  // 2. Blood loss & hemorrhagic shock simulation (external + internal hemorrhage)
  const combinedBleedRate = totalBleedingRate + internalBleedingRate * 0.7;
  if (combinedBleedRate > 0) {
    const bloodLossDelta = (combinedBleedRate / 100) * 0.42 * dt;
    bs.bloodLoss = Math.min(100, (bs.bloodLoss || 0) + bloodLossDelta);
    player.needs.health = Math.max(1, player.needs.health - bloodLossDelta * 0.55);
    if (internalBleedingRate > 15) {
      bs.dizziness = Math.min(100, (bs.dizziness || 0) + 0.65 * dt);
    }
  } else {
    if (player.needs.hunger > 50 && player.needs.thirst > 50 && (bs.bloodLoss || 0) > 0) {
      bs.bloodLoss = Math.max(0, (bs.bloodLoss || 0) - 0.05 * dt);
    }
  }

  // Shock level computation
  const traumaShock = (bs.painLevel || 0) * 0.4;
  const bloodShock = (bs.bloodLoss || 0) * 0.7;
  bs.shockLevel = Math.min(100, Math.round(traumaShock + bloodShock));

  // 3. Raw Cumulative Pain
  const rawBasePain = calculateTotalBasePain(bs.bodyParts);
  bs.painLevel = rawBasePain;

  // 4. Dynamic Movement Pain Modulation
  const isSprinting = isMoving && (input?.sprint ?? false);
  let movementPainMultiplier = 1.0;
  let dynamicPainBonus = 0;

  if (isMoving) {
    if (hasUntreatedLegFracture) {
      // Acute sharp spike from stepping on a fractured bone!
      movementPainMultiplier = 1.8;
      dynamicPainBonus += isSprinting ? 50 : 35;
    } else if (hasTreatedLegFracture) {
      // Splinted leg: moderate dull ache on movement
      movementPainMultiplier = 1.2;
      dynamicPainBonus += 10;
    } else if (hasLegInjury) {
      movementPainMultiplier = 1.3;
      dynamicPainBonus += isSprinting ? 18 : 8;
    }

    if (hasUntreatedArmFracture && isSprinting) {
      dynamicPainBonus += 12; // Arm flailing
    }
  }

  let totalDynamicPain = Math.min(100, Math.round(rawBasePain * movementPainMultiplier + dynamicPainBonus));

  // 5. Pharmacokinetic Pain Suppression from Active Medications
  let drugPainRelief = 0;
  if (bs.activeMedications && bs.activeMedications.length > 0) {
    for (const med of bs.activeMedications) {
      if (med.type === 'analgesic') {
        drugPainRelief = Math.min(0.95, drugPainRelief + med.currentEffectiveness * med.maxPainkillerPower);
      }
    }
  }

  // Calculate final effective perceived pain
  const effectivePain = Math.max(0, Math.round(totalDynamicPain * (1.0 - drugPainRelief)));
  bs.effectivePain = effectivePain;

  // 6. Panic & Fear Physiology Drive
  // Driven by severe pain (>20), shock level (>20), active bleeding, and low health (<40)
  const painPanicDrive = effectivePain > 20 ? (effectivePain - 20) * 0.22 : 0;
  const shockPanicDrive = (bs.shockLevel || 0) * 0.3;
  const bleedingPanicDrive = activeBleedingCount * 7;
  const healthPanicDrive = player.needs.health < 40 ? (40 - player.needs.health) * 0.35 : 0;
  const targetPanicLevel = Math.min(100, painPanicDrive + shockPanicDrive + bleedingPanicDrive + healthPanicDrive);

  // Smoothly adjust panic level, or decay naturally by ~3.5 units/sec when situation calms
  if ((bs.panicLevel || 0) < targetPanicLevel) {
    bs.panicLevel = Math.min(100, (bs.panicLevel || 0) + (targetPanicLevel - (bs.panicLevel || 0)) * 2.5 * dt);
  } else {
    bs.panicLevel = Math.max(0, (bs.panicLevel || 0) - 3.5 * dt);
  }

  // 7. Rhythmic Heartbeat & Pain/Panic/MET Pulse Engine
  // Resting HR ~62 BPM; driven up to ~196 BPM by MET work, post-sprint EPOC (oxygenDebt), dehydration, fever/heat, pain & panic
  const metRate = bs.metabolicRateMet ?? (isSprinting ? 9.5 : isMoving ? 3.5 : (player.sittingState || player.isInVehicle ? 1.15 : 1.3));
  const metHeartDrive = Math.max(0, (metRate - 1.2) * 8.2);
  const epocHeartDrive = (bs.oxygenDebt || 0) * 0.42;
  const dehydrationDrive = (bs.hydration ?? 100) < 60 ? (60 - (bs.hydration ?? 100)) * 0.45 : 0; // Frank-Starling compensatory tachycardia
  const thermalHeartDrive = bs.temperature > 37.1 ? (bs.temperature - 37.1) * 14.0 : 0; // Q10 thermal tachychardia
  const targetHeartRate = Math.min(
    198,
    Math.max(
      50,
      62 +
      metHeartDrive +
      epocHeartDrive +
      dehydrationDrive +
      thermalHeartDrive +
      effectivePain * 0.52 +
      (bs.panicLevel || 0) * 0.45 +
      (bs.shockLevel || 0) * 0.35
    )
  );
  bs.heartRate = (bs.heartRate || 68) + (targetHeartRate - (bs.heartRate || 68)) * Math.min(1.0, 2.2 * dt);

  // Pulse speed (radians per second)
  const pulseSpeed = ((bs.heartRate || 68) / 60) * Math.PI * 2;
  bs.painPulse = Math.sin(gameTime * pulseSpeed);

  // 7. Cold Shiver & Jitter
  if (bs.temperature < 36.5) {
    const coldDeficit = Math.max(0, 36.6 - bs.temperature);
    // Smoothly build up shiver intensity based on temperature drop (1.8 degrees drop = maximum shivering)
    const targetShiver = Math.min(1.0, coldDeficit / 1.8);
    bs.shiverIntensity = (bs.shiverIntensity || 0) + (targetShiver - (bs.shiverIntensity || 0)) * 1.5 * dt;
  } else {
    bs.shiverIntensity = Math.max(0, (bs.shiverIntensity || 0) - 1.5 * dt);
  }

  // 8. Timers for Fainting, Groans, Breathing, Tinnitus, Flash
  if (player.needsHospitalEvacuation) {
    player.isFainting = true;
    player.vx = 0;
    player.vy = 0;
    if (player.isInVehicle) {
      player.isInVehicle = false;
      player.currentVehicleId = null;
    }
  } else if (player.isHospitalized) {
    player.isFainting = false;
    player.faintTimer = 0;
    player.vx = 0;
    player.vy = 0;
  } else if (player.faintTimer && player.faintTimer > 0) {
    player.faintTimer = Math.max(0, player.faintTimer - dt);
    player.isFainting = true;
    player.vx = 0;
    player.vy = 0;
    if (player.faintTimer === 0) {
      player.isFainting = false;
      addPlayerNotification(player, `Вы пришли в сознание... Голова раскалывается.`, 'warning');
    }
  } else {
    player.isFainting = false;
  }

  if (bs.impactFlashTimer && bs.impactFlashTimer > 0) {
    bs.impactFlashTimer = Math.max(0, bs.impactFlashTimer - dt);
  }
  if (bs.tinnitusTimer && bs.tinnitusTimer > 0) {
    bs.tinnitusTimer = Math.max(0, bs.tinnitusTimer - dt);
  }

  // Random auditory groans when in severe pain and moving
  if (effectivePain > 45 && isMoving) {
    bs.groanTimer = (bs.groanTimer || 0) + dt;
    if (bs.groanTimer > (effectivePain > 75 ? 4.5 : 8.0)) {
      bs.groanTimer = 0;
      sound.playGroan();
    }
  }
}

/**
 * Soothes panic & fear when eating, drinking, or taking calmatives/medications
 */
export function soothePanic(player: Player, amount: number) {
  if (!player.bodyState) return;
  const bs = player.bodyState;
  const prevPanic = bs.panicLevel || 0;
  if (prevPanic > 0) {
    bs.panicLevel = Math.max(0, prevPanic - amount);
    if (prevPanic > 20 && bs.panicLevel <= 20) {
      addPlayerNotification(player, 'Вы смогли перевести дыхание и немного успокоиться...', 'info');
    }
  }
}

export interface IngestNutritionOptions {
  hungerGain?: number;
  thirstGain?: number;
  energyGain?: number;
  sleepinessGain?: number;
  fullnessGain?: number;
  isLiquid?: boolean;
  sugarBoost?: number;
}

/**
 * Biological digestive & osmotic buffer helper:
 * - Liquids deliver immediate oral/mucous quenching relief (30%) and route 70% into stomachWater for fast osmotic absorption (~15-30s).
 * - Solid food delivers 22% fast gastric comfort and queues 78% into stomachFood for steady digestion (~25-55s) into hunger & blood glucose.
 */
export function ingestNutritionAndFluid(player: Player, opts: IngestNutritionOptions): void {
  if (!player.needs) return;
  if (!player.bodyState) {
    player.bodyState = createDefaultBodyState();
  }
  const bs = player.bodyState;

  const hungerGain = opts.hungerGain || 0;
  const thirstGain = opts.thirstGain || 0;
  const energyGain = opts.energyGain || 0;
  const sleepinessGain = opts.sleepinessGain || 0;
  const fullnessGain = opts.fullnessGain || 0;

  if (thirstGain > 0) {
    const immediateRatio = opts.isLiquid === false ? 0.25 : 0.32;
    const immediateThirst = thirstGain * immediateRatio;
    const bufferedWater = Math.max(0, thirstGain - immediateThirst);
    player.needs.thirst = Math.min(100, (player.needs.thirst ?? 0) + immediateThirst);
    bs.stomachWater = Math.min(100, (bs.stomachWater ?? 0) + bufferedWater);
    bs.hydration = player.needs.thirst;
  } else if (thirstGain < 0) {
    // Salty snacks increase osmotic thirst slightly
    player.needs.thirst = Math.max(0, (player.needs.thirst ?? 0) + thirstGain);
    bs.hydration = player.needs.thirst;
  }

  if (hungerGain > 0) {
    const immediateFood = hungerGain * 0.22;
    const bufferedFood = Math.max(0, hungerGain - immediateFood);
    player.needs.hunger = Math.min(100, (player.needs.hunger ?? 0) + immediateFood);
    bs.stomachFood = Math.min(100, (bs.stomachFood ?? 0) + bufferedFood);
    const glucoseGain = opts.sugarBoost ?? hungerGain * 0.28;
    bs.bloodGlucose = Math.min(130, (bs.bloodGlucose ?? 85) + glucoseGain);
  } else if (hungerGain < 0) {
    player.needs.hunger = Math.max(0, (player.needs.hunger ?? 0) + hungerGain);
  }

  if (energyGain !== 0) {
    player.needs.energy = Math.max(0, Math.min(100, (player.needs.energy ?? 100) + energyGain));
    bs.energy = player.needs.energy;
  }

  if (sleepinessGain !== 0) {
    player.needs.sleepiness = Math.max(0, Math.min(100, (player.needs.sleepiness ?? 0) + sleepinessGain));
  }

  if (fullnessGain > 0) {
    player.needs.fullness = Math.min(100, (player.needs.fullness ?? 0) + fullnessGain);
  }
}
