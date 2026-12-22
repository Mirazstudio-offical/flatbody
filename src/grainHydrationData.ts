/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  GrainHydrationContainerState,
  GrainTextureStage,
  HydratedGrainAttributes,
  HydratedGrainKind,
  InventoryItem,
} from './types';
import {
  blendHexColors,
  clampNumber,
  describeColorHexRu,
  detectGrainKindFromIdOrName,
} from './culinaryProfiles';

export interface GrainCookingSpec {
  grainNameRu: string;
  targetAbsorptionRatio: number; // ml liquid absorbed per 1 g dry grain
  minTempC: number;              // minimum temp to hydrate actively
  hydrateRatePerSec: number;     // % hydration per second at boiling
  gelatinizeRatePerSec: number;  // % starch softening per second at boiling
  baseStickiness: number;        // 0..100
  retainsExcessWater: boolean;   // pasta is strained, rice/buckwheat absorb liquid fully
  defaultColor: string;
}

export const GRAIN_COOKING_SPECS: Record<HydratedGrainKind, GrainCookingSpec> = {
  rice:       { grainNameRu: 'Рис',           targetAbsorptionRatio: 1.9, minTempC: 80, hydrateRatePerSec: 3.4, gelatinizeRatePerSec: 3.0, baseStickiness: 52, retainsExcessWater: false, defaultColor: '#f8fafc' },
  buckwheat:  { grainNameRu: 'Гречка',        targetAbsorptionRatio: 2.0, minTempC: 75, hydrateRatePerSec: 4.0, gelatinizeRatePerSec: 3.6, baseStickiness: 22, retainsExcessWater: false, defaultColor: '#8d6e53' },
  oats:       { grainNameRu: 'Овсянка',       targetAbsorptionRatio: 2.1, minTempC: 68, hydrateRatePerSec: 5.5, gelatinizeRatePerSec: 5.2, baseStickiness: 76, retainsExcessWater: false, defaultColor: '#e7d5b5' },
  barley:     { grainNameRu: 'Перловка',      targetAbsorptionRatio: 2.6, minTempC: 85, hydrateRatePerSec: 2.1, gelatinizeRatePerSec: 1.9, baseStickiness: 38, retainsExcessWater: false, defaultColor: '#d6c3a5' },
  bulgur:     { grainNameRu: 'Булгур',        targetAbsorptionRatio: 1.7, minTempC: 72, hydrateRatePerSec: 4.4, gelatinizeRatePerSec: 4.0, baseStickiness: 18, retainsExcessWater: false, defaultColor: '#d4a373' },
  couscous:   { grainNameRu: 'Кускус',        targetAbsorptionRatio: 1.25,minTempC: 65, hydrateRatePerSec: 6.8, gelatinizeRatePerSec: 6.2, baseStickiness: 14, retainsExcessWater: false, defaultColor: '#eab676' },
  corn_grits: { grainNameRu: 'Кукурузная крупа', targetAbsorptionRatio: 2.8, minTempC: 82, hydrateRatePerSec: 3.0, gelatinizeRatePerSec: 2.7, baseStickiness: 68, retainsExcessWater: false, defaultColor: '#facc15' },
  quinoa:     { grainNameRu: 'Киноа',         targetAbsorptionRatio: 1.9, minTempC: 82, hydrateRatePerSec: 3.6, gelatinizeRatePerSec: 3.4, baseStickiness: 24, retainsExcessWater: false, defaultColor: '#e5d3b3' },
  semolina:   { grainNameRu: 'Манная крупа',  targetAbsorptionRatio: 3.2, minTempC: 72, hydrateRatePerSec: 7.2, gelatinizeRatePerSec: 6.8, baseStickiness: 82, retainsExcessWater: false, defaultColor: '#fef3c7' },
  millet:     { grainNameRu: 'Пшено',         targetAbsorptionRatio: 2.2, minTempC: 80, hydrateRatePerSec: 3.4, gelatinizeRatePerSec: 3.0, baseStickiness: 32, retainsExcessWater: false, defaultColor: '#fde047' },
  wheat:      { grainNameRu: 'Пшеница',       targetAbsorptionRatio: 2.5, minTempC: 85, hydrateRatePerSec: 2.0, gelatinizeRatePerSec: 1.8, baseStickiness: 30, retainsExcessWater: false, defaultColor: '#c9a66b' },
  rye:        { grainNameRu: 'Рожь',          targetAbsorptionRatio: 2.5, minTempC: 85, hydrateRatePerSec: 2.0, gelatinizeRatePerSec: 1.8, baseStickiness: 35, retainsExcessWater: false, defaultColor: '#9c7a54' },
  pasta:      { grainNameRu: 'Макароны / паста', targetAbsorptionRatio: 1.15, minTempC: 88, hydrateRatePerSec: 4.5, gelatinizeRatePerSec: 4.2, baseStickiness: 36, retainsExcessWater: true, defaultColor: '#fde68a' },
  peas:       { grainNameRu: 'Горох',         targetAbsorptionRatio: 2.6, minTempC: 86, hydrateRatePerSec: 2.0, gelatinizeRatePerSec: 1.8, baseStickiness: 48, retainsExcessWater: false, defaultColor: '#facc15' },
  beans:      { grainNameRu: 'Фасоль',        targetAbsorptionRatio: 2.7, minTempC: 88, hydrateRatePerSec: 1.7, gelatinizeRatePerSec: 1.5, baseStickiness: 40, retainsExcessWater: false, defaultColor: '#7f1d1d' },
  lentils:    { grainNameRu: 'Чечевица',      targetAbsorptionRatio: 2.2, minTempC: 82, hydrateRatePerSec: 3.2, gelatinizeRatePerSec: 2.9, baseStickiness: 44, retainsExcessWater: false, defaultColor: '#c2410c' },
  chickpeas:  { grainNameRu: 'Нут',           targetAbsorptionRatio: 2.6, minTempC: 88, hydrateRatePerSec: 1.7, gelatinizeRatePerSec: 1.5, baseStickiness: 36, retainsExcessWater: false, defaultColor: '#d6b47c' },
  mung_beans: { grainNameRu: 'Маш',           targetAbsorptionRatio: 2.3, minTempC: 84, hydrateRatePerSec: 2.6, gelatinizeRatePerSec: 2.3, baseStickiness: 34, retainsExcessWater: false, defaultColor: '#65a30d' },
};

export const GRAIN_TEXTURE_NAMES_RU: Record<GrainTextureStage, string> = {
  raw: 'Сухое / сырое',
  soaking: 'Набухает',
  al_dente: 'Аль денте',
  cooked: 'Готовое рассыпчатое',
  soft_porridge: 'Разваренное / каша',
  scorched: 'Подгорелое',
};

const LIQUID_RU_FALLBACK: Record<string, string> = {
  water: 'воде',
  broth: 'бульоне',
  milk: 'молоке',
  wine: 'вине',
  sauce: 'соусе',
  juice: 'соке',
  dairy_fermented: 'кисломолочной среде',
};

export function resolveTextureStage(
  hydrationPct: number,
  starchGelatinization: number,
  scorchedLevel: number
): GrainTextureStage {
  if (scorchedLevel >= 0.45) return 'scorched';
  const eff = Math.min(hydrationPct, starchGelatinization * 1.15 + 10);
  if (eff < 28) return 'raw';
  if (eff < 60) return 'soaking';
  if (eff < 80) return 'al_dente';
  if (eff < 95) return 'cooked';
  return 'soft_porridge';
}

/**
 * Inspects a hybrid container's fluidStorage (components + liquidId) to initialize or advance
 * physical hydration/absorption/cooking for grains, pasta, and legumes.
 *
 * Mass conservation: absorbed ml is subtracted from liquid component volume!
 */
export function tickContainerGrainHydration(
  container: InventoryItem,
  dtSeconds: number
): boolean {
  const fs = container.fluidStorage;
  if (!fs || dtSeconds <= 0) return false;

  const components = fs.components || [];
  const temp = container.temperature ?? 20;

  // Detect dry grain component if not already initialized
  let state: GrainHydrationContainerState | undefined = fs.grainHydration;
  if (!state) {
    let grainComp: { liquidId: string; ml: number; labelRu?: string; color?: string } | undefined;
    let grainKind: HydratedGrainKind | null = null;
    for (const c of components) {
      const k = detectGrainKindFromIdOrName(c.liquidId, c.labelRu || '');
      if (k && c.ml >= 20) {
        grainComp = c;
        grainKind = k;
        break;
      }
    }
    if (!grainComp || !grainKind) return false;

    const spec = GRAIN_COOKING_SPECS[grainKind];
    const isArborio = (grainComp.labelRu || '').toLowerCase().includes('арборио');
    const isBasmati = (grainComp.labelRu || '').toLowerCase().includes('басмати');
    const ratio = isArborio ? 2.4 : isBasmati ? 1.7 : spec.targetAbsorptionRatio;

    state = {
      grainKind,
      grainNameRu: grainComp.labelRu || spec.grainNameRu,
      dryGrams: Math.round(grainComp.ml * 0.78), // ~0.78 g/ml bulk density for dry grains/pasta
      targetAbsorptionRatio: ratio,
      absorbedLiquidMl: 0,
      absorbedLiquidId: 'water',
      absorbedLiquidRu: 'воде',
      hydrationPct: 0,
      starchGelatinization: 0,
      scorchedLevel: 0,
      color: grainComp.color || spec.defaultColor,
      seasoningNotesRu: [],
      fatPct: 1.5,
      saltPct: 0.1,
      sugarPct: 0.5,
    };
    fs.grainHydration = state;
  }

  const spec = GRAIN_COOKING_SPECS[state.grainKind];
  const culinaryLiquidIds = new Set([
    'water', 'broth', 'milk', 'wine', 'beer', 'sauce', 'juice', 'dairy_fermented', 'kvas',
  ]);
  const liquidComps = components.filter((c) => culinaryLiquidIds.has(c.liquidId) && c.ml > 0.5);
  const availLiquidMl = liquidComps.reduce((s, c) => s + c.ml, 0);
  const isDominantCulinaryLiquid =
    liquidComps.length === 0 && fs.liquidId && culinaryLiquidIds.has(fs.liquidId);

  const effectiveAvailMl =
    availLiquidMl > 0
      ? availLiquidMl
      : isDominantCulinaryLiquid
      ? Math.max(0, fs.currentMl - state.dryGrams * 0.5)
      : 0;

  let changed = false;

  // Determine active cooking liquid properties
  if (liquidComps.length > 0) {
    const dom = liquidComps.reduce((a, b) => (a.ml >= b.ml ? a : b));
    state.absorbedLiquidId = dom.liquidId;
    state.absorbedLiquidRu = LIQUID_RU_FALLBACK[dom.liquidId] || dom.labelRu || 'жидкости';
    if (dom.color) state.lastLiquidColor = dom.color;
    if (dom.liquidId === 'broth' && !state.seasoningNotesRu.includes('на бульоне')) {
      state.seasoningNotesRu.push('на бульоне');
      state.saltPct = Math.max(state.saltPct, 0.8);
      state.fatPct = Math.max(state.fatPct, 2.5);
    } else if (dom.liquidId === 'milk' && !state.seasoningNotesRu.includes('на молоке')) {
      state.seasoningNotesRu.push('на молоке');
      state.fatPct = Math.max(state.fatPct, 3.2);
      state.sugarPct = Math.max(state.sugarPct, 3.5);
    } else if (dom.liquidId === 'wine' && !state.seasoningNotesRu.includes('с вином')) {
      state.seasoningNotesRu.push('с вином');
    } else if (dom.liquidId === 'sauce' && !state.seasoningNotesRu.includes('в соусе')) {
      state.seasoningNotesRu.push('в соусе');
    }
  }

  // Pick up oil/fat, salt, sugar from sibling components
  for (const c of components) {
    if (c.ml <= 0.5) continue;
    if ((c.liquidId === 'oil_culinary' || c.liquidId === 'rendered_fat') && !state.seasoningNotesRu.includes('с маслом')) {
      state.seasoningNotesRu.push('с маслом');
      state.fatPct = clampNumber(state.fatPct + 4.5, 0, 35);
    }
    if (c.liquidId === 'salt' && !state.seasoningNotesRu.includes('подсолено')) {
      state.seasoningNotesRu.push('подсолено');
      state.saltPct = clampNumber(state.saltPct + 0.9, 0, 12);
    }
    if ((c.liquidId === 'sugar' || c.liquidId === 'honey') && !state.seasoningNotesRu.includes('сладкое')) {
      state.seasoningNotesRu.push('сладкое');
      state.sugarPct = clampNumber(state.sugarPct + 5.0, 0, 40);
    }
  }

  // Hydration & absorption physics
  const targetMl = state.dryGrams * state.targetAbsorptionRatio;
  if (effectiveAvailMl > 1 && temp >= spec.minTempC - 22) {
    const tempFactor =
      temp >= spec.minTempC
        ? clampNumber((temp - (spec.minTempC - 18)) / 22, 0.4, 1.35)
        : 0.15; // slow cold soaking

    // Pasta stops absorbing excess water around 100% hydration; porridges/grains can absorb up to 120%
    const maxHydrationPct = spec.retainsExcessWater ? 100 : 122;
    if (state.hydrationPct < maxHydrationPct) {
      const hydStep = Math.min(maxHydrationPct - state.hydrationPct, spec.hydrateRatePerSec * tempFactor * dtSeconds);
      const wantMl = (hydStep / 100) * targetMl;
      const takeMl = Math.min(wantMl, effectiveAvailMl * 0.92);
      if (takeMl > 0.05) {
        const actualHydStep = (takeMl / Math.max(1, targetMl)) * 100;
        state.hydrationPct = Math.round(clampNumber(state.hydrationPct + actualHydStep, 0, maxHydrationPct) * 10) / 10;
        state.absorbedLiquidMl = Math.round((state.absorbedLiquidMl + takeMl) * 10) / 10;

        // Subtract absorbed liquid from fluidStorage (conservation of mass!)
        let remToSubtract = takeMl;
        for (const lc of liquidComps) {
          if (remToSubtract <= 0) break;
          const d = Math.min(lc.ml, remToSubtract);
          lc.ml = Math.max(0, lc.ml - d);
          remToSubtract -= d;
        }
        fs.currentMl = Math.max(0, Math.round((fs.currentMl - takeMl) * 10) / 10);
        if (state.lastLiquidColor) {
          state.color = blendHexColors([
            { hex: state.color, weight: 0.9 },
            { hex: state.lastLiquidColor, weight: 0.1 },
          ]);
        }
        changed = true;
      }
    }

    // Starch gelatinization requires real heat (>= spec.minTempC - 6)
    if (temp >= spec.minTempC - 6 && state.starchGelatinization < 100) {
      const gelStep = spec.gelatinizeRatePerSec * tempFactor * dtSeconds;
      state.starchGelatinization = Math.round(clampNumber(state.starchGelatinization + gelStep, 0, 100) * 10) / 10;
      changed = true;
    }
  } else if (effectiveAvailMl <= 1 && temp >= 115 && state.hydrationPct < 82) {
    // Realistic dry scorching when liquid runs out before grain finishes cooking!
    const scorchRate = ((temp - 108) / 50) * 0.04 * dtSeconds;
    state.scorchedLevel = clampNumber(Number((state.scorchedLevel + scorchRate).toFixed(3)), 0, 1);
    changed = true;
  }

  // Update container display attributes once meaningfully hydrated
  if (changed && state.hydrationPct >= 30) {
    const stage = resolveTextureStage(state.hydrationPct, state.starchGelatinization, state.scorchedLevel);
    const stageRu = GRAIN_TEXTURE_NAMES_RU[stage];
    const isPorridge = stage === 'soft_porridge' && (state.grainKind === 'oats' || state.grainKind === 'semolina' || state.grainKind === 'rice' || state.grainKind === 'buckwheat' || state.grainKind === 'corn_grits' || state.grainKind === 'millet');
    const dishTitle = isPorridge
      ? `Каша (${state.grainNameRu.toLowerCase()} на ${state.absorbedLiquidRu})`
      : `${state.grainNameRu} · ${stageRu.toLowerCase()} (на ${state.absorbedLiquidRu})`;

    fs.attributes = {
      ...(fs.attributes || {}),
      varietyRu: dishTitle,
      customColor: state.color,
      preparationMethod: `Варка/гидратация: ${Math.round(state.hydrationPct)}%`,
    };
  }

  return changed;
}

export function buildHydratedGrainAttributesFromState(
  state: GrainHydrationContainerState
): HydratedGrainAttributes {
  const spec = GRAIN_COOKING_SPECS[state.grainKind];
  const stage = resolveTextureStage(state.hydrationPct, state.starchGelatinization, state.scorchedLevel);
  const stickiness = Math.round(
    clampNumber(
      spec.baseStickiness * (state.hydrationPct / 90) +
        (state.hydrationPct > 95 ? 18 : 0) -
        state.fatPct * 0.9,
      0,
      100
    )
  );
  const totalWeightGrams = Math.max(15, Math.round(state.dryGrams + state.absorbedLiquidMl));
  return {
    grainKind: state.grainKind,
    grainNameRu: state.grainNameRu,
    dryGrams: state.dryGrams,
    absorbedLiquidMl: Math.round(state.absorbedLiquidMl),
    absorbedLiquidId: state.absorbedLiquidId,
    absorbedLiquidRu: state.absorbedLiquidRu,
    totalWeightGrams,
    hydrationPct: Math.round(state.hydrationPct),
    starchGelatinization: Math.round(state.starchGelatinization),
    stickiness,
    textureStage: stage,
    textureStageRu: GRAIN_TEXTURE_NAMES_RU[stage],
    color: state.color,
    colorNameRu: describeColorHexRu(state.color),
    fatPct: Math.round(state.fatPct * 10) / 10,
    saltPct: Math.round(state.saltPct * 10) / 10,
    sugarPct: Math.round(state.sugarPct * 10) / 10,
    seasoningNotesRu: [...state.seasoningNotesRu],
  };
}

export function buildHydratedGrainDisplayNameRu(attrs: HydratedGrainAttributes): string {
  const lowName = attrs.grainNameRu.toLowerCase();
  if (attrs.textureStage === 'scorched') return `Подгорелый гарнир (${lowName})`;
  if (attrs.textureStage === 'soft_porridge' && attrs.grainKind !== 'pasta' && attrs.grainKind !== 'beans' && attrs.grainKind !== 'chickpeas') {
    return `Каша (${lowName} на ${attrs.absorbedLiquidRu})`;
  }
  if (attrs.absorbedLiquidId === 'broth' && attrs.grainKind === 'rice' && attrs.fatPct >= 4) {
    return `Плов / рис на бульоне`;
  }
  if (attrs.absorbedLiquidId === 'wine' && attrs.grainKind === 'rice' && attrs.stickiness >= 48) {
    return `Ризотто на вине и бульоне`;
  }
  if (attrs.absorbedLiquidId === 'sauce' && attrs.grainKind === 'pasta') {
    return `Паста в соусе (${attrs.textureStageRu.toLowerCase()})`;
  }
  return `${attrs.grainNameRu} (${attrs.textureStageRu.toLowerCase()}, на ${attrs.absorbedLiquidRu})`;
}

export function buildHydratedGrainDescriptionRu(attrs: HydratedGrainAttributes): string {
  const parts = [
    `${attrs.grainNameRu} · ${attrs.textureStageRu}`,
    `Масса: ${attrs.totalWeightGrams} г (сух. ${attrs.dryGrams} г + впитал ${attrs.absorbedLiquidMl} мл на ${attrs.absorbedLiquidRu})`,
    `Гидратация: ${attrs.hydrationPct}% | Крахмал: ${attrs.starchGelatinization}% | Клейкость: ${attrs.stickiness}%`,
  ];
  if (attrs.seasoningNotesRu.length > 0) parts.push(`Вкус: ${attrs.seasoningNotesRu.join(', ')}`);
  return parts.join('. ');
}

export function applyHydratedGrainAttributesToItem(
  item: InventoryItem,
  attrs: HydratedGrainAttributes
): void {
  item.itemId = 'cooked_grain';
  item.category = 'food';
  item.usable = true;
  item.hydratedGrainAttributes = attrs;
  item.nameRu = buildHydratedGrainDisplayNameRu(attrs);
  item.name = `Cooked ${attrs.grainKind}`;
  item.descriptionRu = buildHydratedGrainDescriptionRu(attrs);
  item.weight = Math.max(0.02, Math.round((attrs.totalWeightGrams / 1000) * 1000) / 1000);
  item.volume = Math.max(0.02, Math.round((attrs.totalWeightGrams / 920) * 1000) / 1000);
  const portions = clampNumber(Math.round(attrs.totalWeightGrams / 140), 1, 10);
  item.maxPortions = portions;
  item.portions = item.portions !== undefined ? clampNumber(item.portions, 1, portions) : portions;

  const isEdible = attrs.textureStage === 'al_dente' || attrs.textureStage === 'cooked' || attrs.textureStage === 'soft_porridge';
  const kcal = Math.round(attrs.dryGrams * 3.5 + (attrs.fatPct * attrs.totalWeightGrams * 9) / 100 + (attrs.sugarPct * attrs.totalWeightGrams * 4) / 100);
  item.effects = {
    hunger: Math.round(clampNumber((kcal / 24) * (isEdible ? 1.0 : 0.45), 4, 85)),
    thirst: Math.round(clampNumber(attrs.absorbedLiquidMl / 22, 0, 22)),
    health: isEdible ? 2 : -4,
  };
  item.fullnessPerBite = Math.max(1, Math.round((item.effects.hunger || 4) / Math.max(1, portions)));
  item.attributes = {
    ...(item.attributes || {}),
    varietyRu: attrs.grainNameRu,
    state: attrs.textureStage === 'scorched' ? 'burnt' : isEdible ? 'boiled' : 'raw',
    stateNameRu: attrs.textureStageRu,
    preparationMethod: `Сварено на ${attrs.absorbedLiquidRu}`,
  };
}
