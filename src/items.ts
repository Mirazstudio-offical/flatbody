/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  GameWorld,
  GroundItem,
  InventoryItem,
  ItemCategory,
  Player,
  Vehicle,
  TowingRope,
  ContainerVisualAttributes,
  PackagingSize,
  PackagingShape,
  PackagingMaterialFinish,
  PackagingClosureType,
  CandyPackagingShape,
  ChocolatePackagingShape,
  ChocolateShape,
  ChocolateSize,
  ChocolateAttributes,
  GummyCandyShape,
  GummyCandyAttributes,
  PelmenShape,
  PelmenSize,
  PelmenState,
  PelmenAttributes,
  KitchenwareKind,
  KitchenwareMaterial,
  KitchenwarePattern,
  KitchenwareAttributes,
  PhoneAttributes,
  HardwareComponentKind,
  HardwareComponentAttributes,
  ProduceAttributes,
  PlantBranchAttributes,
  MeatAttributes,
  DoughAttributes,
  CulinaryMassAttributes,
  HydratedGrainAttributes,
  CompositeDishAttributes,
  PhaseStateAttributes,
  RollingPinAttributes,
  UnifiedAttributes,
  UnifiedVisualAttributes,
  MapShopCatalogEntry
} from './types';
import { sound } from './audio';
import { createVehicleNodeBeamSystem, syncNodeBeamToVehicle } from './nodeBeamPhysics';
import {
  getPhoneSpecsForItemId,
  LEGACY_PHONE_PRESETS,
  HARDWARE_COMPONENT_KINDS,
  DEFAULT_HARDWARE_COMPONENTS,
  PHONE_COMPONENT_SLOTS,
  getPhoneSlotForKind,
  buildPhoneAttributes,
  getDefaultPhoneSlotSpecs,
  getInstalledSlotCount,
  getPhoneTotalsFromSlots,
  derivePhoneSpecsFromSlots,
  ensurePhoneChassisAttributes,
  syncHardwareComponentAttributes,
  getDefaultHardwareAttributes,
  hexToRgb
} from './phoneData';
import {
  PRODUCE_SPECIES_SPECS,
  LEGACY_PRODUCE_PRESETS,
  LEGACY_BRANCH_PRESETS,
  isProduceSpeciesId,
  buildProduceAttributes,
  applyProduceAttributesToItem,
  buildBranchAttributes,
  applyBranchAttributesToItem,
  computeBranchTotalWeightKg,
} from './produceData';
import {
  isMeatOrFishItemId,
  buildMeatAttributes,
  applyMeatAttributesToItem,
} from './meatData';
import {
  buildDefaultDoughAttributes,
  applyDoughAttributesToItem,
  buildDoughDisplayNameRu,
  buildDoughInspectionDescriptionRu,
  describeDoughAppearanceQualitativeRu,
  isDoughFillingVisible,
  summarizeDoughFillingsApproxRu,
  summarizeDoughIngredientsRu,
  buildRollingPinAttributes,
  applyRollingPinAttributesToItem,
} from './doughData';
import {
  buildDefaultCulinaryMassAttributes,
  buildCulinaryMassAttributesFromOverrides,
  applyCulinaryMassAttributesToItem,
  buildCulinaryMassDisplayNameRu,
  buildCulinaryMassDescriptionRu,
} from './culinaryMassData';
import {
  buildHydratedGrainDisplayNameRu,
  buildHydratedGrainDescriptionRu,
} from './grainHydrationData';
import {
  buildCompositeDishDescriptionRu,
} from './compositeDishData';
import { COOKING_INGREDIENTS_CATALOG } from './cookingIngredients';
import {
  administerMedication,
  applySplint,
  applyBandage,
  applyMedkit,
  applyMedicalPatch,
  applyAntiseptic,
  applyPanthenolSpray,
  applySpasatelOintment,
  applyZelenka,
  applyIodine,
  applyDiclofenacGel,
  applyHydrogenPeroxide,
  applyAmmoniaSpirit,
  applyBalmStar,
  applyActivatedCharcoal,
  applyValerianDrops
} from './medicineSystem';
import { soothePanic, ingestNutritionAndFluid } from './bodySystem';
import { isTrailerVehicle, CAR_CONFIGS, MASTER_VEHICLE_CONFIGS } from './vehicleHelpers';
import { getCityApartments } from './propertySystem';
import { clearInteriorCanvasCache } from './buildingInteriors';
import { triggerPlayerActionAnim } from './humanAnimationSystem';
import {
  AMMO_SPECS,
  MAGAZINE_SPECS,
  UNIFIED_CARTRIDGE_ITEM_ID,
  UNIFIED_MAGAZINE_ITEM_ID,
  WEAPON_SPECS,
  buildCartridgeAttributes,
  buildInitialMagazineState,
  buildInitialWeaponState,
  createCartridgeItem,
  createLoadedMagazineItem,
  getCartridgeAmmoTypeId,
  getMagazineTypeId,
  isAmmoItemId,
  isMagazineItemId,
  isWeaponItemId,
  recalculateMagazineWeight,
  recalculateWeaponWeight,
} from './weaponData';
import {
  cleanWeaponWithOil,
  getReloadableHeldWeapon,
  installCo2IntoWeapon,
  loadMagazineFromInventory,
  pumpPcpWeapon,
  startWeaponReload,
} from './weaponSystem';
import {
  LIQUID_REGISTRY,
  CONTAINER_CONFIGS,
  getContainerConfig,
  LiquidId,
  FluidContainerState,
  FluidSubstanceAttributes,
  LEGACY_LIQUID_TO_GENERIC_MAP,
  isFluidContainer,
  isFluidContainerClosed,
  getFluidContainerWeight,
  getFluidContainerVolume,
  getFluidContainerDisplayName,
  syncItemContainerProperties,
  tryFillOrUseFluidContainer,
  handleConsumeFluid,
  pourLiquidBetweenContainers,
  fillContainerWithLiquid,
  canContainerHoldHybridContents,
  getHybridMaxItemVolumeL,
  ensureHybridContainerProps,
  getContainerCapacityBreakdown,
  getContainerFreeVolumeMl,
  updateHybridContainerInteraction,
  drainLiquidFromContainer,
  isFluidStorageDryForm,
  PACKAGING_SIZE_NAMES_RU,
  PACKAGING_SHAPE_NAMES_RU,
  PACKAGING_MATERIAL_FINISH_NAMES_RU,
  PACKAGING_CLOSURE_NAMES_RU,
  describeHexColorRu
} from './liquidSystem';
import { EXTENDED_LEGACY_CONTAINER_MAP, EXTENDED_ITEM_PACKAGING_MAP, LEGACY_SUBSTANCE_ID_ALIASES } from './unifiedSubstanceCatalog';
import { initItemThermalProperties, applyConsumptionThermodynamics, calculateSurfaceTemperature } from './itemThermalSystem';

export interface ItemPackagingConfig {
  containerId: string;
  countInside?: number;
  innerItemId?: string;
  labelColor?: string;
  labelAccentColor?: string;
  labelPaperColor?: string;
  labelText?: string;
  containerTintColor?: string;
  packagingSize?: PackagingSize;
  packagingShape?: PackagingShape;
  materialFinish?: PackagingMaterialFinish;
  closureType?: PackagingClosureType;
  capColor?: string;
  capColorNameRu?: string;
  labelColorNameRu?: string;
  customNameRu?: string;
  customDescriptionRu?: string;
  innerGummyPresets?: Partial<GummyCandyAttributes>[];
  innerPelmenPresets?: Partial<PelmenAttributes>[];
  innerChocolatePresets?: Partial<ChocolateAttributes>[];
  innerProduceOverrides?: Partial<ProduceAttributes>;
  innerMeatOverrides?: Partial<MeatAttributes>;
}

export interface ItemFluidContainerConfig {
  containerId: string;
  liquidId: LiquidId | null;
  amountMl: number;
  isOpen?: boolean;
  attributes?: FluidSubstanceAttributes;
}

export interface ItemShopListingConfig {
  shopType: string;
  price: number;
  category?: 'food' | 'medical' | 'auto';
  effectText?: string;
}

export interface ItemFurnitureSpawnConfig {
  furnitureType: string;
  count?: number;
  aptFilter?: string;
}

export interface ItemDefinition {
  itemId: string;
  name: string;
  nameRu: string;
  category: ItemCategory;
  maxStack: number;
  icon: string;
  description: string;
  descriptionRu: string;
  effects: {
    health?: number;
    hunger?: number;
    thirst?: number;
    energy?: number;
    sleepiness?: number;
  };
  weight: number;
  volume?: number;             // Physical volume in Liters (L)
  usable: boolean;
  portions?: number;
  maxPortions?: number;
  biteCount?: number;          // number of bites/sips to finish (multi-step consumption)
  biteDuration?: number;       // seconds per bite
  leftoverId?: string;         // item spawned after fully consumed (wrapper, plate, core...)
  leftoverNameRu?: string;
  tasteMessages?: string[];    // random taste sensations shown while eating
  fullnessPerBite?: number;    // how much fullness each bite adds
  isContainer?: boolean;
  singleUseContainer?: boolean;
  containerItems?: string[];
  tornItemId?: string;
  isTransparentPackaging?: boolean;
  labelColor?: string;              // Custom brand seal label / sticker color
  labelAccentColor?: string;
  labelPaperColor?: string;
  labelColorNameRu?: string;
  labelText?: string;
  containerVisuals?: ContainerVisualAttributes; // Visual shape, RGB material color, and RGB label color
  containerTintColor?: string;
  packagingSize?: PackagingSize;
  packagingShape?: PackagingShape;
  packagingShapeNameRu?: string;
  materialFinish?: PackagingMaterialFinish;
  materialNameRu?: string;
  closureType?: PackagingClosureType;
  closureNameRu?: string;
  capColor?: string;
  capColorNameRu?: string;
  gummyAttributes?: GummyCandyAttributes;
  pelmenAttributes?: PelmenAttributes;
  chocolateAttributes?: ChocolateAttributes;
  kitchenwareAttributes?: KitchenwareAttributes;
  phoneAttributes?: PhoneAttributes;
  hardwareAttributes?: HardwareComponentAttributes;
  produceAttributes?: ProduceAttributes;
  branchAttributes?: PlantBranchAttributes;
  meatAttributes?: MeatAttributes;
  doughAttributes?: DoughAttributes;
  culinaryMassAttributes?: CulinaryMassAttributes;
  hydratedGrainAttributes?: HydratedGrainAttributes;
  compositeDishAttributes?: CompositeDishAttributes;
  phaseStateAttributes?: PhaseStateAttributes;
  rollingPinAttributes?: RollingPinAttributes;
  containerCapacityL?: number;
  maxContainedItemVolumeL?: number;
  maxContainedWeightKg?: number;
  allowedItemCategories?: ItemCategory[];
  // Thermal physics properties
  temperature?: number;          // Initial / spawn core temperature in °C
  surfaceTemperature?: number;   // Initial external surface temperature in °C
  heatLossRate?: number;         // Rate of heat dissipation / cooling per second
  heatRetention?: number;        // Thermal insulation / retention factor (0.0 to 1.0)
  // Unified single-source-of-truth extensions
  fluidContainer?: ItemFluidContainerConfig;
  isDirectPiece?: boolean;
  attributes?: UnifiedAttributes;
  clothingStats?: import('./types').ClothingStats;
  shopListings?: ItemShopListingConfig[];
  furnitureSpawns?: ItemFurnitureSpawnConfig[];
  render2D?: (ctx: CanvasRenderingContext2D, item?: any) => void;
}

export const CANDY_PACKAGING_SHAPE_NAMES_RU: Record<CandyPackagingShape, string> = {
  flat_sachet: 'Плоский саше-пакет (4-шовный)',
  pillow: 'Пакет-подушечка (Флоу-пак)',
  hanging_card: 'Евро-пакет с хедером-подвесом',
  doypack: 'Стоячий Дой-пак с зип-локом',
  gusset: 'Объёмный пакет с боковыми фальцами'
};

export function getCandyPackagingShapeNameRu(shape?: CandyPackagingShape): string {
  if (!shape) return 'Стандартная упаковка';
  return CANDY_PACKAGING_SHAPE_NAMES_RU[shape] || PACKAGING_SHAPE_NAMES_RU[shape] || 'Пластиковая упаковка';
}

export const GUMMY_SHAPE_NAMES_RU: Record<GummyCandyShape, string> = {
  bear: 'Мишка',
  worm: 'Червячок',
  berry: 'Ягодка',
  ring: 'Колечко',
  cube: 'Кубик',
  cola_bottle: 'Бутылочка колы',
  star: 'Звёздочка',
  heart: 'Сердечко'
};

export const GUMMY_SHAPE_SPECS: Record<GummyCandyShape, {
  weightKg: number;
  volumeL: number;
  hunger: number;
  energy: number;
  fullnessPerBite: number;
  calories: number;
  proteins: number;
  carbs: number;
  sugars: number;
}> = {
  bear: { weightKg: 0.0025, volumeL: 0.0025, hunger: 1.0, energy: 1.2, fullnessPerBite: 0.3, calories: 9, proteins: 0.2, carbs: 2.0, sugars: 1.5 },
  berry: { weightKg: 0.0035, volumeL: 0.0035, hunger: 1.4, energy: 1.6, fullnessPerBite: 0.4, calories: 12, proteins: 0.2, carbs: 2.7, sugars: 2.0 },
  star: { weightKg: 0.0035, volumeL: 0.0035, hunger: 1.4, energy: 1.6, fullnessPerBite: 0.4, calories: 12, proteins: 0.2, carbs: 2.7, sugars: 2.0 },
  heart: { weightKg: 0.004, volumeL: 0.004, hunger: 1.6, energy: 1.8, fullnessPerBite: 0.5, calories: 14, proteins: 0.25, carbs: 3.1, sugars: 2.3 },
  cube: { weightKg: 0.005, volumeL: 0.005, hunger: 2.0, energy: 2.2, fullnessPerBite: 0.6, calories: 17, proteins: 0.25, carbs: 3.9, sugars: 3.0 },
  cola_bottle: { weightKg: 0.005, volumeL: 0.005, hunger: 2.0, energy: 2.5, fullnessPerBite: 0.6, calories: 17, proteins: 0.3, carbs: 3.9, sugars: 3.0 },
  worm: { weightKg: 0.006, volumeL: 0.006, hunger: 2.4, energy: 2.8, fullnessPerBite: 0.7, calories: 20, proteins: 0.35, carbs: 4.7, sugars: 3.5 },
  ring: { weightKg: 0.007, volumeL: 0.007, hunger: 2.8, energy: 3.0, fullnessPerBite: 0.8, calories: 24, proteins: 0.4, carbs: 5.5, sugars: 4.2 }
};

export const DEFAULT_GUMMY_ATTRIBUTES: GummyCandyAttributes = {
  color: '#ef4444',
  colorNameRu: 'Рубиново-красный',
  shape: 'bear',
  shapeNameRu: 'Мишка',
  flavorRu: 'Спелая клубника',
  ingredients: [
    'Глюкозный сироп',
    'Сахар',
    'Желатин пищевой',
    'Концентрированный клубничный сок',
    'Лимонная кислота',
    'Карнаубский воск'
  ]
};

export const PELMEN_SHAPE_NAMES_RU: Record<PelmenShape, string> = {
  ear: 'Сибирское «ушко»',
  crescent: 'Полумесяц с косичкой',
  saturn: 'Круглый «Сатурн» с пояском',
  khinkali: 'Мешочек со складками (бууза)',
  rose: 'Фигурный «Розочка»',
  pillow: 'Подушечка с зубчатым краем'
};

export const PELMEN_SIZE_NAMES_RU: Record<PelmenSize, string> = {
  mini: 'Мини («Малютка», 7 г)',
  small: 'Мелкий («Столичный», 11 г)',
  medium: 'Классический («Домашний», 15 г)',
  large: 'Крупный («Богатырский», 22 г)'
};

export const PELMEN_STATE_NAMES_RU: Record<PelmenState, string> = {
  frozen: 'Замороженный (-16 °C)',
  raw: 'Сырой охлаждённый (+4 °C)',
  boiled: 'Отварной горячий (+72 °C)',
  fried: 'Жареный румяный (+78 °C)'
};

export const PELMEN_SIZE_SPECS: Record<PelmenSize, {
  weightKg: number;
  volumeL: number;
  hunger: number;
  energy: number;
  fullnessPerBite: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
}> = {
  mini: { weightKg: 0.007, volumeL: 0.008, hunger: 2.0, energy: 1.0, fullnessPerBite: 0.8, calories: 19, proteins: 0.9, fats: 1.0, carbs: 1.6 },
  small: { weightKg: 0.011, volumeL: 0.012, hunger: 3.2, energy: 1.5, fullnessPerBite: 1.2, calories: 30, proteins: 1.4, fats: 1.5, carbs: 2.5 },
  medium: { weightKg: 0.015, volumeL: 0.016, hunger: 4.5, energy: 2.2, fullnessPerBite: 1.6, calories: 41, proteins: 1.9, fats: 2.1, carbs: 3.5 },
  large: { weightKg: 0.022, volumeL: 0.024, hunger: 6.5, energy: 3.2, fullnessPerBite: 2.4, calories: 60, proteins: 2.8, fats: 3.1, carbs: 5.1 }
};

export const DEFAULT_PELMEN_ATTRIBUTES: PelmenAttributes = {
  shape: 'ear',
  shapeNameRu: 'Сибирское «ушко»',
  size: 'medium',
  sizeNameRu: 'Классический («Домашний», 15 г)',
  state: 'frozen',
  stateNameRu: 'Замороженный (-16 °C)',
  doughColor: '#fef3c7',
  doughNameRu: 'Пшеничное высший сорт на куриных яйцах',
  doughThicknessMm: 1.2,
  fillingRu: 'Рубленая говядина и свиная грудинка с репчатым луком и чёрным перцем',
  fillingColor: '#991b1b',
  fillingRatioPercent: 62,
  moldingMethodRu: 'Ручная лепка защипом «ушко»',
  flourDusting: true,
  butterGlaze: false,
  ingredients: [
    'Говядина охлаждённая',
    'Свинина полужирная',
    'Мука пшеничная хлебопекарная в/с',
    'Лук репчатый свежий',
    'Вода питьевая ледяная',
    'Яйцо куриное пищевое',
    'Соль каменная',
    'Перец чёрный свежемолотый'
  ]
};

export const CHOCOLATE_PACKAGING_SHAPE_NAMES_RU: Record<ChocolatePackagingShape, string> = {
  mini_foil_wrap: 'Мини-обёртка из фольги с манжетой',
  flow_bar: 'Узкий флоу-пак для батончика',
  foil_paper_sleeve: 'Классическая фольга + бумажная обёртка',
  square_flow: 'Квадратный пакет-конверт (кник-пак)',
  triangular_prism: 'Треугольная картонная призма-туба',
  craft_envelope_xl: 'Большой крафт-конверт XXL с фольгой',
  gift_box: 'Подарочная коробка ассорти с коррексом'
};

export function getChocolatePackagingShapeNameRu(shape?: ChocolatePackagingShape): string {
  if (!shape) return 'Шоколадная упаковка';
  return CHOCOLATE_PACKAGING_SHAPE_NAMES_RU[shape] || 'Шоколадная упаковка';
}

export const CHOCOLATE_SHAPE_NAMES_RU: Record<ChocolateShape, string> = {
  classic_bar: 'Классическая дольчатая плитка',
  chunky_bar: 'Батончик с округлыми сегментами',
  square_tile: 'Квадратная плитка (3×3)',
  triangle_prism: 'Треугольная призма с зубцами',
  wafer_stick: 'Вафельно-шоколадная палочка',
  truffle_dome: 'Купольный трюфель',
  praline_heart: 'Фигурное сердечко пралине',
  medallion_coin: 'Шоколадный медальон',
  shell_seashell: 'Морская ракушка пралине',
  diamond_bonbon: 'Огранённый ромб-конфета',
  break_piece: 'Отломанная долька со сколом',
  wave_bar: 'Волнистая рельефная плитка'
};

export const CHOCOLATE_SIZE_NAMES_RU: Record<ChocolateSize, string> = {
  mini: 'Мини (12 г)',
  small: 'Малый батончик (45 г)',
  medium: 'Стандартная плитка (95 г)',
  large: 'Большая плитка (180 г)',
  king: 'Семейный XXL (300 г)'
};

export const CHOCOLATE_SIZE_SPECS: Record<ChocolateSize, {
  weightKg: number;
  volumeL: number;
  hunger: number;
  energy: number;
  biteCount: number;
  fullnessPerBite: number;
  calories: number;
  proteins: number;
  fats: number;
  carbs: number;
  sugars: number;
}> = {
  mini: { weightKg: 0.012, volumeL: 0.012, hunger: 3.5, energy: 4.5, biteCount: 1, fullnessPerBite: 1.5, calories: 65, proteins: 0.8, fats: 4.0, carbs: 6.8, sugars: 5.5 },
  small: { weightKg: 0.045, volumeL: 0.042, hunger: 12, energy: 14, biteCount: 2, fullnessPerBite: 2.5, calories: 235, proteins: 2.8, fats: 13.5, carbs: 25.0, sugars: 21.0 },
  medium: { weightKg: 0.095, volumeL: 0.09, hunger: 24, energy: 26, biteCount: 4, fullnessPerBite: 3.5, calories: 515, proteins: 6.8, fats: 31.0, carbs: 51.0, sugars: 44.0 },
  large: { weightKg: 0.18, volumeL: 0.17, hunger: 42, energy: 44, biteCount: 6, fullnessPerBite: 4.5, calories: 970, proteins: 13.0, fats: 58.0, carbs: 96.0, sugars: 82.0 },
  king: { weightKg: 0.3, volumeL: 0.28, hunger: 68, energy: 65, biteCount: 8, fullnessPerBite: 5.5, calories: 1620, proteins: 21.5, fats: 96.0, carbs: 160.0, sugars: 135.0 }
};

export const DEFAULT_CHOCOLATE_ATTRIBUTES: ChocolateAttributes = {
  shape: 'classic_bar',
  shapeNameRu: 'Классическая дольчатая плитка',
  size: 'medium',
  sizeNameRu: 'Стандартная плитка (95 г)',
  outerMaterialRu: 'Классический молочный шоколад (36% какао на цельном молоке)',
  outerColor: '#6b3e26',
  outerColorNameRu: 'Тёпло-коричневый (молочный шоколад)',
  innerMaterialRu: 'Однородный цельный молочный шоколад с бурбонской ванилью',
  innerColor: '#7c4a2d',
  innerColorNameRu: 'Карамельно-шоколадный',
  hasFilling: false,
  cocoaPercent: 36,
  flavorRu: 'Нежный сливочный какао с ванилью',
  surfaceTexture: 'smooth',
  ingredients: [
    'Сахар тростниковый',
    'Масло какао натуральное',
    'Молоко сухое цельное (21%)',
    'Какао тёртое',
    'Эмульгатор лецитин соевый',
    'Натуральный экстракт бурбонской ванили'
  ]
};

export const ITEM_CATALOG: Record<string, ItemDefinition> = {
  // === FOOD (ЕДА) ===
  apple: {
    itemId: 'apple',
    name: 'Crisp Red Apple',
    nameRu: 'Спелое яблоко',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Juicy natural fruit. Restores a bit of hunger and thirst.',
    descriptionRu: 'Сочный натуральный фрукт. Восстанавливает немного сытости и утоляет легкую жажду.',
    effects: { hunger: 18, thirst: 12, health: 4 },
    weight: 0.15,
    usable: true,
    biteCount: 8,
    biteDuration: 0.8,
    leftoverId: 'apple_core',
    leftoverNameRu: 'Огрызок яблока',
    fullnessPerBite: 2,
    tasteMessages: ['Хрустящий сладкий укус...', 'Сок брызжет при укусе...', 'Сладкий натуральный вкус...', 'Кислинка освежает рецепторы...', 'Сочная мякоть яблока...', 'Хруст свежести...', 'Приятная сладость...', 'Остался только огрызок!']
  },
  // === FROZEN MEATS, SEAFOOD & GROCERIES (-16°C) ===
  beef_minced: {
    itemId: 'beef_minced',
    name: 'Minced Beef (1kg)',
    nameRu: 'Фарш говяжий (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen fresh minced beef on a sealed tray (-16°C). High calories when cooked.',
    descriptionRu: 'Свежий замороженный говяжий фарш на подложке (-16°C). Сытная основа для блюд.',
    effects: { hunger: 90, health: 10, energy: 20 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 5,
    tasteMessages: ['Ледяной фарш обжигает язык...', 'Холодный кусочек мяса...']
  },
  pork_minced: {
    itemId: 'pork_minced',
    name: 'Minced Pork (1kg)',
    nameRu: 'Фарш свиной (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen fresh minced pork on a sealed tray (-16°C).',
    descriptionRu: 'Свежий замороженный свиной фарш на подложке (-16°C).',
    effects: { hunger: 85, health: 8, energy: 20 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 4,
    tasteMessages: ['Ледяной фарш обжигает язык...']
  },
  chicken_minced: {
    itemId: 'chicken_minced',
    name: 'Minced Chicken (1kg)',
    nameRu: 'Фарш куриный (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen tender minced chicken breast (-16°C).',
    descriptionRu: 'Свежий замороженный куриный фарш на подложке (-16°C).',
    effects: { hunger: 75, health: 12, energy: 15 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 4
  },
  turkey_minced: {
    itemId: 'turkey_minced',
    name: 'Minced Turkey (1kg)',
    nameRu: 'Фарш индюшачий (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen dietary turkey mince (-16°C).',
    descriptionRu: 'Диетический замороженный фарш из индейки (-16°C).',
    effects: { hunger: 80, health: 15, energy: 15 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 4,
    attributes: {
      varietyRu: 'Фарш из грудки индейки',
      ingredients: ['Филе грудки индейки охлаждённое'],
      preparationMethod: 'Измельчение на мясорубке (решётка 4 мм), шоковая заморозка',
      purpose: 'Для диетических котлет, тефтелей и начинки',
      state: 'frozen',
      stateNameRu: 'Замороженный (-16 °C)'
    }
  },
  minced_meat_mixed: {
    itemId: 'minced_meat_mixed',
    name: 'Mixed Minced Meat (1kg)',
    nameRu: 'Фарш домашний (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen mixed beef and pork mince (-16°C).',
    descriptionRu: 'Замороженный домашний фарш (говядина и свинина) (-16°C).',
    effects: { hunger: 90, health: 10, energy: 20 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 5,
    attributes: {
      varietyRu: 'Фарш «Домашний» (говядина 55% / свинина 45%)',
      ingredients: ['Говядина тазобедренная', 'Свинина полужирная'],
      preparationMethod: 'Крупный помол и смешивание в пропорции 55/45, шоковая заморозка',
      purpose: 'Для котлет, пельменей, фрикаделек и запеканок',
      state: 'frozen',
      stateNameRu: 'Замороженный (-16 °C)'
    }
  },
  beef_rump_large: {
    itemId: 'beef_rump_large',
    name: 'Beef Rump Cut (1.5kg)',
    nameRu: 'Говяжий окрок (1.5 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Deep frozen cut of prime beef rump (-16°C).',
    descriptionRu: 'Крупный замок свежей говядины глубокой заморозки (-16°C).',
    effects: { hunger: 120, health: 15, energy: 30 },
    weight: 1.5,
    usable: true,
    biteCount: 30,
    biteDuration: 1.2,
    fullnessPerBite: 4,
    attributes: {
      varietyRu: 'Отруб говяжьего оковалка бескостный',
      ingredients: ['Говядина (тазобедренная часть)'],
      preparationMethod: 'Обвалка и зачистка от плёнок, глубокая заморозка',
      purpose: 'Для стейков, запекания, тушения и наваристых бульонов',
      state: 'frozen',
      stateNameRu: 'Замороженный (-16 °C)'
    }
  },
  chicken_breast_large: {
    itemId: 'chicken_breast_large',
    name: 'Chicken Breast Fillet (1kg)',
    nameRu: 'Куриное филе (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen chicken breast fillets (-16°C).',
    descriptionRu: 'Замороженное белое куриное филе (-16°C).',
    effects: { hunger: 80, health: 15, energy: 20 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 4,
    attributes: {
      varietyRu: 'Филе грудки цыплёнка-бройлера без кожи',
      ingredients: ['Куриная грудка (белое мясо)'],
      preparationMethod: 'Разделка тушки, снятие кожи и заморозка',
      purpose: 'Для жарки, варки, бульонов и рубленых котлет',
      state: 'frozen',
      stateNameRu: 'Замороженное (-16 °C)'
    }
  },
  chicken_thighs_medium: {
    itemId: 'chicken_thighs_medium',
    name: 'Chicken Thighs Pack (1kg)',
    nameRu: 'Куриные бедра (1 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen juicy chicken thighs (-16°C).',
    descriptionRu: 'Сочные замороженные куриные бедра (-16°C).',
    effects: { hunger: 85, health: 12, energy: 20 },
    weight: 1.0,
    usable: true,
    biteCount: 20,
    biteDuration: 1.0,
    fullnessPerBite: 4,
    attributes: {
      varietyRu: 'Бедро цыплёнка на кости с кожей',
      ingredients: ['Куриное бедро (красное мясо)'],
      preparationMethod: 'Порционная разделка и охлаждение до -16 °C',
      purpose: 'Для запекания в духовке, тушения и жарки на сковороде',
      state: 'frozen',
      stateNameRu: 'Замороженные (-16 °C)'
    }
  },
  pork_ribs_medium: {
    itemId: 'pork_ribs_medium',
    name: 'Pork Ribs Rack (1.2kg)',
    nameRu: 'Свиные ребрышки (1.2 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen rack of pork ribs (-16°C).',
    descriptionRu: 'Замороженные свиные ребрышки в вакууме (-16°C).',
    effects: { hunger: 100, health: 10, energy: 25 },
    weight: 1.2,
    usable: true,
    biteCount: 25,
    biteDuration: 1.1,
    fullnessPerBite: 4
  },
  salmon_steak: {
    itemId: 'salmon_steak',
    name: 'Atlantic Salmon Steaks (0.8kg)',
    nameRu: 'Стейки лосося (0.8 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen wild salmon steaks (-16°C). High omega-3.',
    descriptionRu: 'Замороженные стейки дикого лосося (-16°C). Богаты Омега-3.',
    effects: { hunger: 75, health: 25, energy: 18 },
    weight: 0.8,
    usable: true,
    biteCount: 16,
    biteDuration: 1.0,
    fullnessPerBite: 5
  },
  cod_fillet: {
    itemId: 'cod_fillet',
    name: 'Cod Fillet Block (0.8kg)',
    nameRu: 'Филе трески (0.8 кг)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Frozen white cod fillet block (-16°C).',
    descriptionRu: 'Замороженное филе атлантической трески (-16°C).',
    effects: { hunger: 65, health: 20, energy: 15 },
    weight: 0.8,
    usable: true,
    biteCount: 16,
    biteDuration: 1.0,
    fullnessPerBite: 4
  },
  // === UNIFIED PLANT BRANCH / CLUSTER / BUNCH (ВЕТКА / ГРОЗДЬ / ПУЧОК) ===
  plant_branch: {
    itemId: 'plant_branch',
    name: 'Plant Branch',
    nameRu: 'Ветка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Natural plant branch, twig, vine, or cluster that can carry fruits, berries, vegetables, or mushrooms.',
    descriptionRu: 'Растительная ветка, веточка или гроздь с размером, материалом и прикреплёнными плодами. Плоды можно срывать или срезать ножом.',
    effects: {},
    weight: 0.01,
    volume: 0.02,
    usable: false,
    branchAttributes: buildBranchAttributes()
  },
  medkit: {
    itemId: 'medkit',
    name: 'First Aid Medical Kit',
    nameRu: 'Большая автомобильная аптечка',
    category: 'med',
    maxStack: 1,
    icon: '',
    description: 'Complete emergency trauma kit with bandages, antiseptic and coagulants.',
    descriptionRu: 'Комплект первой помощи: бинты, антисептик, жгут и обеззараживатель.',
    effects: { health: 65, energy: 20 },
    weight: 0.8,
    usable: true,
    biteCount: 4,
    leftoverId: 'medkit_empty',
    leftoverNameRu: 'Пустая коробка аптечки'},
  bandage: {
    itemId: 'bandage',
    name: 'Sterile Gauze Bandage',
    nameRu: 'Стерильный медицинский бинт',
    category: 'med',
    maxStack: 1,
    icon: '',
    description: 'Quick dressing to patch minor scrapes and car collision cuts.',
    descriptionRu: 'Быстрая повязка для остановки кровотечения и лечения ушибов.',
    effects: { health: 25 },
    weight: 0.1,
    usable: true,
    biteCount: 4
  },
  splint: {
    itemId: 'splint',
    name: 'Medical Splint',
    nameRu: 'Медицинская фиксирующая шина',
    category: 'med',
    maxStack: 1,
    icon: '',
    description: 'Rigid orthopedic splint designed to immobilize and treat bone fractures.',
    descriptionRu: 'Жесткая медицинская шина для фиксации и лечения переломов костей.',
    effects: { health: 10 },
    weight: 0.4,
    usable: true,
    biteCount: 1
  },

  // === TOOLS & VALUABLES (ИНСТРУМЕНТЫ И ЦЕННОСТИ) ===
  wallet: {
    itemId: 'wallet',
    name: 'Leather Wallet',
    nameRu: 'Кожаный бумажник',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Bifold leather wallet. Stores banknotes, coins, and small papers without cluttering pockets.',
    descriptionRu: 'Компактный кожаный кошелек. Вмещает банкноты, монеты и мелочь, освобождая карманы.',
    effects: {},
    weight: 0.12,
    volume: 0.35,
    usable: false,
    isContainer: true,
    containerCapacityL: 0.8,
    maxContainedItemVolumeL: 0.1,
    maxContainedWeightKg: 2.5,
    allowedItemCategories: ['valuable', 'misc']
  },
  plastic_bag_small: {
    itemId: 'plastic_bag_small',
    name: 'Small Carrier Bag (5L)',
    nameRu: 'Малый пакет "Майка" (5л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact white HDPE carrier bag with handles for light daily groceries.',
    descriptionRu: 'Компактный полиэтиленовый пакет "майка" с ручками (5л) для небольших покупок.',
    effects: {},
    weight: 0.012,
    volume: 0.05,
    usable: false,
    isContainer: true,
    containerCapacityL: 5.0,
    maxContainedItemVolumeL: 4.2,
    maxContainedWeightKg: 6.0,
    packagingSize: 'small',
    packagingShape: 'tshirt_carrier',
    packagingShapeNameRu: 'Пакет-майка с петлевыми ручками',
    materialFinish: 'frosted',
    closureType: 'open_handles',
    capColor: '#2563eb',
    containerTintColor: '#f8fafc',
    labelColor: '#2563eb',
    labelAccentColor: '#60a5fa',
    labelPaperColor: '#ffffff',
    labelText: 'МАРКЕТ'
  },
  plastic_bag: {
    itemId: 'plastic_bag',
    name: 'Plastic Shopping Bag',
    nameRu: 'Пакет "Майка"',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Durable white plastic bag for carrying bulky groceries, auto parts and supplies.',
    descriptionRu: 'Белый полиэтиленовый пакет "майка" с ручками для покупок и габаритных предметов.',
    effects: {},
    weight: 0.02,
    volume: 0.08,
    usable: false,
    isContainer: true,
    containerCapacityL: 12.0,
    maxContainedItemVolumeL: 10.0,
    maxContainedWeightKg: 12.0,
    packagingSize: 'medium',
    packagingShape: 'tshirt_carrier',
    packagingShapeNameRu: 'Пакет-майка с петлевыми ручками',
    materialFinish: 'frosted',
    closureType: 'open_handles',
    capColor: '#0284c7',
    containerTintColor: '#f8fafc',
    labelColor: '#0284c7',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'МАГАЗИН'
  },
  plastic_bag_large: {
    itemId: 'plastic_bag_large',
    name: 'Large Carrier Bag (18L)',
    nameRu: 'Большой пакет "Майка" (18л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Extra-large reinforced plastic grocery bag with handles for heavy bulk loads.',
    descriptionRu: 'Вместительный усиленный пакет "майка" XL (18л) для крупных покупок.',
    effects: {},
    weight: 0.028,
    volume: 0.11,
    usable: false,
    isContainer: true,
    containerCapacityL: 18.0,
    maxContainedItemVolumeL: 15.0,
    maxContainedWeightKg: 18.0,
    packagingSize: 'large',
    packagingShape: 'tshirt_carrier',
    packagingShapeNameRu: 'Пакет-майка с петлевыми ручками',
    materialFinish: 'frosted',
    closureType: 'open_handles',
    capColor: '#1d4ed8',
    containerTintColor: '#eff6ff',
    labelColor: '#1d4ed8',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#ffffff',
    labelText: 'ОПТ-МАРКЕТ'
  },
  cash: {
    itemId: 'cash',
    name: 'Banknotes Cash ($)',
    nameRu: 'Наличные деньги ($)',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Currency used to buy drinks and snacks from vending machines and city kiosks.',
    descriptionRu: 'Деньги для покупок в торговых автоматах, кафе и уличных ларьках.',
    effects: {},
    weight: 0.0,
    usable: false
  },
  cash_5000: {
    itemId: 'cash_5000',
    name: 'Banknote $5000',
    nameRu: 'Купюра 5000 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Large banknote of 5000 Rubles. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Крупная купюра номиналом в 5000 ₽. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_2000: {
    itemId: 'cash_2000',
    name: 'Banknote $2000',
    nameRu: 'Купюра 2000 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of 2000 Rubles (Vladivostok). Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в 2000 ₽ (Владивосток). Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_1000: {
    itemId: 'cash_1000',
    name: 'Banknote $1000',
    nameRu: 'Купюра 1000 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of 1000 Rubles. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в 1000 ₽. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_500: {
    itemId: 'cash_500',
    name: 'Banknote $500',
    nameRu: 'Купюра 500 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of 500 Rubles. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в 500 ₽. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_200: {
    itemId: 'cash_200',
    name: 'Banknote $200',
    nameRu: 'Купюра 200 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of 200 Rubles (Sevastopol). Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в 200 ₽ (Севастополь). Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_100: {
    itemId: 'cash_100',
    name: 'Banknote $100',
    nameRu: 'Купюра 100 ₽',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of $100. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в $100. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_50: {
    itemId: 'cash_50',
    name: 'Banknote $50',
    nameRu: 'Купюра $50',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Banknote of $50. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в $50. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  cash_10: {
    itemId: 'cash_10',
    name: 'Banknote $10',
    nameRu: 'Купюра $10',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Small banknote of $10. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Купюра номиналом в $10. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.001,
    usable: true
  },
  coin_10: {
    itemId: 'coin_10',
    name: 'Coin $10',
    nameRu: 'Монета $10',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Heavy metallic coin of $10. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Тяжелая металлическая монета номиналом в $10. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.01,
    usable: true
  },
  coin_5: {
    itemId: 'coin_5',
    name: 'Coin $5',
    nameRu: 'Монета $5',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Metallic coin of $5. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Металлическая монета номиналом в $5. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.008,
    usable: true
  },
  coin_2: {
    itemId: 'coin_2',
    name: 'Coin $2',
    nameRu: 'Монета $2',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Metallic coin of $2. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Металлическая монета номиналом в $2. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.006,
    usable: true
  },
  coin_1: {
    itemId: 'coin_1',
    name: 'Coin $1',
    nameRu: 'Монета $1',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Metallic coin of $1. Double click or use to deposit into your cash wallet.',
    descriptionRu: 'Металлическая монета номиналом в $1. Используйте, чтобы положить её в кошелёк.',
    effects: {},
    weight: 0.005,
    usable: true
  },
  // === AUTOMOTIVE KEYS & DOCUMENTS ===
  car_key: {
    itemId: 'car_key',
    name: 'Car Key Fob',
    nameRu: 'Ключ от автомобиля',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Remote key fob for locking and unlocking your personal vehicle. Press E while holding in hands or use from inventory near car.',
    descriptionRu: 'Электронный ключ с пультом сигнализации. Активируйте в активной руке (ПКМ / удержание) или из инвентаря для управления замками и системами авто.',
    effects: {},
    weight: 0.08,
    usable: true
  },
  car_key_classic: {
    itemId: 'car_key_classic',
    name: 'Mechanical Ignition Key',
    nameRu: 'Ключ зажигания (Классика)',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Traditional metal ignition key with polymer grip for classic and utility vehicles.',
    descriptionRu: 'Классический металлический ключ зажигания с рельефной пластиковой головкой.',
    effects: {},
    weight: 0.05,
    usable: true
  },
  car_key_flip: {
    itemId: 'car_key_flip',
    name: 'Folding Flip Key Fob',
    nameRu: 'Выкидной ключ-брелок',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Modern switchblade flip-key with integrated central locking remote buttons.',
    descriptionRu: 'Современный выкидной ключ со складным стальным лезвием и пультом центрального замка.',
    effects: {},
    weight: 0.09,
    usable: true
  },
  car_key_smart: {
    itemId: 'car_key_smart',
    name: 'Smart Keyless-Go Fob',
    nameRu: 'Премиальный смарт-ключ',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Aerodynamic smart key fob with remote engine start, central lock, and headlights control.',
    descriptionRu: 'Премиальный электронный смарт-ключ с дистанционным автозапуском двигателя [] и управлением фарами [].',
    effects: {},
    weight: 0.1,
    usable: true
  },
  car_key_display: {
    itemId: 'car_key_display',
    name: 'Interactive Smart Display Key',
    nameRu: 'Интерактивный Smart Display Key',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Ultra-luxury high-tech display key with touch interface, vehicle telemetry, remote start, and light show.',
    descriptionRu: 'Эксклюзивный цифровой смарт-ключ с цветным дисплеем, телеметрией, автозапуском и дистанционным освещением.',
    effects: {},
    weight: 0.12,
    usable: true
  },
  car_key_gold: {
    itemId: 'car_key_gold',
    name: 'Golden Ignition Key',
    nameRu: 'Золотой ключ зажигания',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Traditional heavy gold-plated key. Perfect for vintage and classic passenger cars. Must be inserted into the ignition slot inside the vehicle.',
    descriptionRu: 'Классический латунный золотой ключ. Подходит для различных отечественных и зарубежных ретро-машин. Вставляется в щель зажигания.',
    effects: {},
    weight: 0.05,
    usable: true
  },
  car_key_iron: {
    itemId: 'car_key_iron',
    name: 'Iron Ignition Key',
    nameRu: 'Железный ключ зажигания',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Heavy old-school iron utility key. Essential for agricultural tractors and old-school cargo trucks. Must be inserted into the ignition slot.',
    descriptionRu: 'Старый тракторный/грузовой железный ключ. Необходим для специальной и грузовой техники. Вставляется в замочную скважину зажигания.',
    effects: {},
    weight: 0.06,
    usable: true
  },
  car_pts: {
    itemId: 'car_pts',
    name: 'Vehicle Title (PTS)',
    nameRu: 'Паспорт ТС (ПТС)',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Official Passport of Vehicle Construction proving vehicle registration and factory specifications.',
    descriptionRu: 'Официальный паспорт транспортного средства (ПТС) с указанием параметров, VIN-кода и права собственности.',
    effects: {},
    weight: 0.05,
    usable: true
  },
  car_tech_passport: {
    itemId: 'car_tech_passport',
    name: 'Vehicle Registration Card (STS)',
    nameRu: 'Техпаспорт (СТС)',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Laminated Certificate of Vehicle Registration required for lawful driving in the city.',
    descriptionRu: 'Свидетельство о регистрации ТС (Техпаспорт / СТС). Содержит госномер, данные владельца и параметры авто.',
    effects: {},
    weight: 0.03,
    usable: true
  },
  car_contract_dkp: {
    itemId: 'car_contract_dkp',
    name: 'Vehicle Purchase Contract (DKP)',
    nameRu: 'Договор купли-продажи ТС (ДКП)',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Written purchase and sale contract for the vehicle with transaction price and signatures.',
    descriptionRu: 'Договор купли-продажи транспортного средства с указанием стоимости, VIN-кода и подписей сторон.',
    effects: {},
    weight: 0.04,
    usable: true
  },

  // === REAL ESTATE KEYS & PROPERTY DEEDS (НЕДВИЖИМОСТЬ И КВАРТИРЫ) ===
  apartment_key: {
    itemId: 'apartment_key',
    name: 'Apartment Steel Key',
    nameRu: 'Ключ от квартиры',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Precision milled steel key with engraved lock code. Unlocks the front door of your apartment.',
    descriptionRu: 'Фрезерованный стальной ключ с гравировкой замка. Отпирает и запирает входную дверь вашей квартиры.',
    effects: {},
    weight: 0.04,
    volume: 0.05,
    usable: true
  },
  apartment_key_spare: {
    itemId: 'apartment_key_spare',
    name: 'Spare Apartment Key (Sealed)',
    nameRu: 'Дубликат ключа в пенале',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Official backup duplicate key sealed in a brass case with tamper-evident seal.',
    descriptionRu: 'Официальный запасной дубликат ключа в опечатанном латунном пенале с пломбой.',
    effects: {},
    weight: 0.06,
    volume: 0.08,
    usable: true
  },
  property_deed_egrn: {
    itemId: 'property_deed_egrn',
    name: 'EGRN Property Deed',
    nameRu: 'Выписка из ЕГРН о праве собственности',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Official State Cadastral Register extract confirming full legal ownership of the residential property.',
    descriptionRu: 'Официальная выписка из ЕГРН с гербовой печатью, подтверждающая право собственности на квартиру.',
    effects: {},
    weight: 0.05,
    volume: 0.1,
    usable: true
  },
  property_contract_dkp: {
    itemId: 'property_contract_dkp',
    name: 'Property Purchase Agreement (DKP)',
    nameRu: 'Договор купли-продажи квартиры (ДКП)',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Notarized contract of sale with state registration stamps and notary seal.',
    descriptionRu: 'Нотариально заверенный договор купли-продажи жилого помещения с отметкой Единого Реестра.',
    effects: {},
    weight: 0.06,
    volume: 0.12,
    usable: true
  },
  property_tech_passport: {
    itemId: 'property_tech_passport',
    name: 'BTI Technical Passport',
    nameRu: 'Технический паспорт БТИ',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Technical certificate with architectural floor plan, room layout dimensions and engineering conduits.',
    descriptionRu: 'Технический паспорт помещения БТИ с поэтажным планом, площадями комнат и схемами коммуникаций.',
    effects: {},
    weight: 0.08,
    volume: 0.15,
    usable: true
  },

  repair_kit: {
    itemId: 'repair_kit',
    name: 'Vehicle Repair Toolbox',
    nameRu: 'Набор автоинструментов',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Wrench and auto parts kit to repair engine damage and body crumple.',
    descriptionRu: 'Набор ключей и запчастей для полевого ремонта кузова и двигателя авто.',
    effects: {},
    weight: 2.5,
    usable: true
  },
  flashlight: {
    itemId: 'flashlight',
    name: 'LED Flashlight',
    nameRu: 'Тактический LED-фонарик',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Handheld bright flashlight for navigating dark alleyways and buildings at night.',
    descriptionRu: 'Яркий ручной фонарь для темных улиц, переулков и подъездов ночью.',
    effects: {},
    weight: 0.3,
    usable: true
  },
  car_battery: {
    itemId: 'car_battery',
    name: 'Spare Car Battery',
    nameRu: 'Запасной аккумулятор',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty lead-acid battery to power vehicle electronics.',
    descriptionRu: 'Надежный свинцово-кислотный аккумулятор для бортовой сети авто.',
    effects: {},
    weight: 12.0,
    usable: true
  },
  extinguisher: {
    itemId: 'extinguisher',
    name: 'Car Fire Extinguisher',
    nameRu: 'Автоогнетушитель',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Dry chemical foam extinguisher (100 foam charges). Hold down use/attack button to spray a continuous foam stream to extinguish fires.',
    descriptionRu: 'Порошковый автоогнетушитель (100 зарядов пены). Удерживайте кнопку применения/атаки для непрерывной струи пены и тушения огня.',
    effects: {},
    weight: 2.0,
    usable: true,
    biteCount: 100,
    biteDuration: 0.1,
    leftoverId: 'extinguisher_empty',
    leftoverNameRu: 'Пустой огнетушитель'},
  extinguisher_empty: {
    itemId: 'extinguisher_empty',
    name: 'Empty Fire Extinguisher',
    nameRu: 'Пустой огнетушитель',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Depleted steel fire extinguisher cylinder.',
    descriptionRu: 'Пустой стальной баллон из-под огнетушителя.',
    effects: {},
    weight: 1.2,
    usable: false
  },
  banana: {
    itemId: 'banana',
    name: 'Fresh Banana',
    nameRu: 'Спелый банан',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Rich in potassium and natural energy.',
    descriptionRu: 'Сладкий спелый банан. Быстро насыщает организм калием и энергией.',
    effects: { hunger: 20, energy: 15 },
    weight: 0.15,
    usable: true,
    biteCount: 5,
    biteDuration: 0.6,
    leftoverId: 'banana_peel',
    leftoverNameRu: 'Банановая кожура',
    fullnessPerBite: 2,
    tasteMessages: ['Сладкая банановая мякоть...', 'Мягкий питательный фрукт...']
  },

  // === NEW PHARMACY ITEMS ===
  thermometer: {
    itemId: 'thermometer',
    name: 'Digital Medical Thermometer',
    nameRu: 'Электронный термометр',
    category: 'medical',
    maxStack: 1,
    icon: '',
    description: 'Accurately measures body temperature in Celsius.',
    descriptionRu: 'Быстро измеряет точную температуру тела.',
    effects: {},
    weight: 0.05,
    usable: false
  },

  // === NEW ELECTRONICS & GADGETS ===
  powerbank: {
    itemId: 'powerbank',
    name: '20000mAh Power Bank',
    nameRu: 'Повербанк 20 000 мАч',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'High capacity battery for charging portable devices.',
    descriptionRu: 'Портативный аккумулятор высокой емкости с быстрой зарядкой.',
    effects: {},
    weight: 0.4,
    usable: false
  },
  smart_watch: {
    itemId: 'smart_watch',
    name: 'Smart Tactical Watch',
    nameRu: 'Тактические смарт-часы',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Waterproof watch tracking pulse, steps, and ambient temperature.',
    descriptionRu: 'Ударопрочные часы с датчиками пульса, температуры и шагомером.',
    effects: {},
    weight: 0.1,
    usable: false
  },
  walkie_talkie: {
    itemId: 'walkie_talkie',
    name: 'Long-Range Walkie Talkie',
    nameRu: 'Рация дальнего действия',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Two-way radio for shortwave city communications.',
    descriptionRu: 'Портативная рация с чистым сигналом на расстоянии до 5 км.',
    effects: {},
    weight: 0.25,
    usable: false
  },
  headphones: {
    itemId: 'headphones',
    name: 'Wireless ANC Headphones',
    nameRu: 'Беспроводные наушники ANC',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'High-fidelity audio with active noise cancellation.',
    descriptionRu: 'Накладные наушники с активным шумоподавлением и чистым звуком.',
    effects: {},
    weight: 0.25,
    usable: false
  },

  // === UNIFIED PHONE & HARDWARE COMPONENTS (ТЕЛЕФОН И КОМПЛЕКТУЮЩИЕ) ===
  phone: {
    itemId: 'phone',
    name: 'Phone',
    nameRu: 'Телефон',
    category: 'electronics',
    maxStack: 1,
    icon: '',
    description: 'Mobile phone chassis with typed hardware slots holding real component items. Specs, weight, and capabilities are computed live from installed slot items.',
    descriptionRu: 'Корпус мобильного телефона со слотами под реальные комплектующие. Все характеристики, вес и возможности вычисляются из предметов в слотах.',
    effects: {},
    weight: 0.221,
    volume: 0.18,
    usable: true,
    phoneAttributes: buildPhoneAttributes('aura_pro')
  },
  hw_display: {
    itemId: 'hw_display',
    name: 'Display',
    nameRu: 'Дисплей',
    category: 'electronics',
    maxStack: 4,
    icon: '',
    description: 'Electronic display module (OLED/AMOLED/IPS/LCD). Materials, connector, model, color, specs, and dimensions are stored in attributes.',
    descriptionRu: 'Дисплейный модуль. Материал, интерфейс подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.042,
    volume: 0.02,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_display
  },
  hw_cpu: {
    itemId: 'hw_cpu',
    name: 'Processor (CPU / SoC)',
    nameRu: 'Процессор',
    category: 'electronics',
    maxStack: 8,
    icon: '',
    description: 'Processor / SoC chip. Architecture, material, BGA/socket connection, brand, model, color, specs, and dimensions are stored in attributes.',
    descriptionRu: 'Центральный процессор (CPU / SoC). Материал, способ подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.004,
    volume: 0.002,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_cpu
  },
  hw_ram: {
    itemId: 'hw_ram',
    name: 'RAM Module',
    nameRu: 'Оперативная память (RAM)',
    category: 'electronics',
    maxStack: 8,
    icon: '',
    description: 'Random Access Memory module (LPDDR / DDR). Material, interface, model, color, capacity/speed specs, and size are stored in attributes.',
    descriptionRu: 'Модуль оперативной памяти (RAM). Материал, способ подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.002,
    volume: 0.001,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_ram
  },
  hw_ssd: {
    itemId: 'hw_ssd',
    name: 'SSD Storage',
    nameRu: 'SSD-накопитель',
    category: 'electronics',
    maxStack: 6,
    icon: '',
    description: 'Solid-state storage drive (NVMe / UFS / SATA SSD). Material, connector, model, color, capacity/speed specs, and dimensions are stored in attributes.',
    descriptionRu: 'Твердотельный накопитель (SSD / Flash). Материал, интерфейс подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.003,
    volume: 0.002,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_ssd
  },
  hw_hdd: {
    itemId: 'hw_hdd',
    name: 'Hard Disk Drive (HDD)',
    nameRu: 'Жёсткий диск (HDD)',
    category: 'electronics',
    maxStack: 4,
    icon: '',
    description: 'Magnetic hard disk drive (2.5" / 3.5"). Material, SATA/SAS interface, model, color, capacity/RPM specs, and size are stored in attributes.',
    descriptionRu: 'Жёсткий магнитный диск (HDD). Материал корпуса, интерфейс подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.095,
    volume: 0.05,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_hdd
  },
  hw_battery: {
    itemId: 'hw_battery',
    name: 'Battery',
    nameRu: 'Аккумулятор',
    category: 'electronics',
    maxStack: 4,
    icon: '',
    description: 'Rechargeable battery pack (Li-Pol / Li-Ion). Chemistry/materials, connector, model, color, mAh/Wh specs, and dimensions are stored in attributes.',
    descriptionRu: 'Аккумуляторная батарея. Материал, способ подключения, модель, RGB-цвет, ёмкость/напряжение и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.064,
    volume: 0.022,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_battery
  },
  hw_motherboard: {
    itemId: 'hw_motherboard',
    name: 'Motherboard',
    nameRu: 'Системная плата',
    category: 'electronics',
    maxStack: 4,
    icon: '',
    description: 'Main logic board / motherboard. PCB material, connectors, model, color, layer/bus specs, and dimensions are stored in attributes.',
    descriptionRu: 'Системная (материнская) плата. Материал текстолита, разъёмы подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.024,
    volume: 0.012,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_motherboard
  },
  hw_camera: {
    itemId: 'hw_camera',
    name: 'Camera Module',
    nameRu: 'Модуль камеры',
    category: 'electronics',
    maxStack: 6,
    icon: '',
    description: 'Optical camera sensor module. Materials, MIPI CSI flex connector, model, color, megapixel/OIS specs, and dimensions are stored in attributes.',
    descriptionRu: 'Оптический модуль камеры. Материал, интерфейс подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.018,
    volume: 0.007,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_camera
  },
  hw_modem: {
    itemId: 'hw_modem',
    name: 'Modem / Radio Module',
    nameRu: 'Модем / Радиомодуль',
    category: 'electronics',
    maxStack: 8,
    icon: '',
    description: 'Wireless cellular/Wi-Fi/Bluetooth radio modem module. Material, BGA/RF connectors, model, color, specs, and dimensions are stored in attributes.',
    descriptionRu: 'Модем и радиомодуль связи (5G/LTE/Wi-Fi/BT). Материал, подключение, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.005,
    volume: 0.002,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_modem
  },
  hw_speaker: {
    itemId: 'hw_speaker',
    name: 'Speaker / Haptic Module',
    nameRu: 'Динамик / Вибромодуль',
    category: 'electronics',
    maxStack: 6,
    icon: '',
    description: 'Acoustic speaker and linear haptic actuator module. Material, connector, model, color, power specs, and dimensions are stored in attributes.',
    descriptionRu: 'Динамик и вибромотор. Материал, способ подключения, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.009,
    volume: 0.003,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_speaker
  },
  hw_charging_port: {
    itemId: 'hw_charging_port',
    name: 'Charging Port',
    nameRu: 'Разъём питания',
    category: 'electronics',
    maxStack: 6,
    icon: '',
    description: 'Power/data charging port flex assembly (USB-C / Micro-USB). Material, connector, model, color, PD specs, and dimensions are stored in attributes.',
    descriptionRu: 'Разъём питания и контроллер зарядки. Материал, подключение, модель, RGB-цвет, характеристики и размеры заданы в атрибутах.',
    effects: {},
    weight: 0.006,
    volume: 0.002,
    usable: false,
    hardwareAttributes: DEFAULT_HARDWARE_COMPONENTS.hw_charging_port
  },

  // === NEW CLOTHING & GEAR ===
  sneakers: {
    itemId: 'sneakers',
    name: 'Athletic Running Sneakers',
    nameRu: 'Кроссовки "Urban Sprint"',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Lightweight cushioned shoes for fast sprinting and comfort.',
    descriptionRu: 'Легкие кроссовки с амортизацией для быстрого бега по асфальту.',
    effects: {},
    weight: 0.6,
    usable: true
  },
  sunglasses: {
    itemId: 'sunglasses',
    name: 'Polarized Sunglasses',
    nameRu: 'Поляризационные очки',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Protects vision from harsh sunlight and glare.',
    descriptionRu: 'Стильные темные очки с защитой от ультрафиолета и бликов.',
    effects: {},
    weight: 0.05,
    usable: false
  },
  backpack_travel: {
    itemId: 'backpack_travel',
    name: 'Urban Tactical Backpack',
    nameRu: 'Городской рюкзак (35L)',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty waterproof backpack with reinforced straps.',
    descriptionRu: 'Вместительный прочный рюкзак с водоотталкивающей пропиткой.',
    effects: {},
    weight: 0.8,
    volume: 3.0,
    usable: true,
    isContainer: true,
    containerCapacityL: 35.0,
    maxContainedItemVolumeL: 22.0,
    maxContainedWeightKg: 30.0
  },
  zippo_lighter: {
    itemId: 'zippo_lighter',
    name: 'Windproof Brass Lighter',
    nameRu: 'Бензиновая зажигалка Zippo',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Reliable windproof flint lighter with metal flip top. Can ignite fuel, oil puddles or leaks (30 uses).',
    descriptionRu: 'Надежная бензиновая зажигалка (30 использования). Позволяет поджигать пролитый бензин, масло и горючие подтёки.',
    effects: {},
    weight: 0.08,
    usable: true,
    biteCount: 30,
    biteDuration: 0.3,
    leftoverId: 'zippo_empty',
    leftoverNameRu: 'Пустая зажигалка Zippo'},
  zippo_empty: {
    itemId: 'zippo_empty',
    name: 'Empty Zippo Lighter',
    nameRu: 'Пустая зажигалка Zippo',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Zippo lighter out of fuel and flint.',
    descriptionRu: 'Пустая зажигалка Zippo без бензина и кремня.',
    effects: {},
    weight: 0.08,
    usable: false
  },
  sandbag: {
    itemId: 'sandbag',
    name: 'Bag of Sand (1kg)',
    nameRu: 'Мешок песка (1 кг)',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Burlap sack with 1 kg of silica sand. Extinguishes small flames and absorbs fuel, oil, and antifreeze spills.',
    descriptionRu: 'Мешок с просеянным песком (1 кг). При активации рассыпает песок перед собой, высушивая пятна бензина, масла, антифриза и туша пламя.',
    effects: {},
    weight: 1.0,
    volume: 0.8,
    usable: true,
    leftoverId: 'sack_empty',
    leftoverNameRu: 'Пустой мешок',
    packagingSize: 'small',
    packagingShape: 'cloth_sack',
    packagingShapeNameRu: 'Плотный мешок с завязкой',
    materialFinish: 'kraft',
    closureType: 'wire_twist',
    capColor: '#fef08a',
    containerTintColor: '#b45309',
    labelColor: '#78350f',
    labelAccentColor: '#ca8a04',
    labelPaperColor: '#fef3c7',
    labelText: 'ПЕСОК 1КГ'
  },
  sack_empty: {
    itemId: 'sack_empty',
    name: 'Empty Burlap Sack (1L)',
    nameRu: 'Пустой джутовый мешок',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Empty durable burlap canvas sack. Can store granular materials or be used as a rugged storage container.',
    descriptionRu: 'Прочный пустой мешок из грубой мешковины. Можно использовать для переноски предметов или сыпучих материалов.',
    effects: {},
    weight: 0.05,
    volume: 0.5,
    usable: false,
    isContainer: true,
    containerCapacityL: 1.0,
    maxContainedItemVolumeL: 0.9,
    maxContainedWeightKg: 2.5,
    packagingSize: 'small',
    packagingShape: 'cloth_sack',
    packagingShapeNameRu: 'Джутовый мешок',
    materialFinish: 'burlap',
    closureType: 'wire_twist',
    capColor: '#fef08a',
    containerTintColor: '#b45309',
    labelColor: '#78350f',
    labelAccentColor: '#d97706',
    labelPaperColor: '#fef3c7',
    labelText: 'МЕШКОВИНА'
  },
  rag: {
    itemId: 'rag',
    name: 'Oily Shop Rag',
    nameRu: 'Автомобильная ветошь (Тряпка)',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Dense canvas rag. Used for wiping oil, cleaning engine parts, or choking air intake during diesel runaway.',
    descriptionRu: 'Плотная ветошь. Используется для протирки масла, чистки запчастей и перекрытия воздухозаборника дизеля в разносе.',
    effects: {},
    weight: 0.1,
    volume: 0.2,
    usable: true
  },
  camp_flask: {
    itemId: 'camp_flask',
    name: 'Stainless Steel Flask',
    nameRu: 'Стальная фляга (0.75L)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Durable metal flask filled with pure mountain water.',
    descriptionRu: 'Надежная металлическая фляга с чистой родниковой водой.',
    effects: { thirst: 50, energy: 10 },
    weight: 0.85,
    usable: true,
    biteCount: 12,
    biteDuration: 0.5,
    leftoverId: 'camp_flask_empty',
    leftoverNameRu: 'Пустая стальная фляга',
    fullnessPerBite: 1,
    tasteMessages: ['Глоток ледяной чистой воды из стальной фляги...', 'Освежающая влага утоляет жажду!'],
    packagingSize: 'medium',
    packagingShape: 'canteen_flask',
    packagingShapeNameRu: 'Армейская фляга из стали',
    materialFinish: 'metallic',
    closureType: 'screw_cap',
    capColor: '#475569',
    containerTintColor: '#94a3b8',
    labelColor: '#3f6212',
    labelAccentColor: '#bef264',
    labelPaperColor: '#ecfccb',
    labelText: 'ПОХОД 0.75Л'
  },
  compass: {
    itemId: 'compass',
    name: 'Military Magnetic Compass',
    nameRu: 'Тактический компас',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Liquid-filled compass for precise geographic navigation.',
    descriptionRu: 'Жидкостный компас для точного ориентирования на местности.',
    effects: {},
    weight: 0.08,
    usable: false
  },
  sleeping_bag: {
    itemId: 'sleeping_bag',
    name: 'Thermal Sleeping Bag',
    nameRu: 'Спальный мешок (-15°C)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact roll-up sleeping bag for cold weather shelter.',
    descriptionRu: 'Теплый походный спальник с защитой от сырости и заморозков.',
    effects: {},
    weight: 1.4,
    usable: false
  },
  city_guide: {
    itemId: 'city_guide',
    name: 'Illustrated City Guide',
    nameRu: 'Путеводитель по городу',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Detailed tourist handbook with city landmarks and streets.',
    descriptionRu: 'Глянцевый справочник с картой ключевых мест и описанием кварталов.',
    effects: {},
    weight: 0.2,
    usable: false
  },
  notebook: {
    itemId: 'notebook',
    name: 'Leatherbound Notebook',
    nameRu: 'Блокнот для заметок',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Blank lined paper notebook for journal records.',
    descriptionRu: 'Компактный блокнот в плотной обложке для записей.',
    effects: {},
    weight: 0.15,
    usable: false
  },
  pen_stationery: {
    itemId: 'pen_stationery',
    name: 'Ballpoint Pen',
    nameRu: 'Шариковая ручка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Blue ink smooth ballpoint pen.',
    descriptionRu: 'Классическая шариковая ручка с синей пастой.',
    effects: {},
    weight: 0.01,
    usable: false
  },

  // === NEW AUTO GOODS ===
  tow_rope: {
    itemId: 'tow_rope',
    name: 'Reinforced Towing Rope (5T)',
    nameRu: 'Буксировочный трос 5т',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty strap with steel carabiners for emergency vehicle recovery.',
    descriptionRu: 'Прочный капроновый трос со стальными крюками для эвакуации авто.',
    effects: {},
    weight: 0.9,
    usable: true
  },

  // === LEFTOVERS (ОСТАТКИ ПОСЛЕ ЕДЫ) ===
  medkit_empty: {
    itemId: 'medkit_empty',
    name: 'Empty First Aid Box',
    nameRu: 'Пустая коробка аптечки',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Open plastic medical emergency case with empty compartments.',
    descriptionRu: 'Пустой красный пластиковый кейс автомобильной аптечки для хранения медикаментов и перевязочных средств.',
    effects: {},
    weight: 0.2,
    volume: 3.5,
    usable: false,
    isContainer: true,
    containerCapacityL: 3.5,
    maxContainedItemVolumeL: 2.0,
    maxContainedWeightKg: 5.0,
    allowedItemCategories: ['med', 'medical', 'misc']
  },

  // === SINGLE-PIECE UNBOXED FOOD ITEMS ===
  cookie_single: {
    itemId: 'cookie_single',
    name: 'Chocolate Chip Cookie',
    nameRu: 'Печенье с шоколадом (1 шт)',
    category: 'food',
    maxStack: 16,
    icon: '',
    description: 'Single cookie with Belgian chocolate.',
    descriptionRu: 'Хрустящее печенье с кусочками шоколада.',
    effects: { hunger: 4, energy: 3 },
    weight: 0.025,
    usable: true,
    biteCount: 2,
    biteDuration: 0.5,
    fullnessPerBite: 1,
    tasteMessages: ['Хрустящий сладкий укус печенья с шоколадом!']
  },

  pocket_knife: {
    itemId: 'pocket_knife',
    name: 'Folding Pocket Knife',
    nameRu: 'Туристический нож',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Stainless steel folding utility knife.',
    descriptionRu: 'Складной нож из нержавеющей стали для хозяйственных нужд.',
    effects: {},
    weight: 0.2,
    usable: false
  },
  thermal_coat: {
    itemId: 'thermal_coat',
    name: 'Thermal Coat',
    nameRu: 'Термокуртка "Arctix"',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty windproof and insulated coat to keep you warm.',
    descriptionRu: 'Плотная ветрозащитная куртка с утеплителем для защиты от холода.',
    effects: {},
    weight: 1.5,
    usable: true
  },
  duct_tape: {
    itemId: 'duct_tape',
    name: 'Heavy Duty Duct Tape',
    nameRu: 'Армированный скотч',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Strong reinforced adhesive tape for quick fixes.',
    descriptionRu: 'Прочный армированный скотч для быстрого ремонта подручных вещей.',
    effects: {},
    weight: 0.15,
    usable: true
  },

  // === GAS STATION, SUPERMARKET & ELECTRONICS CATALOG ITEMS ===
  fuel_order: {
    itemId: 'fuel_order',
    name: 'Fuel Dispenser Order',
    nameRu: 'Топливный талон / Заказ ТРК',
    category: 'auto',
    maxStack: 1,
    icon: '',
    description: 'Fuel pump order voucher for vehicle fueling.',
    descriptionRu: 'Оплаченный заказ топлива на топливораздаточной колонке (ТРК).',
    effects: {},
    weight: 0.1,
    usable: false
  },
  jeans_classic: {
    itemId: 'jeans_classic',
    name: 'Classic Indigo Jeans',
    nameRu: 'Классические джинсы',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Durable classic blue denim jeans with copper rivets.',
    descriptionRu: 'Прочные классические синие джинсы из плотного денима с медными заклепками.',
    effects: {},
    weight: 0.6,
    usable: true
  },
  shoes_sneakers: {
    itemId: 'shoes_sneakers',
    name: 'Sport Running Sneakers',
    nameRu: 'Спортивные кроссовки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Lightweight breathable mesh sneakers with EVA cushioning.',
    descriptionRu: 'Легкие дышащие кроссовки с амортизирующей подошвой для бега и ходьбы.',
    effects: {},
    weight: 0.55,
    usable: true
  },
  jacket_leather: {
    itemId: 'jacket_leather',
    name: 'Classic Leather Biker Jacket',
    nameRu: 'Кожаная косуха',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Heavy black genuine leather jacket with asymmetric zipper and wind protection.',
    descriptionRu: 'Плотная байкерская куртка из натуральной кожи с диагональной молнией и заклепками.',
    effects: {},
    weight: 1.8,
    usable: true
  },
  flashlight_police: {
    itemId: 'flashlight_police',
    name: 'Tactical Patrol Flashlight',
    nameRu: 'Тактический патрульный фонарь',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Heavy anodized aircraft-grade aluminum flashlight with ultra-bright beam.',
    descriptionRu: 'Тяжелый тактический фонарь из анодированного авиационного алюминия с мощным лучом.',
    effects: {},
    weight: 0.45,
    usable: true
  },
  screwdriver: {
    itemId: 'screwdriver',
    name: 'Heavy Duty Screwdriver',
    nameRu: 'Универсальная отвертка',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Chrome-vanadium steel screwdriver with ergonomic non-slip grip.',
    descriptionRu: 'Слесарная отвертка из хром-ванадиевой стали с удобной прорезиненной рукоятью.',
    effects: {},
    weight: 0.15,
    usable: false
  },
  // === UNIFIED FLUID & BULK CONTAINERS (УНИФИЦИРОВАННАЯ ТАРА) ===
  bottle_plastic_500: {
    itemId: 'bottle_plastic_500',
    name: 'Plastic Bottle (0.5L)',
    nameRu: 'Пластиковая бутылка 0.5л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Universal 0.5L PET bottle. Can store any drink, chemical fluid or sand.',
    descriptionRu: 'Универсальная пластиковая ПЭТ-бутылка объемом 0.5 литра для любых напитков, технических жидкостей или песка.',
    effects: {},
    weight: 0.03,
    volume: 0.55,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'pet_bottle',
    packagingShapeNameRu: 'ПЭТ-бутылка классическая',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#2563eb',
    containerTintColor: '#bae6fd',
    labelColor: '#0284c7',
    labelAccentColor: '#ffffff',
    labelPaperColor: '#f0f9ff',
    labelText: 'ВОДА',
    attributes: { state: 'sealed', visuals: { size: 'small', shape: 'classic', materialFinish: 'transparent', tintColor: '#bae6fd', labelColor: '#0284c7', labelAccentColor: '#ffffff', labelPaperColor: '#f0f9ff', capColor: '#2563eb', closureType: 'screw_cap', labelText: 'ВОДА' } }
  },
  bottle_plastic_1500: {
    itemId: 'bottle_plastic_1500',
    name: 'Plastic Bottle (1.5L)',
    nameRu: 'Пластиковая бутылка 1.5л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Large 1.5L PET bottle for fluids and granular materials.',
    descriptionRu: 'Большая пластиковая ПЭТ-бутылка на 1.5 литра. Подходит для воды, кваса, молока, топлива и песка.',
    effects: {},
    weight: 0.06,
    volume: 1.6,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'pet_bottle',
    packagingShapeNameRu: 'Высокая ПЭТ-бутылка 1.5л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#2563eb',
    containerTintColor: '#bae6fd',
    labelColor: '#0284c7',
    labelAccentColor: '#ffffff',
    labelPaperColor: '#f0f9ff',
    labelText: 'ВОДА',
    attributes: { state: 'sealed', visuals: { size: 'large', shape: 'classic', materialFinish: 'transparent', tintColor: '#bae6fd', labelColor: '#0284c7', labelAccentColor: '#ffffff', labelPaperColor: '#f0f9ff', capColor: '#2563eb', closureType: 'screw_cap', labelText: 'ВОДА' } }
  },
  glass_bottle_500: {
    itemId: 'glass_bottle_500',
    name: 'Glass Bottle (0.5L)',
    nameRu: 'Стеклянная бутылка 0.5л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: '0.5L glass bottle with airtight screw cap.',
    descriptionRu: 'Стеклянная бутылка на 0.5 литра с винтовой крышкой.',
    effects: {},
    weight: 0.35,
    volume: 0.55,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'glass_bottle',
    packagingShapeNameRu: 'Стеклянная бутылка бордо',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#b91c1c',
    containerTintColor: '#78350f',
    labelColor: '#b91c1c',
    labelAccentColor: '#fef3c7',
    labelPaperColor: '#fffbeb',
    labelText: 'НАПИТОК',
    attributes: { state: 'sealed', visuals: { size: 'medium', shape: 'bordeaux', materialFinish: 'transparent', tintColor: '#78350f', labelColor: '#b91c1c', labelAccentColor: '#fef3c7', labelPaperColor: '#fffbeb', capColor: '#b91c1c', closureType: 'screw_cap', labelText: 'НАПИТОК' } }
  },
  bottle_glass_medium: {
    itemId: 'bottle_glass_medium',
    name: 'Glass Bottle (0.5L)',
    nameRu: 'Стеклянная бутылка 0.5л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Standard 0.5L glass bottle.',
    descriptionRu: 'Унифицированная стеклянная бутылка объемом 0.5 литра.',
    effects: {},
    weight: 0.35,
    volume: 0.55,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'glass_bottle',
    packagingShapeNameRu: 'Классическая стеклянная бутылка',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#166534',
    containerTintColor: '#bbf7d0',
    labelColor: '#15803d',
    labelAccentColor: '#fefce8',
    labelPaperColor: '#ffffff',
    labelText: 'СТЕКЛО',
    attributes: { state: 'sealed', visuals: { size: 'medium', shape: 'classic', materialFinish: 'transparent', tintColor: '#bbf7d0', labelColor: '#15803d', labelAccentColor: '#fefce8', labelPaperColor: '#ffffff', capColor: '#166534', closureType: 'screw_cap', labelText: 'СТЕКЛО' } }
  },
  bottle_glass_large: {
    itemId: 'bottle_glass_large',
    name: 'Glass Bottle (1.0L)',
    nameRu: 'Стеклянная бутылка 1.0л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Large 1.0L glass bottle for fluids.',
    descriptionRu: 'Унифицированная стеклянная бутылка объемом 1 литр.',
    effects: {},
    weight: 0.50,
    volume: 1.05,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'glass_bottle',
    packagingShapeNameRu: 'Большая стеклянная бутылка',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#166534',
    containerTintColor: '#bbf7d0',
    labelColor: '#15803d',
    labelAccentColor: '#fefce8',
    labelPaperColor: '#ffffff',
    labelText: 'СТЕКЛО',
    attributes: { state: 'sealed', visuals: { size: 'large', shape: 'bordeaux', materialFinish: 'transparent', tintColor: '#bbf7d0', labelColor: '#15803d', labelAccentColor: '#fefce8', labelPaperColor: '#ffffff', capColor: '#166534', closureType: 'screw_cap', labelText: 'СТЕКЛО' } }
  },
  canister_metal_20l: {
    itemId: 'canister_metal_20l',
    name: 'Metal Canister (20L)',
    nameRu: 'Металлическая канистра 20л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Durable 20L steel canister for fuel, water, or sand.',
    descriptionRu: 'Прочная стальная 20-литровая канистра с герметичной крышкой. Подходит для бензина, дизеля, воды или песка.',
    effects: {},
    weight: 3.20,
    volume: 22.0,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'jerrycan',
    packagingShapeNameRu: 'Стальная канистра с ручкой',
    materialFinish: 'metallic',
    closureType: 'snap_lid',
    capColor: '#374151',
    containerTintColor: '#991b1b',
    labelColor: '#ef4444',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fef2f2',
    labelText: '20L'
  },
  canister_plastic_10l: {
    itemId: 'canister_plastic_10l',
    name: 'Plastic Canister (10L)',
    nameRu: 'Пластиковая канистра 10л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: '10L impact-resistant plastic canister.',
    descriptionRu: 'Ударопрочная пластиковая канистра на 10 литров с ручкой.',
    effects: {},
    weight: 0.75,
    volume: 11.0,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'jerrycan',
    packagingShapeNameRu: 'Пластиковая канистра HDPE 10л',
    materialFinish: 'matte',
    closureType: 'screw_cap',
    capColor: '#1e293b',
    containerTintColor: '#0284c7',
    labelColor: '#e0f2fe',
    labelAccentColor: '#0369a1',
    labelPaperColor: '#ffffff',
    labelText: '10L'
  },
  canister_plastic_5l: {
    itemId: 'canister_plastic_5l',
    name: 'Plastic Canister (5L)',
    nameRu: 'Пластиковая канистра 5л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Compact 5L plastic canister for fluids, coolant, oil, or fuel.',
    descriptionRu: 'Компактная пластиковая канистра на 5 литров для технических жидкостей, антифриза, масла или топлива.',
    effects: {},
    weight: 0.40,
    volume: 5.5,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'jerrycan',
    packagingShapeNameRu: 'Компактная пластиковая канистра 5л',
    materialFinish: 'matte',
    closureType: 'screw_cap',
    capColor: '#dc2626',
    containerTintColor: '#facc15',
    labelColor: '#1e293b',
    labelAccentColor: '#ef4444',
    labelPaperColor: '#ffffff',
    labelText: '5L'
  },
  thermos: {
    itemId: 'thermos',
    name: 'Thermos (1.0L)',
    nameRu: 'Термос 1.0л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Vacuum insulated stainless steel thermos (1.0L).',
    descriptionRu: 'Вакуумный стальной термос на 1 литр для горячих и холодных напитков.',
    effects: {},
    weight: 0.45,
    volume: 1.2,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'thermos_flask',
    packagingShapeNameRu: 'Вакуумный цилиндрический термос',
    materialFinish: 'metallic',
    closureType: 'screw_cap',
    capColor: '#dc2626',
    containerTintColor: '#94a3b8',
    labelColor: '#b91c1c',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#f8fafc',
    labelText: 'ТЕРМОС 1Л'
  },
  paper_cup: {
    itemId: 'paper_cup',
    name: 'Paper Cup (0.25L)',
    nameRu: 'Бумажный стаканчик 0.25л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Disposable paper cup for beverages (250 ml).',
    descriptionRu: 'Одноразовый бумажный стаканчик для кофе, чая или воды.',
    effects: {},
    weight: 0.01,
    volume: 0.28,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'dairy_cup',
    packagingShapeNameRu: 'Бумажный стаканчик с крышкой',
    materialFinish: 'kraft',
    closureType: 'snap_lid',
    capColor: '#ffffff',
    containerTintColor: '#fef3c7',
    labelColor: '#78350f',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    labelText: 'КОФЕ'
  },
  can_alu_330: {
    itemId: 'can_alu_330',
    name: 'Aluminum Can (0.33L)',
    nameRu: 'Алюминиевая банка 0.33л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Aluminum can for beverages (330 ml).',
    descriptionRu: 'Алюминиевая банка для напитков и газировки (330 мл).',
    effects: {},
    weight: 0.015,
    volume: 0.35,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'alu_can',
    packagingShapeNameRu: 'Алюминиевая банка с ключом',
    materialFinish: 'foil',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#e11d48',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '0.33L'
  },
  can_alu_500: {
    itemId: 'can_alu_500',
    name: 'Aluminum Can (0.50L)',
    nameRu: 'Алюминиевая банка 0.50л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: 'Tall aluminum beverage can (500 ml).',
    descriptionRu: 'Высокая алюминиевая банка с ключом-кольцом для напитков и пива (500 мл).',
    effects: {},
    weight: 0.018,
    volume: 0.52,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'alu_can',
    packagingShapeNameRu: 'Алюминиевая банка с ключом',
    materialFinish: 'foil',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#2563eb',
    labelAccentColor: '#38bdf8',
    labelPaperColor: '#ffffff',
    labelText: '0.50L'
  },
  tetra_pack_1000: {
    itemId: 'tetra_pack_1000',
    name: 'Tetra Pak (1.0L)',
    nameRu: 'Тетрапак 1.0л',
    category: 'drink',
    maxStack: 1,
    icon: '',
    description: '1-liter carton Tetra Pak packaging.',
    descriptionRu: 'Картонная упаковка тетрапак с пластиковым клапаном на 1 литр.',
    effects: {},
    weight: 0.04,
    volume: 1.05,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'tetra_carton',
    packagingShapeNameRu: 'Асептический пакет Тетрапак 1л',
    materialFinish: 'matte',
    closureType: 'screw_cap',
    capColor: '#ffffff',
    containerTintColor: '#f8fafc',
    labelColor: '#0284c7',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '1.0Л'
  },
  jar_glass_large: {
    itemId: 'jar_glass_large',
    name: 'Glass Jar (1.0L)',
    nameRu: 'Стеклянная банка 1.0л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 1.0L glass jar.',
    descriptionRu: 'Унифицированная стеклянная банка объемом 1 литр.',
    effects: {},
    weight: 0.40,
    volume: 1.1,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'glass_jar',
    packagingShapeNameRu: 'Стеклянная банка твист-офф 1л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#ca8a04',
    containerTintColor: '#e0f2fe',
    labelColor: '#15803d',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fefce8',
    labelText: '1.0Л'
  },
  jar_glass_medium: {
    itemId: 'jar_glass_medium',
    name: 'Glass Jar (0.5L)',
    nameRu: 'Стеклянная банка 0.5л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 0.5L glass jar.',
    descriptionRu: 'Унифицированная стеклянная банка объемом 0.5 литра.',
    effects: {},
    weight: 0.25,
    volume: 0.55,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'glass_jar',
    packagingShapeNameRu: 'Стеклянная банка твист-офф 0.5л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#b91c1c',
    containerTintColor: '#e0f2fe',
    labelColor: '#b91c1c',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    labelText: '0.5Л'
  },
  jar_glass_small: {
    itemId: 'jar_glass_small',
    name: 'Glass Jar (0.2L)',
    nameRu: 'Стеклянная банка 0.2л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 0.2L glass jar.',
    descriptionRu: 'Унифицированная стеклянная банка объемом 0.2 литра.',
    effects: {},
    weight: 0.12,
    volume: 0.22,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'glass_jar',
    packagingShapeNameRu: 'Малая стеклянная баночка 0.2л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#1e293b',
    containerTintColor: '#e0f2fe',
    labelColor: '#0284c7',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#ffffff',
    labelText: '0.2Л'
  },
  can_metal_large: {
    itemId: 'can_metal_large',
    name: 'Tin Can (0.8L)',
    nameRu: 'Жестяная банка 0.8л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 0.8L tin can.',
    descriptionRu: 'Унифицированная жестяная банка объемом 0.8 литра.',
    effects: {},
    weight: 0.10,
    volume: 0.85,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Высокая жестяная банка 0.8л',
    materialFinish: 'metallic',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#94a3b8',
    labelColor: '#991b1b',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fefce8',
    labelText: 'КОНСЕРВЫ'
  },
  can_metal_medium: {
    itemId: 'can_metal_medium',
    name: 'Tin Can (0.4L)',
    nameRu: 'Жестяная банка 0.4л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 0.4L tin can.',
    descriptionRu: 'Унифицированная жестяная банка объемом 0.4 литра.',
    effects: {},
    weight: 0.06,
    volume: 0.45,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Жестяная банка цилиндрическая 0.4л',
    materialFinish: 'metallic',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#94a3b8',
    labelColor: '#b91c1c',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    labelText: 'ТУШЁНКА'
  },
  can_metal_small: {
    itemId: 'can_metal_small',
    name: 'Tin Can (0.25L)',
    nameRu: 'Жестяная банка 0.25л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Unified 0.25L tin can.',
    descriptionRu: 'Унифицированная жестяная банка объемом 0.25 литра.',
    effects: {},
    weight: 0.04,
    volume: 0.28,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Малая жестяная банка 0.25л',
    materialFinish: 'metallic',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#94a3b8',
    labelColor: '#0f766e',
    labelAccentColor: '#fef08a',
    labelPaperColor: '#f0fdfa',
    labelText: '0.25Л'
  },
  sack_cloth_large: {
    itemId: 'sack_cloth_large',
    name: 'Cloth Sack (10L)',
    nameRu: 'Тканевый мешок 10л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Large 10L heavy-duty canvas sack.',
    descriptionRu: 'Большой прочный холщовый мешок объемом 10 литров для переноски крупных грузов и припасов.',
    effects: {},
    weight: 0.10,
    volume: 0.6,
    usable: false,
    isContainer: true,
    containerCapacityL: 10.0,
    maxContainedItemVolumeL: 8.5,
    maxContainedWeightKg: 25.0,
    packagingSize: 'large',
    packagingShape: 'cloth_sack',
    packagingShapeNameRu: 'Крупный холщовый мешок 10л',
    materialFinish: 'burlap',
    closureType: 'wire_twist',
    capColor: '#ca8a04',
    containerTintColor: '#a16207',
    labelColor: '#78350f',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fef3c7',
    labelText: '10Л'
  },
  sack_cloth_medium: {
    itemId: 'sack_cloth_medium',
    name: 'Cloth Sack (5L)',
    nameRu: 'Тканевый мешок 5л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Durable 5L linen canvas sack.',
    descriptionRu: 'Плотный холщовый тканевый мешок объемом 5 литров для провизии, инструментов и вещей.',
    effects: {},
    weight: 0.06,
    volume: 0.4,
    usable: false,
    isContainer: true,
    containerCapacityL: 5.0,
    maxContainedItemVolumeL: 4.5,
    maxContainedWeightKg: 12.5,
    packagingSize: 'medium',
    packagingShape: 'cloth_sack',
    packagingShapeNameRu: 'Холщовый мешок 5л',
    materialFinish: 'burlap',
    closureType: 'wire_twist',
    capColor: '#d97706',
    containerTintColor: '#b45309',
    labelColor: '#78350f',
    labelAccentColor: '#d97706',
    labelPaperColor: '#fef3c7',
    labelText: '5Л'
  },
  sack_cloth_small: {
    itemId: 'sack_cloth_small',
    name: 'Cloth Sack (1L)',
    nameRu: 'Тканевый мешок 1л',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Compact 1L cloth sack with drawstring.',
    descriptionRu: 'Компактный тканевый мешок на завязках объемом 1 литр для хранения сыпучих припасов и мелочей.',
    effects: {},
    weight: 0.02,
    volume: 0.2,
    usable: false,
    isContainer: true,
    containerCapacityL: 1.0,
    maxContainedItemVolumeL: 0.9,
    maxContainedWeightKg: 2.5,
    packagingSize: 'small',
    packagingShape: 'cloth_sack',
    packagingShapeNameRu: 'Малый тканевый мешок 1л',
    materialFinish: 'burlap',
    closureType: 'wire_twist',
    capColor: '#eab308',
    containerTintColor: '#d6b48c',
    labelColor: '#78350f',
    labelAccentColor: '#b45309',
    labelPaperColor: '#fefce8',
    labelText: '1Л'
  },
  lukoshko_mini: {
    itemId: 'lukoshko_mini',
    name: 'Mini Wicker Basket (0.12L)',
    nameRu: 'Плетёное лукошко мини (0.12л)',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Miniature woven wicker basket for single portions of forest berries.',
    descriptionRu: 'Миниатюрное плетёное лукошко на 115 мл для лесных ягод.',
    effects: {},
    weight: 0.04,
    volume: 0.14,
    usable: false,
    isContainer: true,
    containerCapacityL: 0.115,
    maxContainedItemVolumeL: 0.08,
    maxContainedWeightKg: 0.4,
    packagingSize: 'mini',
    packagingShape: 'wicker_basket',
    packagingShapeNameRu: 'Мини-лукошко из бересты',
    materialFinish: 'wicker',
    closureType: 'none',
    capColor: '#92400e',
    containerTintColor: '#d97706',
    labelColor: '#15803d',
    labelAccentColor: '#86efac',
    labelPaperColor: '#fefce8',
    labelText: 'ЯГОДЫ'
  },
  lukoshko_small: {
    itemId: 'lukoshko_small',
    name: 'Small Wicker Basket (0.28L)',
    nameRu: 'Малое плетёное лукошко (0.28л)',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Compact woven wicker basket for forest berries and mushrooms.',
    descriptionRu: 'Компактное плетёное берестяное лукошко на 280 мл для лесных грибов и ягод.',
    effects: {},
    weight: 0.07,
    volume: 0.32,
    usable: false,
    isContainer: true,
    containerCapacityL: 0.28,
    maxContainedItemVolumeL: 0.22,
    maxContainedWeightKg: 0.9,
    packagingSize: 'small',
    packagingShape: 'wicker_basket',
    packagingShapeNameRu: 'Малое берестяное лукошко',
    materialFinish: 'wicker',
    closureType: 'none',
    capColor: '#78350f',
    containerTintColor: '#b45309',
    labelColor: '#92400e',
    labelAccentColor: '#d97706',
    labelPaperColor: '#fef3c7',
    labelText: 'ДАРЫ ЛЕСА'
  },
  lukoshko: {
    itemId: 'lukoshko',
    name: 'Wicker Basket (2.0L)',
    nameRu: 'Плетёное лукошко',
    category: 'gear',
    maxStack: 1,
    icon: '',
    description: 'Lightweight woven wicker basket with handle for forest berries, mushrooms, and provisions.',
    descriptionRu: 'Легкое плетеное берестяное лукошко с ручкой для сбора лесных ягод, грибов, провизии и подручных вещей.',
    effects: {},
    weight: 0.15,
    volume: 2.2,
    usable: false,
    isContainer: true,
    containerCapacityL: 2.0,
    maxContainedItemVolumeL: 1.75,
    maxContainedWeightKg: 5.0,
    packagingSize: 'medium',
    packagingShape: 'wicker_basket',
    packagingShapeNameRu: 'Плетёное лукошко с ручкой',
    materialFinish: 'wicker',
    closureType: 'none',
    capColor: '#78350f',
    containerTintColor: '#b45309',
    labelColor: '#78350f',
    labelAccentColor: '#ca8a04',
    labelPaperColor: '#fef3c7',
    labelText: 'ЛУКОШКО'
  },
  package_bag_xs: {
    itemId: 'package_bag_xs',
    name: 'Mini Food Bag (0.28L)',
    nameRu: 'Фасовочный пакет XS (0.28л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Extra-small clear polyethylene food bag for spices, dried mushrooms, and light portions.',
    descriptionRu: 'Сверхкомпактный фасовочный пакетик с зажимом (0.28л) для специй и мелкой фасовки.',
    effects: {},
    weight: 0.002,
    volume: 0.01,
    usable: false,
    isContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.28,
    maxContainedItemVolumeL: 0.26,
    maxContainedWeightKg: 0.8,
    packagingSize: 'xs',
    packagingShape: 'produce_gusset',
    packagingShapeNameRu: 'Фасовочный пакет XS с зажимом',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#eab308',
    containerTintColor: '#f8fafc',
    labelColor: '#eab308',
    labelAccentColor: '#854d0e',
    labelPaperColor: '#fefce8',
    labelText: '0.28Л'
  },
  package_bag_mini: {
    itemId: 'package_bag_mini',
    name: 'Compact Food Bag (0.65L)',
    nameRu: 'Фасовочный пакет Мини (0.65л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact clear polyethylene food bag for 0.5kg portions, salt, flour, and fresh fruit.',
    descriptionRu: 'Компактный фасовочный пакет (0.65л) для соли, муки и порционных плодов.',
    effects: {},
    weight: 0.003,
    volume: 0.015,
    usable: false,
    isContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.65,
    maxContainedItemVolumeL: 0.6,
    maxContainedWeightKg: 1.6,
    packagingSize: 'mini',
    packagingShape: 'produce_gusset',
    packagingShapeNameRu: 'Компактный фасовочный пакет с зажимом',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#38bdf8',
    containerTintColor: '#f8fafc',
    labelColor: '#0284c7',
    labelAccentColor: '#38bdf8',
    labelPaperColor: '#ffffff',
    labelText: '0.65Л'
  },
  package_bag_small: {
    itemId: 'package_bag_small',
    name: 'Small Food Bag (1.25L)',
    nameRu: 'Малый фасовочный пакет (1.25л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Small polyethylene food bag (1.25L) for 1kg packs, vegetables, and fresh greens.',
    descriptionRu: 'Малый плотный фасовочный пакет (1.25л) для сахара, овощей и фруктов.',
    effects: {},
    weight: 0.004,
    volume: 0.02,
    usable: false,
    isContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 1.25,
    maxContainedItemVolumeL: 1.15,
    maxContainedWeightKg: 2.8,
    packagingSize: 'small',
    packagingShape: 'produce_gusset',
    packagingShapeNameRu: 'Малый фасовочный пакет с фальцами',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#22c55e',
    containerTintColor: '#f8fafc',
    labelColor: '#16a34a',
    labelAccentColor: '#22c55e',
    labelPaperColor: '#ffffff',
    labelText: '1.25Л'
  },
  package_bag: {
    itemId: 'package_bag',
    name: 'Plastic Bag (2.5L)',
    nameRu: 'Фасовочный пакет',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Transparent polyethylene food bag for provisions, groceries, medicines, and loose goods.',
    descriptionRu: 'Прозрачный полиэтиленовый фасовочный пакет. Позволяет хранить и переносить продукты, медикаменты, овощи, фрукты и мелкие предметы.',
    effects: {},
    weight: 0.005,
    volume: 0.03,
    usable: false,
    isContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 2.5,
    maxContainedItemVolumeL: 2.2,
    maxContainedWeightKg: 4.5,
    packagingSize: 'medium',
    packagingShape: 'produce_gusset',
    packagingShapeNameRu: 'Фасовочный пакет с боковыми фальцами',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#2563eb',
    containerTintColor: '#f8fafc',
    labelColor: '#2563eb',
    labelAccentColor: '#60a5fa',
    labelPaperColor: '#ffffff',
    labelText: '2.5Л'
  },
  package_bag_large: {
    itemId: 'package_bag_large',
    name: 'Large Food Bag (4.0L)',
    nameRu: 'Большой фасовочный пакет (4.0л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Large translucent produce bag (4.0L) for bulky vegetables and multi-fruit batches.',
    descriptionRu: 'Объёмный фасовочный пакет (4.0л) с завязкой для крупных овощей и партий плодов.',
    effects: {},
    weight: 0.008,
    volume: 0.04,
    usable: false,
    isContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 4.0,
    maxContainedItemVolumeL: 3.5,
    maxContainedWeightKg: 7.5,
    packagingSize: 'large',
    packagingShape: 'produce_gusset',
    packagingShapeNameRu: 'Большой фасовочный пакет 4л',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#f59e0b',
    containerTintColor: '#f8fafc',
    labelColor: '#d97706',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#ffffff',
    labelText: '4.0Л'
  },

  // === SINGLE-USE VACUUM PACKAGING & DISPOSABLE CONTAINERS ===
  vacuum_pack_mini: {
    itemId: 'vacuum_pack_mini',
    name: 'Mini Vacuum Pouch (0.12L)',
    nameRu: 'Мини вакуум-пакет (0.12L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact hermetic vacuum pouch (0.12L) for garlic cloves, frozen berries, and small cuts.',
    descriptionRu: 'Маленький герметичный вакуумный пакетик для чеснока, замороженных ягод и трав.',
    effects: {},
    weight: 0.003,
    volume: 0.02,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.12,
    maxContainedItemVolumeL: 0.09,
    maxContainedWeightKg: 0.5,
    packagingSize: 'mini',
    packagingShape: 'vacuum_flat',
    packagingShapeNameRu: 'Плоский вакуум-пакет мини',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#0f172a',
    labelAccentColor: '#38bdf8',
    labelPaperColor: '#ffffff',
    labelText: 'ВАКУУМ 0.12L'
  },
  vacuum_pack_small: {
    itemId: 'vacuum_pack_small',
    name: 'Vacuum Sealed Pouch (0.52L)',
    nameRu: 'Вакуумный пакет (0.52L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Airtight sealed vacuum pouch preserving peeled produce, cuts, and portions.',
    descriptionRu: 'Герметичный вакуумный пакет из плотной барьерной пленки. Сохраняет свежесть продуктов.',
    effects: {},
    weight: 0.005,
    volume: 0.05,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.52,
    maxContainedItemVolumeL: 0.5,
    maxContainedWeightKg: 2.0,
    packagingSize: 'small',
    packagingShape: 'vacuum_flat',
    packagingShapeNameRu: 'Плоский вакуум-пакет 0.52L',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#1e293b',
    labelAccentColor: '#22c55e',
    labelPaperColor: '#ffffff',
    labelText: 'ВАКУУМ 0.52L'
  },
  vacuum_pack_medium: {
    itemId: 'vacuum_pack_medium',
    name: 'Vacuum Sealed Pouch (1.15L)',
    nameRu: 'Вакуумный пакет (1.15L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Durable airtight vacuum packaging for steaks, poultry, fish fillets and shredded vegetables.',
    descriptionRu: 'Плотный прозрачный вакуумный пакет для мяса, рыбы, нарезки овощей. Защищает от порчи.',
    effects: {},
    weight: 0.01,
    volume: 0.1,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 1.15,
    maxContainedItemVolumeL: 1.08,
    maxContainedWeightKg: 4.0,
    packagingSize: 'medium',
    packagingShape: 'vacuum_flat',
    packagingShapeNameRu: 'Плоский вакуум-пакет 1.15L',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#0284c7',
    labelAccentColor: '#0f172a',
    labelPaperColor: '#ffffff',
    labelText: 'ВАКУУМ 1.15L'
  },
  vacuum_pack_large: {
    itemId: 'vacuum_pack_large',
    name: 'Large Vacuum Bag (1.6L)',
    nameRu: 'Большой вакуум-пакет (1.6L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty vacuum packaging for whole chickens, large roasts, and bulk harvests.',
    descriptionRu: 'Крупногабаритный барьерный вакуумный пакет для цельных тушек птицы и крупных кусков мяса.',
    effects: {},
    weight: 0.015,
    volume: 0.15,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 1.6,
    maxContainedItemVolumeL: 1.45,
    maxContainedWeightKg: 8.0,
    packagingSize: 'large',
    packagingShape: 'vacuum_flat',
    packagingShapeNameRu: 'Большой вакуум-пакет 1.6L',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#b91c1c',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'ВАКУУМ 1.6L'
  },
  tray_sealed_food_mini: {
    itemId: 'tray_sealed_food_mini',
    name: 'Mini Sealed Food Tray (0.25L)',
    nameRu: 'Мини-лоток под плёнкой (0.25л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact rigid food tray sealed with clear barrier film for berries, slices, and mushrooms.',
    descriptionRu: 'Компактный пищевой лоток (0.25л) с герметичной прозрачной запайкой плёнкой.',
    effects: {},
    weight: 0.012,
    volume: 0.07,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.25,
    maxContainedItemVolumeL: 0.23,
    maxContainedWeightKg: 0.9,
    packagingSize: 'mini',
    packagingShape: 'thermo_tray',
    packagingShapeNameRu: 'Мини-подложка под плёнкой 0.25л',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#1e293b',
    labelAccentColor: '#22c55e',
    labelPaperColor: '#ffffff',
    labelText: '0.25Л'
  },
  tray_sealed_food_small: {
    itemId: 'tray_sealed_food_small',
    name: 'Small Sealed Food Tray (0.375L)',
    nameRu: 'Малый пищевой лоток (0.375л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Small sealed food tray (0.375L) for wings, cherry tomatoes, sliced fruits, and forest mushrooms.',
    descriptionRu: 'Небольшой герметичный лоток под плёнкой (0.375л) для крылышек, грибов и фруктовой нарезки.',
    effects: {},
    weight: 0.015,
    volume: 0.11,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.375,
    maxContainedItemVolumeL: 0.36,
    maxContainedWeightKg: 1.4,
    packagingSize: 'small',
    packagingShape: 'thermo_tray',
    packagingShapeNameRu: 'Малая подложка под плёнкой 0.375л',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#0f766e',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#ffffff',
    labelText: '0.375Л'
  },
  tray_sealed_food: {
    itemId: 'tray_sealed_food',
    name: 'Sealed Food Tray (0.55L)',
    nameRu: 'Пищевой лоток под пленкой (0.55л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Rigid plastic food tray with transparent heat-sealed barrier film.',
    descriptionRu: 'Пластиковый подложка-лоток с герметичной прозрачной запайкой пленкой (0.55л). Используется для мяса, стейков, рыбы и полуфабрикатов.',
    effects: {},
    weight: 0.02,
    volume: 0.16,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.55,
    maxContainedItemVolumeL: 0.5,
    maxContainedWeightKg: 2.2,
    packagingSize: 'medium',
    packagingShape: 'thermo_tray',
    packagingShapeNameRu: 'Термоформованный лоток под запайкой',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#334155',
    containerTintColor: '#1e293b',
    labelColor: '#dc2626',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'ФЕРМА'
  },
  tray_sealed_food_large: {
    itemId: 'tray_sealed_food_large',
    name: 'Large Sealed Food Tray (1.08L)',
    nameRu: 'Большой пищевой лоток (1.08л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Deep thermoformed food tray sealed with barrier film for minced meats and family cuts (1.08L).',
    descriptionRu: 'Глубокий пищевой лоток под запайкой (1.08л) для 1 кг фарша и крупных порций мяса.',
    effects: {},
    weight: 0.03,
    volume: 0.25,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 1.08,
    maxContainedItemVolumeL: 1.0,
    maxContainedWeightKg: 3.5,
    packagingSize: 'large',
    packagingShape: 'thermo_tray',
    packagingShapeNameRu: 'Глубокий лоток под запайкой 1.08л',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#334155',
    containerTintColor: '#1e293b',
    labelColor: '#b91c1c',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '1.08Л'
  },
  pouch_sealed_snack_mini: {
    itemId: 'pouch_sealed_snack_mini',
    name: 'Mini Snack Doypack (0.21L)',
    nameRu: 'Мини дой-пак для снеков (0.21л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact stand-up snack pouch with foil lining for chips, nachos, and walnuts (0.21L).',
    descriptionRu: 'Небольшой герметичный дой-пак (0.21л) для чипсов, начос и орехов.',
    effects: {},
    weight: 0.007,
    volume: 0.03,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.21,
    maxContainedItemVolumeL: 0.16,
    maxContainedWeightKg: 0.6,
    packagingSize: 'mini',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Мини дой-пак из фольги 0.21л',
    materialFinish: 'foil',
    closureType: 'heat_seal',
    capColor: '#d97706',
    containerTintColor: '#f59e0b',
    labelColor: '#b45309',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    labelText: 'СНЕКИ'
  },
  pouch_sealed_snack_small: {
    itemId: 'pouch_sealed_snack_small',
    name: 'Small Snack Doypack (0.34L)',
    nameRu: 'Малый дой-пак для снеков (0.34л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Small reclosable stand-up pouch (0.34L) for cookies, chips, and seeds.',
    descriptionRu: 'Компактный дой-пак с зип-локом (0.34л) для печенья, чипсов и семечек.',
    effects: {},
    weight: 0.01,
    volume: 0.05,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.34,
    maxContainedItemVolumeL: 0.28,
    maxContainedWeightKg: 1.0,
    packagingSize: 'small',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Малый дой-пак с зип-локом',
    materialFinish: 'matte',
    closureType: 'zip_lock',
    capColor: '#ea580c',
    containerTintColor: '#c2410c',
    labelColor: '#9a3412',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    labelText: '0.34Л'
  },
  pouch_sealed_snack: {
    itemId: 'pouch_sealed_snack',
    name: 'Sealed Snack Doypack (0.50L)',
    nameRu: 'Герметичный дой-пак (0.50л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Airtight stand-up pouch with transparent window for dried fruits, nuts, and snacks.',
    descriptionRu: 'Герметичный пакет-дойпак с прозрачным окном (0.50л) для сухофруктов, орехов и снеков.',
    effects: {},
    weight: 0.015,
    volume: 0.08,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.5,
    maxContainedItemVolumeL: 0.42,
    maxContainedWeightKg: 1.5,
    packagingSize: 'medium',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Стоячий Дой-пак с зип-локом',
    materialFinish: 'matte',
    closureType: 'zip_lock',
    capColor: '#b45309',
    containerTintColor: '#d97706',
    labelColor: '#78350f',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fefce8',
    labelText: 'ОРЕХИ 0.5Л'
  },
  pouch_sealed_snack_large: {
    itemId: 'pouch_sealed_snack_large',
    name: 'Large Snack Doypack (0.80L)',
    nameRu: 'Большой дой-пак для снеков (0.80л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Family-size stand-up doypack (0.80L) with zip-lock for bulk snacks.',
    descriptionRu: 'Большой стоячий пакет-дойпак с зип-локом (0.80л) для семейных пачек снеков.',
    effects: {},
    weight: 0.02,
    volume: 0.12,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.8,
    maxContainedItemVolumeL: 0.7,
    maxContainedWeightKg: 2.5,
    packagingSize: 'large',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Большой Дой-пак с зип-локом',
    materialFinish: 'glossy',
    closureType: 'zip_lock',
    capColor: '#15803d',
    containerTintColor: '#16a34a',
    labelColor: '#14532d',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'XXL 0.8Л'
  },

  // === DRY-GOODS PACKAGING CONTAINERS (УПАКОВКИ ДЛЯ КРУП, ЗЛАКОВ И МАКАРОННЫХ ИЗДЕЛИЙ) ===
  grain_pack_pouch: {
    itemId: 'grain_pack_pouch',
    name: 'Grain Package Pouch (1L)',
    nameRu: 'Пачка-пакет для круп (1 л)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Sealed grocery pillow-pouch with clear viewing window for grains, cereals, groats, and dry legumes.',
    descriptionRu: 'Заводская пачка-пакет с прозрачным смотровым окошком и цветной этикеткой для фасовки круп, зерновых культур и бобовых. После вскрытия можно пересыпать и наполнять сыпучими продуктами.',
    effects: {},
    weight: 0.012,
    volume: 0.14,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'pillow',
    packagingShapeNameRu: 'Пакет-подушка для круп с окном',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#b45309',
    containerTintColor: '#fef3c7',
    labelColor: '#92400e',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    labelText: 'КРУПА 1Л'
  },
  grain_pack_box: {
    itemId: 'grain_pack_box',
    name: 'Grain Cardboard Box (0.8L)',
    nameRu: 'Картонная пачка для круп (0.8 л)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Retail cardboard carton with viewing window and pour spout for oats, quinoa, wild rice, couscous, and pasta nests.',
    descriptionRu: 'Плотная картонная пачка с окошком и отрывным носиком для хлопьев, киноа, кускуса, дикого риса и гнёзд тальятелле. Защищает сыпучие продукты от влаги и сминания.',
    effects: {},
    weight: 0.032,
    volume: 0.18,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Картонная пачка с окном 0.8л',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    capColor: '#d97706',
    containerTintColor: '#fef3c7',
    labelColor: '#78350f',
    labelAccentColor: '#ca8a04',
    labelPaperColor: '#fffbeb',
    labelText: 'ЗЛАКИ'
  },
  pasta_pack_bag: {
    itemId: 'pasta_pack_bag',
    name: 'Pasta Retail Bag (0.9L)',
    nameRu: 'Упаковка для макарон (0.9 л)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Crinkly clear polypropylene retail bag with branded label band for short-cut pasta (penne, fusilli, farfalle, shells, macaroni).',
    descriptionRu: 'Прозрачная полипропиленовая упаковка с фирменной лентой-этикеткой для фигурных и коротких макаронных изделий (пенне, фузилли, фарфалле, ракушек, рожков, орзо, звёздочек).',
    effects: {},
    weight: 0.014,
    volume: 0.16,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'pillow',
    packagingShapeNameRu: 'Пакет-подушка для макарон',
    materialFinish: 'transparent',
    closureType: 'crimped_seam',
    capColor: '#dc2626',
    containerTintColor: '#fef9c3',
    labelColor: '#b91c1c',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    labelText: 'ПАСТА'
  },
  pasta_pack_long: {
    itemId: 'pasta_pack_long',
    name: 'Long Pasta Pack (0.85L)',
    nameRu: 'Упаковка для длинных макарон (0.85 л)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Elongated clear grocery sleeve pack designed for spaghetti, soba noodles, and other long pasta shapes.',
    descriptionRu: 'Удлинённая герметичная пачка с прозрачным окном для длинных макаронных изделий — спагетти, цельнозерновой пасты и гречневой лапши соба.',
    effects: {},
    weight: 0.015,
    volume: 0.17,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'flow_bar',
    packagingShapeNameRu: 'Удлинённый флоу-пак для спагетти',
    materialFinish: 'transparent',
    closureType: 'crimped_seam',
    capColor: '#b91c1c',
    containerTintColor: '#fef9c3',
    labelColor: '#991b1b',
    labelAccentColor: '#fde047',
    labelPaperColor: '#fefce8',
    labelText: 'СПАГЕТТИ'
  },
  detergent_box_small: {
    itemId: 'detergent_box_small',
    name: 'Compact Detergent Box (0.55L)',
    nameRu: 'Малая коробка порошка (0.55 л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact moisture-resistant cardboard laundry detergent carton (0.55L).',
    descriptionRu: 'Компактная картонная коробка с перфорированным носиком для сухого стирального порошка (450 г).',
    effects: {},
    weight: 0.03,
    volume: 0.14,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Картонная коробка с носиком',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    capColor: '#1d4ed8',
    containerTintColor: '#eff6ff',
    labelColor: '#1d4ed8',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'СТИРКА 450Г'
  },
  detergent_box: {
    itemId: 'detergent_box',
    name: 'Detergent Cardboard Box (0.9L)',
    nameRu: 'Картонная коробка порошка (0.9 л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Moisture-resistant cardboard laundry detergent carton with perforated pour spout.',
    descriptionRu: 'Плотная картонная коробка с перфорированным носиком для сухого стирального порошка.',
    effects: {},
    weight: 0.045,
    volume: 0.22,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Картонная коробка порошка 0.9л',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    capColor: '#0284c7',
    containerTintColor: '#f0f9ff',
    labelColor: '#0284c7',
    labelAccentColor: '#f43f5e',
    labelPaperColor: '#ffffff',
    labelText: 'АВТОМАТ'
  },
  detergent_bag_3l: {
    itemId: 'detergent_bag_3l',
    name: 'Large Detergent Bag (3.0L)',
    nameRu: 'Семейный пакет порошка (3 кг)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Heavy-duty 3L polymer bag with die-cut carry handle for family-size laundry powder.',
    descriptionRu: 'Большой полимерный пакет с прорезной ручкой для стирального порошка (до 3 кг).',
    effects: {},
    weight: 0.035,
    volume: 0.45,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'gusset',
    packagingShapeNameRu: 'Плотный пакет с прорезной ручкой',
    materialFinish: 'glossy',
    closureType: 'heat_seal',
    capColor: '#1e40af',
    containerTintColor: '#dbeafe',
    labelColor: '#1e40af',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '3 КГ'
  },
  detergent_jug_1500: {
    itemId: 'detergent_jug_1500',
    name: 'Detergent Gel Jug (1.5L)',
    nameRu: 'Канистра-кувшин для геля (1.5 л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Ergonomic HDPE jug with side handle, dosing spout, and measuring cap for liquid detergent.',
    descriptionRu: 'Эргономичный кувшин с боковой ручкой и мерным колпачком для жидкого геля для стирки.',
    effects: {},
    weight: 0.085,
    volume: 0.35,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'jerrycan',
    packagingShapeNameRu: 'Бутыль-кувшин с мерным колпачком',
    materialFinish: 'glossy',
    closureType: 'screw_cap',
    capColor: '#f43f5e',
    containerTintColor: '#e0f2fe',
    labelColor: '#0369a1',
    labelAccentColor: '#fb7185',
    labelPaperColor: '#ffffff',
    labelText: 'ГЕЛЬ 1.5Л'
  },
  detergent_bottle_1000: {
    itemId: 'detergent_bottle_1000',
    name: 'Detergent Balm Bottle (1.0L)',
    nameRu: 'Флакон для жидкого средства (1.0 л)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Contoured 1.0L bottle with measuring cap for delicate wool & silk liquid detergent.',
    descriptionRu: 'Узкий флакон с мерным колпачком для деликатного жидкого бальзама для стирки.',
    effects: {},
    weight: 0.06,
    volume: 0.25,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'pet_bottle',
    packagingShapeNameRu: 'Фигурный флакон с дозатором 1л',
    materialFinish: 'glossy',
    closureType: 'screw_cap',
    capColor: '#db2777',
    containerTintColor: '#fce7f3',
    labelColor: '#be185d',
    labelAccentColor: '#fbcfe8',
    labelPaperColor: '#ffffff',
    labelText: 'БАЛЬЗАМ 1Л'
  },

  // === FACTORY WRAPPED PAPER PACKAGING (ЗАВОДСКАЯ БУМАЖНАЯ УПАКОВКА ДЛЯ МАСЛА, СЫРА И ПРОДУКТОВ) ===
  paper_packaging_mini: {
    itemId: 'paper_packaging_mini',
    name: 'Mini Paper Packaging (0.22L)',
    nameRu: 'Бумажная упаковка (Мини 0.22L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Factory-wrapped miniature parchment paper block with sealed envelope folds and branded color label.',
    descriptionRu: 'Заводская пергаментная упаковка (мини-брикет 0.22L) с конвертными складками и цветной этикеткой-пломбой. Отлично подходит для порционного масла, сыра и сырков. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.006,
    volume: 0.05,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.22,
    maxContainedItemVolumeL: 0.21,
    maxContainedWeightKg: 0.5,
    labelColor: '#e11d48',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#f5e6c8',
    capColor: '#be123c',
    packagingSize: 'mini',
    packagingShape: 'folded_brick',
    packagingShapeNameRu: 'Сложенный пергаментный брикет мини',
    materialFinish: 'kraft',
    closureType: 'envelope_fold',
    labelText: '0.22L',
    temperature: 20.0,
    heatRetention: 0.75,
    heatLossRate: 0.02
  },
  paper_packaging_small: {
    itemId: 'paper_packaging_small',
    name: 'Small Paper Packaging (0.30L)',
    nameRu: 'Бумажная упаковка (Малая 0.30L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Standard factory greaseproof butter wrapper (0.30L) with authentic envelope tuck folds and branded label band.',
    descriptionRu: 'Классическая заводская бумажная упаковка (брикет 0.30L) из подпергамента с аккуратными складками-конвертом и цветной этикеткой. Стандарт для сливочного масла и сыра. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.01,
    volume: 0.08,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.3,
    maxContainedItemVolumeL: 0.29,
    maxContainedWeightKg: 0.8,
    labelColor: '#e11d48',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#f5e6c8',
    capColor: '#be123c',
    packagingSize: 'small',
    packagingShape: 'folded_brick',
    packagingShapeNameRu: 'Пергаментная обёртка брикета',
    materialFinish: 'kraft',
    closureType: 'envelope_fold',
    labelText: '0.30L',
    temperature: 20.0,
    heatRetention: 0.75,
    heatLossRate: 0.018
  },
  paper_packaging: {
    itemId: 'paper_packaging',
    name: 'Paper Packaging (0.45L)',
    nameRu: 'Бумажная упаковка (0.45L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Factory-wrapped rectangular brick in durable greaseproof food paper. Sealed with folded side envelope corners and a printed brand label band.',
    descriptionRu: 'Заводская бумажная упаковка (пергаментная обертка брикета 0.45L) со сложенными конвертом краями и фирменной цветной этикеткой-лентой. Надежно защищает масло и сыр. Активируйте в активной руке (ПКМ / удержание) или используйте в инвентаре для вскрытия.',
    effects: {},
    weight: 0.015,
    volume: 0.12,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.45,
    maxContainedItemVolumeL: 0.42,
    maxContainedWeightKg: 1.5,
    labelColor: '#e11d48',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#f5e6c8',
    capColor: '#be123c',
    packagingSize: 'medium',
    packagingShape: 'folded_brick',
    packagingShapeNameRu: 'Пергаментная обёртка брикета 0.45L',
    materialFinish: 'kraft',
    closureType: 'envelope_fold',
    labelText: 'МАСЛО/СЫР',
    temperature: 20.0,
    heatRetention: 0.75,
    heatLossRate: 0.015
  },
  paper_packaging_large: {
    itemId: 'paper_packaging_large',
    name: 'Large Paper Packaging (1.45L)',
    nameRu: 'Бумажная упаковка (Большая 1.45L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Large factory-wrapped deli block (1.45L) in heavy-duty food parchment with double-sealed envelope folds and premium brand label band.',
    descriptionRu: 'Большая заводская бумажная упаковка (крупный брус 1.45L) из плотного подпергамента с двойными складками и широкой цветной этикеткой. Для цельных сырных кругов. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.03,
    volume: 0.32,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 1.45,
    maxContainedItemVolumeL: 1.35,
    maxContainedWeightKg: 3.5,
    labelColor: '#e11d48',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#ead4a8',
    capColor: '#be123c',
    packagingSize: 'large',
    packagingShape: 'folded_brick',
    packagingShapeNameRu: 'Крупный пергаментный брус 1.45L',
    materialFinish: 'kraft',
    closureType: 'envelope_fold',
    labelText: '1.45L',
    temperature: 20.0,
    heatRetention: 0.80,
    heatLossRate: 0.012
  },

  // === PLASTIC CANDY & GUMMY PACKAGING (ПЛАСТИКОВЫЕ УПАКОВКИ ИЗ-ПОД МАРМЕЛАДОК И КОНФЕТ РАЗНЫХ ФОРМ И РАЗМЕРОВ) ===
  candy_pouch_mini: {
    itemId: 'candy_pouch_mini',
    name: 'Mini Plastic Candy Sachet (0.048L)',
    nameRu: 'Мини-саше от мармеладок (0.048L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact 4-side heat-sealed glossy BOPP plastic sachet from fruit gummies with V-tear notches and clear front window.',
    descriptionRu: 'Компактный запаянный пластиковый мини-пакет (форма: плоский 4-шовный саше) из-под фруктовых мармеладок с надсечками для отрыва и прозрачным окошком. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.002,
    volume: 0.015,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.048,
    maxContainedItemVolumeL: 0.035,
    maxContainedWeightKg: 0.08,
    labelColor: '#ec4899',
    labelAccentColor: '#fde047',
    labelPaperColor: '#ffffff',
    containerTintColor: '#f472b6',
    capColor: '#be185d',
    packagingSize: 'mini',
    packagingShape: 'flat_sachet',
    packagingShapeNameRu: 'Плоский саше-пакет (4-шовный)',
    materialFinish: 'glossy',
    closureType: 'heat_seal',
    labelText: 'МИНИ'
  },
  candy_pouch_small: {
    itemId: 'candy_pouch_small',
    name: 'Small Candy Flow-Pack Pouch (0.105L)',
    nameRu: 'Малый флоу-пак от конфет (0.105L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Puffy pillow-shaped polypropylene flow-pack wrapper with sawtooth crimped top/bottom weld fins and oval viewing window.',
    descriptionRu: 'Запаянный пластиковый пакет из-под желейных конфет (форма: пакет-подушечка / флоу-пак) с зубчатыми термошвами и овальным окошком. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.004,
    volume: 0.025,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.105,
    maxContainedItemVolumeL: 0.08,
    maxContainedWeightKg: 0.18,
    labelColor: '#f97316',
    labelAccentColor: '#fef08a',
    labelPaperColor: '#ffffff',
    containerTintColor: '#fb923c',
    capColor: '#c2410c',
    packagingSize: 'small',
    packagingShape: 'pillow',
    packagingShapeNameRu: 'Пакет-подушечка (Флоу-пак)',
    materialFinish: 'glossy',
    closureType: 'crimped_seam',
    labelText: 'ФЛОУ'
  },
  candy_pouch_euro: {
    itemId: 'candy_pouch_euro',
    name: 'Euro-Slot Candy Hanging Pouch (0.185L)',
    nameRu: 'Евро-пакет от мармеладок (0.185L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Clear retail polypropylene candy bag topped with a stiff printed header card and sombrero euroslot hang punch.',
    descriptionRu: 'Прозрачный витринный пакет из-под мармеладок (форма: евро-пакет с хедером-подвесом) с плотной цветной шапкой и еврослотом. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.007,
    volume: 0.04,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.185,
    maxContainedItemVolumeL: 0.14,
    maxContainedWeightKg: 0.28,
    labelColor: '#8b5cf6',
    labelAccentColor: '#fde047',
    labelPaperColor: '#ffffff',
    containerTintColor: '#a78bfa',
    capColor: '#6d28d9',
    packagingSize: 'small',
    packagingShape: 'hanging_card',
    packagingShapeNameRu: 'Евро-пакет с хедером-подвесом',
    materialFinish: 'glossy',
    closureType: 'heat_seal',
    labelText: 'МАРМЕЛАД'
  },
  candy_pouch: {
    itemId: 'candy_pouch',
    name: 'Doypack Gummy Pouch (0.26L)',
    nameRu: 'Пакет-дойпак от мармелада (0.26L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Glossy stand-up doypack plastic candy pouch with bottom gusset fold, double zip-lock track, tear notches, and clear oval window.',
    descriptionRu: 'Плотный глянцевый пакет из-под мармеладных мишек (форма: стоячий дой-пак с зип-локом и донной складкой). Удобно закрывается повторно. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.01,
    volume: 0.055,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.26,
    maxContainedItemVolumeL: 0.2,
    maxContainedWeightKg: 0.45,
    labelColor: '#e11d48',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    containerTintColor: '#f43f5e',
    capColor: '#be123c',
    packagingSize: 'medium',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Стоячий Дой-пак с зип-локом',
    materialFinish: 'glossy',
    closureType: 'zip_lock',
    labelText: 'МИШКИ'
  },
  candy_pouch_large: {
    itemId: 'candy_pouch_large',
    name: 'Large Gusset Candy Bag (0.55L)',
    nameRu: 'Большой пакет от мармеладок (0.55L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Family-size plastic candy bag with wide 3D side gusset pleats, flat block bottom, crimped clip band, and arched window.',
    descriptionRu: 'Семейная большая пачка от конфет и мармелада (форма: объёмный пакет с боковыми фальцами и плоским дном). Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.018,
    volume: 0.1,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.55,
    maxContainedItemVolumeL: 0.42,
    maxContainedWeightKg: 0.9,
    labelColor: '#10b981',
    labelAccentColor: '#fef08a',
    labelPaperColor: '#ffffff',
    containerTintColor: '#34d399',
    capColor: '#059669',
    packagingSize: 'large',
    packagingShape: 'gusset',
    packagingShapeNameRu: 'Объёмный пакет с боковыми фальцами',
    materialFinish: 'glossy',
    closureType: 'plastic_clip',
    labelText: 'СЕМЕЙНЫЙ'
  },

  // === CHOCOLATE PACKAGING CONTAINERS (УПАКОВКИ ДЛЯ ШОКОЛАДА РАЗНОГО РАЗМЕРА И ФОРМЫ) ===
  chocolate_pack_mini: {
    itemId: 'chocolate_pack_mini',
    name: 'Mini Foil Chocolate Wrap (0.016L)',
    nameRu: 'Мини-обёртка для шоколадки (0.016L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact metallized foil bonbon wrap with paper belly band for mini chocolate squares and truffles.',
    descriptionRu: 'Компактная фольгированная мини-обёртка с бумажной манжетой (форма: мини-обёртка с крылышками) для порционных долек, трюфелей и шоколадных конфет. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.001,
    volume: 0.008,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.016,
    maxContainedItemVolumeL: 0.015,
    maxContainedWeightKg: 0.05,
    labelColor: '#9f1239',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#e2e8f0',
    capColor: '#fbbf24',
    packagingSize: 'mini',
    packagingShape: 'mini_foil_wrap',
    packagingShapeNameRu: 'Мини-обёртка из фольги с манжетой',
    materialFinish: 'foil',
    closureType: 'envelope_fold',
    labelText: 'CHOCO'
  },
  chocolate_pack_bar: {
    itemId: 'chocolate_pack_bar',
    name: 'Chocolate Bar Flow-Pack (0.055L)',
    nameRu: 'Флоу-пак для батончика (0.055L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Sleek elongated heat-sealed flow-pack wrapper with crimped ends for chocolate snack bars.',
    descriptionRu: 'Узкий герметичный флоу-пак с зубчатыми торцевыми швами (форма: вытянутый батончик) для шоколадных и вафельных батончиков. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.003,
    volume: 0.018,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.055,
    maxContainedItemVolumeL: 0.05,
    maxContainedWeightKg: 0.15,
    labelColor: '#78350f',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    containerTintColor: '#e2e8f0',
    capColor: '#d97706',
    packagingSize: 'small',
    packagingShape: 'flow_bar',
    packagingShapeNameRu: 'Узкий флоу-пак для батончика',
    materialFinish: 'glossy',
    closureType: 'crimped_seam',
    labelText: 'BAR'
  },
  chocolate_pack_foil: {
    itemId: 'chocolate_pack_foil',
    name: 'Classic Foil & Paper Chocolate Sleeve (0.115L)',
    nameRu: 'Классическая обёртка от шоколадки (0.115L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Traditional two-layer chocolate bar wrapper: embossed silver/gold foil inside a printed paper sleeve.',
    descriptionRu: 'Традиционная двухслойная упаковка плитки шоколада: внутренняя тиснёная фольга и наружная бумажная манжета-этикетка. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.005,
    volume: 0.03,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.115,
    maxContainedItemVolumeL: 0.105,
    maxContainedWeightKg: 0.25,
    labelColor: '#1d4ed8',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#e2e8f0',
    capColor: '#e2e8f0',
    packagingSize: 'medium',
    packagingShape: 'foil_paper_sleeve',
    packagingShapeNameRu: 'Классическая фольга + бумажная обёртка',
    materialFinish: 'foil',
    closureType: 'envelope_fold',
    labelText: 'ШОКОЛАД'
  },
  chocolate_pack_square: {
    itemId: 'chocolate_pack_square',
    name: 'Square Chocolate Knick-Pack (0.115L)',
    nameRu: 'Квадратная упаковка от шоколада (0.115L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Square heat-sealed barrier wrapper with snap-open rear crease for square chocolate tiles.',
    descriptionRu: 'Квадратная герметичная упаковка с линией разлома (форма: квадратный кник-пак) для квадратных плиток с начинкой. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.005,
    volume: 0.03,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.115,
    maxContainedItemVolumeL: 0.105,
    maxContainedWeightKg: 0.25,
    labelColor: '#0f766e',
    labelAccentColor: '#fde047',
    labelPaperColor: '#ffffff',
    containerTintColor: '#e2e8f0',
    capColor: '#0d9488',
    packagingSize: 'medium',
    packagingShape: 'square_flow',
    packagingShapeNameRu: 'Квадратный пакет-конверт (кник-пак)',
    materialFinish: 'matte',
    closureType: 'heat_seal',
    labelText: '100Г'
  },
  chocolate_pack_prism: {
    itemId: 'chocolate_pack_prism',
    name: 'Triangular Prism Chocolate Box (0.22L)',
    nameRu: 'Треугольная туба-призма от шоколада (0.22L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Distinctive triangular cardboard prism box with golden foil inner wrap for peaked nougat chocolate.',
    descriptionRu: 'Фирменная трёхгранная картонная коробочка-призма с торцевым клапаном и золотистой фольгой для треугольного шоколада с нугой. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.012,
    volume: 0.055,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.22,
    maxContainedItemVolumeL: 0.19,
    maxContainedWeightKg: 0.3,
    labelColor: '#ca8a04',
    labelAccentColor: '#991b1b',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#fbbf24',
    capColor: '#b45309',
    packagingSize: 'medium',
    packagingShape: 'triangular_prism',
    packagingShapeNameRu: 'Треугольная картонная призма-туба',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    labelText: 'ПРИЗМА'
  },
  chocolate_pack_king: {
    itemId: 'chocolate_pack_king',
    name: 'King-Size XXL Craft Chocolate Envelope (0.36L)',
    nameRu: 'Большая крафт-упаковка XXL для шоколада (0.36L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Oversized thick kraft-paper and gold-foil chocolate envelope with tear-strip perforation for 180-300g bars.',
    descriptionRu: 'Крупный плотный крафт-конверт с отрывной перфорацией и золочёной фольгой внутри для больших семейных плиток шоколада (180–300 г). Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.015,
    volume: 0.08,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.36,
    maxContainedItemVolumeL: 0.32,
    maxContainedWeightKg: 0.5,
    labelColor: '#1e293b',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fef3c7',
    containerTintColor: '#fbbf24',
    capColor: '#d97706',
    packagingSize: 'king',
    packagingShape: 'craft_envelope_xl',
    packagingShapeNameRu: 'Большой крафт-конверт XXL с фольгой',
    materialFinish: 'kraft',
    closureType: 'peel_foil',
    labelText: 'XXL'
  },
  chocolate_pack_box: {
    itemId: 'chocolate_pack_box',
    name: 'Luxury Assorted Chocolate Gift Box (0.26L)',
    nameRu: 'Подарочная коробка от шоколадного ассорти (0.26L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Presentation cardboard gift box with molded gold blister tray, satin ribbon accent, and clear display window.',
    descriptionRu: 'Презентабельная картонная коробка с золотистым коррексом, атласным бантом и прозрачным смотровым окном для набора шоколадных конфет-пралине. Активируйте в активной руке (ПКМ / удержание) для вскрытия.',
    effects: {},
    weight: 0.032,
    volume: 0.1,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.26,
    maxContainedItemVolumeL: 0.18,
    maxContainedWeightKg: 0.7,
    labelColor: '#881337',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#fbbf24',
    capColor: '#f59e0b',
    packagingSize: 'large',
    packagingShape: 'gift_box',
    packagingShapeNameRu: 'Подарочная коробка ассорти с коррексом',
    materialFinish: 'matte',
    closureType: 'snap_lid',
    labelText: 'АССОРТИ'
  },

  // === TEA & COFFEE PACKAGING CONTAINERS (УПАКОВКИ ДЛЯ ЧАЯ И КОФЕ) ===
  tea_pack_flat_box: {
    itemId: 'tea_pack_flat_box',
    name: 'Flat Tea Bag Carton (0.22L)',
    nameRu: 'Плоская пачка чая',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Classic flat cardboard box for 20-25 stringed tea bags.',
    descriptionRu: 'Классическая плоская картонная пачка для 20–25 чайных пакетиков с ярлычком.',
    effects: {},
    weight: 0.022,
    volume: 0.16,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.22,
    maxContainedItemVolumeL: 0.12,
    maxContainedWeightKg: 0.3,
    labelColor: '#166534',
    labelAccentColor: '#eab308',
    labelPaperColor: '#fffbeb',
    packagingSize: 'small',
    packagingShape: 'tea_flat_box',
    packagingShapeNameRu: 'Плоская пачка чая (пакетики)',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    labelText: 'ЧАЙ'
  },
  tea_pack_tall_box: {
    itemId: 'tea_pack_tall_box',
    name: 'Family Tea Bag Box (0.85L)',
    nameRu: 'Семейная коробка чая',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Tall family cardboard box holding 60-100 tea bags or assorted flavors.',
    descriptionRu: 'Высокая семейная коробка для 60–100 чайных пакетиков или подарочного ассорти.',
    effects: {},
    weight: 0.055,
    volume: 0.55,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.85,
    maxContainedItemVolumeL: 0.35,
    maxContainedWeightKg: 0.8,
    labelColor: '#7f1d1d',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    packagingSize: 'large',
    packagingShape: 'tea_tall_box',
    packagingShapeNameRu: 'Высокая семейная коробка чая',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    labelText: 'ЧАЙ 100'
  },
  tea_pack_pyramid_box: {
    itemId: 'tea_pack_pyramid_box',
    name: 'Tea Pyramid Dispenser Box (0.38L)',
    nameRu: 'Коробка для пирамидок чая',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Window cardboard box displaying nylon tea pyramids inside.',
    descriptionRu: 'Картонная коробка-диспенсер с прозрачным окошком для листового чая в пирамидках.',
    effects: {},
    weight: 0.030,
    volume: 0.26,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.38,
    maxContainedItemVolumeL: 0.16,
    maxContainedWeightKg: 0.4,
    labelColor: '#0f766e',
    labelAccentColor: '#fde047',
    labelPaperColor: '#f0fdfa',
    packagingSize: 'medium',
    packagingShape: 'tea_pyramid_box',
    packagingShapeNameRu: 'Коробка-диспенсер для пирамидок',
    materialFinish: 'glossy',
    closureType: 'tuck_flap',
    labelText: 'ПИРАМ'
  },
  tea_pack_tin_caddy: {
    itemId: 'tea_pack_tin_caddy',
    name: 'Metal Tea Caddy Tin (0.35L)',
    nameRu: 'Жестяная банка-шкатулка для чая',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Airtight decorative metal tin caddy for loose leaf tea, matcha, or compressed pu-erh.',
    descriptionRu: 'Герметичная жестяная шкатулка для листового чая, улуна, матча или мини-точа пуэра.',
    effects: {},
    weight: 0.095,
    volume: 0.32,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.35,
    maxContainedItemVolumeL: 0.22,
    maxContainedWeightKg: 0.6,
    labelColor: '#14532d',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fef3c7',
    capColor: '#fbbf24',
    packagingSize: 'medium',
    packagingShape: 'tea_tin_caddy',
    packagingShapeNameRu: 'Жестяная банка-шкатулка для чая',
    materialFinish: 'foil',
    closureType: 'snap_lid',
    labelText: 'ЧАЙ'
  },
  tea_pack_foil_pouch: {
    itemId: 'tea_pack_foil_pouch',
    name: 'Foil Loose Tea Pouch (0.50L)',
    nameRu: 'Фольгированный пакет для чая',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Barrier foil stand-up pouch with zip-lock for loose leaf and granulated tea.',
    descriptionRu: 'Герметичный барьерный фольгированный пакет с зип-локом для листового и гранулированного чая.',
    effects: {},
    weight: 0.014,
    volume: 0.24,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'tea_foil_pouch',
    packagingShapeNameRu: 'Фольгированный пакет для чая',
    materialFinish: 'foil',
    closureType: 'zip_lock',
    labelColor: '#15803d',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fefce8',
    labelText: 'ЛИСТ'
  },
  coffee_pack_valve_bag: {
    itemId: 'coffee_pack_valve_bag',
    name: 'Coffee Gusset Bag with Valve (1.0L)',
    nameRu: 'Пакет для кофе с клапаном',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Thick gusseted coffee bag with one-way degassing valve for whole beans and ground coffee.',
    descriptionRu: 'Плотный кофейный пакет с боковыми фальцами и дегазационным клапаном для зёрен и молотого кофе.',
    effects: {},
    weight: 0.020,
    volume: 0.42,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'coffee_valve_bag',
    packagingShapeNameRu: 'Кофейный пакет с клапаном',
    materialFinish: 'matte',
    closureType: 'heat_seal',
    labelColor: '#292524',
    labelAccentColor: '#d97706',
    labelPaperColor: '#fef3c7',
    labelText: 'ЗЁРНА'
  },
  coffee_pack_jar_glass: {
    itemId: 'coffee_pack_jar_glass',
    name: 'Glass Instant Coffee Jar (0.35L)',
    nameRu: 'Стеклянная банка для кофе',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Classic clear glass jar with wide screw cap for freeze-dried and instant coffee.',
    descriptionRu: 'Стеклянная банка с широкой винтовой крышкой для сублимированного и растворимого кофе.',
    effects: {},
    weight: 0.190,
    volume: 0.38,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'coffee_jar_glass',
    packagingShapeNameRu: 'Стеклянная банка для кофе',
    materialFinish: 'glossy',
    closureType: 'screw_cap',
    labelColor: '#451a03',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    capColor: '#78350f',
    labelText: 'GOLD'
  },
  coffee_pack_tin_can: {
    itemId: 'coffee_pack_tin_can',
    name: 'Metal Coffee Tin Can (0.50L)',
    nameRu: 'Жестяная банка для кофе',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Airtight cylindrical metal tin can for ground espresso coffee, Turkish coffee, or cocoa.',
    descriptionRu: 'Цилиндрическая жестяная банка с крышкой для молотого кофе, эспрессо или какао.',
    effects: {},
    weight: 0.110,
    volume: 0.52,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'coffee_tin_can',
    packagingShapeNameRu: 'Жестяная банка-цилиндр для кофе',
    materialFinish: 'foil',
    closureType: 'snap_lid',
    labelColor: '#7f1d1d',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    capColor: '#cbd5e1',
    labelText: 'ESPR'
  },
  coffee_pack_drip_box: {
    itemId: 'coffee_pack_drip_box',
    name: 'Drip Coffee Box (0.32L)',
    nameRu: 'Коробка для дрип-пакетов кофе',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Cardboard box holding individual pour-over drip coffee filter bags.',
    descriptionRu: 'Картонная коробка с порционными дрип-пакетами фильтр-кофе для заваривания прямо на кружке.',
    effects: {},
    weight: 0.032,
    volume: 0.24,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.32,
    maxContainedItemVolumeL: 0.16,
    maxContainedWeightKg: 0.4,
    labelColor: '#1e293b',
    labelAccentColor: '#fb923c',
    labelPaperColor: '#f8fafc',
    packagingSize: 'medium',
    packagingShape: 'coffee_drip_box',
    packagingShapeNameRu: 'Коробка для дрип-пакетов кофе',
    materialFinish: 'kraft',
    closureType: 'tuck_flap',
    labelText: 'DRIP'
  },
  coffee_pack_capsule_sleeve: {
    itemId: 'coffee_pack_capsule_sleeve',
    name: 'Coffee Capsule Sleeve (0.20L)',
    nameRu: 'Тубус-рукав для капсул кофе',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Elongated cardboard sleeve holding 10 sealed aluminum espresso capsules.',
    descriptionRu: 'Вытянутый картонный тубус-рукав на 10 герметичных капсул для кофемашины.',
    effects: {},
    weight: 0.020,
    volume: 0.15,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.20,
    maxContainedItemVolumeL: 0.10,
    maxContainedWeightKg: 0.25,
    labelColor: '#18181b',
    labelAccentColor: '#d97706',
    labelPaperColor: '#f4f4f5',
    packagingSize: 'small',
    packagingShape: 'coffee_capsule_tube',
    packagingShapeNameRu: 'Тубус-рукав для кофейных капсул',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    labelText: 'CAPS'
  },
  coffee_pack_stick_box: {
    itemId: 'coffee_pack_stick_box',
    name: 'Coffee Stick Dispenser Box (0.45L)',
    nameRu: 'Коробка для стиков «3 в 1»',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Showbox carton holding single-serve instant coffee 3-in-1 sticks.',
    descriptionRu: 'Коробка-шоубокс с порционными стиками кофе 3-в-1, капучино или матча-латте.',
    effects: {},
    weight: 0.038,
    volume: 0.32,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.45,
    maxContainedItemVolumeL: 0.20,
    maxContainedWeightKg: 0.6,
    labelColor: '#991b1b',
    labelAccentColor: '#fef08a',
    labelPaperColor: '#fffbeb',
    packagingSize: 'medium',
    packagingShape: 'coffee_stick_box',
    packagingShapeNameRu: 'Коробка-шоубокс для стиков',
    materialFinish: 'glossy',
    closureType: 'tuck_flap',
    labelText: '3 в 1'
  },

  // === SINGLE-SERVE TEA & COFFEE PORTION ITEMS ===
  tea_bag_single: {
    itemId: 'tea_bag_single',
    name: 'Tea Bag (2g)',
    nameRu: 'Чайный пакетик (2 г)',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single-serve paper tea filter bag with string and paper tag.',
    descriptionRu: 'Порционный фильтр-пакетик чая на шнурке с ярлычком. Опустите в кружку или чайник с горячей водой.',
    effects: {},
    weight: 0.002,
    volume: 0.005,
    usable: true
  },
  tea_pyramid_single: {
    itemId: 'tea_pyramid_single',
    name: 'Tea Pyramid (2.5g)',
    nameRu: 'Чайная пирамидка (2.5 г)',
    category: 'food',
    maxStack: 25,
    icon: '',
    description: 'Translucent nylon pyramid sachet filled with whole-leaf tea and botanical pieces.',
    descriptionRu: 'Прозрачная пирамидка с крупнолистовым чаем и кусочками ягод или трав. Для заваривания в кружке.',
    effects: {},
    weight: 0.003,
    volume: 0.008,
    usable: true
  },
  tea_puerh_mini: {
    itemId: 'tea_puerh_mini',
    name: 'Mini Pu-erh Tuocha (7g)',
    nameRu: 'Мини-точа пуэра в фольге (7 г)',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Single compressed nest of aged Yunnan pu-erh tea wrapped in foil.',
    descriptionRu: 'Прессованное мини-гнездо (точа) выдержанного пуэра в фольге. Заваривайте проливом или в чайнике.',
    effects: {},
    weight: 0.007,
    volume: 0.010,
    usable: true
  },
  coffee_drip_single: {
    itemId: 'coffee_drip_single',
    name: 'Drip Coffee Filter Bag (10g)',
    nameRu: 'Дрип-пакет фильтр-кофе (10 г)',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Single-serve pour-over drip coffee bag with foldable ear hangers for a mug.',
    descriptionRu: 'Порционный дрип-пакет свежемолотого кофе с бумажными «ушками» для заваривания на кружке.',
    effects: {},
    weight: 0.010,
    volume: 0.012,
    usable: true
  },
  coffee_capsule_single: {
    itemId: 'coffee_capsule_single',
    name: 'Espresso Capsule (5.5g)',
    nameRu: 'Кофейная капсула (5.5 г)',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Hermetic aluminum single-serve espresso capsule for capsule coffee machines.',
    descriptionRu: 'Герметичная алюминиевая капсула с молотым эспрессо для капсульной кофемашины.',
    effects: {},
    weight: 0.006,
    volume: 0.010,
    usable: true
  },
  coffee_stick_single: {
    itemId: 'coffee_stick_single',
    name: 'Instant Coffee 3-in-1 Stick (18g)',
    nameRu: 'Стик кофе «3 в 1» (18 г)',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Portable foil stick containing instant coffee, creamer, and sugar.',
    descriptionRu: 'Порционный фольгированный стик растворимого кофе со сливками и сахаром. Залейте кипятком.',
    effects: {},
    weight: 0.018,
    volume: 0.012,
    usable: true
  },
  coffee_sachet_single: {
    itemId: 'coffee_sachet_single',
    name: 'Freeze-Dried Coffee Sachet (2g)',
    nameRu: 'Саше сублимированного кофе (2 г)',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single-serve sachet of freeze-dried instant arabica coffee.',
    descriptionRu: 'Порционное саше сублимированного кофе на одну чашку. Залейте горячей водой.',
    effects: {},
    weight: 0.002,
    volume: 0.004,
    usable: true
  },

  // === FURNITURE (МЕБЕЛЬ ДЛЯ КВАРТИРЫ) ===
  furn_chair: {
    itemId: 'furn_chair',
    name: 'Chair',
    nameRu: 'Стул',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'A wooden chair for your home.',
    descriptionRu: 'Деревянный стул со спинкой. Можно установить в своей квартире.',
    effects: {},
    weight: 3.5,
    usable: true
  },
  furn_table: {
    itemId: 'furn_table',
    name: 'Table',
    nameRu: 'Обеденный стол',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'A wooden dining table.',
    descriptionRu: 'Деревянный обеденный стол для кухни или гостиной.',
    effects: {},
    weight: 12.0,
    usable: true
  },
  furn_sofa: {
    itemId: 'furn_sofa',
    name: 'Sofa',
    nameRu: 'Мягкий диван',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Comfortable two-seater sofa.',
    descriptionRu: 'Уютный мягкий диван для отдыха в квартире.',
    effects: {},
    weight: 25.0,
    usable: true
  },
  furn_bed: {
    itemId: 'furn_bed',
    name: 'Double Bed',
    nameRu: 'Двуспальная кровать',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'A comfortable bed with soft mattress.',
    descriptionRu: 'Удобная двуспальная кровать с мягким матрасом.',
    effects: {},
    weight: 35.0,
    usable: true
  },
  furn_fridge: {
    itemId: 'furn_fridge',
    name: 'Refrigerator',
    nameRu: 'Холодильник',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Two-compartment home refrigerator.',
    descriptionRu: 'Двухкамерный бытовой холодильник для хранения продуктов.',
    effects: {},
    weight: 45.0,
    usable: true
  },
  furn_tv: {
    itemId: 'furn_tv',
    name: 'TV',
    nameRu: 'Телевизор',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Modern LCD television.',
    descriptionRu: 'Современный ЖК-телевизор для квартиры.',
    effects: {},
    weight: 8.0,
    usable: true
  },
  furn_shelf: {
    itemId: 'furn_shelf',
    name: 'Bookshelf / Rack',
    nameRu: 'Книжный стеллаж',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Open storage rack for books and items.',
    descriptionRu: 'Вместительный открытый стеллаж для вещей и книг.',
    effects: {},
    weight: 15.0,
    usable: true
  },
  furn_plant: {
    itemId: 'furn_plant',
    name: 'Houseplant',
    nameRu: 'Комнатное растение',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'A decorative houseplant in ceramic pot.',
    descriptionRu: 'Декоративное комнатное растение в керамическом горшке.',
    effects: {},
    weight: 4.0,
    usable: true
  },
  furn_wardrobe: {
    itemId: 'furn_wardrobe',
    name: 'Wardrobe',
    nameRu: 'Платяной шкаф',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Large wooden wardrobe for storing clothes and gear.',
    descriptionRu: 'Вместительный платяной шкаф для одежды и вещей.',
    effects: {},
    weight: 35.0,
    usable: true
  },
  furn_nightstand: {
    itemId: 'furn_nightstand',
    name: 'Nightstand',
    nameRu: 'Прикроватная тумбочка',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Compact bedside nightstand with a drawer.',
    descriptionRu: 'Компактная прикроватная тумбочка с выдвижным ящиком.',
    effects: {},
    weight: 8.0,
    usable: true
  },
  furn_kitchen_counter: {
    itemId: 'furn_kitchen_counter',
    name: 'Kitchen Counter',
    nameRu: 'Кухонный гарнитур',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Modular kitchen counter with cabinets.',
    descriptionRu: 'Кухонный гарнитур со столешницей и вместительными шкафчиками.',
    effects: {},
    weight: 30.0,
    usable: true
  },
  furn_tv_cabinet: {
    itemId: 'furn_tv_cabinet',
    name: 'TV Cabinet',
    nameRu: 'Тумба под ТВ',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Low-profile TV stand and media console.',
    descriptionRu: 'Низкая устойчивая тумба под телевизор и медиа-технику.',
    effects: {},
    weight: 16.0,
    usable: true
  },
  furn_carpet: {
    itemId: 'furn_carpet',
    name: 'Carpet',
    nameRu: 'Напольный ковер',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Cozy patterned floor carpet.',
    descriptionRu: 'Мягкий напольный ковер с декоративным узором.',
    effects: {},
    weight: 6.0,
    usable: true
  },
  furn_bath: {
    itemId: 'furn_bath',
    name: 'Bathtub',
    nameRu: 'Ванна',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Enamel bathroom tub.',
    descriptionRu: 'Эмалированная сантехническая ванна.',
    effects: {},
    weight: 40.0,
    usable: true
  },
  furn_sink: {
    itemId: 'furn_sink',
    name: 'Washbasin / Sink',
    nameRu: 'Раковина-умывальник',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Ceramic bathroom or kitchen sink.',
    descriptionRu: 'Керамическая раковина со смесителем.',
    effects: {},
    weight: 12.0,
    usable: true
  },
  furn_toilet: {
    itemId: 'furn_toilet',
    name: 'Toilet',
    nameRu: 'Унитаз',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Ceramic toilet bowl.',
    descriptionRu: 'Керамический сантехнический унитаз со смывным бачком.',
    effects: {},
    weight: 18.0,
    usable: true
  },
  furn_desk: {
    itemId: 'furn_desk',
    name: 'Writing Desk',
    nameRu: 'Письменный стол',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Comfortable work desk with drawers.',
    descriptionRu: 'Удобный рабочий стол для работы или учебы.',
    effects: {},
    weight: 20.0,
    usable: true
  },
  furn_bookshelf: {
    itemId: 'furn_bookshelf',
    name: 'Bookshelf',
    nameRu: 'Книжный шкаф',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Wooden bookshelf for literature and files.',
    descriptionRu: 'Деревянный книжный шкаф со стеклянными дверцами.',
    effects: {},
    weight: 25.0,
    usable: true
  },
  furn_mirror: {
    itemId: 'furn_mirror',
    name: 'Wall Mirror',
    nameRu: 'Настенное зеркало',
    category: 'furniture' as any,
    maxStack: 1,
    icon: '',
    description: 'Framed wall mirror for entryway or bathroom.',
    descriptionRu: 'Настенное зеркало в деревянной рамке.',
    effects: {},
    weight: 5.0,
    usable: true
  },
  
  // === CLOTHING (ОДЕЖДА) ===
  // HEAD
  
  backpack: {
    itemId: 'backpack',
    name: 'Canvas Backpack',
    nameRu: 'Брезентовый рюкзак',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Rugged canvas backpack (28L capacity). Carries large and bulky items.',
    descriptionRu: 'Вместительный брезентовый рюкзак на 28 литров для переноски вещей и припасов.',
    effects: {},
    weight: 0.8,
    volume: 2.5,
    usable: true,
    isContainer: true,
    containerCapacityL: 28.0,
    maxContainedItemVolumeL: 18.0,
    maxContainedWeightKg: 25.0
  },
  beanie_black: {
    itemId: 'beanie_black',
    name: 'Black Beanie',
    nameRu: 'Черная шапка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'A warm woolen black beanie.',
    descriptionRu: 'Теплая шерстяная черная шапка.',
    effects: {},
    weight: 0.1,
    usable: true,
  },
  cap_red: {
    itemId: 'cap_red',
    name: 'Red Cap',
    nameRu: 'Красная кепка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'A simple red baseball cap. Protects from the sun.',
    descriptionRu: 'Простая красная бейсболка. Защищает от солнца.',
    effects: {},
    weight: 0.1,
    usable: true,
  },
  ushanka_hat: {
    itemId: 'ushanka_hat',
    name: 'Ushanka Hat',
    nameRu: 'Шапка-ушанка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Very warm fur hat for severe frosts.',
    descriptionRu: 'Очень теплая меховая шапка для суровых морозов.',
    effects: {},
    weight: 0.3,
    usable: true,
  },

  // FACE
  scarf_blue: {
    itemId: 'scarf_blue',
    name: 'Blue Scarf',
    nameRu: 'Синий шарф',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Knitted warm blue scarf.',
    descriptionRu: 'Вязаный теплый синий шарф.',
    effects: {},
    weight: 0.15,
    usable: true,
  },

  // UNDERWEAR
  tshirt_white: {
    itemId: 'tshirt_white',
    name: 'White T-Shirt',
    nameRu: 'Белая футболка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Light breathable cotton t-shirt.',
    descriptionRu: 'Легкая дышащая хлопковая футболка.',
    effects: {},
    weight: 0.1,
    usable: true,
  },
  tshirt_black: {
    itemId: 'tshirt_black',
    name: 'Black T-Shirt',
    nameRu: 'Черная футболка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Simple black cotton t-shirt.',
    descriptionRu: 'Простая черная хлопковая футболка.',
    effects: {},
    weight: 0.1,
    usable: true,
  },
  long_johns: {
    itemId: 'long_johns',
    name: 'Thermal Underwear',
    nameRu: 'Термобелье',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Warm base layer for cold weather.',
    descriptionRu: 'Теплый базовый слой для холодной погоды.',
    effects: {},
    weight: 0.2,
    usable: true,
  },

  // SHIRTS
  sweater_blue: {
    itemId: 'sweater_blue',
    name: 'Blue Sweater',
    nameRu: 'Синяя кофта',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Comfortable blue knitted sweater.',
    descriptionRu: 'Удобная синяя вязаная кофта.',
    effects: {},
    weight: 0.4,
    usable: true,
  },
  plaid_shirt: {
    itemId: 'plaid_shirt',
    name: 'Plaid Shirt',
    nameRu: 'Клетчатая рубашка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Flannel plaid shirt. Classic.',
    descriptionRu: 'Фланелевая клетчатая рубашка. Классика.',
    effects: {},
    weight: 0.3,
    usable: true,
  },

  // JACKETS
  leather_jacket: {
    itemId: 'leather_jacket',
    name: 'Leather Jacket',
    nameRu: 'Кожаная куртка',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Tough leather jacket. Good wind protection.',
    descriptionRu: 'Прочная кожаная куртка. Хорошо защищает от ветра.',
    effects: {},
    weight: 1.2,
    usable: true,
  },
  winter_jacket: {
    itemId: 'winter_jacket',
    name: 'Winter Down Jacket',
    nameRu: 'Зимний пуховик',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Heavy insulated jacket for extreme cold.',
    descriptionRu: 'Тяжелая утепленная куртка для сильных морозов.',
    effects: {},
    weight: 1.5,
    usable: true,
  },
  raincoat_yellow: {
    itemId: 'raincoat_yellow',
    name: 'Yellow Raincoat',
    nameRu: 'Желтый дождевик',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Waterproof raincoat. Keeps you dry but not very breathable.',
    descriptionRu: 'Водонепроницаемый плащ. Сохранит сухим, но почти не дышит.',
    effects: {},
    weight: 0.3,
    usable: true,
  },

  // LEGS
  jeans_blue: {
    itemId: 'jeans_blue',
    name: 'Blue Jeans',
    nameRu: 'Синие джинсы',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Classic durable denim jeans.',
    descriptionRu: 'Классические прочные джинсы.',
    effects: {},
    weight: 0.6,
    usable: true,
  },
  cargo_pants: {
    itemId: 'cargo_pants',
    name: 'Cargo Pants',
    nameRu: 'Штаны карго',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Practical pants with many pockets.',
    descriptionRu: 'Практичные штаны с множеством карманов.',
    effects: {},
    weight: 0.7,
    usable: true,
  },
  shorts_khaki: {
    itemId: 'shorts_khaki',
    name: 'Khaki Shorts',
    nameRu: 'Шорты хаки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Lightweight shorts for hot weather.',
    descriptionRu: 'Легкие шорты для жаркой погоды.',
    effects: {},
    weight: 0.2,
    usable: true,
  },

  // FEET
  sneakers_white: {
    itemId: 'sneakers_white',
    name: 'White Sneakers',
    nameRu: 'Белые кроссовки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Comfortable sports shoes.',
    descriptionRu: 'Удобная спортивная обувь.',
    effects: {},
    weight: 0.5,
    usable: true,
  },
  work_boots: {
    itemId: 'work_boots',
    name: 'Work Boots',
    nameRu: 'Рабочие ботинки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Heavy duty leather boots.',
    descriptionRu: 'Тяжелые кожаные рабочие ботинки.',
    effects: {},
    weight: 1.2,
    usable: true,
  },
  winter_boots: {
    itemId: 'winter_boots',
    name: 'Winter Boots',
    nameRu: 'Зимние ботинки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Insulated boots for snow.',
    descriptionRu: 'Утепленные ботинки для снега.',
    effects: {},
    weight: 1.5,
    usable: true,
  },
  socks_white: {
    itemId: 'socks_white',
    name: 'Cotton Socks',
    nameRu: 'Хлопковые носки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Simple white socks.',
    descriptionRu: 'Простые белые носки.',
    effects: {},
    weight: 0.05,
    usable: true,
  },
  socks_wool: {
    itemId: 'socks_wool',
    name: 'Woolen Socks',
    nameRu: 'Шерстяные носки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Warm thick knitted socks.',
    descriptionRu: 'Теплые толстые вязаные носки.',
    effects: {},
    weight: 0.1,
    usable: true,
  },

  // HANDS
  gloves_leather: {
    itemId: 'gloves_leather',
    name: 'Leather Gloves',
    nameRu: 'Кожаные перчатки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Protects hands from cold and scratches.',
    descriptionRu: 'Защищают руки от холода и царапин.',
    effects: {},
    weight: 0.1,
    usable: true,
  },
  gloves_winter: {
    itemId: 'gloves_winter',
    name: 'Winter Gloves',
    nameRu: 'Зимние перчатки',
    category: 'clothing',
    maxStack: 1,
    icon: '',
    description: 'Thick insulated gloves.',
    descriptionRu: 'Толстые утепленные перчатки.',
    effects: {},
    weight: 0.2,
    usable: true,
  },

  litter_trash: {
    itemId: 'litter_trash',
    name: 'Recyclable Street Litter',
    nameRu: 'Уличный мусор (Вторсырье)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Empty bottles, tin cans or crumpled paper gathered from city sidewalks. Throw into dumpster for cash reward.',
    descriptionRu: 'Смятые жестянные банки, пластик и бумаги с уличных тротуаров. Выбросьте в урну или контейнер за вознаграждение.',
    effects: {},
    weight: 0.1,
    usable: false
  },

  // === VALUABLES (ЦЕННОСТИ) ===
  valuable_gold_watch: {
    itemId: 'valuable_gold_watch',
    name: 'Gold Wristwatch Slava',
    nameRu: 'Золотые наручные часы «Слава»',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Gold-plated Soviet automatic mechanical wristwatch on leather strap.',
    descriptionRu: 'Позолоченные механические часы на кожаном ремешке с автоподзаводом.',
    effects: {},
    weight: 0.15,
    usable: true
  },
  valuable_silver_pocket_watch: {
    itemId: 'valuable_silver_pocket_watch',
    name: 'Antique Silver Pocket Watch',
    nameRu: 'Карманные серебряные часы',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Heavy 925 sterling silver pocket watch with hinged engraved lid.',
    descriptionRu: 'Тяжелые серебряные карманные часы 925 пробы с резным узором.',
    effects: {},
    weight: 0.22,
    usable: true
  },
  valuable_diamond_ring: {
    itemId: 'valuable_diamond_ring',
    name: 'Gold Ring with Diamond',
    nameRu: 'Золотое кольцо с бриллиантом',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: '585 yellow gold ring with brilliant-cut sparkling diamond.',
    descriptionRu: 'Кольцо из желтого золота 585 пробы со сверкающим бриллиантом.',
    effects: {},
    weight: 0.05,
    usable: false
  },
  valuable_gold_chain: {
    itemId: 'valuable_gold_chain',
    name: 'Heavy Gold Chain',
    nameRu: 'Массивная золотая цепочка',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Solid gold chain in Bismarck weave with lobster lock.',
    descriptionRu: 'Толстая цепь из литого золота плетения «Бисмарк».',
    effects: {},
    weight: 0.12,
    usable: false
  },
  valuable_amber_pendant: {
    itemId: 'valuable_amber_pendant',
    name: 'Baltic Amber Pendant',
    nameRu: 'Балтийский янтарный кулон',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Honey Baltic amber piece set in fine silver bezel.',
    descriptionRu: 'Крупный медовый янтарь в изящном серебряном обрамлении.',
    effects: {},
    weight: 0.08,
    usable: false
  },
  valuable_antique_coin: {
    itemId: 'valuable_antique_coin',
    name: 'Imperial Silver Coin 1913',
    nameRu: 'Старинная серебряная монета (1 Рубль 1913 г.)',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Rare collectible Tsarist silver rouble coin.',
    descriptionRu: 'Коллекционная серебряная монета царской чеканки.',
    effects: {},
    weight: 0.03,
    usable: false
  },
  valuable_ruby_earrings: {
    itemId: 'valuable_ruby_earrings',
    name: 'Gold Earrings with Rubies',
    nameRu: 'Золотые серьги с рубинами',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Pair of gold drop earrings set with crimson rubies.',
    descriptionRu: 'Пара золотых сережек с насыщенно-красными рубинами.',
    effects: {},
    weight: 0.04,
    usable: false
  },
  valuable_silver_cigarette_case: {
    itemId: 'valuable_silver_cigarette_case',
    name: 'Engraved Silver Cigarette Case',
    nameRu: 'Серебряный гравированный портсигар',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Sterling silver engraved case with spring-loaded catch.',
    descriptionRu: 'Массивный портсигар из черненого серебра с гравировкой.',
    effects: {},
    weight: 0.25,
    usable: false
  },
  valuable_faberge_egg_replica: {
    itemId: 'valuable_faberge_egg_replica',
    name: 'Souvenir Imperial Egg',
    nameRu: 'Сувенирное яйцо в стиле Фаберже',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Jeweled souvenir egg coated in royal blue enamel and gold filigree.',
    descriptionRu: 'Ювелирный сувенир, покрытый синей эмалью и позолотой.',
    effects: {},
    weight: 0.45,
    usable: false
  },
  valuable_gold_bar_small: {
    itemId: 'valuable_gold_bar_small',
    name: 'Small Gold Bullion Bar (50g)',
    nameRu: 'Слиток золота (50г)',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Stamped 999.9 fine gold bank ingot.',
    descriptionRu: 'Банковский мерный слиток чистейшего золота 999.9 пробы.',
    effects: {},
    weight: 0.05,
    usable: false
  },
  valuable_silver_bar_100g: {
    itemId: 'valuable_silver_bar_100g',
    name: 'Silver Bullion Bar (100g)',
    nameRu: 'Слиток серебра (100г)',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Stamped 999 fine silver bullion bar in plastic capsule.',
    descriptionRu: 'Мерный банковский слиток серебра 999 пробы в капсуле.',
    effects: {},
    weight: 0.1,
    usable: false
  },
  valuable_jade_figurine: {
    itemId: 'valuable_jade_figurine',
    name: 'Carved Jade Statuette',
    nameRu: 'Нефритовая резная статуэтка',
    category: 'valuable',
    maxStack: 1,
    icon: '',
    description: 'Hand-carved green jade dragon figurine on dark wood stand.',
    descriptionRu: 'Статуэтка из темно-зеленого нефрита на деревянной подставке.',
    effects: {},
    weight: 0.38,
    usable: false
  },

  // === UNIFIED KITCHENWARE & TABLEWARE (ЕДИНАЯ КУХОННАЯ УТВАРЬ И ПОСУДА С АТРИБУТАМИ) ===
  pot: {
    itemId: 'pot',
    name: 'Pot',
    nameRu: 'Кастрюля',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Kitchen cooking pot with lid. Material, capacity, shape, color, and pattern are defined in attributes.',
    descriptionRu: 'Кухонная кастрюля для варки и тушения. Материал, вместимость, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 1.35,
    volume: 4.0,
    usable: true,
    kitchenwareAttributes: {
      kind: 'pot',
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 3500,
      shape: 'cylindrical',
      shapeNameRu: 'Цилиндрическая с крышкой',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#64748b',
      pattern: 'none',
      patternNameRu: 'Без узора',
      lidRu: 'Стеклянная с пароотводом',
      handleRu: 'Две боковые стальные',
      dimensionCm: 22
    }
  },
  saute_pan: {
    itemId: 'saute_pan',
    name: 'Sauté Pan',
    nameRu: 'Сотейник',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Deep straight-walled sauté pan with long handle and lid. Material, volume, shape, color, and pattern are stored in attributes.',
    descriptionRu: 'Глубокий сотейник с высокими прямыми бортами и длинной ручкой для тушения, соусов и пассерования.',
    effects: {},
    weight: 1.15,
    volume: 2.8,
    usable: true,
    kitchenwareAttributes: {
      kind: 'saute_pan',
      material: 'nonstick_aluminum',
      materialRu: 'Литой алюминий',
      coatingRu: 'Антипригарное мраморное',
      capacityMl: 2400,
      shape: 'deep_straight',
      shapeNameRu: 'Глубокий с прямыми бортами',
      color: '#334155',
      colorNameRu: 'Графитовый',
      accentColor: '#1e293b',
      pattern: 'marbled',
      patternNameRu: 'Мраморная крошка',
      patternColor: '#cbd5e1',
      lidRu: 'Стеклянная со стальным ободком',
      handleRu: 'Длинная термостойкая бакелитовая',
      dimensionCm: 24
    }
  },
  frying_pan: {
    itemId: 'frying_pan',
    name: 'Frying Pan',
    nameRu: 'Сковорода',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Round frying skillet with long handle. Material, volume, shape, color, and pattern are defined in attributes.',
    descriptionRu: 'Кухонная сковорода для жарки и обжаривания. Материал, объём, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 1.6,
    volume: 2.2,
    usable: true,
    kitchenwareAttributes: {
      kind: 'frying_pan',
      material: 'cast_iron',
      materialRu: 'Чугун',
      coatingRu: 'Природный промасленный слой',
      capacityMl: 1800,
      shape: 'round_shallow',
      shapeNameRu: 'Круглая классическая',
      color: '#1e293b',
      colorNameRu: 'Чёрный матовый',
      accentColor: '#78350f',
      pattern: 'none',
      patternNameRu: 'Без узора',
      handleRu: 'Длинная деревянная съёмная',
      dimensionCm: 26
    }
  },
  kettle: {
    itemId: 'kettle',
    name: 'Kettle',
    nameRu: 'Чайник',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Kitchen kettle for boiling water and brewing tea. Material, volume, shape, color, pattern, and type are defined in attributes.',
    descriptionRu: 'Кухонный чайник для кипячения воды и заваривания. Материал, объём, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 1.15,
    volume: 2.6,
    usable: true,
    kitchenwareAttributes: {
      kind: 'kettle',
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Сатинированный металл',
      capacityMl: 2200,
      shape: 'conical',
      shapeNameRu: 'Конический наплитный',
      color: '#cbd5e1',
      colorNameRu: 'Хромированный стальной',
      accentColor: '#1e293b',
      pattern: 'brushed',
      patternNameRu: 'Сатинированная полировка',
      lidRu: 'Съёмная металлическая',
      handleRu: 'Дугообразная термостойкая',
      featureRu: 'Откидной свисток на носике',
      hasWhistle: true,
      dimensionCm: 20
    }
  },
  plate: {
    itemId: 'plate',
    name: 'Plate',
    nameRu: 'Тарелка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Dinner plate for serving food. Material, volume, shape, color, and pattern are stored in attributes.',
    descriptionRu: 'Столовая тарелка для подачи блюд. Материал, вместимость, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.38,
    volume: 0.55,
    usable: true,
    kitchenwareAttributes: {
      kind: 'plate',
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Белая глазурь',
      capacityMl: 450,
      shape: 'round_flat',
      shapeNameRu: 'Круглая столовая',
      color: '#f8fafc',
      colorNameRu: 'Молочно-белый',
      accentColor: '#eab308',
      pattern: 'gold_rim',
      patternNameRu: 'Тонкая золотая кайма',
      patternColor: '#eab308',
      dimensionCm: 24
    }
  },
  bowl: {
    itemId: 'bowl',
    name: 'Bowl',
    nameRu: 'Миска',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Deep bowl for soups, broths, salads, and mixing. Material, volume, shape, color, and pattern are defined in attributes.',
    descriptionRu: 'Глубокая миска для супов, бульонов, салатов и смешивания. Материал, объём, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.25,
    volume: 0.75,
    usable: true,
    kitchenwareAttributes: {
      kind: 'bowl',
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 650,
      shape: 'deep_round',
      shapeNameRu: 'Глубокая округлая пиала',
      color: '#f5f0e6',
      colorNameRu: 'Кремовый',
      accentColor: '#1d4ed8',
      pattern: 'blue_rim',
      patternNameRu: 'Синяя кайма по ободку',
      patternColor: '#1d4ed8',
      dimensionCm: 16
    }
  },
  mug: {
    itemId: 'mug',
    name: 'Mug',
    nameRu: 'Кружка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Beverage mug for tea, coffee, or water. Material, volume, shape, color, and pattern are defined in attributes.',
    descriptionRu: 'Кружка для горячих и холодных напитков. Материал, объём, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.28,
    volume: 0.4,
    usable: true,
    kitchenwareAttributes: {
      kind: 'mug',
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 350,
      shape: 'cylindrical',
      shapeNameRu: 'Цилиндрическая с ручкой',
      color: '#e7dcc8',
      colorNameRu: 'Тёплый бежевый',
      accentColor: '#92400e',
      pattern: 'glaze_drip',
      patternNameRu: 'Глазурь с подтёками',
      patternColor: '#b45309',
      handleRu: 'Боковая петлевая',
      dimensionCm: 10
    }
  },
  cup: {
    itemId: 'cup',
    name: 'Cup',
    nameRu: 'Чашка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Tea or coffee cup with optional saucer. Material, volume, shape, color, and pattern are stored in attributes.',
    descriptionRu: 'Чайная или кофейная чашка. Материал, объём, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.22,
    volume: 0.28,
    usable: true,
    kitchenwareAttributes: {
      kind: 'cup',
      material: 'porcelain',
      materialRu: 'Тонкий фарфор',
      coatingRu: 'Фарфоровая глазурь',
      capacityMl: 220,
      shape: 'teacup_saucer',
      shapeNameRu: 'Чайная чашка с блюдцем',
      color: '#ffffff',
      colorNameRu: 'Белоснежный',
      accentColor: '#eab308',
      pattern: 'gzhel',
      patternNameRu: 'Кобальтовая роспись и золотой кант',
      patternColor: '#2563eb',
      handleRu: 'Изящная узорная',
      featureRu: 'В комплекте с блюдцем',
      hasSaucer: true,
      dimensionCm: 9
    }
  },
  spoon: {
    itemId: 'spoon',
    name: 'Spoon',
    nameRu: 'Ложка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Table or kitchen spoon. Material, scoop volume, shape, color, and pattern are stored in attributes.',
    descriptionRu: 'Ложка для еды и готовки. Материал, объём черпала, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.06,
    volume: 0.05,
    usable: true,
    kitchenwareAttributes: {
      kind: 'spoon',
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 20,
      shape: 'tablespoon_oval',
      shapeNameRu: 'Столовая овальная',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#94a3b8',
      pattern: 'none',
      patternNameRu: 'Гладкая полировка',
      handleRu: 'Плоская эргономичная',
      dimensionCm: 20
    }
  },
  fork: {
    itemId: 'fork',
    name: 'Fork',
    nameRu: 'Вилка',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Dinner fork. Can hold a bite-sized food morsel on its tines. Material, shape, color, and pattern are defined in attributes.',
    descriptionRu: 'Столовая вилка. Можно наколоть небольшой кусочек еды. Материал, форма, цвет и узор заданы в атрибутах.',
    effects: {},
    weight: 0.05,
    volume: 0.04,
    usable: false,
    isContainer: true,
    containerCapacityL: 0.08,
    maxContainedItemVolumeL: 0.08,
    maxContainedWeightKg: 0.35,
    allowedItemCategories: ['food'],
    kitchenwareAttributes: {
      kind: 'fork',
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 0,
      shape: 'dinner_4_tine',
      shapeNameRu: 'Столовая четырёхзубцовая',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#94a3b8',
      pattern: 'none',
      patternNameRu: 'Гладкая полировка',
      handleRu: 'Классическая стальная',
      featureRu: '4 зубца',
      dimensionCm: 20
    }
  },
  kitchen_knife: {
    itemId: 'kitchen_knife',
    name: 'Kitchen Knife',
    nameRu: 'Кухонный нож',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Kitchen knife for slicing and food prep. Blade material, shape, color, and handle are defined in attributes.',
    descriptionRu: 'Кухонный нож для нарезки и разделки продуктов. Материал клинка, форма, цвет и отделка заданы в атрибутах.',
    effects: {},
    weight: 0.28,
    volume: 0.14,
    usable: true,
    kitchenwareAttributes: {
      kind: 'kitchen_knife',
      material: 'stainless_steel',
      materialRu: 'Кованая нержавеющая сталь',
      coatingRu: 'Сатинированная шлифовка',
      capacityMl: 0,
      shape: 'chef_blade',
      shapeNameRu: 'Шеф-нож с широким клинком',
      color: '#cbd5e1',
      colorNameRu: 'Сталь и тёмный орех',
      accentColor: '#5c3a21',
      pattern: 'brushed',
      patternNameRu: 'Сатинированная полировка',
      handleRu: 'Накладки из массива ореха на заклёпках',
      featureRu: 'Прямая заточка клинка',
      dimensionCm: 32
    }
  },
  rolling_pin: {
    itemId: 'rolling_pin',
    name: 'Rolling Pin',
    nameRu: 'Скалка (классическая с вращающимися ручками)',
    category: 'tool',
    maxStack: 1,
    icon: '',
    description: 'Kitchen rolling pin for flattening dough into sheets and flatbreads. Model, shape, material, color, and embossed pattern are defined in attributes.',
    descriptionRu: 'Кухонная скалка для раскатки теста в лепёшки и тонкие пласты. Модель, форма, материал, цвет и рельефный узор задаются в атрибутах.',
    effects: {},
    weight: 0.42,
    volume: 0.45,
    usable: false,
    rollingPinAttributes: buildRollingPinAttributes({ modelId: 'classic_handles' }),
  },
  dough: {
    itemId: 'dough',
    name: 'Homemade Dough',
    nameRu: 'Универсальное домашнее тесто (комок)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Hand-kneaded culinary dough with dynamic proportions, color, shape, thickness, fillings, and cooking state.',
    descriptionRu: 'Домашнее тесто с реальными пропорциями, цветом, формой, толщиной, начинками и термообработкой. Можно раскатывать скалкой, резать ножом, формовать в разных слотах сетки, начинять, сворачивать, варить, жарить и печь.',
    effects: { hunger: 16 },
    weight: 0.40,
    volume: 0.42,
    usable: true,
    portions: 4,
    maxPortions: 4,
    fullnessPerBite: 5,
    doughAttributes: buildDefaultDoughAttributes(),
  },
  culinary_mass: {
    itemId: 'culinary_mass',
    name: 'Culinary Mass',
    nameRu: 'Универсальная кулинарная масса',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Dynamic culinary mass (mince, puree, paste, egg mix, emulsion, cream, foam) with real composition, moisture, fat, aeration, binding, and cooking state.',
    descriptionRu: 'Пластичная или измельчённая масса (фарш, пюре, паста, яичная смесь, эмульсия, крем, пена) с реальным составом, влажностью, жирностью, связкой и термообработкой.',
    effects: { hunger: 18 },
    weight: 0.25,
    volume: 0.25,
    usable: true,
    portions: 3,
    maxPortions: 3,
    fullnessPerBite: 6,
    culinaryMassAttributes: buildDefaultCulinaryMassAttributes(),
  },
  cooked_grain: {
    itemId: 'cooked_grain',
    name: 'Hydrated Grain / Pasta',
    nameRu: 'Приготовленная крупа / паста',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Physically hydrated grain, pasta, or legume with real absorbed liquid, starch gelatinization, stickiness, and texture stage.',
    descriptionRu: 'Крупа, паста или бобовые с реальной гидратацией, впитанной жидкостью, желатинизацией крахмала и степенью готовности.',
    effects: { hunger: 22 },
    weight: 0.3,
    volume: 0.32,
    usable: true,
    portions: 3,
    maxPortions: 3,
    fullnessPerBite: 7,
  },
  composite_dish: {
    itemId: 'composite_dish',
    name: 'Composite Dish',
    nameRu: 'Сборное домашнее блюдо',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Unified multi-component dish (salad, soup, bowl, burger, sandwich, roll, layered cake) with exact mass, macros, temperature, and flavor balance.',
    descriptionRu: 'Сборное многокомпонентное блюдо (салат, суп, боул, бургер, сэндвич, ролл, слоёный торт/запеканка) с точным весом, КБЖУ, температурой и балансом вкуса.',
    effects: { hunger: 28 },
    weight: 0.35,
    volume: 0.38,
    usable: true,
    portions: 2,
    maxPortions: 2,
    fullnessPerBite: 14,
  },

  // === UNIFIED STORAGE BOXES (УНИФИЦИРОВАННЫЕ КОРОБКИ) ===
  box_cardboard_large: {
    itemId: 'box_cardboard_large',
    name: 'Unified Cardboard Box (Large 15L)',
    nameRu: 'Картонная коробка (Большая 15л)',
    category: 'misc',
    maxStack: 5,
    icon: '',
    description: 'Large corrugated cardboard box.',
    descriptionRu: 'Большая прочная картонная коробка (15л) для бытовых предметов.',
    effects: {},
    weight: 0.30,
    volume: 15.0,
    usable: false,
    isContainer: true,
    containerCapacityL: 15.0,
    maxContainedItemVolumeL: 15.0,
    maxContainedWeightKg: 12.0,
    packagingSize: 'large',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Гофрокороб упаковочный 15л',
    materialFinish: 'kraft',
    closureType: 'tuck_flap',
    capColor: '#b45309',
    containerTintColor: '#d9b382',
    labelColor: '#78350f',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fef3c7',
    labelText: '15Л'
  },
  box_cardboard_medium: {
    itemId: 'box_cardboard_medium',
    name: 'Unified Cardboard Box (Medium 5L)',
    nameRu: 'Картонная коробка (Средняя 5л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Medium cardboard box.',
    descriptionRu: 'Средняя картонная коробка (5л) для яиц, хлопьев или запчастей.',
    effects: {},
    weight: 0.15,
    volume: 5.0,
    usable: false,
    isContainer: true,
    containerCapacityL: 5.0,
    maxContainedItemVolumeL: 5.0,
    maxContainedWeightKg: 5.0,
    packagingSize: 'medium',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Гофрокороб картонный 5л',
    materialFinish: 'kraft',
    closureType: 'tuck_flap',
    capColor: '#b45309',
    containerTintColor: '#deb887',
    labelColor: '#78350f',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fef3c7',
    labelText: '5Л'
  },
  box_cardboard_small: {
    itemId: 'box_cardboard_small',
    name: 'Unified Cardboard Box (Small 1L)',
    nameRu: 'Картонная коробка (Малая 1л)',
    category: 'misc',
    maxStack: 15,
    icon: '',
    description: 'Small cardboard box.',
    descriptionRu: 'Малая картонная коробочка объемом 1л для чая, спичек или медикаментов.',
    effects: {},
    weight: 0.05,
    volume: 1.0,
    usable: false,
    isContainer: true,
    containerCapacityL: 1.0,
    maxContainedItemVolumeL: 1.0,
    maxContainedWeightKg: 1.5,
    packagingSize: 'small',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Малая картонная коробочка 1л',
    materialFinish: 'kraft',
    closureType: 'tuck_flap',
    capColor: '#d97706',
    containerTintColor: '#e5c9a3',
    labelColor: '#92400e',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    labelText: '1Л'
  },

  // === UNIFIED CONTAINERS: CLAY POTS, GLASS JARS, TIN CANS, DAIRY CUPS & MEDICAL PACKAGING ===
  pot_clay_small: {
    itemId: 'pot_clay_small',
    name: 'Small Clay Pot (0.25L)',
    nameRu: 'Малый глиняный горшочек (0.25л)',
    category: 'misc',
    maxStack: 5,
    icon: '',
    description: 'Small glazed ceramic pot (0.25L) for butter, honey, or sour cream.',
    descriptionRu: 'Малый глазурованный керамический горшочек (0.25л) для топлёного масла, сметаны или мёда.',
    effects: {},
    weight: 0.25,
    volume: 0.30,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'clay_pot',
    packagingShapeNameRu: 'Малый глиняный горшочек 0.25л',
    materialFinish: 'ceramic',
    closureType: 'cork_plug',
    capColor: '#7c2d12',
    containerTintColor: '#c2410c',
    labelColor: '#9a3412',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fef3c7',
    labelText: '0.25Л'
  },
  pot_clay_medium: {
    itemId: 'pot_clay_medium',
    name: 'Medium Clay Pot (0.5L)',
    nameRu: 'Глиняный горшок средний (0.5л)',
    category: 'misc',
    maxStack: 5,
    icon: '',
    description: 'Traditional glazed ceramic pot (0.5L) with lid for sour cream, lard, or stews.',
    descriptionRu: 'Глазурованный керамический горшок (0.5л) с крышкой для деревенской сметаны, смальца или топлёного жира.',
    effects: {},
    weight: 0.38,
    volume: 0.55,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'clay_pot',
    packagingShapeNameRu: 'Глазурованный керамический горшок 0.5л',
    materialFinish: 'ceramic',
    closureType: 'cork_plug',
    capColor: '#7c2d12',
    containerTintColor: '#c2410c',
    labelColor: '#78350f',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fef3c7',
    labelText: '0.5Л'
  },
  pot_clay_large: {
    itemId: 'pot_clay_large',
    name: 'Large Clay Pot (1L)',
    nameRu: 'Большой глиняный горшок (1л)',
    category: 'misc',
    maxStack: 3,
    icon: '',
    description: 'Large traditional earthenware pot (1.0L) for stews, lard, or fermented dairy.',
    descriptionRu: 'Большой традиционный глиняный чугунок/горшок (1л) для смальца, жаркого или закваски.',
    effects: {},
    weight: 0.65,
    volume: 1.15,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'clay_pot',
    packagingShapeNameRu: 'Большой глиняный горшок 1л',
    materialFinish: 'ceramic',
    closureType: 'cork_plug',
    capColor: '#7c2d12',
    containerTintColor: '#9a3412',
    labelColor: '#78350f',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fef3c7',
    labelText: '1.0Л'
  },
  jar_spice_small: {
    itemId: 'jar_spice_small',
    name: 'Spice Glass Jar (0.1L)',
    nameRu: 'Баночка для специй (0.1л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Compact glass spice jar with shaker/grinder cap (0.1L).',
    descriptionRu: 'Маленькая стеклянная баночка с крышкой-дозатором (0.1л) для пряностей, соли и молотых специй.',
    effects: {},
    weight: 0.09,
    volume: 0.12,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'glass_jar',
    packagingShapeNameRu: 'Баночка-дозатор для специй 0.1л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#1e293b',
    containerTintColor: '#e0f2fe',
    labelColor: '#15803d',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    labelText: 'СПЕЦИИ'
  },
  jar_glass_3l: {
    itemId: 'jar_glass_3l',
    name: '3-Liter Glass Jar (3L)',
    nameRu: 'Трёхлитровая стеклянная банка (3л)',
    category: 'misc',
    maxStack: 2,
    icon: '',
    description: 'Classic Soviet/Russian 3-liter glass jar for pickles, compote, or milk.',
    descriptionRu: 'Классическая трёхлитровая стеклянная банка (3л) под закатку или пластиковую крышку для солений, маринадов и компота.',
    effects: {},
    weight: 0.95,
    volume: 3.3,
    usable: true,
    packagingSize: 'large',
    packagingShape: 'glass_jar',
    packagingShapeNameRu: 'Трёхлитровая стеклянная банка под закатку',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#d97706',
    containerTintColor: '#dcfce7',
    labelColor: '#166534',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fefce8',
    labelText: '3.0Л'
  },
  can_metal_flat: {
    itemId: 'can_metal_flat',
    name: 'Flat Tin Can (0.18L)',
    nameRu: 'Плоская консервная шайба (0.18л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Low cylindrical flat tin can for caviar, pate, or tuna.',
    descriptionRu: 'Низкая широкая жестяная банка-шайба (0.18л) с ключом-кольцом для икры, паштетов и рыбного филе.',
    effects: {},
    weight: 0.05,
    volume: 0.20,
    usable: true,
    packagingSize: 'mini',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Плоская консервная шайба с ключом',
    materialFinish: 'metallic',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#94a3b8',
    labelColor: '#0284c7',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '0.18Л'
  },
  can_metal_oval: {
    itemId: 'can_metal_oval',
    name: 'Oval Fish Tin Can (0.20L)',
    nameRu: 'Овальная консервная банка (0.20л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Elongated oval golden tin can for sprats, sardines, or herring in oil.',
    descriptionRu: 'Продолговатая овальная жестяная банка (0.20л) для шпрот, сардин и сельди в масле.',
    effects: {},
    weight: 0.06,
    volume: 0.22,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Овальная рыбная консерва 0.20л',
    materialFinish: 'metallic',
    closureType: 'peel_foil',
    capColor: '#fbbf24',
    containerTintColor: '#d97706',
    labelColor: '#1e3a8a',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fefce8',
    labelText: 'РЫБА'
  },
  tin_round_mini: {
    itemId: 'tin_round_mini',
    name: 'Mini Round Metal Tin (30ml)',
    nameRu: 'Круглая жестяная баночка-шайба (30мл)',
    category: 'misc',
    maxStack: 15,
    icon: '',
    description: 'Pocket-sized flat metal tin for aromatic balm, wax, or salve.',
    descriptionRu: 'Миниатюрная круглая жестяная баночка (30мл) с плотной крышкой для бальзама или мази.',
    effects: {},
    weight: 0.02,
    volume: 0.04,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'tin_can',
    packagingShapeNameRu: 'Карманная круглая баночка-шайба',
    materialFinish: 'metallic',
    closureType: 'snap_lid',
    capColor: '#dc2626',
    containerTintColor: '#b91c1c',
    labelColor: '#991b1b',
    labelAccentColor: '#fde047',
    labelPaperColor: '#fef2f2',
    labelText: '30МЛ'
  },
  cup_plastic_dairy_small: {
    itemId: 'cup_plastic_dairy_small',
    name: 'Plastic Dairy Cup (0.2L)',
    nameRu: 'Пластиковый стаканчик с фольгой (0.2л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Small polypropylene dairy cup sealed with aluminum foil (0.2L).',
    descriptionRu: 'Малый пластиковый стаканчик (0.2л), запаянный фольгированной мембраной, для йогурта, сметаны или мусса.',
    effects: {},
    weight: 0.02,
    volume: 0.22,
    usable: true,
    packagingSize: 'mini',
    packagingShape: 'dairy_cup',
    packagingShapeNameRu: 'Стаканчик с фольгированной крышкой 0.2л',
    materialFinish: 'glossy',
    closureType: 'peel_foil',
    capColor: '#e2e8f0',
    containerTintColor: '#ffffff',
    labelColor: '#2563eb',
    labelAccentColor: '#38bdf8',
    labelPaperColor: '#ffffff',
    labelText: '0.2Л'
  },
  cup_plastic_dairy_medium: {
    itemId: 'cup_plastic_dairy_medium',
    name: 'Plastic Dairy Tub (0.4L)',
    nameRu: 'Пластиковый контейнер-ванночка (0.4л)',
    category: 'misc',
    maxStack: 8,
    icon: '',
    description: 'Medium plastic tub container (0.4L) for sour cream, cream cheese, or paste.',
    descriptionRu: 'Средний пластиковый стакан-ванночка (0.4л) с крышкой для сметаны, творожного сыра, хумуса или пасты.',
    effects: {},
    weight: 0.04,
    volume: 0.44,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'dairy_cup',
    packagingShapeNameRu: 'Пластиковый стакан-ванночка 0.4л',
    materialFinish: 'glossy',
    closureType: 'snap_lid',
    capColor: '#f8fafc',
    containerTintColor: '#ffffff',
    labelColor: '#16a34a',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: '0.4Л'
  },
  bottle_sauce_squeeze: {
    itemId: 'bottle_sauce_squeeze',
    name: 'Squeeze Sauce Bottle (0.4L)',
    nameRu: 'Пластиковая бутылка-дозатор (0.4л)',
    category: 'misc',
    maxStack: 8,
    icon: '',
    description: 'Flexible plastic squeeze bottle with nozzle cap for sauces, ketchup, or mayonnaise.',
    descriptionRu: 'Мягкая пластиковая бутылка с носиком-дозатором (0.4л) для кетчупа, майонеза, горчицы и соусов.',
    effects: {},
    weight: 0.04,
    volume: 0.42,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'squeeze_bottle',
    packagingShapeNameRu: 'Бутылка-дозатор с носиком 0.4л',
    materialFinish: 'glossy',
    closureType: 'dropper_cap',
    capColor: '#dc2626',
    containerTintColor: '#ef4444',
    labelColor: '#991b1b',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    labelText: 'СОУС 0.4Л'
  },
  pouch_baby_puree: {
    itemId: 'pouch_baby_puree',
    name: 'Baby Puree Pouch (90ml)',
    nameRu: 'Упаковка детского пюре (90г)',
    category: 'food',
    maxStack: 8,
    icon: '',
    description: 'Soft stand-up spout pouch with wide ribbed child-safe screw cap (90 ml) for fruit and vegetable purees.',
    descriptionRu: 'Мягкая упаковка-пауч типа «Агуша» с крупной ребристой винтовой крышечкой (90 мл) для фруктовых и овощных пюре. Поддерживает настройку цвета упаковки, крышки и этикетки.',
    effects: { hunger: 12, thirst: 8 },
    weight: 0.01,
    volume: 0.1,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'doypack',
    packagingShapeNameRu: 'Мягкий пауч-дой-пак с крышечкой 90 мл',
    materialFinish: 'glossy',
    closureType: 'screw_cap',
    capColor: '#16a34a',
    capColorNameRu: 'Зелёный',
    containerTintColor: '#86efac',
    labelColor: '#15803d',
    labelColorNameRu: 'Тёмно-зелёный',
    labelAccentColor: '#fde047',
    labelPaperColor: '#fefce8',
    labelText: 'ПЮРЕ'
  },
  tube_ointment_small: {
    itemId: 'tube_ointment_small',
    name: 'Aluminum Ointment Tube (50ml)',
    nameRu: 'Металлический тюбик (50мл)',
    category: 'med',
    maxStack: 10,
    icon: '',
    description: 'Collapsible aluminum medical/culinary tube with screw cap (50ml).',
    descriptionRu: 'Унифицированный алюминиевый тюбик с завинчивающимся колпачком (50мл) для мазей, гелей или паст.',
    effects: {},
    weight: 0.02,
    volume: 0.06,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'squeeze_tube',
    packagingShapeNameRu: 'Алюминиевый тюбик с колпачком 50мл',
    materialFinish: 'metallic',
    closureType: 'screw_cap',
    capColor: '#ffffff',
    containerTintColor: '#e2e8f0',
    labelColor: '#1d4ed8',
    labelAccentColor: '#22c55e',
    labelPaperColor: '#ffffff',
    labelText: '50МЛ'
  },
  ampoule_glass_small: {
    itemId: 'ampoule_glass_small',
    name: 'Medical Glass Ampoule (10ml)',
    nameRu: 'Стеклянная медицинская ампула (10мл)',
    category: 'med',
    maxStack: 15,
    icon: '',
    description: 'Hermetic sterile glass ampoule/vial for injectable or concentrated solutions (10ml).',
    descriptionRu: 'Герметичная стерильная стеклянная ампула (10мл) для инъекционных и концентрированных препаратов.',
    effects: {},
    weight: 0.01,
    volume: 0.02,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'glass_ampoule',
    packagingShapeNameRu: 'Стерильная стеклянная ампула 10мл',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#ef4444',
    containerTintColor: '#e0f2fe',
    labelColor: '#0284c7',
    labelAccentColor: '#ef4444',
    labelPaperColor: '#ffffff',
    labelText: '10ML'
  },
  aerosol_can_small: {
    itemId: 'aerosol_can_small',
    name: 'Aerosol Spray Can (150ml)',
    nameRu: 'Аэрозольный баллончик с распылителем (150мл)',
    category: 'med',
    maxStack: 8,
    icon: '',
    description: 'Pressurized aluminum aerosol spray can with nozzle (150ml).',
    descriptionRu: 'Алюминиевый аэрозольный баллончик под давлением с клапаном-распылителем (150мл).',
    effects: {},
    weight: 0.05,
    volume: 0.18,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'aerosol_can',
    packagingShapeNameRu: 'Аэрозольный баллончик с распылителем',
    materialFinish: 'metallic',
    closureType: 'spray_nozzle',
    capColor: '#ffffff',
    containerTintColor: '#f1f5f9',
    labelColor: '#dc2626',
    labelAccentColor: '#0284c7',
    labelPaperColor: '#ffffff',
    labelText: '150МЛ'
  },
  blister_pack_6: {
    itemId: 'blister_pack_6',
    name: 'Foil Pill Blister Pack (6 cells)',
    nameRu: 'Фольгированный блистер (6 ячеек)',
    category: 'med',
    maxStack: 10,
    icon: '',
    description: 'Compact PVC/aluminum foil blister pack holding 6 tablets or patches.',
    descriptionRu: 'Компактный фольгированный блистер на 6 ячеек для таблеток и пластырей.',
    effects: {},
    weight: 0.006,
    volume: 0.03,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.042,
    maxContainedItemVolumeL: 0.015,
    maxContainedWeightKg: 0.12,
    packagingSize: 'xs',
    packagingShape: 'blister_card',
    packagingShapeNameRu: 'Фольгированный блистер (6 ячеек)',
    materialFinish: 'foil',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#2563eb',
    labelAccentColor: '#ef4444',
    labelPaperColor: '#ffffff',
    labelText: '6 ТАБ.'
  },
  blister_pack_10: {
    itemId: 'blister_pack_10',
    name: 'Foil Pill Blister Pack',
    nameRu: 'Фольгированный блистер для таблеток',
    category: 'med',
    maxStack: 10,
    icon: '',
    description: 'Unified PVC/aluminum foil blister pack holding individual tablets or patches.',
    descriptionRu: 'Унифицированный пластиково-фольгированный блистер с ячейками для таблеток, капсул или пластырей.',
    effects: {},
    weight: 0.01,
    volume: 0.045,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.065,
    maxContainedItemVolumeL: 0.025,
    maxContainedWeightKg: 0.2,
    packagingSize: 'small',
    packagingShape: 'blister_card',
    packagingShapeNameRu: 'Фольгированный блистер (10 ячеек)',
    materialFinish: 'foil',
    closureType: 'peel_foil',
    capColor: '#cbd5e1',
    containerTintColor: '#e2e8f0',
    labelColor: '#1d4ed8',
    labelAccentColor: '#16a34a',
    labelPaperColor: '#ffffff',
    labelText: '10 ТАБ.'
  },
  egg_carton_10: {
    itemId: 'egg_carton_10',
    name: 'Molded Pulp Egg Carton (10 cells)',
    nameRu: 'Картонная кассета для яиц (10 ячеек)',
    category: 'misc',
    maxStack: 5,
    icon: '',
    description: 'Unified molded pulp cardboard egg carton for 10 chicken eggs.',
    descriptionRu: 'Формованная картонная ячейковая кассета на 10 куриных яиц с откидной крышкой.',
    effects: {},
    weight: 0.06,
    volume: 0.65,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.65,
    maxContainedItemVolumeL: 0.12,
    maxContainedWeightKg: 1.2,
    packagingSize: 'medium',
    packagingShape: 'egg_pulp',
    packagingShapeNameRu: 'Формованный пулп-лоток на 10 яиц',
    materialFinish: 'pulp',
    closureType: 'snap_lid',
    capColor: '#b59f84',
    containerTintColor: '#d6c3a5',
    labelColor: '#15803d',
    labelAccentColor: '#f59e0b',
    labelPaperColor: '#fffbeb',
    labelText: '10 ЯИЦ С1'
  },
  egg_carton_quail_18: {
    itemId: 'egg_carton_quail_18',
    name: 'Quail Egg Plastic Clamshell (18 cells)',
    nameRu: 'Пластиковый коррекс для перепелиных яиц',
    category: 'misc',
    maxStack: 8,
    icon: '',
    description: 'Clear thermoformed plastic tray for small quail eggs.',
    descriptionRu: 'Прозрачный ячеистый пластиковый блистер-коррекс для перепелиных яиц.',
    effects: {},
    weight: 0.022,
    volume: 0.28,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.26,
    maxContainedItemVolumeL: 0.05,
    maxContainedWeightKg: 0.6,
    packagingSize: 'small',
    packagingShape: 'egg_clamshell',
    packagingShapeNameRu: 'Пластиковый коррекс на 18 перепелиных яиц',
    materialFinish: 'transparent',
    closureType: 'snap_lid',
    capColor: '#cbd5e1',
    containerTintColor: '#e0f2fe',
    labelColor: '#ca8a04',
    labelAccentColor: '#16a34a',
    labelPaperColor: '#ffffff',
    labelText: '18 ШТ.'
  },
  takeout_box_mini: {
    itemId: 'takeout_box_mini',
    name: 'Small Folded Takeout Box (0.25L)',
    nameRu: 'Малая коробочка снек-бокс (0.25л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Compact folded cardboard snack box with pagoda flaps (250 ml).',
    descriptionRu: 'Компактная складная картонная коробочка-пагода для попкорна и закусок (0.25л).',
    effects: {},
    weight: 0.018,
    volume: 0.26,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.25,
    maxContainedItemVolumeL: 0.22,
    maxContainedWeightKg: 0.5,
    packagingSize: 'mini',
    packagingShape: 'pagoda_wok',
    packagingShapeNameRu: 'Малая коробочка-пагода 0.25л',
    materialFinish: 'kraft',
    closureType: 'pagoda_lock',
    capColor: '#d97706',
    containerTintColor: '#f5e6c8',
    labelColor: '#dc2626',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    labelText: 'СНЕК 0.25Л'
  },
  takeout_box_wok: {
    itemId: 'takeout_box_wok',
    name: 'Folded Cardboard Wok Box (0.60L)',
    nameRu: 'Картонная коробочка WOK',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Tall folded cardboard takeout box with flaps.',
    descriptionRu: 'Унифицированная высокая картонная коробочка с клапанами для лапши, гарниров или попкорна.',
    effects: {},
    weight: 0.03,
    volume: 0.5,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    containerCapacityL: 0.6,
    maxContainedItemVolumeL: 0.5,
    maxContainedWeightKg: 0.8,
    packagingSize: 'medium',
    packagingShape: 'pagoda_wok',
    packagingShapeNameRu: 'Коробочка-пагода WOK 0.6л',
    materialFinish: 'kraft',
    closureType: 'pagoda_lock',
    capColor: '#b45309',
    containerTintColor: '#f5e6c8',
    labelColor: '#b91c1c',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    labelText: 'WOK 0.6Л'
  },

  // === STANDALONE SINGLE DISCRETE ITEMS (ЯГОДЫ, ГРИБЫ, ЯЙЦА, СНЕКИ, ТАБЛЕТКИ ПОШТУЧНО) ===
  berry_forest_single: {
    itemId: 'berry_forest_single',
    name: 'Wild Forest Berry',
    nameRu: 'Лесная ягода',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single ripe wild forest berry picked from bushes.',
    descriptionRu: 'Спелая сочная лесная ягода с кислинкой и хвойным ароматом.',
    effects: { hunger: 3, thirst: 3, health: 1, energy: 1 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_blueberry_single: {
    itemId: 'berry_blueberry_single',
    name: 'Wild Blueberry',
    nameRu: 'Ягода черники',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single dark-blue wild forest blueberry with velvety bloom.',
    descriptionRu: 'Крупная тёмно-синяя ягода лесной черники с сизым восковым налётом.',
    effects: { hunger: 3, thirst: 3, health: 2, energy: 1 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_lingonberry_single: {
    itemId: 'berry_lingonberry_single',
    name: 'Wild Lingonberry',
    nameRu: 'Ягода брусники',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single glossy ruby-red wild lingonberry.',
    descriptionRu: 'Глянцевая ярко-красная ягода таёжной брусники с бодрящей горчинкой.',
    effects: { hunger: 3, thirst: 4, health: 2 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_cranberry_single: {
    itemId: 'berry_cranberry_single',
    name: 'Bog Cranberry',
    nameRu: 'Ягода клюквы',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single tart crimson bog cranberry rich in vitamin C.',
    descriptionRu: 'Крупная алая ягода болотной клюквы, лопающаяся кислым витаминным соком.',
    effects: { hunger: 2, thirst: 5, health: 3 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_raspberry_single: {
    itemId: 'berry_raspberry_single',
    name: 'Ripe Raspberry',
    nameRu: 'Ягода малины',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single fragrant crimson raspberry drupelet cluster.',
    descriptionRu: 'Душистая бархатистая ягода спелой малины, тающая во рту.',
    effects: { hunger: 3, thirst: 3, health: 2, energy: 2 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_strawberry_single: {
    itemId: 'berry_strawberry_single',
    name: 'Ripe Strawberry',
    nameRu: 'Ягода клубники',
    category: 'food',
    maxStack: 25,
    icon: '',
    description: 'Single sweet juicy red strawberry with green calyx.',
    descriptionRu: 'Крупная сладкая ягода садовой клубники с зелёным хвостиком.',
    effects: { hunger: 4, thirst: 4, health: 2, energy: 2 },
    weight: 0.02,
    volume: 0.025,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_blackcurrant_single: {
    itemId: 'berry_blackcurrant_single',
    name: 'Blackcurrant Berry',
    nameRu: 'Ягода чёрной смородины',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single glossy blackcurrant berry bursting with aroma.',
    descriptionRu: 'Чёрная глянцевая ягода смородины с насыщенным терпким ароматом.',
    effects: { hunger: 3, thirst: 3, health: 3 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_redcurrant_single: {
    itemId: 'berry_redcurrant_single',
    name: 'Redcurrant Berry',
    nameRu: 'Ягода красной смородины',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Translucent ruby redcurrant berry.',
    descriptionRu: 'Прозрачно-рубиновая ягода красной смородины с освежающей кислинкой.',
    effects: { hunger: 3, thirst: 4, health: 2 },
    weight: 0.006,
    volume: 0.01,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_cherry_single: {
    itemId: 'berry_cherry_single',
    name: 'Sweet Cherry',
    nameRu: 'Ягода спелой вишни',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single dark crimson cherry on a green stem.',
    descriptionRu: 'Спелая тёмно-бордовая вишня на тонкой зелёной плодоножке.',
    effects: { hunger: 3, thirst: 4, health: 2 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_blackberry_single: {
    itemId: 'berry_blackberry_single',
    name: 'Fresh Blackberry',
    nameRu: 'Ягода ежевики',
    category: 'food',
    maxStack: 30,
    icon: '',
    description: 'Single glossy black drupelet blackberry.',
    descriptionRu: 'Спелая глянцевая ежевика с сочными иссиня-чёрными костянками.',
    effects: { hunger: 3, thirst: 3, health: 3 },
    weight: 0.014,
    volume: 0.018,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_sea_buckthorn_single: {
    itemId: 'berry_sea_buckthorn_single',
    name: 'Sea Buckthorn Berry',
    nameRu: 'Ягода облепихи',
    category: 'food',
    maxStack: 35,
    icon: '',
    description: 'Bright orange tart sea buckthorn berry.',
    descriptionRu: 'Ярко-оранжевая ягода облепихи, богатая витамином C и маслами.',
    effects: { hunger: 2, thirst: 3, health: 4, energy: 2 },
    weight: 0.01,
    volume: 0.012,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  berry_elderberry_single: {
    itemId: 'berry_elderberry_single',
    name: 'Black Elderberry',
    nameRu: 'Ягода чёрной бузины',
    category: 'food',
    maxStack: 35,
    icon: '',
    description: 'Tiny glossy dark purple elderberry.',
    descriptionRu: 'Блестящая тёмно-бордовая ягода чёрной бузины.',
    effects: { hunger: 2, thirst: 2, health: 3 },
    weight: 0.005,
    volume: 0.008,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  mushroom_chanterelle_single: {
    itemId: 'mushroom_chanterelle_single',
    name: 'Golden Chanterelle Mushroom',
    nameRu: 'Гриб лисичка',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Single golden-orange wavy cap chanterelle mushroom.',
    descriptionRu: 'Крепкий рыже-золотистый лесной гриб лисичка с волнистой шляпкой.',
    effects: { hunger: 6, health: 2 },
    weight: 0.03,
    volume: 0.04,
    usable: true,
    biteCount: 2,
    fullnessPerBite: 2
  },
  mushroom_honey_agaric_single: {
    itemId: 'mushroom_honey_agaric_single',
    name: 'Forest Honey Agaric Mushroom',
    nameRu: 'Гриб опёнок',
    category: 'food',
    maxStack: 25,
    icon: '',
    description: 'Single autumn honey agaric mushroom on a slender stem.',
    descriptionRu: 'Осенний лесной опёнок на тонкой ножке с колечком и медово-коричневой шляпкой.',
    effects: { hunger: 5, health: 2 },
    weight: 0.025,
    volume: 0.035,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 2
  },
  egg_chicken_single: {
    itemId: 'egg_chicken_single',
    name: 'Raw Chicken Egg',
    nameRu: 'Куриное яйцо (1 шт.)',
    category: 'food',
    maxStack: 10,
    icon: '',
    description: 'Single fresh farm chicken egg in shell.',
    descriptionRu: 'Свежее домашнее куриное яйцо в прочной скорлупе. Можно выпить сырым или пожарить/сварить на кухне.',
    effects: { hunger: 8, thirst: 3, energy: 3 },
    weight: 0.06,
    volume: 0.06,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 3
  },
  egg_quail_single: {
    itemId: 'egg_quail_single',
    name: 'Raw Quail Egg',
    nameRu: 'Перепелиное яйцо (1 шт.)',
    category: 'food',
    maxStack: 18,
    icon: '',
    description: 'Single speckled quail egg.',
    descriptionRu: 'Маленькое пятнистое перепелиное яйцо, богатое белком и микроэлементами.',
    effects: { hunger: 4, thirst: 2, health: 2, energy: 2 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  cookie_choco_single: {
    itemId: 'cookie_choco_single',
    name: 'Chocolate Chip Cookie',
    nameRu: 'Овсяное печенье с шоколадом (1 шт.)',
    category: 'food',
    maxStack: 15,
    icon: '',
    description: 'Single baked cookie studded with dark chocolate chips.',
    descriptionRu: 'Ароматное рассыпчатое печенье с кусочками тёмного шоколада.',
    effects: { hunger: 8, energy: 4 },
    weight: 0.03,
    volume: 0.04,
    usable: true,
    biteCount: 2,
    fullnessPerBite: 2
  },
  gummy_candy: {
    itemId: 'gummy_candy',
    name: 'Gummy Candy',
    nameRu: 'Мармеладка (1 шт.)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Single chewy translucent fruit gummy candy with color, shape, and ingredients attributes.',
    descriptionRu: 'Одна жевательная мармеладка (~2.5–7 г) из натурального сока, патоки и желатина со своими цветом, формой и составом.',
    effects: { hunger: 1.0, energy: 1.2 },
    weight: 0.0025,
    volume: 0.0025,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 0.3,
    gummyAttributes: DEFAULT_GUMMY_ATTRIBUTES
  },
  pelmen: {
    itemId: 'pelmen',
    name: 'Pelmen Dumpling (1 pc)',
    nameRu: 'Пельмешек (1 шт.)',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Single filled dough dumpling (pelmen) with customizable shape, size, dough, meat filling, and state attributes.',
    descriptionRu: 'Один пельмешек (~7–22 г) из тонкого теста с сочной мясной начинкой, своими атрибутами формы лепки, размера, состояния и состава.',
    effects: { hunger: 4.5, energy: 2.2 },
    weight: 0.015,
    volume: 0.016,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1.6,
    temperature: -16.0,
    heatLossRate: 0.025,
    heatRetention: 0.35,
    pelmenAttributes: DEFAULT_PELMEN_ATTRIBUTES,
    tasteMessages: [
      'Тонкое упругое тесто и сочная мясная начинка с перчиком...',
      'Ароматный пельмешек с луком и пряным бульоном внутри...'
    ]
  },
  chocolate: {
    itemId: 'chocolate',
    name: 'Chocolate',
    nameRu: 'Шоколадка',
    category: 'food',
    maxStack: 1,
    icon: '',
    description: 'Artisanal or classic chocolate with customizable shape, size, outer shell, inner filling material, and colors.',
    descriptionRu: 'Шоколадка или фигурная шоколадная конфета с подробными атрибутами: формой, размером, материалом и цветом внешней оболочки и внутренней начинки.',
    effects: { hunger: 24, energy: 26 },
    weight: 0.095,
    volume: 0.09,
    usable: true,
    biteCount: 4,
    fullnessPerBite: 3.5,
    temperature: 20.0,
    heatLossRate: 0.018,
    heatRetention: 0.25,
    chocolateAttributes: DEFAULT_CHOCOLATE_ATTRIBUTES,
    tasteMessages: [
      'Бархатистый какао мягко тает на языке...',
      'Сладкий сливочно-шоколадный вкус моментально заряжает энергией...',
      'Хрусткий разлом дольки дарит насыщенный аромат какао-бобов...'
    ]
  },
  pelmeni_pack_small: {
    itemId: 'pelmeni_pack_small',
    name: 'Small Pelmeni Clip-Bag (0.55L)',
    nameRu: 'Малая пачка под пельмени с клипсой (0.55L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Compact frosted polymer dumpling bag with gathered neck clip and clear oval window.',
    descriptionRu: 'Малый плотный полиэтиленовый пакет для пельменей со скрепкой-клипсой наверху и прозрачным смотровым окошком.',
    effects: {},
    weight: 0.008,
    volume: 0.06,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.55,
    maxContainedItemVolumeL: 0.35,
    maxContainedWeightKg: 0.6,
    labelColor: '#0284c7',
    labelAccentColor: '#facc15',
    labelPaperColor: '#ffffff',
    containerTintColor: '#f0f9ff',
    capColor: '#0369a1',
    packagingSize: 'small',
    packagingShape: 'clip_sack',
    packagingShapeNameRu: 'Пакет со скрепкой-клипсой',
    materialFinish: 'frosted',
    closureType: 'plastic_clip',
    labelText: 'ПЕЛЬМЕНИ 0.55L',
    temperature: -16.0,
    heatRetention: 0.45
  },
  pelmeni_pack: {
    itemId: 'pelmeni_pack',
    name: 'Pelmeni Clip-Top Bag (0.9L)',
    nameRu: 'Пачка под пельмени с клипсой (0.9L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Standard frosted polymer pelmeni bag gathered at the top with a metal/plastic clip and clear viewing window.',
    descriptionRu: 'Классический плотный пакет для пельменей со сборкой «гребешком», металлической скрепкой-клипсой и смотровым окном.',
    effects: {},
    weight: 0.012,
    volume: 0.09,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.9,
    maxContainedItemVolumeL: 0.5,
    maxContainedWeightKg: 1.0,
    labelColor: '#b91c1c',
    labelAccentColor: '#facc15',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#f8fafc',
    capColor: '#991b1b',
    packagingSize: 'medium',
    packagingShape: 'clip_sack',
    packagingShapeNameRu: 'Пакет со скрепкой-клипсой',
    materialFinish: 'frosted',
    closureType: 'plastic_clip',
    labelText: 'ПЕЛЬМЕНИ',
    temperature: -16.0,
    heatRetention: 0.45
  },
  pelmeni_pack_large: {
    itemId: 'pelmeni_pack_large',
    name: 'Large Family Pelmeni Bag (1.4L)',
    nameRu: 'Большой мешок под пельмени с клипсой (1.4L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Heavy-duty family-sized polymer pelmeni sack with clip seal and viewing window.',
    descriptionRu: 'Крупный семейный пакет для пельменей из морозостойкой плёнки с верхней клипсой и широким смотровым окном.',
    effects: {},
    weight: 0.018,
    volume: 0.14,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 1.4,
    maxContainedItemVolumeL: 0.8,
    maxContainedWeightKg: 1.5,
    labelColor: '#15803d',
    labelAccentColor: '#fde047',
    labelPaperColor: '#f0fdf4',
    containerTintColor: '#f8fafc',
    capColor: '#166534',
    packagingSize: 'large',
    packagingShape: 'clip_sack',
    packagingShapeNameRu: 'Семейный мешок с клипсой',
    materialFinish: 'frosted',
    closureType: 'plastic_clip',
    labelText: 'СЕМЕЙНЫЕ 1.4L',
    temperature: -16.0,
    heatRetention: 0.5
  },
  pelmeni_pack_box: {
    itemId: 'pelmeni_pack_box',
    name: 'Cardboard Pelmeni Box (0.65L)',
    nameRu: 'Картонная пачка под пельмени с окошком (0.65L)',
    category: 'misc',
    maxStack: 1,
    icon: '',
    description: 'Traditional rectangular cardboard pelmeni box with perforated tear-strip flap and clear window.',
    descriptionRu: 'Формованная картонная пачка для пельменей с отрывным верхним клапаном, орнаментом и прозрачным смотровым окошком.',
    effects: {},
    weight: 0.025,
    volume: 0.12,
    usable: true,
    isContainer: true,
    singleUseContainer: true,
    isTransparentPackaging: true,
    containerCapacityL: 0.65,
    maxContainedItemVolumeL: 0.45,
    maxContainedWeightKg: 0.75,
    labelColor: '#dc2626',
    labelAccentColor: '#fbbf24',
    labelPaperColor: '#fffbeb',
    containerTintColor: '#fffbeb',
    capColor: '#dc2626',
    packagingSize: 'medium',
    packagingShape: 'carton_box',
    packagingShapeNameRu: 'Картонная пачка с окошком',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    labelText: 'ДОМАШНИЕ',
    temperature: -16.0,
    heatRetention: 0.55
  },
  nacho_chip_single: {
    itemId: 'nacho_chip_single',
    name: 'Corn Tortilla Nacho Chip',
    nameRu: 'Кукурузный чипс начос',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Single triangular toasted corn tortilla chip.',
    descriptionRu: 'Хрустящий треугольный чипс из кукурузной тортильи с пряностями.',
    effects: { hunger: 4, thirst: -1, energy: 1 },
    weight: 0.015,
    volume: 0.02,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  popcorn_handful: {
    itemId: 'popcorn_handful',
    name: 'Caramel Popcorn Handful',
    nameRu: 'Горсть воздушного попкорна',
    category: 'food',
    maxStack: 20,
    icon: '',
    description: 'Handful of puffed golden corn kernels.',
    descriptionRu: 'Воздушные хлопья жареной кукурузы в карамельно-масляной глазури.',
    effects: { hunger: 5, energy: 2 },
    weight: 0.015,
    volume: 0.03,
    usable: true,
    biteCount: 1,
    fullnessPerBite: 1
  },
  bottle_glass_750: {
    itemId: 'bottle_glass_750',
    name: 'Glass Wine Bottle (0.75L)',
    nameRu: 'Стеклянная винная бутылка (0.75л)',
    category: 'misc',
    maxStack: 5,
    icon: '',
    description: 'Tall slender dark green glass bottle (0.75L).',
    descriptionRu: 'Высокая узкая бутылка из тёмного бутылочного стекла (0.75л) для вина, уксуса или масел.',
    effects: {},
    weight: 0.42,
    volume: 0.85,
    usable: true,
    packagingSize: 'medium',
    packagingShape: 'glass_bottle',
    packagingShapeNameRu: 'Винная стеклянная бутылка бордо 0.75л',
    materialFinish: 'transparent',
    closureType: 'cork_plug',
    capColor: '#7f1d1d',
    containerTintColor: '#166534',
    labelColor: '#fef3c7',
    labelAccentColor: '#991b1b',
    labelPaperColor: '#fef3c7',
    labelText: '0.75Л',
    containerVisuals: {
      shape: 'bordeaux',
      materialRgb: [22, 101, 52],
      labelRgb: [254, 243, 199],
      labelAccentRgb: [153, 27, 27],
      capRgb: [127, 29, 29]
    }
  },
  bottle_glass_small: {
    itemId: 'bottle_glass_small',
    name: 'Small Glass Bottle (0.25L)',
    nameRu: 'Стеклянная бутылочка (0.25л)',
    category: 'misc',
    maxStack: 8,
    icon: '',
    description: 'Compact square glass bottle (0.25L) for culinary oils, soy sauce, or syrups.',
    descriptionRu: 'Аккуратная гранёная стеклянная бутылочка (0.25л) с дозатором для соусов, кулинарных масел и сиропов.',
    effects: {},
    weight: 0.18,
    volume: 0.28,
    usable: true,
    packagingSize: 'small',
    packagingShape: 'square_bottle',
    packagingShapeNameRu: 'Гранёная стеклянная бутылочка 0.25л',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#18181b',
    containerTintColor: '#78350f',
    labelColor: '#fef3c7',
    labelAccentColor: '#b45309',
    labelPaperColor: '#fef3c7',
    labelText: '0.25Л',
    containerVisuals: {
      shape: 'square',
      materialRgb: [120, 53, 15],
      labelRgb: [254, 243, 199],
      labelAccentRgb: [180, 83, 9],
      capRgb: [24, 24, 27]
    }
  },
  bottle_glass_100: {
    itemId: 'bottle_glass_100',
    name: 'Compact Glass Bottle (0.12L)',
    nameRu: 'Стеклянный флакон (120мл)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Compact 120ml apothecary/extract glass bottle with screw cap.',
    descriptionRu: 'Компактный стеклянный флакон (120мл) для ванильных и ботанических экстрактов.',
    effects: {},
    weight: 0.09,
    volume: 0.145,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'square_bottle',
    packagingShapeNameRu: 'Аптекарский стеклянный флакон 120мл',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: '#18181b',
    containerTintColor: '#78350f',
    labelColor: '#fef3c7',
    labelAccentColor: '#16a34a',
    labelPaperColor: '#fef3c7',
    labelText: '120МЛ',
    containerVisuals: {
      shape: 'square',
      materialRgb: [120, 53, 15],
      labelRgb: [254, 243, 199],
      labelAccentRgb: [22, 163, 74],
      capRgb: [24, 24, 27]
    }
  },
  bottle_plastic_50: {
    itemId: 'bottle_plastic_50',
    name: 'Mini Dropper Bottle (60ml)',
    nameRu: 'Мини-флакон капельница (60мл)',
    category: 'misc',
    maxStack: 12,
    icon: '',
    description: 'Miniature 60ml dropper bottle for eye drops, iodine, green antiseptic, or essential oil.',
    descriptionRu: 'Миниатюрный флакон-капельница (60мл) для капель, настоек, зелёнки, йода и эфирных масел.',
    effects: {},
    weight: 0.01,
    volume: 0.075,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'dropper_bottle',
    packagingShapeNameRu: 'Мини-флакон капельница 60мл',
    materialFinish: 'matte',
    closureType: 'dropper_cap',
    capColor: '#ffffff',
    containerTintColor: '#f1f5f9',
    labelColor: '#ffffff',
    labelAccentColor: '#10b981',
    labelPaperColor: '#ffffff',
    labelText: '60МЛ',
    containerVisuals: {
      shape: 'classic',
      materialRgb: [241, 245, 249],
      labelRgb: [255, 255, 255],
      labelAccentRgb: [16, 185, 129],
      capRgb: [255, 255, 255]
    }
  },
  bottle_plastic_100: {
    itemId: 'bottle_plastic_100',
    name: 'Medical Plastic Dropper Bottle (100ml)',
    nameRu: 'Пластиковый медицинский флакон (100мл)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Compact 100ml medical bottle with dropper/spray cap.',
    descriptionRu: 'Малый аптечный флакон (100мл) с крышкой-капельницей для антисептиков и медицинских растворов.',
    effects: {},
    weight: 0.025,
    volume: 0.12,
    usable: true,
    packagingSize: 'mini',
    packagingShape: 'dropper_bottle',
    packagingShapeNameRu: 'Аптечный флакон-дозатор 100мл',
    materialFinish: 'matte',
    closureType: 'dropper_cap',
    capColor: '#ffffff',
    containerTintColor: '#f1f5f9',
    labelColor: '#ffffff',
    labelAccentColor: '#10b981',
    labelPaperColor: '#ffffff',
    labelText: '100МЛ',
    containerVisuals: {
      shape: 'sleek',
      materialRgb: [241, 245, 249],
      labelRgb: [255, 255, 255],
      labelAccentRgb: [16, 185, 129],
      capRgb: [255, 255, 255]
    }
  },
  tetra_pack_250: {
    itemId: 'tetra_pack_250',
    name: 'Small Juice Carton (0.25L)',
    nameRu: 'Малый тетрапак (0.25л)',
    category: 'misc',
    maxStack: 10,
    icon: '',
    description: 'Compact 0.25L aseptic carton box with straw hole.',
    descriptionRu: 'Порционный картонный тетрапак (0.25л) для соков, нектаров и сливок.',
    effects: {},
    weight: 0.02,
    volume: 0.27,
    usable: true,
    packagingSize: 'mini',
    packagingShape: 'tetra_carton',
    packagingShapeNameRu: 'Порционный Тетрапак 0.25л',
    materialFinish: 'matte',
    closureType: 'peel_foil',
    capColor: '#facc15',
    containerTintColor: '#f8fafc',
    labelColor: '#ea580c',
    labelAccentColor: '#16a34a',
    labelPaperColor: '#ffffff',
    labelText: '0.25Л'
  },
  package_sachet_mini: {
    itemId: 'package_sachet_mini',
    name: 'Mini Spice Sachet (60ml)',
    nameRu: 'Мини-пакетик специй (60мл)',
    category: 'misc',
    maxStack: 20,
    icon: '',
    description: 'Compact heat-sealed foil sachet (60ml) for dry yeast, paprika, spices, and extracts.',
    descriptionRu: 'Компактный герметичный пакетик-саше (60мл) для сухих дрожжей, пряностей и специй.',
    effects: {},
    weight: 0.0015,
    volume: 0.06,
    usable: true,
    packagingSize: 'xs',
    packagingShape: 'flat_sachet',
    packagingShapeNameRu: 'Мини-саше для специй 60мл',
    materialFinish: 'kraft',
    closureType: 'heat_seal',
    capColor: '#92400e',
    containerTintColor: '#f5e6c8',
    labelColor: '#dc2626',
    labelAccentColor: '#16a34a',
    labelPaperColor: '#fffbeb',
    labelText: 'СПЕЦИИ'
  },
  package_sachet: {
    itemId: 'package_sachet',
    name: 'Paper Spice Sachet (100ml)',
    nameRu: 'Бумажный пакетик-саше (100мл)',
    category: 'misc',
    maxStack: 20,
    icon: '',
    description: 'Small laminated paper sachet for dry spices, yeast, or seasoning.',
    descriptionRu: 'Герметичный бумажно-фольгированный пакетик-саше (100мл) для сухих специй, пряностей и смесей.',
    effects: {},
    weight: 0.005,
    volume: 0.1,
    usable: true,
    packagingSize: 'mini',
    packagingShape: 'flat_sachet',
    packagingShapeNameRu: 'Бумажный пакетик-саше 100мл',
    materialFinish: 'kraft',
    closureType: 'heat_seal',
    capColor: '#b45309',
    containerTintColor: '#f5e6c8',
    labelColor: '#b91c1c',
    labelAccentColor: '#ca8a04',
    labelPaperColor: '#fffbeb',
    labelText: 'ПРИПРАВА'
  },
  pill_painkiller_single: {
    itemId: 'pill_painkiller_single',
    name: 'Analgesic Tablet (1 pc)',
    nameRu: 'Таблетка анальгетика (1 шт.)',
    category: 'med',
    maxStack: 20,
    icon: '',
    description: 'Single analgesic pain-relief tablet.',
    descriptionRu: 'Одна таблетка сильнодействующего нестероидного анальгетика для купирования болевого синдрома.',
    effects: { health: 8 },
    weight: 0.002,
    volume: 0.005,
    usable: true,
    biteCount: 1
  },
  pill_antipyretic_single: {
    itemId: 'pill_antipyretic_single',
    name: 'Antipyretic Paracetamol Tablet (1 pc)',
    nameRu: 'Таблетка жаропонижающего (1 шт.)',
    category: 'med',
    maxStack: 20,
    icon: '',
    description: 'Single fever-reducing paracetamol tablet.',
    descriptionRu: 'Одна таблетка парацетамола для снижения жара, озноба и ломоты.',
    effects: { health: 6, energy: 3 },
    weight: 0.002,
    volume: 0.005,
    usable: true,
    biteCount: 1
  },
  pill_charcoal_single: {
    itemId: 'pill_charcoal_single',
    name: 'Activated Charcoal Tablet (1 pc)',
    nameRu: 'Таблетка активированного угля (1 шт.)',
    category: 'med',
    maxStack: 20,
    icon: '',
    description: 'Single porous black activated carbon tablet for toxin absorption.',
    descriptionRu: 'Пористая чёрная таблетка активированного угля для связывания токсинов и снятия тошноты.',
    effects: { health: 4 },
    weight: 0.002,
    volume: 0.005,
    usable: true,
    biteCount: 1
  },
  pill_vitamin_single: {
    itemId: 'pill_vitamin_single',
    name: 'Multivitamin Dragee (1 pc)',
    nameRu: 'Драже поливитаминов (1 шт.)',
    category: 'med',
    maxStack: 20,
    icon: '',
    description: 'Single yellow citrus-flavored multivitamin dragee.',
    descriptionRu: 'Круглое жёлтое драже витаминного комплекса (C, B1, B6, D3) для укрепления тонуса.',
    effects: { health: 5, energy: 6 },
    weight: 0.002,
    volume: 0.005,
    usable: true,
    biteCount: 1
  },
  patch_bactericidal_single: {
    itemId: 'patch_bactericidal_single',
    name: 'Bactericidal Adhesive Strip (1 pc)',
    nameRu: 'Бактерицидный лейкопластырь (1 полоска)',
    category: 'med',
    maxStack: 20,
    icon: '',
    description: 'Single sterile adhesive bandage strip with antiseptic gauze pad.',
    descriptionRu: 'Индивидуальная полоска бактерицидного пластыря с пропитанной антисептиком подушечкой для заклеивания ссадин и порезов.',
    effects: { health: 6 },
    weight: 0.002,
    volume: 0.005,
    usable: true,
    biteCount: 1
  },
  toilet_paper_roll: {
    itemId: 'toilet_paper_roll',
    name: 'Toilet Paper Roll',
    nameRu: 'Туалетная бумага (рулон)',
    category: 'tool',
    maxStack: 6,
    icon: '',
    description: 'Soft 3-ply cellulose toilet paper roll for daily hygiene.',
    descriptionRu: 'Мягкий трёхслойный рулон белой целлюлозной туалетной бумаги с перфорацией.',
    effects: { energy: 1 },
    weight: 0.14,
    volume: 0.65,
    usable: true,
    portions: 10,
    maxPortions: 10
  },
  soap_bar: {
    itemId: 'soap_bar',
    name: 'Bar of Soap',
    nameRu: 'Мыло кусковое',
    category: 'tool',
    maxStack: 4,
    icon: '',
    description: 'Solid soap bar for washing hands, laundry, and surfaces.',
    descriptionRu: 'Плотный брусок мыла для гигиены рук и хозяйственных нужд.',
    effects: { energy: 2 },
    weight: 0.1,
    volume: 0.12,
    usable: true,
    portions: 12,
    maxPortions: 12
  },
  toothbrush: {
    itemId: 'toothbrush',
    name: 'Toothbrush',
    nameRu: 'Зубная щётка',
    category: 'tool',
    maxStack: 2,
    icon: '',
    description: 'Medium-bristle toothbrush with ergonomic grip.',
    descriptionRu: 'Эргономичная зубная щётка средней жёсткости с прорезиненной ручкой.',
    effects: { energy: 2 },
    weight: 0.025,
    volume: 0.04,
    usable: true
  },
  dish_sponge: {
    itemId: 'dish_sponge',
    name: 'Dish Sponge',
    nameRu: 'Губка для посуды',
    category: 'tool',
    maxStack: 6,
    icon: '',
    description: 'Two-layer foam sponge with abrasive scouring pad.',
    descriptionRu: 'Двухслойная поролоновая губка с жёсткой абразивной фиброй для мытья посуды и сковород.',
    effects: {},
    weight: 0.02,
    volume: 0.12,
    usable: true
  },
  wet_wipes_pack: {
    itemId: 'wet_wipes_pack',
    name: 'Wet Wipes Pack',
    nameRu: 'Влажные салфетки (15 шт.)',
    category: 'tool',
    maxStack: 4,
    icon: '',
    description: 'Pocket pack of antibacterial wet wipes with flip lid.',
    descriptionRu: 'Компактная пачка антибактериальных влажных салфеток с защитным клапаном.',
    effects: { energy: 2 },
    weight: 0.09,
    volume: 0.16,
    usable: true,
    portions: 15,
    maxPortions: 15
  },
  foil_roll: {
    itemId: 'foil_roll',
    name: 'Kitchen Foil Roll',
    nameRu: 'Фольга пищевая (рулон)',
    category: 'tool',
    maxStack: 2,
    icon: '',
    description: 'Heat-resistant aluminum foil / film / parchment roll in dispensing box.',
    descriptionRu: 'Рулон пищевой фольги, плёнки или пергамента в картонной коробке с зубчатым краем.',
    effects: {},
    weight: 0.22,
    volume: 0.35,
    usable: false
  },
  matches_box: {
    itemId: 'matches_box',
    name: 'Box of Matches',
    nameRu: 'Спички бытовые (коробок)',
    category: 'tool',
    maxStack: 10,
    icon: '',
    description: 'Cardboard matchbox with 50 sulfur matches and striker strip.',
    descriptionRu: 'Картонный коробок с 50 серными спичками и фосфорной полоской для розжига.',
    effects: {},
    weight: 0.012,
    volume: 0.025,
    usable: true,
    portions: 50,
    maxPortions: 50
  },
  battery_aa: {
    itemId: 'battery_aa',
    name: 'AA Alkaline Battery',
    nameRu: 'Батарейка AA (LR6, 1.5V)',
    category: 'tool',
    maxStack: 12,
    icon: '',
    description: 'Reliable 1.5V alkaline AA battery for flashlights and small electronics.',
    descriptionRu: 'Щелочная пальчиковая батарейка AA (1.5 В) для фонариков, пультов и мелкой техники.',
    effects: {},
    weight: 0.024,
    volume: 0.012,
    usable: false
  },
  ...COOKING_INGREDIENTS_CATALOG
};

// Register all firearms, pneumatic weapons, detachable magazines, ammunition & weapon maintenance gear
for (const w of Object.values(WEAPON_SPECS)) {
  ITEM_CATALOG[w.id] = {
    itemId: w.id,
    name: w.name,
    nameRu: w.nameRu,
    category: 'weapon',
    maxStack: 1,
    icon: '',
    description: `${w.name} (${w.caliber})`,
    descriptionRu: w.descriptionRu,
    effects: {},
    weight: w.weightKg,
    volume: w.volumeL,
    usable: true,
    biteCount: 1,
  };
}

ITEM_CATALOG[UNIFIED_MAGAZINE_ITEM_ID] = {
  itemId: UNIFIED_MAGAZINE_ITEM_ID,
  name: 'Magazine',
  nameRu: 'Магазин',
  category: 'ammo',
  maxStack: 1,
  icon: '',
  description: 'Detachable firearm or airgun magazine with caliber, capacity, shape, color, and loaded rounds attributes.',
  descriptionRu: 'Съёмный оружейный или пневматический магазин. Все характеристики (калибр, вместимость, форма, цвет, материал, совместимые и заряженные патроны) задаются в атрибутах.',
  effects: {},
  weight: 0.15,
  volume: 0.18,
  usable: true,
  biteCount: 1,
};

ITEM_CATALOG[UNIFIED_CARTRIDGE_ITEM_ID] = {
  itemId: UNIFIED_CARTRIDGE_ITEM_ID,
  name: 'Cartridge',
  nameRu: 'Патрон',
  category: 'ammo',
  maxStack: 500,
  icon: '',
  description: 'Ammunition cartridge, shell, or airgun pellet with caliber, material, internal charge, and ballistic attributes.',
  descriptionRu: 'Боеприпас (патрон, дробь или пулька). Калибр, тип снаряда, материалы гильзы и пули, внутреннее содержимое и баллистика задаются в атрибутах.',
  effects: {},
  weight: 0.01,
  volume: 0.008,
  usable: true,
  biteCount: 1,
};

ITEM_CATALOG.co2_cartridge_12g = {
  itemId: 'co2_cartridge_12g',
  name: '12g CO2 Cartridge',
  nameRu: 'Баллончик CO2 12 г',
  category: 'ammo',
  maxStack: 10,
  icon: '',
  description: 'Standard 12-gram pressurized CO2 steel capsule for pneumatic pistols and airguns.',
  descriptionRu: 'Стальной одноразовый баллончик с углекислым газом CO2 (12 г) для газобаллонной пневматики.',
  effects: {},
  weight: 0.042,
  volume: 0.03,
  usable: true,
  biteCount: 1,
};

ITEM_CATALOG.pcp_hand_pump = {
  itemId: 'pcp_hand_pump',
  name: 'High-Pressure PCP Hand Pump (300 bar)',
  nameRu: 'Насос ВД для PCP-пневматики (300 бар)',
  category: 'tool',
  maxStack: 1,
  icon: '',
  description: '3-stage manual high-pressure air pump with manometer for refilling PCP airgun reservoirs.',
  descriptionRu: 'Трёхступенчатый ручной насос высокого давления с манометром для заправки резервуаров PCP-винтовок до 250 бар.',
  effects: {},
  weight: 2.35,
  volume: 2.8,
  usable: true,
  biteCount: 1,
};

ITEM_CATALOG.gun_oil_kit = {
  itemId: 'gun_oil_kit',
  name: 'Weapon Cleaning & Oil Kit',
  nameRu: 'Набор для чистки и смазки оружия',
  category: 'tool',
  maxStack: 1,
  icon: '',
  description: 'Neutral gun oil, brass cleaning rod and patches to remove carbon fouling and prevent jams.',
  descriptionRu: 'Оружейное масло, латунный шомпол и патчи для снятия порохового нагара и устранения риска клина затвора.',
  effects: {},
  weight: 0.34,
  volume: 0.32,
  usable: true,
  biteCount: 1,
};

for (const speciesId of Object.keys(PRODUCE_SPECIES_SPECS)) {
  const def = ITEM_CATALOG[speciesId];
  if (def && !def.produceAttributes) {
    def.produceAttributes = buildProduceAttributes(speciesId);
  }
}

for (const itemId of Object.keys(ITEM_CATALOG)) {
  const def = ITEM_CATALOG[itemId];
  if (def && !def.meatAttributes && isMeatOrFishItemId(itemId)) {
    const built = buildMeatAttributes(itemId, def.weight);
    if (built) def.meatAttributes = built;
  }
}

let itemCounter = 100;


export const CLOTHING_STATS: Record<string, import('./types').ClothingStats> = {
  
  backpack: { slot: 'back', layer: 'outerwear', insulation: 5, windResistance: 5, waterResistance: 5, breathability: 90, mobilityPenalty: 2, color: '#4a5568', pocketCapacityL: 28.0, maxPocketItemVolumeL: 18.0, maxPocketWeightKg: 25.0 },
  beanie_black: { slot: 'head', layer: 'outerwear', insulation: 30, windResistance: 20, waterResistance: 10, breathability: 40, mobilityPenalty: 2, color: '#222'},
  cap_red: { slot: 'head', layer: 'outerwear', insulation: 5, windResistance: 5, waterResistance: 5, breathability: 60, mobilityPenalty: 0, color: '#e53e3e'},
  ushanka_hat: { slot: 'head', layer: 'outerwear', insulation: 70, windResistance: 80, waterResistance: 30, breathability: 20, mobilityPenalty: 5, color: '#5a4d41'},

  sunglasses: { slot: 'face', layer: 'outerwear', insulation: 0, windResistance: 5, waterResistance: 0, breathability: 100, mobilityPenalty: 0, color: '#111'},
  scarf_blue: { slot: 'face', layer: 'outerwear', insulation: 20, windResistance: 30, waterResistance: 10, breathability: 50, mobilityPenalty: 2, color: '#3182ce'},

  tshirt_white: { slot: 'torso', layer: 'underwear', insulation: 10, windResistance: 5, waterResistance: 0, breathability: 80, mobilityPenalty: 1, color: '#f8fafc'},
  tshirt_black: { slot: 'torso', layer: 'underwear', insulation: 10, windResistance: 5, waterResistance: 0, breathability: 80, mobilityPenalty: 1, color: '#1a202c'},
  long_johns: { slot: 'legs', layer: 'underwear', insulation: 40, windResistance: 10, waterResistance: 5, breathability: 60, mobilityPenalty: 3, color: '#e2e8f0'},

  sweater_blue: { slot: 'torso', layer: 'shirt', insulation: 45, windResistance: 15, waterResistance: 10, breathability: 40, mobilityPenalty: 5, color: '#2b6cb0', pocketCapacityL: 1.2, maxPocketItemVolumeL: 0.4, maxPocketWeightKg: 1.5 },
  plaid_shirt: { slot: 'torso', layer: 'shirt', insulation: 20, windResistance: 10, waterResistance: 5, breathability: 60, mobilityPenalty: 2, color: '#c53030', secondaryColor: '#2d3748', pocketCapacityL: 0.5, maxPocketItemVolumeL: 0.25, maxPocketWeightKg: 0.8 },

  leather_jacket: { slot: 'torso', layer: 'jacket', insulation: 30, windResistance: 90, waterResistance: 60, breathability: 15, mobilityPenalty: 10, color: '#4a3f35', pocketCapacityL: 3.5, maxPocketItemVolumeL: 0.8, maxPocketWeightKg: 4.0 },
  winter_jacket: { slot: 'torso', layer: 'jacket', insulation: 90, windResistance: 80, waterResistance: 70, breathability: 20, mobilityPenalty: 20, color: '#2b6cb0', pocketCapacityL: 4.5, maxPocketItemVolumeL: 1.0, maxPocketWeightKg: 5.0 },
  raincoat_yellow: { slot: 'torso', layer: 'outerwear', insulation: 10, windResistance: 100, waterResistance: 100, breathability: 5, mobilityPenalty: 5, color: '#ecc94b', pocketCapacityL: 2.0, maxPocketItemVolumeL: 0.6, maxPocketWeightKg: 2.5 },

  jeans_blue: { slot: 'legs', layer: 'shirt', insulation: 20, windResistance: 30, waterResistance: 10, breathability: 50, mobilityPenalty: 5, color: '#2b6cb0', pocketCapacityL: 1.8, maxPocketItemVolumeL: 0.5, maxPocketWeightKg: 3.0 },
  cargo_pants: { slot: 'legs', layer: 'shirt', insulation: 25, windResistance: 40, waterResistance: 20, breathability: 45, mobilityPenalty: 6, color: '#718096', pocketCapacityL: 4.5, maxPocketItemVolumeL: 1.0, maxPocketWeightKg: 6.0 },
  shorts_khaki: { slot: 'legs', layer: 'shirt', insulation: 5, windResistance: 5, waterResistance: 5, breathability: 90, mobilityPenalty: 0, color: '#d6bcfa', pocketCapacityL: 1.2, maxPocketItemVolumeL: 0.4, maxPocketWeightKg: 2.0 },
  
  sneakers_white: { slot: 'feet', layer: 'outerwear', insulation: 15, windResistance: 20, waterResistance: 15, breathability: 60, mobilityPenalty: 2, color: '#f8fafc'},
  work_boots: { slot: 'feet', layer: 'outerwear', insulation: 30, windResistance: 50, waterResistance: 60, breathability: 30, mobilityPenalty: 12, color: '#7b341e'},
  winter_boots: { slot: 'feet', layer: 'outerwear', insulation: 80, windResistance: 70, waterResistance: 80, breathability: 20, mobilityPenalty: 15, color: '#4a5568'},
  socks_white: { slot: 'feet', layer: 'underwear', insulation: 10, windResistance: 5, waterResistance: 0, breathability: 70, mobilityPenalty: 1, color: '#f8fafc'},
  socks_wool: { slot: 'feet', layer: 'underwear', insulation: 40, windResistance: 10, waterResistance: 10, breathability: 40, mobilityPenalty: 2, color: '#a0aec0'},

  gloves_leather: { slot: 'hands', layer: 'outerwear', insulation: 20, windResistance: 60, waterResistance: 40, breathability: 30, mobilityPenalty: 5, color: '#4a3f35'},
  gloves_winter: { slot: 'hands', layer: 'outerwear', insulation: 60, windResistance: 50, waterResistance: 50, breathability: 20, mobilityPenalty: 10, color: '#2d3748'},

  sneakers: { slot: 'feet', layer: 'outerwear', insulation: 18, windResistance: 25, waterResistance: 20, breathability: 70, mobilityPenalty: 1, color: '#2b6cb0'},
  backpack_travel: { slot: 'back', layer: 'outerwear', insulation: 5, windResistance: 10, waterResistance: 25, breathability: 80, mobilityPenalty: 2, color: '#3182ce', pocketCapacityL: 35.0, maxPocketItemVolumeL: 22.0, maxPocketWeightKg: 30.0 },
  thermal_coat: { slot: 'torso', layer: 'jacket', insulation: 85, windResistance: 85, waterResistance: 75, breathability: 25, mobilityPenalty: 12, color: '#2d3748', pocketCapacityL: 4.0, maxPocketItemVolumeL: 1.0, maxPocketWeightKg: 4.5 },
};

export const LEGACY_CONTAINER_MAP: Record<string, ItemFluidContainerConfig> = {
  // Plastic Bottles
  bottle_plastic_500: { containerId: 'bottle_plastic_500', liquidId: null, amountMl: 0 },
  bottle_plastic_1500: { containerId: 'bottle_plastic_1500', liquidId: null, amountMl: 0 },
  bottle_empty: { containerId: 'bottle_plastic_500', liquidId: null, amountMl: 0 },
  water_bottle_empty: { containerId: 'bottle_plastic_500', liquidId: null, amountMl: 0 },
  drinking_water: { containerId: 'bottle_plastic_500', liquidId: 'water', amountMl: 500 },
  drinking_water_1500: { containerId: 'bottle_plastic_1500', liquidId: 'water', amountMl: 1500 },
  mineral_water: { containerId: 'bottle_plastic_500', liquidId: 'water', amountMl: 500, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.mineral_water.attributes },
  kvas: { containerId: 'bottle_plastic_1500', liquidId: 'kvas', amountMl: 1500 },

  // Glass Bottles
  glass_bottle_500: { containerId: 'glass_bottle_500', liquidId: null, amountMl: 0 },
  bottle_glass_750: { containerId: 'bottle_glass_750', liquidId: null, amountMl: 0 },
  bottle_glass_small: { containerId: 'bottle_glass_small', liquidId: null, amountMl: 0 },
  bottle_glass_medium: { containerId: 'bottle_glass_medium', liquidId: null, amountMl: 0 },
  bottle_glass_large: { containerId: 'bottle_glass_large', liquidId: null, amountMl: 0 },
  beer: { containerId: 'can_alu_500', liquidId: 'beer', amountMl: 500 },
  vodka: { containerId: 'glass_bottle_500', liquidId: 'vodka', amountMl: 500 },
  wine_white: { containerId: 'bottle_glass_750', liquidId: 'wine', amountMl: 750, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.wine_white.attributes },
  wine_red: { containerId: 'bottle_glass_750', liquidId: 'wine', amountMl: 750, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.wine_red.attributes },

  // Canisters & Technical Fluids
  canister_metal_20l: { containerId: 'canister_metal_20l', liquidId: null, amountMl: 0 },
  canister_empty: { containerId: 'canister_metal_20l', liquidId: null, amountMl: 0 },
  jerrycan_steel: { containerId: 'canister_metal_20l', liquidId: null, amountMl: 0 },
  gasoline_95: { containerId: 'canister_metal_20l', liquidId: 'gasoline_95', amountMl: 20000 },
  diesel: { containerId: 'canister_metal_20l', liquidId: 'diesel', amountMl: 20000 },
  drinking_water_20l: { containerId: 'canister_metal_20l', liquidId: 'water', amountMl: 20000 },
  canister_plastic_10l: { containerId: 'canister_plastic_10l', liquidId: null, amountMl: 0 },
  canister_plastic_5l: { containerId: 'canister_plastic_5l', liquidId: null, amountMl: 0 },
  motor_oil: { containerId: 'canister_plastic_5l', liquidId: 'motor_oil', amountMl: 5000 },
  motor_oil_empty: { containerId: 'canister_plastic_5l', liquidId: null, amountMl: 0 },
  antifreeze: { containerId: 'canister_plastic_5l', liquidId: 'antifreeze', amountMl: 5000 },
  antifreeze_empty: { containerId: 'canister_plastic_5l', liquidId: null, amountMl: 0 },
  washer_fluid: { containerId: 'canister_plastic_5l', liquidId: 'washer_fluid', amountMl: 5000 },
  brake_fluid: { containerId: 'bottle_plastic_500', liquidId: 'brake_fluid', amountMl: 500 },

  // Pharmacy & Medical Empty Containers
  bottle_glass_100: { containerId: 'bottle_glass_100', liquidId: null, amountMl: 0 },
  bottle_plastic_50: { containerId: 'bottle_plastic_50', liquidId: null, amountMl: 0 },
  bottle_plastic_100: { containerId: 'bottle_plastic_100', liquidId: null, amountMl: 0 },
  tube_ointment_small: { containerId: 'tube_ointment_small', liquidId: null, amountMl: 0 },
  ampoule_glass_small: { containerId: 'ampoule_glass_small', liquidId: null, amountMl: 0 },
  aerosol_can_small: { containerId: 'aerosol_can_small', liquidId: null, amountMl: 0 },
  tin_round_mini: { containerId: 'tin_round_mini', liquidId: null, amountMl: 0 },
  tin_round_mini_open: { containerId: 'tin_round_mini', liquidId: null, amountMl: 0, isOpen: true },
  star_tin_empty: { containerId: 'tin_round_mini', liquidId: null, amountMl: 0, isOpen: true },
  panthenol_empty: { containerId: 'aerosol_can_small', liquidId: null, amountMl: 0, isOpen: true },
  ointment_tube_empty: { containerId: 'tube_ointment_small', liquidId: null, amountMl: 0, isOpen: true },
  diclofenac_tube_empty: { containerId: 'tube_ointment_small', liquidId: null, amountMl: 0, isOpen: true },
  zelenka_bottle_empty: { containerId: 'bottle_plastic_50', liquidId: null, amountMl: 0, isOpen: true },
  iodine_bottle_empty: { containerId: 'bottle_plastic_50', liquidId: null, amountMl: 0, isOpen: true },
  peroxide_bottle_empty: { containerId: 'bottle_plastic_100', liquidId: null, amountMl: 0, isOpen: true },
  ammonia_bottle_empty: { containerId: 'bottle_plastic_50', liquidId: null, amountMl: 0, isOpen: true },
  valerian_bottle_empty: { containerId: 'bottle_plastic_50', liquidId: null, amountMl: 0, isOpen: true },
  antiseptic_empty: { containerId: 'bottle_plastic_100', liquidId: null, amountMl: 0, isOpen: true },
  pill_bottle_empty: { containerId: 'bottle_plastic_100', liquidId: null, amountMl: 0, isOpen: true },

  // Cups & Mugs
  paper_cup: { containerId: 'paper_cup', liquidId: null, amountMl: 0 },
  plastic_cup: { containerId: 'paper_cup', liquidId: null, amountMl: 0 },
  cup_disposable: { containerId: 'paper_cup', liquidId: null, amountMl: 0 },
  coffee_cup_empty: { containerId: 'paper_cup', liquidId: null, amountMl: 0 },
  coffee: { containerId: 'paper_cup', liquidId: 'coffee', amountMl: 250 },
  tea: { containerId: 'paper_cup', liquidId: 'tea', amountMl: 250 },
  tea_green: { containerId: 'paper_cup', liquidId: 'tea', amountMl: 250, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.tea_green.attributes },
  cappuccino: { containerId: 'paper_cup', liquidId: 'coffee', amountMl: 250 },

  // Aluminum Cans
  can_alu_330: { containerId: 'can_alu_330', liquidId: null, amountMl: 0 },
  can_alu_330_open: { containerId: 'can_alu_330', liquidId: null, amountMl: 0, isOpen: true },
  can_alu_500: { containerId: 'can_alu_500', liquidId: null, amountMl: 0 },
  can_alu_500_open: { containerId: 'can_alu_500', liquidId: null, amountMl: 0, isOpen: true },
  energy_drink: { containerId: 'can_alu_330', liquidId: 'energy_drink', amountMl: 330 },
  cola: { containerId: 'can_alu_330', liquidId: 'cola', amountMl: 330 },
  cola_zero: { containerId: 'can_alu_330', liquidId: 'cola', amountMl: 330 },
  can_empty: { containerId: 'can_alu_330', liquidId: null, amountMl: 0, isOpen: true },
  cola_zero_empty: { containerId: 'can_alu_330', liquidId: null, amountMl: 0, isOpen: true },
  energy_can_empty: { containerId: 'can_alu_330', liquidId: null, amountMl: 0, isOpen: true },

  // Flasks & Thermoses
  camp_flask: { containerId: 'camp_flask', liquidId: 'water', amountMl: 800 },
  camp_flask_empty: { containerId: 'camp_flask', liquidId: null, amountMl: 0 },
  thermos: { containerId: 'thermos', liquidId: 'tea', amountMl: 1000 },

  // Tetra Paks
  tetra_pack_1000: { containerId: 'tetra_pack_1000', liquidId: null, amountMl: 0 },
  tetra_pack_250: { containerId: 'tetra_pack_250', liquidId: null, amountMl: 0 },
  milk: { containerId: 'tetra_pack_1000', liquidId: 'milk', amountMl: 1000 },
  juice_box: { containerId: 'tetra_pack_250', liquidId: 'juice', amountMl: 250 },
  fresh_juice: { containerId: 'tetra_pack_1000', liquidId: 'juice', amountMl: 1000 },
  juice: { containerId: 'tetra_pack_1000', liquidId: 'juice', amountMl: 1000 },

  // Empty Glass Jars, Clay Pots, Tin Cans & Dairy Cups
  jar_glass_3l: { containerId: 'jar_glass_3l', liquidId: null, amountMl: 0 },
  jar_glass_3l_open: { containerId: 'jar_glass_3l', liquidId: null, amountMl: 0, isOpen: true },
  jar_glass_large: { containerId: 'jar_glass_large', liquidId: null, amountMl: 0 },
  jar_glass_large_open: { containerId: 'jar_glass_large', liquidId: null, amountMl: 0, isOpen: true },
  jar_glass_medium: { containerId: 'jar_glass_medium', liquidId: null, amountMl: 0 },
  jar_glass_medium_open: { containerId: 'jar_glass_medium', liquidId: null, amountMl: 0, isOpen: true },
  jar_glass_small: { containerId: 'jar_glass_small', liquidId: null, amountMl: 0 },
  jar_glass_small_open: { containerId: 'jar_glass_small', liquidId: null, amountMl: 0, isOpen: true },
  jar_spice_small: { containerId: 'jar_spice_small', liquidId: null, amountMl: 0 },
  jar_spice_small_open: { containerId: 'jar_spice_small', liquidId: null, amountMl: 0, isOpen: true },
  pot_clay_small: { containerId: 'pot_clay_small', liquidId: null, amountMl: 0 },
  pot_clay_small_open: { containerId: 'pot_clay_small', liquidId: null, amountMl: 0, isOpen: true },
  pot_clay_medium: { containerId: 'pot_clay_medium', liquidId: null, amountMl: 0 },
  pot_clay_medium_open: { containerId: 'pot_clay_medium', liquidId: null, amountMl: 0, isOpen: true },
  pot_clay_large: { containerId: 'pot_clay_large', liquidId: null, amountMl: 0 },
  pot_clay_large_open: { containerId: 'pot_clay_large', liquidId: null, amountMl: 0, isOpen: true },
  can_metal_large: { containerId: 'can_metal_large', liquidId: null, amountMl: 0 },
  can_metal_large_open: { containerId: 'can_metal_large', liquidId: null, amountMl: 0, isOpen: true },
  can_metal_medium: { containerId: 'can_metal_medium', liquidId: null, amountMl: 0 },
  can_metal_medium_open: { containerId: 'can_metal_medium', liquidId: null, amountMl: 0, isOpen: true },
  can_metal_small: { containerId: 'can_metal_small', liquidId: null, amountMl: 0 },
  can_metal_small_open: { containerId: 'can_metal_small', liquidId: null, amountMl: 0, isOpen: true },
  can_metal_flat: { containerId: 'can_metal_flat', liquidId: null, amountMl: 0 },
  can_metal_flat_open: { containerId: 'can_metal_flat', liquidId: null, amountMl: 0, isOpen: true },
  can_metal_oval: { containerId: 'can_metal_oval', liquidId: null, amountMl: 0 },
  can_metal_oval_open: { containerId: 'can_metal_oval', liquidId: null, amountMl: 0, isOpen: true },
  tin_can_empty: { containerId: 'can_metal_medium', liquidId: null, amountMl: 0, isOpen: true },
  cup_plastic_dairy_small: { containerId: 'cup_plastic_dairy_small', liquidId: null, amountMl: 0 },
  cup_plastic_dairy_small_open: { containerId: 'cup_plastic_dairy_small', liquidId: null, amountMl: 0, isOpen: true },
  cup_plastic_dairy_medium: { containerId: 'cup_plastic_dairy_medium', liquidId: null, amountMl: 0 },
  cup_plastic_dairy_medium_open: { containerId: 'cup_plastic_dairy_medium', liquidId: null, amountMl: 0, isOpen: true },
  bottle_sauce_squeeze: { containerId: 'bottle_sauce_squeeze', liquidId: null, amountMl: 0 },
  pouch_baby_puree: { containerId: 'pouch_baby_puree', liquidId: null, amountMl: 0 },
  pouch_baby_puree_open: { containerId: 'pouch_baby_puree', liquidId: null, amountMl: 0, isOpen: true },

  // Bowls & Broths (mapped to unified 'bowl')
  soup_bowl: { containerId: 'bowl', liquidId: null, amountMl: 0 },
  soup_bowl_empty: { containerId: 'bowl', liquidId: null, amountMl: 0 },
  soup: { containerId: 'bowl', liquidId: 'broth', amountMl: 500, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.broth_beef.attributes },
  broth: { containerId: 'bowl', liquidId: 'broth', amountMl: 500 },
  broth_mushroom: { containerId: 'bowl', liquidId: 'broth', amountMl: 500, attributes: LEGACY_LIQUID_TO_GENERIC_MAP.broth_mushroom.attributes },

  // Plastic Bags & Sacks
  package_bag_xs: { containerId: 'package_bag_xs', liquidId: null, amountMl: 0 },
  package_bag_mini: { containerId: 'package_bag_mini', liquidId: null, amountMl: 0 },
  package_bag_small: { containerId: 'package_bag_small', liquidId: null, amountMl: 0 },
  package_bag: { containerId: 'package_bag', liquidId: null, amountMl: 0 },
  package_bag_large: { containerId: 'package_bag_large', liquidId: null, amountMl: 0 },
  package_sachet_mini: { containerId: 'package_sachet_mini', liquidId: null, amountMl: 0 },
  package_sachet_mini_open: { containerId: 'package_sachet_mini', liquidId: null, amountMl: 0, isOpen: true },
  package_sachet: { containerId: 'package_sachet', liquidId: null, amountMl: 0 },
  package_sachet_open: { containerId: 'package_sachet', liquidId: null, amountMl: 0, isOpen: true },
  grain_pack_pouch: { containerId: 'grain_pack_pouch', liquidId: null, amountMl: 0 },
  grain_pack_pouch_open: { containerId: 'grain_pack_pouch', liquidId: null, amountMl: 0, isOpen: true },
  grain_pack_box: { containerId: 'grain_pack_box', liquidId: null, amountMl: 0 },
  grain_pack_box_open: { containerId: 'grain_pack_box', liquidId: null, amountMl: 0, isOpen: true },
  pasta_pack_bag: { containerId: 'pasta_pack_bag', liquidId: null, amountMl: 0 },
  pasta_pack_bag_open: { containerId: 'pasta_pack_bag', liquidId: null, amountMl: 0, isOpen: true },
  pasta_pack_long: { containerId: 'pasta_pack_long', liquidId: null, amountMl: 0 },
  pasta_pack_long_open: { containerId: 'pasta_pack_long', liquidId: null, amountMl: 0, isOpen: true },
  detergent_box_small: { containerId: 'detergent_box_small', liquidId: null, amountMl: 0 },
  detergent_box_small_open: { containerId: 'detergent_box_small', liquidId: null, amountMl: 0, isOpen: true },
  detergent_box: { containerId: 'detergent_box', liquidId: null, amountMl: 0 },
  detergent_box_open: { containerId: 'detergent_box', liquidId: null, amountMl: 0, isOpen: true },
  detergent_bag_3l: { containerId: 'detergent_bag_3l', liquidId: null, amountMl: 0 },
  detergent_bag_3l_open: { containerId: 'detergent_bag_3l', liquidId: null, amountMl: 0, isOpen: true },
  detergent_jug_1500: { containerId: 'detergent_jug_1500', liquidId: null, amountMl: 0 },
  detergent_jug_1500_open: { containerId: 'detergent_jug_1500', liquidId: null, amountMl: 0, isOpen: true },
  detergent_bottle_1000: { containerId: 'detergent_bottle_1000', liquidId: null, amountMl: 0 },
  detergent_bottle_1000_open: { containerId: 'detergent_bottle_1000', liquidId: null, amountMl: 0, isOpen: true },
  tetra_pack_1000_open: { containerId: 'tetra_pack_1000', liquidId: null, amountMl: 0, isOpen: true },
  tetra_pack_250_open: { containerId: 'tetra_pack_250', liquidId: null, amountMl: 0, isOpen: true },
  plastic_bag_small: { containerId: 'plastic_bag_small', liquidId: null, amountMl: 0 },
  plastic_bag: { containerId: 'plastic_bag', liquidId: null, amountMl: 0 },
  plastic_bag_large: { containerId: 'plastic_bag_large', liquidId: null, amountMl: 0 },
  sugar: { containerId: 'package_bag_small', liquidId: 'sugar', amountMl: 1000 },
  salt: { containerId: 'package_bag_mini', liquidId: 'salt', amountMl: 500 },
  salt_coarse: { containerId: 'sack_cloth_small', liquidId: 'salt', amountMl: 1000 },
  sack_cloth_large: { containerId: 'sack_cloth_large', liquidId: null, amountMl: 0 },
  sack_cloth_medium: { containerId: 'sack_cloth_medium', liquidId: null, amountMl: 0 },
  sack_cloth_small: { containerId: 'sack_cloth_small', liquidId: null, amountMl: 0 },
  sandbag: { containerId: 'sandbag', liquidId: 'sand', amountMl: 1000 },
  sack_empty: { containerId: 'sack_empty', liquidId: null, amountMl: 0 },

  // Generalized Preparation-Method Liquids & Bulk Substances with Full Attributes
  ...EXTENDED_LEGACY_CONTAINER_MAP
};

const LEGACY_DISCRETE_CONTAINER_ALIASES: Record<string, { baseId: string; isOpen?: boolean; labelColor?: string }> = {
  paper_packaging_mini_open: { baseId: 'paper_packaging_mini', isOpen: true },
  paper_packaging_small_open: { baseId: 'paper_packaging_small', isOpen: true },
  paper_packaging_open: { baseId: 'paper_packaging', isOpen: true },
  paper_packaging_large_open: { baseId: 'paper_packaging_large', isOpen: true },
  paper_packaging_red: { baseId: 'paper_packaging', labelColor: '#e11d48' },
  paper_packaging_open_red: { baseId: 'paper_packaging', isOpen: true, labelColor: '#e11d48' },
  paper_packaging_green: { baseId: 'paper_packaging', labelColor: '#16a34a' },
  paper_packaging_open_green: { baseId: 'paper_packaging', isOpen: true, labelColor: '#16a34a' },
  paper_packaging_blue: { baseId: 'paper_packaging', labelColor: '#2563eb' },
  paper_packaging_open_blue: { baseId: 'paper_packaging', isOpen: true, labelColor: '#2563eb' },
  paper_packaging_amber: { baseId: 'paper_packaging', labelColor: '#d97706' },
  paper_packaging_open_amber: { baseId: 'paper_packaging', isOpen: true, labelColor: '#d97706' },
  paper_packaging_purple: { baseId: 'paper_packaging', labelColor: '#9333ea' },
  paper_packaging_open_purple: { baseId: 'paper_packaging', isOpen: true, labelColor: '#9333ea' },
  paper_packaging_black: { baseId: 'paper_packaging', labelColor: '#1e293b' },
  paper_packaging_open_black: { baseId: 'paper_packaging', isOpen: true, labelColor: '#1e293b' },
  candy_pouch_mini_open: { baseId: 'candy_pouch_mini', isOpen: true },
  candy_pouch_small_open: { baseId: 'candy_pouch_small', isOpen: true },
  candy_pouch_euro_open: { baseId: 'candy_pouch_euro', isOpen: true },
  candy_pouch_open: { baseId: 'candy_pouch', isOpen: true },
  candy_pouch_large_open: { baseId: 'candy_pouch_large', isOpen: true },
  chocolate_pack_mini_open: { baseId: 'chocolate_pack_mini', isOpen: true },
  chocolate_pack_bar_open: { baseId: 'chocolate_pack_bar', isOpen: true },
  chocolate_pack_foil_open: { baseId: 'chocolate_pack_foil', isOpen: true },
  chocolate_pack_square_open: { baseId: 'chocolate_pack_square', isOpen: true },
  chocolate_pack_prism_open: { baseId: 'chocolate_pack_prism', isOpen: true },
  chocolate_pack_king_open: { baseId: 'chocolate_pack_king', isOpen: true },
  chocolate_pack_box_open: { baseId: 'chocolate_pack_box', isOpen: true },
  tea_pack_flat_box_open: { baseId: 'tea_pack_flat_box', isOpen: true },
  tea_pack_tall_box_open: { baseId: 'tea_pack_tall_box', isOpen: true },
  tea_pack_pyramid_box_open: { baseId: 'tea_pack_pyramid_box', isOpen: true },
  tea_pack_tin_caddy_open: { baseId: 'tea_pack_tin_caddy', isOpen: true },
  tea_pack_foil_pouch_open: { baseId: 'tea_pack_foil_pouch', isOpen: true },
  coffee_pack_valve_bag_open: { baseId: 'coffee_pack_valve_bag', isOpen: true },
  coffee_pack_jar_glass_open: { baseId: 'coffee_pack_jar_glass', isOpen: true },
  coffee_pack_tin_can_open: { baseId: 'coffee_pack_tin_can', isOpen: true },
  coffee_pack_drip_box_open: { baseId: 'coffee_pack_drip_box', isOpen: true },
  coffee_pack_capsule_sleeve_open: { baseId: 'coffee_pack_capsule_sleeve', isOpen: true },
  coffee_pack_stick_box_open: { baseId: 'coffee_pack_stick_box', isOpen: true },
  vacuum_pack_mini_torn: { baseId: 'vacuum_pack_mini', isOpen: true },
  vacuum_pack_small_torn: { baseId: 'vacuum_pack_small', isOpen: true },
  vacuum_pack_medium_torn: { baseId: 'vacuum_pack_medium', isOpen: true },
  vacuum_pack_large_torn: { baseId: 'vacuum_pack_large', isOpen: true },
  vacuum_pack_torn: { baseId: 'vacuum_pack_medium', isOpen: true },
  tray_sealed_food_mini_torn: { baseId: 'tray_sealed_food_mini', isOpen: true },
  tray_sealed_food_mini_open: { baseId: 'tray_sealed_food_mini', isOpen: true },
  tray_sealed_food_small_torn: { baseId: 'tray_sealed_food_small', isOpen: true },
  tray_sealed_food_small_open: { baseId: 'tray_sealed_food_small', isOpen: true },
  tray_sealed_food_torn: { baseId: 'tray_sealed_food', isOpen: true },
  tray_sealed_food_large_torn: { baseId: 'tray_sealed_food_large', isOpen: true },
  tray_sealed_food_large_open: { baseId: 'tray_sealed_food_large', isOpen: true },
  tray_plastic_empty: { baseId: 'tray_sealed_food', isOpen: true },
  pouch_sealed_snack_mini_torn: { baseId: 'pouch_sealed_snack_mini', isOpen: true },
  pouch_sealed_snack_small_torn: { baseId: 'pouch_sealed_snack_small', isOpen: true },
  pouch_sealed_snack_torn: { baseId: 'pouch_sealed_snack', isOpen: true },
  pouch_sealed_snack_large_torn: { baseId: 'pouch_sealed_snack_large', isOpen: true },
  popcorn_bucket: { baseId: 'takeout_box_wok', isOpen: true },
  nachos_tray_empty: { baseId: 'tray_sealed_food_mini', isOpen: true },
  blister_pack_6_open: { baseId: 'blister_pack_6', isOpen: true },
  blister_pack_empty: { baseId: 'blister_pack_10', isOpen: true },
  pill_pack: { baseId: 'blister_pack_10', isOpen: true },
  egg_carton_10_open: { baseId: 'egg_carton_10', isOpen: true },
  takeout_box_mini_open: { baseId: 'takeout_box_mini', isOpen: true }
};

export const KITCHENWARE_KINDS: ReadonlySet<string> = new Set<KitchenwareKind>([
  'pot',
  'saute_pan',
  'frying_pan',
  'kettle',
  'plate',
  'bowl',
  'mug',
  'cup',
  'spoon',
  'fork',
  'kitchen_knife'
]);

export const KITCHENWARE_MATERIAL_NAMES_RU: Record<KitchenwareMaterial, string> = {
  stainless_steel: 'Нержавеющая сталь',
  enamel_steel: 'Эмалированная сталь',
  aluminum: 'Алюминий',
  nonstick_aluminum: 'Литой алюминий',
  cast_iron: 'Чугун',
  ceramic: 'Керамика',
  porcelain: 'Тонкий фарфор',
  terracotta_clay: 'Терракотовая глина',
  glass: 'Закалённое стекло',
  wood: 'Массив дерева',
  silver: 'Стерлинговое серебро 925°',
  copper: 'Медь'
};

export const KITCHENWARE_PATTERN_NAMES_RU: Record<KitchenwarePattern, string> = {
  none: 'Без узора',
  daisies: 'Белые ромашки',
  gzhel: 'Гжель (синий кобальт)',
  khokhloma: 'Хохломская роспись',
  gold_rim: 'Тонкая золотая кайма',
  blue_rim: 'Синяя кайма по ободку',
  polka_dots: 'Горошек',
  stripes: 'Декоративные полосы',
  floral: 'Цветочный орнамент',
  wood_grain: 'Природные кольца дерева',
  engraved: 'Винтажная гравировка',
  faceted: 'Гранёные стенки',
  marbled: 'Мраморная крошка',
  brushed: 'Сатинированная полировка',
  glaze_drip: 'Глазурь с подтёками'
};

export interface LegacyKitchenwarePreset {
  kind: KitchenwareKind;
  weight?: number;
  category?: ItemCategory;
  attrs: Partial<KitchenwareAttributes>;
}

/**
 * Автоматическая миграция старых разрозненных ID посуды в единые базовые предметы
 * (pot, saute_pan, frying_pan, kettle, plate, bowl, mug, cup, spoon, fork, kitchen_knife)
 * с сохранением материала, объёма, формы, цвета и узора в атрибутах.
 */
export const LEGACY_KITCHENWARE_PRESETS: Record<string, LegacyKitchenwarePreset> = {
  kitchen_pot_enamel: {
    kind: 'pot',
    weight: 1.2,
    attrs: {
      material: 'enamel_steel',
      materialRu: 'Эмалированная сталь',
      coatingRu: 'Стеклоэмаль',
      capacityMl: 4000,
      shape: 'cylindrical',
      shapeNameRu: 'Цилиндрическая с крышкой',
      color: '#dc2626',
      colorNameRu: 'Вишнёво-красный',
      accentColor: '#18181b',
      pattern: 'daisies',
      patternNameRu: 'Белые ромашки',
      patternColor: '#ffffff',
      lidRu: 'Эмалированная купольная',
      handleRu: 'Две бакелитовые петлевые',
      dimensionCm: 24
    }
  },
  kitchen_pot_steel: {
    kind: 'pot',
    weight: 1.5,
    attrs: {
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 4500,
      shape: 'cylindrical',
      shapeNameRu: 'Цилиндрическая с крышкой',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#64748b',
      pattern: 'none',
      patternNameRu: 'Без узора',
      lidRu: 'Стеклянная жаропрочная',
      handleRu: 'Боковые из нержавейки',
      dimensionCm: 24
    }
  },
  kitchen_pot_aluminum: {
    kind: 'pot',
    weight: 0.8,
    attrs: {
      material: 'aluminum',
      materialRu: 'Алюминий',
      coatingRu: 'Матовое шлифование',
      capacityMl: 3500,
      shape: 'cylindrical',
      shapeNameRu: 'Классическая цилиндрическая',
      color: '#d1d5db',
      colorNameRu: 'Светло-серый металл',
      accentColor: '#9ca3af',
      pattern: 'brushed',
      patternNameRu: 'Матовая шлифовка',
      lidRu: 'Алюминиевая с ручкой',
      handleRu: 'Клёпаные боковые ушки',
      dimensionCm: 22
    }
  },
  kitchen_pot_cast_iron: {
    kind: 'pot',
    weight: 3.8,
    attrs: {
      material: 'cast_iron',
      materialRu: 'Толстостенный чугун',
      coatingRu: 'Природный промасленный слой',
      capacityMl: 5000,
      shape: 'kazan_round',
      shapeNameRu: 'Казан с округлым дном',
      color: '#1e293b',
      colorNameRu: 'Чёрный матовый',
      accentColor: '#ca8a04',
      pattern: 'none',
      patternNameRu: 'Без узора',
      lidRu: 'Тяжёлая чугунная с латунной ручкой',
      handleRu: 'Литые боковые ушки',
      dimensionCm: 28
    }
  },
  kitchen_kettle_enamel: {
    kind: 'kettle',
    weight: 1.1,
    attrs: {
      material: 'enamel_steel',
      materialRu: 'Эмалированная сталь',
      coatingRu: 'Стеклоэмаль',
      capacityMl: 2500,
      shape: 'dome_classic',
      shapeNameRu: 'Классический купольный наплитный',
      color: '#2563eb',
      colorNameRu: 'Синий',
      accentColor: '#1e293b',
      pattern: 'floral',
      patternNameRu: 'Цветочный орнамент',
      patternColor: '#fef08a',
      lidRu: 'Эмалированная съёмная',
      handleRu: 'Дугообразная верхняя',
      dimensionCm: 21
    }
  },
  kitchen_kettle_steel: {
    kind: 'kettle',
    weight: 1.3,
    attrs: {
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Хромированная полировка',
      capacityMl: 2200,
      shape: 'conical',
      shapeNameRu: 'Конический наплитный',
      color: '#cbd5e1',
      colorNameRu: 'Хром',
      accentColor: '#18181b',
      pattern: 'brushed',
      patternNameRu: 'Сатинированная полировка',
      featureRu: 'Откидной свисток на носике',
      hasWhistle: true,
      dimensionCm: 20
    }
  },
  kitchen_kettle_electric: {
    kind: 'kettle',
    weight: 1.2,
    category: 'electronics',
    attrs: {
      material: 'glass',
      materialRu: 'Термостекло и сталь',
      coatingRu: 'Прозрачная колба',
      capacityMl: 1700,
      shape: 'electric_cylinder',
      shapeNameRu: 'Электрический цилиндрический',
      color: '#e0f2fe',
      colorNameRu: 'Прозрачное стекло и сталь',
      accentColor: '#38bdf8',
      pattern: 'none',
      patternNameRu: 'Мерная шкала уровня воды',
      featureRu: 'Электрический 220В с синей LED-подсветкой',
      isElectric: true,
      dimensionCm: 23
    }
  },
  kitchen_kettle_clay: {
    kind: 'kettle',
    weight: 0.6,
    attrs: {
      material: 'terracotta_clay',
      materialRu: 'Терракотовая глина',
      coatingRu: 'Обжиг без глазури',
      capacityMl: 800,
      shape: 'teapot_round',
      shapeNameRu: 'Округлый заварочный',
      color: '#b45309',
      colorNameRu: 'Терракотово-коричневый',
      accentColor: '#78350f',
      pattern: 'stripes',
      patternNameRu: 'Резной поясок ручной работы',
      patternColor: '#fcd34d',
      lidRu: 'Глиняная с паровым отверстием',
      handleRu: 'Боковая глиняная',
      featureRu: 'Заварочный чайник',
      dimensionCm: 14
    }
  },
  kitchen_pan_cast_iron: {
    kind: 'frying_pan',
    weight: 2.5,
    attrs: {
      material: 'cast_iron',
      materialRu: 'Чугун',
      coatingRu: 'Промасленный чугун',
      capacityMl: 1800,
      shape: 'round_shallow',
      shapeNameRu: 'Круглая толстостенная',
      color: '#1e293b',
      colorNameRu: 'Чёрный матовый',
      accentColor: '#78350f',
      pattern: 'none',
      patternNameRu: 'Без узора',
      handleRu: 'Длинная деревянная съёмная',
      dimensionCm: 26
    }
  },
  kitchen_pan_teflon: {
    kind: 'frying_pan',
    weight: 0.9,
    attrs: {
      material: 'nonstick_aluminum',
      materialRu: 'Алюминий с тефлоном',
      coatingRu: 'Антипригарное тефлоновое',
      capacityMl: 1500,
      shape: 'round_shallow',
      shapeNameRu: 'Круглая антипригарная',
      color: '#334155',
      colorNameRu: 'Тёмно-графитовый',
      accentColor: '#0f172a',
      pattern: 'marbled',
      patternNameRu: 'Мелкое антипригарное напыление',
      patternColor: '#94a3b8',
      handleRu: 'Бакелитовая термостойкая',
      dimensionCm: 24
    }
  },
  kitchen_plate_ceramic: {
    kind: 'plate',
    weight: 0.4,
    attrs: {
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 450,
      shape: 'round_flat',
      shapeNameRu: 'Круглая столовая',
      color: '#f8fafc',
      colorNameRu: 'Молочно-белый',
      accentColor: '#e2e8f0',
      pattern: 'none',
      patternNameRu: 'Без узора',
      dimensionCm: 24
    }
  },
  kitchen_plate_porcelain: {
    kind: 'plate',
    weight: 0.35,
    attrs: {
      material: 'porcelain',
      materialRu: 'Тонкий фарфор',
      coatingRu: 'Фарфоровая глазурь',
      capacityMl: 420,
      shape: 'round_flat',
      shapeNameRu: 'Круглая парадная',
      color: '#ffffff',
      colorNameRu: 'Белоснежный',
      accentColor: '#eab308',
      pattern: 'gzhel',
      patternNameRu: 'Гжель и золотой кант',
      patternColor: '#2563eb',
      dimensionCm: 24
    }
  },
  kitchen_plate_enamel: {
    kind: 'bowl',
    weight: 0.25,
    attrs: {
      material: 'enamel_steel',
      materialRu: 'Эмалированная сталь',
      coatingRu: 'Стеклоэмаль',
      capacityMl: 700,
      shape: 'deep_round',
      shapeNameRu: 'Глубокая советская миска',
      color: '#f8fafc',
      colorNameRu: 'Белый с синим ободком',
      accentColor: '#1d4ed8',
      pattern: 'blue_rim',
      patternNameRu: 'Тёмно-синяя кайма по краю',
      patternColor: '#1d4ed8',
      dimensionCm: 18
    }
  },
  kitchen_bowl_wooden: {
    kind: 'bowl',
    weight: 0.2,
    attrs: {
      material: 'wood',
      materialRu: 'Резной массив дерева',
      coatingRu: 'Льняное масло',
      capacityMl: 600,
      shape: 'deep_round',
      shapeNameRu: 'Глубокая резная пиала',
      color: '#a16207',
      colorNameRu: 'Тёплый дуб',
      accentColor: '#713f12',
      pattern: 'wood_grain',
      patternNameRu: 'Концентрические кольца дерева',
      patternColor: '#713f12',
      dimensionCm: 15
    }
  },
  soup_bowl: {
    kind: 'bowl',
    weight: 0.22,
    attrs: {
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 500,
      shape: 'deep_round',
      shapeNameRu: 'Глубокая суповая пиала',
      color: '#f5f0e6',
      colorNameRu: 'Кремовый',
      accentColor: '#b45309',
      pattern: 'stripes',
      patternNameRu: 'Тонкая кайма по ободку',
      patternColor: '#b45309',
      dimensionCm: 15
    }
  },
  soup_bowl_empty: {
    kind: 'bowl',
    weight: 0.22,
    attrs: {
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 500,
      shape: 'deep_round',
      shapeNameRu: 'Глубокая суповая пиала',
      color: '#f5f0e6',
      colorNameRu: 'Кремовый',
      accentColor: '#b45309',
      pattern: 'stripes',
      patternNameRu: 'Тонкая кайма по ободку',
      patternColor: '#b45309',
      dimensionCm: 15
    }
  },
  kitchen_mug_ceramic: {
    kind: 'mug',
    weight: 0.3,
    attrs: {
      material: 'ceramic',
      materialRu: 'Керамика',
      coatingRu: 'Глянцевая глазурь',
      capacityMl: 350,
      shape: 'cylindrical',
      shapeNameRu: 'Цилиндрическая с ручкой',
      color: '#e7dcc8',
      colorNameRu: 'Тёплый бежевый',
      accentColor: '#92400e',
      pattern: 'glaze_drip',
      patternNameRu: 'Глазурь с подтёками',
      patternColor: '#b45309',
      dimensionCm: 10
    }
  },
  kitchen_mug_enamel: {
    kind: 'mug',
    weight: 0.15,
    attrs: {
      material: 'enamel_steel',
      materialRu: 'Эмалированная сталь',
      coatingRu: 'Стеклоэмаль',
      capacityMl: 400,
      shape: 'camping_mug',
      shapeNameRu: 'Походная цилиндрическая',
      color: '#f8fafc',
      colorNameRu: 'Белый с синим ободком',
      accentColor: '#1d4ed8',
      pattern: 'blue_rim',
      patternNameRu: 'Синяя каёмка по ободку',
      patternColor: '#1d4ed8',
      dimensionCm: 9
    }
  },
  kitchen_mug_glass: {
    kind: 'mug',
    weight: 0.35,
    attrs: {
      material: 'glass',
      materialRu: 'Толстостенное стекло',
      coatingRu: 'Прозрачное гранёное',
      capacityMl: 350,
      shape: 'faceted',
      shapeNameRu: 'Гранёная с ручкой',
      color: '#e0f2fe',
      colorNameRu: 'Прозрачное стекло',
      accentColor: '#bae6fd',
      pattern: 'faceted',
      patternNameRu: 'Гранёные стенки',
      patternColor: '#ffffff',
      dimensionCm: 10
    }
  },
  glass_mug: {
    kind: 'mug',
    weight: 0.28,
    attrs: {
      material: 'glass',
      materialRu: 'Толстостенное стекло',
      coatingRu: 'Прозрачное',
      capacityMl: 350,
      shape: 'faceted',
      shapeNameRu: 'Гранёная с ручкой',
      color: '#e0f2fe',
      colorNameRu: 'Прозрачное стекло',
      accentColor: '#bae6fd',
      pattern: 'faceted',
      patternNameRu: 'Гранёные стенки',
      patternColor: '#ffffff',
      dimensionCm: 10
    }
  },
  kitchen_cup_porcelain: {
    kind: 'cup',
    weight: 0.25,
    attrs: {
      material: 'porcelain',
      materialRu: 'Тонкий фарфор',
      coatingRu: 'Фарфоровая глазурь',
      capacityMl: 220,
      shape: 'teacup_saucer',
      shapeNameRu: 'Чайная чашка с блюдцем',
      color: '#ffffff',
      colorNameRu: 'Белоснежный',
      accentColor: '#eab308',
      pattern: 'gzhel',
      patternNameRu: 'Кобальтовая роспись и золотой кант',
      patternColor: '#2563eb',
      featureRu: 'В комплекте с блюдцем',
      hasSaucer: true,
      dimensionCm: 9
    }
  },
  kitchen_knife_chef: {
    kind: 'kitchen_knife',
    weight: 0.3,
    attrs: {
      material: 'stainless_steel',
      materialRu: 'Кованая нержавеющая сталь',
      coatingRu: 'Сатинированная шлифовка',
      capacityMl: 0,
      shape: 'chef_blade',
      shapeNameRu: 'Шеф-нож с широким клинком',
      color: '#cbd5e1',
      colorNameRu: 'Сталь и тёмный орех',
      accentColor: '#5c3a21',
      pattern: 'brushed',
      patternNameRu: 'Сатинированная полировка',
      handleRu: 'Накладки из массива ореха на заклёпках',
      dimensionCm: 32
    }
  },
  kitchen_fork_steel: {
    kind: 'fork',
    weight: 0.05,
    attrs: {
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 0,
      shape: 'dinner_4_tine',
      shapeNameRu: 'Столовая четырёхзубцовая',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#94a3b8',
      pattern: 'none',
      patternNameRu: 'Гладкая полировка',
      featureRu: '4 зубца',
      dimensionCm: 20
    }
  },
  kitchen_fork_silver: {
    kind: 'fork',
    weight: 0.08,
    category: 'valuable',
    attrs: {
      material: 'silver',
      materialRu: 'Стерлинговое серебро 925°',
      coatingRu: 'Чернёная полировка',
      capacityMl: 0,
      shape: 'dinner_4_tine',
      shapeNameRu: 'Столовая старинная',
      color: '#e2e8f0',
      colorNameRu: 'Светлое серебро',
      accentColor: '#64748b',
      pattern: 'engraved',
      patternNameRu: 'Изящная узорчатая гравировка',
      patternColor: '#475569',
      featureRu: '4 зубца, антикварное клеймо 925°',
      dimensionCm: 21
    }
  },
  kitchen_spoon_steel: {
    kind: 'spoon',
    weight: 0.06,
    attrs: {
      material: 'stainless_steel',
      materialRu: 'Нержавеющая сталь',
      coatingRu: 'Зеркальная полировка',
      capacityMl: 20,
      shape: 'tablespoon_oval',
      shapeNameRu: 'Столовая овальная',
      color: '#cbd5e1',
      colorNameRu: 'Серебристый',
      accentColor: '#94a3b8',
      pattern: 'none',
      patternNameRu: 'Гладкая полировка',
      dimensionCm: 20
    }
  },
  kitchen_spoon_wooden: {
    kind: 'spoon',
    weight: 0.04,
    attrs: {
      material: 'wood',
      materialRu: 'Липовое дерево',
      coatingRu: 'Глянцевый пищевой лак',
      capacityMl: 25,
      shape: 'wooden_deep',
      shapeNameRu: 'Глубокая расписная деревянная',
      color: '#dc2626',
      colorNameRu: 'Красно-золотой с чёрным',
      accentColor: '#18181b',
      pattern: 'khokhloma',
      patternNameRu: 'Хохломская роспись (золото и ягоды)',
      patternColor: '#facc15',
      dimensionCm: 19
    }
  }
};

export function isKitchenwareItemId(itemId?: string | null): boolean {
  if (!itemId) return false;
  return KITCHENWARE_KINDS.has(itemId) || Boolean(LEGACY_KITCHENWARE_PRESETS[itemId]);
}

export function getDefaultKitchenwareAttributes(kind: KitchenwareKind): KitchenwareAttributes {
  const defAttrs = ITEM_CATALOG[kind]?.kitchenwareAttributes;
  if (defAttrs) return { ...defAttrs };
  return {
    kind,
    material: 'stainless_steel',
    materialRu: 'Нержавеющая сталь',
    capacityMl: 500,
    shape: 'classic',
    shapeNameRu: 'Классическая',
    color: '#cbd5e1',
    colorNameRu: 'Серебристый',
    pattern: 'none',
    patternNameRu: 'Без узора'
  };
}

export function applyKitchenwareAttributesToItem(
  item: InventoryItem,
  overrides?: Partial<KitchenwareAttributes>
): InventoryItem {
  const kind = (overrides?.kind || item.kitchenwareAttributes?.kind || item.itemId) as KitchenwareKind;
  if (!KITCHENWARE_KINDS.has(kind)) return item;
  const base = getDefaultKitchenwareAttributes(kind);
  const merged: KitchenwareAttributes = {
    ...base,
    ...(item.kitchenwareAttributes || {}),
    ...(overrides || {}),
    kind
  };
  if (!merged.materialRu && merged.material) {
    merged.materialRu = KITCHENWARE_MATERIAL_NAMES_RU[merged.material] || merged.material;
  }
  if (!merged.patternNameRu && merged.pattern) {
    merged.patternNameRu = KITCHENWARE_PATTERN_NAMES_RU[merged.pattern] || merged.pattern;
  }
  item.kitchenwareAttributes = merged;

  // Sync fluidStorage & hybrid container capacity with attribute capacityMl
  if (item.fluidStorage && merged.capacityMl > 0) {
    item.fluidStorage.maxMl = merged.capacityMl;
    item.fluidStorage.baseItemNameRu = ITEM_CATALOG[kind]?.nameRu || item.nameRu;
    item.fluidStorage.baseItemNameEn = ITEM_CATALOG[kind]?.name || item.name;
    if (item.isContainer) {
      item.containerCapacityL = Number((merged.capacityMl / 1000).toFixed(3));
      item.maxContainedItemVolumeL = getHybridMaxItemVolumeL(kind, merged.capacityMl);
      item.maxContainedWeightKg = Number(Math.max(2.0, (merged.capacityMl / 1000) * 2.5).toFixed(2));
    }
    syncItemContainerProperties(item);
  }
  if (merged.isElectric) {
    item.category = 'electronics';
    item.usable = true;
  }
  if (merged.material === 'silver') {
    item.category = 'valuable';
  }
  return item;
}

export function createKitchenware(
  kind: KitchenwareKind,
  overrides?: Partial<KitchenwareAttributes>,
  options?: { weight?: number; category?: ItemCategory }
): InventoryItem {
  const item = createItem(kind, 1, undefined, true);
  if (options?.weight !== undefined) item.weight = options.weight;
  if (options?.category) item.category = options.category;
  applyKitchenwareAttributesToItem(item, overrides);
  return normalizeItemAttributes(item);
}

export const HARDWARE_COMPONENT_KIND_SET: Set<string> = new Set(HARDWARE_COMPONENT_KINDS);

export function isPhoneItemId(itemId: string): boolean {
  return itemId === 'phone' || itemId === 'smartphone' || itemId.startsWith('phone_') || Boolean(LEGACY_PHONE_PRESETS[itemId]);
}

export function isHardwareComponentItemId(itemId: string): boolean {
  return HARDWARE_COMPONENT_KIND_SET.has(itemId);
}

export function buildPhoneHardwareSlots(
  presetOrModelId: string = 'aura_pro',
  supportedSlots?: string[]
): Record<string, InventoryItem | null> {
  const slotDefs = getDefaultPhoneSlotSpecs(presetOrModelId);
  const slots: Record<string, InventoryItem | null> = {};
  const allowed = supportedSlots && supportedSlots.length > 0
    ? supportedSlots
    : PHONE_COMPONENT_SLOTS.map((s) => s.slot);
  for (const sKey of allowed) {
    slots[sKey] = null;
  }
  for (const spec of slotDefs) {
    if (!allowed.includes(spec.slot)) continue;
    slots[spec.slot] = createHardwareComponent(spec.itemId, spec.attributes);
  }
  return slots;
}

/**
 * Keeps a phone item strictly as chassis + real InventoryItems in `hardwareSlots` + runtime `phoneState`.
 * Migrates legacy `phoneAttributes.components` and strips redundant stored specs (`phoneSpecs`, `cpu`, `ram`, `storage`, `battery`).
 */
export function syncPhoneItemComputedProps(item: InventoryItem): InventoryItem {
  if (!item.phoneAttributes) return item;

  // Migrate legacy embedded components array from older saves into real hardwareSlots items
  const rawPa = item.phoneAttributes as unknown as Record<string, unknown>;
  const legacyComps = Array.isArray(rawPa.components) ? rawPa.components : undefined;
  ensurePhoneChassisAttributes(item.phoneAttributes);

  if (!item.hardwareSlots || typeof item.hardwareSlots !== 'object') {
    item.hardwareSlots = {};
    for (const sKey of item.phoneAttributes.componentSlots) {
      item.hardwareSlots[sKey] = null;
    }
    if (legacyComps && legacyComps.length > 0) {
      for (const lc of legacyComps as Array<{ slot?: string; itemId?: string; attributes?: Partial<HardwareComponentAttributes> }>) {
        if (!lc || !lc.slot || !lc.itemId || !HARDWARE_COMPONENT_KIND_SET.has(lc.itemId)) continue;
        item.hardwareSlots[lc.slot] = createHardwareComponent(lc.itemId as HardwareComponentKind, lc.attributes);
      }
    }
  } else {
    // Ensure every declared slot key exists and every occupied item is normalized
    for (const sKey of item.phoneAttributes.componentSlots) {
      if (!(sKey in item.hardwareSlots)) {
        item.hardwareSlots[sKey] = null;
      }
    }
    for (const [sKey, slotIt] of Object.entries(item.hardwareSlots)) {
      if (!slotIt) continue;
      if (HARDWARE_COMPONENT_KIND_SET.has(slotIt.itemId)) {
        if (!slotIt.hardwareAttributes) {
          slotIt.hardwareAttributes = getDefaultHardwareAttributes(slotIt.itemId as HardwareComponentKind);
        } else {
          syncHardwareComponentAttributes(slotIt.hardwareAttributes);
        }
        slotIt.weight = Number((slotIt.hardwareAttributes.weightGrams / 1000).toFixed(4));
        slotIt.volume = slotIt.hardwareAttributes.volumeL;
        slotIt.count = 1;
        slotIt.maxStack = 1;
      } else {
        item.hardwareSlots[sKey] = null;
      }
    }
  }

  // Migrate runtime-only fields from legacy phoneSpecs into phoneState
  const legacySpecs = item.phoneSpecs;
  if (!item.phoneState) {
    item.phoneState = {
      batteryLevelPct: legacySpecs?.batteryLevelPct ?? 88,
      isPoweredOn: legacySpecs?.isPoweredOn ?? true,
      flashlightOn: legacySpecs?.flashlightOn ?? false,
      wallpaperId: legacySpecs?.wallpaperId ?? 'wallpaper_flatbody',
      signalStrength: legacySpecs?.signalStrength ?? 4,
      airplaneMode: legacySpecs?.airplaneMode ?? false,
      wifiConnected: legacySpecs?.wifiConnected ?? true,
      bluetoothConnected: legacySpecs?.bluetoothConnected ?? true,
      notes: legacySpecs?.notes ?? [],
      unreadSmsCount: legacySpecs?.unreadSmsCount ?? 0,
      ramUsedGb: legacySpecs?.ramUsedGb,
      storageUsedGb: legacySpecs?.storageUsedGb
    };
  }

  // Strip ALL redundant stored hardware specs off the phone item
  delete item.phoneSpecs;
  delete item.cpu;
  delete item.ram;
  delete item.storage;
  delete item.battery;

  const pa = item.phoneAttributes;
  const totals = getPhoneTotalsFromSlots(pa, item.hardwareSlots);
  const installedCount = getInstalledSlotCount(item.hardwareSlots);
  const totalSlots = pa.componentSlots.length;
  const missingCount = pa.componentSlots.filter((s) => !item.hardwareSlots?.[s]).length;

  item.weight = Number((totals.totalWeightGrams / 1000).toFixed(3));
  item.volume = totals.totalVolumeL;
  item.descriptionRu = `${pa.brand} ${pa.modelName} (${pa.colorNameRu}). Корпус: ${pa.materialRu}. Слоты: ${installedCount}/${totalSlots}${missingCount > 0 ? ` (не хватает: ${missingCount})` : ''}.`;
  item.description = `${pa.brand} ${pa.modelName} (${pa.colorNameRu})`;
  return item;
}

export function applyPhoneAttributesToItem(
  item: InventoryItem,
  overrides?: Partial<PhoneAttributes>,
  presetOrModelId?: string,
  options?: { resetSlots?: boolean; customSlots?: Record<string, InventoryItem | null> }
): InventoryItem {
  const baseSeed = presetOrModelId || overrides?.modelId || item.phoneAttributes?.modelId || 'aura_pro';
  const hadLegacyComps = Boolean(
    item.phoneAttributes && Array.isArray((item.phoneAttributes as unknown as Record<string, unknown>).components)
  );
  const merged = buildPhoneAttributes(baseSeed, {
    ...(item.phoneAttributes || {}),
    ...(overrides || {})
  });
  ensurePhoneChassisAttributes(merged);
  item.itemId = 'phone';
  item.name = 'Phone';
  item.nameRu = 'Телефон';
  item.category = 'electronics';
  item.usable = true;
  item.maxStack = 1;
  item.phoneAttributes = merged;

  if (options?.customSlots) {
    item.hardwareSlots = { ...options.customSlots };
  } else if (options?.resetSlots || (!item.hardwareSlots && !hadLegacyComps)) {
    item.hardwareSlots = buildPhoneHardwareSlots(baseSeed, merged.componentSlots);
  }
  return syncPhoneItemComputedProps(item);
}

export function createPhone(
  presetOrModelId: string = 'aura_pro',
  overrides?: Partial<PhoneAttributes>,
  customSlots?: Record<string, InventoryItem | null>
): InventoryItem {
  const item = createItem('phone', 1, undefined, true);
  applyPhoneAttributesToItem(item, overrides, presetOrModelId, customSlots ? { customSlots } : undefined);
  return normalizeItemAttributes(item);
}

export function applyHardwareAttributesToItem(
  item: InventoryItem,
  overrides?: Partial<HardwareComponentAttributes>
): InventoryItem {
  const kind = (overrides?.kind || item.hardwareAttributes?.kind || (HARDWARE_COMPONENT_KIND_SET.has(item.itemId) ? item.itemId : 'hw_cpu')) as HardwareComponentKind;
  const base = getDefaultHardwareAttributes(kind);
  const colorHex = overrides?.colorHex || item.hardwareAttributes?.colorHex || base.colorHex;
  const merged: HardwareComponentAttributes = {
    ...base,
    ...(item.hardwareAttributes || {}),
    ...(overrides || {}),
    kind,
    colorHex,
    colorRgb: overrides?.colorRgb
      ? { ...overrides.colorRgb }
      : overrides?.colorHex
      ? hexToRgb(overrides.colorHex)
      : item.hardwareAttributes?.colorRgb
      ? { ...item.hardwareAttributes.colorRgb }
      : hexToRgb(colorHex),
    specs: {
      ...base.specs,
      ...(item.hardwareAttributes?.specs || {}),
      ...(overrides?.specs || {})
    },
    metrics: {
      ...(base.metrics || {}),
      ...(item.hardwareAttributes?.metrics || {}),
      ...(overrides?.metrics || {})
    },
    materials: overrides?.materials
      ? overrides.materials.map((m) => ({ ...m }))
      : item.hardwareAttributes?.materials
      ? item.hardwareAttributes.materials.map((m) => ({ ...m }))
      : base.materials
      ? base.materials.map((m) => ({ ...m }))
      : undefined
  };
  syncHardwareComponentAttributes(merged);
  item.itemId = kind;
  const catDef = ITEM_CATALOG[kind];
  if (catDef) {
    item.name = catDef.name;
    item.nameRu = catDef.nameRu;
  }
  item.hardwareAttributes = merged;
  item.weight = Number((merged.weightGrams / 1000).toFixed(4));
  item.volume = merged.volumeL;
  const condStr = merged.conditionPct !== undefined && merged.conditionPct < 100 ? ` · Состояние ${merged.conditionPct}%` : '';
  item.descriptionRu = `${merged.nameRu} (${merged.brand} ${merged.model}). ${merged.specsSummaryRu}${condStr}. Подключение: ${merged.connectorRu}.`;
  item.description = `${merged.brand} ${merged.model} — ${merged.specsSummaryRu}`;
  return item;
}

export function createHardwareComponent(
  kind: HardwareComponentKind,
  overrides?: Partial<HardwareComponentAttributes>
): InventoryItem {
  const item = createItem(kind, 1, undefined, true);
  applyHardwareAttributesToItem(item, { ...(overrides || {}), kind });
  return normalizeItemAttributes(item);
}

/**
 * Installs a real hardware component InventoryItem directly into a phone's storage slot (`hardwareSlots[slot]`).
 * Returns the removed previous component InventoryItem (if slot was occupied).
 */
export function installComponentInPhone(
  phoneItem: InventoryItem,
  componentItem: InventoryItem,
  explicitSlot?: string
): { ok: boolean; replacedItem?: InventoryItem; slot?: string; reasonRu?: string } {
  if (!phoneItem.phoneAttributes) {
    applyPhoneAttributesToItem(phoneItem);
  }
  syncPhoneItemComputedProps(phoneItem);
  const pa = phoneItem.phoneAttributes;
  if (!pa || !phoneItem.hardwareSlots) {
    return { ok: false, reasonRu: 'Не удалось прочитать слоты телефона' };
  }

  const kind = (componentItem.hardwareAttributes?.kind || componentItem.itemId) as HardwareComponentKind;
  if (!HARDWARE_COMPONENT_KIND_SET.has(kind)) {
    return { ok: false, reasonRu: 'Этот предмет не является комплектующим' };
  }
  const slotDef = explicitSlot
    ? PHONE_COMPONENT_SLOTS.find((s) => s.slot === explicitSlot)
    : getPhoneSlotForKind(kind);
  if (!slotDef || !slotDef.allowedKinds.includes(kind)) {
    return { ok: false, reasonRu: 'Деталь не подходит к этому слоту корпуса' };
  }

  const storedItem: InventoryItem = {
    ...componentItem,
    count: 1,
    maxStack: 1
  };
  applyHardwareAttributesToItem(storedItem, componentItem.hardwareAttributes ? { ...componentItem.hardwareAttributes, kind } : { kind });

  const prevItem = phoneItem.hardwareSlots[slotDef.slot] || undefined;
  phoneItem.hardwareSlots[slotDef.slot] = storedItem;

  if (!pa.componentSlots.includes(slotDef.slot)) {
    pa.componentSlots = [...pa.componentSlots, slotDef.slot];
  }
  syncPhoneItemComputedProps(phoneItem);
  return { ok: true, replacedItem: prevItem, slot: slotDef.slot };
}

/**
 * Removes the real hardware component InventoryItem from `phone.hardwareSlots[slot]` and returns it.
 */
export function removeComponentFromPhone(
  phoneItem: InventoryItem,
  slot: string
): { ok: boolean; removedItem?: InventoryItem; reasonRu?: string } {
  if (!phoneItem.hardwareSlots) {
    return { ok: false, reasonRu: 'У телефона нет слотов комплектующих' };
  }
  const removedItem = phoneItem.hardwareSlots[slot];
  if (!removedItem) {
    return { ok: false, reasonRu: 'Слот уже пуст' };
  }
  phoneItem.hardwareSlots[slot] = null;
  syncPhoneItemComputedProps(phoneItem);
  return { ok: true, removedItem };
}

export function resolveCanonicalSubstanceId(itemId: string): string {
  return LEGACY_SUBSTANCE_ID_ALIASES[itemId] || itemId;
}

export function getResolvedFluidContainerConfig(rawItemId: string): ItemFluidContainerConfig | null {
  const itemId = resolveCanonicalSubstanceId(rawItemId);
  const fromCatalog = ITEM_CATALOG[itemId]?.fluidContainer || ITEM_CATALOG[rawItemId]?.fluidContainer;
  const fromMap = fromCatalog || LEGACY_CONTAINER_MAP[itemId] || LEGACY_CONTAINER_MAP[rawItemId] || (
    CONTAINER_CONFIGS[itemId]
      ? {
          containerId: itemId,
          liquidId: CONTAINER_CONFIGS[itemId].defaultLiquidId || null,
          amountMl: CONTAINER_CONFIGS[itemId].defaultAmountMl || 0,
          attributes: undefined
        }
      : null
  );
  if (!fromMap) return null;
  if (!ITEM_CATALOG[fromMap.containerId] && !CONTAINER_CONFIGS[fromMap.containerId]) return null;
  return fromMap;
}

export {
  PRODUCE_SPECIES_SPECS,
  LEGACY_PRODUCE_PRESETS,
  LEGACY_BRANCH_PRESETS,
  applyProduceAttributesToItem,
  applyBranchAttributesToItem,
};

export function createProduceItem(
  speciesId: string,
  overrides?: Partial<ProduceAttributes>
): InventoryItem {
  const item = createItem(speciesId, 1, undefined, true);
  applyProduceAttributesToItem(item, overrides);
  return normalizeItemAttributes(item);
}

export function createPlantBranch(
  presetId?: string,
  overrides?: Partial<PlantBranchAttributes>
): InventoryItem {
  const item = createItem('plant_branch', 1, undefined, true);
  applyBranchAttributesToItem(item, overrides, presetId);
  return normalizeItemAttributes(item);
}

export function createItem(rawItemId: string, count: number = 1, initialPortions?: number, rawCatalogOnly?: boolean): InventoryItem {
  const legacyKw = LEGACY_KITCHENWARE_PRESETS[rawItemId];
  if (legacyKw) {
    const kwItem = createKitchenware(legacyKw.kind, legacyKw.attrs, {
      weight: legacyKw.weight,
      category: legacyKw.category
    });
    kwItem.count = Math.max(1, count);
    return kwItem;
  }

  if (LEGACY_PHONE_PRESETS[rawItemId]) {
    const phItem = createPhone(rawItemId);
    phItem.count = Math.max(1, count);
    return phItem;
  }

  if (rawItemId === 'bread_loaf') {
    const loafItem = createItem('dough', count, initialPortions, true);
    const loafAttrs = buildDefaultDoughAttributes({
      shape: 'loaf',
      cookState: 'baked',
      riseFactor: 1.38,
      ingredients: [
        { itemId: 'flour_wheat', nameRu: 'Мука пшеничная', grams: 245, role: 'flour', colorHex: '#f6eedb' },
        { itemId: 'water', nameRu: 'Вода', grams: 120, role: 'liquid', colorHex: '#f8fafc' },
        { itemId: 'sourdough', nameRu: 'Закваска', grams: 35, role: 'leavening', colorHex: '#efe6d0' },
        { itemId: 'oil_sunflower', nameRu: 'Подсолнечное масло', grams: 10, role: 'fat', colorHex: '#fde047' },
        { itemId: 'sugar', nameRu: 'Сахар', grams: 8, role: 'sugar', colorHex: '#ffffff' },
        { itemId: 'salt', nameRu: 'Соль', grams: 5, role: 'salt', colorHex: '#f8fafc' },
      ],
    });
    applyDoughAttributesToItem(loafItem, loafAttrs);
    return normalizeItemAttributes(loafItem);
  }

  const itemId = resolveCanonicalSubstanceId(rawItemId);
  // If this item is a packaged discrete item container (lukoshko with berries/mushrooms, egg carton, blister pack, tray, pouch, box),
  // instantiate the unified container holding the standalone inner items unless rawCatalogOnly is requested.
  if (!rawCatalogOnly && getResolvedPackagingConfig(itemId)) {
    return createPackagedItem(itemId, count);
  }

  // Unified Produce Legacy Presets (all cut/peeled/grated/diced/color/peel/core variants -> single species + produceAttributes)
  const legacyProduce = LEGACY_PRODUCE_PRESETS[rawItemId] || LEGACY_PRODUCE_PRESETS[itemId];
  if (legacyProduce) {
    const prodItem = createItem(legacyProduce.speciesId, count, initialPortions, true);
    applyProduceAttributesToItem(prodItem, legacyProduce.overrides);
    prodItem.originalCatalogId = rawItemId;
    return normalizeItemAttributes(prodItem);
  }

  // Unified Plant Branch Legacy Presets (bunches, clusters, vines, sprigs -> plant_branch + branchAttributes)
  const legacyBranchKey = LEGACY_BRANCH_PRESETS[rawItemId] ? rawItemId : (LEGACY_BRANCH_PRESETS[itemId] ? itemId : null);
  if (legacyBranchKey) {
    const brItem = createItem('plant_branch', count, undefined, true);
    applyBranchAttributesToItem(brItem, undefined, legacyBranchKey);
    brItem.originalCatalogId = rawItemId;
    return normalizeItemAttributes(brItem);
  }

  // Unified Cartridge & Magazine routing (supports both new 'cartridge'/'magazine' and legacy ammo_*/mag_* IDs)
  if (AMMO_SPECS[rawItemId] || AMMO_SPECS[itemId] || rawItemId === UNIFIED_CARTRIDGE_ITEM_ID || itemId === UNIFIED_CARTRIDGE_ITEM_ID) {
    const aId = AMMO_SPECS[rawItemId] ? rawItemId : (AMMO_SPECS[itemId] ? itemId : 'ammo_9x18_fmj');
    const cartItem = createCartridgeItem(aId, count);
    initItemThermalProperties(cartItem, 20.0);
    return normalizeItemAttributes(cartItem, ITEM_CATALOG[UNIFIED_CARTRIDGE_ITEM_ID]);
  }
  if (MAGAZINE_SPECS[rawItemId] || MAGAZINE_SPECS[itemId] || rawItemId === UNIFIED_MAGAZINE_ITEM_ID || itemId === UNIFIED_MAGAZINE_ITEM_ID) {
    const mId = MAGAZINE_SPECS[rawItemId] ? rawItemId : (MAGAZINE_SPECS[itemId] ? itemId : 'mag_pm_8');
    const magItem = createLoadedMagazineItem(mId, true);
    initItemThermalProperties(magItem, 20.0);
    return normalizeItemAttributes(magItem, ITEM_CATALOG[UNIFIED_MAGAZINE_ITEM_ID]);
  }

  const discreteAlias = LEGACY_DISCRETE_CONTAINER_ALIASES[itemId] || LEGACY_DISCRETE_CONTAINER_ALIASES[rawItemId];
  const legacyMap = getResolvedFluidContainerConfig(itemId);

  // Use the unified container's catalog definition when mapped via LEGACY_CONTAINER_MAP or LEGACY_DISCRETE_CONTAINER_ALIASES
  const effectiveContainerId = discreteAlias ? discreteAlias.baseId : (legacyMap ? legacyMap.containerId : itemId);
  const originalDef = ITEM_CATALOG[itemId];
  const def = ITEM_CATALOG[effectiveContainerId] || originalDef || ITEM_CATALOG.bottle_plastic_500;
  itemCounter++;
  const maxPortions = def.biteCount || 1;
  const portions = initialPortions !== undefined ? initialPortions : maxPortions;
  const stats = def.clothingStats || CLOTHING_STATS[def.itemId];
  const isContainer = !!def.isContainer || (!!stats && !!stats.pocketCapacityL && stats.pocketCapacityL > 0);
  const containerCap = def.containerCapacityL || stats?.pocketCapacityL;
  const maxContainedVol = def.maxContainedItemVolumeL || stats?.maxPocketItemVolumeL;
  const maxContainedWt = def.maxContainedWeightKg || stats?.maxPocketWeightKg;

  // Approximate realistic volume (L) if not explicitly set
  let baseVolume = def.volume;
  if (baseVolume === undefined) {
    if (def.category === 'valuable' && (itemId.startsWith('cash') || itemId.startsWith('coin'))) {
      baseVolume = 0.001;
    } else if (def.category === 'electronics') {
      baseVolume = 0.18;
    } else if (def.category === 'drink') {
      baseVolume = Math.max(0.25, (def.weight || 0.35));
    } else if (def.category === 'food') {
      baseVolume = Math.max(0.15, (def.weight || 0.25) * 1.2);
    } else if (def.category === 'med') {
      baseVolume = itemId === 'medkit' ? 3.0 : 0.15;
    } else if (def.category === 'clothing') {
      baseVolume = itemId === 'backpack' ? 2.5 : Math.max(0.5, (def.weight || 0.4) * 2.0);
    } else {
      baseVolume = Math.max(0.05, (def.weight || 0.2) * 1.2);
    }
  }

  const isPhone = def.itemId === 'phone' || def.itemId.startsWith('phone_') || def.itemId === 'smartphone';
  const phoneAttributes = isPhone
    ? (def.phoneAttributes ? buildPhoneAttributes(def.phoneAttributes.modelId, def.phoneAttributes) : buildPhoneAttributes(def.itemId))
    : undefined;
  const hardwareSlots = isPhone && phoneAttributes
    ? buildPhoneHardwareSlots(def.phoneAttributes?.modelId || def.itemId, phoneAttributes.componentSlots)
    : undefined;
  const phoneState = isPhone
    ? {
        batteryLevelPct: 88,
        isPoweredOn: true,
        flashlightOn: false,
        wallpaperId: 'wallpaper_flatbody',
        signalStrength: 4,
        airplaneMode: false,
        wifiConnected: true,
        bluetoothConnected: true,
        notes: [],
        unreadSmsCount: 0
      }
    : undefined;
  const hardwareAttributes = HARDWARE_COMPONENT_KIND_SET.has(def.itemId)
    ? getDefaultHardwareAttributes(def.itemId as HardwareComponentKind)
    : undefined;

  let fluidStorage: FluidContainerState | undefined;
  // If item is a physical item container (bag, sack, box, basket, medkit) and not a pre-filled fluid/bulk package, don't attach fluidStorage
  if (legacyMap && (!isContainer || (legacyMap.liquidId && legacyMap.amountMl > 0))) {
    const cfg = getContainerConfig(legacyMap.containerId);
    if (cfg) {
      fluidStorage = {
        liquidId: legacyMap.liquidId,
        currentMl: legacyMap.amountMl,
        maxMl: cfg.maxMl,
        emptyWeightKg: cfg.emptyWeightKg,
        baseItemNameRu: cfg.nameRu || def.nameRu,
        baseItemNameEn: cfg.name || def.name,
        attributes: legacyMap.attributes ? { ...legacyMap.attributes } : undefined
      };
    }
  }

  // Keep sandbag itemId as 'sandbag' so sand pouring mechanics work directly
  const resolvedItemId = itemId === 'sandbag' ? 'sandbag' : (ITEM_CATALOG[effectiveContainerId] ? effectiveContainerId : (ITEM_CATALOG[itemId] ? def.itemId : itemId));

  // Also attach unified hybrid fluidStorage to all containers / cookware / packages registered in CONTAINER_CONFIGS
  if (!fluidStorage && resolvedItemId !== 'fork') {
    const directCfg = getContainerConfig(resolvedItemId);
    if (directCfg) {
      fluidStorage = {
        liquidId: directCfg.defaultLiquidId ?? null,
        currentMl: directCfg.defaultAmountMl ?? 0,
        maxMl: directCfg.maxMl,
        emptyWeightKg: directCfg.emptyWeightKg,
        baseItemNameRu: directCfg.nameRu || def.nameRu,
        baseItemNameEn: directCfg.name || def.name,
        attributes: (discreteAlias?.isOpen || legacyMap?.isOpen) ? { isOpened: true } : undefined
      };
    }
  }

  const isHybridVessel = Boolean(fluidStorage && canContainerHoldHybridContents(resolvedItemId));
  const finalIsContainer = isHybridVessel ? true : (fluidStorage && legacyMap?.liquidId ? false : isContainer);
  const finalContainerCapL = isHybridVessel && fluidStorage
    ? Number((fluidStorage.maxMl / 1000).toFixed(3))
    : containerCap;
  const finalMaxContainedVol = isHybridVessel && fluidStorage
    ? getHybridMaxItemVolumeL(resolvedItemId, fluidStorage.maxMl)
    : maxContainedVol;
  const finalMaxContainedWt = isHybridVessel && fluidStorage
    ? Number(Math.max(2.0, (fluidStorage.maxMl / 1000) * 2.5).toFixed(2))
    : maxContainedWt;

  const createdItem: InventoryItem = {
    id: `item_${itemId}_${Date.now()}_${itemCounter}`,
    itemId: resolvedItemId,
    originalCatalogId: itemId !== resolvedItemId ? itemId : undefined,
    name: ITEM_CATALOG[resolvedItemId] ? ITEM_CATALOG[resolvedItemId].name : def.name,
    nameRu: ITEM_CATALOG[resolvedItemId] ? ITEM_CATALOG[resolvedItemId].nameRu : def.nameRu,
    category: fluidStorage?.attributes?.medicalEffectId ? 'med' : (originalDef?.category || def.category),
    count: Math.max(1, count),
    maxStack: fluidStorage ? 1 : (def.maxStack || 1),
    icon: def.icon,
    description: originalDef?.description || def.description,
    descriptionRu: originalDef?.descriptionRu || def.descriptionRu,
    effects: { ...(originalDef?.effects || def.effects) },
    weight: def.weight,
    volume: baseVolume,
    clothingStats: stats,
    usable: def.singleUseContainer ? true : (fluidStorage ? true : (finalIsContainer ? false : def.usable)),
    portions: fluidStorage ? undefined : portions,
    maxPortions: fluidStorage ? undefined : maxPortions,
    isContainer: finalIsContainer,
    singleUseContainer: discreteAlias?.isOpen ? false : def.singleUseContainer,
    isOpen: Boolean(discreteAlias?.isOpen || legacyMap?.isOpen || fluidStorage?.attributes?.isOpened),
    tornItemId: def.tornItemId,
    isTransparentPackaging: def.isTransparentPackaging,
    labelColor: discreteAlias?.labelColor || originalDef?.labelColor || def.labelColor,
    containerVisuals: originalDef?.containerVisuals || def.containerVisuals,
    containerTintColor: originalDef?.containerTintColor || def.containerTintColor,
    materialFinish: originalDef?.materialFinish || def.materialFinish,
    closureType: originalDef?.closureType || def.closureType,
    capColor: originalDef?.capColor || def.capColor,
    labelAccentColor: originalDef?.labelAccentColor || def.labelAccentColor,
    labelPaperColor: originalDef?.labelPaperColor || def.labelPaperColor,
    labelText: originalDef?.labelText || def.labelText,
    packagingSize: originalDef?.packagingSize || def.packagingSize,
    packagingShape: originalDef?.packagingShape || def.packagingShape,
    packagingShapeNameRu:
      originalDef?.packagingShapeNameRu ||
      def.packagingShapeNameRu ||
      (def.packagingShape
        ? def.itemId.startsWith('chocolate_pack')
          ? getChocolatePackagingShapeNameRu(def.packagingShape as ChocolatePackagingShape)
          : getCandyPackagingShapeNameRu(def.packagingShape as CandyPackagingShape)
        : undefined),
    contents: finalIsContainer ? [] : undefined,
    containerCapacityL: finalContainerCapL,
    maxContainedItemVolumeL: finalMaxContainedVol,
    maxContainedWeightKg: finalMaxContainedWt,
    allowedItemCategories: def.allowedItemCategories,
    fluidStorage,
    batteryCharge: def.itemId === 'car_battery'? 100 : undefined,
    fluidLiters: fluidStorage?.liquidId === 'antifreeze' ? 5.0 : fluidStorage?.liquidId === 'motor_oil' ? 4.0 : undefined,
    maxFluidLiters: fluidStorage?.liquidId === 'antifreeze' ? 5.0 : fluidStorage?.liquidId === 'motor_oil' ? 4.0 : undefined,
    fluidType: fluidStorage?.liquidId === 'antifreeze' ? 'coolant' : fluidStorage?.liquidId === 'motor_oil' ? 'oil' : undefined,
    phoneAttributes,
    hardwareSlots,
    phoneState,
    hardwareAttributes,
    gummyAttributes: (originalDef?.gummyAttributes || def.gummyAttributes)
      ? {
          ...(originalDef?.gummyAttributes || def.gummyAttributes)!,
          ingredients: [...((originalDef?.gummyAttributes || def.gummyAttributes)!.ingredients || [])]
        }
      : undefined,
    pelmenAttributes: (originalDef?.pelmenAttributes || def.pelmenAttributes)
      ? {
          ...(originalDef?.pelmenAttributes || def.pelmenAttributes)!,
          ingredients: [...((originalDef?.pelmenAttributes || def.pelmenAttributes)!.ingredients || [])]
        }
      : undefined,
    chocolateAttributes: (originalDef?.chocolateAttributes || def.chocolateAttributes)
      ? {
          ...(originalDef?.chocolateAttributes || def.chocolateAttributes)!,
          ingredients: [...((originalDef?.chocolateAttributes || def.chocolateAttributes)!.ingredients || [])]
        }
      : undefined,
    kitchenwareAttributes: (originalDef?.kitchenwareAttributes || def.kitchenwareAttributes)
      ? { ...(originalDef?.kitchenwareAttributes || def.kitchenwareAttributes)! }
      : undefined,
    fullnessPerBite: def.fullnessPerBite,
    nutrients:
      resolvedItemId === 'gummy_candy'
        ? {
            calories: GUMMY_SHAPE_SPECS[DEFAULT_GUMMY_ATTRIBUTES.shape].calories,
            proteins: GUMMY_SHAPE_SPECS[DEFAULT_GUMMY_ATTRIBUTES.shape].proteins,
            fats: 0,
            carbs: GUMMY_SHAPE_SPECS[DEFAULT_GUMMY_ATTRIBUTES.shape].carbs,
            sugars: GUMMY_SHAPE_SPECS[DEFAULT_GUMMY_ATTRIBUTES.shape].sugars
          }
        : resolvedItemId === 'pelmen'
        ? {
            calories: PELMEN_SIZE_SPECS[DEFAULT_PELMEN_ATTRIBUTES.size].calories,
            proteins: PELMEN_SIZE_SPECS[DEFAULT_PELMEN_ATTRIBUTES.size].proteins,
            fats: PELMEN_SIZE_SPECS[DEFAULT_PELMEN_ATTRIBUTES.size].fats,
            carbs: PELMEN_SIZE_SPECS[DEFAULT_PELMEN_ATTRIBUTES.size].carbs,
            sugars: 0.2
          }
        : resolvedItemId === 'chocolate'
        ? {
            calories: CHOCOLATE_SIZE_SPECS[DEFAULT_CHOCOLATE_ATTRIBUTES.size].calories,
            proteins: CHOCOLATE_SIZE_SPECS[DEFAULT_CHOCOLATE_ATTRIBUTES.size].proteins,
            fats: CHOCOLATE_SIZE_SPECS[DEFAULT_CHOCOLATE_ATTRIBUTES.size].fats,
            carbs: CHOCOLATE_SIZE_SPECS[DEFAULT_CHOCOLATE_ATTRIBUTES.size].carbs,
            sugars: CHOCOLATE_SIZE_SPECS[DEFAULT_CHOCOLATE_ATTRIBUTES.size].sugars
          }
        : undefined
  };

  if (discreteAlias?.isOpen) {
    syncPackageContainerState(createdItem);
  }
  if (createdItem.fluidStorage) {
    syncItemContainerProperties(createdItem);
  }

  // Initialize thermal properties & surface temperature
  const tempSource = originalDef || def;
  if (tempSource.temperature !== undefined) {
    createdItem.temperature = tempSource.temperature;
  }
  if (tempSource.heatLossRate !== undefined) {
    createdItem.heatLossRate = tempSource.heatLossRate;
  }
  if (tempSource.heatRetention !== undefined) {
    createdItem.heatRetention = tempSource.heatRetention;
  }
  if (tempSource.surfaceTemperature !== undefined) {
    createdItem.surfaceTemperature = tempSource.surfaceTemperature;
  }
  if (isProduceSpeciesId(resolvedItemId) && !createdItem.produceAttributes) {
    applyProduceAttributesToItem(createdItem);
  } else if (resolvedItemId === 'plant_branch' && !createdItem.branchAttributes) {
    applyBranchAttributesToItem(createdItem);
  } else if (isMeatOrFishItemId(resolvedItemId) && !createdItem.meatAttributes) {
    applyMeatAttributesToItem(createdItem);
  } else if (resolvedItemId === 'dough') {
    applyDoughAttributesToItem(
      createdItem,
      buildDefaultDoughAttributes(createdItem.doughAttributes || originalDef?.doughAttributes || def.doughAttributes)
    );
  } else if (resolvedItemId === 'rolling_pin') {
    applyRollingPinAttributesToItem(
      createdItem,
      createdItem.rollingPinAttributes || originalDef?.rollingPinAttributes || def.rollingPinAttributes
    );
  } else if (isWeaponItemId(resolvedItemId)) {
    createdItem.weaponState = buildInitialWeaponState(resolvedItemId, true);
    recalculateWeaponWeight(createdItem);
  } else if (isMagazineItemId(resolvedItemId)) {
    const mId = getMagazineTypeId(createdItem) || 'mag_pm_8';
    createdItem.itemId = UNIFIED_MAGAZINE_ITEM_ID;
    createdItem.magazineState = buildInitialMagazineState(mId, true);
    recalculateMagazineWeight(createdItem);
  } else if (isAmmoItemId(resolvedItemId)) {
    const aId = getCartridgeAmmoTypeId(createdItem) || 'ammo_9x18_fmj';
    const aSpec = AMMO_SPECS[aId];
    createdItem.itemId = UNIFIED_CARTRIDGE_ITEM_ID;
    createdItem.cartridgeAttributes = buildCartridgeAttributes(aId);
    if (aSpec) {
      createdItem.weight = aSpec.unitWeightKg;
      createdItem.maxStack = aSpec.maxStack;
    }
  }

  initItemThermalProperties(createdItem, 20.0);

  return normalizeItemAttributes(createdItem, originalDef || def);
}

function inferPackageShapeLabelRu(item: InventoryItem): string | undefined {
  if (item.packagingShapeNameRu) return item.packagingShapeNameRu;
  if (item.packagingShape) {
    if (item.itemId.startsWith('chocolate_pack')) {
      return getChocolatePackagingShapeNameRu(item.packagingShape as ChocolatePackagingShape);
    }
    if (PACKAGING_SHAPE_NAMES_RU[item.packagingShape]) {
      return PACKAGING_SHAPE_NAMES_RU[item.packagingShape];
    }
    return getCandyPackagingShapeNameRu(item.packagingShape as CandyPackagingShape);
  }
  if (item.containerVisuals?.shapeNameRu) return item.containerVisuals.shapeNameRu;
  if (item.itemId === 'pelmeni_pack_box') return 'Картонная пачка с окошком';
  if (item.itemId.startsWith('pelmeni_pack')) return 'Пакет со скрепкой-клипсой';
  if (item.itemId.startsWith('chocolate_pack')) return 'Шоколадная упаковка';
  if (item.itemId.startsWith('candy_pouch')) return 'Пластиковый пакет';
  if (item.itemId.startsWith('paper_packaging')) return 'Пергамент-брикет';
  if (item.itemId === 'tray_sealed_food' || item.itemId === 'tray_plastic_sealed') return 'Пищевой лоток под плёнкой';
  if (item.itemId.startsWith('vacuum_pack_')) return 'Вакуумный пакет';
  if (item.itemId === 'pouch_sealed_snack') return 'Дой-пак с зип-локом';
  return undefined;
}

function inferPackageMaterialRu(item: InventoryItem): string | undefined {
  if (item.containerVisuals?.materialNameRu) return item.containerVisuals.materialNameRu;
  if (item.materialFinish && PACKAGING_MATERIAL_FINISH_NAMES_RU[item.materialFinish]) {
    return PACKAGING_MATERIAL_FINISH_NAMES_RU[item.materialFinish];
  }
  if (item.itemId === 'chocolate_pack_foil') return 'Тиснёная фольга и бумага';
  if (item.itemId === 'chocolate_pack_mini') return 'Металлизированная фольга и бумажная манжета';
  if (item.itemId === 'chocolate_pack_bar' || item.itemId === 'chocolate_pack_square') return 'Пищевой барьерный полимер BOPP';
  if (item.itemId === 'chocolate_pack_prism') return 'Картон и золочёная фольга';
  if (item.itemId === 'chocolate_pack_king') return 'Плотный крафт-картон и фольга';
  if (item.itemId === 'chocolate_pack_box') return 'Дизайнерский картон с золотым коррексом';
  if (item.itemId === 'tea_pack_tin_caddy' || item.itemId === 'coffee_pack_tin_can') return 'Пищевая жесть с герметичной крышкой';
  if (item.itemId === 'coffee_pack_jar_glass') return 'Толстое стекло с винтовой крышкой';
  if (item.itemId === 'tea_pack_foil_pouch' || item.itemId === 'coffee_pack_valve_bag') return 'Барьерная фольгированная плёнка';
  if (
    item.itemId === 'tea_pack_flat_box' ||
    item.itemId === 'tea_pack_tall_box' ||
    item.itemId === 'tea_pack_pyramid_box' ||
    item.itemId === 'coffee_pack_drip_box' ||
    item.itemId === 'coffee_pack_capsule_sleeve' ||
    item.itemId === 'coffee_pack_stick_box'
  ) return 'Плотный пищевой картон';
  if (item.itemId === 'pelmeni_pack_box' || item.itemId === 'egg_carton_10') return 'Картон';
  if (item.itemId.startsWith('paper_packaging')) return 'Вощёный пергамент';
  if (
    item.itemId.startsWith('candy_pouch') ||
    item.itemId.startsWith('pelmeni_pack') ||
    item.itemId === 'tray_sealed_food' ||
    item.itemId.startsWith('vacuum_pack_') ||
    item.itemId === 'pouch_sealed_snack' ||
    item.itemId === 'blister_pack_10'
  ) {
    return 'Пищевой полимер';
  }
  return undefined;
}

/**
 * Приводит атрибуты ЛЮБОГО предмета (еда, жидкость, сыпучее, мармелад, пельмень,
 * блюдо, полуфабрикат, упаковка, инструмент, медикамент) к единому JSON-стандарту UnifiedAttributes.
 */
export function normalizeItemAttributes(item: InventoryItem, def?: ItemDefinition): InventoryItem {
  // Seamless migration of legacy kitchenware items from older saves into unified base items
  const legacyKwPreset = LEGACY_KITCHENWARE_PRESETS[item.itemId];
  if (legacyKwPreset) {
    item.itemId = legacyKwPreset.kind;
    const baseDef = ITEM_CATALOG[legacyKwPreset.kind];
    if (baseDef) {
      item.name = baseDef.name;
      item.nameRu = baseDef.nameRu;
    }
    if (!item.kitchenwareAttributes) {
      applyKitchenwareAttributesToItem(item, legacyKwPreset.attrs);
    }
  } else if (KITCHENWARE_KINDS.has(item.itemId) && !item.kitchenwareAttributes) {
    item.kitchenwareAttributes = getDefaultKitchenwareAttributes(item.itemId as KitchenwareKind);
  }

  // Seamless migration of legacy phone items from older saves into unified 'phone' chassis + hardwareSlots
  if (LEGACY_PHONE_PRESETS[item.itemId]) {
    const legacyPhoneId = item.itemId;
    item.itemId = 'phone';
    item.name = 'Phone';
    item.nameRu = 'Телефон';
    if (!item.phoneAttributes) {
      applyPhoneAttributesToItem(item, undefined, legacyPhoneId);
    } else {
      syncPhoneItemComputedProps(item);
    }
  } else if (item.itemId === 'phone') {
    if (!item.phoneAttributes) {
      applyPhoneAttributesToItem(item, undefined, item.phoneSpecs?.modelId || 'aura_pro');
    } else {
      syncPhoneItemComputedProps(item);
    }
  } else if (HARDWARE_COMPONENT_KIND_SET.has(item.itemId)) {
    if (!item.hardwareAttributes) {
      item.hardwareAttributes = getDefaultHardwareAttributes(item.itemId as HardwareComponentKind);
    } else {
      syncHardwareComponentAttributes(item.hardwareAttributes);
    }
  }

  // Seamless migration of legacy produce items & bunches from older saves into unified species / plant_branch
  const legacyProdPreset = LEGACY_PRODUCE_PRESETS[item.itemId];
  if (legacyProdPreset) {
    item.originalCatalogId = item.originalCatalogId || item.itemId;
    item.itemId = legacyProdPreset.speciesId;
    applyProduceAttributesToItem(item, legacyProdPreset.overrides);
  } else if (LEGACY_BRANCH_PRESETS[item.itemId]) {
    const legacyBrId = item.itemId;
    item.originalCatalogId = item.originalCatalogId || legacyBrId;
    item.itemId = 'plant_branch';
    if (!item.branchAttributes) {
      applyBranchAttributesToItem(item, undefined, legacyBrId);
    }
  } else if (isProduceSpeciesId(item.itemId) && !item.produceAttributes) {
    applyProduceAttributesToItem(item);
  } else if (item.itemId === 'plant_branch' && !item.branchAttributes) {
    applyBranchAttributesToItem(item);
  } else if (isMeatOrFishItemId(item.itemId) && !item.meatAttributes) {
    applyMeatAttributesToItem(item);
  } else if (item.itemId === 'dough' && !item.doughAttributes) {
    applyDoughAttributesToItem(item, buildDefaultDoughAttributes());
  } else if (item.itemId === 'rolling_pin' && !item.rollingPinAttributes) {
    applyRollingPinAttributesToItem(item);
  }

  // Seamless migration of legacy ammo_* and mag_* items into unified 'cartridge' & 'magazine'
  if (AMMO_SPECS[item.itemId] || item.itemId === UNIFIED_CARTRIDGE_ITEM_ID) {
    const ammoTypeId = getCartridgeAmmoTypeId(item) || 'ammo_9x18_fmj';
    const aSpec = AMMO_SPECS[ammoTypeId] || AMMO_SPECS.ammo_9x18_fmj;
    if (item.itemId !== UNIFIED_CARTRIDGE_ITEM_ID) {
      item.originalCatalogId = item.originalCatalogId || item.itemId;
      item.itemId = UNIFIED_CARTRIDGE_ITEM_ID;
    }
    item.category = 'ammo';
    item.usable = true;
    item.maxStack = aSpec.maxStack;
    item.weight = aSpec.unitWeightKg; // Strictly unit weight
    item.volume = Number(Math.max(0.002, aSpec.unitWeightKg * 0.65).toFixed(4));
    item.name = `Cartridge (${aSpec.name})`;
    item.nameRu = `Патрон · ${aSpec.shortLabelRu}`;
    item.descriptionRu = aSpec.descriptionRu;
    item.cartridgeAttributes = buildCartridgeAttributes(aSpec.id);
  } else if (MAGAZINE_SPECS[item.itemId] || item.itemId === UNIFIED_MAGAZINE_ITEM_ID) {
    const magTypeId = getMagazineTypeId(item) || 'mag_pm_8';
    const mSpec = MAGAZINE_SPECS[magTypeId] || MAGAZINE_SPECS.mag_pm_8;
    if (item.itemId !== UNIFIED_MAGAZINE_ITEM_ID) {
      item.originalCatalogId = item.originalCatalogId || item.itemId;
      item.itemId = UNIFIED_MAGAZINE_ITEM_ID;
    }
    item.category = 'ammo';
    item.usable = true;
    item.maxStack = 1;
    item.volume = mSpec.volumeL;
    if (!item.magazineState) {
      item.magazineState = buildInitialMagazineState(mSpec.id, false);
    } else {
      item.magazineState.magTypeId = mSpec.id;
    }
    recalculateMagazineWeight(item);
  }

  if (item.weaponState?.insertedMag) {
    normalizeItemAttributes(item.weaponState.insertedMag);
  }

  if (item.originalCatalogId && LEGACY_SUBSTANCE_ID_ALIASES[item.originalCatalogId]) {
    item.originalCatalogId = LEGACY_SUBSTANCE_ID_ALIASES[item.originalCatalogId];
  }
  if (item.fluidStorage?.attributes?.medicalEffectId === 'panthenol_spray') {
    item.fluidStorage.attributes.medicalEffectId = 'panthenol';
  }
  if (item.fluidStorage) {
    syncItemContainerProperties(item);
  }

  const canonicalOrigId = item.originalCatalogId ? resolveCanonicalSubstanceId(item.originalCatalogId) : undefined;
  const canonicalItemId = resolveCanonicalSubstanceId(item.itemId);
  const catalogDef =
    def ||
    (canonicalOrigId ? ITEM_CATALOG[canonicalOrigId] : undefined) ||
    ITEM_CATALOG[canonicalItemId] ||
    ITEM_CATALOG[item.itemId];
  const prevAttrs: UnifiedAttributes = {
    ...(item.fluidStorage?.attributes || {}),
    ...(item.attributes || {})
  };
  const defAttrs: UnifiedAttributes = catalogDef?.attributes ? { ...catalogDef.attributes } : {};
  const visuals: UnifiedVisualAttributes = {
    ...(defAttrs.visuals || {}),
    ...(prevAttrs.visuals || {})
  };

  // Migrate legacy sourceIngredients -> ingredients everywhere
  const prevIng = prevAttrs.ingredients ?? prevAttrs.sourceIngredients;
  const defIng = defAttrs.ingredients ?? defAttrs.sourceIngredients;
  let resolvedIngredients: string | string[] | undefined = prevIng ?? defIng;

  let varietyRu = prevAttrs.varietyRu || defAttrs.varietyRu;
  let preparationMethod = prevAttrs.preparationMethod || defAttrs.preparationMethod;
  let purpose = prevAttrs.purpose || defAttrs.purpose;
  let state = prevAttrs.state || defAttrs.state;
  let stateNameRu = prevAttrs.stateNameRu || defAttrs.stateNameRu;
  let flavorRu = prevAttrs.flavorRu || defAttrs.flavorRu;
  let size = prevAttrs.size || defAttrs.size;
  let sizeNameRu = prevAttrs.sizeNameRu || defAttrs.sizeNameRu;
  let dishType = prevAttrs.dishType || defAttrs.dishType;
  let tasteNotes = prevAttrs.tasteNotes || defAttrs.tasteNotes;
  let cookingAttributes = prevAttrs.cookingAttributes || defAttrs.cookingAttributes;

  // Optional gummy / pelmen / chocolate extensions
  let doughColor = prevAttrs.doughColor || defAttrs.doughColor;
  let doughNameRu = prevAttrs.doughNameRu || defAttrs.doughNameRu;
  let doughThicknessMm = prevAttrs.doughThicknessMm ?? defAttrs.doughThicknessMm;
  let fillingRu = prevAttrs.fillingRu || defAttrs.fillingRu;
  let fillingColor = prevAttrs.fillingColor || defAttrs.fillingColor;
  let fillingRatioPercent = prevAttrs.fillingRatioPercent ?? defAttrs.fillingRatioPercent;
  let sourDust = prevAttrs.sourDust ?? defAttrs.sourDust;
  let flourDusting = prevAttrs.flourDusting ?? defAttrs.flourDusting;
  let butterGlaze = prevAttrs.butterGlaze ?? defAttrs.butterGlaze;
  let outerMaterialRu = prevAttrs.outerMaterialRu || defAttrs.outerMaterialRu;
  let outerColor = prevAttrs.outerColor || defAttrs.outerColor;
  let outerColorNameRu = prevAttrs.outerColorNameRu || defAttrs.outerColorNameRu;
  let innerMaterialRu = prevAttrs.innerMaterialRu || defAttrs.innerMaterialRu;
  let innerColor = prevAttrs.innerColor || defAttrs.innerColor;
  let innerColorNameRu = prevAttrs.innerColorNameRu || defAttrs.innerColorNameRu;
  let cocoaPercent = prevAttrs.cocoaPercent ?? defAttrs.cocoaPercent;
  let hasFilling = prevAttrs.hasFilling ?? defAttrs.hasFilling;

  // Packaging finish, closure, cap, shape, tint, and label attributes (inheriting catalog defaults if missing on saved items)
  if (!item.packagingSize && catalogDef?.packagingSize) item.packagingSize = catalogDef.packagingSize;
  if (!item.packagingShape && catalogDef?.packagingShape) item.packagingShape = catalogDef.packagingShape;
  if (!item.packagingShapeNameRu && catalogDef?.packagingShapeNameRu) item.packagingShapeNameRu = catalogDef.packagingShapeNameRu;
  if (!item.containerTintColor && catalogDef?.containerTintColor) item.containerTintColor = catalogDef.containerTintColor;
  if (!item.labelColor && catalogDef?.labelColor) item.labelColor = catalogDef.labelColor;

  let materialFinish = item.materialFinish || prevAttrs.materialFinish || defAttrs.materialFinish || catalogDef?.materialFinish;
  let closureType = item.closureType || prevAttrs.closureType || defAttrs.closureType || catalogDef?.closureType;
  let capColor = item.capColor || prevAttrs.capColor || defAttrs.capColor || catalogDef?.capColor;
  let labelAccentColor = item.labelAccentColor || prevAttrs.labelAccentColor || defAttrs.labelAccentColor || catalogDef?.labelAccentColor;
  let labelPaperColor = item.labelPaperColor || prevAttrs.labelPaperColor || defAttrs.labelPaperColor || catalogDef?.labelPaperColor;
  let labelText =
    item.labelText !== undefined
      ? item.labelText
      : (prevAttrs.labelText ?? defAttrs.labelText ?? catalogDef?.labelText);

  if (materialFinish && !item.materialFinish) item.materialFinish = materialFinish;
  if (closureType && !item.closureType) item.closureType = closureType;
  if (capColor && !item.capColor) item.capColor = capColor;
  if (labelAccentColor && !item.labelAccentColor) item.labelAccentColor = labelAccentColor;
  if (labelPaperColor && !item.labelPaperColor) item.labelPaperColor = labelPaperColor;
  if (labelText !== undefined && item.labelText === undefined) item.labelText = labelText;

  if (materialFinish) {
    visuals.materialFinish = materialFinish;
    visuals.materialFinishNameRu = PACKAGING_MATERIAL_FINISH_NAMES_RU[materialFinish] || materialFinish;
    visuals.materialNameRu = PACKAGING_MATERIAL_FINISH_NAMES_RU[materialFinish] || materialFinish;
  }
  if (closureType) {
    visuals.closureType = closureType;
    visuals.closureNameRu = PACKAGING_CLOSURE_NAMES_RU[closureType] || closureType;
  }
  if (capColor) {
    visuals.capColor = capColor;
    visuals.capColorNameRu = describeHexColorRu(capColor);
  }
  if (labelAccentColor) visuals.labelAccentColor = labelAccentColor;
  if (labelPaperColor) visuals.labelPaperColor = labelPaperColor;
  if (labelText !== undefined) visuals.labelText = labelText;
  if (item.containerTintColor) visuals.tintColor = item.containerTintColor;
  if (item.labelColor) visuals.labelColor = item.labelColor;
  const hasOrganicItemShape = Boolean(
    item.produceAttributes ||
      item.meatAttributes ||
      item.gummyAttributes ||
      item.chocolateAttributes ||
      item.pelmenAttributes ||
      item.doughAttributes
  );
  if (!hasOrganicItemShape) {
    if (item.packagingShape) visuals.shape = item.packagingShape;
    if (item.packagingShapeNameRu) visuals.shapeNameRu = item.packagingShapeNameRu;
    if (item.packagingSize) {
      size = item.packagingSize;
      sizeNameRu = PACKAGING_SIZE_NAMES_RU[item.packagingSize] || item.packagingSize;
      visuals.size = item.packagingSize;
      visuals.sizeNameRu = sizeNameRu;
    }
  }

  // 1. Gummy candy mapping
  if (item.gummyAttributes) {
    const g = item.gummyAttributes;
    varietyRu = varietyRu || `Мармелад «${g.shapeNameRu}»`;
    flavorRu = flavorRu || g.flavorRu;
    sourDust = sourDust ?? g.sourDust;
    resolvedIngredients = resolvedIngredients || [...(g.ingredients || [])];
    preparationMethod = preparationMethod || (g.sourDust
      ? 'Отливка желейной массы в формы и обсыпка кислой сахарной пудрой'
      : 'Отливка желейной массы на основе желатина и фруктового сока в формы');
    purpose = purpose || 'Сладость к чаю или быстрый источник энергии и глюкозы';
    state = state || 'ready';
    stateNameRu = stateNameRu || 'Готовый к употреблению';
    visuals.shape = visuals.shape || g.shape;
    visuals.shapeNameRu = visuals.shapeNameRu || g.shapeNameRu;
    visuals.color = visuals.color || g.color;
    visuals.colorNameRu = visuals.colorNameRu || g.colorNameRu;
  }

  // 2. Pelmen mapping
  if (item.pelmenAttributes) {
    const p = item.pelmenAttributes;
    varietyRu = varietyRu || `Пельмень (${p.shapeNameRu})`;
    resolvedIngredients = resolvedIngredients || [...(p.ingredients || [])];
    preparationMethod = preparationMethod || p.moldingMethodRu;
    purpose = purpose || 'Полуфабрикат или готовое горячее мясное блюдо (варка/жарка)';
    state = p.state || state;
    stateNameRu = p.stateNameRu || stateNameRu;
    size = size || p.size;
    sizeNameRu = sizeNameRu || p.sizeNameRu;
    doughColor = p.doughColor;
    doughNameRu = p.doughNameRu;
    doughThicknessMm = p.doughThicknessMm;
    fillingRu = p.fillingRu;
    fillingColor = p.fillingColor;
    fillingRatioPercent = p.fillingRatioPercent;
    flourDusting = p.flourDusting;
    butterGlaze = p.butterGlaze;
    visuals.shape = visuals.shape || p.shape;
    visuals.shapeNameRu = visuals.shapeNameRu || p.shapeNameRu;
    visuals.color = visuals.color || p.fillingColor;
    visuals.tintColor = visuals.tintColor || p.doughColor;
    visuals.size = visuals.size || p.size;
    visuals.sizeNameRu = visuals.sizeNameRu || p.sizeNameRu;
  }

  // 2b. Chocolate mapping
  if (item.chocolateAttributes) {
    const ch = item.chocolateAttributes;
    varietyRu = varietyRu || `Шоколад (${ch.shapeNameRu})`;
    flavorRu = flavorRu || ch.flavorRu;
    resolvedIngredients = resolvedIngredients || [...(ch.ingredients || [])];
    preparationMethod = preparationMethod || (ch.hasFilling
      ? 'Темперирование внешней шоколадной оболочки в форме и заполнение внутренней начинкой'
      : 'Конширование какао-массы и темперирование в фигурные формы');
    purpose = purpose || 'Кондитерское изделие к чаю/кофе и быстрый источник энергии';
    state = state || 'ready';
    stateNameRu = stateNameRu || 'Готов к употреблению';
    size = size || ch.size;
    sizeNameRu = sizeNameRu || ch.sizeNameRu;
    outerMaterialRu = ch.outerMaterialRu;
    outerColor = ch.outerColor;
    outerColorNameRu = ch.outerColorNameRu;
    innerMaterialRu = ch.innerMaterialRu;
    innerColor = ch.innerColor;
    innerColorNameRu = ch.innerColorNameRu;
    cocoaPercent = ch.cocoaPercent;
    hasFilling = ch.hasFilling;
    visuals.shape = visuals.shape || ch.shape;
    visuals.shapeNameRu = visuals.shapeNameRu || ch.shapeNameRu;
    visuals.color = visuals.color || ch.outerColor;
    visuals.colorNameRu = visuals.colorNameRu || ch.outerColorNameRu;
    visuals.secondaryColor = visuals.secondaryColor || ch.innerColor;
    visuals.size = visuals.size || ch.size;
    visuals.sizeNameRu = visuals.sizeNameRu || ch.sizeNameRu;
  }

  // 3. Culinary dish / workpiece / mix mapping
  if (item.culinaryData) {
    const cd = item.culinaryData;
    dishType = dishType || cd.dishType;
    cookingAttributes = cookingAttributes || cd.cookingAttributes;
    tasteNotes = tasteNotes || cd.tasteNotes;
    if (!resolvedIngredients) {
      if (cd.ingredientsList && cd.ingredientsList.length > 0) {
        resolvedIngredients = [...cd.ingredientsList];
      } else if (cd.ingredients && cd.ingredients.length > 0) {
        resolvedIngredients = cd.ingredients.map((i: any) => i.nameRu || i.name).filter(Boolean);
      }
    }
    if (!state) {
      state = cd.isPreparedDish ? 'cooked' : 'raw';
    }
    if (!stateNameRu) {
      stateNameRu = cd.isPreparedDish ? 'Приготовленное блюдо' : 'Сырая заготовка';
    }
    if (!preparationMethod) {
      preparationMethod = cd.isPreparedDish
        ? 'Термообработка в посуде на плите'
        : 'Подготовка и нарезка сырых продуктов';
    }
    if (!purpose) {
      purpose = cd.isPreparedDish
        ? 'Готовое блюдо для утоления голода'
        : 'Кулинарный полуфабрикат для дальнейшей готовки';
    }
  }

  // 4. Container visuals / packaging properties mapping
  const isPkg = isPackageContainerItem(item) || Boolean(item.containerVisuals || item.packagingShape || item.packagingSize);
  if (isPkg && (!item.fluidStorage || !item.fluidStorage.liquidId || (item.fluidStorage.currentMl || 0) <= 0)) {
    const pkgShapeRu = inferPackageShapeLabelRu(item);
    const pkgMatRu = inferPackageMaterialRu(item);
    const pkgSize = item.packagingSize || catalogDef?.packagingSize;
    if (pkgShapeRu) visuals.shapeNameRu = pkgShapeRu;
    if (item.packagingShape || item.containerVisuals?.shape) {
      visuals.shape = item.packagingShape || item.containerVisuals?.shape;
    }
    if (pkgMatRu) visuals.materialNameRu = pkgMatRu;
    if (pkgSize) {
      size = pkgSize;
      sizeNameRu = PACKAGING_SIZE_NAMES_RU[pkgSize] || pkgSize;
      visuals.size = pkgSize;
      visuals.sizeNameRu = sizeNameRu;
    }
    if (item.labelColor) visuals.labelColor = item.labelColor;
    if (item.containerTintColor) visuals.tintColor = item.containerTintColor;
    if (item.containerVisuals) {
      if (item.containerVisuals.materialRgb) visuals.materialRgb = item.containerVisuals.materialRgb;
      if (item.containerVisuals.labelRgb !== undefined) {
        visuals.labelRgb = item.containerVisuals.labelRgb;
      }
      if (item.containerVisuals.labelAccentRgb) {
        visuals.labelAccentRgb = item.containerVisuals.labelAccentRgb;
      }
      if (item.containerVisuals.capRgb) {
        visuals.capRgb = item.containerVisuals.capRgb;
      }
      if (item.containerVisuals.materialFinish) {
        visuals.materialFinish = item.containerVisuals.materialFinish;
      }
      if (item.containerVisuals.closureType) {
        visuals.closureType = item.containerVisuals.closureType;
      }
      if (item.containerVisuals.labelPaperColor) {
        visuals.labelPaperColor = item.containerVisuals.labelPaperColor;
      }
    }
    if (isPackageContainerItem(item)) {
      const openFlag = Boolean(item.isOpen);
      state = openFlag ? 'opened' : 'sealed';
      stateNameRu = openFlag ? 'Вскрыта' : 'Запаяна';
    }
    // Derive composition / purpose from contents if it's a filled food/candy/pelmeni package
    if (item.contents && item.contents.length > 0 && !resolvedIngredients) {
      const firstInner = item.contents[0];
      const normalizedFirst = normalizeItemAttributes(firstInner);
      if (normalizedFirst.attributes?.ingredients) {
        resolvedIngredients = Array.isArray(normalizedFirst.attributes.ingredients)
          ? [...normalizedFirst.attributes.ingredients]
          : normalizedFirst.attributes.ingredients;
      } else {
        resolvedIngredients = Array.from(new Set(item.contents.map(c => c.nameRu).filter(Boolean)));
      }
      if (!varietyRu) {
        varietyRu = normalizedFirst.attributes?.varietyRu || `${firstInner.nameRu} (${item.contents.length} шт.)`;
      }
      if (!preparationMethod && normalizedFirst.attributes?.preparationMethod) {
        preparationMethod = normalizedFirst.attributes.preparationMethod;
      }
      if (!purpose && normalizedFirst.attributes?.purpose) {
        purpose = normalizedFirst.attributes.purpose;
      }
      if (!flavorRu && normalizedFirst.attributes?.flavorRu) {
        flavorRu = normalizedFirst.attributes.flavorRu;
      }
    }
  }

  // 4.5. Unified Kitchenware & Tableware Attributes (из чего, вместимость, форма, цвет, узор, крышка/ручка)
  let patternRu = prevAttrs.patternRu || defAttrs.patternRu;
  let patternColor = prevAttrs.patternColor || defAttrs.patternColor;
  let coatingRu = prevAttrs.coatingRu || defAttrs.coatingRu;
  let capacityMl = prevAttrs.capacityMl ?? defAttrs.capacityMl;
  let lidRu = prevAttrs.lidRu || defAttrs.lidRu;
  let handleRu = prevAttrs.handleRu || defAttrs.handleRu;
  let featureRu = prevAttrs.featureRu || defAttrs.featureRu;
  let dimensionCm = prevAttrs.dimensionCm ?? defAttrs.dimensionCm;

  if (item.kitchenwareAttributes) {
    const kw = item.kitchenwareAttributes;
    visuals.materialNameRu = kw.materialRu;
    visuals.shape = kw.shape;
    visuals.shapeNameRu = kw.shapeNameRu;
    visuals.color = kw.color;
    visuals.colorNameRu = kw.colorNameRu;
    if (kw.accentColor) visuals.secondaryColor = kw.accentColor;
    patternRu = kw.patternNameRu;
    patternColor = kw.patternColor;
    coatingRu = kw.coatingRu;
    capacityMl = kw.capacityMl;
    lidRu = kw.lidRu;
    handleRu = kw.handleRu;
    featureRu = kw.featureRu;
    dimensionCm = kw.dimensionCm;
    if (!resolvedIngredients) {
      resolvedIngredients = kw.coatingRu ? [kw.materialRu, kw.coatingRu] : [kw.materialRu];
    }
    if (!purpose) {
      purpose =
        kw.kind === 'pot' ? 'Варка супов, бульонов, гарниров и тушение' :
        kw.kind === 'saute_pan' ? 'Тушение, пассерование и приготовление соусов' :
        kw.kind === 'frying_pan' ? 'Жарка и обжаривание продуктов на плите' :
        kw.kind === 'kettle' ? (kw.isElectric ? 'Быстрое кипячение воды от сети' : 'Кипячение воды и заваривание чая') :
        kw.kind === 'plate' ? 'Подача готовых блюд и гарниров' :
        kw.kind === 'bowl' ? 'Подача супов, каш, салатов и смешивание ингредиентов' :
        kw.kind === 'mug' ? 'Горячие и холодные напитки' :
        kw.kind === 'cup' ? 'Подача чая и кофе' :
        kw.kind === 'spoon' ? 'Приём первых блюд и перемешивание' :
        kw.kind === 'fork' ? 'Приём вторых блюд' :
        'Нарезка и разделка продуктов на кухне';
    }
  }

  // 4.6. Unified Phone & Hardware Component Attributes (марка, модель, RGB цвет, материалы, подключение, характеристики, комплектующие)
  let brandRu = prevAttrs.brandRu || defAttrs.brandRu;
  let modelRu = prevAttrs.modelRu || defAttrs.modelRu;
  let colorRgb = prevAttrs.colorRgb || defAttrs.colorRgb;
  let connectorRu = prevAttrs.connectorRu || defAttrs.connectorRu;
  let dimensionsRu = prevAttrs.dimensionsRu || defAttrs.dimensionsRu;
  let formFactorRu = prevAttrs.formFactorRu || defAttrs.formFactorRu;
  let specsSummaryRu = prevAttrs.specsSummaryRu || defAttrs.specsSummaryRu;
  let hardwareSpecs = prevAttrs.hardwareSpecs || defAttrs.hardwareSpecs;
  let compatibilityRu = prevAttrs.compatibilityRu || defAttrs.compatibilityRu;
  let installedComponentsCount = prevAttrs.installedComponentsCount ?? defAttrs.installedComponentsCount;

  if (item.phoneAttributes) {
    const pa = item.phoneAttributes;
    const derived = derivePhoneSpecsFromSlots(pa, item.hardwareSlots, item.phoneState || item.phoneSpecs);
    brandRu = pa.brand;
    modelRu = pa.modelName;
    varietyRu = `${pa.brand} ${pa.modelName}`;
    colorRgb = pa.colorRgb ? { ...pa.colorRgb } : hexToRgb(pa.colorHex);
    dimensionsRu = pa.dimensionsRu;
    formFactorRu = pa.formFactorRu;
    installedComponentsCount = getInstalledSlotCount(item.hardwareSlots);
    visuals.materialNameRu = pa.materialRu;
    visuals.color = pa.colorHex;
    visuals.colorNameRu = pa.colorNameRu;
    visuals.secondaryColor = pa.accentHex;
    visuals.shapeNameRu = pa.formFactorRu;
    if (!resolvedIngredients) {
      resolvedIngredients = [pa.materialRu];
    }
    if (!purpose) {
      purpose = `Мобильная связь, навигация, камера и приложения (${derived.osName} ${derived.osVersion})`;
    }
  } else if (item.hardwareAttributes) {
    const hw = item.hardwareAttributes;
    brandRu = hw.brand;
    modelRu = hw.model;
    varietyRu = hw.nameRu;
    colorRgb = hw.colorRgb ? { ...hw.colorRgb } : hexToRgb(hw.colorHex);
    connectorRu = hw.connectorRu;
    dimensionsRu = hw.dimensionsRu;
    formFactorRu = hw.formFactorRu;
    specsSummaryRu = hw.specsSummaryRu;
    hardwareSpecs = { ...hw.specs };
    compatibilityRu = hw.compatibilityRu;
    visuals.materialNameRu = hw.materialRu;
    visuals.color = hw.colorHex;
    visuals.colorNameRu = hw.colorNameRu;
    if (hw.accentHex) visuals.secondaryColor = hw.accentHex;
    visuals.shapeNameRu = hw.formFactorRu;
    visuals.sizeNameRu = hw.dimensionsRu;
    if (!resolvedIngredients) {
      resolvedIngredients = [hw.materialRu];
    }
    if (!purpose) {
      purpose = hw.compatibilityRu
        ? `Электронное комплектующее (${hw.compatibilityRu})`
        : 'Электронное комплектующее для сборки и ремонта техники';
    }
  }

  // 4.7. Unified Produce & Plant Branch Attributes (сочность, вес, размер, нарезка, часть/модель, плоды на ветке)
  let juiciness = prevAttrs.juiciness ?? defAttrs.juiciness;
  let weightGrams = prevAttrs.weightGrams ?? defAttrs.weightGrams;
  let cutForm = prevAttrs.cutForm || defAttrs.cutForm;
  let cutFormRu = prevAttrs.cutFormRu || defAttrs.cutFormRu;
  let part = prevAttrs.part || defAttrs.part;
  let partNameRu = prevAttrs.partNameRu || defAttrs.partNameRu;
  let isPeeled = prevAttrs.isPeeled ?? defAttrs.isPeeled;
  let isDried = prevAttrs.isDried ?? defAttrs.isDried;
  let branchKindRu = prevAttrs.branchKindRu || defAttrs.branchKindRu;
  let attachedFruitNameRu = prevAttrs.attachedFruitNameRu || defAttrs.attachedFruitNameRu;
  let attachedFruitCount = prevAttrs.attachedFruitCount ?? defAttrs.attachedFruitCount;

  if (item.produceAttributes) {
    const pr = item.produceAttributes;
    varietyRu = pr.varietyRu;
    juiciness = pr.juiciness;
    weightGrams = pr.weightGrams;
    cutForm = pr.cutForm;
    cutFormRu = pr.cutFormRu;
    part = pr.part;
    partNameRu = pr.partNameRu;
    isPeeled = pr.isPeeled;
    isDried = pr.isDried;
    size = pr.size;
    sizeNameRu = pr.sizeNameRu;
    dimensionCm = pr.dimensionCm;
    visuals.color = pr.color;
    visuals.colorNameRu = pr.colorNameRu;
    visuals.secondaryColor = pr.fleshColor;
    visuals.size = pr.size;
    visuals.sizeNameRu = pr.sizeNameRu;
    visuals.shapeNameRu = `${pr.cutFormRu} · ${pr.partNameRu}`;
    if (!stateNameRu) {
      stateNameRu = pr.isDried
        ? 'Сушёный'
        : pr.isBoiled
        ? 'Отварной'
        : pr.isPeeled
        ? 'Очищенный свежий'
        : 'Свежий';
    }
    if (!purpose) {
      purpose = pr.edible === false
        ? 'Несъедобный растительный остаток (кожура / огрызок)'
        : 'Свежий продукт для еды, салатов, нарезки ножом и готовки';
    }
  } else if (item.branchAttributes) {
    const br = item.branchAttributes;
    branchKindRu = br.branchKindRu;
    size = br.size;
    sizeNameRu = br.sizeNameRu;
    dimensionCm = br.lengthCm;
    weightGrams = Math.round(computeBranchTotalWeightKg(br) * 1000);
    visuals.color = br.color;
    visuals.colorNameRu = br.colorNameRu;
    visuals.materialNameRu = br.materialRu;
    visuals.size = br.size;
    visuals.sizeNameRu = br.sizeNameRu;
    visuals.shapeNameRu = br.branchKindRu;
    if (br.attachedFruit && br.attachedFruit.count > 0) {
      attachedFruitNameRu = br.attachedFruit.nameRu;
      attachedFruitCount = br.attachedFruit.count;
      varietyRu = `${br.branchKindRu} (${br.attachedFruit.nameRu} ×${br.attachedFruit.count})`;
      juiciness = br.attachedFruit.fruitAttributes.juiciness;
      purpose = 'Растительная ветка с плодами: срывайте или срезайте плоды в сетке крафта';
    } else {
      attachedFruitNameRu = undefined;
      attachedFruitCount = 0;
      varietyRu = `Пустая ${br.branchKindRu.toLowerCase()}`;
      purpose = 'Пустая растительная ветка / веточка';
    }
  } else if (item.meatAttributes) {
    const mt = item.meatAttributes;
    varietyRu = `${mt.speciesNameRu} · ${mt.anatomicalPartRu}`;
    juiciness = mt.juiciness;
    weightGrams = mt.weightGrams;
    cutForm = mt.cutForm;
    cutFormRu = mt.cutFormRu;
    partNameRu = mt.anatomicalPartRu;
    size = mt.size;
    sizeNameRu = mt.sizeNameRu;
    dimensionCm = mt.dimensionCm;
    visuals.color = mt.color;
    visuals.colorNameRu = mt.colorNameRu;
    visuals.secondaryColor = mt.fatColor;
    visuals.size = mt.size;
    visuals.sizeNameRu = mt.sizeNameRu;
    visuals.shapeNameRu = `${mt.cutFormRu} · ${mt.anatomicalPartRu}`;
    if (!purpose) {
      purpose = mt.cuttable === false
        ? 'Костный / рыбный остов для наваристых бульонов и супов'
        : 'Сырой или готовый мясной/рыбный продукт: можно нарезать ножом по процентным клеткам и готовить';
    }
  } else if (item.doughAttributes) {
    const da = item.doughAttributes;
    const vis = describeDoughAppearanceQualitativeRu(da);
    const cleanIngs = summarizeDoughIngredientsRu(da.ingredients, { maxItems: 8, capitalize: true });
    const visibleFillings = isDoughFillingVisible(da, item)
      ? summarizeDoughFillingsApproxRu(da.fillings, { maxItems: 8, capitalize: !cleanIngs, withApproxAmount: false })
      : '';
    varietyRu = da.cookState === 'raw' ? da.doughTypeRu : vis.shapeBriefRu;
    weightGrams = da.weightGrams + da.fillingGrams;
    dimensionCm = undefined;
    size = undefined;
    sizeNameRu = undefined;
    visuals.color = da.color;
    visuals.colorNameRu = da.colorNameRu;
    visuals.shapeNameRu = vis.shapeBriefRu;
    delete visuals.size;
    delete visuals.sizeNameRu;
    if (da.embossedPatternRu) {
      visuals.patternNameRu = da.embossedPatternRu;
    }
    resolvedIngredients = [
      ...(cleanIngs ? cleanIngs.split(', ') : []),
      ...(visibleFillings ? visibleFillings.split(', ') : []),
    ];
    if (!purpose) {
      purpose =
        da.cookState === 'raw'
          ? 'Сырое домашнее тесто: раскатывайте скалкой, режьте ножом, формуйте, добавляйте начинку и готовьте'
          : `Домашняя выпечка (${da.cookStateRu.toLowerCase()})`;
    }
  } else if (item.rollingPinAttributes) {
    const rp = item.rollingPinAttributes;
    varietyRu = rp.modelNameRu;
    dimensionCm = rp.lengthCm;
    visuals.color = rp.color;
    visuals.colorNameRu = rp.colorNameRu;
    visuals.secondaryColor = rp.accentColor;
    visuals.shapeNameRu = rp.shapeNameRu;
    visuals.materialNameRu = rp.materialRu;
    visuals.patternNameRu = rp.patternNameRu;
    if (!purpose) {
      purpose = rp.embossPatternOnDough
        ? 'Узорная скалка: раскатывает тесто и отпечатывает рельефный орнамент'
        : 'Кухонная скалка: раскатывает тесто в лепёшки и тонкие пласты в сетке взаимодействия';
    }
  } else if (item.cartridgeAttributes) {
    const ca = item.cartridgeAttributes;
    varietyRu = `${ca.caliberRu} · ${ca.bulletTypeRu}`;
    weightGrams = ca.massGrams;
    visuals.color = ca.casingColor;
    visuals.colorNameRu = ca.casingColorNameRu;
    visuals.secondaryColor = ca.tipColor;
    visuals.shapeNameRu = ca.shapeRu;
    visuals.materialNameRu = ca.casingMaterialRu;
    resolvedIngredients = [ca.casingMaterialRu, ca.bulletMaterialRu, ca.propellantPowderRu];
    if (!purpose) {
      purpose = ca.weaponClass === 'pneumatic'
        ? `Боеприпас для пневматического оружия калибра ${ca.caliberRu}`
        : `Боеприпас для огнестрельного оружия калибра ${ca.caliberRu}`;
    }
  } else if (item.magazineAttributes) {
    const ma = item.magazineAttributes;
    varietyRu = ma.modelNameRu;
    state = ma.loadedRoundsCount > 0 ? 'loaded' : 'empty';
    stateNameRu = `${ma.loadedRoundsCount} / ${ma.capacity} патр.`;
    visuals.shape = ma.shape;
    visuals.shapeNameRu = ma.shapeNameRu;
    visuals.color = ma.color;
    visuals.colorNameRu = ma.colorNameRu;
    visuals.secondaryColor = ma.accentColor;
    visuals.materialNameRu = ma.materialRu;
    resolvedIngredients = [ma.materialRu, ma.feedMechanismRu];
    if (!purpose) {
      purpose = `Подача патронов калибра ${ma.caliberRu} (вмещает ${ma.capacity} шт.)`;
    }
  }

  // 5. Fallback defaults for standard items so every InventoryItem has a coherent JSON schema
  if (!varietyRu) {
    varietyRu = catalogDef?.nameRu || item.nameRu;
  }
  if (!resolvedIngredients && item.category === 'food' && !item.isContainer && !item.fluidStorage) {
    resolvedIngredients = [catalogDef?.nameRu || item.nameRu];
  }
  if (!purpose) {
    purpose = item.category === 'food'
      ? 'Продукт питания / кулинарный ингредиент'
      : item.category === 'drink'
      ? 'Напиток для утоления жажды'
      : item.category === 'med'
      ? 'Медицинское средство для лечения травм и симптомов'
      : item.category === 'tool'
      ? 'Рабочий инструмент или снаряжение'
      : item.category === 'clothing'
      ? 'Одежда и экипировка (защита от холода и карманы)'
      : item.category === 'electronics'
      ? 'Электронное устройство или комплектующее'
      : 'Предмет инвентаря';
  }

  const unified: UnifiedAttributes = {
    ...defAttrs,
    ...prevAttrs,
    varietyRu,
    ...(item.cartridgeAttributes?.caliberRu ? { caliberRu: item.cartridgeAttributes.caliberRu } : item.magazineAttributes?.caliberRu ? { caliberRu: item.magazineAttributes.caliberRu } : {}),
    ...(item.cartridgeAttributes?.bulletTypeRu ? { bulletTypeRu: item.cartridgeAttributes.bulletTypeRu } : {}),
    ...(item.cartridgeAttributes?.insideRu ? { insideRu: item.cartridgeAttributes.insideRu } : item.magazineAttributes?.loadedAmmoSummaryRu ? { insideRu: item.magazineAttributes.loadedAmmoSummaryRu } : {}),
    ...(resolvedIngredients !== undefined ? { ingredients: resolvedIngredients } : {}),
    ...(preparationMethod ? { preparationMethod } : {}),
    ...(purpose ? { purpose } : {}),
    ...(state ? { state } : {}),
    ...(stateNameRu ? { stateNameRu } : {}),
    ...(flavorRu ? { flavorRu } : {}),
    ...(size ? { size } : {}),
    ...(sizeNameRu ? { sizeNameRu } : {}),
    ...(doughColor ? { doughColor } : {}),
    ...(doughNameRu ? { doughNameRu } : {}),
    ...(doughThicknessMm !== undefined ? { doughThicknessMm } : {}),
    ...(fillingRu ? { fillingRu } : {}),
    ...(fillingColor ? { fillingColor } : {}),
    ...(fillingRatioPercent !== undefined ? { fillingRatioPercent } : {}),
    ...(sourDust !== undefined ? { sourDust } : {}),
    ...(flourDusting !== undefined ? { flourDusting } : {}),
    ...(butterGlaze !== undefined ? { butterGlaze } : {}),
    ...(outerMaterialRu ? { outerMaterialRu } : {}),
    ...(outerColor ? { outerColor } : {}),
    ...(outerColorNameRu ? { outerColorNameRu } : {}),
    ...(innerMaterialRu ? { innerMaterialRu } : {}),
    ...(innerColor ? { innerColor } : {}),
    ...(innerColorNameRu ? { innerColorNameRu } : {}),
    ...(cocoaPercent !== undefined ? { cocoaPercent } : {}),
    ...(hasFilling !== undefined ? { hasFilling } : {}),
    ...(dishType ? { dishType } : {}),
    ...(tasteNotes ? { tasteNotes } : {}),
    ...(cookingAttributes ? { cookingAttributes } : {}),
    ...(patternRu ? { patternRu } : {}),
    ...(patternColor ? { patternColor } : {}),
    ...(coatingRu ? { coatingRu } : {}),
    ...(capacityMl !== undefined ? { capacityMl } : {}),
    ...(lidRu ? { lidRu } : {}),
    ...(handleRu ? { handleRu } : {}),
    ...(featureRu ? { featureRu } : {}),
    ...(dimensionCm !== undefined ? { dimensionCm } : {}),
    ...(brandRu ? { brandRu } : {}),
    ...(modelRu ? { modelRu } : {}),
    ...(colorRgb ? { colorRgb } : {}),
    ...(connectorRu ? { connectorRu } : {}),
    ...(dimensionsRu ? { dimensionsRu } : {}),
    ...(formFactorRu ? { formFactorRu } : {}),
    ...(specsSummaryRu ? { specsSummaryRu } : {}),
    ...(hardwareSpecs ? { hardwareSpecs } : {}),
    ...(compatibilityRu ? { compatibilityRu } : {}),
    ...(installedComponentsCount !== undefined ? { installedComponentsCount } : {}),
    ...(juiciness !== undefined ? { juiciness } : {}),
    ...(weightGrams !== undefined ? { weightGrams } : {}),
    ...(cutForm ? { cutForm } : {}),
    ...(cutFormRu ? { cutFormRu } : {}),
    ...(part ? { part } : {}),
    ...(partNameRu ? { partNameRu } : {}),
    ...(isPeeled !== undefined ? { isPeeled } : {}),
    ...(isDried !== undefined ? { isDried } : {}),
    ...(branchKindRu ? { branchKindRu } : {}),
    ...(attachedFruitNameRu ? { attachedFruitNameRu } : {}),
    ...(attachedFruitCount !== undefined ? { attachedFruitCount } : {}),
    ...(prevAttrs.physicalForm ? { physicalForm: prevAttrs.physicalForm } : {}),
    ...(prevAttrs.physicalFormRu ? { physicalFormRu: prevAttrs.physicalFormRu } : {}),
    ...(prevAttrs.substanceColorRu ? { substanceColorRu: prevAttrs.substanceColorRu } : {}),
    ...(materialFinish ? { materialFinish, materialFinishNameRu: visuals.materialFinishNameRu } : {}),
    ...(closureType ? { closureType, closureNameRu: visuals.closureNameRu } : {}),
    ...(capColor ? { capColor, capColorNameRu: visuals.capColorNameRu } : {}),
    ...(labelAccentColor ? { labelAccentColor } : {}),
    ...(labelPaperColor ? { labelPaperColor } : {}),
    ...(labelText !== undefined ? { labelText } : {}),
    ...(Object.keys(visuals).length > 0 ? { visuals } : {})
  };
  delete unified.sourceIngredients;
  if (item.isContainer || item.fluidStorage) {
    unified.isOpened = Boolean(item.isOpen || prevAttrs.isOpened);
  }

  item.attributes = unified;
  if (item.fluidStorage?.attributes) {
    item.fluidStorage.attributes = {
      ...item.fluidStorage.attributes,
      ...unified
    };
    delete item.fluidStorage.attributes.sourceIngredients;
  }

  return item;
}

/**
 * Безопасное чтение унифицированных атрибутов с автоматической миграцией старых JSON-сейвов.
 */
export function getUnifiedItemAttributes(item: InventoryItem): UnifiedAttributes {
  if (!item.attributes || (item.attributes as any).sourceIngredients) {
    normalizeItemAttributes(item);
  }
  return item.attributes || {};
}

export function createGummyCandy(overrides?: Partial<GummyCandyAttributes>): InventoryItem {
  const item = createItem('gummy_candy', 1, undefined, true);
  const shape: GummyCandyShape = overrides?.shape || DEFAULT_GUMMY_ATTRIBUTES.shape;
  const shapeNameRu = overrides?.shapeNameRu || GUMMY_SHAPE_NAMES_RU[shape] || DEFAULT_GUMMY_ATTRIBUTES.shapeNameRu;
  const spec = GUMMY_SHAPE_SPECS[shape] || GUMMY_SHAPE_SPECS.bear;
  const attrs: GummyCandyAttributes = {
    color: overrides?.color || DEFAULT_GUMMY_ATTRIBUTES.color,
    colorNameRu: overrides?.colorNameRu || DEFAULT_GUMMY_ATTRIBUTES.colorNameRu,
    shape,
    shapeNameRu,
    flavorRu: overrides?.flavorRu ?? DEFAULT_GUMMY_ATTRIBUTES.flavorRu,
    sourDust: overrides?.sourDust ?? false,
    ingredients: overrides?.ingredients ? [...overrides.ingredients] : [...DEFAULT_GUMMY_ATTRIBUTES.ingredients]
  };
  item.gummyAttributes = attrs;
  item.weight = spec.weightKg;
  item.volume = spec.volumeL;
  item.effects = { hunger: spec.hunger, energy: spec.energy };
  item.fullnessPerBite = spec.fullnessPerBite;
  const grams = Math.round(spec.weightKg * 10000) / 10;
  const sourPrefix = attrs.sourDust ? 'кислая ' : '';
  item.nameRu = `Мармеладка (${sourPrefix}${attrs.shapeNameRu.toLowerCase()}, ${attrs.colorNameRu.toLowerCase()})`;
  item.descriptionRu = `Жевательный мармелад (${grams} г): ${attrs.shapeNameRu.toLowerCase()}${attrs.flavorRu ? ` со вкусом «${attrs.flavorRu}»` : ''}${attrs.sourDust ? ' в кислой сахарной обсыпке' : ''}. Цвет: ${attrs.colorNameRu}. Состав: ${attrs.ingredients.join(', ')}.`;
  item.nutrients = {
    calories: spec.calories,
    proteins: spec.proteins,
    fats: 0,
    carbs: spec.carbs,
    sugars: spec.sugars
  };
  return normalizeItemAttributes(item);
}

export function createPelmen(overrides?: Partial<PelmenAttributes>): InventoryItem {
  const item = createItem('pelmen', 1, undefined, true);
  const shape: PelmenShape = overrides?.shape || DEFAULT_PELMEN_ATTRIBUTES.shape;
  const size: PelmenSize = overrides?.size || DEFAULT_PELMEN_ATTRIBUTES.size;
  const state: PelmenState = overrides?.state || DEFAULT_PELMEN_ATTRIBUTES.state;
  const shapeNameRu = overrides?.shapeNameRu || PELMEN_SHAPE_NAMES_RU[shape] || DEFAULT_PELMEN_ATTRIBUTES.shapeNameRu;
  const sizeNameRu = overrides?.sizeNameRu || PELMEN_SIZE_NAMES_RU[size] || DEFAULT_PELMEN_ATTRIBUTES.sizeNameRu;
  const stateNameRu = overrides?.stateNameRu || PELMEN_STATE_NAMES_RU[state] || DEFAULT_PELMEN_ATTRIBUTES.stateNameRu;
  const spec = PELMEN_SIZE_SPECS[size] || PELMEN_SIZE_SPECS.medium;

  const attrs: PelmenAttributes = {
    shape,
    shapeNameRu,
    size,
    sizeNameRu,
    state,
    stateNameRu,
    doughColor: overrides?.doughColor || DEFAULT_PELMEN_ATTRIBUTES.doughColor,
    doughNameRu: overrides?.doughNameRu || DEFAULT_PELMEN_ATTRIBUTES.doughNameRu,
    doughThicknessMm: overrides?.doughThicknessMm ?? DEFAULT_PELMEN_ATTRIBUTES.doughThicknessMm,
    fillingRu: overrides?.fillingRu || DEFAULT_PELMEN_ATTRIBUTES.fillingRu,
    fillingColor: overrides?.fillingColor || DEFAULT_PELMEN_ATTRIBUTES.fillingColor,
    fillingRatioPercent: overrides?.fillingRatioPercent ?? DEFAULT_PELMEN_ATTRIBUTES.fillingRatioPercent,
    moldingMethodRu: overrides?.moldingMethodRu || DEFAULT_PELMEN_ATTRIBUTES.moldingMethodRu,
    flourDusting: overrides?.flourDusting ?? (state === 'frozen' || state === 'raw'),
    butterGlaze: overrides?.butterGlaze ?? (state === 'boiled' || state === 'fried'),
    ingredients: overrides?.ingredients ? [...overrides.ingredients] : [...DEFAULT_PELMEN_ATTRIBUTES.ingredients]
  };

  item.pelmenAttributes = attrs;
  item.weight = spec.weightKg;
  item.volume = spec.volumeL;

  const isCooked = state === 'boiled' || state === 'fried';
  const hungerMult = isCooked ? 1.35 : 0.85;
  item.effects = {
    hunger: Math.round(spec.hunger * hungerMult * 10) / 10,
    energy: Math.round(spec.energy * (isCooked ? 1.4 : 0.8) * 10) / 10,
    ...(isCooked ? { health: 1.5 } : {})
  };
  item.fullnessPerBite = spec.fullnessPerBite;

  const targetTemp = state === 'frozen' ? -16.0 : state === 'raw' ? 4.0 : state === 'boiled' ? 72.0 : 78.0;
  item.temperature = targetTemp;
  item.surfaceTemperature = calculateSurfaceTemperature(targetTemp, 20.0, item.heatRetention ?? 0.35);

  const grams = Math.round(spec.weightKg * 1000);
  const shortState = state === 'frozen' ? 'замороженный' : state === 'raw' ? 'сырой' : state === 'boiled' ? 'отварной' : 'жареный';
  item.nameRu = `Пельмешек (${attrs.shapeNameRu.toLowerCase()}, ${grams} г, ${shortState})`;
  item.descriptionRu = `Пельмень (${grams} г, ${attrs.sizeNameRu.toLowerCase()}, ${shortState}): форма — ${attrs.shapeNameRu.toLowerCase()} (${attrs.moldingMethodRu.toLowerCase()}). Тесто: ${attrs.doughNameRu.toLowerCase()} (толщина ${attrs.doughThicknessMm} мм). Начинка (${attrs.fillingRatioPercent}%): ${attrs.fillingRu}. Состав: ${attrs.ingredients.join(', ')}.`;
  item.nutrients = {
    calories: spec.calories,
    proteins: spec.proteins,
    fats: spec.fats,
    carbs: spec.carbs,
    sugars: 0.2
  };
  return normalizeItemAttributes(item);
}

export function createPelmeniPackaging(options?: {
  size?: 'small' | 'medium' | 'large';
  isBox?: boolean;
  labelColor?: string;
  tintColor?: string;
  contents?: InventoryItem[];
  isOpen?: boolean;
}): InventoryItem {
  const size = options?.size || 'medium';
  const baseId = options?.isBox
    ? 'pelmeni_pack_box'
    : size === 'small'
    ? 'pelmeni_pack_small'
    : size === 'large'
    ? 'pelmeni_pack_large'
    : 'pelmeni_pack';
  return createFilledPackage(baseId, options?.contents || [], {
    isOpen: Boolean(options?.isOpen),
    labelColor: options?.labelColor,
    containerTintColor: options?.tintColor,
    packagingSize: size
  });
}

export function createChocolate(overrides?: Partial<ChocolateAttributes>): InventoryItem {
  const item = createItem('chocolate', 1, undefined, true);
  const shape: ChocolateShape = overrides?.shape || DEFAULT_CHOCOLATE_ATTRIBUTES.shape;
  const size: ChocolateSize = overrides?.size || DEFAULT_CHOCOLATE_ATTRIBUTES.size;
  const shapeNameRu = overrides?.shapeNameRu || CHOCOLATE_SHAPE_NAMES_RU[shape] || DEFAULT_CHOCOLATE_ATTRIBUTES.shapeNameRu;
  const sizeNameRu = overrides?.sizeNameRu || CHOCOLATE_SIZE_NAMES_RU[size] || DEFAULT_CHOCOLATE_ATTRIBUTES.sizeNameRu;
  const spec = CHOCOLATE_SIZE_SPECS[size] || CHOCOLATE_SIZE_SPECS.medium;

  const outerColor = overrides?.outerColor || DEFAULT_CHOCOLATE_ATTRIBUTES.outerColor;
  const innerColor = overrides?.innerColor || DEFAULT_CHOCOLATE_ATTRIBUTES.innerColor;
  const hasFilling = overrides?.hasFilling ?? (outerColor.toLowerCase() !== innerColor.toLowerCase());

  const attrs: ChocolateAttributes = {
    shape,
    shapeNameRu,
    size,
    sizeNameRu,
    outerMaterialRu: overrides?.outerMaterialRu || DEFAULT_CHOCOLATE_ATTRIBUTES.outerMaterialRu,
    outerColor,
    outerColorNameRu: overrides?.outerColorNameRu || DEFAULT_CHOCOLATE_ATTRIBUTES.outerColorNameRu,
    innerMaterialRu: overrides?.innerMaterialRu || DEFAULT_CHOCOLATE_ATTRIBUTES.innerMaterialRu,
    innerColor,
    innerColorNameRu: overrides?.innerColorNameRu || DEFAULT_CHOCOLATE_ATTRIBUTES.innerColorNameRu,
    hasFilling,
    cocoaPercent: overrides?.cocoaPercent ?? DEFAULT_CHOCOLATE_ATTRIBUTES.cocoaPercent,
    flavorRu: overrides?.flavorRu ?? DEFAULT_CHOCOLATE_ATTRIBUTES.flavorRu,
    surfaceTexture: overrides?.surfaceTexture ?? DEFAULT_CHOCOLATE_ATTRIBUTES.surfaceTexture,
    ingredients: overrides?.ingredients ? [...overrides.ingredients] : [...DEFAULT_CHOCOLATE_ATTRIBUTES.ingredients]
  };

  item.chocolateAttributes = attrs;
  item.weight = spec.weightKg;
  item.volume = spec.volumeL;
  item.effects = { hunger: spec.hunger, energy: spec.energy };
  item.portions = spec.biteCount;
  item.maxPortions = spec.biteCount;
  item.fullnessPerBite = spec.fullnessPerBite;

  const grams = Math.round(spec.weightKg * 1000);
  item.nameRu = `Шоколадка (${attrs.shapeNameRu.toLowerCase()}, ${grams} г)`;
  item.descriptionRu = `Шоколад (${grams} г, ${attrs.sizeNameRu.toLowerCase()}): форма — ${attrs.shapeNameRu.toLowerCase()}. Внешняя часть: ${attrs.outerMaterialRu} (${attrs.outerColorNameRu}). Внутренняя часть: ${attrs.innerMaterialRu} (${attrs.innerColorNameRu}). Состав: ${attrs.ingredients.join(', ')}.`;
  item.nutrients = {
    calories: spec.calories,
    proteins: spec.proteins,
    fats: spec.fats,
    carbs: spec.carbs,
    sugars: spec.sugars
  };
  return normalizeItemAttributes(item);
}

export function createChocolatePackaging(options?: {
  size?: 'mini' | 'small' | 'medium' | 'large' | 'king';
  shape?: ChocolatePackagingShape;
  labelColor?: string;
  tintColor?: string;
  contents?: InventoryItem[];
  isOpen?: boolean;
}): InventoryItem {
  const shape = options?.shape;
  const size =
    options?.size ||
    (shape === 'mini_foil_wrap'
      ? 'mini'
      : shape === 'flow_bar'
      ? 'small'
      : shape === 'craft_envelope_xl' || shape === 'gift_box'
      ? 'large'
      : 'medium');

  const baseId =
    shape === 'mini_foil_wrap' || size === 'mini'
      ? 'chocolate_pack_mini'
      : shape === 'flow_bar' || size === 'small'
      ? 'chocolate_pack_bar'
      : shape === 'square_flow'
      ? 'chocolate_pack_square'
      : shape === 'triangular_prism'
      ? 'chocolate_pack_prism'
      : shape === 'gift_box'
      ? 'chocolate_pack_box'
      : shape === 'craft_envelope_xl' || size === 'large' || size === 'king'
      ? 'chocolate_pack_king'
      : 'chocolate_pack_foil';

  return createFilledPackage(baseId, options?.contents || [], {
    isOpen: Boolean(options?.isOpen),
    labelColor: options?.labelColor,
    containerTintColor: options?.tintColor,
    packagingSize: size,
    packagingShape: shape
  });
}

export const ITEM_PACKAGING_MAP: Record<string, ItemPackagingConfig> = {
  // 1. Peeled & Cut Vegetables in Vacuum / Sealed Trays
  carrot_peeled: { containerId: 'vacuum_pack_small', countInside: 4, innerItemId: 'carrot_peeled', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  garlic_peeled: { containerId: 'vacuum_pack_mini', countInside: 14, innerItemId: 'garlic_clove', packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  cabbage_cut: { containerId: 'vacuum_pack_medium', countInside: 1, innerItemId: 'cabbage_half', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  pumpkin_cut: { containerId: 'vacuum_pack_medium', countInside: 1, innerItemId: 'pumpkin_cut', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  zucchini_cut: { containerId: 'vacuum_pack_small', countInside: 5, innerItemId: 'zucchini_sliced', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  cucumber_sliced: { containerId: 'tray_sealed_food_mini', countInside: 6, innerItemId: 'cucumber_sliced', packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  tomato_sliced: { containerId: 'tray_sealed_food_mini', countInside: 5, innerItemId: 'tomato_sliced', packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  bell_pepper_sliced: { containerId: 'tray_sealed_food_small', countInside: 6, innerItemId: 'bell_pepper_sliced', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  cabbage_shredded: { containerId: 'tray_sealed_food_small', countInside: 1, innerItemId: 'cabbage_shredded', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  greens_chopped_mix: { containerId: 'tray_sealed_food_mini', countInside: 5, innerItemId: 'greens_chopped_mix', packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  vegetable_mix_frozen: { containerId: 'vacuum_pack_medium', countInside: 6, innerItemId: 'broccoli_florets', packagingSize: 'medium', materialFinish: 'frosted', closureType: 'peel_foil' },
  berries_mixed_frozen: { containerId: 'vacuum_pack_mini', countInside: 28, innerItemId: 'berry_blueberry_single', packagingSize: 'mini', materialFinish: 'frosted', closureType: 'peel_foil' },

  // 2. Cultivated & Forest Mushrooms in Unified Food Trays
  champignon_white_whole: { containerId: 'tray_sealed_food_mini', countInside: 6, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  champignon_brown_whole: { containerId: 'tray_sealed_food_mini', countInside: 6, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  champignon_sliced: { containerId: 'tray_sealed_food_mini', countInside: 12, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  oyster_mushroom_cluster: { containerId: 'tray_sealed_food_large', countInside: 2, packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  shiitake_fresh: { containerId: 'tray_sealed_food_mini', countInside: 5, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  cep_mushroom_whole: { containerId: 'tray_sealed_food_small', countInside: 3, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  boletus_mushroom_whole: { containerId: 'tray_sealed_food_small', countInside: 4, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  aspen_boletus_whole: { containerId: 'tray_sealed_food_small', countInside: 3, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  butter_boletus_whole: { containerId: 'tray_sealed_food_small', countInside: 5, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  morel_spring_mushroom: { containerId: 'tray_sealed_food_mini', countInside: 4, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  enoki_mushroom_bunch: { containerId: 'tray_sealed_food_small', countInside: 2, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  portobello_mushroom: { containerId: 'tray_sealed_food_small', countInside: 2, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },

  // 3. Fresh Fruit Slices and Cups in Trays
  apple_slices: { containerId: 'tray_sealed_food_small', innerItemId: 'apple_sliced', countInside: 6, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  apple_sliced: { containerId: 'tray_sealed_food_small', innerItemId: 'apple_sliced', countInside: 6, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  pear_slices: { containerId: 'tray_sealed_food_small', innerItemId: 'pear_sliced', countInside: 6, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  pear_sliced: { containerId: 'tray_sealed_food_small', innerItemId: 'pear_sliced', countInside: 6, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  orange_slices: { containerId: 'tray_sealed_food_mini', innerItemId: 'orange_segments', countInside: 6, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  orange_segments: { containerId: 'tray_sealed_food_mini', innerItemId: 'orange_segments', countInside: 6, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  lemon_slices: { containerId: 'tray_sealed_food_mini', innerItemId: 'lemon_slice', countInside: 12, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  kiwi_sliced: { containerId: 'tray_sealed_food_mini', innerItemId: 'kiwi_sliced', countInside: 12, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  watermelon_cubes: {
    containerId: 'tray_sealed_food_small',
    innerItemId: 'watermelon_whole',
    countInside: 4,
    packagingSize: 'small',
    materialFinish: 'transparent',
    closureType: 'peel_foil',
    innerProduceOverrides: { cutForm: 'diced', cutFormRu: 'Кубики', part: 'piece', partNameRu: 'Кубики мякоти арбуза', isPeeled: true, weightGrams: 75, remainingFraction: 0.04 }
  },
  melon_slices: {
    containerId: 'tray_sealed_food_small',
    innerItemId: 'melon_slice',
    countInside: 4,
    packagingSize: 'small',
    materialFinish: 'transparent',
    closureType: 'peel_foil',
    innerProduceOverrides: { cutForm: 'slice', cutFormRu: 'Ломтик', part: 'slice', partNameRu: 'Ломтик сладкой дыни', weightGrams: 75, remainingFraction: 0.08 }
  },
  melon_diced: {
    containerId: 'tray_sealed_food_small',
    innerItemId: 'melon_cantaloupe',
    countInside: 4,
    packagingSize: 'small',
    materialFinish: 'transparent',
    closureType: 'peel_foil',
    innerProduceOverrides: { cutForm: 'diced', cutFormRu: 'Кубики', part: 'piece', partNameRu: 'Кубики мякоти дыни', isPeeled: true, weightGrams: 65, remainingFraction: 0.07 }
  },
  watermelon_diced: {
    containerId: 'tray_sealed_food_small',
    innerItemId: 'watermelon_whole',
    countInside: 4,
    packagingSize: 'small',
    materialFinish: 'transparent',
    closureType: 'peel_foil',
    innerProduceOverrides: { cutForm: 'diced', cutFormRu: 'Кубики', part: 'piece', partNameRu: 'Кубики мякоти арбуза', isPeeled: true, weightGrams: 75, remainingFraction: 0.04 }
  },
  pomegranate_seeds: {
    containerId: 'tray_sealed_food_mini',
    innerItemId: 'pomegranate_whole',
    countInside: 2,
    packagingSize: 'mini',
    materialFinish: 'transparent',
    closureType: 'peel_foil',
    innerProduceOverrides: { cutForm: 'part', cutFormRu: 'Зёрна', part: 'seeds', partNameRu: 'Рубиновые зёрна граната', isPeeled: true, weightGrams: 80, remainingFraction: 0.21 }
  },
  grapes_berries: { containerId: 'tray_sealed_food_mini', innerItemId: 'grape_single', countInside: 22, packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },

  // 4. Fresh Raw Meats & Poultry in Trays / Vacuum
  beef_steak: { containerId: 'tray_sealed_food', innerItemId: 'beef_rump_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { cutForm: 'steak', cutFormRu: 'Стейк', weightGrams: 440 } },
  beef_rump_large: { containerId: 'vacuum_pack_medium', innerItemId: 'beef_rump_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { cutForm: 'cut', cutFormRu: 'Отруб порционный', weightGrams: 950 } },
  pork_chops: { containerId: 'tray_sealed_food', innerItemId: 'pork_rump_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { cutForm: 'chop', cutFormRu: 'Отбивная на кости', weightGrams: 450 } },
  pork_belly: { containerId: 'vacuum_pack_medium', innerItemId: 'pork_brisket_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { cutForm: 'slab', cutFormRu: 'Пласт грудинки', weightGrams: 920 } },
  pork_ribs_medium: { containerId: 'vacuum_pack_large', innerItemId: 'pork_ribs_medium', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_breast: { containerId: 'tray_sealed_food', innerItemId: 'chicken_breast_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_breast_large: { containerId: 'tray_sealed_food', innerItemId: 'chicken_breast_large', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_thighs: { containerId: 'tray_sealed_food_small', innerItemId: 'chicken_thighs_medium', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_thighs_medium: { containerId: 'tray_sealed_food_small', innerItemId: 'chicken_thighs_medium', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_wings: { containerId: 'tray_sealed_food_small', innerItemId: 'chicken_wings_small', countInside: 2, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_whole_raw: { containerId: 'vacuum_pack_large', innerItemId: 'chicken_carcass_dressed', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  turkey_fillet: { containerId: 'vacuum_pack_large', innerItemId: 'turkey_breast_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  beef_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  pork_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  mutton_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  venison_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  goat_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  chicken_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  duck_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  goose_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  turkey_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  pheasant_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  quail_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  salmon_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  tuna_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  cod_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  perch_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  herring_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  pike_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  eel_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  catfish_minced: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },
  minced_meat_mixed: { containerId: 'tray_sealed_food_large', packagingSize: 'large', materialFinish: 'transparent', closureType: 'peel_foil' },

  // 5. Fish & Seafood in Vacuum / Trays
  salmon_steak: { containerId: 'tray_sealed_food', innerItemId: 'salmon_steak', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  salmon_fillet: { containerId: 'vacuum_pack_medium', innerItemId: 'salmon_fillet', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  cod_fillet: { containerId: 'vacuum_pack_medium', innerItemId: 'cod_fillet', packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil' },
  tuna_steak: { containerId: 'vacuum_pack_small', innerItemId: 'tuna_steak', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { cutForm: 'steak', cutFormRu: 'Стейк из тунца', weightGrams: 420 } },
  shrimps_raw: { containerId: 'vacuum_pack_medium', innerItemId: 'shrimp_king', countInside: 12, packagingSize: 'medium', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { weightGrams: 80 } },
  squid_tubes: { containerId: 'vacuum_pack_small', innerItemId: 'squid_tubes', packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil' },
  mussels_meat: { containerId: 'vacuum_pack_small', innerItemId: 'mussels_half_shell', countInside: 8, packagingSize: 'small', materialFinish: 'transparent', closureType: 'peel_foil', innerMeatOverrides: { weightGrams: 50 } },

  // 6. Nuts & Seeds Snack Pouches
  walnuts: { containerId: 'pouch_sealed_snack_mini', innerItemId: 'nutmeg_whole_seeds', countInside: 7, labelColor: '#92400e', packagingSize: 'mini', materialFinish: 'kraft', closureType: 'zip_lock' },
  sunflower_seeds: { containerId: 'pouch_sealed_snack_small', innerItemId: 'nutmeg_whole_seeds', countInside: 10, labelColor: '#18181b', packagingSize: 'small', materialFinish: 'foil', closureType: 'zip_lock' },

  // 7. Butter & Cheeses in Premium Paper Packaging with Dedicated Label Colors
  butter_brick_salted: { containerId: 'paper_packaging_small', labelColor: '#facc15', packagingSize: 'small', materialFinish: 'foil', closureType: 'tuck_flap' },
  cheese_cheddar_block: { containerId: 'paper_packaging', labelColor: '#f59e0b', packagingSize: 'medium', materialFinish: 'kraft', closureType: 'tuck_flap' },
  cheese_gouda_wheel: { containerId: 'paper_packaging_large', labelColor: '#eab308', packagingSize: 'large', materialFinish: 'kraft', closureType: 'tuck_flap' },
  cheese_parmesan_wedge: { containerId: 'paper_packaging_small', labelColor: '#d97706', packagingSize: 'small', materialFinish: 'kraft', closureType: 'tuck_flap' },
  cheese_mozzarella_ball: { containerId: 'paper_packaging_mini', labelColor: '#0284c7', packagingSize: 'mini', materialFinish: 'transparent', closureType: 'peel_foil' },
  cheese_suluguni_braid: { containerId: 'paper_packaging_small', labelColor: '#b45309', packagingSize: 'small', materialFinish: 'kraft', closureType: 'tuck_flap' },
  cheese_feta_block: { containerId: 'paper_packaging_mini', labelColor: '#059669', packagingSize: 'mini', materialFinish: 'matte', closureType: 'tuck_flap' },

  // 8. Extended Discrete Packaging (Lukoshko Baskets, Egg Cartons, Blister Packs, Takeout Boxes)
  ...EXTENDED_ITEM_PACKAGING_MAP
};

export function getResolvedPackagingConfig(rawItemId: string): ItemPackagingConfig | null {
  const itemId = resolveCanonicalSubstanceId(rawItemId);
  const pkg = ITEM_PACKAGING_MAP[itemId] || ITEM_PACKAGING_MAP[rawItemId];
  if (!pkg) return null;
  if (!ITEM_CATALOG[pkg.containerId]) return null;
  const innerId = pkg.innerItemId || itemId;
  if (!ITEM_CATALOG[innerId] && !LEGACY_PRODUCE_PRESETS[innerId] && !LEGACY_BRANCH_PRESETS[innerId]) return null;
  return pkg;
}

export function isRegisteredItemId(rawItemId: string): boolean {
  if (!rawItemId) return false;
  if (LEGACY_KITCHENWARE_PRESETS[rawItemId]) return true;
  if (LEGACY_PHONE_PRESETS[rawItemId]) return true;
  if (LEGACY_PRODUCE_PRESETS[rawItemId] || LEGACY_BRANCH_PRESETS[rawItemId]) return true;
  const itemId = resolveCanonicalSubstanceId(rawItemId);
  if (LEGACY_PRODUCE_PRESETS[itemId] || LEGACY_BRANCH_PRESETS[itemId]) return true;
  if (Boolean(ITEM_CATALOG[itemId] || ITEM_CATALOG[rawItemId])) return true;
  if (Boolean(LEGACY_DISCRETE_CONTAINER_ALIASES[itemId] || LEGACY_DISCRETE_CONTAINER_ALIASES[rawItemId])) return true;
  if (Boolean(getResolvedPackagingConfig(itemId))) return true;
  if (Boolean(getResolvedFluidContainerConfig(itemId))) return true;
  return false;
}

export function formatItemEffectSummary(rawItemId: string): string {
  const itemId = resolveCanonicalSubstanceId(rawItemId);
  const legacyProd = LEGACY_PRODUCE_PRESETS[rawItemId] || LEGACY_PRODUCE_PRESETS[itemId];
  const def = ITEM_CATALOG[legacyProd ? legacyProd.speciesId : itemId];
  if (def?.effects) {
    const parts: string[] = [];
    if (def.effects.hunger) parts.push(`${def.effects.hunger > 0 ? '+' : ''}${def.effects.hunger} сытость`);
    if (def.effects.thirst) parts.push(`${def.effects.thirst > 0 ? '+' : ''}${def.effects.thirst} жажда`);
    if (def.effects.health) parts.push(`${def.effects.health > 0 ? '+' : ''}${def.effects.health} здоровье`);
    if (def.effects.energy) parts.push(`${def.effects.energy > 0 ? '+' : ''}${def.effects.energy} бодрость`);
    if (parts.length > 0) return parts.join(', ');
  }
  const legacyBranch = LEGACY_BRANCH_PRESETS[rawItemId] || LEGACY_BRANCH_PRESETS[itemId];
  if (legacyBranch && legacyBranch.fruitSpeciesId) {
    const sp = PRODUCE_SPECIES_SPECS[legacyBranch.fruitSpeciesId];
    return `${legacyBranch.branchKindRu}: ${sp?.baseNameRu || legacyBranch.fruitSpeciesId} (${legacyBranch.fruitCount || 1} шт.)`;
  }
  const pkg = getResolvedPackagingConfig(itemId);
  if (pkg) {
    const innerId = pkg.innerItemId || itemId;
    const innerLegacy = LEGACY_PRODUCE_PRESETS[innerId];
    const innerDef = ITEM_CATALOG[innerLegacy ? innerLegacy.speciesId : innerId];
    if (innerDef) {
      return `${innerDef.nameRu}${pkg.countInside && pkg.countInside > 1 ? ` (${pkg.countInside} шт.)` : ''}`;
    }
  }
  const fluid = getResolvedFluidContainerConfig(itemId);
  if (fluid && fluid.liquidId && LIQUID_REGISTRY[fluid.liquidId]) {
    const isDry = isFluidStorageDryForm({ liquidId: fluid.liquidId, attributes: fluid.attributes });
    return `${LIQUID_REGISTRY[fluid.liquidId].nameRu} (${fluid.amountMl} ${isDry ? 'г' : 'мл'})`;
  }
  return def?.category === 'med' ? 'Медикамент' : def?.category === 'tool' ? 'Инструмент' : 'Предмет';
}

export interface PackageAttributesSpec {
  isOpen?: boolean;
  labelColor?: string;
  labelAccentColor?: string;
  labelPaperColor?: string;
  labelText?: string;
  containerTintColor?: string;
  packagingSize?: PackagingSize;
  packagingShape?: PackagingShape;
  materialFinish?: PackagingMaterialFinish;
  closureType?: PackagingClosureType;
  capColor?: string;
  capColorNameRu?: string;
  customNameRu?: string;
  customDescriptionRu?: string;
  originalCatalogId?: string;
}

function getOpenedPackageBaseNameRu(container: InventoryItem): string {
  const id = container.itemId;
  const baseDef = ITEM_CATALOG[id];
  if (id === 'tray_sealed_food_mini') return 'Вскрытый мини-лоток (0.25L)';
  if (id === 'tray_sealed_food_small') return 'Вскрытый малый пищевой лоток (0.375L)';
  if (id === 'tray_sealed_food' || id === 'tray_plastic_sealed') return 'Вскрытый пищевой лоток (0.6L)';
  if (id === 'tray_sealed_food_large') return 'Вскрытый большой пищевой лоток (1.08L)';
  if (id === 'vacuum_pack_mini') return 'Вскрытый мини вакуум-пакет (120ml)';
  if (id === 'vacuum_pack_small') return 'Вскрытый вакуумный пакет (0.5L)';
  if (id === 'vacuum_pack_medium') return 'Вскрытый вакуумный пакет (1.2L)';
  if (id === 'vacuum_pack_large') return 'Вскрытый большой вакуум-пакет (2.5L)';
  if (id === 'pouch_sealed_snack_mini') return 'Вскрытый мини дой-пак (210ml)';
  if (id === 'pouch_sealed_snack_small') return 'Вскрытый малый дой-пак (340ml)';
  if (id === 'pouch_sealed_snack') return 'Вскрытый стандартный дой-пак (550ml)';
  if (id === 'pouch_sealed_snack_large') return 'Вскрытый большой дой-пак (800ml)';
  if (id === 'egg_carton_10') return 'Открытая кассета для яиц (10 ячеек)';
  if (id === 'egg_carton_quail_18') return 'Открытый коррекс для перепелиных яиц';
  if (id === 'blister_pack_6') return 'Вскрытый малый блистер (6 ячеек)';
  if (id === 'blister_pack_10') return 'Вскрытый блистер для таблеток (10 ячеек)';
  if (id === 'takeout_box_mini') return 'Открытая мини-коробочка (250ml)';
  if (id === 'takeout_box_wok') return 'Открытая коробочка WOK (600ml)';
  if (id === 'lukoshko_mini') return 'Опустошённое мини-лукошко (115ml)';
  if (id === 'lukoshko_small') return 'Опустошённое малое лукошко (280ml)';
  if (id === 'lukoshko') return 'Опустошённое лукошко (700ml)';
  if (id === 'package_bag_xs') return 'Пустой фасовочный пакет XS (0.28L)';
  if (id === 'package_bag_mini') return 'Пустой мини-пакет (0.65L)';
  if (id === 'package_bag_small') return 'Пустой малый пакет (1.25L)';
  if (id === 'package_bag') return 'Пустой фасовочный пакет (2.5L)';
  if (id === 'package_bag_large') return 'Пустой большой фасовочный пакет (4.0L)';
  if (id === 'plastic_bag_small') return 'Пустой малый пакет-майка (5L)';
  if (id === 'plastic_bag') return 'Пустой пакет-майка (12L)';
  if (id === 'plastic_bag_large') return 'Пустой большой пакет-майка (18L)';
  if (id === 'detergent_box_small') return 'Открытая пачка стирального порошка (0.55L)';
  if (id === 'package_sachet_mini') return 'Вскрытый пакетик-саше (60ml)';
  if (id === 'pelmeni_pack_small') return 'Вскрытая малая пачка из-под пельменей';
  if (id === 'pelmeni_pack') return 'Вскрытая пачка из-под пельменей';
  if (id === 'pelmeni_pack_large') return 'Вскрытый большой мешок из-под пельменей';
  if (id === 'pelmeni_pack_box') return 'Открытая картонная пачка из-под пельменей';
  if (id.startsWith('chocolate_pack')) {
    const shapeRu =
      container.packagingShapeNameRu ||
      (container.packagingShape ? getChocolatePackagingShapeNameRu(container.packagingShape as ChocolatePackagingShape) : '');
    return shapeRu ? `Развёрнутая обёртка (${shapeRu})` : 'Развёрнутая упаковка от шоколадки';
  }
  if (id.startsWith('paper_packaging')) {
    const sz = container.packagingSize || baseDef?.packagingSize;
    const szLabel = sz === 'mini' ? 'Мини' : sz === 'small' ? 'Малая' : sz === 'large' ? 'Большая' : '';
    return szLabel ? `Открытая бумажная упаковка (${szLabel})` : 'Открытая бумажная упаковка';
  }
  if (id.startsWith('candy_pouch')) {
    const shapeRu =
      container.packagingShapeNameRu ||
      (container.packagingShape ? getCandyPackagingShapeNameRu(container.packagingShape as CandyPackagingShape) : '');
    return shapeRu ? `Вскрытая упаковка (${shapeRu})` : 'Вскрытая пластиковая упаковка';
  }
  const rawName = baseDef?.nameRu || 'Упаковка';
  if (rawName.toLowerCase().includes('вскрыт') || rawName.toLowerCase().includes('открыт')) {
    return rawName;
  }
  return `Вскрытая упаковка: ${rawName}`;
}

export function isPackageContainerItem(item: InventoryItem): boolean {
  const id = item.itemId;
  return (
    Boolean(item.singleUseContainer) ||
    Boolean(ITEM_CATALOG[id]?.singleUseContainer) ||
    Boolean(item.isOpen) ||
    id.startsWith('tray_sealed_food') ||
    id === 'tray_plastic_sealed' ||
    id.startsWith('vacuum_pack_') ||
    id.startsWith('pouch_sealed_snack') ||
    id.startsWith('paper_packaging') ||
    id.startsWith('candy_pouch') ||
    id.startsWith('chocolate_pack') ||
    id.startsWith('tea_pack_') ||
    id.startsWith('coffee_pack_') ||
    id.startsWith('pelmeni_pack') ||
    id.startsWith('egg_carton') ||
    id.startsWith('blister_pack') ||
    id.startsWith('takeout_box') ||
    id.startsWith('lukoshko') ||
    id.startsWith('package_bag') ||
    id.startsWith('detergent_box') ||
    id === 'package_sachet_mini'
  );
}

export function syncPackageContainerState(
  container: InventoryItem,
  customSealedNameRu?: string,
  customSealedDescRu?: string
): void {
  const baseDef = ITEM_CATALOG[container.itemId];
  container.isContainer = true;
  if (!container.contents) {
    container.contents = [];
  }
  if (container.packagingShape && !container.packagingShapeNameRu) {
    container.packagingShapeNameRu = container.itemId.startsWith('chocolate_pack')
      ? getChocolatePackagingShapeNameRu(container.packagingShape as ChocolatePackagingShape)
      : getCandyPackagingShapeNameRu(container.packagingShape as CandyPackagingShape);
  }

  const numInside = container.contents.length;
  const firstInner = numInside > 0 ? container.contents[0] : undefined;
  const singleInnerDef = firstInner ? ITEM_CATALOG[firstInner.itemId] : undefined;
  const innerTitle = firstInner
    ? firstInner.itemId === 'gummy_candy'
      ? 'Жевательный мармелад'
      : firstInner.itemId === 'pelmen'
      ? 'Пельмени'
      : firstInner.itemId === 'chocolate'
      ? 'Шоколад'
      : firstInner.nameRu || singleInnerDef?.nameRu || 'Предмет'
    : '';

  if (container.isOpen) {
    container.singleUseContainer = false;
    container.tornItemId = undefined;
    container.usable = numInside > 0 || Boolean(container.fluidStorage);
    const openedBaseTitle = getOpenedPackageBaseNameRu(container);
    if (numInside > 0) {
      const shortInnerLabel =
        firstInner?.itemId === 'gummy_candy'
          ? 'Мармелад'
          : firstInner?.itemId === 'pelmen'
          ? 'Пельмени'
          : firstInner?.itemId === 'chocolate'
          ? 'Шоколад'
          : innerTitle;
      container.nameRu = `${openedBaseTitle} (${shortInnerLabel}: ${numInside} шт)`;
      container.descriptionRu = `Вскрытая упаковка (${baseDef?.nameRu || openedBaseTitle}). Внутри: ${shortInnerLabel} (${numInside} шт.). Активируйте в активной руке (ПКМ / удержание) или откройте контейнер в инвентаре, чтобы достать содержимое.`;
    } else {
      container.nameRu = openedBaseTitle;
      container.descriptionRu = `Вскрытая пустая упаковка (${baseDef?.nameRu || openedBaseTitle}). Сохранила все атрибуты упаковки; можно положить предметы или налить жидкость.`;
    }
  } else {
    container.isOpen = false;
    container.singleUseContainer = baseDef?.singleUseContainer ?? true;
    container.usable = true;
    const baseTitle = baseDef?.nameRu || container.nameRu || 'Упаковка';
    if (numInside > 0 && firstInner) {
      container.nameRu =
        customSealedNameRu || `${baseTitle} (${innerTitle}${numInside > 1 ? ` x${numInside}` : ''})`;
      const actionHint = container.singleUseContainer
        ? 'Активируйте в активной руке (ПКМ / удержание) или используйте в инвентаре, чтобы вскрыть упаковку и достать содержимое.'
        : 'Откройте контейнер в инвентаре или активируйте в активной руке (ПКМ / удержание), чтобы достать содержимое поштучно.';
      const baseDesc = customSealedDescRu || baseDef?.descriptionRu || container.descriptionRu;
      if (firstInner.itemId === 'gummy_candy') {
        const shapeSummary = Array.from(
          new Set(container.contents.map(c => c.gummyAttributes?.shapeNameRu).filter(Boolean))
        ).join(', ');
        const flavorSummary = Array.from(
          new Set(container.contents.map(c => c.gummyAttributes?.flavorRu).filter(Boolean))
        ).join(', ');
        const netWeightGrams = Math.round(
          container.contents.reduce((sum, c) => sum + (c.weight || 0) * 1000, 0)
        );
        container.descriptionRu = `${baseDesc} Внутри: ${numInside} шт. (~${netWeightGrams} г нетто; ${shapeSummary || innerTitle}${flavorSummary ? `; вкусы: ${flavorSummary}` : ''}). ${actionHint}`;
      } else if (firstInner.itemId === 'pelmen') {
        const shapeSummary = Array.from(
          new Set(container.contents.map(c => c.pelmenAttributes?.shapeNameRu).filter(Boolean))
        ).join(', ');
        const fillingSummary = Array.from(
          new Set(container.contents.map(c => c.pelmenAttributes?.fillingRu).filter(Boolean))
        ).join('; ');
        const netWeightGrams = Math.round(
          container.contents.reduce((sum, c) => sum + (c.weight || 0) * 1000, 0)
        );
        container.descriptionRu = `${baseDesc} Внутри: ${numInside} шт. (~${netWeightGrams} г нетто; форма: ${shapeSummary || 'классическая'}${fillingSummary ? `; начинка: ${fillingSummary}` : ''}). ${actionHint}`;
      } else if (firstInner.itemId === 'chocolate') {
        const shapeSummary = Array.from(
          new Set(container.contents.map(c => c.chocolateAttributes?.shapeNameRu).filter(Boolean))
        ).join(', ');
        const outerSummary = Array.from(
          new Set(container.contents.map(c => c.chocolateAttributes?.outerMaterialRu).filter(Boolean))
        ).join('; ');
        const innerSummary = Array.from(
          new Set(container.contents.map(c => c.chocolateAttributes?.innerMaterialRu).filter(Boolean))
        ).join('; ');
        const netWeightGrams = Math.round(
          container.contents.reduce((sum, c) => sum + (c.weight || 0) * 1000, 0)
        );
        container.descriptionRu = `${baseDesc} Внутри: ${numInside} шт. (~${netWeightGrams} г нетто; форма: ${shapeSummary || 'плитка'}${outerSummary ? `; внешняя часть: ${outerSummary}` : ''}${innerSummary ? `; внутри: ${innerSummary}` : ''}). ${actionHint}`;
      } else {
        container.descriptionRu = `${baseDesc} Внутри: ${innerTitle} (${numInside} шт.). ${actionHint}`;
      }
    } else {
      container.nameRu = customSealedNameRu || baseTitle;
      container.descriptionRu = customSealedDescRu || baseDef?.descriptionRu || container.descriptionRu;
    }
  }

  if (container.fluidStorage) {
    if (!container.fluidStorage.attributes) container.fluidStorage.attributes = {};
    container.fluidStorage.attributes.isOpened = Boolean(container.isOpen);
    if (container.fluidStorage.currentMl > 0 && container.fluidStorage.liquidId) {
      syncItemContainerProperties(container);
    } else {
      container.weight = getFluidContainerWeight(container);
      container.volume = getFluidContainerVolume(container);
    }
  }

  if (firstInner && typeof firstInner.temperature === 'number') {
    container.temperature = firstInner.temperature;
    container.heatLossRate = firstInner.heatLossRate;
    container.surfaceTemperature = calculateSurfaceTemperature(
      firstInner.temperature,
      20.0,
      container.heatRetention ?? 0.4
    );
  }
  normalizeItemAttributes(container);
}

export function createFilledPackage(
  containerId: string,
  innerItems: InventoryItem[],
  attrs?: PackageAttributesSpec
): InventoryItem {
  const container = createItem(containerId, 1, undefined, true);
  if (attrs?.originalCatalogId) {
    container.originalCatalogId = attrs.originalCatalogId;
  }
  if (attrs?.labelColor) {
    container.labelColor = attrs.labelColor;
  }
  if (attrs?.labelAccentColor) {
    container.labelAccentColor = attrs.labelAccentColor;
  }
  if (attrs?.labelPaperColor) {
    container.labelPaperColor = attrs.labelPaperColor;
  }
  if (attrs?.labelText) {
    container.labelText = attrs.labelText;
  }
  if (attrs?.containerTintColor) {
    container.containerTintColor = attrs.containerTintColor;
  }
  if (attrs?.packagingSize) {
    container.packagingSize = attrs.packagingSize;
  }
  if (attrs?.packagingShape) {
    container.packagingShape = attrs.packagingShape;
    container.packagingShapeNameRu = container.itemId.startsWith('chocolate_pack')
      ? getChocolatePackagingShapeNameRu(attrs.packagingShape as ChocolatePackagingShape)
      : getCandyPackagingShapeNameRu(attrs.packagingShape as CandyPackagingShape);
  }
  if (attrs?.materialFinish) {
    container.materialFinish = attrs.materialFinish;
  }
  if (attrs?.closureType) {
    container.closureType = attrs.closureType;
  }
  if (attrs?.capColor) {
    container.capColor = attrs.capColor;
  }
  container.isOpen = Boolean(attrs?.isOpen);
  container.contents = innerItems.map(it => normalizeItemAttributes({ ...it, count: 1, maxStack: 1 }));
  syncPackageContainerState(container, attrs?.customNameRu, attrs?.customDescriptionRu);
  return normalizeItemAttributes(container);
}

export function createPackagedItem(rawItemId: string, count: number = 1): InventoryItem {
  const itemId = resolveCanonicalSubstanceId(rawItemId);
  const packInfo = getResolvedPackagingConfig(itemId);
  if (packInfo) {
    const innerId = packInfo.innerItemId || itemId;
    const numInside = packInfo.countInside !== undefined ? packInfo.countInside : count;
    const innerItems: InventoryItem[] = [];
    for (let i = 0; i < numInside; i++) {
      if (innerId === 'gummy_candy') {
        const preset =
          packInfo.innerGummyPresets && packInfo.innerGummyPresets.length > 0
            ? packInfo.innerGummyPresets[i % packInfo.innerGummyPresets.length]
            : undefined;
        innerItems.push(createGummyCandy(preset));
      } else if (innerId === 'pelmen') {
        const pelmenPreset =
          packInfo.innerPelmenPresets && packInfo.innerPelmenPresets.length > 0
            ? packInfo.innerPelmenPresets[i % packInfo.innerPelmenPresets.length]
            : undefined;
        innerItems.push(createPelmen(pelmenPreset));
      } else if (innerId === 'chocolate') {
        const chocoPreset =
          packInfo.innerChocolatePresets && packInfo.innerChocolatePresets.length > 0
            ? packInfo.innerChocolatePresets[i % packInfo.innerChocolatePresets.length]
            : undefined;
        innerItems.push(createChocolate(chocoPreset));
      } else {
        const inner = createItem(innerId, 1, undefined, true);
        if (packInfo.innerProduceOverrides) {
          applyProduceAttributesToItem(inner, packInfo.innerProduceOverrides);
          normalizeItemAttributes(inner);
        }
        if (packInfo.innerMeatOverrides) {
          applyMeatAttributesToItem(inner, packInfo.innerMeatOverrides);
          normalizeItemAttributes(inner);
        }
        innerItems.push(inner);
      }
    }
    return createFilledPackage(packInfo.containerId, innerItems, {
      isOpen: false,
      labelColor: packInfo.labelColor,
      labelAccentColor: packInfo.labelAccentColor,
      labelPaperColor: packInfo.labelPaperColor,
      labelText: packInfo.labelText,
      containerTintColor: packInfo.containerTintColor,
      packagingSize: packInfo.packagingSize,
      packagingShape: packInfo.packagingShape,
      materialFinish: packInfo.materialFinish,
      closureType: packInfo.closureType,
      capColor: packInfo.capColor,
      customNameRu: packInfo.customNameRu,
      customDescriptionRu: packInfo.customDescriptionRu,
      originalCatalogId: itemId
    });
  }
  return createItem(itemId, count, undefined, true);
}

/**
 * Instantiates a real InventoryItem directly from an explicit map-driven shop entry:
 * - If `entry.contents` is specified -> builds the container (`entry.itemId`) with those raw inner items inside.
 * - If `entry.fluidStorage` is specified -> builds the raw container (`entry.itemId`) and fills its `fluidStorage`.
 * - Otherwise -> builds the raw base item (`entry.itemId`) directly from ITEM_CATALOG (or falls back to legacy packaging only for non-catalog alias IDs).
 */
function applyShopItemAttributes(target: InventoryItem, attrs: UnifiedAttributes): void {
  target.attributes = { ...(target.attributes || {}), ...attrs };
  if (attrs.labelColor) target.labelColor = attrs.labelColor;
  if (attrs.labelAccentColor) target.labelAccentColor = attrs.labelAccentColor;
  if (attrs.labelPaperColor) target.labelPaperColor = attrs.labelPaperColor;
  if (attrs.labelText) target.labelText = attrs.labelText;
  const portionKindRu: Record<string, string> = {
    tea_bag_single: 'Чайный пакетик',
    tea_pyramid_single: 'Чайная пирамидка',
    tea_puerh_mini: 'Мини-точа пуэра',
    coffee_drip_single: 'Дрип-пакет кофе',
    coffee_capsule_single: 'Кофейная капсула',
    coffee_stick_single: 'Стик',
    coffee_sachet_single: 'Саше кофе'
  };
  const kindLabel = portionKindRu[target.itemId];
  if (kindLabel) {
    if (attrs.varietyRu) {
      target.nameRu = `${kindLabel}: ${attrs.varietyRu}`;
    }
    const details: string[] = [];
    const ing = Array.isArray(attrs.ingredients)
      ? attrs.ingredients.join(', ')
      : attrs.ingredients;
    if (ing) details.push(`Состав: ${ing}`);
    if (attrs.flavorRu) details.push(`Вкус: ${attrs.flavorRu}`);
    const brewHint =
      target.itemId === 'coffee_capsule_single'
        ? 'Для капсульной кофемашины.'
        : target.itemId === 'coffee_stick_single' || target.itemId === 'coffee_sachet_single'
        ? 'Полностью растворяется в горячей воде.'
        : 'Опустите в кружку или чайник с горячей водой.';
    details.push(brewHint);
    target.descriptionRu = details.join('. ');
    if (attrs.customEffects) {
      target.effects = { ...(target.effects || {}), ...attrs.customEffects };
    }
  }
  normalizeItemAttributes(target);
}

export function createItemFromShopEntry(entry: MapShopCatalogEntry): InventoryItem {
  if (entry.contents && entry.contents.length > 0) {
    const innerItems: InventoryItem[] = [];
    for (const spec of entry.contents) {
      const qty = Math.max(1, Math.round(spec.count ?? 1));
      for (let i = 0; i < qty; i++) {
        let inner: InventoryItem;
        if (spec.itemId === 'gummy_candy') {
          inner = createGummyCandy(spec.gummyAttributes);
        } else if (spec.itemId === 'pelmen') {
          inner = createPelmen(spec.pelmenAttributes);
        } else if (spec.itemId === 'chocolate') {
          inner = createChocolate(spec.chocolateAttributes);
        } else {
          inner = createItem(spec.itemId, 1, undefined, true);
          if (spec.kitchenwareAttributes) {
            applyKitchenwareAttributesToItem(inner, spec.kitchenwareAttributes);
          }
          if (spec.phonePresetId || spec.phoneAttributes) {
            applyPhoneAttributesToItem(inner, spec.phoneAttributes, spec.phonePresetId);
          }
          if (spec.hardwareAttributes) {
            applyHardwareAttributesToItem(inner, spec.hardwareAttributes);
          }
          if (spec.produceAttributes) {
            applyProduceAttributesToItem(inner, spec.produceAttributes);
            normalizeItemAttributes(inner);
          }
          if (spec.branchAttributes) {
            applyBranchAttributesToItem(inner, spec.branchAttributes);
            normalizeItemAttributes(inner);
          }
          if (spec.meatAttributes) {
            applyMeatAttributesToItem(inner, spec.meatAttributes);
            normalizeItemAttributes(inner);
          }
          if (spec.doughAttributes) {
            applyDoughAttributesToItem(inner, buildDefaultDoughAttributes(spec.doughAttributes));
            normalizeItemAttributes(inner);
          }
          if (spec.culinaryMassAttributes) {
            applyCulinaryMassAttributesToItem(inner, buildCulinaryMassAttributesFromOverrides(spec.culinaryMassAttributes));
            normalizeItemAttributes(inner);
          }
          if (spec.rollingPinAttributes) {
            applyRollingPinAttributesToItem(inner, spec.rollingPinAttributes);
            normalizeItemAttributes(inner);
          }
          if (spec.attributes) {
            applyShopItemAttributes(inner, spec.attributes);
          }
          if (spec.cookMethod !== undefined) inner.cookMethod = spec.cookMethod;
          if (spec.cookProgress !== undefined) inner.cookProgress = spec.cookProgress;
          if (spec.brownLevel !== undefined) inner.brownLevel = spec.brownLevel;
          if (spec.charLevel !== undefined) inner.charLevel = spec.charLevel;
          if (spec.wetness !== undefined) inner.wetness = spec.wetness;
          if (spec.soakedLiquidId !== undefined) inner.soakedLiquidId = spec.soakedLiquidId;
          if (spec.soakedLiquidNameRu !== undefined) inner.soakedLiquidNameRu = spec.soakedLiquidNameRu;
          if (spec.soakedColor !== undefined) inner.soakedColor = spec.soakedColor;
          if (spec.infusionProgress !== undefined) inner.infusionProgress = spec.infusionProgress;
          if (spec.sauteSeasonings !== undefined) inner.sauteSeasonings = [...spec.sauteSeasonings];
        }
        innerItems.push(inner);
      }
    }
    return createFilledPackage(entry.itemId, innerItems, {
      isOpen: Boolean(entry.isOpen),
      labelColor: entry.labelColor,
      labelAccentColor: entry.labelAccentColor,
      labelPaperColor: entry.labelPaperColor,
      labelText: entry.labelText,
      containerTintColor: entry.containerTintColor,
      packagingSize: entry.packagingSize,
      packagingShape: entry.packagingShape,
      materialFinish: entry.materialFinish,
      closureType: entry.closureType,
      capColor: entry.capColor,
      customNameRu: entry.nameRu,
      customDescriptionRu: entry.description,
      originalCatalogId: entry.originalCatalogId
    });
  }

  if (entry.fluidStorage) {
    const container = createItem(entry.itemId, 1, undefined, true);
    const cfg = getContainerConfig(entry.itemId);
    const maxMl = entry.fluidStorage.maxMl ?? cfg?.maxMl ?? Math.max(500, entry.fluidStorage.currentMl || 500);
    const catalogFluid = entry.originalCatalogId ? getResolvedFluidContainerConfig(entry.originalCatalogId) : null;
    const attrs =
      catalogFluid?.attributes || entry.fluidStorage.attributes
        ? { ...(catalogFluid?.attributes || {}), ...(entry.fluidStorage.attributes || {}) }
        : undefined;
    container.fluidStorage = {
      liquidId: (entry.fluidStorage.liquidId as LiquidId | null) ?? null,
      currentMl: Math.max(0, entry.fluidStorage.currentMl || 0),
      maxMl,
      emptyWeightKg: cfg?.emptyWeightKg ?? container.weight,
      baseItemNameRu: cfg?.nameRu || container.nameRu,
      baseItemNameEn: cfg?.name || container.name,
      attributes: attrs as FluidSubstanceAttributes | undefined
    };
    if (entry.originalCatalogId) {
      container.originalCatalogId = entry.originalCatalogId;
    }
    if (entry.isOpen !== undefined) {
      container.isOpen = entry.isOpen;
    }
    if (entry.labelColor) {
      container.labelColor = entry.labelColor;
    }
    if (entry.labelAccentColor) {
      container.labelAccentColor = entry.labelAccentColor;
    }
    if (entry.labelPaperColor) {
      container.labelPaperColor = entry.labelPaperColor;
    }
    if (entry.labelText) {
      container.labelText = entry.labelText;
    }
    if (entry.containerTintColor) {
      container.containerTintColor = entry.containerTintColor;
    }
    if (entry.packagingSize) {
      container.packagingSize = entry.packagingSize;
    }
    if (entry.packagingShape) {
      container.packagingShape = entry.packagingShape;
    }
    if (entry.materialFinish) {
      container.materialFinish = entry.materialFinish;
    }
    if (entry.closureType) {
      container.closureType = entry.closureType;
    }
    if (entry.capColor) {
      container.capColor = entry.capColor;
    }
    if (entry.capColorNameRu) {
      container.capColorNameRu = entry.capColorNameRu;
    }
    if (entry.labelColorNameRu) {
      container.labelColorNameRu = entry.labelColorNameRu;
    }
    container.maxStack = 1;
    container.usable = true;
    container.portions = undefined;
    container.maxPortions = undefined;
    if (attrs?.medicalEffectId) {
      container.category = 'med';
    }
    if (container.fluidStorage.liquidId === 'antifreeze') {
      container.fluidLiters = 5.0;
      container.maxFluidLiters = 5.0;
      container.fluidType = 'coolant';
    } else if (container.fluidStorage.liquidId === 'motor_oil') {
      container.fluidLiters = 4.0;
      container.maxFluidLiters = 4.0;
      container.fluidType = 'oil';
    }
    if (entry.kitchenwareAttributes) {
      applyKitchenwareAttributesToItem(container, entry.kitchenwareAttributes);
    }
    const isHybrid = canContainerHoldHybridContents(container.itemId);
    container.isContainer = isHybrid ? true : !container.fluidStorage.liquidId && Boolean(ITEM_CATALOG[container.itemId]?.isContainer);
    if (isHybrid) {
      const effectiveMaxMl = container.fluidStorage.maxMl || maxMl;
      container.contents = container.contents || [];
      container.containerCapacityL = Number((effectiveMaxMl / 1000).toFixed(3));
      container.maxContainedItemVolumeL = getHybridMaxItemVolumeL(container.itemId, effectiveMaxMl);
      container.maxContainedWeightKg = Number(Math.max(2.0, (effectiveMaxMl / 1000) * 2.5).toFixed(2));
    }
    syncItemContainerProperties(container);
    initItemThermalProperties(container, 20.0);
    return normalizeItemAttributes(container);
  }

  // Standalone item in ITEM_CATALOG or legacy kitchenware/phone/produce/branch preset -> spawn strictly raw (no surprise auto-packaging!)
  if (
    ITEM_CATALOG[entry.itemId] ||
    LEGACY_KITCHENWARE_PRESETS[entry.itemId] ||
    LEGACY_PHONE_PRESETS[entry.itemId] ||
    LEGACY_PRODUCE_PRESETS[entry.itemId] ||
    LEGACY_BRANCH_PRESETS[entry.itemId]
  ) {
    const raw = createItem(entry.itemId, 1, undefined, true);
    if (entry.kitchenwareAttributes) {
      applyKitchenwareAttributesToItem(raw, entry.kitchenwareAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.phonePresetId || entry.phoneAttributes) {
      applyPhoneAttributesToItem(raw, entry.phoneAttributes, entry.phonePresetId);
      normalizeItemAttributes(raw);
    }
    if (entry.hardwareAttributes) {
      applyHardwareAttributesToItem(raw, entry.hardwareAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.produceAttributes) {
      applyProduceAttributesToItem(raw, entry.produceAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.branchAttributes) {
      applyBranchAttributesToItem(raw, entry.branchAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.meatAttributes) {
      applyMeatAttributesToItem(raw, entry.meatAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.doughAttributes) {
      applyDoughAttributesToItem(raw, buildDefaultDoughAttributes(entry.doughAttributes));
      normalizeItemAttributes(raw);
    }
    if (entry.culinaryMassAttributes) {
      applyCulinaryMassAttributesToItem(raw, buildCulinaryMassAttributesFromOverrides(entry.culinaryMassAttributes));
      if (entry.nameRu) raw.nameRu = entry.nameRu;
      if (entry.description) raw.descriptionRu = entry.description;
      normalizeItemAttributes(raw);
    }
    if (entry.rollingPinAttributes) {
      applyRollingPinAttributesToItem(raw, entry.rollingPinAttributes);
      normalizeItemAttributes(raw);
    }
    if (entry.attributes) {
      applyShopItemAttributes(raw, entry.attributes);
    }
    if (entry.labelColor) raw.labelColor = entry.labelColor;
    if (entry.labelAccentColor) raw.labelAccentColor = entry.labelAccentColor;
    if (entry.labelPaperColor) raw.labelPaperColor = entry.labelPaperColor;
    if (entry.labelText) raw.labelText = entry.labelText;
    if (entry.containerTintColor) raw.containerTintColor = entry.containerTintColor;
    if (entry.packagingSize) raw.packagingSize = entry.packagingSize;
    if (entry.packagingShape) raw.packagingShape = entry.packagingShape;
    if (entry.materialFinish) raw.materialFinish = entry.materialFinish;
    if (entry.closureType) raw.closureType = entry.closureType;
    if (entry.capColor) raw.capColor = entry.capColor;
    if (entry.isOpen !== undefined) raw.isOpen = entry.isOpen;
    if (
      entry.nameRu &&
      (entry.itemId === 'toilet_paper_roll' ||
        entry.itemId === 'soap_bar' ||
        entry.itemId === 'toothbrush' ||
        entry.itemId === 'dish_sponge' ||
        entry.itemId === 'wet_wipes_pack' ||
        entry.itemId === 'foil_roll' ||
        entry.itemId === 'matches_box' ||
        entry.itemId === 'battery_aa')
    ) {
      raw.nameRu = entry.nameRu;
      if (entry.description) raw.descriptionRu = entry.description;
    }
    return raw;
  }

  // Fallback for legacy alias entries from old custom maps
  return createPackagedItem(entry.itemId, 1);
}

export interface PackagedShopPurchaseResult {
  outputItems: InventoryItem[];
  produceBagsCount: number;
  packedProduceCount: number;
  carrierBagsCount: number;
  packedIntoCarrierCount: number;
}

/**
 * Packages bought shop items for checkout:
 * 1) Loose piece produce (vegetables, fruits, citrus, berries, mushrooms, herbs, bunches)
 *    are grouped by species/form and packed into transparent cellophane bags (`package_bag`)
 *    instead of dropping 1 by 1 onto the counter.
 * 2) If the buyer purchased one or more shopping bags (`plastic_bag`), all goods
 *    (including cellophane produce bags) are packed into those carrier bags up to capacity.
 */
export function packagePurchasedShopItems(entries: MapShopCatalogEntry[]): PackagedShopPurchaseResult {
  const carrierBags: InventoryItem[] = [];
  const otherGoods: InventoryItem[] = [];
  const produceOrder: string[] = [];
  const produceGroups = new Map<string, InventoryItem[]>();

  for (const entry of entries) {
    if (!entry || entry.itemId === 'fuel_order' || entry.fuelPumpId) continue;
    const item = createItemFromShopEntry(entry);

    const isEmptyCarrierBag =
      item.itemId === 'plastic_bag' &&
      !(item.contents && item.contents.length > 0) &&
      !(item.fluidStorage && item.fluidStorage.currentMl > 0);
    if (isEmptyCarrierBag) {
      carrierBags.push(item);
      continue;
    }

    const isLooseProduce =
      !item.isContainer &&
      !item.fluidStorage &&
      !(item.contents && item.contents.length > 0) &&
      Boolean(item.produceAttributes || item.branchAttributes);

    if (isLooseProduce) {
      const groupKey = item.produceAttributes
        ? `p:${item.produceAttributes.speciesId}:${item.produceAttributes.cutForm || 'whole'}`
        : `b:${item.branchAttributes?.attachedFruit?.fruitAttributes?.speciesId || item.itemId}`;
      let group = produceGroups.get(groupKey);
      if (!group) {
        group = [];
        produceGroups.set(groupKey, group);
        produceOrder.push(groupKey);
      }
      group.push(item);
      continue;
    }

    otherGoods.push(item);
  }

  // 1. Pack loose produce into cellophane bags (optimally sized package_bag_xs / mini / small / package_bag / large)
  const produceOutput: InventoryItem[] = [];
  let produceBagsCount = 0;
  let packedProduceCount = 0;

  function createOptimalProduceBag(batchVolumeL: number): InventoryItem {
    let bagId = 'package_bag_small';
    if (batchVolumeL <= 0.22) {
      bagId = 'package_bag_xs';
    } else if (batchVolumeL <= 0.52) {
      bagId = 'package_bag_mini';
    } else if (batchVolumeL <= 1.05) {
      bagId = 'package_bag_small';
    } else if (batchVolumeL <= 2.10) {
      bagId = 'package_bag';
    } else {
      bagId = 'package_bag_large';
    }
    const bag = createItem(bagId, 1, undefined, true);
    bag.materialFinish = 'transparent';
    bag.closureType = 'wire_twist';
    bag.labelPaperColor = '#ffffff';
    return normalizeItemAttributes(bag);
  }

  for (const key of produceOrder) {
    const pieces = produceGroups.get(key) || [];
    const totalVolume = pieces.reduce((sum, p) => sum + getItemTotalVolume(p), 0);
    let currentBag: InventoryItem | null = null;

    for (const piece of pieces) {
      if (!currentBag) {
        currentBag = createOptimalProduceBag(totalVolume);
      }
      const res = addItemToContainer(currentBag, piece);
      if (res.success) {
        packedProduceCount++;
      } else {
        if (currentBag.contents && currentBag.contents.length > 0) {
          produceOutput.push(currentBag);
          produceBagsCount++;
          const remainingVol = getItemTotalVolume(piece);
          const nextBag = createOptimalProduceBag(remainingVol);
          const retry = addItemToContainer(nextBag, piece);
          if (retry.success) {
            currentBag = nextBag;
            packedProduceCount++;
          } else {
            currentBag = null;
            produceOutput.push(piece);
          }
        } else {
          // Oversized item (e.g. giant whole watermelon) stays unbagged
          currentBag = null;
          produceOutput.push(piece);
        }
      }
    }

    if (currentBag && currentBag.contents && currentBag.contents.length > 0) {
      produceOutput.push(currentBag);
      produceBagsCount++;
    }
  }

  const goodsToPack = [...otherGoods, ...produceOutput];

  // 2. If carrier bags (`plastic_bag`) were purchased, pack goods inside them
  if (carrierBags.length === 0) {
    return {
      outputItems: goodsToPack,
      produceBagsCount,
      packedProduceCount,
      carrierBagsCount: 0,
      packedIntoCarrierCount: 0
    };
  }

  const overflowItems: InventoryItem[] = [];
  let packedIntoCarrierCount = 0;

  for (const good of goodsToPack) {
    let placed = false;
    for (const bag of carrierBags) {
      const res = addItemToContainer(bag, good);
      if (res.success) {
        placed = true;
        packedIntoCarrierCount++;
        break;
      }
    }
    if (!placed) {
      overflowItems.push(good);
    }
  }

  return {
    outputItems: [...carrierBags, ...overflowItems],
    produceBagsCount,
    packedProduceCount,
    carrierBagsCount: carrierBags.length,
    packedIntoCarrierCount
  };
}

export function applyMedicalEffectById(
  player: Player,
  medId: string,
  targetInjuryId?: string
): { applied: boolean; errorMsg?: string } {
  if (!player.bodyState) return { applied: false };
  if (medId === 'bandage') {
    const res = applyBandage(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Этот бинт нельзя применить к этой травме' };
    if (res) triggerPlayerActionAnim(player, 'med_bandage', 1.4, medId);
    return { applied: res };
  }
  if (medId === 'splint') {
    const res = applySplint(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Шину можно наложить только на свежий перелом' };
    if (res) triggerPlayerActionAnim(player, 'med_bandage', 1.5, medId);
    return { applied: res };
  }
  if (medId === 'medical_patch' || medId === 'patch_bactericidal_single') {
    const res = applyMedicalPatch(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Пластырь не подходит для этой травмы' };
    if (res) triggerPlayerActionAnim(player, 'med_bandage', 1.1, medId);
    return { applied: res };
  }
  if (medId === 'antiseptic') {
    const res = applyAntiseptic(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Антисептик не подходит для этой травмы' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: res };
  }
  if (medId === 'panthenol' || medId === 'panthenol_spray' || medId === 'panthenol_foam') {
    const res = applyPanthenolSpray(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Пантенол подходит только для ожогов и ссадин' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.2, 'panthenol');
    return { applied: res };
  }
  if (medId === 'spasatel_ointment') {
    const res = applySpasatelOintment(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Мазь подходит только для ожогов, ушибов и ссадин' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.2, medId);
    return { applied: res };
  }
  if (medId === 'zelenka') {
    const res = applyZelenka(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Зелёнка не подходит для этой травмы' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: res };
  }
  if (medId === 'iodine') {
    const res = applyIodine(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Йод не подходит для этой травмы' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: res };
  }
  if (medId === 'diclofenac_gel') {
    const res = applyDiclofenacGel(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Диклофенак подходит для ушибов и растяжений' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.2, medId);
    return { applied: res };
  }
  if (medId === 'hydrogen_peroxide') {
    const res = applyHydrogenPeroxide(player, targetInjuryId);
    if (!res && targetInjuryId) return { applied: false, errorMsg: 'Перекись подходит для ран и ссадин' };
    if (res) triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: res };
  }
  if (medId === 'ammonia_spirit') {
    applyAmmoniaSpirit(player);
    triggerPlayerActionAnim(player, 'med_pills', 1.0, medId);
    return { applied: true };
  }
  if (medId === 'balm_star') {
    applyBalmStar(player);
    triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: true };
  }
  if (medId === 'activated_charcoal' || medId === 'pill_charcoal_single') {
    applyActivatedCharcoal(player);
    triggerPlayerActionAnim(player, 'med_pills', 1.0, medId);
    return { applied: true };
  }
  if (medId === 'valerian_drops') {
    applyValerianDrops(player);
    triggerPlayerActionAnim(player, 'drinking', 1.1, medId);
    return { applied: true };
  }
  if (medId === 'medkit') {
    applyMedkit(player);
    triggerPlayerActionAnim(player, 'med_bandage', 1.6, medId);
    return { applied: true };
  }
  if (medId === 'painkillers' || medId === 'pill_painkiller_single' || medId === 'pill_antipyretic_single') {
    administerMedication(player, 'painkillers');
    triggerPlayerActionAnim(player, 'med_pills', 1.0, medId);
    return { applied: true };
  }
  if (medId === 'morphine') {
    administerMedication(player, 'morphine');
    triggerPlayerActionAnim(player, 'med_spray', 1.1, medId);
    return { applied: true };
  }
  if (medId === 'vitamins' || medId === 'pill_vitamin_single') {
    player.needs.energy = Math.min(100, player.needs.energy + 4);
    administerMedication(player, 'vitamins');
    triggerPlayerActionAnim(player, 'med_pills', 1.0, medId);
    return { applied: true };
  }
  return { applied: false };
}

export function isDirectConsumePackagePiece(sample: InventoryItem | null | undefined): boolean {
  if (!sample) return false;
  const isExtractableOnly =
    sample.itemId === 'egg_chicken_single' ||
    sample.itemId === 'egg_quail_single' ||
    sample.itemId === 'pelmen' ||
    sample.itemId === 'chocolate' ||
    sample.itemId === 'tea_bag_single' ||
    sample.itemId === 'tea_pyramid_single' ||
    sample.itemId === 'tea_puerh_mini' ||
    sample.itemId === 'coffee_drip_single' ||
    sample.itemId === 'coffee_capsule_single' ||
    sample.itemId === 'coffee_stick_single' ||
    sample.itemId === 'coffee_sachet_single';
  if (isExtractableOnly) return false;
  const sampleDef = ITEM_CATALOG[sample.itemId];
  return Boolean(
    sampleDef?.isDirectPiece ||
    sample.itemId.startsWith('pill_') ||
    sample.itemId.endsWith('_single') ||
    sample.itemId === 'gummy_candy' ||
    sample.itemId === 'popcorn_handful' ||
    sample.itemId === 'nutmeg_whole_seeds'
  );
}

export function unpackSingleUseContainer(
  player: Player,
  container: InventoryItem,
  world?: GameWorld,
  onContainerConsumed?: () => void,
  targetInjuryId?: string
): { success: boolean; message: string } {
  const def = ITEM_CATALOG[container.itemId];
  const isCurrentlySealed = !container.isOpen && Boolean(
    container.singleUseContainer ??
    def?.singleUseContainer ??
    ((container.itemId.startsWith('paper_packaging') || container.itemId.startsWith('candy_pouch') || container.itemId.startsWith('chocolate_pack') || container.itemId.startsWith('tea_pack_') || container.itemId.startsWith('coffee_pack_')) && !container.itemId.includes('_open'))
  );

  if (container.contents && container.contents.length > 0) {
    // STEP 1: Unsealing any package with contents opens it in-place without dumping items into pockets.
    if (isCurrentlySealed) {
      container.isOpen = true;
      if (container.fluidStorage) {
        if (!container.fluidStorage.attributes) container.fluidStorage.attributes = {};
        container.fluidStorage.attributes.isOpened = true;
      }
      syncPackageContainerState(container);
      triggerPlayerActionAnim(player, 'unpacking', 0.95, container.itemId);
      sound.playUseItem();
      const openMsg = `Упаковка вскрыта: ${container.nameRu}. Теперь содержимое можно доставать или употреблять.`;
      addPlayerNotification(player, openMsg, 'pickup');
      return { success: true, message: openMsg };
    }

    // STEP 2: Package is already open -> consume/apply 1 direct piece or extract 1 piece safely (respecting stacks).
    const sample = container.contents[container.contents.length - 1];
    if (sample && isDirectConsumePackagePiece(sample)) {
      if (sample.category === 'food' && (player.needs.fullness || 0) >= 98) {
        addPlayerNotification(player, 'Вы слишком сыты. Подождите, пока переварится.', 'warning');
        return { success: false, message: 'Слишком сытно' };
      }
      if (sample.category === 'med' && player.bodyState) {
        const medRes = applyMedicalEffectById(player, sample.itemId, targetInjuryId);
        if (!medRes.applied && medRes.errorMsg) {
          return { success: false, message: medRes.errorMsg };
        }
      }
      const inner = removeItemFromContainer(container, container.contents.length - 1, 1);
      if (inner) {
        const fx = inner.effects || {};
        if (fx.health) player.needs.health = Math.min(100, Math.max(0, player.needs.health + fx.health));
        const innerDef = ITEM_CATALOG[inner.itemId];
        const fGain = inner.category === 'food' ? (inner.fullnessPerBite ?? innerDef?.fullnessPerBite ?? 3) : 0;
        ingestNutritionAndFluid(player, {
          hungerGain: fx.hunger,
          thirstGain: fx.thirst,
          energyGain: fx.energy,
          sleepinessGain: fx.sleepiness,
          fullnessGain: fGain,
          isLiquid: inner.category === 'drink'
        });
        if (inner.category === 'food') {
          soothePanic(player, 15);
          applyConsumptionThermodynamics(player, inner.temperature ?? container.temperature ?? 20.0, inner.nameRu, false);
          triggerPlayerActionAnim(player, 'eating', 1.1, inner.itemId);
          sound.playEat();
        } else {
          soothePanic(player, 25);
          triggerPlayerActionAnim(player, 'med_pills', 1.0, inner.itemId);
          sound.playUseItem();
        }

        container.isOpen = true;
        syncPackageContainerState(container);
        const remCount = container.contents ? container.contents.reduce((sum, it) => sum + (it.count || 1), 0) : 0;
        if (remCount > 0) {
          const notif = `${inner.nameRu} (осталось в упаковке: ${remCount} шт)`;
          addPlayerNotification(player, notif, inner.category === 'food' ? 'food' : 'heal');
          return { success: true, message: notif };
        } else {
          const notif = `Использовано последнее: ${inner.nameRu}. Осталась вскрытая упаковка: ${container.nameRu}.`;
          addPlayerNotification(player, notif, 'info');
          return { success: true, message: notif };
        }
      }
    }

    const pieceItem = removeItemFromContainer(container, container.contents.length - 1, 1);
    if (pieceItem) {
      container.isOpen = true;
      syncPackageContainerState(container);
      triggerPlayerActionAnim(player, 'unpacking', 0.75, pieceItem.itemId);
      const added = addItemToPlayer(player, pieceItem);
      if (!added && world) {
        if (!world.groundItems) world.groundItems = [];
        const angle = player.angle || 0;
        world.groundItems.push({
          id: `ground_${pieceItem.id}_${Date.now()}`,
          x: player.x + Math.cos(angle) * 20,
          y: player.y + Math.sin(angle) * 20,
          item: pieceItem,
          spawnTime: Date.now()
        });
      }
      sound.playPickup();
      const remCount = container.contents ? container.contents.reduce((sum, it) => sum + (it.count || 1), 0) : 0;
      const msg = `Достали из упаковки: ${pieceItem.nameRu} (осталось ${remCount} шт)`;
      addPlayerNotification(player, msg, 'pickup');
      return { success: true, message: msg };
    }
  }

  let extractedItems: InventoryItem[] = [];

  if (container.contents && container.contents.length > 0) {
    extractedItems = [...container.contents];
    container.contents = [];
  } else {
    const list: string[] = container.containerItems || def?.containerItems || [];
    for (const cId of list) {
      extractedItems.push(createItem(cId, 1, undefined, true));
    }
  }

  // Convert package to its opened state in-place, keeping its itemId and all visual/structural attributes!
  container.isOpen = true;
  syncPackageContainerState(container);
  triggerPlayerActionAnim(player, 'unpacking', 1.05, container.itemId);

  if (extractedItems.length === 0) {
    sound.playUseItem();
    if (onContainerConsumed) onContainerConsumed();
    const notifMsg = `Упаковка вскрыта: теперь это ${container.nameRu}.`;
    addPlayerNotification(player, notifMsg, 'pickup');
    return { success: true, message: notifMsg };
  }

  // Distribute extracted items into player's inventory or hands or drop to ground
  let droppedCount = 0;
  for (const it of extractedItems) {
    const added = addItemToPlayer(player, it);
    if (!added && world) {
      if (!world.groundItems) world.groundItems = [];
      const angle = player.angle || 0;
      const gx = player.x + Math.cos(angle) * (20 + Math.random() * 15);
      const gy = player.y + Math.sin(angle) * (20 + Math.random() * 15);
      world.groundItems.push({
        id: `ground_${it.id}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        x: gx,
        y: gy,
        item: it,
        spawnTime: Date.now()
      });
      droppedCount++;
    }
  }

  sound.playUseItem();
  if (onContainerConsumed) {
    onContainerConsumed();
  }

  const itemsNames = extractedItems.map(i => i.nameRu).join(', ');
  const dropMsg = droppedCount > 0 ? ` (${droppedCount} предм. упали на землю)` : '';
  const notifMsg = `Упаковка вскрыта: извлечено ${itemsNames}${dropMsg}. Упаковка: ${container.nameRu}.`;
  addPlayerNotification(player, notifMsg, 'pickup');

  return { success: true, message: notifMsg };
}

function handleReusableFilledContainerAction(
  player: Player,
  container: InventoryItem,
  world?: GameWorld,
  hand?: 'left' | 'right'
): { success: boolean; message: string } | null {
  if (!container.isContainer || !container.contents || container.contents.length === 0) {
    return null;
  }
  const hasLiquid = Boolean(container.fluidStorage?.liquidId && (container.fluidStorage.currentMl || 0) > 0);
  if (hasLiquid || isFluidContainerClosed(container)) {
    return null;
  }
  const isDryBagOrStorage =
    container.itemId === 'package_bag' ||
    container.itemId === 'plastic_bag' ||
    container.itemId.startsWith('box_cardboard_') ||
    container.itemId.startsWith('sack_cloth_') ||
    container.itemId === 'sack_empty';
  if (
    !isDryBagOrStorage &&
    container.itemId !== 'lukoshko' &&
    container.itemId !== 'egg_carton_10' &&
    container.itemId !== 'egg_carton_10_open' &&
    container.itemId !== 'egg_carton_quail_18'
  ) {
    return null;
  }

  if (isDryBagOrStorage) {
    const extracted = removeItemFromContainer(container, container.contents.length - 1, 1);
    if (!extracted) return null;
    triggerPlayerActionAnim(player, 'unpacking', 0.65, extracted.itemId, hand);
    const added = addItemToPlayer(player, extracted);
    if (!added && world) {
      if (!world.groundItems) world.groundItems = [];
      const angle = player.angle || 0;
      world.groundItems.push({
        id: `ground_${extracted.id}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        x: player.x + Math.cos(angle) * 20,
        y: player.y + Math.sin(angle) * 20,
        item: extracted,
        spawnTime: Date.now()
      });
    }
    sound.playPickup();
    const rem = container.contents ? container.contents.length : 0;
    const msg =
      rem > 0
        ? `Достали из контейнера: ${extracted.nameRu} (осталось ${rem} шт.)`
        : `Достали последнее из контейнера: ${extracted.nameRu}`;
    addPlayerNotification(player, msg, 'pickup');
    return { success: true, message: msg };
  }

  const inner = container.contents[container.contents.length - 1];
  if (!inner) return null;

  // If berry inside lukoshko: eat 1 handful of berries directly from the basket
  if (inner.itemId.startsWith('berry_')) {
    if ((player.needs.fullness || 0) >= 98) {
      addPlayerNotification(player, 'Вы слишком сыты. Подождите, пока переварится.', 'warning');
      return { success: false, message: 'Слишком сытно' };
    }
    const popped = container.contents.pop()!;
    const fx = popped.effects || {};
    if (fx.health) player.needs.health = Math.min(100, Math.max(0, player.needs.health + fx.health));
    ingestNutritionAndFluid(player, {
      hungerGain: fx.hunger,
      thirstGain: fx.thirst,
      energyGain: fx.energy,
      fullnessGain: 2,
      isLiquid: false
    });
    soothePanic(player, 15);
    triggerPlayerActionAnim(player, 'eating', 1.1, popped.itemId);
    sound.playEat();
    const baseName = ITEM_CATALOG[container.itemId]?.nameRu || 'Лукошко';
    if (container.contents.length > 0) {
      container.nameRu = `${baseName} (${popped.nameRu}: ${container.contents.length} шт)`;
    } else {
      container.nameRu = baseName;
    }
    const msg = `Вы съели из лукошка: ${popped.nameRu} (осталось ${container.contents.length} шт)`;
    addPlayerNotification(player, msg, 'food');
    return { success: true, message: msg };
  }

  // Otherwise (mushrooms or eggs): extract 1 item into inventory/hands
  const popped = container.contents.pop()!;
  triggerPlayerActionAnim(player, 'unpacking', 0.8, popped.itemId);
  if (container.itemId !== 'lukoshko') {
    container.isOpen = true;
    syncPackageContainerState(container);
  } else {
    const baseName = ITEM_CATALOG[container.itemId]?.nameRu || 'Контейнер';
    if (container.contents.length > 0) {
      container.nameRu = `${baseName} (${popped.nameRu}: ${container.contents.length} шт)`;
    } else {
      container.nameRu = baseName;
    }
  }
  const added = addItemToPlayer(player, popped);
  if (!added && world) {
    if (!world.groundItems) world.groundItems = [];
    const angle = player.angle || 0;
    world.groundItems.push({
      id: `ground_${popped.id}_${Date.now()}`,
      x: player.x + Math.cos(angle) * 20,
      y: player.y + Math.sin(angle) * 20,
      item: popped,
      spawnTime: Date.now()
    });
  }
  sound.playPickup();
  const msg = `Достали: ${popped.nameRu} (осталось ${container.contents.length} шт)`;
  addPlayerNotification(player, msg, 'pickup');
  return { success: true, message: msg };
}

export function createPaperPackaging(options?: {
  size?: 'mini' | 'small' | 'medium' | 'large';
  labelColor?: string;
  contents?: InventoryItem[];
  isOpen?: boolean;
}): InventoryItem {
  const size = options?.size || 'medium';
  const baseId =
    size === 'mini'
      ? 'paper_packaging_mini'
      : size === 'small'
      ? 'paper_packaging_small'
      : size === 'large'
      ? 'paper_packaging_large'
      : 'paper_packaging';
  return createFilledPackage(baseId, options?.contents || [], {
    isOpen: Boolean(options?.isOpen),
    labelColor: options?.labelColor,
    packagingSize: size
  });
}

export function createCandyPackaging(options?: {
  size?: 'mini' | 'small' | 'medium' | 'large';
  shape?: CandyPackagingShape;
  labelColor?: string;
  tintColor?: string;
  contents?: InventoryItem[];
  isOpen?: boolean;
}): InventoryItem {
  const shape = options?.shape;
  const size =
    options?.size ||
    (shape === 'flat_sachet'
      ? 'mini'
      : shape === 'pillow' || shape === 'hanging_card'
      ? 'small'
      : shape === 'gusset'
      ? 'large'
      : 'medium');

  const baseId =
    shape === 'hanging_card'
      ? 'candy_pouch_euro'
      : shape === 'flat_sachet' || size === 'mini'
      ? 'candy_pouch_mini'
      : shape === 'pillow' || size === 'small'
      ? 'candy_pouch_small'
      : shape === 'gusset' || size === 'large'
      ? 'candy_pouch_large'
      : 'candy_pouch';

  return createFilledPackage(baseId, options?.contents || [], {
    isOpen: Boolean(options?.isOpen),
    labelColor: options?.labelColor,
    containerTintColor: options?.tintColor,
    packagingSize: size,
    packagingShape: shape
  });
}

// Start multi-step consumption (eating/drinking) - kept for backward compatibility if used
export function startConsumption(
  player: Player,
  itemIndex: number
): { success: boolean; message: string } {
  return useItemOnPlayer(player, itemIndex);
}

// Called each frame to advance consumption (if any continuous consumption state active)
export function updateConsumption(player: Player, dt: number): void {
  if (!player.consumption || !player.consumption.isConsuming) return;

  const c = player.consumption;
  c.currentBiteTimer += dt;

  if (c.currentBiteTimer >= c.biteDuration) {
    c.currentBiteTimer = 0;
    c.bitesRemaining--;

    // Apply effects per bite through digestive/osmotic buffer
    if (c.effectsPerBite.health) {
      player.needs.health = Math.min(100, Math.max(0, player.needs.health + c.effectsPerBite.health));
    }
    ingestNutritionAndFluid(player, {
      hungerGain: c.effectsPerBite.hunger,
      thirstGain: c.effectsPerBite.thirst,
      energyGain: c.effectsPerBite.energy,
      sleepinessGain: c.effectsPerBite.sleepiness,
      fullnessGain: c.fullnessPerBite,
      isLiquid: c.category === 'drink'
    });

    if (c.bitesRemaining <= 0) {
      finishConsumption(player);
    }
  }
}

// Finish consumption: remove item, spawn leftover
function finishConsumption(player: Player): void {
  const c = player.consumption;
  if (!c) return;

  const itemIdx = player.inventory.findIndex(i => i && i.itemId === c.itemId);
  if (itemIdx >= 0) {
    removeItemFromPlayer(player, itemIdx, 1);
  }

  if (c.leftoverId) {
    const leftover = createItem(c.leftoverId, 1);
    addItemToPlayer(player, leftover);
    addPlayerNotification(player, `Осталась пустая тара: ${c.leftoverNameRu || leftover.nameRu}`, 'info');
  }

  if (c.category === 'food') {
    sound.playEat();
  } else {
    sound.playDrink();
  }

  player.consumption = null;
}

// Cancel ongoing consumption
export function cancelConsumption(player: Player): void {
  if (!player.consumption || !player.consumption.isConsuming) return;
  player.consumption = null;
  addPlayerNotification(player, 'Прекратили употребление.', 'info');
}

// Helper to recursively collect all items currently on player (inventory, hands, clothing pockets, container contents)
export function getAllPlayerItemsFlat(player: Player | null): InventoryItem[] {
  if (!player) return [];
  const list: InventoryItem[] = [];

  function collectFrom(item: InventoryItem | null | undefined) {
    if (!item) return;
    list.push(item);
    if (item.contents && item.contents.length > 0) {
      for (const sub of item.contents) {
        collectFrom(sub);
      }
    }
  }

  // 1. Inventory
  if (player.inventory) {
    for (const it of player.inventory) {
      collectFrom(it);
    }
  }
  // 2. Hands
  collectFrom(player.leftHandItem);
  collectFrom(player.rightHandItem);

  // 3. Equipped clothing
  if (player.equippedClothing) {
    for (const slotKey of Object.keys(player.equippedClothing) as (keyof typeof player.equippedClothing)[]) {
      const slot = player.equippedClothing[slotKey];
      if (!slot) continue;
      for (const layerKey of Object.keys(slot) as (keyof typeof slot)[]) {
        collectFrom(slot[layerKey]);
      }
    }
  }

  return list;
}

export function getPlayerCash(player: Player | null): number {
  if (!player) return 0;
  const allItems = getAllPlayerItemsFlat(player);
  return allItems.reduce((sum, i) => {
    if (!i) return sum;
    if (i.itemId === 'cash') return sum + i.count;
    if (i.itemId === 'cash_5000') return sum + (5000 * i.count);
    if (i.itemId === 'cash_2000') return sum + (2000 * i.count);
    if (i.itemId === 'cash_1000') return sum + (1000 * i.count);
    if (i.itemId === 'cash_500') return sum + (500 * i.count);
    if (i.itemId === 'cash_200') return sum + (200 * i.count);
    if (i.itemId === 'cash_100') return sum + (100 * i.count);
    if (i.itemId === 'cash_50') return sum + (50 * i.count);
    if (i.itemId === 'cash_10') return sum + (10 * i.count);
    if (i.itemId === 'coin_10') return sum + (10 * i.count);
    if (i.itemId === 'coin_5') return sum + (5 * i.count);
    if (i.itemId === 'coin_2') return sum + (2 * i.count);
    if (i.itemId === 'coin_1') return sum + (1 * i.count);
    return sum;
  }, 0);
}

export interface PlayerDenomInfo {
  itemId: string;
  nominal: number;
  nameRu: string;
  type: 'banknote' | 'coin';
  count: number;
}

// Get breakdown of all physical banknotes and coins currently in player's wallet and inventory
export function getPlayerDenominations(player: Player | null): PlayerDenomInfo[] {
  if (!player) return [];
  const allItems = getAllPlayerItemsFlat(player);

  const counts: Record<string, number> = {};
  for (const item of allItems) {
    if (!item) continue;
    counts[item.itemId] = (counts[item.itemId] || 0) + (item.count || 1);
  }

  const defs: Omit<PlayerDenomInfo, 'count'>[] = [
    { itemId: 'cash_5000', nominal: 5000, nameRu: '5 000 ₽', type: 'banknote' },
    { itemId: 'cash_2000', nominal: 2000, nameRu: '2 000 ₽', type: 'banknote' },
    { itemId: 'cash_1000', nominal: 1000, nameRu: '1 000 ₽', type: 'banknote' },
    { itemId: 'cash_500', nominal: 500, nameRu: '500 ₽', type: 'banknote' },
    { itemId: 'cash_200', nominal: 200, nameRu: '200 ₽', type: 'banknote' },
    { itemId: 'cash_100', nominal: 100, nameRu: '100 ₽', type: 'banknote' },
    { itemId: 'cash_50', nominal: 50, nameRu: '50 ₽', type: 'banknote' },
    { itemId: 'cash_10', nominal: 10, nameRu: '10 ₽', type: 'banknote' },
    { itemId: 'coin_10', nominal: 10, nameRu: '10 ₽', type: 'coin' },
    { itemId: 'coin_5', nominal: 5, nameRu: '5 ₽', type: 'coin' },
    { itemId: 'coin_2', nominal: 2, nameRu: '2 ₽', type: 'coin' },
    { itemId: 'coin_1', nominal: 1, nameRu: '1 ₽', type: 'coin' },
  ];

  return defs.map(d => ({
    ...d,
    count: counts[d.itemId] || 0
  }));
}

// Calculate the optimal realistic selection of notes and coins from player inventory to pay cartTotal
export function calcOptimalTrayPayment(player: Player | null, targetAmount: number): Record<string, number> {
  const result: Record<string, number> = {};
  if (!player || targetAmount <= 0) return result;

  const denoms = getPlayerDenominations(player);
  let remaining = targetAmount;

  // Available pools: clone counts
  const pool: Record<string, number> = {};
  denoms.forEach(d => {
    pool[d.itemId] = d.count;
  });

  // Sort ascending: smallest coins & notes first
  const sortedAsc = [...denoms].sort((a, b) => a.nominal - b.nominal);

  // 1. Try to take exact/smaller notes & coins
  for (const d of sortedAsc) {
    if (remaining <= 0) break;
    const available = pool[d.itemId] || 0;
    if (available <= 0) continue;

    if (d.nominal <= remaining) {
      const takeCount = Math.min(available, Math.floor(remaining / d.nominal));
      if (takeCount > 0) {
        result[d.itemId] = (result[d.itemId] || 0) + takeCount;
        pool[d.itemId] -= takeCount;
        remaining -= takeCount * d.nominal;
      }
    }
  }

  // 2. If still remaining, pick the smallest large note available to cover the rest
  if (remaining > 0) {
    for (const d of sortedAsc) {
      const available = pool[d.itemId] || 0;
      if (available > 0 && d.nominal >= remaining) {
        result[d.itemId] = (result[d.itemId] || 0) + 1;
        pool[d.itemId] -= 1;
        remaining -= d.nominal;
        break;
      }
    }
  }

  // 3. If still remaining (e.g. need multiple large notes), pick largest available descending
  if (remaining > 0) {
    const sortedDesc = [...denoms].sort((a, b) => b.nominal - a.nominal);
    for (const d of sortedDesc) {
      if (remaining <= 0) break;
      const available = pool[d.itemId] || 0;
      if (available <= 0) continue;
      const take = Math.min(available, Math.ceil(remaining / d.nominal));
      if (take > 0) {
        result[d.itemId] = (result[d.itemId] || 0) + take;
        pool[d.itemId] -= take;
        remaining -= take * d.nominal;
      }
    }
  }

  return result;
}

// Find primary wallet container on the player
export function findPrimaryWallet(player: Player | null): InventoryItem | null {
  if (!player) return null;
  const allContainers = getAllPlayerItemsFlat(player).filter(i => i && i.isContainer && i.itemId === 'wallet');
  return allContainers[0] || null;
}

// Decompose money into realistic banknotes and coins
export function createChangeItems(amount: number): InventoryItem[] {
  const items: InventoryItem[] = [];
  const denoms: { id: string; val: number }[] = [
    { id: 'cash_5000', val: 5000 },
    { id: 'cash_2000', val: 2000 },
    { id: 'cash_1000', val: 1000 },
    { id: 'cash_500', val: 500 },
    { id: 'cash_200', val: 200 },
    { id: 'cash_100', val: 100 },
    { id: 'cash_50', val: 50 },
    { id: 'cash_10', val: 10 },
    { id: 'coin_10', val: 10 },
    { id: 'coin_5', val: 5 },
    { id: 'coin_2', val: 2 },
    { id: 'coin_1', val: 1 }
  ];

  let rem = Math.floor(amount);
  for (const d of denoms) {
    if (rem <= 0) break;
    const count = Math.floor(rem / d.val);
    for (let c = 0; c < count; c++) {
      items.push(createItem(d.id, 1));
    }
    rem -= count * d.val;
  }
  if (rem > 0) {
    for (let c = 0; c < rem; c++) {
      items.push(createItem('coin_1', 1));
    }
  }
  return items;
}

// Deposit change or earned cash directly into wallet if available, otherwise pockets/hands
export function depositChangeToPlayer(player: Player, changeAmount: number): void {
  if (changeAmount <= 0) return;
  const changeItems = createChangeItems(changeAmount);
  const wallet = findPrimaryWallet(player);

  for (const item of changeItems) {
    if (wallet) {
      if (!wallet.contents) wallet.contents = [];
      wallet.contents.push(item);
    } else {
      addItemToPlayer(player, item);
    }
  }
}

export function deductPlayerCash(player: Player | null, amount: number): boolean {
  if (!player || amount <= 0) return true;
  const currentCash = getPlayerCash(player);
  if (currentCash < amount) return false;

  const DENOM_VALUES: Record<string, number> = {
    cash_5000: 5000,
    cash_2000: 2000,
    cash_1000: 1000,
    cash_500: 500,
    cash_200: 200,
    cash_100: 100,
    cash_50: 50,
    cash_10: 10,
    coin_10: 10,
    coin_5: 5,
    coin_2: 2,
    coin_1: 1,
    cash: 1
  };

  interface CurrencyItemRef {
    item: InventoryItem;
    val: number;
  }

  const currencyList: CurrencyItemRef[] = [];
  const allItems = getAllPlayerItemsFlat(player);

  for (const it of allItems) {
    if (!it) continue;
    const val = DENOM_VALUES[it.itemId];
    if (val && it.count > 0) {
      currencyList.push({ item: it, val });
    }
  }

  // Sort ascending by value to spend exact/smaller currency first
  currencyList.sort((a, b) => a.val - b.val);

  let paidTotal = 0;
  let remainingNeeded = amount;

  // 1. Try to pay using exact or smaller bills first
  for (const cur of currencyList) {
    if (remainingNeeded <= 0) break;
    if (cur.item.count <= 0) continue;

    if (cur.val <= remainingNeeded) {
      const takeCount = Math.min(cur.item.count, Math.floor(remainingNeeded / cur.val));
      if (takeCount > 0) {
        cur.item.count -= takeCount;
        const takenAmount = takeCount * cur.val;
        paidTotal += takenAmount;
        remainingNeeded -= takenAmount;
      }
    }
  }

  // 2. If still remaining needed, break the next available note
  if (remainingNeeded > 0) {
    for (const cur of currencyList) {
      if (cur.item.count > 0 && cur.val > 0) {
        cur.item.count -= 1;
        paidTotal += cur.val;
        remainingNeeded -= cur.val;
        if (remainingNeeded <= 0) break;
      }
    }
  }

  // Calculate change and deposit back to wallet
  const change = paidTotal - amount;
  if (change > 0) {
    depositChangeToPlayer(player, change);
  }

  // Cleanup items with 0 count in player inventory
  if (player.inventory) {
    player.inventory = player.inventory.filter(i => i && i.count > 0);
  }
  // Cleanup items with 0 count in all containers
  for (const it of allItems) {
    if (it.contents) {
      it.contents = it.contents.filter(c => c && c.count > 0);
    }
  }

  return true;
}

export function addPlayerCash(player: Player | null, amount: number): boolean {
  if (!player || amount <= 0) return false;
  depositChangeToPlayer(player, amount);
  return true;
}

// Calculate recursive unit weight of item (including its contents and fluids)
export function getItemTotalWeight(item: InventoryItem | null | undefined): number {
  if (!item) return 0;
  const count = item.count || 1;
  let unitWeight = item.weight || 0;
  if (item.fluidStorage) {
    unitWeight = getFluidContainerWeight(item);
  }
  let total = unitWeight * count;
  if (item.contents && item.contents.length > 0) {
    for (const child of item.contents) {
      total += getItemTotalWeight(child);
    }
  }
  return Number(total.toFixed(4));
}

// Calculate recursive volume of item (including its contents and fluid capacity)
export function getItemTotalVolume(item: InventoryItem | null | undefined): number {
  if (!item) return 0;
  const count = item.count || 1;
  // Rigid liquid/hybrid vessels have a fixed outer shell volume regardless of what is inside
  if (item.fluidStorage) {
    return Number((getFluidContainerVolume(item) * count).toFixed(4));
  }
  const baseVolume = item.volume !== undefined ? item.volume : Math.max(0.01, (item.weight || 0.1) * 1.0);
  let total = baseVolume * count;
  if (item.contents && item.contents.length > 0) {
    for (const child of item.contents) {
      total += getItemTotalVolume(child);
    }
  }
  return Number(total.toFixed(4));
}

// Check if an item is bulky/large
export function isItemBulky(item: InventoryItem | null | undefined): boolean {
  if (!item) return false;
  const vol = item.volume || 0;
  const wt = item.weight || 0;
  const isSpecialContainer = item.isContainer && item.itemId !== 'wallet' && item.itemId !== 'plastic_bag';
  return vol >= 1.5 || wt >= 1.5 || isSpecialContainer || item.maxStack === 1;
}

export interface InventoryCompartment {
  id: 'base' | 'torso' | 'legs' | 'back';
  nameRu: string;
  sourceItemNameRu: string;
  iconType: 'user' | 'shirt' | 'pants' | 'backpack';
  startIndex: number;
  slotCount: number;
  capacityL: number;
  maxWeightKg: number;
  maxItemVolumeL: number;
  usedVolumeL: number;
  usedWeightKg: number;
  itemCount: number;
}

export function getPlayerCompartments(player: Player): InventoryCompartment[] {
  const compartments: InventoryCompartment[] = [];
  let currentIndex = 0;

  // 1. Base pockets (always present)
  compartments.push({
    id: 'base',
    nameRu: 'Базовые карманы',
    sourceItemNameRu: 'Внутренние карманы',
    iconType: 'user',
    startIndex: currentIndex,
    slotCount: 4,
    capacityL: 0.6,
    maxWeightKg: 1.5,
    maxItemVolumeL: 0.35,
    usedVolumeL: 0,
    usedWeightKg: 0,
    itemCount: 0
  });
  currentIndex += 4;

  // 2. Torso (jacket / sweater / outerwear)
  const torsoCloth = player.equippedClothing?.torso?.jacket || 
                     player.equippedClothing?.torso?.outerwear || 
                     player.equippedClothing?.torso?.shirt;
  if (torsoCloth) {
    const stats = torsoCloth.clothingStats;
    let slotCount = 4;
    if (torsoCloth.itemId === 'sweater_blue' || torsoCloth.itemId === 'plaid_shirt') {
      slotCount = 2;
    }
    const capL = stats?.pocketCapacityL || 3.5;
    const maxWt = stats?.maxPocketWeightKg || 4.0;
    const maxVol = stats?.maxPocketItemVolumeL || 0.8;
    compartments.push({
      id: 'torso',
      nameRu: 'Верхняя одежда',
      sourceItemNameRu: torsoCloth.nameRu,
      iconType: 'shirt',
      startIndex: currentIndex,
      slotCount,
      capacityL: capL,
      maxWeightKg: maxWt,
      maxItemVolumeL: maxVol,
      usedVolumeL: 0,
      usedWeightKg: 0,
      itemCount: 0
    });
    currentIndex += slotCount;
  }

  // 3. Legs (jeans / cargo pants / shorts)
  const legsCloth = player.equippedClothing?.legs?.outerwear || 
                    player.equippedClothing?.legs?.shirt;
  if (legsCloth) {
    const stats = legsCloth.clothingStats;
    let slotCount = 4;
    if (legsCloth.itemId === 'cargo_pants') {
      slotCount = 6;
    } else if (legsCloth.itemId === 'shorts_khaki') {
      slotCount = 2;
    }
    const capL = stats?.pocketCapacityL || 1.8;
    const maxWt = stats?.maxPocketWeightKg || 3.0;
    const maxVol = stats?.maxPocketItemVolumeL || 0.5;
    compartments.push({
      id: 'legs',
      nameRu: 'Брюки / Джинсы',
      sourceItemNameRu: legsCloth.nameRu,
      iconType: 'pants',
      startIndex: currentIndex,
      slotCount,
      capacityL: capL,
      maxWeightKg: maxWt,
      maxItemVolumeL: maxVol,
      usedVolumeL: 0,
      usedWeightKg: 0,
      itemCount: 0
    });
    currentIndex += slotCount;
  }

  // 4. Back (Backpack)
  const backCloth = player.equippedClothing?.back?.outerwear;
  if (backCloth) {
    const stats = backCloth.clothingStats;
    let slotCount = 12;
    if (backCloth.itemId === 'backpack_travel') {
      slotCount = 18;
    }
    const capL = backCloth.containerCapacityL || stats?.pocketCapacityL || 28.0;
    const maxWt = backCloth.maxContainedWeightKg || stats?.maxPocketWeightKg || 25.0;
    const maxVol = backCloth.maxContainedItemVolumeL || stats?.maxPocketItemVolumeL || 18.0;
    compartments.push({
      id: 'back',
      nameRu: 'Рюкзак за спиной',
      sourceItemNameRu: backCloth.nameRu,
      iconType: 'backpack',
      startIndex: currentIndex,
      slotCount,
      capacityL: capL,
      maxWeightKg: maxWt,
      maxItemVolumeL: maxVol,
      usedVolumeL: 0,
      usedWeightKg: 0,
      itemCount: 0
    });
    currentIndex += slotCount;
  }

  // Calculate used volume & weight for each compartment
  if (player.inventory) {
    for (const comp of compartments) {
      let vol = 0;
      let wt = 0;
      let count = 0;
      for (let i = comp.startIndex; i < comp.startIndex + comp.slotCount; i++) {
        const item = player.inventory[i];
        if (item) {
          vol += getItemTotalVolume(item);
          wt += getItemTotalWeight(item);
          count++;
        }
      }
      comp.usedVolumeL = Number(vol.toFixed(2));
      comp.usedWeightKg = Number(wt.toFixed(2));
      comp.itemCount = count;
    }
  }

  return compartments;
}

export function getPlayerTotalSlots(player: Player): number {
  const compartments = getPlayerCompartments(player);
  return compartments.reduce((sum, c) => sum + c.slotCount, 0);
}

export function getSlotCompartment(player: Player, slotIndex: number): { compartment: InventoryCompartment; slotOffset: number } | null {
  const compartments = getPlayerCompartments(player);
  for (const comp of compartments) {
    if (slotIndex >= comp.startIndex && slotIndex < comp.startIndex + comp.slotCount) {
      return { compartment: comp, slotOffset: slotIndex - comp.startIndex };
    }
  }
  return null;
}

// Get player's pocket capacity calculated from all worn clothing
export function getPlayerPocketCapacity(player: Player): {
  totalCapacityL: number;
  maxItemVolumeL: number;
  maxWeightKg: number;
  usedVolumeL: number;
  usedWeightKg: number;
} {
  // Baseline capacity for hands / inner pocket if wearing basic clothes
  let totalCapacityL = 0.6;
  let maxItemVolumeL = 0.35;
  let maxWeightKg = 1.5;

  if (player.equippedClothing) {
    for (const slotKey of Object.keys(player.equippedClothing) as (keyof typeof player.equippedClothing)[]) {
      const slot = player.equippedClothing[slotKey];
      if (!slot) continue;
      for (const layerKey of Object.keys(slot) as (keyof typeof slot)[]) {
        const cloth = slot[layerKey];
        if (cloth && cloth.clothingStats) {
          const stats = cloth.clothingStats;
          if (stats.pocketCapacityL) {
            totalCapacityL += stats.pocketCapacityL;
          }
          if (stats.maxPocketItemVolumeL && stats.maxPocketItemVolumeL > maxItemVolumeL) {
            maxItemVolumeL = stats.maxPocketItemVolumeL;
          }
          if (stats.maxPocketWeightKg) {
            maxWeightKg += stats.maxPocketWeightKg;
          }
        }
      }
    }
  }

  // Calculate used volume & weight in player.inventory
  let usedVolumeL = 0;
  let usedWeightKg = 0;
  if (player.inventory) {
    for (const item of player.inventory) {
      if (item) {
        usedVolumeL += getItemTotalVolume(item);
        usedWeightKg += getItemTotalWeight(item);
      }
    }
  }

  return {
    totalCapacityL: Number(totalCapacityL.toFixed(2)),
    maxItemVolumeL: Number(maxItemVolumeL.toFixed(2)),
    maxWeightKg: Number(maxWeightKg.toFixed(2)),
    usedVolumeL: Number(usedVolumeL.toFixed(2)),
    usedWeightKg: Number(usedWeightKg.toFixed(2))
  };
}

// Calculate total carried weight across ALL locations (inventory, hands, equipped clothes and all their contents)
export function getPlayerTotalCarriedWeight(player: Player): number {
  let total = 0;
  if (player.inventory) {
    for (const item of player.inventory) {
      total += getItemTotalWeight(item);
    }
  }
  if (player.leftHandItem) {
    total += getItemTotalWeight(player.leftHandItem);
  }
  if (player.rightHandItem) {
    total += getItemTotalWeight(player.rightHandItem);
  }
  if (player.equippedClothing) {
    for (const slotKey of Object.keys(player.equippedClothing) as (keyof typeof player.equippedClothing)[]) {
      const slot = player.equippedClothing[slotKey];
      if (!slot) continue;
      for (const layerKey of Object.keys(slot) as (keyof typeof slot)[]) {
        const cloth = slot[layerKey];
        if (cloth) {
          total += getItemTotalWeight(cloth);
        }
      }
    }
  }
  return Number(total.toFixed(2));
}

// Check if an item can fit into a specific clothing compartment slot
export function canItemFitInCompartment(
  player: Player,
  slotIndex: number,
  item: InventoryItem,
  options?: { ignoreSlotIdx?: number }
): { fits: boolean; reason?: string } {
  const slotInfo = getSlotCompartment(player, slotIndex);
  if (!slotInfo) {
    return { fits: false, reason: 'Слот находится вне доступных карманов и отсеков одежды!' };
  }

  const { compartment: comp } = slotInfo;
  const singleUnitVol = getItemTotalVolume({ ...item, count: 1 });
  const itemVol = getItemTotalVolume(item);
  const itemWt = getItemTotalWeight(item);

  // 1. Check max single item volume limit for this specific compartment
  if (singleUnitVol > comp.maxItemVolumeL + 0.001) {
    return {
      fits: false,
      reason: `Предмет "${item.nameRu}" слишком громоздкий для отсека "${comp.nameRu}" (${singleUnitVol}л > макс. ${comp.maxItemVolumeL}л)!`
    };
  }

  // 2. Calculate current used volume & weight in this compartment, ignoring ignoreSlotIdx if swapping
  let usedVol = 0;
  let usedWt = 0;
  if (player.inventory) {
    for (let i = comp.startIndex; i < comp.startIndex + comp.slotCount; i++) {
      if (options?.ignoreSlotIdx !== undefined && i === options.ignoreSlotIdx) continue;
      const slotItem = player.inventory[i];
      if (slotItem) {
        usedVol += getItemTotalVolume(slotItem);
        usedWt += getItemTotalWeight(slotItem);
      }
    }
  }

  if (usedVol + itemVol > comp.capacityL + 0.001) {
    return {
      fits: false,
      reason: `Недостаточно места в отсеке "${comp.nameRu}" (свободно ${(comp.capacityL - usedVol).toFixed(1)}л, нужно ${itemVol.toFixed(1)}л)!`
    };
  }

  if (usedWt + itemWt > comp.maxWeightKg + 0.001) {
    return {
      fits: false,
      reason: `Перегрузка по весу в отсеке "${comp.nameRu}" (свободно ${(comp.maxWeightKg - usedWt).toFixed(1)}кг, нужно ${itemWt.toFixed(1)}кг)!`
    };
  }

  return { fits: true };
}

// Check if an item can fit in pockets
export function canItemFitInPockets(player: Player, item: InventoryItem): { fits: boolean; reason?: string } {
  const cap = getPlayerPocketCapacity(player);
  const itemVol = getItemTotalVolume(item);
  const itemWt = getItemTotalWeight(item);

  // Check single item volume limit for pockets
  const singleUnitVol = getItemTotalVolume({ ...item, count: 1 });
  if (singleUnitVol > cap.maxItemVolumeL + 0.001) {
    return {
      fits: false,
      reason: `Предмет слишком громоздкий для карманов (${singleUnitVol}л > макс. ${cap.maxItemVolumeL}л). Возьмите в руку, положите в рюкзак или пакет.`
    };
  }

  if (cap.usedVolumeL + itemVol > cap.totalCapacityL + 0.001) {
    return {
      fits: false,
      reason: `В карманах недостаточно места (${Math.max(0, cap.totalCapacityL - cap.usedVolumeL).toFixed(1)}л свободно, нужно ${itemVol.toFixed(1)}л).`
    };
  }

  if (cap.usedWeightKg + itemWt > cap.maxWeightKg + 0.001) {
    return {
      fits: false,
      reason: `Карманы перегружены по весу (${Math.max(0, cap.maxWeightKg - cap.usedWeightKg).toFixed(1)}кг свободно, нужно ${itemWt.toFixed(1)}кг).`
    };
  }

  return { fits: true };
}

// Check if an item can fit inside a container (enforcing unified volume across both liquids and solid items!)
export function canItemFitInContainer(container: InventoryItem, item: InventoryItem): { fits: boolean; reason?: string } {
  ensureHybridContainerProps(container);

  if (!container.isContainer) {
    return { fits: false, reason: 'Этот предмет не является контейнером'};
  }

  if (isFluidContainerClosed(container)) {
    return { fits: false, reason: `${container.nameRu} закрыта крышкой — сначала откройте её.` };
  }

  if (container.allowedItemCategories && container.allowedItemCategories.length > 0) {
    if (!container.allowedItemCategories.includes(item.category)) {
      return { fits: false, reason: `${container.nameRu} не предназначен для предметов этого типа (${item.category}).`};
    }
  }

  if (container.id === item.id) {
    return { fits: false, reason: 'Нельзя поместить контейнер внутрь самого себя.'};
  }

  const containerCapL = container.fluidStorage
    ? container.fluidStorage.maxMl / 1000
    : (container.containerCapacityL || 5.0);
  const maxContainedVolL = container.maxContainedItemVolumeL || containerCapL;
  const maxContainedWtKg = container.maxContainedWeightKg || 25.0;

  const itemTotalVol = getItemTotalVolume(item);
  const itemTotalWt = getItemTotalWeight(item);
  const singleUnitVol = getItemTotalVolume({ ...item, count: 1 });

  if (singleUnitVol > maxContainedVolL + 0.001) {
    return {
      fits: false,
      reason: `Предмет не пролезет по габаритам в ${container.nameRu} (${singleUnitVol.toFixed(2)} л > макс. ${maxContainedVolL.toFixed(2)} л).`
    };
  }

  const breakdown = getContainerCapacityBreakdown(container);
  const usedVolL = breakdown.usedMl / 1000;
  const freeVolL = breakdown.freeMl / 1000;

  let currentContentsWt = 0;
  if (container.contents) {
    for (const c of container.contents) {
      currentContentsWt += getItemTotalWeight(c);
    }
  }
  if (container.fluidStorage && container.fluidStorage.currentMl > 0 && container.fluidStorage.liquidId) {
    const liqDef = LIQUID_REGISTRY[container.fluidStorage.liquidId as LiquidId];
    currentContentsWt += (container.fluidStorage.currentMl / 1000) * (liqDef?.densityKgPerL || 1.0);
  }

  if (usedVolL + itemTotalVol > containerCapL + 0.002) {
    const detailText = breakdown.liquidMl > 0
      ? `жидкость ${(breakdown.liquidMl / 1000).toFixed(2)} л + предм. ${(breakdown.solidMl / 1000).toFixed(2)} л, свободно ${freeVolL.toFixed(2)} л`
      : `свободно ${freeVolL.toFixed(2)} л`;
    return {
      fits: false,
      reason: `Недостаточно места в ${container.nameRu} (${detailText}, нужно ${itemTotalVol.toFixed(2)} л).`
    };
  }

  if (currentContentsWt + itemTotalWt > maxContainedWtKg + 0.002) {
    return {
      fits: false,
      reason: `Перегрузка по весу в ${container.nameRu} (свободно ${Math.max(0, maxContainedWtKg - currentContentsWt).toFixed(1)} кг, нужно ${itemTotalWt.toFixed(1)} кг).`
    };
  }

  return { fits: true };
}

// Add item to container contents (shares unified capacity with liquids and triggers fluid-solid mixing!)
export function addItemToContainer(container: InventoryItem, itemToAdd: InventoryItem): { success: boolean; message: string } {
  ensureHybridContainerProps(container);
  const check = canItemFitInContainer(container, itemToAdd);
  if (!check.fits) {
    return { success: false, message: check.reason || 'Не помещается'};
  }
  if (!container.contents) {
    container.contents = [];
  }
  container.contents.push(itemToAdd);

  if (container.fluidStorage) {
    updateHybridContainerInteraction(container, 1.0);
    syncItemContainerProperties(container);
    const hasFluid = Boolean(container.fluidStorage.liquidId && container.fluidStorage.currentMl > 0);
    if (hasFluid) {
      const liqName = container.fluidStorage.attributes?.varietyRu ||
        LIQUID_REGISTRY[container.fluidStorage.liquidId as LiquidId]?.nameRu ||
        container.fluidStorage.liquidId;
      return {
        success: true,
        message: `Погружено в ${container.fluidStorage.baseItemNameRu} (${liqName}): ${itemToAdd.nameRu}`
      };
    }
    return {
      success: true,
      message: `Положено в ${container.fluidStorage.baseItemNameRu}: ${itemToAdd.nameRu}`
    };
  }

  if (isPackageContainerItem(container)) {
    syncPackageContainerState(container);
  }
  return { success: true, message: `Помещено в ${container.nameRu}: ${itemToAdd.nameRu}`};
}

// Remove item from container contents (keeps wetness/soaked coating/infusion on extracted item!)
export function removeItemFromContainer(container: InventoryItem, contentIndex: number, count: number = 1): InventoryItem | null {
  if (!container.contents || contentIndex < 0 || contentIndex >= container.contents.length) return null;
  const item = container.contents[contentIndex];
  if (!item || count <= 0) return null;

  let extracted: InventoryItem;
  if (item.count > count) {
    extracted = splitStack(item, count);
  } else {
    container.contents.splice(contentIndex, 1);
    extracted = item;
  }
  extracted.submersionLevel = 0;

  if (container.fluidStorage) {
    updateHybridContainerInteraction(container, 0);
    syncItemContainerProperties(container);
  } else if (isPackageContainerItem(container)) {
    // If this was a package container, extracting an item marks the package as opened in-place while preserving its itemId and attributes!
    container.isOpen = true;
    syncPackageContainerState(container);
  }

  return extracted;
}

// Put item into left or right hand
const isSimpleStackable = (it: InventoryItem): boolean => {
  const catMax = it.itemId === UNIFIED_CARTRIDGE_ITEM_ID
    ? (AMMO_SPECS[getCartridgeAmmoTypeId(it) || 'ammo_9x18_fmj']?.maxStack || 500)
    : (ITEM_CATALOG[it.itemId]?.maxStack ?? 1);
  const maxStack = Math.max(it.maxStack || 1, catMax);
  if (maxStack <= 1) return false;
  if (
    it.isContainer ||
    it.fluidStorage ||
    it.maxPortions ||
    it.produceAttributes ||
    it.meatAttributes ||
    it.branchAttributes ||
    it.kitchenwareAttributes ||
    it.phoneAttributes ||
    it.chocolateAttributes ||
    it.gummyAttributes ||
    it.pelmenAttributes ||
    it.magazineAttributes ||
    it.magazineState ||
    it.wetness ||
    (it.contents && it.contents.length > 0)
  ) {
    return false;
  }
  return true;
};

const canStackVariantsTogether = (a: InventoryItem, b: InventoryItem): boolean => {
  if (a.itemId !== b.itemId) return false;
  if (a.itemId === UNIFIED_CARTRIDGE_ITEM_ID) {
    return getCartridgeAmmoTypeId(a) === getCartridgeAmmoTypeId(b);
  }
  return true;
};

// Отделяет count штук от стопки: сама стопка уменьшается, возвращается новый предмет
export function splitStack(item: InventoryItem, count: number): InventoryItem {
  const piece = structuredClone(item);
  piece.id = `item_${item.itemId}_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
  piece.count = count;
  item.count -= count;
  return piece;
}

// Одна штука из руки (для приёмников на один предмет); остаток стопки остаётся в руке
export function takeOneFromHand(player: Player, hand: 'left'| 'right'): InventoryItem | null {
  const item = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (!item) return null;
  return item.count > 1 ? splitStack(item, 1) : takeItemFromHand(player, hand);
}

// Откат takeOneFromHand, если приёмник предмет не принял
export function returnToHand(player: Player, hand: 'left'| 'right', piece: InventoryItem): void {
  const held = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (held) held.count += piece.count;
  else if (hand === 'left') player.leftHandItem = piece;
  else player.rightHandItem = piece;
}

// Из кармана в руку берётся одна штука, остальные остаются в слоте.
// Занятая рука сначала освобождается; если убрать предмет некуда, ничего не меняется.
export function takeOneToHand(player: Player, invIdx: number, hand: 'left'| 'right'): { success: boolean; message: string } {
  const item = player.inventory?.[invIdx];
  if (!item) return { success: false, message: 'Предмет не найден'};
  let held = hand === 'left'? player.leftHandItem : player.rightHandItem;

  if (held && (item.count > 1 || !canItemFitInCompartment(player, invIdx, held, { ignoreSlotIdx: invIdx }).fits)) {
    if (item.count <= 1) player.inventory[invIdx] = null as any;
    const stowed = stowItemFromHandToPockets(player, hand);
    if (item.count <= 1) {
      if (!stowed.success) {
        player.inventory[invIdx] = item;
        return stowed;
      }
      // Освободившийся слот мог достаться убранному предмету: это тоже корректный обмен
    } else if (!stowed.success) {
      return stowed;
    }
    held = null;
  }

  let piece = item;
  if (item.count > 1) {
    piece = splitStack(item, 1);
  } else if (player.inventory[invIdx] === item) {
    player.inventory[invIdx] = (held || null) as any;
  }
  if (hand === 'left') player.leftHandItem = piece;
  else player.rightHandItem = piece;
  return { success: true, message: `Взято в ${hand === 'left'? 'левую': 'правую'} руку: ${piece.nameRu}`};
}

export function putItemInHand(player: Player, hand: 'left'| 'right', item: InventoryItem, world?: GameWorld): { success: boolean; message: string } {
  const currentHandItem = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (currentHandItem) {
    return { success: false, message: `${hand === 'left'? 'Левая': 'Правая'} рука уже занята (${currentHandItem.nameRu})!`};
  }

  if (hand === 'left') {
    player.leftHandItem = item;
  } else {
    player.rightHandItem = item;
  }

  return { success: true, message: `Взято в ${hand === 'left'? 'левую': 'правую'} руку: ${item.nameRu}`};
}

// Take item out of hand
export function takeItemFromHand(player: Player, hand: 'left'| 'right'): InventoryItem | null {
  const item = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (!item) return null;
  if (hand === 'left') {
    player.leftHandItem = null;
  } else {
    player.rightHandItem = null;
  }
  return item;
}

// Stow item from hand directly into player pockets (inventory) with compartment validation
export function stowItemFromHandToPockets(player: Player, hand: 'left'| 'right'): { success: boolean; message: string } {
  const item = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (!item) return { success: false, message: 'В этой руке ничего нет'};

  if (!player.inventory) player.inventory = [];
  const maxSlots = getPlayerTotalSlots(player);

  // Bulky items or large volume items cannot go into clothing pockets
  if (isItemBulky(item) && getItemTotalVolume(item) >= 1.5) {
    const msg = `Предмет "${item.nameRu}" слишком громоздкий для карманов! Несите в руках или положите в рюкзак.`;
    addPlayerNotification(player, msg, 'warning');
    return { success: false, message: msg };
  }

  // Сначала доложить в такую же стопку
  if (isSimpleStackable(item)) {
    for (let i = 0; i < maxSlots; i++) {
      const existing = player.inventory[i];
      if (!existing || !canStackVariantsTogether(existing, item) || !isSimpleStackable(existing)) continue;
      const total = existing.count + item.count;
      if (total > (existing.maxStack || 1)) continue;
      if (!canItemFitInCompartment(player, i, { ...existing, count: total }, { ignoreSlotIdx: i }).fits) continue;
      takeItemFromHand(player, hand);
      existing.count = total;
      const message = `Добавлено в стопку: ${existing.nameRu} (×${total})`;
      addPlayerNotification(player, message, 'pickup');
      return { success: true, message };
    }
  }

  // Find empty slot that satisfies compartment constraints
  let targetSlotIdx = -1;
  let lastReason = '';

  for (let i = 0; i < maxSlots; i++) {
    if (!player.inventory[i]) {
      const check = canItemFitInCompartment(player, i, item);
      if (check.fits) {
        targetSlotIdx = i;
        break;
      } else if (check.reason) {
        lastReason = check.reason;
      }
    }
  }

  if (targetSlotIdx !== -1) {
    takeItemFromHand(player, hand);
    player.inventory[targetSlotIdx] = item;
    const comp = getSlotCompartment(player, targetSlotIdx)?.compartment;
    const targetName = comp ? comp.nameRu : 'карман';
    addPlayerNotification(player, `Убрано в ${targetName}: ${item.nameRu}`, 'pickup');
    return { success: true, message: `Убрано в ${targetName}: ${item.nameRu}`};
  }

  const failMsg = lastReason || 'Нет подходящих свободных карманов элемента одежды!';
  addPlayerNotification(player, failMsg, 'warning');
  return { success: false, message: failMsg };
}

// Swap items between left and right hand
export function swapPlayerHands(player: Player): { success: boolean } {
  const temp = player.leftHandItem || null;
  player.leftHandItem = player.rightHandItem || null;
  player.rightHandItem = temp;
  return { success: true };
}

export function createStarterWallet(): InventoryItem {
  const wallet = createItem('wallet', 1);
  wallet.contents = [
    createItem('cash_5000', 1),
    createItem('cash_1000', 1),
    createItem('cash_1000', 1),
    createItem('cash_500', 1),
    createItem('cash_500', 1),
    createItem('cash_100', 1),
    createItem('cash_100', 1),
    createItem('cash_100', 1),
    createItem('cash_50', 1),
    createItem('cash_50', 1),
    createItem('cash_10', 1),
    createItem('cash_10', 1),
    createItem('coin_10', 1),
    createItem('coin_10', 1),
    createItem('coin_5', 1),
    createItem('coin_2', 1),
    createItem('coin_1', 1)
  ];
  return wallet;
}

export function restoreStarterContainers(player: Player): { restoredWallet: boolean; restoredBag: boolean } {
  let restoredWallet = false;
  let restoredBag = false;

  const hasWallet = (player.inventory && player.inventory.some(i => i && i.itemId === 'wallet')) ||
    player.leftHandItem?.itemId === 'wallet'||
    player.rightHandItem?.itemId === 'wallet';

  if (!hasWallet) {
    const newWallet = createStarterWallet();
    addItemToPlayer(player, newWallet);
    restoredWallet = true;
  }

  const hasBag = (player.inventory && player.inventory.some(i => i && i.itemId === 'plastic_bag')) ||
    player.leftHandItem?.itemId === 'plastic_bag'||
    player.rightHandItem?.itemId === 'plastic_bag';

  if (!hasBag) {
    const newBag = createItem('plastic_bag', 1);
    addItemToPlayer(player, newBag);
    restoredBag = true;
  }

  if (restoredWallet || restoredBag) {
    addPlayerNotification(player, 'Восстановлен кошелек и пакет со стартовыми средствами!', 'heal');
  }

  return { restoredWallet, restoredBag };
}

export function createDefaultPlayerInventory(): InventoryItem[] {
  const wallet = createStarterWallet();
  const plasticBag = createItem('plastic_bag', 1);

  // Everyday carry of an ordinary city resident: documents of value and a phone first, then a drink, a small
  // snack and a few practical odds and ends. Total mass stays well under 1.5 kg so a fresh character walks at
  // full pace and does not start the game already burdened.
  return [
    wallet,
    plasticBag,
    createPhone('phone_aura_pro_black'),
    createItem('drinking_water', 1),
    createItem('cookie_single', 2),
    createItem('bandage', 1),
    createItem('zippo_lighter', 1),
    createItem('flashlight', 1)
  ];
}

export function addItemToPlayer(
  player: Player, 
  itemToAdd: InventoryItem,
  options?: { preferPockets?: boolean; preferHands?: boolean; skipHands?: boolean }
): boolean {
  if (!player.inventory) {
    player.inventory = [];
  }

  // If item has count > 1 and is NOT simple-stackable, unstack and add individually
  if (itemToAdd.count > 1 && !isSimpleStackable(itemToAdd)) {
    const totalCount = itemToAdd.count;
    itemToAdd.count = 1;
    itemToAdd.maxStack = 1;
    let anySuccess = addItemToPlayer(player, itemToAdd, options);
    for (let i = 1; i < totalCount; i++) {
      const singleCopy: InventoryItem = {
        ...itemToAdd,
        id: `item_${itemToAdd.itemId}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        count: 1,
        maxStack: 1,
        ...(itemToAdd.produceAttributes ? { produceAttributes: { ...itemToAdd.produceAttributes } } : {}),
        ...(itemToAdd.meatAttributes ? { meatAttributes: { ...itemToAdd.meatAttributes } } : {}),
        ...(itemToAdd.branchAttributes
          ? {
              branchAttributes: {
                ...itemToAdd.branchAttributes,
                attachedFruit: itemToAdd.branchAttributes.attachedFruit
                  ? {
                      ...itemToAdd.branchAttributes.attachedFruit,
                      fruitAttributes: { ...itemToAdd.branchAttributes.attachedFruit.fruitAttributes }
                    }
                  : null
              }
            }
          : {})
      };
      addItemToPlayer(player, singleCopy, options);
    }
    return anySuccess;
  }

  if (isSimpleStackable(itemToAdd)) {
    const catMax = itemToAdd.itemId === UNIFIED_CARTRIDGE_ITEM_ID
      ? (AMMO_SPECS[getCartridgeAmmoTypeId(itemToAdd) || 'ammo_9x18_fmj']?.maxStack || 500)
      : (ITEM_CATALOG[itemToAdd.itemId]?.maxStack ?? 1);
    itemToAdd.maxStack = itemToAdd.itemId === UNIFIED_CARTRIDGE_ITEM_ID
      ? catMax
      : Math.max(itemToAdd.maxStack || 1, catMax);
  } else {
    itemToAdd.count = 1;
    itemToAdd.maxStack = 1;
  }

  // 1. Auto-store currency/coins into leather wallet if player has one with space
  const isCurrency = itemToAdd.category === 'valuable' && (itemToAdd.itemId.startsWith('cash') || itemToAdd.itemId.startsWith('coin'));
  if (isCurrency) {
    const allContainers = getAllPlayerItemsFlat(player).filter(i => i && i.isContainer && i.itemId === 'wallet');
    for (const w of allContainers) {
      const check = canItemFitInContainer(w, itemToAdd);
      if (check.fits) {
        addItemToContainer(w, itemToAdd);
        addPlayerNotification(player, `Убрано в кошелёк: ${itemToAdd.nameRu}`, 'pickup');
        return true;
      }
    }
  }

  // 2. Try stacking into an existing identical stack in pockets if simple stackable
  if (isSimpleStackable(itemToAdd)) {
    const maxSlots = getPlayerTotalSlots(player);
    for (let i = 0; i < maxSlots; i++) {
      const existing = player.inventory[i];
      if (
        existing &&
        canStackVariantsTogether(existing, itemToAdd) &&
        isSimpleStackable(existing) &&
        existing.count < (existing.maxStack || 1)
      ) {
        const space = (existing.maxStack || 1) - existing.count;
        const toMerge = Math.min(space, itemToAdd.count);
        if (toMerge > 0) {
          const testCandidate: InventoryItem = { ...existing, count: existing.count + toMerge };
          if (canItemFitInCompartment(player, i, testCandidate, { ignoreSlotIdx: i }).fits) {
            existing.count += toMerge;
            itemToAdd.count -= toMerge;
            if (itemToAdd.count <= 0) {
              addPlayerNotification(player, `Добавлено в стопку: ${existing.nameRu} (×${existing.count})`, 'pickup');
              return true;
            }
          }
        }
      }
    }
  }

  // Helper to place into clothing pockets with slot compartment checks
  const tryPlaceInPockets = (): boolean => {
    const maxSlots = getPlayerTotalSlots(player);
    for (let i = 0; i < maxSlots; i++) {
      if (!player.inventory[i]) {
        const check = canItemFitInCompartment(player, i, itemToAdd);
        if (check.fits) {
          player.inventory[i] = itemToAdd;
          const comp = getSlotCompartment(player, i)?.compartment;
          const targetName = comp ? comp.nameRu : 'карман';
          addPlayerNotification(player, `Положено в ${targetName}: ${itemToAdd.nameRu}`, 'pickup');
          return true;
        }
      }
    }
    return false;
  };

  const activeHand = player.activeHand || 'right';
  const otherHand = activeHand === 'left' ? 'right' : 'left';

  const tryPlaceInHand = (hand: 'left' | 'right'): boolean => {
    const handItem = hand === 'left' ? player.leftHandItem : player.rightHandItem;
    if (!handItem) {
      if (hand === 'left') {
        player.leftHandItem = itemToAdd;
        addPlayerNotification(player, `Взято в левую руку: ${itemToAdd.nameRu}`, 'pickup');
      } else {
        player.rightHandItem = itemToAdd;
        addPlayerNotification(player, `Взято в правую руку: ${itemToAdd.nameRu}`, 'pickup');
      }
      return true;
    }
    return false;
  };

  // Default to pockets first so picking up items doesn't clog both hands; fall back to hands when pockets can't fit it
  if (options?.preferHands) {
    if (!options?.skipHands) {
      if (tryPlaceInHand(activeHand)) return true;
      if (tryPlaceInHand(otherHand)) return true;
    }
    if (tryPlaceInPockets()) return true;
  } else {
    if (tryPlaceInPockets()) return true;
    if (!options?.skipHands) {
      if (tryPlaceInHand(activeHand)) return true;
      if (tryPlaceInHand(otherHand)) return true;
    }
  }

  // Failed
  const reason = (player.leftHandItem && player.rightHandItem)
    ? 'Обе руки и карманы заняты. Освободите руку или место в рюкзаке'
    : 'Нет подходящих свободных карманов или места';
  addPlayerNotification(player, reason, 'warning');
  return false;
}

export function moveInventoryItem(player: Player, fromIdx: number, toIdx: number): boolean {
  if (!player.inventory) player.inventory = [];
  const maxSlots = getPlayerTotalSlots(player);
  if (fromIdx < 0 || toIdx < 0 || fromIdx >= maxSlots || toIdx >= maxSlots) {
    return false;
  }

  const itemFrom = player.inventory[fromIdx];
  const itemTo = player.inventory[toIdx];

  if (!itemFrom) return false;

  // Merge stacks of identical simple stackables (e.g. matching cartridges) when dropped onto each other
  if (
    itemTo &&
    fromIdx !== toIdx &&
    itemFrom.itemId === itemTo.itemId &&
    itemFrom.itemId === UNIFIED_CARTRIDGE_ITEM_ID &&
    getCartridgeAmmoTypeId(itemFrom) === getCartridgeAmmoTypeId(itemTo) &&
    itemTo.count < (itemTo.maxStack || 1)
  ) {
    const space = (itemTo.maxStack || 1) - itemTo.count;
    const toMerge = Math.min(space, itemFrom.count || 1);
    if (toMerge > 0) {
      const testMerged: InventoryItem = { ...itemTo, count: itemTo.count + toMerge };
      if (canItemFitInCompartment(player, toIdx, testMerged, { ignoreSlotIdx: toIdx }).fits) {
        itemTo.count += toMerge;
        itemFrom.count -= toMerge;
        if (itemFrom.count <= 0) {
          player.inventory[fromIdx] = null as any;
        }
        return true;
      }
    }
  }

  // Validate itemFrom fits in toIdx's compartment
  const checkFrom = canItemFitInCompartment(player, toIdx, itemFrom, { ignoreSlotIdx: fromIdx });
  if (!checkFrom.fits) {
    addPlayerNotification(player, checkFrom.reason || 'Нельзя положить этот предмет в данный отсек', 'warning');
    return false;
  }

  // Validate itemTo (if present) fits in fromIdx's compartment
  if (itemTo) {
    const checkTo = canItemFitInCompartment(player, fromIdx, itemTo, { ignoreSlotIdx: toIdx });
    if (!checkTo.fits) {
      addPlayerNotification(player, checkTo.reason || 'Нельзя переместить ответный предмет в этот отсек', 'warning');
      return false;
    }
  }

  // Swap
  player.inventory[fromIdx] = itemTo;
  player.inventory[toIdx] = itemFrom;

  return true;
}

export function removeItemFromPlayer(player: Player, itemIndex: number, count: number = 1): InventoryItem | null {
  if (!player.inventory || itemIndex < 0 || itemIndex >= player.inventory.length) {
    return null;
  }
  const item = player.inventory[itemIndex];
  if (!item || count <= 0) return null;
  if (item.count > count) return splitStack(item, count);
  player.inventory[itemIndex] = null as any;
  return item;
}

export function getCarKeyTier(carType?: string, priceRub?: number): 'classic'| 'flip'| 'smart'| 'display'{
  if (carType && (MASTER_VEHICLE_CONFIGS as any)[carType]?.keyTier) {
    return (MASTER_VEHICLE_CONFIGS as any)[carType].keyTier;
  }
  if (carType === 'supercar'|| carType === 'coupe_gt'|| (priceRub !== undefined && priceRub >= 2000000)) {
    return 'display';
  }
  if (
    carType === 'sedan_luxury'||
    carType === 'suv_luxury'||
    carType === 'sports'||
    carType === 'hatch_hot'||
    carType === 'van'||
    (priceRub !== undefined && priceRub >= 950000)
  ) {
    return 'smart';
  }
  if (
    carType === 'sedan_classic'||
    carType === 'micro_car'||
    carType === 'classic_compact'||
    carType === 'retro_bubble'||
    carType === 'tractor_mtz80'||
    carType === 'tractor_mtz82'||
    carType === 'moped_soviet'||
    carType === 'van_cargo_old'||
    (priceRub !== undefined && priceRub < 450000)
  ) {
    return 'classic';
  }
  return 'flip';
}

export function getCarKeyFeatures(tier: 'classic'| 'flip'| 'smart'| 'display'): ('lock'| 'unlock'| 'engine_start'| 'headlights'| 'horn')[] {
  switch (tier) {
    case 'display':
    case 'smart':
      return ['lock', 'unlock', 'engine_start', 'headlights', 'horn'];
    case 'flip':
      return ['lock', 'unlock', 'horn'];
    case 'classic':
    default:
      return ['lock', 'unlock'];
  }
}

export function playerHasKeyForVehicle(player: Player, vehicle: Vehicle): boolean {
  if (!player || !vehicle) return false;
  // If player owns it or spawned it
  if (vehicle.ownerId === 'player' || (vehicle as any).playerOwned || (vehicle as any).isSpawnedByPlayer) {
    return true;
  }
  // If vehicle already has an inserted key in ignition
  if (vehicle.insertedKeyId || vehicle.insertedKeyType) {
    return true;
  }
  const checkItem = (item: any): boolean => {
    if (!item) return false;
    if (typeof item.itemId === 'string' && (item.itemId.startsWith('car_key') || item.itemId === 'car_key_gold' || item.itemId === 'car_key_iron')) {
      if (item.vehicleId && item.vehicleId === vehicle.id) return true;
      if (item.carKeyId && vehicle.keyId && item.carKeyId === vehicle.keyId) return true;
      if (item.keyId && vehicle.keyId && item.keyId === vehicle.keyId) return true;
      // If player has a master or generic car key created for this spawn
      if (!item.vehicleId && !vehicle.keyId) return true;
    }
    if (Array.isArray(item.contents)) {
      return item.contents.some(checkItem);
    }
    return false;
  };
  if (player.inventory?.some(checkItem)) return true;
  if (checkItem(player.leftHandItem)) return true;
  if (checkItem(player.rightHandItem)) return true;
  if (player.equippedClothing && Object.values(player.equippedClothing).some(checkItem)) return true;
  return false;
}

export function getTargetVehicleForKey(player: Player, keyItem: InventoryItem, world?: GameWorld): Vehicle | null {
  if (!world || !world.vehicles || world.vehicles.length === 0) return null;

  // 1. Direct match by vehicleId
  if (keyItem.vehicleId) {
    const matched = world.vehicles.find(v => v.id === keyItem.vehicleId);
    if (matched) return matched;
  }

  // 2. Closest vehicle within 250px
  let closest: Vehicle | null = null;
  let minDist = 250;
  for (const v of world.vehicles) {
    const d = Math.hypot(v.x - player.x, v.y - player.y);
    if (d < minDist) {
      minDist = d;
      closest = v;
    }
  }
  return closest;
}

export function remoteToggleLock(
  player: Player,
  keyItem: InventoryItem,
  world?: GameWorld
): { success: boolean; message: string } {
  const targetVeh = getTargetVehicleForKey(player, keyItem, world);
  if (!targetVeh) {
    sound.playAlert();
    addPlayerNotification(player, 'Автомобиль находится слишком далеко для радиосигнала ключа!', 'warning');
    return { success: false, message: 'Автомобиль вне зоны действия'};
  }

  const dist = Math.hypot(targetVeh.x - player.x, targetVeh.y - player.y);
  const maxRange = keyItem.keyTier === 'display'? 320 : (keyItem.keyTier === 'smart'? 240 : (keyItem.keyTier === 'flip'? 160 : 70));
  if (dist > maxRange && !player.isInVehicle) {
    sound.playAlert();
    addPlayerNotification(player, `Слишком далеко (${Math.round(dist / 10)}м). Радиус действия ключа: ${Math.round(maxRange / 10)}м`, 'warning');
    return { success: false, message: 'Слишком далеко'};
  }

  targetVeh.isLocked = !targetVeh.isLocked;
  targetVeh.turnSignal = 'hazard';
  setTimeout(() => {
    if (targetVeh) targetVeh.turnSignal = 'none';
  }, 1200);

  sound.playPickup();
  const carName = keyItem.carName || targetVeh.type?.toUpperCase() || 'Автомобиль';
  const statusMsg = targetVeh.isLocked
    ? `Пик-пик! ЦЗ заблокирован: ${carName}`: `Пик-пик! ЦЗ разблокирован: ${carName}`;

  addPlayerNotification(player, statusMsg, targetVeh.isLocked ? 'warning': 'heal');
  return { success: true, message: statusMsg };
}

export function remoteToggleEngine(
  player: Player,
  keyItem: InventoryItem,
  world?: GameWorld
): { success: boolean; message: string } {
  const targetVeh = getTargetVehicleForKey(player, keyItem, world);
  if (!targetVeh) {
    sound.playAlert();
    addPlayerNotification(player, 'Автомобиль находится слишком далеко для автозапуска!', 'warning');
    return { success: false, message: 'Автомобиль не найден'};
  }

  const tier = keyItem.keyTier || getCarKeyTier(targetVeh.type, keyItem.carPrice);
  if (tier !== 'smart'&& tier !== 'display') {
    sound.playAlert();
    addPlayerNotification(player, 'На данном типе ключа нет модуля дистанционного автозапуска ДВС.', 'warning');
    return { success: false, message: 'Функция недоступна для этого ключа'};
  }

  const dist = Math.hypot(targetVeh.x - player.x, targetVeh.y - player.y);
  const maxRange = tier === 'display'? 320 : 240;
  if (dist > maxRange && !player.isInVehicle) {
    sound.playAlert();
    addPlayerNotification(player, `Слишком далеко (${Math.round(dist / 10)}м). Радиус автозапуска: ${Math.round(maxRange / 10)}м`, 'warning');
    return { success: false, message: 'Слишком далеко'};
  }

  if (!targetVeh.engineState) {
    targetVeh.engineState = {
      radiatorWater: 100,
      radiatorPunctured: false,
      oilLevel: 100,
      oilPunctured: false,
      engineHealth: 100,
      transmissionHealth: 100,
      batteryCharge: 100,
      starterWorking: true,
      engineRunning: false,
      engineStalled: false,
      isSeized: false,
      temperature: 20
    } as any;
  }

  const eng = targetVeh.engineState;
  const carName = keyItem.carName || targetVeh.type?.toUpperCase() || 'Автомобиль';

  if (eng.engineRunning) {
    // Stop engine remotely
    eng.engineRunning = false;
    eng.engineStalled = false;
    if (targetVeh.id === player.currentVehicleId) {
      sound.stopEngine();
    }
    targetVeh.turnSignal = 'hazard';
    setTimeout(() => {
      if (targetVeh) targetVeh.turnSignal = 'none';
    }, 1000);
    sound.playPickup();
    const msg = `Дистанционный автозапуск: Двигатель «${carName}» заглушен с брелока.`;
    addPlayerNotification(player, msg, 'warning');
    return { success: true, message: msg };
  } else {
    // Start engine remotely
    if (eng.isSeized || (eng.engineHealth ?? 100) <= 12) {
      sound.playAlert();
      addPlayerNotification(player, `Ошибка автозапуска: Двигатель «${carName}» поврежден или заклинил!`, 'warning');
      return { success: false, message: 'Двигатель поврежден'};
    }
    if (targetVeh.fuelSystem && targetVeh.fuelSystem.tankLevel <= 0) {
      sound.playAlert();
      addPlayerNotification(player, `Ошибка автозапуска: В баке «${carName}» нет топлива!`, 'warning');
      return { success: false, message: 'Нет топлива'};
    }
    if (eng.batteryCharge !== undefined && eng.batteryCharge < 15) {
      sound.playAlert();
      addPlayerNotification(player, `Ошибка автозапуска: Разряжен аккумулятор «${carName}»!`, 'warning');
      return { success: false, message: 'Разряжен аккумулятор'};
    }

    eng.engineRunning = true;
    eng.starterWorking = true;
    eng.engineStalled = false;
    targetVeh.turnSignal = 'hazard';
    setTimeout(() => {
      if (targetVeh) targetVeh.turnSignal = 'none';
    }, 2000);

    sound.playPickup();
    const msg = `Дистанционный автозапуск: ДВС «${carName}» успешно заведён с брелока!`;
    addPlayerNotification(player, msg, 'heal');
    return { success: true, message: msg };
  }
}

export function remoteToggleHeadlights(
  player: Player,
  keyItem: InventoryItem,
  world?: GameWorld
): { success: boolean; message: string } {
  const targetVeh = getTargetVehicleForKey(player, keyItem, world);
  if (!targetVeh) {
    sound.playAlert();
    addPlayerNotification(player, 'Автомобиль находится слишком далеко для сигнала!', 'warning');
    return { success: false, message: 'Автомобиль не найден'};
  }

  const tier = keyItem.keyTier || getCarKeyTier(targetVeh.type, keyItem.carPrice);
  if (tier !== 'smart'&& tier !== 'display') {
    sound.playAlert();
    addPlayerNotification(player, 'На данном ключе нет функции дистанционного включения фар.', 'warning');
    return { success: false, message: 'Функция недоступна для этого ключа'};
  }

  const dist = Math.hypot(targetVeh.x - player.x, targetVeh.y - player.y);
  const maxRange = tier === 'display'? 320 : 240;
  if (dist > maxRange && !player.isInVehicle) {
    sound.playAlert();
    addPlayerNotification(player, `Слишком далеко (${Math.round(dist / 10)}м). Радиус действия: ${Math.round(maxRange / 10)}м`, 'warning');
    return { success: false, message: 'Слишком далеко'};
  }

  targetVeh.headlightsOn = !targetVeh.headlightsOn;
  targetVeh.headlightMode = targetVeh.headlightsOn ? 'low': 'off';

  sound.playUseItem();
  const carName = keyItem.carName || targetVeh.type?.toUpperCase() || 'Автомобиль';
  const statusMsg = targetVeh.headlightsOn
    ? `Дистанционный свет («Проводи домой»): Фары «${carName}» включены`: `Дистанционный свет: Фары «${carName}» выключены`;

  addPlayerNotification(player, statusMsg, targetVeh.headlightsOn ? 'heal': 'warning');
  return { success: true, message: statusMsg };
}

export function remoteCarFinder(
  player: Player,
  keyItem: InventoryItem,
  world?: GameWorld
): { success: boolean; message: string } {
  const targetVeh = getTargetVehicleForKey(player, keyItem, world);
  if (!targetVeh) {
    sound.playAlert();
    addPlayerNotification(player, 'Автомобиль не найден поблизости!', 'warning');
    return { success: false, message: 'Автомобиль не найден'};
  }

  const dist = Math.hypot(targetVeh.x - player.x, targetVeh.y - player.y);
  const maxRange = 320;
  if (dist > maxRange && !player.isInVehicle) {
    sound.playAlert();
    addPlayerNotification(player, 'Автомобиль вне зоны слышимости сигнала!', 'warning');
    return { success: false, message: 'Слишком далеко'};
  }

  targetVeh.turnSignal = 'hazard';
  targetVeh.isHonking = true;
  sound.playHorn(targetVeh.type, 900, { x: targetVeh.x, y: targetVeh.y }, targetVeh.id);
  setTimeout(() => {
    if (targetVeh) {
      targetVeh.turnSignal = 'none';
      targetVeh.isHonking = false;
    }
  }, 1800);

  const carName = keyItem.carName || targetVeh.type?.toUpperCase() || 'Автомобиль';
  const msg = `Поиск на парковке: «${carName}» подал звуковой и световой сигнал!`;
  addPlayerNotification(player, msg, 'heal');
  return { success: true, message: msg };
}

export function getVehicleRequiredKeyType(typeOrVehicle: string | Vehicle): 'gold'| 'iron'| null {
  let type = '';
  if (typeof typeOrVehicle === 'string') {
    type = typeOrVehicle;
  } else {
    // Unowned (parked/map-spawned) vehicles don't require keys
    if (!typeOrVehicle.ownerId && !typeOrVehicle.keyId) return null;
    type = typeOrVehicle.type;
  }
  if (!type) return null;
  const t = type.toLowerCase();
  if ((MASTER_VEHICLE_CONFIGS as any)[t]?.requiredKeyType !== undefined) {
    return (MASTER_VEHICLE_CONFIGS as any)[t].requiredKeyType;
  }

  // Classic/old passenger retro cars
  if (
    t === 'classic_compact'|| 
    t === 'retro_bubble'|| 
    t === 'sedan_classic'|| 
    t === 'wagon_classic'|| 
    t === 'micro_car'||
    t === 'muscle_classic'||
    t === 'suv_classic_box'||
    t === 'offroad_hardcore') {
    return 'gold';
  }

  return null;
}

export function handleMechanicalKeyUsage(
  player: Player,
  item: InventoryItem,
  world?: GameWorld,
  fromHand?: 'left'| 'right'| null,
  fromInventoryIndex?: number
): { success: boolean; message: string } {
  if (!world) return { success: false, message: 'Окружение игры недоступно.'};

  const requiredType = item.itemId === 'car_key_gold'? 'gold': 'iron';

  // 1. If player is inside a vehicle
  if (player.isInVehicle && player.currentVehicleId) {
    const veh = world.vehicles.find(v => v.id === player.currentVehicleId);
    if (!veh) return { success: false, message: 'Транспортное средство не найдено.'};

    const vehicleRequiredKey = getVehicleRequiredKeyType(veh);
    if (!vehicleRequiredKey) {
      return { success: false, message: 'Этому современному автомобилю не требуется механический ключ зажигания!'};
    }

    if (vehicleRequiredKey !== requiredType) {
      const neededName = requiredType === 'gold'? 'Золотой ключ зажигания': 'Железный ключ зажигания';
      const requiredName = vehicleRequiredKey === 'gold'? 'Золотой': 'Железный';
      return { success: false, message: `Для зажигания этого ТС необходим ${requiredName} ключ!`};
    }

    if (veh.insertedKeyType !== undefined) {
      return { success: false, message: 'В замке зажигания уже находится другой ключ!'};
    }

    veh.insertedKeyType = requiredType;
    veh.insertedKeyId = item.vehicleId || 'any';
    sound.playKeyInsert(requiredType);
    addPlayerNotification(player, `Вы вставили ${requiredType === 'gold'? 'Золотой': 'Железный'} ключ в замок зажигания!`, 'pickup');

    if (fromHand) {
      takeItemFromHand(player, fromHand);
    } else if (fromInventoryIndex !== undefined) {
      removeItemFromPlayer(player, fromInventoryIndex, 1);
    }

    return { success: true, message: 'Ключ успешно вставлен в замок зажигания.'};
  }

  // 2. If player is outside
  const targetVeh = world.vehicles.find(v => Math.hypot(v.x - player.x, v.y - player.y) < 95);
  if (!targetVeh) {
    return { success: false, message: 'Вы слишком далеко от ТС или поблизости нет машин.'};
  }

  const vehicleRequiredKey = getVehicleRequiredKeyType(targetVeh);
  if (!vehicleRequiredKey) {
    return { success: false, message: 'Этот ключ не подходит к замкам дверей современного автомобиля.'};
  }

  if (vehicleRequiredKey !== requiredType) {
    const neededName = vehicleRequiredKey === 'gold'? 'Золотого': 'Железного';
    return { success: false, message: `Замки этой машины требуют ${neededName} ключа!`};
  }

  targetVeh.isLocked = !targetVeh.isLocked;
  sound.playLockToggle(targetVeh.isLocked, false, { x: targetVeh.x, y: targetVeh.y }, targetVeh.type, targetVeh.id);

  targetVeh.turnSignal = 'hazard';
  targetVeh.turnSignalTimer = 1.2;
  setTimeout(() => {
    if (targetVeh) targetVeh.turnSignal = 'none';
  }, 1200);

  const statusMsg = targetVeh.isLocked 
    ? 'Вы заперли транспорт ключом.': 'Вы отперли транспорт ключом.';
  addPlayerNotification(player, statusMsg, 'pickup');
  return { success: true, message: statusMsg };
}

export function insertKeyToVehicle(player: Player, vehicle: Vehicle, keyType: 'gold'| 'iron'): { success: boolean; message: string } {
  if (vehicle.insertedKeyType) {
    return { success: false, message: 'В замке зажигания уже есть ключ.'};
  }

  const keyItemId = keyType === 'gold'? 'car_key_gold': 'car_key_iron';
  
  if (player.leftHandItem && player.leftHandItem.itemId === keyItemId) {
    vehicle.insertedKeyType = keyType;
    vehicle.insertedKeyId = player.leftHandItem.vehicleId || 'any';
    takeItemFromHand(player, 'left');
    sound.playUseItem();
    addPlayerNotification(player, `Вы вставили ${keyType === 'gold'? 'Золотой': 'Железный'} ключ в замок зажигания!`, 'pickup');
    return { success: true, message: 'Ключ успешно вставлен.'};
  }
  if (player.rightHandItem && player.rightHandItem.itemId === keyItemId) {
    vehicle.insertedKeyType = keyType;
    vehicle.insertedKeyId = player.rightHandItem.vehicleId || 'any';
    takeItemFromHand(player, 'right');
    sound.playUseItem();
    addPlayerNotification(player, `Вы вставили ${keyType === 'gold'? 'Золотой': 'Железный'} ключ в замок зажигания!`, 'pickup');
    return { success: true, message: 'Ключ успешно вставлен.'};
  }

  if (player.inventory) {
    const idx = player.inventory.findIndex(i => i && i.itemId === keyItemId);
    if (idx !== -1) {
      const item = player.inventory[idx];
      vehicle.insertedKeyType = keyType;
      vehicle.insertedKeyId = item.vehicleId || 'any';
      removeItemFromPlayer(player, idx, 1);
      sound.playUseItem();
      addPlayerNotification(player, `Вы вставили ${keyType === 'gold'? 'Золотой': 'Железный'} ключ в замок зажигания!`, 'pickup');
      return { success: true, message: 'Ключ успешно вставлен.'};
    }
  }

  return { success: false, message: 'У вас нет подходящего ключа в руках или инвентаре.'};
}

export function takeOutKeyFromVehicle(player: Player, vehicle: Vehicle): { success: boolean; message: string } {
  if (!vehicle.insertedKeyType) {
    return { success: false, message: 'В замке зажигания нет ключа.'};
  }

  const keyType = vehicle.insertedKeyType;
  const keyItemId = keyType === 'gold'? 'car_key_gold': 'car_key_iron';

  const newKeyItem = createItem(keyItemId, 1);
  newKeyItem.vehicleId = vehicle.id;
  newKeyItem.keyTier = 'classic';
  newKeyItem.nameRu = keyType === 'gold'? 'Золотой ключ зажигания': 'Железный ключ зажигания';
  
  const added = addItemToPlayer(player, newKeyItem);
  if (!added) {
    return { success: false, message: 'Инвентарь полон! Освободите место, чтобы достать ключ.'};
  }

  vehicle.insertedKeyType = undefined;
  vehicle.insertedKeyId = undefined;
  
  if (vehicle.engineState && vehicle.engineState.engineRunning) {
    vehicle.engineState.engineRunning = false;
    vehicle.engineState.engineRPM = 0;
    addPlayerNotification(player, 'Вы вынули ключ из зажигания — двигатель заглох.', 'warning');
  } else {
    addPlayerNotification(player, 'Вы вынули ключ зажигания.', 'pickup');
  }

  sound.playUseItem();
  return { success: true, message: 'Ключ успешно извлечен.'};
}

export function handleCarKeyActivation(
  player: Player,
  keyItem: InventoryItem,
  world?: GameWorld,
  action?: 'toggle_lock'| 'toggle_engine'| 'toggle_headlights'| 'horn'): { success: boolean; message: string } {
  if (action === 'toggle_engine') {
    return remoteToggleEngine(player, keyItem, world);
  }
  if (action === 'toggle_headlights') {
    return remoteToggleHeadlights(player, keyItem, world);
  }
  if (action === 'horn') {
    return remoteCarFinder(player, keyItem, world);
  }
  return remoteToggleLock(player, keyItem, world);
}

export function activateTowRopeItem(
  player: Player,
  world: GameWorld | undefined,
  consumeItemCallback: () => void
): { success: boolean; message: string } {
  if (!world) {
    return { success: false, message: 'Мир игры не инициализирован' };
  }
  if (player.isInVehicle) {
    return { success: false, message: 'Вы не можете использовать трос, находясь внутри машины' };
  }

  // 1. Find the nearest vehicle within physical reach of the player
  let closestVehicle: Vehicle | null = null;
  let minDistance = 46; // Physical interaction distance (similar to hose/hitch)
  let bestIsFront = false;
  let bestAttachPos = { x: 0, y: 0 };

  for (const veh of world.vehicles) {
    const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
    const cosA = Math.cos(veh.angle);
    const sinA = Math.sin(veh.angle);

    // Front bumper anchor
    const fx = veh.x + cosA * (cfg.length / 2 + 1);
    const fy = veh.y + sinA * (cfg.length / 2 + 1);
    const distF = Math.hypot(fx - player.x, fy - player.y);

    // Rear bumper anchor
    const rx = veh.x - cosA * (cfg.length / 2 + 1);
    const ry = veh.y - sinA * (cfg.length / 2 + 1);
    const distR = Math.hypot(rx - player.x, ry - player.y);

    if (distF < minDistance && distF < distR) {
      minDistance = distF;
      closestVehicle = veh;
      bestIsFront = true;
      bestAttachPos = { x: fx, y: fy };
    } else if (distR < minDistance) {
      minDistance = distR;
      closestVehicle = veh;
      bestIsFront = false;
      bestAttachPos = { x: rx, y: ry };
    }
  }

  if (!closestVehicle) {
    return { success: false, message: 'Подойдите ближе к переднему или заднему бамперу автомобиля' };
  }

  const vehName = CAR_CONFIGS[closestVehicle.type]?.name || closestVehicle.type;
  const bumperText = bestIsFront ? 'передний бампер' : 'задний бампер';

  // CASE A: Player is not dragging a rope yet. Hook first end of the rope!
  if (!player.heldTowRope) {
    const ropeLen = 140; // 14 meters
    const numSegs = 14;
    const segLen = ropeLen / (numSegs - 1);
    const segments = [];
    
    // Create rope physical segments from bumper to player
    for (let i = 0; i < numSegs; i++) {
      const frac = i / (numSegs - 1);
      const rx = bestAttachPos.x + (player.x - bestAttachPos.x) * frac;
      const ry = bestAttachPos.y + (player.y - bestAttachPos.y) * frac;
      segments.push({ x: rx, y: ry, oldX: rx, oldY: ry });
    }

    player.heldTowRope = {
      vehicleId: closestVehicle.id,
      isFront: bestIsFront,
      maxLength: ropeLen,
      segments,
      segmentLength: segLen
    };

    sound.playPickup();
    addPlayerNotification(
      player,
      `Буксировочный трос прицеплен за ${bumperText} машины ${vehName}! Теперь подойдите ко второму автомобилю и закрепите его.`,
      'info'
    );
    return { success: true, message: `Трос прицеплен к ${vehName}` };
  }

  // CASE B: Player is holding one end of the rope. Connect to second vehicle!
  const firstVehId = player.heldTowRope.vehicleId;
  const firstIsFront = player.heldTowRope.isFront;

  if (firstVehId === closestVehicle.id && firstIsFront === bestIsFront) {
    return { success: false, message: 'Нельзя прицепить оба конца троса к одному и тому же месту' };
  }

  // Create a brand new physical TowingRope between Vehicle A and Vehicle B!
  const newRopeId = 'tow_rope_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
  
  if (!world.towingRopes) {
    world.towingRopes = [];
  }

  // We reuse the segments simulated by the player to avoid snaps, but we pin node N to the new vehicle
  const segments = [...player.heldTowRope.segments];
  const lastSeg = segments[segments.length - 1];
  lastSeg.x = bestAttachPos.x;
  lastSeg.y = bestAttachPos.y;
  lastSeg.oldX = bestAttachPos.x;
  lastSeg.oldY = bestAttachPos.y;

  const newRope: TowingRope = {
    id: newRopeId,
    vehicleAId: firstVehId,
    isFrontA: firstIsFront,
    vehicleBId: closestVehicle.id,
    isFrontB: bestIsFront,
    maxLength: player.heldTowRope.maxLength,
    segments,
    segmentLength: player.heldTowRope.segmentLength
  };

  world.towingRopes.push(newRope);

  // Success! Clean up player's dragging state and consume the item
  player.heldTowRope = null;
  consumeItemCallback();

  sound.playPickup(); // Clank sound
  addPlayerNotification(
    player,
    `Буксировочный трос натянут между машинами. Чтобы отцепить трос, наведите на крюк и нажмите ПКМ или удерживайте палец.`,
    'info'
  );

  return { success: true, message: 'Буксировочный трос натянут' };
}

export function isButcherableItem(itemId: string): boolean {
  const parts = itemId.split('_');
  if (parts.length < 2) return false;
  const suffix = parts.slice(1).join('_'); // handles cases like 'carcass_raw' and 'carcass_dressed'
  
  const animalIds = ['beef', 'pork', 'mutton', 'venison', 'goat'];
  const birdIds = ['chicken', 'duck', 'goose', 'turkey', 'pheasant', 'quail'];
  const fishIds = ['salmon', 'tuna', 'cod', 'perch', 'herring', 'pike', 'eel', 'catfish'];
  
  const prefix = parts[0];
  
  if (animalIds.includes(prefix)) {
    return ['carcass', 'side', 'quarter'].includes(suffix);
  }
  if (birdIds.includes(prefix)) {
    return ['carcass_raw', 'carcass_dressed'].includes(suffix);
  }
  if (fishIds.includes(prefix)) {
    return suffix === 'whole';
  }
  return false;
}

export function hasKnife(player: Player): boolean {
  const isKnifeId = (id?: string) => id === 'kitchen_knife' || id === 'kitchen_knife_chef' || id === 'pocket_knife';
  if (player.leftHandItem && isKnifeId(player.leftHandItem.itemId)) {
    return true;
  }
  if (player.rightHandItem && isKnifeId(player.rightHandItem.itemId)) {
    return true;
  }
  if (player.inventory) {
    for (const item of player.inventory) {
      if (item && isKnifeId(item.itemId)) {
        return true;
      }
    }
  }
  return false;
}

export function butcherItem(player: Player, item: InventoryItem, world?: GameWorld): { success: boolean; message: string } {
  if (!hasKnife(player)) {
    addPlayerNotification(
      player,
      `Для разделки ${item.nameRu} вам необходим нож в руках или инвентаре! Есть сырую тушу целиком невозможно.`,
      'warning'
    );
    return { success: false, message: 'Нож не найден' };
  }

  const parts = item.itemId.split('_');
  const prefix = parts[0];
  const suffix = parts.slice(1).join('_');

  const animalIds = ['beef', 'pork', 'mutton', 'venison', 'goat'];
  const birdIds = ['chicken', 'duck', 'goose', 'turkey', 'pheasant', 'quail'];
  const fishIds = ['salmon', 'tuna', 'cod', 'perch', 'herring', 'pike', 'eel', 'catfish'];

  triggerPlayerActionAnim(player, 'knife_slash', 0.85, 'kitchen_knife');
  sound.playPropBreak('metal'); // Slicing sound

  const spawnOrGive = (id: string) => {
    const newItem = createItem(id, 1);
    const success = addItemToPlayer(player, newItem);
    if (!success && world) {
      if (!world.groundItems) world.groundItems = [];
      const angle = player.angle || 0;
      const gx = player.x + Math.cos(angle) * (20 + Math.random() * 15);
      const gy = player.y + Math.sin(angle) * (20 + Math.random() * 15);
      world.groundItems.push({
        id: `ground_${newItem.id}_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        x: gx,
        y: gy,
        item: newItem,
        spawnTime: Date.now()
      });
      addPlayerNotification(player, `Выпало на землю: ${newItem.nameRu} (нет места в инвентаре)`, 'info');
    }
  };

  if (animalIds.includes(prefix)) {
    if (suffix === 'carcass') {
      spawnOrGive(`${prefix}_side`);
      spawnOrGive(`${prefix}_side`);
      addPlayerNotification(player, `Разделка завершена: ${item.nameRu} разделена на 2 полутуши!`, 'heal');
      return { success: true, message: 'Туша разделана' };
    } else if (suffix === 'side') {
      spawnOrGive(`${prefix}_quarter`);
      spawnOrGive(`${prefix}_quarter`);
      addPlayerNotification(player, `Разделка завершена: ${item.nameRu} разделена на 2 четвертины!`, 'heal');
      return { success: true, message: 'Полутуша разделана' };
    } else if (suffix === 'quarter') {
      const subCuts = [
        'tenderloin_huge',
        'brisket_large',
        'rump_large',
        'neck_medium',
        'ribs_medium',
        'liver',
        'bone_marrow',
        'tallow'
      ];
      for (const sc of subCuts) {
        spawnOrGive(`${prefix}_${sc}`);
      }
      addPlayerNotification(player, `Разделка завершена: ${item.nameRu} разделана на вырезку, окорок, грудинку, ребра, субпродукты и кости!`, 'heal');
      return { success: true, message: 'Четвертина разделана' };
    }
  }

  if (birdIds.includes(prefix)) {
    if (suffix === 'carcass_raw') {
      spawnOrGive(`${prefix}_carcass_dressed`);
      spawnOrGive(`${prefix}_giblets`);
      spawnOrGive(`${prefix}_necks_small`);
      addPlayerNotification(player, `Вы выпотрошили ${item.nameRu}: получена потрошеная тушка, потроха и шея.`, 'heal');
      return { success: true, message: 'Птица выпотрошена' };
    } else if (suffix === 'carcass_dressed') {
      spawnOrGive(`${prefix}_breast_large`);
      spawnOrGive(`${prefix}_breast_large`);
      spawnOrGive(`${prefix}_thighs_medium`);
      spawnOrGive(`${prefix}_thighs_medium`);
      spawnOrGive(`${prefix}_drumsticks_medium`);
      spawnOrGive(`${prefix}_drumsticks_medium`);
      spawnOrGive(`${prefix}_wings_small`);
      spawnOrGive(`${prefix}_wings_small`);
      spawnOrGive(`${prefix}_bones`);
      addPlayerNotification(player, `Разделка завершена: потрошеная ${item.nameRu} разделана на грудки, бедра, голени, крылышки и остов!`, 'heal');
      return { success: true, message: 'Птица разделана' };
    }
  }

  if (fishIds.includes(prefix)) {
    if (suffix === 'whole') {
      spawnOrGive(`${prefix}_fillet`);
      spawnOrGive(`${prefix}_fillet`);
      spawnOrGive(`${prefix}_head`);
      spawnOrGive(`${prefix}_skeleton`);
      addPlayerNotification(player, `Разделка завершена: цельная рыба ${item.nameRu} разделана на филе, голову и хребет!`, 'heal');
      return { success: true, message: 'Рыба разделана' };
    }
  }

  return { success: false, message: 'Неподдерживаемый предмет для разделки' };
}

/**
 * Applies secondary hydration, taste, or toxicity effects when consuming a solid item
 * that was soaked/submerged inside a hybrid liquid container (e.g. carrot in water/broth, or contaminated by fuel).
 */
function applySoakedLiquidEffectsOnConsume(player: Player, item: InventoryItem, portionFactor: number): void {
  if (!item.soakedLiquidId || (item.wetness || 0) < 15) return;
  const liqDef = LIQUID_REGISTRY[item.soakedLiquidId as LiquidId];
  if (!liqDef) return;
  const soakStrength = Math.min(1, (item.wetness || 0) / 100) * Math.max(0.25, Math.min(1, portionFactor));

  if (!liqDef.isDrinkable) {
    const nauseaAdd = Math.round(28 * soakStrength);
    const hpLoss = Math.round(12 * soakStrength);
    player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + nauseaAdd);
    player.needs.health = Math.max(0, player.needs.health - hpLoss);
    addPlayerNotification(
      player,
      `Фу! ${item.nameRu} пропитан(а) технической жидкостью (${item.soakedLiquidNameRu || liqDef.nameRu}) — вас мутит!`,
      'warning'
    );
    return;
  }

  if (liqDef.effects) {
    if (liqDef.effects.thirst) {
      const tAdd = Math.round(liqDef.effects.thirst * 0.22 * soakStrength * 10) / 10;
      player.needs.thirst = Math.min(100, Math.max(0, player.needs.thirst + tAdd));
      if (player.bodyState) {
        player.bodyState.hydration = Math.min(100, player.bodyState.hydration + tAdd);
      }
    }
    if (liqDef.effects.hunger) {
      const hAdd = Math.round(liqDef.effects.hunger * 0.14 * soakStrength * 10) / 10;
      player.needs.hunger = Math.min(100, Math.max(0, player.needs.hunger + hAdd));
    }
  }
}

export function useItemOnPlayer(
  player: Player,
  itemIndex: number,
  world?: GameWorld,
  targetInjuryId?: string
): { success: boolean; message: string } {
  if (!player.inventory || itemIndex < 0 || itemIndex >= player.inventory.length) {
    return { success: false, message: 'Предмет не найден'};
  }

  const item = player.inventory[itemIndex];
  if (!item || !item.usable || item.produceAttributes?.edible === false) {
    return { success: false, message: 'Этот предмет нельзя использовать напрямую'};
  }

  // Household & hygiene items (never fall back to eating!)
  if (
    item.itemId === 'matches_box' ||
    item.itemId === 'soap_bar' ||
    item.itemId === 'wet_wipes_pack' ||
    item.itemId === 'toilet_paper_roll' ||
    item.itemId === 'dish_sponge' ||
    item.itemId === 'toothbrush'
  ) {
    if (item.itemId === 'matches_box') {
      const left = typeof item.portions === 'number' ? item.portions : 50;
      if (left <= 0) return { success: false, message: 'Спички закончились' };
      item.portions = left - 1;
      let ignited = 0;
      if (world) {
        const handAng = player.aimAngle ?? player.angle ?? 0;
        world.particles.push({
          x: player.x + Math.cos(handAng) * 7,
          y: player.y + Math.sin(handAng) * 7,
          vx: Math.cos(handAng) * 5,
          vy: Math.sin(handAng) * 5 - 8,
          radius: 4.5,
          color: '#f97316',
          alpha: 0.92,
          life: 0,
          maxLife: 0.25,
          type: 'flame'
        });
        if (world.stains) {
          for (const st of world.stains) {
            if (
              !st.onFire &&
              Math.hypot(st.x - player.x, st.y - player.y) < 95 &&
              (st.type === 'fuel' || st.type === 'diesel' || st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'alcohol')
            ) {
              st.onFire = true;
              st.fireIntensity = 0.35;
              ignited++;
            }
          }
        }
      }
      if (item.portions <= 0 && (item.count ?? 1) <= 1) {
        player.inventory.splice(itemIndex, 1);
      } else if (item.portions <= 0) {
        item.count = (item.count ?? 1) - 1;
        item.portions = item.maxPortions ?? 50;
      }
      return {
        success: true,
        message: ignited > 0 ? `Подожгли разлив спичкой (осталось ${Math.max(0, item.portions ?? 0)})` : `Чиркнули спичкой (осталось ${Math.max(0, item.portions ?? 0)})`
      };
    }
    if (item.itemId === 'soap_bar' || item.itemId === 'wet_wipes_pack' || item.itemId === 'toilet_paper_roll') {
      if (typeof item.portions === 'number' && item.portions > 0) {
        item.portions -= 1;
        if (item.portions <= 0) {
          if ((item.count ?? 1) > 1) {
            item.count = (item.count ?? 1) - 1;
            item.portions = item.maxPortions ?? 10;
          } else {
            player.inventory.splice(itemIndex, 1);
          }
        }
      }
      if (item.itemId === 'soap_bar' || item.itemId === 'wet_wipes_pack') {
        player.needs.energy = Math.min(100, player.needs.energy + 2);
      }
      const msg =
        item.itemId === 'soap_bar'
          ? 'Вымыли руки с мылом'
          : item.itemId === 'wet_wipes_pack'
            ? 'Протёрли руки влажной салфеткой'
            : 'Использовали туалетную бумагу';
      return { success: true, message: msg };
    }
    if (item.itemId === 'toothbrush') {
      player.needs.energy = Math.min(100, player.needs.energy + 2);
      return { success: true, message: 'Почистили зубы — свежее дыхание' };
    }
    return { success: true, message: 'Губка готова к мытью посуды' };
  }

  // Weapons, Magazines, Ammunition & Pneumatic/Maintenance Gear (Inventory activation)
  if (isWeaponItemId(item.itemId)) {
    const hand: 'left' | 'right' = player.activeHand === 'left' ? 'left' : 'right';
    const prevHand = hand === 'left' ? player.leftHandItem : player.rightHandItem;
    const equipped = item;
    player.inventory[itemIndex] = null as any;
    if (hand === 'left') player.leftHandItem = equipped;
    else player.rightHandItem = equipped;
    if (prevHand) {
      addItemToPlayer(player, prevHand, { preferPockets: true, skipHands: true });
    }
    sound.playWeaponMechanical('mag_in', 0.75);
    addPlayerNotification(player, `Взято в руки: ${equipped.nameRu}`, 'info');
    return { success: true, message: `Взято в руки: ${equipped.nameRu}` };
  }
  if (isMagazineItemId(item.itemId)) {
    const res = loadMagazineFromInventory(player, item);
    addPlayerNotification(player, res.messageRu, res.loadedCount > 0 ? 'info' : 'warning');
    return { success: res.loadedCount > 0, message: res.messageRu };
  }
  if (isAmmoItemId(item.itemId)) {
    const ammoTypeId = getCartridgeAmmoTypeId(item) || 'ammo_9x18_fmj';
    const candidates: Array<{ mag: InventoryItem; parentWpn?: InventoryItem }> = [];
    const handItems = [player.leftHandItem, player.rightHandItem];
    for (const hItem of handItems) {
      if (!hItem) continue;
      if (isWeaponItemId(hItem.itemId) && hItem.weaponState?.insertedMag) {
        candidates.push({ mag: hItem.weaponState.insertedMag, parentWpn: hItem });
      } else if (isMagazineItemId(hItem.itemId)) {
        candidates.push({ mag: hItem });
      }
    }
    for (const flatItem of getAllPlayerItemsFlat(player)) {
      if (!flatItem) continue;
      if (isMagazineItemId(flatItem.itemId)) {
        candidates.push({ mag: flatItem });
      } else if (isWeaponItemId(flatItem.itemId) && flatItem.weaponState?.insertedMag) {
        candidates.push({ mag: flatItem.weaponState.insertedMag, parentWpn: flatItem });
      }
    }
    const foundTarget = candidates.find(({ mag }) => {
      const mTypeId = getMagazineTypeId(mag);
      const mSpec = mTypeId ? MAGAZINE_SPECS[mTypeId] : null;
      if (!mSpec || !mSpec.compatibleAmmoIds.includes(ammoTypeId)) return false;
      return (mag.magazineState?.rounds.length ?? 0) < (mag.magazineState?.capacity ?? mSpec.capacity);
    });
    if (foundTarget) {
      const res = loadMagazineFromInventory(player, foundTarget.mag, ammoTypeId);
      if (foundTarget.parentWpn) recalculateWeaponWeight(foundTarget.parentWpn);
      addPlayerNotification(player, res.messageRu, res.loadedCount > 0 ? 'info' : 'warning');
      return { success: res.loadedCount > 0, message: res.messageRu };
    }
    const heldWpn = getReloadableHeldWeapon(player);
    if (heldWpn && heldWpn.spec.compatibleAmmoIds.includes(ammoTypeId)) {
      startWeaponReload(player, world);
      return { success: true, message: `Зарядка ${heldWpn.spec.shortNameRu}` };
    }
    addPlayerNotification(player, 'Возьмите совместимое оружие и нажмите R для зарядки', 'info');
    return { success: false, message: 'Нет неполных совместимых магазинов' };
  }
  if (item.itemId === 'co2_cartridge_12g') {
    const res = installCo2IntoWeapon(player);
    if (res.ok) {
      if ((item.count ?? 1) <= 1) player.inventory[itemIndex] = null as any;
      else item.count = (item.count ?? 1) - 1;
    }
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }
  if (item.itemId === 'pcp_hand_pump') {
    const res = pumpPcpWeapon(player);
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }
  if (item.itemId === 'gun_oil_kit') {
    const res = cleanWeaponWithOil(player);
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }

  // Eating fruits directly off a plant_branch (decrements attachedFruit.count, leaves empty branch when 0)
  if (item.itemId === 'plant_branch') {
    const br = item.branchAttributes;
    if (!br || !br.attachedFruit || br.attachedFruit.count <= 0) {
      return { success: false, message: 'На этой ветке нет плодов' };
    }
    if ((player.needs.fullness || 0) >= 98) {
      addPlayerNotification(player, 'Вы слишком сыты. Подождите, пока переварится.', 'warning');
      return { success: false, message: 'Слишком сытно' };
    }
    if ((player.needs.nausea || 0) >= 65) {
      addPlayerNotification(player, 'Вас тошнит. Сейчас нельзя есть.', 'warning');
      return { success: false, message: 'Тошнит' };
    }
    const f = br.attachedFruit;
    const hGain = Math.max(2, Math.round(f.fruitAttributes.weightGrams * 0.08));
    const tGain = Math.max(1, Math.round((f.fruitAttributes.juiciness / 100) * 5));
    ingestNutritionAndFluid(player, {
      hungerGain: hGain,
      thirstGain: tGain,
      fullnessGain: 2,
      isLiquid: false
    });
    soothePanic(player, 15);
    applyConsumptionThermodynamics(player, item.temperature ?? 20.0, f.nameRu, false);
    triggerPlayerActionAnim(player, 'eating', 0.9, f.itemId);
    sound.playEat();
    const nextCount = f.count - 1;
    applyBranchAttributesToItem(item, {
      ...br,
      attachedFruit: nextCount > 0 ? { ...f, count: nextCount } : null
    });
    normalizeItemAttributes(item);
    addPlayerNotification(
      player,
      nextCount > 0
        ? `Съеден плод с ветки: ${f.nameRu} (осталось ${nextCount} шт.)`
        : `Вы съели последний плод (${f.nameRu}). Осталась пустая ветка.`,
      'food'
    );
    return { success: true, message: `Съедено с ветки: ${f.nameRu}` };
  }

  // 1. Sealed discrete packages (unseal first, including single-use or hybrid packages with solid contents)
  const isUnopenedPackage =
    !item.isOpen &&
    isPackageContainerItem(item) &&
    Boolean(
      item.singleUseContainer ??
      ITEM_CATALOG[item.itemId]?.singleUseContainer ??
      ((item.itemId.startsWith('paper_packaging') || item.itemId.startsWith('candy_pouch') || item.itemId.startsWith('chocolate_pack') || item.itemId.startsWith('tea_pack_') || item.itemId.startsWith('coffee_pack_')) && !item.itemId.includes('_open'))
    );
  if (isUnopenedPackage) {
    return unpackSingleUseContainer(player, item, world, undefined, targetInjuryId);
  }

  // 2. Closed bottles, cans, jars, canisters, boxes, cloth sacks, medical tubes, ampoules, aerosols, tetra paks
  if (isFluidContainerClosed(item)) {
    const medId = item.fluidStorage?.attributes?.medicalEffectId;
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId);
      } else if (!medId && (item.fluidStorage?.currentMl || 0) > 0) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId);
      } else {
        triggerPlayerActionAnim(player, 'unpacking', 0.85, item.itemId);
      }
    }
    return res;
  }

  // 3. Liquid-filled hybrid containers (drink/pour/spray/extinguish first when containing fluid)
  if (item.fluidStorage && item.fluidStorage.currentMl > 0) {
    const medId = item.fluidStorage.attributes?.medicalEffectId;
    if (medId && player.bodyState) {
      const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
      if (!medRes.applied && medRes.errorMsg) {
        return { success: false, message: medRes.errorMsg };
      }
    }
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId);
      } else if (!medId) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId);
      }
    }
    return res;
  }

  // 4. Opened packages with solid items (extract piece or consume 1 pill/candy/snack)
  const isOpenedPackageWithContents =
    Boolean(item.isOpen || item.itemId === 'pouch_sealed_snack_torn' || item.itemId === 'egg_carton_10_open') &&
    isPackageContainerItem(item) &&
    Boolean(item.contents && item.contents.length > 0);
  if (isOpenedPackageWithContents) {
    return unpackSingleUseContainer(player, item, world, undefined, targetInjuryId);
  }

  // 5. Open dry reusable filled containers (lukoshko, dry bags, open cardboard boxes, open cloth sacks)
  const reusableRes = handleReusableFilledContainerAction(player, item, world);
  if (reusableRes) {
    return reusableRes;
  }

  // Check if item is butcherable (carcasses, sides, quarters, whole birds/fish)
  if (isButcherableItem(item.itemId)) {
    const res = butcherItem(player, item, world);
    if (res.success) {
      removeItemFromPlayer(player, itemIndex, 1);
    }
    return res;
  }

  // Tow Rope activation from Inventory
  if (item.itemId === 'tow_rope') {
    return activateTowRopeItem(player, world, () => {
      removeItemFromPlayer(player, itemIndex, 1);
    });
  }

  // Furniture item -> Equip to hand for placement
  if (item.itemId.startsWith('furn_') || item.category === ('furniture' as any)) {
    const res = takeOneToHand(player, itemIndex, player.activeHand === 'left'? 'left': 'right');
    if (res.success) {
      sound.playPickup();
      addPlayerNotification(player, `Мебель взята в руки: ${item.nameRu}. Нажмите E, чтобы поставить`, 'info');
    } else {
      addPlayerNotification(player, res.message, 'warning');
    }
    return res;
  }

  // Physical banknotes & coins deposits
  if (item.itemId.startsWith('cash_') || item.itemId.startsWith('coin_')) {
    let value = 0;
    if (item.itemId === 'cash_5000') value = 5000;
    else if (item.itemId === 'cash_1000') value = 1000;
    else if (item.itemId === 'cash_500') value = 500;
    else if (item.itemId === 'cash_100') value = 100;
    else if (item.itemId === 'cash_50') value = 50;
    else if (item.itemId === 'cash_10') value = 10;
    else if (item.itemId === 'coin_10') value = 10;
    else if (item.itemId === 'coin_5') value = 5;
    else if (item.itemId === 'coin_2') value = 2;
    else if (item.itemId === 'coin_1') value = 1;

    if (value > 0) {
      const count = item.count;
      addPlayerCash(player, value * count);
      removeItemFromPlayer(player, itemIndex, count);
      sound.playPickup();
      addPlayerNotification(player, `Зачислено в кошелёк: +$${value * count}`, 'pickup');
      return { success: true, message: `Зачислено в кошелёк: +$${value * count}`};
    }
  }

  const def = ITEM_CATALOG[item.itemId];

  // Smartphone activation (screen & interactive apps)
  if (item.itemId === 'phone' || item.itemId.startsWith('phone_') || item.itemId === 'smartphone' || item.phoneAttributes || item.phoneSpecs) {
    triggerPlayerActionAnim(player, 'using_phone', 1.8, item.itemId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open_phone_modal', { detail: { item } }));
    }
    sound.playPhoneChime();
    const phoneTitle = item.phoneAttributes ? `${item.phoneAttributes.brand} ${item.phoneAttributes.modelName}` : item.nameRu;
    return { success: true, message: `Открыт экран: ${phoneTitle}`};
  }

  // Watches & valuables inspection from inventory
  if (item.itemId === 'valuable_gold_watch' || item.itemId === 'valuable_silver_pocket_watch') {
    triggerPlayerActionAnim(player, 'checking_watch', 1.6, item.itemId, 'left');
    sound.playUseItem();
    addPlayerNotification(player, `Вы смотрите на ${item.nameRu}. Механизм работает с безупречной точностью.`, 'info');
    return { success: true, message: `Время проверено по ${item.nameRu}` };
  }

  // Kitchen knife inspection from inventory
  if (item.itemId === 'kitchen_knife' || item.itemId === 'kitchen_knife_chef') {
    triggerPlayerActionAnim(player, 'knife_slash', 0.75, 'kitchen_knife');
    sound.playUseItem();
    addPlayerNotification(player, `Острый кухонный нож. Активируйте в активной руке (ПКМ / удержание) для взмаха.`, 'info');
    return { success: true, message: 'Кухонный нож осмотрен' };
  }

  // Electric kettle inspection from inventory (when empty)
  if ((item.itemId === 'kettle' && item.kitchenwareAttributes?.isElectric && (!item.fluidStorage || item.fluidStorage.currentMl <= 0)) || item.itemId === 'kitchen_kettle_electric') {
    sound.playUseItem();
    addPlayerNotification(player, `Электрочайник с подсветкой. Налейте воды или поставьте на кухонный стол.`, 'info');
    return { success: true, message: 'Электрочайник проверен' };
  }

  // Single-serve dry tea & coffee portions (do not eat dry!)
  if (
    item.itemId === 'tea_bag_single' ||
    item.itemId === 'tea_pyramid_single' ||
    item.itemId === 'tea_puerh_mini' ||
    item.itemId === 'coffee_drip_single' ||
    item.itemId === 'coffee_capsule_single' ||
    item.itemId === 'coffee_stick_single' ||
    item.itemId === 'coffee_sachet_single'
  ) {
    sound.playUseItem();
    const tip = item.attributes?.state === 'brewed'
      ? 'Уже заварено. Повторное заваривание даст слабый настой.'
      : item.itemId === 'coffee_capsule_single'
      ? 'Используйте капсулу в капсульной кофемашине.'
      : item.itemId === 'coffee_stick_single' || item.itemId === 'coffee_sachet_single'
      ? 'Положите в кружку с горячей водой — содержимое растворится.'
      : 'Для заваривания положите в кружку или чайник с горячей водой.';
    addPlayerNotification(player, `${item.nameRu}. ${tip}`, 'info');
    return { success: true, message: tip };
  }

  // Apartment key usage (Lock/Unlock apartment door or inspect key code)
  if (item.itemId === 'apartment_key' || item.itemId === 'apartment_key_spare') {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('apartment_key_activated', { detail: { item } }));
    }
    sound.playUseItem();
    addPlayerNotification(player, `Ключ: ${item.nameRu}`, 'info');
    return { success: true, message: `Ключ: ${item.nameRu}` };
  }

  // Real estate legal deeds and documents inspection
  if (item.itemId === 'property_deed_egrn' || item.itemId === 'property_contract_dkp' || item.itemId === 'property_tech_passport') {
    triggerPlayerActionAnim(player, 'unpacking', 1.2, item.itemId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open_property_document_modal', { detail: { item } }));
    }
    sound.playUseItem();
    addPlayerNotification(player, `Изучение документа: ${item.nameRu}`, 'heal');
    return { success: true, message: `Изучен документ: ${item.nameRu}` };
  }

  // Automotive Key Fob usage
  if (item.itemId === 'car_key_gold'|| item.itemId === 'car_key_iron') {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId);
    return handleMechanicalKeyUsage(player, item, world, null, itemIndex);
  }
  if (item.itemId.startsWith('car_key')) {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId);
    return handleCarKeyActivation(player, item, world);
  }

  // Unified Fluid / Beverage / Fuel / Sand / Medical Solution Container usage (including empty open hybrid containers scooping water/fuel)
  if (item.fluidStorage) {
    const medId = item.fluidStorage.attributes?.medicalEffectId;
    if (medId && item.fluidStorage.currentMl > 0 && player.bodyState) {
      const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
      if (!medRes.applied && medRes.errorMsg) {
        return { success: false, message: medRes.errorMsg };
      }
    }
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId);
      } else if (!medId) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId);
      }
    }
    return res;
  }

  // Safety: Pure non-fluid containers must NEVER be consumed or deleted on use
  if (item.isContainer) {
    return { success: false, message: 'Это контейнер: откройте его, чтобы положить или достать вещи' };
  }

  // Special repair tool usage
  if (item.itemId === 'repair_kit') {
    if (world) {
      let veh = player.isInVehicle && player.currentVehicleId ? world.vehicles.find(v => v.id === player.currentVehicleId) : null;
      if (!veh) {
        // Find nearby car or trailer needing repair
        veh = world.vehicles.find(v => Math.hypot(v.x - player.x, v.y - player.y) < 120);
      }
      if (veh) {
        triggerPlayerActionAnim(player, 'mechanic_work', 1.5, item.itemId);
        if (veh.damage) {
          veh.damage.frontCrumple = 0;
          veh.damage.rearCrumple = 0;
          veh.damage.leftDent = 0;
          veh.damage.rightDent = 0;
          veh.damage.frontLeftDent = 0;
          veh.damage.frontRightDent = 0;
          veh.damage.rearLeftDent = 0;
          veh.damage.rearRightDent = 0;
          veh.damage.frontLeftSuspensionDamage = 0;
          veh.damage.frontRightSuspensionDamage = 0;
          veh.damage.rearLeftSuspensionDamage = 0;
          veh.damage.rearRightSuspensionDamage = 0;
          veh.damage.steeringDrift = 0;
          veh.damage.wheelRubResistance = 0;
          veh.damage.windshieldCracked = false;
          veh.damage.rearGlassCracked = false;
          veh.damage.hoodBuckled = false;
          veh.damage.hoodDetached = false;
          veh.damage.hoodRaisedAmount = 0;
          veh.damage.frameBentAngle = 0;
          veh.damage.leftHeadlightBroken = false;
          veh.damage.rightHeadlightBroken = false;
          veh.damage.leftTaillightBroken = false;
          veh.damage.rightTaillightBroken = false;
          veh.damage.scratches = [];
          veh.damage.nodeBeam = createVehicleNodeBeamSystem(veh);
          syncNodeBeamToVehicle(veh.damage.nodeBeam, veh);
          if (!isTrailerVehicle(veh)) {
            veh.damage.engineSmoking = false;
            veh.damage.underHoodSmolder = false;
            veh.damage.engineFire = false;
            veh.damage.fuelTankFire = false;
            veh.damage.fuelTankBurntThrough = false;
            veh.damage.cabinFire = false;
            veh.damage.fireTimer = 0;
            veh.damage.fireProgress = 0;
            veh.damage.fireIntensity = 0;
            veh.damage.groundPuddleIgnited = false;
            veh.cabinSmoke = 0;
          }
        }
        if (!isTrailerVehicle(veh)) {
          if (veh.engineState) {
            veh.engineState.radiatorWater = 100;
            veh.engineState.radiatorPunctured = false;
            veh.engineState.oilLevel = 100;
            veh.engineState.oilPunctured = false;
            veh.engineState.oilPressure = 100;
            veh.engineState.batteryCharge = 100;
            veh.engineState.batteryPosConnected = true;
            veh.engineState.batteryNegConnected = true;
            veh.engineState.starterWorking = true;
            veh.engineState.alternatorWorking = true;
            veh.engineState.coolingFanBroken = false;
            veh.engineState.turboHealth = 100;
            veh.engineState.intercoolerHealth = 100;
            veh.engineState.airIntakeDamaged = false;
            veh.engineState.ecuDamaged = false;
            veh.engineState.fuelInjectorPumpDamaged = false;
            veh.engineState.gboReducerDamaged = false;
            veh.engineState.temperature = 88;
            veh.engineState.engineKnocking = false;
            veh.engineState.engineStalled = false;
            veh.engineState.overheatingSteam = false;
            veh.engineState.hydrolocked = false;
            veh.engineState.waterInCylinders = 0;
            veh.engineState.isSeized = false;
            veh.engineState.engineHealth = 100;
            veh.engineState.transmissionHealth = 100;
            veh.engineState.transmissionJammed = false;
          }
          if (veh.fuelSystem) {
            veh.fuelSystem.tankPunctured = false;
            veh.fuelSystem.fuelRailBroken = false;
          }
        }
        removeItemFromPlayer(player, itemIndex, 1);
        sound.playPropBreak('hydrant');
        const msg = isTrailerVehicle(veh)
          ? 'Кузов, рама и подвеска прицепа полностью отремонтированы!': 'Узлы двигателя, подвеска и кузов автомобиля полностью отремонтированы!';
        addPlayerNotification(player, msg, 'heal');
        return { success: true, message: 'Техника отремонтирована'};
      } else {
        addPlayerNotification(player, 'Подойдите к поврежденному авто/прицепу или сядьте в него для ремонта!', 'warning');
        return { success: false, message: 'Нужно быть рядом с техникой'};
      }
    }
  }

  // Gasoline Canister usage (spills fuel puddles on ground or refuels nearby vehicle)
  if (item.itemId === 'fuel_canister') {
    const maxPortions = item.maxPortions || def?.biteCount || 20;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId);
    sound.playWaterSpray();

    let refueledVehicleName: string | null = null;

    if (world) {
      // 1. Check if standing near/in a vehicle needing fuel or cistern
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 105 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          // Check if vehicle has a fluid storage tank (cistern / tanker / barrel)
          if (veh.fluidTank && veh.fluidTank.currentVolume < veh.fluidTank.capacity) {
            if (veh.fluidTank.currentVolume <= 0) {
              veh.fluidTank.liquidType = 'fuel_ai95';
            }
            const addLiters = Math.min(5, veh.fluidTank.capacity - veh.fluidTank.currentVolume);
            veh.fluidTank.currentVolume += addLiters;
            const tankName = veh.bodyId === 'body_tanker_fuel' ? 'бензовоз' : (veh.type === 'truck_water' || veh.bodyId === 'body_tanker_water' ? 'водовоз' : (veh.type === 'trailer_barrel' ? 'бочку' : (veh.type === 'trailer_vacuum' ? 'вакуумную бочку' : 'цистерну')));
            refueledVehicleName = `${tankName} (залито 5л АИ-95)`;
            break;
          }

          if (isTrailerVehicle(veh)) continue; // Standard non-tank trailers do not have fuel tanks
          if (veh.fuelSystem && veh.fuelSystem.tankLevel < 100) {
            const capacity = veh.fuelSystem.tankCapacity || 50;
            const currentLiters = (veh.fuelSystem.tankLevel / 100) * capacity;
            const newLiters = Math.min(capacity, currentLiters + 5); // add 5 liters
            veh.fuelSystem.tankLevel = Math.min(100, (newLiters / capacity) * 100);
            refueledVehicleName = veh.type ? `автомобиль (${veh.type.toUpperCase()})`: 'автомобиль';
            break;
          }
        }
      }

      // 2. If not refueling a car, spill a fuel puddle (FluidStain) on ground
      if (!refueledVehicleName) {
        const angle = player.aimAngle !== undefined ? player.aimAngle : player.angle;
        const stainX = player.x + Math.cos(angle) * 22;
        const stainY = player.y + Math.sin(angle) * 22;

        if (!world.stains) world.stains = [];

        // Check if expanding an existing nearby fuel stain
        let existingStain = world.stains.find(st => st.type === 'fuel'&& Math.hypot(st.x - stainX, st.y - stainY) < 45);
        if (existingStain) {
          existingStain.radius = Math.min(90, existingStain.radius + 15);
          existingStain.life = 0; // reset decay timer
        } else {
          world.stains.push({
            id: `stain_fuel_${Date.now()}_${Math.random()}`,
            x: stainX,
            y: stainY,
            radius: 24,
            maxRadius: 75,
            type: 'fuel',
            alpha: 0.85,
            life: 0,
            maxLife: 600,
            onFire: false,
            fireIntensity: 0
          });
        }

        // Spawn splash golden fuel droplets
        for (let i = 0; i < 12; i++) {
          const pAngle = angle + (Math.random() * 0.9 - 0.45);
          const pSpeed = 35 + Math.random() * 55;
          world.particles.push({
            x: player.x,
            y: player.y,
            vx: Math.cos(pAngle) * pSpeed,
            vy: Math.sin(pAngle) * pSpeed,
            radius: 2 + Math.random() * 3,
            color: Math.random() < 0.7 ? '#eab308': '#ca8a04',
            alpha: 0.95,
            life: 0,
            maxLife: 0.35,
            type: 'debris'});
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    if (remaining % 5 === 0 || remaining === maxPortions - 1) {
      if (refueledVehicleName) {
        addPlayerNotification(player, `Вы заправили ${refueledVehicleName}! (Осталось: ${remaining}/${maxPortions}л)`, 'heal');
      } else {
        addPlayerNotification(player, `Вы разлили бензин на землю! (Осталось: ${remaining}/${maxPortions}л)`, 'info');
      }
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        removeItemFromPlayer(player, itemIndex, 1);
      }
      const leftover = createItem('canister_empty', 1);
      addItemToPlayer(player, leftover);
      addPlayerNotification(player, 'В канистре полностью закончился бензин!', 'warning');
    }

    return { success: true, message: 'Бензин залит/разлит'};
  }

  // Empty Canister usage (draws liquid from cistern, tanker, or barrel)
  if (item.itemId === 'canister_empty') {
    if (world) {
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 115 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.fluidTank && veh.fluidTank.currentVolume >= 5) {
            const drawVol = Math.min(20, veh.fluidTank.currentVolume);
            veh.fluidTank.currentVolume = Math.max(0, veh.fluidTank.currentVolume - drawVol);
            sound.playWaterSpray();

            removeItemFromPlayer(player, itemIndex, 1);
            const targetId = veh.fluidTank.liquidType === 'water'
              ? 'drinking_water_20l'
              : veh.fluidTank.liquidType === 'diesel'
              ? 'diesel'
              : 'gasoline_95';
            const filled = createItem(targetId, 1);
            if (filled.fluidStorage) {
              filled.fluidStorage.currentMl = Math.round(drawVol) * 1000;
              syncItemContainerProperties(filled);
            }
            filled.portions = Math.round(drawVol);
            filled.maxPortions = 20;

            if (veh.fluidTank.liquidType === 'water') {
              filled.name = 'Canister with Water (20L)';
              filled.nameRu = 'Канистра с водой (20л)';
              addItemToPlayer(player, filled);
              addPlayerNotification(player, `Набрано ${Math.round(drawVol)}л чистой воды из цистерны!`, 'heal');
            } else {
              const lName = veh.fluidTank.liquidType === 'fuel_ai95'? 'Бензин АИ-95': (veh.fluidTank.liquidType === 'diesel'? 'Дизель': 'Топливо');
              filled.nameRu = `Канистра (${lName} 20л)`;
              addItemToPlayer(player, filled);
              addPlayerNotification(player, `Набрано ${Math.round(drawVol)}л ${lName} из цистерны!`, 'heal');
            }
            return { success: true, message: 'Канистра наполнена'};
          }
        }
      }
    }
    addPlayerNotification(player, 'Канистра пуста. Подойдите к цистерне, водовозу или бочке чтобы набрать жидкость.', 'info');
    return { success: false, message: 'Канистра пуста'};
  }

  // Rag, Empty Sack, Bandage, or Cloth usage to choke air intake of runaway diesel engine
  if (['rag', 'sack_empty', 'bandage', 'tshirt_white', 'tshirt_black', 'plaid_shirt'].includes(item.itemId)) {
    if (world) {
      const runawayVeh = world.vehicles.find(v => v.engineState?.isDieselRunaway && (Math.hypot(v.x - player.x, v.y - player.y) < 135 || (player.isInVehicle && player.currentVehicleId === v.id)));
      if (runawayVeh && runawayVeh.engineState) {
        runawayVeh.engineState.isDieselRunaway = false;
        runawayVeh.engineState.engineRunning = false;
        runawayVeh.engineState.engineRPM = 0;
        runawayVeh.engineState.engineStalled = true;
        sound.playEngineStall();

        removeItemFromPlayer(player, itemIndex, 1);
        addPlayerNotification(player, 'Воздухозаборник перекрыт ветошью! Неконтролируемый разнос дизеля остановлен!', 'heal');
        return { success: true, message: 'Разнос дизеля остановлен ветошью'};
      }
    }
  }

  // Zippo Lighter usage (finite charges, ignites puddles & leaks)
  if (item.itemId === 'zippo_lighter') {
    const maxPortions = item.maxPortions || def?.biteCount || 10;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'lighter_flick', 0.95, item.itemId);

    // Spawn flint sparks and compact ignition flash
    if (world) {
      const handAng = player.aimAngle ?? player.angle ?? 0;
      const hx = player.x + Math.cos(handAng) * 7;
      const hy = player.y + Math.sin(handAng) * 7;
      world.particles.push({
        x: hx,
        y: hy,
        vx: Math.cos(handAng) * 6,
        vy: Math.sin(handAng) * 6 - 8,
        radius: 5.5,
        color: '#f97316',
        alpha: 0.95,
        life: 0,
        maxLife: 0.28,
        type: 'flame'
      });
      for (let i = 0; i < 5; i++) {
        const pAngle = handAng + (Math.random() - 0.5) * 1.4;
        const pSpeed = 25 + Math.random() * 45;
        world.particles.push({
          x: hx,
          y: hy,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed - 10,
          radius: 0.9 + Math.random() * 1.1,
          color: '#fef08a',
          alpha: 0.95,
          life: 0,
          maxLife: 0.16 + Math.random() * 0.14,
          type: 'spark'
        });
      }
    }

    sound.playPropBreak('fire');

    let ignitedStainsCount = 0;
    let ignitedCarFuel = false;

    if (world) {
      // 1. Check unignited stains nearby (oil / fuel)
      if (world.stains) {
        for (const st of world.stains) {
          if (!st.onFire && Math.hypot(st.x - player.x, st.y - player.y) < 120) {
            if (st.type === 'fuel' || st.type === 'diesel' || st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'alcohol') {
              st.onFire = true;
              st.fireIntensity = 0.35;
              ignitedStainsCount++;
            }
          }
        }
      }

      // 2. Check nearby vehicles with fuel/oil leaks
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 120 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.damage) {
            const hasLeak = veh.fuelSystem?.tankPunctured || veh.engineState?.oilPunctured || veh.damage.underHoodSmolder;
            if (hasLeak && !veh.damage.fuelTankFire && !veh.damage.engineFire) {
              veh.damage.fuelTankFire = true;
              veh.damage.engineFire = true;
              veh.damage.fireIntensity = 0.8;
              veh.damage.fireProgress = 0.2;
              veh.damage.groundPuddleIgnited = true;
              ignitedCarFuel = true;
            }
          }
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let msg = '';
    if (ignitedCarFuel) {
      msg = `Вы поджгли вытекающее топливо автомобиля! (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else if (ignitedStainsCount > 0) {
      msg = `Вы поджгли лужу бензина/масла! (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else {
      msg = `Вспышка Zippo! Поблизости нет горючих жидкостей. (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'info');
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        removeItemFromPlayer(player, itemIndex, 1);
      }
      const leftover = createItem('zippo_empty', 1);
      addItemToPlayer(player, leftover);
      addPlayerNotification(player, 'В зажигалке Zippo закончился бензин и кремень!', 'warning');
    }

    return { success: true, message: 'Зажигалка Zippo использована'};
  }

  // Sandbag usage (pours 1 kg sand at a distance, extinguishing fires and drying/absorbing oil, fuel, and antifreeze spills)
  if (item.itemId === 'sandbag') {
    triggerPlayerActionAnim(player, 'pouring_sandbag', 1.15, item.itemId);
    sound.playWaterSpray();

    const angle = player.aimAngle !== undefined ? player.aimAngle : (player.angle || 0);
    const distance = 40; // Pour sand ~40 units in front of player
    const sandX = player.x + Math.cos(angle) * distance;
    const sandY = player.y + Math.sin(angle) * distance;

    let driedSpillsCount = 0;
    let extinguishedFiresCount = 0;

    if (world) {
      if (!world.stains) world.stains = [];

      // 1. Spawn flying arc sand particles from player towards sandX, sandY
      for (let i = 0; i < 28; i++) {
        const pAngle = angle + (Math.random() * 0.8 - 0.4);
        const pSpeed = 30 + Math.random() * 60;
        const colors = ['#eab308', '#d97706', '#fef08a', '#b45309', '#a16207'];
        world.particles.push({
          x: player.x,
          y: player.y,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed,
          radius: 1.8 + Math.random() * 2.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 0.95,
          life: 0,
          maxLife: 0.4 + Math.random() * 0.2,
          type: 'debris'});
      }

      // 2. Create/expand a sand mound/stain on ground
      let existingSand = world.stains.find(st => st.type === 'sand'&& Math.hypot(st.x - sandX, st.y - sandY) < 40);
      if (existingSand) {
        existingSand.radius = Math.min(85, existingSand.radius + 20);
        existingSand.alpha = Math.min(1.0, existingSand.alpha + 0.3);
        existingSand.life = 0;
      } else {
        world.stains.push({
          id: `stain_sand_${Date.now()}_${Math.random()}`,
          x: sandX,
          y: sandY,
          radius: 36,
          maxRadius: 80,
          type: 'sand',
          alpha: 0.95,
          life: 0,
          maxLife: 1200,
          onFire: false,
          fireIntensity: 0
        });
      }

      // 3. Dry up fluid spills (fuel, oil, coolant/antifreeze) and extinguish burning stains in ~75px radius
      for (let i = world.stains.length - 1; i >= 0; i--) {
        const st = world.stains[i];
        if (st.type === 'sand') continue;
        const dist = Math.hypot(st.x - sandX, st.y - sandY);
        if (dist <= 75) {
          if (st.onFire) {
            st.onFire = false;
            st.fireIntensity = 0;
            extinguishedFiresCount++;
          }
          st.alpha -= 0.7;
          st.radius -= 22;
          if (st.alpha <= 0.05 || st.radius <= 4) {
            world.stains.splice(i, 1);
          }
          driedSpillsCount++;
        }
      }

      // 4. Extinguish nearby vehicle fires if sand lands on burning engine / fuel tank
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - sandX, veh.y - sandY);
        if (dist <= 85) {
          if (veh.damage) {
            if (veh.damage.engineFire || veh.damage.fuelTankFire || veh.damage.underHoodSmolder || veh.damage.cabinFire) {
              veh.damage.engineFire = false;
              veh.damage.fuelTankFire = false;
              veh.damage.underHoodSmolder = false;
              veh.damage.cabinFire = false;
              veh.damage.groundPuddleIgnited = false;
              veh.damage.fireProgress = Math.max(0, (veh.damage.fireProgress || 0) - 0.6);
              veh.damage.fireIntensity = 0;
              extinguishedFiresCount++;
            }
          }
        }
      }
    }

    // Remove 1 sandbag and grant 1 empty sack
    removeItemFromPlayer(player, itemIndex, 1);
    const emptySack = createItem('sack_empty', 1);
    const added = addItemToPlayer(player, emptySack);
    if (!added && world) {
      if (!world.groundItems) world.groundItems = [];
      world.groundItems.push({
        id: `ground_sack_empty_${Date.now()}`,
        x: player.x,
        y: player.y,
        item: emptySack,
        spawnTime: Date.now()
      });
    }

    let resultMsg = 'Вы рассыпали 1 кг песка!';
    if (extinguishedFiresCount > 0 && driedSpillsCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка! Очаг огня потушен, а пятна масел/топлива впитаны.`;
    } else if (extinguishedFiresCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка и затушили очаг возгорания!`;
    } else if (driedSpillsCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка, осушив пятна бензина, масла и антифриза!`;
    }

    addPlayerNotification(player, resultMsg, 'heal');
    return { success: true, message: resultMsg };
  }



  // Fire extinguisher usage (volume/capacity, foam spray, gradual/partial fire suppression)
  if (item.itemId === 'extinguisher') {
    const maxPortions = item.maxPortions || def?.biteCount || 10;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'extinguisher_spray', 0.9, item.itemId);

    // Spawn foam powder stream particles
    if (world) {
      const sprayAngle = player.aimAngle !== undefined ? player.aimAngle : player.angle;
      for (let i = 0; i < 7; i++) {
        const pAngle = sprayAngle + (Math.random() * 0.7 - 0.35);
        const pSpeed = 80 + Math.random() * 120;
        world.particles.push({
          x: player.x + Math.cos(sprayAngle) * 16,
          y: player.y + Math.sin(sprayAngle) * 16,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed,
          radius: 4 + Math.random() * 3,
          color: '#f8fafc',
          alpha: 0.85,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          type: 'tire_smoke'});
      }
    }

    sound.playPropBreak('hydrant');

    let extinguishedStainsCount = 0;
    let carFireReduced = false;
    let carFireExtinguished = false;

    if (world) {
      // 1. Extinguish ground stains nearby (small ground fires put out easily)
      if (world.stains) {
        for (const st of world.stains) {
          if (st.onFire && Math.hypot(st.x - player.x, st.y - player.y) < 130) {
            st.onFire = false;
            st.fireIntensity = 0;
            extinguishedStainsCount++;
          }
        }
      }

      // 2. Reduce or extinguish vehicle fires nearby
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 130 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.damage && (veh.damage.engineFire || veh.damage.fuelTankFire || veh.damage.cabinFire || veh.damage.underHoodSmolder || (veh.damage.fireIntensity || 0) > 0)) {
            veh.damage.fireIntensity = Math.max(0, (veh.damage.fireIntensity || 1.0) - 0.35);
            veh.damage.fireProgress = Math.max(0, (veh.damage.fireProgress || 1.0) - 0.25);
            if (veh.cabinSmoke) {
              veh.cabinSmoke = Math.max(0, veh.cabinSmoke - 35);
            }

            if (veh.damage.fireIntensity <= 0 && veh.damage.fireProgress <= 0) {
              veh.damage.engineFire = false;
              veh.damage.fuelTankFire = false;
              veh.damage.cabinFire = false;
              veh.damage.underHoodSmolder = false;
              veh.damage.engineSmoking = false;
              veh.damage.fireTimer = 0;
              veh.damage.fireProgress = 0;
              veh.damage.fireIntensity = 0;
              veh.damage.groundPuddleIgnited = false;
              carFireExtinguished = true;
            } else {
              carFireReduced = true;
            }
          }
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let msg = '';
    if (carFireExtinguished) {
      msg = `Пожар автомобиля полностью потушен! (Осталось пены: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'heal');
    } else if (carFireReduced) {
      msg = `Вы сбили пламя пеной, но машина всё ещё пылает! Потребуется ещё пена. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else if (extinguishedStainsCount > 0) {
      msg = `Затушено горевших луж: ${extinguishedStainsCount}. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'heal');
    } else {
      msg = `Выпустили струю пены. Поблизости нет огня. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'info');
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        removeItemFromPlayer(player, itemIndex, 1);
      }
      const leftover = createItem('extinguisher_empty', 1);
      addItemToPlayer(player, leftover);
      addPlayerNotification(player, 'В огнетушителе закончился заряд пены!', 'warning');
    }

    return { success: true, message: 'Огнетушитель использован'};
  }

  // Flashlight toggle
  if (item.itemId === 'flashlight') {
    player.heldItemId = player.heldItemId === 'flashlight'? null : 'flashlight';
    sound.playAlert();
    addPlayerNotification(player, player.heldItemId ? 'Фонарик включен': 'Фонарик выключен', 'info');
    return { success: true, message: 'Фонарик переключен'};
  }

  // Multi-portion / Bite-by-Bite logic for consumables (food, drink, medicine with multiple doses)
  const maxPortions = item.maxPortions || def?.biteCount || 1;
  const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

  // Check fullness & nausea
  if ((item.category === 'food'|| item.category === 'drink') && (player.needs.fullness || 0) >= 98) {
    if (item.category === 'food') {
      addPlayerNotification(player, 'Вы слишком сыты! Подождите, пока переварится...', 'warning');
      return { success: false, message: 'Слишком сытно'};
    } else {
      addPlayerNotification(player, 'Желудок полон! Больше не лезет...', 'warning');
      return { success: false, message: 'Желудок полон'};
    }
  }
  if ((player.needs.nausea || 0) >= 65) {
    addPlayerNotification(player, 'Вас тошнит! Нельзя есть или пить.', 'warning');
    return { success: false, message: 'Тошнит'};
  }

  if (maxPortions > 1) {

    const ratio = 1 / maxPortions;
    const hungerGain = item.effects.hunger ? Math.round((item.effects.hunger * ratio) * 10) / 10 : 0;
    const thirstGain = item.effects.thirst ? Math.round((item.effects.thirst * ratio) * 10) / 10 : 0;
    const healthGain = item.effects.health ? Math.round((item.effects.health * ratio) * 10) / 10 : 0;
    const energyGain = item.effects.energy ? Math.round((item.effects.energy * ratio) * 10) / 10 : 0;
    const sleepinessGain = item.effects.sleepiness ? Math.round((item.effects.sleepiness * ratio) * 10) / 10 : 0;

    if (healthGain) player.needs.health = Math.min(100, Math.max(0, player.needs.health + healthGain));
    const fGain = item.fullnessPerBite ?? (def?.fullnessPerBite !== undefined ? def.fullnessPerBite : (item.category === 'food'? 3 : 1));
    ingestNutritionAndFluid(player, {
      hungerGain,
      thirstGain,
      energyGain,
      sleepinessGain,
      fullnessGain: fGain,
      isLiquid: item.category === 'drink'
    });
    if ((player.needs.fullness || 0) > 88) {
      player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
    }

    // Specific item effects
    let medApplied = true;
    if (item.itemId === 'painkillers'|| item.itemId === 'morphine') {
      administerMedication(player, item.itemId);
    } else if (item.itemId === 'vitamins') {
      player.needs.energy = Math.min(100, player.needs.energy + 4);
      administerMedication(player, 'vitamins');
    } else if (item.itemId === 'bandage') {
      medApplied = applyBandage(player, targetInjuryId);
    } else if (item.itemId === 'splint') {
      medApplied = applySplint(player, targetInjuryId);
    } else if (item.itemId === 'medical_patch' || item.itemId === 'patch_bactericidal_single') {
      medApplied = applyMedicalPatch(player, targetInjuryId);
    } else if (item.itemId === 'medkit') {
      applyMedkit(player);
    } else if (item.itemId === 'panthenol' || item.itemId === 'panthenol_spray' || item.itemId === 'panthenol_foam') {
      medApplied = applyPanthenolSpray(player, targetInjuryId);
    } else if (item.itemId === 'spasatel_ointment') {
      medApplied = applySpasatelOintment(player, targetInjuryId);
    } else if (item.itemId === 'zelenka') {
      medApplied = applyZelenka(player, targetInjuryId);
    } else if (item.itemId === 'iodine') {
      medApplied = applyIodine(player, targetInjuryId);
    } else if (item.itemId === 'diclofenac_gel') {
      medApplied = applyDiclofenacGel(player, targetInjuryId);
    } else if (item.itemId === 'hydrogen_peroxide') {
      medApplied = applyHydrogenPeroxide(player, targetInjuryId);
    } else if (item.itemId === 'ammonia_spirit') {
      applyAmmoniaSpirit(player);
    } else if (item.itemId === 'balm_star') {
      applyBalmStar(player);
    } else if (item.itemId === 'activated_charcoal') {
      applyActivatedCharcoal(player);
    } else if (item.itemId === 'valerian_drops') {
      applyValerianDrops(player);
    } else if (item.itemId === 'antiseptic'&& player.bodyState) {
      medApplied = applyAntiseptic(player, targetInjuryId);
    }

    if (!medApplied && targetInjuryId) {
      addPlayerNotification(player, 'Средство не подходит для выбранной травмы', 'warning');
      return { success: false, message: 'Средство не подходит для выбранной травмы' };
    }

    // Soothe panic & fear when eating, drinking, or taking medicine
    if (item.category === 'food') soothePanic(player, 18);
    else if (item.category === 'drink') soothePanic(player, 25);
    else soothePanic(player, 35);

    // Apply oral/body temperature thermodynamics & soaked liquid coating effects when eating or drinking
    if (item.category === 'food' || item.category === 'drink') {
      const itemTemp = item.temperature ?? 20.0;
      applyConsumptionThermodynamics(player, itemTemp, item.nameRu, item.category === 'drink');
      applySoakedLiquidEffectsOnConsume(player, item, 1 / Math.max(1, maxPortions));
    }

    // Play sound & trigger synchronized 3D action animation
    if (item.category === 'food') {
      triggerPlayerActionAnim(player, 'eating', 1.15, item.itemId);
      sound.playEat();
    } else if (item.category === 'drink') {
      triggerPlayerActionAnim(player, 'drinking', 1.2, item.itemId);
      sound.playDrink();
    } else {
      if (['bandage', 'splint', 'medical_patch', 'medkit'].includes(item.itemId)) {
        triggerPlayerActionAnim(player, 'med_bandage', 1.35, item.itemId);
      } else if (['panthenol', 'panthenol_spray', 'spasatel_ointment', 'zelenka', 'iodine', 'diclofenac_gel', 'hydrogen_peroxide', 'antiseptic', 'balm_star'].includes(item.itemId)) {
        triggerPlayerActionAnim(player, 'med_spray', 1.15, item.itemId);
      } else {
        triggerPlayerActionAnim(player, 'med_pills', 1.0, item.itemId);
      }
      sound.playUseItem();
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let taste = '';
    if (item.doughAttributes) {
      const da = item.doughAttributes;
      if (remaining > 0) {
        item.nameRu = buildDoughDisplayNameRu(da, item);
        item.descriptionRu = buildDoughInspectionDescriptionRu(da, item);
      }
      if (da.cookState === 'raw') {
        const hasRawMeat = da.fillings.some((f) => f.isRawMeat);
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + (hasRawMeat ? 14 : 4));
        taste = hasRawMeat
          ? 'Сырое тесто с сырым мясом внутри — неприятно и тяжело для желудка. Лучше сварить, пожарить или испечь.'
          : 'Вязкое сырое тесто липнет к зубам — лучше испечь, пожарить или сварить.';
      } else if (da.cookState === 'burnt') {
        taste = 'Горьковатая пригорелая корочка, но есть можно.';
      } else {
        const fillSummary = da.fillings.length > 0
          ? summarizeDoughFillingsApproxRu(da.fillings, { maxItems: 3, withApproxAmount: false })
          : '';
        const fillTxt = fillSummary ? ` и сочная начинка (${fillSummary})` : '';
        taste = da.cookState === 'baked'
          ? `Ароматная румяная домашняя выпечка${fillTxt}.`
          : da.cookState === 'boiled' || da.cookState === 'steamed'
          ? `Мягкое нежное отварное тесто${fillTxt}.`
          : `Хрустящая золотистая корочка с пышным мякишем${fillTxt}.`;
      }
    } else if (item.culinaryMassAttributes) {
      const ma = item.culinaryMassAttributes;
      if (remaining > 0) {
        item.nameRu = buildCulinaryMassDisplayNameRu(ma);
        item.descriptionRu = buildCulinaryMassDescriptionRu(ma);
      }
      if (ma.cookState === 'raw' && ma.hasRawAnimal) {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 12);
        taste = 'Сырая животная масса — тяжело и опасно для желудка. Лучше приготовить.';
      } else if (ma.cookState === 'split') {
        taste = 'Расслоившаяся масса с выделившимся маслом — текстура нарушена, но съедобно.';
      } else if (ma.cookState === 'burnt') {
        taste = 'Подгорелая горьковатая корочка.';
      } else {
        taste = ma.aerationPct >= 45
          ? 'Воздушная нежная взбитая текстура.'
          : ma.massClass === 'mince'
          ? 'Сочное плотное мясное изделие с насыщенным вкусом.'
          : 'Однородная приятная текстура с выраженным вкусом.';
      }
    } else if (item.hydratedGrainAttributes) {
      const ga = item.hydratedGrainAttributes;
      if (remaining > 0) {
        item.nameRu = buildHydratedGrainDisplayNameRu(ga);
        item.descriptionRu = buildHydratedGrainDescriptionRu(ga);
      }
      if (ga.textureStage === 'raw' || ga.textureStage === 'soaking') {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
        taste = 'Жёсткие недоваренные зёрна неприятно хрустят на зубах.';
      } else if (ga.textureStage === 'scorched') {
        taste = 'Чувствуется запах пригара, но есть можно.';
      } else {
        taste = `Приятная текстура (${ga.textureStageRu.toLowerCase()}), пропитанная вкусом (${ga.absorbedLiquidRu}).`;
      }
    } else if (item.compositeDishAttributes) {
      const ca = item.compositeDishAttributes;
      if (remaining > 0) {
        item.nameRu = ca.titleRu;
        item.descriptionRu = buildCompositeDishDescriptionRu(ca);
      }
      if (ca.hasRawAnimal) {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 10);
      }
      taste = ca.hasBurntComponent
        ? 'Сочетание ингредиентов неплохое, но горчит подгорелый компонент.'
        : ca.harmonyScore >= 75
        ? 'Отлично сбалансированное блюдо: вкусы и текстуры дополняют друг друга.'
        : 'Сытное сборное блюдо из выбранных продуктов.';
    } else if (item.chocolateAttributes) {
      const ch = item.chocolateAttributes;
      taste = ch.hasFilling
        ? `Отламываете кусочек: ${ch.outerMaterialRu.toLowerCase()} и нежная начинка (${ch.innerMaterialRu.toLowerCase()})...`
        : `Долька тает во рту: ${ch.outerMaterialRu.toLowerCase()}...`;
    } else if (def?.tasteMessages && def.tasteMessages.length > 0) {
      taste = def.tasteMessages[Math.floor(Math.random() * def.tasteMessages.length)];
    }

    const unitLabel = item.category === 'drink'? 'глотков': item.category === 'food'? 'укусов': (item.itemId === 'painkillers'|| item.itemId === 'vitamins'? 'таблеток': 'применений');

    if (remaining <= 0) {
      // Cookware preservation: pots, pans, and tableware must NEVER be destroyed when eaten empty!
      const isCookware = Boolean(
        KITCHENWARE_KINDS.has(item.itemId) ||
        item.itemId.startsWith('kitchen_pot_') ||
        item.itemId.startsWith('kitchen_pan_') ||
        item.itemId.startsWith('kitchen_plate_') ||
        item.itemId.startsWith('kitchen_bowl_') ||
        item.itemId === 'soup_bowl_empty' ||
        item.itemId === 'pot_clay_medium'
      );

      if (isCookware) {
        item.portions = undefined;
        item.maxPortions = undefined;
        item.usable = false;
        item.effects = { hunger: 0 };
        item.nameRu = ITEM_CATALOG[item.itemId]?.nameRu || item.nameRu.replace(/\s*\(.*\)/, '');
        item.name = ITEM_CATALOG[item.itemId]?.name || item.name;
        sound.playPickup();
        addPlayerNotification(player, `Вы съели всё дочиста! Посуда (${item.nameRu}) теперь пуста.`, 'food');
        return { success: true, message: `Посуда опустела: ${item.nameRu}` };
      }

      // Completely finished standard food/drink!
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        removeItemFromPlayer(player, itemIndex, 1);
      }

      const shouldSpawnLeftover = Boolean(
        def?.leftoverId &&
        (!item.produceAttributes || item.produceAttributes.cutForm === 'whole')
      );
      if (shouldSpawnLeftover && def?.leftoverId) {
        const leftover = createItem(def.leftoverId, 1);
        addItemToPlayer(player, leftover);
        addPlayerNotification(player, `Вы закончили ${item.nameRu}. Осталось: ${def.leftoverNameRu || leftover.nameRu}`, 'info');
      } else {
        addPlayerNotification(player, `${item.nameRu} полностью съедено.`, 'food');
      }
    } else {
      // Throttle notifications for high-charge rapid items (e.g. extinguisher)
      if (item.itemId !== 'extinguisher'|| remaining % 10 === 0 || remaining === maxPortions - 1) {
        addPlayerNotification(
          player,
          `${item.category === 'drink'? '': item.category === 'food'? '': ''} ${taste || item.nameRu} (${remaining}/${maxPortions} ${unitLabel})`,
          item.category === 'drink'? 'drink': item.category === 'food'? 'food': 'heal');
      }
    }

    return { success: true, message: `Использовано: ${item.nameRu}`};
  }

  const fx = item.effects;
  let appliedSomething = false;

  // Apply Health
  if (fx.health) {
    player.needs.health = Math.min(100, Math.max(0, player.needs.health + fx.health));
    appliedSomething = true;
  }

  // Apply Hunger, Thirst, Energy, Sleepiness & Fullness through biological digestive/osmotic buffer
  const isFoodOrDrink = item.category === 'food' || item.category === 'drink';
  const fGain = isFoodOrDrink
    ? (item.fullnessPerBite ?? (def?.fullnessPerBite !== undefined ? def.fullnessPerBite : (item.category === 'food' ? 20 : 15)))
    : 0;
  if (fx.hunger || fx.thirst || fx.energy || fx.sleepiness || isFoodOrDrink) {
    ingestNutritionAndFluid(player, {
      hungerGain: fx.hunger,
      thirstGain: fx.thirst,
      energyGain: fx.energy,
      sleepinessGain: fx.sleepiness,
      fullnessGain: fGain,
      isLiquid: item.category === 'drink'
    });
    if (fx.hunger || fx.thirst || fx.energy || fx.sleepiness) {
      appliedSomething = true;
    }
  }
  if (isFoodOrDrink && (player.needs.fullness || 0) > 88) {
    player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
  }

  // Body State medical treatment
  if (player.bodyState && item.category === 'med') {
    const medId = item.originalCatalogId || item.itemId;
    const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
    if (!medRes.applied && medRes.errorMsg) {
      return { success: false, message: medRes.errorMsg };
    }
  }

  // Soothe panic & fear when consuming single portion items
  if (item.category === 'food') soothePanic(player, 30);
  else if (item.category === 'drink') soothePanic(player, 40);
  else soothePanic(player, 50);

  // Apply oral/body temperature thermodynamics & soaked liquid coating effects when eating or drinking
  if (item.category === 'food' || item.category === 'drink') {
    const itemTemp = item.temperature ?? 20.0;
    applyConsumptionThermodynamics(player, itemTemp, item.nameRu, item.category === 'drink');
    applySoakedLiquidEffectsOnConsume(player, item, 1.0);
  }

  // Play appropriate procedural sound & trigger synchronized 3D action animation
  if (item.category === 'med') {
    sound.playUseItem();
    addPlayerNotification(player, `Использовано: ${item.nameRu}`, 'heal');
  } else if (item.category === 'food') {
    triggerPlayerActionAnim(player, 'eating', 1.2, item.itemId);
    sound.playEat();
    if (!def?.leftoverId) {
      addPlayerNotification(player, `Съедено: ${item.nameRu}`, 'food');
    }
  } else if (item.category === 'drink') {
    triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId);
    sound.playDrink();
    if (!def?.leftoverId) {
      addPlayerNotification(player, `Выпито: ${item.nameRu}`, 'drink');
    }
  }

  // Consume 1 item from stack
  removeItemFromPlayer(player, itemIndex, 1);

  const shouldSpawnSingleLeftover = Boolean(
    def?.leftoverId &&
    (!item.produceAttributes || item.produceAttributes.cutForm === 'whole')
  );
  if (shouldSpawnSingleLeftover && def?.leftoverId) {
    const leftover = createItem(def.leftoverId, 1);
    addItemToPlayer(player, leftover);
    addPlayerNotification(player, `Вы закончили ${item.nameRu}. Осталось: ${def.leftoverNameRu || leftover.nameRu}`, 'info');
  }

  return { success: true, message: `Использовано: ${item.nameRu}`};
}

export function useHandItemOnPlayer(
  player: Player,
  hand: 'left'| 'right',
  world?: GameWorld,
  targetInjuryId?: string
): { success: boolean; message: string } {
  const item = hand === 'left'? player.leftHandItem : player.rightHandItem;
  if (!item) {
    return { success: false, message: 'В выбранной руке ничего нет'};
  }

  if (!item.usable || item.produceAttributes?.edible === false) {
    return { success: false, message: 'Этот предмет нельзя использовать напрямую'};
  }

  // Household & hygiene items (Hand E-key activation — never fall back to eating!)
  if (
    item.itemId === 'matches_box' ||
    item.itemId === 'soap_bar' ||
    item.itemId === 'wet_wipes_pack' ||
    item.itemId === 'toilet_paper_roll' ||
    item.itemId === 'dish_sponge' ||
    item.itemId === 'toothbrush'
  ) {
    if (item.itemId === 'matches_box') {
      const left = typeof item.portions === 'number' ? item.portions : 50;
      if (left <= 0) return { success: false, message: 'Спички закончились' };
      item.portions = left - 1;
      let ignited = 0;
      if (world) {
        const handAng = player.aimAngle ?? player.angle ?? 0;
        world.particles.push({
          x: player.x + Math.cos(handAng) * 7,
          y: player.y + Math.sin(handAng) * 7,
          vx: Math.cos(handAng) * 5,
          vy: Math.sin(handAng) * 5 - 8,
          radius: 4.5,
          color: '#f97316',
          alpha: 0.92,
          life: 0,
          maxLife: 0.25,
          type: 'flame'
        });
        if (world.stains) {
          for (const st of world.stains) {
            if (
              !st.onFire &&
              Math.hypot(st.x - player.x, st.y - player.y) < 95 &&
              (st.type === 'fuel' || st.type === 'diesel' || st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'alcohol')
            ) {
              st.onFire = true;
              st.fireIntensity = 0.35;
              ignited++;
            }
          }
        }
      }
      if (item.portions <= 0) {
        if ((item.count ?? 1) > 1) {
          item.count = (item.count ?? 1) - 1;
          item.portions = item.maxPortions ?? 50;
        } else if (hand === 'left') {
          player.leftHandItem = null;
        } else {
          player.rightHandItem = null;
        }
      }
      return {
        success: true,
        message: ignited > 0 ? `Подожгли разлив спичкой (осталось ${Math.max(0, item.portions ?? 0)})` : `Чиркнули спичкой (осталось ${Math.max(0, item.portions ?? 0)})`
      };
    }
    if (item.itemId === 'soap_bar' || item.itemId === 'wet_wipes_pack' || item.itemId === 'toilet_paper_roll') {
      if (typeof item.portions === 'number' && item.portions > 0) {
        item.portions -= 1;
        if (item.portions <= 0) {
          if ((item.count ?? 1) > 1) {
            item.count = (item.count ?? 1) - 1;
            item.portions = item.maxPortions ?? 10;
          } else if (hand === 'left') {
            player.leftHandItem = null;
          } else {
            player.rightHandItem = null;
          }
        }
      }
      if (item.itemId === 'soap_bar' || item.itemId === 'wet_wipes_pack') {
        player.needs.energy = Math.min(100, player.needs.energy + 2);
      }
      const msg =
        item.itemId === 'soap_bar'
          ? 'Вымыли руки с мылом'
          : item.itemId === 'wet_wipes_pack'
            ? 'Протёрли руки влажной салфеткой'
            : 'Использовали туалетную бумагу';
      return { success: true, message: msg };
    }
    if (item.itemId === 'toothbrush') {
      player.needs.energy = Math.min(100, player.needs.energy + 2);
      return { success: true, message: 'Почистили зубы — свежее дыхание' };
    }
    return { success: true, message: 'Губка готова к мытью посуды' };
  }

  // Weapons, Magazines, Ammunition & Pneumatic/Maintenance Gear (Hand E-key activation — never fall back to eating!)
  if (isWeaponItemId(item.itemId)) {
    startWeaponReload(player, world);
    return { success: true, message: `Обслуживание: ${item.nameRu}` };
  }
  if (isMagazineItemId(item.itemId)) {
    const res = loadMagazineFromInventory(player, item);
    if (res.loadedCount === 0) {
      const heldWpn = getReloadableHeldWeapon(player);
      const mTypeId = getMagazineTypeId(item);
      if (heldWpn && mTypeId && heldWpn.spec.compatibleMagIds.includes(mTypeId)) {
        startWeaponReload(player, world);
        return { success: true, message: `Перезарядка: ${heldWpn.spec.shortNameRu}` };
      }
    }
    addPlayerNotification(player, res.messageRu, res.loadedCount > 0 ? 'info' : 'warning');
    return { success: res.loadedCount > 0, message: res.messageRu };
  }
  if (isAmmoItemId(item.itemId)) {
    const ammoTypeId = getCartridgeAmmoTypeId(item) || 'ammo_9x18_fmj';
    const candidates: Array<{ mag: InventoryItem; parentWpn?: InventoryItem }> = [];
    const handItems = [player.leftHandItem, player.rightHandItem];
    for (const hItem of handItems) {
      if (!hItem) continue;
      if (isWeaponItemId(hItem.itemId) && hItem.weaponState?.insertedMag) {
        candidates.push({ mag: hItem.weaponState.insertedMag, parentWpn: hItem });
      } else if (isMagazineItemId(hItem.itemId)) {
        candidates.push({ mag: hItem });
      }
    }
    for (const flatItem of getAllPlayerItemsFlat(player)) {
      if (!flatItem) continue;
      if (isMagazineItemId(flatItem.itemId)) {
        candidates.push({ mag: flatItem });
      } else if (isWeaponItemId(flatItem.itemId) && flatItem.weaponState?.insertedMag) {
        candidates.push({ mag: flatItem.weaponState.insertedMag, parentWpn: flatItem });
      }
    }
    const foundTarget = candidates.find(({ mag }) => {
      const mTypeId = getMagazineTypeId(mag);
      const mSpec = mTypeId ? MAGAZINE_SPECS[mTypeId] : null;
      if (!mSpec || !mSpec.compatibleAmmoIds.includes(ammoTypeId)) return false;
      return (mag.magazineState?.rounds.length ?? 0) < (mag.magazineState?.capacity ?? mSpec.capacity);
    });
    if (foundTarget) {
      const res = loadMagazineFromInventory(player, foundTarget.mag, ammoTypeId);
      if (foundTarget.parentWpn) recalculateWeaponWeight(foundTarget.parentWpn);
      addPlayerNotification(player, res.messageRu, res.loadedCount > 0 ? 'info' : 'warning');
      return { success: res.loadedCount > 0, message: res.messageRu };
    }
    const heldWpn = getReloadableHeldWeapon(player);
    if (heldWpn && heldWpn.spec.compatibleAmmoIds.includes(ammoTypeId)) {
      startWeaponReload(player, world);
      return { success: true, message: `Зарядка ${heldWpn.spec.shortNameRu}` };
    }
    addPlayerNotification(player, 'Возьмите совместимое оружие и нажмите R для зарядки', 'info');
    return { success: false, message: 'Нет неполных совместимых магазинов' };
  }
  if (item.itemId === 'co2_cartridge_12g') {
    const res = installCo2IntoWeapon(player);
    if (res.ok) {
      if ((item.count ?? 1) <= 1) {
        if (hand === 'left') player.leftHandItem = null;
        else player.rightHandItem = null;
      } else {
        item.count = (item.count ?? 1) - 1;
      }
    }
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }
  if (item.itemId === 'pcp_hand_pump') {
    const res = pumpPcpWeapon(player);
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }
  if (item.itemId === 'gun_oil_kit') {
    const res = cleanWeaponWithOil(player);
    addPlayerNotification(player, res.messageRu, res.ok ? 'info' : 'warning');
    return { success: res.ok, message: res.messageRu };
  }

  // Eating fruits directly off a plant_branch held in hand (decrements attachedFruit.count, leaves empty branch in hand when 0)
  if (item.itemId === 'plant_branch') {
    const br = item.branchAttributes;
    if (!br || !br.attachedFruit || br.attachedFruit.count <= 0) {
      return { success: false, message: 'На этой ветке нет плодов' };
    }
    if ((player.needs.fullness || 0) >= 98) {
      addPlayerNotification(player, 'Вы слишком сыты. Подождите, пока переварится.', 'warning');
      return { success: false, message: 'Слишком сытно' };
    }
    if ((player.needs.nausea || 0) >= 65) {
      addPlayerNotification(player, 'Вас тошнит. Сейчас нельзя есть.', 'warning');
      return { success: false, message: 'Тошнит' };
    }
    const f = br.attachedFruit;
    const hGain = Math.max(2, Math.round(f.fruitAttributes.weightGrams * 0.08));
    const tGain = Math.max(1, Math.round((f.fruitAttributes.juiciness / 100) * 5));
    player.needs.hunger = Math.min(100, Math.max(0, player.needs.hunger + hGain));
    player.needs.thirst = Math.min(100, Math.max(0, player.needs.thirst + tGain));
    if (player.bodyState) player.bodyState.hydration = Math.min(100, player.bodyState.hydration + tGain);
    player.needs.fullness = Math.min(100, (player.needs.fullness || 0) + 2);
    soothePanic(player, 15);
    applyConsumptionThermodynamics(player, item.temperature ?? 20.0, f.nameRu, false);
    triggerPlayerActionAnim(player, 'eating', 0.9, f.itemId, hand);
    sound.playEat();
    const nextCount = f.count - 1;
    applyBranchAttributesToItem(item, {
      ...br,
      attachedFruit: nextCount > 0 ? { ...f, count: nextCount } : null
    });
    normalizeItemAttributes(item);
    addPlayerNotification(
      player,
      nextCount > 0
        ? `Съеден плод с ветки: ${f.nameRu} (осталось ${nextCount} шт.)`
        : `Вы съели последний плод (${f.nameRu}). В руке осталась пустая ветка.`,
      'food'
    );
    return { success: true, message: `Съедено с ветки: ${f.nameRu}` };
  }

  // 1. Sealed discrete packages in active hand
  const isUnopenedHandPackage =
    !item.isOpen &&
    isPackageContainerItem(item) &&
    Boolean(
      item.singleUseContainer ??
      ITEM_CATALOG[item.itemId]?.singleUseContainer ??
      ((item.itemId.startsWith('paper_packaging') || item.itemId.startsWith('candy_pouch') || item.itemId.startsWith('chocolate_pack') || item.itemId.startsWith('tea_pack_') || item.itemId.startsWith('coffee_pack_')) && !item.itemId.includes('_open'))
    );
  if (isUnopenedHandPackage) {
    return unpackSingleUseContainer(player, item, world, undefined, targetInjuryId);
  }

  // 2. Closed bottles, cans, jars, canisters, boxes, cloth sacks, medical tubes, ampoules, aerosols, tetra paks
  if (isFluidContainerClosed(item)) {
    const medId = item.fluidStorage?.attributes?.medicalEffectId;
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId, hand);
      } else if (!medId && (item.fluidStorage?.currentMl || 0) > 0) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId, hand);
      } else {
        triggerPlayerActionAnim(player, 'unpacking', 0.85, item.itemId, hand);
      }
    }
    return res;
  }

  // 3. Liquid-filled hybrid containers in active hand
  if (item.fluidStorage && item.fluidStorage.currentMl > 0) {
    const medId = item.fluidStorage.attributes?.medicalEffectId;
    if (medId && player.bodyState) {
      const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
      if (!medRes.applied && medRes.errorMsg) {
        return { success: false, message: medRes.errorMsg };
      }
    }
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId, hand);
      } else if (!medId) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId, hand);
      }
    }
    return res;
  }

  // 4. Opened packages with solid items in hand
  const isOpenedHandPackageWithContents =
    Boolean(item.isOpen || item.itemId === 'pouch_sealed_snack_torn' || item.itemId === 'egg_carton_10_open') &&
    isPackageContainerItem(item) &&
    Boolean(item.contents && item.contents.length > 0);
  if (isOpenedHandPackageWithContents) {
    return unpackSingleUseContainer(player, item, world, undefined, targetInjuryId);
  }

  // 5. Open dry reusable filled containers held in hand (lukoshko, dry bags, open boxes, open sacks)
  const reusableHandRes = handleReusableFilledContainerAction(player, item, world, hand);
  if (reusableHandRes) {
    return reusableHandRes;
  }

  // Check if item is butcherable (carcasses, sides, quarters, whole birds/fish)
  if (isButcherableItem(item.itemId)) {
    const res = butcherItem(player, item, world);
    if (res.success) {
      takeOneFromHand(player, hand);
    }
    return res;
  }

  // Tow Rope activation from hand (activated with E)
  if (item.itemId === 'tow_rope') {
    return activateTowRopeItem(player, world, () => {
      takeItemFromHand(player, hand);
    });
  }

  // Watched & valuables held in hand
  if (item.itemId === 'valuable_gold_watch' || item.itemId === 'valuable_silver_pocket_watch') {
    triggerPlayerActionAnim(player, 'checking_watch', 1.6, item.itemId, hand);
    sound.playUseItem();
    addPlayerNotification(player, `Вы подносите ${item.nameRu} к уху. Слышно мерное тиканье механизма.`, 'heal');
    return { success: true, message: `Тиканье ${item.nameRu}` };
  }

  // Kitchen knife held in hand
  if (item.itemId === 'kitchen_knife' || item.itemId === 'kitchen_knife_chef') {
    triggerPlayerActionAnim(player, 'knife_slash', 0.75, 'kitchen_knife', hand);
    sound.playPropBreak('metal');
    addPlayerNotification(player, `Вы рассекаете воздух кухонным ножом.`, 'warning');
    return { success: true, message: 'Взмах ножом' };
  }

  // Electric kettle held in hand (when empty)
  if ((item.itemId === 'kettle' && item.kitchenwareAttributes?.isElectric && (!item.fluidStorage || item.fluidStorage.currentMl <= 0)) || item.itemId === 'kitchen_kettle_electric') {
    sound.playUseItem();
    addPlayerNotification(player, `Электрочайник включён: внутри вспыхнула синяя диодная подсветка.`, 'heal');
    return { success: true, message: 'Включён чайник' };
  }

  // Single-serve dry tea & coffee portions held in hand (do not eat dry!)
  if (
    item.itemId === 'tea_bag_single' ||
    item.itemId === 'tea_pyramid_single' ||
    item.itemId === 'tea_puerh_mini' ||
    item.itemId === 'coffee_drip_single' ||
    item.itemId === 'coffee_capsule_single' ||
    item.itemId === 'coffee_stick_single' ||
    item.itemId === 'coffee_sachet_single'
  ) {
    sound.playUseItem();
    const tip = item.attributes?.state === 'brewed'
      ? 'Уже заварено. Повторное заваривание даст слабый настой.'
      : item.itemId === 'coffee_capsule_single'
      ? 'Используйте капсулу в капсульной кофемашине.'
      : item.itemId === 'coffee_stick_single' || item.itemId === 'coffee_sachet_single'
      ? 'Положите в кружку с горячей водой — содержимое растворится.'
      : 'Для заваривания положите в кружку или чайник с горячей водой.';
    addPlayerNotification(player, `${item.nameRu}. ${tip}`, 'info');
    return { success: true, message: tip };
  }

  // Furniture item placement from hand (activated with E)
  if (item.itemId.startsWith('furn_') || item.category === ('furniture' as any)) {
    if (!player.isInsideBuilding || !player.isInsideApartment || !player.insideApartmentId) {
      addPlayerNotification(player, 'Расставлять мебель можно только находясь внутри своей квартиры!', 'warning');
      return { success: false, message: 'Нужно находиться в своей квартире' };
    }

    const apts = getCityApartments();
    const apt = apts.find(a => a.id === player.insideApartmentId);
    if (!apt || !apt.isOwned) {
      addPlayerNotification(player, 'Вы можете расставлять мебель только в собственной квартире!', 'warning');
      return { success: false, message: 'Ограничение собственности' };
    }

    const FURN_SPECS: Record<string, { type: string; width: number; height: number; color: string }> = {
      furn_chair: { type: 'chair', width: 14, height: 14, color: '#334155' },
      furn_table: { type: 'table', width: 28, height: 18, color: '#475569' },
      furn_sofa: { type: 'sofa', width: 38, height: 18, color: '#0284c7' },
      furn_bed: { type: 'bed', width: 32, height: 42, color: '#38bdf8' },
      furn_fridge: { type: 'fridge', width: 16, height: 16, color: '#e2e8f0' },
      furn_tv: { type: 'tv', width: 24, height: 12, color: '#0f172a' },
      furn_shelf: { type: 'shelf', width: 24, height: 12, color: '#64748b' },
      furn_plant: { type: 'plant', width: 12, height: 12, color: '#16a34a' },
      furn_wardrobe: { type: 'wardrobe', width: 32, height: 14, color: '#475569' },
      furn_nightstand: { type: 'nightstand', width: 10, height: 10, color: '#64748b' },
      furn_kitchen_counter: { type: 'kitchen_counter', width: 36, height: 14, color: '#64748b' },
      furn_tv_cabinet: { type: 'tv_cabinet', width: 28, height: 8, color: '#334155' },
      furn_carpet: { type: 'carpet', width: 26, height: 22, color: '#6366f1' },
      furn_bath: { type: 'bath', width: 30, height: 16, color: '#e2e8f0' },
      furn_sink: { type: 'sink', width: 12, height: 10, color: '#e2e8f0' },
      furn_toilet: { type: 'toilet', width: 10, height: 12, color: '#ffffff' },
      furn_desk: { type: 'desk', width: 28, height: 14, color: '#475569' },
      furn_bookshelf: { type: 'bookshelf', width: 24, height: 10, color: '#78350f' },
      furn_mirror: { type: 'mirror' as any, width: 12, height: 4, color: '#38bdf8' }
    };

    const spec = FURN_SPECS[item.itemId] || {
      type: item.itemId.replace('furn_', '') || 'chair',
      width: 20,
      height: 20,
      color: '#64748b'
    };

    const bld = world?.buildings?.find(b => b.id === apt.buildingId);
    const bldX = bld ? bld.x : 0;
    const bldY = bld ? bld.y : 0;

    const spawnDist = 24;
    const targetWorldX = player.x + Math.cos(player.angle || 0) * spawnDist;
    const targetWorldY = player.y + Math.sin(player.angle || 0) * spawnDist;

    const localX = targetWorldX - bldX - spec.width / 2;
    const localY = targetWorldY - bldY - spec.height / 2;

    if (!apt.dynamicFurniture) {
      apt.dynamicFurniture = [];
    }

    apt.dynamicFurniture.push({
      id: `furn_dyn_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      type: spec.type,
      x: Math.round(localX),
      y: Math.round(localY),
      rotation: player.angle || 0,
      width: spec.width,
      height: spec.height,
      color: spec.color
    });

    takeItemFromHand(player, hand);
    clearInteriorCanvasCache();
    sound.playPickup();
    addPlayerNotification(player, `Установлено: ${item.nameRu} в квартире!`, 'pickup');
    return { success: true, message: `Установлена мебель ${item.nameRu}` };
  }

  // Currency deposit
  if (item.itemId.startsWith('cash_') || item.itemId.startsWith('coin_')) {
    let value = 0;
    if (item.itemId === 'cash_5000') value = 5000;
    else if (item.itemId === 'cash_1000') value = 1000;
    else if (item.itemId === 'cash_500') value = 500;
    else if (item.itemId === 'cash_100') value = 100;
    else if (item.itemId === 'cash_50') value = 50;
    else if (item.itemId === 'cash_10') value = 10;
    else if (item.itemId === 'coin_10') value = 10;
    else if (item.itemId === 'coin_5') value = 5;
    else if (item.itemId === 'coin_2') value = 2;
    else if (item.itemId === 'coin_1') value = 1;

    if (value > 0) {
      const count = item.count;
      addPlayerCash(player, value * count);
      takeItemFromHand(player, hand);
      sound.playPickup();
      addPlayerNotification(player, `Зачислено в кошелёк: +$${value * count}`, 'pickup');
      return { success: true, message: `Зачислено в кошелёк: +$${value * count}`};
    }
  }

  const def = ITEM_CATALOG[item.itemId];

  // Smartphone activation (triggers when held in active hand and pressing E)
  if (item.itemId === 'phone' || item.itemId.startsWith('phone_') || item.itemId === 'smartphone' || item.phoneAttributes || item.phoneSpecs) {
    triggerPlayerActionAnim(player, 'using_phone', 1.8, item.itemId, hand);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open_phone_modal', { detail: { item } }));
    }
    sound.playPhoneChime();
    const phoneTitle = item.phoneAttributes ? `${item.phoneAttributes.brand} ${item.phoneAttributes.modelName}` : item.nameRu;
    return { success: true, message: `Открыт экран: ${phoneTitle}`};
  }

  // Apartment key usage from hands (Lock/Unlock apartment door)
  if (item.itemId === 'apartment_key' || item.itemId === 'apartment_key_spare') {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId, hand);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('apartment_key_activated', { detail: { item } }));
    }
    sound.playUseItem();
    addPlayerNotification(player, `Ключ: ${item.nameRu}`, 'info');
    return { success: true, message: `Ключ: ${item.nameRu}` };
  }

  // Real estate legal deeds and documents inspection from hands
  if (item.itemId === 'property_deed_egrn' || item.itemId === 'property_contract_dkp' || item.itemId === 'property_tech_passport') {
    triggerPlayerActionAnim(player, 'unpacking', 1.2, item.itemId, hand);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('open_property_document_modal', { detail: { item } }));
    }
    sound.playUseItem();
    addPlayerNotification(player, `Изучение документа: ${item.nameRu}`, 'heal');
    return { success: true, message: `Изучен документ: ${item.nameRu}` };
  }

  // Automotive Key Fob usage (triggers when held in active hand and pressing E)
  if (item.itemId === 'car_key_gold'|| item.itemId === 'car_key_iron') {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId, hand);
    return handleMechanicalKeyUsage(player, item, world, hand, null);
  }
  if (item.itemId.startsWith('car_key')) {
    triggerPlayerActionAnim(player, 'key_fob', 0.75, item.itemId, hand);
    return handleCarKeyActivation(player, item, world);
  }

  // Repair kit
  if (item.itemId === 'repair_kit') {
    if (world) {
      let veh = player.isInVehicle && player.currentVehicleId ? world.vehicles.find(v => v.id === player.currentVehicleId) : null;
      if (!veh) {
        // Find nearby car or trailer needing repair
        veh = world.vehicles.find(v => Math.hypot(v.x - player.x, v.y - player.y) < 120);
      }
      if (veh) {
        triggerPlayerActionAnim(player, 'mechanic_work', 1.5, item.itemId, hand);
        if (veh.damage) {
          veh.damage.frontCrumple = 0;
          veh.damage.rearCrumple = 0;
          veh.damage.leftDent = 0;
          veh.damage.rightDent = 0;
          veh.damage.frontLeftDent = 0;
          veh.damage.frontRightDent = 0;
          veh.damage.rearLeftDent = 0;
          veh.damage.rearRightDent = 0;
          veh.damage.frontLeftSuspensionDamage = 0;
          veh.damage.frontRightSuspensionDamage = 0;
          veh.damage.rearLeftSuspensionDamage = 0;
          veh.damage.rearRightSuspensionDamage = 0;
          veh.damage.steeringDrift = 0;
          veh.damage.wheelRubResistance = 0;
          veh.damage.windshieldCracked = false;
          veh.damage.rearGlassCracked = false;
          veh.damage.hoodBuckled = false;
          veh.damage.hoodDetached = false;
          veh.damage.hoodRaisedAmount = 0;
          veh.damage.frameBentAngle = 0;
          veh.damage.leftHeadlightBroken = false;
          veh.damage.rightHeadlightBroken = false;
          veh.damage.leftTaillightBroken = false;
          veh.damage.rightTaillightBroken = false;
          veh.damage.scratches = [];
          veh.damage.nodeBeam = createVehicleNodeBeamSystem(veh);
          syncNodeBeamToVehicle(veh.damage.nodeBeam, veh);
          if (!isTrailerVehicle(veh)) {
            veh.damage.engineSmoking = false;
            veh.damage.underHoodSmolder = false;
            veh.damage.engineFire = false;
            veh.damage.fuelTankFire = false;
            veh.damage.fuelTankBurntThrough = false;
            veh.damage.cabinFire = false;
            veh.damage.fireTimer = 0;
            veh.damage.fireProgress = 0;
            veh.damage.fireIntensity = 0;
            veh.damage.groundPuddleIgnited = false;
            veh.cabinSmoke = 0;
          }
        }
        if (!isTrailerVehicle(veh)) {
          if (veh.engineState) {
            veh.engineState.radiatorWater = 100;
            veh.engineState.radiatorPunctured = false;
            veh.engineState.oilLevel = 100;
            veh.engineState.oilPunctured = false;
            veh.engineState.oilPressure = 100;
            veh.engineState.batteryCharge = 100;
            veh.engineState.batteryPosConnected = true;
            veh.engineState.batteryNegConnected = true;
            veh.engineState.starterWorking = true;
            veh.engineState.alternatorWorking = true;
            veh.engineState.coolingFanBroken = false;
            veh.engineState.turboHealth = 100;
            veh.engineState.intercoolerHealth = 100;
            veh.engineState.airIntakeDamaged = false;
            veh.engineState.ecuDamaged = false;
            veh.engineState.fuelInjectorPumpDamaged = false;
            veh.engineState.gboReducerDamaged = false;
            veh.engineState.temperature = 88;
            veh.engineState.engineKnocking = false;
            veh.engineState.engineStalled = false;
            veh.engineState.overheatingSteam = false;
            veh.engineState.hydrolocked = false;
            veh.engineState.waterInCylinders = 0;
            veh.engineState.isSeized = false;
            veh.engineState.engineHealth = 100;
            veh.engineState.transmissionHealth = 100;
            veh.engineState.transmissionJammed = false;
          }
          if (veh.fuelSystem) {
            veh.fuelSystem.tankPunctured = false;
            veh.fuelSystem.fuelRailBroken = false;
          }
        }
        if (item.count > 1) {
          item.count -= 1;
        } else {
          takeItemFromHand(player, hand);
        }
        sound.playPropBreak('hydrant');
        const msg = isTrailerVehicle(veh)
          ? 'Кузов, рама и подвеска прицепа полностью отремонтированы!': 'Узлы двигателя, подвеска и кузов автомобиля полностью отремонтированы!';
        addPlayerNotification(player, msg, 'heal');
        return { success: true, message: 'Техника отремонтирована'};
      } else {
        addPlayerNotification(player, 'Подойдите к поврежденному авто/прицепу или сядьте в него для ремонта!', 'warning');
        return { success: false, message: 'Нужно быть рядом с техникой'};
      }
    }
  }

  // Flashlight toggle
  if (item.itemId === 'flashlight') {
    player.heldItemId = player.heldItemId === 'flashlight'? null : 'flashlight';
    sound.playAlert();
    addPlayerNotification(player, player.heldItemId ? 'Фонарик включен': 'Фонарик выключен', 'info');
    return { success: true, message: 'Фонарик переключен'};
  }

  // Unified Fluid / Beverage / Fuel / Sand / Medical Solution Container usage (including empty open hybrid containers scooping water/fuel)
  if (item.fluidStorage) {
    const medId = item.fluidStorage.attributes?.medicalEffectId;
    if (medId && item.fluidStorage.currentMl > 0 && player.bodyState) {
      const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
      if (!medRes.applied && medRes.errorMsg) {
        return { success: false, message: medRes.errorMsg };
      }
    }
    const res = tryFillOrUseFluidContainer(player, item, world);
    if (res.success) {
      if (item.itemId.includes('canister')) {
        triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId, hand);
      } else if (!medId) {
        triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId, hand);
      }
    }
    return res;
  }

  // Safety: Pure non-fluid containers in hand must NEVER fall through to generic food consumption
  if (item.isContainer) {
    return { success: false, message: 'Это контейнер: откройте его, чтобы достать или положить вещи' };
  }

  // Gasoline Canister usage (spills fuel puddles on ground or refuels nearby vehicle)
  if (item.itemId === 'fuel_canister') {
    const maxPortions = item.maxPortions || def?.biteCount || 20;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'pouring_canister', 1.25, item.itemId, hand);
    sound.playWaterSpray();

    let refueledVehicleName: string | null = null;

    if (world) {
      // 1. Check if standing near/in a vehicle needing fuel or cistern
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 105 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          // Check if vehicle has a fluid storage tank (cistern / tanker / barrel)
          if (veh.fluidTank && veh.fluidTank.currentVolume < veh.fluidTank.capacity) {
            if (veh.fluidTank.currentVolume <= 0) {
              veh.fluidTank.liquidType = 'fuel_ai95';
            }
            const addLiters = Math.min(5, veh.fluidTank.capacity - veh.fluidTank.currentVolume);
            veh.fluidTank.currentVolume += addLiters;
            const tankName = veh.bodyId === 'body_tanker_fuel' ? 'бензовоз' : (veh.type === 'truck_water' || veh.bodyId === 'body_tanker_water' ? 'водовоз' : (veh.type === 'trailer_barrel' ? 'бочку' : (veh.type === 'trailer_vacuum' ? 'вакуумную бочку' : 'цистерну')));
            refueledVehicleName = `${tankName} (залито 5л АИ-95)`;
            break;
          }

          if (isTrailerVehicle(veh)) continue; // Standard non-tank trailers do not have fuel tanks
          if (veh.fuelSystem && veh.fuelSystem.tankLevel < 100) {
            const capacity = veh.fuelSystem.tankCapacity || 50;
            const currentLiters = (veh.fuelSystem.tankLevel / 100) * capacity;
            const newLiters = Math.min(capacity, currentLiters + 5); // add 5 liters
            veh.fuelSystem.tankLevel = Math.min(100, (newLiters / capacity) * 100);
            refueledVehicleName = veh.type ? `автомобиль (${veh.type.toUpperCase()})`: 'автомобиль';
            break;
          }
        }
      }

      // 2. If not refueling a car, spill a fuel puddle (FluidStain) on ground
      if (!refueledVehicleName) {
        const angle = player.aimAngle !== undefined ? player.aimAngle : player.angle;
        const stainX = player.x + Math.cos(angle) * 22;
        const stainY = player.y + Math.sin(angle) * 22;

        if (!world.stains) world.stains = [];

        // Check if expanding an existing nearby fuel stain
        let existingStain = world.stains.find(st => st.type === 'fuel'&& Math.hypot(st.x - stainX, st.y - stainY) < 45);
        if (existingStain) {
          existingStain.radius = Math.min(90, existingStain.radius + 15);
          existingStain.life = 0; // reset decay timer
        } else {
          world.stains.push({
            id: `stain_fuel_${Date.now()}_${Math.random()}`,
            x: stainX,
            y: stainY,
            radius: 24,
            maxRadius: 75,
            type: 'fuel',
            alpha: 0.85,
            life: 0,
            maxLife: 600,
            onFire: false,
            fireIntensity: 0
          });
        }

        // Spawn splash golden fuel droplets
        for (let i = 0; i < 12; i++) {
          const pAngle = angle + (Math.random() * 0.9 - 0.45);
          const pSpeed = 35 + Math.random() * 55;
          world.particles.push({
            x: player.x,
            y: player.y,
            vx: Math.cos(pAngle) * pSpeed,
            vy: Math.sin(pAngle) * pSpeed,
            radius: 2 + Math.random() * 3,
            color: Math.random() < 0.7 ? '#eab308': '#ca8a04',
            alpha: 0.95,
            life: 0,
            maxLife: 0.35,
            type: 'debris'});
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    if (remaining % 5 === 0 || remaining === maxPortions - 1) {
      if (refueledVehicleName) {
        addPlayerNotification(player, `Вы заправили ${refueledVehicleName}! (Осталось: ${remaining}/${maxPortions}л)`, 'heal');
      } else {
        addPlayerNotification(player, `Вы разлили бензин на землю! (Осталось: ${remaining}/${maxPortions}л)`, 'info');
      }
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        takeItemFromHand(player, hand);
      }
      const leftover = createItem('canister_empty', 1);
      if (hand === 'left'&& !player.leftHandItem) {
        player.leftHandItem = leftover;
      } else if (hand === 'right'&& !player.rightHandItem) {
        player.rightHandItem = leftover;
      } else {
        addItemToPlayer(player, leftover);
      }
      addPlayerNotification(player, 'В канистре полностью закончился бензин!', 'warning');
    }

    return { success: true, message: 'Бензин залит/разлит'};
  }

  // Empty Canister usage in hands (draws liquid from cistern, tanker, or barrel)
  if (item.itemId === 'canister_empty') {
    if (world) {
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 115 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.fluidTank && veh.fluidTank.currentVolume >= 5) {
            const drawVol = Math.min(20, veh.fluidTank.currentVolume);
            veh.fluidTank.currentVolume = Math.max(0, veh.fluidTank.currentVolume - drawVol);
            sound.playWaterSpray();

            if (item.count > 1) {
              item.count -= 1;
            } else {
              takeItemFromHand(player, hand);
            }

            const targetId = veh.fluidTank.liquidType === 'water'
              ? 'drinking_water_20l'
              : veh.fluidTank.liquidType === 'diesel'
              ? 'diesel'
              : 'gasoline_95';
            const filled = createItem(targetId, 1);
            if (filled.fluidStorage) {
              filled.fluidStorage.currentMl = Math.round(drawVol) * 1000;
              syncItemContainerProperties(filled);
            }
            filled.portions = Math.round(drawVol);
            filled.maxPortions = 20;

            if (veh.fluidTank.liquidType === 'water') {
              filled.name = 'Canister with Water (20L)';
              filled.nameRu = 'Канистра с водой (20л)';
            } else {
              const lName = veh.fluidTank.liquidType === 'fuel_ai95'? 'Бензин АИ-95': (veh.fluidTank.liquidType === 'diesel'? 'Дизель': 'Топливо');
              filled.nameRu = `Канистра (${lName} 20л)`;
            }

            if (hand === 'left'&& !player.leftHandItem) {
              player.leftHandItem = filled;
            } else if (hand === 'right'&& !player.rightHandItem) {
              player.rightHandItem = filled;
            } else {
              addItemToPlayer(player, filled);
            }

            if (veh.fluidTank.liquidType === 'water') {
              addPlayerNotification(player, `Набрано ${Math.round(drawVol)}л чистой воды из цистерны!`, 'heal');
            } else {
              addPlayerNotification(player, `Набрано ${Math.round(drawVol)}л топлива из цистерны!`, 'heal');
            }
            return { success: true, message: 'Канистра наполнена'};
          }
        }
      }
    }
    addPlayerNotification(player, 'Канистра пуста. Подойдите к цистерне, водовозу или бочке чтобы набрать жидкость.', 'info');
    return { success: false, message: 'Канистра пуста'};
  }

  // Zippo Lighter usage (finite charges, ignites puddles & leaks)
  if (item.itemId === 'zippo_lighter') {
    const maxPortions = item.maxPortions || def?.biteCount || 10;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'lighter_flick', 0.95, item.itemId, hand);

    // Spawn flint sparks and compact ignition flash
    if (world) {
      const handAng = player.aimAngle ?? player.angle ?? 0;
      const hx = player.x + Math.cos(handAng) * 7;
      const hy = player.y + Math.sin(handAng) * 7;
      world.particles.push({
        x: hx,
        y: hy,
        vx: Math.cos(handAng) * 6,
        vy: Math.sin(handAng) * 6 - 8,
        radius: 5.5,
        color: '#f97316',
        alpha: 0.95,
        life: 0,
        maxLife: 0.28,
        type: 'flame'
      });
      for (let i = 0; i < 5; i++) {
        const pAngle = handAng + (Math.random() - 0.5) * 1.4;
        const pSpeed = 25 + Math.random() * 45;
        world.particles.push({
          x: hx,
          y: hy,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed - 10,
          radius: 0.9 + Math.random() * 1.1,
          color: '#fef08a',
          alpha: 0.95,
          life: 0,
          maxLife: 0.16 + Math.random() * 0.14,
          type: 'spark'
        });
      }
    }

    sound.playPropBreak('fire');

    let ignitedStainsCount = 0;
    let ignitedCarFuel = false;

    if (world) {
      // 1. Check unignited stains nearby (oil / fuel)
      if (world.stains) {
        for (const st of world.stains) {
          if (!st.onFire && Math.hypot(st.x - player.x, st.y - player.y) < 120) {
            if (st.type === 'fuel' || st.type === 'diesel' || st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'alcohol') {
              st.onFire = true;
              st.fireIntensity = 0.35;
              ignitedStainsCount++;
            }
          }
        }
      }

      // 2. Check nearby vehicles with fuel/oil leaks
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 120 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.damage) {
            const hasLeak = veh.fuelSystem?.tankPunctured || veh.engineState?.oilPunctured || veh.damage.underHoodSmolder;
            if (hasLeak && !veh.damage.fuelTankFire && !veh.damage.engineFire) {
              veh.damage.fuelTankFire = true;
              veh.damage.engineFire = true;
              veh.damage.fireIntensity = 0.8;
              veh.damage.fireProgress = 0.2;
              veh.damage.groundPuddleIgnited = true;
              ignitedCarFuel = true;
            }
          }
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let msg = '';
    if (ignitedCarFuel) {
      msg = `Вы поджгли вытекающее топливо автомобиля! (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else if (ignitedStainsCount > 0) {
      msg = `Вы поджгли лужу бензина/масла! (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else {
      msg = `Вспышка Zippo! Поблизости нет горючих жидкостей. (Осталось зажиганий: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'info');
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        takeItemFromHand(player, hand);
      }
      const leftover = createItem('zippo_empty', 1);
      if (hand === 'left'&& !player.leftHandItem) {
        player.leftHandItem = leftover;
      } else if (hand === 'right'&& !player.rightHandItem) {
        player.rightHandItem = leftover;
      } else {
        addItemToPlayer(player, leftover);
      }
      addPlayerNotification(player, 'В зажигалке Zippo закончился бензин и кремень!', 'warning');
    }

    return { success: true, message: 'Зажигалка Zippo использована'};
  }

  // Fire extinguisher usage (volume/capacity, foam spray, gradual/partial fire suppression)
  if (item.itemId === 'extinguisher') {
    const maxPortions = item.maxPortions || def?.biteCount || 10;
    const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

    triggerPlayerActionAnim(player, 'extinguisher_spray', 0.9, item.itemId, hand);

    // Spawn foam powder stream particles
    if (world) {
      const sprayAngle = player.aimAngle !== undefined ? player.aimAngle : player.angle;
      for (let i = 0; i < 7; i++) {
        const pAngle = sprayAngle + (Math.random() * 0.7 - 0.35);
        const pSpeed = 80 + Math.random() * 120;
        world.particles.push({
          x: player.x + Math.cos(sprayAngle) * 16,
          y: player.y + Math.sin(sprayAngle) * 16,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed,
          radius: 4 + Math.random() * 3,
          color: '#f8fafc',
          alpha: 0.85,
          life: 0,
          maxLife: 0.35 + Math.random() * 0.25,
          type: 'tire_smoke'});
      }
    }

    sound.playPropBreak('hydrant');

    let extinguishedStainsCount = 0;
    let carFireReduced = false;
    let carFireExtinguished = false;

    if (world) {
      // 1. Extinguish ground stains nearby (small ground fires put out easily)
      if (world.stains) {
        for (const st of world.stains) {
          if (st.onFire && Math.hypot(st.x - player.x, st.y - player.y) < 130) {
            st.onFire = false;
            st.fireIntensity = 0;
            extinguishedStainsCount++;
          }
        }
      }

      // 2. Reduce or extinguish vehicle fires nearby
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - player.x, veh.y - player.y);
        if (dist < 130 || (player.isInVehicle && player.currentVehicleId === veh.id)) {
          if (veh.damage && (veh.damage.engineFire || veh.damage.fuelTankFire || veh.damage.cabinFire || veh.damage.underHoodSmolder || (veh.damage.fireIntensity || 0) > 0)) {
            veh.damage.fireIntensity = Math.max(0, (veh.damage.fireIntensity || 1.0) - 0.35);
            veh.damage.fireProgress = Math.max(0, (veh.damage.fireProgress || 1.0) - 0.25);
            if (veh.cabinSmoke) {
              veh.cabinSmoke = Math.max(0, veh.cabinSmoke - 35);
            }

            if (veh.damage.fireIntensity <= 0 && veh.damage.fireProgress <= 0) {
              veh.damage.engineFire = false;
              veh.damage.fuelTankFire = false;
              veh.damage.cabinFire = false;
              veh.damage.underHoodSmolder = false;
              veh.damage.engineSmoking = false;
              veh.damage.fireTimer = 0;
              veh.damage.fireProgress = 0;
              veh.damage.fireIntensity = 0;
              veh.damage.groundPuddleIgnited = false;
              carFireExtinguished = true;
            } else {
              carFireReduced = true;
            }
          }
        }
      }
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let msg = '';
    if (carFireExtinguished) {
      msg = `Пожар автомобиля полностью потушен! (Осталось пены: ${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'heal');
    } else if (carFireReduced) {
      msg = `Вы сбили пламя пеной, но машина всё ещё пылает! Потребуется ещё пена. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'warning');
    } else if (extinguishedStainsCount > 0) {
      msg = `Затушено горевших луж: ${extinguishedStainsCount}. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'heal');
    } else {
      msg = `Выпустили струю пены. Поблизости нет огня. (${remaining}/${maxPortions})`;
      addPlayerNotification(player, msg, 'info');
    }

    if (remaining <= 0) {
      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        takeItemFromHand(player, hand);
      }
      const leftover = createItem('extinguisher_empty', 1);
      if (hand === 'left'&& !player.leftHandItem) {
        player.leftHandItem = leftover;
      } else if (hand === 'right'&& !player.rightHandItem) {
        player.rightHandItem = leftover;
      } else {
        addItemToPlayer(player, leftover);
      }
      addPlayerNotification(player, 'В огнетушителе закончился заряд пены!', 'warning');
    }

    return { success: true, message: 'Огнетушитель использован'};
  }

  // Sandbag usage in hand (pours 1 kg sand at a distance, extinguishing fires and drying/absorbing oil, fuel, and antifreeze spills)
  if (item.itemId === 'sandbag') {
    triggerPlayerActionAnim(player, 'pouring_sandbag', 1.15, item.itemId, hand);
    sound.playWaterSpray();

    const angle = player.aimAngle !== undefined ? player.aimAngle : (player.angle || 0);
    const distance = 40; // Pour sand ~40 units in front of player
    const sandX = player.x + Math.cos(angle) * distance;
    const sandY = player.y + Math.sin(angle) * distance;

    let driedSpillsCount = 0;
    let extinguishedFiresCount = 0;

    if (world) {
      if (!world.stains) world.stains = [];

      // 1. Spawn flying arc sand particles from player towards sandX, sandY
      for (let i = 0; i < 28; i++) {
        const pAngle = angle + (Math.random() * 0.8 - 0.4);
        const pSpeed = 30 + Math.random() * 60;
        const colors = ['#eab308', '#d97706', '#fef08a', '#b45309', '#a16207'];
        world.particles.push({
          x: player.x,
          y: player.y,
          vx: Math.cos(pAngle) * pSpeed,
          vy: Math.sin(pAngle) * pSpeed,
          radius: 1.8 + Math.random() * 2.5,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 0.95,
          life: 0,
          maxLife: 0.4 + Math.random() * 0.2,
          type: 'debris'});
      }

      // 2. Create/expand a sand mound/stain on ground
      let existingSand = world.stains.find(st => st.type === 'sand'&& Math.hypot(st.x - sandX, st.y - sandY) < 40);
      if (existingSand) {
        existingSand.radius = Math.min(85, existingSand.radius + 20);
        existingSand.alpha = Math.min(1.0, existingSand.alpha + 0.3);
        existingSand.life = 0;
      } else {
        world.stains.push({
          id: `stain_sand_${Date.now()}_${Math.random()}`,
          x: sandX,
          y: sandY,
          radius: 36,
          maxRadius: 80,
          type: 'sand',
          alpha: 0.95,
          life: 0,
          maxLife: 1200,
          onFire: false,
          fireIntensity: 0
        });
      }

      // 3. Dry up fluid spills (fuel, oil, coolant/antifreeze) and extinguish burning stains in ~75px radius
      for (let i = world.stains.length - 1; i >= 0; i--) {
        const st = world.stains[i];
        if (st.type === 'sand') continue;
        const dist = Math.hypot(st.x - sandX, st.y - sandY);
        if (dist <= 75) {
          if (st.onFire) {
            st.onFire = false;
            st.fireIntensity = 0;
            extinguishedFiresCount++;
          }
          st.alpha -= 0.7;
          st.radius -= 22;
          if (st.alpha <= 0.05 || st.radius <= 4) {
            world.stains.splice(i, 1);
          }
          driedSpillsCount++;
        }
      }

      // 4. Extinguish nearby vehicle fires if sand lands on burning engine / fuel tank
      for (const veh of world.vehicles) {
        const dist = Math.hypot(veh.x - sandX, veh.y - sandY);
        if (dist <= 85) {
          if (veh.damage) {
            if (veh.damage.engineFire || veh.damage.fuelTankFire || veh.damage.underHoodSmolder || veh.damage.cabinFire) {
              veh.damage.engineFire = false;
              veh.damage.fuelTankFire = false;
              veh.damage.underHoodSmolder = false;
              veh.damage.cabinFire = false;
              veh.damage.groundPuddleIgnited = false;
              veh.damage.fireProgress = Math.max(0, (veh.damage.fireProgress || 0) - 0.6);
              veh.damage.fireIntensity = 0;
              extinguishedFiresCount++;
            }
          }
        }
      }
    }

    // Handle item in hand -> replace with empty sack
    if (item.count > 1) {
      item.count -= 1;
      const emptySack = createItem('sack_empty', 1);
      const added = addItemToPlayer(player, emptySack);
      if (!added && world) {
        if (!world.groundItems) world.groundItems = [];
        world.groundItems.push({
          id: `ground_sack_empty_${Date.now()}_${Math.random()}`,
          x: player.x,
          y: player.y,
          item: emptySack,
          spawnTime: Date.now()
        });
      }
    } else {
      takeItemFromHand(player, hand);
      const emptySack = createItem('sack_empty', 1);
      if (hand === 'left') {
        player.leftHandItem = emptySack;
      } else {
        player.rightHandItem = emptySack;
      }
    }

    let resultMsg = 'Вы рассыпали 1 кг песка!';
    if (extinguishedFiresCount > 0 && driedSpillsCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка! Очаг огня потушен, а пятна масел/топлива впитаны.`;
    } else if (extinguishedFiresCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка и затушили очаг возгорания!`;
    } else if (driedSpillsCount > 0) {
      resultMsg = `Вы рассыпали 1 кг песка, осушив пятна бензина, масла и антифриза!`;
    }

    addPlayerNotification(player, resultMsg, 'heal');
    return { success: true, message: resultMsg };
  }

  // Rag, Empty Sack, Bandage, or Cloth usage from HAND to choke air intake of runaway diesel engine
  if (['rag', 'sack_empty', 'bandage', 'tshirt_white', 'tshirt_black', 'plaid_shirt'].includes(item.itemId)) {
    if (world) {
      const runawayVeh = world.vehicles.find(v => v.engineState?.isDieselRunaway && (Math.hypot(v.x - player.x, v.y - player.y) < 135 || (player.isInVehicle && player.currentVehicleId === v.id)));
      if (runawayVeh && runawayVeh.engineState) {
        runawayVeh.engineState.isDieselRunaway = false;
        runawayVeh.engineState.engineRunning = false;
        runawayVeh.engineState.engineRPM = 0;
        runawayVeh.engineState.engineStalled = true;
        sound.playEngineStall();

        if (item.count > 1) {
          item.count -= 1;
        } else {
          takeItemFromHand(player, hand);
        }

        addPlayerNotification(player, 'Воздухозаборник перекрыт ветошью! Неконтролируемый разнос дизеля остановлен!', 'heal');
        return { success: true, message: 'Разнос дизеля остановлен ветошью'};
      }
    }
  }



  // Check fullness & nausea
  if ((item.category === 'food'|| item.category === 'drink') && (player.needs.fullness || 0) >= 98) {
    if (item.category === 'food') {
      addPlayerNotification(player, 'Вы слишком сыты! Подождите, пока переварится...', 'warning');
      return { success: false, message: 'Слишком сытно'};
    } else {
      addPlayerNotification(player, 'Желудок полон! Больше не лезет...', 'warning');
      return { success: false, message: 'Желудок полон'};
    }
  }
  if ((player.needs.nausea || 0) >= 65) {
    addPlayerNotification(player, 'Вас тошнит! Нельзя есть или пить.', 'warning');
    return { success: false, message: 'Тошнит'};
  }

  // Multi-portion / Bite-by-Bite logic
  const maxPortions = item.maxPortions || def?.biteCount || 1;
  const currentPortions = item.portions !== undefined ? item.portions : maxPortions;

  if (maxPortions > 1) {
    const ratio = 1 / maxPortions;
    const hungerGain = item.effects.hunger ? Math.round((item.effects.hunger * ratio) * 10) / 10 : 0;
    const thirstGain = item.effects.thirst ? Math.round((item.effects.thirst * ratio) * 10) / 10 : 0;
    const healthGain = item.effects.health ? Math.round((item.effects.health * ratio) * 10) / 10 : 0;
    const energyGain = item.effects.energy ? Math.round((item.effects.energy * ratio) * 10) / 10 : 0;
    const sleepinessGain = item.effects.sleepiness ? Math.round((item.effects.sleepiness * ratio) * 10) / 10 : 0;

    if (healthGain) player.needs.health = Math.min(100, Math.max(0, player.needs.health + healthGain));
    const fGain = item.fullnessPerBite ?? (def?.fullnessPerBite !== undefined ? def.fullnessPerBite : (item.category === 'food'? 3 : 1));
    ingestNutritionAndFluid(player, {
      hungerGain,
      thirstGain,
      energyGain,
      sleepinessGain,
      fullnessGain: fGain,
      isLiquid: item.category === 'drink'
    });
    if ((player.needs.fullness || 0) > 88) {
      player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
    }

    // Specific item effects
    let medApplied = true;
    if (item.itemId === 'painkillers'|| item.itemId === 'morphine') {
      administerMedication(player, item.itemId);
    } else if (item.itemId === 'vitamins') {
      player.needs.energy = Math.min(100, player.needs.energy + 4);
      administerMedication(player, 'vitamins');
    } else if (item.itemId === 'bandage') {
      medApplied = applyBandage(player, targetInjuryId);
    } else if (item.itemId === 'splint') {
      medApplied = applySplint(player, targetInjuryId);
    } else if (item.itemId === 'medical_patch' || item.itemId === 'patch_bactericidal_single') {
      medApplied = applyMedicalPatch(player, targetInjuryId);
    } else if (item.itemId === 'medkit') {
      applyMedkit(player);
    } else if (item.itemId === 'panthenol' || item.itemId === 'panthenol_spray' || item.itemId === 'panthenol_foam') {
      medApplied = applyPanthenolSpray(player, targetInjuryId);
    } else if (item.itemId === 'spasatel_ointment') {
      medApplied = applySpasatelOintment(player, targetInjuryId);
    } else if (item.itemId === 'zelenka') {
      medApplied = applyZelenka(player, targetInjuryId);
    } else if (item.itemId === 'iodine') {
      medApplied = applyIodine(player, targetInjuryId);
    } else if (item.itemId === 'diclofenac_gel') {
      medApplied = applyDiclofenacGel(player, targetInjuryId);
    } else if (item.itemId === 'hydrogen_peroxide') {
      medApplied = applyHydrogenPeroxide(player, targetInjuryId);
    } else if (item.itemId === 'ammonia_spirit') {
      applyAmmoniaSpirit(player);
    } else if (item.itemId === 'balm_star') {
      applyBalmStar(player);
    } else if (item.itemId === 'activated_charcoal') {
      applyActivatedCharcoal(player);
    } else if (item.itemId === 'valerian_drops') {
      applyValerianDrops(player);
    } else if (item.itemId === 'antiseptic'&& player.bodyState) {
      medApplied = applyAntiseptic(player, targetInjuryId);
    }

    if (!medApplied && targetInjuryId) {
      addPlayerNotification(player, 'Средство не подходит для выбранной травмы', 'warning');
      return { success: false, message: 'Средство не подходит для выбранной травмы' };
    }

    if (item.category === 'food') soothePanic(player, 18);
    else if (item.category === 'drink') soothePanic(player, 25);
    else soothePanic(player, 35);

    // Apply oral/body temperature thermodynamics & soaked liquid coating effects when eating or drinking from hand
    if (item.category === 'food' || item.category === 'drink') {
      const itemTemp = item.temperature ?? 20.0;
      applyConsumptionThermodynamics(player, itemTemp, item.nameRu, item.category === 'drink');
      applySoakedLiquidEffectsOnConsume(player, item, 1 / Math.max(1, maxPortions));
    }

    if (item.category === 'food') {
      triggerPlayerActionAnim(player, 'eating', 1.15, item.itemId, hand);
      sound.playEat();
    } else if (item.category === 'drink') {
      triggerPlayerActionAnim(player, 'drinking', 1.2, item.itemId, hand);
      sound.playDrink();
    } else {
      if (['bandage', 'splint', 'medical_patch', 'medkit'].includes(item.itemId)) {
        triggerPlayerActionAnim(player, 'med_bandage', 1.35, item.itemId, hand);
      } else if (['panthenol', 'panthenol_spray', 'spasatel_ointment', 'zelenka', 'iodine', 'diclofenac_gel', 'hydrogen_peroxide', 'antiseptic', 'balm_star'].includes(item.itemId)) {
        triggerPlayerActionAnim(player, 'med_spray', 1.15, item.itemId, hand);
      } else {
        triggerPlayerActionAnim(player, 'med_pills', 1.0, item.itemId, hand);
      }
      sound.playUseItem();
    }

    const remaining = currentPortions - 1;
    item.portions = remaining;
    item.maxPortions = maxPortions;

    let taste = '';
    if (item.doughAttributes) {
      const da = item.doughAttributes;
      if (remaining > 0) {
        item.nameRu = buildDoughDisplayNameRu(da, item);
        item.descriptionRu = buildDoughInspectionDescriptionRu(da, item);
      }
      if (da.cookState === 'raw') {
        const hasRawMeat = da.fillings.some((f) => f.isRawMeat);
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + (hasRawMeat ? 14 : 4));
        taste = hasRawMeat
          ? 'Сырое тесто с сырым мясом внутри — неприятно и тяжело для желудка. Лучше сварить, пожарить или испечь.'
          : 'Вязкое сырое тесто липнет к зубам — лучше испечь, пожарить или сварить.';
      } else if (da.cookState === 'burnt') {
        taste = 'Горьковатая пригорелая корочка, но есть можно.';
      } else {
        const fillSummary = da.fillings.length > 0
          ? summarizeDoughFillingsApproxRu(da.fillings, { maxItems: 3, withApproxAmount: false })
          : '';
        const fillTxt = fillSummary ? ` и сочная начинка (${fillSummary})` : '';
        taste = da.cookState === 'baked'
          ? `Ароматная румяная домашняя выпечка${fillTxt}.`
          : da.cookState === 'boiled' || da.cookState === 'steamed'
          ? `Мягкое нежное отварное тесто${fillTxt}.`
          : `Хрустящая золотистая корочка с пышным мякишем${fillTxt}.`;
      }
    } else if (item.culinaryMassAttributes) {
      const ma = item.culinaryMassAttributes;
      if (remaining > 0) {
        item.nameRu = buildCulinaryMassDisplayNameRu(ma);
        item.descriptionRu = buildCulinaryMassDescriptionRu(ma);
      }
      if (ma.cookState === 'raw' && ma.hasRawAnimal) {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 12);
        taste = 'Сырая животная масса — тяжело и опасно для желудка. Лучше приготовить.';
      } else if (ma.cookState === 'split') {
        taste = 'Расслоившаяся масса с выделившимся маслом — текстура нарушена, но съедобно.';
      } else if (ma.cookState === 'burnt') {
        taste = 'Подгорелая горьковатая корочка.';
      } else {
        taste = ma.aerationPct >= 45
          ? 'Воздушная нежная взбитая текстура.'
          : ma.massClass === 'mince'
          ? 'Сочное плотное мясное изделие с насыщенным вкусом.'
          : 'Однородная приятная текстура с выраженным вкусом.';
      }
    } else if (item.hydratedGrainAttributes) {
      const ga = item.hydratedGrainAttributes;
      if (remaining > 0) {
        item.nameRu = buildHydratedGrainDisplayNameRu(ga);
        item.descriptionRu = buildHydratedGrainDescriptionRu(ga);
      }
      if (ga.textureStage === 'raw' || ga.textureStage === 'soaking') {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
        taste = 'Жёсткие недоваренные зёрна неприятно хрустят на зубах.';
      } else if (ga.textureStage === 'scorched') {
        taste = 'Чувствуется запах пригара, но есть можно.';
      } else {
        taste = `Приятная текстура (${ga.textureStageRu.toLowerCase()}), пропитанная вкусом (${ga.absorbedLiquidRu}).`;
      }
    } else if (item.compositeDishAttributes) {
      const ca = item.compositeDishAttributes;
      if (remaining > 0) {
        item.nameRu = ca.titleRu;
        item.descriptionRu = buildCompositeDishDescriptionRu(ca);
      }
      if (ca.hasRawAnimal) {
        player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 10);
      }
      taste = ca.hasBurntComponent
        ? 'Сочетание ингредиентов неплохое, но горчит подгорелый компонент.'
        : ca.harmonyScore >= 75
        ? 'Отлично сбалансированное блюдо: вкусы и текстуры дополняют друг друга.'
        : 'Сытное сборное блюдо из выбранных продуктов.';
    } else if (item.chocolateAttributes) {
      const ch = item.chocolateAttributes;
      taste = ch.hasFilling
        ? `Отламываете кусочек: ${ch.outerMaterialRu.toLowerCase()} и нежная начинка (${ch.innerMaterialRu.toLowerCase()})...`
        : `Долька тает во рту: ${ch.outerMaterialRu.toLowerCase()}...`;
    } else if (def?.tasteMessages && def.tasteMessages.length > 0) {
      taste = def.tasteMessages[Math.floor(Math.random() * def.tasteMessages.length)];
    }

    const unitLabel = item.category === 'drink'? 'глотков': item.category === 'food'? 'укусов': (item.itemId === 'painkillers'|| item.itemId === 'vitamins'? 'таблеток': 'применений');

    if (remaining <= 0) {
      // Cookware preservation: pots, pans, and tableware must NEVER be destroyed when eaten empty from hands!
      const isCookware = Boolean(
        KITCHENWARE_KINDS.has(item.itemId) ||
        item.itemId.startsWith('kitchen_pot_') ||
        item.itemId.startsWith('kitchen_pan_') ||
        item.itemId.startsWith('kitchen_plate_') ||
        item.itemId.startsWith('kitchen_bowl_') ||
        item.itemId === 'soup_bowl_empty' ||
        item.itemId === 'pot_clay_medium'
      );

      if (isCookware) {
        item.portions = undefined;
        item.maxPortions = undefined;
        item.usable = false;
        item.effects = { hunger: 0 };
        item.nameRu = ITEM_CATALOG[item.itemId]?.nameRu || item.nameRu.replace(/\s*\(.*\)/, '');
        item.name = ITEM_CATALOG[item.itemId]?.name || item.name;
        sound.playPickup();
        addPlayerNotification(player, `Вы съели всё дочиста! Посуда (${item.nameRu}) в руке теперь пуста.`, 'food');
        return { success: true, message: `Посуда опустела: ${item.nameRu}` };
      }

      if (item.count > 1) {
        item.count -= 1;
        item.portions = maxPortions;
      } else {
        takeItemFromHand(player, hand);
      }

      const shouldSpawnHandLeftover = Boolean(
        def?.leftoverId &&
        (!item.produceAttributes || item.produceAttributes.cutForm === 'whole')
      );
      if (shouldSpawnHandLeftover && def?.leftoverId) {
        const leftover = createItem(def.leftoverId, 1);
        if (hand === 'left'&& !player.leftHandItem) {
          player.leftHandItem = leftover;
        } else if (hand === 'right'&& !player.rightHandItem) {
          player.rightHandItem = leftover;
        } else {
          stowItemFromHandToPockets(player, hand);
        }
        addPlayerNotification(player, `Вы закончили ${item.nameRu}. В руке осталось: ${def.leftoverNameRu || leftover.nameRu}`, 'info');
      } else {
        addPlayerNotification(player, `${item.nameRu} полностью съедено.`, 'food');
      }
    } else {
      addPlayerNotification(
        player,
        `${item.category === 'drink'? '': item.category === 'food'? '': ''} ${taste || item.nameRu} (${remaining}/${maxPortions} ${unitLabel})`,
        item.category === 'drink'? 'drink': item.category === 'food'? 'food': 'heal');
    }

    return { success: true, message: `Использовано: ${item.nameRu}`};
  }

  // Single portion items
  const fx = item.effects;
  if (fx.health) player.needs.health = Math.min(100, Math.max(0, player.needs.health + fx.health));
  const isSingleFoodOrDrink = item.category === 'food' || item.category === 'drink';
  const singleFGain = isSingleFoodOrDrink
    ? (item.fullnessPerBite ?? (def?.fullnessPerBite !== undefined ? def.fullnessPerBite : (item.category === 'food' ? 20 : 15)))
    : 0;
  ingestNutritionAndFluid(player, {
    hungerGain: fx.hunger,
    thirstGain: fx.thirst,
    energyGain: fx.energy,
    sleepinessGain: fx.sleepiness,
    fullnessGain: singleFGain,
    isLiquid: item.category === 'drink'
  });
  if (isSingleFoodOrDrink && (player.needs.fullness || 0) > 88) {
    player.needs.nausea = Math.min(100, (player.needs.nausea || 0) + 4);
  }

  // Medical treatments
  if (player.bodyState && item.category === 'med') {
    const medId = item.originalCatalogId || item.itemId;
    const medRes = applyMedicalEffectById(player, medId, targetInjuryId);
    if (!medRes.applied && medRes.errorMsg) {
      return { success: false, message: medRes.errorMsg };
    }
  }

  if (item.category === 'food') soothePanic(player, 30);
  else if (item.category === 'drink') soothePanic(player, 40);
  else soothePanic(player, 50);

  // Apply oral/body temperature thermodynamics & soaked liquid coating effects when eating or drinking from hand
  if (item.category === 'food' || item.category === 'drink') {
    const itemTemp = item.temperature ?? 20.0;
    applyConsumptionThermodynamics(player, itemTemp, item.nameRu, item.category === 'drink');
    applySoakedLiquidEffectsOnConsume(player, item, 1.0);
  }

  if (item.category === 'med') {
    sound.playUseItem();
    addPlayerNotification(player, `Использовано: ${item.nameRu}`, 'heal');
  } else if (item.category === 'food') {
    triggerPlayerActionAnim(player, 'eating', 1.2, item.itemId, hand);
    sound.playEat();
    if (!def?.leftoverId) {
      addPlayerNotification(player, `Съедено: ${item.nameRu}`, 'food');
    }
  } else if (item.category === 'drink') {
    triggerPlayerActionAnim(player, 'drinking', 1.25, item.itemId, hand);
    sound.playDrink();
    if (!def?.leftoverId) {
      addPlayerNotification(player, `Выпито: ${item.nameRu}`, 'drink');
    }
  }

  if (item.count > 1) {
    item.count -= 1;
  } else {
    takeItemFromHand(player, hand);
  }

  const shouldSpawnHandSingleLeftover = Boolean(
    def?.leftoverId &&
    (!item.produceAttributes || item.produceAttributes.cutForm === 'whole')
  );
  if (shouldSpawnHandSingleLeftover && def?.leftoverId) {
    const leftover = createItem(def.leftoverId, 1);
    if (hand === 'left' && !player.leftHandItem) {
      player.leftHandItem = leftover;
    } else if (hand === 'right' && !player.rightHandItem) {
      player.rightHandItem = leftover;
    } else {
      addItemToPlayer(player, leftover);
    }
    addPlayerNotification(player, `Вы закончили ${item.nameRu}. В руке осталось: ${def.leftoverNameRu || leftover.nameRu}`, 'info');
  }

  return { success: true, message: `Использовано: ${item.nameRu}`};
}

export function dropItemFromPlayer(
  player: Player,
  itemIndex: number,
  world: GameWorld,
  count: number = 1
): boolean {
  if (!player.inventory || itemIndex < 0 || itemIndex >= player.inventory.length) return false;
  
  const removed = removeItemFromPlayer(player, itemIndex, count);
  if (!removed) return false;

  if (!world.groundItems) {
    world.groundItems = [];
  }

  // Spawn slightly in front of player
  const angle = player.angle || 0;
  const gx = player.x + Math.cos(angle) * 22;
  const gy = player.y + Math.sin(angle) * 22;

  world.groundItems.push({
    id: `ground_${removed.id}_${Date.now()}`,
    x: gx,
    y: gy,
    item: removed,
    spawnTime: Date.now()
  });

  sound.playPickup();
  addPlayerNotification(player, `Выброшено: ${removed.nameRu}`, 'info');
  return true;
}

export function pickupGroundItem(
  player: Player,
  world: GameWorld,
  groundItem: GroundItem
): boolean {
  if (!world.groundItems) return false;
  const idx = world.groundItems.findIndex(gi => gi.id === groundItem.id);
  if (idx === -1) return false;

  const added = addItemToPlayer(player, groundItem.item);
  if (added) {
    world.groundItems.splice(idx, 1);
    triggerPlayerActionAnim(player, 'pickup', 0.65, groundItem.item.itemId);
    sound.playPickup();
    return true;
  }
  return false;
}

export function seedInitialGroundItems(world: GameWorld) {
  if (!world.groundItems || world.groundItems.length === 0) {
    world.groundItems = [
      {
        id: 'ground_seed_1',
        x: 4420,
        y: 2790,
        item: createItem('drinking_water', 1),
        spawnTime: Date.now()
      },
      {
        id: 'ground_seed_2',
        x: 4450,
        y: 2820,
        item: createItem('apple', 1),
        spawnTime: Date.now()
      },
      {
        id: 'ground_seed_3',
        x: 4380,
        y: 2830,
        item: createItem('energy_drink', 1),
        spawnTime: Date.now()
      },
      {
        id: 'ground_seed_5',
        x: 2770,
        y: 2760,
        item: createItem('bandage', 1),
        spawnTime: Date.now()
      },
      {
        id: 'ground_seed_6',
        x: 5220,
        y: 4410,
        item: createItem('repair_kit', 1),
        spawnTime: Date.now()
      }
    ];
  }
}

export function addPlayerNotification(
  player: Player | null | undefined,
  text: string,
  type: 'heal'| 'food'| 'drink'| 'energy'| 'sleep'| 'warning'| 'pickup'| 'info'= 'info') {
  if (!player || !text) return;
  if (!player.notifications) player.notifications = [];

  const colorMap: Record<string, string> = {
    warning: '#ef4444',
    heal: '#22c55e',
    food: '#f59e0b',
    drink: '#38bdf8',
    pickup: '#a855f7',
    info: '#38bdf8'};

  player.notifications.push({
    id: `notif_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    text,
    color: colorMap[type] || '#e2e8f0',
    timer: 3.2
  });

  if (player.notifications.length > 7) {
    player.notifications.shift();
  }
}

export function isPlayerNearTrashBin(player: Player, world: GameWorld): boolean {
  if (!world.props) return false;
  for (const prop of world.props) {
    if (prop.type === 'trash_can'|| prop.type === 'dumpster') {
      const dist = Math.hypot(player.x - prop.x, player.y - prop.y);
      if (dist < 50) {
        return true;
      }
    }
  }
  return false;
}

export function isPlayerNearEcoVending(player: Player, world: GameWorld): boolean {
  if (!world.props) return false;
  for (const prop of world.props) {
    if (prop.type === 'dumpster') {
      const dist = Math.hypot(player.x - prop.x, player.y - prop.y);
      if (dist < 55) {
        return true;
      }
    }
  }
  return false;
}

export function pickupNearbyLitter(player: Player, world: GameWorld): boolean {
  if (!world.litter || world.litter.length === 0) return false;

  let closestIdx = -1;
  let minDist = 45;
  for (let i = 0; i < world.litter.length; i++) {
    const lit = world.litter[i];
    if (lit.type === 'leaf' || lit.isAirborne || (lit.altitude || 0) > 1.5) continue;
    const dist = Math.hypot(player.x - lit.x, player.y - lit.y);
    if (dist < minDist) {
      minDist = dist;
      closestIdx = i;
    }
  }

  if (closestIdx !== -1) {
    world.litter.splice(closestIdx, 1);
    const trashItem = createItem('litter_trash', 1);
    const added = addItemToPlayer(player, trashItem);
    if (added) {
      triggerPlayerActionAnim(player, 'pickup', 0.65, 'litter_trash');
      sound.playPickup();
      addPlayerNotification(player, 'Подобран уличный мусор (Вторсырье)', 'pickup');
      return true;
    }
  }
  return false;
}

export function disposeTrashInBin(player: Player, world: GameWorld, targetItemIdx?: number): boolean {
  if (!isPlayerNearTrashBin(player, world)) {
    addPlayerNotification(player, 'Подойдите ближе к урне или мусорному контейнеру!', 'warning');
    return false;
  }

  const isEco = isPlayerNearEcoVending(player, world);

  if (!player.inventory || player.inventory.length === 0) {
    addPlayerNotification(player, 'В инвентаре нет предметов для утилизации', 'info');
    return false;
  }

  // If specific item index provided
  if (targetItemIdx !== undefined && targetItemIdx >= 0 && targetItemIdx < player.inventory.length) {
    const item = player.inventory[targetItemIdx];
    if (!item) return false;
    const count = item.count;
    const isLitter = item.itemId === 'litter_trash';
    const cashReward = (isEco && isLitter) ? count * 5 : 0;

    removeItemFromPlayer(player, targetItemIdx, count);

    if (cashReward > 0) {
      const cashItem = createItem('cash', cashReward);
      addItemToPlayer(player, cashItem);
      sound.playPickup();
      addPlayerNotification(player, `Тара сдана в эко-фантомат! Возврат: +$${cashReward}`, 'heal');
    } else {
      sound.playUseItem();
      addPlayerNotification(player, 'Предмет выброшен в урну', 'info');
    }
    return true;
  }

  // Otherwise dispose all litter_trash automatically
  let totalReward = 0;
  let discardedCount = 0;
  for (let i = player.inventory.length - 1; i >= 0; i--) {
    const item = player.inventory[i];
    if (item && item.itemId === 'litter_trash') {
      const count = item.count;
      removeItemFromPlayer(player, i, count);
      if (isEco) {
        totalReward += count * 5;
      } else {
        discardedCount += count;
      }
    }
  }

  if (totalReward > 0) {
    const cashItem = createItem('cash', totalReward);
    addItemToPlayer(player, cashItem);
    sound.playPickup();
    addPlayerNotification(player, `Вторсырье сдано в эко-фантомат! Возврат: +$${totalReward}`, 'heal');
    return true;
  } else if (discardedCount > 0) {
    sound.playUseItem();
    addPlayerNotification(player, `Мусор (${discardedCount} шт.) выброшен в урну`, 'info');
    return true;
  } else {
    addPlayerNotification(player, 'В инвентаре нет предметов для утилизации', 'info');
    return false;
  }
}



export function equipClothing(player: Player, inventoryIndex: number, world?: GameWorld): { success: boolean; message: string } {
  const item = player.inventory[inventoryIndex];
  if (!item || !item.clothingStats) return { success: false, message: 'Это не одежда' };
  
  const stats = item.clothingStats;
  player.equippedClothing = player.equippedClothing || {};
  player.equippedClothing[stats.slot] = player.equippedClothing[stats.slot] || {};
  
  // If there is already something in this layer, unequip it first
  if (player.equippedClothing[stats.slot]![stats.layer]) {
    unequipClothing(player, stats.slot, stats.layer, world);
  }
  
  // Remove item from inventory slot
  player.inventory[inventoryIndex] = null as any;
  player.equippedClothing[stats.slot]![stats.layer] = item;

  // Transfer item wetness to player body state
  const itemWetness = item.wetness ?? stats.wetness ?? 0;
  if (player.bodyState) {
    player.bodyState.wetness = Math.max(player.bodyState.wetness || 0, itemWetness);
  }

  // If this item had stored contents (e.g. backpack was unequipped with items inside), unpack them into inventory!
  if (item.contents && item.contents.length > 0) {
    const contentsToUnpack = [...item.contents];
    item.contents = [];
    for (const contItem of contentsToUnpack) {
      addItemToPlayer(player, contItem, { preferPockets: true, skipHands: true });
    }
  }

  // Update dynamic max slots
  const totalSlots = getPlayerTotalSlots(player);
  player.maxInventorySlots = totalSlots;

  const wetNotice = itemWetness > 35 ? ' (мокрая ткань холодит тело)' : itemWetness > 10 ? ' (влажная)' : '';
  return { success: true, message: `Надето: ${item.nameRu}${wetNotice}` };
}

export function unequipClothing(
  player: Player, 
  slot: import('./types').ClothingSlot, 
  layer: import('./types').ClothingLayer,
  world?: GameWorld
): { success: boolean; message: string } {
  if (!player.equippedClothing || !player.equippedClothing[slot] || !player.equippedClothing[slot]![layer]) {
    return { success: false, message: 'Предмет не надет' };
  }
  
  const item = player.equippedClothing[slot]![layer]!;
  
  // PRESERVE WETNESS: Clothing retains its soaked wetness when stripped off as an item!
  const currentBodyWetness = player.bodyState?.wetness ?? 0;
  const retainedWetness = item.wetness !== undefined ? Math.max(item.wetness, currentBodyWetness) : currentBodyWetness;
  item.wetness = Math.round(retainedWetness * 10) / 10;
  if (item.clothingStats) {
    item.clothingStats.wetness = item.wetness;
  }

  // Find compartment corresponding to this clothing before removing
  const beforeCompartments = getPlayerCompartments(player);
  const targetComp = beforeCompartments.find(c => {
    if (slot === 'back' && c.id === 'back') return true;
    if (slot === 'torso' && c.id === 'torso') return true;
    if (slot === 'legs' && c.id === 'legs') return true;
    return false;
  });

  // Remove from equipped
  delete player.equippedClothing[slot]![layer];

  // If this item provided storage slots (backpack, jacket pockets, pants pockets), pack items from those slots into item.contents
  if (targetComp) {
    item.contents = item.contents || [];
    for (let i = targetComp.startIndex; i < targetComp.startIndex + targetComp.slotCount; i++) {
      const slotItem = player.inventory[i];
      if (slotItem) {
        item.contents.push(slotItem);
        player.inventory[i] = null as any;
      }
    }
  }

  // Recalculate max slots
  const newTotalSlots = getPlayerTotalSlots(player);
  player.maxInventorySlots = newTotalSlots;

  // Clean up any items past new total slots
  if (player.inventory.length > newTotalSlots) {
    for (let i = newTotalSlots; i < player.inventory.length; i++) {
      const extraItem = player.inventory[i];
      if (extraItem) {
        item.contents = item.contents || [];
        item.contents.push(extraItem);
        player.inventory[i] = null as any;
      }
    }
    player.inventory.length = newTotalSlots;
  }

  // PHYSICAL REALISM: WHEN TAKING OFF CLOTHING, IT GOES TO HANDS FIRST!
  const activeHand = player.activeHand || 'right';
  const otherHand = activeHand === 'left' ? 'right' : 'left';
  let placed = false;

  // 1. Try active hand
  if ((activeHand === 'left' && !player.leftHandItem) || (activeHand === 'right' && !player.rightHandItem)) {
    if (activeHand === 'left') player.leftHandItem = item;
    else player.rightHandItem = item;
    placed = true;
    addPlayerNotification(player, `Снято в ${activeHand === 'left' ? 'левую' : 'правую'} руку: ${item.nameRu}`, 'pickup');
  } 
  // 2. Try other hand
  else if ((otherHand === 'left' && !player.leftHandItem) || (otherHand === 'right' && !player.rightHandItem)) {
    if (otherHand === 'left') player.leftHandItem = item;
    else player.rightHandItem = item;
    placed = true;
    addPlayerNotification(player, `Снято в ${otherHand === 'left' ? 'левую' : 'правую'} руку: ${item.nameRu}`, 'pickup');
  } 
  // 3. Fallback to free inventory slots if hands are full
  else {
    for (let i = 0; i < newTotalSlots; i++) {
      if (!player.inventory[i]) {
        const check = canItemFitInCompartment(player, i, item);
        if (check.fits) {
          player.inventory[i] = item;
          placed = true;
          addPlayerNotification(player, `Снято в карман/отсек: ${item.nameRu}`, 'pickup');
          break;
        }
      }
    }
  }

  // 4. Ground fallback if both hands and pockets are full
  if (!placed) {
    if (world) {
      if (!world.groundItems) world.groundItems = [];
      world.groundItems.push({
        id: `ground_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        x: player.x + (Math.random() * 20 - 10),
        y: player.y + (Math.random() * 20 - 10),
        item,
        spawnTime: Date.now()
      });
      addPlayerNotification(player, `Обе руки и карманы заняты! ${item.nameRu} упал на землю`, 'warning');
    }
  }

  const packedCount = item.contents?.length || 0;
  const wetLabel = (item.wetness || 0) > 40 ? ' [насквозь мокрая]' : (item.wetness || 0) > 10 ? ' [влажная]' : '';
  const msg = packedCount > 0 
    ? `${item.nameRu}${wetLabel} снят (содержимое [${packedCount}] внутри)`
    : `${item.nameRu}${wetLabel} снят`;

  return { success: true, message: msg };
}

