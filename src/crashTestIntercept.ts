/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, Player, Vehicle } from './types';
import { SPEED_KMH_TO_PX_S, ensureVehicleDamage, ensureVehicleEngineState } from './vehicleHelpers';

export const CRASH_TEST_KAMAZ_ID = 'grid_tbone_kamaz';

const TRUCK_HOME_X = 3576;
const TRUCK_HOME_Y = 3340;
const TRUCK_HOME_ANGLE = Math.PI / 2;

const PLAYER_CORRIDOR_Y = 4000;
const PLAYER_CORRIDOR_HALF_Y = 140;
const PLAYER_START_RESET_MAX_X = 2620;
const PLAYER_TRIGGER_MIN_X = 2320;
const PLAYER_TRIGGER_MAX_X = 3560;
const AUTO_RESET_HOLD_SEC = 2.5;

const MAX_TRUCK_SPEED_PX_S = 125 * SPEED_KMH_TO_PX_S;
const MAX_TRUCK_ACCEL_PX_S2 = 460;
const MAX_TRUCK_DECEL_PX_S2 = -580;

type InterceptPhase = 'staged' | 'intercepting' | 'completed';

interface CrashTestInterceptState {
  phase: InterceptPhase;
  resetHoldSec: number;
  prevPlayerVx: number;
  smoothedPlayerAx: number;
  hasPrevPlayerVx: boolean;
}

const interceptStates = new WeakMap<GameWorld, CrashTestInterceptState>();

function getInterceptState(world: GameWorld): CrashTestInterceptState {
  let st = interceptStates.get(world);
  if (!st) {
    st = {
      phase: 'staged',
      resetHoldSec: 0,
      prevPlayerVx: 0,
      smoothedPlayerAx: 0,
      hasPrevPlayerVx: false,
    };
    interceptStates.set(world, st);
  }
  return st;
}

export function isCrashTestInterceptVehicle(veh: Pick<Vehicle, 'id'> | null | undefined): boolean {
  return Boolean(veh && veh.id === CRASH_TEST_KAMAZ_ID);
}

function resetKamazToHome(kamaz: Vehicle): void {
  kamaz.x = TRUCK_HOME_X;
  kamaz.y = TRUCK_HOME_Y;
  kamaz.angle = TRUCK_HOME_ANGLE;
  kamaz.speed = 0;
  kamaz.targetSpeed = 0;
  kamaz.idmAcceleration = 0;
  kamaz.vx = 0;
  kamaz.vy = 0;
  kamaz.lateralVelocity = 0;
  kamaz.angularVelocity = 0;
  kamaz.steerAngle = 0;
  kamaz.targetSteerAngle = 0;
  kamaz.knockbackVx = 0;
  kamaz.knockbackVy = 0;
  kamaz.knockbackSpin = 0;
  kamaz.pushedTimer = 0;
  kamaz.spinoutTimer = 0;
  kamaz.stunnedTimer = 0;
  kamaz.activeCrumple = undefined;
  kamaz.isParked = true;
  kamaz.isDerelict = false;
  kamaz.aiState = 'parked';
  kamaz.brakeLightsOn = false;
  kamaz.turnSignal = 'none';
  kamaz.headlightsOn = false;
  kamaz.headlightMode = 'off';
  // Rebuild from the truck itself: without its size and mass the skeleton comes out car sized
  kamaz.damage = ensureVehicleDamage({ ...kamaz, damage: undefined });
  kamaz.engineState = undefined;
  kamaz.engineState = ensureVehicleEngineState(kamaz);
  if (kamaz.engineState) {
    kamaz.engineState.ignition = false;
    kamaz.engineState.engineRunning = false;
    kamaz.engineState.engineRPM = 0;
  }
}

function hasKamazCollidedOrDisabled(kamaz: Vehicle): boolean {
  if (
    (kamaz.pushedTimer && kamaz.pushedTimer > 0) ||
    (kamaz.spinoutTimer && kamaz.spinoutTimer > 0) ||
    (kamaz.stunnedTimer && kamaz.stunnedTimer > 0) ||
    Boolean(kamaz.activeCrumple && kamaz.activeCrumple.timer > 0)
  ) {
    return true;
  }
  const d = kamaz.damage;
  if (!d) return false;
  if (
    d.frontCrumple > 1.0 ||
    d.rearCrumple > 1.0 ||
    d.leftDent > 1.0 ||
    d.rightDent > 1.0 ||
    d.frontLeftDent > 1.0 ||
    d.frontRightDent > 1.0 ||
    Boolean(d.windshieldCracked)
  ) {
    return true;
  }
  return false;
}

function estimatePlayerTimeToIntersection(dx: number, vx: number, ax: number): number {
  if (dx <= 0) return 0.05;
  const safeVx = Math.max(12, vx);
  const directT = dx / safeVx;
  const aEff = Math.max(-220, Math.min(280, ax * 0.45));
  if (Math.abs(aEff) < 4) {
    return Math.max(0.08, Math.min(18, directT));
  }
  const disc = vx * vx + 2 * aEff * dx;
  if (disc <= 1) {
    return Math.max(0.08, Math.min(18, directT));
  }
  const kinematicT = (-vx + Math.sqrt(disc)) / aEff;
  if (!Number.isFinite(kinematicT) || kinematicT <= 0.05) {
    return Math.max(0.08, Math.min(18, directT));
  }
  const blended = kinematicT * 0.72 + directT * 0.28;
  return Math.max(0.08, Math.min(18, blended));
}

export function updateCrashTestIntercept(
  world: GameWorld,
  player: Player,
  dt: number
): void {
  if (!world || !Array.isArray(world.vehicles) || dt <= 0) return;

  const kamaz = world.vehicles.find((v) => v.id === CRASH_TEST_KAMAZ_ID);
  if (!kamaz) return;

  const st = getInterceptState(world);
  const playerCar = player.isInVehicle
    ? world.vehicles.find(
        (v) =>
          (player.currentVehicleId && v.id === player.currentVehicleId) ||
          v.isPlayerControlled
      ) || null
    : world.vehicles.find((v) => v.isPlayerControlled) || null;

  const refX = playerCar ? playerCar.x : player.x;
  const refY = playerCar ? playerCar.y : player.y;
  const inStartZone =
    refX <= PLAYER_START_RESET_MAX_X &&
    Math.abs(refY - PLAYER_CORRIDOR_Y) <= PLAYER_CORRIDOR_HALF_Y;

  if (st.phase === 'completed') {
    if (inStartZone) {
      st.resetHoldSec += dt;
      if (st.resetHoldSec >= AUTO_RESET_HOLD_SEC) {
        resetKamazToHome(kamaz);
        st.phase = 'staged';
        st.resetHoldSec = 0;
        st.hasPrevPlayerVx = false;
        st.smoothedPlayerAx = 0;
      }
    } else {
      st.resetHoldSec = 0;
    }

    if (!kamaz.isParked) {
      if (hasKamazCollidedOrDisabled(kamaz)) {
        kamaz.targetSpeed = 0;
        kamaz.idmAcceleration = 0;
      } else {
        // Gentle roll-out brake after crossing if missed or passed through
        kamaz.targetSpeed = 0;
        kamaz.idmAcceleration = kamaz.speed > 2 ? -220 : 0;
        kamaz.brakeLightsOn = kamaz.speed > 2;
      }
    }
    return;
  }

  if (st.phase === 'staged') {
    if (!kamaz.isParked && hasKamazCollidedOrDisabled(kamaz)) {
      st.phase = 'completed';
      st.resetHoldSec = 0;
      return;
    }

    if (!kamaz.isParked) {
      resetKamazToHome(kamaz);
    }

    if (!playerCar || !player.isInVehicle) {
      st.hasPrevPlayerVx = false;
      st.smoothedPlayerAx = 0;
      return;
    }

    const pVx = Number.isFinite(playerCar.vx)
      ? playerCar.vx
      : playerCar.speed * Math.cos(playerCar.angle);
    const inCorridor =
      Math.abs(playerCar.y - PLAYER_CORRIDOR_Y) <= PLAYER_CORRIDOR_HALF_Y &&
      playerCar.x >= PLAYER_TRIGGER_MIN_X &&
      playerCar.x <= PLAYER_TRIGGER_MAX_X;

    if (inCorridor && (pVx > 8 || (playerCar.x > 2460 && pVx > 3))) {
      st.phase = 'intercepting';
      st.resetHoldSec = 0;
      st.prevPlayerVx = pVx;
      st.smoothedPlayerAx = 0;
      st.hasPrevPlayerVx = true;

      kamaz.isParked = false;
      kamaz.aiState = 'driving';
      kamaz.pushedTimer = 0;
      kamaz.spinoutTimer = 0;
      kamaz.stunnedTimer = 0;
      kamaz.steerAngle = 0;
      kamaz.targetSteerAngle = 0;
      kamaz.angle = TRUCK_HOME_ANGLE;
      kamaz.headlightsOn = true;
      kamaz.headlightMode = 'low';
      if (kamaz.engineState) {
        kamaz.engineState.ignition = true;
        kamaz.engineState.engineRunning = true;
      }
    } else {
      return;
    }
  }

  // st.phase === 'intercepting'
  if (hasKamazCollidedOrDisabled(kamaz) || kamaz.y > 4160) {
    st.phase = 'completed';
    st.resetHoldSec = 0;
    kamaz.targetSpeed = 0;
    kamaz.idmAcceleration = 0;
    return;
  }

  if (!playerCar || !player.isInVehicle || playerCar.x > TRUCK_HOME_X + 180) {
    st.phase = 'completed';
    st.resetHoldSec = 0;
    kamaz.targetSpeed = 0;
    kamaz.idmAcceleration = kamaz.speed > 2 ? -240 : 0;
    return;
  }

  const pVx = Number.isFinite(playerCar.vx)
    ? playerCar.vx
    : playerCar.speed * Math.cos(playerCar.angle);
  const pVy = Number.isFinite(playerCar.vy)
    ? playerCar.vy
    : playerCar.speed * Math.sin(playerCar.angle);

  if (st.hasPrevPlayerVx) {
    const instAx = Math.max(-450, Math.min(450, (pVx - st.prevPlayerVx) / dt));
    st.smoothedPlayerAx += (instAx - st.smoothedPlayerAx) * Math.min(1, dt * 6);
  }
  st.prevPlayerVx = pVx;
  st.hasPrevPlayerVx = true;

  // Keep KamAZ aligned along the southbound lane center toward the intersection
  kamaz.x += (TRUCK_HOME_X - kamaz.x) * Math.min(1, dt * 10);
  kamaz.angle = TRUCK_HOME_ANGLE;
  kamaz.steerAngle = 0;
  kamaz.angularVelocity = 0;
  kamaz.aiState = 'driving';

  const dxToCross = kamaz.x - playerCar.x;
  if (dxToCross <= -18 || pVx < 2) {
    // Player stalled or stopped before crossing or already past center
    kamaz.targetSpeed = 0;
    kamaz.idmAcceleration = kamaz.speed > 4 ? -320 : 0;
    kamaz.brakeLightsOn = kamaz.speed > 4;
    if (inStartZone && pVx < 2) {
      st.resetHoldSec += dt;
      if (st.resetHoldSec >= AUTO_RESET_HOLD_SEC) {
        resetKamazToHome(kamaz);
        st.phase = 'staged';
        st.resetHoldSec = 0;
      }
    } else {
      st.resetHoldSec = 0;
    }
    return;
  }

  st.resetHoldSec = 0;
  const tti = estimatePlayerTimeToIntersection(dxToCross, pVx, st.smoothedPlayerAx);
  const predictedPlayerY = Math.max(
    PLAYER_CORRIDOR_Y - 70,
    Math.min(PLAYER_CORRIDOR_Y + 70, playerCar.y + pVy * Math.min(tti, 1.2))
  );

  const playerHalfY = (playerCar.width || 20) * 0.5;
  const kamazHalfLen = (kamaz.length || 70) * 0.5;
  const targetImpactY = predictedPlayerY - playerHalfY;
  const targetKamazCenterY = targetImpactY - kamazHalfLen;
  const dyKamaz = Math.max(0, targetKamazCenterY - kamaz.y);

  const rawTargetSpeed = dyKamaz / Math.max(0.08, tti);
  const targetSpeed = Math.max(0, Math.min(MAX_TRUCK_SPEED_PX_S, rawTargetSpeed));
  const accelCmd = (targetSpeed - kamaz.speed) * 5.5;
  const clampedAccel = Math.max(MAX_TRUCK_DECEL_PX_S2, Math.min(MAX_TRUCK_ACCEL_PX_S2, accelCmd));

  kamaz.targetSpeed = targetSpeed;
  kamaz.idmAcceleration = clampedAccel;
  if (kamaz.engineState) {
    kamaz.engineState.ignition = true;
    kamaz.engineState.engineRunning = true;
    kamaz.engineState.engineRPM = Math.min(
      2600,
      750 + (kamaz.speed / Math.max(1, MAX_TRUCK_SPEED_PX_S)) * 1750
    );
  }
}
