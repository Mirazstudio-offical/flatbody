const TANK_TYPE = 'tank_t72';
const PX_PER_M = 10.0;
const SPEED_KMH_TO_PX_S = 4.4444;
const PX_S_TO_SPEED_KMH = 0.225;

const TANK_ENGINES = [
  {
    id: 'tank_v46',
    nameRu: 'В-46-6 (V12 Дизель, 780 л.с.)',
    shortRu: 'В-46-6 · 780 л.с.',
    hp: 780,
    fuel: 'diesel',
    idleRPM: 600,
    redlineRPM: 2000,
    maxRPM: 2450,
    powerMult: 1.0,
    consumptionMult: 0.95,
    heatMult: 0.88,
    rpmResponseMult: 0.65,
    turbo: null,
    soundBaseHz: 46,
    note: 'Базовый атмосферно-приводной V12, высокий ресурс и низкий нагрев'
  },
  {
    id: 'tank_v84',
    nameRu: 'В-84МС (V12 Нагнетатель, 840 л.с.)',
    shortRu: 'В-84МС · 840 л.с.',
    hp: 840,
    fuel: 'diesel',
    idleRPM: 620,
    redlineRPM: 2050,
    maxRPM: 2500,
    powerMult: 1.15,
    consumptionMult: 1.06,
    heatMult: 1.0,
    rpmResponseMult: 0.78,
    turbo: {
      id: 'tank_nc',
      nameRu: 'Центробежный нагнетатель НЦ',
      boostMax: 0.22,
      spoolRPM: 1050,
      lagRate: 2.8,
      isSupercharged: true
    },
    soundBaseHz: 50,
    note: 'Штатный многотопливный дизель Т-72Б3 с приводным нагнетателем'
  },
  {
    id: 'tank_v92',
    nameRu: 'В-92С2Ф (V12 ТКР-900, 1130 л.с.)',
    shortRu: 'В-92С2Ф · 1130 л.с.',
    hp: 1130,
    fuel: 'diesel',
    idleRPM: 640,
    redlineRPM: 2150,
    maxRPM: 2600,
    powerMult: 1.46,
    consumptionMult: 1.24,
    heatMult: 1.15,
    rpmResponseMult: 0.92,
    turbo: {
      id: 'tank_tkr900',
      nameRu: 'Турбокомпрессор ТКР-900',
      boostMax: 0.36,
      spoolRPM: 1100,
      lagRate: 2.4,
      isSupercharged: false
    },
    soundBaseHz: 54,
    note: 'Форсированный турбодизель для тяжёлого бездорожья и резкого разгона'
  },
  {
    id: 'tank_gtd1250',
    nameRu: 'ГТД-1250 (Газотурбинный, 1250 л.с.)',
    shortRu: 'ГТД-1250 · 1250 л.с.',
    hp: 1250,
    fuel: 'diesel',
    idleRPM: 900,
    redlineRPM: 3200,
    maxRPM: 3750,
    powerMult: 1.68,
    consumptionMult: 1.72,
    heatMult: 1.28,
    rpmResponseMult: 1.38,
    turbo: {
      id: 'tank_gtd_comp',
      nameRu: 'Двухвальная газовая турбина',
      boostMax: 0.42,
      spoolRPM: 1300,
      lagRate: 3.5,
      isSupercharged: false
    },
    soundBaseHz: 78,
    note: 'Реактивный свист турбины, мгновенный подхват, высокий расход ДТ'
  }
];

const TANK_TRANSMISSIONS = [
  {
    id: 'tank_bkp7',
    nameRu: 'БКП-7 (Планетарная МКПП 7+1)',
    shortRu: 'БКП-7 МКПП',
    kind: 'MT',
    transmissionType: 'MANUAL',
    ratios: [-3.8, 0, 5.4, 3.6, 2.5, 1.8, 1.32, 1.0, 0.78],
    finalDrive: 4.6,
    hasTransferCase: false,
    maxSpeedKmh: 65,
    reverseMaxSpeedKmh: 18,
    efficiency: 0.93,
    note: 'Классические 2 бортовые коробки передач: 7 вперёд, 1 назад'
  },
  {
    id: 'tank_gmp6',
    nameRu: 'ГМП-6 (Гидромеханическая АКПП)',
    shortRu: 'ГМП-6 АКПП',
    kind: 'AT',
    transmissionType: 'AUTO',
    ratios: [-3.5, 0, 4.8, 3.1, 2.1, 1.5, 1.1, 0.82],
    finalDrive: 4.4,
    hasTransferCase: false,
    maxSpeedKmh: 68,
    reverseMaxSpeedKmh: 22,
    efficiency: 0.89,
    note: 'Автоматическая коробка с гидротрансформатором — не глохнет под нагрузкой'
  },
  {
    id: 'tank_bkp4r',
    nameRu: 'БКП-4R (Реверсивная Т-80, 4+4R)',
    shortRu: 'БКП-4R Быстр. зад.',
    kind: 'MT',
    transmissionType: 'MANUAL',
    ratios: [-1.45, 0, 4.2, 2.5, 1.55, 0.96],
    finalDrive: 4.1,
    hasTransferCase: false,
    maxSpeedKmh: 74,
    reverseMaxSpeedKmh: 46,
    efficiency: 0.94,
    note: 'Скоростная КПП с быстрым задним ходом до 46 км/ч для отката из-под огня'
  },
  {
    id: 'tank_crawl8',
    nameRu: 'Тяговая КПП 8+2 с Делителем [LO/HI]',
    shortRu: 'Тягач 8+2 [LO/HI]',
    kind: 'RANGE',
    transmissionType: 'MANUAL',
    ratios: [-4.6, 0, 6.4, 4.5, 3.2, 2.3, 1.7, 1.25, 0.95, 0.75],
    finalDrive: 5.2,
    hasTransferCase: true,
    maxSpeedKmh: 60,
    reverseMaxSpeedKmh: 16,
    efficiency: 0.91,
    note: 'Пониженный ряд [X] умножает крутящий момент в 3 раза для тарана и грязи'
  }
];

const SHELL_SPECS = {
  apfsds: {
    id: 'apfsds',
    itemId: 'tank_shell_apfsds',
    shortRu: 'ОБПС',
    nameRu: 'ЗБМ42 «Манго» ОБПС',
    caliberMm: 125,
    subCaliberMm: 22,
    massKg: 4.85,
    muzzleVelMs: 490,       // world-playable supersonic (4900 px/s, sub-stepped 20x/frame)
    dragCoeff: 0.00018,     // extremely low aerodynamic drag (fin-stabilized dart)
    penetrationMm: 520,     // armor RHA equivalent
    ricochetAngleDeg: 18,   // bounces only at very shallow grazing (<18 deg)
    blastRadiusM: 1.8,
    blastDamage: 35,
    shrapnelCount: 0,
    overPenetrate: true,    // punches straight through civilian vehicles & trees
    recoilImpulse: 26,
    tracerColor: '#fef08a',
    coreColor: '#ffffff',
    smokeAmount: 0
  },
  he: {
    id: 'he',
    itemId: 'tank_shell_he',
    shortRu: 'ОФС',
    nameRu: 'ЗОФ26 Осколочно-фугасный',
    caliberMm: 125,
    subCaliberMm: 125,
    massKg: 23.0,
    muzzleVelMs: 245,
    dragCoeff: 0.00062,
    penetrationMm: 42,
    ricochetAngleDeg: 12,
    blastRadiusM: 12.5,     // 125 px blast wave!
    blastDamage: 165,
    shrapnelCount: 22,
    overPenetrate: false,
    recoilImpulse: 34,
    tracerColor: '#fb923c',
    coreColor: '#f97316',
    smokeAmount: 0
  },
  heat: {
    id: 'heat',
    itemId: 'tank_shell_heat',
    shortRu: 'КС',
    nameRu: 'ЗБК18М Кумулятивный',
    caliberMm: 125,
    subCaliberMm: 125,
    massKg: 19.0,
    muzzleVelMs: 275,
    dragCoeff: 0.00054,
    penetrationMm: 550,
    ricochetAngleDeg: 14,
    blastRadiusM: 5.5,
    blastDamage: 110,
    shrapnelCount: 10,
    overPenetrate: false,
    ignitesTarget: true,
    recoilImpulse: 30,
    tracerColor: '#38bdf8',
    coreColor: '#bae6fd',
    smokeAmount: 0
  },
  smoke: {
    id: 'smoke',
    itemId: 'tank_shell_smoke',
    shortRu: 'ДЫМ',
    nameRu: 'ЗД17 Дымовой',
    caliberMm: 125,
    subCaliberMm: 125,
    massKg: 16.5,
    muzzleVelMs: 185,
    dragCoeff: 0.00078,
    penetrationMm: 12,
    ricochetAngleDeg: 8,
    blastRadiusM: 2.5,
    blastDamage: 15,
    shrapnelCount: 0,
    overPenetrate: false,
    recoilImpulse: 22,
    tracerColor: '#cbd5e1',
    coreColor: '#f8fafc',
    smokeAmount: 28
  }
};

const SHELL_ORDER = ['apfsds', 'he', 'heat', 'smoke'];

const COAX_SPEC = {
  id: 'coax',
  nameRu: 'ПКТ 7.62×54R',
  caliberMm: 7.62,
  massKg: 0.0096,
  muzzleVelMs: 390,
  dragCoeff: 0.0011,
  penetrationMm: 16,
  ricochetAngleDeg: 24,
  rpm: 700,
  spreadRad: 0.014,
  tracerColor: '#fde047'
};

function getEngineDef(id) {
  return TANK_ENGINES.find(e => e.id === id) || TANK_ENGINES[1];
}

function getTransmissionDef(id) {
  return TANK_TRANSMISSIONS.find(t => t.id === id) || TANK_TRANSMISSIONS[0];
}

function createDefaultTankState() {
  return {
    engineId: 'tank_v84',
    transmissionId: 'tank_bkp7',
    turretAngle: 0,           // relative to hull angle (rad)
    targetTurretWorldAngle: null,
    stabilizerOn: true,
    laserRangefinderOn: true,
    gunElevationDeg: 1.8,     // -5 .. +16 deg
    aimDistanceM: 45,
    reloadTimer: 0,
    reloadDuration: 6.0,
    recoilOffset: 0,          // px visual slide back
    muzzleFlashTimer: 0,
    coaxCooldown: 0,
    coaxHeat: 0,
    selectedShell: 'apfsds',
    ammo: {
      apfsds: 12,
      he: 12,
      heat: 8,
      smoke: 4
    },
    coaxAmmo: 500,
    crewMode: 'combined',     // 'combined' | 'gunner' | 'driver'
    driverHatchOpen: false,
    commanderHatchOpen: false,
    mtoOpen: false,
    trackLHealth: 100,
    trackRHealth: 100,
    turretRingHealth: 100,
    hullArmorHealth: 100,
    eraBlocks: [true, true, true, true, true, true, true, true], // 4 left skirt, 4 right skirt
    trackPhaseL: 0,
    trackPhaseR: 0,
    skidAccumL: 0,
    skidAccumR: 0
  };
}

function ensureTankState(veh, persistedMap) {
  if (!veh || veh.type !== TANK_TYPE) return null;
  if (!veh._tank) {
    const saved = persistedMap && persistedMap[veh.id];
    const base = createDefaultTankState();
    if (saved && typeof saved === 'object') {
      Object.assign(base, saved);
      base.ammo = Object.assign({}, createDefaultTankState().ammo, saved.ammo || {});
      if (!Array.isArray(saved.eraBlocks) || saved.eraBlocks.length !== 8) {
        base.eraBlocks = [true, true, true, true, true, true, true, true];
      }
    }
    veh._tank = base;
  }
  return veh._tank;
}

module.exports = {
  TANK_TYPE,
  PX_PER_M,
  SPEED_KMH_TO_PX_S,
  PX_S_TO_SPEED_KMH,
  TANK_ENGINES,
  TANK_TRANSMISSIONS,
  SHELL_SPECS,
  SHELL_ORDER,
  COAX_SPEC,
  getEngineDef,
  getTransmissionDef,
  createDefaultTankState,
  ensureTankState
};
