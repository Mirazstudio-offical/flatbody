/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld } from '../types';
import { SPAWN_LOCATIONS, type SpawnLocation } from '../spawnLocations';
import type { MapMarkerGroup } from './mapTheme';

export type LandmarkIconKey =
  | 'car' | 'hospital' | 'police' | 'fire' | 'mall' | 'garage' | 'fuel' | 'food'
  | 'pharmacy' | 'nature' | 'mountain' | 'industrial' | 'agency' | 'train' | 'power' | 'water' | 'spawn'
  | 'worship' | 'education' | 'sport' | 'culture' | 'parking' | 'cafe' | 'hotel' | 'bank' | 'post'
  | 'library' | 'cinema' | 'theatre' | 'museum' | 'attraction' | 'viewpoint' | 'camp' | 'picnic'
  | 'toilets' | 'veterinary' | 'dentist' | 'bus' | 'airport' | 'office' | 'shop' | 'playground'
  | 'monument' | 'information' | 'beach' | 'swimming' | 'market';

export interface Landmark {
  id: string;
  nameRu: string;
  nameEn?: string;
  group: MapMarkerGroup;
  x: number;
  y: number;
  iconKey: LandmarkIconKey;
  badgeColor?: string;
  description: string;
  spawnLoc?: SpawnLocation;
}

const KNOWN_ICONS: LandmarkIconKey[] = [
  'car', 'hospital', 'police', 'fire', 'mall', 'garage', 'fuel', 'food',
  'pharmacy', 'nature', 'mountain', 'industrial', 'agency', 'train', 'power', 'water', 'spawn',
  'worship', 'education', 'sport', 'culture', 'parking', 'cafe', 'hotel', 'bank', 'post',
  'library', 'cinema', 'theatre', 'museum', 'attraction', 'viewpoint', 'camp', 'picnic',
  'toilets', 'veterinary', 'dentist', 'bus', 'airport', 'office', 'shop', 'playground',
  'monument', 'information', 'beach', 'swimming', 'market'
];
const KNOWN_GROUPS: MapMarkerGroup[] = [
  'spawns', 'gas_stations', 'services', 'shops', 'nature', 'industrial',
  'health', 'education', 'culture', 'transport', 'worship', 'sport', 'parking', 'tourism'
];

const GROUP_BY_ICON: Partial<Record<LandmarkIconKey, MapMarkerGroup>> = {
  hospital: 'health', pharmacy: 'health', dentist: 'health', veterinary: 'health',
  education: 'education',
  library: 'culture', cinema: 'culture', theatre: 'culture', museum: 'culture', monument: 'culture', culture: 'culture',
  bus: 'transport', train: 'transport', airport: 'transport', parking: 'parking',
  worship: 'worship',
  sport: 'sport', swimming: 'sport', playground: 'sport',
  hotel: 'tourism', attraction: 'tourism', viewpoint: 'tourism', camp: 'tourism', picnic: 'tourism',
  information: 'tourism', beach: 'tourism',
  food: 'shops', cafe: 'shops', mall: 'shops', shop: 'shops', market: 'shops',
};

/** How far a spawn point may stand from the marker of its own place (the front yard of a building). */
const SPAWN_MERGE_RADIUS = 400;

const asIcon = (k: string | undefined): LandmarkIconKey =>
  (KNOWN_ICONS as string[]).includes(k || '') ? (k as LandmarkIconKey) : 'spawn';
const asGroup = (k: string | undefined, icon?: LandmarkIconKey): MapMarkerGroup => {
  if ((KNOWN_GROUPS as string[]).includes(k || '')) return k as MapMarkerGroup;
  if (icon && GROUP_BY_ICON[icon]) return GROUP_BY_ICON[icon]!;
  return 'services';
};

const spawnFor = (id: string, nameRu: string, x: number, y: number, description = ''): SpawnLocation =>
  ({ id, name: nameRu, nameRu, x, y, description, icon: null });

let cache: { world: GameWorld | null; builtin: boolean; marks: Landmark[] } | null = null;

/**
 * Collects every point of interest of the world (named buildings, gas station, shops, spawn points,
 * markers of the map files). The result is cached per world object.
 * `includeBuiltin` is true for Flatbody (built-in spawn fallback and grouping); pass false for any other map.
 */
export function collectLandmarks(world: GameWorld | null, includeBuiltin = true): Landmark[] {
  if (cache && cache.world === world && cache.builtin === includeBuiltin) return cache.marks;
  const marks: Landmark[] = [];
  const seen = new Set<string>();
  const cellSize = 140;
  const grid = new Map<string, Landmark[]>();
  const norm = (s: string) => s.trim().toLowerCase();
  const near = (x: number, y: number, r: number) => marks.some(m => Math.hypot(m.x - x, m.y - y) < r);
  const nearSameGroupOrName = (x: number, y: number, r: number, nameRu: string) =>
    marks.some(m => Math.hypot(m.x - x, m.y - y) < r || (m.nameRu === nameRu && Math.hypot(m.x - x, m.y - y) < r * 2.2));
  const nearDuplicatePoi = (x: number, y: number, iconKey: LandmarkIconKey, nameRu: string) => {
    const cx = Math.floor(x / cellSize);
    const cy = Math.floor(y / cellSize);
    const n = norm(nameRu);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = grid.get(`${cx + dx}_${cy + dy}`);
        if (!list) continue;
        for (const m of list) {
          const d = Math.hypot(m.x - x, m.y - y);
          if (d < 10 && m.iconKey === iconKey) return true;
          if (d < 110 && m.iconKey === iconKey && norm(m.nameRu) === n) return true;
        }
      }
    }
    return false;
  };
  const push = (m: Landmark) => {
    marks.push(m);
    seen.add(m.id);
    const key = `${Math.floor(m.x / cellSize)}_${Math.floor(m.y / cellSize)}`;
    let list = grid.get(key);
    if (!list) {
      list = [];
      grid.set(key, list);
    }
    list.push(m);
  };

  if (world) {
    for (const b of world.buildings) {
      const x = Math.round(b.x + b.width / 2);
      const y = Math.round(b.y + b.height / 2);
      const nm = b.nameRu || '';
      const t = b.type || '';
      const markerBldId = `marker_bld_${b.id}`;
      if (t === 'real_estate_agency' || nm.includes('ГлавНедвижимость')) {
        seen.add(markerBldId);
        seen.add('real_estate_agency_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'real_estate_agency'}`, nameRu: 'Агентство недвижимости «ГлавНедвижимость»', group: 'services', x, y, iconKey: 'agency',
            description: 'Каталог квартир, выписки ЕГРН и ключи', spawnLoc: spawnFor('real_estate_agency_loc', 'Агентство недвижимости', x, y + 60) });
        }
      } else if (t === 'car_dealership') {
        seen.add(markerBldId);
        seen.add('car_dealership_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'car_dealership'}`, nameRu: nm || 'Автосалон «Премиум Авто»', group: 'services', x, y, iconKey: 'car',
            description: 'Выставка авто, покупка с ПТС и выбор цвета', spawnLoc: spawnFor('car_dealership_loc', 'Автосалон', x, y + 40) });
        }
      } else if (t === 'hospital' || nm.includes('Больница')) {
        seen.add(markerBldId);
        seen.add('hospital_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'hospital'}`, nameRu: nm || 'Городская больница №1', group: 'services', x, y, iconKey: 'hospital', description: 'Травматология и реанимация, круглосуточно' });
        }
      } else if (t === 'police_station' || nm.includes('Полиция') || nm.includes('УВД')) {
        seen.add(markerBldId);
        seen.add('police_station_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'police'}`, nameRu: nm || 'Полицейский участок', group: 'services', x, y, iconKey: 'police', description: 'Городское управление внутренних дел' });
        }
      } else if (t === 'fire_station' || nm.includes('Пожарная')) {
        seen.add(markerBldId);
        seen.add('fire_station_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'fire_station'}`, nameRu: nm || 'Пожарная часть №12', group: 'services', x, y, iconKey: 'fire', description: 'Депо МЧС и спасательная техника' });
        }
      } else if (t === 'shopping_mall' || nm.includes('ТРЦ') || nm.includes('Галерея')) {
        seen.add(markerBldId);
        seen.add('mall_loc');
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'mall'}`, nameRu: nm || 'ТРЦ «Галерея»', group: 'shops', x, y, iconKey: 'mall', description: 'Торгово-развлекательный центр' });
        }
      } else if (t === 'railway_station' || nm.includes('Вокзал')) {
        seen.add(markerBldId);
        if (!near(x, y, 40)) {
          push({ id: `bld_${b.id || 'railway_station'}`, nameRu: nm || 'Ж/Д вокзал «Степная»', group: 'services', x, y, iconKey: 'train', description: 'Пассажирский вокзал и платформы' });
        }
      }
    }

    const gs = (world as any).gasStation;
    if (gs && typeof gs.x === 'number') {
      seen.add('gas_station_loc');
      push({ id: 'gas_station_main_loc', nameRu: 'АЗС «Гранд-Ойл» (24/7)', group: 'gas_stations', x: gs.x, y: gs.y, iconKey: 'fuel',
        description: 'Все виды топлива и кафе' });
    }
  }

  if (world && Array.isArray(world.minimapMarkers)) {
    for (const m of world.minimapMarkers) {
      if (!m || !m.id || seen.has(m.id)) continue;
      seen.add(m.id);
      const icon = asIcon(m.iconKey);
      if (includeBuiltin ? nearSameGroupOrName(m.x, m.y, 42, m.nameRu) : nearDuplicatePoi(m.x, m.y, icon, m.nameRu)) continue;
      push({
        id: m.id,
        nameRu: m.nameRu,
        nameEn: m.nameEn,
        group: asGroup(m.category, icon),
        x: m.x,
        y: m.y,
        iconKey: icon,
        badgeColor: m.badgeColor,
        description: m.description || '',
      });
    }
  }

  // Spawn points come last: one that belongs to an already marked place only lends it the teleport target
  const worldSpawns = world?.spawnPoints?.length ? world.spawnPoints : null;
  for (const sp of worldSpawns || (includeBuiltin ? SPAWN_LOCATIONS : [])) {
    if (!sp || !sp.id) continue;
    const rawIcon = asIcon((sp as { iconKey?: string }).iconKey);
    const description = sp.description || 'Точка спавна';
    const spawnLoc = spawnFor(sp.id, sp.nameRu, sp.x, sp.y, description);
    const host = rawIcon === 'spawn' || rawIcon === 'nature' || rawIcon === 'car'
      ? undefined
      : marks
        .filter(m => m.iconKey === rawIcon && Math.hypot(m.x - sp.x, m.y - sp.y) < SPAWN_MERGE_RADIUS)
        .sort((a, b) => Math.hypot(a.x - sp.x, a.y - sp.y) - Math.hypot(b.x - sp.x, b.y - sp.y))[0];
    if (host) {
      host.spawnLoc = spawnLoc;
      continue;
    }
    if (seen.has(sp.id)) continue;
    seen.add(sp.id);
    if (includeBuiltin ? nearSameGroupOrName(sp.x, sp.y, 75, sp.nameRu) : nearDuplicatePoi(sp.x, sp.y, rawIcon, sp.nameRu)) continue;
    let group: MapMarkerGroup = 'spawns';
    let iconKey: LandmarkIconKey = includeBuiltin ? 'spawn' : rawIcon;
    if (includeBuiltin) {
      if (/park|forest|cottage|village/.test(sp.id)) { group = 'nature'; iconKey = 'nature'; }
      else if (sp.id.includes('industrial')) { group = 'industrial'; iconKey = 'industrial'; }
      else if (/highway|pass|canyon|dunes|hub/.test(sp.id)) { group = 'nature'; iconKey = 'mountain'; }
    }
    push({ id: sp.id, nameRu: sp.nameRu, group, x: sp.x, y: sp.y, iconKey, description, spawnLoc });
  }

  cache = { world, builtin: includeBuiltin, marks };
  return marks;
}
