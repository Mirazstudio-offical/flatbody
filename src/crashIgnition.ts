/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vehicle } from './types';

/**
 * Вероятности поломок и возгорания при аварии.
 *
 * Смятие растёт за много шагов физики. Если бросать кубик на каждом шаге, итоговый шанс зависит от
 * частоты шагов и уходит к 100%. Поэтому на каждом шаге бросается только прирост вероятности:
 * за всю аварию сумма бросков даёт ровно P(итоговое смятие).
 */
export function rollCrushIncrement(before: number, after: number, probability: (crush: number) => number): boolean {
  const p0 = probability(before);
  const p1 = probability(after);
  if (p1 <= p0 || p0 >= 1) return false;
  return Math.random() < (p1 - p0) / (1 - p0);
}

function ramp(crush: number, from: number, to: number): number {
  return Math.max(0, Math.min(1, (crush - from) / (to - from)));
}

/**
 * Топливо под капотом поджигает горячий мотор. Удар глушит его раньше, чем смятие доходит до опасного,
 * поэтому смотрим и на температуру, а не только на engineRunning.
 */
function isEngineHot(car: Vehicle): boolean {
  const eng = car.engineState;
  return Boolean(eng && (eng.engineRunning || eng.temperature >= 60));
}

/** Шанс, что авария со смятием моторного отсека crush закончится пожаром под капотом. */
export function engineBayFireProbability(car: Vehicle, crush: number): number {
  const fuel = car.fuelSystem;
  if (!fuel || !isEngineHot(car)) return 0;
  const lpgLevel = fuel.activeFuelSource === 'lpg' ? (fuel.lpgTankLevel ?? fuel.gboLevel ?? 0) : 0;
  if (fuel.tankLevel <= 0 && lpgLevel <= 0) return 0;
  const volatility = fuel.fuelType === 'diesel' && lpgLevel <= 0 ? 0.35 : 1;
  return 0.3 * ramp(crush, 0.65, 1.35) ** 2 * volatility;
}

/** Шанс, что пробитый бак загорится от искр металла. Работающий мотор для этого не нужен. */
export function fuelTankFireProbability(car: Vehicle, crush: number): number {
  const fuel = car.fuelSystem;
  if (!fuel || fuel.tankLevel <= 0) return 0;
  return 0.25 * ramp(crush, 0.6, 1.2) ** 2 * (fuel.fuelType === 'diesel' ? 0.2 : 1);
}

/** Шанс, что смятый угол кузова замкнёт проводку и выбьет предохранитель. */
export function cornerShortProbability(crush: number): number {
  return crush < 0.28 ? 0 : Math.min(0.45, (crush - 0.22) * 1.1);
}

export function hasLiveBattery(car: Vehicle): boolean {
  const eng = car.engineState;
  if (!eng) return false;
  return eng.batteryInstalled !== false && eng.batteryPosConnected !== false && eng.batteryNegConnected !== false
    && (eng.batteryCharge > 0 || eng.engineRunning);
}
