/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleDiffLockCapabilities } from '../vehicleMasterRegistry';

export const DIFF_OPEN: VehicleDiffLockCapabilities = {
  supported: false,
  hasCenter: false,
  hasRear: false,
  hasFront: false,
  systemNameRu: 'Свободный дифференциал',
  driveLayoutRu: 'Открытый дифференциал',
};

export const DIFF_LSD_REAR: VehicleDiffLockCapabilities = {
  supported: true,
  hasCenter: false,
  hasRear: true,
  hasFront: false,
  systemNameRu: 'Самоблокирующийся дифференциал (LSD)',
  driveLayoutRu: 'Задний привод с блокировкой',
};

export const DIFF_AWD_CENTER: VehicleDiffLockCapabilities = {
  supported: true,
  hasCenter: true,
  hasRear: false,
  hasFront: false,
  systemNameRu: 'Межосевая блокировка (МОБ)',
  driveLayoutRu: 'Полный привод с блокировкой центра',
};

export const DIFF_AWD_DUAL: VehicleDiffLockCapabilities = {
  supported: true,
  hasCenter: true,
  hasRear: true,
  hasFront: false,
  systemNameRu: 'Блокировка центра и задней оси',
  driveLayoutRu: 'МОБ + МКБ-З (раздатка с понижайкой)',
};

export const DIFF_AWD_TRIPLE: VehicleDiffLockCapabilities = {
  supported: true,
  hasCenter: true,
  hasRear: true,
  hasFront: true,
  systemNameRu: 'Тройная блокировка (МОБ + МКБ-З + МКБ-П)',
  driveLayoutRu: 'Жёсткие блокировки всех осей',
};

export const GEARS_MT4: number[] = [-3.6, 0, 3.7, 2.15, 1.38, 1.0];
export const GEARS_MT5: number[] = [-3.5, 0, 3.65, 2.02, 1.35, 1.0, 0.79];
export const GEARS_MT6: number[] = [-3.4, 0, 3.8, 2.18, 1.46, 1.1, 0.88, 0.72];
export const GEARS_AT4: number[] = [-2.9, 0, 2.95, 1.62, 1.0, 0.72];
export const GEARS_AT6: number[] = [-3.1, 0, 4.15, 2.38, 1.56, 1.16, 0.86, 0.68];
export const GEARS_AT8: number[] = [-3.3, 0, 4.7, 3.1, 2.1, 1.67, 1.28, 1.0, 0.84, 0.67];
export const GEARS_TRUCK6: number[] = [-6.2, 0, 6.8, 4.1, 2.6, 1.72, 1.22, 1.0];
export const GEARS_TRUCK8: number[] = [-7.8, 0, 9.2, 6.3, 4.4, 3.1, 2.15, 1.52, 1.14, 0.88];
export const GEARS_TRACTOR: number[] = [-8.5, 0, 12.0, 7.2, 4.6, 2.95, 1.85, 1.15];
export const GEARS_HEAVY_SLOW: number[] = [-9.0, 0, 10.5, 6.2, 3.6, 2.1];
export const GEARS_MOTO4: number[] = [-2.5, 0, 2.9, 1.85, 1.32, 1.02];
export const GEARS_MOTO5: number[] = [-2.5, 0, 2.95, 1.9, 1.4, 1.1, 0.92];
export const GEARS_MOTO6: number[] = [-2.5, 0, 2.85, 2.02, 1.58, 1.3, 1.1, 0.96];
export const GEARS_TRAILER: number[] = [0];

export const PALETTE_SOVIET_CLASSIC = [
  { name: 'Коррида', hex: '#b91c1c' },
  { name: 'Сафари', hex: '#d6c3a5' },
  { name: 'Океан', hex: '#1d4ed8' },
  { name: 'Белая ночь', hex: '#e2e8f0' },
  { name: 'Липа зелёная', hex: '#4d7c0f' },
];

export const PALETTE_EURO_MODERN = [
  { name: 'Полярный белый', hex: '#f1f5f9' },
  { name: 'Серебристый кварц', hex: '#94a3b8' },
  { name: 'Графит металлик', hex: '#334155' },
  { name: 'Ночной обсидиан', hex: '#0f172a' },
  { name: 'Балтийский синий', hex: '#1e3a8a' },
  { name: 'Вишнёвый рубин', hex: '#881337' },
];

export const PALETTE_MUSCLE = [
  { name: 'Пламенный красный', hex: '#dc2626' },
  { name: 'Солнечный янтарь', hex: '#d97706' },
  { name: 'Изумрудный британец', hex: '#065f46' },
  { name: 'Чёрный уголь', hex: '#0f172a' },
  { name: 'Кобальт', hex: '#1d4ed8' },
];

export const PALETTE_OFFROAD = [
  { name: 'Защитный хаки', hex: '#4d5d3b' },
  { name: 'Песчаная дюна', hex: '#a16207' },
  { name: 'Тёмный графит', hex: '#1e293b' },
  { name: 'Альпийский белый', hex: '#e2e8f0' },
  { name: 'Ржавый каньон', hex: '#9a3412' },
];

export const PALETTE_COMMERCIAL = [
  { name: 'Белый рабочий', hex: '#e2e8f0' },
  { name: 'Коммунальный оранж', hex: '#ea580c' },
  { name: 'Служба синий', hex: '#0369a1' },
  { name: 'Серый сталь', hex: '#475569' },
  { name: 'Армейский зелёный', hex: '#365314' },
];

export const PALETTE_MACHINERY = [
  { name: 'Строительный жёлтый', hex: '#d97706' },
  { name: 'Оранжевый дорожный', hex: '#ea580c' },
  { name: 'Синий промышленный', hex: '#0284c7' },
  { name: 'Красный тракторный', hex: '#b91c1c' },
];

export const PALETTE_MOTO = [
  { name: 'Вишнёвый лак', hex: '#881337' },
  { name: 'Кобальт', hex: '#1d4ed8' },
  { name: 'Угольный чёрный', hex: '#0f172a' },
  { name: 'Серебро хром', hex: '#cbd5e1' },
  { name: 'Изумруд', hex: '#065f46' },
];
