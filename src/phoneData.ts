/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import {
  PhoneSpecs,
  PhoneAttributes,
  PhoneChassisStyle,
  HardwareComponentKind,
  HardwareComponentAttributes,
  HardwareMaterialPart,
  HardwareComponentMetrics,
  InstalledHardwareComponent,
  InventoryItem,
  PhoneRuntimeState,
  RgbColor
} from './types';

export function hexToRgb(hex: string): RgbColor {
  const clean = (hex || '#1e2022').replace('#', '').trim();
  const full = clean.length === 3
    ? clean.split('').map(c => c + c).join('')
    : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return { r: 30, g: 32, b: 34 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255
  };
}

export function formatRgbString(rgb?: RgbColor | null): string {
  if (!rgb) return 'RGB(30, 32, 34)';
  return `RGB(${Math.round(rgb.r)}, ${Math.round(rgb.g)}, ${Math.round(rgb.b)})`;
}

// =========================================================================
// UNIFIED HARDWARE COMPONENT CATALOG DEFAULTS (1 base item per component type)
// =========================================================================
export const HARDWARE_COMPONENT_KINDS: HardwareComponentKind[] = [
  'hw_display',
  'hw_cpu',
  'hw_ram',
  'hw_ssd',
  'hw_hdd',
  'hw_battery',
  'hw_motherboard',
  'hw_camera',
  'hw_modem',
  'hw_speaker',
  'hw_charging_port'
];

export interface PhoneSlotDefinition {
  slot: string;
  slotNameRu: string;
  allowedKinds: HardwareComponentKind[];
  requiredForBoot?: boolean;
}

export const PHONE_COMPONENT_SLOTS: PhoneSlotDefinition[] = [
  { slot: 'display', slotNameRu: 'Дисплей', allowedKinds: ['hw_display'], requiredForBoot: true },
  { slot: 'cpu', slotNameRu: 'Процессор (CPU/SoC)', allowedKinds: ['hw_cpu'], requiredForBoot: true },
  { slot: 'ram', slotNameRu: 'Оперативная память (RAM)', allowedKinds: ['hw_ram'], requiredForBoot: true },
  { slot: 'storage', slotNameRu: 'Накопитель (SSD/Flash)', allowedKinds: ['hw_ssd', 'hw_hdd'], requiredForBoot: true },
  { slot: 'battery', slotNameRu: 'Аккумулятор', allowedKinds: ['hw_battery'], requiredForBoot: true },
  { slot: 'motherboard', slotNameRu: 'Системная плата', allowedKinds: ['hw_motherboard'], requiredForBoot: true },
  { slot: 'camera', slotNameRu: 'Модуль камеры', allowedKinds: ['hw_camera'] },
  { slot: 'modem', slotNameRu: 'Модем / Радиомодуль', allowedKinds: ['hw_modem'] },
  { slot: 'speaker', slotNameRu: 'Динамик / Вибромотор', allowedKinds: ['hw_speaker'] },
  { slot: 'charging_port', slotNameRu: 'Разъём питания', allowedKinds: ['hw_charging_port'] }
];

export function getPhoneSlotForKind(kind: HardwareComponentKind): PhoneSlotDefinition | undefined {
  return PHONE_COMPONENT_SLOTS.find((s) => s.allowedKinds.includes(kind));
}

export function scaleMaterialsToWeight(
  parts: Array<{ nameRu: string; percent: number }>,
  weightGrams: number
): HardwareMaterialPart[] {
  const safeWeight = Math.max(0.1, Number(weightGrams) || 1);
  const totalPct = parts.reduce((acc, p) => acc + Math.max(0, p.percent), 0) || 100;
  let usedGrams = 0;
  return parts.map((p, idx) => {
    const pct = Math.round((Math.max(0, p.percent) / totalPct) * 1000) / 10;
    if (idx === parts.length - 1) {
      const rem = Math.max(0, Math.round((safeWeight - usedGrams) * 10) / 10);
      return { nameRu: p.nameRu, percent: pct, grams: rem };
    }
    const g = Math.round((safeWeight * pct) / 10) / 10;
    usedGrams += g;
    return { nameRu: p.nameRu, percent: pct, grams: g };
  });
}

function getDefaultMaterialTemplate(kind: HardwareComponentKind): Array<{ nameRu: string; percent: number }> {
  switch (kind) {
    case 'hw_display':
      return [
        { nameRu: 'Закалённое стекло / OLED-панель', percent: 58 },
        { nameRu: 'Полиимидная подложка и поляризатор', percent: 24 },
        { nameRu: 'Медный шлейф FPC и припой', percent: 18 }
      ];
    case 'hw_cpu':
      return [
        { nameRu: 'Кремниевый кристалл (SoC/CPU)', percent: 32 },
        { nameRu: 'Органическая подложка и текстолит', percent: 48 },
        { nameRu: 'Медные и позолоченные контакты BGA', percent: 20 }
      ];
    case 'hw_ram':
      return [
        { nameRu: 'Кремниевые кристаллы DRAM', percent: 28 },
        { nameRu: 'Эпоксидный компаунд', percent: 54 },
        { nameRu: 'Контактные шары припоя', percent: 18 }
      ];
    case 'hw_ssd':
      return [
        { nameRu: 'Кристаллы 3D NAND и контроллер', percent: 34 },
        { nameRu: 'Стеклотекстолит FR-4', percent: 42 },
        { nameRu: 'Медная термофольга и контакты', percent: 24 }
      ];
    case 'hw_hdd':
      return [
        { nameRu: 'Литой алюминиевый гермоблок', percent: 48 },
        { nameRu: 'Стальная крышка и шпиндель', percent: 24 },
        { nameRu: 'Магнитные пластины и головки', percent: 16 },
        { nameRu: 'Плата контроллера FR-4 и медь', percent: 12 }
      ];
    case 'hw_battery':
      return [
        { nameRu: 'Литий-полимерная ячейка (катод/анод/электролит)', percent: 76 },
        { nameRu: 'Алюминиево-ламинатная оболочка', percent: 14 },
        { nameRu: 'Плата защиты BMS и медный шлейф', percent: 10 }
      ];
    case 'hw_motherboard':
      return [
        { nameRu: 'Многослойный стеклотекстолит FR-4', percent: 46 },
        { nameRu: 'Медная металлизация и дорожки', percent: 26 },
        { nameRu: 'Экраны из нержавеющей стали и припой', percent: 18 },
        { nameRu: 'SMD-контроллеры, PMIC и датчики', percent: 10 }
      ];
    case 'hw_camera':
      return [
        { nameRu: 'Алюминиевая рама и магнитный подвес OIS', percent: 42 },
        { nameRu: 'Оптическое/сапфировое стекло линз', percent: 32 },
        { nameRu: 'CMOS-сенсоры и медный шлейф MIPI', percent: 26 }
      ];
    case 'hw_modem':
      return [
        { nameRu: 'Кремниевый RF-трансивер', percent: 30 },
        { nameRu: 'Керамические фильтры и текстолит', percent: 42 },
        { nameRu: 'Стальной EMI-экран и припой', percent: 28 }
      ];
    case 'hw_speaker':
      return [
        { nameRu: 'Поликарбонатная акустическая камера', percent: 44 },
        { nameRu: 'Неодимовый магнит N52', percent: 34 },
        { nameRu: 'Медная звуковая катушка и мембрана', percent: 22 }
      ];
    case 'hw_charging_port':
      return [
        { nameRu: 'Никелированный стальной кожух', percent: 40 },
        { nameRu: 'Медные контакты с позолотой', percent: 32 },
        { nameRu: 'Силиконовый уплотнитель и шлейф FPC', percent: 28 }
      ];
  }
}

export function formatStorageCapacityRu(gb: number): string {
  if (gb >= 1024) return `${Number((gb / 1024).toFixed(gb % 1024 === 0 ? 0 : 1))} ТБ`;
  if (gb >= 1) return `${Math.round(gb * 10) / 10} ГБ`;
  return `${Math.round(gb * 1024)} МБ`;
}

export function parseNumberSafe(v: unknown, fallback: number): number {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const m = v.replace(',', '.').match(/[\d.]+/);
    if (m) {
      const n = parseFloat(m[0]);
      if (Number.isFinite(n)) return n;
    }
  }
  return fallback;
}

export function inferMetricsFromSpecs(
  kind: HardwareComponentKind,
  specs: Record<string, string | number> | undefined
): HardwareComponentMetrics {
  const s = specs || {};
  const m: HardwareComponentMetrics = {};
  if (kind === 'hw_cpu') {
    if (s['Ядра'] !== undefined) m.cores = Math.round(parseNumberSafe(s['Ядра'], 6));
    if (s['Частота'] !== undefined) m.frequencyGhz = parseNumberSafe(s['Частота'], 3.0);
    if (s['Техпроцесс'] !== undefined) m.processNm = Math.round(parseNumberSafe(s['Техпроцесс'], 4));
    if (s['TDP'] !== undefined) m.tdpWatts = parseNumberSafe(s['TDP'], 6);
  } else if (kind === 'hw_ram') {
    const raw = String(s['Объём'] ?? '');
    if (raw) m.capacityGb = raw.includes('МБ') ? Number((parseNumberSafe(raw, 64) / 1024).toFixed(3)) : parseNumberSafe(raw, 8);
    if (s['Тип памяти'] || s['Стандарт']) m.memoryType = String(s['Тип памяти'] || s['Стандарт']);
    if (s['Частота'] !== undefined) m.speedMhz = Math.round(parseNumberSafe(s['Частота'], 6400));
  } else if (kind === 'hw_ssd' || kind === 'hw_hdd') {
    const raw = String(s['Объём'] ?? '');
    if (raw) {
      m.capacityGb = raw.includes('ТБ')
        ? Math.round(parseNumberSafe(raw, 1) * 1024)
        : raw.includes('МБ')
        ? Number((parseNumberSafe(raw, 128) / 1024).toFixed(3))
        : parseNumberSafe(raw, 256);
    }
    if (s['Интерфейс'] || s['Тип памяти'] || s['Тип']) m.memoryType = String(s['Интерфейс'] || s['Тип памяти'] || s['Тип']);
    if (s['Чтение'] !== undefined) m.readSpeedMbps = Math.round(parseNumberSafe(s['Чтение'], 3500));
    if (s['Запись'] !== undefined) m.writeSpeedMbps = Math.round(parseNumberSafe(s['Запись'], 2400));
    if (s['Скорость'] !== undefined && kind === 'hw_hdd') m.readSpeedMbps = Math.round(parseNumberSafe(s['Скорость'], 160));
    if (s['Шпиндель'] !== undefined) m.rpm = Math.round(parseNumberSafe(s['Шпиндель'], 7200));
    if (s['Ресурс'] !== undefined) m.tbw = Math.round(parseNumberSafe(s['Ресурс'], 300));
  } else if (kind === 'hw_battery') {
    if (s['Ёмкость'] !== undefined) m.capacityMah = Math.round(parseNumberSafe(s['Ёмкость'], 4500));
    if (s['Энергия'] !== undefined) m.energyWh = parseNumberSafe(s['Энергия'], 17);
    if (s['Напряжение'] !== undefined) m.voltageV = parseNumberSafe(s['Напряжение'], 3.85);
    const chg = s['Мощность зарядки'] ?? s['Зарядка'];
    if (chg !== undefined) m.maxChargeWatts = Math.round(parseNumberSafe(chg, 30));
    if (s['Химия']) m.chemistry = String(s['Химия']);
    m.healthPct = 100;
  } else if (kind === 'hw_display') {
    if (s['Диагональ'] !== undefined) m.diagonalInches = parseNumberSafe(s['Диагональ'], 6.7);
    if (s['Тип панели'] || s['Матрица']) m.panelType = String(s['Тип панели'] || s['Матрица']);
    if (s['Частота'] !== undefined) m.refreshRateHz = Math.round(parseNumberSafe(s['Частота'], 120));
    if (s['Яркость'] !== undefined) m.brightnessNits = Math.round(parseNumberSafe(s['Яркость'], 1500));
    if (s['Разрешение']) {
      const rm = String(s['Разрешение']).match(/(\d+)\s*[×xX]\s*(\d+)/);
      if (rm) {
        m.resolutionW = parseInt(rm[1], 10);
        m.resolutionH = parseInt(rm[2], 10);
      }
    }
  } else if (kind === 'hw_motherboard') {
    const layers = s['Слои PCB'] ?? s['Слои'];
    if (layers !== undefined) m.pcbLayers = Math.round(parseNumberSafe(layers, 10));
    const osRaw = String(s['ОС'] ?? '');
    if (osRaw) {
      const parts = osRaw.trim().split(/\s+/);
      if (parts.length >= 2) {
        m.osVersion = parts.pop();
        m.osName = parts.join(' ');
      } else {
        m.osName = osRaw;
      }
    }
  } else if (kind === 'hw_camera') {
    const mp = s['Основной сенсор'] ?? s['Основная'];
    if (mp !== undefined) m.mainMegapixels = Math.round(parseNumberSafe(mp, 48));
    if (s['Телеобъектив'] && String(s['Телеобъектив']).includes('x')) {
      const zm = String(s['Телеобъектив']).match(/(\d+)\s*x/i);
      if (zm) m.opticalZoomX = parseInt(zm[1], 10);
    }
    if (s['Конфигурация']) {
      const cfg = String(s['Конфигурация']);
      const zm = cfg.match(/(\d+)\s*x/i);
      if (zm) m.opticalZoomX = parseInt(zm[1], 10);
      if (/OIS/i.test(cfg)) m.hasOis = true;
    }
  } else if (kind === 'hw_modem') {
    const netRaw = String(s['Сеть'] ?? s['Сотовая сеть'] ?? '');
    if (/5G/i.test(netRaw)) m.networkType = '5G';
    else if (/LTE/i.test(netRaw)) m.networkType = 'LTE';
    else if (/4G|GSM/i.test(netRaw)) m.networkType = '4G';
    if (s['Wi-Fi']) m.wifiStandard = String(s['Wi-Fi']);
    if (s['Bluetooth']) m.bluetoothVersion = String(s['Bluetooth']);
  } else if (kind === 'hw_speaker') {
    if (s['Мощность'] !== undefined) m.powerWatts = parseNumberSafe(s['Мощность'], 1.8);
    if (s['Сопротивление'] !== undefined) m.impedanceOhms = Math.round(parseNumberSafe(s['Сопротивление'], 8));
    if (s['Вибромотор']) m.hapticType = String(s['Вибромотор']);
  } else if (kind === 'hw_charging_port') {
    const pt = s['Разъём'] ?? s['Порт'];
    if (pt) m.portType = String(pt);
    const pw = s['Макс. мощность'] ?? s['Питание'];
    if (pw !== undefined) m.maxChargeWatts = Math.round(parseNumberSafe(pw, 35));
    if (s['Скорость'] !== undefined) m.dataSpeedGbps = parseNumberSafe(s['Скорость'], 10);
  }
  return m;
}

export function syncHardwareComponentAttributes(
  attrs: HardwareComponentAttributes
): HardwareComponentAttributes {
  const def = DEFAULT_HARDWARE_COMPONENTS[attrs.kind];
  const mergedMetrics: HardwareComponentMetrics = {
    ...(def?.metrics || {}),
    ...inferMetricsFromSpecs(attrs.kind, attrs.specs),
    ...(attrs.metrics || {})
  };
  attrs.metrics = mergedMetrics;
  if (attrs.conditionPct === undefined || !Number.isFinite(attrs.conditionPct)) {
    attrs.conditionPct = def?.conditionPct ?? 100;
  } else {
    attrs.conditionPct = Math.max(0, Math.min(100, Math.round(attrs.conditionPct)));
  }
  if (attrs.pinCount === undefined && def?.pinCount !== undefined) {
    attrs.pinCount = def.pinCount;
  }
  if (attrs.powerDrawWatts === undefined && def?.powerDrawWatts !== undefined) {
    attrs.powerDrawWatts = def.powerDrawWatts;
  }

  const weight = Math.max(1, Number(attrs.weightGrams) || def?.weightGrams || 5);
  attrs.weightGrams = weight;
  const matTemplate = attrs.materials && attrs.materials.length > 0
    ? attrs.materials.map((p) => ({ nameRu: p.nameRu, percent: p.percent }))
    : getDefaultMaterialTemplate(attrs.kind);
  attrs.materials = scaleMaterialsToWeight(matTemplate, weight);

  // Keep human-readable specs & summary synchronized from structured metrics
  const specs: Record<string, string | number> = { ...(attrs.specs || {}) };
  if (attrs.kind === 'hw_cpu') {
    const cores = mergedMetrics.cores ?? 6;
    const freq = mergedMetrics.frequencyGhz ?? 3.0;
    const nm = mergedMetrics.processNm ?? 4;
    specs['Ядра'] = mergedMetrics.pCores && mergedMetrics.eCores
      ? `${cores} (${mergedMetrics.pCores}P + ${mergedMetrics.eCores}E)`
      : cores;
    if (mergedMetrics.threads) specs['Потоки'] = mergedMetrics.threads;
    specs['Частота'] = `${freq} ГГц`;
    specs['Техпроцесс'] = `${nm} нм`;
    if (mergedMetrics.tdpWatts !== undefined) {
      specs['TDP'] = `${mergedMetrics.tdpWatts} Вт`;
      attrs.powerDrawWatts = mergedMetrics.tdpWatts;
    }
    if (mergedMetrics.npuCores) {
      specs['Нейроблок'] = mergedMetrics.npuTops
        ? `${mergedMetrics.npuCores} ядер (${mergedMetrics.npuTops} TOPS)`
        : `${mergedMetrics.npuCores} ядер`;
    }
    if (mergedMetrics.cacheMb) specs['Кэш L3'] = `${mergedMetrics.cacheMb} МБ`;
    attrs.specsSummaryRu = `${cores} ядер · ${freq} ГГц · ${nm} нм${mergedMetrics.tdpWatts ? ` · TDP ${mergedMetrics.tdpWatts} Вт` : ''}`;
  } else if (attrs.kind === 'hw_ram') {
    const cap = mergedMetrics.capacityGb ?? 8;
    const capLabel = formatStorageCapacityRu(cap);
    const mType = mergedMetrics.memoryType || 'LPDDR5X';
    specs['Объём'] = capLabel;
    specs['Тип памяти'] = mType;
    if (mergedMetrics.speedMhz) specs['Частота'] = `${mergedMetrics.speedMhz} МТ/с`;
    if (mergedMetrics.channels) specs['Каналы'] = mergedMetrics.channels;
    if (mergedMetrics.voltageV) specs['Питание'] = `${mergedMetrics.voltageV} В`;
    attrs.specsSummaryRu = `${capLabel} · ${mType}${mergedMetrics.speedMhz ? ` · ${mergedMetrics.speedMhz} МТ/с` : ''}`;
  } else if (attrs.kind === 'hw_ssd') {
    const cap = mergedMetrics.capacityGb ?? 256;
    const capLabel = formatStorageCapacityRu(cap);
    const mType = mergedMetrics.memoryType || 'UFS 4.0';
    specs['Объём'] = capLabel;
    specs['Интерфейс'] = mType;
    if (mergedMetrics.readSpeedMbps) specs['Чтение'] = `${mergedMetrics.readSpeedMbps} МБ/с`;
    if (mergedMetrics.writeSpeedMbps) specs['Запись'] = `${mergedMetrics.writeSpeedMbps} МБ/с`;
    if (mergedMetrics.tbw) specs['Ресурс'] = `${mergedMetrics.tbw} TBW`;
    if (mergedMetrics.nandLayers) specs['Слои NAND'] = `${mergedMetrics.nandLayers} слоёв`;
    attrs.specsSummaryRu = `${capLabel} · ${mType}${mergedMetrics.readSpeedMbps ? ` · Чтение ${mergedMetrics.readSpeedMbps} МБ/с` : ''}`;
  } else if (attrs.kind === 'hw_hdd') {
    const cap = mergedMetrics.capacityGb ?? 1000;
    const capLabel = formatStorageCapacityRu(cap);
    specs['Объём'] = capLabel;
    if (mergedMetrics.rpm) specs['Шпиндель'] = `${mergedMetrics.rpm} об/мин`;
    if (mergedMetrics.cacheMb) specs['Буфер'] = `${mergedMetrics.cacheMb} МБ DRAM`;
    if (mergedMetrics.memoryType) specs['Интерфейс'] = mergedMetrics.memoryType;
    if (mergedMetrics.readSpeedMbps) specs['Скорость'] = `${mergedMetrics.readSpeedMbps} МБ/с`;
    if (mergedMetrics.platterCount) specs['Пластины'] = `${mergedMetrics.platterCount} шт.`;
    attrs.specsSummaryRu = `${capLabel}${mergedMetrics.rpm ? ` · ${mergedMetrics.rpm} об/мин` : ''}${mergedMetrics.cacheMb ? ` · Кэш ${mergedMetrics.cacheMb} МБ` : ''}`;
  } else if (attrs.kind === 'hw_battery') {
    const mah = Math.round(mergedMetrics.capacityMah ?? 4685);
    const v = mergedMetrics.voltageV ?? 3.85;
    const wh = mergedMetrics.energyWh ?? Number(((mah * v) / 1000).toFixed(1));
    mergedMetrics.energyWh = wh;
    const chg = mergedMetrics.maxChargeWatts ?? 35;
    const health = Math.max(0, Math.min(100, Math.round(mergedMetrics.healthPct ?? attrs.conditionPct ?? 100)));
    mergedMetrics.healthPct = health;
    attrs.conditionPct = health;
    specs['Ёмкость'] = `${mah} мА·ч`;
    specs['Энергия'] = `${wh} Вт·ч`;
    specs['Напряжение'] = `${v} В`;
    specs['Здоровье АКБ'] = `${health}%`;
    if (mergedMetrics.cycleCount !== undefined) specs['Циклы зарядки'] = mergedMetrics.cycleCount;
    if (mergedMetrics.cellCount) specs['Ячейки'] = `${mergedMetrics.cellCount} шт.`;
    if (mergedMetrics.chemistry) specs['Химия'] = mergedMetrics.chemistry;
    specs['Зарядка'] = `до ${chg} Вт (PD)`;
    attrs.specsSummaryRu = `${mah} мА·ч · ${wh} Вт·ч · ${v} В · до ${chg} Вт · Ресурс ${health}%`;
  } else if (attrs.kind === 'hw_display') {
    const diag = mergedMetrics.diagonalInches ?? 6.7;
    const hz = Math.round(mergedMetrics.refreshRateHz ?? 120);
    const pType = mergedMetrics.panelType || 'LTPO OLED';
    specs['Диагональ'] = `${diag}"`;
    specs['Матрица'] = pType;
    if (mergedMetrics.resolutionW && mergedMetrics.resolutionH) {
      specs['Разрешение'] = `${mergedMetrics.resolutionW} × ${mergedMetrics.resolutionH} px`;
    }
    specs['Частота'] = `${hz} Гц`;
    if (mergedMetrics.brightnessNits) specs['Яркость'] = `${mergedMetrics.brightnessNits} нит`;
    if (mergedMetrics.touchSamplingHz) specs['Опрос сенсора'] = `${mergedMetrics.touchSamplingHz} Гц`;
    if (mergedMetrics.colorDepthBits) specs['Цветность'] = `${mergedMetrics.colorDepthBits}-бит`;
    if (mergedMetrics.ppi) specs['Плотность'] = `${mergedMetrics.ppi} ppi`;
    attrs.specsSummaryRu = `${diag}" ${pType}${mergedMetrics.resolutionW && mergedMetrics.resolutionH ? ` · ${mergedMetrics.resolutionW}×${mergedMetrics.resolutionH}` : ''} · ${hz} Гц${mergedMetrics.brightnessNits ? ` · ${mergedMetrics.brightnessNits} нит` : ''}`;
  } else if (attrs.kind === 'hw_motherboard') {
    const layers = Math.round(mergedMetrics.pcbLayers ?? 12);
    specs['Слои PCB'] = `${layers} слоёв`;
    if (mergedMetrics.powerPhases) specs['Фазы питания'] = `${mergedMetrics.powerPhases} фаз`;
    if (mergedMetrics.ramSlots) specs['Слоты RAM'] = mergedMetrics.ramSlots;
    if (mergedMetrics.storageSlots) specs['Слоты дисков'] = mergedMetrics.storageSlots;
    if (mergedMetrics.osName) specs['ОС'] = mergedMetrics.osVersion ? `${mergedMetrics.osName} ${mergedMetrics.osVersion}` : mergedMetrics.osName;
    const sensors: string[] = [];
    if (mergedMetrics.hasGyro) sensors.push('гироскоп');
    if (mergedMetrics.hasBarometer) sensors.push('барометр');
    if (mergedMetrics.hasNfc) sensors.push('NFC');
    if (sensors.length > 0) specs['Датчики'] = sensors.join(', ');
    attrs.specsSummaryRu = `${layers} слоёв PCB${mergedMetrics.powerPhases ? ` · ${mergedMetrics.powerPhases} фаз` : ''}${sensors.length > 0 ? ` · ${sensors.join(', ')}` : ''}`;
  } else if (attrs.kind === 'hw_camera') {
    const mainMp = Math.round(mergedMetrics.mainMegapixels ?? 48);
    specs['Основной сенсор'] = `${mainMp} МП`;
    if (mergedMetrics.ultrawideMegapixels) specs['Широкоуг.'] = `${mergedMetrics.ultrawideMegapixels} МП`;
    if (mergedMetrics.telephotoMegapixels) specs['Телеобъектив'] = `${mergedMetrics.telephotoMegapixels} МП${mergedMetrics.opticalZoomX ? ` (${mergedMetrics.opticalZoomX}x)` : ''}`;
    if (mergedMetrics.opticalZoomX) specs['Опт. зум'] = `${mergedMetrics.opticalZoomX}x`;
    if (mergedMetrics.hasOis !== undefined) specs['Стабилизация'] = mergedMetrics.hasOis ? 'OIS' : 'Без OIS';
    if (mergedMetrics.videoMax) specs['Видео'] = mergedMetrics.videoMax;
    const parts = [`${mainMp} МП${mergedMetrics.hasOis ? ' OIS' : ''}`];
    if (mergedMetrics.ultrawideMegapixels) parts.push(`${mergedMetrics.ultrawideMegapixels} МП ширик`);
    if (mergedMetrics.telephotoMegapixels) parts.push(`${mergedMetrics.telephotoMegapixels} МП ${mergedMetrics.opticalZoomX ? `${mergedMetrics.opticalZoomX}x ` : ''}зум`);
    attrs.specsSummaryRu = parts.join(' + ');
  } else if (attrs.kind === 'hw_modem') {
    const net = mergedMetrics.networkType || '5G';
    specs['Сотовая сеть'] = net;
    if (mergedMetrics.wifiStandard) specs['Wi-Fi'] = mergedMetrics.wifiStandard;
    if (mergedMetrics.bluetoothVersion) specs['Bluetooth'] = mergedMetrics.bluetoothVersion;
    if (mergedMetrics.maxDownMbps) specs['Скорость DL'] = `${mergedMetrics.maxDownMbps} Мбит/с`;
    if (mergedMetrics.gnssCount) specs['Системы GNSS'] = `${mergedMetrics.gnssCount} шт.`;
    if (mergedMetrics.dualSim !== undefined) specs['Dual-SIM'] = mergedMetrics.dualSim ? 'Да' : 'Нет';
    if (mergedMetrics.satelliteSupport) specs['Спутник'] = 'Есть';
    attrs.specsSummaryRu = `${net}${mergedMetrics.wifiStandard ? ` · ${mergedMetrics.wifiStandard}` : ''}${mergedMetrics.bluetoothVersion ? ` · BT ${mergedMetrics.bluetoothVersion}` : ''}`;
  } else if (attrs.kind === 'hw_speaker') {
    const w = mergedMetrics.powerWatts ?? 1.8;
    const ch = mergedMetrics.speakerChannels ?? 2;
    specs['Мощность'] = `${w} Вт RMS`;
    specs['Каналы'] = ch === 2 ? 'Стерео (2)' : 'Моно (1)';
    if (mergedMetrics.impedanceOhms) specs['Сопротивление'] = `${mergedMetrics.impedanceOhms} Ом`;
    if (mergedMetrics.hapticType) specs['Вибромотор'] = mergedMetrics.hapticType;
    if (mergedMetrics.hasWaterMembrane !== undefined) specs['Мембрана'] = mergedMetrics.hasWaterMembrane ? 'Влагостойкая' : 'Обычная';
    attrs.specsSummaryRu = `${w} Вт · ${ch === 2 ? 'Стерео' : 'Моно'}${mergedMetrics.hapticType ? ` · ${mergedMetrics.hapticType}` : ''}`;
  } else if (attrs.kind === 'hw_charging_port') {
    const pt = mergedMetrics.portType || 'USB-C 3.2';
    const w = mergedMetrics.maxChargeWatts ?? 45;
    specs['Порт'] = pt;
    specs['Макс. мощность'] = `${w} Вт`;
    if (mergedMetrics.dataSpeedGbps !== undefined) specs['Скорость'] = `${mergedMetrics.dataSpeedGbps} Гбит/с`;
    if (mergedMetrics.pinCount) specs['Контакты'] = `${mergedMetrics.pinCount} pin`;
    if (mergedMetrics.ipSealed !== undefined) specs['Уплотнение'] = mergedMetrics.ipSealed ? 'Силиконовая манжета IP68' : 'Базовое';
    attrs.specsSummaryRu = `${pt}${mergedMetrics.dataSpeedGbps ? ` (${mergedMetrics.dataSpeedGbps} Гбит/с)` : ''} · до ${w} Вт`;
  }
  attrs.specs = specs;
  return attrs;
}

export const DEFAULT_HARDWARE_COMPONENTS: Record<HardwareComponentKind, HardwareComponentAttributes> = {
  hw_display: {
    kind: 'hw_display',
    nameRu: 'Дисплейный модуль LTPO OLED 6.7"',
    brand: 'Samsung Display',
    model: 'M14 LTPO-67-120',
    materialRu: 'Закалённое стекло Ceramic Shield, OLED-матрица на полиимидной подложке, медный шлейф FPC',
    connectorRu: 'Гибкий шлейф FPC MIPI DSI (40-pin B2B)',
    colorHex: '#0f172a',
    colorRgb: { r: 15, g: 23, b: 42 },
    colorNameRu: 'Глубокий чёрный антиблик',
    accentHex: '#d97706',
    dimensionsRu: '156.4 × 71.8 × 1.7 мм (6.7")',
    formFactorRu: 'Безрамочный модуль 6.7"',
    weightGrams: 42,
    volumeL: 0.02,
    conditionPct: 100,
    pinCount: 40,
    powerDrawWatts: 2.8,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_display'), 42),
    metrics: {
      diagonalInches: 6.7,
      panelType: 'LTPO OLED',
      resolutionW: 2796,
      resolutionH: 1290,
      refreshRateHz: 120,
      brightnessNits: 2000,
      touchSamplingHz: 240,
      colorDepthBits: 10,
      ppi: 460
    },
    specsSummaryRu: '6.7" LTPO OLED · 2796×1290 · 120 Гц · 2000 нит',
    specs: {
      'Диагональ': '6.7"',
      'Матрица': 'LTPO OLED',
      'Разрешение': '2796 × 1290 px',
      'Частота': '120 Гц',
      'Яркость': '2000 нит'
    },
    compatibilityRu: 'Флагманские смартфоны 6.7"'
  },
  hw_cpu: {
    kind: 'hw_cpu',
    nameRu: 'Мобильный процессор (SoC)',
    brand: 'Aura Silicon',
    model: 'Bionic A18 Pro',
    materialRu: 'Монокристаллический кремний (3 нм), многослойная органическая подложка, позолоченные контакты',
    connectorRu: 'Пайка BGA (FBGA-1532, PoP)',
    colorHex: '#1e293b',
    colorRgb: { r: 30, g: 41, b: 59 },
    colorNameRu: 'Графитовый кремний',
    accentHex: '#eab308',
    dimensionsRu: '11.4 × 10.8 × 1.1 мм',
    formFactorRu: 'Чип SoC FBGA-1532',
    weightGrams: 4,
    volumeL: 0.002,
    conditionPct: 100,
    pinCount: 1532,
    powerDrawWatts: 6.5,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_cpu'), 4),
    metrics: {
      cores: 6,
      pCores: 2,
      eCores: 4,
      threads: 6,
      frequencyGhz: 3.8,
      boostFrequencyGhz: 4.05,
      processNm: 3,
      cacheMb: 24,
      npuCores: 16,
      npuTops: 38,
      tdpWatts: 6.5
    },
    specsSummaryRu: '6 ядер · 3.8 ГГц · 3 нм · TDP 6.5 Вт',
    specs: {
      'Ядра': '6 (2P + 4E)',
      'Потоки': 6,
      'Частота': '3.8 ГГц',
      'Техпроцесс': '3 нм',
      'Нейроблок': '16 ядер (38 TOPS)',
      'TDP': '6.5 Вт'
    },
    compatibilityRu: 'Системные платы мобильных устройств'
  },
  hw_ram: {
    kind: 'hw_ram',
    nameRu: 'Модуль оперативной памяти LPDDR5X',
    brand: 'SK Hynix',
    model: 'H58G66BK8BX067 12GB',
    materialRu: 'Кремниевые кристаллы DRAM, эпоксидный компаунд, контактные шары припоя BGA',
    connectorRu: 'Пайка PoP BGA-496 (поверх SoC)',
    colorHex: '#18181b',
    colorRgb: { r: 24, g: 24, b: 27 },
    colorNameRu: 'Матовый чёрный компаунд',
    accentHex: '#38bdf8',
    dimensionsRu: '12.4 × 15.0 × 0.8 мм',
    formFactorRu: 'Чип PoP LPDDR5X',
    weightGrams: 2,
    volumeL: 0.001,
    conditionPct: 100,
    pinCount: 496,
    powerDrawWatts: 1.2,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_ram'), 2),
    metrics: {
      capacityGb: 12,
      memoryType: 'LPDDR5X',
      speedMhz: 8533,
      channels: 4,
      voltageV: 1.05
    },
    specsSummaryRu: '12 ГБ · LPDDR5X · 8533 МТ/с',
    specs: {
      'Объём': '12 ГБ',
      'Тип памяти': 'LPDDR5X',
      'Частота': '8533 МТ/с',
      'Каналы': 4,
      'Питание': '1.05 В'
    },
    compatibilityRu: 'Смартфоны и ультрабуки с шиной LPDDR5X'
  },
  hw_ssd: {
    kind: 'hw_ssd',
    nameRu: 'Твердотельный накопитель SSD / UFS 4.0',
    brand: 'Kioxia',
    model: 'BiCS6 UFS 4.0 512GB',
    materialRu: 'Стеклотекстолит FR-4, кристаллы 3D TLC NAND, контроллер, медная термофольга',
    connectorRu: 'Пайка BGA-153 (интерфейс UFS 4.0 / NVMe)',
    colorHex: '#14532d',
    colorRgb: { r: 20, g: 83, b: 45 },
    colorNameRu: 'Тёмно-изумрудный текстолит',
    accentHex: '#f59e0b',
    dimensionsRu: '11.5 × 13.0 × 1.0 мм',
    formFactorRu: 'Модуль BGA-153 (UFS 4.0)',
    weightGrams: 3,
    volumeL: 0.002,
    conditionPct: 100,
    pinCount: 153,
    powerDrawWatts: 1.8,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_ssd'), 3),
    metrics: {
      capacityGb: 512,
      memoryType: 'UFS 4.0',
      readSpeedMbps: 4200,
      writeSpeedMbps: 2800,
      tbw: 350,
      nandLayers: 162
    },
    specsSummaryRu: '512 ГБ · UFS 4.0 · Чтение 4200 МБ/с',
    specs: {
      'Объём': '512 ГБ',
      'Интерфейс': 'UFS 4.0',
      'Чтение': '4200 МБ/с',
      'Запись': '2800 МБ/с',
      'Ресурс': '350 TBW',
      'Слои NAND': '162 слоёв'
    },
    compatibilityRu: 'Смартфоны, планшеты и компактные ПК'
  },
  hw_hdd: {
    kind: 'hw_hdd',
    nameRu: 'Жёсткий диск 2.5" SATA',
    brand: 'Seagate',
    model: 'Barracuda ST1000LM049 1TB',
    materialRu: 'Литой алюминиевый гермоблок, магнитные стеклянные пластины, стальная крышка, плата контроллера FR-4',
    connectorRu: 'SATA III 6 Гбит/с (7-pin данные + 15-pin питание)',
    colorHex: '#475569',
    colorRgb: { r: 71, g: 85, b: 105 },
    colorNameRu: 'Сталистый алюминий и чёрный корпус',
    accentHex: '#22c55e',
    dimensionsRu: '100.3 × 69.8 × 7.0 мм (2.5")',
    formFactorRu: '2.5" SATA Slim (7 мм)',
    weightGrams: 95,
    volumeL: 0.05,
    conditionPct: 100,
    pinCount: 22,
    powerDrawWatts: 2.1,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_hdd'), 95),
    metrics: {
      capacityGb: 1024,
      memoryType: 'SATA III (6 Гбит/с)',
      rpm: 7200,
      cacheMb: 128,
      readSpeedMbps: 160,
      writeSpeedMbps: 150,
      platterCount: 2
    },
    specsSummaryRu: '1 ТБ · 7200 об/мин · Кэш 128 МБ',
    specs: {
      'Объём': '1 ТБ',
      'Шпиндель': '7200 об/мин',
      'Буфер': '128 МБ DRAM',
      'Интерфейс': 'SATA III (6 Гбит/с)',
      'Скорость': '160 МБ/с',
      'Пластины': '2 шт.'
    },
    compatibilityRu: 'Ноутбуки, настольные ПК, внешние боксы USB-SATA'
  },
  hw_battery: {
    kind: 'hw_battery',
    nameRu: 'Литий-полимерный аккумулятор',
    brand: 'ATL Power',
    model: 'A3106-LiPol 4685mAh',
    materialRu: 'Литий-полимерная ячейка, алюминиево-полимерный ламинат, плата защиты BMS, медный шлейф',
    connectorRu: 'Шлейф FPC с разъёмом B2B (4-pin, питание + NTC)',
    colorHex: '#1f2937',
    colorRgb: { r: 31, g: 41, b: 55 },
    colorNameRu: 'Графитовый чёрный пакет',
    accentHex: '#fbbf24',
    dimensionsRu: '84.0 × 56.0 × 4.6 мм',
    formFactorRu: 'Плоская ячейка Li-Pol (призматическая)',
    weightGrams: 64,
    volumeL: 0.022,
    conditionPct: 100,
    pinCount: 4,
    powerDrawWatts: 35,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_battery'), 64),
    metrics: {
      capacityMah: 4685,
      energyWh: 18.1,
      voltageV: 3.87,
      cellCount: 1,
      maxChargeWatts: 35,
      cycleCount: 0,
      healthPct: 100,
      chemistry: 'Li-Pol'
    },
    specsSummaryRu: '4685 мА·ч · 18.1 Вт·ч · 3.87 В · до 35 Вт · Ресурс 100%',
    specs: {
      'Ёмкость': '4685 мА·ч',
      'Энергия': '18.1 Вт·ч',
      'Напряжение': '3.87 В',
      'Здоровье АКБ': '100%',
      'Циклы зарядки': 0,
      'Ячейки': '1 шт.',
      'Химия': 'Li-Pol',
      'Зарядка': 'до 35 Вт (PD)'
    },
    compatibilityRu: 'Смартфоны и портативные гаджеты'
  },
  hw_motherboard: {
    kind: 'hw_motherboard',
    nameRu: 'Системная плата смартфона',
    brand: 'Foxconn HDI',
    model: 'LB-A18-12L Sandwich',
    materialRu: '12-слойный стеклотекстолит FR-4 HDI, медная металлизация, экраны из нержавеющей стали',
    connectorRu: 'Винтовой монтаж M1.2 + разъёмы B2B/FPC и коаксиальные I-PEX',
    colorHex: '#064e3b',
    colorRgb: { r: 6, g: 78, b: 59 },
    colorNameRu: 'Тёмно-зелёная паяльная маска',
    accentHex: '#eab308',
    dimensionsRu: '92.0 × 48.0 × 2.6 мм',
    formFactorRu: 'Двухэтажная HDI PCB',
    weightGrams: 24,
    volumeL: 0.012,
    conditionPct: 100,
    pinCount: 168,
    powerDrawWatts: 1.5,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_motherboard'), 24),
    metrics: {
      pcbLayers: 12,
      powerPhases: 6,
      ramSlots: 1,
      storageSlots: 1,
      hasNfc: true,
      hasGyro: true,
      hasBarometer: true,
      osName: 'AuraOS',
      osVersion: '18.2'
    },
    specsSummaryRu: '12 слоёв PCB · 6 фаз · гироскоп, барометр, NFC',
    specs: {
      'Слои PCB': '12 слоёв',
      'Фазы питания': '6 фаз',
      'Слоты RAM': 1,
      'Слоты дисков': 1,
      'ОС': 'AuraOS 18.2',
      'Датчики': 'гироскоп, барометр, NFC'
    },
    compatibilityRu: 'Шасси смартфонов соответствующей серии'
  },
  hw_camera: {
    kind: 'hw_camera',
    nameRu: 'Тройной оптический модуль камеры',
    brand: 'Sony Semiconductor',
    model: 'IMX903 Triple OIS Array',
    materialRu: 'Алюминиевая рама, сапфировые линзы, CMOS-сенсоры, магнитный стабилизатор OIS',
    connectorRu: 'Тройной гибкий шлейф FPC MIPI CSI-2 (34-pin)',
    colorHex: '#111827',
    colorRgb: { r: 17, g: 24, b: 39 },
    colorNameRu: 'Чёрный оптический анод',
    accentHex: '#0284c7',
    dimensionsRu: '31.2 × 30.0 × 6.8 мм',
    formFactorRu: 'Блок камер Triple OIS',
    weightGrams: 18,
    volumeL: 0.007,
    conditionPct: 100,
    pinCount: 34,
    powerDrawWatts: 2.2,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_camera'), 18),
    metrics: {
      mainMegapixels: 48,
      ultrawideMegapixels: 12,
      telephotoMegapixels: 12,
      opticalZoomX: 5,
      hasOis: true,
      videoMax: '4K 120 fps HDR'
    },
    specsSummaryRu: '48 МП OIS + 12 МП ширик + 12 МП 5x зум',
    specs: {
      'Основной сенсор': '48 МП',
      'Широкоуг.': '12 МП',
      'Телеобъектив': '12 МП (5x)',
      'Опт. зум': '5x',
      'Стабилизация': 'OIS',
      'Видео': '4K 120 fps HDR'
    },
    compatibilityRu: 'Смартфоны с интерфейсом MIPI CSI-2'
  },
  hw_modem: {
    kind: 'hw_modem',
    nameRu: '5G Модем и Wi-Fi/BT радиомодуль',
    brand: 'Qualcomm RF',
    model: 'Snapdragon X75 + FastConnect 7800',
    materialRu: 'Кремниевый RF-трансивер, керамические SAW-фильтры, стальной EMI-экран',
    connectorRu: 'Пайка BGA + 3 коаксиальных RF-разъёма MHF4',
    colorHex: '#334155',
    colorRgb: { r: 51, g: 65, b: 85 },
    colorNameRu: 'Матовый стальной экран',
    accentHex: '#38bdf8',
    dimensionsRu: '14.0 × 12.0 × 1.3 мм',
    formFactorRu: 'RF-модуль BGA + MHF4',
    weightGrams: 5,
    volumeL: 0.002,
    conditionPct: 100,
    pinCount: 196,
    powerDrawWatts: 1.9,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_modem'), 5),
    metrics: {
      networkType: '5G',
      wifiStandard: 'Wi-Fi 7 (802.11be)',
      bluetoothVersion: '5.4 LE Audio',
      dualSim: true,
      maxDownMbps: 10000,
      gnssCount: 4
    },
    specsSummaryRu: '5G · Wi-Fi 7 (802.11be) · BT 5.4 LE Audio',
    specs: {
      'Сотовая сеть': '5G',
      'Wi-Fi': 'Wi-Fi 7 (802.11be)',
      'Bluetooth': '5.4 LE Audio',
      'Скорость DL': '10000 Мбит/с',
      'Системы GNSS': '4 шт.',
      'Dual-SIM': 'Да'
    },
    compatibilityRu: 'Мобильные системные платы'
  },
  hw_speaker: {
    kind: 'hw_speaker',
    nameRu: 'Стереодинамик и линейный вибромотор',
    brand: 'AAC Technologies',
    model: 'SLS-1511 Stereo + X-Axis Haptic',
    materialRu: 'Поликарбонатная акустическая камера, неодимовый магнит N52, медная звуковая катушка',
    connectorRu: 'Пружинные контакты Pogo-pin / шлейф FPC 4-pin',
    colorHex: '#27272a',
    colorRgb: { r: 39, g: 39, b: 42 },
    colorNameRu: 'Антрацитовый полимер',
    accentHex: '#b45309',
    dimensionsRu: '28.0 × 14.0 × 3.8 мм',
    formFactorRu: 'Акустический блок Box',
    weightGrams: 9,
    volumeL: 0.003,
    conditionPct: 100,
    pinCount: 4,
    powerDrawWatts: 1.8,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_speaker'), 9),
    metrics: {
      powerWatts: 1.8,
      impedanceOhms: 8,
      speakerChannels: 2,
      hapticType: 'Линейный X-Axis 170 Гц',
      hasWaterMembrane: true
    },
    specsSummaryRu: '1.8 Вт · Стерео · Линейный X-Axis 170 Гц',
    specs: {
      'Мощность': '1.8 Вт RMS',
      'Каналы': 'Стерео (2)',
      'Сопротивление': '8 Ом',
      'Вибромотор': 'Линейный X-Axis 170 Гц',
      'Мембрана': 'Влагостойкая'
    },
    compatibilityRu: 'Смартфоны и портативная электроника'
  },
  hw_charging_port: {
    kind: 'hw_charging_port',
    nameRu: 'Плата разъёма USB Type-C и питания',
    brand: 'Amphenol Mobile',
    model: 'USBC-32G2-PD45 Flex',
    materialRu: 'Никелированный стальной кожух, медные контакты с позолотой, гибкий шлейф FPC',
    connectorRu: 'Разъём B2B (24-pin) к системной плате + внешний USB Type-C',
    colorHex: '#3f3f46',
    colorRgb: { r: 63, g: 63, b: 70 },
    colorNameRu: 'Никель и медный шлейф',
    accentHex: '#d97706',
    dimensionsRu: '36.0 × 16.0 × 3.2 мм',
    formFactorRu: 'Шлейф USB-C + микрофон',
    weightGrams: 6,
    volumeL: 0.002,
    conditionPct: 100,
    pinCount: 24,
    powerDrawWatts: 45,
    materials: scaleMaterialsToWeight(getDefaultMaterialTemplate('hw_charging_port'), 6),
    metrics: {
      portType: 'USB Type-C 3.2 Gen 2',
      maxChargeWatts: 45,
      dataSpeedGbps: 10,
      pinCount: 24,
      hasMicrophone: true,
      ipSealed: true
    },
    specsSummaryRu: 'USB Type-C 3.2 Gen 2 (10 Гбит/с) · до 45 Вт',
    specs: {
      'Порт': 'USB Type-C 3.2 Gen 2',
      'Скорость': '10 Гбит/с',
      'Макс. мощность': '45 Вт',
      'Контакты': '24 pin',
      'Уплотнение': 'Силиконовая манжета IP68'
    },
    compatibilityRu: 'Смартфоны и компактные устройства USB-C'
  }
};

export function getDefaultHardwareAttributes(kind: HardwareComponentKind): HardwareComponentAttributes {
  const def = DEFAULT_HARDWARE_COMPONENTS[kind] || DEFAULT_HARDWARE_COMPONENTS.hw_cpu;
  const copy: HardwareComponentAttributes = {
    ...def,
    colorRgb: { ...def.colorRgb },
    specs: { ...def.specs },
    materials: def.materials ? def.materials.map((m) => ({ ...m })) : undefined,
    metrics: def.metrics ? { ...def.metrics } : undefined
  };
  return syncHardwareComponentAttributes(copy);
}

// =========================================================================
// UNIFIED PHONE MODEL TEMPLATES (used to assemble PhoneAttributes + Components)
// =========================================================================
export interface PhoneModelColorPreset {
  legacyItemId: string;
  colorKey: string;
  colorNameRu: string;
  colorHex: string;
  accentHex: string;
  cameraPlateColor?: string;
  descriptionRu: string;
}

export interface PhoneModelTemplate {
  modelId: string;
  seriesName: string;
  modelName: string;
  brand: string;
  chassisStyle: PhoneChassisStyle;
  materialRu: string;
  formFactorRu: string;
  dimensionsRu: string;
  weightGrams: number;
  volumeL: number;
  ingressProtectionRu: string;
  cpuBrand: string;
  cpuModel: string;
  cpuFrequencyGhz: number;
  cpuCores: number;
  cpuProcessNm: number;
  ramBrand: string;
  ramType: string;
  ramGb: number;
  storageBrand: string;
  storageType: string;
  storageGb: number;
  batteryBrand: string;
  batteryCapacityMah: number;
  batteryChargingW: number;
  displayBrand: string;
  displayPanelType: string;
  displayResolution: string;
  displayRefreshHz: number;
  screenSizeInches: number;
  cameraBrand: string;
  cameraMegaPixels: number;
  cameraSpecs: string;
  modemModel: string;
  networkType: '5G' | 'LTE' | '4G' | 'No SIM';
  chargingPortType: string;
  osName: string;
  osVersion: string;
  basePrice: number;
  colors: PhoneModelColorPreset[];
}

export const PHONE_MODELS: Record<string, PhoneModelTemplate> = {
  aura_pro: {
    modelId: 'aura_pro',
    seriesName: 'Aura Pro 16',
    modelName: 'Aura Pro 16 Titanium',
    brand: 'Aura Tech',
    chassisStyle: 'aura',
    materialRu: 'Титан Grade 5 (рамка), закалённое матовое стекло Ceramic Shield',
    formFactorRu: 'Смартфон-моноблок',
    dimensionsRu: '160.2 × 76.7 × 8.2 мм',
    weightGrams: 221,
    volumeL: 0.18,
    ingressProtectionRu: 'IP68 (до 6 м)',
    cpuBrand: 'Aura Silicon',
    cpuModel: 'Bionic A18 Pro (6 ядер + 16-Core NPU)',
    cpuFrequencyGhz: 3.8,
    cpuCores: 6,
    cpuProcessNm: 3,
    ramBrand: 'SK Hynix',
    ramType: 'LPDDR5X',
    ramGb: 12,
    storageBrand: 'Kioxia',
    storageType: 'NVMe / UFS 4.0',
    storageGb: 512,
    batteryBrand: 'ATL Power',
    batteryCapacityMah: 4685,
    batteryChargingW: 35,
    displayBrand: 'Samsung Display',
    displayPanelType: 'LTPO OLED',
    displayResolution: '2796 × 1290',
    displayRefreshHz: 120,
    screenSizeInches: 6.7,
    cameraBrand: 'Sony Semiconductor',
    cameraMegaPixels: 48,
    cameraSpecs: '48 MP Fusion + 12 MP Ultra-Wide + 12 MP 5x Telephoto',
    modemModel: 'Qualcomm X75 5G + Wi-Fi 7',
    networkType: '5G',
    chargingPortType: 'USB-C 3.2 Gen 2 (10 Гбит/с)',
    osName: 'AuraOS',
    osVersion: '18.2',
    basePrice: 120000,
    colors: [
      {
        legacyItemId: 'phone_aura_pro_black',
        colorKey: 'black',
        colorNameRu: 'Титановый Чёрный',
        colorHex: '#1e2022',
        accentHex: '#64748b',
        cameraPlateColor: '#17181a',
        descriptionRu: 'Флагманский смартфон Aura Pro 16 в корпусе из черного аэрокосмического титана Grade 5.'
      },
      {
        legacyItemId: 'phone_aura_pro_gold',
        colorKey: 'gold',
        colorNameRu: 'Пустынный Титан',
        colorHex: '#c9b59c',
        accentHex: '#d4af37',
        cameraPlateColor: '#b9a388',
        descriptionRu: 'Флагманский смартфон Aura Pro 16 в утонченном золотисто-песочном титановом исполнении.'
      },
      {
        legacyItemId: 'phone_aura_pro_titanium',
        colorKey: 'titanium',
        colorNameRu: 'Натуральный Титан',
        colorHex: '#8e8d8a',
        accentHex: '#94a3b8',
        cameraPlateColor: '#807f7c',
        descriptionRu: 'Флагманский смартфон Aura Pro 16 в классическом матовом сером натуральном титане.'
      },
      {
        legacyItemId: 'phone_aura_pro_blue',
        colorKey: 'blue',
        colorNameRu: 'Глубокий Синий',
        colorHex: '#1e293b',
        accentHex: '#38bdf8',
        cameraPlateColor: '#172033',
        descriptionRu: 'Флагманский смартфон Aura Pro 16 в глубоком сапфировом синем цвете морских глубин.'
      }
    ]
  },
  quantum_ultra: {
    modelId: 'quantum_ultra',
    seriesName: 'Quantum Ultra S25',
    modelName: 'Quantum Ultra S25 AI Max',
    brand: 'Quantum Mobile',
    chassisStyle: 'quantum',
    materialRu: 'Шлифованный титан, сатинированное стекло Gorilla Armor с антибликом',
    formFactorRu: 'Флагманский моноблок со стилусом S-Pen',
    dimensionsRu: '162.8 × 77.6 × 8.2 мм',
    weightGrams: 232,
    volumeL: 0.19,
    ingressProtectionRu: 'IP68',
    cpuBrand: 'Qualcomm',
    cpuModel: 'Snapdragon 8 Elite 4.32 ГГц (8 ядер Oryon Extreme)',
    cpuFrequencyGhz: 4.32,
    cpuCores: 8,
    cpuProcessNm: 3,
    ramBrand: 'Samsung Semiconductor',
    ramType: 'LPDDR5X',
    ramGb: 16,
    storageBrand: 'Samsung Semiconductor',
    storageType: 'UFS 4.0',
    storageGb: 512,
    batteryBrand: 'SDI Energy',
    batteryCapacityMah: 5300,
    batteryChargingW: 45,
    displayBrand: 'Samsung Display',
    displayPanelType: 'Dynamic AMOLED 2X LTPO',
    displayResolution: '3120 × 1440',
    displayRefreshHz: 120,
    screenSizeInches: 6.8,
    cameraBrand: 'Samsung ISOCELL',
    cameraMegaPixels: 200,
    cameraSpecs: '200 MP Ultra-Vision OIS + 50 MP 10x Periscope + 12 MP Ultrawide',
    modemModel: 'Snapdragon X80 5G + Wi-Fi 7',
    networkType: '5G',
    chargingPortType: 'USB-C 3.2 Gen 1 (45 Вт PD)',
    osName: 'OneQuantum',
    osVersion: '7.1',
    basePrice: 115000,
    colors: [
      {
        legacyItemId: 'phone_quantum_black',
        colorKey: 'black',
        colorNameRu: 'Фантомный Графит',
        colorHex: '#18181b',
        accentHex: '#71717a',
        descriptionRu: 'Ультимативный флагман Quantum Ultra S25 с матовым сатинированным стеклом и антибликовым экраном.'
      },
      {
        legacyItemId: 'phone_quantum_silver',
        colorKey: 'silver',
        colorNameRu: 'Титановое Серебро',
        colorHex: '#cbd5e1',
        accentHex: '#0284c7',
        descriptionRu: 'Quantum Ultra S25 в сверкающем серебристом металле с полированными хромированными гранями.'
      },
      {
        legacyItemId: 'phone_quantum_emerald',
        colorKey: 'emerald',
        colorNameRu: 'Изумрудный Нефрит',
        colorHex: '#064e3b',
        accentHex: '#10b981',
        descriptionRu: 'Quantum Ultra S25 в богатом благородном темно-изумрудном оттенке с золотистой окантовкой линз.'
      },
      {
        legacyItemId: 'phone_quantum_violet',
        colorKey: 'violet',
        colorNameRu: 'Аметистовый Шёлк',
        colorHex: '#4c1d95',
        accentHex: '#a855f7',
        descriptionRu: 'Quantum Ultra S25 в переливающемся глубоком аметистовом цвете с шелковистой текстурой задней панели.'
      }
    ]
  },
  pixel_nova: {
    modelId: 'pixel_nova',
    seriesName: 'Pixel Nova 9',
    modelName: 'Pixel Nova 9 AI Pro',
    brand: 'Nova Lab',
    chassisStyle: 'pixel',
    materialRu: 'Переработанный алюминий, закалённое стекло Gorilla Glass Victus 2',
    formFactorRu: 'Камерофон-моноблок с горизонтальным визором',
    dimensionsRu: '152.8 × 72.0 × 8.5 мм',
    weightGrams: 198,
    volumeL: 0.17,
    ingressProtectionRu: 'IP68',
    cpuBrand: 'Nova Lab Silicon',
    cpuModel: 'Tensor G4 Neural Core 3.1 ГГц (AI Engine)',
    cpuFrequencyGhz: 3.1,
    cpuCores: 8,
    cpuProcessNm: 4,
    ramBrand: 'Micron',
    ramType: 'LPDDR5X',
    ramGb: 12,
    storageBrand: 'Micron',
    storageType: 'UFS 3.1',
    storageGb: 256,
    batteryBrand: 'Sunwoda',
    batteryCapacityMah: 4850,
    batteryChargingW: 30,
    displayBrand: 'BOE Display',
    displayPanelType: 'Actua OLED LTPO',
    displayResolution: '2856 × 1280',
    displayRefreshHz: 120,
    screenSizeInches: 6.4,
    cameraBrand: 'Sony / Samsung',
    cameraMegaPixels: 50,
    cameraSpecs: '50 MP Octa-PD + 48 MP Quad-PD Telephoto (HDR+ Pro)',
    modemModel: 'Exynos 5400 5G + Wi-Fi 7',
    networkType: '5G',
    chargingPortType: 'USB-C 3.2 (30 Вт PD)',
    osName: 'Nova Pure OS',
    osVersion: '15.0',
    basePrice: 89000,
    colors: [
      {
        legacyItemId: 'phone_pixel_obsidian',
        colorKey: 'obsidian',
        colorNameRu: 'Обсидиан',
        colorHex: '#27272a',
        accentHex: '#a1a1aa',
        cameraPlateColor: '#1f1f22',
        descriptionRu: 'AI-смартфон Pixel Nova 9 с матовой полированной планкой камеры и черным обсидиановым стеклом.'
      },
      {
        legacyItemId: 'phone_pixel_porcelain',
        colorKey: 'porcelain',
        colorNameRu: 'Фарфор',
        colorHex: '#f1f5f9',
        accentHex: '#cbd5e1',
        cameraPlateColor: '#e2e8f0',
        descriptionRu: 'Pixel Nova 9 в кристально чистом белом фарфоровом исполнении со светлым алюминиевым бампером.'
      },
      {
        legacyItemId: 'phone_pixel_hazel',
        colorKey: 'hazel',
        colorNameRu: 'Ореховый Шалфей',
        colorHex: '#3f4a3c',
        accentHex: '#84cc16',
        cameraPlateColor: '#343e32',
        descriptionRu: 'Pixel Nova 9 в природном оливково-шалфейном оттенке с бронзовой полированной полосой визора.'
      },
      {
        legacyItemId: 'phone_pixel_rose',
        colorKey: 'rose',
        colorNameRu: 'Розовый Кварц',
        colorHex: '#be7b82',
        accentHex: '#f43f5e',
        cameraPlateColor: '#ab6c73',
        descriptionRu: 'Pixel Nova 9 в нежном кварцево-розовом градиенте с шелковистым сатинированием.'
      }
    ]
  },
  cyber_mech: {
    modelId: 'cyber_mech',
    seriesName: 'CyberPhone Mech-X',
    modelName: 'CyberPhone Mech-X Gaming',
    brand: 'HyperMech',
    chassisStyle: 'cyber',
    materialRu: 'Авиационный алюминий, полупрозрачное стекло, медная испарительная камера',
    formFactorRu: 'Игровой моноблок с активным охлаждением и RGB-кольцом',
    dimensionsRu: '164.0 × 76.8 × 9.4 мм',
    weightGrams: 248,
    volumeL: 0.21,
    ingressProtectionRu: 'IP54 (воздуховод кулера)',
    cpuBrand: 'MediaTek',
    cpuModel: 'Dimensity 9400 Extreme 4.35 ГГц (Vapor Chamber Cooling)',
    cpuFrequencyGhz: 4.35,
    cpuCores: 8,
    cpuProcessNm: 3,
    ramBrand: 'SK Hynix',
    ramType: 'LPDDR5T',
    ramGb: 24,
    storageBrand: 'Kioxia',
    storageType: 'UFS 4.0 Pro',
    storageGb: 1024,
    batteryBrand: 'ATL Dual-Cell',
    batteryCapacityMah: 6600,
    batteryChargingW: 120,
    displayBrand: 'BOE Gaming OLED',
    displayPanelType: 'AMOLED 165 Гц',
    displayResolution: '2480 × 1116',
    displayRefreshHz: 165,
    screenSizeInches: 6.78,
    cameraBrand: 'Sony LYTIA',
    cameraMegaPixels: 50,
    cameraSpecs: '50 MP Sony LYT-900 Dual OIS + RGB Halo Light Ring',
    modemModel: 'MediaTek M90 5G + Wi-Fi 7 Low-Latency',
    networkType: '5G',
    chargingPortType: 'Dual USB-C 3.2 (120 Вт HyperCharge)',
    osName: 'MechOS CyberUI',
    osVersion: '5.0',
    basePrice: 145000,
    colors: [
      {
        legacyItemId: 'phone_cyber_dark',
        colorKey: 'dark',
        colorNameRu: 'Кибер-Графит',
        colorHex: '#0f172a',
        accentHex: '#06b6d4',
        descriptionRu: 'Геймерский монстр CyberPhone Mech-X с полупрозрачной крышкой, светящимися дорожками и медным радиатором.'
      },
      {
        legacyItemId: 'phone_cyber_white',
        colorKey: 'white',
        colorNameRu: 'Меха-Белый',
        colorHex: '#f8fafc',
        accentHex: '#f97316',
        descriptionRu: 'CyberPhone Mech-X в стиле научно-фантастических роботов меха: белый карбон и оранжевые маркеры.'
      },
      {
        legacyItemId: 'phone_cyber_neon',
        colorKey: 'neon',
        colorNameRu: 'Неоновый Электрик',
        colorHex: '#172554',
        accentHex: '#eab308',
        descriptionRu: 'CyberPhone Mech-X в темно-синем корпусе с неоново-желтыми микросхемами и турбо-кулером.'
      }
    ]
  },
  neo_compact: {
    modelId: 'neo_compact',
    seriesName: 'Neo Compact 5G',
    modelName: 'Neo Compact Pocket Edition',
    brand: 'Nordic Neo',
    chassisStyle: 'compact',
    materialRu: 'Алюминиевая рама и софт-тач ударопрочный поликарбонат',
    formFactorRu: 'Компактный карманный моноблок',
    dimensionsRu: '146.5 × 68.1 × 8.8 мм',
    weightGrams: 172,
    volumeL: 0.15,
    ingressProtectionRu: 'IP65',
    cpuBrand: 'MediaTek',
    cpuModel: 'Helio G99 Ultra 2.2 ГГц (8 ядер Energy Saver)',
    cpuFrequencyGhz: 2.2,
    cpuCores: 8,
    cpuProcessNm: 6,
    ramBrand: 'Micron',
    ramType: 'LPDDR4X',
    ramGb: 8,
    storageBrand: 'Western Digital',
    storageType: 'UFS 2.2',
    storageGb: 128,
    batteryBrand: 'CosMX',
    batteryCapacityMah: 3800,
    batteryChargingW: 30,
    displayBrand: 'Visionox',
    displayPanelType: 'OLED 120 Гц',
    displayResolution: '2400 × 1080',
    displayRefreshHz: 120,
    screenSizeInches: 5.9,
    cameraBrand: 'Sony IMX',
    cameraMegaPixels: 48,
    cameraSpecs: '48 MP AI Dual Lens + Super HDR',
    modemModel: 'Helio 5G/LTE Multi-Band + Wi-Fi 6',
    networkType: '5G',
    chargingPortType: 'USB-C 2.0 (30 Вт PD)',
    osName: 'NeoClean OS',
    osVersion: '4.0',
    basePrice: 42000,
    colors: [
      {
        legacyItemId: 'phone_compact_navy',
        colorKey: 'navy',
        colorNameRu: 'Морской Индиго',
        colorHex: '#1e3a5f',
        accentHex: '#60a5fa',
        descriptionRu: 'Удобный компактный эргономичный смартфон в глубоком матовом синем цвете индиго.'
      },
      {
        legacyItemId: 'phone_compact_gray',
        colorKey: 'gray',
        colorNameRu: 'Штормовой Базальт',
        colorHex: '#4b5563',
        accentHex: '#9ca3af',
        descriptionRu: 'Neo Compact в практичном сером противоударном поликарбонатном корпусе софт-тач.'
      },
      {
        legacyItemId: 'phone_compact_coral',
        colorKey: 'coral',
        colorNameRu: 'Солнечный Коралл',
        colorHex: '#d97706',
        accentHex: '#fbbf24',
        descriptionRu: 'Neo Compact в ярком теплом кораллово-янтарном цвете, устойчивом к отпечаткам.'
      }
    ]
  },
  nova_ultra: {
    modelId: 'nova_ultra',
    seriesName: 'Nova 15 Ultra',
    modelName: 'Nova 15 Ultra Flagship',
    brand: 'Nova Star',
    chassisStyle: 'nova',
    materialRu: 'Полированный титан, керамическая задняя панель Star Orbit',
    formFactorRu: 'Флагманский камерофон с кольцевым блоком',
    dimensionsRu: '163.2 × 75.9 × 8.7 мм',
    weightGrams: 224,
    volumeL: 0.18,
    ingressProtectionRu: 'IP68',
    cpuBrand: 'Qualcomm',
    cpuModel: 'Snapdragon 8 Elite 4.2 ГГц (8 ядер)',
    cpuFrequencyGhz: 4.2,
    cpuCores: 8,
    cpuProcessNm: 3,
    ramBrand: 'SK Hynix',
    ramType: 'LPDDR5X',
    ramGb: 16,
    storageBrand: 'Kioxia',
    storageType: 'UFS 4.0',
    storageGb: 512,
    batteryBrand: 'ATL Silicon-Carbon',
    batteryCapacityMah: 5500,
    batteryChargingW: 90,
    displayBrand: 'TCL CSOT',
    displayPanelType: 'LTPO AMOLED 120 Гц',
    displayResolution: '3200 × 1440',
    displayRefreshHz: 120,
    screenSizeInches: 6.8,
    cameraBrand: 'Sony LYTIA',
    cameraMegaPixels: 200,
    cameraSpecs: '200 MP Star Orbit OIS + 50 MP Periscope + 50 MP Ultra-Wide',
    modemModel: 'Snapdragon X75 5G + Спутниковый модуль',
    networkType: '5G',
    chargingPortType: 'USB-C 3.2 Gen 2 (90 Вт Turbo)',
    osName: 'StarOS',
    osVersion: '15.1',
    basePrice: 120000,
    colors: [
      {
        legacyItemId: 'phone_nova15',
        colorKey: 'amethyst',
        colorNameRu: 'Звёздный Пурпур',
        colorHex: '#581c87',
        accentHex: '#c084fc',
        cameraPlateColor: '#3b0764',
        descriptionRu: 'Премиальный флагман с 6.8" 120 Гц дисплеем, 200 МП камерой в кольце Star Orbit и спутниковой связью.'
      }
    ]
  },
  cyber_fold: {
    modelId: 'cyber_fold',
    seriesName: 'CyberFold Neo',
    modelName: 'CyberFold Neo Dual-Screen',
    brand: 'HyperMech',
    chassisStyle: 'fold',
    materialRu: 'Титановый шарнир, матовый алюминий, гибкое ультратонкое стекло UTG',
    formFactorRu: 'Складной смартфон-книжка (Fold)',
    dimensionsRu: '155.1 × 130.1 × 5.8 мм (в разложенном виде)',
    weightGrams: 254,
    volumeL: 0.22,
    ingressProtectionRu: 'IPX8',
    cpuBrand: 'Qualcomm',
    cpuModel: 'Snapdragon 8 Gen 3 Leading 3.4 ГГц (8 ядер)',
    cpuFrequencyGhz: 3.4,
    cpuCores: 8,
    cpuProcessNm: 4,
    ramBrand: 'Samsung Semiconductor',
    ramType: 'LPDDR5X',
    ramGb: 16,
    storageBrand: 'Samsung Semiconductor',
    storageType: 'UFS 4.0',
    storageGb: 512,
    batteryBrand: 'SDI Dual-Cell',
    batteryCapacityMah: 4800,
    batteryChargingW: 45,
    displayBrand: 'Samsung Display',
    displayPanelType: 'Гибкий Foldable LTPO AMOLED',
    displayResolution: '2160 × 1856',
    displayRefreshHz: 120,
    screenSizeInches: 7.6,
    cameraBrand: 'Sony Semiconductor',
    cameraMegaPixels: 50,
    cameraSpecs: '50 MP OIS + 12 MP Ultra-Wide + 10 MP 3x Telephoto',
    modemModel: 'Snapdragon X75 5G + Wi-Fi 7',
    networkType: '5G',
    chargingPortType: 'USB-C 3.2 (45 Вт PD)',
    osName: 'FoldUI Pro',
    osVersion: '6.2',
    basePrice: 145000,
    colors: [
      {
        legacyItemId: 'phone_fold',
        colorKey: 'obsidian_gold',
        colorNameRu: 'Обсидиан и Янтарный Шарнир',
        colorHex: '#18181b',
        accentHex: '#f59e0b',
        cameraPlateColor: '#09090b',
        descriptionRu: 'Футуристический раскладной гибкий смартфон с титановым шарниром и двойным AMOLED-дисплеем.'
      }
    ]
  },
  nord_lite: {
    modelId: 'nord_lite',
    seriesName: 'Nord Lite 5G',
    modelName: 'Nord Lite 5G Emerald',
    brand: 'Nordic Neo',
    chassisStyle: 'nord',
    materialRu: 'Анодированный алюминий и матовый композитный пластик',
    formFactorRu: 'Тонкий смартфон-моноблок',
    dimensionsRu: '158.9 × 73.5 × 8.1 мм',
    weightGrams: 184,
    volumeL: 0.16,
    ingressProtectionRu: 'IP54',
    cpuBrand: 'Qualcomm',
    cpuModel: 'Snapdragon 7s Gen 2 2.4 ГГц (8 ядер)',
    cpuFrequencyGhz: 2.4,
    cpuCores: 8,
    cpuProcessNm: 4,
    ramBrand: 'Micron',
    ramType: 'LPDDR5',
    ramGb: 8,
    storageBrand: 'Kioxia',
    storageType: 'UFS 3.1',
    storageGb: 256,
    batteryBrand: 'ATL Power',
    batteryCapacityMah: 5000,
    batteryChargingW: 67,
    displayBrand: 'BOE Display',
    displayPanelType: 'AMOLED 90 Гц',
    displayResolution: '2400 × 1080',
    displayRefreshHz: 90,
    screenSizeInches: 6.55,
    cameraBrand: 'Sony IMX',
    cameraMegaPixels: 64,
    cameraSpecs: '64 MP OIS + 8 MP Ultra-Wide + 2 MP Macro',
    modemModel: 'Snapdragon X62 5G + Wi-Fi 6',
    networkType: '5G',
    chargingPortType: 'USB-C 2.0 (67 Вт FastCharge)',
    osName: 'NordOS',
    osVersion: '14.2',
    basePrice: 38000,
    colors: [
      {
        legacyItemId: 'phone_nord',
        colorKey: 'emerald',
        colorNameRu: 'Скандинавская Бирюза',
        colorHex: '#0f766e',
        accentHex: '#2dd4bf',
        descriptionRu: 'Стильный скандинавский смартфон бирюзового оттенка с 90 Гц AMOLED дисплеем и тройной камерой.'
      }
    ]
  },
  retro_classic: {
    modelId: 'retro_classic',
    seriesName: 'Matrix Classic',
    modelName: 'Matrix Classic 3310 Keypad',
    brand: 'Matrix Telecom',
    chassisStyle: 'retro',
    materialRu: 'Ударопрочный толстостенный ABS-поликарбонат, резиновые кнопки T9',
    formFactorRu: 'Кнопочный моноблок с внешней антенной',
    dimensionsRu: '113.0 × 48.0 × 22.0 мм',
    weightGrams: 133,
    volumeL: 0.12,
    ingressProtectionRu: 'Ударопрочный корпус IP52',
    cpuBrand: 'ARM Classic',
    cpuModel: 'Matrix Baseband MCU 0.2 ГГц (1 ядро)',
    cpuFrequencyGhz: 0.2,
    cpuCores: 1,
    cpuProcessNm: 65,
    ramBrand: 'Winbond',
    ramType: 'SRAM / SDRAM',
    ramGb: 0.064,
    storageBrand: 'Winbond',
    storageType: 'NOR Flash (eMMC)',
    storageGb: 0.128,
    batteryBrand: 'Matrix Cell',
    batteryCapacityMah: 1450,
    batteryChargingW: 5,
    displayBrand: 'Sharp LCD',
    displayPanelType: 'Монохромный STN LCD с зелёной подсветкой',
    displayResolution: '84 × 48',
    displayRefreshHz: 60,
    screenSizeInches: 1.8,
    cameraBrand: 'Нет (только LED-фонарик)',
    cameraMegaPixels: 0,
    cameraSpecs: 'Без камеры (встроенный LED-фонарик)',
    modemModel: 'GSM/LTE Dual-SIM Voice/SMS',
    networkType: '4G',
    chargingPortType: 'Micro-USB / 2.5 мм DC (5 Вт)',
    osName: 'MatrixOS',
    osVersion: '3.3',
    basePrice: 3500,
    colors: [
      {
        legacyItemId: 'phone_retro',
        colorKey: 'slate',
        colorNameRu: 'Армейский Графит',
        colorHex: '#334155',
        accentHex: '#22c55e',
        descriptionRu: 'Неубиваемый кнопочный телефон с монохромным экраном, фонариком и недельной батареей.'
      }
    ]
  }
};

export function buildPhoneComponentsForModel(model: PhoneModelTemplate): InstalledHardwareComponent[] {
  const isRetro = model.chassisStyle === 'retro';
  const isFold = model.chassisStyle === 'fold';

  const displayAttrs: HardwareComponentAttributes = {
    kind: 'hw_display',
    nameRu: `${model.displayPanelType} ${model.screenSizeInches}"`,
    brand: model.displayBrand,
    model: `${model.seriesName.replace(/\s+/g, '-')}-DISP-${model.displayRefreshHz}Hz`,
    materialRu: isRetro
      ? 'Акриловое защитное стекло, монохромная ЖК-матрица STN, зелёные светодиоды'
      : isFold
      ? 'Ультратонкое гибкое стекло UTG, полиимидная AMOLED-подложка, шлейф FPC'
      : 'Закалённое стекло, органическая OLED/AMOLED матрица, медный шлейф FPC',
    connectorRu: isRetro ? 'Токопроводящая резинка (эластомер Zebra)' : 'Гибкий шлейф FPC MIPI DSI (40-pin B2B)',
    colorHex: isRetro ? '#15803d' : '#0f172a',
    colorRgb: hexToRgb(isRetro ? '#15803d' : '#0f172a'),
    colorNameRu: isRetro ? 'Зелёный монохром' : 'Чёрный антиблик',
    accentHex: isRetro ? '#86efac' : '#d97706',
    dimensionsRu: isRetro
      ? '42 × 32 × 2.4 мм (1.8")'
      : `${Math.round(model.screenSizeInches * 23)} × ${Math.round(model.screenSizeInches * 10.7)} × 1.8 мм (${model.screenSizeInches}")`,
    formFactorRu: isFold ? `Складной дисплей ${model.screenSizeInches}"` : `Экранный модуль ${model.screenSizeInches}"`,
    weightGrams: isRetro ? 14 : isFold ? 58 : 40,
    volumeL: isRetro ? 0.006 : 0.02,
    specsSummaryRu: `${model.screenSizeInches}" ${model.displayPanelType} · ${model.displayResolution} · ${model.displayRefreshHz} Гц`,
    specs: {
      'Диагональ': `${model.screenSizeInches}"`,
      'Тип панели': model.displayPanelType,
      'Разрешение': `${model.displayResolution} px`,
      'Частота': `${model.displayRefreshHz} Гц`
    },
    compatibilityRu: `Серия ${model.seriesName}`
  };

  const cpuAttrs: HardwareComponentAttributes = {
    kind: 'hw_cpu',
    nameRu: `Процессор ${model.cpuModel.split('(')[0].trim()}`,
    brand: model.cpuBrand,
    model: model.cpuModel.split('(')[0].trim(),
    materialRu: `Монокристаллический кремний (${model.cpuProcessNm} нм), текстолитовая подложка, золотые контакты`,
    connectorRu: isRetro ? 'Поверхностный монтаж QFP-128' : 'Пайка BGA (FBGA PoP)',
    colorHex: '#1e293b',
    colorRgb: hexToRgb('#1e293b'),
    colorNameRu: 'Графитовый кремний',
    accentHex: '#eab308',
    dimensionsRu: isRetro ? '14.0 × 14.0 × 1.4 мм' : '11.4 × 10.8 × 1.1 мм',
    formFactorRu: isRetro ? 'Микроконтроллер QFP-128' : 'Чип SoC FBGA',
    weightGrams: 4,
    volumeL: 0.002,
    specsSummaryRu: `${model.cpuCores} ядер · ${model.cpuFrequencyGhz} ГГц · ${model.cpuProcessNm} нм`,
    specs: {
      'Модель': model.cpuModel,
      'Ядра': model.cpuCores,
      'Частота': `${model.cpuFrequencyGhz} ГГц`,
      'Техпроцесс': `${model.cpuProcessNm} нм`
    },
    compatibilityRu: `Системные платы ${model.brand}`
  };

  const ramLabel = model.ramGb >= 1 ? `${model.ramGb} ГБ` : `${Math.round(model.ramGb * 1024)} МБ`;
  const ramAttrs: HardwareComponentAttributes = {
    kind: 'hw_ram',
    nameRu: `Оперативная память ${ramLabel} ${model.ramType}`,
    brand: model.ramBrand,
    model: `${model.ramBrand.split(' ')[0]}-${model.ramType}-${ramLabel.replace(/\s+/g, '')}`,
    materialRu: 'Кремниевые кристаллы DRAM, чёрный эпоксидный компаунд, контактные шары BGA',
    connectorRu: isRetro ? 'Пайка TSOP-48 на плату' : 'Пайка PoP BGA-496 (поверх SoC)',
    colorHex: '#18181b',
    colorRgb: hexToRgb('#18181b'),
    colorNameRu: 'Чёрный эпоксидный компаунд',
    accentHex: '#38bdf8',
    dimensionsRu: '12.4 × 15.0 × 0.8 мм',
    formFactorRu: `Чип ${model.ramType}`,
    weightGrams: 2,
    volumeL: 0.001,
    specsSummaryRu: `${ramLabel} · ${model.ramType}`,
    specs: {
      'Объём': ramLabel,
      'Стандарт': model.ramType,
      'Монтаж': isRetro ? 'TSOP-48' : 'PoP BGA'
    },
    compatibilityRu: `Платформа ${model.brand}`
  };

  const storageLabel = model.storageGb >= 1024
    ? `${Number((model.storageGb / 1024).toFixed(1))} ТБ`
    : model.storageGb >= 1
    ? `${model.storageGb} ГБ`
    : `${Math.round(model.storageGb * 1024)} МБ`;
  const ssdAttrs: HardwareComponentAttributes = {
    kind: 'hw_ssd',
    nameRu: `Флеш-накопитель ${storageLabel} (${model.storageType})`,
    brand: model.storageBrand,
    model: `${model.storageBrand.split(' ')[0]}-${model.storageType.replace(/[^A-Za-z0-9]/g, '')}-${storageLabel.replace(/\s+/g, '')}`,
    materialRu: 'Стеклотекстолит FR-4, кристаллы 3D NAND, контроллер памяти, медная термофольга',
    connectorRu: isRetro ? 'Пайка SOIC-16 (SPI NOR)' : 'Пайка BGA-153 (шина UFS / NVMe)',
    colorHex: '#14532d',
    colorRgb: hexToRgb('#14532d'),
    colorNameRu: 'Тёмно-зелёный текстолит',
    accentHex: '#f59e0b',
    dimensionsRu: '11.5 × 13.0 × 1.0 мм',
    formFactorRu: `Флеш-модуль ${model.storageType}`,
    weightGrams: 3,
    volumeL: 0.002,
    specsSummaryRu: `${storageLabel} · ${model.storageType}`,
    specs: {
      'Объём': storageLabel,
      'Интерфейс': model.storageType,
      'Тип': isRetro ? 'NOR Flash' : '3D TLC NAND'
    },
    compatibilityRu: `Мобильные устройства ${model.brand}`
  };

  const batteryWh = Number(((model.batteryCapacityMah * 3.85) / 1000).toFixed(1));
  const batteryAttrs: HardwareComponentAttributes = {
    kind: 'hw_battery',
    nameRu: `Аккумулятор ${model.batteryCapacityMah} мА·ч`,
    brand: model.batteryBrand,
    model: `${model.modelId.toUpperCase()}-BAT-${model.batteryCapacityMah}`,
    materialRu: isRetro
      ? 'Съёмная литий-ионная ячейка в пластиковом корпусе, медные площадки'
      : 'Литий-полимерная ячейка, алюминиево-ламинатная оболочка, контроллер BMS',
    connectorRu: isRetro ? 'Пружинные контактные площадки (3-pin, съёмная)' : 'Шлейф FPC с разъёмом B2B (4-pin)',
    colorHex: '#1f2937',
    colorRgb: hexToRgb('#1f2937'),
    colorNameRu: 'Графитовый чёрный',
    accentHex: '#fbbf24',
    dimensionsRu: isRetro ? '53 × 34 × 5.5 мм' : '84 × 56 × 4.6 мм',
    formFactorRu: isRetro ? 'Съёмная Li-Ion ячейка' : 'Призматическая Li-Pol ячейка',
    weightGrams: Math.max(24, Math.round(model.batteryCapacityMah * 0.0135)),
    volumeL: isRetro ? 0.01 : 0.022,
    specsSummaryRu: `${model.batteryCapacityMah} мА·ч · ${batteryWh} Вт·ч · Зарядка ${model.batteryChargingW} Вт`,
    specs: {
      'Ёмкость': `${model.batteryCapacityMah} мА·ч`,
      'Энергия': `${batteryWh} Вт·ч`,
      'Напряжение': '3.85 В',
      'Мощность зарядки': `${model.batteryChargingW} Вт`
    },
    compatibilityRu: `Модель ${model.modelName}`
  };

  const mbAttrs: HardwareComponentAttributes = {
    kind: 'hw_motherboard',
    nameRu: `Системная плата ${model.seriesName}`,
    brand: `${model.brand} PCB`,
    model: `MB-${model.modelId.toUpperCase()}-REV3`,
    materialRu: isRetro
      ? '4-слойный текстолит FR-4, медные дорожки, контактные площадки клавиатуры'
      : '12-слойный стеклотекстолит FR-4 HDI, медная разводка, стальные EMI-экраны',
    connectorRu: 'Винтовое крепление M1.2 + разъёмы B2B/FPC и коаксиальные I-PEX',
    colorHex: '#064e3b',
    colorRgb: hexToRgb('#064e3b'),
    colorNameRu: 'Изумрудная паяльная маска',
    accentHex: '#eab308',
    dimensionsRu: isRetro ? '98 × 40 × 1.6 мм' : '92 × 48 × 2.6 мм',
    formFactorRu: isRetro ? 'Однослойная плата T9' : 'Двухэтажная HDI PCB',
    weightGrams: isRetro ? 18 : 24,
    volumeL: 0.012,
    specsSummaryRu: `${isRetro ? '4 слоя FR-4' : '12 слоёв HDI'} · PMIC · Датчики`,
    specs: {
      'Слои': isRetro ? '4 слоя FR-4' : '12 слоёв HDI',
      'Совместимый SoC': model.cpuModel.split('(')[0].trim(),
      'ОС': `${model.osName} ${model.osVersion}`
    },
    compatibilityRu: `Шасси ${model.modelName}`
  };

  const modemAttrs: HardwareComponentAttributes = {
    kind: 'hw_modem',
    nameRu: `Радиомодуль ${model.networkType}`,
    brand: model.modemModel.split(' ')[0],
    model: model.modemModel,
    materialRu: 'Кремниевый RF-трансивер, керамические фильтры, экранированный корпус',
    connectorRu: 'Пайка BGA + коаксиальные антенные разъёмы MHF4',
    colorHex: '#334155',
    colorRgb: hexToRgb('#334155'),
    colorNameRu: 'Матовый стальной экран',
    accentHex: '#38bdf8',
    dimensionsRu: '14 × 12 × 1.3 мм',
    formFactorRu: 'RF-модуль BGA',
    weightGrams: 5,
    volumeL: 0.002,
    specsSummaryRu: `${model.modemModel} (${model.networkType})`,
    specs: {
      'Сеть': model.networkType,
      'Модель': model.modemModel
    },
    compatibilityRu: `Системные платы ${model.brand}`
  };

  const speakerAttrs: HardwareComponentAttributes = {
    kind: 'hw_speaker',
    nameRu: isRetro ? 'Разговорный динамик и зуммер' : 'Стереодинамик и вибромотор',
    brand: 'AAC Acoustics',
    model: isRetro ? 'Buzzer-8R' : `StereoBox-${model.modelId.toUpperCase()}`,
    materialRu: 'Поликарбонатный резонатор, неодимовый магнит, медная катушка',
    connectorRu: 'Пружинные контакты Pogo-pin / шлейф FPC 4-pin',
    colorHex: '#27272a',
    colorRgb: hexToRgb('#27272a'),
    colorNameRu: 'Антрацитовый полимер',
    accentHex: '#b45309',
    dimensionsRu: isRetro ? '16 × 10 × 3.0 мм' : '28 × 14 × 3.8 мм',
    formFactorRu: 'Акустический модуль Box',
    weightGrams: isRetro ? 5 : 9,
    volumeL: 0.003,
    specsSummaryRu: isRetro ? '0.8 Вт · Моно-зуммер + роторный вибромотор' : '1.8 Вт · Стерео + линейный вибропривод',
    specs: {
      'Мощность': isRetro ? '0.8 Вт' : '1.8 Вт',
      'Вибромотор': isRetro ? 'Роторный ERM' : 'Линейный X-Axis'
    },
    compatibilityRu: `Модель ${model.seriesName}`
  };

  const portAttrs: HardwareComponentAttributes = {
    kind: 'hw_charging_port',
    nameRu: `Разъём питания ${model.chargingPortType.split('(')[0].trim()}`,
    brand: 'Amphenol Mobile',
    model: `PORT-${model.modelId.toUpperCase()}`,
    materialRu: 'Никелированный стальной экран, позолоченные медные контакты, шлейф FPC',
    connectorRu: `Разъём B2B (24-pin) к плате + внешний ${model.chargingPortType.split('(')[0].trim()}`,
    colorHex: '#3f3f46',
    colorRgb: hexToRgb('#3f3f46'),
    colorNameRu: 'Никель и медный шлейф',
    accentHex: '#d97706',
    dimensionsRu: '36 × 16 × 3.2 мм',
    formFactorRu: 'Шлейф порта зарядки',
    weightGrams: 6,
    volumeL: 0.002,
    specsSummaryRu: `${model.chargingPortType} · до ${model.batteryChargingW} Вт`,
    specs: {
      'Разъём': model.chargingPortType,
      'Макс. мощность': `${model.batteryChargingW} Вт`
    },
    compatibilityRu: `Серия ${model.seriesName}`
  };

  const components: InstalledHardwareComponent[] = [
    { slot: 'display', slotNameRu: 'Дисплей', itemId: 'hw_display', attributes: displayAttrs },
    { slot: 'cpu', slotNameRu: 'Процессор (CPU/SoC)', itemId: 'hw_cpu', attributes: cpuAttrs },
    { slot: 'ram', slotNameRu: 'Оперативная память (RAM)', itemId: 'hw_ram', attributes: ramAttrs },
    { slot: 'storage', slotNameRu: 'Накопитель (SSD/Flash)', itemId: 'hw_ssd', attributes: ssdAttrs },
    { slot: 'battery', slotNameRu: 'Аккумулятор', itemId: 'hw_battery', attributes: batteryAttrs },
    { slot: 'motherboard', slotNameRu: 'Системная плата', itemId: 'hw_motherboard', attributes: mbAttrs }
  ];

  if (!isRetro) {
    const cameraAttrs: HardwareComponentAttributes = {
      kind: 'hw_camera',
      nameRu: `Оптический блок камер ${model.cameraMegaPixels} МП`,
      brand: model.cameraBrand,
      model: `CAM-${model.modelId.toUpperCase()}-${model.cameraMegaPixels}MP`,
      materialRu: 'Алюминиевая рама, сапфировые линзы, CMOS-сенсоры, магнитный OIS',
      connectorRu: 'Гибкий шлейф FPC MIPI CSI-2 (34-pin)',
      colorHex: '#111827',
      colorRgb: hexToRgb('#111827'),
      colorNameRu: 'Чёрный оптический анод',
      accentHex: '#0284c7',
      dimensionsRu: '31 × 30 × 6.8 мм',
      formFactorRu: 'Мультимодуль OIS',
      weightGrams: 18,
      volumeL: 0.007,
      specsSummaryRu: model.cameraSpecs,
      specs: {
        'Основной сенсор': `${model.cameraMegaPixels} МП`,
        'Конфигурация': model.cameraSpecs
      },
      compatibilityRu: `Серия ${model.seriesName}`
    };
    components.push({ slot: 'camera', slotNameRu: 'Модуль камеры', itemId: 'hw_camera', attributes: cameraAttrs });
  }

  components.push(
    { slot: 'modem', slotNameRu: 'Модем / Радиомодуль', itemId: 'hw_modem', attributes: modemAttrs },
    { slot: 'speaker', slotNameRu: 'Динамик / Вибромотор', itemId: 'hw_speaker', attributes: speakerAttrs },
    { slot: 'charging_port', slotNameRu: 'Разъём питания', itemId: 'hw_charging_port', attributes: portAttrs }
  );

  // Enrich every component with structured numeric metrics, material percentages/grams, condition, and synced summaries
  const resMatch = model.displayResolution.match(/(\d+)\s*[×xX]\s*(\d+)/);
  const zoomMatch = model.cameraSpecs.match(/(\d+)\s*x/i);
  for (const comp of components) {
    const a = comp.attributes;
    a.conditionPct = 100;
    if (a.kind === 'hw_display') {
      a.pinCount = isRetro ? 16 : 40;
      a.powerDrawWatts = isRetro ? 0.2 : isFold ? 3.8 : 2.6;
      a.metrics = {
        diagonalInches: model.screenSizeInches,
        panelType: model.displayPanelType,
        resolutionW: resMatch ? parseInt(resMatch[1], 10) : 2400,
        resolutionH: resMatch ? parseInt(resMatch[2], 10) : 1080,
        refreshRateHz: model.displayRefreshHz,
        brightnessNits: isRetro ? 120 : 1800,
        touchSamplingHz: isRetro ? 0 : Math.max(120, model.displayRefreshHz * 2),
        colorDepthBits: isRetro ? 1 : 10
      };
    } else if (a.kind === 'hw_cpu') {
      const tdp = isRetro ? 0.5 : model.cpuFrequencyGhz >= 4 ? 8.5 : 5.5;
      a.pinCount = isRetro ? 128 : 1532;
      a.powerDrawWatts = tdp;
      a.metrics = {
        cores: model.cpuCores,
        threads: model.cpuCores,
        frequencyGhz: model.cpuFrequencyGhz,
        processNm: model.cpuProcessNm,
        tdpWatts: tdp,
        npuCores: isRetro ? 0 : 16
      };
    } else if (a.kind === 'hw_ram') {
      a.pinCount = isRetro ? 48 : 496;
      a.powerDrawWatts = isRetro ? 0.1 : 1.2;
      a.metrics = {
        capacityGb: model.ramGb,
        memoryType: model.ramType,
        speedMhz: isRetro ? 133 : model.ramType.includes('5T') ? 9600 : model.ramType.includes('5X') ? 8533 : model.ramType.includes('5') ? 6400 : 4266,
        channels: isRetro ? 1 : 4,
        voltageV: isRetro ? 2.5 : 1.05
      };
    } else if (a.kind === 'hw_ssd') {
      a.pinCount = isRetro ? 16 : 153;
      a.powerDrawWatts = isRetro ? 0.1 : 1.8;
      a.metrics = {
        capacityGb: model.storageGb,
        memoryType: model.storageType,
        readSpeedMbps: isRetro ? 45 : model.storageType.includes('4.0') ? 4200 : model.storageType.includes('3.1') ? 2100 : 1000,
        writeSpeedMbps: isRetro ? 20 : model.storageType.includes('4.0') ? 2800 : model.storageType.includes('3.1') ? 1200 : 600,
        tbw: isRetro ? 20 : Math.round(model.storageGb * 0.7)
      };
    } else if (a.kind === 'hw_battery') {
      a.pinCount = isRetro ? 3 : 4;
      a.powerDrawWatts = model.batteryChargingW;
      a.metrics = {
        capacityMah: model.batteryCapacityMah,
        energyWh: batteryWh,
        voltageV: isRetro ? 3.7 : 3.85,
        cellCount: model.chassisStyle === 'cyber' || isFold ? 2 : 1,
        maxChargeWatts: model.batteryChargingW,
        cycleCount: 0,
        healthPct: 100,
        chemistry: isRetro ? 'Li-Ion' : 'Li-Pol'
      };
    } else if (a.kind === 'hw_motherboard') {
      a.pinCount = isRetro ? 64 : 168;
      a.powerDrawWatts = isRetro ? 0.2 : 1.4;
      a.metrics = {
        pcbLayers: isRetro ? 4 : 12,
        powerPhases: isRetro ? 2 : 6,
        ramSlots: 1,
        storageSlots: 1,
        hasNfc: !isRetro,
        hasGyro: !isRetro,
        hasBarometer: !isRetro && model.basePrice >= 80000,
        osName: model.osName,
        osVersion: model.osVersion
      };
    } else if (a.kind === 'hw_camera') {
      a.pinCount = 34;
      a.powerDrawWatts = 2.2;
      a.metrics = {
        mainMegapixels: model.cameraMegaPixels,
        ultrawideMegapixels: model.basePrice >= 80000 ? 12 : 8,
        telephotoMegapixels: zoomMatch ? 12 : undefined,
        opticalZoomX: zoomMatch ? parseInt(zoomMatch[1], 10) : model.basePrice >= 80000 ? 3 : 1,
        hasOis: /OIS/i.test(model.cameraSpecs) || model.basePrice >= 35000
      };
    } else if (a.kind === 'hw_modem') {
      a.pinCount = isRetro ? 48 : 196;
      a.powerDrawWatts = isRetro ? 0.4 : 1.8;
      a.metrics = {
        networkType: model.networkType,
        wifiStandard: isRetro ? 'Нет' : model.modemModel.includes('Wi-Fi 7') ? 'Wi-Fi 7' : 'Wi-Fi 6',
        bluetoothVersion: isRetro ? '2.1' : model.networkType === '5G' ? '5.4' : '5.2',
        dualSim: true,
        satelliteSupport: /спутник/i.test(model.modemModel),
        gnssCount: isRetro ? 1 : 4
      };
    } else if (a.kind === 'hw_speaker') {
      a.pinCount = isRetro ? 2 : 4;
      a.powerDrawWatts = isRetro ? 0.8 : 1.8;
      a.metrics = {
        powerWatts: isRetro ? 0.8 : 1.8,
        impedanceOhms: 8,
        speakerChannels: isRetro ? 1 : 2,
        hapticType: isRetro ? 'Роторный ERM' : 'Линейный X-Axis',
        hasWaterMembrane: !isRetro
      };
    } else if (a.kind === 'hw_charging_port') {
      a.pinCount = isRetro ? 5 : 24;
      a.powerDrawWatts = model.batteryChargingW;
      a.metrics = {
        portType: model.chargingPortType.split('(')[0].trim(),
        maxChargeWatts: model.batteryChargingW,
        dataSpeedGbps: isRetro ? 0.48 : model.chargingPortType.includes('3.2') ? 10 : 0.48,
        pinCount: isRetro ? 5 : 24,
        hasMicrophone: true,
        ipSealed: !isRetro
      };
    }
    syncHardwareComponentAttributes(a);
  }

  return components;
}

// =========================================================================
// LEGACY PHONE PRESETS (seamless save & shop migration -> unified 'phone')
// =========================================================================
export interface LegacyPhonePresetRef {
  modelId: string;
  colorIndex: number;
}

export const LEGACY_PHONE_PRESETS: Record<string, LegacyPhonePresetRef> = {
  smartphone: { modelId: 'aura_pro', colorIndex: 0 },
  phone_aura_pro_black: { modelId: 'aura_pro', colorIndex: 0 },
  phone_aura_pro_gold: { modelId: 'aura_pro', colorIndex: 1 },
  phone_aura_pro_titanium: { modelId: 'aura_pro', colorIndex: 2 },
  phone_aura_pro_blue: { modelId: 'aura_pro', colorIndex: 3 },
  phone_quantum_black: { modelId: 'quantum_ultra', colorIndex: 0 },
  phone_quantum_silver: { modelId: 'quantum_ultra', colorIndex: 1 },
  phone_quantum_emerald: { modelId: 'quantum_ultra', colorIndex: 2 },
  phone_quantum_violet: { modelId: 'quantum_ultra', colorIndex: 3 },
  phone_pixel_obsidian: { modelId: 'pixel_nova', colorIndex: 0 },
  phone_pixel_porcelain: { modelId: 'pixel_nova', colorIndex: 1 },
  phone_pixel_hazel: { modelId: 'pixel_nova', colorIndex: 2 },
  phone_pixel_rose: { modelId: 'pixel_nova', colorIndex: 3 },
  phone_pixel: { modelId: 'pixel_nova', colorIndex: 0 },
  phone_cyber_dark: { modelId: 'cyber_mech', colorIndex: 0 },
  phone_cyber_white: { modelId: 'cyber_mech', colorIndex: 1 },
  phone_cyber_neon: { modelId: 'cyber_mech', colorIndex: 2 },
  phone_compact_navy: { modelId: 'neo_compact', colorIndex: 0 },
  phone_compact_gray: { modelId: 'neo_compact', colorIndex: 1 },
  phone_compact_coral: { modelId: 'neo_compact', colorIndex: 2 },
  phone_nova15: { modelId: 'nova_ultra', colorIndex: 0 },
  phone_fold: { modelId: 'cyber_fold', colorIndex: 0 },
  phone_nord: { modelId: 'nord_lite', colorIndex: 0 },
  phone_retro: { modelId: 'retro_classic', colorIndex: 0 }
};

export function buildChassisMaterials(model: PhoneModelTemplate, chassisWeightGrams: number): HardwareMaterialPart[] {
  const isRetro = model.chassisStyle === 'retro';
  const isFold = model.chassisStyle === 'fold';
  const parts = isRetro
    ? [
        { nameRu: 'Толстостенный ABS-поликарбонат', percent: 72 },
        { nameRu: 'Резиновая клавиатура T9 и уплотнители', percent: 18 },
        { nameRu: 'Стальной крепёж и антенная вставка', percent: 10 }
      ]
    : isFold
    ? [
        { nameRu: 'Титановый шарнирный механизм', percent: 36 },
        { nameRu: 'Алюминиевая рама и боковины', percent: 34 },
        { nameRu: 'Закалённое внешнее стекло', percent: 22 },
        { nameRu: 'Уплотнители, кнопки и винты', percent: 8 }
      ]
    : [
        { nameRu: 'Рамка из титана / алюминия', percent: 46 },
        { nameRu: 'Закалённое заднее стекло', percent: 38 },
        { nameRu: 'Кнопки, лоток SIM, крепёж и прокладки IP', percent: 16 }
      ];
  return scaleMaterialsToWeight(parts, Math.max(10, chassisWeightGrams));
}

export function getDefaultChassisWeightGrams(model: PhoneModelTemplate): number {
  const defaultComps = buildPhoneComponentsForModel(model);
  const compWeight = defaultComps.reduce((acc, c) => acc + (Number(c.attributes.weightGrams) || 0), 0);
  return Math.max(15, Math.round(model.weightGrams - compWeight));
}

export function getDefaultChassisVolumeL(model: PhoneModelTemplate): number {
  const defaultComps = buildPhoneComponentsForModel(model);
  const compVol = defaultComps.reduce((acc, c) => acc + (Number(c.attributes.volumeL) || 0), 0);
  return Math.max(0.02, Number((model.volumeL - compVol).toFixed(3)));
}

export function ensurePhoneChassisAttributes(attrs: PhoneAttributes): PhoneAttributes {
  const model = PHONE_MODELS[attrs.modelId] || PHONE_MODELS.aura_pro;
  const isRetro = attrs.chassisStyle === 'retro' || model.chassisStyle === 'retro';
  // Clean any legacy fields that might come from old saved JSON
  const raw = attrs as unknown as Record<string, unknown>;
  const legacyWeight = typeof raw.weightGrams === 'number' ? raw.weightGrams : undefined;
  const legacyVolume = typeof raw.volumeL === 'number' ? raw.volumeL : undefined;

  if (attrs.chassisWeightGrams === undefined || !Number.isFinite(attrs.chassisWeightGrams)) {
    attrs.chassisWeightGrams = legacyWeight !== undefined
      ? Math.max(15, Math.round(legacyWeight * 0.35))
      : getDefaultChassisWeightGrams(model);
  }
  if (!attrs.chassisMaterials || attrs.chassisMaterials.length === 0) {
    attrs.chassisMaterials = buildChassisMaterials(model, attrs.chassisWeightGrams);
  } else {
    attrs.chassisMaterials = scaleMaterialsToWeight(attrs.chassisMaterials, attrs.chassisWeightGrams);
  }
  if (attrs.chassisVolumeL === undefined || !Number.isFinite(attrs.chassisVolumeL)) {
    attrs.chassisVolumeL = legacyVolume !== undefined
      ? Math.max(0.02, Number((legacyVolume * 0.35).toFixed(3)))
      : getDefaultChassisVolumeL(model);
  }
  if (!attrs.componentSlots || attrs.componentSlots.length === 0) {
    attrs.componentSlots = PHONE_COMPONENT_SLOTS
      .filter((s) => !(isRetro && s.slot === 'camera'))
      .map((s) => s.slot);
  }

  delete raw.weightGrams;
  delete raw.volumeL;
  delete raw.osName;
  delete raw.osVersion;
  delete raw.components;
  return attrs;
}

export function buildPhoneAttributes(
  presetOrModelId: string = 'aura_pro',
  overrides?: Partial<PhoneAttributes>
): PhoneAttributes {
  const legacyRef = LEGACY_PHONE_PRESETS[presetOrModelId];
  const modelId = overrides?.modelId || legacyRef?.modelId || (PHONE_MODELS[presetOrModelId] ? presetOrModelId : 'aura_pro');
  const model = PHONE_MODELS[modelId] || PHONE_MODELS.aura_pro;
  const colorPreset = model.colors[legacyRef?.colorIndex ?? 0] || model.colors[0];

  const colorHex = overrides?.colorHex || colorPreset.colorHex;
  const colorRgb = overrides?.colorRgb ? { ...overrides.colorRgb } : hexToRgb(colorHex);
  const chassisStyle = overrides?.chassisStyle || model.chassisStyle;
  const isRetro = chassisStyle === 'retro' || model.chassisStyle === 'retro';
  const chassisWeightGrams = overrides?.chassisWeightGrams !== undefined && Number.isFinite(overrides.chassisWeightGrams)
    ? Math.max(15, Math.round(overrides.chassisWeightGrams))
    : getDefaultChassisWeightGrams(model);
  const chassisVolumeL = overrides?.chassisVolumeL !== undefined && Number.isFinite(overrides.chassisVolumeL)
    ? Math.max(0.02, Number(overrides.chassisVolumeL.toFixed(3)))
    : getDefaultChassisVolumeL(model);
  const chassisMaterials = overrides?.chassisMaterials && overrides.chassisMaterials.length > 0
    ? scaleMaterialsToWeight(overrides.chassisMaterials.map((m) => ({ ...m })), chassisWeightGrams)
    : buildChassisMaterials(model, chassisWeightGrams);
  const componentSlots = overrides?.componentSlots && overrides.componentSlots.length > 0
    ? [...overrides.componentSlots]
    : PHONE_COMPONENT_SLOTS
        .filter((s) => !(isRetro && s.slot === 'camera'))
        .map((s) => s.slot);

  return {
    brand: overrides?.brand || model.brand,
    seriesName: overrides?.seriesName || model.seriesName,
    modelName: overrides?.modelName || model.modelName,
    modelId: model.modelId,
    chassisStyle,
    colorHex,
    colorRgb,
    colorNameRu: overrides?.colorNameRu || colorPreset.colorNameRu,
    accentHex: overrides?.accentHex || colorPreset.accentHex,
    cameraPlateColor: overrides?.cameraPlateColor ?? colorPreset.cameraPlateColor,
    materialRu: overrides?.materialRu || model.materialRu,
    formFactorRu: overrides?.formFactorRu || model.formFactorRu,
    dimensionsRu: overrides?.dimensionsRu || model.dimensionsRu,
    chassisWeightGrams,
    chassisVolumeL,
    chassisMaterials,
    componentSlots,
    ingressProtectionRu: overrides?.ingressProtectionRu ?? model.ingressProtectionRu
  };
}

/**
 * Returns default hardware slot specifications for a phone model template.
 * Used by item factory (`src/items.ts`) to instantiate real InventoryItems in `phone.hardwareSlots`.
 */
export function getDefaultPhoneSlotSpecs(presetOrModelId: string = 'aura_pro'): InstalledHardwareComponent[] {
  const legacyRef = LEGACY_PHONE_PRESETS[presetOrModelId];
  const modelId = legacyRef?.modelId || (PHONE_MODELS[presetOrModelId] ? presetOrModelId : 'aura_pro');
  const model = PHONE_MODELS[modelId] || PHONE_MODELS.aura_pro;
  return buildPhoneComponentsForModel(model);
}

/** Counts installed real hardware items in a phone's storage slots. */
export function getInstalledSlotCount(slots?: Record<string, InventoryItem | null> | null): number {
  if (!slots) return 0;
  let count = 0;
  for (const val of Object.values(slots)) {
    if (val) count += 1;
  }
  return count;
}

/** Returns chassis + occupied slot item weights and volumes (in grams / liters). */
export function getPhoneTotalsFromSlots(
  chassis: PhoneAttributes,
  slots?: Record<string, InventoryItem | null> | null
): {
  chassisWeightGrams: number;
  componentsWeightGrams: number;
  totalWeightGrams: number;
  chassisVolumeL: number;
  componentsVolumeL: number;
  totalVolumeL: number;
  totalPowerDrawWatts: number;
} {
  const chassisWeightGrams = Math.max(0, Math.round(chassis.chassisWeightGrams || 0));
  const chassisVolumeL = Math.max(0, Number(chassis.chassisVolumeL || 0));
  let componentsWeightGrams = 0;
  let componentsVolumeL = 0;
  let totalPowerDrawWatts = 0;

  if (slots) {
    for (const [slotKey, slotItem] of Object.entries(slots)) {
      if (!slotItem) continue;
      const hw = slotItem.hardwareAttributes;
      const itemWGrams = hw?.weightGrams ?? Math.round((slotItem.weight || 0) * 1000);
      const itemVolL = hw?.volumeL ?? (slotItem.volume || 0);
      componentsWeightGrams += Math.max(0, Number(itemWGrams) || 0);
      componentsVolumeL += Math.max(0, Number(itemVolL) || 0);
      if (slotKey !== 'battery' && slotKey !== 'charging_port') {
        totalPowerDrawWatts += Number(hw?.powerDrawWatts) || 0;
      }
    }
  }

  const roundedCompWeight = Math.round(componentsWeightGrams);
  return {
    chassisWeightGrams,
    componentsWeightGrams: roundedCompWeight,
    totalWeightGrams: Math.max(1, chassisWeightGrams + roundedCompWeight),
    chassisVolumeL,
    componentsVolumeL: Number(componentsVolumeL.toFixed(3)),
    totalVolumeL: Math.max(0.02, Number((chassisVolumeL + componentsVolumeL).toFixed(3))),
    totalPowerDrawWatts: Math.round(totalPowerDrawWatts * 10) / 10
  };
}

/**
 * Computes ALL device characteristics purely from the physical chassis attributes
 * and the real InventoryItems currently placed inside `hardwareSlots`.
 * No fake defaults are invented for empty slots.
 */
export function derivePhoneSpecsFromSlots(
  chassis: PhoneAttributes,
  slots?: Record<string, InventoryItem | null> | null,
  state?: PhoneRuntimeState | Partial<PhoneSpecs> | null
): PhoneSpecs {
  const slotItem = (slot: string): InventoryItem | null => (slots && slots[slot]) || null;
  const hwOf = (slot: string): HardwareComponentAttributes | undefined => {
    const it = slotItem(slot);
    if (!it) return undefined;
    if (it.hardwareAttributes) return it.hardwareAttributes;
    if (HARDWARE_COMPONENT_KINDS.includes(it.itemId as HardwareComponentKind)) {
      return getDefaultHardwareAttributes(it.itemId as HardwareComponentKind);
    }
    return undefined;
  };

  const dispHw = hwOf('display');
  const cpuHw = hwOf('cpu');
  const ramHw = hwOf('ram');
  const storHw = hwOf('storage');
  const batHw = hwOf('battery');
  const mbHw = hwOf('motherboard');
  const camHw = hwOf('camera');
  const modemHw = hwOf('modem');
  const speakerHw = hwOf('speaker');
  const portHw = hwOf('charging_port');

  const isRetro = chassis.chassisStyle === 'retro';
  const expectedSlots = chassis.componentSlots && chassis.componentSlots.length > 0
    ? chassis.componentSlots
    : PHONE_COMPONENT_SLOTS.filter((s) => !(isRetro && s.slot === 'camera')).map((s) => s.slot);
  const missingSlots = expectedSlots.filter((slot) => !slotItem(slot));

  // CPU
  const cpuM = cpuHw?.metrics;
  const cpuModel = cpuHw
    ? (cpuHw.specs?.['Модель'] as string) || cpuHw.model || cpuHw.nameRu
    : 'Не установлен';
  const cpuFrequencyGhz = cpuHw ? Number(cpuM?.frequencyGhz ?? parseNumberSafe(cpuHw.specs?.['Частота'], 0)) : 0;
  const cpuCores = cpuHw ? Math.round(cpuM?.cores ?? parseNumberSafe(cpuHw.specs?.['Ядра'], 0)) : 0;
  const cpuProcessNm = cpuHw ? cpuM?.processNm : undefined;
  const cpuTdpWatts = cpuHw ? (cpuM?.tdpWatts ?? cpuHw.powerDrawWatts) : 0;

  // RAM
  const ramM = ramHw?.metrics;
  const ramGb = ramHw
    ? Number(ramM?.capacityGb ?? (String(ramHw.specs?.['Объём'] ?? '').includes('МБ')
        ? (parseNumberSafe(ramHw.specs?.['Объём'], 0) / 1024).toFixed(3)
        : parseNumberSafe(ramHw.specs?.['Объём'], 0)))
    : 0;
  const ramUsedGb = ramGb > 0
    ? Math.min(ramGb, state?.ramUsedGb && state.ramUsedGb > 0 ? state.ramUsedGb : Math.round(ramGb * 0.35 * 10) / 10)
    : 0;

  // Storage (SSD or HDD)
  const storM = storHw?.metrics;
  const rawStorStr = String(storHw?.specs?.['Объём'] ?? '');
  const storageGb = storHw
    ? Number(storM?.capacityGb ?? (rawStorStr.includes('ТБ')
        ? Math.round(parseNumberSafe(rawStorStr, 0) * 1024)
        : rawStorStr.includes('МБ')
        ? (parseNumberSafe(rawStorStr, 0) / 1024).toFixed(3)
        : parseNumberSafe(rawStorStr, 0)))
    : 0;
  const storageUsedGb = storageGb > 0
    ? Math.min(storageGb, state?.storageUsedGb && state.storageUsedGb > 0 ? state.storageUsedGb : Math.round(storageGb * 0.18 * 10) / 10)
    : 0;

  // Battery & Charging Port
  const batM = batHw?.metrics;
  const portM = portHw?.metrics;
  const batteryCapacityMah = batHw ? Math.round(batM?.capacityMah ?? parseNumberSafe(batHw.specs?.['Ёмкость'], 0)) : 0;
  const batteryHealthPct = batHw ? Math.max(0, Math.min(100, Math.round(batM?.healthPct ?? batHw.conditionPct ?? 100))) : 0;
  const batteryEffectiveMah = Math.round((batteryCapacityMah * batteryHealthPct) / 100);
  const batteryEnergyWh = batHw ? (batM?.energyWh ?? Number(((batteryCapacityMah * (batM?.voltageV ?? 3.85)) / 1000).toFixed(1))) : 0;
  const maxChargingWatts = batHw && portHw
    ? Math.min(batM?.maxChargeWatts ?? 35, portM?.maxChargeWatts ?? 35)
    : batHw
    ? (batM?.maxChargeWatts ?? 0)
    : 0;

  // Display
  const dispM = dispHw?.metrics;
  const screenSizeInches = dispHw ? Number(dispM?.diagonalInches ?? parseNumberSafe(dispHw.specs?.['Диагональ'], 0)) : 0;
  const refreshRateHz = dispHw ? Math.round(dispM?.refreshRateHz ?? parseNumberSafe(dispHw.specs?.['Частота'], 0)) : 0;
  const displayResolution = dispHw && dispM?.resolutionW && dispM?.resolutionH
    ? `${dispM.resolutionW} × ${dispM.resolutionH}`
    : (dispHw?.specs?.['Разрешение'] ? String(dispHw.specs['Разрешение']) : undefined);

  // Camera
  const camM = camHw?.metrics;
  const cameraMegaPixels = camHw ? Math.round(camM?.mainMegapixels ?? parseNumberSafe(camHw.specs?.['Основной сенсор'], 0)) : 0;
  const cameraSpecs = camHw ? camHw.specsSummaryRu : 'Нет модуля камеры';
  const opticalZoomX = camHw ? (camM?.opticalZoomX ?? 1) : 0;

  // Modem
  const modM = modemHw?.metrics;
  const networkType: '5G' | 'LTE' | '4G' | 'No SIM' = modemHw ? (modM?.networkType || '4G') : 'No SIM';

  // Motherboard / OS
  const mbM = mbHw?.metrics;
  const osName = mbHw ? (mbM?.osName || 'FlatOS') : 'Нет платы';
  const osVersion = mbHw ? (mbM?.osVersion || '—') : '—';

  // Speaker
  const spkM = speakerHw?.metrics;

  // Weights & total power draw computed directly from chassis + slot items
  const totals = getPhoneTotalsFromSlots(chassis, slots);

  return {
    modelId: chassis.modelId,
    modelName: chassis.modelName,
    seriesName: chassis.seriesName,
    brand: chassis.brand,
    colorNameRu: chassis.colorNameRu,
    colorHex: chassis.colorHex,
    accentHex: chassis.accentHex,
    storageGb,
    storageUsedGb,
    cpuModel,
    cpuFrequencyGhz,
    cpuCores,
    ramGb,
    ramUsedGb,
    batteryCapacityMah,
    batteryLevelPct: batHw ? (state?.batteryLevelPct ?? 88) : 0,
    isPoweredOn: Boolean(dispHw && cpuHw && ramHw && mbHw && batHw) && (state?.isPoweredOn ?? true),
    flashlightOn: batHw ? (state?.flashlightOn ?? false) : false,
    wallpaperId: state?.wallpaperId ?? 'wallpaper_flatbody',
    osName,
    osVersion,
    screenSizeInches,
    screenSize: dispHw && screenSizeInches > 0 ? `${screenSizeInches}"` : 'Нет экрана',
    refreshRateHz,
    cameraMegaPixels,
    cameraSpecs,
    networkType,
    signalStrength: modemHw ? (state?.signalStrength ?? 4) : 0,
    airplaneMode: state?.airplaneMode ?? false,
    wifiConnected: modemHw ? (state?.wifiConnected ?? true) : false,
    bluetoothConnected: modemHw ? (state?.bluetoothConnected ?? true) : false,
    notes: state?.notes ?? [],
    unreadSmsCount: state?.unreadSmsCount ?? 0,
    hasDisplay: Boolean(dispHw),
    hasCpu: Boolean(cpuHw),
    hasRam: Boolean(ramHw),
    hasStorage: Boolean(storHw),
    hasBattery: Boolean(batHw),
    hasMotherboard: Boolean(mbHw),
    hasCamera: Boolean(camHw),
    hasModem: Boolean(modemHw),
    hasSpeaker: Boolean(speakerHw),
    hasChargingPort: Boolean(portHw),
    missingSlots,
    opticalZoomX,
    maxChargingWatts,
    batteryHealthPct,
    batteryEffectiveMah,
    batteryEnergyWh,
    cpuProcessNm,
    cpuTdpWatts,
    ramType: ramHw ? (ramM?.memoryType || undefined) : undefined,
    ramSpeedMhz: ramHw ? ramM?.speedMhz : undefined,
    storageType: storHw ? (storM?.memoryType || undefined) : undefined,
    storageReadMbps: storHw ? storM?.readSpeedMbps : undefined,
    storageWriteMbps: storHw ? storM?.writeSpeedMbps : undefined,
    displayPanelType: dispHw ? dispM?.panelType : undefined,
    displayResolution,
    displayBrightnessNits: dispHw ? dispM?.brightnessNits : undefined,
    wifiStandard: modemHw ? modM?.wifiStandard : undefined,
    bluetoothVersion: modemHw ? modM?.bluetoothVersion : undefined,
    speakerWatts: speakerHw ? spkM?.powerWatts : 0,
    speakerChannels: speakerHw ? spkM?.speakerChannels : 0,
    totalWeightGrams: totals.totalWeightGrams,
    chassisWeightGrams: totals.chassisWeightGrams,
    componentsWeightGrams: totals.componentsWeightGrams,
    totalPowerDrawWatts: totals.totalPowerDrawWatts
  };
}

/**
 * Primary helper: compute PhoneSpecs live from any phone InventoryItem.
 */
export function getPhoneSpecsForItem(item: {
  itemId: string;
  phoneAttributes?: PhoneAttributes;
  hardwareSlots?: Record<string, InventoryItem | null>;
  phoneState?: PhoneRuntimeState;
  phoneSpecs?: PhoneSpecs;
}): PhoneSpecs {
  if (item.phoneAttributes) {
    return derivePhoneSpecsFromSlots(
      item.phoneAttributes,
      item.hardwareSlots,
      item.phoneState || item.phoneSpecs
    );
  }
  if (item.phoneSpecs) {
    return item.phoneSpecs;
  }
  return getPhoneSpecsForItemId(item.itemId);
}

/**
 * Convenience helper for model templates / previews where no InventoryItem exists yet.
 */
export function getPhoneSpecsForItemId(itemId: string): PhoneSpecs {
  const attrs = buildPhoneAttributes(itemId);
  const slotDefs = getDefaultPhoneSlotSpecs(itemId);
  const virtualSlots: Record<string, InventoryItem | null> = {};
  for (const s of slotDefs) {
    virtualSlots[s.slot] = {
      id: `virtual_${s.slot}`,
      itemId: s.itemId,
      name: s.attributes.nameRu,
      nameRu: s.attributes.nameRu,
      category: 'electronics',
      count: 1,
      maxStack: 1,
      icon: '',
      description: s.attributes.specsSummaryRu,
      descriptionRu: s.attributes.specsSummaryRu,
      effects: {},
      weight: Number(((s.attributes.weightGrams || 0) / 1000).toFixed(4)),
      volume: s.attributes.volumeL,
      usable: false,
      hardwareAttributes: s.attributes
    };
  }
  return derivePhoneSpecsFromSlots(attrs, virtualSlots);
}

export interface PhoneContact {
  id: string;
  nameRu: string;
  role: string;
  number: string;
  avatarColor: string;
  avatarIcon: string;
  description: string;
  actionType: 'hospital' | 'pitstop' | 'taxi' | 'emergency' | 'police' | 'agency' | 'dealership' | 'friend';
  coords?: { x: number; y: number };
  distanceMeters?: number;
}

export const PHONE_CONTACTS: PhoneContact[] = [
  {
    id: 'contact_mchs',
    nameRu: 'Служба спасения 112',
    role: 'ЕДДС и Пожарная охрана',
    number: '112',
    avatarColor: '#f97316',
    avatarIcon: 'ShieldAlert',
    description: 'Единая дежурно-диспетчерская служба. Вызов пожарного расчёта к очагу возгорания.',
    actionType: 'emergency'
  },
  {
    id: 'contact_hospital',
    nameRu: 'Скорая помощь',
    role: 'Приёмный покой',
    number: '103',
    avatarColor: '#ef4444',
    avatarIcon: 'Ambulance',
    description: 'Медицинская консультация по состоянию здоровья и маршрут до ближайшей больницы.',
    actionType: 'hospital'
  },
  {
    id: 'contact_police',
    nameRu: 'Полиция',
    role: 'Дежурная часть',
    number: '102',
    avatarColor: '#3b82f6',
    avatarIcon: 'Shield',
    description: 'Городское управление внутренних дел и дорожная инспекция.',
    actionType: 'police'
  },
  {
    id: 'contact_pitstop',
    nameRu: 'Автотехцентр «PIT-STOP»',
    role: 'Сервис и диагностика',
    number: '115',
    avatarColor: '#0284c7',
    avatarIcon: 'Wrench',
    description: 'Диагностика состояния автомобиля, шиномонтаж и заправка.',
    actionType: 'pitstop'
  },
  {
    id: 'contact_taxi',
    nameRu: 'Таксопарк «Степь-Такси»',
    role: 'Диспетчерская смены',
    number: '700',
    avatarColor: '#eab308',
    avatarIcon: 'Car',
    description: 'Диспетчерская линия заказов такси по городу.',
    actionType: 'taxi'
  }
];

export interface PhoneSmsMessage {
  id: string;
  senderName: string;
  senderPhone: string;
  text: string;
  timestamp: string;
  isRead: boolean;
  avatarColor: string;
}

export const INITIAL_PHONE_MESSAGES: PhoneSmsMessage[] = [];

export interface PhoneWallpaper {
  id: string;
  nameRu: string;
  previewGradient: string;
  cssBackground: string;
}

export const PHONE_WALLPAPERS: PhoneWallpaper[] = [
  {
    id: 'wallpaper_flatbody',
    nameRu: 'Янтарный Горизонт (flatbody)',
    previewGradient: 'from-amber-950 via-stone-900 to-neutral-950',
    cssBackground: 'linear-gradient(180deg, #17140f 0%, #2b2218 58%, #120f0b 100%)'
  },
  {
    id: 'wallpaper_aurora',
    nameRu: 'Северное Сияние (OLED)',
    previewGradient: 'from-emerald-950 via-slate-900 to-indigo-950',
    cssBackground: 'linear-gradient(145deg, #022c22 0%, #0f172a 45%, #1e1b4b 100%)'
  },
  {
    id: 'wallpaper_sunset',
    nameRu: 'Закат над Трассой',
    previewGradient: 'from-amber-950 via-rose-900 to-slate-950',
    cssBackground: 'linear-gradient(145deg, #451a03 0%, #881337 50%, #020617 100%)'
  },
  {
    id: 'wallpaper_cyber',
    nameRu: 'Кибернетический Неон',
    previewGradient: 'from-cyan-950 via-blue-900 to-slate-950',
    cssBackground: 'linear-gradient(145deg, #083344 0%, #1e3a8a 50%, #030712 100%)'
  },
  {
    id: 'wallpaper_titanium',
    nameRu: 'Шлифованный Титан',
    previewGradient: 'from-slate-900 via-zinc-800 to-slate-950',
    cssBackground: 'linear-gradient(145deg, #0f172a 0%, #27272a 50%, #020617 100%)'
  },
  {
    id: 'wallpaper_amethyst',
    nameRu: 'Тёмный Аметист',
    previewGradient: 'from-purple-950 via-fuchsia-950 to-slate-950',
    cssBackground: 'linear-gradient(145deg, #2e1065 0%, #581c87 50%, #09090b 100%)'
  }
];
