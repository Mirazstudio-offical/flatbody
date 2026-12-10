/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  CartridgeAttributes,
  InventoryItem,
  MagazineAttributes,
  MagazineItemState,
  MagazineLoadedRoundSummary,
  PneumaticPropellantType,
  WeaponCategory,
  WeaponClass,
  WeaponFeedType,
  WeaponFireMode,
  WeaponItemState,
} from './types';

// Unified catalog item identifiers for cartridges and magazines
export const UNIFIED_CARTRIDGE_ITEM_ID = 'cartridge';
export const UNIFIED_MAGAZINE_ITEM_ID = 'magazine';

// ============================================================================
// AMMUNITION SPECIFICATIONS (Real-world ballistics & terminal mechanics)
// ============================================================================

export interface AmmoSpec {
  id: string;
  caliber: string;
  caliberRu: string;
  name: string;
  nameRu: string;
  shortLabelRu: string;
  descriptionRu: string;
  weaponClass: WeaponClass;
  bulletType:
    | 'fmj'
    | 'jhp'
    | 'ap'
    | 'subsonic'
    | 'tracer'
    | 'sp'
    | 'sniper'
    | 'buckshot'
    | 'birdshot'
    | 'slug'
    | 'rubber'
    | 'lead'
    | 'bb_steel'
    | 'pellet_domed'
    | 'pellet_wadcutter'
    | 'pellet_pointed'
    | 'pellet_hollow'
    | 'pellet_heavy'
    | 'pellet_slug';
  caliberMm: number;
  massGrams: number;          // single projectile/pellet mass in grams
  pelletCount: number;        // 1 for bullet/slug/pellet; 9 for buckshot; 16 for birdshot
  spreadConeRad: number;      // intrinsic multi-pellet choke spread (0 for single bullet)
  velocityMult: number;       // multiplier on weapon baseline muzzle velocity
  dragCoeff: number;          // aerodynamic drag (1/m): high for BBs/birdshot, low for spitzer rifle bullets
  penetration: number;        // 0..100 (steel/bone/clothing/car penetration)
  expansion: number;          // 0.4..2.4 (soft-tissue wound cavity & bleeding multiplier)
  bluntFactor: number;        // 0.2..2.2 (blunt shock / bruise / knockdown)
  recoilMult: number;         // recoil momentum multiplier
  noiseMult: number;          // gunshot acoustic multiplier
  isNonLethal?: boolean;
  isTracer?: boolean;
  tracerColor?: string;
  isSteelBb?: boolean;
  ricochetBonus?: number;     // extra ricochet tendency (steel BBs & FMJ)
  casingColor: string;
  casingLengthPx: number;
  casingWidthPx: number;
  tipColor: string;
  boxColor: string;
  boxAccent: string;
  unitWeightKg: number;       // weight per round in kg
  maxStack: number;           // max stack count in inventory
  defaultPackCount: number;   // default spawned pack size
}

export const AMMO_SPECS: Record<string, AmmoSpec> = {
  // --- 9x18 PM ---
  ammo_9x18_fmj: {
    id: 'ammo_9x18_fmj',
    caliber: '9x18',
    caliberRu: '9×18 ПМ',
    name: '9x18 PM FMJ',
    nameRu: 'Патроны 9×18 ПМ (FMJ)',
    shortLabelRu: '9×18 FMJ',
    descriptionRu: 'Стандартные оболочечные патроны 9×18 мм ПМ со стальным сердечником (9-Пст). Умеренная отдача и стабильное пробитие.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 9.27,
    massGrams: 6.1,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0042,
    penetration: 34,
    expansion: 1.0,
    bluntFactor: 0.85,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#c9a648',
    casingLengthPx: 2.3,
    casingWidthPx: 1.05,
    tipColor: '#b87333',
    boxColor: '#6b5b45',
    boxAccent: '#d4a34f',
    unitWeightKg: 0.01,
    maxStack: 120,
    defaultPackCount: 16,
  },
  ammo_9x18_jhp: {
    id: 'ammo_9x18_jhp',
    caliber: '9x18',
    caliberRu: '9×18 ПМ',
    name: '9x18 PM JHP',
    nameRu: 'Патроны 9×18 ПМ (Экспансивные JHP)',
    shortLabelRu: '9×18 JHP',
    descriptionRu: 'Экспансивные пули с полостью в носике. Раскрываются в мягких тканях, вызывая сильное кровотечение и шок, но хуже пробивают преграды.',
    weaponClass: 'firearm',
    bulletType: 'jhp',
    caliberMm: 9.27,
    massGrams: 6.2,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.96,
    dragCoeff: 0.0048,
    penetration: 20,
    expansion: 1.75,
    bluntFactor: 1.15,
    recoilMult: 1.02,
    noiseMult: 0.98,
    casingColor: '#d4b259',
    casingLengthPx: 2.3,
    casingWidthPx: 1.05,
    tipColor: '#dc2626',
    boxColor: '#3f2a2a',
    boxAccent: '#ef4444',
    unitWeightKg: 0.01,
    maxStack: 120,
    defaultPackCount: 16,
  },

  // --- 7.62x25 TT ---
  ammo_762x25_fmj: {
    id: 'ammo_762x25_fmj',
    caliber: '7.62x25',
    caliberRu: '7.62×25 ТТ',
    name: '7.62x25 TT Pst',
    nameRu: 'Патроны 7.62×25 ТТ (Пст)',
    shortLabelRu: '7.62×25 ТТ',
    descriptionRu: 'Высокоскоростные бутылочные патроны 7.62×25 мм ТТ. Начальная скорость ~430 м/с, отличная настильность и пробитие преград.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 7.85,
    massGrams: 5.5,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0034,
    penetration: 52,
    expansion: 0.95,
    bluntFactor: 0.85,
    recoilMult: 1.08,
    noiseMult: 1.12,
    casingColor: '#c7a44a',
    casingLengthPx: 2.8,
    casingWidthPx: 1.0,
    tipColor: '#b46a34',
    boxColor: '#5c5346',
    boxAccent: '#eab308',
    unitWeightKg: 0.011,
    maxStack: 120,
    defaultPackCount: 16,
  },

  // --- 9x19 Parabellum ---
  ammo_9x19_fmj: {
    id: 'ammo_9x19_fmj',
    caliber: '9x19',
    caliberRu: '9×19 Luger',
    name: '9x19 Luger FMJ',
    nameRu: 'Патроны 9×19 Parabellum (FMJ)',
    shortLabelRu: '9×19 FMJ',
    descriptionRu: 'Классические 9×19 мм Luger с латунной гильзой и цельнометаллической оболочкой. Универсальный пистолетный боеприпас.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 9.01,
    massGrams: 8.0,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0038,
    penetration: 40,
    expansion: 1.08,
    bluntFactor: 0.95,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#d9b54e',
    casingLengthPx: 2.5,
    casingWidthPx: 1.05,
    tipColor: '#c27b3a',
    boxColor: '#1f2937',
    boxAccent: '#e0ab45',
    unitWeightKg: 0.012,
    maxStack: 150,
    defaultPackCount: 25,
  },
  ammo_9x19_ap: {
    id: 'ammo_9x19_ap',
    caliber: '9x19',
    caliberRu: '9×19 7Н21',
    name: '9x19 7N21 AP',
    nameRu: 'Патроны 9×19 (7Н21 Бронебойный)',
    shortLabelRu: '9×19 БП',
    descriptionRu: 'Усиленный бронебойный патрон с термоупрочнённым стальным сердечником. Пробивает кузова машин, стёкла и плотную защиту.',
    weaponClass: 'firearm',
    bulletType: 'ap',
    caliberMm: 9.01,
    massGrams: 5.4,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.22,
    dragCoeff: 0.0036,
    penetration: 66,
    expansion: 0.85,
    bluntFactor: 0.88,
    recoilMult: 1.15,
    noiseMult: 1.15,
    casingColor: '#6b7280',
    casingLengthPx: 2.5,
    casingWidthPx: 1.05,
    tipColor: '#18181b',
    boxColor: '#1e242b',
    boxAccent: '#64748b',
    unitWeightKg: 0.011,
    maxStack: 150,
    defaultPackCount: 25,
  },
  ammo_9x19_subsonic: {
    id: 'ammo_9x19_subsonic',
    caliber: '9x19',
    caliberRu: '9×19 Дозв.',
    name: '9x19 Subsonic',
    nameRu: 'Патроны 9×19 (Дозвуковой Subsonic)',
    shortLabelRu: '9×19 Дозв.',
    descriptionRu: 'Тяжёлая 9.5 г пуля со скоростью ниже звукового барьера (~295 м/с). Сниженная громкость выстрела и мягкая отдача.',
    weaponClass: 'firearm',
    bulletType: 'subsonic',
    caliberMm: 9.01,
    massGrams: 9.5,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.78,
    dragCoeff: 0.0044,
    penetration: 30,
    expansion: 1.12,
    bluntFactor: 1.05,
    recoilMult: 0.84,
    noiseMult: 0.62,
    casingColor: '#d4af37',
    casingLengthPx: 2.5,
    casingWidthPx: 1.05,
    tipColor: '#22c55e',
    boxColor: '#1f3328',
    boxAccent: '#4ade80',
    unitWeightKg: 0.013,
    maxStack: 150,
    defaultPackCount: 25,
  },

  // --- .357 Magnum ---
  ammo_357_jhp: {
    id: 'ammo_357_jhp',
    caliber: '.357',
    caliberRu: '.357 Magnum',
    name: '.357 Magnum JHP',
    nameRu: 'Патроны .357 Magnum (JHP)',
    shortLabelRu: '.357 Mag',
    descriptionRu: 'Мощные револьверные патроны Магнум. Высокая энергия (~780 Дж), сильная кавитация, жёсткая отдача и громкий выстрел.',
    weaponClass: 'firearm',
    bulletType: 'jhp',
    caliberMm: 9.07,
    massGrams: 10.2,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0035,
    penetration: 54,
    expansion: 1.85,
    bluntFactor: 1.4,
    recoilMult: 1.25,
    noiseMult: 1.28,
    casingColor: '#e2c266',
    casingLengthPx: 3.1,
    casingWidthPx: 1.15,
    tipColor: '#b91c1c',
    boxColor: '#451a03',
    boxAccent: '#f59e0b',
    unitWeightKg: 0.016,
    maxStack: 96,
    defaultPackCount: 18,
  },

  // --- 5.45x39 ---
  ammo_545x39_fmj: {
    id: 'ammo_545x39_fmj',
    caliber: '5.45x39',
    caliberRu: '5.45×39 7Н6',
    name: '5.45x39 7N6 FMJ',
    nameRu: 'Патроны 5.45×39 (7Н6 FMJ)',
    shortLabelRu: '5.45 7Н6',
    descriptionRu: 'Штатный малоимпульсный автоматный патрон. Высокая скорость (890 м/с), полость в головной части вызывает раннее кувыркание в тканях.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 5.62,
    massGrams: 3.42,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0019,
    penetration: 64,
    expansion: 1.38,
    bluntFactor: 0.9,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#5c6b53',
    casingLengthPx: 3.6,
    casingWidthPx: 1.0,
    tipColor: '#b46936',
    boxColor: '#3a4534',
    boxAccent: '#a3b18a',
    unitWeightKg: 0.0105,
    maxStack: 180,
    defaultPackCount: 30,
  },
  ammo_545x39_ap: {
    id: 'ammo_545x39_ap',
    caliber: '5.45x39',
    caliberRu: '5.45×39 БП',
    name: '5.45x39 7N22 AP',
    nameRu: 'Патроны 5.45×39 (7Н22 Бронебойный)',
    shortLabelRu: '5.45 БП',
    descriptionRu: 'Бронебойный патрон с чёрным носиком. Легко прошивает кузова автомобилей, двигатели и укрытия.',
    weaponClass: 'firearm',
    bulletType: 'ap',
    caliberMm: 5.62,
    massGrams: 3.68,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.02,
    dragCoeff: 0.0018,
    penetration: 84,
    expansion: 1.15,
    bluntFactor: 0.92,
    recoilMult: 1.06,
    noiseMult: 1.04,
    casingColor: '#4b5548',
    casingLengthPx: 3.6,
    casingWidthPx: 1.0,
    tipColor: '#111827',
    boxColor: '#242926',
    boxAccent: '#94a3b8',
    unitWeightKg: 0.011,
    maxStack: 180,
    defaultPackCount: 30,
  },
  ammo_545x39_tracer: {
    id: 'ammo_545x39_tracer',
    caliber: '5.45x39',
    caliberRu: '5.45×39 7Т3',
    name: '5.45x39 7T3 Tracer',
    nameRu: 'Патроны 5.45×39 (7Т3 Трассер)',
    shortLabelRu: '5.45 Трасс.',
    descriptionRu: 'Трассирующие патроны с зелёным носиком. Оставляют яркий светящийся след в полёте и способны поджечь пролитое топливо.',
    weaponClass: 'firearm',
    bulletType: 'tracer',
    caliberMm: 5.62,
    massGrams: 3.2,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.98,
    dragCoeff: 0.0021,
    penetration: 56,
    expansion: 1.25,
    bluntFactor: 0.88,
    recoilMult: 0.98,
    noiseMult: 1.02,
    isTracer: true,
    tracerColor: '#ff4d2e',
    casingColor: '#5c6b53',
    casingLengthPx: 3.6,
    casingWidthPx: 1.0,
    tipColor: '#22c55e',
    boxColor: '#2d3b2b',
    boxAccent: '#ef4444',
    unitWeightKg: 0.0105,
    maxStack: 180,
    defaultPackCount: 30,
  },

  // --- 7.62x39 ---
  ammo_762x39_fmj: {
    id: 'ammo_762x39_fmj',
    caliber: '7.62x39',
    caliberRu: '7.62×39 ПС',
    name: '7.62x39 PS FMJ',
    nameRu: 'Патроны 7.62×39 (ПС Оболочка)',
    shortLabelRu: '7.62×39 ПС',
    descriptionRu: 'Тяжёлый промежуточный патрон АКМ/СКС. Высокая пробивная способность через кустарник, доски и автометалл.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 7.92,
    massGrams: 7.9,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0024,
    penetration: 74,
    expansion: 1.25,
    bluntFactor: 1.25,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#5d6b52',
    casingLengthPx: 3.8,
    casingWidthPx: 1.15,
    tipColor: '#b87038',
    boxColor: '#4c4637',
    boxAccent: '#d97706',
    unitWeightKg: 0.016,
    maxStack: 150,
    defaultPackCount: 20,
  },
  ammo_762x39_sp: {
    id: 'ammo_762x39_sp',
    caliber: '7.62x39',
    caliberRu: '7.62×39 SP',
    name: '7.62x39 Soft Point',
    nameRu: 'Патроны 7.62×39 (SP Охотничьи)',
    shortLabelRu: '7.62×39 SP',
    descriptionRu: 'Охотничья полуоболочечная пуля с оголённым свинцовым носиком. Даёт мощный экспансивный раневой канал по крупному зверю.',
    weaponClass: 'firearm',
    bulletType: 'sp',
    caliberMm: 7.92,
    massGrams: 8.1,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.97,
    dragCoeff: 0.0027,
    penetration: 52,
    expansion: 2.05,
    bluntFactor: 1.4,
    recoilMult: 1.04,
    noiseMult: 1.0,
    casingColor: '#7a7265',
    casingLengthPx: 3.8,
    casingWidthPx: 1.15,
    tipColor: '#9ca3af',
    boxColor: '#5c3a21',
    boxAccent: '#f59e0b',
    unitWeightKg: 0.0165,
    maxStack: 150,
    defaultPackCount: 20,
  },

  // --- 7.62x54R ---
  ammo_762x54r_lps: {
    id: 'ammo_762x54r_lps',
    caliber: '7.62x54R',
    caliberRu: '7.62×54R ЛПС',
    name: '7.62x54R LPS',
    nameRu: 'Патроны 7.62×54R (ЛПС Винтовочные)',
    shortLabelRu: '7.62×54R',
    descriptionRu: 'Полноценный винтовочный патрон с закраиной (СВД, Мосин). Около 3400 Дж дульной энергии, колоссальное пробитие и отдача.',
    weaponClass: 'firearm',
    bulletType: 'fmj',
    caliberMm: 7.92,
    massGrams: 9.6,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0014,
    penetration: 88,
    expansion: 1.45,
    bluntFactor: 1.55,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#b59449',
    casingLengthPx: 4.5,
    casingWidthPx: 1.25,
    tipColor: '#cbd5e1',
    boxColor: '#4b473a',
    boxAccent: '#e2e8f0',
    unitWeightKg: 0.022,
    maxStack: 100,
    defaultPackCount: 20,
  },
  ammo_762x54r_sn: {
    id: 'ammo_762x54r_sn',
    caliber: '7.62x54R',
    caliberRu: '7.62×54R 7Н1',
    name: '7.62x54R 7N1 Sniper',
    nameRu: 'Патроны 7.62×54R (7Н1 Снайперские)',
    shortLabelRu: '7.62 7Н1',
    descriptionRu: 'Высокоточные снайперские патроны отборной навески. Минимальный разброс, высочайшая настильность и пробитие на дальних дистанциях.',
    weaponClass: 'firearm',
    bulletType: 'sniper',
    caliberMm: 7.92,
    massGrams: 9.8,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.03,
    dragCoeff: 0.0011,
    penetration: 92,
    expansion: 1.55,
    bluntFactor: 1.6,
    recoilMult: 1.04,
    noiseMult: 1.03,
    casingColor: '#c9a648',
    casingLengthPx: 4.5,
    casingWidthPx: 1.25,
    tipColor: '#d4af37',
    boxColor: '#2c3024',
    boxAccent: '#e0ab45',
    unitWeightKg: 0.023,
    maxStack: 100,
    defaultPackCount: 10,
  },

  // --- 12 Gauge Shotgun ---
  ammo_12g_buckshot: {
    id: 'ammo_12g_buckshot',
    caliber: '12g',
    caliberRu: '12/70 Картечь',
    name: '12G Buckshot 8.5mm',
    nameRu: 'Патроны 12 кал. (Картечь 8.5 мм)',
    shortLabelRu: '12к Картечь',
    descriptionRu: 'Охотничья картечь 8.5 мм (9 свинцовых шаров в снопе). Сокрушительное останавливающее действие на ближней дистанции.',
    weaponClass: 'firearm',
    bulletType: 'buckshot',
    caliberMm: 8.5,
    massGrams: 3.6,
    pelletCount: 9,
    spreadConeRad: 0.082,
    velocityMult: 1.0,
    dragCoeff: 0.011,
    penetration: 36,
    expansion: 1.35,
    bluntFactor: 1.25,
    recoilMult: 1.0,
    noiseMult: 1.0,
    casingColor: '#b91c1c',
    casingLengthPx: 4.3,
    casingWidthPx: 1.65,
    tipColor: '#991b1b',
    boxColor: '#7f1d1d',
    boxAccent: '#fbbf24',
    unitWeightKg: 0.045,
    maxStack: 60,
    defaultPackCount: 10,
  },
  ammo_12g_birdshot: {
    id: 'ammo_12g_birdshot',
    caliber: '12g',
    caliberRu: '12/70 Дробь №5',
    name: '12G Birdshot #5',
    nameRu: 'Патроны 12 кал. (Дробь №5)',
    shortLabelRu: '12к Дробь',
    descriptionRu: 'Широкая осыпь из 16 дробин. Слабо пробивает плотную одежду и крупного зверя, но надёжно поражает мелкую дичь.',
    weaponClass: 'firearm',
    bulletType: 'birdshot',
    caliberMm: 3.0,
    massGrams: 1.8,
    pelletCount: 16,
    spreadConeRad: 0.135,
    velocityMult: 0.96,
    dragCoeff: 0.022,
    penetration: 14,
    expansion: 0.75,
    bluntFactor: 0.7,
    recoilMult: 0.85,
    noiseMult: 0.95,
    casingColor: '#15803d',
    casingLengthPx: 4.3,
    casingWidthPx: 1.65,
    tipColor: '#166534',
    boxColor: '#14532d',
    boxAccent: '#86efac',
    unitWeightKg: 0.042,
    maxStack: 60,
    defaultPackCount: 10,
  },
  ammo_12g_slug: {
    id: 'ammo_12g_slug',
    caliber: '12g',
    caliberRu: '12/70 Пуля',
    name: '12G Poleva Slug',
    nameRu: 'Патроны 12 кал. (Пуля Полева)',
    shortLabelRu: '12к Пуля',
    descriptionRu: 'Тяжёлая подкалиберная 28 г пуля. Пробивает блоки двигателей, перебивает крупные кости и валит медведя или лося.',
    weaponClass: 'firearm',
    bulletType: 'slug',
    caliberMm: 16.5,
    massGrams: 28.0,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.12,
    dragCoeff: 0.0052,
    penetration: 70,
    expansion: 2.1,
    bluntFactor: 2.0,
    recoilMult: 1.25,
    noiseMult: 1.08,
    casingColor: '#1d4ed8',
    casingLengthPx: 4.3,
    casingWidthPx: 1.65,
    tipColor: '#cbd5e1',
    boxColor: '#1e3a8a',
    boxAccent: '#93c5fd',
    unitWeightKg: 0.048,
    maxStack: 60,
    defaultPackCount: 10,
  },
  ammo_12g_rubber: {
    id: 'ammo_12g_rubber',
    caliber: '12g',
    caliberRu: '12/70 Травмат.',
    name: '12G Rubber Slug',
    nameRu: 'Патроны 12 кал. (Резиновая пуля)',
    shortLabelRu: '12к Резина',
    descriptionRu: 'Нелетальный травматический боеприпас с тяжёлым резиновым шаром. Сильнейший болевой шок, гематомы и сбивание с ног без проникающего ранения.',
    weaponClass: 'firearm',
    bulletType: 'rubber',
    caliberMm: 17.5,
    massGrams: 7.5,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.56,
    dragCoeff: 0.018,
    penetration: 5,
    expansion: 0.25,
    bluntFactor: 2.15,
    recoilMult: 0.52,
    noiseMult: 0.72,
    isNonLethal: true,
    casingColor: '#e2e8f0',
    casingLengthPx: 4.3,
    casingWidthPx: 1.65,
    tipColor: '#111827',
    boxColor: '#334155',
    boxAccent: '#f8fafc',
    unitWeightKg: 0.032,
    maxStack: 60,
    defaultPackCount: 10,
  },

  // --- .22 LR ---
  ammo_22lr_lead: {
    id: 'ammo_22lr_lead',
    caliber: '.22lr',
    caliberRu: '.22 LR',
    name: '.22 LR Lead Round Nose',
    nameRu: 'Патроны .22 LR (5.6 мм кольцевого восплам.)',
    shortLabelRu: '.22 LR',
    descriptionRu: 'Малокалиберные промысловые патроны 5.6 мм. Очень тихий выстрел, почти нулевая отдача, отлично подходят для мелкой дичи и тренировок.',
    weaponClass: 'firearm',
    bulletType: 'lead',
    caliberMm: 5.6,
    massGrams: 2.6,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0046,
    penetration: 22,
    expansion: 0.85,
    bluntFactor: 0.45,
    recoilMult: 0.35,
    noiseMult: 0.52,
    casingColor: '#d4af37',
    casingLengthPx: 2.0,
    casingWidthPx: 0.8,
    tipColor: '#52525b',
    boxColor: '#1e293b',
    boxAccent: '#eab308',
    unitWeightKg: 0.0033,
    maxStack: 250,
    defaultPackCount: 50,
  },

  // --- PNEUMATIC 4.5 mm STEEL BB ---
  ammo_bb_45_steel: {
    id: 'ammo_bb_45_steel',
    caliber: '4.5bb',
    caliberRu: '4.5 мм BB',
    name: '4.5mm Steel BBs',
    nameRu: 'Шарики BB 4.5 мм (Стальные омеднённые)',
    shortLabelRu: '4.5 BB',
    descriptionRu: 'Омеднённые стальные шарики 0.35 г для гладкоствольной CO2-пневматики. Высокая склонность к рикошету, колющий удар, останавливаются плотной зимней одеждой.',
    weaponClass: 'pneumatic',
    bulletType: 'bb_steel',
    caliberMm: 4.45,
    massGrams: 0.35,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.019,
    penetration: 6,
    expansion: 0.3,
    bluntFactor: 0.32,
    recoilMult: 0.15,
    noiseMult: 1.0,
    isNonLethal: true,
    isSteelBb: true,
    ricochetBonus: 0.55,
    casingColor: '#d97706',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#c26d3a',
    boxColor: '#7c2d12',
    boxAccent: '#f59e0b',
    unitWeightKg: 0.00035,
    maxStack: 500,
    defaultPackCount: 150,
  },

  // --- PNEUMATIC 4.5 mm DIABOLO PELLETS ---
  ammo_pellet_45_domed: {
    id: 'ammo_pellet_45_domed',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм Domed',
    name: '4.5mm Diabolo Domed',
    nameRu: 'Пульки 4.5 мм (Diabolo Domed свинцовые)',
    shortLabelRu: '4.5 Domed',
    descriptionRu: 'Классические круглоголовые свинцовые пульки 0.54 г для нарезных стволов. Лучшая аэродинамика и кучность на средних дистанциях.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_domed',
    caliberMm: 4.5,
    massGrams: 0.54,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.012,
    penetration: 10,
    expansion: 0.45,
    bluntFactor: 0.38,
    recoilMult: 0.22,
    noiseMult: 1.0,
    casingColor: '#64748b',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#94a3b8',
    boxColor: '#1e3a5f',
    boxAccent: '#38bdf8',
    unitWeightKg: 0.00054,
    maxStack: 500,
    defaultPackCount: 100,
  },
  ammo_pellet_45_wadcutter: {
    id: 'ammo_pellet_45_wadcutter',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм Match',
    name: '4.5mm Match Wadcutter',
    nameRu: 'Пульки 4.5 мм (Wadcutter Матчевые)',
    shortLabelRu: '4.5 Match',
    descriptionRu: 'Плоскоголовые спортивные пульки 0.50 г. Идеально точны на 10–20 м, быстро теряют скорость на дальности, дают резкий тупой щипок.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_wadcutter',
    caliberMm: 4.5,
    massGrams: 0.50,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.03,
    dragCoeff: 0.018,
    penetration: 7,
    expansion: 0.4,
    bluntFactor: 0.48,
    recoilMult: 0.2,
    noiseMult: 1.0,
    casingColor: '#64748b',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#cbd5e1',
    boxColor: '#14532d',
    boxAccent: '#4ade80',
    unitWeightKg: 0.0005,
    maxStack: 500,
    defaultPackCount: 100,
  },
  ammo_pellet_45_pointed: {
    id: 'ammo_pellet_45_pointed',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм Pointed',
    name: '4.5mm Magnum Pointed',
    nameRu: 'Пульки 4.5 мм (Pointed Magnum)',
    shortLabelRu: '4.5 Point.',
    descriptionRu: 'Тяжёлые остроконечные пульки 0.68 г повышенной пробивной способности для магнум-винтовок.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_pointed',
    caliberMm: 4.5,
    massGrams: 0.68,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.91,
    dragCoeff: 0.0105,
    penetration: 15,
    expansion: 0.5,
    bluntFactor: 0.42,
    recoilMult: 0.26,
    noiseMult: 1.02,
    casingColor: '#52525b',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#eab308',
    boxColor: '#451a03',
    boxAccent: '#f59e0b',
    unitWeightKg: 0.00068,
    maxStack: 500,
    defaultPackCount: 100,
  },
  ammo_pellet_45_hollow: {
    id: 'ammo_pellet_45_hollow',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм Hollow',
    name: '4.5mm Hollow Point',
    nameRu: 'Пульки 4.5 мм (Hollow Point Экспансивные)',
    shortLabelRu: '4.5 HP',
    descriptionRu: 'Охотничьи свинцовые пульки 0.56 г с экспансивной выемкой. Повышенное болевое и шоковое действие по мелкой дичи.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_hollow',
    caliberMm: 4.5,
    massGrams: 0.56,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 0.98,
    dragCoeff: 0.0145,
    penetration: 9,
    expansion: 0.85,
    bluntFactor: 0.52,
    recoilMult: 0.22,
    noiseMult: 1.0,
    casingColor: '#52525b',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#ef4444',
    boxColor: '#4c1d24',
    boxAccent: '#f87171',
    unitWeightKg: 0.00056,
    maxStack: 500,
    defaultPackCount: 100,
  },

  // --- PNEUMATIC 5.5 mm (.22) & 6.35 mm (.25) PCP ---
  ammo_pellet_55_heavy: {
    id: 'ammo_pellet_55_heavy',
    caliber: '5.5pellet',
    caliberRu: '5.5 мм JSB',
    name: '5.5mm JSB Heavy',
    nameRu: 'Пули 5.5 мм (JSB Heavy 1.18 г)',
    shortLabelRu: '5.5 Heavy',
    descriptionRu: 'Тяжёлые охотничьи свинцовые пули калибра 5.5 мм для мощных PCP-винтовок. Высокая стабильность и убойность по средней дичи.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_heavy',
    caliberMm: 5.52,
    massGrams: 1.18,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0072,
    penetration: 19,
    expansion: 0.9,
    bluntFactor: 0.62,
    recoilMult: 0.32,
    noiseMult: 1.0,
    casingColor: '#475569',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#94a3b8',
    boxColor: '#1e293b',
    boxAccent: '#dc2626',
    unitWeightKg: 0.00118,
    maxStack: 300,
    defaultPackCount: 60,
  },
  ammo_pellet_635_slug: {
    id: 'ammo_pellet_635_slug',
    caliber: '6.35slug',
    caliberRu: '6.35 мм Slug',
    name: '6.35mm PCP Heavy Slug',
    nameRu: 'Пули 6.35 мм (Полнотелые PCP Slug 2.5 г)',
    shortLabelRu: '6.35 Slug',
    descriptionRu: 'Тяжёлые полнотелые свинцовые пули 2.5 г для крупнокалиберных охотничьих PCP-винтовок. Дульная энергия до 85 Дж — сопоставимо с мелкокалиберным огнестрелом.',
    weaponClass: 'pneumatic',
    bulletType: 'pellet_slug',
    caliberMm: 6.35,
    massGrams: 2.5,
    pelletCount: 1,
    spreadConeRad: 0,
    velocityMult: 1.0,
    dragCoeff: 0.0048,
    penetration: 26,
    expansion: 1.15,
    bluntFactor: 0.85,
    recoilMult: 0.45,
    noiseMult: 1.05,
    casingColor: '#3f3f46',
    casingLengthPx: 0,
    casingWidthPx: 0,
    tipColor: '#e2e8f0',
    boxColor: '#18181b',
    boxAccent: '#e0ab45',
    unitWeightKg: 0.0025,
    maxStack: 200,
    defaultPackCount: 40,
  },
};

// ============================================================================
// DETACHABLE MAGAZINES & CLIPS REGISTRY
// ============================================================================

export interface MagazineSpec {
  id: string;
  name: string;
  nameRu: string;
  descriptionRu: string;
  caliber: string;
  compatibleAmmoIds: string[];
  defaultAmmoId: string;
  capacity: number;
  emptyWeightKg: number;
  volumeL: number;
  style: 'pistol_steel' | 'pistol_poly' | 'smg_stick' | 'ak_bakelite' | 'ak_steel' | 'svd_box' | 'rimfire_box' | 'co2_pistol_mag' | 'rotary_drum' | 'linear_strip';
  color: string;
  accentColor: string;
  hasIntegratedCo2?: boolean;
}

export const MAGAZINE_SPECS: Record<string, MagazineSpec> = {
  mag_pm_8: {
    id: 'mag_pm_8',
    name: 'PM 8-rd Magazine',
    nameRu: 'Магазин ПМ (9×18, 8 патр.)',
    descriptionRu: 'Однорядный стальной магазин пистолета Макарова на 8 патронов 9×18 мм.',
    caliber: '9x18',
    compatibleAmmoIds: ['ammo_9x18_fmj', 'ammo_9x18_jhp'],
    defaultAmmoId: 'ammo_9x18_fmj',
    capacity: 8,
    emptyWeightKg: 0.08,
    volumeL: 0.09,
    style: 'pistol_steel',
    color: '#2d333b',
    accentColor: '#6b7280',
  },
  mag_tt33_8: {
    id: 'mag_tt33_8',
    name: 'TT-33 8-rd Magazine',
    nameRu: 'Магазин ТТ-33 (7.62×25, 8 патр.)',
    descriptionRu: 'Стальной однорядный магазин пистолета ТТ-33 на 8 патронов 7.62×25 мм.',
    caliber: '7.62x25',
    compatibleAmmoIds: ['ammo_762x25_fmj'],
    defaultAmmoId: 'ammo_762x25_fmj',
    capacity: 8,
    emptyWeightKg: 0.09,
    volumeL: 0.1,
    style: 'pistol_steel',
    color: '#252a30',
    accentColor: '#9ca3af',
  },
  mag_glock17_17: {
    id: 'mag_glock17_17',
    name: 'Glock 17 17-rd Magazine',
    nameRu: 'Магазин Glock 17 (9×19, 17 патр.)',
    descriptionRu: 'Двухрядный полимерный магазин со стальной арматурой на 17 патронов 9×19 мм.',
    caliber: '9x19',
    compatibleAmmoIds: ['ammo_9x19_fmj', 'ammo_9x19_ap', 'ammo_9x19_subsonic'],
    defaultAmmoId: 'ammo_9x19_fmj',
    capacity: 17,
    emptyWeightKg: 0.08,
    volumeL: 0.12,
    style: 'pistol_poly',
    color: '#18181b',
    accentColor: '#52525b',
  },
  mag_kedr_20: {
    id: 'mag_kedr_20',
    name: 'PP-91 Kedr 20-rd Magazine',
    nameRu: 'Магазин ПП-91 «Кедр» (9×18, 20 патр.)',
    descriptionRu: 'Прямой двухрядный стальной магазин на 20 патронов 9×18 ПМ.',
    caliber: '9x18',
    compatibleAmmoIds: ['ammo_9x18_fmj', 'ammo_9x18_jhp'],
    defaultAmmoId: 'ammo_9x18_fmj',
    capacity: 20,
    emptyWeightKg: 0.15,
    volumeL: 0.18,
    style: 'smg_stick',
    color: '#262b32',
    accentColor: '#64748b',
  },
  mag_kedr_30: {
    id: 'mag_kedr_30',
    name: 'PP-91 Kedr 30-rd Magazine',
    nameRu: 'Магазин ПП-91 «Кедр» (9×18, 30 патр.)',
    descriptionRu: 'Удлинённый двухрядный стальной магазин повышенной ёмкости на 30 патронов 9×18 ПМ.',
    caliber: '9x18',
    compatibleAmmoIds: ['ammo_9x18_fmj', 'ammo_9x18_jhp'],
    defaultAmmoId: 'ammo_9x18_fmj',
    capacity: 30,
    emptyWeightKg: 0.2,
    volumeL: 0.24,
    style: 'smg_stick',
    color: '#22272e',
    accentColor: '#94a3b8',
  },
  mag_mp5_30: {
    id: 'mag_mp5_30',
    name: 'MP5 30-rd Curved Magazine',
    nameRu: 'Магазин HK MP5 (9×19, 30 патр.)',
    descriptionRu: 'Изогнутый стальной магазин HK MP5 на 30 патронов 9×19 мм.',
    caliber: '9x19',
    compatibleAmmoIds: ['ammo_9x19_fmj', 'ammo_9x19_ap', 'ammo_9x19_subsonic'],
    defaultAmmoId: 'ammo_9x19_fmj',
    capacity: 30,
    emptyWeightKg: 0.18,
    volumeL: 0.24,
    style: 'smg_stick',
    color: '#181c22',
    accentColor: '#475569',
  },
  mag_ak74_30: {
    id: 'mag_ak74_30',
    name: 'AK-74 30-rd Magazine',
    nameRu: 'Магазин АК-74 (5.45×39, 30 патр.)',
    descriptionRu: 'Секторный полиамидный/бакелитовый магазин АК-74 на 30 патронов 5.45×39 мм.',
    caliber: '5.45x39',
    compatibleAmmoIds: ['ammo_545x39_fmj', 'ammo_545x39_ap', 'ammo_545x39_tracer'],
    defaultAmmoId: 'ammo_545x39_fmj',
    capacity: 30,
    emptyWeightKg: 0.23,
    volumeL: 0.35,
    style: 'ak_bakelite',
    color: '#8f3f1b',
    accentColor: '#3f2213',
  },
  mag_akm_30: {
    id: 'mag_akm_30',
    name: 'AKM 30-rd Steel Magazine',
    nameRu: 'Магазин АКМ (7.62×39, 30 патр.)',
    descriptionRu: 'Ребристый стальной секторный магазин АКМ на 30 патронов 7.62×39 мм.',
    caliber: '7.62x39',
    compatibleAmmoIds: ['ammo_762x39_fmj', 'ammo_762x39_sp'],
    defaultAmmoId: 'ammo_762x39_fmj',
    capacity: 30,
    emptyWeightKg: 0.33,
    volumeL: 0.4,
    style: 'ak_steel',
    color: '#252930',
    accentColor: '#4b5563',
  },
  mag_svd_10: {
    id: 'mag_svd_10',
    name: 'SVD 10-rd Magazine',
    nameRu: 'Магазин СВД (7.62×54R, 10 патр.)',
    descriptionRu: 'Штампованный стальной магазин снайперской винтовки Драгунова на 10 патронов 7.62×54R.',
    caliber: '7.62x54R',
    compatibleAmmoIds: ['ammo_762x54r_lps', 'ammo_762x54r_sn'],
    defaultAmmoId: 'ammo_762x54r_sn',
    capacity: 10,
    emptyWeightKg: 0.21,
    volumeL: 0.26,
    style: 'svd_box',
    color: '#272c33',
    accentColor: '#64748b',
  },
  mag_toz78_10: {
    id: 'mag_toz78_10',
    name: 'TOZ-78 10-rd Magazine',
    nameRu: 'Магазин ТОЗ-78 (.22 LR, 10 патр.)',
    descriptionRu: 'Лёгкий пластиковый магазин малокалиберного карабина ТОЗ-78 на 10 патронов .22 LR.',
    caliber: '.22lr',
    compatibleAmmoIds: ['ammo_22lr_lead'],
    defaultAmmoId: 'ammo_22lr_lead',
    capacity: 10,
    emptyWeightKg: 0.05,
    volumeL: 0.07,
    style: 'rimfire_box',
    color: '#1f2328',
    accentColor: '#52525b',
  },

  // --- Pneumatic Magazines & Rotary Clips ---
  mag_mp654_13: {
    id: 'mag_mp654_13',
    name: 'MP-654K Integrated CO2 Mag',
    nameRu: 'Магазин МР-654К (4.5 BB + отсек CO2, 13 ш.)',
    descriptionRu: 'Тяжёлый стальной магазин-клапан для МР-654К. Вмещает 13 шариков BB 4.5 мм и баллончик CO2 12 г.',
    caliber: '4.5bb',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    capacity: 13,
    emptyWeightKg: 0.24,
    volumeL: 0.12,
    style: 'co2_pistol_mag',
    color: '#282d35',
    accentColor: '#d97706',
    hasIntegratedCo2: true,
  },
  mag_cp88_8: {
    id: 'mag_cp88_8',
    name: 'Umarex 8-shot Rotary Clip',
    nameRu: 'Барабанчик-клип CP88 (4.5 мм пули, 8 шт.)',
    descriptionRu: 'Силуминовый револьверный клип на 8 свинцовых пулек 4.5 мм для Umarex Walther CP88.',
    caliber: '4.5pellet',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    capacity: 8,
    emptyWeightKg: 0.025,
    volumeL: 0.03,
    style: 'rotary_drum',
    color: '#475569',
    accentColor: '#94a3b8',
  },
  mag_brt92_18: {
    id: 'mag_brt92_18',
    name: 'BRT 92FS 18-rd CO2 Mag',
    nameRu: 'Магазин BRT 92FS (4.5 BB, 18 ш.)',
    descriptionRu: 'Полноразмерный магазин на 18 стальных шариков BB для пневматического Gletcher BRT 92FS.',
    caliber: '4.5bb',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    capacity: 18,
    emptyWeightKg: 0.22,
    volumeL: 0.13,
    style: 'co2_pistol_mag',
    color: '#1e242c',
    accentColor: '#ca8a04',
    hasIntegratedCo2: true,
  },
  mag_drozd_30: {
    id: 'mag_drozd_30',
    name: 'MP-661K Drozd 30-rd Mag',
    nameRu: 'Магазин МР-661К «Дрозд» (4.5 BB, 30 ш.)',
    descriptionRu: 'Магазин на 30 шариков BB 4.5 мм с узлом прокола 12 г баллона CO2 для электропневматического «Дрозда».',
    caliber: '4.5bb',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    capacity: 30,
    emptyWeightKg: 0.32,
    volumeL: 0.2,
    style: 'smg_stick',
    color: '#18181b',
    accentColor: '#d97706',
    hasIntegratedCo2: true,
  },
  mag_izh61_5: {
    id: 'mag_izh61_5',
    name: 'MP-61 5-shot Pellet Strip',
    nameRu: 'Магазин-рейка МР-61 (4.5 мм пули, 5 шт.)',
    descriptionRu: 'Компактный линейный 5-зарядный магазин-рейка для пружинной винтовки МР-61 (ИЖ-61).',
    caliber: '4.5pellet',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    capacity: 5,
    emptyWeightKg: 0.015,
    volumeL: 0.02,
    style: 'linear_strip',
    color: '#27272a',
    accentColor: '#71717a',
  },
  mag_edgun_9: {
    id: 'mag_edgun_9',
    name: 'EDgun 5.5mm 9-rd Drum',
    nameRu: 'Барабанчик EDgun 5.5 мм (9 пуль)',
    descriptionRu: 'Точёный алюминиевый барабанчик на 9 тяжёлых свинцовых пуль 5.5 мм для PCP EDgun Matador.',
    caliber: '5.5pellet',
    compatibleAmmoIds: ['ammo_pellet_55_heavy'],
    defaultAmmoId: 'ammo_pellet_55_heavy',
    capacity: 9,
    emptyWeightKg: 0.04,
    volumeL: 0.04,
    style: 'rotary_drum',
    color: '#1f2937',
    accentColor: '#dc2626',
  },
  mag_ataman_8: {
    id: 'mag_ataman_8',
    name: 'Ataman 6.35mm 8-rd Drum',
    nameRu: 'Барабанчик Ataman 6.35 мм (8 пуль)',
    descriptionRu: 'Автоматический барабанный магазин на 8 полнотелых пуль 6.35 мм для охотничьей PCP Ataman M2R.',
    caliber: '6.35slug',
    compatibleAmmoIds: ['ammo_pellet_635_slug'],
    defaultAmmoId: 'ammo_pellet_635_slug',
    capacity: 8,
    emptyWeightKg: 0.055,
    volumeL: 0.05,
    style: 'rotary_drum',
    color: '#18181b',
    accentColor: '#e0ab45',
  },
};

// ============================================================================
// WEAPON SPECIFICATIONS (14 Firearms + 12 Pneumatic Weapons = 26 Weapons)
// ============================================================================

export interface WeaponSpec {
  id: string;
  name: string;
  nameRu: string;
  shortNameRu: string;
  descriptionRu: string;
  weaponClass: WeaponClass;
  category: WeaponCategory;
  caliber: string;
  caliberRu: string;
  compatibleAmmoIds: string[];
  defaultAmmoId: string;
  compatibleMagIds: string[];
  defaultMagId?: string;
  feedType: WeaponFeedType;
  internalCapacity?: number;
  propellant: PneumaticPropellantType;
  fireModes: WeaponFireMode[];
  defaultFireMode: WeaponFireMode;
  burstCount?: number;
  rpm: number;                     // cyclic rate of fire (rounds/min)
  muzzleVelocityMs: number;        // baseline m/s with standard round
  effectiveRangeM: number;         // meters
  baseSpreadRad: number;           // intrinsic mechanical barrel accuracy (rad, half-angle)
  hipSpreadRad: number;            // un-aimed hip fire dispersion
  aimTimeSec: number;              // time to achieve full sight picture (seconds)
  adsZoomBonus: number;            // extra camera look-ahead / zoom when aiming (0..0.45)
  hasOptic?: boolean;
  opticLabelRu?: string;
  twoHanded: boolean;
  weightKg: number;
  volumeL: number;
  lengthPx: number;                // top-down visual length in px when held in hands
  barrelTipOffsetPx: number;       // distance from grip to muzzle tip in px
  recoilImpulse: number;           // normalized recoil kick strength (0.15 .. 3.5)
  recoilAngularRad: number;        // per-shot muzzle rise / angular kick
  isSpringDoubleRecoil?: boolean;  // spring-piston forward+backward double kick
  isBlowback?: boolean;            // CO2 blowback slide motion
  boltCycleSec?: number;           // manual bolt / pump / lever cycling delay between shots
  reloadMagOutSec: number;
  reloadMagInSec: number;
  reloadRackSec: number;
  shellLoadSec?: number;           // per-round load time for tube/cylinder/internal mag/break-barrel
  ejectsCasing: boolean;
  loudnessDb: number;              // real acoustic dB (airgun 68-92, .22 122, 9mm 155, 7.62 165, 12g 164)
  alertRadiusPx: number;           // NPC / wildlife acoustic alert radius
  isSuppressed?: boolean;
  co2ShotsPerCartridge?: number;   // ~40-65 for CO2 pistols, ~30 for blowback
  pcpMaxBar?: number;              // 250 bar
  pcpMinBar?: number;              // 90 bar
  pcpBarPerShot?: number;          // bar consumed per shot
  maxPumpStrokes?: number;         // 10 for Crosman 1377/2100
  jamChanceBase: number;           // base malfunction chance at 100% fouling
  // Visual styling for both side-view icon and top-down hand rendering
  finishColor: string;
  secondaryColor: string;
  furnitureColor: string;
  furnitureType: 'wood' | 'polymer' | 'bakelite' | 'metal';
  soundProfile:
    | 'pistol_9x18'
    | 'pistol_tt'
    | 'pistol_9x19'
    | 'revolver_357'
    | 'smg'
    | 'rifle_545'
    | 'rifle_762'
    | 'sniper_54r'
    | 'shotgun_12g'
    | 'rimfire_22'
    | 'air_co2'
    | 'air_co2_blowback'
    | 'air_spring'
    | 'air_pump'
    | 'air_pcp_silent'
    | 'air_pcp_heavy';
}

export const WEAPON_SPECS: Record<string, WeaponSpec> = {
  // ==========================================================================
  // FIREARMS (14 MODELS)
  // ==========================================================================
  wpn_pm: {
    id: 'wpn_pm',
    name: 'Makarov PM',
    nameRu: 'ПМ (Пистолет Макарова)',
    shortNameRu: 'ПМ 9×18',
    descriptionRu: 'Классический советский 9-мм пистолет со свободным затвором и УСМ двойного действия. Компактный, надёжный, магазин на 8 патронов.',
    weaponClass: 'firearm',
    category: 'pistol',
    caliber: '9x18',
    caliberRu: '9×18 ПМ',
    compatibleAmmoIds: ['ammo_9x18_fmj', 'ammo_9x18_jhp'],
    defaultAmmoId: 'ammo_9x18_fmj',
    compatibleMagIds: ['mag_pm_8'],
    defaultMagId: 'mag_pm_8',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 360,
    muzzleVelocityMs: 315,
    effectiveRangeM: 50,
    baseSpreadRad: 0.011,
    hipSpreadRad: 0.068,
    aimTimeSec: 0.24,
    adsZoomBonus: 0.08,
    twoHanded: false,
    weightKg: 0.73,
    volumeL: 0.45,
    lengthPx: 7.2,
    barrelTipOffsetPx: 6.2,
    recoilImpulse: 0.88,
    recoilAngularRad: 0.048,
    reloadMagOutSec: 0.55,
    reloadMagInSec: 0.65,
    reloadRackSec: 0.42,
    ejectsCasing: true,
    loudnessDb: 156,
    alertRadiusPx: 760,
    jamChanceBase: 0.025,
    finishColor: '#272c35',
    secondaryColor: '#3f4754',
    furnitureColor: '#6d2e1b',
    furnitureType: 'bakelite',
    soundProfile: 'pistol_9x18',
  },
  wpn_tt33: {
    id: 'wpn_tt33',
    name: 'TT-33 Tokarev',
    nameRu: 'ТТ-33 (Тульский Токарева)',
    shortNameRu: 'ТТ-33',
    descriptionRu: 'Легендарный армейский пистолет под мощный патрон 7.62×25 мм. Высокая пробивная сила, резкая отдача и узкий профиль.',
    weaponClass: 'firearm',
    category: 'pistol',
    caliber: '7.62x25',
    caliberRu: '7.62×25 ТТ',
    compatibleAmmoIds: ['ammo_762x25_fmj'],
    defaultAmmoId: 'ammo_762x25_fmj',
    compatibleMagIds: ['mag_tt33_8'],
    defaultMagId: 'mag_tt33_8',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 340,
    muzzleVelocityMs: 430,
    effectiveRangeM: 65,
    baseSpreadRad: 0.010,
    hipSpreadRad: 0.072,
    aimTimeSec: 0.26,
    adsZoomBonus: 0.09,
    twoHanded: false,
    weightKg: 0.85,
    volumeL: 0.52,
    lengthPx: 8.1,
    barrelTipOffsetPx: 7.1,
    recoilImpulse: 1.12,
    recoilAngularRad: 0.062,
    reloadMagOutSec: 0.58,
    reloadMagInSec: 0.68,
    reloadRackSec: 0.45,
    ejectsCasing: true,
    loudnessDb: 160,
    alertRadiusPx: 850,
    jamChanceBase: 0.04,
    finishColor: '#232830',
    secondaryColor: '#4b5563',
    furnitureColor: '#1f1c1a',
    furnitureType: 'polymer',
    soundProfile: 'pistol_tt',
  },
  wpn_glock17: {
    id: 'wpn_glock17',
    name: 'Glock 17 Gen4',
    nameRu: 'Glock 17 Gen4 (9×19)',
    shortNameRu: 'Glock 17',
    descriptionRu: 'Современный полимерный пистолет 9×19 мм с магазином на 17 патронов. Низкая ось ствола обеспечивает быстрое возвращение на линию прицеливания.',
    weaponClass: 'firearm',
    category: 'pistol',
    caliber: '9x19',
    caliberRu: '9×19 Luger',
    compatibleAmmoIds: ['ammo_9x19_fmj', 'ammo_9x19_ap', 'ammo_9x19_subsonic'],
    defaultAmmoId: 'ammo_9x19_fmj',
    compatibleMagIds: ['mag_glock17_17'],
    defaultMagId: 'mag_glock17_17',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 420,
    muzzleVelocityMs: 365,
    effectiveRangeM: 60,
    baseSpreadRad: 0.0085,
    hipSpreadRad: 0.062,
    aimTimeSec: 0.22,
    adsZoomBonus: 0.09,
    twoHanded: false,
    weightKg: 0.63,
    volumeL: 0.5,
    lengthPx: 7.9,
    barrelTipOffsetPx: 6.9,
    recoilImpulse: 0.94,
    recoilAngularRad: 0.044,
    reloadMagOutSec: 0.48,
    reloadMagInSec: 0.56,
    reloadRackSec: 0.38,
    ejectsCasing: true,
    loudnessDb: 158,
    alertRadiusPx: 800,
    jamChanceBase: 0.015,
    finishColor: '#1e2126',
    secondaryColor: '#374151',
    furnitureColor: '#18181b',
    furnitureType: 'polymer',
    soundProfile: 'pistol_9x19',
  },
  wpn_nagant_357: {
    id: 'wpn_nagant_357',
    name: 'Revolver .357 Magnum',
    nameRu: 'Револьвер .357 Magnum (6-зар.)',
    shortNameRu: '.357 Револьв.',
    descriptionRu: 'Тяжёлый стальной револьвер с откидным барабаном на 6 патронов .357 Magnum. Безотказный механизм, не выбрасывает гильзы при стрельбе.',
    weaponClass: 'firearm',
    category: 'revolver',
    caliber: '.357',
    caliberRu: '.357 Magnum',
    compatibleAmmoIds: ['ammo_357_jhp'],
    defaultAmmoId: 'ammo_357_jhp',
    compatibleMagIds: [],
    feedType: 'cylinder',
    internalCapacity: 6,
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 210,
    muzzleVelocityMs: 440,
    effectiveRangeM: 70,
    baseSpreadRad: 0.009,
    hipSpreadRad: 0.075,
    aimTimeSec: 0.29,
    adsZoomBonus: 0.1,
    twoHanded: false,
    weightKg: 1.15,
    volumeL: 0.58,
    lengthPx: 8.8,
    barrelTipOffsetPx: 7.8,
    recoilImpulse: 1.48,
    recoilAngularRad: 0.082,
    reloadMagOutSec: 0.75,
    reloadMagInSec: 0.55,
    reloadRackSec: 0.3,
    shellLoadSec: 0.44,
    ejectsCasing: false,
    loudnessDb: 164,
    alertRadiusPx: 980,
    jamChanceBase: 0.004,
    finishColor: '#94a3b8',
    secondaryColor: '#64748b',
    furnitureColor: '#6b3e26',
    furnitureType: 'wood',
    soundProfile: 'revolver_357',
  },
  wpn_kedr: {
    id: 'wpn_kedr',
    name: 'PP-91 Kedr',
    nameRu: 'ПП-91 «Кедр» (9×18)',
    shortNameRu: 'ПП-91 Кедр',
    descriptionRu: 'Компактный пистолет-пулемёт под патрон 9×18 ПМ со складным прикладом. Высокий темп стрельбы 850 выстр/мин (ОД / АВТ).',
    weaponClass: 'firearm',
    category: 'smg',
    caliber: '9x18',
    caliberRu: '9×18 ПМ',
    compatibleAmmoIds: ['ammo_9x18_fmj', 'ammo_9x18_jhp'],
    defaultAmmoId: 'ammo_9x18_fmj',
    compatibleMagIds: ['mag_kedr_20', 'mag_kedr_30'],
    defaultMagId: 'mag_kedr_30',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi', 'auto'],
    defaultFireMode: 'auto',
    rpm: 850,
    muzzleVelocityMs: 325,
    effectiveRangeM: 75,
    baseSpreadRad: 0.013,
    hipSpreadRad: 0.072,
    aimTimeSec: 0.30,
    adsZoomBonus: 0.12,
    twoHanded: true,
    weightKg: 1.57,
    volumeL: 1.35,
    lengthPx: 11.2,
    barrelTipOffsetPx: 9.2,
    recoilImpulse: 0.85,
    recoilAngularRad: 0.038,
    reloadMagOutSec: 0.62,
    reloadMagInSec: 0.72,
    reloadRackSec: 0.48,
    ejectsCasing: true,
    loudnessDb: 157,
    alertRadiusPx: 800,
    jamChanceBase: 0.035,
    finishColor: '#242932',
    secondaryColor: '#3f4754',
    furnitureColor: '#1f2328',
    furnitureType: 'polymer',
    soundProfile: 'smg',
  },
  wpn_mp5: {
    id: 'wpn_mp5',
    name: 'HK MP5A3',
    nameRu: 'HK MP5A3 (9×19)',
    shortNameRu: 'MP5A3',
    descriptionRu: 'Пистолет-пулемёт с полусвободным роликовым затвором. Режимы ОД / отсечка по 3 / АВТ (800 выстр/мин) и исключительная кучность.',
    weaponClass: 'firearm',
    category: 'smg',
    caliber: '9x19',
    caliberRu: '9×19 Luger',
    compatibleAmmoIds: ['ammo_9x19_fmj', 'ammo_9x19_ap', 'ammo_9x19_subsonic'],
    defaultAmmoId: 'ammo_9x19_fmj',
    compatibleMagIds: ['mag_mp5_30'],
    defaultMagId: 'mag_mp5_30',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi', 'burst', 'auto'],
    defaultFireMode: 'burst',
    burstCount: 3,
    rpm: 800,
    muzzleVelocityMs: 400,
    effectiveRangeM: 100,
    baseSpreadRad: 0.008,
    hipSpreadRad: 0.062,
    aimTimeSec: 0.32,
    adsZoomBonus: 0.14,
    twoHanded: true,
    weightKg: 2.85,
    volumeL: 1.95,
    lengthPx: 13.6,
    barrelTipOffsetPx: 11.2,
    recoilImpulse: 0.78,
    recoilAngularRad: 0.032,
    reloadMagOutSec: 0.65,
    reloadMagInSec: 0.76,
    reloadRackSec: 0.56,
    ejectsCasing: true,
    loudnessDb: 158,
    alertRadiusPx: 840,
    jamChanceBase: 0.02,
    finishColor: '#1b1f26',
    secondaryColor: '#374151',
    furnitureColor: '#14171c',
    furnitureType: 'polymer',
    soundProfile: 'smg',
  },
  wpn_ak74m: {
    id: 'wpn_ak74m',
    name: 'AK-74M',
    nameRu: 'АК-74М (5.45×39)',
    shortNameRu: 'АК-74М',
    descriptionRu: 'Автомат Калашникова 5.45 мм в чёрном полиамиде с эффективным ДТК. Мягкий импульс отдачи, высокая настильность, режимы ОД / АВТ.',
    weaponClass: 'firearm',
    category: 'assault_rifle',
    caliber: '5.45x39',
    caliberRu: '5.45×39',
    compatibleAmmoIds: ['ammo_545x39_fmj', 'ammo_545x39_ap', 'ammo_545x39_tracer'],
    defaultAmmoId: 'ammo_545x39_fmj',
    compatibleMagIds: ['mag_ak74_30'],
    defaultMagId: 'mag_ak74_30',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi', 'auto'],
    defaultFireMode: 'auto',
    rpm: 650,
    muzzleVelocityMs: 890,
    effectiveRangeM: 280,
    baseSpreadRad: 0.0055,
    hipSpreadRad: 0.068,
    aimTimeSec: 0.36,
    adsZoomBonus: 0.18,
    twoHanded: true,
    weightKg: 3.4,
    volumeL: 3.1,
    lengthPx: 16.8,
    barrelTipOffsetPx: 13.8,
    recoilImpulse: 1.15,
    recoilAngularRad: 0.040,
    reloadMagOutSec: 0.72,
    reloadMagInSec: 0.82,
    reloadRackSec: 0.56,
    ejectsCasing: true,
    loudnessDb: 163,
    alertRadiusPx: 1020,
    jamChanceBase: 0.015,
    finishColor: '#1c2026',
    secondaryColor: '#374151',
    furnitureColor: '#18191d',
    furnitureType: 'polymer',
    soundProfile: 'rifle_545',
  },
  wpn_akm: {
    id: 'wpn_akm',
    name: 'AKM',
    nameRu: 'АКМ (7.62×39)',
    shortNameRu: 'АКМ 7.62',
    descriptionRu: 'Классический автомат Калашникова 7.62×39 мм с фанерным прикладом и цевьём. Тяжёлая пробивная пуля и выразительная отдача.',
    weaponClass: 'firearm',
    category: 'assault_rifle',
    caliber: '7.62x39',
    caliberRu: '7.62×39',
    compatibleAmmoIds: ['ammo_762x39_fmj', 'ammo_762x39_sp'],
    defaultAmmoId: 'ammo_762x39_fmj',
    compatibleMagIds: ['mag_akm_30'],
    defaultMagId: 'mag_akm_30',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi', 'auto'],
    defaultFireMode: 'auto',
    rpm: 600,
    muzzleVelocityMs: 715,
    effectiveRangeM: 240,
    baseSpreadRad: 0.0068,
    hipSpreadRad: 0.074,
    aimTimeSec: 0.38,
    adsZoomBonus: 0.17,
    twoHanded: true,
    weightKg: 3.3,
    volumeL: 3.15,
    lengthPx: 16.4,
    barrelTipOffsetPx: 13.5,
    recoilImpulse: 1.48,
    recoilAngularRad: 0.056,
    reloadMagOutSec: 0.74,
    reloadMagInSec: 0.84,
    reloadRackSec: 0.58,
    ejectsCasing: true,
    loudnessDb: 164,
    alertRadiusPx: 1080,
    jamChanceBase: 0.014,
    finishColor: '#22262e',
    secondaryColor: '#475569',
    furnitureColor: '#8c4c24',
    furnitureType: 'wood',
    soundProfile: 'rifle_762',
  },
  wpn_sks: {
    id: 'wpn_sks',
    name: 'OP-SKS Carbine',
    nameRu: 'ОП-СКС (Самозарядный карабин 7.62×39)',
    shortNameRu: 'ОП-СКС',
    descriptionRu: 'Самозарядный охотничий карабин Симонова с берёзовой ложей и неотъёмным магазином на 10 патронов 7.62×39 мм.',
    weaponClass: 'firearm',
    category: 'carbine',
    caliber: '7.62x39',
    caliberRu: '7.62×39',
    compatibleAmmoIds: ['ammo_762x39_fmj', 'ammo_762x39_sp'],
    defaultAmmoId: 'ammo_762x39_sp',
    compatibleMagIds: [],
    feedType: 'internal_mag',
    internalCapacity: 10,
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 280,
    muzzleVelocityMs: 735,
    effectiveRangeM: 260,
    baseSpreadRad: 0.0046,
    hipSpreadRad: 0.072,
    aimTimeSec: 0.39,
    adsZoomBonus: 0.21,
    twoHanded: true,
    weightKg: 3.85,
    volumeL: 3.2,
    lengthPx: 17.6,
    barrelTipOffsetPx: 14.4,
    recoilImpulse: 1.38,
    recoilAngularRad: 0.048,
    reloadMagOutSec: 0.4,
    reloadMagInSec: 0.4,
    reloadRackSec: 0.55,
    shellLoadSec: 0.38,
    ejectsCasing: true,
    loudnessDb: 163,
    alertRadiusPx: 1060,
    jamChanceBase: 0.018,
    finishColor: '#282e38',
    secondaryColor: '#cbd5e1',
    furnitureColor: '#9c5a2c',
    furnitureType: 'wood',
    soundProfile: 'rifle_762',
  },
  wpn_svd: {
    id: 'wpn_svd',
    name: 'SVD Dragunov',
    nameRu: 'СВД (Снайперская винтовка Драгунова)',
    shortNameRu: 'СВД ПСО-1',
    descriptionRu: 'Самозарядная снайперская винтовка 7.62×54R с оптическим прицелом ПСО-1 (4×). Исключительная дальнобойность, зум и пробивная мощь.',
    weaponClass: 'firearm',
    category: 'sniper_rifle',
    caliber: '7.62x54R',
    caliberRu: '7.62×54R',
    compatibleAmmoIds: ['ammo_762x54r_sn', 'ammo_762x54r_lps'],
    defaultAmmoId: 'ammo_762x54r_sn',
    compatibleMagIds: ['mag_svd_10'],
    defaultMagId: 'mag_svd_10',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 190,
    muzzleVelocityMs: 830,
    effectiveRangeM: 420,
    baseSpreadRad: 0.0022,
    hipSpreadRad: 0.095,
    aimTimeSec: 0.48,
    adsZoomBonus: 0.36,
    hasOptic: true,
    opticLabelRu: 'ПСО-1 4×',
    twoHanded: true,
    weightKg: 4.3,
    volumeL: 3.9,
    lengthPx: 20.6,
    barrelTipOffsetPx: 17.2,
    recoilImpulse: 1.95,
    recoilAngularRad: 0.068,
    reloadMagOutSec: 0.82,
    reloadMagInSec: 0.92,
    reloadRackSec: 0.65,
    ejectsCasing: true,
    loudnessDb: 166,
    alertRadiusPx: 1220,
    jamChanceBase: 0.018,
    finishColor: '#232830',
    secondaryColor: '#4b5563',
    furnitureColor: '#7a4420',
    furnitureType: 'wood',
    soundProfile: 'sniper_54r',
  },
  wpn_mosin: {
    id: 'wpn_mosin',
    name: 'Mosin-Nagant 91/30',
    nameRu: 'Винтовка Мосина обр. 1891/30',
    shortNameRu: 'Мосина',
    descriptionRu: 'Классическая магазинная винтовка 7.62×54R с продольно-скользящим затвором (требует ручного передёргивания после каждого выстрела).',
    weaponClass: 'firearm',
    category: 'bolt_rifle',
    caliber: '7.62x54R',
    caliberRu: '7.62×54R',
    compatibleAmmoIds: ['ammo_762x54r_lps', 'ammo_762x54r_sn'],
    defaultAmmoId: 'ammo_762x54r_lps',
    compatibleMagIds: [],
    feedType: 'internal_mag',
    internalCapacity: 5,
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 52,
    muzzleVelocityMs: 865,
    effectiveRangeM: 400,
    baseSpreadRad: 0.0028,
    hipSpreadRad: 0.092,
    aimTimeSec: 0.45,
    adsZoomBonus: 0.24,
    twoHanded: true,
    weightKg: 4.0,
    volumeL: 3.6,
    lengthPx: 20.2,
    barrelTipOffsetPx: 16.8,
    recoilImpulse: 2.15,
    recoilAngularRad: 0.075,
    boltCycleSec: 0.95,
    reloadMagOutSec: 0.4,
    reloadMagInSec: 0.4,
    reloadRackSec: 0.65,
    shellLoadSec: 0.48,
    ejectsCasing: true,
    loudnessDb: 167,
    alertRadiusPx: 1250,
    jamChanceBase: 0.008,
    finishColor: '#252a32',
    secondaryColor: '#9ca3af',
    furnitureColor: '#7d4623',
    furnitureType: 'wood',
    soundProfile: 'sniper_54r',
  },
  wpn_mp155: {
    id: 'wpn_mp155',
    name: 'MP-155 12G Shotgun',
    nameRu: 'МР-155 (Полуавтоматическое ружьё 12 кал.)',
    shortNameRu: 'МР-155 12к',
    descriptionRu: 'Газоотводное гладкоствольное ружьё 12 калибра с подствольным трубчатым магазином на 5 патронов. Заряжается по патрону.',
    weaponClass: 'firearm',
    category: 'shotgun',
    caliber: '12g',
    caliberRu: '12 калибр',
    compatibleAmmoIds: ['ammo_12g_buckshot', 'ammo_12g_birdshot', 'ammo_12g_slug', 'ammo_12g_rubber'],
    defaultAmmoId: 'ammo_12g_buckshot',
    compatibleMagIds: [],
    feedType: 'internal_tube',
    internalCapacity: 5,
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 200,
    muzzleVelocityMs: 410,
    effectiveRangeM: 70,
    baseSpreadRad: 0.012,
    hipSpreadRad: 0.068,
    aimTimeSec: 0.37,
    adsZoomBonus: 0.14,
    twoHanded: true,
    weightKg: 3.15,
    volumeL: 3.3,
    lengthPx: 18.8,
    barrelTipOffsetPx: 15.6,
    recoilImpulse: 2.35,
    recoilAngularRad: 0.088,
    reloadMagOutSec: 0.35,
    reloadMagInSec: 0.35,
    reloadRackSec: 0.55,
    shellLoadSec: 0.52,
    ejectsCasing: true,
    loudnessDb: 165,
    alertRadiusPx: 1120,
    jamChanceBase: 0.025,
    finishColor: '#1f242c',
    secondaryColor: '#475569',
    furnitureColor: '#693b1f',
    furnitureType: 'wood',
    soundProfile: 'shotgun_12g',
  },
  wpn_toz34: {
    id: 'wpn_toz34',
    name: 'TOZ-34 Double Barrel',
    nameRu: 'ТОЗ-34 (Двустволка 12 кал.)',
    shortNameRu: 'ТОЗ-34 12к',
    descriptionRu: 'Классическое вертикальное переломное охотничье ружьё 12 калибра. Два ствола позволяют дать мгновенный дуплет, затем блок стволов переламывается для перезарядки.',
    weaponClass: 'firearm',
    category: 'shotgun',
    caliber: '12g',
    caliberRu: '12 калибр',
    compatibleAmmoIds: ['ammo_12g_buckshot', 'ammo_12g_birdshot', 'ammo_12g_slug', 'ammo_12g_rubber'],
    defaultAmmoId: 'ammo_12g_buckshot',
    compatibleMagIds: [],
    feedType: 'break_double',
    internalCapacity: 2,
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 320,
    muzzleVelocityMs: 420,
    effectiveRangeM: 75,
    baseSpreadRad: 0.010,
    hipSpreadRad: 0.065,
    aimTimeSec: 0.34,
    adsZoomBonus: 0.15,
    twoHanded: true,
    weightKg: 3.1,
    volumeL: 3.1,
    lengthPx: 18.2,
    barrelTipOffsetPx: 15.2,
    recoilImpulse: 2.45,
    recoilAngularRad: 0.092,
    reloadMagOutSec: 0.6,
    reloadMagInSec: 0.6,
    reloadRackSec: 0.45,
    shellLoadSec: 0.56,
    ejectsCasing: false,
    loudnessDb: 165,
    alertRadiusPx: 1120,
    jamChanceBase: 0.002,
    finishColor: '#252a32',
    secondaryColor: '#94a3b8',
    furnitureColor: '#78411f',
    furnitureType: 'wood',
    soundProfile: 'shotgun_12g',
  },
  wpn_toz78: {
    id: 'wpn_toz78',
    name: 'TOZ-78 .22 LR',
    nameRu: 'ТОЗ-78 (Мелкокалиберный карабин .22 LR)',
    shortNameRu: 'ТОЗ-78 .22',
    descriptionRu: 'Лёгкий промысловый болтовой карабин калибра .22 LR. Тихий выстрел, почти нулевая отдача, высокая точность и отъёмный магазин на 10 патронов.',
    weaponClass: 'firearm',
    category: 'bolt_rifle',
    caliber: '.22lr',
    caliberRu: '.22 LR',
    compatibleAmmoIds: ['ammo_22lr_lead'],
    defaultAmmoId: 'ammo_22lr_lead',
    compatibleMagIds: ['mag_toz78_10'],
    defaultMagId: 'mag_toz78_10',
    feedType: 'detachable_mag',
    propellant: 'none',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 70,
    muzzleVelocityMs: 340,
    effectiveRangeM: 140,
    baseSpreadRad: 0.0032,
    hipSpreadRad: 0.065,
    aimTimeSec: 0.30,
    adsZoomBonus: 0.22,
    twoHanded: true,
    weightKg: 2.7,
    volumeL: 2.5,
    lengthPx: 16.5,
    barrelTipOffsetPx: 13.6,
    recoilImpulse: 0.32,
    recoilAngularRad: 0.014,
    boltCycleSec: 0.72,
    reloadMagOutSec: 0.55,
    reloadMagInSec: 0.65,
    reloadRackSec: 0.48,
    ejectsCasing: true,
    loudnessDb: 126,
    alertRadiusPx: 360,
    jamChanceBase: 0.02,
    finishColor: '#242930',
    secondaryColor: '#64748b',
    furnitureColor: '#8d532d',
    furnitureType: 'wood',
    soundProfile: 'rimfire_22',
  },

  // ==========================================================================
  // PNEUMATIC / AIRGUN WEAPONS (12 MODELS)
  // ==========================================================================
  air_mp654k: {
    id: 'air_mp654k',
    name: 'MP-654K CO2 Makarov',
    nameRu: 'МР-654К (Пневматический Макаров, CO2)',
    shortNameRu: 'МР-654К CO2',
    descriptionRu: 'Цельностальной газобаллонный пистолет на базе ПМ под шарики BB 4.5 мм. Баллончик CO2 12 г устанавливается прямо в магазин (13 шариков, ~125 м/с).',
    weaponClass: 'pneumatic',
    category: 'air_pistol_co2',
    caliber: '4.5bb',
    caliberRu: '4.5 мм BB',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    compatibleMagIds: ['mag_mp654_13'],
    defaultMagId: 'mag_mp654_13',
    feedType: 'detachable_mag',
    propellant: 'co2_12g',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 300,
    muzzleVelocityMs: 125,
    effectiveRangeM: 30,
    baseSpreadRad: 0.015,
    hipSpreadRad: 0.064,
    aimTimeSec: 0.22,
    adsZoomBonus: 0.08,
    twoHanded: false,
    weightKg: 0.73,
    volumeL: 0.45,
    lengthPx: 7.2,
    barrelTipOffsetPx: 6.2,
    recoilImpulse: 0.14,
    recoilAngularRad: 0.008,
    reloadMagOutSec: 0.55,
    reloadMagInSec: 0.65,
    reloadRackSec: 0.25,
    ejectsCasing: false,
    loudnessDb: 86,
    alertRadiusPx: 145,
    co2ShotsPerCartridge: 60,
    jamChanceBase: 0.008,
    finishColor: '#2b3038',
    secondaryColor: '#475569',
    furnitureColor: '#4f2419',
    furnitureType: 'bakelite',
    soundProfile: 'air_co2',
  },
  air_umarex_cp88: {
    id: 'air_umarex_cp88',
    name: 'Umarex Walther CP88',
    nameRu: 'Umarex Walther CP88 (4.5 мм пули, CO2)',
    shortNameRu: 'Walther CP88',
    descriptionRu: 'Немецкий газобаллонный пистолет с нарезным стволом и 8-зарядным барабанчиком под свинцовые пульки 4.5 мм. Высокая точность.',
    weaponClass: 'pneumatic',
    category: 'air_pistol_co2',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    compatibleMagIds: ['mag_cp88_8'],
    defaultMagId: 'mag_cp88_8',
    feedType: 'rotary_clip',
    propellant: 'co2_12g',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 240,
    muzzleVelocityMs: 130,
    effectiveRangeM: 38,
    baseSpreadRad: 0.0072,
    hipSpreadRad: 0.056,
    aimTimeSec: 0.24,
    adsZoomBonus: 0.1,
    twoHanded: false,
    weightKg: 1.04,
    volumeL: 0.48,
    lengthPx: 7.7,
    barrelTipOffsetPx: 6.7,
    recoilImpulse: 0.16,
    recoilAngularRad: 0.008,
    reloadMagOutSec: 0.55,
    reloadMagInSec: 0.65,
    reloadRackSec: 0.3,
    ejectsCasing: false,
    loudnessDb: 84,
    alertRadiusPx: 140,
    co2ShotsPerCartridge: 56,
    jamChanceBase: 0.006,
    finishColor: '#334155',
    secondaryColor: '#94a3b8',
    furnitureColor: '#1c1917',
    furnitureType: 'polymer',
    soundProfile: 'air_co2',
  },
  air_beretta92_co2: {
    id: 'air_beretta92_co2',
    name: 'Gletcher BRT 92FS Blowback',
    nameRu: 'Gletcher BRT 92FS (CO2 Blowback, ОД/АВТ)',
    shortNameRu: 'BRT 92FS',
    descriptionRu: 'Пневматическая копия Beretta 92 с подвижным затвором Blowback и автоматическим режимом огня. Расходует CO2 быстрее, но даёт живую отдачу.',
    weaponClass: 'pneumatic',
    category: 'air_pistol_co2',
    caliber: '4.5bb',
    caliberRu: '4.5 мм BB',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    compatibleMagIds: ['mag_brt92_18'],
    defaultMagId: 'mag_brt92_18',
    feedType: 'detachable_mag',
    propellant: 'co2_12g',
    fireModes: ['safe', 'semi', 'auto'],
    defaultFireMode: 'semi',
    rpm: 650,
    muzzleVelocityMs: 112,
    effectiveRangeM: 28,
    baseSpreadRad: 0.016,
    hipSpreadRad: 0.068,
    aimTimeSec: 0.25,
    adsZoomBonus: 0.08,
    twoHanded: false,
    weightKg: 1.1,
    volumeL: 0.54,
    lengthPx: 8.3,
    barrelTipOffsetPx: 7.3,
    recoilImpulse: 0.34,
    recoilAngularRad: 0.019,
    isBlowback: true,
    reloadMagOutSec: 0.52,
    reloadMagInSec: 0.62,
    reloadRackSec: 0.35,
    ejectsCasing: false,
    loudnessDb: 91,
    alertRadiusPx: 175,
    co2ShotsPerCartridge: 36,
    jamChanceBase: 0.012,
    finishColor: '#1e232a',
    secondaryColor: '#3f4754',
    furnitureColor: '#18181b',
    furnitureType: 'polymer',
    soundProfile: 'air_co2_blowback',
  },
  air_drozd: {
    id: 'air_drozd',
    name: 'MP-661K Drozd',
    nameRu: 'МР-661К «Дрозд» (Электропневматика CO2)',
    shortNameRu: 'МР-661 Дрозд',
    descriptionRu: 'Легендарный ижевский электропневматический ПП на 12 г CO2. Электромагнитный ударник позволяет стрелять отсечками по 3 и очередями (600 выстр/мин).',
    weaponClass: 'pneumatic',
    category: 'air_smg_co2',
    caliber: '4.5bb',
    caliberRu: '4.5 мм BB',
    compatibleAmmoIds: ['ammo_bb_45_steel'],
    defaultAmmoId: 'ammo_bb_45_steel',
    compatibleMagIds: ['mag_drozd_30'],
    defaultMagId: 'mag_drozd_30',
    feedType: 'detachable_mag',
    propellant: 'co2_12g',
    fireModes: ['safe', 'semi', 'burst', 'auto'],
    defaultFireMode: 'burst',
    burstCount: 3,
    rpm: 600,
    muzzleVelocityMs: 145,
    effectiveRangeM: 36,
    baseSpreadRad: 0.014,
    hipSpreadRad: 0.062,
    aimTimeSec: 0.28,
    adsZoomBonus: 0.11,
    twoHanded: true,
    weightKg: 1.4,
    volumeL: 1.3,
    lengthPx: 11.4,
    barrelTipOffsetPx: 9.4,
    recoilImpulse: 0.18,
    recoilAngularRad: 0.009,
    reloadMagOutSec: 0.6,
    reloadMagInSec: 0.72,
    reloadRackSec: 0.2,
    ejectsCasing: false,
    loudnessDb: 92,
    alertRadiusPx: 185,
    co2ShotsPerCartridge: 48,
    jamChanceBase: 0.01,
    finishColor: '#1f242c',
    secondaryColor: '#374151',
    furnitureColor: '#14171c',
    furnitureType: 'polymer',
    soundProfile: 'air_co2',
  },
  air_crosman1377: {
    id: 'air_crosman1377',
    name: 'Crosman 1377C Multi-Pump',
    nameRu: 'Crosman 1377C (Мультикомпрессионный пистолет)',
    shortNameRu: 'Crosman 1377',
    descriptionRu: 'Автономный нарезной пистолет с подствольной накачкой (1–10 качков клавишей V/R). Больше качков — выше скорость пульки (до 195 м/с) и энергия.',
    weaponClass: 'pneumatic',
    category: 'air_pistol_pump',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    compatibleMagIds: [],
    feedType: 'break_single',
    internalCapacity: 1,
    propellant: 'multi_pump',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 40,
    muzzleVelocityMs: 195,
    effectiveRangeM: 50,
    baseSpreadRad: 0.0062,
    hipSpreadRad: 0.058,
    aimTimeSec: 0.27,
    adsZoomBonus: 0.12,
    twoHanded: false,
    weightKg: 0.91,
    volumeL: 0.65,
    lengthPx: 9.8,
    barrelTipOffsetPx: 8.5,
    recoilImpulse: 0.14,
    recoilAngularRad: 0.007,
    reloadMagOutSec: 0.3,
    reloadMagInSec: 0.3,
    reloadRackSec: 0.45,
    shellLoadSec: 0.65,
    ejectsCasing: false,
    loudnessDb: 84,
    alertRadiusPx: 140,
    maxPumpStrokes: 10,
    jamChanceBase: 0.004,
    finishColor: '#1f242c',
    secondaryColor: '#ca8a04',
    furnitureColor: '#6d3b1e',
    furnitureType: 'wood',
    soundProfile: 'air_pump',
  },
  air_mp512: {
    id: 'air_mp512',
    name: 'MP-512 Murka',
    nameRu: 'МР-512 «Мурка» (ППП переломка 4.5 мм)',
    shortNameRu: 'МР-512 ППП',
    descriptionRu: 'Классическая отечественная пружинно-поршневая винтовка. Взводится переломом ствола перед каждым выстрелом (~190 м/с).',
    weaponClass: 'pneumatic',
    category: 'air_rifle_spring',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    compatibleMagIds: [],
    feedType: 'break_single',
    internalCapacity: 1,
    propellant: 'spring_piston',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 30,
    muzzleVelocityMs: 195,
    effectiveRangeM: 55,
    baseSpreadRad: 0.0054,
    hipSpreadRad: 0.068,
    aimTimeSec: 0.34,
    adsZoomBonus: 0.16,
    twoHanded: true,
    weightKg: 2.8,
    volumeL: 2.7,
    lengthPx: 17.4,
    barrelTipOffsetPx: 14.4,
    recoilImpulse: 0.44,
    recoilAngularRad: 0.022,
    isSpringDoubleRecoil: true,
    reloadMagOutSec: 0.4,
    reloadMagInSec: 0.4,
    reloadRackSec: 0.6,
    shellLoadSec: 1.15,
    ejectsCasing: false,
    loudnessDb: 82,
    alertRadiusPx: 135,
    jamChanceBase: 0.004,
    finishColor: '#252a32',
    secondaryColor: '#475569',
    furnitureColor: '#7c4824',
    furnitureType: 'wood',
    soundProfile: 'air_spring',
  },
  air_hatsan125: {
    id: 'air_hatsan125',
    name: 'Hatsan 125 Magnum',
    nameRu: 'Hatsan 125 Magnum (Супермагнум ППП 4.5 мм)',
    shortNameRu: 'Hatsan 125',
    descriptionRu: 'Сверхмощная турецкая пружинно-поршневая винтовка с оптикой (~360 м/с, до 30 Дж!). Тяжёлый переломный взвод и сильная двойная пружинная отдача.',
    weaponClass: 'pneumatic',
    category: 'air_rifle_spring',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_pointed', 'ammo_pellet_45_domed', 'ammo_pellet_45_hollow', 'ammo_pellet_45_wadcutter'],
    defaultAmmoId: 'ammo_pellet_45_pointed',
    compatibleMagIds: [],
    feedType: 'break_single',
    internalCapacity: 1,
    propellant: 'spring_piston',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 24,
    muzzleVelocityMs: 345,
    effectiveRangeM: 95,
    baseSpreadRad: 0.0052,
    hipSpreadRad: 0.078,
    aimTimeSec: 0.42,
    adsZoomBonus: 0.28,
    hasOptic: true,
    opticLabelRu: '3–9×40',
    twoHanded: true,
    weightKg: 3.8,
    volumeL: 3.4,
    lengthPx: 19.6,
    barrelTipOffsetPx: 16.4,
    recoilImpulse: 0.78,
    recoilAngularRad: 0.036,
    isSpringDoubleRecoil: true,
    reloadMagOutSec: 0.5,
    reloadMagInSec: 0.5,
    reloadRackSec: 0.7,
    shellLoadSec: 1.55,
    ejectsCasing: false,
    loudnessDb: 96,
    alertRadiusPx: 220,
    jamChanceBase: 0.005,
    finishColor: '#1b1f26',
    secondaryColor: '#374151',
    furnitureColor: '#18181b',
    furnitureType: 'polymer',
    soundProfile: 'air_spring',
  },
  air_diana54: {
    id: 'air_diana54',
    name: 'Diana 54 Airking',
    nameRu: 'Diana 54 Airking (Боковой рычаг, антиотдача)',
    shortNameRu: 'Diana 54',
    descriptionRu: 'Немецкая матчевая ППП-винтовка с неподвижным стволом, боковым рычагом взвода и откатной системой, полностью гасящей отдачу (~300 м/с).',
    weaponClass: 'pneumatic',
    category: 'air_rifle_spring',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_wadcutter', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    compatibleMagIds: [],
    feedType: 'break_single',
    internalCapacity: 1,
    propellant: 'spring_piston',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 28,
    muzzleVelocityMs: 305,
    effectiveRangeM: 90,
    baseSpreadRad: 0.0024,
    hipSpreadRad: 0.072,
    aimTimeSec: 0.40,
    adsZoomBonus: 0.28,
    hasOptic: true,
    opticLabelRu: '4×32',
    twoHanded: true,
    weightKg: 4.6,
    volumeL: 3.3,
    lengthPx: 18.8,
    barrelTipOffsetPx: 15.6,
    recoilImpulse: 0.18,
    recoilAngularRad: 0.007,
    reloadMagOutSec: 0.4,
    reloadMagInSec: 0.4,
    reloadRackSec: 0.55,
    shellLoadSec: 1.3,
    ejectsCasing: false,
    loudnessDb: 86,
    alertRadiusPx: 155,
    jamChanceBase: 0.003,
    finishColor: '#1f242c',
    secondaryColor: '#94a3b8',
    furnitureColor: '#8c5025',
    furnitureType: 'wood',
    soundProfile: 'air_spring',
  },
  air_izh61: {
    id: 'air_izh61',
    name: 'MP-61 (IZH-61)',
    nameRu: 'МР-61 / ИЖ-61 (5-зарядная ППП 4.5 мм)',
    shortNameRu: 'МР-61 (5-зар.)',
    descriptionRu: 'Многозарядная спортивно-тренировочная ППП с линейным магазином на 5 пулек и быстрым боковым рычагом взвода.',
    weaponClass: 'pneumatic',
    category: 'air_rifle_spring',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_wadcutter', 'ammo_pellet_45_domed', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow'],
    defaultAmmoId: 'ammo_pellet_45_wadcutter',
    compatibleMagIds: ['mag_izh61_5'],
    defaultMagId: 'mag_izh61_5',
    feedType: 'linear_clip',
    propellant: 'spring_piston',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 55,
    muzzleVelocityMs: 155,
    effectiveRangeM: 42,
    baseSpreadRad: 0.0044,
    hipSpreadRad: 0.06,
    aimTimeSec: 0.28,
    adsZoomBonus: 0.16,
    twoHanded: true,
    weightKg: 2.1,
    volumeL: 2.1,
    lengthPx: 14.4,
    barrelTipOffsetPx: 11.8,
    recoilImpulse: 0.26,
    recoilAngularRad: 0.012,
    isSpringDoubleRecoil: true,
    boltCycleSec: 0.78,
    reloadMagOutSec: 0.45,
    reloadMagInSec: 0.52,
    reloadRackSec: 0.55,
    ejectsCasing: false,
    loudnessDb: 78,
    alertRadiusPx: 115,
    jamChanceBase: 0.006,
    finishColor: '#252a32',
    secondaryColor: '#52525b',
    furnitureColor: '#1f2329',
    furnitureType: 'polymer',
    soundProfile: 'air_spring',
  },
  air_crosman2100: {
    id: 'air_crosman2100',
    name: 'Crosman 2100 Classic',
    nameRu: 'Crosman 2100 Classic (Мультикомпрессионная)',
    shortNameRu: 'Crosman 2100',
    descriptionRu: 'Лёгкая мультикомпрессионная винтовка с подствольной накачкой цевьём (1–10 качков, до 230 м/с). Стреляет свинцовыми пульками 4.5 мм.',
    weaponClass: 'pneumatic',
    category: 'air_rifle_pump',
    caliber: '4.5pellet',
    caliberRu: '4.5 мм пули',
    compatibleAmmoIds: ['ammo_pellet_45_domed', 'ammo_pellet_45_pointed', 'ammo_pellet_45_hollow', 'ammo_pellet_45_wadcutter'],
    defaultAmmoId: 'ammo_pellet_45_domed',
    compatibleMagIds: [],
    feedType: 'break_single',
    internalCapacity: 1,
    propellant: 'multi_pump',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 35,
    muzzleVelocityMs: 235,
    effectiveRangeM: 68,
    baseSpreadRad: 0.0048,
    hipSpreadRad: 0.066,
    aimTimeSec: 0.32,
    adsZoomBonus: 0.18,
    twoHanded: true,
    weightKg: 2.18,
    volumeL: 2.5,
    lengthPx: 16.8,
    barrelTipOffsetPx: 13.8,
    recoilImpulse: 0.16,
    recoilAngularRad: 0.008,
    reloadMagOutSec: 0.35,
    reloadMagInSec: 0.35,
    reloadRackSec: 0.45,
    shellLoadSec: 0.75,
    ejectsCasing: false,
    loudnessDb: 86,
    alertRadiusPx: 155,
    maxPumpStrokes: 10,
    jamChanceBase: 0.005,
    finishColor: '#1f242c',
    secondaryColor: '#ca8a04',
    furnitureColor: '#7a4522',
    furnitureType: 'wood',
    soundProfile: 'air_pump',
  },
  air_edgun_matador: {
    id: 'air_edgun_matador',
    name: 'EDgun Matador R5M 5.5',
    nameRu: 'EDgun Matador R5M (5.5 мм PCP буллпап)',
    shortNameRu: 'EDgun 5.5 PCP',
    descriptionRu: 'Высокоточный российский PCP-буллпап 5.5 мм с интегрированным модератором (почти бесшумный), оптикой и резервуаром 250 бар (~285 м/с, ~48 Дж).',
    weaponClass: 'pneumatic',
    category: 'air_rifle_pcp',
    caliber: '5.5pellet',
    caliberRu: '5.5 мм PCP',
    compatibleAmmoIds: ['ammo_pellet_55_heavy'],
    defaultAmmoId: 'ammo_pellet_55_heavy',
    compatibleMagIds: ['mag_edgun_9'],
    defaultMagId: 'mag_edgun_9',
    feedType: 'rotary_clip',
    propellant: 'pcp_tank',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 65,
    muzzleVelocityMs: 285,
    effectiveRangeM: 135,
    baseSpreadRad: 0.0019,
    hipSpreadRad: 0.062,
    aimTimeSec: 0.33,
    adsZoomBonus: 0.32,
    hasOptic: true,
    opticLabelRu: '6×44',
    twoHanded: true,
    weightKg: 3.1,
    volumeL: 2.35,
    lengthPx: 14.2,
    barrelTipOffsetPx: 11.6,
    recoilImpulse: 0.24,
    recoilAngularRad: 0.009,
    boltCycleSec: 0.58,
    reloadMagOutSec: 0.55,
    reloadMagInSec: 0.65,
    reloadRackSec: 0.42,
    ejectsCasing: false,
    loudnessDb: 68,
    alertRadiusPx: 82,
    isSuppressed: true,
    pcpMaxBar: 250,
    pcpMinBar: 100,
    pcpBarPerShot: 3.2,
    jamChanceBase: 0.004,
    finishColor: '#1b1f26',
    secondaryColor: '#475569',
    furnitureColor: '#6d4325',
    furnitureType: 'wood',
    soundProfile: 'air_pcp_silent',
  },
  air_ataman_m2r: {
    id: 'air_ataman_m2r',
    name: 'Ataman M2R Ultra 6.35',
    nameRu: 'Ataman M2R Ultra (6.35 мм Охотничья PCP)',
    shortNameRu: 'Ataman 6.35 PCP',
    descriptionRu: 'Крупнокалиберная охотничья PCP-винтовка 6.35 мм с оптикой и резервуаром 250 бар. Разгоняет 2.5 г полнотелую пулю до 265 м/с (~88 Дж!).',
    weaponClass: 'pneumatic',
    category: 'air_rifle_pcp',
    caliber: '6.35slug',
    caliberRu: '6.35 мм PCP',
    compatibleAmmoIds: ['ammo_pellet_635_slug'],
    defaultAmmoId: 'ammo_pellet_635_slug',
    compatibleMagIds: ['mag_ataman_8'],
    defaultMagId: 'mag_ataman_8',
    feedType: 'rotary_clip',
    propellant: 'pcp_tank',
    fireModes: ['safe', 'semi'],
    defaultFireMode: 'semi',
    rpm: 58,
    muzzleVelocityMs: 265,
    effectiveRangeM: 165,
    baseSpreadRad: 0.0018,
    hipSpreadRad: 0.072,
    aimTimeSec: 0.39,
    adsZoomBonus: 0.36,
    hasOptic: true,
    opticLabelRu: '8×50',
    twoHanded: true,
    weightKg: 3.6,
    volumeL: 3.1,
    lengthPx: 18.4,
    barrelTipOffsetPx: 15.2,
    recoilImpulse: 0.42,
    recoilAngularRad: 0.016,
    boltCycleSec: 0.65,
    reloadMagOutSec: 0.58,
    reloadMagInSec: 0.68,
    reloadRackSec: 0.45,
    ejectsCasing: false,
    loudnessDb: 79,
    alertRadiusPx: 135,
    isSuppressed: true,
    pcpMaxBar: 250,
    pcpMinBar: 110,
    pcpBarPerShot: 5.2,
    jamChanceBase: 0.004,
    finishColor: '#161a20',
    secondaryColor: '#64748b',
    furnitureColor: '#4f301b',
    furnitureType: 'wood',
    soundProfile: 'air_pcp_heavy',
  },
};

export const FIREARM_IDS = Object.values(WEAPON_SPECS)
  .filter((w) => w.weaponClass === 'firearm')
  .map((w) => w.id);

export const PNEUMATIC_IDS = Object.values(WEAPON_SPECS)
  .filter((w) => w.weaponClass === 'pneumatic')
  .map((w) => w.id);

export const ALL_WEAPON_IDS = Object.keys(WEAPON_SPECS);
export const ALL_MAGAZINE_IDS = Object.keys(MAGAZINE_SPECS);
export const ALL_AMMO_IDS = Object.keys(AMMO_SPECS);

export function isWeaponItemId(itemId?: string | null): boolean {
  return Boolean(itemId && WEAPON_SPECS[itemId]);
}

export function isMagazineTypeId(typeId?: string | null): boolean {
  return Boolean(typeId && MAGAZINE_SPECS[typeId]);
}

export function isAmmoTypeId(typeId?: string | null): boolean {
  return Boolean(typeId && AMMO_SPECS[typeId]);
}

export function isMagazineItemId(itemId?: string | null): boolean {
  return itemId === UNIFIED_MAGAZINE_ITEM_ID || Boolean(itemId && MAGAZINE_SPECS[itemId]);
}

export function isAmmoItemId(itemId?: string | null): boolean {
  return itemId === UNIFIED_CARTRIDGE_ITEM_ID || Boolean(itemId && AMMO_SPECS[itemId]);
}

export function isMagazineItem(item?: InventoryItem | null): boolean {
  return Boolean(item && isMagazineItemId(item.itemId));
}

export function isCartridgeItem(item?: InventoryItem | null): boolean {
  return Boolean(item && isAmmoItemId(item.itemId));
}

export function getWeaponSpec(itemId?: string | null): WeaponSpec | null {
  return itemId ? WEAPON_SPECS[itemId] || null : null;
}

export function getMagazineSpec(itemId?: string | null): MagazineSpec | null {
  return itemId ? MAGAZINE_SPECS[itemId] || null : null;
}

export function getAmmoSpec(itemId?: string | null): AmmoSpec | null {
  return itemId ? AMMO_SPECS[itemId] || null : null;
}

export function getCartridgeAmmoTypeId(item?: InventoryItem | null): string | null {
  if (!item) return null;
  if (item.cartridgeAttributes?.ammoTypeId && AMMO_SPECS[item.cartridgeAttributes.ammoTypeId]) {
    return item.cartridgeAttributes.ammoTypeId;
  }
  if (AMMO_SPECS[item.itemId]) return item.itemId;
  if (item.originalCatalogId && AMMO_SPECS[item.originalCatalogId]) return item.originalCatalogId;
  return item.itemId === UNIFIED_CARTRIDGE_ITEM_ID ? 'ammo_9x18_fmj' : null;
}

export function getMagazineTypeId(item?: InventoryItem | null): string | null {
  if (!item) return null;
  if (item.magazineState?.magTypeId && MAGAZINE_SPECS[item.magazineState.magTypeId]) {
    return item.magazineState.magTypeId;
  }
  if (item.magazineAttributes?.magTypeId && MAGAZINE_SPECS[item.magazineAttributes.magTypeId]) {
    return item.magazineAttributes.magTypeId;
  }
  if (MAGAZINE_SPECS[item.itemId]) return item.itemId;
  if (item.originalCatalogId && MAGAZINE_SPECS[item.originalCatalogId]) return item.originalCatalogId;
  return item.itemId === UNIFIED_MAGAZINE_ITEM_ID ? 'mag_pm_8' : null;
}

const CALIBER_LABELS_RU: Record<string, string> = {
  '9x18': '9×18 мм ПМ',
  '7.62x25': '7,62×25 мм ТТ',
  '9x19': '9×19 мм Parabellum',
  '.357': '.357 Magnum (9×33R)',
  '5.45x39': '5,45×39 мм',
  '7.62x39': '7,62×39 мм',
  '7.62x54R': '7,62×54 мм R',
  '12g': '12/70 (12 калибр)',
  '.22lr': '.22 LR (5,6 мм кольц.)',
  '4.5bb': '4,5 мм BB (.177)',
  '4.5pellet': '4,5 мм (.177)',
  '5.5pellet': '5,5 мм (.22)',
  '6.35slug': '6,35 мм (.25)',
};

const BULLET_TYPE_NAMES_RU: Record<AmmoSpec['bulletType'], string> = {
  fmj: 'Оболочечная пуля (FMJ)',
  jhp: 'Экспансивная с полостью (JHP)',
  ap: 'Бронебойная со стальным сердечником (AP/БП)',
  subsonic: 'Дозвуковая утяжелённая пуля (УС)',
  tracer: 'Трассирующая пуля',
  sp: 'Полуоболочечная охотничья пуля (SP)',
  sniper: 'Снайперская пуля повышенной точности',
  buckshot: 'Крупная картечь 8,5 мм (9 дробин)',
  birdshot: 'Дробь №5 (16 дробин)',
  slug: 'Калиберная свинцовая пуля',
  rubber: 'Резиновая травматическая пуля',
  lead: 'Безоболочечная свинцовая пуля',
  bb_steel: 'Сферический стальной шарик BB',
  pellet_domed: 'Пневматическая пулька со сферической головкой (Domed)',
  pellet_wadcutter: 'Матчевая плоскоголовая пулька (Wadcutter)',
  pellet_pointed: 'Остроконечная пробивная пулька (Pointed)',
  pellet_hollow: 'Экспансивная пулька с выемкой (Hollow Point)',
  pellet_heavy: 'Тяжёлая воланчиковая пуля (Heavy)',
  pellet_slug: 'Полнотелая штампованная пуля (Slug)',
};

interface AmmoConstructionMeta {
  shapeRu: string;
  casingMaterialRu: string;
  bulletMaterialRu: string;
  insideRu: string;
  propellantPowderRu: string;
  powderChargeGrams?: number;
  casingColorNameRu: string;
  tipColorNameRu: string;
}

const AMMO_CONSTRUCTION_OVERRIDES: Record<string, AmmoConstructionMeta> = {
  ammo_9x18_fmj: {
    shapeRu: 'Цилиндрическая гильза без закраины с тупоконечной пулей',
    casingMaterialRu: 'Биметаллическая стальная гильза, плакированная томпаком',
    bulletMaterialRu: 'Биметаллическая оболочка, свинцовая рубашка и грибовидный стальной сердечник',
    insideRu: 'Бездымный пироксилиновый порох П-125 (0,25 г) и капсюль «Бердан»',
    propellantPowderRu: 'Пироксилиновый порох П-125',
    powderChargeGrams: 0.25,
    casingColorNameRu: 'Латунно-золотистый',
    tipColorNameRu: 'Медный',
  },
  ammo_9x18_jhp: {
    shapeRu: 'Цилиндрическая гильза с пулей с экспансивной воронкой',
    casingMaterialRu: 'Латунная гильза CuZn30',
    bulletMaterialRu: 'Томпаковая оболочка и мягкий свинцовый сердечник без стали',
    insideRu: 'Быстрогорящий пластинчатый бездымный порох (0,27 г) и капсюль',
    propellantPowderRu: 'Пластинчатый нитроцеллюлозный порох',
    powderChargeGrams: 0.27,
    casingColorNameRu: 'Латунно-жёлтый',
    tipColorNameRu: 'Блестящий медный с полостью',
  },
  ammo_762x25_fmj: {
    shapeRu: 'Бутылочная гильза с кольцевой проточкой',
    casingMaterialRu: 'Латунная гильза с лаковой герметизацией стыка',
    bulletMaterialRu: 'Биметаллическая оболочка со свинцовой рубашкой и стальным сердечником',
    insideRu: 'Увеличенная навеска пороха П-45 (0,52 г) и капсюль-воспламенитель',
    propellantPowderRu: 'Высокоэнергетический порох П-45',
    powderChargeGrams: 0.52,
    casingColorNameRu: 'Матовая латунь',
    tipColorNameRu: 'Тёмно-медный',
  },
  ammo_9x19_fmj: {
    shapeRu: 'Слабоконическая гильза с оживальной пулей',
    casingMaterialRu: 'Цельнотянутая латунь',
    bulletMaterialRu: 'Мельхиоровая / томпаковая оболочка со свинцовым сердечником',
    insideRu: 'Бездымный сферический порох (0,36 г) и капсюль «Боксер»',
    propellantPowderRu: 'Сферический бездымный порох',
    powderChargeGrams: 0.36,
    casingColorNameRu: 'Светлая латунь',
    tipColorNameRu: 'Красновато-медный',
  },
  ammo_9x19_ap: {
    shapeRu: 'Коническая гильза с заострённым бронебойным носиком',
    casingMaterialRu: 'Биметаллическая стальная гильза',
    bulletMaterialRu: 'Выступающий термоупрочнённый стальной сердечник в полиэтиленовой рубашке и биметалле',
    insideRu: 'Форсированный заряд мелкозернистого пороха (0,42 г) и усиленный капсюль',
    propellantPowderRu: 'Форсированный пистолетный порох',
    powderChargeGrams: 0.42,
    casingColorNameRu: 'Оливково-лакированный',
    tipColorNameRu: 'Чёрный с бронебойным наконечником',
  },
  ammo_9x19_subsonic: {
    shapeRu: 'Цилиндроконическая гильза с удлинённой тяжёлой пулей',
    casingMaterialRu: 'Никелированная латунь',
    bulletMaterialRu: 'Медная цельная оболочка с тяжёлым свинцовым сердечником (9,5 г)',
    insideRu: 'Дозированная навеска быстрогорящего пороха (0,24 г) без сверхзвукового хлопка',
    propellantPowderRu: 'Быстрогорящий дозвуковой порох',
    powderChargeGrams: 0.24,
    casingColorNameRu: 'Серебристо-серый',
    tipColorNameRu: 'Бронзовый',
  },
  ammo_357_jhp: {
    shapeRu: 'Удлинённая цилиндрическая револьверная гильза с выступающей закраиной',
    casingMaterialRu: 'Толстостенная латунь с рантом',
    bulletMaterialRu: 'Медная полуоболочка с глубокой экспансивной полостью и свинцом',
    insideRu: 'Медленногорящий магнум-порох (0,95 г) и усиленный капсюль Magnum',
    propellantPowderRu: 'Магнум-порох',
    powderChargeGrams: 0.95,
    casingColorNameRu: 'Полированная латунь',
    tipColorNameRu: 'Бледно-свинцовый в медной юбке',
  },
  ammo_545x39_fmj: {
    shapeRu: 'Бутылочная автоматная гильза с длинной остроконечной пулей',
    casingMaterialRu: 'Лакированная низкоуглеродистая сталь',
    bulletMaterialRu: 'Биметаллическая оболочка, свинцовая рубашка, стальной сердечник и воздушная полость в носу',
    insideRu: 'Флегматизированный пироксилиновый порох ВУфл (1,45 г) и капсюль',
    propellantPowderRu: 'Автоматный порох ВУфл',
    powderChargeGrams: 1.45,
    casingColorNameRu: 'Болотно-оливковый лак',
    tipColorNameRu: 'Медно-бронзовый',
  },
  ammo_545x39_ap: {
    shapeRu: 'Бутылочная автоматная гильза с чёрным маркировочным носиком',
    casingMaterialRu: 'Стальная гильза с полимерным защитным лаком',
    bulletMaterialRu: 'Закалённый сердечник из инструментальной стали У12А и томпаковая оболочка',
    insideRu: 'Усиленный сферический пороховой заряд (1,52 г) и герметичный капсюль',
    propellantPowderRu: 'Сферический порох ССНф',
    powderChargeGrams: 1.52,
    casingColorNameRu: 'Тёмно-серый',
    tipColorNameRu: 'Чёрный лаковый пояс',
  },
  ammo_545x39_tracer: {
    shapeRu: 'Бутылочная гильза с зелёным трассирующим носиком',
    casingMaterialRu: 'Стальная лакированная гильза',
    bulletMaterialRu: 'Свинцовый сердечник в передней части и стаканчик с пиротехническим составом в донце',
    insideRu: 'Бездымный порох (1,38 г), а внутри донца пули — спрессованный светящийся трассер',
    propellantPowderRu: 'Пироксилиновый порох + пиросостав трассера',
    powderChargeGrams: 1.38,
    casingColorNameRu: 'Оливковый лак',
    tipColorNameRu: 'Ярко-зелёный (трассер)',
  },
  ammo_762x39_fmj: {
    shapeRu: 'Конусно-бутылочная гильза образца 1943 г.',
    casingMaterialRu: 'Стальная гильза с зелёным защитным лаком',
    bulletMaterialRu: 'Биметаллическая оболочка, мягкий стальной сердечник и свинцовая рубашка',
    insideRu: 'Флегматизированный порох ВУфл (1,62 г) и ударный капсюль',
    propellantPowderRu: 'Зернёный порох ВУфл',
    powderChargeGrams: 1.62,
    casingColorNameRu: 'Зелёный лак',
    tipColorNameRu: 'Медный',
  },
  ammo_762x39_sp: {
    shapeRu: 'Конусно-бутылочная гильза с оголённой свинцовой головкой',
    casingMaterialRu: 'Биметаллическая лакированная гильза',
    bulletMaterialRu: 'Полуоткрытая медная оболочка с массивным оголённым свинцовым носиком',
    insideRu: 'Охотничий трубчатый бездымный порох (1,60 г) и капсюль',
    propellantPowderRu: 'Трубчатый порох',
    powderChargeGrams: 1.6,
    casingColorNameRu: 'Оливково-зелёный',
    tipColorNameRu: 'Свинцово-серый оголённый',
  },
  ammo_762x54r_lps: {
    shapeRu: 'Винтовочная бутылочная гильза с выраженной закраиной',
    casingMaterialRu: 'Стальная биметаллическая гильза с рантом',
    bulletMaterialRu: 'Томпаковая оболочка, стальной сердечник и свинцовая рубашка',
    insideRu: 'Винтовочный трубчатый порох ВТ (3,1 г) и капсюль',
    propellantPowderRu: 'Винтовочный порох ВТ',
    powderChargeGrams: 3.1,
    casingColorNameRu: 'Бронзово-биметаллический',
    tipColorNameRu: 'Серебристо-красноватый',
  },
  ammo_762x54r_sn: {
    shapeRu: 'Длинная винтовочная бутылочная гильза высокой однородности',
    casingMaterialRu: 'Точно калиброванная латунная / биметаллическая гильза',
    bulletMaterialRu: 'Биметаллическая оболочка, прецизионный стальной сердечник и донный свинцовый вкладыш',
    insideRu: 'Высокостабильный трубчатый порох ВТ (3,15 г) без разнобоя по массе',
    propellantPowderRu: 'Прецизионный порох ВТ',
    powderChargeGrams: 3.15,
    casingColorNameRu: 'Тёплый латунный',
    tipColorNameRu: 'Чистый томпак',
  },
  ammo_12g_buckshot: {
    shapeRu: 'Цилиндрическая трубка 12/70 с закрытием «звездой» и латунным донцем',
    casingMaterialRu: 'Морозостойкий красный полиэтилен высокого давления и латунная юбка 16 мм',
    bulletMaterialRu: '9 свинцово-сурьмянистых картечин диаметром 8,5 мм',
    insideRu: 'Порох «Сокол» (2,15 г), обтюратор, амортизирующий пыж-контейнер и 9 картечин',
    propellantPowderRu: 'Пластинчатый порох «Сокол»',
    powderChargeGrams: 2.15,
    casingColorNameRu: 'Бордово-красный пластик',
    tipColorNameRu: 'Свинцовая завальцовка',
  },
  ammo_12g_birdshot: {
    shapeRu: 'Цилиндрическая дробовая гильза 12/70 с запрессованной звездой',
    casingMaterialRu: 'Синий экструдированный пластик и латунный поддон',
    bulletMaterialRu: 'Свинцовая калиброванная дробь №5 (3,0 мм) с графитовой пересыпкой',
    insideRu: 'Быстрый дробовой порох (1,85 г), полимерный стаканчик-контейнер и заряд дроби',
    propellantPowderRu: 'Дробовой порох «Сунар-35»',
    powderChargeGrams: 1.85,
    casingColorNameRu: 'Синий пластик',
    tipColorNameRu: 'Вороненый свинцовый глянец',
  },
  ammo_12g_slug: {
    shapeRu: 'Закрученная ружейная гильза 12/70 с видимым торцом пули',
    casingMaterialRu: 'Чёрный толстостенный полиэтилен и высокая латунная юбка',
    bulletMaterialRu: 'Тяжёлая 28-граммовая свинцовая пуля «Бреннеке» со стабилизатором',
    insideRu: 'Прогрессивный порох (2,3 г), войлочно-полимерный хвост-стабилизатор и монолитная пуля',
    propellantPowderRu: 'Прогрессивный порох «Сунар-42»',
    powderChargeGrams: 2.3,
    casingColorNameRu: 'Угольно-чёрный пластик',
    tipColorNameRu: 'Блестящий свинец',
  },
  ammo_12g_rubber: {
    shapeRu: 'Травматический патрон 12/70 с глубокой вальцовкой',
    casingMaterialRu: 'Полупрозрачный серый пластик и низкое латунное донце',
    bulletMaterialRu: 'Эластичный плотный каучук (резиновая цилиндрическая пуля)',
    insideRu: 'Уменьшенный заряд быстрогорящего пороха (0,75 г) и резиновый снаряд с картонным пыжом',
    propellantPowderRu: 'Малоимпульсный порох',
    powderChargeGrams: 0.75,
    casingColorNameRu: 'Серый пластик',
    tipColorNameRu: 'Чёрная резина',
  },
  ammo_22lr_lead: {
    shapeRu: 'Миниатюрная цилиндрическая гильза кольцевого воспламенения',
    casingMaterialRu: 'Тонкостенная латунь с закраиной (ударный состав внутри фланца)',
    bulletMaterialRu: 'Сплошной штампованный свинцовый сплав с осалкой (воском)',
    insideRu: 'Микронавеска малокалиберного пороха (0,10 г) и кольцевой инициирующий состав в ранте',
    propellantPowderRu: 'Мелкозернистый порох .22',
    powderChargeGrams: 0.1,
    casingColorNameRu: 'Светлая латунь',
    tipColorNameRu: 'Тёмно-серый осаленный свинец',
  },
  ammo_bb_45_steel: {
    shapeRu: 'Идеально сферический шарик диаметром 4,42 мм',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Калиброванная углеродистая сталь с гальваническим омеднением',
    insideRu: 'Монолитный стальной сердечник без пороха (метается сжатым газом CO2)',
    propellantPowderRu: 'Отсутствует (газ CO2 от баллончика)',
    casingColorNameRu: 'Медно-бронзовый',
    tipColorNameRu: 'Полированная медь',
  },
  ammo_pellet_45_domed: {
    shapeRu: 'Воланчик «диаболо» со сферической головкой и конусной юбкой',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Штампованный мягкий свинец со сниженным трением',
    insideRu: 'Однородный свинцовый сплав с полостью в хвостовой юбке для обтюрации воздухом',
    propellantPowderRu: 'Отсутствует (сжатый воздух / CO2)',
    casingColorNameRu: 'Графитовый свинец',
    tipColorNameRu: 'Серебристо-серый',
  },
  ammo_pellet_45_wadcutter: {
    shapeRu: 'Цилиндр «диаболо» с плоским торцом (высекает ровные круги на мишени)',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Высокочистый калиброванный свинец',
    insideRu: 'Сплошная плоская передняя масса и тонкая гофрированная юбка',
    propellantPowderRu: 'Отсутствует (сжатый воздух / CO2)',
    casingColorNameRu: 'Тускло-серый',
    tipColorNameRu: 'Светло-серый срез',
  },
  ammo_pellet_45_pointed: {
    shapeRu: 'Заострённый конический «диаболо» с массивной головой',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Упрочнённый свинцово-сурьмянистый сплав',
    insideRu: 'Утяжелённый передний конус и глубокая юбка',
    propellantPowderRu: 'Отсутствует (сжатый воздух)',
    casingColorNameRu: 'Тёмный графит',
    tipColorNameRu: 'Латунно-жёлтое острие',
  },
  ammo_pellet_45_hollow: {
    shapeRu: 'Воланчик с глубокой экспансивной воронкой в носике',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Мягкий пластичный свинец для быстрого раскрытия',
    insideRu: 'Передняя воздушная полость и полая юбка — деформируется при ударе',
    propellantPowderRu: 'Отсутствует (сжатый воздух)',
    casingColorNameRu: 'Тёмно-серый',
    tipColorNameRu: 'Красная маркировка',
  },
  ammo_pellet_55_heavy: {
    shapeRu: 'Крупный тяжёлый воланчик 5,5 мм с полукруглой головой',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Мягкий баллистический свинец повышенной чистоты',
    insideRu: 'Монолитная свинцовая головка (1,18 г) и сбалансированная юбка для PCP',
    propellantPowderRu: 'Отсутствует (сжатый воздух PCP)',
    casingColorNameRu: 'Сталь-графит',
    tipColorNameRu: 'Серебристо-матовый',
  },
  ammo_pellet_635_slug: {
    shapeRu: 'Полнотелая цилиндрическая пуля со скруглённым носиком (Slug)',
    casingMaterialRu: 'Бесгильзовый боеприпас',
    bulletMaterialRu: 'Прессуемый чистый свинец высокой плотности (2,5 г)',
    insideRu: 'Полностью монолитный свинцовый цилиндр с небольшой донной выемкой',
    propellantPowderRu: 'Отсутствует (сжатый воздух PCP)',
    casingColorNameRu: 'Антрацитовый свинец',
    tipColorNameRu: 'Светло-серая оживальная часть',
  },
};

interface MagazineConstructionMeta {
  colorNameRu: string;
  shapeNameRu: string;
  materialRu: string;
  feedMechanismRu: string;
}

const MAGAZINE_CONSTRUCTION_BY_ID: Record<string, MagazineConstructionMeta> = {
  mag_pm_8: {
    colorNameRu: 'Воронёный тёмно-серый',
    shapeNameRu: 'Прямой компактный однорядный коробчатый',
    materialRu: 'Штампованная углеродистая сталь с боковым окном контроля',
    feedMechanismRu: 'Плоская пластинчатая пружина и стальной подаватель с зубом ЗЗ',
  },
  mag_tt33_8: {
    colorNameRu: 'Воронёная тёмная сталь',
    shapeNameRu: 'Прямой однорядный удлинённый коробчатый',
    materialRu: 'Фрезерованная и штампованная сталь с ушком под страховочный ремешок',
    feedMechanismRu: 'Витая пружина и стальной подаватель без окна',
  },
  mag_glock17_17: {
    colorNameRu: 'Матовый угольно-чёрный',
    shapeNameRu: 'Прямой двухрядный с перестроением в 1 ряд',
    materialRu: 'Ударопрочный полиамид со стальным внутренним каркасом',
    feedMechanismRu: 'Витая пружина и полимерный подаватель с пронумерованными отверстиями (4–17)',
  },
  mag_kedr_20: {
    colorNameRu: 'Фосфатированный графитовый',
    shapeNameRu: 'Прямой двухрядный укороченный рожок',
    materialRu: 'Сварная штампованная сталь',
    feedMechanismRu: 'Пружинный толкатель с двухрядным выходом',
  },
  mag_kedr_30: {
    colorNameRu: 'Воронёный серо-чёрный',
    shapeNameRu: 'Длинный прямой коробчатый (30 патр.)',
    materialRu: 'Штампованная сталь с продольными рёбрами жёсткости',
    feedMechanismRu: 'Длинноходная пружина с двухрядной подачей',
  },
  mag_mp5_30: {
    colorNameRu: 'Глубокий чёрный матовый',
    shapeNameRu: 'Слегка изогнутый секторный («банан»)',
    materialRu: 'Сварная штампованная сталь с антикоррозийным покрытием',
    feedMechanismRu: 'Спиральная пружина и стальной подаватель',
  },
  mag_ak74_30: {
    colorNameRu: 'Рыже-коричневый (бакелит)',
    shapeNameRu: 'Секторный изогнутый («рожок»)',
    materialRu: 'Стеклонаполненный реактопласт (бакелит АГ-4В) со стальными губками',
    feedMechanismRu: 'Витая стальная пружина и полимерный подаватель',
  },
  mag_akm_30: {
    colorNameRu: 'Воронёный тёмно-графитовый',
    shapeNameRu: 'Резко изогнутый секторный («рожок») с рёбрами',
    materialRu: 'Толстая штампованная ребристая сталь',
    feedMechanismRu: 'Усиленная проволочная пружина и штампованный подаватель',
  },
  mag_svd_10: {
    colorNameRu: 'Тёмно-стальной матовый',
    shapeNameRu: 'Короткий широкий трапециевидный коробчатый',
    materialRu: 'Штампованная сталь с контрольным отверстием на 10-й патрон',
    feedMechanismRu: 'Витая пружина с выступом под затворную задержку',
  },
  mag_toz78_10: {
    colorNameRu: 'Матовый чёрный',
    shapeNameRu: 'Компактный трапециевидный коробчатый',
    materialRu: 'Оружейный армированный полимер',
    feedMechanismRu: 'Короткая пружина с боковым бегунком облегчения зарядки',
  },
  mag_mp654_13: {
    colorNameRu: 'Тёмно-стальной с латунным клапаном',
    shapeNameRu: 'Моноблочный пистолетный магазин-рамка',
    materialRu: 'Фрезерованная оружейная сталь и латунный клапанный блок',
    feedMechanismRu: 'Сдвижной подаватель с пазом-фиксатором на 13 BB и потайной винт прокола CO2 12г',
  },
  mag_cp88_8: {
    colorNameRu: 'Серый металлик (силумин)',
    shapeNameRu: 'Круглый зубчатый барабанчик-клип',
    materialRu: 'Литой алюминиево-цинковый сплав (силумин)',
    feedMechanismRu: 'Храповой венец (поворачивается тягой УСМ пистолета)',
  },
  mag_brt92_18: {
    colorNameRu: 'Угольно-серый металл',
    shapeNameRu: 'Полноразмерный двухрядный пистолетный блок',
    materialRu: 'Цинковый сплав со стальной шахтой шариков',
    feedMechanismRu: 'Спиральная пружина BB + встроенный поджимной винт баллончика CO2',
  },
  mag_drozd_30: {
    colorNameRu: 'Чёрный с золотистым клапаном',
    shapeNameRu: 'Длинный моноблочный магазин-рукоятка',
    materialRu: 'Сталь, полиамидный корпус и латунный клапан',
    feedMechanismRu: 'Линейный подаватель на 30 BB + интегрированный отсек CO2 12г',
  },
  mag_izh61_5: {
    colorNameRu: 'Чёрный пластик',
    shapeNameRu: 'Плоская 5-гнездовая линейная планка (рейка)',
    materialRu: 'Ударопрочный полистирол',
    feedMechanismRu: 'Шаговый храповый профиль (сдвигается в приёмнике винтовки)',
  },
  mag_edgun_9: {
    colorNameRu: 'Графитовый анодированный с красным акцентом',
    shapeNameRu: 'Кольцевой точный барабанчик-клип',
    materialRu: 'Анодированный авиационный алюминий Д16Т',
    feedMechanismRu: 'Индексируемый ротор без преднатяга пружины',
  },
  mag_ataman_8: {
    colorNameRu: 'Чёрный анодированный с золотой шкалой',
    shapeNameRu: 'Крупный круглый автоиндексируемый барабанчик',
    materialRu: 'Фрезерованный дюралюминий с прозрачной крышкой-фиксатором',
    feedMechanismRu: 'Спиральная часовая пружина автопроворота барабана',
  },
};

export function buildCartridgeAttributes(ammoTypeId: string): CartridgeAttributes {
  const spec = AMMO_SPECS[ammoTypeId] || AMMO_SPECS.ammo_9x18_fmj;
  const meta = AMMO_CONSTRUCTION_OVERRIDES[spec.id] || {
    shapeRu: spec.weaponClass === 'pneumatic' ? 'Пневматический боеприпас' : 'Гильзовый патрон',
    casingMaterialRu: spec.weaponClass === 'pneumatic' ? 'Бесгильзовый' : 'Латунь / сталь',
    bulletMaterialRu: 'Свинцовый сплав',
    insideRu: spec.weaponClass === 'pneumatic' ? 'Однородный металлический корпус' : 'Бездымный порох и капсюль',
    propellantPowderRu: spec.weaponClass === 'pneumatic' ? 'Отсутствует' : 'Бездымный порох',
    casingColorNameRu: 'Металлик',
    tipColorNameRu: 'Металл',
  };
  const caliberDisplay = CALIBER_LABELS_RU[spec.caliber] || spec.caliberRu;
  return {
    ammoTypeId: spec.id,
    caliber: spec.caliber,
    caliberRu: caliberDisplay,
    caliberMm: spec.caliberMm,
    weaponClass: spec.weaponClass,
    bulletType: spec.bulletType,
    bulletTypeRu: BULLET_TYPE_NAMES_RU[spec.bulletType] || spec.shortLabelRu,
    shapeRu: meta.shapeRu,
    casingMaterialRu: meta.casingMaterialRu,
    bulletMaterialRu: meta.bulletMaterialRu,
    insideRu: meta.insideRu,
    propellantPowderRu: meta.propellantPowderRu,
    ...(meta.powderChargeGrams !== undefined ? { powderChargeGrams: meta.powderChargeGrams } : {}),
    casingColor: spec.casingColor,
    casingColorNameRu: meta.casingColorNameRu,
    tipColor: spec.tipColor,
    tipColorNameRu: meta.tipColorNameRu,
    massGrams: spec.massGrams,
    pelletCount: spec.pelletCount,
    velocityMult: spec.velocityMult,
    penetration: spec.penetration,
    expansion: spec.expansion,
    bluntFactor: spec.bluntFactor,
    ...(spec.isTracer ? { isTracer: true, tracerColor: spec.tracerColor } : {}),
    ...(spec.isNonLethal ? { isNonLethal: true } : {}),
    ...(spec.isSteelBb ? { isSteelBb: true } : {}),
  };
}

export function createCartridgeItem(ammoTypeId: string, count: number = 1): InventoryItem {
  const spec = AMMO_SPECS[ammoTypeId] || AMMO_SPECS.ammo_9x18_fmj;
  const attrs = buildCartridgeAttributes(spec.id);
  const clampedCount = Math.max(1, Math.min(spec.maxStack, Math.round(count)));
  return {
    id: `cart_${spec.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
    itemId: UNIFIED_CARTRIDGE_ITEM_ID,
    originalCatalogId: spec.id,
    name: `Cartridge (${spec.name})`,
    nameRu: `Патрон · ${spec.shortLabelRu}`,
    category: 'ammo',
    count: clampedCount,
    maxStack: spec.maxStack,
    icon: '',
    description: `${spec.name} (${spec.caliber})`,
    descriptionRu: spec.descriptionRu,
    effects: {},
    weight: spec.unitWeightKg, // STRICTLY unit weight: getItemTotalWeight multiplies by count!
    volume: Number(Math.max(0.002, spec.unitWeightKg * 0.65).toFixed(4)),
    usable: true,
    cartridgeAttributes: attrs,
  };
}

export function buildMagazineAttributes(magTypeId: string, state?: MagazineItemState | null): MagazineAttributes {
  const spec = MAGAZINE_SPECS[magTypeId] || MAGAZINE_SPECS.mag_pm_8;
  const rounds = state?.rounds || [];
  const cap = state?.capacity ?? spec.capacity;
  const countMap = new Map<string, number>();
  for (const rId of rounds) {
    const resolvedId = AMMO_SPECS[rId] ? rId : spec.defaultAmmoId;
    countMap.set(resolvedId, (countMap.get(resolvedId) || 0) + 1);
  }
  const breakdown: MagazineLoadedRoundSummary[] = [];
  for (const [aid, cnt] of countMap.entries()) {
    const aSpec = AMMO_SPECS[aid];
    breakdown.push({
      ammoTypeId: aid,
      nameRu: aSpec?.nameRu || aid,
      shortLabelRu: aSpec?.shortLabelRu || aid,
      count: cnt,
      tipColor: aSpec?.tipColor || '#d4af37',
      casingColor: aSpec?.casingColor || '#c9a648',
    });
  }
  const loadedAmmoSummaryRu =
    breakdown.length > 0
      ? breakdown.map((b) => `${b.shortLabelRu} (${b.count} шт.)`).join(', ')
      : `Пустой (0/${cap})`;
  const compatibleAmmoNamesRu = spec.compatibleAmmoIds.map(
    (aid) => AMMO_SPECS[aid]?.nameRu || AMMO_SPECS[aid]?.shortLabelRu || aid
  );
  const meta = MAGAZINE_CONSTRUCTION_BY_ID[spec.id] || {
    colorNameRu: 'Тёмно-серый',
    shapeNameRu: 'Коробчатый магазин',
    materialRu: 'Сталь / полимер',
    feedMechanismRu: 'Пружинный подаватель',
  };
  return {
    magTypeId: spec.id,
    modelNameRu: spec.nameRu,
    caliber: spec.caliber,
    caliberRu: CALIBER_LABELS_RU[spec.caliber] || spec.caliber,
    capacity: cap,
    loadedRoundsCount: rounds.length,
    loadedAmmoSummaryRu,
    loadedRoundBreakdown: breakdown,
    compatibleAmmoIds: [...spec.compatibleAmmoIds],
    compatibleAmmoNamesRu,
    color: spec.color,
    colorNameRu: meta.colorNameRu,
    accentColor: spec.accentColor,
    shape: spec.style,
    shapeNameRu: meta.shapeNameRu,
    materialRu: meta.materialRu,
    feedMechanismRu: meta.feedMechanismRu,
    ...(spec.hasIntegratedCo2 ? { hasIntegratedCo2: true, co2Pressure: state?.co2Pressure ?? 0 } : {}),
  };
}

export function syncMagazineAttributes(magItem: InventoryItem): void {
  const magTypeId = getMagazineTypeId(magItem);
  if (!magTypeId) return;
  const spec = MAGAZINE_SPECS[magTypeId];
  if (!spec) return;
  if (!magItem.magazineState) {
    magItem.magazineState = buildInitialMagazineState(magTypeId, false);
  } else {
    magItem.magazineState.magTypeId = magTypeId;
    magItem.magazineState.caliber = spec.caliber;
    magItem.magazineState.capacity = spec.capacity;
    if (spec.hasIntegratedCo2) {
      magItem.magazineState.hasIntegratedCo2 = true;
    }
  }
  const attrs = buildMagazineAttributes(magTypeId, magItem.magazineState);
  magItem.magazineAttributes = attrs;
  magItem.nameRu = spec.nameRu || `Магазин (${attrs.caliberRu}, ${attrs.capacity} шт.)`;
  magItem.name = spec.name;
  magItem.descriptionRu = spec.descriptionRu;
}

export function buildInitialMagazineState(magId: string, loaded: boolean = true, ammoOverride?: string): MagazineItemState {
  const spec = MAGAZINE_SPECS[magId];
  if (!spec) {
    return {
      magTypeId: magId,
      caliber: '9x18',
      capacity: 8,
      rounds: [],
    };
  }
  const ammoId = ammoOverride && spec.compatibleAmmoIds.includes(ammoOverride) ? ammoOverride : spec.defaultAmmoId;
  return {
    magTypeId: spec.id,
    caliber: spec.caliber,
    capacity: spec.capacity,
    rounds: loaded ? Array.from({ length: spec.capacity }, () => ammoId) : [],
    hasIntegratedCo2: spec.hasIntegratedCo2,
    co2Pressure: spec.hasIntegratedCo2 ? (loaded ? 100 : 0) : undefined,
  };
}

export function createLoadedMagazineItem(magId: string, loaded: boolean = true, ammoOverride?: string): InventoryItem {
  const spec = MAGAZINE_SPECS[magId] || MAGAZINE_SPECS.mag_pm_8;
  const state = buildInitialMagazineState(spec.id, loaded, ammoOverride);
  const ammoSpec = AMMO_SPECS[spec.defaultAmmoId];
  const totalWeight = Number((spec.emptyWeightKg + state.rounds.length * (ammoSpec?.unitWeightKg || 0.01)).toFixed(3));
  const item: InventoryItem = {
    id: `mag_${spec.id}_${Date.now()}_${Math.floor(Math.random() * 100000)}`,
    itemId: UNIFIED_MAGAZINE_ITEM_ID,
    originalCatalogId: spec.id,
    name: spec.name,
    nameRu: spec.nameRu,
    category: 'ammo',
    count: 1,
    maxStack: 1,
    icon: '',
    description: `${spec.name} (${spec.caliber})`,
    descriptionRu: spec.descriptionRu,
    effects: {},
    weight: totalWeight,
    volume: spec.volumeL,
    usable: true,
    magazineState: state,
  };
  syncMagazineAttributes(item);
  recalculateMagazineWeight(item);
  return item;
}

export function buildInitialWeaponState(weaponId: string, loaded: boolean = true): WeaponItemState {
  const spec = WEAPON_SPECS[weaponId];
  if (!spec) {
    return {
      weaponId,
      fireMode: 'semi',
      chamberedAmmoId: null,
      insertedMag: null,
      fouling: 0,
      barrelTempC: 20,
    };
  }

  let insertedMag: InventoryItem | null = null;
  let internalRounds: string[] | undefined = undefined;
  let chamberedAmmoId: string | null = null;
  let secondChamberAmmoId: string | null | undefined = undefined;

  if (spec.defaultMagId && (spec.feedType === 'detachable_mag' || spec.feedType === 'rotary_clip' || spec.feedType === 'linear_clip')) {
    insertedMag = createLoadedMagazineItem(spec.defaultMagId, loaded, spec.defaultAmmoId);
    if (loaded && spec.feedType === 'detachable_mag' && spec.weaponClass === 'firearm') {
      chamberedAmmoId = spec.defaultAmmoId;
    } else if (loaded && spec.weaponClass === 'pneumatic') {
      // Pneumatics feed directly from mag/clip on trigger or bolt cycle
      chamberedAmmoId = null;
    }
  } else if (spec.feedType === 'break_double') {
    chamberedAmmoId = loaded ? spec.defaultAmmoId : null;
    secondChamberAmmoId = loaded ? spec.defaultAmmoId : null;
  } else if (spec.feedType === 'break_single') {
    chamberedAmmoId = loaded ? spec.defaultAmmoId : null;
  } else if (spec.feedType === 'cylinder' || spec.feedType === 'internal_tube' || spec.feedType === 'internal_mag') {
    const cap = spec.internalCapacity || 5;
    if (spec.feedType === 'cylinder') {
      internalRounds = loaded ? Array.from({ length: cap }, () => spec.defaultAmmoId) : [];
      chamberedAmmoId = null;
    } else {
      internalRounds = loaded ? Array.from({ length: cap }, () => spec.defaultAmmoId) : [];
      chamberedAmmoId = loaded ? spec.defaultAmmoId : null;
    }
  }

  const state: WeaponItemState = {
    weaponId: spec.id,
    fireMode: spec.defaultFireMode,
    chamberedAmmoId,
    secondChamberAmmoId,
    insertedMag,
    internalRounds,
    spentShellsInCylinder: 0,
    fouling: 0,
    barrelTempC: 20,
    totalShotsFired: 0,
    isJammed: false,
    slideLockedOpen: false,
  };

  if (spec.propellant === 'co2_12g') {
    state.co2Pressure = loaded ? 100 : 0;
    state.co2TempPenalty = 0;
  } else if (spec.propellant === 'pcp_tank') {
    state.pcpPressureBar = loaded ? (spec.pcpMaxBar || 250) : 120;
    state.isCocked = loaded;
  } else if (spec.propellant === 'multi_pump') {
    state.pumpStrokes = loaded ? 6 : 0;
    state.isCocked = loaded;
  } else if (spec.propellant === 'spring_piston') {
    state.isCocked = loaded;
  } else if (spec.boltCycleSec) {
    state.isCocked = loaded;
  }

  return state;
}

export function getWeaponCurrentAmmoCount(item?: InventoryItem | null): {
  chamber: number;
  mag: number;
  maxMag: number;
  total: number;
  nextAmmoId: string | null;
} {
  if (!item || !item.weaponState) {
    return { chamber: 0, mag: 0, maxMag: 0, total: 0, nextAmmoId: null };
  }
  const spec = WEAPON_SPECS[item.itemId];
  const ws = item.weaponState;
  if (!spec) return { chamber: 0, mag: 0, maxMag: 0, total: 0, nextAmmoId: null };

  if (spec.feedType === 'break_double') {
    const c1 = ws.chamberedAmmoId ? 1 : 0;
    const c2 = ws.secondChamberAmmoId ? 1 : 0;
    return {
      chamber: c1 + c2,
      mag: 0,
      maxMag: 2,
      total: c1 + c2,
      nextAmmoId: ws.chamberedAmmoId || ws.secondChamberAmmoId || null,
    };
  }
  if (spec.feedType === 'break_single') {
    const c = ws.chamberedAmmoId ? 1 : 0;
    return { chamber: c, mag: 0, maxMag: 1, total: c, nextAmmoId: ws.chamberedAmmoId };
  }
  if (spec.feedType === 'cylinder') {
    const r = ws.internalRounds || [];
    return {
      chamber: 0,
      mag: r.length,
      maxMag: spec.internalCapacity || 6,
      total: r.length,
      nextAmmoId: r.length > 0 ? r[r.length - 1] : null,
    };
  }
  if (spec.feedType === 'internal_tube' || spec.feedType === 'internal_mag') {
    const c = ws.chamberedAmmoId ? 1 : 0;
    const r = ws.internalRounds || [];
    return {
      chamber: c,
      mag: r.length,
      maxMag: spec.internalCapacity || 5,
      total: c + r.length,
      nextAmmoId: ws.chamberedAmmoId || (r.length > 0 ? r[r.length - 1] : null),
    };
  }
  const c = ws.chamberedAmmoId ? 1 : 0;
  const magState = ws.insertedMag?.magazineState;
  const m = magState ? magState.rounds.length : 0;
  const maxM = magState ? magState.capacity : (spec.defaultMagId ? MAGAZINE_SPECS[spec.defaultMagId]?.capacity || 0 : 0);
  const topMag = magState && m > 0 ? magState.rounds[m - 1] : null;
  return {
    chamber: c,
    mag: m,
    maxMag: maxM,
    total: c + m,
    nextAmmoId: ws.chamberedAmmoId || topMag,
  };
}

export function getFireModeLabelRu(mode: WeaponFireMode): string {
  switch (mode) {
    case 'safe': return 'ПРЕД';
    case 'semi': return 'ОД';
    case 'burst': return 'ОЧ-3';
    case 'auto': return 'АВТ';
  }
}

export function getWeaponDisplaySubtitleRu(item: InventoryItem): string {
  const spec = WEAPON_SPECS[item.itemId];
  if (!spec || !item.weaponState) return '';
  const ws = item.weaponState;
  const counts = getWeaponCurrentAmmoCount(item);
  const parts: string[] = [spec.caliberRu];
  if (spec.feedType === 'break_double') {
    parts.push(`${counts.total}/2`);
  } else if (spec.feedType === 'break_single') {
    parts.push(counts.total > 0 ? 'Заряж.' : 'Пусто');
  } else if (spec.feedType === 'cylinder' || spec.weaponClass === 'pneumatic') {
    parts.push(`${counts.total}/${counts.maxMag}`);
  } else {
    parts.push(counts.chamber > 0 ? `${counts.mag}+1/${counts.maxMag}` : `${counts.mag}/${counts.maxMag}`);
  }
  if (spec.propellant === 'co2_12g') {
    const p = ws.insertedMag?.magazineState?.hasIntegratedCo2
      ? (ws.insertedMag.magazineState.co2Pressure ?? 0)
      : (ws.co2Pressure ?? 0);
    parts.push(`CO2 ${Math.round(p)}%`);
  } else if (spec.propellant === 'pcp_tank') {
    parts.push(`${Math.round(ws.pcpPressureBar ?? 0)} бар`);
  } else if (spec.propellant === 'multi_pump') {
    parts.push(`Качки ${ws.pumpStrokes ?? 0}/${spec.maxPumpStrokes || 10}`);
  } else if (spec.propellant === 'spring_piston') {
    parts.push(ws.isCocked ? 'Взвед.' : 'Не взв.');
  }
  parts.push(getFireModeLabelRu(ws.fireMode));
  return parts.join(' · ');
}

export function getWeaponEffectiveCo2(ws: WeaponItemState): number {
  if (ws.insertedMag?.magazineState?.hasIntegratedCo2) {
    return ws.insertedMag.magazineState.co2Pressure ?? 0;
  }
  return ws.co2Pressure ?? 0;
}

export function setWeaponEffectiveCo2(ws: WeaponItemState, val: number): void {
  const clamped = Math.max(0, Math.min(100, val));
  if (ws.insertedMag?.magazineState?.hasIntegratedCo2) {
    ws.insertedMag.magazineState.co2Pressure = clamped;
    syncMagazineAttributes(ws.insertedMag);
  } else {
    ws.co2Pressure = clamped;
  }
}

export function recalculateMagazineWeight(magItem: InventoryItem): void {
  if (!magItem.magazineState) return;
  const spec = MAGAZINE_SPECS[magItem.magazineState.magTypeId];
  if (!spec) return;
  let ammoKg = 0;
  for (const aid of magItem.magazineState.rounds) {
    ammoKg += AMMO_SPECS[aid]?.unitWeightKg || 0.01;
  }
  magItem.weight = Number((spec.emptyWeightKg + ammoKg).toFixed(3));
  syncMagazineAttributes(magItem);
}

export function recalculateWeaponWeight(wpnItem: InventoryItem): void {
  if (!wpnItem.weaponState) return;
  const spec = WEAPON_SPECS[wpnItem.itemId];
  if (!spec) return;
  let extraKg = 0;
  const ws = wpnItem.weaponState;
  if (ws.insertedMag) {
    recalculateMagazineWeight(ws.insertedMag);
    extraKg += ws.insertedMag.weight || 0;
  }
  if (ws.chamberedAmmoId) {
    extraKg += AMMO_SPECS[ws.chamberedAmmoId]?.unitWeightKg || 0.01;
  }
  if (ws.secondChamberAmmoId) {
    extraKg += AMMO_SPECS[ws.secondChamberAmmoId]?.unitWeightKg || 0.01;
  }
  if (ws.internalRounds) {
    for (const aid of ws.internalRounds) {
      extraKg += AMMO_SPECS[aid]?.unitWeightKg || 0.01;
    }
  }
  wpnItem.weight = Number((spec.weightKg + extraKg).toFixed(3));
}
