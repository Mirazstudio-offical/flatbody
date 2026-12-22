/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  CompositeDishAttributes,
  CompositeDishComponentEntry,
  CompositeDishMode,
  InventoryItem,
} from './types';
import {
  blendHexColors,
  clampNumber,
  describeColorHexRu,
  getItemWeightGrams,
  isItemRawAnimal,
  resolveFoodChemistryProfile,
} from './culinaryProfiles';

export const COMPOSITE_MODE_NAMES_RU: Record<CompositeDishMode, string> = {
  salad: 'Салат',
  soup: 'Суп с гущей',
  bowl_ragout: 'Боул / рагу / гарнир с добавками',
  sandwich_burger: 'Сэндвич / бургер',
  roll: 'Ролл / шаурма / скрутка',
  layered_bake_cake: 'Многослойное блюдо / торт',
};

function inferRole(item: InventoryItem): CompositeDishComponentEntry['role'] {
  const prof = resolveFoodChemistryProfile(item);
  const id = (item.originalCatalogId || item.itemId || '').toLowerCase();
  const nm = (item.nameRu || '').toLowerCase();

  if (
    prof.categoryClass === 'bread' ||
    (item.doughAttributes && (item.doughAttributes.shape === 'flatbread' || item.doughAttributes.shape === 'bun' || item.doughAttributes.shape === 'sheet' || item.doughAttributes.shape === 'square_sheet'))
  ) {
    return 'wrap_bread';
  }
  if (prof.categoryClass === 'grain' || prof.categoryClass === 'pasta' || prof.categoryClass === 'legume') {
    return 'base';
  }
  if (item.fluidStorage) {
    const lid = item.fluidStorage.liquidId || '';
    if (lid === 'broth' || lid === 'water') return 'broth';
    if (lid === 'sauce' || lid === 'oil_culinary' || lid === 'vinegar' || lid === 'dairy_fermented' || lid === 'juice') {
      return 'sauce_dressing';
    }
  }
  if (item.culinaryMassAttributes) {
    const mc = item.culinaryMassAttributes.massClass;
    if (mc === 'cream' || mc === 'foam') return 'sweet_cream';
    if (mc === 'emulsion') return 'sauce_dressing';
    if (mc === 'mince') return 'protein';
    if (mc === 'puree' || mc === 'paste') return nm.includes('шокол') || item.culinaryMassAttributes.sugarPct > 18 ? 'sweet_cream' : 'base';
  }
  if (prof.categoryClass === 'meat' || prof.categoryClass === 'fish' || prof.categoryClass === 'seafood' || prof.categoryClass === 'egg') {
    return 'protein';
  }
  if (prof.categoryClass === 'cheese' || prof.categoryClass === 'fat') {
    return 'fat_cheese';
  }
  if (prof.categoryClass === 'chocolate' || prof.categoryClass === 'sweetener' || (prof.categoryClass === 'berry' && nm.includes('варень'))) {
    return 'sweet_cream';
  }
  if (prof.categoryClass === 'spice' || prof.categoryClass === 'herb') {
    return 'seasoning';
  }
  if (id.includes('mayo') || id.includes('ketchup') || id.includes('sauce') || nm.includes('соус') || nm.includes('сметан')) {
    return 'sauce_dressing';
  }
  return 'vegetable';
}

function classifyCompositeMode(
  components: CompositeDishComponentEntry[],
  liquidGrams: number,
  solidGrams: number,
  explicitMode?: CompositeDishMode
): CompositeDishMode {
  if (explicitMode) return explicitMode;
  const total = Math.max(1, liquidGrams + solidGrams);
  const brothG = components.filter((c) => c.role === 'broth').reduce((s, c) => s + c.grams, 0);
  const breadCount = components.filter((c) => c.role === 'wrap_bread').length;
  const hasWrap = components.some((c) => {
    const nm = c.nameRu.toLowerCase();
    return nm.includes('лаваш') || nm.includes('тортиль') || nm.includes('лепёш') || nm.includes('блин') || nm.includes('нори');
  });
  const sweetCreamG = components.filter((c) => c.role === 'sweet_cream').reduce((s, c) => s + c.grams, 0);
  const hasBase = components.some((c) => c.role === 'base');
  const hasProtein = components.some((c) => c.role === 'protein');

  if (brothG / total >= 0.38) return 'soup';
  if (breadCount >= 1 && sweetCreamG / total >= 0.25) return 'layered_bake_cake';
  if (hasWrap && components.length >= 3 && breadCount === 1) return 'roll';
  if (breadCount >= 1 && (hasProtein || components.some((c) => c.role === 'fat_cheese'))) return 'sandwich_burger';
  if (components.some((c) => c.role === 'base' && c.nameRu.toLowerCase().includes('лазань')) || (breadCount >= 2 && components.some((c) => c.role === 'sauce_dressing' || c.role === 'fat_cheese'))) {
    return 'layered_bake_cake';
  }
  if (hasBase && (hasProtein || components.some((c) => c.role === 'sauce_dressing'))) return 'bowl_ragout';
  return 'salad';
}

function buildCompositeTitleRu(
  mode: CompositeDishMode,
  components: CompositeDishComponentEntry[],
  hasBurnt: boolean
): string {
  const highlights = components
    .filter((c) => c.role !== 'broth' && c.role !== 'seasoning')
    .slice(0, 3)
    .map((c) => c.nameRu.replace(/\s*\([^)]*\)\s*$/g, '').trim().toLowerCase());
  const shortDesc = highlights.length > 0 ? ` (${highlights.join(', ')})` : '';
  const burntPrefix = hasBurnt ? 'Подгорелый ' : '';

  if (mode === 'sandwich_burger') {
    const hasPatty = components.some((c) => c.nameRu.toLowerCase().includes('котлет'));
    const baseName = hasPatty ? 'Бургер' : 'Сэндвич / бутерброд';
    return `${burntPrefix}${baseName}${shortDesc}`;
  }
  if (mode === 'roll') {
    const hasRiceFish =
      components.some((c) => c.nameRu.toLowerCase().includes('рис')) &&
      components.some((c) => c.role === 'protein');
    const baseName = hasRiceFish ? 'Ролл' : 'Шаурма / скрутка';
    return `${burntPrefix}${baseName}${shortDesc}`;
  }
  if (mode === 'layered_bake_cake') {
    const isSweet = components.some((c) => c.role === 'sweet_cream');
    const baseName = isSweet ? 'Слоёный торт' : 'Запеканка / лазанья';
    return `${burntPrefix}${baseName}${shortDesc}`;
  }
  if (mode === 'soup') {
    return `${burntPrefix}Суп${shortDesc}`;
  }
  if (mode === 'bowl_ragout') {
    const hasRice = components.some((c) => c.nameRu.toLowerCase().includes('рис'));
    const hasPasta = components.some((c) => c.nameRu.toLowerCase().includes('паст') || c.nameRu.toLowerCase().includes('макарон') || c.nameRu.toLowerCase().includes('спагет') || c.nameRu.toLowerCase().includes('лапш'));
    const baseName = hasPasta ? 'Паста с добавками' : hasRice ? 'Боул с рисом' : 'Рагу / гарнир';
    return `${burntPrefix}${baseName}${shortDesc}`;
  }
  return `${burntPrefix}Салат${shortDesc}`;
}

export function synthesizeCompositeDishAttributes(
  items: InventoryItem[],
  options?: {
    explicitMode?: CompositeDishMode;
    servedInContainerId?: string;
    servedInNameRu?: string;
    existingDish?: CompositeDishAttributes;
  }
): { attrs: CompositeDishAttributes; avgTemperatureC: number } {
  const components: CompositeDishComponentEntry[] = [];
  let totalGrams = 0;
  let liquidGrams = 0;
  let solidGrams = 0;
  let waterG = 0;
  let proteinG = 0;
  let fatG = 0;
  let carbG = 0;
  let sugarG = 0;
  let saltG = 0;
  let acidG = 0;
  let tempWeightedSum = 0;
  let hasRawAnimal = false;
  let hasBurntComponent = false;
  const tagSet = new Set<string>();
  const colorInputs: Array<{ hex: string; weight: number }> = [];

  if (options?.existingDish) {
    const ex = options.existingDish;
    const exG = Math.max(1, ex.totalWeightGrams);
    totalGrams += exG;
    liquidGrams += ex.liquidGrams;
    solidGrams += ex.solidGrams;
    waterG += (ex.moisturePct / 100) * exG;
    proteinG += (ex.proteinPct / 100) * exG;
    fatG += (ex.fatPct / 100) * exG;
    carbG += (ex.carbPct / 100) * exG;
    sugarG += (ex.sugarPct / 100) * exG;
    saltG += (ex.saltPct / 100) * exG;
    acidG += (ex.acidPct / 100) * exG;
    if (ex.hasRawAnimal) hasRawAnimal = true;
    if (ex.hasBurntComponent) hasBurntComponent = true;
    colorInputs.push({ hex: ex.color, weight: exG });
    for (const t of ex.flavorTags) tagSet.add(t);
    for (const c of ex.components) components.push({ ...c });
    tempWeightedSum += (ex.isHeated ? 65 : ex.isChilled ? 6 : 22) * exG;
  }

  let layerIdx = components.length;
  for (const item of items) {
    if (!item) continue;
    const isFluidOnly = Boolean(item.fluidStorage && (!item.contents || item.contents.length === 0));
    const g = isFluidOnly
      ? Math.max(1, Math.round(item.fluidStorage!.currentMl))
      : Math.max(1, Math.round(getItemWeightGrams(item)));
    if (g <= 0) continue;

    const prof = resolveFoodChemistryProfile(item);
    const role = inferRole(item);
    const rawFlag = isItemRawAnimal(item);
    const burntFlag = item.attributes?.state === 'burnt' || (item.charLevel || 0) >= 0.55;
    const itemTemp = item.temperature ?? 21;

    totalGrams += g;
    if (isFluidOnly) liquidGrams += g;
    else solidGrams += g;

    waterG += (prof.waterPct / 100) * g;
    proteinG += (prof.proteinPct / 100) * g;
    fatG += (prof.fatPct / 100) * g;
    carbG += ((prof.starchPct + prof.fiberPct * 0.2) / 100) * g;
    sugarG += (prof.sugarPct / 100) * g;
    saltG += (prof.saltPct / 100) * g;
    acidG += (prof.acidPct / 100) * g;
    tempWeightedSum += itemTemp * g;

    if (rawFlag) hasRawAnimal = true;
    if (burntFlag) hasBurntComponent = true;
    for (const t of prof.flavorTags) tagSet.add(t);
    colorInputs.push({ hex: prof.colorHex, weight: g });

    components.push({
      itemId: item.itemId,
      nameRu: item.nameRu.replace(/\s*\([^)]*\)\s*$/g, '').trim() || item.nameRu,
      grams: g,
      colorHex: prof.colorHex,
      isLiquid: isFluidOnly,
      isRawAnimal: rawFlag,
      isBurnt: burntFlag,
      role,
      layerIndex: layerIdx++,
      temperatureC: Math.round(itemTemp),
    });
  }

  const safeG = Math.max(1, totalGrams);
  const avgTemperatureC = Math.round((tempWeightedSum / safeG) * 10) / 10;
  const mode = classifyCompositeMode(components, liquidGrams, solidGrams, options?.explicitMode);
  const uniqueRoles = new Set(components.map((c) => c.role));

  // Realistic flavor & macro harmony score
  let harmony = 50;
  if (uniqueRoles.size >= 3) harmony += 18;
  if (tagSet.has('salty') || saltG / safeG >= 0.004) harmony += 8;
  if (tagSet.has('aromatic') || tagSet.has('herbal') || tagSet.has('garlicky')) harmony += 10;
  if (tagSet.has('sour') && fatG / safeG >= 0.08) harmony += 8; // acid cuts fat!
  if (hasBurntComponent) harmony -= 28;
  if (saltG / safeG > 0.04) harmony -= 18; // overly salty
  harmony = Math.round(clampNumber(harmony, 10, 100));

  const color = blendHexColors(colorInputs);
  const titleRu = buildCompositeTitleRu(mode, components, hasBurntComponent);
  const isHeated = avgTemperatureC >= 45;
  const isChilled = avgTemperatureC <= 10;
  const cookState: CompositeDishAttributes['cookState'] = hasBurntComponent
    ? 'burnt'
    : isHeated
    ? 'heated'
    : isChilled
    ? 'chilled'
    : 'fresh';
  const cookStateRu =
    cookState === 'burnt'
      ? 'С подгорелыми компонентами'
      : cookState === 'heated'
      ? 'Горячее'
      : cookState === 'chilled'
      ? 'Охлаждённое'
      : 'Свежее';

  const notesRu: string[] = [];
  if (hasRawAnimal) notesRu.push('Содержит сырые продукты животного происхождения');
  if (harmony >= 80) notesRu.push('Сбалансированный вкус и сочетание текстур');
  if (components.some((c) => c.role === 'sauce_dressing')) notesRu.push('С заправкой / соусом');

  return {
    attrs: {
      mode,
      modeRu: COMPOSITE_MODE_NAMES_RU[mode],
      titleRu,
      color,
      colorNameRu: describeColorHexRu(color),
      totalWeightGrams: Math.round(safeG),
      liquidGrams: Math.round(liquidGrams),
      solidGrams: Math.round(solidGrams),
      layerCount: components.length,
      servedInContainerId: options?.servedInContainerId ?? options?.existingDish?.servedInContainerId,
      servedInNameRu: options?.servedInNameRu ?? options?.existingDish?.servedInNameRu,
      harmonyScore: harmony,
      moisturePct: Math.round(clampNumber((waterG / safeG) * 100, 0, 98) * 10) / 10,
      fatPct: Math.round(clampNumber((fatG / safeG) * 100, 0, 95) * 10) / 10,
      proteinPct: Math.round(clampNumber((proteinG / safeG) * 100, 0, 80) * 10) / 10,
      carbPct: Math.round(clampNumber((carbG / safeG) * 100, 0, 90) * 10) / 10,
      sugarPct: Math.round(clampNumber((sugarG / safeG) * 100, 0, 90) * 10) / 10,
      saltPct: Math.round(clampNumber((saltG / safeG) * 100, 0, 30) * 10) / 10,
      acidPct: Math.round(clampNumber((acidG / safeG) * 100, 0, 20) * 10) / 10,
      hasRawAnimal,
      hasBurntComponent,
      isChilled,
      isHeated,
      cookState,
      cookStateRu,
      components: components.sort((a, b) => (a.layerIndex ?? 0) - (b.layerIndex ?? 0)),
      flavorTags: Array.from(tagSet),
      notesRu,
    },
    avgTemperatureC,
  };
}

export function buildCompositeDishDescriptionRu(attrs: CompositeDishAttributes): string {
  const layers = attrs.components
    .slice(0, 8)
    .map((c) => `${c.nameRu} (~${c.grams} г)`)
    .join(', ');
  const parts = [
    `${attrs.modeRu} · ${attrs.cookStateRu} · Слоёв/частей: ${attrs.layerCount}`,
    `Масса: ${attrs.totalWeightGrams} г | Баланс вкуса: ${attrs.harmonyScore}/100`,
    `Б: ${Math.round(attrs.proteinPct)}% | Ж: ${Math.round(attrs.fatPct)}% | У: ${Math.round(attrs.carbPct + attrs.sugarPct)}% | Влага: ${Math.round(attrs.moisturePct)}%`,
  ];
  if (layers) parts.push(`Состав: ${layers}`);
  if (attrs.notesRu && attrs.notesRu.length > 0) parts.push(attrs.notesRu.join('; '));
  return parts.join('. ');
}

export function applyCompositeDishAttributesToItem(
  item: InventoryItem,
  attrs: CompositeDishAttributes,
  temperatureC?: number
): void {
  item.itemId = 'composite_dish';
  item.category = 'food';
  item.usable = true;
  item.compositeDishAttributes = attrs;
  item.nameRu = attrs.titleRu;
  item.name = `Composite ${attrs.mode}`;
  item.descriptionRu = buildCompositeDishDescriptionRu(attrs);
  item.weight = Math.max(0.05, Math.round((attrs.totalWeightGrams / 1000) * 1000) / 1000);
  item.volume = Math.max(0.05, Math.round((attrs.totalWeightGrams / 900) * 1000) / 1000);
  if (temperatureC !== undefined) {
    item.temperature = temperatureC;
    item.surfaceTemperature = temperatureC;
  }

  const portionSize = attrs.mode === 'soup' ? 240 : attrs.mode === 'salad' ? 180 : 190;
  const portions = clampNumber(Math.round(attrs.totalWeightGrams / portionSize), 1, 12);
  item.maxPortions = portions;
  item.portions = item.portions !== undefined ? clampNumber(item.portions, 1, portions) : portions;

  const kcal = Math.round(
    (attrs.proteinPct * 4 + attrs.fatPct * 9 + (attrs.carbPct + attrs.sugarPct) * 4) *
      (attrs.totalWeightGrams / 100)
  );
  const harmonyMult = 0.8 + (attrs.harmonyScore / 100) * 0.45;
  item.effects = {
    hunger: Math.round(clampNumber((kcal / 25) * harmonyMult, 6, 95)),
    thirst: Math.round(clampNumber((attrs.liquidGrams / 18) + (attrs.moisturePct - 50) * 0.25, -4, 48)),
    health: attrs.hasRawAnimal ? -5 : attrs.hasBurntComponent ? -3 : attrs.harmonyScore >= 75 ? 4 : 1,
    energy: attrs.harmonyScore >= 75 ? 6 : 2,
  };
  item.fullnessPerBite = Math.max(2, Math.round((item.effects.hunger || 8) / Math.max(1, portions)));
  item.nutrients = {
    calories: kcal,
    proteins: Math.round((attrs.proteinPct * attrs.totalWeightGrams) / 100),
    fats: Math.round((attrs.fatPct * attrs.totalWeightGrams) / 100),
    carbs: Math.round(((attrs.carbPct + attrs.sugarPct) * attrs.totalWeightGrams) / 100),
    sugars: Math.round((attrs.sugarPct * attrs.totalWeightGrams) / 100),
    salt: Math.round((attrs.saltPct * attrs.totalWeightGrams) / 100),
    water: Math.round((attrs.moisturePct * attrs.totalWeightGrams) / 100),
  };
  item.attributes = {
    ...(item.attributes || {}),
    varietyRu: attrs.modeRu,
    state: attrs.hasBurntComponent ? 'burnt' : attrs.cookState === 'baked' ? 'baked' : 'cooked',
    stateNameRu: attrs.cookStateRu,
    preparationMethod: 'Собрано вручную из готовых компонентов',
    ingredients: attrs.components.map((c) => c.nameRu),
  };
}

/**
 * Slices a composite dish (cake, lasagna, sandwich, pizza-like bake) proportionally by fraction.
 */
export function sliceCompositeDish(
  dish: CompositeDishAttributes,
  fraction: number
): { slice: CompositeDishAttributes; remainder: CompositeDishAttributes } {
  const f = clampNumber(fraction, 0.12, 0.88);
  const scale = (k: number): CompositeDishAttributes => {
    const comps = dish.components.map((c) => ({
      ...c,
      grams: Math.max(1, Math.round(c.grams * k)),
    }));
    const tot = comps.reduce((s, c) => s + c.grams, 0);
    return {
      ...dish,
      totalWeightGrams: tot,
      liquidGrams: Math.round(dish.liquidGrams * k),
      solidGrams: Math.round(dish.solidGrams * k),
      components: comps,
    };
  };
  return { slice: scale(f), remainder: scale(1 - f) };
}
