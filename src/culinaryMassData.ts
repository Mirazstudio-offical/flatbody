/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  CulinaryMassAttributes,
  CulinaryMassClass,
  CulinaryMassCookState,
  CulinaryMassGrind,
  CulinaryMassIngredientEntry,
  CulinaryMassShape,
  InventoryItem,
} from './types';
import {
  blendHexColors,
  clampNumber,
  describeColorHexRu,
  getItemWeightGrams,
  resolveFoodChemistryProfile,
} from './culinaryProfiles';

export const MASS_CLASS_NAMES_RU: Record<CulinaryMassClass, string> = {
  mince: 'Фарш / мясная масса',
  puree: 'Пюре / овощная масса',
  paste: 'Паста / намазка',
  egg_mix: 'Яичная смесь',
  emulsion: 'Эмульсия / соус',
  cream: 'Крем / взбитая масса',
  foam: 'Пена / безе',
};

export const MASS_GRIND_NAMES_RU: Record<CulinaryMassGrind, string> = {
  coarse: 'Крупный помол',
  medium: 'Средний помол',
  fine: 'Мелкий помол',
  silky: 'Однородная гладкая масса',
};

export const MASS_SHAPE_NAMES_RU: Record<CulinaryMassShape, string> = {
  lump: 'Комок / порция',
  patty: 'Котлета / биточек',
  meatball: 'Фрикаделька / тефтеля',
  sausage_link: 'Колбаска / купат',
  quenelle: 'Клёцка / кнель',
  layer_spread: 'Слой / намазка',
  sheet_omelette: 'Омлет / пласт',
  scramble: 'Крошка / скрэмбл',
};

export const MASS_COOK_STATE_NAMES_RU: Record<CulinaryMassCookState, string> = {
  raw: 'Сырой',
  steamed: 'На пару',
  boiled: 'Варёный',
  fried: 'Жареный',
  deep_fried: 'Во фритюре',
  baked: 'Запечённый',
  grilled: 'На гриле',
  smoked: 'Копчёный',
  dried: 'Вяленый / сушёный',
  set: 'Схватившийся',
  split: 'Расслоившийся',
  burnt: 'Подгорелый',
};

/** 4x4 (and 2x2) shaping map matching the dough system mental model */
export const GRID_SLOT_MASS_SHAPES: Record<number, CulinaryMassShape> = {
  0: 'lump',
  1: 'patty',
  2: 'meatball',
  3: 'sausage_link',
  4: 'layer_spread',
  5: 'sheet_omelette',
  6: 'quenelle',
  7: 'scramble',
};

export function synthesizeCulinaryMassAttributes(
  sourceItems: Array<{ item: InventoryItem; grams?: number }>,
  options?: {
    grind?: CulinaryMassGrind;
    shape?: CulinaryMassShape;
    aerationPct?: number;
    emulsionStability?: number;
    cookState?: CulinaryMassCookState;
    baseMass?: CulinaryMassAttributes;
    whippedPass?: boolean;
    knifePass?: boolean;
  }
): CulinaryMassAttributes {
  const entries: CulinaryMassIngredientEntry[] = [];
  let totalGrams = 0;
  let waterG = 0;
  let proteinG = 0;
  let fatG = 0;
  let starchG = 0;
  let sugarG = 0;
  let saltG = 0;
  let acidG = 0;
  let animalG = 0;
  let eggG = 0;
  let dairyG = 0;
  let plantG = 0;
  let binderScoreSum = 0;
  let emulsifierScoreSum = 0;
  let hasRawAnimal = false;
  const tagSet = new Set<string>();
  const colorInputs: Array<{ hex: string; weight: number }> = [];
  let fleckColor: string | undefined;

  // Carry over existing base mass proportions if merging/refining
  if (options?.baseMass) {
    const b = options.baseMass;
    const bw = Math.max(1, b.weightGrams);
    totalGrams += bw;
    waterG += (b.moisturePct / 100) * bw;
    proteinG += (b.proteinPct / 100) * bw;
    fatG += (b.fatPct / 100) * bw;
    starchG += (b.starchPct / 100) * bw;
    sugarG += (b.sugarPct / 100) * bw;
    saltG += (b.saltPct / 100) * bw;
    acidG += (b.acidPct / 100) * bw;
    if (b.massClass === 'mince') animalG += bw * 0.7;
    else if (b.massClass === 'egg_mix' || b.massClass === 'foam') eggG += bw * 0.7;
    else if (b.massClass === 'cream') dairyG += bw * 0.7;
    else if (b.massClass === 'puree' || b.massClass === 'paste') plantG += bw * 0.7;
    binderScoreSum += (b.bindingScore / 100) * bw;
    emulsifierScoreSum += (b.emulsionStability / 100) * bw * 0.5;
    if (b.hasRawAnimal && b.cookState === 'raw') hasRawAnimal = true;
    colorInputs.push({ hex: b.color, weight: bw });
    if (b.fleckColor) fleckColor = b.fleckColor;
    for (const t of b.flavorTags) tagSet.add(t);
    for (const ing of b.ingredients) {
      entries.push({ ...ing });
    }
  }

  for (const s of sourceItems) {
    if (!s.item) continue;
    const g = Math.max(1, Math.round(s.grams ?? getItemWeightGrams(s.item)));
    const prof = resolveFoodChemistryProfile(s.item);
    totalGrams += g;
    waterG += (prof.waterPct / 100) * g;
    proteinG += (prof.proteinPct / 100) * g;
    fatG += (prof.fatPct / 100) * g;
    starchG += (prof.starchPct / 100) * g;
    sugarG += (prof.sugarPct / 100) * g;
    saltG += (prof.saltPct / 100) * g;
    acidG += (prof.acidPct / 100) * g;

    if (prof.categoryClass === 'meat' || prof.categoryClass === 'fish' || prof.categoryClass === 'seafood') {
      animalG += g;
    } else if (prof.categoryClass === 'egg') {
      eggG += g;
    } else if (prof.categoryClass === 'dairy' || prof.categoryClass === 'cheese') {
      dairyG += g;
    } else if (
      prof.categoryClass === 'produce' ||
      prof.categoryClass === 'mushroom' ||
      prof.categoryClass === 'berry' ||
      prof.categoryClass === 'legume' ||
      prof.categoryClass === 'nut'
    ) {
      plantG += g;
    }

    if (prof.isRawAnimal) hasRawAnimal = true;
    if (prof.isBinder || prof.categoryClass === 'egg' || prof.categoryClass === 'bread' || prof.categoryClass === 'flour') {
      binderScoreSum += g * (prof.categoryClass === 'egg' ? 1.4 : prof.categoryClass === 'flour' ? 1.2 : 0.85);
    }
    if (prof.emulsifierPct > 0) {
      emulsifierScoreSum += (prof.emulsifierPct / 100) * g * 2.2;
    }
    for (const t of prof.flavorTags) tagSet.add(t);

    const existing = entries.find((e) => e.itemId === s.item.itemId && e.nameRu === s.item.nameRu);
    if (existing) {
      existing.grams += g;
    } else {
      entries.push({
        itemId: s.item.itemId,
        nameRu: s.item.nameRu.replace(/\s*\([^)]*\)\s*$/g, '').trim() || s.item.nameRu,
        grams: g,
        colorHex: prof.colorHex,
        isRawAnimal: prof.isRawAnimal,
        flavorTags: [...prof.flavorTags],
      });
    }

    colorInputs.push({ hex: prof.colorHex, weight: g });
    if (prof.categoryClass === 'herb' || prof.categoryClass === 'spice') {
      fleckColor = prof.colorHex;
    }
  }

  const safeG = Math.max(1, totalGrams);
  const moisturePct = Math.round(clampNumber((waterG / safeG) * 100, 0, 98) * 10) / 10;
  const proteinPct = Math.round(clampNumber((proteinG / safeG) * 100, 0, 95) * 10) / 10;
  const fatPct = Math.round(clampNumber((fatG / safeG) * 100, 0, 99) * 10) / 10;
  const starchPct = Math.round(clampNumber((starchG / safeG) * 100, 0, 90) * 10) / 10;
  const sugarPct = Math.round(clampNumber((sugarG / safeG) * 100, 0, 95) * 10) / 10;
  const saltPct = Math.round(clampNumber((saltG / safeG) * 100, 0, 50) * 10) / 10;
  const acidPct = Math.round(clampNumber((acidG / safeG) * 100, 0, 30) * 10) / 10;

  let aerationPct = options?.aerationPct ?? options?.baseMass?.aerationPct ?? 8;
  if (options?.whippedPass) {
    const canWhip = eggG / safeG >= 0.25 || fatPct >= 20 || (options?.baseMass?.aerationPct ?? 0) >= 15;
    aerationPct = clampNumber(aerationPct + (canWhip ? 28 : 8), 0, 95);
  }

  let grind: CulinaryMassGrind = options?.grind ?? options?.baseMass?.grind ?? 'coarse';
  if (options?.knifePass || options?.whippedPass) {
    const order: CulinaryMassGrind[] = ['coarse', 'medium', 'fine', 'silky'];
    const idx = order.indexOf(grind);
    if (options.whippedPass && idx < 3) grind = 'silky';
    else if (options.knifePass && idx < 2) grind = order[idx + 1];
  }

  // Classify emergent mass strictly from composition & aeration
  let massClass: CulinaryMassClass = 'puree';
  const animalRatio = animalG / safeG;
  const eggRatio = eggG / safeG;
  const dairyRatio = dairyG / safeG;
  const oilEmulsionSignal = fatPct >= 22 && (emulsifierScoreSum / safeG >= 0.12 || eggRatio >= 0.08);

  if (aerationPct >= 62 && (eggRatio >= 0.3 || sugarPct >= 20)) {
    massClass = 'foam';
  } else if (animalRatio >= 0.35) {
    massClass = 'mince';
  } else if (oilEmulsionSignal && eggRatio < 0.4 && dairyRatio < 0.35) {
    massClass = 'emulsion';
  } else if (dairyRatio >= 0.32 && (fatPct >= 10 || sugarPct >= 8 || aerationPct >= 30)) {
    massClass = 'cream';
  } else if (eggRatio >= 0.4) {
    massClass = 'egg_mix';
  } else if (fatPct >= 20 || moisturePct <= 48 || plantG / safeG >= 0.5 && (tagSet.has('nutty') || tagSet.has('herbal'))) {
    massClass = 'paste';
  } else {
    massClass = 'puree';
  }

  // Salt extracts myosin protein in meat mince, dramatically improving binding
  const myosinSaltBonus = massClass === 'mince' ? clampNumber(saltPct * 18, 0, 26) : 0;
  const bindingScore = Math.round(
    clampNumber(
      (binderScoreSum / safeG) * 70 + myosinSaltBonus + starchPct * 1.1 + (massClass === 'mince' ? 28 : 0),
      0,
      100
    )
  );

  const emulsionStability = Math.round(
    clampNumber(
      (options?.emulsionStability ?? options?.baseMass?.emulsionStability ?? 0) +
        (emulsifierScoreSum / safeG) * 85 +
        starchPct * 2.2 +
        (options?.whippedPass ? 18 : 0) -
        Math.max(0, acidPct - 4) * 3,
      0,
      100
    )
  );

  const color = blendHexColors(colorInputs);
  const cookState: CulinaryMassCookState = options?.cookState ?? options?.baseMass?.cookState ?? 'raw';
  const defaultShape: CulinaryMassShape =
    options?.shape ??
    options?.baseMass?.shape ??
    (massClass === 'egg_mix'
      ? 'sheet_omelette'
      : massClass === 'cream' || massClass === 'emulsion' || massClass === 'paste' || massClass === 'puree'
      ? 'layer_spread'
      : 'lump');

  const notesRu: string[] = [];
  if (massClass === 'mince' && bindingScore < 35) notesRu.push('Слабая связка — при жарке может раскрошиться');
  if (massClass === 'emulsion' && starchPct < 2) notesRu.push('Не перегревайте выше 85°C — может расслоиться');
  if (aerationPct >= 50) notesRu.push('Воздушная взбитая текстура');
  if (saltPct >= 4) notesRu.push('Сильно солёная масса');
  if (sugarPct >= 25) notesRu.push('Сладкая десертная основа');

  return {
    massClass,
    massClassRu: MASS_CLASS_NAMES_RU[massClass],
    grind,
    grindRu: MASS_GRIND_NAMES_RU[grind],
    shape: defaultShape,
    shapeNameRu: MASS_SHAPE_NAMES_RU[defaultShape],
    color,
    colorNameRu: describeColorHexRu(color),
    fleckColor,
    weightGrams: Math.round(safeG),
    baseWeightGrams: Math.round(safeG),
    moisturePct,
    proteinPct,
    fatPct,
    starchPct,
    sugarPct,
    saltPct,
    acidPct,
    aerationPct: Math.round(aerationPct),
    emulsionStability,
    bindingScore,
    coagulationProgress: cookState === 'raw' ? 0 : 1,
    cookState,
    cookStateRu: MASS_COOK_STATE_NAMES_RU[cookState],
    hasRawAnimal,
    ingredients: entries.sort((a, b) => b.grams - a.grams),
    flavorTags: Array.from(tagSet),
    notesRu,
  };
}

export function buildDefaultCulinaryMassAttributes(): CulinaryMassAttributes {
  return {
    massClass: 'mince',
    massClassRu: MASS_CLASS_NAMES_RU.mince,
    grind: 'medium',
    grindRu: MASS_GRIND_NAMES_RU.medium,
    shape: 'lump',
    shapeNameRu: MASS_SHAPE_NAMES_RU.lump,
    color: '#b91c1c',
    colorNameRu: 'насыщенно-красный',
    weightGrams: 250,
    baseWeightGrams: 250,
    moisturePct: 68,
    proteinPct: 19,
    fatPct: 12,
    starchPct: 0,
    sugarPct: 0,
    saltPct: 0.4,
    acidPct: 0,
    aerationPct: 5,
    emulsionStability: 20,
    bindingScore: 42,
    coagulationProgress: 0,
    cookState: 'raw',
    cookStateRu: MASS_COOK_STATE_NAMES_RU.raw,
    hasRawAnimal: true,
    ingredients: [
      { itemId: 'minced_meat', nameRu: 'Фарш', grams: 250, colorHex: '#b91c1c', isRawAnimal: true },
    ],
    flavorTags: ['savory', 'umami'],
  };
}

export function buildCulinaryMassAttributesFromOverrides(
  overrides?: Partial<CulinaryMassAttributes>
): CulinaryMassAttributes {
  const base = buildDefaultCulinaryMassAttributes();
  if (!overrides) return base;
  const massClass = overrides.massClass ?? base.massClass;
  const grind = overrides.grind ?? base.grind;
  const shape = overrides.shape ?? base.shape;
  const cookState = overrides.cookState ?? base.cookState;
  const color = overrides.color ?? base.color;
  const weightGrams = Math.max(10, Math.round(overrides.weightGrams ?? base.weightGrams));
  return {
    ...base,
    ...overrides,
    massClass,
    massClassRu: overrides.massClassRu ?? MASS_CLASS_NAMES_RU[massClass],
    grind,
    grindRu: overrides.grindRu ?? MASS_GRIND_NAMES_RU[grind],
    shape,
    shapeNameRu: overrides.shapeNameRu ?? MASS_SHAPE_NAMES_RU[shape],
    cookState,
    cookStateRu: overrides.cookStateRu ?? MASS_COOK_STATE_NAMES_RU[cookState],
    color,
    colorNameRu: overrides.colorNameRu ?? describeColorHexRu(color),
    weightGrams,
    baseWeightGrams: overrides.baseWeightGrams ?? weightGrams,
    ingredients: overrides.ingredients ? overrides.ingredients.map((i) => ({ ...i })) : base.ingredients,
    flavorTags: overrides.flavorTags ? [...overrides.flavorTags] : base.flavorTags,
    notesRu: overrides.notesRu ? [...overrides.notesRu] : overrides.notesRu,
  };
}

export function buildCulinaryMassDisplayNameRu(attrs: CulinaryMassAttributes): string {
  const topNames = attrs.ingredients.slice(0, 2).map((i) => i.nameRu.toLowerCase()).join(', ');
  const suffix = topNames ? ` (${topNames})` : '';
  if (attrs.cookState === 'burnt') {
    return `Подгорелая ${attrs.shapeNameRu.toLowerCase()}${suffix}`;
  }
  if (attrs.isSplit || attrs.cookState === 'split') {
    return `Расслоившаяся ${attrs.massClassRu.toLowerCase()}${suffix}`;
  }
  if (attrs.massClass === 'mince') {
    if (attrs.cookState === 'raw') {
      return attrs.shape === 'lump' ? `Домашний фарш${suffix}` : `Сырая ${attrs.shapeNameRu.toLowerCase()}${suffix}`;
    }
    if (attrs.isCrumbled || attrs.shape === 'scramble') {
      return `Обжаренный фарш${suffix}`;
    }
    return `${attrs.cookStateRu} ${attrs.shapeNameRu.toLowerCase()}${suffix}`;
  }
  if (attrs.massClass === 'egg_mix') {
    if (attrs.cookState === 'raw') return `Взбитая яичная смесь${suffix}`;
    return attrs.shape === 'scramble' ? `Скрэмбл${suffix}` : `Омлет${suffix}`;
  }
  if (attrs.massClass === 'foam') {
    return attrs.cookState === 'baked' ? `Хрустящее безе / меренга${suffix}` : `Воздушная пена${suffix}`;
  }
  if (attrs.massClass === 'cream') {
    return attrs.aerationPct >= 35 ? `Взбитый крем${suffix}` : `Густой крем${suffix}`;
  }
  if (attrs.massClass === 'emulsion') {
    return attrs.cookState === 'raw' ? `Домашняя эмульсия / соус${suffix}` : `Тёплый соус${suffix}`;
  }
  if (attrs.massClass === 'paste') {
    return `Паста / намазка${suffix}`;
  }
  return attrs.cookState === 'raw' ? `Пюре${suffix}` : `Тёплое пюре${suffix}`;
}

export function buildCulinaryMassDescriptionRu(attrs: CulinaryMassAttributes): string {
  const ingList = attrs.ingredients
    .slice(0, 6)
    .map((i) => `${i.nameRu} (~${i.grams} г)`)
    .join(', ');
  const parts = [
    `${attrs.massClassRu} · ${attrs.shapeNameRu} · ${attrs.cookStateRu}`,
    `Масса: ${attrs.weightGrams} г | Влага: ${Math.round(attrs.moisturePct)}% | Жир: ${Math.round(attrs.fatPct)}% | Белок: ${Math.round(attrs.proteinPct)}%`,
    `Помол: ${attrs.grindRu} | Связка: ${attrs.bindingScore}/100 | Воздушность: ${attrs.aerationPct}%`,
  ];
  if (ingList) parts.push(`Состав: ${ingList}`);
  if (attrs.notesRu && attrs.notesRu.length > 0) parts.push(attrs.notesRu.join('; '));
  return parts.join('. ');
}

export function applyCulinaryMassAttributesToItem(
  item: InventoryItem,
  attrs: CulinaryMassAttributes
): void {
  item.itemId = 'culinary_mass';
  item.category = 'food';
  item.usable = true;
  item.culinaryMassAttributes = attrs;
  item.nameRu = buildCulinaryMassDisplayNameRu(attrs);
  item.name = `${attrs.massClass} (${attrs.shape})`;
  item.descriptionRu = buildCulinaryMassDescriptionRu(attrs);
  item.weight = Math.max(0.02, Math.round((attrs.weightGrams / 1000) * 1000) / 1000);
  item.volume = Math.max(0.02, Math.round(((attrs.weightGrams * (1 + attrs.aerationPct / 180)) / 1000) * 1000) / 1000);

  const portions = clampNumber(Math.round(attrs.weightGrams / 110), 1, 10);
  if (!item.maxPortions || item.portions === undefined) {
    item.maxPortions = portions;
    item.portions = portions;
  } else {
    item.maxPortions = Math.max(1, portions);
    item.portions = clampNumber(item.portions, 1, item.maxPortions);
  }

  const kcal = Math.round(
    (attrs.proteinPct * 4 + attrs.fatPct * 9 + (attrs.starchPct + attrs.sugarPct) * 4) *
      (attrs.weightGrams / 100)
  );
  const cookedBonus = attrs.cookState !== 'raw' && attrs.cookState !== 'burnt' && attrs.cookState !== 'split' ? 1.18 : 1.0;
  const burntPenalty = attrs.cookState === 'burnt' ? 0.65 : 1.0;
  item.effects = {
    hunger: Math.round(clampNumber((kcal / 26) * cookedBonus * burntPenalty, 4, 85)),
    thirst: Math.round(clampNumber((attrs.moisturePct - 55) * 0.25, -8, 18)),
    health: attrs.cookState === 'raw' && attrs.hasRawAnimal ? -6 : attrs.cookState === 'burnt' ? -3 : 2,
  };
  item.fullnessPerBite = Math.max(1, Math.round((item.effects.hunger || 4) / Math.max(1, item.maxPortions)));
  item.nutrients = {
    calories: kcal,
    proteins: Math.round((attrs.proteinPct * attrs.weightGrams) / 100),
    fats: Math.round((attrs.fatPct * attrs.weightGrams) / 100),
    carbs: Math.round(((attrs.starchPct + attrs.sugarPct) * attrs.weightGrams) / 100),
    sugars: Math.round((attrs.sugarPct * attrs.weightGrams) / 100),
    salt: Math.round((attrs.saltPct * attrs.weightGrams) / 100),
    water: Math.round((attrs.moisturePct * attrs.weightGrams) / 100),
  };
  item.attributes = {
    ...(item.attributes || {}),
    varietyRu: attrs.massClassRu,
    state:
      attrs.cookState === 'raw'
        ? 'raw'
        : attrs.cookState === 'burnt'
        ? 'burnt'
        : attrs.cookState === 'boiled'
        ? 'boiled'
        : attrs.cookState === 'baked'
        ? 'baked'
        : attrs.cookState === 'fried' || attrs.cookState === 'deep_fried'
        ? 'fried'
        : 'cooked',
    stateNameRu: attrs.cookStateRu,
    preparationMethod: attrs.cookState === 'raw' ? 'Измельчено / взбито вручную' : attrs.cookStateRu,
    ingredients: attrs.ingredients.map((i) => i.nameRu),
  };
}

/**
 * Physical thermal synchronization for culinary mass:
 * - Protein coagulation (62–72°C)
 * - Emulsion split above 85°C if not starch-stabilized
 * - Realistic moisture & weight loss during dry/oil cooking
 * - Low binding score causes patties/meatballs to crumble when fried
 */
export function syncCulinaryMassCookedState(
  item: InventoryItem,
  targetState: CulinaryMassCookState,
  tempC: number = 100,
  dtSeconds: number = 0
): boolean {
  const attrs = item.culinaryMassAttributes;
  if (!attrs) return false;
  let changed = false;

  // Emulsion split physics: boiling oil-egg emulsion without starch breaks apart!
  if (
    attrs.massClass === 'emulsion' &&
    tempC >= 85 &&
    attrs.starchPct < 2.5 &&
    !attrs.isSplit
  ) {
    attrs.emulsionStability = clampNumber(attrs.emulsionStability - Math.max(4, dtSeconds * 6), 0, 100);
    if (attrs.emulsionStability <= 20) {
      attrs.isSplit = true;
      attrs.cookState = 'split';
      attrs.cookStateRu = MASS_COOK_STATE_NAMES_RU.split;
      attrs.notesRu = [...(attrs.notesRu || []), 'Эмульсия перегрелась и расслоилась (выделилось масло)'];
      applyCulinaryMassAttributesToItem(item, attrs);
      return true;
    }
    changed = true;
  }

  // Coagulation & moisture loss during heating
  if (tempC >= 60 && attrs.coagulationProgress < 1) {
    const rate = dtSeconds > 0 ? Math.min(0.4, ((tempC - 56) / 40) * 0.08 * dtSeconds) : 0.45;
    attrs.coagulationProgress = clampNumber(Number((attrs.coagulationProgress + rate).toFixed(3)), 0, 1);
    changed = true;
  }

  if (dtSeconds > 0 && (targetState === 'fried' || targetState === 'baked' || targetState === 'grilled' || targetState === 'dried')) {
    const lossPerSec = targetState === 'dried' ? 0.008 : 0.004;
    const minMoisture = targetState === 'dried' ? 10 : attrs.massClass === 'foam' ? 4 : 38;
    if (attrs.moisturePct > minMoisture) {
      const lostPct = Math.min(attrs.moisturePct - minMoisture, lossPerSec * 100 * dtSeconds);
      const lostGrams = (lostPct / 100) * attrs.weightGrams;
      if (lostGrams >= 0.05) {
        attrs.moisturePct = Math.round((attrs.moisturePct - lostPct) * 10) / 10;
        attrs.weightGrams = Math.max(15, Math.round(attrs.weightGrams - lostGrams));
        changed = true;
      }
    }
  }

  if (attrs.cookState !== targetState && attrs.cookState !== 'burnt') {
    if (targetState === 'burnt' || attrs.cookState === 'raw' || (attrs.cookState === 'set' && targetState !== 'raw')) {
      attrs.cookState = targetState;
      attrs.cookStateRu = MASS_COOK_STATE_NAMES_RU[targetState];
      if (
        (targetState === 'fried' || targetState === 'grilled') &&
        attrs.massClass === 'mince' &&
        (attrs.shape === 'patty' || attrs.shape === 'meatball' || attrs.shape === 'sausage_link') &&
        attrs.bindingScore < 30
      ) {
        attrs.isCrumbled = true;
        attrs.shape = 'scramble';
        attrs.shapeNameRu = MASS_SHAPE_NAMES_RU.scramble;
        attrs.notesRu = [...(attrs.notesRu || []), 'Недостаточная связка: при жарке форма раскрошилась'];
      }
      if (targetState !== 'raw') {
        attrs.hasRawAnimal = false;
      }
      changed = true;
    }
  }

  if (changed) {
    applyCulinaryMassAttributesToItem(item, attrs);
  }
  return changed;
}
