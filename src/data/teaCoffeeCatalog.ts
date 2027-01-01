/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { MapShopCatalogEntry, PackagingMaterialFinish, PackagingSize, PackagingClosureType, PackagingShape, ShopInnerItemSpec, UnifiedAttributes } from '../types';

export interface TeaCoffeeShopEntry extends MapShopCatalogEntry {
  description: string;
  effectText: string;
}

function dryTea(opts: {
  id: string;
  itemId: 'tea_pack_foil_pouch' | 'tea_pack_tin_caddy';
  nameRu: string;
  price: number;
  description: string;
  effectText: string;
  grams: number;
  varietyRu: string;
  ingredients: string;
  color: string;
  labelColor: string;
  labelAccentColor: string;
  labelPaperColor?: string;
  labelText: string;
  capColor?: string;
  size: PackagingSize;
  finish?: PackagingMaterialFinish;
  closure?: PackagingClosureType;
}): TeaCoffeeShopEntry {
  const shape: PackagingShape = opts.itemId === 'tea_pack_tin_caddy' ? 'tea_tin_caddy' : 'tea_foil_pouch';
  return {
    id: opts.id,
    itemId: opts.itemId,
    nameRu: opts.nameRu,
    price: opts.price,
    description: opts.description,
    category: 'food',
    effectText: opts.effectText,
    isOpen: false,
    originalCatalogId: `tea_dry_${opts.id}`,
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    capColor: opts.capColor,
    packagingSize: opts.size,
    packagingShape: shape,
    materialFinish: opts.finish || (opts.itemId === 'tea_pack_tin_caddy' ? 'foil' : 'foil'),
    closureType: opts.closure || (opts.itemId === 'tea_pack_tin_caddy' ? 'snap_lid' : 'zip_lock'),
    fluidStorage: {
      liquidId: 'tea',
      currentMl: opts.grams,
      maxMl: Math.max(opts.grams, opts.itemId === 'tea_pack_tin_caddy' ? 350 : 500),
      attributes: {
        physicalForm: 'dry',
        physicalFormRu: 'Сухая заварка',
        varietyRu: opts.varietyRu,
        ingredients: opts.ingredients,
        customColor: opts.color,
        preparationMethod: 'Заваривание горячей водой в чайнике или френч-прессе',
        purpose: 'Приготовление ароматного чая',
        customEffects: { thirst: 35, energy: 12, soothePanic: 35 }
      }
    }
  };
}

interface PortionBrewProfile {
  varietyRu: string;
  ingredients: string;
  brewColor: string;
  flavorRu: string;
  preparationMethod?: string;
  effects: NonNullable<UnifiedAttributes['customEffects']>;
  tasteMessages: string[];
  innerLabelColor?: string;
  innerLabelAccentColor?: string;
  innerLabelPaperColor?: string;
  innerLabelText?: string;
  culinaryEquivalentId?: 'tea' | 'coffee';
}

function buildPortionAttrs(
  profile: PortionBrewProfile,
  defaults: {
    labelColor: string;
    labelAccentColor: string;
    labelPaperColor: string;
    labelText: string;
    preparationMethod: string;
    culinaryEquivalentId: 'tea' | 'coffee';
  }
): UnifiedAttributes {
  return {
    varietyRu: profile.varietyRu,
    ingredients: profile.ingredients,
    customColor: profile.brewColor,
    flavorRu: profile.flavorRu,
    preparationMethod: profile.preparationMethod || defaults.preparationMethod,
    culinaryEquivalentId: profile.culinaryEquivalentId || defaults.culinaryEquivalentId,
    labelColor: profile.innerLabelColor || defaults.labelColor,
    labelAccentColor: profile.innerLabelAccentColor || defaults.labelAccentColor,
    labelPaperColor: profile.innerLabelPaperColor || defaults.labelPaperColor,
    labelText: profile.innerLabelText || defaults.labelText,
    customEffects: profile.effects,
    customTasteMessages: profile.tasteMessages
  };
}

function packTea(opts: {
  id: string;
  itemId: 'tea_pack_flat_box' | 'tea_pack_tall_box' | 'tea_pack_pyramid_box' | 'tea_pack_tin_caddy' | 'tea_pack_foil_pouch' | 'coffee_pack_stick_box';
  innerId: 'tea_bag_single' | 'tea_pyramid_single' | 'tea_puerh_mini' | 'coffee_stick_single';
  count: number;
  nameRu: string;
  price: number;
  description: string;
  effectText: string;
  labelColor: string;
  labelAccentColor: string;
  labelPaperColor?: string;
  labelText: string;
  capColor?: string;
  size: PackagingSize;
  finish?: PackagingMaterialFinish;
  profile?: PortionBrewProfile;
  assortment?: Array<{ count: number; profile: PortionBrewProfile }>;
}): TeaCoffeeShopEntry {
  const shapeMap: Record<typeof opts.itemId, PackagingShape> = {
    tea_pack_flat_box: 'tea_flat_box',
    tea_pack_tall_box: 'tea_tall_box',
    tea_pack_pyramid_box: 'tea_pyramid_box',
    tea_pack_tin_caddy: 'tea_tin_caddy',
    tea_pack_foil_pouch: 'tea_foil_pouch',
    coffee_pack_stick_box: 'coffee_stick_box'
  };
  const defaults = {
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    preparationMethod: opts.innerId === 'coffee_stick_single'
      ? 'Растворение в горячей воде (80–90°C)'
      : opts.innerId === 'tea_puerh_mini'
      ? 'Заваривание кипятком (95–100°C) проливом или в чайнике'
      : 'Заваривание в горячей воде (80–98°C) 2–4 минуты',
    culinaryEquivalentId: 'tea' as const
  };
  const contents: ShopInnerItemSpec[] = opts.assortment
    ? opts.assortment.map(part => ({
        itemId: opts.innerId,
        count: part.count,
        attributes: buildPortionAttrs(part.profile, defaults)
      }))
    : [{
        itemId: opts.innerId,
        count: opts.count,
        attributes: opts.profile ? buildPortionAttrs(opts.profile, defaults) : undefined
      }];
  return {
    id: opts.id,
    itemId: opts.itemId,
    nameRu: opts.nameRu,
    price: opts.price,
    description: opts.description,
    category: 'food',
    effectText: opts.effectText,
    isOpen: false,
    originalCatalogId: `tea_pack_${opts.id}`,
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    capColor: opts.capColor,
    packagingSize: opts.size,
    packagingShape: shapeMap[opts.itemId],
    materialFinish: opts.finish || (opts.itemId === 'tea_pack_pyramid_box' || opts.itemId === 'coffee_pack_stick_box' ? 'glossy' : 'matte'),
    closureType: opts.itemId === 'tea_pack_tin_caddy' ? 'snap_lid' : opts.itemId === 'tea_pack_foil_pouch' ? 'zip_lock' : 'tuck_flap',
    contents
  };
}

function dryCoffee(opts: {
  id: string;
  itemId: 'coffee_pack_valve_bag' | 'coffee_pack_jar_glass' | 'coffee_pack_tin_can' | 'tea_pack_foil_pouch';
  nameRu: string;
  price: number;
  description: string;
  effectText: string;
  grams: number;
  varietyRu: string;
  ingredients: string;
  color: string;
  labelColor: string;
  labelAccentColor: string;
  labelPaperColor?: string;
  labelText: string;
  capColor?: string;
  size: PackagingSize;
  finish?: PackagingMaterialFinish;
  closure?: PackagingClosureType;
  energy?: number;
}): TeaCoffeeShopEntry {
  const shapeMap: Record<typeof opts.itemId, PackagingShape> = {
    coffee_pack_valve_bag: 'coffee_valve_bag',
    coffee_pack_jar_glass: 'coffee_jar_glass',
    coffee_pack_tin_can: 'coffee_tin_can',
    tea_pack_foil_pouch: 'tea_foil_pouch'
  };
  return {
    id: opts.id,
    itemId: opts.itemId,
    nameRu: opts.nameRu,
    price: opts.price,
    description: opts.description,
    category: 'food',
    effectText: opts.effectText,
    isOpen: false,
    originalCatalogId: `coffee_dry_${opts.id}`,
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    capColor: opts.capColor,
    packagingSize: opts.size,
    packagingShape: shapeMap[opts.itemId],
    materialFinish: opts.finish || (opts.itemId === 'coffee_pack_jar_glass' ? 'glossy' : opts.itemId === 'coffee_pack_tin_can' ? 'foil' : 'matte'),
    closureType: opts.closure || (opts.itemId === 'coffee_pack_jar_glass' ? 'screw_cap' : opts.itemId === 'coffee_pack_tin_can' ? 'snap_lid' : 'heat_seal'),
    fluidStorage: {
      liquidId: 'coffee',
      currentMl: opts.grams,
      maxMl: Math.max(opts.grams, opts.itemId === 'coffee_pack_valve_bag' ? 1000 : opts.itemId === 'coffee_pack_tin_can' ? 500 : 350),
      attributes: {
        physicalForm: 'dry',
        physicalFormRu: 'Сухой кофе',
        varietyRu: opts.varietyRu,
        ingredients: opts.ingredients,
        customColor: opts.color,
        preparationMethod: 'Заваривание горячей водой / кофеварка / турка',
        purpose: 'Приготовление бодрящего кофе',
        customEffects: { thirst: 15, energy: opts.energy ?? 35, sleepiness: -35 }
      }
    }
  };
}

function packCoffee(opts: {
  id: string;
  itemId: 'coffee_pack_drip_box' | 'coffee_pack_capsule_sleeve' | 'coffee_pack_stick_box';
  innerId: 'coffee_drip_single' | 'coffee_capsule_single' | 'coffee_stick_single' | 'coffee_sachet_single';
  count: number;
  nameRu: string;
  price: number;
  description: string;
  effectText: string;
  labelColor: string;
  labelAccentColor: string;
  labelPaperColor?: string;
  labelText: string;
  size: PackagingSize;
  finish?: PackagingMaterialFinish;
  profile?: PortionBrewProfile;
  assortment?: Array<{ count: number; profile: PortionBrewProfile }>;
}): TeaCoffeeShopEntry {
  const shapeMap: Record<typeof opts.itemId, PackagingShape> = {
    coffee_pack_drip_box: 'coffee_drip_box',
    coffee_pack_capsule_sleeve: 'coffee_capsule_tube',
    coffee_pack_stick_box: 'coffee_stick_box'
  };
  const defaults = {
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    preparationMethod: opts.innerId === 'coffee_capsule_single'
      ? 'Приготовление в капсульной кофемашине под давлением'
      : opts.innerId === 'coffee_drip_single'
      ? 'Пролив горячей воды (92–95°C) через фильтр-пакет на кружке'
      : 'Растворение в горячей воде (85–95°C)',
    culinaryEquivalentId: 'coffee' as const
  };
  const contents: ShopInnerItemSpec[] = opts.assortment
    ? opts.assortment.map(part => ({
        itemId: opts.innerId,
        count: part.count,
        attributes: buildPortionAttrs(part.profile, defaults)
      }))
    : [{
        itemId: opts.innerId,
        count: opts.count,
        attributes: opts.profile ? buildPortionAttrs(opts.profile, defaults) : undefined
      }];
  return {
    id: opts.id,
    itemId: opts.itemId,
    nameRu: opts.nameRu,
    price: opts.price,
    description: opts.description,
    category: 'food',
    effectText: opts.effectText,
    isOpen: false,
    originalCatalogId: `coffee_pack_${opts.id}`,
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelPaperColor: opts.labelPaperColor || '#fffbeb',
    labelText: opts.labelText,
    packagingSize: opts.size,
    packagingShape: shapeMap[opts.itemId],
    materialFinish: opts.finish || (opts.itemId === 'coffee_pack_drip_box' ? 'kraft' : opts.itemId === 'coffee_pack_stick_box' ? 'glossy' : 'matte'),
    closureType: 'tuck_flap',
    contents
  };
}

function rtdDrink(opts: {
  id: string;
  itemId: 'bottle_plastic_500' | 'bottle_plastic_1500' | 'bottle_glass_medium' | 'can_metal_small' | 'tetra_pack_250';
  liquidId: 'tea' | 'coffee';
  ml: number;
  nameRu: string;
  price: number;
  description: string;
  effectText: string;
  varietyRu: string;
  color: string;
  labelColor: string;
  labelAccentColor: string;
  labelText: string;
  capColor?: string;
  size?: PackagingSize;
  thirst?: number;
  energy?: number;
}): TeaCoffeeShopEntry {
  const shapeMap: Record<typeof opts.itemId, PackagingShape> = {
    bottle_plastic_500: 'pet_bottle',
    bottle_plastic_1500: 'pet_bottle',
    bottle_glass_medium: 'glass_bottle',
    can_metal_small: 'alu_can',
    tetra_pack_250: 'tetra_carton'
  };
  return {
    id: opts.id,
    itemId: opts.itemId,
    nameRu: opts.nameRu,
    price: opts.price,
    description: opts.description,
    category: 'food',
    effectText: opts.effectText,
    isOpen: false,
    originalCatalogId: `rtd_${opts.id}`,
    labelColor: opts.labelColor,
    labelAccentColor: opts.labelAccentColor,
    labelText: opts.labelText,
    capColor: opts.capColor,
    packagingSize: opts.size || (opts.ml >= 1000 ? 'large' : opts.ml <= 250 ? 'small' : 'medium'),
    packagingShape: shapeMap[opts.itemId],
    fluidStorage: {
      liquidId: opts.liquidId,
      currentMl: opts.ml,
      maxMl: opts.ml,
      attributes: {
        physicalForm: 'liquid',
        varietyRu: opts.varietyRu,
        customColor: opts.color,
        customEffects: {
          thirst: opts.thirst ?? (opts.liquidId === 'tea' ? 40 : 22),
          energy: opts.energy ?? (opts.liquidId === 'coffee' ? 30 : 12),
          sleepiness: opts.liquidId === 'coffee' ? -25 : -5
        }
      }
    }
  };
}

export const TEA_COFFEE_SUPERMARKET_ITEMS: TeaCoffeeShopEntry[] = [
  // === ЧАЙ: ЧЁРНЫЙ КЛАССИЧЕСКИЙ И КУПАЖИ (15) ===
  dryTea({
    id: 'sup_tea_ceylon_tin_100',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай чёрный Цейлонский крупнолистовой (жестяная банка, 100г)',
    price: 290,
    description: 'Отборный высокогорный лист OP1 с острова Шри-Ланка в герметичной золотой шкатулке.',
    effectText: '100г · Листовой · Жесть',
    grams: 100,
    varietyRu: 'Цейлонский чёрный крупнолистовой OP1',
    ingredients: '100% чёрный крупнолистовой чай (Шри-Ланка)',
    color: '#3f2210',
    labelColor: '#7f1d1d',
    labelAccentColor: '#fbbf24',
    labelText: 'CEYLON',
    capColor: '#eab308',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_ceylon_pouch_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай чёрный Цейлонский среднелистовой (пачка-фольга, 100г)',
    price: 145,
    description: 'Крепкий настой с медово-солодовыми нотами в барьерном фольгированном пакете.',
    effectText: '100г · Среднелистовой',
    grams: 100,
    varietyRu: 'Цейлонский чёрный среднелистовой',
    ingredients: 'Чёрный цейлонский байховый чай',
    color: '#451a03',
    labelColor: '#991b1b',
    labelAccentColor: '#fde047',
    labelText: 'ЦЕЙЛОН',
    size: 'small'
  }),
  dryTea({
    id: 'sup_tea_assam_ctc_250',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай индийский Ассам CTC гранулированный (пакет 250г)',
    price: 235,
    description: 'Насыщенный крепкий гранулированный чай из долины Ассам — идеален с молоком.',
    effectText: '250г · Гранулированный CTC',
    grams: 250,
    varietyRu: 'Индийский Ассам CTC',
    ingredients: 'Чёрный гранулированный чай (Индия)',
    color: '#3b1d0c',
    labelColor: '#7c2d12',
    labelAccentColor: '#f59e0b',
    labelText: 'АССАМ',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_darjeeling_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай Дарджилинг первого сбора (крафт дой-пак, 100г)',
    price: 360,
    description: 'Высокогорное «шампанское среди чаёв» с цветочным ароматом и мускатным послевкусием.',
    effectText: '100г · Премиум 1-й сбор',
    grams: 100,
    varietyRu: 'Дарджилинг First Flush',
    ingredients: 'Чёрный высокогорный чай Дарджилинг',
    color: '#713f12',
    labelColor: '#1e3a5f',
    labelAccentColor: '#fcd34d',
    labelText: 'DARJ',
    size: 'small',
    finish: 'kraft'
  }),
  dryTea({
    id: 'sup_tea_kenya_500',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай кенийский крепкий гранулированный (большой пакет, 500г)',
    price: 420,
    description: 'Экономичная большая пачка бодрящего африканского чая яркого янтарного цвета.',
    effectText: '500г · Эконом XXL',
    grams: 500,
    varietyRu: 'Кенийский крепкий CTC',
    ingredients: 'Чёрный гранулированный чай (Кения)',
    color: '#431407',
    labelColor: '#b45309',
    labelAccentColor: '#fef08a',
    labelText: 'КЕНИЯ',
    size: 'king'
  }),
  packTea({
    id: 'sup_tea_earlgrey_25',
    itemId: 'tea_pack_flat_box',
    innerId: 'tea_bag_single',
    count: 25,
    nameRu: 'Чай Эрл Грей с бергамотом (25 пакетиков, 50г)',
    price: 115,
    description: 'Классическая плоская пачка: 25 пакетиков чёрного чая с ярким маслом бергамота.',
    effectText: '25 пак. · Бергамот',
    labelColor: '#1e3a8a',
    labelAccentColor: '#facc15',
    labelText: 'ЭРЛ ГР',
    size: 'small',
    profile: {
      varietyRu: 'Эрл Грей с бергамотом',
      ingredients: 'Чёрный байховый чай, натуральное масло бергамота',
      brewColor: '#b45309',
      flavorRu: 'терпкий чёрный чай с цитрусовым бергамотом',
      effects: { thirst: 35, energy: 14, sleepiness: -10, soothePanic: 32 },
      tasteMessages: ['Классический терпкий Эрл Грей с ярким цитрусовым шлейфом бергамота!', 'Тёплый янтарный настой чёрного чая с благородной горчинкой.']
    }
  }),
  packTea({
    id: 'sup_tea_earlgrey_100',
    itemId: 'tea_pack_tall_box',
    innerId: 'tea_bag_single',
    count: 100,
    nameRu: 'Чай Эрл Грей с бергамотом (семейная коробка 100 пак., 200г)',
    price: 380,
    description: 'Высокая семейная коробка с запасом на целый месяц: чёрный чай и цитрусовый бергамот.',
    effectText: '100 пак. · Семейная',
    labelColor: '#172554',
    labelAccentColor: '#eab308',
    labelText: 'GREY 100',
    size: 'large',
    profile: {
      varietyRu: 'Эрл Грей с бергамотом',
      ingredients: 'Чёрный байховый чай, натуральное масло бергамота',
      brewColor: '#b45309',
      flavorRu: 'терпкий чёрный чай с цитрусовым бергамотом',
      effects: { thirst: 35, energy: 14, sleepiness: -10, soothePanic: 32 },
      tasteMessages: ['Насыщенный Эрл Грей из семейной коробки — бодрит и радует ароматом бергамота!']
    }
  }),
  dryTea({
    id: 'sup_tea_earlgrey_blue_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай Эрл Грей «Голубой цветок» (жестяная шкатулка, 120г)',
    price: 350,
    description: 'Купаж цейлонского листа, бергамота и лепестков синего василька в подарочной банке.',
    effectText: '120г · С васильком · Жесть',
    grams: 120,
    varietyRu: 'Эрл Грей с лепестками василька',
    ingredients: 'Чёрный чай, масло бергамота, лепестки василька',
    color: '#1e293b',
    labelColor: '#1d4ed8',
    labelAccentColor: '#e2e8f0',
    labelText: 'BERGAM',
    capColor: '#cbd5e1',
    size: 'medium'
  }),
  packTea({
    id: 'sup_tea_english_breakfast_pyr',
    itemId: 'tea_pack_pyramid_box',
    innerId: 'tea_pyramid_single',
    count: 20,
    nameRu: 'Чай «Английский завтрак» (20 пирамидок, 36г)',
    price: 155,
    description: 'Купаж Ассама, Цейлона и Кении в объёмных пирамидках для быстрого утреннего заряда.',
    effectText: '20 пирамидок · Бодрящий',
    labelColor: '#7f1d1d',
    labelAccentColor: '#fbbf24',
    labelText: 'BREAKF',
    size: 'medium',
    profile: {
      varietyRu: 'Английский завтрак',
      ingredients: 'Чёрный чай Ассам, Цейлон, Кения',
      brewColor: '#92400e',
      flavorRu: 'крепкий солодово-терпкий утренний вкус',
      effects: { thirst: 32, energy: 20, sleepiness: -16, soothePanic: 24 },
      tasteMessages: ['Крепкий бодрящий «Английский завтрак» с густым солодовым вкусом!', 'Тёмно-янтарный настой отлично пробуждает с утра.']
    }
  }),
  packTea({
    id: 'sup_tea_thyme_lemon_25',
    itemId: 'tea_pack_flat_box',
    innerId: 'tea_bag_single',
    count: 25,
    nameRu: 'Чай чёрный с чабрецом и лимоном (25 пакетиков, 50г)',
    price: 120,
    description: 'Душистый купаж с горным чабрецом и цедрой лимона — согревает в непогоду.',
    effectText: '25 пак. · Чабрец и лимон',
    labelColor: '#365314',
    labelAccentColor: '#fde047',
    labelText: 'ЧАБРЕЦ',
    size: 'small',
    profile: {
      varietyRu: 'Чёрный с чабрецом и лимоном',
      ingredients: 'Чёрный чай, трава горного чабреца, цедра лимона',
      brewColor: '#a16207',
      flavorRu: 'пряно-травяной с кислинкой лимона',
      effects: { thirst: 36, health: 4, energy: 10, sleepiness: -5, soothePanic: 38 },
      tasteMessages: ['Душистый горный чабрец и свежий лимон мгновенно согревают!', 'Ароматный пряный чай приятно освежает и успокаивает.']
    }
  }),
  packTea({
    id: 'sup_tea_raspberry_mint_pyr',
    itemId: 'tea_pack_pyramid_box',
    innerId: 'tea_pyramid_single',
    count: 20,
    nameRu: 'Чай чёрный с малиной и мятой (20 пирамидок, 40г)',
    price: 165,
    description: 'Яркий листовой чай в прозрачных пирамидках с кусочками спелой малины и листочками мяты.',
    effectText: '20 пирамидок · Малина',
    labelColor: '#9d174d',
    labelAccentColor: '#86efac',
    labelText: 'МАЛИНА',
    size: 'medium',
    profile: {
      varietyRu: 'Чёрный с малиной и мятой',
      ingredients: 'Крупнолистовой чёрный чай, сушёная малина, лист мяты',
      brewColor: '#9f1239',
      flavorRu: 'сладкая малина и прохладная мята',
      effects: { thirst: 38, health: 5, energy: 10, soothePanic: 40 },
      tasteMessages: ['Спелая летняя малина в дуэте с прохладной мятой!', 'Душистый рубиново-янтарный чай с ягодным послевкусием.']
    }
  }),
  packTea({
    id: 'sup_tea_peach_passion_pyr',
    itemId: 'tea_pack_pyramid_box',
    innerId: 'tea_pyramid_single',
    count: 20,
    nameRu: 'Чай чёрный «Персик и маракуйя» (20 пирамидок, 40г)',
    price: 165,
    description: 'Тропический фруктовый букет на основе индийского чёрного чая в пирамидках.',
    effectText: '20 пирамидок · Тропик',
    labelColor: '#c2410c',
    labelAccentColor: '#fde047',
    labelText: 'ПЕРСИК',
    size: 'medium',
    profile: {
      varietyRu: 'Персик и маракуйя',
      ingredients: 'Чёрный чай, кусочки персика, аромат маракуйи',
      brewColor: '#c2410c',
      flavorRu: 'сочный тропический персик и маракуйя',
      effects: { thirst: 40, energy: 11, soothePanic: 34 },
      tasteMessages: ['Яркий аромат спелого персика и кислинка маракуйи!', 'Солнечный фруктовый чай моментально поднимает настроение.']
    }
  }),
  dryTea({
    id: 'sup_tea_masala_150',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай Масала с кардамоном, имбирём и корицей (пакет, 150г)',
    price: 265,
    description: 'Пряная индийская смесь чёрного чая с дроблёным кардамоном, гвоздикой, перцем и корицей.',
    effectText: '150г · Пряный согревающий',
    grams: 150,
    varietyRu: 'Индийский чай Масала',
    ingredients: 'Чёрный чай, кардамон, имбирь, корица, гвоздика, перец',
    color: '#78350f',
    labelColor: '#9a3412',
    labelAccentColor: '#fbbf24',
    labelText: 'MASALA',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_lapsang_100',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай Лапсанг Сушонг копчёный (жестяная банка, 100г)',
    price: 410,
    description: 'Редкий китайский чай с глубоким ароматом соснового костра, чернослива и карамели.',
    effectText: '100г · Копчёный · Жесть',
    grams: 100,
    varietyRu: 'Лапсанг Сушонг (Чжэн Шань Сяо Чжун)',
    ingredients: 'Копчёный чёрный чай на сосновых дровах',
    color: '#292524',
    labelColor: '#44403c',
    labelAccentColor: '#ea580c',
    labelText: 'SMOKE',
    capColor: '#78350f',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_russian_caravan_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай «Русский караван» купаж (подарочная банка, 150г)',
    price: 390,
    description: 'Классический караванный купаж улуна, кимуна и лёгкой копчёной ноты в жестяной шкатулке.',
    effectText: '150г · Подарочный · Жесть',
    grams: 150,
    varietyRu: 'Русский караван',
    ingredients: 'Чёрный кимун, тёмный улун, лапсанг сушонг',
    color: '#3b1d0c',
    labelColor: '#7c2d12',
    labelAccentColor: '#fde68a',
    labelText: 'КАРАВ',
    capColor: '#ca8a04',
    size: 'large'
  }),

  // === ЧАЙ: ЗЕЛЁНЫЙ, БЕЛЫЙ, УЛУН, ПУЭР, МАТЧА (14) ===
  dryTea({
    id: 'sup_tea_sencha_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай зелёный японский Сенча (фольгированный пакет, 100г)',
    price: 260,
    description: 'Нежные плоские иглы пропаренного японского чая со свежим травянистым вкусом.',
    effectText: '100г · Сенча · Листовой',
    grams: 100,
    varietyRu: 'Зелёный чай Сенча',
    ingredients: '100% зелёный японский чай Сенча',
    color: '#3f6212',
    labelColor: '#15803d',
    labelAccentColor: '#d9f99d',
    labelText: 'SENCHA',
    size: 'small'
  }),
  dryTea({
    id: 'sup_tea_jasmine_pearl_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай зелёный с жасмином «Жемчужина дракона» (банка, 100г)',
    price: 440,
    description: 'Скрученные вручную жемчужины молодых почек, ароматизированные свежими цветами жасмина.',
    effectText: '100г · Жасмин · Жесть',
    grams: 100,
    varietyRu: 'Моли Лун Чжу (Жасминовая жемчужина)',
    ingredients: 'Зелёный чай, цветы жасмина',
    color: '#4d7c0f',
    labelColor: '#065f46',
    labelAccentColor: '#fef9c3',
    labelText: 'ЖАСМИН',
    capColor: '#facc15',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_gunpowder_250',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Чай зелёный Ганпаудер (крафт-пакет, 250г)',
    price: 245,
    description: 'Туго скрученные шарики «Порох» с яркой терпкостью — великолепен для марокканского чая с мятой.',
    effectText: '250г · Крупнолистовой',
    grams: 250,
    varietyRu: 'Зелёный Ганпаудер',
    ingredients: 'Китайский зелёный скрученный чай',
    color: '#365314',
    labelColor: '#14532d',
    labelAccentColor: '#a3e635',
    labelText: 'GUNP',
    size: 'medium',
    finish: 'kraft'
  }),
  packTea({
    id: 'sup_tea_green_melissa_25',
    itemId: 'tea_pack_flat_box',
    innerId: 'tea_bag_single',
    count: 25,
    nameRu: 'Чай зелёный с мелиссой и лимоном (25 пакетиков, 50г)',
    price: 110,
    description: 'Мягкий расслабляющий зелёный чай с освежающей мелиссой и цедрой лимона.',
    effectText: '25 пак. · Релакс',
    labelColor: '#16a34a',
    labelAccentColor: '#fef08a',
    labelText: 'МЕЛИС',
    size: 'small',
    profile: {
      varietyRu: 'Зелёный с мелиссой и лимоном',
      ingredients: 'Зелёный чай, лист мелиссы, цедра лимона',
      brewColor: '#65a30d',
      flavorRu: 'свежий травянистый вкус с лимонной мелиссой',
      effects: { thirst: 40, energy: 4, soothePanic: 48 },
      tasteMessages: ['Мягкий зелёный чай с успокаивающей нотой мелиссы и лимона.', 'Светло-зелёный настой снимает напряжение после долгого дня.']
    }
  }),
  packTea({
    id: 'sup_tea_green_mint_100',
    itemId: 'tea_pack_tall_box',
    innerId: 'tea_bag_single',
    count: 100,
    nameRu: 'Чай зелёный с мятой и жасмином (коробка 100 пак., 180г)',
    price: 365,
    description: 'Большая семейная коробка зелёного чая с нежным жасмином и прохладной мятой.',
    effectText: '100 пак. · Семейная',
    labelColor: '#047857',
    labelAccentColor: '#a7f3d0',
    labelText: 'ЗЕЛ 100',
    size: 'large',
    profile: {
      varietyRu: 'Зелёный с мятой и жасмином',
      ingredients: 'Зелёный чай, цветки жасмина, мята перечная',
      brewColor: '#4d7c0f',
      flavorRu: 'цветочный жасмин и освежающий холодок мяты',
      effects: { thirst: 42, energy: 8, soothePanic: 42 },
      tasteMessages: ['Тонкий аромат жасмина и свежая мятная прохлада в каждом глотке!']
    }
  }),
  packTea({
    id: 'sup_tea_green_kiwi_pyr',
    itemId: 'tea_pack_pyramid_box',
    innerId: 'tea_pyramid_single',
    count: 20,
    nameRu: 'Чай зелёный с клубникой и киви (20 пирамидок, 40г)',
    price: 160,
    description: 'Свежий зелёный чай в пирамидках с яркими фруктовыми кусочками клубники и киви.',
    effectText: '20 пирамидок · Фруктовый',
    labelColor: '#65a30d',
    labelAccentColor: '#fb7185',
    labelText: 'КИВИ',
    size: 'medium',
    profile: {
      varietyRu: 'Зелёный с клубникой и киви',
      ingredients: 'Зелёный крупнолистовой чай, кусочки клубники и киви',
      brewColor: '#84cc16',
      flavorRu: 'лёгкий зелёный чай с клубникой и киви',
      effects: { thirst: 42, energy: 9, soothePanic: 36 },
      tasteMessages: ['Свежий кисло-сладкий букет киви и спелой клубники на зелёном листе!']
    }
  }),
  dryTea({
    id: 'sup_tea_milk_oolong_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Молочный Улун Най Сян (фольгированный пакет, 100г)',
    price: 295,
    description: 'Тайваньский полуферментированный улун со сливочно-карамельным ароматом и сладким финишем.',
    effectText: '100г · Улун · Сливочный',
    grams: 100,
    varietyRu: 'Молочный Улун (Най Сян Цзинь Сюань)',
    ingredients: 'Полуферментированный чай улун с молочным ароматом',
    color: '#4d7c0f',
    labelColor: '#0d9488',
    labelAccentColor: '#fef3c7',
    labelText: 'УЛУН',
    size: 'small'
  }),
  dryTea({
    id: 'sup_tea_tieguanyin_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай Те Гуань Инь бирюзовый улун (жестяная банка, 125г)',
    price: 490,
    description: 'Легендарный китайский улун «Железная Бодхисаттва» с нотами орхидеи и мёда.',
    effectText: '125г · Улун · Премиум',
    grams: 125,
    varietyRu: 'Те Гуань Инь',
    ingredients: 'Светлый бирюзовый улун (Фуцзянь)',
    color: '#3f6212',
    labelColor: '#0f766e',
    labelAccentColor: '#fbbf24',
    labelText: 'ТГИ',
    capColor: '#eab308',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_dahongpao_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Чай Да Хун Пао утёсный улун (жестяная шкатулка, 100г)',
    price: 580,
    description: '«Большой Красный Халат» из гор Уишань с богатым древесно-ореховым вкусом и жаром угля.',
    effectText: '100г · Тёмный улун',
    grams: 100,
    varietyRu: 'Да Хун Пао (Большой Красный Халат)',
    ingredients: 'Тёмный сильноферментированный утёсный улун',
    color: '#451a03',
    labelColor: '#881337',
    labelAccentColor: '#facc15',
    labelText: 'ДХП',
    capColor: '#b45309',
    size: 'medium'
  }),
  dryTea({
    id: 'sup_tea_white_baimudan_50',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Белый чай Бай Му Дань «Белый пион» (банка, 50г)',
    price: 470,
    description: 'Деликатные пушистые почки и верхние листья солнечной сушки с нежным цветочным вкусом.',
    effectText: '50г · Белый чай · Жесть',
    grams: 50,
    varietyRu: 'Бай Му Дань (Белый пион)',
    ingredients: '100% белый чай минимальной обработки',
    color: '#a3a380',
    labelColor: '#e2e8f0',
    labelAccentColor: '#94a3b8',
    labelPaperColor: '#ffffff',
    labelText: 'БЕЛЫЙ',
    capColor: '#cbd5e1',
    size: 'small'
  }),
  packTea({
    id: 'sup_tea_shu_puerh_mini_12',
    itemId: 'tea_pack_tin_caddy',
    innerId: 'tea_puerh_mini',
    count: 12,
    nameRu: 'Шу Пуэр выдержанный (шкатулка 12 мини-точа, 84г)',
    price: 420,
    description: 'Плотный землисто-ореховый выдержанный пуэр в порционных золотых гнёздах по 7г.',
    effectText: '12 мини-точа · Мощный тонус',
    labelColor: '#451a03',
    labelAccentColor: '#f59e0b',
    labelText: 'ШУ ПУЭР',
    capColor: '#d97706',
    size: 'medium',
    finish: 'foil',
    profile: {
      varietyRu: 'Шу Пуэр выдержанный',
      ingredients: 'Прессованный постферментированный чай Шу Пуэр (Юньнань)',
      brewColor: '#3b1d0c',
      flavorRu: 'глубокий древесно-ореховый с нотой чернослива',
      effects: { thirst: 30, energy: 30, sleepiness: -24, soothePanic: 35 },
      tasteMessages: ['Нефтяной густой Шу Пуэр с нотами коры, грецкого ореха и чернослива!', 'Мощный ровный чайный тонус без нервозности.'],
      innerLabelColor: '#ca8a04',
      innerLabelText: 'ШУ'
    }
  }),
  packTea({
    id: 'sup_tea_sheng_puerh_mini_8',
    itemId: 'tea_pack_foil_pouch',
    innerId: 'tea_puerh_mini',
    count: 8,
    nameRu: 'Шэн Пуэр горный (пакет 8 мини-точа, 56г)',
    price: 330,
    description: 'Свежий зелёный пуэр с фруктово-травяным характером и лёгкой терпкостью сухофруктов.',
    effectText: '8 мини-точа · Юньнань',
    labelColor: '#3f6212',
    labelAccentColor: '#facc15',
    labelText: 'ШЭН',
    size: 'small',
    finish: 'kraft',
    profile: {
      varietyRu: 'Шэн Пуэр горный',
      ingredients: 'Прессованный зелёный чай Шэн Пуэр (Юньнань)',
      brewColor: '#854d0e',
      flavorRu: 'сухофрукты, курага и свежая горная терпкость',
      effects: { thirst: 36, energy: 24, sleepiness: -18, soothePanic: 38 },
      tasteMessages: ['Яркий золотистый Шэн Пуэр с оттенками кураги и луговых трав!'],
      innerLabelColor: '#65a30d',
      innerLabelText: 'ШЭН'
    }
  }),
  dryTea({
    id: 'sup_tea_matcha_uji_tin_30',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Японский чай Матча Удзи церемониальный (баночка, 30г)',
    price: 690,
    description: 'Изумрудная каменная пудра из затенённых листьев тенча первого урожая из Киото.',
    effectText: '30г · Пудра · Премиум',
    grams: 30,
    varietyRu: 'Матча Удзи церемониальная',
    ingredients: '100% перетёртый зелёный чай тенча',
    color: '#65a30d',
    labelColor: '#166534',
    labelAccentColor: '#bef264',
    labelText: 'MATCHA',
    capColor: '#1e293b',
    size: 'mini'
  }),
  packTea({
    id: 'sup_tea_matcha_latte_sticks',
    itemId: 'coffee_pack_stick_box',
    innerId: 'coffee_stick_single',
    count: 10,
    nameRu: 'Матча Латте на кокосовом молоке (10 стиков, 180г)',
    price: 320,
    description: 'Сбалансированный напиток из японского зелёного чая матча и нежного кокосового крема в растворимых стиках.',
    effectText: '10 стиков · Сливочный',
    labelColor: '#4d7c0f',
    labelAccentColor: '#fef9c3',
    labelText: 'MATCHA',
    size: 'medium',
    profile: {
      varietyRu: 'Матча Латте на кокосовом молоке',
      ingredients: 'Японский чай матча, сухое кокосовое молоко, тростниковый сахар',
      brewColor: '#84cc16',
      flavorRu: 'бархатистая изумрудная матча со сливочным кокосом',
      effects: { thirst: 30, hunger: 8, energy: 22, sleepiness: -15, soothePanic: 35 },
      tasteMessages: ['Шелковистый изумрудный матча-латте со сладким кокосовым кремом!', 'Мягкий японский тонус без кофейной резкости.'],
      innerLabelColor: '#4d7c0f',
      innerLabelPaperColor: '#ecfccb',
      innerLabelText: 'МАТЧА',
      culinaryEquivalentId: 'tea'
    }
  }),

  // === ЧАЙ: ТРАВЯНЫЕ, ФРУКТОВЫЕ, РОЙБУШ, КАРКАДЕ (8) ===
  dryTea({
    id: 'sup_tea_karkade_150',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Каркаде суданская роза лепестки (пакет, 150г)',
    price: 155,
    description: 'Крупные рубиновые лепестки гибискуса с освежающей кислинкой — хорош горячим и со льдом.',
    effectText: '150г · Гибискус · Без кофеина',
    grams: 150,
    varietyRu: 'Каркаде (лепестки гибискуса)',
    ingredients: '100% сушёные цветки суданской розы',
    color: '#9f1239',
    labelColor: '#be123c',
    labelAccentColor: '#fecdd3',
    labelText: 'КАРКАД',
    size: 'medium'
  }),
  packTea({
    id: 'sup_tea_chamomile_linden_20',
    itemId: 'tea_pack_flat_box',
    innerId: 'tea_bag_single',
    count: 20,
    nameRu: 'Травяной чай «Ромашка и липовый цвет» (20 пак., 30г)',
    price: 98,
    description: 'Успокаивающий вечерний сбор цветков аптечной ромашки и душистой липы без кофеина.',
    effectText: '20 пак. · Успокаивающий',
    labelColor: '#ca8a04',
    labelAccentColor: '#fef9c3',
    labelText: 'РОМАШК',
    size: 'small',
    profile: {
      varietyRu: 'Ромашка и липовый цвет',
      ingredients: 'Цветки аптечной ромашки, липовый цвет (без кофеина)',
      brewColor: '#eab308',
      flavorRu: 'медовая липа и нежная ромашка',
      effects: { thirst: 38, health: 6, energy: 0, sleepiness: 12, soothePanic: 55 },
      tasteMessages: ['Нежный золотистый отвар ромашки и медовой липы мягко успокаивает.', 'Приятное вечернее тепло без капли кофеина.']
    }
  }),
  dryTea({
    id: 'sup_tea_mint_thyme_50',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Травяной сбор «Мята перечная и чабрец» (крафт-пакет, 50г)',
    price: 125,
    description: 'Свежие сушёные листья садовой мяты и дикого чабреца для ароматного вечернего чаепития.',
    effectText: '50г · Травы · Без кофеина',
    grams: 50,
    varietyRu: 'Сбор мяты и чабреца',
    ingredients: 'Листья мяты перечной, трава чабреца',
    color: '#15803d',
    labelColor: '#166534',
    labelAccentColor: '#bbf7d0',
    labelText: 'МЯТА',
    size: 'mini',
    finish: 'kraft'
  }),
  dryTea({
    id: 'sup_tea_ivan_chai_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Иван-чай ферментированный с брусникой (крафт-пакет, 100г)',
    price: 240,
    description: 'Традиционный крупнолистовой кипрей с кисло-сладкими ягодами и листом брусники.',
    effectText: '100г · Иван-чай · Витамины',
    grams: 100,
    varietyRu: 'Иван-чай (кипрей) с брусникой',
    ingredients: 'Ферментированный лист кипрея, ягоды и лист брусники',
    color: '#3f2e1c',
    labelColor: '#581c87',
    labelAccentColor: '#f472b6',
    labelText: 'ИВАН',
    size: 'small',
    finish: 'kraft'
  }),
  dryTea({
    id: 'sup_tea_rooibos_vanilla_tin',
    itemId: 'tea_pack_tin_caddy',
    nameRu: 'Ройбуш ванильный южноафриканский (жестяная банка, 100г)',
    price: 340,
    description: 'Нежный сладковатый напиток без кофеина из иголочек ройбуша с натуральной ванилью.',
    effectText: '100г · Ройбуш · Без кофеина',
    grams: 100,
    varietyRu: 'Ройбуш Ваниль',
    ingredients: 'Ройбуш красный, кусочки ванили',
    color: '#b45309',
    labelColor: '#c2410c',
    labelAccentColor: '#fde68a',
    labelText: 'РОЙБУШ',
    capColor: '#fbbf24',
    size: 'medium'
  }),
  packTea({
    id: 'sup_tea_seabuckthorn_pyr',
    itemId: 'tea_pack_pyramid_box',
    innerId: 'tea_pyramid_single',
    count: 20,
    nameRu: 'Чай фруктовый «Облепиха, апельсин и имбирь» (20 пирамидок, 40г)',
    price: 175,
    description: 'Витаминный согревающий сбор с ягодами облепихи, апельсиновой коркой и корнем имбиря.',
    effectText: '20 пирамидок · Иммунитет',
    labelColor: '#ea580c',
    labelAccentColor: '#fef08a',
    labelText: 'ОБЛЕП',
    size: 'medium',
    profile: {
      varietyRu: 'Облепиха, апельсин и имбирь',
      ingredients: 'Ягоды облепихи, корка апельсина, корень имбиря, лемонграсс',
      brewColor: '#ea580c',
      flavorRu: 'яркая кислая облепиха с теплом имбиря',
      effects: { thirst: 40, health: 12, energy: 6, soothePanic: 40 },
      tasteMessages: ['Яркий витаминный взрыв облепихи и апельсина с согревающим имбирём!']
    }
  }),
  packTea({
    id: 'sup_tea_wild_berries_25',
    itemId: 'tea_pack_flat_box',
    innerId: 'tea_bag_single',
    count: 25,
    nameRu: 'Чай фруктовый «Лесные ягоды и гибискус» (25 пакетиков, 50г)',
    price: 118,
    description: 'Яркий рубиновый настой с ароматом ежевики, малины, смородины и шиповника.',
    effectText: '25 пак. · Ягодный',
    labelColor: '#881337',
    labelAccentColor: '#fda4af',
    labelText: 'ЯГОДЫ',
    size: 'small',
    profile: {
      varietyRu: 'Лесные ягоды и гибискус',
      ingredients: 'Гибискус, плоды шиповника, ежевика, малина, смородина (без кофеина)',
      brewColor: '#be123c',
      flavorRu: 'насыщенный рубиновый ягодный с кислинкой',
      effects: { thirst: 42, health: 7, energy: 0, soothePanic: 38 },
      tasteMessages: ['Сочный рубиновый морс-чай из лесных ягод и каркаде!', 'Освежающая ягодная кислинка без кофеина.']
    }
  }),
  packTea({
    id: 'sup_tea_assorted_60',
    itemId: 'tea_pack_tall_box',
    innerId: 'tea_bag_single',
    count: 60,
    nameRu: 'Подарочное чайное ассорти 6 вкусов (коробка 60 пак., 110г)',
    price: 395,
    description: 'Праздничная коробка с отборными чёрными, зелёными и фруктовыми сортами чая (по 10 пакетиков каждого вкуса).',
    effectText: '60 пак. · 6 вкусов · Подарок',
    labelColor: '#4c1d95',
    labelAccentColor: '#fbbf24',
    labelText: 'АССОРТИ',
    size: 'large',
    finish: 'foil',
    assortment: [
      {
        count: 10,
        profile: {
          varietyRu: 'Цейлонский классический',
          ingredients: 'Чёрный цейлонский байховый чай',
          brewColor: '#b45309',
          flavorRu: 'классический крепкий чёрный чай',
          effects: { thirst: 35, energy: 14, sleepiness: -8, soothePanic: 30 },
          tasteMessages: ['Крепкий классический цейлонский чай из подарочного ассорти.'],
          innerLabelColor: '#991b1b'
        }
      },
      {
        count: 10,
        profile: {
          varietyRu: 'Эрл Грей с бергамотом',
          ingredients: 'Чёрный чай, натуральное масло бергамота',
          brewColor: '#92400e',
          flavorRu: 'чёрный чай с бергамотом',
          effects: { thirst: 35, energy: 14, sleepiness: -10, soothePanic: 32 },
          tasteMessages: ['Ароматный Эрл Грей с цитрусовой нотой бергамота!'],
          innerLabelColor: '#1e3a8a'
        }
      },
      {
        count: 10,
        profile: {
          varietyRu: 'Зелёный жасмин',
          ingredients: 'Зелёный чай, цветки жасмина',
          brewColor: '#65a30d',
          flavorRu: 'нежный цветочный жасмин',
          effects: { thirst: 40, energy: 8, soothePanic: 40 },
          tasteMessages: ['Лёгкий зелёный чай с душистым ароматом жасмина.'],
          innerLabelColor: '#047857'
        }
      },
      {
        count: 10,
        profile: {
          varietyRu: 'Зелёный с мятой',
          ingredients: 'Зелёный чай, лист мяты перечной',
          brewColor: '#4d7c0f',
          flavorRu: 'освежающая мята',
          effects: { thirst: 42, energy: 6, soothePanic: 44 },
          tasteMessages: ['Прохладный мятный зелёный чай отлично освежает.'],
          innerLabelColor: '#15803d'
        }
      },
      {
        count: 10,
        profile: {
          varietyRu: 'Ромашка и мёд',
          ingredients: 'Цветки ромашки, аромат мёда (без кофеина)',
          brewColor: '#eab308',
          flavorRu: 'успокаивающая ромашка',
          effects: { thirst: 38, health: 6, energy: 0, sleepiness: 10, soothePanic: 52 },
          tasteMessages: ['Тёплый успокаивающий отвар ромашки с медовыми нотами.'],
          innerLabelColor: '#ca8a04'
        }
      },
      {
        count: 10,
        profile: {
          varietyRu: 'Лесные ягоды',
          ingredients: 'Гибискус, шиповник, лесные ягоды (без кофеина)',
          brewColor: '#be123c',
          flavorRu: 'яркие лесные ягоды',
          effects: { thirst: 42, health: 6, energy: 0, soothePanic: 36 },
          tasteMessages: ['Рубиновый ягодный настой с приятной кислинкой!'],
          innerLabelColor: '#9f1239'
        }
      }
    ]
  }),

  // === ХОЛОДНЫЙ ЧАЙ ГОТОВЫЙ (4) ===
  rtdDrink({
    id: 'sup_iced_tea_lemon_05',
    itemId: 'bottle_plastic_500',
    liquidId: 'tea',
    ml: 500,
    nameRu: 'Холодный чёрный чай «Лимон» (ПЭТ 0.5L)',
    price: 55,
    description: 'Освежающий прохладный чёрный чай с натуральным лимонным соком.',
    effectText: '0.5л · +45% Жажда',
    varietyRu: 'Холодный чай Лимон',
    color: '#b45309',
    labelColor: '#eab308',
    labelAccentColor: '#78350f',
    labelText: 'ICE ЛЕМОН',
    capColor: '#eab308'
  }),
  rtdDrink({
    id: 'sup_iced_tea_peach_05',
    itemId: 'bottle_plastic_500',
    liquidId: 'tea',
    ml: 500,
    nameRu: 'Холодный зелёный чай «Персик» (ПЭТ 0.5L)',
    price: 55,
    description: 'Мягкий охлаждённый зелёный чай со сладким персиковым соком.',
    effectText: '0.5л · +45% Жажда',
    varietyRu: 'Холодный чай Персик',
    color: '#ea580c',
    labelColor: '#f97316',
    labelAccentColor: '#fef08a',
    labelText: 'ICE ПЕРСИК',
    capColor: '#f97316'
  }),
  rtdDrink({
    id: 'sup_iced_tea_jasmine_15',
    itemId: 'bottle_plastic_1500',
    liquidId: 'tea',
    ml: 1500,
    nameRu: 'Холодный зелёный чай «Жасмин» (бутылка 1.5L)',
    price: 115,
    description: 'Большая семейная бутылка освежающего зелёного чая с лёгким жасминовым ароматом.',
    effectText: '1.5л · +80% Жажда',
    varietyRu: 'Холодный чай Жасмин',
    color: '#65a30d',
    labelColor: '#16a34a',
    labelAccentColor: '#fef9c3',
    labelText: 'ICE ЖАСМ',
    capColor: '#16a34a'
  }),
  rtdDrink({
    id: 'sup_iced_tea_hibiscus_can',
    itemId: 'can_metal_small',
    liquidId: 'tea',
    ml: 330,
    nameRu: 'Холодный каркаде «Вишня и мята» (банка 0.33L)',
    price: 68,
    description: 'Освежающий слабогазированный чайный напиток из каркаде с вишнёвым соком.',
    effectText: '0.33л · Освежает',
    varietyRu: 'Холодный каркаде Вишня-Мята',
    color: '#be123c',
    labelColor: '#9f1239',
    labelAccentColor: '#86efac',
    labelText: 'KARKADE'
  }),

  // === КОФЕ В ЗЁРНАХ (7) ===
  dryCoffee({
    id: 'sup_coffee_bean_brazil_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Бразилия Сантос» (пакет с клапаном, 250г)',
    price: 380,
    description: '100% арабика средней обжарки с бархатным вкусом жареного ореха, какао и карамели.',
    effectText: '250г · В зёрнах · Арабика',
    grams: 250,
    varietyRu: 'Арабика Бразилия Сантос (в зёрнах)',
    ingredients: '100% обжаренные зёрна арабики (Бразилия)',
    color: '#451a03',
    labelColor: '#14532d',
    labelAccentColor: '#fbbf24',
    labelText: 'BRAZIL',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_bean_ethiopia_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Эфиопия Иргачефф» (светлая обжарка, 250г)',
    price: 460,
    description: 'Спешелти-арабика мытой обработки с яркими нотами бергамота, жасмина и персика.',
    effectText: '250г · Спешелти · Светлая',
    grams: 250,
    varietyRu: 'Арабика Эфиопия Иргачефф (в зёрнах)',
    ingredients: '100% обжаренные зёрна арабики (Эфиопия)',
    color: '#78350f',
    labelColor: '#0284c7',
    labelAccentColor: '#fde047',
    labelText: 'ETHIOP',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_bean_colombia_500',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Колумбия Супремо» (пакет 500г)',
    price: 720,
    description: 'Сбалансированная высокогорная арабика с оттенками красного яблока, мёда и молочного шоколада.',
    effectText: '500г · В зёрнах · Средняя',
    grams: 500,
    varietyRu: 'Арабика Колумбия Супремо (в зёрнах)',
    ingredients: '100% обжаренные зёрна арабики (Колумбия)',
    color: '#4b2c15',
    labelColor: '#b45309',
    labelAccentColor: '#fef08a',
    labelText: 'COLOMB',
    size: 'medium'
  }),
  dryCoffee({
    id: 'sup_coffee_bean_crema_1000',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Эспрессо Крема Бленд» (большой пакет, 1 кг)',
    price: 1290,
    description: 'Классический итальянский купаж для кофемашин с густой золотистой пенкой крема.',
    effectText: '1 кг · В зёрнах · Тёмная',
    grams: 1000,
    varietyRu: 'Эспрессо Крема (в зёрнах)',
    ingredients: 'Арабика 80%, робуста 20%',
    color: '#292524',
    labelColor: '#1c1917',
    labelAccentColor: '#d97706',
    labelText: 'CREMA 1KG',
    size: 'king',
    energy: 42
  }),
  dryCoffee({
    id: 'sup_coffee_bean_ristretto_1000',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Итальянский Ристретто 80/20» (1 кг)',
    price: 1180,
    description: 'Плотный тёмный бленд с высокой крепостью, горчинкой какао и пряным послевкусием.',
    effectText: '1 кг · Очень крепкий',
    grams: 1000,
    varietyRu: 'Итальянский Ристретто (в зёрнах)',
    ingredients: 'Арабика 80%, индийская робуста 20%',
    color: '#1c1917',
    labelColor: '#7f1d1d',
    labelAccentColor: '#f59e0b',
    labelText: 'RISTR 1KG',
    size: 'king',
    energy: 48
  }),
  dryCoffee({
    id: 'sup_coffee_bean_guatemala_200',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах «Гватемала Антигуа» (крафт-пакет, 200г)',
    price: 410,
    description: 'Вулканическая арабика с оттенками тёмного шоколада, цитрусов и дымной сладости.',
    effectText: '200г · В зёрнах · Крафт',
    grams: 200,
    varietyRu: 'Арабика Гватемала Антигуа (в зёрнах)',
    ingredients: '100% обжаренные зёрна арабики (Гватемала)',
    color: '#3f2210',
    labelColor: '#78350f',
    labelAccentColor: '#fcd34d',
    labelText: 'GUATEM',
    size: 'mini',
    finish: 'kraft'
  }),
  dryCoffee({
    id: 'sup_coffee_bean_decaf_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе в зёрнах без кофеина «Декаф» (пакет 250г)',
    price: 440,
    description: 'Бережная водная декофеинизация сохраняет мягкий шоколадно-ореховый вкус без бессонницы.',
    effectText: '250г · Без кофеина',
    grams: 250,
    varietyRu: 'Арабика Декаф (в зёрнах)',
    ingredients: '100% декофеинизированная арабика',
    color: '#573620',
    labelColor: '#0f766e',
    labelAccentColor: '#e2e8f0',
    labelText: 'DECAF',
    size: 'small',
    energy: 5
  }),

  // === КОФЕ МОЛОТЫЙ (10) ===
  dryCoffee({
    id: 'sup_coffee_ground_turkish_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый для турки (ультратонкий помол, 250г)',
    price: 295,
    description: 'Шелковистый ультратонкий помол для приготовления в джезве с плотной восточной пенкой.',
    effectText: '250г · Для турки',
    grams: 250,
    varietyRu: 'Молотый для турки (ультратонкий)',
    ingredients: '100% молотая арабика тёмной обжарки',
    color: '#3b1d0c',
    labelColor: '#92400e',
    labelAccentColor: '#fde68a',
    labelText: 'ТУРКА',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_cardamom_tin',
    itemId: 'coffee_pack_tin_can',
    nameRu: 'Кофе молотый «По-восточному» с кардамоном (банка, 200г)',
    price: 340,
    description: 'Классический ароматный кофе ультрамелкого помола с добавлением натурального зелёного кардамона.',
    effectText: '200г · С кардамоном · Жесть',
    grams: 200,
    varietyRu: 'Молотый с кардамоном',
    ingredients: 'Молотая арабика, зелёный кардамон',
    color: '#451a03',
    labelColor: '#065f46',
    labelAccentColor: '#fbbf24',
    labelText: 'КАРДАМ',
    capColor: '#eab308',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_espresso_tin',
    itemId: 'coffee_pack_tin_can',
    nameRu: 'Кофе молотый для эспрессо «Италия» (жестяная банка, 250г)',
    price: 395,
    description: 'Ровный мелкий помол под рожковую кофеварку в герметичной металлической банке.',
    effectText: '250г · Эспрессо · Жесть',
    grams: 250,
    varietyRu: 'Молотый для эспрессо',
    ingredients: '100% молотая арабика',
    color: '#292524',
    labelColor: '#991b1b',
    labelAccentColor: '#e2e8f0',
    labelText: 'ESPR',
    capColor: '#cbd5e1',
    size: 'medium',
    energy: 40
  }),
  dryCoffee({
    id: 'sup_coffee_ground_moka_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый для гейзерной кофеварки Мока (250г)',
    price: 310,
    description: 'Средне-мелкий помол специально для алюминиевой или стальной моки: густо и без горечи.',
    effectText: '250г · Для Моки',
    grams: 250,
    varietyRu: 'Молотый для гейзерной кофеварки',
    ingredients: 'Арабика и робуста средней обжарки',
    color: '#3f2210',
    labelColor: '#1e293b',
    labelAccentColor: '#38bdf8',
    labelText: 'MOKA',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_filter_250',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый для фильтр-кофе и воронки (250г)',
    price: 335,
    description: 'Светлая обжарка и чистый средне-крупный помол для капельных кофеварок и V60.',
    effectText: '250г · Для фильтра',
    grams: 250,
    varietyRu: 'Молотый фильтр-кофе',
    ingredients: '100% арабика светлой обжарки',
    color: '#78350f',
    labelColor: '#0369a1',
    labelAccentColor: '#f8fafc',
    labelText: 'FILTER',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_frenchpress_300',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый для френч-пресса (крупный помол, 300г)',
    price: 360,
    description: 'Равномерный крупный помол не проходит через сетку и раскрывает мягкую сладость зерна.',
    effectText: '300г · Френч-пресс',
    grams: 300,
    varietyRu: 'Молотый для френч-пресса',
    ingredients: '100% арабика средней обжарки',
    color: '#573620',
    labelColor: '#713f12',
    labelAccentColor: '#fef08a',
    labelText: 'FRENCH',
    size: 'medium',
    finish: 'kraft'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_vienna_500',
    itemId: 'coffee_pack_tin_can',
    nameRu: 'Кофе молотый «Венская обжарка» (большая банка, 500г)',
    price: 680,
    description: 'Благородный венский купаж с нотами горького шоколада в большой жестяной банке-цилиндре.',
    effectText: '500г · Жесть XL',
    grams: 500,
    varietyRu: 'Молотый Венская обжарка',
    ingredients: '100% арабика венской обжарки',
    color: '#3b1d0c',
    labelColor: '#4c1d95',
    labelAccentColor: '#fbbf24',
    labelText: 'VIENNA',
    capColor: '#d97706',
    size: 'large'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_irish_200',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый «Ирландский крем» (ароматизированный, 200г)',
    price: 325,
    description: 'Десертная арабика с нежным ароматом сливочного ликёра и ванили.',
    effectText: '200г · Десертный аромат',
    grams: 200,
    varietyRu: 'Молотый Ирландский крем',
    ingredients: 'Арабика молотая, ароматизатор «Ирландский крем»',
    color: '#573620',
    labelColor: '#166534',
    labelAccentColor: '#fde68a',
    labelText: 'IRISH',
    size: 'mini'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_hazelnut_200',
    itemId: 'coffee_pack_valve_bag',
    nameRu: 'Кофе молотый «Лесной орех» (ароматизированный, 200г)',
    price: 320,
    description: 'Тёплый аромат жареного фундука и карамели идеально сочетается с молоком и сливками.',
    effectText: '200г · Лесной орех',
    grams: 200,
    varietyRu: 'Молотый Лесной орех',
    ingredients: 'Арабика молотая, ароматизатор «Лесной орех»',
    color: '#6b4226',
    labelColor: '#854d0e',
    labelAccentColor: '#fcd34d',
    labelText: 'ФУНДУК',
    size: 'mini'
  }),
  dryCoffee({
    id: 'sup_coffee_ground_vanilla_tin',
    itemId: 'coffee_pack_tin_can',
    nameRu: 'Кофе молотый «Ваниль-Карамель» (баночка, 150г)',
    price: 315,
    description: 'Мягкий десертный купаж с мадагаскарской ванилью и нотой жжёного сахара.',
    effectText: '150г · Ваниль · Жесть',
    grams: 150,
    varietyRu: 'Молотый Ваниль-Карамель',
    ingredients: 'Арабика молотая, натуральная ваниль',
    color: '#6b4226',
    labelColor: '#a16207',
    labelAccentColor: '#fffbeb',
    labelText: 'ВАНИЛЬ',
    capColor: '#fde68a',
    size: 'small'
  }),

  // === РАСТВОРИМЫЙ / СУБЛИМИРОВАННЫЙ / КАКАО / ЦИКОРИЙ (9) ===
  dryCoffee({
    id: 'sup_coffee_instant_gold_47',
    itemId: 'coffee_pack_jar_glass',
    nameRu: 'Кофе сублимированный Голд (стекло, мини 47.5г)',
    price: 165,
    description: 'Компактная стеклянная баночка дорожного формата с золотистыми кристаллами арабики.',
    effectText: '47.5г · Мини-банка',
    grams: 48,
    varietyRu: 'Сублимированный кофе Голд',
    ingredients: '100% натуральный растворимый сублимированный кофе',
    color: '#6f4e37',
    labelColor: '#451a03',
    labelAccentColor: '#fbbf24',
    labelText: 'GOLD',
    capColor: '#92400e',
    size: 'mini'
  }),
  dryCoffee({
    id: 'sup_coffee_instant_gold_95',
    itemId: 'coffee_pack_jar_glass',
    nameRu: 'Кофе сублимированный Голд (стеклянная банка, 95г)',
    price: 290,
    description: 'Классическая банка сублимированного кофе мягкой обжарки с насыщенным ароматом.',
    effectText: '95г · Классика · Стекло',
    grams: 95,
    varietyRu: 'Сублимированный кофе Голд',
    ingredients: '100% натуральный растворимый сублимированный кофе',
    color: '#5c3317',
    labelColor: '#451a03',
    labelAccentColor: '#f59e0b',
    labelText: 'GOLD 95',
    capColor: '#78350f',
    size: 'medium'
  }),
  dryCoffee({
    id: 'sup_coffee_instant_gold_190',
    itemId: 'coffee_pack_jar_glass',
    nameRu: 'Кофе сублимированный Голд (большая банка, 190г)',
    price: 520,
    description: 'Выгодная большая стеклянная банка на 95–100 чашек ароматного горячего кофе.',
    effectText: '190г · Выгодный объём',
    grams: 190,
    varietyRu: 'Сублимированный кофе Голд',
    ingredients: '100% натуральный растворимый сублимированный кофе',
    color: '#4e2a12',
    labelColor: '#292524',
    labelAccentColor: '#fbbf24',
    labelText: 'GOLD XL',
    capColor: '#ca8a04',
    size: 'large'
  }),
  dryCoffee({
    id: 'sup_coffee_instant_crema_pouch',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Кофе сублимированный «Эспрессо Крема» (дой-пак, 75г)',
    price: 215,
    description: 'Мягкий пакет с зип-локом: быстрорастворимый кофе с пышной кофейной пенкой.',
    effectText: '75г · Дой-пак зип-лок',
    grams: 75,
    varietyRu: 'Сублимированный Эспрессо Крема',
    ingredients: '100% сублимированный кофе',
    color: '#5c3317',
    labelColor: '#7f1d1d',
    labelAccentColor: '#fcd34d',
    labelText: 'CREMA',
    size: 'small'
  }),
  dryCoffee({
    id: 'sup_coffee_instant_millicano_95',
    itemId: 'coffee_pack_jar_glass',
    nameRu: 'Кофе сублимированный с молотым внутри (стекло, 95г)',
    price: 340,
    description: 'Микрокристаллы растворимого кофе с ультратонким натуральным молотым зерном внутри.',
    effectText: '95г · Раствор + молотый',
    grams: 95,
    varietyRu: 'Сублимированный с молотым кофе',
    ingredients: 'Кофе сублимированный (85%), кофе молотый (15%)',
    color: '#3f2210',
    labelColor: '#1e293b',
    labelAccentColor: '#eab308',
    labelText: 'MILLIC',
    capColor: '#1e293b',
    size: 'medium'
  }),
  dryCoffee({
    id: 'sup_coffee_granules_150',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Кофе гранулированный «Классический» (эконом-пакет, 150г)',
    price: 240,
    description: 'Экономичная заправка в мягком фольгированном пакете — удобно пересыпать в банку.',
    effectText: '150г · Гранулированный',
    grams: 150,
    varietyRu: 'Гранулированный кофе Классический',
    ingredients: '100% натуральный растворимый гранулированный кофе',
    color: '#451a03',
    labelColor: '#991b1b',
    labelAccentColor: '#fef08a',
    labelText: 'КЛАСС',
    size: 'medium'
  }),
  dryCoffee({
    id: 'sup_coffee_instant_decaf_95',
    itemId: 'coffee_pack_jar_glass',
    nameRu: 'Кофе растворимый без кофеина (стеклянная банка, 95г)',
    price: 330,
    description: 'Насыщенный кофейный вкус для вечернего времени суток без лишней бодрости.',
    effectText: '95г · Без кофеина',
    grams: 95,
    varietyRu: 'Растворимый кофе Декаф',
    ingredients: '100% декофеинизированный сублимированный кофе',
    color: '#6b4226',
    labelColor: '#0284c7',
    labelAccentColor: '#e0f2fe',
    labelText: 'DECAF',
    capColor: '#0369a1',
    size: 'medium',
    energy: 5
  }),
  dryCoffee({
    id: 'sup_chicory_rosehip_100',
    itemId: 'tea_pack_foil_pouch',
    nameRu: 'Цикорий растворимый с шиповником (дой-пак, 100г)',
    price: 95,
    description: 'Полезный напиток без кофеина с инулином и лёгкой кислинкой ягод шиповника.',
    effectText: '100г · Без кофеина',
    grams: 100,
    varietyRu: 'Цикорий растворимый с шиповником',
    ingredients: 'Экстракт корня цикория, экстракт шиповника',
    color: '#5c3317',
    labelColor: '#0369a1',
    labelAccentColor: '#f43f5e',
    labelText: 'ЦИКОР',
    size: 'small',
    energy: 8
  }),
  dryCoffee({
    id: 'sup_cocoa_tin_250',
    itemId: 'coffee_pack_tin_can',
    nameRu: 'Какао-напиток классический (жестяная банка, 250г)',
    price: 245,
    description: 'Шоколадный растворимый какао-порошок с витаминами — вкус детства с горячим молоком.',
    effectText: '250г · Какао · Жесть',
    grams: 250,
    varietyRu: 'Какао-порошок классический',
    ingredients: 'Какао-порошок натуральный, сахар, витаминный комплекс',
    color: '#5c3317',
    labelColor: '#7c2d12',
    labelAccentColor: '#facc15',
    labelText: 'КАКАО',
    capColor: '#eab308',
    size: 'medium',
    energy: 15
  }),

  // === ПОРЦИОННЫЙ КОФЕ: ДРИПЫ, КАПСУЛЫ, СТИКИ (12) ===
  packCoffee({
    id: 'sup_coffee_drip_ethiopia_6',
    itemId: 'coffee_pack_drip_box',
    innerId: 'coffee_drip_single',
    count: 6,
    nameRu: 'Дрип-кофе «Эфиопия Цитрус» (коробка 6 дрипов, 60г)',
    price: 280,
    description: 'Свежемолотая арабика в фильтр-пакетах с «ушками» на кружку: яркие цитрусовые ноты.',
    effectText: '6 дрипов · Фильтр на кружку',
    labelColor: '#1e3a5f',
    labelAccentColor: '#fb923c',
    labelText: 'DRIP 6',
    size: 'small',
    profile: {
      varietyRu: 'Эфиопия Цитрус (дрип)',
      ingredients: '100% молотая спешелти-арабика (Эфиопия Иргачефф)',
      brewColor: '#5c2d16',
      flavorRu: 'яркий бергамот, персик и цитрусовая кислинка',
      effects: { thirst: 18, energy: 38, sleepiness: -34, soothePanic: 22 },
      tasteMessages: ['Чистый ароматный фильтр-кофе из Эфиопии с нотами бергамота и персика!'],
      innerLabelText: 'ETHIOP'
    }
  }),
  packCoffee({
    id: 'sup_coffee_drip_brazil_10',
    itemId: 'coffee_pack_drip_box',
    innerId: 'coffee_drip_single',
    count: 10,
    nameRu: 'Дрип-кофе «Бразилия Шоколад» (коробка 10 дрипов, 100г)',
    price: 420,
    description: 'Десять порционных фильтр-пакетов с шоколадно-ореховой арабикой для дома, офиса и дороги.',
    effectText: '10 дрипов · Шоколад и орех',
    labelColor: '#3f2210',
    labelAccentColor: '#facc15',
    labelText: 'DRIP 10',
    size: 'medium',
    profile: {
      varietyRu: 'Бразилия Шоколад (дрип)',
      ingredients: '100% молотая арабика (Бразилия Сантос)',
      brewColor: '#451a03',
      flavorRu: 'бархатный тёмный шоколад и жареный фундук',
      effects: { thirst: 16, energy: 36, sleepiness: -32, soothePanic: 24 },
      tasteMessages: ['Плотный сладковатый фильтр-кофе с оттенками шоколада и жареного ореха!'],
      innerLabelText: 'BRAZIL'
    }
  }),
  packCoffee({
    id: 'sup_coffee_drip_mix_8',
    itemId: 'coffee_pack_drip_box',
    innerId: 'coffee_drip_single',
    count: 8,
    nameRu: 'Дрип-кофе «Ассорти обжарщика» (8 дрипов, 80г)',
    price: 360,
    description: 'Дегустационный набор из 4 стран: Эфиопия, Колумбия, Бразилия и Гватемала (по 2 дрипа).',
    effectText: '8 дрипов · Ассорти стран',
    labelColor: '#1c1917',
    labelAccentColor: '#a3e635',
    labelText: 'MIX 8',
    size: 'medium',
    assortment: [
      {
        count: 2,
        profile: {
          varietyRu: 'Эфиопия Иргачефф (дрип)',
          ingredients: '100% молотая арабика (Эфиопия)',
          brewColor: '#6b3416',
          flavorRu: 'бергамот, жасмин и персик',
          effects: { thirst: 18, energy: 38, sleepiness: -34, soothePanic: 22 },
          tasteMessages: ['Цветочная эфиопская арабика с яркой цитрусовой кислинкой!'],
          innerLabelColor: '#0284c7',
          innerLabelText: 'ETH'
        }
      },
      {
        count: 2,
        profile: {
          varietyRu: 'Колумбия Супремо (дрип)',
          ingredients: '100% молотая арабика (Колумбия)',
          brewColor: '#4b2c15',
          flavorRu: 'красное яблоко, мёд и карамель',
          effects: { thirst: 17, energy: 37, sleepiness: -33, soothePanic: 22 },
          tasteMessages: ['Сбалансированный колумбийский кофе с медовой сладостью.'],
          innerLabelColor: '#b45309',
          innerLabelText: 'COL'
        }
      },
      {
        count: 2,
        profile: {
          varietyRu: 'Бразилия Сантос (дрип)',
          ingredients: '100% молотая арабика (Бразилия)',
          brewColor: '#451a03',
          flavorRu: 'орех, какао и молочный шоколад',
          effects: { thirst: 16, energy: 36, sleepiness: -32, soothePanic: 24 },
          tasteMessages: ['Бархатный бразильский дрип с нотами какао и ореха!'],
          innerLabelColor: '#14532d',
          innerLabelText: 'BRA'
        }
      },
      {
        count: 2,
        profile: {
          varietyRu: 'Гватемала Антигуа (дрип)',
          ingredients: '100% молотая арабика (Гватемала)',
          brewColor: '#3b1d0c',
          flavorRu: 'тёмный шоколад, дымная пряность',
          effects: { thirst: 16, energy: 40, sleepiness: -36, soothePanic: 20 },
          tasteMessages: ['Насыщенная вулканическая Гватемала с оттенком тёмного шоколада!'],
          innerLabelColor: '#78350f',
          innerLabelText: 'GTM'
        }
      }
    ]
  }),
  packCoffee({
    id: 'sup_coffee_caps_intenso_10',
    itemId: 'coffee_pack_capsule_sleeve',
    innerId: 'coffee_capsule_single',
    count: 10,
    nameRu: 'Кофейные капсулы «Эспрессо Интенсо 9» (тубус 10 шт., 55г)',
    price: 360,
    description: 'Алюминиевые капсулы тёмной обжарки с насыщенным телом и пряным послевкусием.',
    effectText: '10 капсул · Крепость 9',
    labelColor: '#18181b',
    labelAccentColor: '#dc2626',
    labelText: 'INT 9',
    size: 'small',
    profile: {
      varietyRu: 'Эспрессо Интенсо 9',
      ingredients: 'Молотая арабика и робуста тёмной обжарки',
      brewColor: '#292524',
      flavorRu: 'плотный пряный эспрессо (крепость 9)',
      effects: { thirst: 10, energy: 44, sleepiness: -40, soothePanic: 18 },
      tasteMessages: ['Плотный пряный эспрессо Интенсо с густой бархатной крема!']
    }
  }),
  packCoffee({
    id: 'sup_coffee_caps_lungo_10',
    itemId: 'coffee_pack_capsule_sleeve',
    innerId: 'coffee_capsule_single',
    count: 10,
    nameRu: 'Кофейные капсулы «Лунго Деликат 5» (тубус 10 шт., 55г)',
    price: 350,
    description: 'Мягкая цветочная арабика для большой чашки лунго (110 мл).',
    effectText: '10 капсул · Крепость 5',
    labelColor: '#1e3a8a',
    labelAccentColor: '#38bdf8',
    labelText: 'LUN 5',
    size: 'small',
    profile: {
      varietyRu: 'Лунго Деликат 5',
      ingredients: '100% молотая арабика мягкой обжарки',
      brewColor: '#5c3317',
      flavorRu: 'мягкий цветочный лунго (крепость 5)',
      effects: { thirst: 20, energy: 28, sleepiness: -24, soothePanic: 24 },
      tasteMessages: ['Деликатный цветочный лунго с мягкой сладостью арабики.']
    }
  }),
  packCoffee({
    id: 'sup_coffee_caps_ristretto_10',
    itemId: 'coffee_pack_capsule_sleeve',
    innerId: 'coffee_capsule_single',
    count: 10,
    nameRu: 'Кофейные капсулы «Ристретто 11» (тубус 10 шт., 55г)',
    price: 380,
    description: 'Максимальная интенсивность обжарки с оттенками тёмного какао и чёрного перца.',
    effectText: '10 капсул · Крепость 11',
    labelColor: '#09090b',
    labelAccentColor: '#f59e0b',
    labelText: 'RST 11',
    size: 'small',
    profile: {
      varietyRu: 'Ристретто 11',
      ingredients: 'Молотая арабика и индийская робуста ультратёмной обжарки',
      brewColor: '#1c1917',
      flavorRu: 'ультракрепкий горький шоколад и перец (11)',
      effects: { thirst: 8, energy: 50, sleepiness: -46, soothePanic: 12 },
      tasteMessages: ['Убойный глоток Ристретто 11 — мгновенно включает голову!']
    }
  }),
  packCoffee({
    id: 'sup_coffee_caps_caramel_10',
    itemId: 'coffee_pack_capsule_sleeve',
    innerId: 'coffee_capsule_single',
    count: 10,
    nameRu: 'Кофейные капсулы «Карамель и Ваниль» (тубус 10 шт., 55г)',
    price: 390,
    description: 'Нежная арабика с натуральными нотами сливочной карамели и ванили.',
    effectText: '10 капсул · Десертные',
    labelColor: '#78350f',
    labelAccentColor: '#fde68a',
    labelText: 'CRML',
    size: 'small',
    profile: {
      varietyRu: 'Карамель и Ваниль',
      ingredients: 'Молотая арабика, натуральные экстракты карамели и ванили',
      brewColor: '#6b4226',
      flavorRu: 'сладкая сливочная карамель и ваниль',
      effects: { thirst: 16, energy: 26, sleepiness: -22, soothePanic: 30 },
      tasteMessages: ['Десертный аромат тёплой карамели и мадагаскарской ванили!']
    }
  }),
  packCoffee({
    id: 'sup_coffee_stick_3in1_20',
    itemId: 'coffee_pack_stick_box',
    innerId: 'coffee_stick_single',
    count: 20,
    nameRu: 'Кофе «3 в 1» Классический (коробка 20 стиков, 360г)',
    price: 260,
    description: 'Большая коробка-шоубокс: 20 удобных стиков растворимого кофе со сливками и сахаром.',
    effectText: '20 стиков · Эконом',
    labelColor: '#991b1b',
    labelAccentColor: '#fef08a',
    labelText: '3в1 ×20',
    size: 'large',
    profile: {
      varietyRu: 'Кофе 3 в 1 Классический',
      ingredients: 'Растворимый кофе, сухие сливки, сахар',
      brewColor: '#a16207',
      flavorRu: 'сладкий сливочный кофе',
      effects: { thirst: 20, hunger: 6, energy: 26, sleepiness: -22, soothePanic: 24 },
      tasteMessages: ['Знакомый сладкий сливочный вкус кофе «3 в 1»!'],
      innerLabelText: '3в1'
    }
  }),
  packCoffee({
    id: 'sup_coffee_stick_strong_10',
    itemId: 'coffee_pack_stick_box',
    innerId: 'coffee_stick_single',
    count: 10,
    nameRu: 'Кофе «3 в 1» Крепкий (коробка 10 стиков, 180г)',
    price: 155,
    description: 'Увеличенная порция кофе в каждом стике для быстрого утреннего пробуждения.',
    effectText: '10 стиков · Крепкий',
    labelColor: '#1c1917',
    labelAccentColor: '#ef4444',
    labelText: 'STRONG',
    size: 'medium',
    profile: {
      varietyRu: 'Кофе 3 в 1 Крепкий',
      ingredients: 'Двойная порция растворимого кофе, сухие сливки, сахар',
      brewColor: '#4e2a12',
      flavorRu: 'крепкий сладковатый кофе со сливками',
      effects: { thirst: 16, hunger: 5, energy: 38, sleepiness: -34, soothePanic: 18 },
      tasteMessages: ['Крепкий бодрящий «3 в 1» — быстро ставит на ноги!'],
      innerLabelText: 'STRG'
    }
  }),
  {
    id: 'sup_coffee_stick_latte_1',
    itemId: 'coffee_stick_single',
    nameRu: 'Кофе «3 в 1» Сливочный латте (1 стик, 18г)',
    price: 22,
    description: 'Порционный фольгированный стик на одну кружку в дорогу или на работу.',
    category: 'food',
    effectText: '18г · 1 порция',
    labelColor: '#b45309',
    attributes: buildPortionAttrs(
      {
        varietyRu: 'Сливочный латте',
        ingredients: 'Растворимый кофе, сухое цельное молоко, сливки, сахар',
        brewColor: '#b47b44',
        flavorRu: 'нежный молочный латте',
        effects: { thirst: 24, hunger: 7, energy: 22, sleepiness: -18, soothePanic: 28 },
        tasteMessages: ['Нежный сладкий сливочный латте прямо из дорожного стика!'],
        innerLabelColor: '#b45309',
        innerLabelText: 'LATTE'
      },
      {
        labelColor: '#b45309',
        labelAccentColor: '#fef3c7',
        labelPaperColor: '#fffbeb',
        labelText: 'LATTE',
        preparationMethod: 'Растворение в горячей воде (85–95°C)',
        culinaryEquivalentId: 'coffee'
      }
    )
  },
  packCoffee({
    id: 'sup_coffee_capp_caramel_10',
    itemId: 'coffee_pack_stick_box',
    innerId: 'coffee_stick_single',
    count: 10,
    nameRu: 'Капучино с карамельной пенкой (10 стиков, 180г)',
    price: 230,
    description: 'Кофейный напиток с пышной молочной пенкой и сладким карамельным сиропом.',
    effectText: '10 стиков · Пенка',
    labelColor: '#c2410c',
    labelAccentColor: '#fef3c7',
    labelText: 'CAPP',
    size: 'medium',
    profile: {
      varietyRu: 'Капучино с карамельной пенкой',
      ingredients: 'Растворимый кофе, вспенивающееся сухое молоко, карамельный сахар',
      brewColor: '#92400e',
      flavorRu: 'пышная молочная пенка и сладкая карамель',
      effects: { thirst: 22, hunger: 8, energy: 25, sleepiness: -20, soothePanic: 30 },
      tasteMessages: ['Воздушная пенка и сладкий вкус солёной карамели!'],
      innerLabelText: 'CAPP'
    }
  }),
  packCoffee({
    id: 'sup_coffee_capp_choco_12',
    itemId: 'coffee_pack_stick_box',
    innerId: 'coffee_stick_single',
    count: 12,
    nameRu: 'Капучино с тёмным шоколадом (12 стиков, 216г)',
    price: 270,
    description: 'Коробка сливочного капучино с пакетиками тёмной шоколадной обсыпки.',
    effectText: '12 стиков · Шоколад',
    labelColor: '#451a03',
    labelAccentColor: '#fbbf24',
    labelText: 'CHOC',
    size: 'medium',
    profile: {
      varietyRu: 'Капучино с тёмным шоколадом',
      ingredients: 'Растворимый кофе, сухое молоко, какао-порошок, тёмный шоколад',
      brewColor: '#4b2c15',
      flavorRu: 'густой молочный капучино и тёмное какао',
      effects: { thirst: 22, hunger: 10, energy: 28, sleepiness: -22, soothePanic: 32 },
      tasteMessages: ['Бархатный шоколадный капучино с тёплой горчинкой какао!'],
      innerLabelText: 'CHOC'
    }
  }),

  // === ХОЛОДНЫЙ КОФЕ ГОТОВЫЙ (4) ===
  rtdDrink({
    id: 'sup_cold_brew_glass_250',
    itemId: 'bottle_glass_medium',
    liquidId: 'coffee',
    ml: 250,
    nameRu: 'Холодный кофе Колд Брю чёрный (стекло 0.25L)',
    price: 135,
    description: 'Настоян холодным способом 16 часов — мягкая кислинка, шоколадный тон и мощный кофеин.',
    effectText: '0.25л · +40% Бодрость',
    varietyRu: 'Колд Брю чёрный',
    color: '#292524',
    labelColor: '#18181b',
    labelAccentColor: '#d97706',
    labelText: 'COLD BR',
    capColor: '#18181b',
    energy: 42
  }),
  rtdDrink({
    id: 'sup_iced_latte_can_250',
    itemId: 'can_metal_small',
    liquidId: 'coffee',
    ml: 250,
    nameRu: 'Айс-Латте ванильный (банка 0.25L)',
    price: 98,
    description: 'Охлаждённый сливочный кофе с натуральным молоком и ароматом ванили в банке.',
    effectText: '0.25л · Сливочный',
    varietyRu: 'Айс-Латте ванильный',
    color: '#a16207',
    labelColor: '#d97706',
    labelAccentColor: '#fffbeb',
    labelText: 'LATTE',
    energy: 28,
    thirst: 32
  }),
  rtdDrink({
    id: 'sup_iced_capp_tetra_250',
    itemId: 'tetra_pack_250',
    liquidId: 'coffee',
    ml: 250,
    nameRu: 'Айс-Капучино «Солёная карамель» (тетрапак 0.25L)',
    price: 89,
    description: 'Удобный картон с трубочкой: холодный эспрессо, молоко и нотка солёной карамели.',
    effectText: '0.25л · С трубочкой',
    varietyRu: 'Айс-Капучино солёная карамель',
    color: '#92400e',
    labelColor: '#b45309',
    labelAccentColor: '#fde68a',
    labelText: 'ICE CAP',
    energy: 26,
    thirst: 34
  }),
  rtdDrink({
    id: 'sup_iced_mocha_can_250',
    itemId: 'can_metal_small',
    liquidId: 'coffee',
    ml: 250,
    nameRu: 'Айс-Мокко шоколадный (банка 0.25L)',
    price: 105,
    description: 'Бодрящий коктейль из холодного эспрессо, молока и бельгийского какао.',
    effectText: '0.25л · Шоколадный',
    varietyRu: 'Айс-Мокко шоколадный',
    color: '#451a03',
    labelColor: '#451a03',
    labelAccentColor: '#f59e0b',
    labelText: 'MOCHA',
    energy: 32,
    thirst: 28
  })
];

// Curated subset for cafe (specialty packs, gift tins, RTD cold brew & iced coffee)
const CAFE_PICK_IDS = new Set([
  'sup_tea_earlgrey_blue_tin',
  'sup_tea_milk_oolong_100',
  'sup_tea_tieguanyin_tin',
  'sup_tea_matcha_uji_tin_30',
  'sup_tea_matcha_latte_sticks',
  'sup_tea_seabuckthorn_pyr',
  'sup_tea_shu_puerh_mini_12',
  'sup_coffee_bean_ethiopia_250',
  'sup_coffee_drip_ethiopia_6',
  'sup_coffee_drip_mix_8',
  'sup_coffee_caps_intenso_10',
  'sup_cold_brew_glass_250',
  'sup_iced_latte_can_250',
  'sup_iced_mocha_can_250'
]);

export const TEA_COFFEE_CAFE_ITEMS: TeaCoffeeShopEntry[] = TEA_COFFEE_SUPERMARKET_ITEMS
  .filter(e => CAFE_PICK_IDS.has(e.id))
  .map(e => ({ ...e, id: `caf_${e.id.replace(/^sup_/, '')}` }));

// Curated subset for gas station (grab-and-go sticks, drip bags, iced tea & coffee)
const GAS_PICK_IDS = new Set([
  'sup_iced_tea_lemon_05',
  'sup_iced_tea_peach_05',
  'sup_coffee_stick_latte_1',
  'sup_coffee_stick_strong_10',
  'sup_coffee_drip_ethiopia_6',
  'sup_cold_brew_glass_250',
  'sup_iced_latte_can_250',
  'sup_iced_capp_tetra_250'
]);

export const TEA_COFFEE_GAS_ITEMS: TeaCoffeeShopEntry[] = TEA_COFFEE_SUPERMARKET_ITEMS
  .filter(e => GAS_PICK_IDS.has(e.id))
  .map(e => ({ ...e, id: `gas_${e.id.replace(/^sup_/, '')}` }));
