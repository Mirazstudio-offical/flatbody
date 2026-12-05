const { PX_PER_M, SHELL_SPECS, COAX_SPEC, TANK_TYPE } = require('scripts/tank_config.js');
const { playExplosion, playRicochet } = require('scripts/tank_audio.js');

const GRAVITY = 9.81; // m/s^2
const MUZZLE_HEIGHT_M = 2.15;

const activeShells = [];
const activeCraters = [];
const activeWaves = [];

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function getWindVectorMs(world) {
  const w = world && world.wind;
  if (!w) return { wx: 0, wy: 0 };
  if (typeof w.vx === 'number' && typeof w.vy === 'number') {
    return { wx: w.vx * 0.1, wy: w.vy * 0.1 };
  }
  const spd = typeof w.speed === 'number' ? w.speed : 0;
  const dir = typeof w.direction === 'number' ? w.direction : 0;
  return { wx: Math.cos(dir) * spd * 0.3, wy: Math.sin(dir) * spd * 0.3 };
}

/**
 * Forward-integrates a 3D ballistic trajectory (with air drag & gravity)
 * to compute exact horizontal range (m) for a given barrel elevation angle (deg).
 */
function simulateRangeForElevation(elevDeg, spec, targetZ) {
  const rad = (elevDeg * Math.PI) / 180;
  let r = 0;
  let z = MUZZLE_HEIGHT_M;
  let vr = Math.cos(rad) * spec.muzzleVelMs;
  let vz = Math.sin(rad) * spec.muzzleVelMs;
  const dt = 0.015;
  const tz = targetZ !== undefined ? targetZ : 0.6;
  for (let i = 0; i < 400; i++) {
    const vMag = Math.hypot(vr, vz);
    const drag = spec.dragCoeff * vMag;
    const prevR = r;
    const prevZ = z;
    vr -= vr * drag * dt;
    vz -= (GRAVITY + vz * drag) * dt;
    r += vr * dt;
    z += vz * dt;
    if (vz < 0 && z <= tz) {
      const frac = (prevZ - tz) / Math.max(0.001, prevZ - z);
      return prevR + (r - prevR) * Math.max(0, Math.min(1, frac));
    }
  }
  return r;
}

/**
 * Solves exact barrel elevation angle (deg) via bisection for a given range (m).
 */
function solveElevationForDistance(distanceM, spec) {
  const d = Math.max(5, Math.min(450, distanceM));
  let lo = -5.0;
  let hi = 16.0;
  for (let it = 0; it < 12; it++) {
    const mid = (lo + hi) * 0.5;
    const r = simulateRangeForElevation(mid, spec, 0.7);
    if (r < d) lo = mid;
    else hi = mid;
  }
  return (lo + hi) * 0.5;
}

/**
 * Predicts exact world landing coordinates (x, y) & flight time for reticle display.
 */
function predictImpactPoint(muzzleX, muzzleY, azimuth, elevDeg, spec, world) {
  const rad = (elevDeg * Math.PI) / 180;
  const wind = getWindVectorMs(world);
  let xM = muzzleX / PX_PER_M;
  let yM = muzzleY / PX_PER_M;
  let zM = MUZZLE_HEIGHT_M;
  const cosA = Math.cos(azimuth);
  const sinA = Math.sin(azimuth);
  let vx = cosA * Math.cos(rad) * spec.muzzleVelMs;
  let vy = sinA * Math.cos(rad) * spec.muzzleVelMs;
  let vz = Math.sin(rad) * spec.muzzleVelMs;
  const dt = 0.02;
  let t = 0;

  for (let i = 0; i < 250; i++) {
    const relVx = vx - wind.wx;
    const relVy = vy - wind.wy;
    const vMag = Math.hypot(relVx, relVy, vz);
    const drag = spec.dragCoeff * vMag;
    const prevX = xM;
    const prevY = yM;
    const prevZ = zM;
    vx -= relVx * drag * dt;
    vy -= relVy * drag * dt;
    vz -= (GRAVITY + vz * drag) * dt;
    xM += vx * dt;
    yM += vy * dt;
    zM += vz * dt;
    t += dt;
    if (vz < 0 && zM <= 0.5) {
      const f = Math.max(0, Math.min(1, (prevZ - 0.5) / Math.max(0.001, prevZ - zM)));
      return {
        x: (prevX + (xM - prevX) * f) * PX_PER_M,
        y: (prevY + (yM - prevY) * f) * PX_PER_M,
        timeS: t
      };
    }
  }
  return { x: xM * PX_PER_M, y: yM * PX_PER_M, timeS: t };
}

function segmentAABBHit(x1, y1, x2, y2, minX, minY, maxX, maxY) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tmin = 0;
  let tmax = 1;
  let nx = 0;
  let ny = 0;

  if (Math.abs(dx) < 1e-8) {
    if (x1 < minX || x1 > maxX) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - x1) * inv;
    let t2 = (maxX - x1) * inv;
    let snx = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; snx = 1; }
    if (t1 > tmin) { tmin = t1; nx = snx; ny = 0; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (y1 < minY || y1 > maxY) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - y1) * inv;
    let t2 = (maxY - y1) * inv;
    let sny = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; sny = 1; }
    if (t1 > tmin) { tmin = t1; nx = 0; ny = sny; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }

  return { t: tmin, nx, ny };
}

function segmentVehicleOBBHit(x1, y1, x2, y2, veh) {
  const cos = Math.cos(veh.angle || 0);
  const sin = Math.sin(veh.angle || 0);
  const dx1 = x1 - veh.x;
  const dy1 = y1 - veh.y;
  const dx2 = x2 - veh.x;
  const dy2 = y2 - veh.y;
  const lx1 = dx1 * cos + dy1 * sin;
  const ly1 = -dx1 * sin + dy1 * cos;
  const lx2 = dx2 * cos + dy2 * sin;
  const ly2 = -dx2 * sin + dy2 * cos;
  const halfL = (veh.length || 44) * 0.5;
  const halfW = (veh.width || 20) * 0.5;
  const hit = segmentAABBHit(lx1, ly1, lx2, ly2, -halfL, -halfW, halfL, halfW);
  if (!hit) return null;
  const wnx = hit.nx * cos - hit.ny * sin;
  const wny = hit.nx * sin + hit.ny * cos;
  return {
    t: hit.t,
    nx: wnx,
    ny: wny,
    localX: lx1 + (lx2 - lx1) * hit.t,
    localY: ly1 + (ly2 - ly1) * hit.t
  };
}

function segmentCircleHitT(x1, y1, x2, y2, cx, cy, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const fx = x1 - cx;
  const fy = y1 - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-8) return null;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  const t2 = (-b + disc) / (2 * a);
  if (t2 >= 0 && t2 <= 1) return t2;
  return null;
}

function spawnTankShell(tankVeh, tankState, muzzleX, muzzleY, azimuth, elevDeg, spec, ownerId) {
  const rad = (elevDeg * Math.PI) / 180;
  const cosA = Math.cos(azimuth);
  const sinA = Math.sin(azimuth);
  const horizSpeed = Math.cos(rad) * spec.muzzleVelMs;
  const vz = Math.sin(rad) * spec.muzzleVelMs;

  // Add tank hull velocity to projectile velocity (Galilean relativity)
  const hullVxMs = (tankVeh.vx || 0) / PX_PER_M;
  const hullVyMs = (tankVeh.vy || 0) / PX_PER_M;

  activeShells.push({
    id: 'ts_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    specId: spec.id,
    spec,
    ownerId: ownerId || tankVeh.id,
    x: muzzleX,
    y: muzzleY,
    prevX: muzzleX,
    prevY: muzzleY,
    zM: MUZZLE_HEIGHT_M,
    vxMs: cosA * horizSpeed + hullVxMs,
    vyMs: sinA * horizSpeed + hullVyMs,
    vzMs: vz,
    azimuth,
    massKg: spec.massKg,
    dragCoeff: spec.dragCoeff,
    penetrationMm: spec.penetrationMm,
    ricochetCount: 0,
    maxRicochets: spec.id === 'apfsds' ? 2 : 1,
    hitIds: [],
    age: 0,
    maxAge: 4.5,
    alive: true,
    isCoax: spec.id === 'coax'
  });

  // Sabot petals visual for APFSDS
  const world = game.core.world;
  if (world && world.particles && spec.id === 'apfsds') {
    for (let s = -1; s <= 1; s += 2) {
      const petalAng = azimuth + s * 0.18;
      world.particles.push({
        x: muzzleX + cosA * 10,
        y: muzzleY + sinA * 10,
        vx: Math.cos(petalAng) * 320,
        vy: Math.sin(petalAng) * 320,
        radius: 1.8,
        color: '#94a3b8',
        alpha: 0.95,
        life: 0,
        maxLife: 0.55,
        type: 'debris'
      });
    }
  }
}

function spawnCoaxRound(tankVeh, muzzleX, muzzleY, azimuth, ownerId) {
  const spread = (Math.random() - 0.5) * COAX_SPEC.spreadRad;
  const az = azimuth + spread;
  const spec = {
    ...COAX_SPEC,
    blastRadiusM: 0,
    blastDamage: 0,
    shrapnelCount: 0,
    overPenetrate: false,
    smokeAmount: 0
  };
  spawnTankShell(tankVeh, null, muzzleX, muzzleY, az, 0.3, spec, ownerId);

  // Brass casing eject
  const world = game.core.world;
  if (world && world.shellCasings) {
    const ejectAng = az + Math.PI * 0.5;
    world.shellCasings.push({
      x: muzzleX - Math.cos(az) * 18,
      y: muzzleY - Math.sin(az) * 18,
      z: 18,
      vx: Math.cos(ejectAng) * (32 + Math.random() * 18),
      vy: Math.sin(ejectAng) * (32 + Math.random() * 18),
      vz: 45 + Math.random() * 20,
      angle: Math.random() * Math.PI * 2,
      angularVel: (Math.random() - 0.5) * 18,
      lengthPx: 3.2,
      widthPx: 1.2,
      color: '#eab308',
      rimColor: '#ca8a04',
      life: 0,
      maxLife: 8,
      bounces: 0
    });
  }
}

function deformVehicleAtHit(veh, hitX, hitY, localX, localY, dirX, dirY, impulsePx, damageAmt, ignite) {
  const dmg = veh.damage;
  if (dmg) {
    const halfL = (veh.length || 44) * 0.5;
    const halfW = (veh.width || 20) * 0.5;
    if (localX > halfL * 0.35) dmg.frontCrumple = Math.min(halfL * 0.65, (dmg.frontCrumple || 0) + damageAmt * 0.08);
    else if (localX < -halfL * 0.35) dmg.rearCrumple = Math.min(halfL * 0.5, (dmg.rearCrumple || 0) + damageAmt * 0.08);
    if (localY < -halfW * 0.3) dmg.leftDent = Math.min(halfW * 0.6, (dmg.leftDent || 0) + damageAmt * 0.07);
    else if (localY > halfW * 0.3) dmg.rightDent = Math.min(halfW * 0.6, (dmg.rightDent || 0) + damageAmt * 0.07);

    if (Array.isArray(dmg.deformedVertices)) {
      for (let i = 0; i < dmg.deformedVertices.length; i++) {
        const dv = dmg.deformedVertices[i];
        const d = Math.hypot(dv.localX - localX, dv.localY - localY);
        if (d < 16) {
          const w = (1 - d / 16) * Math.min(6.5, damageAmt * 0.08);
          const cos = Math.cos(veh.angle || 0);
          const sin = Math.sin(veh.angle || 0);
          const ldx = dirX * cos + dirY * sin;
          const ldy = -dirX * sin + dirY * cos;
          dv.offsetX = Math.max(-8, Math.min(8, (dv.offsetX || 0) + ldx * w));
          dv.offsetY = Math.max(-8, Math.min(8, (dv.offsetY || 0) + ldy * w));
          dv.plasticStrain = Math.min(1, (dv.plasticStrain || 0) + 0.35);
        }
      }
    }

    if (ignite || damageAmt > 95) {
      dmg.engineSmoking = true;
      if (localX > 0) dmg.engineFire = true;
      else dmg.fuelTankFire = true;
      dmg.fireIntensity = Math.max(dmg.fireIntensity || 0, 0.9);
      dmg.underHoodSmolder = true;
    }
  }

  if (veh.engineState && damageAmt > 40) {
    veh.engineState.engineHealth = Math.max(0, (veh.engineState.engineHealth ?? 100) - damageAmt * 0.45);
    if (localX > 0) veh.engineState.radiatorPunctured = true;
    if (veh.engineState.engineHealth <= 15) {
      veh.engineState.engineRunning = false;
      veh.engineState.isSeized = true;
    }
  }

  // Momentum transfer to hit vehicle
  const mass = Math.max(800, veh.mass || 1400);
  const dv = impulsePx * (1400 / mass);
  veh.vx = (veh.vx || 0) + dirX * dv;
  veh.vy = (veh.vy || 0) + dirY * dv;
  veh.speed = Math.hypot(veh.vx, veh.vy) * (veh.vx * Math.cos(veh.angle) + veh.vy * Math.sin(veh.angle) >= 0 ? 1 : -1);
  const torqueArm = (hitX - veh.x) * dirY - (hitY - veh.y) * dirX;
  veh.angularVelocity = (veh.angularVelocity || 0) + (torqueArm * dv) / Math.max(600, (veh.length || 44) * (veh.width || 20));
  veh.isParked = false;
}

function applyDamageToTank(veh, localX, localY, penMm, damageAmt) {
  const t = veh._tank;
  if (!t) return false;
  const halfL = (veh.length || 74) * 0.5;
  const halfW = (veh.width || 38) * 0.5;

  // Check ERA skirt protection on sides
  if (Math.abs(localY) > halfW * 0.65) {
    const sideOffset = localY < 0 ? 0 : 4;
    const idx = Math.max(0, Math.min(3, Math.floor(((localX + halfL) / (halfL * 2)) * 4)));
    if (t.eraBlocks[sideOffset + idx]) {
      t.eraBlocks[sideOffset + idx] = false;
      // ERA mitigates 65% of penetration
      if (penMm * 0.35 < 240) {
        return false; // Defeated by Kontact-5 ERA!
      }
    }
    // Track hit check
    if (localY < 0) t.trackLHealth = Math.max(0, t.trackLHealth - damageAmt * 0.32);
    else t.trackRHealth = Math.max(0, t.trackRHealth - damageAmt * 0.32);
  }

  // Front composite glacis = ~480mm RHA, Side = ~85mm, Rear = ~50mm
  const armorMm = localX > halfL * 0.45 ? 480 : (localX < -halfL * 0.5 ? 55 : 95);
  if (penMm < armorMm) return false;

  t.hullArmorHealth = Math.max(0, t.hullArmorHealth - damageAmt * 0.22);
  if (Math.abs(localX) < 14) {
    t.turretRingHealth = Math.max(0, t.turretRingHealth - damageAmt * 0.25);
  }
  return true;
}

function detonateShell(world, x, y, spec, dirX, dirY, ownerId) {
  const radiusPx = (spec.blastRadiusM || 2) * PX_PER_M;
  const cam = game.core.camera;

  if (spec.smokeAmount > 0) {
    // Smoke screen deployment
    playExplosion(0.25);
    if (world.particles) {
      for (let i = 0; i < spec.smokeAmount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 12 + Math.random() * 58;
        world.particles.push({
          x: x + Math.cos(ang) * (Math.random() * 14),
          y: y + Math.sin(ang) * (Math.random() * 14),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          radius: 18 + Math.random() * 18,
          color: Math.random() < 0.5 ? '#e2e8f0' : '#cbd5e1',
          alpha: 0.92,
          initialAlpha: 0.92,
          life: 0,
          maxLife: 10.0 + Math.random() * 5.0,
          type: 'engine_smoke'
        });
      }
    }
    return;
  }

  playExplosion(Math.min(0.65, 0.22 + (spec.blastRadiusM || 2) * 0.035));

  if (cam) {
    const distCam = Math.hypot(cam.x - x, cam.y - y);
    if (distCam < 900) {
      const falloff = Math.max(0.15, 1 - distCam / 900);
      cam.shakeTimer = Math.max(cam.shakeTimer || 0, 0.35 + (spec.blastRadiusM || 2) * 0.04);
      cam.shakeIntensity = Math.max(cam.shakeIntensity || 0, (8 + (spec.blastRadiusM || 2) * 1.6) * falloff);
    }
  }

  // Crater + shockwave visual
  if (spec.blastRadiusM >= 2.0) {
    activeCraters.push({ x, y, r: Math.max(8, Math.min(34, radiusPx * 0.28)), age: 0, maxAge: 90 });
    if (activeCraters.length > 48) activeCraters.shift();
    activeWaves.push({ x, y, r: 4, maxR: radiusPx * 1.1, age: 0, maxAge: 0.36 });
  }

  // Scorch stain on ground
  if (world.stains && world.stains.length < 560 && spec.blastRadiusM >= 3.0) {
    world.stains.push({
      id: 'blast_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      x,
      y,
      radius: Math.min(40, radiusPx * 0.25),
      maxRadius: Math.min(54, radiusPx * 0.34),
      type: 'oil',
      alpha: 0.85,
      life: 0,
      maxLife: 240
    });
  }

  // Fireball & debris particles
  if (world.particles) {
    const flameCount = Math.min(12, Math.max(3, Math.floor((spec.blastRadiusM || 2) * 0.9)));
    for (let i = 0; i < flameCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 25 + Math.random() * 90;
      world.particles.push({
        x: x + Math.cos(ang) * 4,
        y: y + Math.sin(ang) * 4,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: 10 + Math.random() * (radiusPx * 0.22),
        color: Math.random() < 0.5 ? '#f97316' : '#fbbf24',
        alpha: 0.95,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        shapeSeed: Math.floor(Math.random() * 1000),
        type: 'flame'
      });
    }
    const sparkCount = Math.min(20, Math.max(5, Math.floor((spec.blastRadiusM || 2) * 1.5)));
    for (let i = 0; i < sparkCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 95 + Math.random() * 280;
      world.particles.push({
        x, y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        radius: 1.4 + Math.random() * 1.4,
        color: '#fef08a',
        alpha: 1,
        life: 0,
        maxLife: 0.35 + Math.random() * 0.35,
        type: 'spark'
      });
    }
    // Rising black smoke plume
    for (let i = 0; i < 6; i++) {
      const ang = Math.random() * Math.PI * 2;
      world.particles.push({
        x: x + Math.cos(ang) * 8,
        y: y + Math.sin(ang) * 8,
        vx: Math.cos(ang) * 24,
        vy: Math.sin(ang) * 24 - 16,
        radius: 12 + Math.random() * 12,
        color: '#334155',
        alpha: 0.78,
        initialAlpha: 0.78,
        life: 0,
        maxLife: 2.2 + Math.random() * 1.4,
        type: 'engine_smoke'
      });
    }
  }

  // Radial blast impulse & damage to vehicles
  if (world.vehicles && radiusPx > 10) {
    for (let i = 0; i < world.vehicles.length; i++) {
      const v = world.vehicles[i];
      if (!v) continue;
      const dx = v.x - x;
      const dy = v.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radiusPx + (v.length || 44) * 0.4) continue;
      if (v.id === ownerId && dist < 48) continue; // don't blast own hull on point-blank obstacle unless very close
      const normDist = Math.max(0.08, dist / radiusPx);
      const falloff = Math.max(0, 1 - normDist * 0.85);
      const nx = dist > 0.1 ? dx / dist : dirX;
      const ny = dist > 0.1 ? dy / dist : dirY;
      const imp = (spec.blastDamage || 80) * 1.4 * falloff;
      deformVehicleAtHit(v, x, y, 0, 0, nx, ny, imp, (spec.blastDamage || 80) * falloff, !!spec.ignitesTarget || falloff > 0.65);
    }
  }

  // Radial damage to pedestrians
  if (world.pedestrians && radiusPx > 10) {
    for (let i = 0; i < world.pedestrians.length; i++) {
      const ped = world.pedestrians[i];
      if (!ped || ped.state === 'dead') continue;
      const dx = ped.x - x;
      const dy = ped.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist > radiusPx) continue;
      const falloff = 1 - dist / radiusPx;
      const nx = dist > 0.1 ? dx / dist : 1;
      const ny = dist > 0.1 ? dy / dist : 0;
      ped.vx = (ped.vx || 0) + nx * 240 * falloff;
      ped.vy = (ped.vy || 0) + ny * 240 * falloff;
      if (falloff > 0.35) {
        ped.state = 'dead';
        ped.health = 0;
      } else {
        ped.state = 'unconscious';
        ped.health = Math.max(0, (ped.health || 100) - 65 * falloff);
      }
    }
  }

  // Break nearby props in blast radius
  if (world.props && radiusPx > 12) {
    for (let i = 0; i < world.props.length; i++) {
      const sp = world.props[i];
      if (!sp || sp.isBroken) continue;
      if (sp.type === 'manhole' || sp.type === 'drain_grate' || sp.type === 'flowerbed' || sp.type === 'sandbox') continue;
      const dx = sp.x - x;
      const dy = sp.y - y;
      const dist = Math.hypot(dx, dy);
      if (dist < radiusPx * 0.72) {
        sp.isBroken = true;
        sp.damageLevel = 1.0;
        const ang = Math.atan2(dy, dx);
        sp.tiltAngle = ang;
        sp.tiltAmount = 1.0;
        sp.breakAngle = ang;
        sp.breakVX = Math.cos(ang) * 75;
        sp.breakVY = Math.sin(ang) * 75;
      }
    }
  }

  // Shrapnel fragments (for HE / HEAT)
  const fragCount = spec.shrapnelCount || 0;
  if (fragCount > 0) {
    for (let f = 0; f < fragCount; f++) {
      const fang = Math.random() * Math.PI * 2;
      const fspd = 130 + Math.random() * 140;
      activeShells.push({
        id: 'frag_' + Date.now() + '_' + f,
        specId: 'shrapnel',
        spec: {
          id: 'shrapnel',
          blastRadiusM: 0,
          blastDamage: 0,
          shrapnelCount: 0,
          overPenetrate: false,
          ricochetAngleDeg: 10,
          tracerColor: '#fdba74',
          coreColor: '#ffffff',
          smokeAmount: 0
        },
        ownerId,
        x: x + Math.cos(fang) * 4,
        y: y + Math.sin(fang) * 4,
        prevX: x,
        prevY: y,
        zM: 0.7,
        vxMs: Math.cos(fang) * fspd,
        vyMs: Math.sin(fang) * fspd,
        vzMs: 6 + Math.random() * 18,
        azimuth: fang,
        massKg: 0.04,
        dragCoeff: 0.0045,
        penetrationMm: 14,
        ricochetCount: 0,
        maxRicochets: 0,
        hitIds: [],
        age: 0,
        maxAge: 0.35,
        alive: true,
        isShrapnel: true
      });
    }
  }
}

function stepBallistics(world, dt) {
  const safeDt = Math.min(0.05, Math.max(0.001, dt));
  const wind = getWindVectorMs(world);

  // Decay craters & shockwaves
  for (let i = activeCraters.length - 1; i >= 0; i--) {
    activeCraters[i].age += safeDt;
    if (activeCraters[i].age >= activeCraters[i].maxAge) activeCraters.splice(i, 1);
  }
  for (let i = activeWaves.length - 1; i >= 0; i--) {
    const w = activeWaves[i];
    w.age += safeDt;
    w.r = w.maxR * Math.min(1, w.age / w.maxAge);
    if (w.age >= w.maxAge) activeWaves.splice(i, 1);
  }

  for (let i = activeShells.length - 1; i >= 0; i--) {
    const s = activeShells[i];
    if (!s.alive) {
      activeShells.splice(i, 1);
      continue;
    }

    s.age += safeDt;
    if (s.age >= s.maxAge) {
      s.alive = false;
      activeShells.splice(i, 1);
      continue;
    }

    s.prevX = s.x;
    s.prevY = s.y;

    const frameDistPx = Math.hypot(s.vxMs, s.vyMs) * PX_PER_M * safeDt;
    const subSteps = Math.max(1, Math.min(24, Math.ceil(frameDistPx / 8)));
    const subDt = safeDt / subSteps;

    for (let step = 0; step < subSteps; step++) {
      if (!s.alive) break;
      const relVx = s.vxMs - wind.wx;
      const relVy = s.vyMs - wind.wy;
      const vMag = Math.hypot(relVx, relVy, s.vzMs);
      const drag = s.dragCoeff * vMag;

      s.vxMs -= relVx * drag * subDt;
      s.vyMs -= relVy * drag * subDt;
      s.vzMs -= (GRAVITY + s.vzMs * drag) * subDt;

      const nextX = s.x + s.vxMs * PX_PER_M * subDt;
      const nextY = s.y + s.vyMs * PX_PER_M * subDt;
      const nextZ = s.zM + s.vzMs * subDt;

      // Ground impact check
      if (nextZ <= 0) {
        const frac = Math.max(0, Math.min(1, s.zM / Math.max(0.001, s.zM - nextZ)));
        const gx = s.x + (nextX - s.x) * frac;
        const gy = s.y + (nextY - s.y) * frac;
        const speedHoriz = Math.hypot(s.vxMs, s.vyMs);
        const dirX = speedHoriz > 0.1 ? s.vxMs / speedHoriz : Math.cos(s.azimuth);
        const dirY = speedHoriz > 0.1 ? s.vyMs / speedHoriz : Math.sin(s.azimuth);

        // Shallow APFSDS ground skip (ricochet off asphalt!)
        const diveAngleDeg = (Math.atan2(Math.abs(s.vzMs), Math.max(1, speedHoriz)) * 180) / Math.PI;
        if (!s.isShrapnel && !s.isCoax && s.specId === 'apfsds' && diveAngleDeg < 8 && s.ricochetCount < s.maxRicochets) {
          s.x = gx;
          s.y = gy;
          s.zM = 0.25;
          s.vzMs = Math.abs(s.vzMs) * 0.55 + 6;
          s.vxMs *= 0.82;
          s.vyMs *= 0.82;
          s.ricochetCount++;
          playRicochet();
          continue;
        }

        s.x = gx;
        s.y = gy;
        s.zM = 0;
        s.alive = false;
        if (!s.isShrapnel && !s.isCoax) {
          detonateShell(world, gx, gy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }

      // Broad-phase bounds
      const minX = Math.min(s.x, nextX) - 26;
      const maxX = Math.max(s.x, nextX) + 26;
      const minY = Math.min(s.y, nextY) - 26;
      const maxY = Math.max(s.y, nextY) + 26;

      let best = null;

      // 1. Buildings (height ~12m)
      if (world.buildings && nextZ <= 12.5) {
        for (let bi = 0; bi < world.buildings.length; bi++) {
          const b = world.buildings[bi];
          if (b.type === 'gas_station_canopy' || b.type === 'garage_ramp' || b.type === 'railway_platform') continue;
          if (b.x > maxX || b.x + b.width < minX || b.y > maxY || b.y + b.height < minY) continue;
          const h = segmentAABBHit(s.x, s.y, nextX, nextY, b.x, b.y, b.x + b.width, b.y + b.height);
          if (h && (!best || h.t < best.t)) {
            best = { kind: 'building', t: h.t, nx: h.nx, ny: h.ny };
          }
        }
      }

      // 2. Vehicles (height ~2.7m)
      if (world.vehicles && nextZ <= 2.8) {
        for (let vi = 0; vi < world.vehicles.length; vi++) {
          const v = world.vehicles[vi];
          if (!v || v.id === s.ownerId || s.hitIds.includes(v.id)) continue;
          const bound = Math.max(v.length || 64, v.width || 30) * 0.65;
          if (v.x + bound < minX || v.x - bound > maxX || v.y + bound < minY || v.y - bound > maxY) continue;
          const h = segmentVehicleOBBHit(s.x, s.y, nextX, nextY, v);
          if (h && (!best || h.t < best.t)) {
            best = { kind: 'vehicle', t: h.t, nx: h.nx, ny: h.ny, veh: v, localX: h.localX, localY: h.localY };
          }
        }
      }

      // 3. Pedestrians (height ~1.85m)
      if (world.pedestrians && nextZ <= 1.9) {
        for (let pi = 0; pi < world.pedestrians.length; pi++) {
          const ped = world.pedestrians[pi];
          if (!ped || ped.state === 'dead' || s.hitIds.includes(ped.id)) continue;
          if (ped.x + 9 < minX || ped.x - 9 > maxX || ped.y + 9 < minY || ped.y - 9 > maxY) continue;
          const t = segmentCircleHitT(s.x, s.y, nextX, nextY, ped.x, ped.y, 6.5);
          if (t !== null && (!best || t < best.t)) {
            best = { kind: 'ped', t, ped };
          }
        }
      }

      // 4. Trees (height ~8m)
      if (world.trees && nextZ <= 8.5) {
        for (let ti = 0; ti < world.trees.length; ti++) {
          const tr = world.trees[ti];
          if (!tr || s.hitIds.includes('tr_' + ti)) continue;
          const r = Math.max(2.8, Math.min(6.2, (tr.radius || 16) * 0.22));
          if (tr.x + r < minX || tr.x - r > maxX || tr.y + r < minY || tr.y - r > maxY) continue;
          const t = segmentCircleHitT(s.x, s.y, nextX, nextY, tr.x, tr.y, r);
          if (t !== null && (!best || t < best.t)) {
            best = { kind: 'tree', t, treeIdx: ti, x: tr.x, y: tr.y };
          }
        }
      }

      // 5. Street props (height ~2.2m)
      if (world.props && nextZ <= 2.4) {
        for (let si = 0; si < world.props.length; si++) {
          const sp = world.props[si];
          if (!sp || sp.isBroken || s.hitIds.includes('pr_' + si)) continue;
          if (sp.type === 'manhole' || sp.type === 'drain_grate' || sp.type === 'flowerbed' || sp.type === 'sandbox') continue;
          if (sp.x + 9 < minX || sp.x - 9 > maxX || sp.y + 9 < minY || sp.y - 9 > maxY) continue;
          const r = sp.type === 'dumpster' || sp.type === 'kiosk' ? 8.5 : sp.type === 'bench' ? 5.5 : 3.5;
          const t = segmentCircleHitT(s.x, s.y, nextX, nextY, sp.x, sp.y, r);
          if (t !== null && (!best || t < best.t)) {
            best = { kind: 'prop', t, prop: sp, propIdx: si, x: sp.x, y: sp.y };
          }
        }
      }

      if (!best) {
        s.x = nextX;
        s.y = nextY;
        s.zM = nextZ;
        continue;
      }

      const hx = s.x + (nextX - s.x) * best.t;
      const hy = s.y + (nextY - s.y) * best.t;
      const speedH = Math.max(0.1, Math.hypot(s.vxMs, s.vyMs));
      const dirX = s.vxMs / speedH;
      const dirY = s.vyMs / speedH;

      if (best.kind === 'vehicle') {
        const v = best.veh;
        s.hitIds.push(v.id);

        // Ricochet physics check based on grazing angle
        const dot = dirX * best.nx + dirY * best.ny;
        const impactAngleDeg = (Math.asin(Math.min(1, Math.abs(dot))) * 180) / Math.PI;
        const ricThreshold = s.spec.ricochetAngleDeg || 15;

        let penetrated = true;
        if (v.type === TANK_TYPE) {
          penetrated = applyDamageToTank(v, best.localX, best.localY, s.penetrationMm, s.isCoax ? 4 : 95);
        }

        if ((impactAngleDeg < ricThreshold || !penetrated) && s.ricochetCount < s.maxRicochets) {
          // Reflect velocity vector R = V - 2(V·N)N
          const rx = dirX - 2 * dot * best.nx;
          const ry = dirY - 2 * dot * best.ny;
          const newSpd = speedH * 0.62;
          s.vxMs = rx * newSpd;
          s.vyMs = ry * newSpd;
          s.vzMs += 4;
          s.azimuth = Math.atan2(s.vyMs, s.vxMs);
          s.x = hx + best.nx * 2.0;
          s.y = hy + best.ny * 2.0;
          s.ricochetCount++;
          playRicochet();
          if (world.particles) {
            for (let k = 0; k < 6; k++) {
              world.particles.push({
                x: hx, y: hy,
                vx: (best.nx + (Math.random() - 0.5)) * 120,
                vy: (best.ny + (Math.random() - 0.5)) * 120,
                radius: 1.5, color: '#fef08a', alpha: 1, life: 0, maxLife: 0.28, type: 'spark'
              });
            }
          }
          continue;
        }

        const kineticImp = s.isCoax ? 2.5 : (s.isShrapnel ? 1.5 : s.massKg * speedH * 0.045);
        const dmgVal = s.isCoax ? 6 : (s.isShrapnel ? 8 : (s.specId === 'apfsds' ? 110 : 140));
        deformVehicleAtHit(v, hx, hy, best.localX, best.localY, dirX, dirY, kineticImp, dmgVal, !!s.spec.ignitesTarget);

        if (s.spec.overPenetrate && v.type !== TANK_TYPE && speedH > 180) {
          // APFSDS punches clean through civilian car!
          s.x = hx + dirX * 4;
          s.y = hy + dirY * 4;
          s.vxMs *= 0.74;
          s.vyMs *= 0.74;
          s.penetrationMm *= 0.68;
          if (world.particles) {
            for (let k = 0; k < 7; k++) {
              world.particles.push({
                x: hx, y: hy,
                vx: dirX * (90 + Math.random() * 140) + (Math.random() - 0.5) * 60,
                vy: dirY * (90 + Math.random() * 140) + (Math.random() - 0.5) * 60,
                radius: 1.6, color: '#fbbf24', alpha: 1, life: 0, maxLife: 0.35, type: 'spark'
              });
            }
          }
          continue;
        }

        s.x = hx;
        s.y = hy;
        s.alive = false;
        if (!s.isCoax && !s.isShrapnel) {
          detonateShell(world, hx, hy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }

      if (best.kind === 'building') {
        const dot = dirX * best.nx + dirY * best.ny;
        const impactAngleDeg = (Math.asin(Math.min(1, Math.abs(dot))) * 180) / Math.PI;
        if (impactAngleDeg < (s.spec.ricochetAngleDeg || 12) && s.ricochetCount < s.maxRicochets) {
          const rx = dirX - 2 * dot * best.nx;
          const ry = dirY - 2 * dot * best.ny;
          const newSpd = speedH * 0.55;
          s.vxMs = rx * newSpd;
          s.vyMs = ry * newSpd;
          s.azimuth = Math.atan2(s.vyMs, s.vxMs);
          s.x = hx + best.nx * 2.0;
          s.y = hy + best.ny * 2.0;
          s.ricochetCount++;
          playRicochet();
          continue;
        }
        s.x = hx;
        s.y = hy;
        s.alive = false;
        if (!s.isCoax && !s.isShrapnel) {
          detonateShell(world, hx, hy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }

      if (best.kind === 'ped') {
        const ped = best.ped;
        s.hitIds.push(ped.id);
        ped.vx = (ped.vx || 0) + dirX * (s.isCoax ? 45 : 160);
        ped.vy = (ped.vy || 0) + dirY * (s.isCoax ? 45 : 160);
        ped.health = 0;
        ped.state = 'dead';
        if (s.spec.overPenetrate) {
          s.x = hx + dirX * 3;
          s.y = hy + dirY * 3;
          continue;
        }
        s.alive = false;
        if (!s.isCoax && !s.isShrapnel) {
          detonateShell(world, hx, hy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }

      if (best.kind === 'tree') {
        s.hitIds.push('tr_' + best.treeIdx);
        if (world.particles) {
          for (let k = 0; k < 5; k++) {
            world.particles.push({
              x: hx, y: hy,
              vx: dirX * 90 + (Math.random() - 0.5) * 80,
              vy: dirY * 90 + (Math.random() - 0.5) * 80,
              radius: 2.2, color: '#78350f', alpha: 0.9, life: 0, maxLife: 0.45, type: 'debris'
            });
          }
        }
        if (s.spec.overPenetrate) {
          s.x = hx + dirX * 4;
          s.y = hy + dirY * 4;
          s.vxMs *= 0.86;
          s.vyMs *= 0.86;
          continue;
        }
        s.alive = false;
        if (!s.isCoax && !s.isShrapnel) {
          detonateShell(world, hx, hy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }

      if (best.kind === 'prop') {
        const sp = best.prop;
        s.hitIds.push('pr_' + best.propIdx);
        sp.isBroken = true;
        sp.damageLevel = 1.0;
        sp.tiltAngle = Math.atan2(dirY, dirX);
        sp.tiltAmount = 1.0;
        sp.breakVX = dirX * 90;
        sp.breakVY = dirY * 90;
        if (s.spec.overPenetrate) {
          s.x = hx + dirX * 3;
          s.y = hy + dirY * 3;
          s.vxMs *= 0.90;
          s.vyMs *= 0.90;
          continue;
        }
        s.alive = false;
        if (!s.isCoax && !s.isShrapnel) {
          detonateShell(world, hx, hy, s.spec, dirX, dirY, s.ownerId);
        }
        break;
      }
    }

    if (!s.alive) {
      activeShells.splice(i, 1);
    }
  }
}

module.exports = {
  MUZZLE_HEIGHT_M,
  activeShells,
  activeCraters,
  activeWaves,
  normalizeAngle,
  solveElevationForDistance,
  predictImpactPoint,
  spawnTankShell,
  spawnCoaxRound,
  stepBallistics
};
