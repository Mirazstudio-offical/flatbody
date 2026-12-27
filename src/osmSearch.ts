/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Подсказки при наборе и недавние места для выбора области на открытой карте.
// Подсказки идут в Photon: Nominatim запрещает автодополнение, он остаётся только для поиска по Enter.
// Общий сервер Photon разрешён при нечастых запросах, отсюда пауза перед отправкой и минимальная длина.

import type { OsmLatLon, OsmSearchResult } from './osmMapGenerator';

export const SUGGEST_MIN_CHARS = 3;
export const SUGGEST_DEBOUNCE_MS = 300;
const PHOTON_URL = 'https://photon.komoot.io/api/';
const RECENT_KEY = 'flatbody_osm_recent_places';
const RECENT_LIMIT = 10;

export interface OsmRecentPlace extends OsmSearchResult {
  /** Размер и форма области есть только у мест, где мир уже строили. */
  radiusM?: number;
  polygon?: OsmLatLon[];
}

interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: Partial<Record<'name' | 'street' | 'housenumber' | 'district' | 'city' | 'state' | 'country' | 'osm_value', string>>;
}

export async function suggestOsmPlaces(
  query: string,
  near: OsmLatLon,
  signal: AbortSignal
): Promise<OsmSearchResult[]> {
  // Без параметра lang Photon отдаёт местные названия: русские места приходят по-русски.
  const url = `${PHOTON_URL}?q=${encodeURIComponent(query)}&limit=6&lat=${near.lat.toFixed(3)}&lon=${near.lon.toFixed(3)}`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = (await res.json()) as { features?: PhotonFeature[] };
  return (data.features || []).flatMap((f) => {
    const p = f.properties || {};
    const [lon, lat] = f.geometry?.coordinates || [NaN, NaN];
    const address = [p.street, p.housenumber].filter(Boolean).join(', ');
    const name = p.name || address || p.city || '';
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    const parts = [name, address, p.district, p.city, p.state, p.country].filter(Boolean);
    return [{ lat, lon, name, displayName: [...new Set(parts)].join(', '), type: p.osm_value || '' }];
  });
}

export function loadRecentPlaces(): OsmRecentPlace[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    if (!Array.isArray(raw)) return [];
    return (raw as OsmRecentPlace[]).filter(
      (p) => p && typeof p.name === 'string' && Number.isFinite(p.lat) && Number.isFinite(p.lon)
    );
  } catch {
    return [];
  }
}

function storeRecentPlaces(list: OsmRecentPlace[]): OsmRecentPlace[] {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Хранилище недоступно или заполнено: список живёт только до перезагрузки.
  }
  return list;
}

/** Примерно 100 м: повторный выбор того же места поднимает его наверх, а не плодит дубли. */
const samePlace = (a: OsmRecentPlace, b: OsmRecentPlace) =>
  Math.abs(a.lat - b.lat) < 0.001 && Math.abs(a.lon - b.lon) < 0.0015;

export function rememberPlace(place: OsmRecentPlace): OsmRecentPlace[] {
  const list = loadRecentPlaces();
  const old = list.find((p) => samePlace(p, place));
  // Выбор из подсказок не знает размера области: не стираем тот, с которым здесь уже строили мир.
  const sized = place.radiusM || place.polygon ? place : { ...place, radiusM: old?.radiusM, polygon: old?.polygon };
  return storeRecentPlaces([sized, ...list.filter((p) => !samePlace(p, place))].slice(0, RECENT_LIMIT));
}

export function forgetPlace(place: OsmRecentPlace): OsmRecentPlace[] {
  return storeRecentPlaces(loadRecentPlaces().filter((p) => !samePlace(p, place)));
}

export function matchRecentPlaces(list: OsmRecentPlace[], query: string): OsmRecentPlace[] {
  const q = query.trim().toLowerCase();
  return q ? list.filter((p) => p.displayName.toLowerCase().includes(q)) : list;
}
