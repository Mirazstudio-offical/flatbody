/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Единый масштаб мира: сколько метров лежит в одном пикселе карты.
 *
 * Раньше интерфейс (навигатор, такси, «места рядом», линейка и миникарта) выводил пиксели
 * как метры, а генератор OSM-карт кладёт 10 px на реальный метр. В итоге 5 км по OSM
 * показывались как ~50 км. Теперь все расстояния для игрока считаются через этот модуль.
 *
 * - Встроенная карта (Flatbody 52×30 км) нарисована в условном масштабе 1 px = 1 м,
 *   её названия («47-й км», «52×30 км») остаются как есть.
 * - OSM-карта строится из реальной географии: OSM_PX_PER_METER пикселей на метр.
 */

/** Пикселей на реальный метр на OSM-картах. Используется генератором и интерфейсом. */
export const OSM_PX_PER_METER = 10;

/** Минимальный вид мира, нужный для определения масштаба. */
export interface WorldScaleSource {
  metersPerPx?: number;
  roads?: ReadonlyArray<{ id?: string }>;
}

/**
 * Метров в одном пикселе для данного мира (1 для встроенной карты, 0.1 для OSM).
 * У миров, собранных до появления поля metersPerPx (кэш OSM, старые сохранения),
 * OSM определяется по id дорог (`osm_r_…`).
 */
export function metersPerPx(world?: WorldScaleSource | null): number {
  if (!world) return 1;
  if (typeof world.metersPerPx === 'number' && world.metersPerPx > 0) return world.metersPerPx;
  const first = world.roads && world.roads.length > 0 ? world.roads[0].id : undefined;
  return typeof first === 'string' && first.startsWith('osm_') ? 1 / OSM_PX_PER_METER : 1;
}

/** Расстояние в пикселях → метры в масштабе данного мира. */
export function pxToMeters(px: number, world?: WorldScaleSource | null): number {
  return px * metersPerPx(world);
}

/** Метры → пиксели в масштабе данного мира. */
export function metersToPx(m: number, world?: WorldScaleSource | null): number {
  return m / metersPerPx(world);
}
