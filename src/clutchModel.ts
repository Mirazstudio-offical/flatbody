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
  // Until the engine can stall from physics (P1-2) a running engine is not dragged below this
  const floorRPM = s.idleRPM * 0.7;
  const shaftRPM = Math.max(floorRPM, s.shaftRPM);
  // Idle governor adds torque below idle
  const engineTorque = Math.max(s.throttle, Math.min(1, (s.idleRPM - s.engineRPM) / 300));
  const slip = s.engineRPM - shaftRPM;

  if (Math.abs(slip) <= flywheel * 2 && limit >= engineTorque) {
    return { engineRPM: shaftRPM, torque: s.shaftRPM < floorRPM ? 0 : s.throttle, slipRPM: 0 };
  }

  const torque = Math.sign(slip) * limit;
  const drag = engineTorque > 0 ? 0 : ENGINE_DRAG;
  let engineRPM = s.engineRPM + (engineTorque - drag - torque) * flywheel;
  // Friction cannot push the engine past the shaft within one step
  if ((slip > 0 && engineRPM < shaftRPM && limit >= engineTorque) || (slip < 0 && engineRPM > shaftRPM)) {
    engineRPM = shaftRPM;
  }
  if (engineTorque <= 0 && slip <= 0) engineRPM = Math.max(floorRPM, engineRPM);
  engineRPM = Math.min(engineRPM, Math.max(s.freeRevLimitRPM, shaftRPM));
  return { engineRPM, torque, slipRPM: Math.abs(engineRPM - shaftRPM) };
}

export function getSlipHeat(torque: number, slipRPM: number, redlineRPM: number, dt: number): number {
  return Math.abs(torque) * (slipRPM / Math.max(1, redlineRPM)) * SLIP_HEAT * dt;
}
