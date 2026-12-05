const { TANK_TYPE, SHELL_SPECS } = require('scripts/tank_config.js');
const {
  activeShells,
  activeCraters,
  activeWaves,
  predictImpactPoint
} = require('scripts/tank_ballistics.js');
const { getTankMuzzleWorldPos } = require('scripts/tank_physics.js');
const { getTankZones } = require('scripts/tank_zones.js');

function shadeHex(hex, factor) {
  if (typeof hex !== 'string' || !/^#[0-9a-f]{6}$/i.test(hex)) return '#4b5838';
  const r = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(1, 3), 16) * factor)));
  const g = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(3, 5), 16) * factor)));
  const b = Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(5, 7), 16) * factor)));
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

function renderTankModLayers(world, player, camera, nearestZone, aimTargetWorld) {
  const groundOps = [];
  const chassisOps = [];
  const turretOps = [];
  const fxOps = [];

  // 1. Blast craters & shockwaves
  for (let i = 0; i < activeCraters.length; i++) {
    const c = activeCraters[i];
    const fade = Math.max(0, Math.min(1, 1 - c.age / c.maxAge));
    groundOps.push({ type: 'circle', x: c.x, y: c.y, r: c.r, color: '#0f172a', alpha: 0.55 * fade });
    groundOps.push({ type: 'circle', x: c.x, y: c.y, r: c.r * 0.55, color: '#1e293b', alpha: 0.72 * fade });
    groundOps.push({ type: 'circle', x: c.x, y: c.y, r: c.r * 1.12, stroke: true, width: 1.5, color: '#475569', alpha: 0.4 * fade });
  }
  for (let i = 0; i < activeWaves.length; i++) {
    const w = activeWaves[i];
    const alpha = Math.max(0, 1 - w.age / w.maxAge);
    fxOps.push({ type: 'circle', x: w.x, y: w.y, r: w.r, stroke: true, width: 3.5 * alpha + 1, color: '#fde68a', alpha: 0.55 * alpha });
  }

  // 2. Render all tanks in world
  const vehicles = (world && world.vehicles) || [];
  for (let vi = 0; vi < vehicles.length; vi++) {
    const veh = vehicles[vi];
    if (!veh || veh.type !== TANK_TYPE || !veh._tank) continue;
    const t = veh._tank;

    // Viewport cull
    if (camera && Math.hypot(veh.x - camera.x, veh.y - camera.y) > 1500 / Math.max(0.35, camera.zoom || 1)) {
      continue;
    }

    const ang = veh.angle || 0;
    const cosH = Math.cos(ang);
    const sinH = Math.sin(ang);
    const pt = (lx, ly) => ({
      x: veh.x + lx * cosH - ly * sinH,
      y: veh.y + lx * sinH + ly * cosH
    });

    const baseColor = veh.color && veh.color.startsWith('#') ? veh.color : '#4b5838';
    const darkArmor = shadeHex(baseColor, 0.72);
    const lightArmor = shadeHex(baseColor, 1.16);
    const rimArmor = shadeHex(baseColor, 0.52);

    // --- A. TRACKS (LEFT & RIGHT) ---
    for (let side = -1; side <= 1; side += 2) {
      const ty = side * 15.2;
      const tPos = pt(0, ty);
      const trackDamaged = (side < 0 ? t.trackLHealth : t.trackRHealth) < 25;
      // Track belt
      chassisOps.push({
        type: 'rect',
        x: tPos.x,
        y: tPos.y,
        w: 68,
        h: 7.4,
        angle: ang,
        color: trackDamaged ? '#451a03' : '#18181b'
      });
      // Animated tread cleats
      const phase = ((side < 0 ? t.trackPhaseL : t.trackPhaseR) % 8 + 8) % 8;
      for (let tx = -31 + phase; tx <= 31; tx += 8) {
        const cPos = pt(tx, ty);
        chassisOps.push({
          type: 'rect',
          x: cPos.x,
          y: cPos.y,
          w: 2.2,
          h: 7.0,
          angle: ang,
          color: '#3f3f46'
        });
      }
      // Drive sprocket (rear) & idler (front)
      const sprock = pt(-31, ty);
      const idler = pt(31, ty);
      chassisOps.push({ type: 'circle', x: sprock.x, y: sprock.y, r: 3.1, color: '#27272a' });
      chassisOps.push({ type: 'circle', x: idler.x, y: idler.y, r: 2.8, color: '#27272a' });
    }

    // --- B. ARMORED HULL ---
    chassisOps.push({ type: 'rect', x: veh.x, y: veh.y, w: 72, h: 28, angle: ang, color: baseColor });
    chassisOps.push({ type: 'rect', x: veh.x, y: veh.y, w: 72, h: 28, angle: ang, stroke: true, width: 1.5, color: rimArmor });

    // Front sloped glacis & V-splash guard + ERA nose bricks
    const glacis = pt(26, 0);
    chassisOps.push({ type: 'rect', x: glacis.x, y: glacis.y, w: 18, h: 26, angle: ang, color: lightArmor });
    const noseBeam = pt(34.5, 0);
    chassisOps.push({ type: 'rect', x: noseBeam.x, y: noseBeam.y, w: 3.5, h: 27, angle: ang, color: '#1e293b' });

    // Front ERA Kontakt-5 wedge tiles
    for (let ey = -9; ey <= 9; ey += 6) {
      const ep = pt(29, ey);
      chassisOps.push({ type: 'rect', x: ep.x, y: ep.y, w: 5.5, h: 5.0, angle: ang, color: darkArmor });
      chassisOps.push({ type: 'rect', x: ep.x, y: ep.y, w: 5.5, h: 5.0, angle: ang, stroke: true, width: 0.8, color: '#0f172a' });
    }

    // Armored side skirts + Kontact-5 ERA panels
    for (let side = -1; side <= 1; side += 2) {
      const sy = side * 15.8;
      const skirtP = pt(2, sy);
      chassisOps.push({ type: 'rect', x: skirtP.x, y: skirtP.y, w: 62, h: 4.5, angle: ang, color: darkArmor });
      const baseIdx = side < 0 ? 0 : 4;
      for (let b = 0; b < 4; b++) {
        if (!t.eraBlocks[baseIdx + b]) continue;
        const bx = -18 + b * 13;
        const bp = pt(bx, side * 17.0);
        chassisOps.push({ type: 'rect', x: bp.x, y: bp.y, w: 10.5, h: 2.6, angle: ang, color: baseColor });
        chassisOps.push({ type: 'rect', x: bp.x, y: bp.y, w: 10.5, h: 2.6, angle: ang, stroke: true, width: 0.8, color: '#0f172a' });
      }
    }

    // Driver periscope & hatch (front-left)
    const drvPos = pt(21, -5.5);
    chassisOps.push({
      type: 'rect',
      x: drvPos.x,
      y: drvPos.y,
      w: 8,
      h: 7,
      angle: ang,
      color: t.driverHatchOpen ? '#09090b' : darkArmor
    });
    chassisOps.push({ type: 'rect', x: drvPos.x, y: drvPos.y, w: 8, h: 7, angle: ang, stroke: true, width: 1, color: '#0f172a' });
    if (t.driverHatchOpen) {
      const openLid = pt(24, -10.5);
      chassisOps.push({ type: 'rect', x: openLid.x, y: openLid.y, w: 7.5, h: 5.5, angle: ang + 0.5, color: lightArmor });
    }

    // Headlights (front left & right)
    const hlOn = !!veh.headlightsOn;
    for (let side = -1; side <= 1; side += 2) {
      const hp = pt(35.5, side * 10.5);
      chassisOps.push({ type: 'circle', x: hp.x, y: hp.y, r: 1.8, color: hlOn ? '#fef08a' : '#334155' });
      if (hlOn) {
        const beam = pt(56, side * 10.5);
        chassisOps.push({ type: 'circle', x: beam.x, y: beam.y, r: 14, color: '#fef08a', alpha: 0.14 });
      }
    }

    // MTO Engine & Transmission Deck (rear hull)
    const mtoPos = pt(-23, 0);
    if (t.mtoOpen) {
      // Exposed engine bay with V12 / GTD block & cooling fans!
      chassisOps.push({ type: 'rect', x: mtoPos.x, y: mtoPos.y, w: 20, h: 22, angle: ang, color: '#0f172a' });
      const blockColor = t.engineId === 'tank_gtd1250' ? '#94a3b8' : (t.engineId === 'tank_v92' ? '#b45309' : '#475569');
      const blockP = pt(-21, 0);
      chassisOps.push({ type: 'rect', x: blockP.x, y: blockP.y, w: 12, h: 12, angle: ang, color: blockColor });
      const fanP = pt(-29, 0);
      chassisOps.push({ type: 'circle', x: fanP.x, y: fanP.y, r: 4.5, color: '#334155' });
      chassisOps.push({ type: 'circle', x: fanP.x, y: fanP.y, r: 4.5, stroke: true, width: 1.2, color: '#e0ab45' });
      // Hinged open deck louver folded back
      const lidP = pt(-34, 0);
      chassisOps.push({ type: 'rect', x: lidP.x, y: lidP.y, w: 7, h: 21, angle: ang, color: darkArmor });
    } else {
      chassisOps.push({ type: 'rect', x: mtoPos.x, y: mtoPos.y, w: 20, h: 22, angle: ang, color: darkArmor });
      for (let gx = -29; gx <= -17; gx += 3) {
        const gp = pt(gx, 0);
        chassisOps.push({ type: 'rect', x: gp.x, y: gp.y, w: 1.5, h: 18, angle: ang, color: '#1e293b' });
      }
    }

    // Rear external twin diesel drums (200L x 2)
    for (let side = -1; side <= 1; side += 2) {
      const drumP = pt(-38.5, side * 7.2);
      chassisOps.push({ type: 'rect', x: drumP.x, y: drumP.y, w: 5.5, h: 10.5, angle: ang, color: darkArmor });
      chassisOps.push({ type: 'rect', x: drumP.x, y: drumP.y, w: 5.5, h: 10.5, angle: ang, stroke: true, width: 0.9, color: '#0f172a' });
    }

    // --- C. ROTATING TURRET & 125mm CANNON ---
    const pos = getTankMuzzleWorldPos(veh, t);
    const turAng = pos.turWorld;
    const cosT = Math.cos(turAng);
    const sinT = Math.sin(turAng);
    const tp = (lx, ly) => ({
      x: pos.pivotX + lx * cosT - ly * sinT,
      y: pos.pivotY + lx * sinT + ly * cosT
    });

    // 125mm 2A46M-5 barrel (recoils backward by t.recoilOffset)
    const rec = t.recoilOffset || 0;
    const barrelCenter = tp(26 - rec, 0);
    turretOps.push({ type: 'rect', x: barrelCenter.x, y: barrelCenter.y, w: 42, h: 3.4, angle: turAng, color: darkArmor });
    // Bore evacuator (эжектор)
    const evac = tp(24 - rec, 0);
    turretOps.push({ type: 'rect', x: evac.x, y: evac.y, w: 7.5, h: 4.8, angle: turAng, color: baseColor });
    // Muzzle collar
    const muzTip = tp(46.2 - rec, 0);
    turretOps.push({ type: 'rect', x: muzTip.x, y: muzTip.y, w: 3.0, h: 4.2, angle: turAng, color: '#1e293b' });

    // Coaxial 7.62mm PKT barrel
    const coaxP = tp(15.5, 3.6);
    turretOps.push({ type: 'rect', x: coaxP.x, y: coaxP.y, w: 10, h: 1.4, angle: turAng, color: '#09090b' });

    // Turret cast armor body
    turretOps.push({ type: 'circle', x: pos.pivotX, y: pos.pivotY, r: 14.5, color: baseColor });
    turretOps.push({ type: 'circle', x: pos.pivotX, y: pos.pivotY, r: 14.5, stroke: true, width: 1.5, color: rimArmor });
    // Rear bustle / ammo stowage rack
    const bustle = tp(-13, 0);
    turretOps.push({ type: 'rect', x: bustle.x, y: bustle.y, w: 9, h: 18, angle: turAng, color: darkArmor });
    // Turret front composite cheeks + Kontact-5 wedge ERA
    for (let side = -1; side <= 1; side += 2) {
      const cheek = tp(11.5, side * 7.2);
      turretOps.push({ type: 'rect', x: cheek.x, y: cheek.y, w: 7.5, h: 8.2, angle: turAng + side * 0.35, color: lightArmor });
      turretOps.push({ type: 'rect', x: cheek.x, y: cheek.y, w: 7.5, h: 8.2, angle: turAng + side * 0.35, stroke: true, width: 0.9, color: '#0f172a' });
      // Smoke launchers (Туча)
      const smokeBox = tp(2, side * 14.2);
      turretOps.push({ type: 'rect', x: smokeBox.x, y: smokeBox.y, w: 6, h: 2.5, angle: turAng, color: '#1e293b' });
    }
    // Gun mantlet
    const mantlet = tp(13.5, 0);
    turretOps.push({ type: 'rect', x: mantlet.x, y: mantlet.y, w: 6.5, h: 8.5, angle: turAng, color: '#27272a' });

    // Commander cupola & hatch (right rear of turret)
    const cmdP = tp(-3, 5.5);
    turretOps.push({ type: 'circle', x: cmdP.x, y: cmdP.y, r: 4.5, color: t.commanderHatchOpen ? '#09090b' : lightArmor });
    turretOps.push({ type: 'circle', x: cmdP.x, y: cmdP.y, r: 4.5, stroke: true, width: 1.2, color: '#0f172a' });
    // Gunner sight Sosna-U (left front)
    const sightP = tp(7, -5.5);
    turretOps.push({ type: 'rect', x: sightP.x, y: sightP.y, w: 5.5, h: 4.2, angle: turAng, color: '#0f172a' });
    turretOps.push({ type: 'circle', x: sightP.x + cosT * 2.2, y: sightP.y + sinT * 2.2, r: 1.3, color: '#38bdf8' });

    // Muzzle flash
    if (t.muzzleFlashTimer > 0) {
      const fAlpha = Math.min(1, t.muzzleFlashTimer / 0.14);
      const f1 = tp(52, 0);
      fxOps.push({ type: 'circle', x: f1.x, y: f1.y, r: 12 * fAlpha + 4, color: '#fef08a', alpha: 0.9 * fAlpha });
      fxOps.push({ type: 'circle', x: f1.x + cosT * 10, y: f1.y + sinT * 10, r: 7 * fAlpha + 2, color: '#f97316', alpha: 0.85 * fAlpha });
    }

    // --- D. INTERACTIVE WORK ZONES WHEN PLAYER IS ON FOOT NEARBY ---
    if (player && !player.isInVehicle && Math.hypot(veh.x - player.x, veh.y - player.y) < 130) {
      const zones = getTankZones(veh, t);
      for (let zi = 0; zi < zones.length; zi++) {
        const z = zones[zi];
        const isActive = nearestZone && nearestZone.id === z.id && nearestZone.veh.id === veh.id;
        groundOps.push({
          type: 'rect',
          x: z.x,
          y: z.y,
          w: z.w,
          h: z.h,
          angle: z.angle,
          stroke: true,
          width: isActive ? 2.2 : 1.1,
          color: isActive ? '#e0ab45' : z.color,
          alpha: isActive ? 0.95 : 0.45
        });
        if (isActive) {
          fxOps.push({
            type: 'text',
            x: z.x,
            y: z.y - 14,
            text: `[E] ${z.label}`,
            size: 11,
            color: '#f0c264',
            alpha: 1
          });
        }
      }
    }

    // --- E. BALLISTIC AIMING RETICLE & LASER RANGEFINDER (FOR PLAYER TANK) ---
    if (veh.isPlayerControlled && player && player.isInVehicle && player.currentVehicleId === veh.id && t.crewMode !== 'driver') {
      const spec = SHELL_SPECS[t.selectedShell] || SHELL_SPECS.apfsds;
      const impact = predictImpactPoint(pos.muzzleX, pos.muzzleY, turAng, t.gunElevationDeg, spec, world);
      // Faint laser rangefinder line from sight to impact point
      fxOps.push({
        type: 'line',
        x: pos.muzzleX,
        y: pos.muzzleY,
        x2: impact.x,
        y2: impact.y,
        color: t.laserRangefinderOn ? '#ef4444' : '#e0ab45',
        width: 1,
        alpha: 0.22
      });
      // Predicted ballistic impact circle
      fxOps.push({
        type: 'circle',
        x: impact.x,
        y: impact.y,
        r: t.reloadTimer > 0 ? 11 : 8,
        stroke: true,
        width: 1.8,
        color: t.reloadTimer > 0 ? '#f59e0b' : '#22c55e',
        alpha: 0.85
      });
      // Crosshair ticks
      fxOps.push({ type: 'line', x: impact.x - 13, y: impact.y, x2: impact.x - 5, y2: impact.y, color: '#f8fafc', width: 1.5, alpha: 0.8 });
      fxOps.push({ type: 'line', x: impact.x + 5, y: impact.y, x2: impact.x + 13, y2: impact.y, color: '#f8fafc', width: 1.5, alpha: 0.8 });
      fxOps.push({ type: 'line', x: impact.x, y: impact.y - 13, x2: impact.x, y2: impact.y - 5, color: '#f8fafc', width: 1.5, alpha: 0.8 });
      fxOps.push({ type: 'line', x: impact.x, y: impact.y + 5, x2: impact.x, y2: impact.y + 13, color: '#f8fafc', width: 1.5, alpha: 0.8 });

      if (aimTargetWorld) {
        fxOps.push({
          type: 'circle',
          x: aimTargetWorld.x,
          y: aimTargetWorld.y,
          r: 4,
          stroke: true,
          width: 1.2,
          color: '#e0ab45',
          alpha: 0.55
        });
      }
    }
  }

  // 3. Active 3D ballistic projectiles in flight
  for (let i = 0; i < activeShells.length; i++) {
    const s = activeShells[i];
    const zOffset = Math.max(0, s.zM) * 3.0;
    // Ground shadow under flying shell
    if (s.zM > 0.25 && !s.isCoax && !s.isShrapnel) {
      fxOps.push({
        type: 'circle',
        x: s.x,
        y: s.y,
        r: 2.8,
        color: '#000000',
        alpha: 0.35
      });
    }
    const camAng = (camera && typeof camera.angle === 'number') ? camera.angle : -Math.PI / 2;
    const upX = Math.cos(camAng);
    const upY = Math.sin(camAng);
    const sx = s.x + upX * zOffset;
    const sy = s.y + upY * zOffset;
    const tailLen = s.isCoax ? 18 : (s.isShrapnel ? 10 : 34);
    const dirAng = Math.atan2(s.vyMs, s.vxMs);
    const tx = sx - Math.cos(dirAng) * tailLen;
    const ty = sy - Math.sin(dirAng) * tailLen;

    fxOps.push({
      type: 'line',
      x: tx,
      y: ty,
      x2: sx,
      y2: sy,
      color: s.spec.tracerColor || '#fef08a',
      width: s.isCoax ? 1.6 : (s.isShrapnel ? 1.4 : 3.2),
      alpha: 0.92
    });
    if (!s.isCoax && !s.isShrapnel) {
      fxOps.push({
        type: 'circle',
        x: sx,
        y: sy,
        r: 2.3,
        color: s.spec.coreColor || '#ffffff',
        alpha: 1
      });
    }
  }

  game.draw('tank_ground', groundOps);
  game.draw('tank_chassis', chassisOps);
  game.draw('tank_turret', turretOps);
  game.draw('tank_fx', fxOps);
}

module.exports = {
  renderTankModLayers
};
