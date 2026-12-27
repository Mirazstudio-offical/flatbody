/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, Player, Vehicle } from './types';
import { PX_S_TO_SPEED_KMH, SPEED_KMH_TO_PX_S, ensureVehicleDamage, ensureVehicleEngineState } from './vehicleHelpers';
import { addPlayerNotification } from './items';

export const CRASH_TEST_KAMAZ_ID = 'grid_tbone_kamaz';

const TRUCK_HOME_X = 3576;
const TRUCK_HOME_Y = 3340;
const TRUCK_HOME_ANGLE = Math.PI / 2;

const PLAYER_CORRIDOR_Y = 4000;
const PLAYER_CORRIDOR_HALF_Y = 140;
const PLAYER_START_RESET_MAX_X = 1220;
const PLAYER_TRIGGER_MIN_X = 920;
const PLAYER_TRIGGER_MAX_X = 3560;
const CROSS_X = 3600;
const BOX_HALF = 48;
const AUTO_RESET_HOLD_SEC = 2.5;

/**
 * The stand is a catapult, not the truck's own drivetrain: a loaded dump truck cannot reach the
 * test speed on this runway. Every run hits at the same speed, so two cars can be compared.
 */
const TEST_SPEED_PX_S = 60 * SPEED_KMH_TO_PX_S;
const RIG_ACCEL_PX_S2 = 300;
/** Slower than this the player is parking for a stationary test, not driving through. */
const DRIVE_THROUGH_MIN_PX_S = 20 * SPEED_KMH_TO_PX_S;
/** A car standing this long in the box starts the stationary test. */
const STATIONARY_HOLD_SEC = 2;
const BRAKE_AFTER_RUN_PX_S2 = -300;

type InterceptPhase = 'staged' | 'intercepting' | 'completed';

interface CrashTestInterceptState {
  phase: InterceptPhase;
  resetHoldSec: number;
  prevPlayerVx: number;
  smoothedPlayerAx: number;
  hasPrevPlayerVx: boolean;
  standingSec: number;
  /** Readings from the frame before contact: the hit itself already changes both speeds. */
  truckKmh: number;
  playerKmh: number;
  hitOffset: number;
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
      standingSec: 0,
      truckKmh: 0,
      playerKmh: 0,
      hitOffset: 0,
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
        st.standingSec = 0;
        st.hasPrevPlayerVx = false;
        st.smoothedPlayerAx = 0;
      }
    } else {
      st.resetHoldSec = 0;
    }

    if (!kamaz.isParked) {
      const rollingOut = !hasKamazCollidedOrDisabled(kamaz) && kamaz.speed > 2;
      kamaz.targetSpeed = 0;
      kamaz.idmAcceleration = rollingOut ? BRAKE_AFTER_RUN_PX_S2 : 0;
      kamaz.brakeLightsOn = rollingOut;
    }
    return;
  }

  if (!playerCar || !player.isInVehicle) {
    st.hasPrevPlayerVx = false;
    st.smoothedPlayerAx = 0;
    st.standingSec = 0;
    if (st.phase === 'intercepting') st.phase = 'completed';
    return;
  }

  const pVx = Number.isFinite(playerCar.vx) ? playerCar.vx : playerCar.speed * Math.cos(playerCar.angle);
  const pVy = Number.isFinite(playerCar.vy) ? playerCar.vy : playerCar.speed * Math.sin(playerCar.angle);

  if (st.hasPrevPlayerVx) {
    const instAx = Math.max(-450, Math.min(450, (pVx - st.prevPlayerVx) / dt));
    st.smoothedPlayerAx += (instAx - st.smoothedPlayerAx) * Math.min(1, dt * 6);
  }
  st.prevPlayerVx = pVx;
  st.hasPrevPlayerVx = true;

  if (st.phase === 'staged') {
    if (!kamaz.isParked && hasKamazCollidedOrDisabled(kamaz)) {
      st.phase = 'completed';
      st.resetHoldSec = 0;
      return;
    }
    if (!kamaz.isParked) resetKamazToHome(kamaz);

    // Stationary test: the car stands in the box, the rig aims at the middle of it
    const standing =
      Math.hypot(pVx, pVy) < 2 &&
      Math.abs(playerCar.x - CROSS_X) <= BOX_HALF &&
      Math.abs(playerCar.y - PLAYER_CORRIDOR_Y) <= BOX_HALF;
    st.standingSec = standing ? st.standingSec + dt : 0;

    const drivingThrough =
      pVx >= DRIVE_THROUGH_MIN_PX_S &&
      Math.abs(playerCar.y - PLAYER_CORRIDOR_Y) <= PLAYER_CORRIDOR_HALF_Y &&
      playerCar.x >= PLAYER_TRIGGER_MIN_X &&
      playerCar.x <= PLAYER_TRIGGER_MAX_X &&
      // wait until the player is as far from the crossing in time as the truck is
      estimatePlayerTimeToIntersection(kamaz.x - playerCar.x, pVx, st.smoothedPlayerAx) <=
        truckRunTime(kamaz, playerCar);

    if (st.standingSec >= STATIONARY_HOLD_SEC) {
      kamaz.x = playerCar.x;
    } else if (!drivingThrough) {
      return;
    }
    launch(kamaz);
    st.phase = 'intercepting';
    st.resetHoldSec = 0;
    st.standingSec = 0;
  }

  // st.phase === 'intercepting': the truck holds the test speed and never adjusts to the player
  if (hasKamazCollidedOrDisabled(kamaz)) {
    finishRun(player, kamaz, `Удар: КамАЗ ${Math.round(st.truckKmh)} км/ч, ваша машина ${Math.round(st.playerKmh)} км/ч, попал в ${hitZone(st.hitOffset, playerCar)}`);
    st.phase = 'completed';
    st.resetHoldSec = 0;
    return;
  }
  if (kamaz.y > 4160) {
    finishRun(player, kamaz, 'Заезд не засчитан: держите на подъезде ровную скорость');
    st.phase = 'completed';
    st.resetHoldSec = 0;
    return;
  }

  st.truckKmh = kamaz.speed * PX_S_TO_SPEED_KMH;
  st.playerKmh = Math.hypot(pVx, pVy) * PX_S_TO_SPEED_KMH;
  // Where the truck's line crosses the car, positive towards its nose
  st.hitOffset =
    (kamaz.x - playerCar.x) * Math.cos(playerCar.angle) + (PLAYER_CORRIDOR_Y - playerCar.y) * Math.sin(playerCar.angle);

  kamaz.angle = TRUCK_HOME_ANGLE;
  kamaz.steerAngle = 0;
  kamaz.angularVelocity = 0;
  kamaz.aiState = 'driving';
  kamaz.targetSpeed = TEST_SPEED_PX_S;
  kamaz.idmAcceleration = Math.min(RIG_ACCEL_PX_S2, (TEST_SPEED_PX_S - kamaz.speed) / dt);
  if (kamaz.engineState) {
    kamaz.engineState.ignition = true;
    kamaz.engineState.engineRunning = true;
    kamaz.engineState.engineRPM = 750 + (kamaz.speed / TEST_SPEED_PX_S) * 1000;
  }
}

/** Seconds from launch until the truck's nose reaches the car's side. */
function truckRunTime(kamaz: Vehicle, car: Vehicle): number {
  const noseTravel = car.y - (car.width || 20) / 2 - ((kamaz.length || 70) / 2) - kamaz.y;
  const rampTravel = (TEST_SPEED_PX_S * TEST_SPEED_PX_S) / (2 * RIG_ACCEL_PX_S2);
  if (noseTravel <= rampTravel) return Math.sqrt((2 * Math.max(0, noseTravel)) / RIG_ACCEL_PX_S2);
  return TEST_SPEED_PX_S / RIG_ACCEL_PX_S2 + (noseTravel - rampTravel) / TEST_SPEED_PX_S;
}

function launch(kamaz: Vehicle): void {
  kamaz.isParked = false;
  kamaz.aiState = 'driving';
  kamaz.pushedTimer = 0;
  kamaz.spinoutTimer = 0;
  kamaz.stunnedTimer = 0;
  kamaz.angle = TRUCK_HOME_ANGLE;
  kamaz.headlightsOn = true;
  kamaz.headlightMode = 'low';
}

function hitZone(offset: number, car: Vehicle): string {
  const third = (car.length || 42) / 6;
  if (offset > third) return 'переднюю часть';
  if (offset < -third) return 'заднюю часть';
  return 'середину';
}

function finishRun(player: Player, kamaz: Vehicle, report: string): void {
  kamaz.targetSpeed = 0;
  kamaz.idmAcceleration = 0;
  addPlayerNotification(player, report, 'info');
}
