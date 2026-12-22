/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { InventoryItem } from './types';
import { createItem } from './items';
import { getItemWeightGrams, resolveFoodChemistryProfile } from './culinaryProfiles';
import {
  GRID_SLOT_MASS_SHAPES,
  MASS_SHAPE_NAMES_RU,
  applyCulinaryMassAttributesToItem,
  synthesizeCulinaryMassAttributes,
} from './culinaryMassData';
import {
  applyHydratedGrainAttributesToItem,
  buildHydratedGrainAttributesFromState,
} from './grainHydrationData';
import {
  applyCompositeDishAttributesToItem,
  sliceCompositeDish,
  synthesizeCompositeDishAttributes,
} from './compositeDishData';

export interface UniversalCraftResult {
  isValid: boolean;
  kind: 'none' | 'craft_recipe';
  title: string;
  subtitle: string;
  actionLabel: string;
  previewOutputs: (InventoryItem | null)[];
  transferDetails: [];
  matchedRecipeId?: string;
}

function cloneItem(item: InventoryItem): InventoryItem {
  if (typeof structuredClone === 'function') return structuredClone(item);
  return JSON.parse(JSON.stringify(item)) as InventoryItem;
}

function isKnife(item: InventoryItem): boolean {
  const id = (item.itemId || '').toLowerCase();
  return id.includes('knife') || id === 'cleaver' || id === 'machete';
}

function isMixUtensil(item: InventoryItem): boolean {
  const id = (item.itemId || '').toLowerCase();
  const nm = (item.nameRu || '').toLowerCase();
  return id === 'spoon' || id === 'fork' || id.includes('whisk') || nm.includes('венчик') || nm.includes('ложк') || nm.includes('вилк');
}

function isServingVessel(item: InventoryItem): boolean {
  const id = (item.itemId || '').toLowerCase();
  return id === 'plate' || id === 'bowl' || id.startsWith('plate_') || id.startsWith('bowl_');
}

function isRollingPin(item: InventoryItem): boolean {
  return Boolean(item.rollingPinAttributes || (item.itemId || '').includes('rolling_pin'));
}

function isEdibleFood(item: InventoryItem): boolean {
  if (!item) return false;
  if (item.category === 'food') return true;
  if (item.fluidStorage && item.fluidStorage.currentMl > 5) {
    const lid = item.fluidStorage.liquidId || '';
    return ['water', 'broth', 'milk', 'dairy_fermented', 'oil_culinary', 'rendered_fat', 'sauce', 'vinegar', 'juice', 'puree', 'honey', 'syrup_sweet', 'jam', 'wine', 'beer', 'food_acid', 'salt', 'sugar', 'spice_dry', 'dry_mix'].includes(lid);
  }
  return false;
}

function isBreadOrWrap(item: InventoryItem): boolean {
  const p = resolveFoodChemistryProfile(item);
  if (p.categoryClass === 'bread') return true;
  if (item.doughAttributes && item.doughAttributes.cookState !== 'raw') {
    const sh = item.doughAttributes.shape;
    return sh === 'flatbread' || sh === 'bun' || sh === 'sheet' || sh === 'square_sheet' || sh === 'loaf';
  }
  return false;
}

function emptyOut(gridSize: number): (InventoryItem | null)[] {
  return Array.from({ length: gridSize }, () => null);
}

/**
 * Knife + Composite Dish -> proportional slices (cake, lasagna, burger, sandwich, roll).
 */
export function tryEvaluateCompositeDishKnifeSlice(
  inputs: (InventoryItem | null)[],
  gridSize: number
): UniversalCraftResult | null {
  const occupied: Array<{ slot: number; item: InventoryItem }> = [];
  for (let i = 0; i < gridSize; i++) {
    if (inputs[i]) occupied.push({ slot: i, item: inputs[i]! });
  }
  if (occupied.length !== 2) return null;
  const knifeEntry = occupied.find((e) => isKnife(e.item));
  const dishEntry = occupied.find((e) => Boolean(e.item.compositeDishAttributes));
  if (!knifeEntry || !dishEntry) return null;

  const dish = dishEntry.item.compositeDishAttributes!;
  if (dish.totalWeightGrams < 80) return null;

  const maxSlots = Math.max(1, gridSize === 4 ? 2 : 12);
  const rawFrac = dishEntry.slot === 0 ? 0.5 : Math.max(0.15, Math.min(0.85, 1 - dishEntry.slot / maxSlots));
  const { slice, remainder } = sliceCompositeDish(dish, rawFrac);

  const pieceA = createItem('composite_dish', 1);
  const pieceB = createItem('composite_dish', 1);
  applyCompositeDishAttributesToItem(pieceA, slice, dishEntry.item.temperature);
  applyCompositeDishAttributesToItem(pieceB, remainder, dishEntry.item.temperature);

  const outs = emptyOut(gridSize);
  outs[0] = cloneItem(knifeEntry.item);
  outs[1] = pieceA;
  if (gridSize > 2) outs[2] = pieceB;
  else outs[0] = pieceA;

  return {
    isValid: true,
    kind: 'craft_recipe',
    title: `Нарезка блюда: ${dish.modeRu}`,
    subtitle: `${pieceA.nameRu} (${slice.totalWeightGrams} г) и остаток (${remainder.totalWeightGrams} г).`,
    actionLabel: 'Нарезать на порции',
    previewOutputs: outs,
    transferDetails: [],
    matchedRecipeId: 'composite_slice',
  };
}

/**
 * Universal Culinary Mass system on the crafting grid:
 * 1) Raw mass alone in a slot -> shape into patty, meatball, sausage, omelette sheet, spread, quenelle, scramble.
 * 2) Raw mass + extra food items -> bind/blend into mass with real mass, binding, moisture, fat, salt, color.
 * 3) Spoon/fork/whisk + mass OR egg/cream/butter/cooked veg/mince -> whisk/emulsify/puree into culinary_mass.
 */
export function tryEvaluateCulinaryMassSystem(
  inputs: (InventoryItem | null)[],
  gridSize: number
): UniversalCraftResult | null {
  const occupied: Array<{ slot: number; item: InventoryItem }> = [];
  for (let i = 0; i < gridSize; i++) {
    if (inputs[i]) occupied.push({ slot: i, item: inputs[i]! });
  }
  if (occupied.length === 0) return null;
  if (occupied.some((e) => isKnife(e.item) || isRollingPin(e.item))) return null;

  const masses = occupied.filter((e) => Boolean(e.item.culinaryMassAttributes));
  const utensils = occupied.filter((e) => isMixUtensil(e.item));
  const others = occupied.filter((e) => !e.item.culinaryMassAttributes && !isMixUtensil(e.item));

  // 1. Single raw culinary mass placed in any slot -> shape it!
  if (masses.length === 1 && utensils.length === 0 && others.length === 0) {
    const entry = masses[0];
    const ma = entry.item.culinaryMassAttributes!;
    if (ma.cookState !== 'raw') return null;
    const nextShape = GRID_SLOT_MASS_SHAPES[entry.slot % 8] || 'lump';
    if (nextShape === ma.shape) return null;

    const updated = cloneItem(entry.item);
    const nextAttrs = {
      ...cloneItem(entry.item).culinaryMassAttributes!,
      shape: nextShape,
      shapeNameRu: MASS_SHAPE_NAMES_RU[nextShape],
    };
    applyCulinaryMassAttributesToItem(updated, nextAttrs);
    const outs = emptyOut(gridSize);
    outs[0] = updated;
    return {
      isValid: true,
      kind: 'craft_recipe',
      title: `Формовка: ${MASS_SHAPE_NAMES_RU[nextShape]}`,
      subtitle: `${updated.nameRu} (${nextAttrs.weightGrams} г, связка ${nextAttrs.bindingScore}/100).`,
      actionLabel: 'Сформовать',
      previewOutputs: outs,
      transferDetails: [],
      matchedRecipeId: 'culinary_mass_shape',
    };
  }

  // 2. Existing raw culinary mass + extra edible ingredients (and optional utensil)
  if (masses.length >= 1 && (others.length > 0 || utensils.length > 0)) {
    const baseMass = masses[0].item.culinaryMassAttributes!;
    if (baseMass.cookState !== 'raw') return null;
    if (others.some((o) => !isEdibleFood(o.item))) return null;

    // Combine base mass + any extra masses + edible additions
    const sourceItems: Array<{ item: InventoryItem; grams?: number }> = [];
    for (let i = 1; i < masses.length; i++) {
      sourceItems.push({ item: masses[i].item });
    }
    for (const o of others) {
      sourceItems.push({ item: o.item });
    }
    const nextAttrs = synthesizeCulinaryMassAttributes(sourceItems, {
      baseMass,
      whippedPass: utensils.length > 0,
    });
    const outItem = createItem('culinary_mass', 1);
    applyCulinaryMassAttributesToItem(outItem, nextAttrs);

    const outs = emptyOut(gridSize);
    let ptr = 0;
    outs[ptr++] = outItem;
    for (const u of utensils) {
      if (ptr < gridSize) outs[ptr++] = cloneItem(u.item);
    }
    return {
      isValid: true,
      kind: 'craft_recipe',
      title: utensils.length > 0 ? `Взбивание: ${nextAttrs.massClassRu}` : `Замес массы: ${nextAttrs.massClassRu}`,
      subtitle: `${outItem.nameRu} — ${nextAttrs.weightGrams} г, влага ${Math.round(nextAttrs.moisturePct)}%, воздушность ${nextAttrs.aerationPct}%.`,
      actionLabel: utensils.length > 0 ? 'Взбить / смешать' : 'Вмешать в массу',
      previewOutputs: outs,
      transferDetails: [],
      matchedRecipeId: 'culinary_mass_blend',
    };
  }

  // 3. Spoon/fork/whisk + raw foods without existing dough/mass (egg mix, cream, puree, mince blend, emulsion!)
  if (masses.length === 0 && utensils.length >= 1 && others.length >= 1) {
    if (others.some((o) => !isEdibleFood(o.item))) return null;
    // Do not hijack plain dry flour+water dough kneading
    const hasFlour = others.some((o) => resolveFoodChemistryProfile(o.item).categoryClass === 'flour');
    if (hasFlour) return null;
    // Require at least one whip/mash-friendly ingredient
    const hasMassBase = others.some((o) => {
      const p = resolveFoodChemistryProfile(o.item);
      return (
        p.categoryClass === 'egg' ||
        p.categoryClass === 'dairy' ||
        p.categoryClass === 'meat' ||
        p.categoryClass === 'fish' ||
        p.categoryClass === 'fat' ||
        p.categoryClass === 'nut' ||
        p.categoryClass === 'legume' ||
        (o.item.meatAttributes?.cutForm === 'minced') ||
        (o.item.produceAttributes && ((o.item.cookProgress || 0) >= 0.35 || o.item.produceAttributes.cutForm === 'crushed' || o.item.produceAttributes.cutForm === 'grated'))
      );
    });
    if (!hasMassBase) return null;

    const nextAttrs = synthesizeCulinaryMassAttributes(
      others.map((o) => ({ item: o.item })),
      { whippedPass: true }
    );
    const outItem = createItem('culinary_mass', 1);
    applyCulinaryMassAttributesToItem(outItem, nextAttrs);

    const outs = emptyOut(gridSize);
    outs[0] = outItem;
    let ptr = 1;
    for (const u of utensils) {
      if (ptr < gridSize) outs[ptr++] = cloneItem(u.item);
    }
    return {
      isValid: true,
      kind: 'craft_recipe',
      title: `Приготовлено: ${nextAttrs.massClassRu}`,
      subtitle: `${outItem.nameRu} (${nextAttrs.weightGrams} г, воздушность ${nextAttrs.aerationPct}%, связка ${nextAttrs.bindingScore}/100).`,
      actionLabel: 'Взбить / пюрировать',
      previewOutputs: outs,
      transferDetails: [],
      matchedRecipeId: 'culinary_mass_create',
    };
  }

  return null;
}

/**
 * Drains cooked/hydrated grain, pasta, or legumes from a hybrid container in an upper row
 * onto a plate/bowl/empty pot below, returning the physical cooked_grain item while conserving mass.
 */
export function tryEvaluateGrainDrain(
  inputs: (InventoryItem | null)[],
  gridSize: number
): UniversalCraftResult | null {
  const cols = gridSize === 4 ? 2 : 4;
  let potSlot = -1;
  let recvSlot = -1;

  for (let i = 0; i < gridSize; i++) {
    const it = inputs[i];
    if (!it) continue;
    const row = Math.floor(i / cols);
    if (
      it.fluidStorage?.grainHydration &&
      it.fluidStorage.grainHydration.hydrationPct >= 30 &&
      row < (gridSize === 4 ? 1 : 3)
    ) {
      potSlot = i;
    } else if (isServingVessel(it) && row > 0) {
      recvSlot = i;
    }
  }
  if (potSlot < 0 || recvSlot < 0) return null;

  const potClone = cloneItem(inputs[potSlot]!);
  const recvClone = cloneItem(inputs[recvSlot]!);
  const gh = potClone.fluidStorage!.grainHydration!;
  const grainAttrs = buildHydratedGrainAttributesFromState(gh);
  const cookedItem = createItem('cooked_grain', 1);
  applyHydratedGrainAttributesToItem(cookedItem, grainAttrs);
  cookedItem.temperature = potClone.temperature ?? 72;
  cookedItem.surfaceTemperature = cookedItem.temperature;

  // Clear grain hydration from source pot and reduce remaining water proportionally
  delete potClone.fluidStorage!.grainHydration;
  if (potClone.fluidStorage!.components) {
    potClone.fluidStorage!.components = potClone.fluidStorage!.components.filter(
      (c) => c.liquidId !== 'pasta' && c.liquidId !== 'rice' && c.liquidId !== 'buckwheat' && c.liquidId !== 'bulgur' && c.liquidId !== 'couscous' && c.liquidId !== 'quinoa' && c.liquidId !== 'barley_pearl' && c.liquidId !== 'lentils' && c.liquidId !== 'beans_dry' && c.liquidId !== 'chickpeas'
    );
  }
  if (potClone.fluidStorage!.currentMl < 80) {
    potClone.fluidStorage!.currentMl = 0;
    potClone.fluidStorage!.liquidId = null;
  }

  const outs = emptyOut(gridSize);
  outs[0] = cookedItem;
  outs[1] = potClone;
  if (gridSize > 2) outs[2] = recvClone;

  return {
    isValid: true,
    kind: 'craft_recipe',
    title: `Откинуть / выложить: ${grainAttrs.grainNameRu}`,
    subtitle: `${cookedItem.nameRu} (${grainAttrs.totalWeightGrams} г, гидратация ${grainAttrs.hydrationPct}%).`,
    actionLabel: 'Выложить готовый гарнир',
    previewOutputs: outs,
    transferDetails: [],
    matchedRecipeId: 'grain_drain',
  };
}

/**
 * Universal Composite & Layered Dish assembly:
 * - Adding layers/dressings to an existing composite_dish
 * - Stacking bread/bun/flatbread/baked sheet + foods -> burger, sandwich, roll, layered cake/lasagna
 * - Placing plate/bowl + 2+ edible foods -> salad, soup, bowl/ragout
 */
export function tryEvaluateCompositeDishAssembly(
  inputs: (InventoryItem | null)[],
  gridSize: number
): UniversalCraftResult | null {
  const occupied: Array<{ slot: number; item: InventoryItem }> = [];
  for (let i = 0; i < gridSize; i++) {
    if (inputs[i]) occupied.push({ slot: i, item: inputs[i]! });
  }
  if (occupied.length < 2) return null;
  if (occupied.some((e) => isKnife(e.item) || isRollingPin(e.item))) return null;

  const existingDishes = occupied.filter((e) => Boolean(e.item.compositeDishAttributes));
  const vessels = occupied.filter((e) => isServingVessel(e.item) && !e.item.fluidStorage?.currentMl);
  const foods = occupied.filter((e) => !e.item.compositeDishAttributes && !isServingVessel(e.item) && !isMixUtensil(e.item));

  if (foods.length === 0 && existingDishes.length < 2) return null;
  if (foods.some((f) => !isEdibleFood(f.item))) return null;

  // Never hijack pure liquid-to-liquid pouring when a vessel is filled with liquid and sits above another
  if (existingDishes.length === 0 && vessels.length === 0 && foods.every((f) => Boolean(f.item.fluidStorage))) {
    return null;
  }

  // Case 1: Extending an existing composite dish
  if (existingDishes.length >= 1) {
    const baseDish = existingDishes[0].item.compositeDishAttributes!;
    const addedItems: InventoryItem[] = [];
    for (let i = 1; i < existingDishes.length; i++) {
      addedItems.push(existingDishes[i].item);
    }
    for (const f of foods) {
      addedItems.push(f.item);
    }
    const { attrs, avgTemperatureC } = synthesizeCompositeDishAttributes(addedItems, {
      existingDish: baseDish,
      servedInContainerId: vessels[0]?.item.itemId ?? baseDish.servedInContainerId,
      servedInNameRu: vessels[0]?.item.nameRu ?? baseDish.servedInNameRu,
    });
    const out = createItem('composite_dish', 1);
    applyCompositeDishAttributesToItem(out, attrs, avgTemperatureC);
    const outs = emptyOut(gridSize);
    outs[0] = out;
    if (vessels[0] && gridSize > 1) outs[1] = cloneItem(vessels[0].item);
    return {
      isValid: true,
      kind: 'craft_recipe',
      title: `Дополнено: ${attrs.modeRu}`,
      subtitle: `${attrs.titleRu} — ${attrs.totalWeightGrams} г, слоёв: ${attrs.layerCount}, баланс: ${attrs.harmonyScore}/100.`,
      actionLabel: 'Добавить в блюдо',
      previewOutputs: outs,
      transferDetails: [],
      matchedRecipeId: 'composite_extend',
    };
  }

  // Case 2: Serving vessel (plate/bowl) + 2+ edible foods -> salad / soup / bowl / burger / layered cake
  const hasBreadWrap = foods.some((f) => isBreadOrWrap(f.item));
  const shouldAssemble =
    (vessels.length >= 1 && foods.length >= 2) ||
    (hasBreadWrap && foods.length >= 2 && foods.every((f) => !f.item.fluidStorage || f.item.fluidStorage.currentMl <= 250));

  if (!shouldAssemble) return null;

  const { attrs, avgTemperatureC } = synthesizeCompositeDishAttributes(
    foods.map((f) => f.item),
    {
      servedInContainerId: vessels[0]?.item.itemId,
      servedInNameRu: vessels[0]?.item.nameRu,
    }
  );
  // Sanity: avoid turning 2 raw unpeeled onions without a plate into a "salad"
  const totalGrams = foods.reduce((s, f) => s + getItemWeightGrams(f.item), 0);
  if (totalGrams < 20) return null;

  const out = createItem('composite_dish', 1);
  applyCompositeDishAttributesToItem(out, attrs, avgTemperatureC);
  const outs = emptyOut(gridSize);
  outs[0] = out;
  if (vessels[0] && gridSize > 1) outs[1] = cloneItem(vessels[0].item);

  return {
    isValid: true,
    kind: 'craft_recipe',
    title: `Собрано блюдо: ${attrs.modeRu}`,
    subtitle: `${attrs.titleRu} — ${attrs.totalWeightGrams} г, ${avgTemperatureC > 0 ? `+${Math.round(avgTemperatureC)}°C` : `${Math.round(avgTemperatureC)}°C`}, баланс вкуса ${attrs.harmonyScore}/100.`,
    actionLabel: 'Собрать блюдо',
    previewOutputs: outs,
    transferDetails: [],
    matchedRecipeId: 'composite_create',
  };
}
