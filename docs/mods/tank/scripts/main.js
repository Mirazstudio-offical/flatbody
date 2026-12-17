const {
  TANK_TYPE,
  SHELL_ORDER,
  SHELL_SPECS,
  ensureTankState
} = require('scripts/tank_config.js');
const { stepBallistics } = require('scripts/tank_ballistics.js');
const {
  applyTankPowertrain,
  fireMainCannon,
  stepTankVehicle
} = require('scripts/tank_physics.js');
const {
  findNearestTankZone,
  activateTankZone
} = require('scripts/tank_zones.js');
const { renderTankModLayers } = require('scripts/tank_render.js');
const {
  openWorkshop,
  closeWorkshop,
  isWorkshopOpen,
  getTouchControlOverrides,
  updateTankHud
} = require('scripts/tank_ui.js');
const { playZoneClick } = require('scripts/tank_audio.js');

let persistedTanks = {};
let saveTimer = 0;
let aimScreenX = null;
let aimScreenY = null;
let aimWorldPos = null;
let mouseCoaxHeld = false;
const keysHeld = new Set();

function screenToWorld(clientX, clientY) {
  const cam = game.core.camera;
  if (!cam) return null;
  const w = window.innerWidth || 1280;
  const h = window.innerHeight || 720;
  const zoom = Math.max(0.2, cam.zoom || 1);
  const dx = (clientX - w * 0.5) / zoom;
  const dy = (clientY - h * 0.5) / zoom;
  const rot = (cam.angle || 0) + Math.PI * 0.5;
  const cosR = Math.cos(rot);
  const sinR = Math.sin(rot);
  return {
    x: cam.x + dx * cosR - dy * sinR,
    y: cam.y + dx * sinR + dy * cosR
  };
}

function getActivePlayerTank() {
  const world = game.core.world;
  const player = game.core.player;
  if (!world || !player || !player.isInVehicle || !player.currentVehicleId || !world.vehicles) return null;
  const v = world.vehicles.find(c => c.id === player.currentVehicleId);
  if (!v || v.type !== TANK_TYPE) return null;
  ensureTankState(v, persistedTanks);
  return v;
}

function saveTankStates() {
  const world = game.core.world;
  if (!world || !Array.isArray(world.vehicles)) return;
  const snapshot = { ...persistedTanks };
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (v && v.type === TANK_TYPE && v._tank) {
      snapshot[v.id] = {
        engineId: v._tank.engineId,
        transmissionId: v._tank.transmissionId,
        turretAngle: v._tank.turretAngle,
        stabilizerOn: v._tank.stabilizerOn,
        laserRangefinderOn: v._tank.laserRangefinderOn,
        gunElevationDeg: v._tank.gunElevationDeg,
        selectedShell: v._tank.selectedShell,
        ammo: { ...v._tank.ammo },
        coaxAmmo: v._tank.coaxAmmo,
        trackLHealth: v._tank.trackLHealth,
        trackRHealth: v._tank.trackRHealth,
        turretRingHealth: v._tank.turretRingHealth,
        hullArmorHealth: v._tank.hullArmorHealth,
        eraBlocks: v._tank.eraBlocks.slice()
      };
    }
  }
  persistedTanks = snapshot;
  game.storage.set('tanks_v1', snapshot).catch(() => {});
}

async function spawnTankNearPlayer() {
  const world = game.core.world;
  const player = game.core.player;
  if (!world || !player) return;

  const beforeIds = new Set((world.vehicles || []).map(v => v.id));
  if (typeof game.core.handleSpawnVehicleDirectly === 'function') {
    game.core.handleSpawnVehicleDirectly(TANK_TYPE, '#4b5838', false);
  } else {
    await game.spawnVehicle(TANK_TYPE, { x: player.x + 85, y: player.y, angle: player.angle || 0, color: '#4b5838' });
  }

  const spawned = (world.vehicles || []).find(v => !beforeIds.has(v.id) && v.type === TANK_TYPE);
  if (spawned) {
    const t = ensureTankState(spawned, persistedTanks);
    applyTankPowertrain(spawned, t, t.engineId, t.transmissionId);
    if (spawned.fuelSystem) {
      spawned.fuelSystem.currentFuel = 1200;
      spawned.fuelSystem.maxFuel = 1200;
      spawned.fuelSystem.fuelType = 'diesel';
    }
    // Give starter tank shells & ZIP kit into inventory
    await game.giveItem('tank_shell_apfsds', 4);
    await game.giveItem('tank_shell_he', 4);
    await game.giveItem('tank_shell_heat', 2);
    await game.giveItem('tank_mg_belt', 1);
    await game.giveItem('tank_repair_kit', 1);
    saveTankStates();
    playZoneClick();
    game.notify('Т-72Б3 доставлен. Используйте рабочие зоны [E] вокруг корпуса и башни');
  }
}

function attachDomListeners() {
  const win = game.window;
  if (win._tankModListenersAttached) return;
  win._tankModListenersAttached = true;

  win.addEventListener('mousemove', e => {
    aimScreenX = e.clientX;
    aimScreenY = e.clientY;
  }, { passive: true });

  win.addEventListener('mousedown', e => {
    if (isWorkshopOpen()) return;
    if (game.host && typeof game.host.isPlaying === 'function' && !game.host.isPlaying()) return;
    const tank = getActivePlayerTank();
    if (!tank) return;
    const target = e.target;
    if (!target || target.tagName !== 'CANVAS') return;

    aimScreenX = e.clientX;
    aimScreenY = e.clientY;
    aimWorldPos = screenToWorld(e.clientX, e.clientY);

    if (e.button === 0) {
      e.stopPropagation();
      e.preventDefault();
      fireMainCannon(tank, tank._tank, game.core.world, game.core.player);
    } else if (e.button === 2) {
      e.stopPropagation();
      e.preventDefault();
      mouseCoaxHeld = true;
    }
  }, true);

  win.addEventListener('mouseup', e => {
    if (e.button === 2) mouseCoaxHeld = false;
  }, true);

  win.addEventListener('contextmenu', e => {
    if (!isWorkshopOpen() && getActivePlayerTank() && e.target && e.target.tagName === 'CANVAS') {
      e.preventDefault();
    }
  }, true);

  win.addEventListener('touchstart', e => {
    if (isWorkshopOpen()) return;
    const tank = getActivePlayerTank();
    if (!tank) return;
    for (let i = 0; i < e.changedTouches.length; i++) {
      const tc = e.changedTouches[i];
      if (tc.target && tc.target.tagName === 'CANVAS') {
        aimScreenX = tc.clientX;
        aimScreenY = tc.clientY;
        aimWorldPos = screenToWorld(tc.clientX, tc.clientY);
        break;
      }
    }
  }, { passive: true });

  win.addEventListener('blur', () => {
    mouseCoaxHeld = false;
    keysHeld.clear();
  });
}

game.on('start', async () => {
  try {
    const saved = await game.storage.get('tanks_v1');
    if (saved && typeof saved === 'object') persistedTanks = saved;
  } catch {
    persistedTanks = {};
  }
  attachDomListeners();
  const activeTank = getActivePlayerTank();
  if (activeTank && activeTank._tank) {
    const t = activeTank._tank;
    applyTankPowertrain(activeTank, t, t.engineId, t.transmissionId);
    if (activeTank.fuelSystem) {
      activeTank.fuelSystem.maxFuel = 1200;
      activeTank.fuelSystem.currentFuel = Math.max(activeTank.fuelSystem.currentFuel || 0, 1200);
      activeTank.fuelSystem.fuelType = 'diesel';
    }
    const player = game.core.player;
    const hasShell = player && Array.isArray(player.inventory) && player.inventory.some(it => it && String(it.itemId).startsWith('tank_shell_'));
    if (!hasShell) {
      await game.giveItem('tank_shell_apfsds', 4);
      await game.giveItem('tank_shell_he', 4);
      await game.giveItem('tank_shell_heat', 2);
      await game.giveItem('tank_mg_belt', 1);
      await game.giveItem('tank_repair_kit', 1);
    }
    await game.notify('Т-72Б3 готов к бою: ЛКМ — 125-мм пушка, ПКМ — ПКТ, 1-4 — снаряды, G — стабилизатор');
  } else {
    await game.notify('Т-72Б3 ОБТ активен. Нажмите [Вызвать Т-72Б3] или F8');
  }
});

game.on('key', async (code, down) => {
  if (down) keysHeld.add(code);
  else keysHeld.delete(code);

  if (!down) return;

  if (code === 'Escape' && isWorkshopOpen()) {
    closeWorkshop();
    return;
  }

  if (game.host && typeof game.host.isPlaying === 'function' && !game.host.isPlaying()) return;

  if (code === 'F8') {
    await spawnTankNearPlayer();
    return;
  }

  const tank = getActivePlayerTank();
  const world = game.core.world;
  const player = game.core.player;

  if (tank && tank._tank) {
    const t = tank._tank;
    if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3' || code === 'Digit4') {
      const idx = Number(code.slice(5)) - 1;
      const sid = SHELL_ORDER[idx];
      if (sid) {
        t.selectedShell = sid;
        playZoneClick();
        game.notify('Выбран снаряд: ' + SHELL_SPECS[sid].nameRu);
      }
      return;
    }
    if (code === 'KeyG') {
      t.stabilizerOn = !t.stabilizerOn;
      playZoneClick();
      game.notify('Стабилизатор 2Э42-4: ' + (t.stabilizerOn ? 'ВКЛ' : 'ВЫКЛ'));
      return;
    }
    return;
  }

  // On-foot working zone interaction with [E]
  if (code === 'KeyE' && player && !player.isInVehicle && world) {
    const zone = findNearestTankZone(player, world);
    if (zone) {
      activateTankZone(zone, player, world, { openWorkshop });
    }
  }
});

game.on('tick', dt => {
  const world = game.core.world;
  const player = game.core.player;
  const camera = game.core.camera;
  const input = game.core.input;
  if (!world || !player) return;

  const isPlaying = game.host && typeof game.host.isPlaying === 'function' ? game.host.isPlaying() : true;
  if (!isPlaying) {
    mouseCoaxHeld = false;
  }

  // Update world aim from cursor if desktop pointer moved
  if (input && input.lastPointerType === 'mouse' && aimScreenX !== null && aimScreenY !== null) {
    aimWorldPos = screenToWorld(aimScreenX, aimScreenY);
  }

  // Ensure & step every tank in world
  const touchOvr = getTouchControlOverrides();
  const keySlew = (keysHeld.has('ArrowRight') ? 1 : 0) - (keysHeld.has('ArrowLeft') ? 1 : 0);
  const keyElev = (keysHeld.has('ArrowUp') ? 1 : 0) - (keysHeld.has('ArrowDown') ? 1 : 0);

  const vehicles = world.vehicles || [];
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (!v || v.type !== TANK_TYPE) continue;
    const t = ensureTankState(v, persistedTanks);
    const isActive = player.isInVehicle && player.currentVehicleId === v.id;
    const ctrl = isActive
      ? {
          aimWorldX: (Math.abs(touchOvr.slew) > 0.05 || Math.abs(keySlew) > 0.05) ? null : (aimWorldPos ? aimWorldPos.x : null),
          aimWorldY: (Math.abs(touchOvr.slew) > 0.05 || Math.abs(keySlew) > 0.05) ? null : (aimWorldPos ? aimWorldPos.y : null),
          manualSlew: Math.abs(touchOvr.slew) > 0.05 ? touchOvr.slew : keySlew,
          manualElev: Math.abs(touchOvr.elev) > 0.05 ? touchOvr.elev : keyElev,
          firingCoax: mouseCoaxHeld || touchOvr.coax
        }
      : null;

    // Clear stale aimWorldPos when user drags the mobile turret joystick
    if (isActive && Math.abs(touchOvr.slew) > 0.05) {
      aimWorldPos = null;
    }

    stepTankVehicle(v, t, input, world, player, dt, ctrl);
  }

  // Step 3D ballistic projectiles & blast effects
  stepBallistics(world, dt);

  // Find nearest working zone when on foot
  const nearestZone = findNearestTankZone(player, world);

  // Render tanks, work zones, shells, craters, and aiming reticle
  renderTankModLayers(world, player, camera, nearestZone, aimWorldPos);

  // Update HUD + Mobile controls + MTO/Ammo modal
  updateTankHud(world, player, nearestZone, {
    onSpawnTank: () => { void spawnTankNearPlayer(); },
    onActivateZone: z => activateTankZone(z, player, world, { openWorkshop })
  });

  // Periodic save to mod storage
  saveTimer += dt;
  if (saveTimer >= 2.5) {
    saveTimer = 0;
    saveTankStates();
  }
});
