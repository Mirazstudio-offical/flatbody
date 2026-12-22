/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GelAgentKind, HydratedGrainKind, InventoryItem } from './types';

export type FoodCategoryClass =
  | 'meat'
  | 'fish'
  | 'seafood'
  | 'egg'
  | 'dairy'
  | 'cheese'
  | 'fat'
  | 'produce'
  | 'mushroom'
  | 'berry'
  | 'herb'
  | 'spice'
  | 'grain'
  | 'pasta'
  | 'legume'
  | 'flour'
  | 'sweetener'
  | 'chocolate'
  | 'nut'
  | 'acid'
  | 'gel_agent'
  | 'liquid'
  | 'bread'
  | 'dough'
  | 'prepared';

export interface FoodChemistryProfile {
  categoryClass: FoodCategoryClass;
  waterPct: number;        // 0..100
  proteinPct: number;      // 0..100
  fatPct: number;          // 0..100
  starchPct: number;       // 0..100
  sugarPct: number;        // 0..100
  fiberPct: number;        // 0..100
  saltPct: number;         // 0..100
  acidPct: number;         // 0..100
  alcoholPct: number;      // 0..100
  gelAgent: GelAgentKind;
  gelAgentPct: number;     // 0..100 (strength of gelatin/agar/pectin/collagen)
  emulsifierPct: number;   // 0..100 (egg yolk lecithin, mustard, casein)
  colorHex: string;
  flavorTags: string[];
  isRawAnimal: boolean;
  isCollagenSource: boolean;
  isAromatic: boolean;
  isBinder: boolean;
  caloriesPer100g: number;
}

export function clampNumber(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function blendHexColors(colors: Array<{ hex: string; weight: number }>): string {
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (const entry of colors) {
    const w = Math.max(0, entry.weight);
    if (w <= 0) continue;
    const raw = (entry.hex || '#d6c5a3').replace('#', '').trim();
    const norm = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.padEnd(6, '0').slice(0, 6);
    const rv = parseInt(norm.slice(0, 2), 16);
    const gv = parseInt(norm.slice(2, 4), 16);
    const bv = parseInt(norm.slice(4, 6), 16);
    if (Number.isNaN(rv) || Number.isNaN(gv) || Number.isNaN(bv)) continue;
    r += rv * w;
    g += gv * w;
    b += bv * w;
    total += w;
  }
  if (total <= 0) return '#d6c5a3';
  const toHex = (n: number) => clampNumber(Math.round(n / total), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function describeColorHexRu(hex: string): string {
  const clean = (hex || '#d6c5a3').replace('#', '');
  const norm = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean.padEnd(6, '0').slice(0, 6);
  const r = parseInt(norm.slice(0, 2), 16);
  const g = parseInt(norm.slice(2, 4), 16);
  const b = parseInt(norm.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return 'натуральный';

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lum = (r * 0.299 + g * 0.587 + b * 0.114) / 255;
  const sat = max === 0 ? 0 : (max - min) / max;

  if (lum > 0.88 && sat < 0.14) return 'молочно-белый';
  if (lum > 0.72 && sat < 0.18) return 'кремово-светлый';
  if (lum < 0.18) return 'тёмный обугленный';
  if (lum < 0.28 && sat < 0.25) return 'тёмно-коричневый';
  if (sat < 0.14) return lum > 0.48 ? 'светло-серый' : 'серо-бурый';

  if (r >= g && r >= b) {
    if (g > b + 45 && g > r * 0.65) {
      return lum > 0.68 ? 'золотисто-жёлтый' : 'янтарно-охристый';
    }
    if (g > b + 18 && r > 120 && lum < 0.62) return 'румяно-коричневый';
    if (b > g + 15) return 'малиново-розовый';
    if (lum > 0.65) return 'нежно-розовый';
    if (r > 150 && g < 80) return 'насыщенно-красный';
    return 'тёмно-терракотовый';
  }
  if (g >= r && g >= b) {
    return lum > 0.6 ? 'свеже-зелёный' : 'травянисто-зелёный';
  }
  return lum > 0.55 ? 'светло-сизый' : 'ягодно-фиолетовый';
}

export function getItemWeightGrams(item: InventoryItem | null | undefined): number {
  if (!item) return 0;
  const count = Math.max(1, item.count || 1);
  if (item.culinaryMassAttributes) {
    return Math.max(1, Math.round(item.culinaryMassAttributes.weightGrams)) * count;
  }
  if (item.hydratedGrainAttributes) {
    return Math.max(1, Math.round(item.hydratedGrainAttributes.totalWeightGrams)) * count;
  }
  if (item.compositeDishAttributes) {
    return Math.max(1, Math.round(item.compositeDishAttributes.totalWeightGrams)) * count;
  }
  if (item.doughAttributes) {
    return Math.max(1, Math.round(item.doughAttributes.weightGrams + item.doughAttributes.fillingGrams)) * count;
  }
  if (item.meatAttributes) {
    return Math.max(1, Math.round(item.meatAttributes.weightGrams)) * count;
  }
  if (item.produceAttributes) {
    return Math.max(1, Math.round(item.produceAttributes.weightGrams)) * count;
  }
  if (item.fluidStorage) {
    return Math.max(0, Math.round(item.fluidStorage.currentMl));
  }
  if (typeof item.weight === 'number' && item.weight > 0) {
    return Math.max(1, Math.round(item.weight * 1000)) * count;
  }
  return 100 * count;
}

export function isItemRawAnimal(item: InventoryItem | null | undefined): boolean {
  if (!item) return false;
  if (item.culinaryMassAttributes) {
    return item.culinaryMassAttributes.cookState === 'raw' && item.culinaryMassAttributes.hasRawAnimal;
  }
  if (item.compositeDishAttributes) {
    return item.compositeDishAttributes.hasRawAnimal;
  }
  if (item.doughAttributes) {
    return (
      item.doughAttributes.cookState === 'raw' &&
      item.doughAttributes.fillings.some((f) => Boolean(f.isRawMeat))
    );
  }
  const cookedStates = new Set(['boiled', 'fried', 'baked', 'cooked', 'steamed', 'grilled', 'smoked', 'burnt', 'dried']);
  const st = item.attributes?.state;
  const isCooked = Boolean((st && cookedStates.has(st)) || (item.cookProgress || 0) >= 0.45);
  if (isCooked) return false;

  if (item.meatAttributes) return true;
  const id = (item.originalCatalogId || item.itemId || '').toLowerCase();
  const name = (item.nameRu || '').toLowerCase();
  if (
    id.startsWith('egg_') ||
    name.includes('яйцо') ||
    id.includes('meat') ||
    id.includes('minced') ||
    id.includes('beef') ||
    id.includes('pork') ||
    id.includes('chicken') ||
    id.includes('fish') ||
    id.includes('salmon') ||
    id.includes('shrimp')
  ) {
    return !name.includes('варён') && !name.includes('варен') && !name.includes('жарен') && !name.includes('копчен') && !name.includes('консерв');
  }
  return false;
}

export function detectGrainKindFromIdOrName(rawId: string, nameRu: string = ''): HydratedGrainKind | null {
  const id = (rawId || '').toLowerCase();
  const nm = (nameRu || '').toLowerCase();
  if (id === 'pasta' || id.startsWith('pasta_') || id.includes('spaghetti') || id.includes('soba') || id.includes('noodle') || nm.includes('макарон') || nm.includes('спагет') || nm.includes('паста') || nm.includes('лапш') || nm.includes('пенне') || nm.includes('фузилли')) {
    return 'pasta';
  }
  if (id === 'rice' || id.startsWith('rice_') || nm.includes('рис ') || nm === 'рис' || nm.includes('басмати') || nm.includes('арборио')) {
    return 'rice';
  }
  if (id === 'buckwheat' || id.startsWith('buckwheat') || nm.includes('греч')) return 'buckwheat';
  if (id === 'grain_oats' || id.includes('oat') || nm.includes('овсян') || nm.includes('геркулес')) return 'oats';
  if (id === 'barley_pearl' || id === 'barley_crushed' || id.includes('barley') || nm.includes('перлов') || nm.includes('ячн')) return 'barley';
  if (id === 'bulgur' || nm.includes('булгур')) return 'bulgur';
  if (id === 'couscous' || nm.includes('кускус')) return 'couscous';
  if (id === 'corn_grits' || nm.includes('кукурузн') && nm.includes('круп')) return 'corn_grits';
  if (id === 'quinoa' || nm.includes('киноа')) return 'quinoa';
  if (id === 'semolina' || nm.includes('манн') || nm.includes('манка')) return 'semolina';
  if (id === 'millet' || nm.includes('пшен')) return 'millet';
  if (id === 'grain_wheat' || id === 'grain_spelt' || nm.includes('пшениц') || nm.includes('полб')) return 'wheat';
  if (id === 'grain_rye' || nm.includes('рожь') || nm.includes('ржаное зерно')) return 'rye';
  if (id === 'peas_dry' || nm.includes('горох') && !nm.includes('зелён') && !nm.includes('консерв')) return 'peas';
  if (id === 'beans_dry' || id.includes('beans_dry') || nm.includes('фасол') && !nm.includes('консерв') && !nm.includes('струч')) return 'beans';
  if (id === 'lentils' || id.startsWith('lentils') || nm.includes('чечевиц')) return 'lentils';
  if (id === 'chickpeas' || nm.includes('нут')) return 'chickpeas';
  if (id === 'mung_beans' || nm.includes('маш')) return 'mung_beans';
  return null;
}

export function resolveLiquidChemistryProfile(
  liquidId: string | null | undefined,
  varietyRu: string = '',
  colorHex: string = '#38bdf8'
): FoodChemistryProfile {
  const id = (liquidId || 'water').toLowerCase();
  const varLow = (varietyRu || '').toLowerCase();

  if (id === 'oil_culinary' || id === 'rendered_fat') {
    return {
      categoryClass: 'fat',
      waterPct: 0, proteinPct: 0, fatPct: 99, starchPct: 0, sugarPct: 0, fiberPct: 0, saltPct: 0, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: colorHex || '#eab308', flavorTags: ['rich'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: varLow.includes('кунжут') || varLow.includes('олив'), isBinder: false,
      caloriesPer100g: 884,
    };
  }
  if (id === 'milk') {
    const isCream = varLow.includes('сливк');
    const isCoconut = varLow.includes('кокос');
    const isCondensed = varLow.includes('сгущ');
    if (isCondensed) {
      return {
        categoryClass: 'dairy',
        waterPct: 27, proteinPct: 8, fatPct: 8, starchPct: 0, sugarPct: 55, fiberPct: 0, saltPct: 0.2, acidPct: 0, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 12,
        colorHex: '#fef3c7', flavorTags: ['sweet', 'creamy'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 321,
      };
    }
    return {
      categoryClass: 'dairy',
      waterPct: isCream ? 60 : isCoconut ? 70 : 87,
      proteinPct: isCream ? 2.5 : isCoconut ? 2 : 3.2,
      fatPct: isCream ? 33 : isCoconut ? 22 : 3.5,
      starchPct: 0, sugarPct: isCoconut ? 3 : 4.8, fiberPct: 0, saltPct: 0.1, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: isCream ? 18 : 10,
      colorHex: colorHex || '#f8fafc', flavorTags: ['creamy'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: isCoconut, isBinder: false,
      caloriesPer100g: isCream ? 335 : isCoconut ? 210 : 62,
    };
  }
  if (id === 'dairy_fermented') {
    const isSourCream = varLow.includes('сметан');
    const isCottage = varLow.includes('творог');
    if (isCottage) {
      return {
        categoryClass: 'dairy',
        waterPct: 68, proteinPct: 17, fatPct: 9, starchPct: 0, sugarPct: 3, fiberPct: 0, saltPct: 0.2, acidPct: 1.5, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 12,
        colorHex: '#f8fafc', flavorTags: ['creamy', 'sour'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 159,
      };
    }
    return {
      categoryClass: 'dairy',
      waterPct: isSourCream ? 72 : 88, proteinPct: 3.1, fatPct: isSourCream ? 20 : 2.5,
      starchPct: 0, sugarPct: 4, fiberPct: 0, saltPct: 0.1, acidPct: 1.8, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: isSourCream ? 18 : 10,
      colorHex: '#f8fafc', flavorTags: ['creamy', 'sour'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: false,
      caloriesPer100g: isSourCream ? 206 : 52,
    };
  }
  if (id === 'broth') {
    const isRich = varLow.includes('говя') || varLow.includes('свин') || varLow.includes('кост') || varLow.includes('холод') || varLow.includes('рыб');
    return {
      categoryClass: 'liquid',
      waterPct: 94, proteinPct: isRich ? 3.5 : 1.5, fatPct: isRich ? 2.5 : 1.0, starchPct: 0, sugarPct: 0.3, fiberPct: 0, saltPct: 0.8, acidPct: 0, alcoholPct: 0,
      gelAgent: isRich ? 'collagen' : 'none', gelAgentPct: isRich ? 14 : 0, emulsifierPct: 0,
      colorHex: colorHex || '#d97706', flavorTags: ['savory', 'umami'],
      isRawAnimal: false, isCollagenSource: isRich, isAromatic: true, isBinder: false, caloriesPer100g: isRich ? 36 : 20,
    };
  }
  if (id === 'honey' || id === 'syrup_sweet' || id === 'sugar' || id === 'jam') {
    return {
      categoryClass: 'sweetener',
      waterPct: id === 'sugar' ? 0 : id === 'jam' ? 35 : 18,
      proteinPct: 0, fatPct: 0, starchPct: 0,
      sugarPct: id === 'sugar' ? 99 : id === 'jam' ? 58 : 78,
      fiberPct: id === 'jam' ? 2 : 0, saltPct: 0, acidPct: id === 'jam' ? 0.6 : 0, alcoholPct: 0,
      gelAgent: id === 'jam' ? 'pectin' : 'none', gelAgentPct: id === 'jam' ? 12 : 0, emulsifierPct: 0,
      colorHex: colorHex || (id === 'sugar' ? '#f8fafc' : '#d97706'),
      flavorTags: id === 'jam' ? ['sweet', 'fruity'] : ['sweet'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: id === 'honey', isBinder: false,
      caloriesPer100g: id === 'sugar' ? 387 : 304,
    };
  }
  if (id === 'salt') {
    return {
      categoryClass: 'spice',
      waterPct: 0, proteinPct: 0, fatPct: 0, starchPct: 0, sugarPct: 0, fiberPct: 0, saltPct: 99, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: '#f1f5f9', flavorTags: ['salty'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: false, caloriesPer100g: 0,
    };
  }
  if (id === 'vinegar' || id === 'food_acid') {
    return {
      categoryClass: 'acid',
      waterPct: id === 'food_acid' ? 5 : 93, proteinPct: 0, fatPct: 0, starchPct: 0, sugarPct: 1, fiberPct: 0, saltPct: 0, acidPct: id === 'food_acid' ? 90 : 6, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: colorHex || '#fde68a', flavorTags: ['sour'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false, caloriesPer100g: 20,
    };
  }
  if (id === 'sauce') {
    const isSoy = varLow.includes('соев') || varLow.includes('терияк') || varLow.includes('рыбн') || varLow.includes('вустер');
    const isMayo = varLow.includes('майон');
    if (isMayo) {
      return {
        categoryClass: 'fat',
        waterPct: 22, proteinPct: 1.2, fatPct: 72, starchPct: 0.5, sugarPct: 1.5, fiberPct: 0, saltPct: 1.3, acidPct: 0.8, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 40,
        colorHex: '#fef9c3', flavorTags: ['creamy', 'sour', 'savory'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 680,
      };
    }
    return {
      categoryClass: 'liquid',
      waterPct: 68, proteinPct: isSoy ? 8 : 2, fatPct: isSoy ? 0.5 : 3, starchPct: 2, sugarPct: isSoy ? 12 : 8, fiberPct: 0.5,
      saltPct: isSoy ? 12 : 2, acidPct: 1.2, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: varLow.includes('горчиц') ? 35 : 0,
      colorHex: colorHex || (isSoy ? '#451a03' : '#b91c1c'),
      flavorTags: isSoy ? ['salty', 'umami', 'savory'] : ['savory', 'sour'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false,
      caloriesPer100g: isSoy ? 80 : 95,
    };
  }
  if (id === 'wine' || id === 'beer' || id === 'vodka' || id === 'kvas') {
    const alcoholPct = id === 'vodka' ? 40 : id === 'wine' ? 12.5 : id === 'beer' ? 5 : 1.2;
    return {
      categoryClass: 'liquid',
      waterPct: 95 - alcoholPct, proteinPct: 0.2, fatPct: 0, starchPct: 0,
      sugarPct: id === 'kvas' ? 6 : id === 'beer' ? 3 : id === 'wine' ? 1.5 : 0,
      fiberPct: 0, saltPct: 0, acidPct: id === 'wine' ? 0.7 : id === 'kvas' ? 0.4 : 0, alcoholPct,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: colorHex || (id === 'wine' ? '#7f1d1d' : '#d97706'),
      flavorTags: id === 'vodka' ? ['bitter'] : ['fruity', 'sour'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false,
      caloriesPer100g: Math.round(alcoholPct * 5.6 + 10),
    };
  }
  if (id === 'juice' || id === 'puree') {
    return {
      categoryClass: 'produce',
      waterPct: id === 'puree' ? 72 : 88, proteinPct: 0.8, fatPct: 0.2, starchPct: id === 'puree' ? 6 : 0,
      sugarPct: 10, fiberPct: id === 'puree' ? 3 : 0.4, saltPct: 0.05, acidPct: 0.8, alcoholPct: 0,
      gelAgent: 'pectin', gelAgentPct: id === 'puree' ? 8 : 2, emulsifierPct: 0,
      colorHex: colorHex || '#f97316', flavorTags: ['fruity', 'sweet', 'sour'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false, caloriesPer100g: 48,
    };
  }
  if (id === 'dry_mix') {
    if (varLow.includes('желатин')) {
      return {
        categoryClass: 'gel_agent',
        waterPct: 8, proteinPct: 86, fatPct: 0, starchPct: 0, sugarPct: 0, fiberPct: 0, saltPct: 0.5, acidPct: 0, alcoholPct: 0,
        gelAgent: 'gelatin', gelAgentPct: 95, emulsifierPct: 0,
        colorHex: '#fef3c7', flavorTags: ['savory'],
        isRawAnimal: false, isCollagenSource: true, isAromatic: false, isBinder: true, caloriesPer100g: 335,
      };
    }
    if (varLow.includes('агар')) {
      return {
        categoryClass: 'gel_agent',
        waterPct: 10, proteinPct: 1, fatPct: 0, starchPct: 0, sugarPct: 0, fiberPct: 80, saltPct: 0.3, acidPct: 0, alcoholPct: 0,
        gelAgent: 'agar', gelAgentPct: 100, emulsifierPct: 0,
        colorHex: '#f5f5f4', flavorTags: [],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 26,
      };
    }
    if (varLow.includes('пектин')) {
      return {
        categoryClass: 'gel_agent',
        waterPct: 8, proteinPct: 0, fatPct: 0, starchPct: 0, sugarPct: 4, fiberPct: 84, saltPct: 0.2, acidPct: 0, alcoholPct: 0,
        gelAgent: 'pectin', gelAgentPct: 95, emulsifierPct: 0,
        colorHex: '#fde68a', flavorTags: ['fruity'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 325,
      };
    }
    if (varLow.includes('крахмал')) {
      return {
        categoryClass: 'flour',
        waterPct: 11, proteinPct: 0.3, fatPct: 0.1, starchPct: 86, sugarPct: 0, fiberPct: 0.5, saltPct: 0, acidPct: 0, alcoholPct: 0,
        gelAgent: 'starch', gelAgentPct: 60, emulsifierPct: 0,
        colorHex: '#fafaf9', flavorTags: [],
        isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 356,
      };
    }
    if (varLow.includes('мисо')) {
      return {
        categoryClass: 'spice',
        waterPct: 41, proteinPct: 12, fatPct: 6, starchPct: 16, sugarPct: 6, fiberPct: 5, saltPct: 11, acidPct: 0.5, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 10,
        colorHex: '#92400e', flavorTags: ['umami', 'salty', 'savory'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false, caloriesPer100g: 199,
      };
    }
    if (varLow.includes('тахини') || varLow.includes('арахис')) {
      return {
        categoryClass: 'nut',
        waterPct: 3, proteinPct: 20, fatPct: 52, starchPct: 10, sugarPct: 6, fiberPct: 8, saltPct: 0.5, acidPct: 0, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 15,
        colorHex: '#c29b61', flavorTags: ['nutty', 'rich'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: true, caloriesPer100g: 590,
      };
    }
    if (varLow.includes('дрожж')) {
      return {
        categoryClass: 'spice',
        waterPct: 8, proteinPct: 40, fatPct: 7, starchPct: 18, sugarPct: 0, fiberPct: 22, saltPct: 0.1, acidPct: 0, alcoholPct: 0,
        gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
        colorHex: '#d6c19e', flavorTags: ['umami'],
        isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false, caloriesPer100g: 325,
      };
    }
  }
  if (id === 'flour') {
    return {
      categoryClass: 'flour',
      waterPct: 12, proteinPct: 11, fatPct: 1.5, starchPct: 72, sugarPct: 1, fiberPct: 3, saltPct: 0, acidPct: 0, alcoholPct: 0,
      gelAgent: 'starch', gelAgentPct: 35, emulsifierPct: 0,
      colorHex: colorHex || '#f5efe6', flavorTags: [],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true, caloriesPer100g: 360,
    };
  }
  if (id === 'spice_dry') {
    const tags = varLow.includes('чили') || varLow.includes('перец') ? ['spicy', 'aromatic'] : ['aromatic', 'herbal'];
    return {
      categoryClass: 'spice',
      waterPct: 8, proteinPct: 10, fatPct: 5, starchPct: 20, sugarPct: 4, fiberPct: 30, saltPct: 0.2, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: colorHex || '#b45309', flavorTags: tags,
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false, caloriesPer100g: 250,
    };
  }
  if (detectGrainKindFromIdOrName(id, varietyRu)) {
    const isLegume = ['peas', 'beans', 'lentils', 'chickpeas', 'mung_beans'].includes(detectGrainKindFromIdOrName(id, varietyRu)!);
    return {
      categoryClass: id === 'pasta' ? 'pasta' : isLegume ? 'legume' : 'grain',
      waterPct: 11, proteinPct: isLegume ? 22 : 10, fatPct: 2, starchPct: isLegume ? 48 : 68, sugarPct: 2, fiberPct: isLegume ? 14 : 6,
      saltPct: 0, acidPct: 0, alcoholPct: 0,
      gelAgent: 'starch', gelAgentPct: 22, emulsifierPct: 0,
      colorHex: colorHex || '#e7d5a8', flavorTags: isLegume ? ['nutty', 'savory'] : ['savory'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: false,
      caloriesPer100g: isLegume ? 335 : 352,
    };
  }
  // Default (water, tea, coffee, etc.)
  return {
    categoryClass: 'liquid',
    waterPct: 98, proteinPct: 0, fatPct: 0, starchPct: 0, sugarPct: id === 'cola' || id === 'energy_drink' ? 10 : 0,
    fiberPct: 0, saltPct: 0, acidPct: 0, alcoholPct: 0,
    gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
    colorHex: colorHex || '#38bdf8', flavorTags: [],
    isRawAnimal: false, isCollagenSource: false, isAromatic: id === 'tea' || id === 'coffee', isBinder: false,
    caloriesPer100g: id === 'cola' ? 42 : 0,
  };
}

export function resolveFoodChemistryProfile(item: InventoryItem | null | undefined): FoodChemistryProfile {
  if (!item) return resolveLiquidChemistryProfile('water');

  if (item.culinaryMassAttributes) {
    const m = item.culinaryMassAttributes;
    return {
      categoryClass: m.massClass === 'mince' ? 'meat' : 'prepared',
      waterPct: m.moisturePct,
      proteinPct: m.proteinPct,
      fatPct: m.fatPct,
      starchPct: m.starchPct,
      sugarPct: m.sugarPct,
      fiberPct: clampNumber(100 - m.moisturePct - m.proteinPct - m.fatPct - m.starchPct - m.sugarPct, 0, 20),
      saltPct: m.saltPct,
      acidPct: m.acidPct,
      alcoholPct: 0,
      gelAgent: 'none',
      gelAgentPct: 0,
      emulsifierPct: m.massClass === 'emulsion' ? 35 : 10,
      colorHex: m.color,
      flavorTags: [...m.flavorTags],
      isRawAnimal: m.cookState === 'raw' && m.hasRawAnimal,
      isCollagenSource: false,
      isAromatic: false,
      isBinder: m.bindingScore >= 40,
      caloriesPer100g: Math.round(m.proteinPct * 4 + m.fatPct * 9 + (m.starchPct + m.sugarPct) * 4),
    };
  }

  if (item.hydratedGrainAttributes) {
    const g = item.hydratedGrainAttributes;
    return {
      categoryClass: g.grainKind === 'pasta' ? 'pasta' : 'grain',
      waterPct: clampNumber(15 + g.hydrationPct * 0.55, 10, 75),
      proteinPct: 4,
      fatPct: g.fatPct,
      starchPct: clampNumber(65 - g.hydrationPct * 0.42, 12, 70),
      sugarPct: g.sugarPct,
      fiberPct: 3,
      saltPct: g.saltPct,
      acidPct: 0,
      alcoholPct: 0,
      gelAgent: 'starch',
      gelAgentPct: 12,
      emulsifierPct: 0,
      colorHex: g.color,
      flavorTags: g.sugarPct > 4 ? ['sweet'] : ['savory'],
      isRawAnimal: false,
      isCollagenSource: false,
      isAromatic: false,
      isBinder: g.stickiness >= 45,
      caloriesPer100g: Math.round(135 + g.fatPct * 6 + g.sugarPct * 3),
    };
  }

  if (item.compositeDishAttributes) {
    const c = item.compositeDishAttributes;
    return {
      categoryClass: 'prepared',
      waterPct: c.moisturePct,
      proteinPct: c.proteinPct,
      fatPct: c.fatPct,
      starchPct: c.carbPct,
      sugarPct: c.sugarPct,
      fiberPct: 3,
      saltPct: c.saltPct,
      acidPct: c.acidPct,
      alcoholPct: 0,
      gelAgent: 'none',
      gelAgentPct: 0,
      emulsifierPct: 0,
      colorHex: c.color,
      flavorTags: [...c.flavorTags],
      isRawAnimal: c.hasRawAnimal,
      isCollagenSource: false,
      isAromatic: false,
      isBinder: false,
      caloriesPer100g: Math.round(c.proteinPct * 4 + c.fatPct * 9 + (c.carbPct + c.sugarPct) * 4),
    };
  }

  if (item.doughAttributes) {
    const d = item.doughAttributes;
    const totalW = Math.max(1, d.weightGrams + d.fillingGrams);
    const starch = clampNumber((d.flourGrams / totalW) * 72, 0, 80);
    const water = clampNumber((d.liquidGrams / totalW) * 85, 0, 85);
    const fat = clampNumber((d.fatGrams / totalW) * 90, 0, 70);
    const sugar = clampNumber((d.sugarGrams / totalW) * 95, 0, 70);
    const protein = clampNumber((d.eggGrams / totalW) * 14 + (d.flourGrams / totalW) * 10, 0, 35);
    return {
      categoryClass: d.cookState === 'baked' ? 'bread' : 'dough',
      waterPct: d.cookState === 'baked' ? Math.max(18, water * 0.65) : water,
      proteinPct: protein,
      fatPct: fat,
      starchPct: starch,
      sugarPct: sugar,
      fiberPct: 2,
      saltPct: clampNumber((d.saltGrams / totalW) * 100, 0, 10),
      acidPct: 0,
      alcoholPct: 0,
      gelAgent: 'starch',
      gelAgentPct: 10,
      emulsifierPct: d.eggPct * 0.35,
      colorHex: d.color,
      flavorTags: sugar > 8 ? ['sweet'] : ['savory'],
      isRawAnimal: d.cookState === 'raw' && d.fillings.some((f) => Boolean(f.isRawMeat)),
      isCollagenSource: false,
      isAromatic: false,
      isBinder: d.cookState === 'raw',
      caloriesPer100g: Math.round(protein * 4 + fat * 9 + (starch + sugar) * 4),
    };
  }

  if (item.fluidStorage && item.fluidStorage.liquidId) {
    return resolveLiquidChemistryProfile(
      item.fluidStorage.liquidId,
      item.fluidStorage.attributes?.varietyRu || item.nameRu,
      item.fluidStorage.attributes?.customColor || '#38bdf8'
    );
  }

  if (item.meatAttributes) {
    const mt = item.meatAttributes;
    const isFish = mt.meatCategory === 'fish';
    const isSeafood = mt.meatCategory === 'seafood';
    const fat = clampNumber(mt.fatContent ?? (isFish ? 8 : 14), 1, 65);
    const hasBone = Boolean(mt.hasBone || mt.cutForm === 'whole' || (mt.anatomicalPartRu || '').toLowerCase().includes('кост') || (mt.anatomicalPartRu || '').toLowerCase().includes('хребет') || (mt.anatomicalPartRu || '').toLowerCase().includes('голо'));
    const color = mt.color || (isFish ? '#fb7185' : isSeafood ? '#f4a261' : '#b91c1c');
    return {
      categoryClass: isFish ? 'fish' : isSeafood ? 'seafood' : 'meat',
      waterPct: clampNumber(74 - fat * 0.65, 30, 82),
      proteinPct: clampNumber(21 - fat * 0.14, 12, 26),
      fatPct: fat,
      starchPct: 0,
      sugarPct: 0,
      fiberPct: 0,
      saltPct: 0.2,
      acidPct: 0,
      alcoholPct: 0,
      gelAgent: hasBone ? 'collagen' : 'none',
      gelAgentPct: hasBone ? 18 : 0,
      emulsifierPct: 0,
      colorHex: color,
      flavorTags: isFish || isSeafood ? ['savory', 'umami'] : ['savory', 'umami', 'rich'],
      isRawAnimal: isItemRawAnimal(item),
      isCollagenSource: hasBone,
      isAromatic: false,
      isBinder: false,
      caloriesPer100g: Math.round(20 * 4 + fat * 9),
    };
  }

  const id = (item.originalCatalogId || item.itemId || '').toLowerCase();
  const name = (item.nameRu || '').toLowerCase();

  // Eggs
  if (id.startsWith('egg_') || name.includes('яйцо')) {
    return {
      categoryClass: 'egg',
      waterPct: 75, proteinPct: 13, fatPct: 10, starchPct: 0, sugarPct: 0.8, fiberPct: 0, saltPct: 0.3, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 48,
      colorHex: '#facc15', flavorTags: ['creamy', 'savory'],
      isRawAnimal: isItemRawAnimal(item), isCollagenSource: false, isAromatic: false, isBinder: true,
      caloriesPer100g: 155,
    };
  }

  // Butter
  if (id.includes('butter') || name.includes('сливочное масло')) {
    return {
      categoryClass: 'fat',
      waterPct: 16, proteinPct: 0.8, fatPct: 82.5, starchPct: 0, sugarPct: 0.5, fiberPct: 0, saltPct: name.includes('солен') ? 1.5 : 0.1, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 8,
      colorHex: '#fde68a', flavorTags: ['creamy', 'rich'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: false,
      caloriesPer100g: 748,
    };
  }

  // Cheese
  if (id.includes('cheese_') || name.includes('сыр ')) {
    const isFeta = id.includes('feta') || name.includes('фета');
    return {
      categoryClass: 'cheese',
      waterPct: isFeta ? 55 : 38, proteinPct: isFeta ? 14 : 25, fatPct: isFeta ? 21 : 30,
      starchPct: 0, sugarPct: 1, fiberPct: 0, saltPct: isFeta ? 3.5 : 1.8, acidPct: 0.4, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 22,
      colorHex: id.includes('mozz') || isFeta ? '#fef9c3' : '#f59e0b',
      flavorTags: isFeta ? ['salty', 'creamy', 'sour'] : ['savory', 'umami', 'creamy'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true,
      caloriesPer100g: isFeta ? 264 : 370,
    };
  }

  // Chocolate / Cocoa
  if (item.chocolateAttributes || id.includes('chocolate') || id.includes('choc_') || name.includes('шоколад') || name.includes('какао')) {
    return {
      categoryClass: 'chocolate',
      waterPct: 1, proteinPct: 6, fatPct: 33, starchPct: 8, sugarPct: 45, fiberPct: 7, saltPct: 0.1, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 6,
      colorHex: item.chocolateAttributes?.outerColor || '#451a03',
      flavorTags: ['sweet', 'bitter', 'rich'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false,
      caloriesPer100g: 540,
    };
  }

  // Produce (veg / fruit / berry / mushroom / herb)
  if (item.produceAttributes) {
    const pa = item.produceAttributes;
    const cat = pa.produceCategory;
    const isPotato = pa.speciesId?.includes('potato') || name.includes('картоф');
    const isOnionOrGarlic = name.includes('лук') || name.includes('чеснок');
    const isCitrus = cat === 'citrus';
    const isBerryOrFruit = cat === 'berry' || cat === 'fruit' || cat === 'large_berry';
    const isMushroom = cat === 'mushroom';
    const isHerb = cat === 'herb';
    return {
      categoryClass: isMushroom ? 'mushroom' : isBerryOrFruit ? 'berry' : isHerb ? 'herb' : 'produce',
      waterPct: clampNumber(pa.juiciness ?? (isPotato ? 78 : isHerb ? 84 : 88), 25, 96),
      proteinPct: isMushroom ? 3.2 : isPotato ? 2.0 : 1.0,
      fatPct: isCitrus || isBerryOrFruit ? 0.3 : 0.2,
      starchPct: isPotato ? 17 : 1.5,
      sugarPct: isBerryOrFruit ? 11 : isCitrus ? 6 : name.includes('морков') || name.includes('свёкл') ? 7 : 2.5,
      fiberPct: isHerb ? 4 : 2.2,
      saltPct: 0.05,
      acidPct: isCitrus ? 4.5 : isBerryOrFruit ? 1.1 : name.includes('томат') || name.includes('помидор') ? 0.6 : 0.1,
      alcoholPct: 0,
      gelAgent: isBerryOrFruit || isCitrus ? 'pectin' : 'none',
      gelAgentPct: isBerryOrFruit || isCitrus ? 8 : 0,
      emulsifierPct: 0,
      colorHex: pa.fleshColor || pa.color || '#84cc16',
      flavorTags: isOnionOrGarlic
        ? ['garlicky', 'savory', 'aromatic']
        : isCitrus
        ? ['sour', 'fruity', 'aromatic']
        : isBerryOrFruit
        ? ['sweet', 'fruity']
        : isMushroom
        ? ['umami', 'savory']
        : isHerb
        ? ['herbal', 'aromatic']
        : ['savory'],
      isRawAnimal: false,
      isCollagenSource: false,
      isAromatic: isOnionOrGarlic || isHerb || isCitrus,
      isBinder: isPotato && (item.cookProgress || 0) >= 0.45,
      caloriesPer100g: isPotato ? 77 : isBerryOrFruit ? 52 : isMushroom ? 28 : 30,
    };
  }

  // Bread / flatbread / bun
  if (id.includes('bread') || id.includes('bun') || id.includes('tortilla') || id.includes('lavash') || name.includes('хлеб') || name.includes('булк') || name.includes('лепёш') || name.includes('тортиль') || name.includes('лаваш')) {
    return {
      categoryClass: 'bread',
      waterPct: 34, proteinPct: 9, fatPct: 3.5, starchPct: 48, sugarPct: 3, fiberPct: 3, saltPct: 1.2, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: '#d4a373', flavorTags: ['savory'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: true,
      caloriesPer100g: 265,
    };
  }

  // Nuts
  if (name.includes('орех') || id.includes('nut') || id.includes('peanut') || id.includes('walnut')) {
    return {
      categoryClass: 'nut',
      waterPct: 4, proteinPct: 18, fatPct: 58, starchPct: 8, sugarPct: 4, fiberPct: 8, saltPct: 0, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 10,
      colorHex: '#b08968', flavorTags: ['nutty', 'rich'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false,
      caloriesPer100g: 620,
    };
  }

  // Fallback spices / herbs by name
  if (name.includes('кориц') || name.includes('ваниль') || name.includes('мускат') || name.includes('зелен') || name.includes('мят')) {
    return {
      categoryClass: 'spice',
      waterPct: name.includes('зелен') || name.includes('мят') ? 82 : 10,
      proteinPct: 3, fatPct: 2, starchPct: 12, sugarPct: 2, fiberPct: 20, saltPct: 0, acidPct: 0, alcoholPct: 0,
      gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
      colorHex: name.includes('зелен') || name.includes('мят') ? '#16a34a' : '#92400e',
      flavorTags: ['aromatic', 'herbal'],
      isRawAnimal: false, isCollagenSource: false, isAromatic: true, isBinder: false,
      caloriesPer100g: 120,
    };
  }

  // Generic prepared/edible food fallback
  const cal = item.nutrients?.calories ?? (item.effects?.hunger ?? 10) * 14;
  return {
    categoryClass: 'prepared',
    waterPct: 60, proteinPct: 8, fatPct: 8, starchPct: 18, sugarPct: 3, fiberPct: 2, saltPct: 0.5, acidPct: 0, alcoholPct: 0,
    gelAgent: 'none', gelAgentPct: 0, emulsifierPct: 0,
    colorHex: '#d6c5a3', flavorTags: ['savory'],
    isRawAnimal: false, isCollagenSource: false, isAromatic: false, isBinder: false,
    caloriesPer100g: clampNumber(Math.round(cal), 20, 600),
  };
}
