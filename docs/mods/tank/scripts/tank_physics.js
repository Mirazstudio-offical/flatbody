const {
  PX_PER_M,
  SPEED_KMH_TO_PX_S,
  PX_S_TO_SPEED_KMH,
  SHELL_SPECS,
  getEngineDef,
  getTransmissionDef
} = require('scripts/tank_config.js');
const {
  normalizeAngle,
  solveElevationForDistance,
  spawnTankShell,
  spawnCoaxRound
} = require('scripts/tank_ballistics.js');
const {
  playCannonFire,
  playAutoloader,
  playCoaxShot,
  playEngineTick
} = require('scripts/tank_audio.js');

function getTankTurretWorldAngle(veh, t) {
  return (veh.angle || 0) + (t.turretAngle || 0);
}

function getTankMuzzleWorldPos(veh, t) {
  const hullCos = Math.cos(veh.angle || 0);
  const hullSin = Math.sin(veh.angle || 0);
  // Turret pivot slightly forward of hull center (+3px)
  const pivotX = veh.x + hullCos * 3;
  const pivotY = veh.y + hullSin * 3;
  const turWorld = getTankTurretWorldAngle(veh, t);
  const barrelLenPx = 46 - (t.recoilOffset || 0);
  return {
    pivotX,
    pivotY,
    turWorld,
    muzzleX: pivotX + Math.cos(turWorld) * barrelLenPx,
    muzzleY: pivotY + Math.sin(turWorld) * barrelLenPx,
    coaxX: pivotX + Math.cos(turWorld) * 20 - Math.sin(turWorld) * 3.5,
    coaxY: pivotY + Math.sin(turWorld) * 20 + Math.cos(turWorld) * 3.5
  };
}

function applyTankPowertrain(veh, t, engineId, transmissionId) {
  const engDef = getEngineDef(engineId || t.engineId);
  const trnDef = getTransmissionDef(transmissionId || t.transmissionId);
  t.engineId = engDef.id;
  t.transmissionId = trnDef.id;

  if (!veh.engineState) return;
  const es = veh.engineState;
  es.engineId = engDef.id;
  es.transmissionId = trnDef.id;
  es.tuneId = 'tune_stock';
  es.turboKitId = engDef.turbo ? engDef.turbo.id : 'trb_none';
  es.idleRPM = engDef.idleRPM;
  es.redlineRPM = engDef.redlineRPM;
  es.maxRPMLimit = engDef.maxRPM;
  es.powerMult = engDef.powerMult;
  es.consumptionMult = engDef.consumptionMult;
  es.heatMult = engDef.heatMult;
  es.rpmResponseMult = engDef.rpmResponseMult;
  es.transmissionType = trnDef.transmissionType;
  es.transmissionKind = trnDef.kind;
  es.transmissionEfficiency = trnDef.efficiency;
  es.gearRatios = trnDef.ratios.slice();
  es.finalDriveRatio = trnDef.finalDrive;
  es.hasTransferCase = trnDef.hasTransferCase;
  if (trnDef.hasTransferCase && !es.transferCaseMode) {
    es.transferCaseMode = 'HIGH';
  }
  if (trnDef.transmissionType === 'AUTO') {
    if (!es.autoGearMode) es.autoGearMode = veh.isParked ? 'P' : 'D';
  } else {
    es.autoGearMode = undefined;
  }
  if (es.currentGear > es.gearRatios.length - 2) {
    es.currentGear = es.gearRatios.length - 2;
  }
  es.turboSpec = engDef.turbo
    ? {
        id: engDef.turbo.id,
        nameRu: engDef.turbo.nameRu,
        boostMax: engDef.turbo.boostMax,
        spoolRPM: engDef.turbo.spoolRPM,
        lagRate: engDef.turbo.lagRate,
        isSupercharged: !!engDef.turbo.isSupercharged,
        isTwin: false
      }
    : null;
  if (!es.turboSpec) es.turboBoost = 0;

  veh.requiredFuel = 'diesel';
  if (veh.fuelSystem) {
    veh.fuelSystem.fuelType = 'diesel';
    veh.fuelSystem.octaneNumber = 45;
  }
  veh.powertrainLabel = `${engDef.shortRu} | ${trnDef.shortRu}`;
}

function syncTankPowertrain(veh, t) {
  if (!veh || !veh.engineState || !t) return;
  const es = veh.engineState;
  const trnDef = getTransmissionDef(t.transmissionId);
  if (
    es.engineId !== t.engineId ||
    es.transmissionId !== t.transmissionId ||
    !Array.isArray(es.gearRatios) ||
    es.gearRatios.length !== trnDef.ratios.length ||
    es.transmissionType !== trnDef.transmissionType
  ) {
    applyTankPowertrain(veh, t, t.engineId, t.transmissionId);
  }
}

function fireMainCannon(veh, t, world, player) {
  if (!veh || !t || t.reloadTimer > 0) return false;
  const spec = SHELL_SPECS[t.selectedShell] || SHELL_SPECS.apfsds;
  const count = t.ammo[spec.id] || 0;
  if (count <= 0) {
    game.notify(`Боекомплект ${spec.shortRu} пуст. Пополните у зарядного люка БК`);
    t.reloadTimer = 0.4;
    return false;
  }

  t.ammo[spec.id] = count - 1;
  t.reloadTimer = t.reloadDuration;
  t.recoilOffset = 8.5;
  t.muzzleFlashTimer = 0.14;

  const pos = getTankMuzzleWorldPos(veh, t);
  spawnTankShell(veh, t, pos.muzzleX, pos.muzzleY, pos.turWorld, t.gunElevationDeg, spec, veh.id);

  playCannonFire();
  setTimeout(() => playAutoloader(), 450);

  // Newtonian recoil impulse on 41.5t chassis
  const cosT = Math.cos(pos.turWorld);
  const sinT = Math.sin(pos.turWorld);
  const recoilDv = spec.recoilImpulse || 26;
  veh.vx = (veh.vx || 0) - cosT * recoilDv;
  veh.vy = (veh.vy || 0) - sinT * recoilDv;
  const cosH = Math.cos(veh.angle || 0);
  const sinH = Math.sin(veh.angle || 0);
  veh.speed = (veh.vx || 0) * cosH + (veh.vy || 0) * sinH;
  const turretSin = Math.sin(t.turretAngle || 0);
  veh.angularVelocity = (veh.angularVelocity || 0) - turretSin * 0.22;

  // Muzzle blast particles & camera kick
  if (world && world.particles) {
    for (let i = 0; i < 10; i++) {
      const spread = (Math.random() - 0.5) * 0.65;
      const spd = 90 + Math.random() * 210;
      world.particles.push({
        x: pos.muzzleX,
        y: pos.muzzleY,
        vx: Math.cos(pos.turWorld + spread) * spd,
        vy: Math.sin(pos.turWorld + spread) * spd,
        radius: 6 + Math.random() * 8,
        color: i < 4 ? '#fef08a' : '#cbd5e1',
        alpha: 0.9,
        initialAlpha: 0.9,
        life: 0,
        maxLife: i < 4 ? 0.18 : 0.65,
        type: i < 4 ? 'flame' : 'engine_smoke'
      });
    }
  }
  const cam = game.core.camera;
  if (cam) {
    cam.shakeTimer = Math.max(cam.shakeTimer || 0, 0.28);
    cam.shakeIntensity = Math.max(cam.shakeIntensity || 0, 9.5);
  }
  return true;
}

function fireCoax(veh, t, world) {
  if (!veh || !t || t.coaxCooldown > 0) return false;
  if ((t.coaxAmmo || 0) <= 0) return false;

  t.coaxAmmo -= 1;
  t.coaxCooldown = 0.085; // ~700 RPM
  const pos = getTankMuzzleWorldPos(veh, t);
  spawnCoaxRound(veh, pos.coaxX, pos.coaxY, pos.turWorld, veh.id);
  playCoaxShot();

  if (world && world.particles && Math.random() < 0.5) {
    world.particles.push({
      x: pos.coaxX,
      y: pos.coaxY,
      vx: Math.cos(pos.turWorld) * 140,
      vy: Math.sin(pos.turWorld) * 140,
      radius: 2.2,
      color: '#fef08a',
      alpha: 0.9,
      life: 0,
      maxLife: 0.09,
      type: 'spark'
    });
  }
  return true;
}

function stepTankVehicle(veh, t, input, world, player, dt, controlState) {
  if (!veh || !t) return;
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  syncTankPowertrain(veh, t);

  const es = veh.engineState;
  const engDef = getEngineDef(t.engineId);
  const trnDef = getTransmissionDef(t.transmissionId);

  // Sync MTO hoodOpen with tank mtoOpen
  if (es) {
    t.mtoOpen = !!es.hoodOpen;
  }

  // Cooldowns & recoil recovery
  if (t.reloadTimer > 0) t.reloadTimer = Math.max(0, t.reloadTimer - safeDt);
  if (t.recoilOffset > 0) t.recoilOffset = Math.max(0, t.recoilOffset - safeDt * 19);
  if (t.muzzleFlashTimer > 0) t.muzzleFlashTimer = Math.max(0, t.muzzleFlashTimer - safeDt);
  if (t.coaxCooldown > 0) t.coaxCooldown = Math.max(0, t.coaxCooldown - safeDt);

  // Per-transmission top speed & fast reverse clamp (e.g. БКП-4R 46 km/h reverse)
  const maxFwdPx = (trnDef.maxSpeedKmh || 65) * SPEED_KMH_TO_PX_S * Math.pow(Math.max(0.6, engDef.powerMult || 1), 0.25);
  const maxRevPx = (trnDef.reverseMaxSpeedKmh || 18) * SPEED_KMH_TO_PX_S;
  if (veh.speed > maxFwdPx) {
    veh.speed = maxFwdPx;
    veh.vx = Math.cos(veh.angle) * veh.speed;
    veh.vy = Math.sin(veh.angle) * veh.speed;
  } else if (veh.speed < -maxRevPx) {
    veh.speed = -maxRevPx;
    veh.vx = Math.cos(veh.angle) * veh.speed;
    veh.vy = Math.sin(veh.angle) * veh.speed;
  }

  // Track damage asymmetric pull & speed limit
  const trackMin = Math.min(t.trackLHealth, t.trackRHealth);
  if (trackMin < 20) {
    const cap = 14 * SPEED_KMH_TO_PX_S;
    if (Math.abs(veh.speed) > cap) {
      veh.speed *= Math.pow(0.7, safeDt * 10);
      veh.vx = Math.cos(veh.angle) * veh.speed;
      veh.vy = Math.sin(veh.angle) * veh.speed;
    }
    if (Math.abs(veh.speed) > 4) {
      const pull = t.trackLHealth < t.trackRHealth ? -1 : 1;
      veh.angularVelocity = (veh.angularVelocity || 0) + pull * 0.45 * safeDt;
    }
  }

  // Tracked differential steering & pivot turning on the spot
  const isDrivingThisTank = !!(veh.isPlayerControlled && player && player.isInVehicle && player.currentVehicleId === veh.id);
  let steerAxis = 0;
  if (isDrivingThisTank && input) {
    if (typeof input.steeringAxis === 'number' && Math.abs(input.steeringAxis) > 0.05) {
      steerAxis = Math.max(-1, Math.min(1, input.steeringAxis));
    } else if (input.left) {
      steerAxis = -1;
    } else if (input.right) {
      steerAxis = 1;
    }
  }

  const hullPrevAngle = veh.angle || 0;
  if (isDrivingThisTank && es && es.engineRunning && Math.abs(steerAxis) > 0.05 && trackMin >= 10) {
    const absSpdKmh = Math.abs(veh.speed || 0) * PX_S_TO_SPEED_KMH;
    // Pivot turn authority strongest at low speed (neutral steer!) + track assist while moving
    const pivotAuthority = absSpdKmh < 20 ? (1.0 - absSpdKmh / 24) * 1.15 : 0.35;
    const targetYaw = steerAxis * pivotAuthority * (engDef.powerMult >= 1.4 ? 1.18 : 1.0);
    veh.angularVelocity = (veh.angularVelocity || 0) + (targetYaw - (veh.angularVelocity || 0)) * Math.min(1, safeDt * 7.5);
    if (absSpdKmh < 8 && es.engineRPM < es.idleRPM + 420) {
      es.engineRPM = Math.min(es.redlineRPM, es.engineRPM + 520 * safeDt);
    }
  }

  // Track tread animation & dual track marks
  const cosH = Math.cos(veh.angle || 0);
  const sinH = Math.sin(veh.angle || 0);
  const vLong = (veh.vx || 0) * cosH + (veh.vy || 0) * sinH;
  const yaw = veh.angularVelocity || 0;
  const halfTrack = 14.5;
  const vL = vLong - yaw * halfTrack;
  const vR = vLong + yaw * halfTrack;
  t.trackPhaseL = (t.trackPhaseL + vL * safeDt * 0.25) % 8;
  t.trackPhaseR = (t.trackPhaseR + vR * safeDt * 0.25) % 8;

  if (world && world.skidMarks && (Math.abs(vL) > 8 || Math.abs(vR) > 8)) {
    t.skidAccumL += Math.abs(vL) * safeDt;
    t.skidAccumR += Math.abs(vR) * safeDt;
    if (t.skidAccumL > 7) {
      t.skidAccumL = 0;
      const lx = veh.x - cosH * 20 - sinH * (-halfTrack);
      const ly = veh.y - sinH * 20 + cosH * (-halfTrack);
      world.skidMarks.push({
        x: lx, y: ly,
        angle: veh.angle,
        width: 5.5,
        length: 7,
        alpha: 0.22,
        life: 0,
        maxLife: 24,
        color: '#1e293b'
      });
      if (world.skidMarks.length > 900) world.skidMarks.shift();
    }
    if (t.skidAccumR > 7) {
      t.skidAccumR = 0;
      const rx = veh.x - cosH * 20 - sinH * halfTrack;
      const ry = veh.y - sinH * 20 + cosH * halfTrack;
      world.skidMarks.push({
        x: rx, y: ry,
        angle: veh.angle,
        width: 5.5,
        length: 7,
        alpha: 0.22,
        life: 0,
        maxLife: 24,
        color: '#1e293b'
      });
      if (world.skidMarks.length > 900) world.skidMarks.shift();
    }
  }

  // Turret azimuth & stabilizer physics
  const hasPower = es && (es.engineRunning || (es.batteryCharge || 0) > 8);
  const ringFactor = Math.max(0.25, (t.turretRingHealth || 100) / 100);
  const maxTraverseRate = (hasPower ? 0.88 : 0.22) * ringFactor;

  if (isDrivingThisTank && controlState) {
    // Engine audio tick
    if (es && es.engineRunning) {
      playEngineTick(es.engineRPM || 650, engDef, true);
    }

    if (t.crewMode !== 'driver') {
      if (Math.abs(controlState.manualSlew) > 0.05) {
        // Direct keyboard / touch pad manual slew
        t.turretAngle = normalizeAngle((t.turretAngle || 0) + controlState.manualSlew * maxTraverseRate * safeDt);
        t.targetTurretWorldAngle = normalizeAngle((veh.angle || 0) + t.turretAngle);
      } else if (controlState.aimWorldX !== null && controlState.aimWorldY !== null) {
        const pivotX = veh.x + cosH * 3;
        const pivotY = veh.y + sinH * 3;
        const dx = controlState.aimWorldX - pivotX;
        const dy = controlState.aimWorldY - pivotY;
        const distPx = Math.hypot(dx, dy);
        if (distPx > 8) {
          const desiredWorld = Math.atan2(dy, dx);
          t.targetTurretWorldAngle = desiredWorld;
          const curWorld = getTankTurretWorldAngle(veh, t);
          const diff = normalizeAngle(desiredWorld - curWorld);
          const step = Math.sign(diff) * Math.min(Math.abs(diff), maxTraverseRate * safeDt);
          t.turretAngle = normalizeAngle((t.turretAngle || 0) + step);
        }
        // Laser rangefinder auto-elevation
        if (t.laserRangefinderOn) {
          const barrelBaseDistM = 4.6;
          const targetDistM = Math.max(8, distPx / PX_PER_M - barrelBaseDistM);
          t.aimDistanceM = targetDistM;
          const spec = SHELL_SPECS[t.selectedShell] || SHELL_SPECS.apfsds;
          t.gunElevationDeg = solveElevationForDistance(targetDistM, spec);
        }
      } else if (t.stabilizerOn && t.targetTurretWorldAngle !== null) {
        // Keep world azimuth steady when hull rotates
        const curWorld = getTankTurretWorldAngle(veh, t);
        const diff = normalizeAngle(t.targetTurretWorldAngle - curWorld);
        const step = Math.sign(diff) * Math.min(Math.abs(diff), maxTraverseRate * safeDt);
        t.turretAngle = normalizeAngle((t.turretAngle || 0) + step);
      }

      if (Math.abs(controlState.manualElev) > 0.05) {
        t.laserRangefinderOn = false;
        t.gunElevationDeg = Math.max(-5, Math.min(16, (t.gunElevationDeg || 1.5) + controlState.manualElev * 6.0 * safeDt));
      }

      // Coaxial MG continuous fire while held
      if (controlState.firingCoax) {
        fireCoax(veh, t, world);
      }
    }
  } else if (t.stabilizerOn && t.targetTurretWorldAngle !== null) {
    // Passive stabilizer hold
    const dHull = normalizeAngle((veh.angle || 0) - hullPrevAngle);
    t.turretAngle = normalizeAngle((t.turretAngle || 0) - dHull);
  }
}

module.exports = {
  getTankTurretWorldAngle,
  getTankMuzzleWorldPos,
  applyTankPowertrain,
  syncTankPowertrain,
  fireMainCannon,
  fireCoax,
  stepTankVehicle
};
