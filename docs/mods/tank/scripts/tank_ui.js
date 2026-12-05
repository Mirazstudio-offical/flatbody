const {
  TANK_TYPE,
  TANK_ENGINES,
  TANK_TRANSMISSIONS,
  SHELL_SPECS,
  SHELL_ORDER,
  getEngineDef,
  getTransmissionDef
} = require('scripts/tank_config.js');
const { applyTankPowertrain, fireMainCannon } = require('scripts/tank_physics.js');
const { consumePlayerItem } = require('scripts/tank_zones.js');
const { playZoneClick } = require('scripts/tank_audio.js');

let rootEl = null;
let modalVehId = null;
let modalTab = 'mto';
let lastModalSig = '';
let lastSpawnSig = '';
let lastZoneSig = '';
let lastFcsSig = '';
let mobControlsBuiltForTankId = null;
let touchTurretSlew = 0;
let touchTurretElev = 0;
let touchCoaxHeld = false;

function isTouchDevice() {
  if (typeof window === 'undefined') return false;
  if (document.getElementById('mobile-touch-overlay')) return true;
  if (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) return true;
  return (navigator.maxTouchPoints || 0) > 0 && window.innerWidth <= 1050;
}

function injectStyles() {
  if (document.getElementById('tank-mod-styles')) return;
  const style = document.createElement('style');
  style.id = 'tank-mod-styles';
  style.textContent = `
    #tank-mod-root {
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 45;
      font-family: 'Barlow', system-ui, sans-serif;
      font-variant-numeric: tabular-nums;
      color: #e9e6df;
      user-select: none;
      -webkit-user-select: none;
    }
    #tank-mod-root * { box-sizing: border-box; }
    .tm-btn {
      pointer-events: auto;
      background: rgba(20, 20, 22, 0.88);
      border: 1px solid rgba(201, 146, 43, 0.48);
      color: #f0c264;
      border-radius: 9px;
      padding: 6px 11px;
      font: 700 12px 'Barlow Condensed', sans-serif;
      letter-spacing: .05em;
      text-transform: uppercase;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      white-space: nowrap;
      transition: transform 0.08s ease, background 0.12s ease;
    }
    .tm-btn:active { transform: scale(0.95); }
    .tm-btn.on {
      background: rgba(201, 146, 43, 0.30);
      border-color: #e0ab45;
      color: #fff6df;
    }
    .tm-spawn-bar {
      position: fixed;
      top: 56px;
      left: 12px;
      display: flex;
      gap: 6px;
      align-items: center;
      pointer-events: none;
    }
    .tm-zone-prompt {
      position: fixed;
      bottom: 92px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: auto;
      background: rgba(18, 18, 21, 0.92);
      border: 1px solid rgba(224, 171, 69, 0.7);
      border-radius: 12px;
      padding: 7px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.45);
      cursor: pointer;
      max-width: 92vw;
    }
    .tm-zone-key {
      background: #c9922b;
      color: #141416;
      font: 800 12px 'Barlow Condensed', sans-serif;
      padding: 2px 7px;
      border-radius: 5px;
      flex-shrink: 0;
    }
    .tm-fcs-bar {
      position: fixed;
      top: 10px;
      left: 50%;
      transform: translateX(-50%);
      pointer-events: auto;
      background: rgba(18, 18, 21, 0.90);
      border: 1px solid rgba(201, 146, 43, 0.45);
      border-radius: 12px;
      padding: 6px 10px;
      display: flex;
      align-items: center;
      gap: 8px;
      max-width: calc(100vw - 260px);
      box-shadow: 0 8px 24px rgba(0,0,0,0.4);
    }
    @media (max-height: 440px), (max-width: 920px) {
      .tm-fcs-bar {
        padding: 4px 8px;
        gap: 5px;
        max-width: calc(100vw - 210px);
      }
    }
    .tm-fcs-col {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .tm-fcs-title {
      font: 700 13px 'Barlow Condensed', sans-serif;
      color: #e0ab45;
      letter-spacing: .05em;
      text-transform: uppercase;
      white-space: nowrap;
    }
    .tm-fcs-sub {
      font-size: 11px;
      color: #cbd5e1;
      white-space: nowrap;
    }
    .tm-shells {
      display: flex;
      gap: 4px;
      align-items: center;
    }
    .tm-shell-pill {
      pointer-events: auto;
      background: rgba(34, 36, 42, 0.85);
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 7px;
      padding: 3px 7px;
      color: #cbd5e1;
      font: 700 11px 'Barlow Condensed', sans-serif;
      cursor: pointer;
      display: flex;
      flex-direction: column;
      align-items: center;
      line-height: 1.05;
    }
    .tm-shell-pill.on {
      background: rgba(201, 146, 43, 0.28);
      border-color: #e0ab45;
      color: #fff;
    }
    .tm-reload-track {
      width: 68px;
      height: 5px;
      background: rgba(255,255,255,0.12);
      border-radius: 3px;
      overflow: hidden;
    }
    .tm-reload-fill {
      height: 100%;
      background: #e0ab45;
      transition: width 0.08s linear;
    }
    .tm-mob-turret-pad {
      position: fixed;
      left: 12px;
      top: 52%;
      transform: translateY(-50%);
      width: 92px;
      height: 92px;
      border-radius: 50%;
      background: rgba(18, 18, 21, 0.74);
      border: 1.5px solid rgba(224, 171, 69, 0.58);
      pointer-events: auto;
      touch-action: none;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 16px rgba(0,0,0,0.45);
    }
    @media (max-height: 410px) {
      .tm-mob-turret-pad {
        top: 58px;
        transform: none;
        width: 80px;
        height: 80px;
      }
    }
    .tm-mob-turret-knob {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      background: rgba(224, 171, 69, 0.35);
      border: 1.5px solid #e0ab45;
      pointer-events: none;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    .tm-mob-fire-cluster {
      position: fixed;
      right: 12px;
      bottom: 138px;
      display: flex;
      flex-direction: column;
      align-items: flex-end;
      gap: 6px;
      pointer-events: none;
    }
    @media (max-height: 410px) {
      .tm-mob-fire-cluster {
        bottom: 118px;
      }
    }
    .tm-fire-btn {
      pointer-events: auto;
      width: 60px;
      height: 60px;
      border-radius: 16px;
      background: rgba(185, 28, 28, 0.80);
      border: 2px solid #f87171;
      color: #fff;
      font: 800 12px 'Barlow Condensed', sans-serif;
      letter-spacing: .04em;
      text-transform: uppercase;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 2px;
      touch-action: none;
      box-shadow: 0 6px 20px rgba(0,0,0,0.45);
      cursor: pointer;
    }
    .tm-fire-btn.busy {
      background: rgba(34, 36, 42, 0.85);
      border-color: rgba(201, 146, 43, 0.6);
      color: #e0ab45;
    }
    .tm-coax-btn {
      pointer-events: auto;
      width: 54px;
      height: 40px;
      border-radius: 12px;
      background: rgba(20, 20, 22, 0.86);
      border: 1.5px solid rgba(224, 171, 69, 0.7);
      color: #f0c264;
      font: 700 11px 'Barlow Condensed', sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      touch-action: none;
      cursor: pointer;
    }
    .tm-coax-btn.on {
      background: rgba(224, 171, 69, 0.35);
      color: #fff;
    }
    .tm-modal-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(8, 9, 11, 0.72);
      backdrop-filter: blur(4px);
      pointer-events: auto;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 10px;
      z-index: 60;
    }
    .tm-modal {
      width: min(94vw, 760px);
      height: min(90vh, 480px);
      background: rgba(18, 19, 22, 0.96);
      border: 1px solid rgba(201, 146, 43, 0.55);
      border-radius: 14px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      box-shadow: 0 18px 48px rgba(0,0,0,0.65);
    }
    .tm-modal-head {
      padding: 10px 14px;
      border-bottom: 1px solid rgba(255,255,255,0.08);
      display: flex;
      align-items: center;
      gap: 8px;
      flex-shrink: 0;
    }
    .tm-modal-body {
      flex: 1;
      min-height: 0;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px;
      padding: 10px 14px;
    }
    .tm-col {
      min-height: 0;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: rgba(28, 29, 34, 0.72);
      border: 1px solid rgba(255,255,255,0.07);
      border-radius: 10px;
      padding: 8px;
    }
    .tm-col-title {
      font: 700 13px 'Barlow Condensed', sans-serif;
      color: #e0ab45;
      text-transform: uppercase;
      letter-spacing: .06em;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }
    .tm-scroll {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding-right: 2px;
    }
    .tm-card {
      background: rgba(16, 17, 20, 0.85);
      border: 1px solid rgba(255,255,255,0.1);
      border-radius: 8px;
      padding: 7px 9px;
      display: flex;
      flex-direction: column;
      gap: 3px;
      cursor: pointer;
      text-align: left;
      color: #e9e6df;
    }
    .tm-card.on {
      border-color: #e0ab45;
      background: rgba(201, 146, 43, 0.16);
    }
    .tm-modal-foot {
      padding: 8px 14px;
      border-top: 1px solid rgba(255,255,255,0.08);
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      flex-shrink: 0;
    }
  `;
  document.head.appendChild(style);
}

function ensureRoot() {
  injectStyles();
  if (!rootEl || !document.body.contains(rootEl)) {
    rootEl = document.createElement('div');
    rootEl.id = 'tank-mod-root';
    rootEl.innerHTML =
      '<div id="tm-slot-spawn"></div>' +
      '<div id="tm-slot-zone"></div>' +
      '<div id="tm-slot-fcs"></div>' +
      '<div id="tm-slot-mob"></div>' +
      '<div id="tank-mod-modal"></div>';
    document.body.appendChild(rootEl);
    lastSpawnSig = '';
    lastZoneSig = '';
    lastFcsSig = '';
    mobControlsBuiltForTankId = null;
  }
  return rootEl;
}

function destroyRoot() {
  if (rootEl && rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
  rootEl = null;
  const st = document.getElementById('tank-mod-styles');
  if (st && st.parentNode) st.parentNode.removeChild(st);
  touchTurretSlew = 0;
  touchTurretElev = 0;
  touchCoaxHeld = false;
  mobControlsBuiltForTankId = null;
}

function openWorkshop(veh, tab) {
  modalVehId = veh ? veh.id : null;
  modalTab = tab || 'mto';
  lastModalSig = '';
}

function closeWorkshop() {
  if (modalVehId) {
    const world = game.core.world;
    const veh = world && world.vehicles && world.vehicles.find(v => v.id === modalVehId);
    if (veh && veh.engineState && veh._tank) {
      veh.engineState.hoodOpen = false;
      veh._tank.mtoOpen = false;
    }
  }
  modalVehId = null;
  lastModalSig = '';
  const m = document.getElementById('tank-mod-modal');
  if (m) m.innerHTML = '';
}

function isWorkshopOpen() {
  return modalVehId !== null;
}

function getTouchControlOverrides() {
  return {
    slew: touchTurretSlew,
    elev: touchTurretElev,
    coax: touchCoaxHeld
  };
}

function bindTurretPad(pad) {
  if (!pad || pad._bound) return;
  pad._bound = true;
  const knob = pad.querySelector('.tm-mob-turret-knob');
  let activeId = null;

  const updateFromClient = (cx, cy) => {
    const rect = pad.getBoundingClientRect();
    const rx = (cx - (rect.left + rect.width / 2)) / (rect.width * 0.42);
    const ry = (cy - (rect.top + rect.height / 2)) / (rect.height * 0.42);
    const mag = Math.hypot(rx, ry);
    const clampedX = mag > 1 ? rx / mag : rx;
    const clampedY = mag > 1 ? ry / mag : ry;
    touchTurretSlew = Math.abs(clampedX) > 0.14 ? clampedX : 0;
    touchTurretElev = Math.abs(clampedY) > 0.22 ? -clampedY : 0;
    if (knob) {
      knob.style.transform = `translate(${Math.round(clampedX * 22)}px, ${Math.round(clampedY * 22)}px)`;
    }
  };

  const reset = () => {
    activeId = null;
    touchTurretSlew = 0;
    touchTurretElev = 0;
    if (knob) knob.style.transform = 'translate(0px, 0px)';
  };

  pad.addEventListener('touchstart', e => {
    e.preventDefault();
    e.stopPropagation();
    if (activeId === null && e.changedTouches.length > 0) {
      const tc = e.changedTouches[0];
      activeId = tc.identifier;
      updateFromClient(tc.clientX, tc.clientY);
    }
  }, { passive: false });

  pad.addEventListener('touchmove', e => {
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeId) {
        updateFromClient(e.changedTouches[i].clientX, e.changedTouches[i].clientY);
      }
    }
  }, { passive: false });

  pad.addEventListener('touchend', e => {
    e.preventDefault();
    e.stopPropagation();
    for (let i = 0; i < e.changedTouches.length; i++) {
      if (e.changedTouches[i].identifier === activeId) reset();
    }
  }, { passive: false });

  pad.addEventListener('touchcancel', reset);

  pad.addEventListener('mousedown', e => {
    e.preventDefault();
    e.stopPropagation();
    activeId = 'mouse';
    updateFromClient(e.clientX, e.clientY);
    const onMove = me => updateFromClient(me.clientX, me.clientY);
    const onUp = () => {
      reset();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  });
}

function updateWorkshopModal(world, player) {
  const container = document.getElementById('tank-mod-modal');
  if (!container) return;
  if (!modalVehId || !world || !world.vehicles) {
    if (container.innerHTML !== '') container.innerHTML = '';
    return;
  }
  const veh = world.vehicles.find(v => v.id === modalVehId);
  if (!veh || !veh._tank) {
    closeWorkshop();
    return;
  }
  const t = veh._tank;
  const es = veh.engineState || {};
  const fs = veh.fuelSystem || {};

  const sig = [
    modalTab, t.engineId, t.transmissionId, t.selectedShell,
    t.ammo.apfsds, t.ammo.he, t.ammo.heat, t.ammo.smoke, t.coaxAmmo,
    Math.round(t.trackLHealth), Math.round(t.trackRHealth), Math.round(t.hullArmorHealth),
    Math.round(es.engineHealth ?? 100), Math.round(fs.currentFuel ?? 0),
    (player && player.inventory ? player.inventory.length : 0)
  ].join('|');
  if (sig === lastModalSig) return;
  lastModalSig = sig;

  const invCount = id => (player && Array.isArray(player.inventory))
    ? player.inventory.reduce((sum, it) => sum + (it && it.itemId === id ? (it.count || 1) : 0), 0)
    : 0;

  let bodyHtml = '';
  if (modalTab === 'mto') {
    const enginesHtml = TANK_ENGINES.map(e => `
      <button type="button" class="tm-card ${t.engineId === e.id ? 'on' : ''}" data-eng="${e.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <strong style="font-size:13px;color:${t.engineId === e.id ? '#f0c264' : '#f8fafc'}">${e.nameRu}</strong>
          <span style="font-size:11px;color:#94a3b8">${e.redlineRPM} RPM</span>
        </div>
        <div style="font-size:11px;color:#a1a1aa">${e.note}</div>
      </button>
    `).join('');

    const trnsHtml = TANK_TRANSMISSIONS.map(tr => `
      <button type="button" class="tm-card ${t.transmissionId === tr.id ? 'on' : ''}" data-trn="${tr.id}">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
          <strong style="font-size:13px;color:${t.transmissionId === tr.id ? '#f0c264' : '#f8fafc'}">${tr.nameRu}</strong>
          <span style="font-size:11px;color:#94a3b8">${tr.maxSpeedKmh}/${tr.reverseMaxSpeedKmh} км/ч</span>
        </div>
        <div style="font-size:11px;color:#a1a1aa">${tr.note}</div>
      </button>
    `).join('');

    bodyHtml = `
      <div class="tm-col">
        <div class="tm-col-title">Двигатели МТО · ${getEngineDef(t.engineId).shortRu}</div>
        <div class="tm-scroll">${enginesHtml}</div>
      </div>
      <div class="tm-col">
        <div class="tm-col-title">Коробки передач КПП · ${getTransmissionDef(t.transmissionId).shortRu}</div>
        <div class="tm-scroll">${trnsHtml}</div>
      </div>
    `;
  } else {
    const shellsHtml = SHELL_ORDER.map(sid => {
      const sp = SHELL_SPECS[sid];
      const inInv = invCount(sp.itemId);
      const inRack = t.ammo[sid] || 0;
      return `
        <div class="tm-card">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;">
            <strong style="font-size:13px">${sp.nameRu}</strong>
            <span style="font-size:12px;color:#e0ab45">В АЗ: ${inRack}</span>
          </div>
          <div style="font-size:11px;color:#a1a1aa">${sp.muzzleVelMs} м/с · Пробитие ${sp.penetrationMm} мм · Инвентарь: ${inInv}</div>
          <div style="display:flex;gap:6px;margin-top:4px;">
            <button type="button" class="tm-btn" data-load-shell="${sid}">Зарядить (+1)</button>
            <button type="button" class="tm-btn" data-resupply-shell="${sid}">Пополнить (+4)</button>
          </div>
        </div>
      `;
    }).join('');

    const coaxInv = invCount('tank_mg_belt');
    const armorHtml = `
      <div class="tm-card">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:13px">Спаренный ПКТ 7.62×54R</strong>
          <span style="font-size:12px;color:#e0ab45">${t.coaxAmmo} патр.</span>
        </div>
        <div style="font-size:11px;color:#a1a1aa">Коробов в инвентаре: ${coaxInv}</div>
        <div style="display:flex;gap:6px;margin-top:4px;">
          <button type="button" class="tm-btn" data-load-coax="1">Зарядить ленту (+250)</button>
        </div>
      </div>
      <div class="tm-card">
        <strong style="font-size:13px">Состояние узлов и брони</strong>
        <div style="font-size:11px;color:#cbd5e1">Лобовая/бортовая броня: ${Math.round(t.hullArmorHealth)}%</div>
        <div style="font-size:11px;color:#cbd5e1">Погон башни: ${Math.round(t.turretRingHealth)}%</div>
        <div style="font-size:11px;color:#cbd5e1">Гусеницы: Л ${Math.round(t.trackLHealth)}% / П ${Math.round(t.trackRHealth)}%</div>
        <div style="font-size:11px;color:#cbd5e1">Двигатель / КПП: ${Math.round(es.engineHealth ?? 100)}% / ${Math.round(es.transmissionHealth ?? 100)}%</div>
        <div style="font-size:11px;color:#cbd5e1">Топливо ДТ: ${Math.round(fs.currentFuel ?? 0)} / ${Math.round(fs.maxFuel ?? 1200)} л</div>
      </div>
    `;

    bodyHtml = `
      <div class="tm-col">
        <div class="tm-col-title">Автомат заряжания 125 мм</div>
        <div class="tm-scroll">${shellsHtml}</div>
      </div>
      <div class="tm-col">
        <div class="tm-col-title">ПКТ и техническое состояние</div>
        <div class="tm-scroll">${armorHtml}</div>
      </div>
    `;
  }

  container.innerHTML = `
    <div class="tm-modal-backdrop" id="tm-backdrop">
      <div class="tm-modal" id="tm-modal-box">
        <div class="tm-modal-head">
          <span class="tm-fcs-title" style="font-size:16px">Т-72Б3 · Обслуживание и МТО</span>
          <button type="button" class="tm-btn ${modalTab === 'mto' ? 'on' : ''}" data-tab="mto">Двигатель и КПП</button>
          <button type="button" class="tm-btn ${modalTab === 'ammo' ? 'on' : ''}" data-tab="ammo">БК и Броня</button>
          <span style="flex:1"></span>
          <button type="button" class="tm-btn" data-close="1">Закрыть</button>
        </div>
        <div class="tm-modal-body">${bodyHtml}</div>
        <div class="tm-modal-foot">
          <button type="button" class="tm-btn" data-repair="1">Полный ремонт и заправка ДТ</button>
          <span style="font-size:11px;color:#94a3b8">ДВС: ${Math.round(es.engineHealth ?? 100)}% · Масло: ${Math.round(es.oilLevel ?? 100)}% · ОЖ: ${Math.round(es.radiatorWater ?? 100)}% · АКБ: ${Math.round(es.batteryCharge ?? 100)}%</span>
        </div>
      </div>
    </div>
  `;

  container.querySelector('#tm-backdrop').addEventListener('click', e => {
    if (e.target.id === 'tm-backdrop') closeWorkshop();
  });
  container.querySelector('#tm-modal-box').addEventListener('keydown', e => {
    if (e.code !== 'Escape') e.stopPropagation();
  });
  container.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeWorkshop));
  container.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    modalTab = b.getAttribute('data-tab');
    playZoneClick();
  }));
  container.querySelectorAll('[data-eng]').forEach(b => b.addEventListener('click', () => {
    const eid = b.getAttribute('data-eng');
    applyTankPowertrain(veh, t, eid, t.transmissionId);
    playZoneClick();
    game.notify('Установлен двигатель: ' + getEngineDef(eid).nameRu);
  }));
  container.querySelectorAll('[data-trn]').forEach(b => b.addEventListener('click', () => {
    const tid = b.getAttribute('data-trn');
    applyTankPowertrain(veh, t, t.engineId, tid);
    playZoneClick();
    game.notify('Установлена КПП: ' + getTransmissionDef(tid).nameRu);
  }));
  container.querySelectorAll('[data-load-shell]').forEach(b => b.addEventListener('click', () => {
    const sid = b.getAttribute('data-load-shell');
    const sp = SHELL_SPECS[sid];
    if (consumePlayerItem(player, sp.itemId)) {
      t.ammo[sid] = (t.ammo[sid] || 0) + 1;
      playZoneClick();
      game.notify('Заряжен 1× ' + sp.shortRu);
    } else {
      game.notify('Нет снаряда ' + sp.shortRu + ' в инвентаре');
    }
  }));
  container.querySelectorAll('[data-resupply-shell]').forEach(b => b.addEventListener('click', () => {
    const sid = b.getAttribute('data-resupply-shell');
    t.ammo[sid] = Math.min(28, (t.ammo[sid] || 0) + 4);
    playZoneClick();
    game.notify('Боекомплект пополнен: +4 ' + SHELL_SPECS[sid].shortRu);
  }));
  container.querySelectorAll('[data-load-coax]').forEach(b => b.addEventListener('click', () => {
    consumePlayerItem(player, 'tank_mg_belt');
    t.coaxAmmo = Math.min(2000, (t.coaxAmmo || 0) + 250);
    playZoneClick();
    game.notify('Короб ПКТ 7.62 загружен (+250)');
  }));
  container.querySelectorAll('[data-repair]').forEach(b => b.addEventListener('click', () => {
    if (veh.engineState) {
      veh.engineState.engineHealth = 100;
      veh.engineState.transmissionHealth = 100;
      veh.engineState.radiatorWater = 100;
      veh.engineState.radiatorPunctured = false;
      veh.engineState.oilLevel = 100;
      veh.engineState.oilPunctured = false;
      veh.engineState.batteryCharge = 100;
      veh.engineState.starterWorking = true;
      veh.engineState.isSeized = false;
      veh.engineState.transmissionJammed = false;
      veh.engineState.temperature = 75;
    }
    if (veh.fuelSystem) {
      veh.fuelSystem.currentFuel = veh.fuelSystem.maxFuel || 1200;
      veh.fuelSystem.tankPunctured = false;
    }
    t.trackLHealth = 100;
    t.trackRHealth = 100;
    t.turretRingHealth = 100;
    t.hullArmorHealth = 100;
    t.eraBlocks = [true, true, true, true, true, true, true, true];
    playZoneClick();
    game.notify('Танк полностью обслужен и заправлен ДТ');
  }));
}

function updateTankHud(world, player, nearestZone, hooks) {
  const isPlaying = game.host && typeof game.host.isPlaying === 'function' ? game.host.isPlaying() : true;
  if (!isPlaying) {
    if (rootEl) rootEl.style.display = 'none';
    return;
  }
  const root = ensureRoot();
  root.style.display = 'block';

  const spawnSlot = document.getElementById('tm-slot-spawn');
  const zoneSlot = document.getElementById('tm-slot-zone');
  const fcsSlot = document.getElementById('tm-slot-fcs');
  const mobSlot = document.getElementById('tm-slot-mob');
  if (!spawnSlot || !zoneSlot || !fcsSlot || !mobSlot) return;

  const mobile = isTouchDevice();
  const activeTank = (player && player.isInVehicle && world && world.vehicles)
    ? world.vehicles.find(v => v.id === player.currentVehicleId && v.type === TANK_TYPE && v._tank)
    : null;

  // 1. Spawn button slot (only on foot)
  const onFoot = !player || !player.isInVehicle;
  let hasNearbyTank = false;
  if (onFoot && world && world.vehicles && player) {
    for (let i = 0; i < world.vehicles.length; i++) {
      const v = world.vehicles[i];
      if (v && v.type === TANK_TYPE && Math.hypot(v.x - player.x, v.y - player.y) < 420) {
        hasNearbyTank = true;
        break;
      }
    }
  }
  const spawnSig = onFoot ? (hasNearbyTank ? 'new' : 'call') : 'off';
  if (spawnSig !== lastSpawnSig) {
    lastSpawnSig = spawnSig;
    if (onFoot) {
      spawnSlot.innerHTML = `<div class="tm-spawn-bar"><button type="button" class="tm-btn" id="tm-btn-spawn">${hasNearbyTank ? 'Новый Т-72Б3' : 'Вызвать Т-72Б3'}</button></div>`;
      const btn = document.getElementById('tm-btn-spawn');
      if (btn) btn.addEventListener('click', () => hooks.onSpawnTank());
    } else {
      spawnSlot.innerHTML = '';
    }
  }

  // 2. Working Zone prompt slot (on foot near zone)
  const zoneSig = (onFoot && nearestZone) ? (nearestZone.veh.id + '|' + nearestZone.id + '|' + nearestZone.hint) : 'none';
  if (zoneSig !== lastZoneSig) {
    lastZoneSig = zoneSig;
    if (onFoot && nearestZone) {
      zoneSlot.innerHTML = `
        <button type="button" class="tm-zone-prompt" id="tm-btn-zone">
          <span class="tm-zone-key">E</span>
          <div style="text-align:left">
            <div style="font:700 13px 'Barlow Condensed',sans-serif;color:#f0c264;text-transform:uppercase">${nearestZone.label}</div>
            <div style="font-size:11px;color:#cbd5e1">${nearestZone.hint}</div>
          </div>
        </button>
      `;
      const zb = document.getElementById('tm-btn-zone');
      if (zb) zb.addEventListener('click', () => hooks.onActivateZone(nearestZone));
    } else {
      zoneSlot.innerHTML = '';
    }
  }

  // 3. Fire Control System bar (when inside tank)
  if (!activeTank) {
    if (lastFcsSig !== 'none') {
      lastFcsSig = 'none';
      fcsSlot.innerHTML = '';
    }
  } else {
    const t = activeTank._tank;
    const spec = SHELL_SPECS[t.selectedShell] || SHELL_SPECS.apfsds;
    const reloadPct = t.reloadTimer > 0
      ? Math.max(0, Math.min(100, Math.round((1 - t.reloadTimer / t.reloadDuration) * 100)))
      : 100;
    const fcsStructSig = [
      activeTank.id, t.selectedShell, t.stabilizerOn, t.laserRangefinderOn,
      t.ammo.apfsds, t.ammo.he, t.ammo.heat, t.ammo.smoke
    ].join('|');

    if (fcsStructSig !== lastFcsSig) {
      lastFcsSig = fcsStructSig;
      const shellsBar = SHELL_ORDER.map((sid, idx) => {
        const sp = SHELL_SPECS[sid];
        const cnt = t.ammo[sid] || 0;
        return `
          <button type="button" class="tm-shell-pill ${t.selectedShell === sid ? 'on' : ''}" data-sel-shell="${sid}">
            <span>${idx + 1}·${sp.shortRu}</span>
            <span style="color:${cnt > 0 ? '#f0c264' : '#f87171'}">${cnt}</span>
          </button>
        `;
      }).join('');

      fcsSlot.innerHTML = `
        <div class="tm-fcs-bar">
          <div class="tm-fcs-col">
            <div class="tm-fcs-title" id="tm-fcs-head">Т-72Б3 · ${spec.shortRu}</div>
            <div class="tm-reload-track"><div class="tm-reload-fill" id="tm-fcs-fill" style="width:${reloadPct}%"></div></div>
            <div class="tm-fcs-sub" id="tm-fcs-sub">0 м · ПКТ 0</div>
          </div>
          <div class="tm-shells">${shellsBar}</div>
          <button type="button" class="tm-btn ${t.stabilizerOn ? 'on' : ''}" id="tm-btn-stab">СТАБ</button>
          <button type="button" class="tm-btn ${t.laserRangefinderOn ? 'on' : ''}" id="tm-btn-lrf">ЛД</button>
          <button type="button" class="tm-btn" id="tm-btn-mto">МТО/БК</button>
        </div>
      `;

      fcsSlot.querySelectorAll('[data-sel-shell]').forEach(b => {
        b.addEventListener('click', e => {
          e.stopPropagation();
          t.selectedShell = b.getAttribute('data-sel-shell');
          playZoneClick();
        });
      });
      const sb = document.getElementById('tm-btn-stab');
      if (sb) sb.addEventListener('click', e => { e.stopPropagation(); t.stabilizerOn = !t.stabilizerOn; playZoneClick(); });
      const lb = document.getElementById('tm-btn-lrf');
      if (lb) lb.addEventListener('click', e => { e.stopPropagation(); t.laserRangefinderOn = !t.laserRangefinderOn; playZoneClick(); });
      const mb = document.getElementById('tm-btn-mto');
      if (mb) mb.addEventListener('click', e => { e.stopPropagation(); openWorkshop(activeTank, 'mto'); });
    }

    // Live lightweight DOM updates (never destroys buttons!)
    const fHead = document.getElementById('tm-fcs-head');
    const fFill = document.getElementById('tm-fcs-fill');
    const fSub = document.getElementById('tm-fcs-sub');
    if (fHead) fHead.textContent = `Т-72Б3 · ${spec.shortRu} ${t.reloadTimer > 0 ? t.reloadTimer.toFixed(1) + 'с' : 'ГОТОВ'}`;
    if (fFill) fFill.style.width = `${reloadPct}%`;
    if (fSub) fSub.textContent = `${Math.round(t.aimDistanceM)} м · ${(t.gunElevationDeg >= 0 ? '+' : '') + t.gunElevationDeg.toFixed(1)}° · ПКТ ${t.coaxAmmo}`;
  }

  // 4. Persistent Mobile Touch Controls (Turret Aim Pad + Fire Cannon + Coax MG)
  if (!activeTank || !mobile) {
    if (mobControlsBuiltForTankId !== null) {
      mobControlsBuiltForTankId = null;
      mobSlot.innerHTML = '';
      touchTurretSlew = 0;
      touchTurretElev = 0;
      touchCoaxHeld = false;
    }
  } else {
    const t = activeTank._tank;
    if (mobControlsBuiltForTankId !== activeTank.id) {
      mobControlsBuiltForTankId = activeTank.id;
      mobSlot.innerHTML = `
        <div class="tm-mob-turret-pad" id="tm-mob-pad" title="Поворот башни и возвышение">
          <div class="tm-mob-turret-knob">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff6df" stroke-width="2.2">
              <circle cx="12" cy="12" r="5"></circle>
              <line x1="12" y1="2" x2="12" y2="7"></line>
              <line x1="12" y1="17" x2="12" y2="22"></line>
              <line x1="2" y1="12" x2="7" y2="12"></line>
              <line x1="17" y1="12" x2="22" y2="12"></line>
            </svg>
          </div>
        </div>
        <div class="tm-mob-fire-cluster">
          <button type="button" class="tm-fire-btn" id="tm-mob-fire">
            <span>125мм</span>
            <span id="tm-mob-fire-state">ОГОНЬ</span>
          </button>
          <button type="button" class="tm-coax-btn" id="tm-mob-coax">
            <span>ПКТ</span>
            <span>7.62</span>
          </button>
        </div>
      `;

      const pad = document.getElementById('tm-mob-pad');
      if (pad) bindTurretPad(pad);

      const fireBtn = document.getElementById('tm-mob-fire');
      if (fireBtn) {
        const doFire = e => {
          e.preventDefault();
          e.stopPropagation();
          fireMainCannon(activeTank, activeTank._tank, world, player);
        };
        fireBtn.addEventListener('touchstart', doFire, { passive: false });
        fireBtn.addEventListener('mousedown', doFire);
      }

      const coaxBtn = document.getElementById('tm-mob-coax');
      if (coaxBtn) {
        const startCoax = e => { e.preventDefault(); e.stopPropagation(); touchCoaxHeld = true; };
        const endCoax = e => { e.preventDefault(); e.stopPropagation(); touchCoaxHeld = false; };
        coaxBtn.addEventListener('touchstart', startCoax, { passive: false });
        coaxBtn.addEventListener('touchend', endCoax, { passive: false });
        coaxBtn.addEventListener('touchcancel', endCoax);
        coaxBtn.addEventListener('mousedown', startCoax);
        coaxBtn.addEventListener('mouseup', endCoax);
        coaxBtn.addEventListener('mouseleave', endCoax);
      }
    }

    // Update dynamic states without rebuilding touch DOM!
    const fireBtn = document.getElementById('tm-mob-fire');
    const fireState = document.getElementById('tm-mob-fire-state');
    const coaxBtn = document.getElementById('tm-mob-coax');
    if (fireBtn && fireState) {
      const busy = t.reloadTimer > 0;
      fireBtn.classList.toggle('busy', busy);
      fireState.textContent = busy ? t.reloadTimer.toFixed(1) + 'с' : 'ОГОНЬ';
    }
    if (coaxBtn) {
      coaxBtn.classList.toggle('on', touchCoaxHeld);
    }
  }

  updateWorkshopModal(world, player);
}

module.exports = {
  openWorkshop,
  closeWorkshop,
  isWorkshopOpen,
  getTouchControlOverrides,
  updateTankHud,
  destroyRoot
};
