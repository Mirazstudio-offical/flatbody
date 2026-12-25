/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Building, GameWorld, Player, StreetProp } from './types';
import type { GameCalendarState } from './calendarSystem';
import {
  computeBuilding3DProjection,
  isPointInBuildingFootprint,
  type Building3DProjection
} from './building3d';
import { isStreetLampProp } from './cameraPoleSystem';

export type NewYearPhase =
  | 'none'
  | 'early_prep'
  | 'mounting'
  | 'lighting'
  | 'peak_eve'
  | 'new_year_night'
  | 'new_year_holidays'
  | 'dismantling';

export interface NewYearDecorState {
  phase: NewYearPhase;
  /** Overall city readiness 0..1 */
  prepLevel: number;
  /** Fraction of eligible buildings dressed with garlands (0..1) */
  buildingGarlandRatio: number;
  /** Fraction of intact street lamps wearing holiday brackets/bows (0..1) */
  lampBracketRatio: number;
  /** Fraction of overhead lamp-to-lamp festoon spans strung (0..1) */
  festoonRatio: number;
  /** Grand New Year tree construction progress on Central Park fountain plaza (0..1) */
  treeStage: number;
  /** Fraction of street props (kiosks, rotundas, flowerbeds, benches, bus stops) dressed (0..1) */
  propsRatio: number;
  /** Fraction of urban pine trees decorated with fairy lights (0..1) */
  cityTreeRatio: number;
  /** Night illumination brilliance 0..1 (dim partial test lights during early mounting, full brilliance Dec 15–Jan 8) */
  lightsOnFactor: number;
  /** Whether New Year's Eve fireworks are currently firing */
  fireworksActive: boolean;
  /** Peak midnight fireworks density (23:45 Dec 31 – 00:45 Jan 1) */
  fireworksIntensity: number;
  /** Integer days remaining until Jan 1 (0 on Dec 31/Jan 1, negative during Jan 2..20, null outside season) */
  daysUntilNewYear: number | null;
  /** Short Russian phase label (no emoji, no exclamation marks) */
  labelRu: string;
}

const NO_NEW_YEAR: NewYearDecorState = {
  phase: 'none',
  prepLevel: 0,
  buildingGarlandRatio: 0,
  lampBracketRatio: 0,
  festoonRatio: 0,
  treeStage: 0,
  propsRatio: 0,
  cityTreeRatio: 0,
  lightsOnFactor: 0,
  fireworksActive: false,
  fireworksIntensity: 0,
  daysUntilNewYear: null,
  labelRu: ''
};

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp01(t);
}

/** Deterministic 0..1 hash from string */
function hashStr(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Deterministic 0..1 hash from integer */
function hashInt(n: number): number {
  let x = (n | 0) ^ 0x45d9f3b;
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  x = x ^ (x >>> 16);
  return ((x >>> 0) % 10000) / 10000;
}

/**
 * Computes progressive New Year city preparation state from the in-game Gregorian calendar.
 * - Dec 1–5: early_prep (first garlands on central shops, mall & avenue lamp brackets)
 * - Dec 6–14: mounting (central tree podium & tiers go up, street festoons strung)
 * - Dec 15–23: lighting (full illumination switched on, tree dressed with baubles, gifts & star)
 * - Dec 24–30: peak_eve (everything at 100%, animated chases, festive bows & canopy lights)
 * - Dec 31–Jan 1: new_year_night (peak celebration + periodic fireworks Dec 31 20:00 – Jan 1 04:00)
 * - Jan 2–8: new_year_holidays (cozy full decorations stay up through New Year holidays)
 * - Jan 9–20: dismantling (gradual reverse takedown back to normal city)
 */
export function getNewYearDecorState(calendar?: GameCalendarState | null): NewYearDecorState {
  if (!calendar) return NO_NEW_YEAR;
  const { month, day, timeHour } = calendar;

  if (month === 12) {
    const daysLeft = Math.max(0, 31 - day);
    const tHour = clamp01(timeHour / 24);
    const decProgress = (day - 1) + tHour; // 0.0 (Dec 1 00:00) .. 31.0 (Dec 31 24:00)

    if (day <= 5) {
      const t = decProgress / 5;
      return {
        phase: 'early_prep',
        prepLevel: lerp(0.08, 0.28, t),
        buildingGarlandRatio: lerp(0.14, 0.36, t),
        lampBracketRatio: lerp(0.10, 0.30, t),
        festoonRatio: lerp(0.0, 0.16, t),
        treeStage: lerp(0.0, 0.18, clamp01((decProgress - 2.0) / 3.0)),
        propsRatio: lerp(0.08, 0.28, t),
        cityTreeRatio: lerp(0.0, 0.18, t),
        lightsOnFactor: lerp(0.32, 0.50, t),
        fireworksActive: false,
        fireworksIntensity: 0,
        daysUntilNewYear: daysLeft,
        labelRu: 'Подготовка к Новому году'
      };
    }

    if (day <= 14) {
      const t = (decProgress - 5) / 9;
      return {
        phase: 'mounting',
        prepLevel: lerp(0.28, 0.68, t),
        buildingGarlandRatio: lerp(0.36, 0.68, t),
        lampBracketRatio: lerp(0.30, 0.66, t),
        festoonRatio: lerp(0.16, 0.55, t),
        treeStage: lerp(0.18, 0.72, t),
        propsRatio: lerp(0.28, 0.65, t),
        cityTreeRatio: lerp(0.18, 0.55, t),
        lightsOnFactor: lerp(0.50, 0.76, t),
        fireworksActive: false,
        fireworksIntensity: 0,
        daysUntilNewYear: daysLeft,
        labelRu: 'Город украшают к празднику'
      };
    }

    if (day <= 23) {
      const t = (decProgress - 14) / 9;
      return {
        phase: 'lighting',
        prepLevel: lerp(0.68, 0.92, t),
        buildingGarlandRatio: lerp(0.68, 0.90, t),
        lampBracketRatio: lerp(0.66, 0.92, t),
        festoonRatio: lerp(0.55, 0.88, t),
        treeStage: lerp(0.72, 1.0, clamp01(t * 1.4)),
        propsRatio: lerp(0.65, 0.90, t),
        cityTreeRatio: lerp(0.55, 0.88, t),
        lightsOnFactor: lerp(0.84, 0.98, t),
        fireworksActive: false,
        fireworksIntensity: 0,
        daysUntilNewYear: daysLeft,
        labelRu: 'Праздничная иллюминация'
      };
    }

    if (day <= 30) {
      const t = (decProgress - 23) / 7;
      return {
        phase: 'peak_eve',
        prepLevel: lerp(0.92, 1.0, t),
        buildingGarlandRatio: lerp(0.90, 1.0, t),
        lampBracketRatio: lerp(0.92, 1.0, t),
        festoonRatio: lerp(0.88, 1.0, t),
        treeStage: 1.0,
        propsRatio: lerp(0.90, 1.0, t),
        cityTreeRatio: lerp(0.88, 1.0, t),
        lightsOnFactor: 1.0,
        fireworksActive: false,
        fireworksIntensity: 0,
        daysUntilNewYear: daysLeft,
        labelRu: 'Предновогодняя неделя'
      };
    }

    // Dec 31 — New Year's Eve!
    const fwActive = timeHour >= 20.0;
    const fwPeak = timeHour >= 23.75;
    return {
      phase: 'new_year_night',
      prepLevel: 1.0,
      buildingGarlandRatio: 1.0,
      lampBracketRatio: 1.0,
      festoonRatio: 1.0,
      treeStage: 1.0,
      propsRatio: 1.0,
      cityTreeRatio: 1.0,
      lightsOnFactor: 1.0,
      fireworksActive: fwActive,
      fireworksIntensity: fwPeak ? 1.0 : fwActive ? 0.55 : 0,
      daysUntilNewYear: 0,
      labelRu: 'Канун Нового года'
    };
  }

  if (month === 1 && day <= 20) {
    if (day === 1) {
      const fwActive = timeHour <= 4.0;
      const fwPeak = timeHour <= 0.75;
      return {
        phase: 'new_year_night',
        prepLevel: 1.0,
        buildingGarlandRatio: 1.0,
        lampBracketRatio: 1.0,
        festoonRatio: 1.0,
        treeStage: 1.0,
        propsRatio: 1.0,
        cityTreeRatio: 1.0,
        lightsOnFactor: 1.0,
        fireworksActive: fwActive,
        fireworksIntensity: fwPeak ? 1.0 : fwActive ? 0.6 : 0,
        daysUntilNewYear: 0,
        labelRu: 'Новый год'
      };
    }

    if (day <= 8) {
      return {
        phase: 'new_year_holidays',
        prepLevel: 1.0,
        buildingGarlandRatio: 1.0,
        lampBracketRatio: 1.0,
        festoonRatio: 1.0,
        treeStage: 1.0,
        propsRatio: 1.0,
        cityTreeRatio: 1.0,
        lightsOnFactor: 0.96,
        fireworksActive: false,
        fireworksIntensity: 0,
        daysUntilNewYear: -day,
        labelRu: 'Новогодние каникулы'
      };
    }

    // Jan 9–20: gradual dismantling in reverse order
    const t = clamp01(((day - 9) + clamp01(timeHour / 24)) / 12);
    const keep = 1 - t;
    return {
      phase: 'dismantling',
      prepLevel: keep,
      buildingGarlandRatio: clamp01(keep * 1.05),
      lampBracketRatio: clamp01((keep - 0.1) / 0.9),
      festoonRatio: clamp01((keep - 0.2) / 0.8),
      treeStage: clamp01(keep * 1.15),
      propsRatio: clamp01((keep - 0.12) / 0.88),
      cityTreeRatio: clamp01((keep - 0.15) / 0.85),
      lightsOnFactor: lerp(0.85, 0.25, t),
      fireworksActive: false,
      fireworksIntensity: 0,
      daysUntilNewYear: -day,
      labelRu: 'Разбор праздничных украшений'
    };
  }

  return NO_NEW_YEAR;
}

/** Short Russian badge hint suitable for compact HUD/Phone rows */
export function getNewYearHudHint(calendar?: GameCalendarState | null): string | null {
  const ny = getNewYearDecorState(calendar);
  if (ny.phase === 'none') return null;
  if (ny.phase === 'new_year_night') return 'Новый год';
  if (ny.phase === 'new_year_holidays') return 'Новогодние каникулы';
  if (ny.phase === 'dismantling') return 'Разбор украшений';
  if (ny.daysUntilNewYear !== null && ny.daysUntilNewYear > 0) {
    return `До НГ ${ny.daysUntilNewYear} дн.`;
  }
  return ny.labelRu;
}

// ============================================================================
// COLOR PALETTES & FESTIVE HELPERS
// ============================================================================

type Rgb = readonly [number, number, number];

const BULB_PALETTES: Record<string, readonly Rgb[]> = {
  warm_gold: [
    [255, 224, 130],
    [255, 198, 92],
    [255, 244, 210]
  ],
  icy_gold: [
    [232, 244, 255],
    [255, 218, 128],
    [255, 248, 226]
  ],
  classic_multi: [
    [255, 76, 68],
    [255, 212, 74],
    [72, 214, 126],
    [82, 188, 255]
  ],
  civic_ice: [
    [168, 218, 255],
    [255, 246, 222],
    [116, 196, 255]
  ],
  crimson_gold: [
    [255, 72, 72],
    [255, 208, 76],
    [255, 240, 200]
  ]
};

interface FestoonSpan {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  mx: number;
  my: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  length: number;
  hash: number;
  paletteKey: keyof typeof BULB_PALETTES;
  isParkCanopy: boolean;
  /** Optional building id for park canopy anchor */
  anchorBldId?: string;
}

interface DecoratedPineRef {
  x: number;
  y: number;
  radius: number;
  hash: number;
  paletteKey: keyof typeof BULB_PALETTES;
}

interface ParkPlazaRef {
  bld: Building;
  cx: number;
  cy: number;
  outerR: number;
}

interface BuildingEdge {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  len: number;
  isFrontOrMain: boolean;
}

// ============================================================================
// BUILDING CLASSIFICATION
// ============================================================================

function getBuildingDecorProfile(bld: Building): {
  eligible: boolean;
  priority: number; // Lower = decorated earlier in Dec 1..5
  paletteKey: keyof typeof BULB_PALETTES;
  isLandmark: boolean;
  isResidential: boolean;
  hasBannerSign: boolean;
  bannerText?: string;
  hasWreath: boolean;
} {
  const t = bld.type;
  const idLow = (bld.id || '').toLowerCase();
  const nameLow = (bld.nameRu || bld.name || '').toLowerCase();

  // Skip abandoned, ruined, or non-facade utility structures
  if (
    t === 'gas_station_canopy' ||
    t === 'gas_station_island' ||
    t === 'park_monument' ||
    t === 'railway_platform' ||
    t === 'garage_ramp' ||
    t === 'garage_box' ||
    t === 'garage_substation' ||
    t === 'garage_cooperative' ||
    t === 'railway_crossing_post' ||
    idLow.includes('abandoned') ||
    idLow.includes('shed') ||
    idLow.includes('banya') ||
    idLow.includes('bathhouse') ||
    nameLow.includes('заброшен') ||
    nameLow.includes('сгоревш') ||
    nameLow.includes('сарай') ||
    nameLow.includes('баня')
  ) {
    return {
      eligible: false,
      priority: 1,
      paletteKey: 'warm_gold',
      isLandmark: false,
      isResidential: false,
      hasBannerSign: false,
      hasWreath: false
    };
  }

  // Grand city landmarks — decorated FIRST in early December
  if (t === 'shopping_mall' || t === 'cultural_center' || t === 'railway_station') {
    return {
      eligible: true,
      priority: 0.0,
      paletteKey: t === 'shopping_mall' ? 'crimson_gold' : 'icy_gold',
      isLandmark: true,
      isResidential: false,
      hasBannerSign: true,
      bannerText: 'С НОВЫМ ГОДОМ',
      hasWreath: true
    };
  }

  if (
    t === 'transit_hub' ||
    t === 'real_estate_agency' ||
    t === 'car_dealership' ||
    t === 'sports_stadium'
  ) {
    return {
      eligible: true,
      priority: 0.08,
      paletteKey: t === 'sports_stadium' ? 'civic_ice' : 'icy_gold',
      isLandmark: true,
      isResidential: false,
      hasBannerSign: false,
      hasWreath: true
    };
  }

  // Cafes, shops, pharmacies, supermarkets — early warm cozy lights
  if (
    t === 'coffee_bistro' ||
    t === 'bakery_cafe' ||
    t === 'supermarket_store' ||
    t === 'shop' ||
    t === 'commercial' ||
    t === 'commercial_gallery' ||
    t === 'pharmacy_store' ||
    t === 'tactical_store' ||
    t === 'electronics_store' ||
    t === 'sports_store' ||
    t === 'fast_food_restaurant' ||
    t === 'pizzeria_restaurant' ||
    bld.shopBrand !== undefined
  ) {
    return {
      eligible: true,
      priority: 0.12 + hashStr(bld.id || 'shop') * 0.25,
      paletteKey: t === 'pharmacy_store' ? 'civic_ice' : (t === 'coffee_bistro' || t === 'bakery_cafe' ? 'warm_gold' : 'crimson_gold'),
      isLandmark: false,
      isResidential: false,
      hasBannerSign: false,
      hasWreath: true
    };
  }

  // Municipal & public buildings
  if (t === 'school_kindergarten' || t === 'hospital' || t === 'police_station' || t === 'fire_station') {
    return {
      eligible: true,
      priority: 0.22 + hashStr(bld.id || 'mun') * 0.22,
      paletteKey: t === 'school_kindergarten' ? 'classic_multi' : 'civic_ice',
      isLandmark: false,
      isResidential: false,
      hasBannerSign: t === 'school_kindergarten',
      bannerText: t === 'school_kindergarten' ? 'С НОВЫМ ГОДОМ' : undefined,
      hasWreath: true
    };
  }

  // Business centers & offices
  if (t === 'business_center' || t === 'office') {
    return {
      eligible: true,
      priority: 0.25 + hashStr(bld.id || 'bc') * 0.35,
      paletteKey: 'icy_gold',
      isLandmark: false,
      isResidential: false,
      hasBannerSign: false,
      hasWreath: false
    };
  }

  // Apartment buildings — classic Russian varied balcony/roof garlands
  if (t === 'modern_residential' || t === 'brick_residential' || t === 'panel_apartment') {
    const h = hashStr(bld.id || 'res');
    return {
      eligible: true,
      priority: 0.32 + h * 0.60,
      paletteKey: h < 0.45 ? 'warm_gold' : h < 0.78 ? 'classic_multi' : 'icy_gold',
      isLandmark: false,
      isResidential: true,
      hasBannerSign: false,
      hasWreath: false
    };
  }

  // Cottages & village houses (skip garages attached to cottages)
  if (t === 'suburban') {
    if (idLow.includes('garage') || nameLow.includes('гараж')) {
      return {
        eligible: false,
        priority: 1,
        paletteKey: 'warm_gold',
        isLandmark: false,
        isResidential: false,
        hasBannerSign: false,
        hasWreath: false
      };
    }
    const h = hashStr(bld.id || 'sub');
    return {
      eligible: h < 0.72,
      priority: 0.40 + h * 0.52,
      paletteKey: h < 0.6 ? 'warm_gold' : 'classic_multi',
      isLandmark: false,
      isResidential: true,
      hasBannerSign: false,
      hasWreath: h < 0.42
    };
  }

  // Auto service / car wash / garage gatehouse / workshop: occasional warm string
  if (t === 'auto_service_center' || t === 'car_wash_station' || t === 'garage_gatehouse' || t === 'garage_workshop') {
    const h = hashStr(bld.id || 'svc');
    return {
      eligible: h < 0.75,
      priority: 0.45 + h * 0.4,
      paletteKey: 'warm_gold',
      isLandmark: false,
      isResidential: false,
      hasBannerSign: false,
      hasWreath: t === 'garage_gatehouse'
    };
  }

  return {
    eligible: false,
    priority: 1,
    paletteKey: 'warm_gold',
    isLandmark: false,
    isResidential: false,
    hasBannerSign: false,
    hasWreath: false
  };
}

// ============================================================================
// MAIN RENDERER CLASS (STATIC CACHE + ZERO RUNTIME MAP MUTATIONS)
// ============================================================================

export class NewYearSystem {
  private static _cacheWorld: GameWorld | null = null;
  private static _cacheBldLen = -1;
  private static _cachePropLen = -1;
  private static _cacheTreeLen = -1;

  private static _festoonSpans: FestoonSpan[] = [];
  private static _parkCanopySpans: FestoonSpan[] = [];
  private static _parkPlazas: ParkPlazaRef[] = [];
  private static _decoratedPines: DecoratedPineRef[] = [];
  private static _urbanLampSet = new WeakSet<StreetProp>();
  private static _decoratedBuildingsSet = new WeakMap<Building, ReturnType<typeof getBuildingDecorProfile>>();

  private static ensureCache(world: GameWorld) {
    const bLen = world.buildings ? world.buildings.length : 0;
    const pLen = world.props ? world.props.length : 0;
    const tLen = world.trees ? world.trees.length : 0;
    if (
      this._cacheWorld === world &&
      this._cacheBldLen === bLen &&
      this._cachePropLen === pLen &&
      this._cacheTreeLen === tLen
    ) {
      return;
    }

    this._cacheWorld = world;
    this._cacheBldLen = bLen;
    this._cachePropLen = pLen;
    this._cacheTreeLen = tLen;
    this._festoonSpans = [];
    this._parkCanopySpans = [];
    this._parkPlazas = [];
    this._decoratedPines = [];
    this._urbanLampSet = new WeakSet<StreetProp>();

    const buildings = world.buildings || [];
    const props = world.props || [];
    const trees = world.trees || [];

    // 1. Locate park monuments (Central Park fountain plaza)
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (b.type === 'park_monument') {
        this._parkPlazas.push({
          bld: b,
          cx: b.x + b.width * 0.5,
          cy: b.y + b.height * 0.5,
          outerR: Math.max(b.width, b.height) * 0.5
        });
      }
    }

    // 2. Build spatial grid of urban/civic/residential building anchors (excluding industrial/garage blocks)
    const ANCHOR_CELL = 320;
    const anchorGrid = new Map<string, { x: number; y: number; r: number; civic: boolean }[]>();
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const prof = this.getDecorProfile(b);
      if (!prof.eligible && b.type !== 'park_monument') continue;
      const cx = b.x + b.width * 0.5;
      const cy = b.y + b.height * 0.5;
      const r = Math.hypot(b.width * 0.5, b.height * 0.5);
      const civic = prof.isLandmark || !prof.isResidential || b.type === 'park_monument';
      const gx = Math.floor(cx / ANCHOR_CELL);
      const gy = Math.floor(cy / ANCHOR_CELL);
      const key = `${gx},${gy}`;
      let list = anchorGrid.get(key);
      if (!list) {
        list = [];
        anchorGrid.set(key, list);
      }
      list.push({ x: cx, y: cy, r, civic });
    }

    const isNearUrbanAnchor = (px: number, py: number, maxDist: number, requireCivic: boolean): boolean => {
      const gx = Math.floor(px / ANCHOR_CELL);
      const gy = Math.floor(py / ANCHOR_CELL);
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const arr = anchorGrid.get(`${gx + ox},${gy + oy}`);
          if (!arr) continue;
          for (let k = 0; k < arr.length; k++) {
            const a = arr[k];
            if (requireCivic && !a.civic) continue;
            if (Math.hypot(px - a.x, py - a.y) <= a.r + maxDist) return true;
          }
        }
      }
      return false;
    };

    // Build spatial grid of intact urban street lamps (skip rural highway lamps and industrial yards)
    const CELL = 220;
    const grid = new Map<string, StreetProp[]>();
    const cityLamps: StreetProp[] = [];

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.isBroken) continue;
      if (!isStreetLampProp(p)) continue;

      const isHighway = p.type === 'lamp_highway';
      if (!isNearUrbanAnchor(p.x, p.y, isHighway ? 165 : 230, isHighway)) continue;

      this._urbanLampSet.add(p);
      cityLamps.push(p);
      const gx = Math.floor(p.x / CELL);
      const gy = Math.floor(p.y / CELL);
      const key = `${gx},${gy}`;
      let list = grid.get(key);
      if (!list) {
        list = [];
        grid.set(key, list);
      }
      list.push(p);
    }

    // 3. Connect park lamps around each park_monument into a radial light canopy (шатёр гирлянд)
    const canopyUsed = new Set<StreetProp>();
    for (let pi = 0; pi < this._parkPlazas.length; pi++) {
      const plaza = this._parkPlazas[pi];
      const candidates: { p: StreetProp; d: number }[] = [];
      for (let i = 0; i < cityLamps.length; i++) {
        const lp = cityLamps[i];
        if (lp.type !== 'lamp' && lp.type !== 'lamp_concrete' && lp.type !== 'street_lamp') continue;
        const d = Math.hypot(lp.x - plaza.cx, lp.y - plaza.cy);
        if (d >= plaza.outerR + 20 && d <= 250) {
          candidates.push({ p: lp, d });
        }
      }
      candidates.sort((a, b) => a.d - b.d);
      const maxSpans = Math.min(8, candidates.length);
      for (let ci = 0; ci < maxSpans; ci++) {
        const lp = candidates[ci].p;
        canopyUsed.add(lp);
        this._parkCanopySpans.push({
          x0: plaza.cx,
          y0: plaza.cy - 20, // Apex above tree top
          x1: lp.x,
          y1: lp.y,
          mx: (plaza.cx + lp.x) * 0.5,
          my: (plaza.cy - 20 + lp.y) * 0.5 + 8,
          minX: Math.min(plaza.cx, lp.x) - 24,
          minY: Math.min(plaza.cy - 24, lp.y) - 24,
          maxX: Math.max(plaza.cx, lp.x) + 24,
          maxY: Math.max(plaza.cy, lp.y) + 24,
          length: candidates[ci].d,
          hash: ci / Math.max(1, maxSpans),
          paletteKey: 'warm_gold',
          isParkCanopy: true,
          anchorBldId: plaza.bld.id
        });
      }
    }

    // 4. Pair neighboring urban street lamps into overhead festoon garland spans
    const degree = new Map<StreetProp, number>();
    const pairSeen = new Set<string>();
    const MAX_SPAN = 185;
    const MIN_SPAN = 52;

    for (let i = 0; i < cityLamps.length; i++) {
      const a = cityLamps[i];
      const degA = degree.get(a) ?? 0;
      if (degA >= 2) continue;

      const gx = Math.floor(a.x / CELL);
      const gy = Math.floor(a.y / CELL);
      const neighbors: { b: StreetProp; dist: number; score: number }[] = [];

      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          const bucket = grid.get(`${gx + ox},${gy + oy}`);
          if (!bucket) continue;
          for (let j = 0; j < bucket.length; j++) {
            const b = bucket[j];
            if (b === a) continue;
            const degB = degree.get(b) ?? 0;
            if (degB >= 2) continue;
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy);
            if (d < MIN_SPAN || d > MAX_SPAN) continue;

            // Strongly prefer connecting lamps of the same class along avenues/parks
            const sameTypeBonus = a.type === b.type ? 0 : 45;
            // Slight bonus for axis-aligned street rows
            const axisOffset = Math.min(Math.abs(dx), Math.abs(dy));
            const alignBonus = axisOffset < 18 ? -18 : axisOffset * 0.12;
            neighbors.push({ b, dist: d, score: d + sameTypeBonus + alignBonus });
          }
        }
      }

      neighbors.sort((n1, n2) => n1.score - n2.score);
      const maxPick = 2 - degA;
      let picked = 0;
      for (let ni = 0; ni < neighbors.length && picked < maxPick; ni++) {
        const b = neighbors[ni].b;
        const pIdA = a.id || `${Math.round(a.x)}_${Math.round(a.y)}`;
        const pIdB = b.id || `${Math.round(b.x)}_${Math.round(b.y)}`;
        const pKey = pIdA < pIdB ? `${pIdA}|${pIdB}` : `${pIdB}|${pIdA}`;
        if (pairSeen.has(pKey)) continue;

        // Avoid cluttering right on top of dense highway stretches far from downtown: keep ~65% of highway spans
        const h = hashStr(pKey);
        if (a.type === 'lamp_highway' && b.type === 'lamp_highway') {
          const isCentral = a.x >= 2400 && a.x <= 5400 && a.y >= 1000 && a.y <= 3600;
          if (!isCentral && h > 0.42) continue;
        }

        // Skip connecting two lamps already part of the exact same park canopy unless nice loop
        if (canopyUsed.has(a) && canopyUsed.has(b) && h > 0.3) continue;

        pairSeen.add(pKey);
        degree.set(a, (degree.get(a) ?? 0) + 1);
        degree.set(b, (degree.get(b) ?? 0) + 1);
        picked++;

        const sag = Math.min(18, neighbors[ni].dist * 0.085);
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5 + sag;
        const palKey: keyof typeof BULB_PALETTES =
          a.type === 'lamp'
            ? (h < 0.55 ? 'warm_gold' : 'classic_multi')
            : (h < 0.48 ? 'icy_gold' : h < 0.80 ? 'warm_gold' : 'civic_ice');

        this._festoonSpans.push({
          x0: a.x,
          y0: a.y,
          x1: b.x,
          y1: b.y,
          mx,
          my,
          minX: Math.min(a.x, b.x) - 24,
          minY: Math.min(a.y, b.y) - 24,
          maxX: Math.max(a.x, b.x) + 24,
          maxY: Math.max(a.y, b.y, my) + 24,
          length: neighbors[ni].dist,
          hash: h,
          paletteKey: palKey,
          isParkCanopy: false
        });
      }
    }

    // 5. Find real pine trees inside city/park/settlement zones (leave wilderness taiga natural!)
    const lampGrid = new Map<string, StreetProp[]>();
    for (let i = 0; i < cityLamps.length; i++) {
      const lp = cityLamps[i];
      if (lp.type === 'lamp_highway') continue;
      const key = `${Math.floor(lp.x / 200)},${Math.floor(lp.y / 200)}`;
      let arr = lampGrid.get(key);
      if (!arr) {
        arr = [];
        lampGrid.set(key, arr);
      }
      arr.push(lp);
    }

    for (let i = 0; i < trees.length; i++) {
      const t = trees[i];
      if (t.type !== 'pine') continue;
      // Fast check against park plazas, city core, railway station, cottage area
      const inCity =
        (t.x >= 2200 && t.x <= 5400 && t.y >= 1000 && t.y <= 3600) ||
        (t.x >= 4800 && t.x <= 8000 && t.y >= 4700 && t.y <= 7300) ||
        (t.x >= 10500 && t.x <= 12000 && t.y >= 7700 && t.y <= 8700);
      if (!inCity) continue;

      let nearPlaza = false;
      for (let pi = 0; pi < this._parkPlazas.length; pi++) {
        if (Math.hypot(t.x - this._parkPlazas[pi].cx, t.y - this._parkPlazas[pi].cy) <= 320) {
          nearPlaza = true;
          break;
        }
      }

      let nearLamp = false;
      if (!nearPlaza) {
        const gx = Math.floor(t.x / 200);
        const gy = Math.floor(t.y / 200);
        outer: for (let ox = -1; ox <= 1; ox++) {
          for (let oy = -1; oy <= 1; oy++) {
            const arr = lampGrid.get(`${gx + ox},${gy + oy}`);
            if (!arr) continue;
            for (let j = 0; j < arr.length; j++) {
              if (Math.hypot(t.x - arr[j].x, t.y - arr[j].y) <= 130) {
                nearLamp = true;
                break outer;
              }
            }
          }
        }
      }

      if (!nearPlaza && !nearLamp) continue;
      const h = hashStr(t.id || `${Math.round(t.x)}_${Math.round(t.y)}`);
      // Keep decorated pines tasteful rather than lighting every single shrub
      if (!nearPlaza && h > 0.55) continue;

      this._decoratedPines.push({
        x: t.x,
        y: t.y,
        radius: Math.max(10, t.radius || 18),
        hash: h,
        paletteKey: h < 0.45 ? 'warm_gold' : h < 0.80 ? 'classic_multi' : 'icy_gold'
      });
    }
  }

  private static getDecorProfile(bld: Building) {
    let p = this._decoratedBuildingsSet.get(bld);
    if (!p) {
      p = getBuildingDecorProfile(bld);
      this._decoratedBuildingsSet.set(bld, p);
    }
    return p;
  }

  /** Should the Central Park fountain turn off water spray and host the winter tree podium? */
  static shouldCapParkFountain(calendar?: GameCalendarState | null): boolean {
    const ny = getNewYearDecorState(calendar);
    return ny.treeStage > 0.05;
  }

  // ==========================================================================
  // 1. CENTRAL PARK GRAND NEW YEAR TREE & WINTER PLAZA PODIUM
  // ==========================================================================

  /** Draws the fenced circular podium base over the shut-off park fountain basin. */
  static renderParkFountainPodiumBase(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    calendar?: GameCalendarState | null,
    nowMs: number = Date.now()
  ): boolean {
    const ny = getNewYearDecorState(calendar);
    if (ny.treeStage <= 0.05) return false;

    const cx = bld.x + bld.width * 0.5;
    const cy = bld.y + bld.height * 0.5;
    const outerR = Math.max(bld.width, bld.height) * 0.5; // ~38px
    const stage = ny.treeStage;

    // 1. Outer snow-dusted granite plinth shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.beginPath();
    ctx.arc(cx + 1.5, cy + 2, outerR + 5, 0, Math.PI * 2);
    ctx.fill();

    // 2. Decorative circular timber/red-carpeted podium deck covering the winter fountain
    const deckGrad = ctx.createRadialGradient(cx - 6, cy - 6, 4, cx, cy, outerR + 2);
    deckGrad.addColorStop(0, '#991b1b');
    deckGrad.addColorStop(0.72, '#7f1d1d');
    deckGrad.addColorStop(1, '#450a0a');
    ctx.fillStyle = deckGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 2, 0, Math.PI * 2);
    ctx.fill();

    // Golden brass outer ring border + inner frosted collar
    ctx.strokeStyle = '#d4a13e';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 1, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 3.5, 0, Math.PI * 2);
    ctx.stroke();

    // 3. 12 low festive barrier bollards around podium perimeter with red/gold swag
    const postCount = 12;
    const postR = outerR + 1;
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i <= postCount; i++) {
      const a0 = (i / postCount) * Math.PI * 2;
      const a1 = ((i + 1) / postCount) * Math.PI * 2;
      const am = (a0 + a1) * 0.5;
      const px0 = cx + Math.cos(a0) * postR;
      const py0 = cy + Math.sin(a0) * postR;
      const px1 = cx + Math.cos(a1) * postR;
      const py1 = cy + Math.sin(a1) * postR;
      const pmx = cx + Math.cos(am) * (postR - 2.2);
      const pmy = cy + Math.sin(am) * (postR - 2.2);
      if (i === 0) ctx.moveTo(px0, py0);
      ctx.quadraticCurveTo(pmx, pmy, px1, py1);
    }
    ctx.stroke();

    for (let i = 0; i < postCount; i++) {
      const ang = (i / postCount) * Math.PI * 2;
      const px = cx + Math.cos(ang) * postR;
      const py = cy + Math.sin(ang) * postR;
      ctx.fillStyle = '#e0ab45';
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Early mounting stage: steel cross-base & stacked ornament crates
    if (stage < 0.35) {
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 3.2;
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(cx - Math.cos(a) * 18, cy - Math.sin(a) * 18);
        ctx.lineTo(cx + Math.cos(a) * 18, cy + Math.sin(a) * 18);
        ctx.stroke();
      }
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(cx, cy, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Gift boxes neatly arranged around the base once tree reaches >= 0.72
    if (stage >= 0.65) {
      const giftCount = stage >= 0.9 ? 10 : 5;
      const giftColors = ['#dc2626', '#1d4ed8', '#eab308', '#059669', '#9333ea', '#f97316'];
      for (let g = 0; g < giftCount; g++) {
        const ang = (g / giftCount) * Math.PI * 2 + 0.27;
        const dist = outerR - 11 + (g % 2) * 3;
        const gx = cx + Math.cos(ang) * dist;
        const gy = cy + Math.sin(ang) * dist;
        const gs = 6.5 + (g % 3) * 1.4;
        ctx.save();
        ctx.translate(gx, gy);
        ctx.rotate(ang + 0.4);
        ctx.fillStyle = 'rgba(0,0,0,0.28)';
        ctx.fillRect(-gs * 0.5 + 1, -gs * 0.5 + 1, gs, gs);
        ctx.fillStyle = giftColors[g % giftColors.length];
        ctx.fillRect(-gs * 0.5, -gs * 0.5, gs, gs);
        // Ribbon cross
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(-1, -gs * 0.5, 2, gs);
        ctx.fillRect(-gs * 0.5, -1, gs, 2);
        ctx.restore();
      }
    }

    // Subtle tiny festive rim LEDs around the podium skirt
    if (ny.lightsOnFactor > 0.2) {
      const t = nowMs * 0.0025;
      const rimCount = 24;
      for (let i = 0; i < rimCount; i++) {
        const ang = (i / rimCount) * Math.PI * 2;
        const lx = cx + Math.cos(ang) * (outerR - 3.5);
        const ly = cy + Math.sin(ang) * (outerR - 3.5);
        const tw = 0.6 + 0.4 * Math.sin(t + i * 0.9);
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255, 224, 130, ${(tw * ny.lightsOnFactor).toFixed(2)})`
          : `rgba(255, 250, 235, ${(tw * ny.lightsOnFactor).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    return true;
  }

  /** Renders the towering volumetric 2.5D Grand New Year Tree above the park podium. */
  static renderGrandTreeTop(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    proj: Building3DProjection,
    calendar?: GameCalendarState | null,
    nightAlpha: number = 0,
    nowMs: number = Date.now()
  ): boolean {
    const ny = getNewYearDecorState(calendar);
    if (ny.treeStage <= 0.05) return false;

    const cx = bld.x + bld.width * 0.5;
    const cy = bld.y + bld.height * 0.5;
    const baseR = Math.max(bld.width, bld.height) * 0.46; // ~35px
    const stage = ny.treeStage;

    // 2.5D projection helper: shift apex away from camera vanishing point just like tall buildings
    const apexOffsetFactor = (proj.scale - 1) * 2.1; // Slight dramatic tower parallax
    const getTierCenter = (normH: number) => ({
      x: cx + (cx - proj.vx) * (apexOffsetFactor * normH * 0.35),
      y: cy + (cy - proj.vy) * (apexOffsetFactor * normH * 0.35)
    });

    // Subtle wind sway near upper tiers
    const windSwayX = Math.sin(nowMs * 0.0012 + cx * 0.01) * 1.1;
    const windSwayY = Math.cos(nowMs * 0.0009 + cy * 0.01) * 0.8;

    const totalTiers = 6;
    const visibleTiers = Math.max(1, Math.min(totalTiers, Math.ceil(lerp(0, totalTiers + 0.2, (stage - 0.14) / 0.56))));

    if (stage < 0.22) {
      // Bare steel central mast & frame ring being assembled
      const topC = getTierCenter(0.65);
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(topC.x, topC.y);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.7)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR * 0.78, 0, Math.PI * 2);
      ctx.stroke();
      return true;
    }

    // Draw spruce bough tiers from bottom (widest) to top (narrowest)
    const maxNormH = lerp(0.32, 1.0, clamp01((stage - 0.18) / 0.52));
    for (let ti = 0; ti < visibleTiers; ti++) {
      const f = ti / totalTiers;
      const normH = (f + 0.12) * maxNormH;
      const tc = getTierCenter(normH);
      const tx = tc.x + windSwayX * f;
      const ty = tc.y + windSwayY * f;
      const tierR = baseR * (1 - f * 0.76);
      const branches = Math.max(7, 15 - ti);

      // Dark pine shadow silhouette under tier
      ctx.fillStyle = ti % 2 === 0 ? '#063322' : '#083b27';
      ctx.beginPath();
      for (let b = 0; b < branches * 2; b++) {
        const ang = (b / (branches * 2)) * Math.PI * 2 + ti * 0.41;
        const rad = b % 2 === 0 ? tierR * 1.03 : tierR * 0.70;
        const px = tx + Math.cos(ang) * rad;
        const py = ty + Math.sin(ang) * rad;
        if (b === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Sunlit emerald needles layer
      ctx.fillStyle = ti < 2 ? '#0f5132' : ti < 4 ? '#14663f' : '#1b7a4b';
      ctx.beginPath();
      for (let b = 0; b < branches * 2; b++) {
        const ang = (b / (branches * 2)) * Math.PI * 2 + ti * 0.41 + 0.08;
        const rad = b % 2 === 0 ? tierR * 0.91 : tierR * 0.62;
        const px = tx + Math.cos(ang) * rad;
        const py = ty + Math.sin(ang) * rad;
        if (b === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();

      // Crisp frost/snow dusting on branch tips
      ctx.strokeStyle = 'rgba(241, 245, 249, 0.50)';
      ctx.lineWidth = Math.max(0.8, 1.8 - ti * 0.2);
      for (let b = 0; b < branches; b++) {
        const ang = (b / branches) * Math.PI * 2 + ti * 0.41;
        ctx.beginPath();
        ctx.moveTo(tx + Math.cos(ang) * (tierR * 0.64), ty + Math.sin(ang) * (tierR * 0.64));
        ctx.lineTo(tx + Math.cos(ang) * (tierR * 0.92), ty + Math.sin(ang) * (tierR * 0.92));
        ctx.stroke();
      }
    }

    // Ornaments, tinsel & spiral garlands once tree is at least ~55% built
    if (stage >= 0.50) {
      const decorFill = clamp01((stage - 0.50) / 0.35);

      // Golden spiral tinsel wire wrapping up the cone
      ctx.strokeStyle = 'rgba(240, 200, 96, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      const spiralSteps = Math.floor(64 * decorFill);
      for (let s = 0; s <= spiralSteps; s++) {
        const u = s / 64;
        const tc = getTierCenter(u * maxNormH);
        const r = baseR * (1 - u * 0.80) * 0.88;
        const ang = u * Math.PI * 7.5;
        const sx = tc.x + windSwayX * u + Math.cos(ang) * r;
        const sy = tc.y + windSwayY * u + Math.sin(ang) * r;
        if (s === 0) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Glossy glass baubles
      const baubleColors = ['#ef4444', '#facc15', '#38bdf8', '#ec4899', '#f8fafc', '#f97316'];
      const baubleCount = Math.floor(38 * decorFill);
      for (let bi = 0; bi < baubleCount; bi++) {
        const u = (bi + 0.5) / 38;
        const hNorm = Math.pow(u, 0.85) * 0.86 * maxNormH;
        const tc = getTierCenter(hNorm);
        const r = baseR * (1 - hNorm * 0.78) * (0.68 + hashInt(bi * 17) * 0.24);
        const ang = bi * 2.39996; // Golden angle distribution
        const bx = tc.x + windSwayX * hNorm + Math.cos(ang) * r;
        const by = tc.y + windSwayY * hNorm + Math.sin(ang) * r;
        const br = 2.0 + hashInt(bi * 31) * 1.1;
        ctx.fillStyle = baubleColors[bi % baubleColors.length];
        ctx.beginPath();
        ctx.arc(bx, by, br, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.beginPath();
        ctx.arc(bx - br * 0.3, by - br * 0.3, br * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }

      // LED spiral bulbs (crisp visible pins even in daylight twilight)
      if (ny.lightsOnFactor > 0.1) {
        const multi = BULB_PALETTES.classic_multi;
        const bulbCount = Math.floor(52 * decorFill);
        const t = nowMs * 0.004;
        for (let bi = 0; bi < bulbCount; bi++) {
          const u = bi / 52;
          const tc = getTierCenter(u * 0.92 * maxNormH);
          const r = baseR * (1 - u * 0.82) * 0.92;
          const ang = u * Math.PI * 9.0 + 1.2;
          const bx = tc.x + windSwayX * u + Math.cos(ang) * r;
          const by = tc.y + windSwayY * u + Math.sin(ang) * r;
          const col = multi[bi % multi.length];
          const tw = 0.55 + 0.45 * Math.sin(t * (1.2 + (bi % 3) * 0.4) + bi * 1.3);
          const alpha = clamp01(ny.lightsOnFactor * (0.45 + 0.55 * nightAlpha) * tw);
          ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(bx, by, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Golden 8-pointed topper star when tree reaches >= 0.78
    if (stage >= 0.78) {
      const top = getTierCenter(maxNormH * 1.04);
      const sx = top.x + windSwayX;
      const sy = top.y + windSwayY;
      const pulse = 0.92 + 0.08 * Math.sin(nowMs * 0.005);
      const starR = 7.8 * pulse;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.fillStyle = ny.lightsOnFactor > 0.4 ? '#fde047' : '#d97706';
      ctx.strokeStyle = '#991b1b';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let i = 0; i < 16; i++) {
        const a = (i * Math.PI) / 8 - Math.PI / 2;
        const rr = i % 2 === 0 ? starR : starR * 0.36;
        const px = Math.cos(a) * rr;
        const py = Math.sin(a) * rr;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Ruby center jewel
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(0, 0, 2.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    return true;
  }

  // ==========================================================================
  // 2. BUILDING ROOFLINE GARLANDS, WREATHS & HOLIDAY BANNERS
  // ==========================================================================

  private static collectProjectedRoofEdges(bld: Building, proj: Building3DProjection): BuildingEdge[] {
    const edges: BuildingEdge[] = [];
    if (bld.polygon && bld.polygon.length >= 3) {
      const poly = bld.polygon;
      const { vx, vy, scale } = proj;
      for (let i = 0; i < poly.length; i++) {
        const p0 = poly[i];
        const p1 = poly[(i + 1) % poly.length];
        const x0 = vx + (p0.x - vx) * scale;
        const y0 = vy + (p0.y - vy) * scale;
        const x1 = vx + (p1.x - vx) * scale;
        const y1 = vy + (p1.y - vy) * scale;
        const len = Math.hypot(x1 - x0, y1 - y0);
        if (len >= 18) {
          edges.push({ x0, y0, x1, y1, len, isFrontOrMain: i % 2 === 0 });
        }
      }
      return edges;
    }

    const { rx, ry, rw, rh } = proj;
    edges.push({ x0: rx, y0: ry, x1: rx + rw, y1: ry, len: rw, isFrontOrMain: proj.showNorth || true });
    edges.push({ x0: rx, y0: ry + rh, x1: rx + rw, y1: ry + rh, len: rw, isFrontOrMain: proj.showSouth || true });
    edges.push({ x0: rx, y0: ry, x1: rx, y1: ry + rh, len: rh, isFrontOrMain: proj.showWest });
    edges.push({ x0: rx + rw, y0: ry, x1: rx + rw, y1: ry + rh, len: rh, isFrontOrMain: proj.showEast });
    return edges;
  }

  /** Renders subtle daytime-visible garland cables, icicle trims, wreaths & landmark banner right on a building roof/parapet. */
  static renderBuildingGarlands(
    ctx: CanvasRenderingContext2D,
    bld: Building,
    proj: Building3DProjection,
    calendar?: GameCalendarState | null,
    nightAlpha: number = 0,
    nowMs: number = Date.now()
  ) {
    const ny = getNewYearDecorState(calendar);
    if (ny.buildingGarlandRatio <= 0.01) return;

    const profile = this.getDecorProfile(bld);
    if (!profile.eligible || profile.priority > ny.buildingGarlandRatio) return;

    const edges = this.collectProjectedRoofEdges(bld, proj);
    if (edges.length === 0) return;

    const bHash = hashStr(bld.id || 'bld');
    const palette = BULB_PALETTES[profile.paletteKey];
    const tSec = nowMs * 0.0022;
    const isAnimated = ny.phase === 'peak_eve' || ny.phase === 'new_year_night' || ny.phase === 'new_year_holidays';

    // Dark pine/wire festoon base line along roof edges
    ctx.strokeStyle = profile.isLandmark ? 'rgba(15, 76, 48, 0.90)' : 'rgba(20, 48, 34, 0.72)';
    ctx.lineWidth = profile.isLandmark ? 2.6 : 1.6;
    ctx.beginPath();
    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      if (!profile.isLandmark && profile.isResidential && ei >= 2 && bHash > 0.55) continue;
      ctx.moveTo(e.x0, e.y0);
      ctx.lineTo(e.x1, e.y1);
    }
    ctx.stroke();

    // Individual LED bulb pins along roofline
    const bulbStep = profile.isLandmark ? 14 : profile.isResidential ? 20 : 16;
    const visibleAlphaBase = Math.max(0.28, ny.lightsOnFactor * (0.42 + 0.58 * nightAlpha));

    for (let ei = 0; ei < edges.length; ei++) {
      const e = edges[ei];
      if (!profile.isLandmark && profile.isResidential && ei >= 2 && bHash > 0.55) continue;
      const count = Math.max(2, Math.floor(e.len / bulbStep));
      const dx = e.x1 - e.x0;
      const dy = e.y1 - e.y0;
      for (let i = 0; i <= count; i++) {
        const u = i / count;
        const bx = e.x0 + dx * u;
        const by = e.y0 + dy * u;
        const colIdx = isAnimated
          ? Math.floor(i + tSec * (profile.isLandmark ? 2.4 : 0.7) + bHash * 10) % palette.length
          : (i + ei) % palette.length;
        const col = palette[(colIdx + palette.length) % palette.length];
        const tw = 0.65 + 0.35 * Math.sin(tSec * 1.9 + i * 0.8 + bHash * 19);
        const alpha = clamp01(visibleAlphaBase * tw);
        ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${alpha.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(bx, by, profile.isLandmark ? 2.0 : 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Landmark rooftop illuminated festive ribbon / wreath centerpiece
    if (profile.hasWreath && !bld.polygon && proj.rw >= 60 && proj.rh >= 40) {
      const wx = proj.rx + proj.rw * 0.5;
      const wy = proj.ry + (proj.showSouth ? proj.rh : proj.showNorth ? 0 : proj.rh * 0.5);
      // Pine wreath with red velvet bow
      ctx.strokeStyle = '#14532d';
      ctx.lineWidth = 4.2;
      ctx.beginPath();
      ctx.arc(wx, wy, 7.5, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny red holly berries
      for (let bi = 0; bi < 6; bi++) {
        const ba = (bi / 6) * Math.PI * 2 + 0.25;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath();
        ctx.arc(wx + Math.cos(ba) * 7.5, wy + Math.sin(ba) * 7.5, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
      // Red ribbon bow at bottom of wreath
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(wx - 2.6, wy + 7.2, 2.2, 0, Math.PI * 2);
      ctx.arc(wx + 2.6, wy + 7.2, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Iconic illuminated rooftop sign on shopping mall, cultural center, railway station & school
    if (profile.hasBannerSign && profile.bannerText && ny.prepLevel >= 0.45 && !bld.polygon && proj.rw >= 150) {
      const sx = proj.rx + proj.rw * 0.5;
      const sy = proj.ry + proj.rh * 0.14;
      const bannerW = Math.min(proj.rw * 0.72, 190);
      const bannerH = 20;

      ctx.save();
      ctx.fillStyle = 'rgba(127, 29, 29, 0.90)';
      ctx.strokeStyle = '#e0ab45';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(sx - bannerW * 0.5, sy - bannerH * 0.5, bannerW, bannerH, 4);
      ctx.fill();
      ctx.stroke();

      ctx.font = '700 10px Barlow Condensed, Barlow, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = ny.lightsOnFactor > 0.6 ? '#fef08a' : '#f8fafc';
      ctx.fillText(profile.bannerText, sx, sy + 0.5);
      ctx.restore();
    }
  }

  // ==========================================================================
  // 3. STREET LAMP BRACKETS & BOWS
  // ==========================================================================

  /** Draws festive tinsel spiral, red bow, or glowing snowflake side console on an intact street lamp. */
  static renderLampBracket(
    ctx: CanvasRenderingContext2D,
    prop: StreetProp,
    calendar?: GameCalendarState | null,
    nightAlpha: number = 0,
    nowMs: number = Date.now(),
    world?: GameWorld
  ) {
    if (prop.isBroken || !isStreetLampProp(prop)) return;
    const ny = getNewYearDecorState(calendar);
    if (ny.lampBracketRatio <= 0.01) return;

    if (world) {
      this.ensureCache(world);
      if (!this._urbanLampSet.has(prop)) return;
    }

    const h = hashStr(prop.id || `${Math.round(prop.x)}_${Math.round(prop.y)}`);
    if (h > ny.lampBracketRatio) return;

    const angle = prop.angle || 0;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    const isParkLamp = prop.type === 'lamp';
    const lit = clamp01(ny.lightsOnFactor * (0.35 + 0.65 * nightAlpha));

    ctx.save();
    ctx.translate(prop.x, prop.y);

    if (isParkLamp) {
      // Cozy park lamp: pine garland ring + red velvet bow around column collar
      ctx.strokeStyle = '#15803d';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
      ctx.stroke();

      // Red bow
      ctx.fillStyle = '#dc2626';
      ctx.beginPath();
      ctx.arc(-2.5, 4.4, 1.8, 0, Math.PI * 2);
      ctx.arc(2.5, 4.4, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // 4 twinkling golden lights
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + 0.4;
        const tw = 0.6 + 0.4 * Math.sin(nowMs * 0.003 + h * 15 + i);
        ctx.fillStyle = `rgba(255, 224, 130, ${(lit * tw).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 5.2, Math.sin(a) * 5.2, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Avenue/highway lamp: sleek glowing golden/ice snowflake console bracket extending off pole
      const bx = cosA * 10;
      const by = sinA * 10;
      ctx.strokeStyle = lit > 0.35 ? `rgba(255, 234, 160, ${(0.55 + lit * 0.45).toFixed(2)})` : 'rgba(203, 213, 225, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(bx, by);
      // 6-ray festive snowflake star on bracket end
      const sr = 5.4;
      for (let k = 0; k < 3; k++) {
        const a = angle + (k * Math.PI) / 3;
        ctx.moveTo(bx - Math.cos(a) * sr, by - Math.sin(a) * sr);
        ctx.lineTo(bx + Math.cos(a) * sr, by + Math.sin(a) * sr);
      }
      ctx.stroke();

      // Glowing ruby/gold center jewel
      ctx.fillStyle = h < 0.5 ? `rgba(255, 212, 74, ${(0.6 + lit * 0.4).toFixed(2)})` : `rgba(125, 211, 252, ${(0.6 + lit * 0.4).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(bx, by, 1.7, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  // ==========================================================================
  // 4. GROUND PROPS DECOR (KIOSKS, ROTUNDAS, FLOWERBEDS, BENCHES, BUS STOPS)
  // ==========================================================================

  static renderGroundPropsDecor(
    ctx: CanvasRenderingContext2D,
    props: StreetProp[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    calendar?: GameCalendarState | null,
    nightAlpha: number = 0,
    nowMs: number = Date.now()
  ) {
    const ny = getNewYearDecorState(calendar);
    if (ny.propsRatio <= 0.01) return;

    const lit = clamp01(ny.lightsOnFactor * (0.4 + 0.6 * nightAlpha));
    const tSec = nowMs * 0.0028;

    for (let i = 0; i < props.length; i++) {
      const p = props[i];
      if (p.isBroken) continue;
      if (p.x < minX - 60 || p.x > maxX + 60 || p.y < minY - 60 || p.y > maxY + 60) continue;

      const t = p.type as string;
      if (t !== 'kiosk' && t !== 'yard_rotunda' && t !== 'flowerbed' && t !== 'bus_stop' && t !== 'park_bench') {
        continue;
      }

      const h = hashStr(p.id || `${t}_${Math.round(p.x)}_${Math.round(p.y)}`);
      if (h > ny.propsRatio) continue;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle || 0);

      if (t === 'kiosk') {
        // Warm garland along kiosk roof perimeter + festive bow
        ctx.strokeStyle = 'rgba(20, 83, 45, 0.85)';
        ctx.lineWidth = 2.0;
        ctx.strokeRect(-18, -13, 36, 26);

        const pal = BULB_PALETTES.crimson_gold;
        for (let b = 0; b < 12; b++) {
          const perim = b / 12;
          let lx = 0;
          let ly = 0;
          if (perim < 0.25) {
            lx = -18 + (perim / 0.25) * 36;
            ly = -13;
          } else if (perim < 0.5) {
            lx = 18;
            ly = -13 + ((perim - 0.25) / 0.25) * 26;
          } else if (perim < 0.75) {
            lx = 18 - ((perim - 0.5) / 0.25) * 36;
            ly = 13;
          } else {
            lx = -18;
            ly = 13 - ((perim - 0.75) / 0.25) * 26;
          }
          const col = pal[b % pal.length];
          ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${lit.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(lx, ly, 1.35, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (t === 'yard_rotunda') {
        // Circular courtyard gazebo wrapped in warm glowing fairy lights
        const r = 24;
        ctx.strokeStyle = 'rgba(20, 83, 45, 0.78)';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.stroke();

        const pal = BULB_PALETTES.warm_gold;
        for (let b = 0; b < 16; b++) {
          const a = (b / 16) * Math.PI * 2;
          const col = pal[b % pal.length];
          const tw = 0.65 + 0.35 * Math.sin(tSec + b * 0.7);
          ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(lit * tw).toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r, Math.sin(a) * r, 1.5, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (t === 'flowerbed') {
        // Winter evergreen boughs + tiny mini decorated spruce in center
        ctx.fillStyle = '#14532d';
        ctx.beginPath();
        ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#166534';
        ctx.beginPath();
        ctx.arc(0, 0, 5.2, 0, Math.PI * 2);
        ctx.fill();
        // Tiny gold star & red berries
        ctx.fillStyle = '#dc2626';
        for (let k = 0; k < 4; k++) {
          const a = (k * Math.PI) / 2 + h * 3;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * 4.5, Math.sin(a) * 4.5, 1.0, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = `rgba(255, 224, 130, ${lit.toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(0, 0, 1.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (t === 'bus_stop') {
        // Bus stop roof edge fairy lights
        ctx.strokeStyle = 'rgba(20, 83, 45, 0.8)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-24, -8);
        ctx.lineTo(24, -8);
        ctx.stroke();
        const pal = BULB_PALETTES.icy_gold;
        for (let x = -22; x <= 22; x += 6) {
          const col = pal[Math.abs(x) % pal.length];
          ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${lit.toFixed(2)})`;
          ctx.beginPath();
          ctx.arc(x, -8, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (t === 'park_bench' && ny.prepLevel >= 0.65) {
        // Subtle festive red ribbon bow on corner of park bench
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(-9, -2.5, 1.4, 0, Math.PI * 2);
        ctx.arc(-9, 2.5, 1.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#14532d';
        ctx.fillRect(-10, -4, 2, 8);
      }

      ctx.restore();
    }
  }

  // ==========================================================================
  // 5. OVERHEAD STREET FESTOONS & CENTRAL PARK LIGHT CANOPY (ШАТЁР ГИРЛЯНД)
  // ==========================================================================

  static renderOverheadFestoons(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number = 0,
    nowMs: number = Date.now()
  ) {
    const ny = getNewYearDecorState(world.calendar);
    if (ny.festoonRatio <= 0.01 && ny.treeStage < 0.72) return;

    this.ensureCache(world);
    const tSec = nowMs * 0.0025;
    const isAnimated = ny.phase === 'peak_eve' || ny.phase === 'new_year_night' || ny.phase === 'new_year_holidays';
    const bulbAlphaBase = Math.max(0.28, ny.lightsOnFactor * (0.40 + 0.60 * nightAlpha));

    const drawSpan = (sp: FestoonSpan, alphaScale: number) => {
      if (sp.maxX < minX || sp.minX > maxX || sp.maxY < minY || sp.minY > maxY) return;
      // Dark sagging overhead wire
      ctx.strokeStyle = sp.isParkCanopy ? 'rgba(220, 200, 150, 0.42)' : 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = sp.isParkCanopy ? 1.1 : 1.0;
      ctx.beginPath();
      ctx.moveTo(sp.x0, sp.y0);
      ctx.quadraticCurveTo(sp.mx, sp.my, sp.x1, sp.y1);
      ctx.stroke();

      // Hanging LED bulbs spaced along quadratic bezier curve
      const pal = BULB_PALETTES[sp.paletteKey];
      const steps = Math.max(5, Math.min(18, Math.floor(sp.length / 13)));
      for (let i = 1; i < steps; i++) {
        const u = i / steps;
        const inv = 1 - u;
        const bx = inv * inv * sp.x0 + 2 * inv * u * sp.mx + u * u * sp.x1;
        const by = inv * inv * sp.y0 + 2 * inv * u * sp.my + u * u * sp.y1;
        const col = pal[(i + (isAnimated ? Math.floor(tSec * 1.4 + sp.hash * 8) : 0)) % pal.length];
        const tw = 0.62 + 0.38 * Math.sin(tSec * 1.8 + i * 0.9 + sp.hash * 14);
        ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(bulbAlphaBase * alphaScale * tw).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(bx, by, sp.isParkCanopy ? 1.55 : 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    // Regular city street festoons
    if (ny.festoonRatio > 0.01) {
      for (let i = 0; i < this._festoonSpans.length; i++) {
        const sp = this._festoonSpans[i];
        if (sp.hash > ny.festoonRatio) continue;
        drawSpan(sp, 1.0);
      }
    }

    // Grand Central Park canopy tent (шатёр гирлянд) connecting tree top to surrounding real lamps
    if (ny.treeStage >= 0.72) {
      const canopyAlpha = clamp01((ny.treeStage - 0.72) / 0.25);
      for (let i = 0; i < this._parkCanopySpans.length; i++) {
        drawSpan(this._parkCanopySpans[i], canopyAlpha);
      }
    }
  }

  // ==========================================================================
  // 6. REAL URBAN & PARK PINE TREE LIGHTS
  // ==========================================================================

  static renderCityTreeLights(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number = 0,
    nowMs: number = Date.now()
  ) {
    const ny = getNewYearDecorState(world.calendar);
    if (ny.cityTreeRatio <= 0.01) return;

    this.ensureCache(world);
    const tSec = nowMs * 0.0024;
    const bulbBase = Math.max(0.28, ny.lightsOnFactor * (0.40 + 0.60 * nightAlpha));

    for (let i = 0; i < this._decoratedPines.length; i++) {
      const pine = this._decoratedPines[i];
      if (pine.hash > ny.cityTreeRatio) continue;
      if (pine.x < minX - 40 || pine.x > maxX + 40 || pine.y < minY - 40 || pine.y > maxY + 40) continue;

      const pal = BULB_PALETTES[pine.paletteKey];
      const count = Math.max(6, Math.min(14, Math.floor(pine.radius * 0.55)));
      for (let bi = 0; bi < count; bi++) {
        const ang = bi * 2.39996 + pine.hash * 6.28;
        const dist = pine.radius * (0.28 + ((bi * 0.37) % 0.62));
        const lx = pine.x + Math.cos(ang) * dist;
        const ly = pine.y + Math.sin(ang) * dist;
        const col = pal[bi % pal.length];
        const tw = 0.58 + 0.42 * Math.sin(tSec * 2.0 + bi * 1.1 + pine.hash * 11);
        ctx.fillStyle = `rgba(${col[0]}, ${col[1]}, ${col[2]}, ${(bulbBase * tw).toFixed(2)})`;
        ctx.beginPath();
        ctx.arc(lx, ly, 1.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // ==========================================================================
  // 7. NIGHT LIGHTMAP CUTOUTS (WARM/COLORED ILLUMINATION ON SNOWY GROUND)
  // ==========================================================================

  static renderLightmapCutouts(
    lCtx: CanvasRenderingContext2D,
    cCtx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number,
    fogFactor: number,
    drawCutout: (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, peak: number) => void,
    drawColor: (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rgb: Rgb, peak: number) => void
  ) {
    if (nightAlpha < 0.14) return;
    const ny = getNewYearDecorState(world.calendar);
    if (ny.phase === 'none' || ny.lightsOnFactor <= 0.15) return;

    this.ensureCache(world);
    const strength = ny.lightsOnFactor * Math.min(1, nightAlpha * 1.15);

    // Grand Central Park New Year tree & light canopy warm radiance pool
    if (ny.treeStage >= 0.45) {
      const treeBoost = clamp01((ny.treeStage - 0.45) / 0.45);
      for (let i = 0; i < this._parkPlazas.length; i++) {
        const plaza = this._parkPlazas[i];
        if (plaza.cx < minX - 240 || plaza.cx > maxX + 240 || plaza.cy < minY - 240 || plaza.cy > maxY + 240) continue;
        const rad = 185 * fogFactor * (0.65 + 0.35 * treeBoost);
        drawCutout(lCtx, plaza.cx, plaza.cy, rad, 0.72 * strength * treeBoost);
        drawColor(cCtx, plaza.cx, plaza.cy, rad, [255, 206, 108], 0.42 * strength * treeBoost);
      }
    }

    // Soft pools under overhead street festoons
    if (ny.festoonRatio > 0.05) {
      for (let i = 0; i < this._festoonSpans.length; i++) {
        const sp = this._festoonSpans[i];
        if (sp.hash > ny.festoonRatio) continue;
        if (sp.maxX < minX - 90 || sp.minX > maxX + 90 || sp.maxY < minY - 90 || sp.minY > maxY + 90) continue;
        const pal = BULB_PALETTES[sp.paletteKey];
        const rgb = pal[i % pal.length];
        const rad = Math.min(92, 46 + sp.length * 0.25) * fogFactor;
        drawCutout(lCtx, sp.mx, sp.my, rad, 0.24 * strength);
        drawColor(cCtx, sp.mx, sp.my, rad, rgb, 0.16 * strength);
      }
    }
  }

  // ==========================================================================
  // 8. ADDITIVE NIGHT GLOW & NEW YEAR'S EVE FIREWORKS (САЛЮТЫ)
  // ==========================================================================

  static renderAdditiveGlow(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    visibleBuildings: Building[],
    camX: number,
    camY: number,
    camAngle: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number,
    fogFactor: number,
    player?: Player | null,
    fadeAlphas?: ReadonlyMap<string, number>,
    nowMs: number = Date.now()
  ) {
    const ny = getNewYearDecorState(world.calendar);
    if (ny.phase === 'none') return;

    this.ensureCache(world);
    const tSec = nowMs * 0.0025;
    const isAnimated = ny.phase === 'peak_eve' || ny.phase === 'new_year_night' || ny.phase === 'new_year_holidays';

    if (nightAlpha >= 0.14 && ny.lightsOnFactor > 0.1) {
      const glowScale = ny.lightsOnFactor * Math.min(1, nightAlpha * 1.15);

      const drawBulbHalo = (x: number, y: number, r: number, rgb: Rgb, peak: number) => {
        if (peak <= 0.01) return;
        const g = ctx.createRadialGradient(x, y, 0.3, x, y, r);
        g.addColorStop(0.0, `rgba(255, 255, 240, ${(peak * 0.92).toFixed(3)})`);
        g.addColorStop(0.35, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(peak * 0.52).toFixed(3)})`);
        g.addColorStop(1.0, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      };

      // A. Building garland halos (matching 3D roof projection)
      if (ny.buildingGarlandRatio > 0.01) {
        for (let bi = 0; bi < visibleBuildings.length; bi++) {
          const bld = visibleBuildings[bi];
          if (player && (
            (player.isInsideBuilding && player.insideBuildingId === bld.id) ||
            isPointInBuildingFootprint(bld, player.x, player.y, 4)
          )) continue;

          const profile = this.getDecorProfile(bld);
          if (!profile.eligible || profile.priority > ny.buildingGarlandRatio) continue;
          if (bld.x + bld.width < minX - 120 || bld.x > maxX + 120 || bld.y + bld.height < minY - 120 || bld.y > maxY + 120) continue;

          const proj = computeBuilding3DProjection(bld, camX, camY, camAngle);
          const edges = this.collectProjectedRoofEdges(bld, proj);
          const fade = fadeAlphas?.get(bld.id) ?? 1;
          const bHash = hashStr(bld.id || 'bld');
          const pal = BULB_PALETTES[profile.paletteKey];
          const step = profile.isLandmark ? 24 : 34;

          for (let ei = 0; ei < edges.length; ei++) {
            const e = edges[ei];
            if (!profile.isLandmark && profile.isResidential && ei >= 2 && bHash > 0.55) continue;
            const count = Math.max(2, Math.floor(e.len / step));
            for (let i = 0; i <= count; i++) {
              const u = i / count;
              const bx = e.x0 + (e.x1 - e.x0) * u;
              const by = e.y0 + (e.y1 - e.y0) * u;
              const colIdx = isAnimated
                ? Math.floor(i + tSec * (profile.isLandmark ? 2.4 : 0.7) + bHash * 10) % pal.length
                : (i + ei) % pal.length;
              const rgb = pal[(colIdx + pal.length) % pal.length];
              const tw = 0.65 + 0.35 * Math.sin(tSec * 1.9 + i * 0.8 + bHash * 19);
              drawBulbHalo(bx, by, (profile.isLandmark ? 11 : 7.5) * fogFactor, rgb, (profile.isLandmark ? 0.32 : 0.22) * glowScale * tw * fade);
            }
          }
        }
      }

      // B. Overhead festoons & park canopy additive sparkle
      const renderSpanGlow = (sp: FestoonSpan, alphaScale: number) => {
        if (sp.maxX < minX - 20 || sp.minX > maxX + 20 || sp.maxY < minY - 20 || sp.minY > maxY + 20) return;
        const pal = BULB_PALETTES[sp.paletteKey];
        const steps = Math.max(4, Math.min(10, Math.floor(sp.length / 24)));
        for (let i = 1; i < steps; i++) {
          const u = i / steps;
          const inv = 1 - u;
          const bx = inv * inv * sp.x0 + 2 * inv * u * sp.mx + u * u * sp.x1;
          const by = inv * inv * sp.y0 + 2 * inv * u * sp.my + u * u * sp.y1;
          const rgb = pal[(i + (isAnimated ? Math.floor(tSec * 1.4 + sp.hash * 8) : 0)) % pal.length];
          const tw = 0.58 + 0.42 * Math.sin(tSec * 2.1 + i * 1.1 + sp.hash * 14);
          drawBulbHalo(bx, by, 9.0 * fogFactor, rgb, 0.24 * glowScale * alphaScale * tw);
        }
      };

      if (ny.festoonRatio > 0.01) {
        for (let i = 0; i < this._festoonSpans.length; i++) {
          const sp = this._festoonSpans[i];
          if (sp.hash > ny.festoonRatio) continue;
          renderSpanGlow(sp, 1.0);
        }
      }

      if (ny.treeStage >= 0.72) {
        const canopyAlpha = clamp01((ny.treeStage - 0.72) / 0.25);
        for (let i = 0; i < this._parkCanopySpans.length; i++) {
          renderSpanGlow(this._parkCanopySpans[i], canopyAlpha);
        }
      }

      // C. Grand New Year tree star topper & radiant crown bloom
      if (ny.treeStage >= 0.78) {
        for (let i = 0; i < this._parkPlazas.length; i++) {
          const plaza = this._parkPlazas[i];
          if (plaza.cx < minX - 180 || plaza.cx > maxX + 180 || plaza.cy < minY - 180 || plaza.cy > maxY + 180) continue;
          const proj = computeBuilding3DProjection(plaza.bld, camX, camY, camAngle);
          const apexOffset = (proj.scale - 1) * 2.1 * 0.35;
          const tx = plaza.cx + (plaza.cx - proj.vx) * apexOffset;
          const ty = plaza.cy + (plaza.cy - proj.vy) * apexOffset;
          const starPulse = 0.86 + 0.14 * Math.sin(nowMs * 0.005);
          drawBulbHalo(tx, ty, 38 * fogFactor * starPulse, [255, 224, 102], 0.56 * glowScale * starPulse);
          drawBulbHalo(plaza.cx, plaza.cy, 62 * fogFactor, [255, 196, 86], 0.26 * glowScale);
        }
      }
    }

    // D. New Year's Eve Fireworks (Салют над городом 31 декабря 20:00 — 1 января 04:00)
    if (ny.fireworksActive && ny.fireworksIntensity > 0) {
      this.renderNewYearFireworks(ctx, camX, camY, minX, minY, maxX, maxY, ny.fireworksIntensity, fogFactor, nowMs);
    }
  }

  private static renderNewYearFireworks(
    ctx: CanvasRenderingContext2D,
    camX: number,
    camY: number,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    intensity: number,
    fogFactor: number,
    nowMs: number
  ) {
    // Deterministic continuous bursts anchored near Central Park plaza & player sky viewport
    const t = nowMs * 0.001;
    const cycleSec = intensity > 0.8 ? 2.4 : 4.8;
    const burstCount = intensity > 0.8 ? 4 : 2;

    const fwPalettes: readonly (readonly Rgb[])[] = [
      [[255, 224, 102], [255, 168, 52]],
      [[255, 86, 86], [255, 226, 150]],
      [[102, 210, 255], [235, 248, 255]],
      [[96, 232, 148], [255, 228, 120]],
      [[220, 130, 255], [255, 214, 112]]
    ];

    // Anchor cluster around Central Park if nearby, otherwise around visible camera sky
    const anchorX = this._parkPlazas.length > 0 && Math.hypot(camX - this._parkPlazas[0].cx, camY - this._parkPlazas[0].cy) < 1200
      ? this._parkPlazas[0].cx
      : camX;
    const anchorY = this._parkPlazas.length > 0 && Math.hypot(camX - this._parkPlazas[0].cx, camY - this._parkPlazas[0].cy) < 1200
      ? this._parkPlazas[0].cy
      : camY;

    for (let slot = 0; slot < burstCount; slot++) {
      const slotOffset = (slot * cycleSec) / burstCount;
      const localT = t + slotOffset;
      const epoch = Math.floor(localT / cycleSec);
      const age = (localT % cycleSec) / cycleSec; // 0..1

      const seed = epoch * 31 + slot * 97;
      const ox = anchorX + (hashInt(seed * 7) - 0.5) * 560;
      const oy = anchorY + (hashInt(seed * 13) - 0.5) * 420;
      if (ox < minX - 180 || ox > maxX + 180 || oy < minY - 180 || oy > maxY + 180) continue;

      const pal = fwPalettes[Math.floor(hashInt(seed * 19) * fwPalettes.length) % fwPalettes.length];

      if (age < 0.22) {
        // Ascending rocket trail
        const rise = age / 0.22;
        const rx = ox;
        const ry = oy + (1 - rise) * 90;
        const g = ctx.createRadialGradient(rx, ry, 0.4, rx, ry, 8);
        g.addColorStop(0, 'rgba(255, 248, 220, 0.92)');
        g.addColorStop(1, 'rgba(255, 190, 80, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(rx, ry, 8, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Blooming radial burst + falling ember sparks
        const bAge = (age - 0.22) / 0.78;
        const fade = Math.pow(1 - bAge, 1.55);
        const expand = 1 - Math.pow(1 - bAge, 2.4);
        const maxR = (78 + hashInt(seed * 23) * 52) * fogFactor;

        // Ambient sky illumination flash right at pop
        if (bAge < 0.35) {
          const flash = (1 - bAge / 0.35) * 0.26 * intensity;
          const fg = ctx.createRadialGradient(ox, oy, 2, ox, oy, maxR * 1.45);
          fg.addColorStop(0, `rgba(255, 250, 230, ${flash.toFixed(3)})`);
          fg.addColorStop(0.45, `rgba(${pal[0][0]}, ${pal[0][1]}, ${pal[0][2]}, ${(flash * 0.5).toFixed(3)})`);
          fg.addColorStop(1, 'rgba(0, 0, 0, 0)');
          ctx.fillStyle = fg;
          ctx.beginPath();
          ctx.arc(ox, oy, maxR * 1.45, 0, Math.PI * 2);
          ctx.fill();
        }

        const rays = 24;
        for (let r = 0; r < rays; r++) {
          const ang = (r / rays) * Math.PI * 2 + (hashInt(seed + r * 5) - 0.5) * 0.14;
          const spd = 0.76 + hashInt(seed * 3 + r * 11) * 0.38;
          const dist = maxR * expand * spd;
          const droop = bAge * bAge * 28;
          const px = ox + Math.cos(ang) * dist;
          const py = oy + Math.sin(ang) * dist + droop;
          const rgb = pal[r % pal.length];

          // Spark tail
          const tDist = Math.max(0, dist - 12 * (1 - bAge * 0.5));
          const tDroop = Math.max(0, (bAge - 0.06) * (bAge - 0.06) * 28);
          const tx = ox + Math.cos(ang) * tDist;
          const ty = oy + Math.sin(ang) * tDist + tDroop;

          ctx.strokeStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(fade * 0.85).toFixed(3)})`;
          ctx.lineWidth = 1.6 * (1 - bAge * 0.45);
          ctx.beginPath();
          ctx.moveTo(tx, ty);
          ctx.lineTo(px, py);
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 255, 245, ${(fade * 0.92).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(px, py, Math.max(0.8, 2.2 * (1 - bAge * 0.55)), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}
