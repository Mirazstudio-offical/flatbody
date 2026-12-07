import type { GameWorld, InputState, Player, SurfaceType, Vehicle } from './types';
import { sound } from './audio';
import { addPlayerNotification } from './items';
import { hasVehicleFrontBlade } from './vehicleAppearanceModifiers';
import { emitWaterDisturbance, getUniversalWaterDepthAt } from './riverSystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import {
  computeEndStopCushion,
  computeFlowShare,
  computePumpFlowFactor,
  stepHydraulicVelocity,
} from './hydraulics';

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const clampNegPos = (v: number) => Math.max(-1, Math.min(1, v));

export const TRACTOR_BLADE_SPECS = {
  widthMm: 2300,
  widthPx: 23.0,
  maxSwivelDeg: 28,
  maxSwivelRad: (28 * Math.PI) / 180, // ~0.4887 rad
  maxLiftCm: 52,
  groundContactThreshold: 0.52,
} as const;

const LIFT_RATE = 0.62;
const SWIVEL_RATE = 0.72;

export function isTractorVehicle(car: Vehicle | { type?: string } | null | undefined): boolean {
  if (!car?.type) return false;
  return (
    car.type === 'tractor_mtz82' ||
    car.type === 'tractor_mtz80' ||
    car.type === 'tractor_mtz80_old'
  );
}

export function isTractorWithBlade(car: Vehicle | { type?: string; frontAttachmentId?: string } | null | undefined): boolean {
  return isTractorVehicle(car) && hasVehicleFrontBlade(car);
}

export function ensureTractorBladeState(v: Vehicle): void {
  if (!isTractorWithBlade(v)) return;
  if (v.tractorBladePos === undefined || !Number.isFinite(v.tractorBladePos)) v.tractorBladePos = 0.18;
  if (v.tractorBladeAngle === undefined || !Number.isFinite(v.tractorBladeAngle)) v.tractorBladeAngle = 0;
  v.tractorBladePos = clamp01(v.tractorBladePos);
  v.tractorBladeAngle = clampNegPos(v.tractorBladeAngle);
}

export function stowTractorBladeForTransport(v: Vehicle, player?: Player | null): void {
  if (!isTractorWithBlade(v)) return;
  v.tractorBladePos = 0.08;
  v.tractorBladeAngle = 0;
  v._tractorBladePosVel = 0;
  v._tractorBladeAngleVel = 0;
  sound.playHydraulicHiss(0.24);
  if (player && player.currentVehicleId === v.id) {
    addPlayerNotification(player, 'Отвал переведён в транспортное положение', 'info');
  }
}

export interface TractorBladeGeometry {
  pivotLocalX: number;
  bladeLocalX: number;
  bladeWidthPx: number;
  effSweepWidthPx: number;
  bladePos: number;
  bladeAngleNorm: number;
  bladeYawRad: number;
  worldPivotX: number;
  worldPivotY: number;
  worldCenterX: number;
  worldCenterY: number;
  worldLeftTipX: number;
  worldLeftTipY: number;
  worldRightTipX: number;
  worldRightTipY: number;
  /** Direction along blade normal pointing toward trailing discharge wing (-1 = pushes left, +1 = pushes right, 0 = straight) */
  sideDischargeSign: number;
  /** World-space unit vector along the blade edge pointing toward trailing discharge side */
  worldDischargeX: number;
  worldDischargeY: number;
  /** Height of cutting knife relative to ground (+52 cm raised .. -4 cm dug in) */
  bladeHeightCm: number;
  isScrapingGround: boolean;
}

export function getTractorBladeGeometry(v: Vehicle): TractorBladeGeometry {
  const halfL = (v.length || 39) / 2;
  const bladePos = clamp01(v.tractorBladePos ?? 0.18);
  const bladeAngleNorm = clampNegPos(v.tractorBladeAngle ?? 0);
  const bladeYawRad = bladeAngleNorm * TRACTOR_BLADE_SPECS.maxSwivelRad;
  const bladeWidthPx = TRACTOR_BLADE_SPECS.widthPx;
  const halfBW = bladeWidthPx * 0.5;

  // Pivot yoke sits right ahead of the cast front ballast plates; lower drop tucks slightly back along the arc
  const pivotLocalX = halfL + 1.4;
  const reachOffsetX = 3.1 - bladePos * 0.55;
  const bladeLocalX = pivotLocalX + reachOffsetX;

  const cosV = Math.cos(v.angle || 0);
  const sinV = Math.sin(v.angle || 0);
  const cosB = Math.cos(bladeYawRad);
  const sinB = Math.sin(bladeYawRad);

  const localToWorld = (lx: number, ly: number): [number, number] => [
    v.x + cosV * lx - sinV * ly,
    v.y + sinV * lx + cosV * ly,
  ];

  // Blade board rotated by bladeYawRad around (pivotLocalX, 0) at local distance reachOffsetX
  const boardCenterLX = pivotLocalX + cosB * reachOffsetX;
  const boardCenterLY = sinB * reachOffsetX;

  // Board endpoints lie perpendicular to rotated normal (rotated by bladeYawRad)
  // Left tip = local y offset -halfBW rotated around normal
  const leftTipLX = boardCenterLX - sinB * (-halfBW);
  const leftTipLY = boardCenterLY + cosB * (-halfBW);
  const rightTipLX = boardCenterLX - sinB * halfBW;
  const rightTipLY = boardCenterLY + cosB * halfBW;

  const [worldPivotX, worldPivotY] = localToWorld(pivotLocalX, 0);
  const [worldCenterX, worldCenterY] = localToWorld(boardCenterLX, boardCenterLY);
  const [worldLeftTipX, worldLeftTipY] = localToWorld(leftTipLX, leftTipLY);
  const [worldRightTipX, worldRightTipY] = localToWorld(rightTipLX, rightTipLY);

  // Positive bladeYawRad (+angle) puts right side further back (lower local X) and left side ahead -> slides material toward RIGHT (+Y)
  const sideDischargeSign = Math.abs(bladeAngleNorm) < 0.08 ? 0 : Math.sign(bladeAngleNorm);
  const edgeDirLX = -sinB * (sideDischargeSign || 1);
  const edgeDirLY = cosB * (sideDischargeSign || 1);
  const worldDischargeX = cosV * edgeDirLX - sinV * edgeDirLY;
  const worldDischargeY = sinV * edgeDirLX + cosV * edgeDirLY;

  const effSweepWidthPx = bladeWidthPx * Math.max(0.72, cosB);
  const bladeHeightCm = Math.round(TRACTOR_BLADE_SPECS.maxLiftCm * (1 - bladePos / 0.88));
  const isScrapingGround = bladePos > TRACTOR_BLADE_SPECS.groundContactThreshold;

  return {
    pivotLocalX,
    bladeLocalX,
    bladeWidthPx,
    effSweepWidthPx,
    bladePos,
    bladeAngleNorm,
    bladeYawRad,
    worldPivotX,
    worldPivotY,
    worldCenterX,
    worldCenterY,
    worldLeftTipX,
    worldLeftTipY,
    worldRightTipX,
    worldRightTipY,
    sideDischargeSign,
    worldDischargeX,
    worldDischargeY,
    bladeHeightCm,
    isScrapingGround,
  };
}

export interface TractorBladePhysicsModifiers {
  active: boolean;
  longitudinalDragN: number;
  yawMoment: number;
  maxCrawlPxS: number | null;
}

export function computeTractorBladePhysicsModifiers(
  v: Vehicle,
  world: GameWorld,
  surfaceType: SurfaceType,
  totalMassKg: number
): TractorBladePhysicsModifiers {
  if (!isTractorWithBlade(v)) {
    return { active: false, longitudinalDragN: 0, yawMoment: 0, maxCrawlPxS: null };
  }
  const bladePos = clamp01(v.tractorBladePos ?? 0.18);
  if (bladePos <= TRACTOR_BLADE_SPECS.groundContactThreshold) {
    return { active: false, longitudinalDragN: 0, yawMoment: 0, maxCrawlPxS: null };
  }

  const depthFrac = clamp01((bladePos - TRACTOR_BLADE_SPECS.groundContactThreshold) / (1 - TRACTOR_BLADE_SPECS.groundContactThreshold));
  const angleNorm = clampNegPos(v.tractorBladeAngle ?? 0);
  const angleCos = Math.cos(angleNorm * TRACTOR_BLADE_SPECS.maxSwivelRad);
  const speed = v.speed || 0;
  const speedAbs = Math.abs(speed);

  const weather = getEffectiveWeatherWeights(world);
  const hasSnow = (weather.snowCover ?? 0) > 0.08 || (weather.roadSnowCover ?? 0) > 0.08 || (weather.slushLevel ?? 0) > 0.14;

  let surfaceFactor = 0.72;
  if (surfaceType === 'asphalt' || surfaceType === 'concrete') {
    surfaceFactor = hasSnow ? 0.34 : 0.28 + depthFrac * 0.68;
  } else if (surfaceType === 'mud' || surfaceType === 'dirt_road' || surfaceType === 'grass' || surfaceType === 'sand') {
    surfaceFactor = 0.85 + depthFrac * 0.75;
  } else if (surfaceType === 'gravel_road') {
    surfaceFactor = 0.78 + depthFrac * 0.55;
  }

  // Forward push meets heavy resistance; reverse drags blade edge slightly less
  const dirFactor = speed >= 0 ? 1.0 : 0.52;
  const baseForce = totalMassKg * (16.5 + depthFrac * 42.0) * surfaceFactor * angleCos * dirFactor;
  const speedEngagement = Math.min(1.0, speedAbs / 6.0);
  const longitudinalDragN = speedAbs > 0.4 ? Math.sign(speed) * baseForce * speedEngagement : 0;

  // Angled moldboard produces asymmetrical side cut pushing nose slightly away from the leading edge
  const yawSign = speed >= 0 ? -1 : 0.4;
  const yawMoment =
    speedAbs > 3.5 && Math.abs(angleNorm) > 0.1
      ? yawSign * angleNorm * (0.28 + depthFrac * 0.72) * surfaceFactor * Math.min(1.0, speedAbs / 38.0) * totalMassKg * 42.0
      : 0;

  // Deep digging caps free speed to authentic working crawl (~14..26 km/h)
  const maxKmh =
    surfaceType === 'asphalt' || surfaceType === 'concrete'
      ? (hasSnow ? 30 - depthFrac * 10 : 28 - depthFrac * 15)
      : 22 - depthFrac * 11;
  const maxCrawlPxS = maxKmh * 2.0833;

  return {
    active: true,
    longitudinalDragN,
    yawMoment,
    maxCrawlPxS,
  };
}

export function updateTractorBlade(
  vehicle: Vehicle,
  input: InputState | null,
  world: GameWorld,
  dt: number,
  getSurfaceAt?: (x: number, y: number) => { type: SurfaceType },
  player?: Player
): void {
  if (!isTractorWithBlade(vehicle)) return;
  ensureTractorBladeState(vehicle);

  const safeDt = Math.max(0.0001, Math.min(0.05, dt));
  const hasPressure = !!vehicle.engineState?.engineRunning;

  let liftDir = 0;
  let swivelDir = 0;

  if (input && vehicle.isPlayerControlled && hasPressure) {
    if (input.tractorBladeDown) liftDir += 1; // push forward/down -> lower blade toward 1.0
    if (input.tractorBladeUp) liftDir -= 1; // pull back/up -> raise blade toward 0.0
    if (input.tractorBladeLeft) swivelDir -= 1;
    if (input.tractorBladeRight) swivelDir += 1;
  }

  const circuits = (liftDir !== 0 ? 1 : 0) + (swivelDir !== 0 ? 1 : 0);
  const pumpFlow = hasPressure
    ? computePumpFlowFactor(vehicle.engineState?.engineRPM, vehicle.engineTemp ?? 45)
    : 0;
  const hydScale = pumpFlow * computeFlowShare(circuits, false);

  const curPos = vehicle.tractorBladePos ?? 0.18;
  const curAngle = vehicle.tractorBladeAngle ?? 0;

  const liftGroundFactor = liftDir > 0 && curPos > 0.6 ? 0.72 : 1.0;
  const liftCushion = computeEndStopCushion(curPos, liftDir, 0.06);
  const targetPosVel =
    hasPressure && liftDir !== 0
      ? liftDir * LIFT_RATE * hydScale * liftGroundFactor * liftCushion
      : 0;

  // Map -1..+1 angle into 0..1 for symmetrical end-stop cushioning
  const angleNorm01 = (curAngle + 1) * 0.5;
  const angleCushion = computeEndStopCushion(angleNorm01, swivelDir, 0.06);
  const groundSwivelDrag = curPos > 0.65 ? 0.68 : 1.0;
  const targetAngleVel =
    hasPressure && swivelDir !== 0
      ? swivelDir * SWIVEL_RATE * hydScale * groundSwivelDrag * angleCushion
      : 0;

  let nextPosVel = stepHydraulicVelocity(vehicle._tractorBladePosVel ?? 0, targetPosVel, 6.2, 8.8, safeDt);
  let nextAngleVel = stepHydraulicVelocity(vehicle._tractorBladeAngleVel ?? 0, targetAngleVel, 6.5, 9.2, safeDt);

  if (Math.abs(nextPosVel) > 1e-4) {
    const nextPos = clamp01(curPos + nextPosVel * safeDt);
    if ((nextPos <= 0 && nextPosVel < 0) || (nextPos >= 1 && nextPosVel > 0)) nextPosVel = 0;
    vehicle.tractorBladePos = nextPos;
  }
  if (Math.abs(nextAngleVel) > 1e-4) {
    const nextAngle = clampNegPos(curAngle + nextAngleVel * safeDt);
    if ((nextAngle <= -1 && nextAngleVel < 0) || (nextAngle >= 1 && nextAngleVel > 0)) nextAngleVel = 0;
    vehicle.tractorBladeAngle = nextAngle;
  }

  vehicle._tractorBladePosVel = nextPosVel;
  vehicle._tractorBladeAngleVel = nextAngleVel;

  // Decay snow & dirt buildup on moldboard when blade is raised clear of ground
  if (curPos <= TRACTOR_BLADE_SPECS.groundContactThreshold) {
    if ((vehicle._tractorBladeSnowLoad ?? 0) > 0) {
      vehicle._tractorBladeSnowLoad = Math.max(0, (vehicle._tractorBladeSnowLoad ?? 0) - safeDt * 0.25);
    }
    if ((vehicle._tractorBladeSoilLoad ?? 0) > 0) {
      vehicle._tractorBladeSoilLoad = Math.max(0, (vehicle._tractorBladeSoilLoad ?? 0) - safeDt * 0.18);
    }
  }

  if ((vehicle._tractorBladeCooldown ?? 0) > 0) {
    vehicle._tractorBladeCooldown = Math.max(0, (vehicle._tractorBladeCooldown ?? 0) - safeDt);
  }

  // World surface interaction when blade is lowered into contact zone
  const geom = getTractorBladeGeometry(vehicle);
  const vehSpeed = vehicle.speed || 0;
  const speedAbs = Math.abs(vehSpeed);

  if (!geom.isScrapingGround) return;

  const depthFrac = clamp01(
    (geom.bladePos - TRACTOR_BLADE_SPECS.groundContactThreshold) /
      (1 - TRACTOR_BLADE_SPECS.groundContactThreshold)
  );
  const surfC = getSurfaceAt ? getSurfaceAt(geom.worldCenterX, geom.worldCenterY).type : 'dirt_road';
  const surfL = getSurfaceAt ? getSurfaceAt(geom.worldLeftTipX, geom.worldLeftTipY).type : surfC;
  const surfR = getSurfaceAt ? getSurfaceAt(geom.worldRightTipX, geom.worldRightTipY).type : surfC;
  const weather = getEffectiveWeatherWeights(world);
  const roadSnow = weather.roadSnowCover ?? 0;
  const groundSnow = weather.snowCover ?? 0;
  const slush = weather.slushLevel ?? 0;
  const hasSnowOnSurface =
    surfC === 'asphalt' || surfC === 'concrete'
      ? roadSnow > 0.08 || slush > 0.14
      : groundSnow > 0.08 || roadSnow > 0.08 || slush > 0.14;

  const waterDepth = Math.max(
    getUniversalWaterDepthAt(world, geom.worldCenterX, geom.worldCenterY),
    getUniversalWaterDepthAt(world, geom.worldLeftTipX, geom.worldLeftTipY),
    getUniversalWaterDepthAt(world, geom.worldRightTipX, geom.worldRightTipY)
  );

  // Determine trailing windrow wing tip when blade is swiveled
  const trailingWingX =
    geom.sideDischargeSign >= 0 ? geom.worldRightTipX : geom.worldLeftTipX;
  const trailingWingY =
    geom.sideDischargeSign >= 0 ? geom.worldRightTipY : geom.worldLeftTipY;

  const isMoving = speedAbs > 1.8;
  const isDroppingHard = hasPressure && liftDir > 0 && curPos > 0.74;

  // 1. Disperse / push surface puddles & clear/push world stains (sand, soil, snow footprints, spills)
  if (isMoving && world.puddles && world.puddles.length > 0) {
    for (let i = world.puddles.length - 1; i >= 0; i--) {
      const p = world.puddles[i];
      const maxR = Math.max(p.radiusX, p.radiusY);
      const dC = Math.hypot(p.x - geom.worldCenterX, p.y - geom.worldCenterY);
      const dL = Math.hypot(p.x - geom.worldLeftTipX, p.y - geom.worldLeftTipY);
      const dR = Math.hypot(p.x - geom.worldRightTipX, p.y - geom.worldRightTipY);
      if (Math.min(dC, dL, dR) < maxR + 6) {
        const shrink = safeDt * Math.min(24, speedAbs * 0.45) * (0.4 + depthFrac * 0.6);
        p.radiusX = Math.max(0, p.radiusX - shrink);
        p.radiusY = Math.max(0, p.radiusY - shrink * 0.85);
        p.alpha = Math.max(0.05, (p.alpha ?? 0.65) - safeDt * 0.35);

        if (world.particles && world.particles.length < 420 && Math.random() < 0.45) {
          const splashVX =
            geom.worldDischargeX * (22 + Math.random() * 25) +
            Math.cos(vehicle.angle || 0) * vehSpeed * 0.35;
          const splashVY =
            geom.worldDischargeY * (22 + Math.random() * 25) +
            Math.sin(vehicle.angle || 0) * vehSpeed * 0.35;
          world.particles.push({
            x: (geom.worldCenterX + p.x) * 0.5,
            y: (geom.worldCenterY + p.y) * 0.5,
            vx: splashVX,
            vy: splashVY,
            radius: 1.6 + Math.random() * 2.0,
            color: '#93c5fd',
            alpha: 0.72,
            life: 0,
            maxLife: 0.38,
            type: 'water_spray',
          });
        }
        if ((vehicle._waterSpraySoundTimer ?? 0) <= 0) {
          vehicle._waterSpraySoundTimer = 0.28;
          sound.playWaterSpray();
        }
        if (p.radiusX < 2.2 || p.radiusY < 2.2) {
          world.puddles.splice(i, 1);
        }
      }
    }
  }

  // 2. Shallow water bow wave wake when blade enters river or flooded shore
  if (isMoving && waterDepth > 0.03) {
    const fwdX = Math.cos(vehicle.angle || 0) * Math.sign(vehSpeed || 1);
    const fwdY = Math.sin(vehicle.angle || 0) * Math.sign(vehSpeed || 1);
    const wakeVx = (fwdX * 0.7 + geom.worldDischargeX * 0.55) * Math.min(90, speedAbs * 0.9);
    const wakeVy = (fwdY * 0.7 + geom.worldDischargeY * 0.55) * Math.min(90, speedAbs * 0.9);
    emitWaterDisturbance(
      geom.worldCenterX,
      geom.worldCenterY,
      wakeVx,
      wakeVy,
      Math.max(8, geom.effSweepWidthPx * 0.52),
      Math.min(1.0, 0.38 + (speedAbs / 55) * 0.62),
      true,
      `blade_${vehicle.id}`,
      60
    );
    if (world.particles && world.particles.length < 420 && Math.random() < 0.55) {
      world.particles.push({
        x: trailingWingX,
        y: trailingWingY,
        vx: wakeVx * 0.45 + (Math.random() - 0.5) * 18,
        vy: wakeVy * 0.45 + (Math.random() - 0.5) * 18,
        radius: 1.8 + Math.random() * 2.4,
        color: '#bae6fd',
        alpha: 0.75,
        life: 0,
        maxLife: 0.42,
        type: 'water_spray',
      });
    }
  }

  // 3. Push / grade stains (sand heaps, soil heaps, oil/coolant/sewage, snow_footprint)
  if (isMoving && world.stains && world.stains.length > 0) {
    const cosV = Math.cos(vehicle.angle || 0);
    const sinV = Math.sin(vehicle.angle || 0);
    const dirSign = vehSpeed >= 0 ? 1 : -1;
    for (let i = world.stains.length - 1; i >= 0; i--) {
      const st = world.stains[i];
      const dx = st.x - geom.worldCenterX;
      const dy = st.y - geom.worldCenterY;
      const maxReach = geom.effSweepWidthPx * 0.58 + st.radius;
      if (Math.abs(dx) > maxReach + 4 || Math.abs(dy) > maxReach + 4) continue;
      if (Math.hypot(dx, dy) > maxReach) continue;

      if (st.type === 'snow_footprint') {
        world.stains.splice(i, 1);
        continue;
      }

      if (st.type === 'sand' || st.type === 'soil' || st.type === 'sewage') {
        const pushStep = Math.min(28, speedAbs * safeDt * 1.15);
        // Push both forward and toward angled blade trailing wing
        const latFactor = geom.sideDischargeSign !== 0 ? 0.78 : 0.0;
        st.x += cosV * dirSign * pushStep * (1 - latFactor * 0.35) + geom.worldDischargeX * pushStep * latFactor;
        st.y += sinV * dirSign * pushStep * (1 - latFactor * 0.35) + geom.worldDischargeY * pushStep * latFactor;
        // Spread slightly along pass
        st.radius = Math.max(2.0, st.radius - safeDt * 0.65);
        vehicle._tractorBladeSoilLoad = clamp01((vehicle._tractorBladeSoilLoad ?? 0) + safeDt * 0.75);
      } else {
        // Liquid / mud stains smear & thin out beneath scraper edge
        st.radius = Math.max(1.5, st.radius - safeDt * 4.5);
        if (st.radius < 2.2) world.stains.splice(i, 1);
      }
    }
  }

  // 4. Periodic track strips, windrow berms, particles & sound
  if ((vehicle._tractorBladeCooldown ?? 0) > 0) return;

  if (!isMoving && !isDroppingHard) return;
  vehicle._tractorBladeCooldown = isMoving ? 0.085 : 0.24;

  const cosV = Math.cos(vehicle.angle || 0);
  const sinV = Math.sin(vehicle.angle || 0);
  const segLen = isMoving ? Math.max(2.5, Math.min(10, speedAbs * 0.095)) : 2.5;
  const dirSign = vehSpeed >= 0 ? 1 : -1;
  const backX = geom.worldCenterX - cosV * dirSign * (segLen * 0.6);
  const backY = geom.worldCenterY - sinV * dirSign * (segLen * 0.6);
  const frontX = geom.worldCenterX + cosV * dirSign * (segLen * 0.4);
  const frontY = geom.worldCenterY + sinV * dirSign * (segLen * 0.4);

  const isHardPavement =
    (surfC === 'asphalt' || surfC === 'concrete') &&
    surfL !== 'dirt_road' &&
    surfR !== 'dirt_road';

  // Snow plowing on any surface covered with snow/slush
  if (hasSnowOnSurface && waterDepth <= 0.03) {
    vehicle._tractorBladeSnowLoad = clamp01((vehicle._tractorBladeSnowLoad ?? 0) + 0.22);

    if (world.skidMarks) {
      if (world.skidMarks.length >= 2500) world.skidMarks.splice(0, 60);
      // Cleared dark track channel matching blade sweep width
      world.skidMarks.push({
        x1: backX,
        y1: backY,
        x2: frontX,
        y2: frontY,
        alpha: 0.78,
        color: isHardPavement ? '#272a30' : '#4a3525',
        width: geom.effSweepWidthPx * 0.88,
        depth: 0.28 + depthFrac * 0.35,
        surfaceType: surfC,
        treadPattern: 'slick',
        bermColor: 'rgba(226, 232, 240, 0.82)',
        grooveColor: isHardPavement ? '#1f2329' : '#3a2819',
        trackKind: 'snow_rut',
        isSnowy: true,
        isWet: slush > 0.18,
      });

      // Raised displaced snow windrow/berm pushed off the trailing wing
      if (geom.sideDischargeSign !== 0 || depthFrac > 0.15) {
        const bermX1 = trailingWingX - cosV * dirSign * (segLen * 0.65) + geom.worldDischargeX * 1.4;
        const bermY1 = trailingWingY - sinV * dirSign * (segLen * 0.65) + geom.worldDischargeY * 1.4;
        const bermX2 = trailingWingX + cosV * dirSign * (segLen * 0.35) + geom.worldDischargeX * 1.4;
        const bermY2 = trailingWingY + sinV * dirSign * (segLen * 0.35) + geom.worldDischargeY * 1.4;
        world.skidMarks.push({
          x1: bermX1,
          y1: bermY1,
          x2: bermX2,
          y2: bermY2,
          alpha: 0.86,
          color: '#f1f5f9',
          width: 4.8 + depthFrac * 2.2,
          depth: 0.75,
          surfaceType: surfC,
          treadPattern: 'slick',
          bermColor: '#ffffff',
          grooveColor: '#cbd5e1',
          trackKind: 'snow_rut',
          isSnowy: true,
        });
      }
    }

    if (world.particles && world.particles.length < 420 && isMoving) {
      const count = Math.min(4, 1 + Math.floor(speedAbs / 12));
      for (let i = 0; i < count; i++) {
        world.particles.push({
          x: trailingWingX + (Math.random() - 0.5) * 3.5,
          y: trailingWingY + (Math.random() - 0.5) * 3.5,
          vx: geom.worldDischargeX * (18 + Math.random() * 24) + (Math.random() - 0.5) * 14,
          vy: geom.worldDischargeY * (18 + Math.random() * 24) + (Math.random() - 0.5) * 14,
          radius: 1.8 + Math.random() * 2.4,
          color: slush > 0.26 ? '#cbd5e1' : '#f8fafc',
          alpha: 0.88,
          life: 0,
          maxLife: 0.52,
          type: 'snow_spray',
        });
      }
    }
    return;
  }

  // Earth, sand, gravel, mud, grass grading
  if (!isHardPavement && waterDepth <= 0.04) {
    vehicle._tractorBladeSoilLoad = clamp01((vehicle._tractorBladeSoilLoad ?? 0) + 0.18);
    const isSand = surfC === 'sand';
    const isGravel = surfC === 'gravel_road';
    const isMud = surfC === 'mud';
    const grooveColor = isSand ? '#b45309' : isGravel ? '#52525b' : isMud ? '#26170d' : '#3a2614';
    const bermColor = isSand ? '#d97706' : isGravel ? '#71717a' : isMud ? '#3f2818' : '#573b22';

    if (world.skidMarks) {
      if (world.skidMarks.length >= 2500) world.skidMarks.splice(0, 60);
      world.skidMarks.push({
        x1: backX,
        y1: backY,
        x2: frontX,
        y2: frontY,
        alpha: 0.56 + depthFrac * 0.24,
        color: grooveColor,
        width: geom.effSweepWidthPx * 0.86,
        depth: 0.35 + depthFrac * 0.65,
        surfaceType: surfC,
        treadPattern: 'slick',
        bermColor,
        grooveColor,
        trackKind: depthFrac > 0.55 ? 'rut' : 'compaction',
        isWet: isMud || (weather.soilMoisture ?? 0) > 0.45,
      });

      // Earth ridge deposited off trailing angled blade edge when cutting deep
      if (geom.sideDischargeSign !== 0 && depthFrac > 0.25) {
        const bermX1 = trailingWingX - cosV * dirSign * (segLen * 0.6) + geom.worldDischargeX * 1.2;
        const bermY1 = trailingWingY - sinV * dirSign * (segLen * 0.6) + geom.worldDischargeY * 1.2;
        const bermX2 = trailingWingX + cosV * dirSign * (segLen * 0.35) + geom.worldDischargeX * 1.2;
        const bermY2 = trailingWingY + sinV * dirSign * (segLen * 0.35) + geom.worldDischargeY * 1.2;
        world.skidMarks.push({
          x1: bermX1,
          y1: bermY1,
          x2: bermX2,
          y2: bermY2,
          alpha: 0.68,
          color: bermColor,
          width: 3.6 + depthFrac * 1.6,
          depth: 0.55,
          surfaceType: surfC,
          treadPattern: 'slick',
          bermColor,
          grooveColor,
          trackKind: 'rut',
        });
      }
    }

    if (world.particles && world.particles.length < 420 && isMoving) {
      const count = isSand || isGravel ? 2 : 3;
      for (let i = 0; i < count; i++) {
        world.particles.push({
          x: trailingWingX + (Math.random() - 0.5) * 4,
          y: trailingWingY + (Math.random() - 0.5) * 4,
          vx: geom.worldDischargeX * (14 + Math.random() * 20) + (Math.random() - 0.5) * 14,
          vy: geom.worldDischargeY * (14 + Math.random() * 20) + (Math.random() - 0.5) * 14,
          radius: 1.7 + Math.random() * 2.0,
          color: isSand ? '#d97706' : isGravel ? '#78716c' : '#573b22',
          alpha: 0.85,
          life: 0,
          maxLife: 0.48,
          type: isSand || isGravel ? 'dust' : 'mud_clod',
        });
      }
    }
    return;
  }

  // Dry hard pavement (asphalt / concrete): hard cutting edge scrape -> sparks & gentle warning on heavy drop
  if (isHardPavement && (geom.bladePos > 0.84 || isDroppingHard)) {
    if (world.skidMarks && isMoving) {
      if (world.skidMarks.length >= 2500) world.skidMarks.splice(0, 60);
      world.skidMarks.push({
        x1: backX,
        y1: backY,
        x2: frontX,
        y2: frontY,
        alpha: 0.24 + depthFrac * 0.2,
        color: '#64748b',
        width: geom.effSweepWidthPx * 0.8,
        depth: 0.12,
        surfaceType: surfC,
        treadPattern: 'slick',
        trackKind: 'compaction',
      });
    }
    if (world.particles && world.particles.length < 420 && speedAbs > 6.5) {
      for (let s = 0; s < 3; s++) {
        const tipX = s % 2 === 0 ? geom.worldLeftTipX : geom.worldRightTipX;
        const tipY = s % 2 === 0 ? geom.worldLeftTipY : geom.worldRightTipY;
        world.particles.push({
          x: (tipX + geom.worldCenterX) * 0.5 + (Math.random() - 0.5) * 5,
          y: (tipY + geom.worldCenterY) * 0.5 + (Math.random() - 0.5) * 5,
          vx: -cosV * dirSign * (18 + Math.random() * 24) + (Math.random() - 0.5) * 20,
          vy: -sinV * dirSign * (18 + Math.random() * 24) + (Math.random() - 0.5) * 20,
          radius: 1.35,
          color: Math.random() < 0.5 ? '#fde047' : '#fb923c',
          alpha: 0.95,
          life: 0,
          maxLife: 0.26,
          type: 'spark',
        });
      }
      if (player && player.currentVehicleId === vehicle.id && Math.random() < 0.08) {
        addPlayerNotification(player, 'Нож отвала искрит по асфальту — приподнимите отвал', 'warning');
      }
    }
  }
}
