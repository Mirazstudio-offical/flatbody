/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */

/**
 * Friction clutch between the engine and the gearbox input shaft (roadmap P1-1).
 * Torques are dimensionless: 1 is the engine torque at full throttle.
 */

/** Torque a healthy, cold, fully engaged clutch can hold. The margin above 1 is what keeps it locked. */
const CLUTCH_CAPACITY = 1.6;
/** Flywheel: rpm per second gained by one unit of torque, per unit of the engine response rate. */
const FLYWHEEL_RPM_PER_RATE = 350;
/** Clutch assist: rpm band above idle over which it lets the clutch in from a standstill. */
const LAUNCH_BITE_RPM = 100;
const LAUNCH_SPAN_RPM = 2600;
/** Below this share of idle the engine stops firing and dies (roadmap P1-2). */
export const STALL_RPM_SHARE = 0.4;
/** Degrees per second at one unit of torque and a slip equal to the redline. */
const SLIP_HEAT = 80;
/** Friction of an engine running off throttle, slows the flywheel while it is not locked to the shaft. */
const ENGINE_DRAG = 0.3;

export function getClutchCapacity(temperature: number, wear: number): number {
  const fade = temperature > 220 ? Math.max(0.15, 1.0 - (temperature - 220) / 180) : 1.0;
  return CLUTCH_CAPACITY * fade * Math.max(0, 1.0 - wear / 100);
}

/** Pedal engagement (0..1) the clutch assist holds while the shaft is slower than the launching engine. */
export function getLaunchEngagement(engineRPM: number, idleRPM: number): number {
  return Math.max(0, Math.min(1, (engineRPM - idleRPM - LAUNCH_BITE_RPM) / LAUNCH_SPAN_RPM));
}

export interface ClutchStepInput {
  engineRPM: number;
  shaftRPM: number;
  idleRPM: number;
  /** Highest rpm the engine reaches unloaded at full throttle */
  freeRevLimitRPM: number;
  throttle: number;
  engagement: number;
  capacity: number;
  responseRate: number;
  dt: number;
}

export interface ClutchStepResult {
  engineRPM: number;
  /** Torque passed to the gearbox, negative when the shaft drags the engine up */
  torque: number;
  slipRPM: number;
}

export function stepClutch(s: ClutchStepInput): ClutchStepResult {
  const limit = s.engagement * s.capacity;
  const flywheel = s.responseRate * FLYWHEEL_RPM_PER_RATE * s.dt;
  const shaftRPM = s.shaftRPM;
  // Idle governor adds torque below idle
  const engineTorque = Math.max(s.throttle, Math.min(1, (s.idleRPM - s.engineRPM) / 300));
  const slip = s.engineRPM - shaftRPM;

  if (Math.abs(slip) <= flywheel * 2 && limit >= engineTorque) {
    return { engineRPM: shaftRPM, torque: s.throttle, slipRPM: 0 };
  }

  const torque = Math.sign(slip) * limit;
  const drag = engineTorque > 0 ? 0 : ENGINE_DRAG;
  let engineRPM = s.engineRPM + (engineTorque - drag - torque) * flywheel;
  // Friction cannot push the engine past the shaft within one step
  if ((slip > 0 && engineRPM < shaftRPM && limit >= engineTorque) || (slip < 0 && engineRPM > shaftRPM)) {
    engineRPM = shaftRPM;
  }
  engineRPM = Math.max(0, Math.min(engineRPM, Math.max(s.freeRevLimitRPM, shaftRPM)));
  return { engineRPM, torque, slipRPM: Math.abs(engineRPM - shaftRPM) };
}

/** Engine with nothing on the crankshaft: throttle spins the flywheel up, friction slows it down to idle. */
export function stepFreeEngine(
  engineRPM: number, idleRPM: number, freeRevLimitRPM: number, throttle: number, responseRate: number, dt: number,
): number {
  const flywheel = responseRate * FLYWHEEL_RPM_PER_RATE * dt;
  if (throttle > 0.05) return Math.min(freeRevLimitRPM, engineRPM + throttle * flywheel);
  // Friction grows with engine speed
  const friction = ENGINE_DRAG * (0.5 + engineRPM / Math.max(1, freeRevLimitRPM));
  return Math.max(idleRPM, engineRPM - friction * flywheel);
}

export function getSlipHeat(torque: number, slipRPM: number, redlineRPM: number, dt: number): number {
  return Math.abs(torque) * (slipRPM / Math.max(1, redlineRPM)) * SLIP_HEAT * dt;
}

// ---------------------------------------------------------------------------
// Torque converter of a classic automatic (roadmap P1-3)
// ---------------------------------------------------------------------------

/** Stall speed as a multiple of idle: about 2000 rpm on a petrol car. */
const STALL_SPEED_IDLES = 2.4;
/** Torque multiplication with the turbine held, fading to 1 at the coupling point. */
const STALL_TORQUE_RATIO = 1.9;
const COUPLING_SPEED_RATIO = 0.85;
/** Share of the idle drag that reaches the wheels with the throttle closed. */
const CREEP_SHARE = 1.0;
const SUBSTEPS = 4;

export interface ConverterStepInput {
  engineRPM: number;
  /** Turbine speed: what the wheels impose through the gear */
  shaftRPM: number;
  idleRPM: number;
  freeRevLimitRPM: number;
  throttle: number;
  lockedUp: boolean;
  responseRate: number;
  dt: number;
}

export function stepConverter(s: ConverterStepInput): { engineRPM: number; torque: number } {
  if (s.lockedUp) {
    const rpm = s.engineRPM + (Math.max(s.idleRPM, s.shaftRPM) - s.engineRPM) * Math.min(1, 10 * s.dt);
    return { engineRPM: rpm, torque: s.throttle };
  }
  const stallRPM = s.idleRPM * STALL_SPEED_IDLES;
  const flywheel = s.responseRate * FLYWHEEL_RPM_PER_RATE * (s.dt / SUBSTEPS);
  let rpm = s.engineRPM;
  let load = 0;
  let speedRatio = 0;
  for (let i = 0; i < SUBSTEPS; i++) {
    speedRatio = s.shaftRPM / Math.max(1, rpm);
    load = Math.max(-1, Math.min(2, Math.pow(rpm / stallRPM, 3) * (1 - Math.pow(speedRatio, 4))));
    rpm += (s.throttle - load) * flywheel;
    // The idle governor keeps the engine alive, a converter cannot stall it
    rpm = Math.max(s.idleRPM, Math.min(rpm, Math.max(s.freeRevLimitRPM, s.shaftRPM)));
  }
  const multiplication = STALL_TORQUE_RATIO - (STALL_TORQUE_RATIO - 1) * Math.min(1, speedRatio / COUPLING_SPEED_RATIO);
  const torque = load * multiplication * (s.throttle > 0 ? 1 : CREEP_SHARE);
  return { engineRPM: rpm, torque };
}
