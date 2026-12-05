const { TANK_TYPE } = require('scripts/tank_config.js');
const { playZoneClick } = require('scripts/tank_audio.js');

/**
 * Returns all interactive working zones on a tank in world space.
 * Coordinates are calibrated to tank dimensions length=74, width=38.
 */
function getTankZones(veh, t) {
  const cosH = Math.cos(veh.angle || 0);
  const sinH = Math.sin(veh.angle || 0);
  const toWorldHull = (lx, ly) => ({
    x: veh.x + lx * cosH - ly * sinH,
    y: veh.y + lx * sinH + ly * cosH
  });

  const pivot = toWorldHull(3, 0);
  const turWorld = (veh.angle || 0) + (t.turretAngle || 0);
  const cosT = Math.cos(turWorld);
  const sinT = Math.sin(turWorld);
  const toWorldTurret = (lx, ly) => ({
    x: pivot.x + lx * cosT - ly * sinT,
    y: pivot.y + lx * sinT + ly * cosT
  });

  const driver = toWorldHull(23, -6);
  const turret = toWorldTurret(-2, 4);
  const mto = toWorldHull(-24, 0);
  const ammo = toWorldTurret(-15, -5);
  const fuel = toWorldHull(-27, 15);
  const trackL = toWorldHull(0, -18);
  const trackR = toWorldHull(0, 18);

  return [
    {
      id: 'driver_hatch',
      label: 'Люк мехвода',
      hint: 'Сесть на место механика-водителя',
      x: driver.x,
      y: driver.y,
      w: 14,
      h: 11,
      angle: veh.angle || 0,
      radius: 20,
      color: '#e0ab45',
      veh
    },
    {
      id: 'turret_hatch',
      label: 'Люк башни (Наводчик)',
      hint: 'Занять место наводчика-оператора',
      x: turret.x,
      y: turret.y,
      w: 14,
      h: 14,
      angle: turWorld,
      radius: 21,
      color: '#38bdf8',
      veh
    },
    {
      id: 'mto_deck',
      label: 'МТО (Двигатель и КПП)',
      hint: 'Открыть МТО, сменить двигатель/КПП или починить',
      x: mto.x,
      y: mto.y,
      w: 22,
      h: 22,
      angle: veh.angle || 0,
      radius: 24,
      color: '#f59e0b',
      veh
    },
    {
      id: 'ammo_rack',
      label: 'Люк БК (Боеукладка)',
      hint: 'Зарядить 125-мм снаряды и короба ПКТ',
      x: ammo.x,
      y: ammo.y,
      w: 13,
      h: 13,
      angle: turWorld,
      radius: 20,
      color: '#fb923c',
      veh
    },
    {
      id: 'fuel_cap',
      label: 'Бак ДТ (1200 л)',
      hint: 'Заправить дизельным топливом или проверить баки',
      x: fuel.x,
      y: fuel.y,
      w: 11,
      h: 10,
      angle: veh.angle || 0,
      radius: 18,
      color: '#22c55e',
      veh
    },
    {
      id: 'track_left',
      label: 'Левая гусеница',
      hint: `Состояние: ${Math.round(t.trackLHealth)}% — обслуживание траков`,
      x: trackL.x,
      y: trackL.y,
      w: 52,
      h: 8,
      angle: veh.angle || 0,
      radius: 22,
      color: t.trackLHealth < 50 ? '#ef4444' : '#94a3b8',
      veh
    },
    {
      id: 'track_right',
      label: 'Правая гусеница',
      hint: `Состояние: ${Math.round(t.trackRHealth)}% — обслуживание траков`,
      x: trackR.x,
      y: trackR.y,
      w: 52,
      h: 8,
      angle: veh.angle || 0,
      radius: 22,
      color: t.trackRHealth < 50 ? '#ef4444' : '#94a3b8',
      veh
    }
  ];
}

function findNearestTankZone(player, world) {
  if (!player || player.isInVehicle || !world || !world.vehicles) return null;
  let best = null;
  let bestScore = Infinity;
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (!v || v.type !== TANK_TYPE || !v._tank) continue;
    const dVeh = Math.hypot(v.x - player.x, v.y - player.y);
    if (dVeh > 110) continue;
    const zones = getTankZones(v, v._tank);
    for (let j = 0; j < zones.length; j++) {
      const z = zones[j];
      const d = Math.hypot(z.x - player.x, z.y - player.y);
      if (d <= z.radius + 14 && d < bestScore) {
        bestScore = d;
        best = z;
      }
    }
  }
  return best;
}

function enterTankSeat(veh, t, crewMode, player, world) {
  if (!veh || !player) return;
  if (player.isInVehicle && player.currentVehicleId) {
    const old = world.vehicles.find(v => v.id === player.currentVehicleId);
    if (old) {
      old.isPlayerControlled = false;
      old.isParked = true;
    }
  }
  veh.isLocked = false;
  veh.isParked = false;
  veh.isPlayerControlled = true;
  player.isInVehicle = true;
  player.currentVehicleId = veh.id;
  player.x = veh.x;
  player.y = veh.y;
  player.angle = veh.angle;
  t.crewMode = crewMode;
  if (crewMode === 'driver') t.driverHatchOpen = false;
  if (crewMode === 'gunner') t.commanderHatchOpen = true;
  if (typeof game.core.setIsInVehicle === 'function') {
    game.core.setIsInVehicle(true);
  }
  playZoneClick();
  game.notify(crewMode === 'gunner' ? 'Место наводчика-оператора (Башня 2А46М-5)' : 'Место механика-водителя Т-72Б3');
}

function consumePlayerItem(player, itemId) {
  if (!player || !Array.isArray(player.inventory)) return false;
  const idx = player.inventory.findIndex(it => it && it.itemId === itemId && (it.count || 1) > 0);
  if (idx < 0) return false;
  const it = player.inventory[idx];
  if ((it.count || 1) > 1) it.count -= 1;
  else player.inventory.splice(idx, 1);
  return true;
}

function activateTankZone(zone, player, world, callbacks) {
  if (!zone || !zone.veh || !zone.veh._tank) return;
  const veh = zone.veh;
  const t = veh._tank;
  playZoneClick();

  if (zone.id === 'driver_hatch') {
    enterTankSeat(veh, t, 'combined', player, world);
    return;
  }

  if (zone.id === 'turret_hatch') {
    enterTankSeat(veh, t, 'gunner', player, world);
    return;
  }

  if (zone.id === 'mto_deck') {
    if (veh.engineState) {
      veh.engineState.hoodOpen = true;
      t.mtoOpen = true;
    }
    if (callbacks && callbacks.openWorkshop) {
      callbacks.openWorkshop(veh, 'mto');
    }
    return;
  }

  if (zone.id === 'ammo_rack') {
    if (callbacks && callbacks.openWorkshop) {
      callbacks.openWorkshop(veh, 'ammo');
    }
    return;
  }

  if (zone.id === 'fuel_cap') {
    const fs = veh.fuelSystem;
    if (!fs) return;
    const cap = fs.maxFuel || 1200;
    const cur = fs.currentFuel || 0;
    if (cur >= cap - 1) {
      game.notify(`Бак полон: ${Math.round(cur)} / ${cap} л ДТ`);
      return;
    }
    const added = Math.min(cap - cur, 150);
    fs.currentFuel = cur + added;
    fs.fuelType = 'diesel';
    game.notify(`Дозаправка ДТ: +${Math.round(added)} л (${Math.round(fs.currentFuel)} / ${cap} л)`);
    return;
  }

  if (zone.id === 'track_left' || zone.id === 'track_right') {
    const isLeft = zone.id === 'track_left';
    const curHp = isLeft ? t.trackLHealth : t.trackRHealth;
    const hasKit = consumePlayerItem(player, 'tank_repair_kit') || consumePlayerItem(player, 'repair_kit');
    if (hasKit) {
      if (isLeft) t.trackLHealth = 100;
      else t.trackRHealth = 100;
      t.eraBlocks = [true, true, true, true, true, true, true, true];
      game.notify((isLeft ? 'Левая' : 'Правая') + ' гусеница и блоки ДЗ полностью восстановлены по ЗИП');
    } else if (curHp < 65) {
      if (isLeft) t.trackLHealth = 65;
      else t.trackRHealth = 65;
      game.notify((isLeft ? 'Левая' : 'Правая') + ' гусеница натянута подручным инструментом (65%)');
    } else {
      game.notify((isLeft ? 'Левая' : 'Правая') + ` гусеница в норме (${Math.round(curHp)}%). Для 100% и ДЗ нужен ЗИП`);
    }
  }
}

module.exports = {
  getTankZones,
  findNearestTankZone,
  enterTankSeat,
  consumePlayerItem,
  activateTankZone
};
