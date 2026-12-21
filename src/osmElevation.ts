/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Реальный рельеф для импортированных карт: высоты берутся из открытой модели рельефа (Open-Meteo Elevation, Copernicus DEM, шаг ~90 м)
// и ложатся на сетку, по которой `terrainElevation.ts` считает высоту, склоны и затенение.
// Если сервис недоступен, мир получает ровную землю: выдуманные холмы встроенной карты не имеют отношения к реальному месту.

import type { WorldHeightfield } from './types';

/** 1 метр реального перепада высот = столько единиц высоты игры. Ниже 1, чтобы крутые склоны не ломали физику машин. */
export const OSM_RELIEF_SCALE = 0.7;
/** Потолок перепада в метрах игры, чтобы горный район не превращал карту в стену. */
const MAX_RELIEF_UNITS = 70;
/** Базовая высота самой низкой точки карты. */
const BASE_Z = 2.0;
const ENDPOINT = 'https://api.open-meteo.com/v1/elevation';
const BATCH = 100;
const MAX_GRID = 33;

export interface HeightfieldArea {
  centerLat: number;
  centerLon: number;
  widthM: number;
  heightM: number;
}

async function fetchBatch(lats: number[], lons: number[]): Promise<number[] | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const url = `${ENDPOINT}?latitude=${lats.map((v) => v.toFixed(5)).join(',')}&longitude=${lons.map((v) => v.toFixed(5)).join(',')}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = (await res.json()) as { elevation?: unknown };
    if (!Array.isArray(json.elevation) || json.elevation.length !== lats.length) return null;
    const out = json.elevation.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : NaN));
    return out;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function flatHeightfield(worldW: number, worldH: number): WorldHeightfield {
  return { cols: 2, rows: 2, width: worldW, height: worldH, data: [BASE_Z, BASE_Z, BASE_Z, BASE_Z], source: 'flat' };
}

/**
 * Скачивает высоты на сетке поверх всего мира (вместе с полем вокруг области) и возвращает сетку в игровых единицах.
 * Не бросает исключений: при любой ошибке возвращает ровную землю.
 */
export async function fetchOsmHeightfield(
  area: HeightfieldArea,
  worldW: number,
  worldH: number,
  pxPerMeter: number
): Promise<WorldHeightfield> {
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.max(0.15, Math.cos((area.centerLat * Math.PI) / 180));
  const worldWM = worldW / pxPerMeter;
  const worldHM = worldH / pxPerMeter;
  const cols = Math.max(5, Math.min(MAX_GRID, Math.ceil(worldWM / 70) + 1));
  const rows = Math.max(5, Math.min(MAX_GRID, Math.ceil(worldHM / 70) + 1));

  const lats: number[] = [];
  const lons: number[] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const xm = (c / (cols - 1) - 0.5) * worldWM;
      const ym = (0.5 - r / (rows - 1)) * worldHM;
      lats.push(Math.max(-85, Math.min(85, area.centerLat + ym / mPerDegLat)));
      lons.push(area.centerLon + xm / mPerDegLon);
    }
  }

  const batches: Array<Promise<number[] | null>> = [];
  for (let i = 0; i < lats.length; i += BATCH) {
    batches.push(fetchBatch(lats.slice(i, i + BATCH), lons.slice(i, i + BATCH)));
  }
  const results = await Promise.all(batches);
  if (results.some((r) => r === null)) return flatHeightfield(worldW, worldH);
  const heights = ([] as number[]).concat(...(results as number[][]));
  const valid = heights.filter((h) => Number.isFinite(h));
  if (valid.length < heights.length * 0.8) return flatHeightfield(worldW, worldH);

  const fallback = valid.reduce((a, b) => a + b, 0) / valid.length;
  const filled = heights.map((h) => (Number.isFinite(h) ? h : fallback));
  let minH = Infinity;
  for (const h of filled) if (h < minH) minH = h;

  const data = filled.map((h) => Math.round((BASE_Z + Math.min(MAX_RELIEF_UNITS, (h - minH) * OSM_RELIEF_SCALE)) * 100) / 100);
  return { cols, rows, width: worldW, height: worldH, data, source: 'open-meteo' };
}
